/* ============================================================
 * economy.js — 「我的地下城」扩展模块：制造厂 + 进货 / 店员
 *
 * 独立文件，不修改 game.js。接入原理：
 *   game.js 在 init() 末尾派发 window 事件 "dungeon-game-ready"，
 *   detail 携带 { canvas, game }（game 是游戏的状态对象）。本模块据此读写
 *   金币 / 背包 / 货架 / 地下城房间，并在可见画布（960×540）上叠加绘制。
 *
 * 功能：
 *   1. 制造厂：通关一个区域后解锁 2 个建造位；装置每天清晨结算产出；
 *      在该区域击杀对应怪物会被直接「吸进」装置（活体投料），每只 +5% 当日产量。
 *   2. 进货：每天刷新一份批发清单（批发价 = 基础价 ×55%），买进的货进背包，
 *      到游戏的「店铺」页签上架转卖；加工品带「猎奇溢价」。
 *   3. 店员：每名店员客流 +15%，并定期把货架商品按标价卖给熟客；日薪 30。
 *
 * 按键：F 工坊 · G 进货 / 店员 · ESC 关闭
 * 存档：localStorage["my-dungeon-economy-v1"]（与主存档分开）
 * 对外：window.MDExt —— 供其他扩展文件（transit.js）复用的内核 API
 * ============================================================ */
(() => {
  "use strict";

  // ==================================================================
  // 常量与数据（与 game.js / data/factory.json 同源，调数值请两边同步）
  // ==================================================================
  const SAVE_KEY = "my-dungeon-economy-v1";
  const PX = 2;                          // 游戏缓冲 480×270 → 显示画布 960×540
  const GROUND_Y = 920;                  // 地下城地面（世界坐标，同步 game.js ROOM_GROUND=920；关卡轮换后房间加高）
  const ROOM_SLOTS = [250, 1330];        // 每个区域的两个建造位（世界坐标 x）
  const ROOM_NAMES = ["蝙蝠洞窟", "骸骨回廊", "晶簇洞窟"];
  const SHOP_TIER_SLOTS = [0, 4, 6, 8];  // 同 game.js SHOP_TIERS[*].slots
  const CLERK_MAX_BY_TIER = [0, 1, 3, 6];
  const LEVEL_MUL = [1, 1.5, 2];
  const UPGRADE_MUL = [0.8, 1.6];
  const STOCK_CAP = 99;
  const FEED_BONUS = 0.05;
  const WAGE = 30;
  const WHOLESALE = 0.55;
  const CLERK_BASE_COST = 120;
  const CLERK_STEP_COST = 50;
  const SALE_BONUS_PER_CLERK = 0.15;
  const CLERK_X0 = 566;                  // 店员站位（世界坐标，店铺门前）
  const CLERK_DX = 34;

  const C = {
    uiBg: "rgba(22,15,10,0.86)", uiLine: "#c9963a", uiLineDark: "#7a5520",
    uiText: "#f3e3b8", uiMuted: "#c2ad86", gold: "#ffd75a", juice: "#a95fd6",
    rare: "#d69aff", good: "#63d68a"
  };
  const RARITY_INFO = [["普通", "#b8c4c9"], ["优秀", "#63d68a"], ["稀有", "#68b7ff"], ["史诗", "#d69aff"]];

  // 道具池（同 game.js ITEMS）：用于生成每日进货清单与批发价
  const ITEM_POOL = [
    { name: "史莱姆凝胶", base: 12, icon: "drop", rarity: 0 },
    { name: "柔软蝙蝠翼", base: 15, icon: "wing", rarity: 0 },
    { name: "锈蚀骨片", base: 18, icon: "bone", rarity: 0 },
    { name: "旧银币", base: 22, icon: "coin", rarity: 0 },
    { name: "月光蘑菇", base: 36, icon: "mushroom", rarity: 1 },
    { name: "精炼矿石", base: 45, icon: "ore", rarity: 1 },
    { name: "骑士徽章", base: 55, icon: "badge", rarity: 1 },
    { name: "萤光孢子", base: 48, icon: "drop", rarity: 1 },
    { name: "秘蓝水晶", base: 95, icon: "crystal", rarity: 2 },
    { name: "古代卷轴", base: 120, icon: "scroll", rarity: 2 },
    { name: "黄金雕像", base: 140, icon: "statue", rarity: 2 },
    { name: "星辉龙核", base: 260, icon: "orb", rarity: 3 },
    { name: "时沙沙漏", base: 300, icon: "hourglass", rarity: 3 },
    { name: "王者宝冠", base: 340, icon: "crown", rarity: 3 }
  ];
  const POOL_BY_NAME = Object.fromEntries(ITEM_POOL.map(item => [item.name, item]));

  // 装置（同 data/factory.json 的 machines；files 为两帧动画贴图）
  const MACHINES = [
    { id: "juicer_bat", name: "蝙蝠果汁机", cost: 800, unlockRoom: 0, feedName: "蝙蝠",
      consume: "柔软蝙蝠翼", consumePerDay: 6, feed: "bat", feedCap: 20,
      output: "bat_juice", outputPerDay: 4, premium: "bat_juice_premium", w: 48, h: 56,
      desc: "顶部的投料口直接塞活蝙蝠，罐里暗紫色的液体会自己冒泡。" },
    { id: "gel_mixer", name: "凝胶搅拌机", cost: 600, unlockRoom: 0, feedName: "史莱姆",
      consume: "史莱姆凝胶", consumePerDay: 8, feed: "slime", feedCap: 15,
      output: "gel_pudding", outputPerDay: 4, premium: null, w: 40, h: 48,
      desc: "把史莱姆凝胶打成绵密的布丁。注意：布丁偶尔会试图逃走。" },
    { id: "bone_grinder", name: "骨粉研磨机", cost: 500, unlockRoom: 1, feedName: "骷髅兵",
      consume: "锈蚀骨片", consumePerDay: 5, feed: "skeleton", feedCap: 10,
      output: "bone_meal", outputPerDay: 4, premium: null, w: 36, h: 44,
      desc: "石磨日夜转，骷髅兵进去，细腻骨粉出来。" },
    { id: "crystal_cutter", name: "水晶切割台", cost: 1500, unlockRoom: 2, feedName: "",
      consume: "秘蓝水晶", consumePerDay: 1, feed: null, feedCap: 0,
      output: "crystal_shard", outputPerDay: 2, premium: null, w: 40, h: 40,
      desc: "魔力水晶必须现切现卖，切口的光才不会跑掉。" }
  ];
  const MACHINE_BY_ID = Object.fromEntries(MACHINES.map(m => [m.id, m]));
  const MATERIAL_NAMES = [...new Set(MACHINES.map(m => m.consume))];

  // 产物（进背包的道具；base 为未含猎奇溢价的基础价）
  const PRODUCTS = {
    bat_juice:         { name: "蝙蝠果汁", icon: "drop",    rarity: 1, base: 90,  oddity: true },
    bat_juice_premium: { name: "蝙蝠特酿", icon: "drop",    rarity: 3, base: 260, oddity: true },
    gel_pudding:       { name: "凝胶布丁", icon: "drop",    rarity: 0, base: 55,  oddity: true },
    bone_meal:         { name: "骨粉",     icon: "bone",    rarity: 0, base: 40,  oddity: true },
    crystal_shard:     { name: "水晶片",   icon: "crystal", rarity: 2, base: 150, oddity: false }
  };
  const PRODUCT_BY_NAME = Object.fromEntries(Object.values(PRODUCTS).map(p => [p.name, p]));
  const PRODUCT_NAMES = Object.keys(PRODUCT_BY_NAME);

  const CLERK_NAMES = ["阿栗", "小满", "桃乐", "豆丁", "阿禾", "米粒", "可可", "阿铁", "糖糖", "布丁", "阿墨", "团子"];
  const CLERK_TRAITS = ["", "手脚麻利", "能说会道", "笑容满分"];

  // 与 game.js playSound 同款的小合成器（只保留本模块用到的音色）
  const SOUNDS = {
    ui: [[440, 0.04, 0]],
    jump: [[280, 0.05, 0], [420, 0.06, 0.04]],
    coin: [[740, 0.04, 0], [980, 0.07, 0.04]],
    sale: [[660, 0.05, 0], [880, 0.06, 0.05], [1100, 0.1, 0.11]],
    upgrade: [[330, 0.07, 0], [494, 0.07, 0.07], [660, 0.07, 0.14], [880, 0.15, 0.21]],
    empty: [[130, 0.09, 0]],
    portal: [[220, 0.1, 0], [440, 0.1, 0.08], [660, 0.16, 0.16]],
    clear: [[440, 0.08, 0], [554, 0.08, 0.08], [660, 0.16, 0.16]],
    rare: [[440, 0.07, 0], [660, 0.07, 0.07], [880, 0.12, 0.14]],
    defeat: [[160, 0.05, 0], [240, 0.08, 0.04]]
  };

  // ==================================================================
  // 运行时状态
  // ==================================================================
  let game = null;
  let canvas = null;
  let sctx = null;
  let state = null;
  let broken = false;
  let stale = false;
  let lastTs = 0;
  let lastDay = 0;
  let prevMode = "";
  let lastCustomerTimer = 0;
  let dirty = false;
  let saveClock = 0;
  let modalOpen = false;
  let modalTab = "factory";
  let modalClock = 0;
  let modalEl = null;
  let introShown = false;
  let internalDispatch = false;
  let uidSeq = 0;
  let audioContext = null;
  let nowSec = 0;
  let feedMsgAt = -99;
  let fullMsgAt = -99;
  let shelfSnapshot = [];
  const absorbs = [];        // 活体投料：怪物被吸向装置的动画
  const splashes = [];       // 落入装置时的小水花
  const images = new Map();  // 贴图缓存
  const tickFns = [];
  const drawFns = [];        // 缓冲坐标（480×270）叠加绘制
  const screenFns = [];      // 屏幕坐标（960×540）叠加绘制，用于全屏过场
  const keyFns = [];         // 按键拦截，返回 true 表示吞掉该按键
  let trackedRoom = null;    // 击杀检测：当前追踪的区域与敌人列表
  let trackedList = null;
  const tracked = new Map();

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const randi = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const fmt = n => Math.floor(n).toLocaleString("zh-CN");
  const escapeHTML = value => String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const nextUid = () => Date.now() * 1000 + (uidSeq++ % 1000);  // 时间戳 uid，避免与游戏内计数器撞号

  function defaultState() {
    return {
      v: 1,
      unlocked: [false, false, false],
      rooms: {},                                   // 区域序号 -> { slots: [machine|null, machine|null] }
      rep: 0,                                      // 猎奇口碑 0~1 → 制品溢价 ×1.4 ~ ×1.8
      repTier: 0,
      soldYesterday: 0,
      clerks: [],                                  // { name, skill, timer }
      wholesale: null,                             // { day, list }
      ledger: { produced: 0, fed: 0, sold: 0, revenue: 0, wages: 0, materials: 0 }
    };
  }
  function newMachine(def) {
    return { def: def.id, level: 1, feed: 0, stock: {}, autoBuy: true, lastOutput: 0, lastPremium: 0, lastRatio: 1 };
  }
  function roomState(idx) {
    if (!state.rooms[idx]) state.rooms[idx] = { slots: [null, null] };
    return state.rooms[idx];
  }

  // ---------- 读取游戏状态的小工具（与 game.js 的同名函数保持一致） ----------
  const bonus = key => (game.town && game.town.bonus && game.town.bonus[key]) || 0;
  const invCap = () => 24 + bonus("inv");
  const shelfCap = () => (SHOP_TIER_SLOTS[game.shopTier] || 4) + bonus("shelf");
  const priceBonus = () => (game.town && game.town.bonus && game.town.bonus.price) || 1;
  const popGain = () => (game.town && game.town.bonus && game.town.bonus.popGain) || 1;
  const oddityMul = () => 1.4 + 0.4 * state.rep;
  const clerkMax = () => CLERK_MAX_BY_TIER[game.shopTier] || 0;
  const hireCost = () => CLERK_BASE_COST + state.clerks.length * CLERK_STEP_COST;
  const wholesalePrice = name => Math.max(1, Math.round((POOL_BY_NAME[name]?.base || 10) * WHOLESALE));
  const pitchInterval = clerk => [0, 34, 26, 18][clerk.skill] * (0.85 + Math.random() * 0.3);
  const stockTotal = m => Object.values(m.stock).reduce((a, b) => a + b, 0);
  // 可选钩子：若 game.js 暴露了 window.MyDungeon.refreshPanel（见 docs/扩展模块说明.md 第六节），
  // 改动背包 / 货架后立即刷新本体侧面板；没暴露时静默跳过（面板会在本体下一次刷新时更新）。
  const refreshGamePanel = () => { if (typeof window.MyDungeon?.refreshPanel === "function") window.MyDungeon.refreshPanel(); };
  const countItem = name => game.inventory.filter(item => item.name === name).length;
  function removeItems(name, n) {
    for (let i = game.inventory.length - 1; i >= 0 && n > 0; i--) {
      if (game.inventory[i].name === name) { game.inventory.splice(i, 1); n--; }
    }
  }
  function makeProduct(id) {
    const p = PRODUCTS[id];
    return { uid: nextUid(), name: p.name, icon: p.icon, rarity: p.rarity, base: Math.round(p.base * (p.oddity ? oddityMul() : 1)) };
  }

  // ==================================================================
  // 存档（独立于主存档）
  // ==================================================================
  function loadState() {
    state = defaultState();
    if (!game.hadSave) return;                    // 主存档不存在 → 扩展状态一并重置
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || saved.v !== 1) return;
      state.unlocked = [0, 1, 2].map(i => saved.unlocked?.[i] === true);
      state.rep = clamp(Number(saved.rep) || 0, 0, 1);
      state.repTier = clamp(Number(saved.repTier) | 0, 0, 2);
      state.soldYesterday = Math.max(0, Number(saved.soldYesterday) | 0);
      state.clerks = (Array.isArray(saved.clerks) ? saved.clerks : []).filter(c => c && typeof c.name === "string").slice(0, 6).map(c => ({
        name: c.name, skill: clamp(Number(c.skill) | 0 || 1, 1, 3), timer: Math.max(1, Number(c.timer) || 20)
      }));
      for (const key of Object.keys(saved.rooms || {})) {
        const idx = Number(key);
        if (!(idx >= 0 && idx <= 2)) continue;
        const rs = roomState(idx);
        (saved.rooms[key].slots || []).slice(0, 2).forEach((m, i) => {
          if (!m || !MACHINE_BY_ID[m.def]) return;
          const def = MACHINE_BY_ID[m.def];
          const stock = {};
          for (const [pid, n] of Object.entries(m.stock || {})) if (PRODUCTS[pid] && n > 0) stock[pid] = clamp(Number(n) | 0, 0, STOCK_CAP);
          rs.slots[i] = {
            def: m.def, level: clamp(Number(m.level) | 0 || 1, 1, 3), feed: clamp(Number(m.feed) | 0, 0, def.feedCap),
            stock, autoBuy: m.autoBuy !== false, lastOutput: Math.max(0, Number(m.lastOutput) | 0), lastPremium: 0, lastRatio: 1
          };
        });
      }
      state.ledger = { ...state.ledger, ...(saved.ledger || {}) };
      const w = saved.wholesale;
      if (w && Array.isArray(w.list)) {
        state.wholesale = { day: Number(w.day) | 0, list: w.list.filter(g => g && typeof g.name === "string" && g.price > 0 && g.stock > 0).map(g => ({ ...g })) };
      }
    } catch (error) {
      state = defaultState();
    }
  }
  function saveState() {
    if (!state) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (error) { /* 浏览器禁止存储时静默 */ }
    dirty = false;
  }
  const markDirty = () => { dirty = true; };

  // ==================================================================
  // 消息与音效（复刻 game.js 的 addMessage / playSound 效果）
  // ==================================================================
  function msg(text, type = "info") {
    if (!game || !Array.isArray(game.messages)) return;
    game.messages.push({ text, type, time: Date.now() });
    if (game.messages.length > 30) game.messages.shift();
    const log = document.getElementById("messageLog");
    if (log) log.innerHTML = game.messages.slice(-4).reverse().map(m => `<div class="log-${["info", "good", "bad", "gold", "rare"].includes(m.type) ? m.type : "info"}">${escapeHTML(m.text)}</div>`).join("");
  }
  function unlockAudio() {
    if (!audioContext) {
      try { audioContext = new (window.AudioContext || window.webkitAudioContext)(); } catch (error) { audioContext = null; }
    }
    if (audioContext && audioContext.state === "suspended") audioContext.resume().catch(() => {});
  }
  function sound(name) {
    if (!game?.sound || !audioContext) return;
    for (const [frequency, duration, delay] of SOUNDS[name] || SOUNDS.ui) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = name === "portal" ? "triangle" : "square";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.025, audioContext.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + delay + duration);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(audioContext.currentTime + delay);
      oscillator.stop(audioContext.currentTime + delay + duration);
    }
  }

  // ==================================================================
  // 贴图
  // ==================================================================
  function loadImage(src) {
    let entry = images.get(src);
    if (!entry) {
      const img = new Image();
      img.src = src;
      entry = { img, done: false };
      images.set(src, entry);
      img.onload = () => { entry.done = true; };
      if (img.complete && img.naturalWidth) entry.done = true;
    }
    return entry;
  }
  const machineFrames = id => [loadImage(`assets/props/factory/${id}_0.png`), loadImage(`assets/props/factory/${id}_1.png`)];

  // ==================================================================
  // 场景化贴图：把外部像素图压进当前场景的色温里
  // 机器/店员原本是直接画在最上层的，拿不到 HD-2D 的调色与雾，
  // 纯黑描边 + 高饱和色会像“贴纸”。这里一次性烘焙：
  //   降对比/降饱和 → 冷色环境光 → 底部环境遮蔽
  // 再在脚下补一层接地阴影，避免悬空。
  // ==================================================================
  const styledCache = new Map();
  function styledFrame(entry, mode = "dungeon") {
    if (!entry || !entry.done || !entry.img?.naturalWidth) return null;
    const key = entry.img.src + "|" + mode;
    const hit = styledCache.get(key);
    if (hit && hit.source === entry.img) return hit;
    const w = entry.img.naturalWidth, h = entry.img.naturalHeight;
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const g = cv.getContext("2d");
    if (!g) return null;
    g.imageSmoothingEnabled = false;
    // 压掉纯黑描边：contrast 以 0.5 为轴，0.78 会把 #000 抬到约 #1c1c1c
    if ("filter" in g) g.filter = "contrast(0.78) saturate(0.78) brightness(1.04)";
    g.drawImage(entry.img, 0, 0);
    g.filter = "none";
    // 再把“最黑的那层”整体抬成场景暗部色：黑描边 → 冷蓝/暖褐，不再像贴纸边
    const dark = document.createElement("canvas");
    dark.width = w; dark.height = h;
    const dg = dark.getContext("2d");
    if (dg) {
      dg.imageSmoothingEnabled = false;
      dg.drawImage(entry.img, 0, 0);
      dg.globalCompositeOperation = "source-in";
      dg.fillStyle = mode === "dungeon" ? "#1b2434" : "#2b2119";
      dg.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "lighten";
      g.drawImage(dark, 0, 0);
    }
    g.globalCompositeOperation = "source-atop";
    // 环境色：地牢偏冷蓝，城镇/室内偏暖
    g.fillStyle = mode === "dungeon" ? "rgba(58,76,116,0.12)" : "rgba(255,186,112,0.08)";
    g.fillRect(0, 0, w, h);
    // 底部压暗，假装有一点点环境遮蔽
    const shade = g.createLinearGradient(0, h * 0.58, 0, h);
    shade.addColorStop(0, "rgba(4,7,15,0)");
    shade.addColorStop(1, "rgba(4,7,15,0.26)");
    g.fillStyle = shade;
    g.fillRect(0, h * 0.58, w, h * 0.42);
    g.globalCompositeOperation = "source-over";
    styledCache.set(key, { source: entry.img, canvas: cv, silhouette: dark });
    return styledCache.get(key);
  }

  // 正面像素图在侧视场景里容易“贴”：往右挤出一条暗侧面，再补落地影
  function drawStyledProp(ctx, styled, dx, dy, w, h, depth = 4) {
    if (!ctx || !styled) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (styled.silhouette) {
      ctx.globalAlpha = 0.42;
      ctx.drawImage(styled.silhouette, Math.round(dx + depth), Math.round(dy + 1));
      ctx.globalAlpha = 0.16;
      ctx.drawImage(styled.silhouette, Math.round(dx + depth + 3), Math.round(dy + 3));
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(styled.canvas, dx, dy, w, h);
    ctx.restore();
  }

  function drawContactShadow(ctx, cx, baseY, w, strength = 0.5) {
    if (!ctx) return;
    ctx.save();
    ctx.translate(cx, baseY + 1);
    ctx.scale(1, 0.24);
    const r = Math.max(8, w * 0.66);
    const grad = ctx.createRadialGradient(0, 0, r * 0.12, 0, 0, r);
    grad.addColorStop(0, `rgba(3,5,12,${strength})`);
    grad.addColorStop(0.55, `rgba(3,5,12,${strength * 0.4})`);
    grad.addColorStop(1, "rgba(3,5,12,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ==================================================================
  // 接入与主循环
  // ==================================================================
  let booted = false;
  function boot(detail) {
    game = detail.game;
    canvas = detail.canvas;
    sctx = canvas.getContext("2d");
    stale = false;
    broken = false;
    dirty = false;
    loadState();
    lastDay = game.day;
    prevMode = game.mode;
    lastCustomerTimer = game.customerTimer || 0;
    shelfSnapshot = oddityUids();
    if (game.bestClear >= 1) state.unlocked = [true, true, true];
    if (!state.wholesale || state.wholesale.day !== game.day) rollWholesale();
    for (const m of MACHINES) machineFrames(m.id);
    loadImage("assets/sprites/npcs/npc_clerk.png");
    injectStyles();
    // 重复接入（例如「开始新游戏」后本体重新派发事件）：只换 game 引用，不重复注册监听、循环与面板 DOM
    if (booted) {
      console.info("[economy.js] 已重新接入新一局游戏");
      return;
    }
    booted = true;
    buildModal();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", unlockAudio, true);
    window.addEventListener("beforeunload", saveState);
    document.addEventListener("visibilitychange", () => { if (document.hidden) saveState(); });
    requestAnimationFrame(frame);
    console.info("[economy.js] 已接入：F 工坊 · G 进货/店员");
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!game || broken) return;
    const dt = clamp((ts - lastTs) / 1000 || 0, 0, 0.1);
    lastTs = ts;
    nowSec = ts / 1000;
    try {
      tick(dt);
      draw();
    } catch (error) {
      broken = true;
      modalOpen = false;
      if (modalEl) modalEl.hidden = true;
      console.error("[economy.js] 运行出错，扩展已自动停用（不影响本体）：", error);
    }
  }

  // 开始新游戏后 game.js 会换一个新的 game 对象，这里的引用就失效了
  function checkStale() {
    if (stale) return true;
    if (game.mode !== "title") return false;
    const node = document.getElementById("areaText");
    if (node && node.textContent && node.textContent !== "我的地下城") {
      stale = true;
      state = defaultState();
      try { saveState(); } catch (error) { /* 忽略 */ }
      if (modalEl) modalEl.hidden = true;
      console.warn("[economy.js] 检测到「开始新游戏」，扩展状态已重置；刷新页面后扩展重新接入。");
    }
    return stale;
  }

  function tick(dt) {
    if (checkStale()) return;
    const running = !game.paused && !game.helpOpen && game.mode !== "title" && game.mode !== "dead";

    // 开局提示（每次会话第一次进城）
    if (!introShown && game.mode === "town" && !game.paused) {
      introShown = true;
      msg("新手上路：大门旁多了一个地洞，走过去按 S / ↓ 跳进去。按 F 打开工坊，按 G 进货、雇佣店员。", "info");
    }

    // 新的一天：装置结算、工资、口碑、进货清单
    if (game.day !== lastDay && game.mode !== "title") {
      lastDay = game.day;
      onNewDay();
    }

    // 区域通关 → 解锁建造位
    if (game.mode === "dungeon" && game.dungeon) {
      const idx = game.dungeon.room;
      const room = game.dungeon.rooms[idx];
      if (room && room.cleared && idx < 3 && !state.unlocked[idx]) {
        state.unlocked[idx] = true;
        roomState(idx);
        msg(`区域 ${idx + 1} 已征服！这里可以建造制造厂了（按 F 打开工坊）。`, "rare");
        sound("rare");
        saveState();
      }
      trackKills();
    } else {
      trackedRoom = null;
      trackedList = null;
    }

    // 吸入动画
    for (let i = absorbs.length - 1; i >= 0; i--) {
      absorbs[i].t += dt;
      if (absorbs[i].t >= 0.45) { addSplash(absorbs[i]); absorbs.splice(i, 1); }
    }
    for (let i = splashes.length - 1; i >= 0; i--) {
      splashes[i].t += dt;
      if (splashes[i].t >= 0.3) splashes.splice(i, 1);
    }

    // 店员与货架（只在城里、未暂停时）
    if (running && game.mode === "town") {
      clerkTraffic();
      clerkSales(dt);
      trackOdditySales();
    } else {
      shelfSnapshot = oddityUids();
    }

    if (modalOpen) {
      modalClock += dt;
      if (modalClock >= 0.5) { modalClock = 0; renderModal(); }
    }

    saveClock += dt;
    if (saveClock >= 5) { saveClock = 0; if (dirty) saveState(); }

    for (const fn of tickFns) fn(dt);
  }

  // ---------- 击杀检测：敌人 active 由 true 变 false = 被玩家击杀 ----------
  function trackKills() {
    const idx = game.dungeon.room;
    const list = game.enemies;
    if (trackedRoom !== idx || trackedList !== list) {
      trackedRoom = idx;
      trackedList = list;
      tracked.clear();
      for (const e of list) tracked.set(e, e.active);
      return;
    }
    for (const e of list) {
      const prev = tracked.get(e);
      if (prev === undefined) { tracked.set(e, e.active); continue; }
      if (prev && !e.active) {
        tracked.set(e, false);
        onKill(e, idx);
      }
    }
  }
  function onKill(enemy, roomIdx) {
    const rs = state.rooms[roomIdx];
    if (!rs) return;
    rs.slots.forEach((m, i) => {
      if (!m) return;
      const def = MACHINE_BY_ID[m.def];
      if (def.feed !== enemy.type) return;
      if (m.feed >= def.feedCap) {
        if (nowSec - fullMsgAt > 6) { fullMsgAt = nowSec; msg(`${def.name}已经装满了（${def.feedCap}/${def.feedCap}），明天清早再来喂。`, "info"); }
        return;
      }
      m.feed++;
      state.ledger.fed++;
      absorbs.push({ sx: (enemy.x + enemy.w / 2) / PX, sy: (enemy.y + enemy.h / 2) / PX, tx: ROOM_SLOTS[i] / PX, ty: (GROUND_Y - def.h) / PX + 8, t: 0 });
      if (nowSec - feedMsgAt > 1.5) {
        feedMsgAt = nowSec;
        msg(`${def.feedName}被吸进了${def.name}（${m.feed}/${def.feedCap}），今日产量 +${Math.round(m.feed * FEED_BONUS * 100)}%。`, "rare");
      }
      markDirty();
    });
  }

  // ==================================================================
  // 每日结算
  // ==================================================================
  function produce(m) {
    const def = MACHINE_BY_ID[m.def];
    const mul = LEVEL_MUL[m.level - 1];
    const need = Math.ceil(def.consumePerDay * mul);
    const have = countItem(def.consume);
    let used = Math.min(have, need);
    let spent = 0;
    let bought = 0;
    if (m.autoBuy && used < need) {
      const missing = need - used;
      const cost = missing * wholesalePrice(def.consume);
      if (game.gold >= cost) { game.gold -= cost; spent += cost; state.ledger.materials += cost; bought = missing; used = need; }
    }
    removeItems(def.consume, Math.min(have, need));
    const ratio = need ? used / need : 1;
    const bonusMul = 1 + m.feed * FEED_BONUS;
    const n = Math.round(def.outputPerDay * mul * bonusMul * ratio);
    let premium = 0;
    if (def.premium && m.feed >= def.feedCap && ratio >= 1 && Math.random() < 0.25) premium = 1;
    if (n > 0) { m.stock[def.output] = Math.min(STOCK_CAP, (m.stock[def.output] || 0) + n); state.ledger.produced += n; }
    if (premium) { m.stock[def.premium] = Math.min(STOCK_CAP, (m.stock[def.premium] || 0) + 1); state.ledger.produced += 1; }
    m.lastOutput = n;
    m.lastPremium = premium;
    m.lastRatio = ratio;
    const fed = m.feed;
    m.feed = 0;                                   // 投进去的怪物当天就被榨完了
    const out = PRODUCTS[def.output].name;
    let line;
    if (n || premium) {
      line = `${def.name}产出${out}×${n}${premium ? `、${PRODUCTS[def.premium].name}×1（满仓特酿）` : ""}`;
      if (fed) line += `（投料 ${fed} 只，+${Math.round(fed * FEED_BONUS * 100)}%）`;
    } else line = `${def.name}今天没有产出（缺${def.consume}${!m.autoBuy && !have ? "，可开启自动补料" : ""}）`;
    if (ratio < 1 && ratio > 0) line += "，原料不足只开了一部分";
    return { line, spent, bought };
  }

  function onNewDay() {
    const lines = [];
    let spent = 0;
    for (const rs of Object.values(state.rooms)) {
      for (const m of rs.slots) {
        if (!m) continue;
        const result = produce(m);
        lines.push(result.line);
        spent += result.spent;
      }
    }
    // 店员工资
    const wages = state.clerks.length * WAGE;
    if (wages) {
      if (game.gold >= wages) {
        game.gold -= wages; spent += wages; state.ledger.wages += wages;
      } else {
        const quitters = [];
        while (state.clerks.length && game.gold < state.clerks.length * WAGE) quitters.unshift(state.clerks.pop());
        const paid = state.clerks.length * WAGE;
        game.gold -= paid; spent += paid; state.ledger.wages += paid;
        lines.push(`发不出工资，${quitters.map(c => c.name).join("、")} 辞职了`);
      }
    }
    if (lines.length) msg(`【工坊日报】${lines.join("；")}${spent ? `。支出 ${spent} 金币` : ""}`, "info");

    // 猎奇口碑：有卖出就涨，整天有货却没人买就回落
    if (state.soldYesterday > 0) {
      state.rep = Math.min(1, Math.round((state.rep + 0.1) * 100) / 100);
      const tier = state.rep >= 1 ? 2 : state.rep >= 0.5 ? 1 : 0;
      if (tier > state.repTier) {
        state.repTier = tier;
        msg(tier === 2 ? "全城都在排队买蝙蝠果汁！猎奇口碑登顶，制品溢价 ×1.8。" : "城里开始流传你的猎奇美食，制品溢价升至 ×1.6。", "good");
      }
    } else if (state.rep > 0 && game.shelf.some(e => e?.item && PRODUCT_BY_NAME[e.item.name]?.oddity)) {
      state.rep = Math.max(0, Math.round((state.rep - 0.05) * 100) / 100);
      state.repTier = state.rep >= 1 ? 2 : state.rep >= 0.5 ? 1 : 0;
    }
    state.soldYesterday = 0;
    shelfSnapshot = oddityUids();

    rollWholesale();
    for (const c of state.clerks) c.timer = pitchInterval(c);
    saveState();
  }

  // ==================================================================
  // 进货
  // ==================================================================
  function goods(template, diff, stock, material) {
    const base = Math.round(template.base * diff);
    const sale = !material && Math.random() < 0.18;
    return { name: template.name, icon: template.icon, rarity: template.rarity, base, price: Math.max(1, Math.round(base * WHOLESALE * (sale ? 0.45 : 1))), stock, sale, material: !!material };
  }
  function rollWholesale() {
    const diff = 1 + (game.difficulty - 1) * 0.08;
    const list = [];
    for (const name of MATERIAL_NAMES) list.push(goods(POOL_BY_NAME[name], diff, randi(10, 20), true));
    const used = new Set(MATERIAL_NAMES);
    const count = randi(6, 10);
    let guard = 0;
    while (list.length - MATERIAL_NAMES.length < count && guard++ < 300) {
      const roll = Math.random();
      const rarity = roll < 0.58 ? 0 : roll < 0.84 ? 1 : roll < 0.96 ? 2 : 3;
      const t = pick(ITEM_POOL.filter(i => i.rarity === rarity));
      if (used.has(t.name)) continue;
      used.add(t.name);
      list.push(goods(t, diff, rarity >= 3 ? 1 : randi(2, 6), false));
    }
    if (game.shopTier >= 2 && Math.random() < 0.35) list.push({ name: "Switch 掌机", icon: "console", rarity: 2, base: 1800, price: 990, stock: 1, sale: false, material: false, console: true });
    state.wholesale = { day: game.day, list };
  }
  function buyGoods(index, qty) {
    const g = state.wholesale?.list[index];
    if (!g) return;
    const space = invCap() - game.inventory.length;
    const n = Math.max(0, Math.min(qty, g.stock, space, Math.floor(game.gold / g.price)));
    if (!n) {
      msg(space <= 0 ? "背包已满，买不下了。" : game.gold < g.price ? "金币不够。" : "今天的库存卖完了。", "bad");
      sound("empty");
      return;
    }
    game.gold -= n * g.price;
    g.stock -= n;
    for (let k = 0; k < n; k++) game.inventory.push({ uid: nextUid(), name: g.name, icon: g.icon, rarity: g.rarity, base: g.base });
    msg(`进货 ${g.name} ×${n}，支出 ${n * g.price} 金币。去「店铺」页签上架即可转卖。`, "info");
    sound("coin");
    saveState();
    refreshGamePanel();
  }
  function listAllProducts() {
    let n = 0;
    let full = false;
    for (let i = game.inventory.length - 1; i >= 0; i--) {
      const item = game.inventory[i];
      if (!PRODUCT_BY_NAME[item.name]) continue;
      if (game.shelf.length >= shelfCap()) { full = true; break; }
      game.inventory.splice(i, 1);
      game.shelf.push({ id: nextUid(), item, factor: 1, price: Math.max(1, Math.round(item.base)) });
      n++;
    }
    if (n) msg(`已把 ${n} 件加工品按标价上架${full ? "（货架已满，其余留在背包）" : ""}。`, "good");
    else msg(full ? "货架已满，先腾个位置。" : "背包里没有加工品，先去工坊收取吧。", "bad");
    if (n) sound("ui"); else sound("empty");
    saveState();
    refreshGamePanel();
  }

  // ==================================================================
  // 店员
  // ==================================================================
  function hireClerk() {
    if (state.clerks.length >= clerkMax()) { msg("店铺规模不够，升级店铺后才能雇佣更多店员。", "bad"); sound("empty"); return; }
    const cost = hireCost();
    if (game.gold < cost) { msg(`雇佣店员需要 ${cost} 金币。`, "bad"); sound("empty"); return; }
    game.gold -= cost;
    const used = new Set(state.clerks.map(c => c.name));
    const name = pick(CLERK_NAMES.filter(n => !used.has(n))) || pick(CLERK_NAMES);
    const skill = randi(1, 3);
    const clerk = { name, skill, timer: 0 };
    clerk.timer = pitchInterval(clerk);
    state.clerks.push(clerk);
    msg(`${name} 入职了！${CLERK_TRAITS[skill]}（客流 +15%，日薪 ${WAGE} 金币）。`, "good");
    sound("upgrade");
    saveState();
  }
  function fireClerk(index) {
    const clerk = state.clerks.splice(index, 1)[0];
    if (!clerk) return;
    msg(`${clerk.name} 收拾东西离开了店铺。`, "info");
    sound("ui");
    saveState();
  }
  function clerkTraffic() {
    if (!state.clerks.length) return;
    const t = game.customerTimer;
    // 游戏刚把客流计时器重置为一个较大的值 → 按店员数缩短等待时间
    if (t > lastCustomerTimer + 1 && t > 2.5) game.customerTimer = Math.max(2.5, t / (1 + SALE_BONUS_PER_CLERK * state.clerks.length));
    lastCustomerTimer = game.customerTimer;
  }
  function clerkSales(dt) {
    if (!state.clerks.length) return;
    for (const c of state.clerks) {
      c.timer -= dt;
      if (c.timer > 0) continue;
      c.timer = pitchInterval(c);
      if (!game.shelf.length) return;
      const entry = pick(game.shelf);
      const price = sellEntry(entry);
      if (!price) continue;
      msg(`店员${c.name}把 ${entry.item.name} 卖给了熟客，收入 ${price} 金币。`, "gold");
      sound("sale");
      markDirty();
    }
  }
  // 模拟一次成交（等价于 game.js resolveCustomer 的成交分支）
  function sellEntry(entry) {
    const index = game.shelf.indexOf(entry);
    if (index < 0) return 0;
    game.shelf.splice(index, 1);
    const price = Math.max(1, Math.round(entry.price * priceBonus()));
    game.gold += price;
    game.stats.sales = (game.stats.sales || 0) + 1;
    game.stats.revenue = (game.stats.revenue || 0) + price;
    game.town.earned = (game.town.earned || 0) + popGain();
    state.ledger.sold++;
    state.ledger.revenue += price;
    // 经营也长经验（与 game.js resolveCustomer 一致）：赚钱=升级
    try { if (typeof window.MyDungeon?.gainXp === "function") window.MyDungeon.gainXp(4 + Math.round(price / 60)); } catch (error) { /* 旧版本本体无此挂接点 */ }
    // 猎奇品卖出的口碑由 trackOdditySales 统一按货架快照统计，这里不重复计
    studioSaleHook(entry.item);
    refreshGamePanel();
    return price;
  }
  // 等价于 game.js studioOnShelfSale：掌机与卡带卖出后的工作室反馈
  function studioSaleHook(item) {
    const st = game.town?.studio;
    if (!st) return;
    if (item.name === "Switch 掌机") {
      st.consolesSold = (st.consolesSold || 0) + 1;
      st.switchRateBonus = clamp((st.switchRateBonus || 0) + 0.002, 0, 0.15);
      st.fans = (st.fans || 0) + 1;
      game.town.earned += 3 * popGain();
      msg("城民抱回了 Switch 掌机！掌机持有率永久 +0.2%。", "good");
      return;
    }
    const release = (st.releases || []).find(r => r.itemUid === item.uid);
    if (release) {
      release.sold = (release.sold || 0) + 1;
      release.revenue = (release.revenue || 0) + Math.round(item.base * priceBonus());
      st.fans = (st.fans || 0) + 2;
      game.town.earned += 2 * popGain();
    }
  }
  function oddityUids() {
    return (game.shelf || []).filter(e => e?.item && PRODUCT_BY_NAME[e.item.name]?.oddity).map(e => e.item.uid);
  }
  function trackOdditySales() {
    const current = oddityUids();
    for (const uid of shelfSnapshot) {
      if (!current.includes(uid) && !game.inventory.some(i => i.uid === uid)) state.soldYesterday++;
    }
    shelfSnapshot = current;
  }

  // ==================================================================
  // 制造厂操作
  // ==================================================================
  function buildMachine(roomIdx, slotIdx, defId) {
    const def = MACHINE_BY_ID[defId];
    if (!def) return;
    if (!state.unlocked[roomIdx]) { msg("先清空这个区域的怪物，才能在这里建制造厂。", "bad"); sound("empty"); return; }
    const rs = roomState(roomIdx);
    if (rs.slots[slotIdx]) return;
    if (rs.slots.some(m => m && m.def === defId)) { msg(`这个区域已经有一台${def.name}了。`, "bad"); sound("empty"); return; }
    if (game.gold < def.cost) { msg(`建造${def.name}需要 ${def.cost} 金币。`, "bad"); sound("empty"); return; }
    game.gold -= def.cost;
    rs.slots[slotIdx] = newMachine(def);
    msg(def.feed ? `${def.name}在区域 ${roomIdx + 1} 建成了！在那里击杀的${def.feedName}会被自动投料。` : `${def.name}在区域 ${roomIdx + 1} 建成了！每天自动切出${PRODUCTS[def.output].name}。`, "good");
    sound("upgrade");
    saveState();
  }
  function upgradeMachine(roomIdx, slotIdx) {
    const m = roomState(roomIdx).slots[slotIdx];
    if (!m) return;
    const def = MACHINE_BY_ID[m.def];
    if (m.level >= 3) return;
    const cost = Math.round(def.cost * UPGRADE_MUL[m.level - 1]);
    if (game.gold < cost) { msg(`升级${def.name}需要 ${cost} 金币。`, "bad"); sound("empty"); return; }
    game.gold -= cost;
    m.level++;
    msg(`${def.name}升级到 Lv.${m.level}，产量 ×${LEVEL_MUL[m.level - 1]}。`, "good");
    sound("upgrade");
    saveState();
  }
  function demolishMachine(roomIdx, slotIdx) {
    const m = roomState(roomIdx).slots[slotIdx];
    if (!m) return;
    const def = MACHINE_BY_ID[m.def];
    const refund = Math.round(def.cost * 0.5);
    roomState(roomIdx).slots[slotIdx] = null;
    game.gold += refund;
    msg(`已拆除${def.name}，返还 ${refund} 金币。里面的库存与投料一并清空了。`, "info");
    sound("ui");
    saveState();
  }
  function collectMachine(roomIdx, slotIdx) {
    const m = roomState(roomIdx).slots[slotIdx];
    if (!m) return;
    let moved = 0;
    let left = 0;
    for (const pid of Object.keys(m.stock)) {
      while (m.stock[pid] > 0) {
        if (game.inventory.length >= invCap()) { left++; break; }
        game.inventory.push(makeProduct(pid));
        m.stock[pid]--;
        moved++;
      }
      if (m.stock[pid] <= 0) delete m.stock[pid];
    }
    if (!moved) msg("背包已满，先去上架或出售一些战利品。", "bad");
    else msg(`收取了 ${moved} 件制品${left ? `，还有 ${left} 件留在装置里（背包已满）` : ""}。`, "good");
    sound(moved ? "coin" : "empty");
    saveState();
    refreshGamePanel();
  }
  function toggleAutoBuy(roomIdx, slotIdx) {
    const m = roomState(roomIdx).slots[slotIdx];
    if (!m) return;
    m.autoBuy = !m.autoBuy;
    msg(`${MACHINE_BY_ID[m.def].name}自动补料已${m.autoBuy ? "开启" : "关闭"}。`, "info");
    sound("ui");
    saveState();
  }

  // ==================================================================
  // 按键
  // ==================================================================
  function onKeyDown(event) {
    if (!game || broken || stale || internalDispatch) return;
    for (const fn of keyFns) {
      let swallowed = false;
      try { swallowed = fn(event) === true; } catch (error) { console.error("[economy.js] 扩展按键处理出错：", error); }
      if (swallowed) {
        event.stopImmediatePropagation();
        event.preventDefault();
        return;
      }
    }
    const key = event.key.toLowerCase();
    if (key === "escape" && modalOpen) {
      closeModal();
      event.stopImmediatePropagation();
      event.preventDefault();
      return;
    }
    if (event.repeat) return;
    if (game.mode === "title" || game.mode === "dead" || game.battle || game.wedding || game.paused || game.helpOpen) return;
    const wants = key === "f" ? "factory" : key === "g" ? "shop" : null;
    if (!wants) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (modalOpen && modalTab === wants) closeModal();
    else openModal(wants);
  }
  function openModal(tab) {
    modalTab = tab;
    modalOpen = true;
    modalClock = 0;
    renderModal();
    if (modalEl) modalEl.hidden = false;
    sound("ui");
  }
  function closeModal() {
    modalOpen = false;
    if (modalEl) modalEl.hidden = true;
    sound("ui");
  }

  // ==================================================================
  // 面板（独立 DOM，不占用游戏的 #sidePanel）
  // ==================================================================
  function injectStyles() {
    if (document.getElementById("mdx-style")) return;
    const style = document.createElement("style");
    style.id = "mdx-style";
    style.textContent = `
#mdx-modal{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(8,6,4,.62);font-family:var(--font-pixel,"FusionPixel12","ArkPixel10",monospace);color:#f3e3b8;font-size:12px;line-height:1.75;}
#mdx-modal[hidden]{display:none;}
#mdx-modal *{box-sizing:border-box;}
.mdx-window{width:min(800px,94vw);max-height:90vh;overflow:auto;background:#211d31;border:3px solid #c9963a;box-shadow:0 0 0 3px #20150c,0 20px 60px rgba(0,0,0,.65);padding:14px 18px 16px;}
.mdx-head{display:flex;align-items:center;gap:16px;border-bottom:2px solid #514563;padding-bottom:8px;}
.mdx-head strong{font-size:24px;color:#ffe9a8;font-weight:normal;}
.mdx-gold{color:#ffd75a;}
.mdx-sub{color:#c2ad86;}
.mdx-window button{font:inherit;line-height:1.5;color:#f3e3b8;background:#3a2618;border:2px solid #c9963a;padding:3px 9px;cursor:pointer;text-align:left;}
.mdx-window button:hover:not(:disabled){background:#4a3018;color:#fff0cc;}
.mdx-window button:disabled{opacity:.4;cursor:not-allowed;}
.mdx-window button small{display:block;color:#c2ad86;font-size:12px;line-height:1.4;}
.mdx-x{margin-left:auto;}
.mdx-tabs{display:flex;gap:8px;margin:10px 0;}
.mdx-tab{color:#c2ad86;background:transparent;border-color:#514563;}
.mdx-tab.active{background:#ead9a8;border-color:#c9963a;color:#2a1f14;}
.mdx-tab.active small{color:#5a4632;}
.mdx-window kbd{display:inline-block;margin:0 2px;padding:0 5px;border:1px solid #7a5520;background:#171426;color:#fff0bd;font:inherit;line-height:1.5;}
.mdx-tab.active kbd{background:#d2bd86;color:#2a1f14;border-color:#8f6424;}
.mdx-note{color:#c2ad86;margin:4px 0 10px;}
.mdx-room{border:2px solid #514563;padding:8px 10px;margin:8px 0;background:#1a1726;}
.mdx-room.is-here{border-color:#c9963a;}
.mdx-room.is-locked{opacity:.6;}
.mdx-room h3{margin:0 0 6px;font-size:12px;font-weight:normal;color:#fff0bd;}
.mdx-room h3 small{color:#c2ad86;margin-left:8px;}
.mdx-slots{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.mdx-slot{border:1px dashed #514563;padding:8px;min-height:70px;}
.mdx-slot.is-locked{opacity:.55;}
.mdx-slot-title{color:#c2ad86;margin-bottom:4px;}
.mdx-builds{display:flex;flex-wrap:wrap;gap:6px;}
.mdx-builds button small{color:#c2ad86;}
.mdx-machine{display:flex;justify-content:space-between;gap:10px;}
.mdx-machine h4{margin:0 0 2px;font-size:12px;color:#ffd75a;font-weight:normal;}
.mdx-machine h4 em{font-style:normal;color:#f3e3b8;}
.mdx-machine p{margin:0;color:#c2ad86;}
.mdx-machine .mdx-ops{display:flex;flex-direction:column;gap:4px;flex:0 0 auto;}
.mdx-bar{display:inline-block;width:72px;height:8px;background:#0e0c14;border:1px solid #514563;vertical-align:middle;margin:0 4px;}
.mdx-bar i{display:block;height:100%;background:#a95fd6;}
.mdx-table{width:100%;border-collapse:collapse;margin-top:4px;}
.mdx-table th,.mdx-table td{padding:3px 6px;border-bottom:1px solid #514563;text-align:left;white-space:nowrap;}
.mdx-table th{color:#c2ad86;font-weight:normal;}
.mdx-table td:nth-child(3),.mdx-table td:nth-child(4){text-align:right;padding-right:22px;}
.mdx-table tr.is-sale td:first-child{color:#ffd75a;}
.mdx-table button{padding:1px 7px;}
.mdx-actions{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-top:10px;color:#c2ad86;}
.mdx-clerk{display:flex;align-items:center;gap:12px;padding:6px 0;border-bottom:1px solid #514563;}
.mdx-clerk img{width:40px;height:56px;image-rendering:pixelated;}
.mdx-clerk strong{color:#fff0bd;font-weight:normal;margin-right:6px;}
.mdx-clerk small{color:#c2ad86;margin-left:8px;}
.mdx-stars{color:#ffd75a;letter-spacing:2px;}
.mdx-empty{color:#c2ad86;}
.mdx-block{border:2px solid #514563;padding:8px 10px;margin:8px 0;background:#1a1726;}
.mdx-block h3{margin:0 0 4px;font-size:12px;font-weight:normal;color:#fff0bd;}
`;
    document.head.appendChild(style);
  }
  function buildModal() {
    modalEl = document.createElement("div");
    modalEl.id = "mdx-modal";
    modalEl.hidden = true;
    modalEl.innerHTML = `<div class="mdx-window" role="dialog" aria-label="工坊与商栈"></div>`;
    modalEl.addEventListener("pointerdown", event => { if (event.target === modalEl) closeModal(); });
    modalEl.addEventListener("click", onModalClick);
    document.body.appendChild(modalEl);
  }
  function onModalClick(event) {
    const button = event.target.closest("button[data-mdx]");
    if (!button) return;
    unlockAudio();
    const act = button.dataset.mdx;
    const room = Number(button.dataset.room);
    const slot = Number(button.dataset.slot);
    if (act === "close") closeModal();
    else if (act === "tab") { modalTab = button.dataset.tab; sound("ui"); }
    else if (act === "build") buildMachine(room, slot, button.dataset.def);
    else if (act === "upgrade") upgradeMachine(room, slot);
    else if (act === "demolish") demolishMachine(room, slot);
    else if (act === "collect") collectMachine(room, slot);
    else if (act === "auto") toggleAutoBuy(room, slot);
    else if (act === "buy") buyGoods(Number(button.dataset.index), Number(button.dataset.n) || 1);
    else if (act === "listall") listAllProducts();
    else if (act === "hire") hireClerk();
    else if (act === "fire") fireClerk(Number(button.dataset.index));
    renderModal();
  }

  function areaLabel() {
    if (game.mode === "dungeon" && game.dungeon) return `地下城 · 区域 ${game.dungeon.room + 1}`;
    return `星落镇 · 第 ${game.day} 天`;
  }
  function renderModal() {
    if (!modalEl || !modalOpen) return;
    const win = modalEl.firstElementChild;
    const tabs = [["factory", "工坊", "F"], ["shop", "进货 · 店员", "G"]];
    const body = modalTab === "factory" ? factoryHTML() : shopHTML();
    win.innerHTML = `
      <div class="mdx-head"><strong>工坊与商栈</strong><span class="mdx-gold">◆ ${fmt(game.gold)} 金币</span><span class="mdx-sub">${areaLabel()}</span><button type="button" class="mdx-x" data-mdx="close">关闭 <kbd>ESC</kbd></button></div>
      <div class="mdx-tabs">${tabs.map(([id, name, key]) => `<button type="button" class="mdx-tab ${modalTab === id ? "active" : ""}" data-mdx="tab" data-tab="${id}">${name} <kbd>${key}</kbd></button>`).join("")}</div>
      ${body}`;
  }

  function slotHTML(idx, s) {
    const rs = state.rooms[idx];
    const m = rs?.slots[s];
    const locked = !state.unlocked[idx];
    if (locked) return `<div class="mdx-slot is-locked"><div class="mdx-slot-title">建造位 ${s + 1}</div>清空本区域怪物后解锁</div>`;
    if (!m) {
      const options = MACHINES.filter(def => state.unlocked[def.unlockRoom] && !rs.slots.some(x => x && x.def === def.id));
      return `<div class="mdx-slot"><div class="mdx-slot-title">建造位 ${s + 1} · 空置</div>
        <div class="mdx-builds">${options.length ? options.map(def => `<button type="button" data-mdx="build" data-room="${idx}" data-slot="${s}" data-def="${def.id}" ${game.gold < def.cost ? "disabled" : ""}>${def.name}<small>${fmt(def.cost)} G · 日产 ${PRODUCTS[def.output].name}×${def.outputPerDay}${def.feed ? ` · 投料 ${def.feedName}` : ""}</small></button>`).join("") : `<span class="mdx-empty">本区域能建的装置都建满了</span>`}</div></div>`;
    }
    const def = MACHINE_BY_ID[m.def];
    const stock = Object.entries(m.stock).map(([pid, n]) => `${PRODUCTS[pid].name}×${n}`).join("、") || "空";
    const upCost = m.level < 3 ? Math.round(def.cost * UPGRADE_MUL[m.level - 1]) : 0;
    const pct = Math.round(m.feed * FEED_BONUS * 100);
    return `<div class="mdx-slot">
      <div class="mdx-machine">
        <div>
          <h4><em>${def.name}</em> Lv.${m.level}${m.level < 3 ? ` <small>产量 ×${LEVEL_MUL[m.level - 1]}</small>` : ""}</h4>
          <p>${def.feed ? `投料 <span class="mdx-bar"><i style="width:${Math.round(m.feed / def.feedCap * 100)}%"></i></span>${m.feed}/${def.feedCap}（今日 +${pct}%）<br>` : ""}库存：${stock}<br>上次产出：${m.lastOutput ? `+${m.lastOutput}${m.lastPremium ? " +特酿×1" : ""}` : "—"} · 每日耗 ${def.consume}×${Math.ceil(def.consumePerDay * LEVEL_MUL[m.level - 1])}</p>
        </div>
        <div class="mdx-ops">
          <button type="button" data-mdx="collect" data-room="${idx}" data-slot="${s}" ${stockTotal(m) ? "" : "disabled"}>收取制品</button>
          <button type="button" data-mdx="upgrade" data-room="${idx}" data-slot="${s}" ${m.level < 3 && game.gold >= upCost ? "" : "disabled"}>${m.level < 3 ? `升级 ${upCost} G` : "已满级"}</button>
          <button type="button" data-mdx="auto" data-room="${idx}" data-slot="${s}">自动补料：${m.autoBuy ? "开" : "关"}</button>
          <button type="button" data-mdx="demolish" data-room="${idx}" data-slot="${s}">拆除 +${Math.round(def.cost * 0.5)} G</button>
        </div>
      </div></div>`;
  }
  function factoryHTML() {
    const order = [0, 1, 2];
    const current = game.mode === "dungeon" && game.dungeon ? game.dungeon.room : -1;
    if (current >= 0 && current <= 2) order.sort((a, b) => (b === current) - (a === current));
    const built = Object.values(state.rooms).reduce((n, rs) => n + rs.slots.filter(Boolean).length, 0);
    const total = Object.values(state.rooms).reduce((n, rs) => n + rs.slots.reduce((s, m) => s + (m ? stockTotal(m) : 0), 0), 0);
    return `<div class="mdx-note">通关一个区域后，那里会解锁 2 个建造位。装置每天清晨结算：消耗原料 → 产出制品；在该区域击杀对应怪物会被直接吸进装置，每只让当天产量 +5%。原料优先用背包里的，不够时按批发价自动补货。
      ${built ? ` 已建 ${built} 台 · 待收取 ${total} 件（累计投料 ${state.ledger.fed} 只，累计产出 ${state.ledger.produced} 件）` : ""}</div>
      ${order.map(idx => `<section class="mdx-room ${idx === current ? "is-here" : ""} ${state.unlocked[idx] ? "" : "is-locked"}"><h3>区域 ${idx + 1} · ${ROOM_NAMES[idx]}<small>${idx === current ? "你在这里" : state.unlocked[idx] ? "已解锁" : "尚未通关"}</small></h3><div class="mdx-slots">${slotHTML(idx, 0)}${slotHTML(idx, 1)}</div></section>`).join("")}`;
  }
  function shopHTML() {
    const list = state.wholesale?.list || [];
    const products = game.inventory.filter(i => PRODUCT_BY_NAME[i.name]).length;
    const clerks = state.clerks.map((c, i) => `<div class="mdx-clerk"><img src="assets/sprites/npcs/npc_clerk.png" alt=""><div><strong>${escapeHTML(c.name)}</strong><span class="mdx-stars">${"★".repeat(c.skill)}</span><small>${CLERK_TRAITS[c.skill]} · 约 ${Math.round([0, 34, 26, 18][c.skill])} 秒推销一次</small></div><button type="button" data-mdx="fire" data-index="${i}">解雇</button></div>`).join("");
    return `
      <div class="mdx-block"><h3>店铺 · 货架 ${game.shelf.length}/${shelfCap()} · 背包 ${game.inventory.length}/${invCap()}</h3>
        <div class="mdx-note" style="margin:0">猎奇口碑 ${"★".repeat(state.repTier)}${"☆".repeat(2 - state.repTier)} · 加工品溢价 <span class="mdx-gold">×${oddityMul().toFixed(2)}</span>（制品卖出越多口碑越高）。${products ? `背包里有 ${products} 件加工品。` : ""}</div>
        <div class="mdx-actions" style="margin-top:6px"><button type="button" data-mdx="listall" ${products ? "" : "disabled"}>一键上架背包里的加工品</button><span>在游戏的「店铺」页签可以调价、下架</span></div>
      </div>
      <div class="mdx-block"><h3>店员 ${state.clerks.length}/${clerkMax()} · 日薪 ${WAGE} G / 人</h3>
        <div class="mdx-note" style="margin:0">每名店员让客流 +15%，并定期把货架上的商品按标价卖给熟客。清晨发工资，发不出工资的店员会离职。${clerkMax() < 6 ? "升级店铺可以雇佣更多店员。" : ""}</div>
        ${clerks || `<p class="mdx-empty">还没有店员，一个人守店真辛苦。</p>`}
        <div class="mdx-actions"><button type="button" data-mdx="hire" ${state.clerks.length < clerkMax() && game.gold >= hireCost() ? "" : "disabled"}>雇佣店员（${hireCost()} G）</button>${state.clerks.length >= clerkMax() ? `<span class="mdx-empty">已达当前店铺上限</span>` : ""}</div>
      </div>
      <div class="mdx-block"><h3>今日批发清单（第 ${game.day} 天）</h3>
        <div class="mdx-note" style="margin:0">批发价 = 基础价 ×55%，<span class="mdx-gold">★</span> 为今日特价。买进的货进背包，到「店铺」页签上架转卖；前四行是制造厂原料。</div>
        ${list.length ? `<table class="mdx-table"><thead><tr><th>商品</th><th>品质</th><th>批发价</th><th>一般售价</th><th>今日库存</th><th></th></tr></thead><tbody>${list.map((g, i) => {
          const [rname, rcolor] = RARITY_INFO[g.rarity] || RARITY_INFO[0];
          const disabled = game.gold < g.price || g.stock <= 0 || game.inventory.length >= invCap() ? "disabled" : "";
          return `<tr class="${g.sale ? "is-sale" : ""}"><td>${g.sale ? "★ " : ""}${g.name}</td><td style="color:${rcolor}">${rname}</td><td class="mdx-gold">${g.price} G</td><td>${g.base} G</td><td>${g.stock}</td><td><button type="button" data-mdx="buy" data-index="${i}" data-n="1" ${disabled}>买 1</button> <button type="button" data-mdx="buy" data-index="${i}" data-n="5" ${disabled}>买 5</button></td></tr>`;
        }).join("")}</tbody></table>` : `<p class="mdx-empty">清单明天刷新。</p>`}
        <div class="mdx-actions"><span>累计进货转卖 ${state.ledger.sold} 笔 · 营业额 ${fmt(state.ledger.revenue)} G · 累计工资 ${fmt(state.ledger.wages)} G</span></div>
      </div>`;
  }

  // ==================================================================
  // 叠加绘制（缓冲坐标 480×270，再整体放大 2 倍到显示画布）
  // ==================================================================
  const camera = () => Math.round(game.cameraX / PX);
  const cameraY = () => Math.round((game.cameraY || 0) / PX);   // 地牢纵向镜头（城镇/室内恒为 0）
  function text(str, x, y, color, size = 12, align = "left", shadow = null) {
    sctx.font = `${size}px "FusionPixel12", "ArkPixel10", monospace`;
    sctx.textBaseline = "top";
    sctx.textAlign = "left";
    const width = Math.round(sctx.measureText(str).width);
    let ax = Math.round(x);
    if (align === "center") ax -= Math.round(width / 2);
    else if (align === "right") ax -= width;
    const ay = Math.round(y);
    if (shadow) { sctx.fillStyle = shadow; sctx.fillText(str, ax + 1, ay + 1); }
    sctx.fillStyle = color;
    sctx.fillText(str, ax, ay);
    return width;
  }
  function plate(x, y, w, h) {
    sctx.fillStyle = C.uiBg;
    sctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    sctx.fillStyle = C.uiLineDark;
    sctx.fillRect(Math.round(x), Math.round(y), Math.round(w), 1);
    sctx.fillRect(Math.round(x), Math.round(y + h) - 1, Math.round(w), 1);
    sctx.fillRect(Math.round(x), Math.round(y), 1, Math.round(h));
    sctx.fillRect(Math.round(x + w) - 1, Math.round(y), 1, Math.round(h));
  }
  function draw() {
    if (stale || !sctx) return;
    const inTown = game.mode === "town";
    const inDungeon = (game.mode === "dungeon" || game.mode === "dead") && game.dungeon;
    if (!inTown && !inDungeon) return;
    const cam = camera();
    sctx.save();
    sctx.setTransform(PX, 0, 0, PX, 0, 0);
    sctx.imageSmoothingEnabled = false;
    sctx.globalAlpha = 1;
    sctx.globalCompositeOperation = "source-over";
    if (inTown) drawClerks(cam);
    if (inDungeon) { const camY = cameraY(); drawMachineUI(cam, camY); drawAbsorbs(cam, camY); }
    for (const fn of drawFns) fn(cam);
    sctx.restore();
    for (const fn of screenFns) fn();
  }
  function drawClerks(cam) {
    if (!state.clerks.length) return;
    const entry = loadImage("assets/sprites/npcs/npc_clerk.png");
    if (!entry.done) return;
    state.clerks.forEach((clerk, i) => {
      const bx = Math.round((CLERK_X0 + i * CLERK_DX) / PX) - cam;
      if (bx < -24 || bx > 500) return;
      const bob = Math.floor(nowSec * 2 + i) % 2;
      const styled = styledFrame(entry, "town");
      if (!styled) return;
      drawContactShadow(sctx, bx, 225 - bob, 14, 0.42);
      drawStyledProp(sctx, styled, bx - 10, 225 - 28 - bob, 20, 28, 2);
    });
  }
  // 装置本体交给 game.js 的世界层绘制：这样能吃到 HD-2D 调色/雾/景深，
  // 也能和角色按纵深排序，而不是永远盖在角色和 HUD 上面。
  function machineWorldActors(ctx) {
    if (!ctx || !game?.dungeon) return [];
    const idx = game.dungeon.room;
    if (idx > 2) return [];
    const rs = state.rooms[idx];
    if (!rs) return [];
    const actors = [];
    for (let s = 0; s < 2; s++) {
      const m = rs.slots[s];
      if (!m) continue;
      const def = MACHINE_BY_ID[m.def];
      if (!def) continue;
      const frame = machineFrames(def.id)[Math.floor((game.time || 0) * 6) % 2];
      if (!frame.done) continue;
      const styled = styledFrame(frame, "dungeon");
      if (!styled) continue;
      const bx = ROOM_SLOTS[s] / PX;              // 世界缓冲坐标；外层已平移镜头
      const top = GROUND_Y / PX - def.h;
      actors.push({
        z: -4,   // 装置贴墙摆放：同站位时让角色盖在机器前面
        draw: () => {
          drawContactShadow(ctx, bx, GROUND_Y / PX, def.w * 0.9, 0.62);
          drawStyledProp(ctx, styled, bx - def.w / 2, top, def.w, def.h, 4);
        }
      });
    }
    return actors;
  }

  // 屏幕层只保留“建造位木牌 / 投料条 / 库存 / F 提示”这些 UI，
  // 不再把整张机器贴图盖在玩家和 HUD 上。
  function drawMachineUI(cam, camY = 0) {
    const idx = game.dungeon.room;
    if (idx > 2) return;
    const rs = state.rooms[idx];
    const pcx = game.player.x + game.player.w / 2;
    for (let s = 0; s < 2; s++) {
      const bx = Math.round(ROOM_SLOTS[s] / PX) - cam;
      if (bx < -60 || bx > 540) continue;
      const m = rs?.slots[s];
      if (!m) {
        if (state.unlocked[idx]) {           // 空建造位：立一块小木牌（锚定世界地面，随镜头 Y 平移）
          const groundBuf = GROUND_Y / PX - camY;
          sctx.fillStyle = "#5e3c22";
          sctx.fillRect(bx - 1, groundBuf - 12, 2, 12);
          plate(bx - 17, groundBuf - 23, 34, 13);
          text("建造位", bx, groundBuf - 22, C.uiMuted, 12, "center");
        }
        continue;
      }
      const def = MACHINE_BY_ID[m.def];
      const top = GROUND_Y / PX - def.h - camY;
      if (m.level > 1) text("★".repeat(m.level - 1), bx + def.w / 2 - 2, top - 12, C.gold, 12, "right", "rgba(0,0,0,0.6)");
      if (def.feed) {
        sctx.fillStyle = "rgba(0,0,0,0.65)";
        sctx.fillRect(bx - 17, top - 8, 34, 5);
        sctx.fillStyle = C.juice;
        sctx.fillRect(bx - 16, top - 7, Math.round(32 * m.feed / def.feedCap), 3);
      }
      const total = stockTotal(m);
      if (total) {
        plate(bx + def.w / 2 - 4, top - 4, 16, 12);
        text(String(total), bx + def.w / 2 + 4, top - 3, C.gold, 12, "center");
      }
      if (Math.abs(pcx - ROOM_SLOTS[s]) < 120 && game.mode === "dungeon") {
        const label = `F  ${def.name}`;
        plate(bx - 34, top - 24, 68, 13);
        text(label, bx, top - 23, "#fff0bd", 12, "center");
      }
    }
  }
  function drawAbsorbs(cam, camY = 0) {
    for (const a of absorbs) {
      const p = clamp(a.t / 0.45, 0, 1);
      const e = p * p * (3 - 2 * p);
      const x = a.sx + (a.tx - a.sx) * e - cam;
      const y = a.sy + (a.ty - a.sy) * e - Math.sin(p * Math.PI) * 14 - camY;
      for (let k = 3; k >= 1; k--) {
        sctx.globalAlpha = 0.25 * (4 - k) / 3;
        sctx.fillStyle = C.juice;
        sctx.fillRect(Math.round(x - k * 2), Math.round(y - k), 4, 4);
      }
      sctx.globalAlpha = 1;
      sctx.fillStyle = "#2a1a3a";
      sctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 5 - Math.round(p * 3), 5 - Math.round(p * 3));
      sctx.fillStyle = "#e6a5ff";
      sctx.fillRect(Math.round(x) - 1, Math.round(y) - 3, 2, 1);
    }
    for (const s of splashes) {
      const p = s.t / 0.3;
      sctx.globalAlpha = 1 - p;
      sctx.fillStyle = C.rare;
      const r = 2 + p * 6;
      const sy = Math.round(s.y - camY);
      sctx.fillRect(Math.round(s.x - cam - r), sy, 2, 2);
      sctx.fillRect(Math.round(s.x - cam + r), sy, 2, 2);
      sctx.fillRect(Math.round(s.x - cam), sy - r, 2, 2);
      sctx.globalAlpha = 1;
    }
  }
  function addSplash(target) { splashes.push({ x: target.tx, y: target.ty, t: 0 }); }

  // ==================================================================
  // 对外内核 API（供 transit.js 等扩展文件复用）
  // ==================================================================
  window.MDExt = {
    get ready() { return !!game && !broken && !stale; },
    get debug() { return { broken, stale, mode: game && game.mode, hadSave: game && game.hadSave }; },
    get game() { return game; },
    get state() { return state; },
    get ctx() { return sctx; },
    get canvas() { return canvas; },
    onTick: fn => tickFns.push(fn),
    onDraw: fn => drawFns.push(fn),       // 缓冲坐标（480×270），在游戏画面之后绘制
    onScreen: fn => screenFns.push(fn),   // 屏幕坐标（960×540），用于全屏过场
    onKey: fn => keyFns.push(fn),         // 返回 true 吞掉按键（游戏本体收不到）
    isModalOpen: () => modalOpen,
    closeModal,
    setInternalDispatch: value => { internalDispatch = !!value; },
    camera, text, plate, msg, sound, unlockAudio, loadImage,
    worldActors: machineWorldActors,   // 装置本体：交给 game.js 世界层，按纵深排序后再过 HD-2D
    markDirty
  };

  window.addEventListener("dungeon-game-ready", event => {
    try { boot(event.detail); } catch (error) { console.error("[economy.js] 初始化失败：", error); }
  });
})();
