/* =====================================================================
 * iso-dungeon.js — 45° 斜俯视房间制地下城（元气骑士 / 战魂铭人 方向）
 *
 * 设计目标：
 *   · 一间房 = 一屏，清怪开门，走进门推进到下一间；
 *   · 每轮由种子生成房间序列 / 地形（柱、墙、坑、窄道）/ 怪物阵容，不重样；
 *   · WASD 八方向走位，攻击、闪避、守式、技能全部按俯视平面判定。
 *
 * 与 game.js 的关系：完全通过 window.MDIsoBridge 调用既有系统
 * （角色属性、破甲受击、掉落、金币、经验、委托、存档、像素绘制），
 * 不复制数值，保证战斗 / 经济 / 城镇联动一致。
 * ===================================================================== */
(() => {
  "use strict";

  const B = () => window.MDIsoBridge || null;
  const S = {
    run: null,
    room: null,
    index: 0,
    enterAnim: 0,
    fade: 0,
    portal: null,
    chest: null,
    shots: [],
    eshots: [],
    swing: 0,
    swingAngle: 0,
    swingReach: 0,
    lastMoveAngle: Math.PI / 2,
    attackCd: 0,
    combo: 0,
    comboT: 0,
    dodgeT: 0,
    dodgeCd: 0,
    dodgeDx: 0,
    dodgeDd: 0,
    guardHeld: false,
    skillCds: { k: 0, l: 0, u: 0, o: 0, c: 0 },
    roomTime: 0,
    roomHits: 0,
    doorCool: 0,
    prompt: "",
    msgShown: {}
  };

  const SKILLS = {
    k: { name: "裂空斩", mp: 10, cd: 4.5, desc: "前方大范围斩击" },
    l: { name: "回旋斩", mp: 14, cd: 6.5, desc: "以自身为中心旋斩" },
    u: { name: "星辉波", mp: 12, cd: 5.5, desc: "射出一道穿透冲击波" },
    o: { name: "守护领域", mp: 18, cd: 11, desc: "回血并短暂无敌" }
  };
  const SKILL_ANIM = {
    k: { name: "裂空斩", dur: 0.34, poses: [[0, "swingWind"], [0.08, "slash1"], [0.18, "slash2"]] },
    l: { name: "回旋斩", dur: 0.42, spin: true, poses: [[0, "swingWind"], [0.1, "slash1"], [0.24, "slash2"], [0.34, "slashUp"]] },
    u: { name: "星辉波", dur: 0.3, poses: [[0, "cast"]] },
    o: { name: "守护领域", dur: 0.38, poses: [[0, "guard"]] }
  };

  // 法杖 / 念气珠的普攻改为远程法弹，动作用施法姿势而不是杖击
  const STAFF_ANIM = [
    { name: "星弹", dur: 0.26, poses: [[0, "cast"]], steps: [{ at: 0.06, shoot: true }] },
    { name: "连弹", dur: 0.265, poses: [[0, "castUp"]], steps: [{ at: 0.06, shoot: true }] },
    { name: "聚能弹", dur: 0.28, poses: [[0, "cast"]], steps: [{ at: 0.08, shoot: true }] }
  ];

  // 按职业武器判断战斗形态：枪 / 法杖走远程，拳套走近战拳脚，其余走近战刀剑
  function weaponStyle(cls) {
    const w = cls?.look?.weapon;
    if (w === "pistol" || w === "dual" || w === "cannon") return "gun";
    if (w === "staff" || w === "orb") return "staff";
    if (w === "gauntlet") return "fist";
    return "blade";
  }

  function comboDefs(cls) {
    const moves = B().moves || {};
    const arr = (cls?.combo || []).map(id => moves[id]).filter(Boolean);
    return arr.length ? arr : [{ name: "横斩", dur: 0.26, poses: [[0, "swingWind"], [0.07, "slash1"]], steps: [{ at: 0.07 }] }];
  }

  function gunProfile(cls) {
    const w = cls?.look?.weapon;
    if (w === "cannon") return { speed: 620, mult: 1.45, r: 13, color: "#ffb066", aoe: 34 };
    if (w === "dual") return { speed: 780, mult: 0.92, r: 6, color: "#ffe08a" };
    if (w === "orb") return { speed: 600, mult: 1.2, r: 10, color: "#ffd75a" };
    if (w === "staff") return { speed: 560, mult: 1.18, r: 11, color: cls?.look?.orb || "#b48cff" };
    return { speed: 760, mult: 1.0, r: 7, color: "#ffe08a" };
  }


  function iso() { return B()?.ISO; }
  function P(x, d) { return B().isoProject(x, d); }
  function feetY(x, d) { return P(x, d).y; }
  // 特效 / 飘字使用「屏幕逻辑坐标」：把世界 (x,d) 投影后再交给既有绘制系统
  function FX(kind, x, d, o = {}) {
    const pt = P(x, d);
    B().fxAt(kind, pt.x, pt.y - (o.dy ?? 14), o);
  }
  function FLOAT(x, d, text, color, size = 15, rise = 30) {
    const pt = P(x, d);
    B().addFloater(pt.x, pt.y - rise, text, color, size);
  }
  function BURST(x, d, color, count = 12) {
    const pt = P(x, d);
    B().burst(pt.x, pt.y - 12, color, count);
  }
  function clampN(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist2(ax, ad, bx, bd) { return Math.hypot(ax - bx, ad - bd); }
  function angleDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  }
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- 房间生成 ----------
  const ROOM_TYPES = ["start", "combat", "combat", "elite", "combat", "treasure", "shrine", "combat", "boss"];
  const TYPE_LABEL = { start: "入口", combat: "战斗房", elite: "精英房", treasure: "宝箱房", shrine: "祭坛房", boss: "Boss 房" };

  function newRun() {
    const b = B();
    const seed = Math.floor(Math.random() * 1e9);
    const rng = mulberry(seed);
    const themeA = Math.floor(rng() * b.DUNGEON_THEMES.length);
    const themeB = (themeA + 1 + Math.floor(rng() * (b.DUNGEON_THEMES.length - 1))) % b.DUNGEON_THEMES.length;
    const rooms = ROOM_TYPES.map((type, i) => ({
      id: i, type, theme: type === "boss" ? themeB : themeA,
      layout: Math.floor(rng() * 6),
      obstacles: [], hazards: [], specs: [], enemies: [], drops: [], decor: [],
      started: false, cleared: false, announced: false,
      combat: { startTime: 0, hits: 0, maxCombo: 0, perfects: 0 }
    }));
    rooms.forEach((room, i) => buildRoom(rooms, room, i, rng, b));
    // 相邻房间尽量不撞布局，减少「刚进过同一间」的既视感
    for (let i = 1; i < rooms.length; i++) {
      if (rooms[i].layout === rooms[i - 1].layout) rooms[i].layout = (rooms[i].layout + 1) % 6;
    }
    return { active: true, iso: true, seed, rooms, room: 0, bossId: b.bossForRound().id, tutorialAt: 0, buffAtk: 0, buffSpeed: 0 };
  }

  function addObstacle(room, x, d, w, h, kind) {
    room.obstacles.push({ x, d, w, h, kind: kind || "rock" });
  }
  function insideObstacle(room, x, d, pad = 0) {
    for (const o of room.obstacles) {
      if (x > o.x - pad && x < o.x + o.w + pad && d > o.d - pad && d < o.d + o.h + pad) return true;
    }
    return false;
  }

  function buildRoom(rooms, room, index, rng, b) {
    const RW = b.ISO.W, RD = b.ISO.D;
    const shape = room.layout;
    const isBoss = room.type === "boss";
    const isTreasure = room.type === "treasure";
    if (shape === 1) {
      // 四根石柱
      for (const [px, pd] of [[0.28, 0.32], [0.72, 0.32], [0.28, 0.7], [0.72, 0.7]]) {
        addObstacle(room, RW * px - 45, RD * pd - 35, 90, 70, room.theme % 2 ? "crystal" : "rock");
      }
    } else if (shape === 2) {
      // 十字墙：中央留出十字通道
      addObstacle(room, RW * 0.24, RD * 0.44, RW * 0.2, 46, "wall");
      addObstacle(room, RW * 0.56, RD * 0.44, RW * 0.2, 46, "wall");
      addObstacle(room, RW * 0.46, RD * 0.16, 46, RD * 0.2, "wall");
      addObstacle(room, RW * 0.46, RD * 0.64, 46, RD * 0.2, "wall");
    } else if (shape === 3) {
      // 四角岩台
      for (const [px, pd] of [[0.16, 0.2], [0.84, 0.2], [0.16, 0.8], [0.84, 0.8]]) {
        addObstacle(room, RW * px - 70, RD * pd - 50, 140, 100, "rock");
      }
      addObstacle(room, RW * 0.5 - 30, RD * 0.5 - 30, 60, 60, "crystal");
    } else if (shape === 4) {
      // 两道横向矮墙，留出上下绕行
      addObstacle(room, RW * 0.2, RD * 0.3, RW * 0.26, 40, "wall");
      addObstacle(room, RW * 0.54, RD * 0.3, RW * 0.26, 40, "wall");
      addObstacle(room, RW * 0.2, RD * 0.68, RW * 0.26, 40, "wall");
      addObstacle(room, RW * 0.54, RD * 0.68, RW * 0.26, 40, "wall");
    } else if (shape === 5) {
      // 环形石阵
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        addObstacle(room, RW * 0.5 + Math.cos(a) * RW * 0.26 - 35, RD * 0.5 + Math.sin(a) * RD * 0.3 - 30, 70, 60, i % 2 ? "rock" : "crystal");
      }
    }
    if (isBoss) {
      // Boss 房保持开阔：清掉布局墙，只在后场两角放矮岩，保证 Boss 与弹幕始终可见
      room.obstacles.length = 0;
      addObstacle(room, RW * 0.08, RD * 0.1, 90, 56, "rock");
      addObstacle(room, RW * 0.86, RD * 0.1, 90, 56, "rock");
    }
    // 场地伤害：熔火 / 银霜主题更危险，入口与门区不放坑
    if (!isTreasure && !isBoss && (room.theme === 3 || room.theme === 5) && rng() < 0.75) {
      const count = 1 + Math.floor(rng() * 2);
      for (let i = 0; i < count; i++) {
        room.hazards.push({
          x: RW * (0.32 + rng() * 0.36), d: RD * (0.28 + rng() * 0.44),
          r: 46 + rng() * 26, kind: room.theme === 3 ? "ember" : "frost", tick: 0
        });
      }
    }
    // 祭坛房：腾空场地，中间放一座祝福祭坛
    if (room.type === "shrine") {
      room.obstacles.length = 0;
      addObstacle(room, RW * 0.16 - 50, RD * 0.5 - 34, 100, 68, "crystal");
      addObstacle(room, RW * 0.84 - 50, RD * 0.5 - 34, 100, 68, "crystal");
      room.shrine = { x: RW * 0.5, d: RD * 0.5, used: false };
    }
    // 地面装饰：裂纹 / 骸骨 / 苔藓 / 符文，用低成本像素点缀打破空旷
    const decorKinds = room.theme === 3 ? ["ember", "crack"] : room.theme === 5 ? ["ice", "crack"] : ["crack", "bone", "moss", "rune"];
    for (let i = 0; i < 9; i++) {
      const dx = RW * (0.08 + rng() * 0.84), dd = RD * (0.08 + rng() * 0.84);
      if (insideObstacle(room, dx, dd, 22)) continue;
      room.decor.push({ x: dx, d: dd, kind: decorKinds[Math.floor(rng() * decorKinds.length)], rot: rng() * 6.28 });
    }
    if (isTreasure) {
      room.chest = { x: RW * 0.52, d: RD * 0.5, opened: false };
      return;
    }
    if (room.type === "shrine") return;
    if (room.type === "start") return;
    // 怪物阵容：随房间深度扩充兵种，飞行 / 远程 / 重甲各有分工
    const pool = index <= 2
      ? ["slime", "goblin", "bat"]
      : index <= 5
        ? ["slime", "goblin", "bat", "skeleton", "imp"]
        : ["goblin", "bat", "skeleton", "imp", "mage", "golem"];
    const count = isBoss ? 0 : (3 + Math.floor(index / 2) + Math.min(2, b.game.difficulty - 1));
    for (let i = 0; i < count; i++) {
      const type = pool[Math.floor(rng() * pool.length)];
      let sx = b.ISO.W * 0.5, sd = b.ISO.D * 0.5;
      for (let tries = 0; tries < 14; tries++) {
        sx = b.ISO.W * (0.3 + rng() * 0.42);
        sd = b.ISO.D * (0.16 + rng() * 0.68);
        if (!insideObstacle(room, sx, sd, 34)) break;
      }
      room.specs.push({ type, x: sx, d: sd, elite: room.type === "elite" && i === 0 });
    }
    if (isBoss) {
      room.specs.push({ type: "boss", x: b.ISO.W * 0.62, d: b.ISO.D * 0.5, bossId: rooms[0]?.bossId });
    }
  }

  // ---------- 进入 / 加载 ----------
  function enter() {
    const b = B();
    if (!b) return false;
    const game = b.game;
    if (!game.dungeon?.iso || !game.dungeon.active) {
      game.dungeon = newRun();
      game.stats.runs++;
      // 新的一轮：满状态进本（装备 / 属性仍由城镇系统决定）
      const p0 = game.player;
      p0.hp = p0.maxHp;
      p0.mp = p0.maxMp;
      p0.focus = p0.focus || { v: 0, ult: 0 };
      p0.focus.v = 0;
      p0.focus.ult = 0;
      p0.cds = { k: 0, l: 0, u: 0, o: 0, c: 0 };
      b.addMessage(`第 ${game.difficulty} 轮地下城开启：${b.DUNGEON_THEMES[game.dungeon.rooms[0].theme].name}。`, "info");
      if (b.isNight?.()) b.addMessage("夜色加成：今晚的战利品品质更高。", "good");
      S.index = 0;
    } else {
      S.index = clampN(game.dungeon.room | 0, 0, game.dungeon.rooms.length - 1);
    }
    game.mode = "dungeon";
    game.savedInDungeon = true;
    game.panelOpen = false;
    game.cameraX = 0;
    game.cameraY = 0;
    game.dungeon.tutorialAt = game.time;
    loadRoom(S.index, "west");
    b.playSound("portal");
    return true;
  }

  function loadRoom(index, from) {
    const b = B();
    const game = b.game;
    const run = game.dungeon;
    S.index = index;
    run.room = index;
    S.room = run.rooms[index];
    S.roomTime = 0;
    S.shots.length = 0;
    S.eshots.length = 0;
    S.pendingDrops = [];
    // 首次进入时实体化怪物
    if (!S.room.started) {
      S.room.started = true;
      S.room.combat.startTime = game.time;
      for (const spec of S.room.specs) {
        const enemy = b.createEnemy(spec.type, 0, 0, spec.d, { bossId: spec.bossId || run.bossId });
        enemy.x = spec.x - enemy.w / 2;
        enemy.z = spec.d;
        enemy.y = feetY(spec.x, spec.d) - enemy.h;
        enemy.onGround = true;
        enemy.active = true;
        enemy.isoElite = !!spec.elite;
        enemy.isoHover = enemy.type === "bat" ? 12 : enemy.type === "ghost" ? 9 : enemy.type === "imp" ? 6 : 0;
        if (spec.elite) {
          enemy.maxHp = Math.round(enemy.maxHp * 2.1);
          enemy.hp = enemy.maxHp;
          enemy.damage = Math.round(enemy.damage * 1.35);
          enemy.speed *= 1.1;
          enemy.elite = true;
        }
        enemy.isoCd = 0.6 + Math.random() * 0.8;
        enemy.isoAtk = 0;
        S.room.enemies.push(enemy);
      }
    }
    game.enemies = S.room.enemies;
    game.enemies.forEach(b.normalizeEnemyArmor);
    game.drops = S.room.drops;
    game.projectiles = [];
    game.enemyShots = [];
    game.rocks = [];
    // 清理上房间残留的掉落坐标
    for (const drop of S.room.drops) if (drop.isoD === undefined) initDrop(drop, null);
    // 玩家落位
    const p = game.player;
    const spawnX = from === "east" ? b.ISO.W - 120 : 110;
    p.x = spawnX - p.w / 2;
    p.z = b.ISO.D * 0.5;
    p.y = feetY(spawnX, p.z) - p.h;
    p.vx = 0; p.vy = 0; p.onGround = true;
    p.dir = from === "east" ? -1 : 1;
    p.dead = false;
    p.move = null;
    S.strike = null;
    S.attackCd = 0;
    S.combo = 0; S.comboT = 0;
    S.dodgeT = 0; S.dodgeCd = 0;
    S.portal = null;
    S.chest = S.room.chest || null;
    S.shrine = S.room.shrine || null;
    S.enterAnim = 0.35;
    const theme = b.DUNGEON_THEMES[S.room.theme % b.DUNGEON_THEMES.length];
    if (!S.room.announced) {
      S.room.announced = true;
      const boss = b.BOSSES.find(x => x.id === (run.bossId || ""));
      b.addMessage(index === run.rooms.length - 1
        ? `⚠ Boss 房：${boss ? boss.name + "——" + boss.title : "镇守者"}苏醒了！`
        : `进入 ${TYPE_LABEL[S.room.type] || "房间"} · ${theme.name}。`, S.room.type === "boss" ? "bad" : "info");
    }
    window.Story?.on?.("room", { index, night: b.isNight?.() });
  }

  function initDrop(drop, enemy) {
    const b = B();
    const cx = enemy ? enemy.x + enemy.w / 2 + (Math.random() - 0.5) * 26 : drop.x;
    const cd = enemy ? enemy.z + (Math.random() - 0.5) * 30 : (drop.isoD ?? b.ISO.D / 2);
    drop.isoX = clampN(cx, 60, b.ISO.W - 60);
    drop.isoD = clampN(cd, 40, b.ISO.D - 40);
    const pt = P(drop.isoX, drop.isoD);
    drop.x = pt.x;
    drop.y = pt.y - 12;
    drop.vx = 0; drop.vy = 0;
  }

  // ---------- 碰撞 ----------
  function blocked(x, d, r) {
    const R = B().ISO;
    if (x < 30 + r || x > R.W - 30 - r || d < 24 + r || d > R.D - 24 - r) return true;
    for (const o of S.room.obstacles) {
      const nx = clampN(x, o.x, o.x + o.w);
      const nd = clampN(d, o.d, o.d + o.h);
      if (Math.hypot(x - nx, d - nd) < r) return true;
    }
    return false;
  }

  function moveActor(actor, dx, dd, r) {
    let x = actor.x + dx;
    let d = actor.d + dd;
    if (!blocked(x, actor.d, r)) actor.x = x;
    if (!blocked(actor.x, d, r)) actor.d = d;
  }

  // ---------- 玩家：移动 / 攻击 / 闪避 / 技能 ----------
  function playerCenter() {
    const p = B().game.player;
    return { x: p.x + p.w / 2, d: p.z || 0 };
  }

  function syncPlayer() {
    const p = B().game.player;
    const c = playerCenter();
    const pt = P(c.x, c.d);
    p.y = pt.y - p.h;
    p.onGround = true;
    p.vy = 0;
  }

  function aimAngle(maxDist = 300) {
    const b = B();
    const c = playerCenter();
    let best = null, bd = maxDist;
    for (const e of b.game.enemies) {
      if (!e.active) continue;
      const ex = e.x + e.w / 2;
      const d = dist2(c.x, c.d, ex, e.z);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) return Math.atan2(best.z - c.d, best.x + best.w / 2 - c.x);
    return S.lastMoveAngle;
  }

  function tryAttack() {
    const b = B();
    const p = b.game.player;
    if (p.dead || S.dodgeT > 0 || S.attackCd > 0 || S.strike) return;
    const cls = b.heroClass();
    const style = weaponStyle(cls);
    const ranged = style === "gun" || style === "staff";
    const defs = style === "staff" ? STAFF_ANIM : comboDefs(cls);
    S.combo = S.comboT > 0 ? (S.combo % defs.length) + 1 : 1;
    S.comboT = 0.9;
    const def = defs[(S.combo - 1) % defs.length];
    const finisher = S.combo === defs.length;
    // 直接驱动人物骨骼动画：普攻按职业连段逐帧播放（勾拳 / 上踢 / 挥剑 / 抬枪 / 施法）
    p.move = { def, t: 0, hitDone: true };
    const dur = def.dur || 0.26;
    S.attackCd = Math.max(0.18, dur * 0.92);
    const a = aimAngle(ranged ? 560 : 300);
    S.lastMoveAngle = a;
    p.dir = Math.cos(a) >= 0 ? 1 : -1;
    const mult = finisher ? 1.55 : S.combo === 2 ? 1.15 : S.combo === 3 ? 1.3 : 1;
    S.swing = ranged ? 0.1 : 0.2;
    S.swingAngle = a;
    S.swingReach = ranged ? 54 : (style === "fist" ? (finisher ? 106 : 94) : (finisher ? 132 : 116));
    // 伤害在动画的“出招帧”结算，而不是按键瞬间
    S.strike = { t: ranged ? 0.07 : Math.min(0.12, dur * 0.42), style, angle: a, mult, finisher, cls };
    b.playSound(ranged ? "shoot" : "swing");
  }

  function resolveStrike(st) {
    const b = B();
    const c = playerCenter();
    const a = st.angle;
    if (st.style === "gun" || st.style === "staff") {
      const prof = gunProfile(st.cls);
      const twin = st.style === "gun" && st.cls?.look?.weapon === "dual";
      const count = twin ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const off = twin ? (i ? 0.07 : -0.07) : 0;
        const px = c.x + Math.cos(a) * 20 + Math.cos(a + Math.PI / 2) * off * 34;
        const pd = c.d + Math.sin(a) * 20 + Math.sin(a + Math.PI / 2) * off * 34;
        S.shots.push({
          x: px, d: pd, vx: Math.cos(a) * prof.speed, vd: Math.sin(a) * prof.speed,
          dmg: b.attackBase() * st.mult * prof.mult, life: 0.85, r: prof.r,
          pierce: 1, hit: new Set(), kind: st.style, color: prof.color, aoe: prof.aoe || 0
        });
        S.fired = (S.fired || 0) + 1;
      }
      FX("flash", c.x + Math.cos(a) * 28, c.d + Math.sin(a) * 28, { dy: 18, r: 6, c: prof.color });
      b.playSound("shoot");
      return;
    }
    // 近战：拳套短而快，刀剑长而重；终结段扩大范围并重击退
    const fin = !!st.finisher;
    const reach = st.style === "fist" ? (fin ? 106 : 94) : (fin ? 132 : 112);
    const half = fin ? 1.15 : 0.95;
    sectorDamage(c, a, reach, half, st.mult, {
      kb: fin ? 250 : 160, stop: fin ? 0.05 : 0.025,
      shake: fin ? 4 : 1.5, tex: "slash"
    });
    FX("flash", c.x + Math.cos(a) * 40, c.d + Math.sin(a) * 40, { dy: 20, r: 7, c: "#fff3d6" });
  }

  function afterHit(enemy, dropMark) {
    const b = B();
    const room = S.room;
    for (let i = dropMark; i < room.drops.length; i++) {
      const drop = room.drops[i];
      if (drop && drop.isoD === undefined) initDrop(drop, enemy);
    }
    if (!enemy.active) {
      FX("ring", enemy.x + enemy.w / 2, enemy.z, { dy: 0, r0: 4, r1: 46, c: "#ffd477" });
      BURST(enemy.x + enemy.w / 2, enemy.z, "#ffd477", 14);
    }
  }

  function castSkill(key) {
    const b = B();
    const game = b.game;
    const p = game.player;
    const def = SKILLS[key];
    if (!def || p.dead) return;
    if ((p.cds[key] || 0) > 0 || (S.skillCds[key] || 0) > 0) { b.playSound("empty"); return; }
    if (p.mp < def.mp) { b.playSound("empty"); return; }
    p.mp -= def.mp;
    p.cds[key] = def.cd;
    const c = playerCenter();
    p.move = { def: SKILL_ANIM[key], t: 0 };
    if (key === "k") {
      // 裂空斩：向前突进并斩击
      const a = S.lastMoveAngle;
      moveActor({ get x() { return c.x; }, set x(v) { c.x = v; }, get d() { return c.d; }, set d(v) { c.d = v; } }, Math.cos(a) * 90, Math.sin(a) * 90, 14);
      applyPlayerOffset(c);
      S.swing = 0.26; S.swingAngle = a; S.swingReach = 150;
      sectorDamage(c, a, 150, 1.3, 2.2, { kb: 300, stop: 0.06, shake: 5, tex: "slash_heavy" });
    } else if (key === "l") {
      // 回旋斩：360° 范围
      S.swing = 0.34; S.swingAngle = 0; S.swingReach = 170;
      let any = false;
      for (const e of game.enemies) {
        if (!e.active) continue;
        if (dist2(c.x, c.d, e.x + e.w / 2, e.z) > 175 + e.w / 2) continue;
        hitTarget(e, 1.9, { kb: 240, stop: 0.04, shake: 3, tex: "impact_burst" });
        any = true;
      }
      if (any) b.shake(4);
      FX("ring", c.x, c.d, { dy: 20, r0: 8, r1: 92, c: "#ffd75a" });
    } else if (key === "u") {
      // 星辉波：穿透弹
      const a = S.lastMoveAngle;
      S.shots.push({
        x: c.x + Math.cos(a) * 24, d: c.d + Math.sin(a) * 24,
        vx: Math.cos(a) * 760, vd: Math.sin(a) * 760,
        dmg: b.attackBase() * 2.0, life: 1.1, r: 20, pierce: 4, hit: new Set(), kind: "star"
      });
      S.fired = (S.fired || 0) + 1;
      b.playSound("skill");
    } else if (key === "o") {
      // 守护领域：回血 + 无敌
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.18));
      p.invuln = Math.max(p.invuln, 1.2);
      p.armor = Math.max(p.armor || 0, 0.9);
      FLOAT(c.x, c.d, "守护领域", "#8ef0bd", 16);
      FX("ring", c.x, c.d, { dy: 18, r0: 6, r1: 80, c: "#8ef0bd" });
      b.playSound("heal");
    }
    game.banner = { text: def.name, t: 0.7, maxT: 0.7, color: b.heroClass().color };
    b.playSound("skill");
    b.refreshPanel?.();
  }

  function applyPlayerOffset(c) {
    const p = B().game.player;
    p.x = clampN(c.x, 44, B().ISO.W - 44) - p.w / 2;
    p.z = clampN(c.d, 34, B().ISO.D - 34);
  }

  function sectorDamage(c, a, reach, half, mult, opts) {
    const b = B();
    let any = false;
    for (const e of b.game.enemies) {
      if (!e.active) continue;
      const ex = e.x + e.w / 2;
      const dd = dist2(c.x, c.d, ex, e.z);
      if (dd > reach + e.w / 2) continue;
      const ea = Math.atan2(e.z - c.d, ex - c.x);
      if (dd > 46 && angleDiff(ea, a) > half) continue;
      hitTarget(e, mult, opts);
      any = true;
    }
    return any;
  }

  function hitTarget(e, mult, opts) {
    const b = B();
    const crit = Math.random() < Math.min(0.85, b.heroClass().crit + b.gearTotals().crit);
    const buff = 1 + (b.game.dungeon?.buffAtk || 0);
    const dmg = opts?.dmg != null
      ? opts.dmg * (crit ? 1.6 : 1) * buff
      : b.attackBase() * mult * (0.92 + Math.random() * 0.16) * (crit ? 1.6 : 1) * buff;
    const before = S.room.drops.length;
    const hpt = P(e.x + e.w / 2, e.z);
    b.hitEnemy(e, dmg, (e.x + e.w / 2) >= (b.game.player.x + b.game.player.w / 2) ? 1 : -1, {
      ...opts, crit, hx: hpt.x, hy: hpt.y - 16
    });
    afterHit(e, before);
    b.playSound("hit");
  }

  function tryDodge() {
    const b = B();
    const p = b.game.player;
    if (p.dead || S.dodgeCd > 0 || S.dodgeT > 0) return;
    S.strike = null;
    p.move = null;
    const keys = b.keys;
    let mx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    let md = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    let a = (mx || md) ? Math.atan2(md, mx) : S.lastMoveAngle;
    S.dodgeDx = Math.cos(a); S.dodgeDd = Math.sin(a);
    S.dodgeT = 0.24;
    S.dodgeCd = 0.62;
    p.invuln = Math.max(p.invuln, 0.28);
    p.perfect = 0.14;
    p.dir = S.dodgeDx >= 0 ? 1 : -1;
    b.playSound("jump");
    const c = playerCenter();
    FX("dust", c.x, c.d, { dy: 0 });
  }

  function releaseIsoUlt() {
    const b = B();
    const p = b.game.player;
    const focus = p.focus || (p.focus = { v: 0, ult: 0 });
    if (p.dead || focus.v < 100 || focus.ult > 0) { b.playSound("empty"); return; }
    focus.v = 0;
    focus.ult = 6;
    b.game.banner = { text: "究极解放", t: 1.4, maxT: 1.4, color: "#ffd75a", big: true };
    b.playSound("skill");
    b.shake(6);
    b.game.flashWhite = 0.2;
  }

  function bossSkillNova() {
    const b = B();
    const p = b.game.player;
    if (!(b.game.hero.bossSkills || []).length) { b.playSound("empty"); return; }
    if ((p.cds.c || 0) > 0) { b.playSound("empty"); return; }
    p.cds.c = 16;
    const c = playerCenter();
    for (const e of b.game.enemies) {
      if (!e.active) continue;
      if (dist2(c.x, c.d, e.x + e.w / 2, e.z) > 190 + e.w / 2) continue;
      hitTarget(e, 2.6, { kb: 320, stop: 0.07, shake: 6, tex: "impact_burst" });
    }
    FX("ring", c.x, c.d, { dy: 20, r0: 10, r1: 120, c: "#d69aff" });
    b.playSound("boss");
    b.shake(6);
  }

  // ---------- 敌人 AI ----------
  function enemyCenter(e) { return { x: e.x + e.w / 2, d: e.z || 0 }; }

  function hurtPlayerFrom(e, dmg, range) {
    const b = B();
    const p = b.game.player;
    if (p.dead || p.invuln > 0) return;
    const c = playerCenter();
    if (dist2(c.x, c.d, e.x + e.w / 2, e.z) > range) return;
    S.roomHits++;
    b.hurtPlayer(dmg, e.x + e.w / 2);
    FLOAT(e.x + e.w / 2, e.z, "!", "#ff6a5a", 14);
  }

  function moveEnemyToward(e, speed, dt, stop = 42) {
    const c = playerCenter();
    const ec = enemyCenter(e);
    const dx = c.x - ec.x, dd = c.d - ec.d;
    const len = Math.hypot(dx, dd) || 1;
    if (len > stop) moveActor({ get x() { return ec.x; }, set x(v) { e.x = v - e.w / 2; }, get d() { return ec.d; }, set d(v) { e.z = v; } }, dx / len * speed * dt, dd / len * speed * dt, e.w * 0.32);
  }

  function updateEnemies(dt) {
    const b = B();
    const game = b.game;
    const p = game.player;
    for (const e of game.enemies) {
      if (!e.active) continue;
      if (e.hurt > 0) e.hurt = Math.max(0, e.hurt - dt);
      if (e.frozen > 0) e.frozen -= dt;
      if (e.burn > 0) { e.burn -= dt; if (Math.floor(e.burn * 4) % 2 === 0) FX("flame", e.x + e.w / 2, e.z, { dy: 18 }); }
      if (e.stun > 0) { e.stun -= dt; continue; }
      e.phase = (e.phase || 0) + dt;
      e.isoCd = (e.isoCd || 0) - dt;
      const c = playerCenter();
      const ec = enemyCenter(e);
      const dx = c.x - ec.x;
      e.dir = dx >= 0 ? 1 : -1;
      if (e.type === "boss") updateIsoBoss(e, dt);
      else if (e.type === "slime") updateIsoSlime(e, dt, c, ec);
      else if (e.type === "goblin") updateIsoGoblin(e, dt, c, ec);
      else if (e.type === "mage") updateIsoMage(e, dt, c, ec);
      else if (e.type === "golem") updateIsoGolem(e, dt, c, ec);
      else if (e.type === "bat") updateIsoBat(e, dt, c, ec);
      else if (e.type === "ghost") updateIsoGhost(e, dt, c, ec);
      else if (e.type === "skeleton") updateIsoSkeleton(e, dt, c, ec);
      else if (e.type === "imp") updateIsoImp(e, dt, c, ec);
      else updateIsoGoblin(e, dt, c, ec);
      // 落位到斜俯视屏幕（飞行单位抬高）
      e.y = feetY(e.x + e.w / 2, e.z) - e.h - (e.isoHover || 0) * 2;
    }
  }

  function updateIsoSlime(e, dt, c, ec) {
    const b = B();
    if (e.isoHop > 0) {
      e.isoHop -= dt;
      moveActor({ get x() { return ec.x; }, set x(v) { e.x = v - e.w / 2; }, get d() { return ec.d; }, set d(v) { e.z = v; } }, e.isoVx * dt, e.isoVd * dt, e.w * 0.3);
    } else {
      moveEnemyToward(e, e.speed * 0.45, dt, 60);
      if (e.isoCd <= 0 && dist2(c.x, c.d, ec.x, ec.d) < 520) {
        const len = Math.hypot(c.x - ec.x, c.d - ec.d) || 1;
        e.isoVx = (c.x - ec.x) / len * 340;
        e.isoVd = (c.d - ec.d) / len * 340;
        e.isoHop = 0.3;
        e.isoCd = 0.9 + Math.random() * 0.6;
      }
    }
    hurtPlayerFrom(e, e.damage, e.w * 0.5 + 18);
    if (Math.random() < 0.02) FX("dust", ec.x, e.z, { dy: 0 });
  }

  function updateIsoGoblin(e, dt, c, ec) {
    const b = B();
    if (e.telegraph > 0) {
      e.telegraph -= dt;
      if (e.telegraph <= 0) {
        if (dist2(c.x, c.d, ec.x, ec.d) < 114) {
          hurtPlayerFrom(e, e.damage, 110);
          FX("arc", ec.x + e.dir * 26, e.z, { dy: 10, r: 16, a0: -70, a1: 70, c: "#ffd9a0", dir: e.dir });
        }
      }
      return;
    }
    if (dist2(c.x, c.d, ec.x, ec.d) > 66) moveEnemyToward(e, e.speed * 1.6, dt, 60);
    else if (e.isoCd <= 0) {
      e.telegraph = 0.4;
      e.isoCd = 1.4;
    }
  }

  function updateIsoMage(e, dt, c, ec) {
    const b = B();
    const d = dist2(c.x, c.d, ec.x, ec.d);
    if (e.telegraph > 0) {
      e.telegraph -= dt;
      if (e.telegraph <= 0) shootAtPlayer(e, 300, e.damage, "#b48cff");
      return;
    }
    if (d < 170) moveEnemyToward(e, -e.speed * 1.2, dt, 0);
    else if (d > 300) moveEnemyToward(e, e.speed * 1.2, dt, 0);
    if (e.isoCd <= 0 && d < 520) {
      e.telegraph = 0.45;
      e.isoCd = 2.2 + Math.random() * 0.8;
    }
  }

  function updateIsoGolem(e, dt, c, ec) {
    const b = B();
    if (e.telegraph > 0) {
      e.telegraph -= dt;
      if (e.telegraph <= 0) {
        FX("ring", ec.x, e.z, { dy: 0, r0: 8, r1: 108, c: "#d8b06a" });
        b.shake(5);
        b.playSound("boss");
        hurtPlayerFrom(e, e.damage, 112);
      }
      return;
    }
    const d = dist2(c.x, c.d, ec.x, ec.d);
    if (d > 92) moveEnemyToward(e, e.speed * 1.35, dt, 80);
    else if (e.isoCd <= 0) {
      e.telegraph = 0.62;
      e.isoCd = 2.5;
    }
  }

  // 蝙蝠：快速绕圈俯冲，靠连续接触施压
  function updateIsoBat(e, dt, c, ec) {
    const a = Math.atan2(c.d - ec.d, c.x - ec.x);
    const wob = Math.sin((e.phase || 0) * 3.2 + e.id) * 0.9;
    const sp = e.speed * 2.2;
    moveActor(
      { get x() { return ec.x; }, set x(v) { e.x = v - e.w / 2; }, get d() { return ec.d; }, set d(v) { e.z = v; } },
      (Math.cos(a) + Math.cos(a + Math.PI / 2) * wob * 0.7) * sp * dt,
      (Math.sin(a) + Math.sin(a + Math.PI / 2) * wob * 0.7) * sp * dt,
      e.w * 0.28
    );
    hurtPlayerFrom(e, e.damage, e.w * 0.5 + 16);
  }

  // 幽灵：无视石柱直线穿行，慢但黏人
  function updateIsoGhost(e, dt, c, ec) {
    const dx = c.x - ec.x, dd = c.d - ec.d;
    const len = Math.hypot(dx, dd) || 1;
    e.x += dx / len * e.speed * 1.15 * dt;
    e.z += dd / len * e.speed * 1.15 * dt;
    e.x = clampN(e.x, 40, B().ISO.W - 40 - e.w);
    e.z = clampN(e.z, 32, B().ISO.D - 32);
    hurtPlayerFrom(e, e.damage, e.w * 0.5 + 16);
  }

  // 骷髅：慢速重甲近战，抬手明显，重斩更疼
  function updateIsoSkeleton(e, dt, c, ec) {
    if (e.telegraph > 0) {
      e.telegraph -= dt;
      if (e.telegraph <= 0) {
        if (dist2(c.x, c.d, ec.x, ec.d) < 120) {
          hurtPlayerFrom(e, Math.round(e.damage * 1.3), 126);
          FX("arc", ec.x + e.dir * 26, e.z, { dy: 12, r: 18, a0: -76, a1: 76, c: "#d8e4f0", dir: e.dir });
        }
      }
      return;
    }
    if (dist2(c.x, c.d, ec.x, ec.d) > 74) moveEnemyToward(e, e.speed * 1.25, dt, 66);
    else if (e.isoCd <= 0) { e.telegraph = 0.58; e.isoCd = 1.8; }
  }

  // 小恶魔：保持中距离丢火球
  function updateIsoImp(e, dt, c, ec) {
    if (e.telegraph > 0) {
      e.telegraph -= dt;
      if (e.telegraph <= 0) shootAtPlayer(e, 320, e.damage, "#ff8a4a");
      return;
    }
    const d = dist2(c.x, c.d, ec.x, ec.d);
    if (d < 190) moveEnemyToward(e, -e.speed * 1.5, dt, 0);
    else if (d > 320) moveEnemyToward(e, e.speed * 1.5, dt, 0);
    if (e.isoCd <= 0 && d < 520) { e.telegraph = 0.35; e.isoCd = 2.0 + Math.random() * 0.7; }
  }

  function updateIsoBoss(e, dt) {
    const b = B();
    const p = b.game.player;
    const c = playerCenter();
    const ec = enemyCenter(e);
    const d = dist2(c.x, c.d, ec.x, ec.d);
    const enraged = e.hp < e.maxHp / 2;
    if (e.isoCharge > 0) {
      e.isoCharge -= dt;
      moveActor({ get x() { return ec.x; }, set x(v) { e.x = v - e.w / 2; }, get d() { return ec.d; }, set d(v) { e.z = v; } }, e.isoVx * dt, e.isoVd * dt, e.w * 0.3);
      hurtPlayerFrom(e, e.damage, e.w * 0.45 + 20);
      return;
    }
    if (e.telegraph > 0) {
      e.telegraph -= dt;
      if (e.telegraph <= 0) {
        if (e.isoAtk === "charge") {
          const len = Math.hypot(c.x - ec.x, c.d - ec.d) || 1;
          e.isoVx = (c.x - ec.x) / len * 460;
          e.isoVd = (c.d - ec.d) / len * 460;
          e.isoCharge = 0.5;
          b.playSound("boss");
        } else {
          const n = enraged ? 14 : 10;
          for (let i = 0; i < n; i++) {
            const a = i / n * Math.PI * 2 + Math.random() * 0.2;
            S.eshots.push({ x: ec.x, d: ec.d, vx: Math.cos(a) * 230, vd: Math.sin(a) * 230, r: 9, dmg: Math.round(e.damage * 0.75), life: 2.6, kind: "boss" });
          }
          b.shake(4);
        }
      }
      return;
    }
    if (e.isoCd <= 0 && d < 900) {
      e.isoAtk = Math.random() < 0.55 ? "charge" : "radial";
      e.telegraph = enraged ? 0.4 : 0.55;
      e.isoCd = enraged ? 1.25 : 1.9;
      FLOAT(ec.x, e.z, e.isoAtk === "charge" ? "冲锋！" : "魔弹！", "#ffcf5a", 15, 104);
    } else if (d > 120) {
      moveEnemyToward(e, e.speed * (enraged ? 3 : 2.4), dt, 110);
    }
    hurtPlayerFrom(e, Math.round(e.damage * 0.6), e.w * 0.4 + 16);
  }

  function shootAtPlayer(e, speed, dmg, color) {
    const c = playerCenter();
    const ec = enemyCenter(e);
    const len = Math.hypot(c.x - ec.x, c.d - ec.d) || 1;
    S.eshots.push({
      x: ec.x, d: ec.d, vx: (c.x - ec.x) / len * speed, vd: (c.d - ec.d) / len * speed,
      r: 9, dmg, life: 2.6, kind: color
    });
    FX("flash", ec.x, e.z, { dy: 12, r: 6, c: color });
    B().playSound("swing");
  }

  function updateShots(dt) {
    const b = B();
    const p = b.game.player;
    const c = playerCenter();
    // 玩家投射物
    for (const s of S.shots) {
      s.x += s.vx * dt; s.d += s.vd * dt; s.life -= dt;
      if (s.life <= 0 || blocked(s.x, s.d, 8)) {
        s.dead = true;
        if (s.aoe) { FX("ring", s.x, s.d, { dy: 10, r0: 6, r1: 54, c: s.color || "#ffb066" }); BURST(s.x, s.d, s.color || "#ffb066", 10); }
        continue;
      }
      for (const e of b.game.enemies) {
        if (!e.active || s.hit.has(e.id)) continue;
        if (dist2(s.x, s.d, e.x + e.w / 2, e.z) > s.r + e.w / 2) continue;
        s.hit.add(e.id);
        hitTarget(e, 1, { dmg: s.dmg, kb: 170, stop: 0.03, shake: 2, tex: "impact_burst" });
        if (s.aoe) {
          for (const o of b.game.enemies) {
            if (!o.active || o === e) continue;
            if (dist2(s.x, s.d, o.x + o.w / 2, o.z) > s.aoe + o.w / 2) continue;
            hitTarget(o, 1, { dmg: s.dmg * 0.55, kb: 120, stop: 0.02, shake: 1.5, tex: "impact_burst" });
          }
          FX("ring", s.x, s.d, { dy: 10, r0: 6, r1: 54, c: s.color || "#ffb066" });
        }
        s.pierce -= 1;
        if (s.pierce <= 0) { s.dead = true; break; }
      }
    }
    S.shots = S.shots.filter(s => !s.dead);
    // 敌方弹
    for (const s of S.eshots) {
      s.x += s.vx * dt; s.d += s.vd * dt; s.life -= dt;
      if (s.life <= 0) { s.dead = true; continue; }
      if (dist2(s.x, s.d, c.x, c.d) < s.r + 16) {
        s.dead = true;
        if (!p.dead && p.invuln <= 0) { S.roomHits++; b.hurtPlayer(s.dmg, s.x); }
        BURST(s.x, s.d, s.kind === "boss" ? "#ff9a6a" : "#b48cff", 8);
        continue;
      }
      if (blocked(s.x, s.d, 4)) { s.dead = true; FX("flash", s.x, s.d, { dy: 12, r: 5, c: "#9fd6ea" }); }
    }
    S.eshots = S.eshots.filter(s => !s.dead);
  }

  function updateHazards(dt) {
    const b = B();
    const p = b.game.player;
    const c = playerCenter();
    for (const h of S.room.hazards) {
      h.tick = (h.tick || 0) - dt;
      if (h.tick <= 0 && !p.dead && p.invuln <= 0 && dist2(c.x, c.d, h.x, h.d) < h.r - 4) {
        h.tick = 0.85;
        S.roomHits++;
        b.hurtPlayer(Math.max(6, Math.round(p.maxHp * 0.05)), h.x);
        FX("flash", h.x, h.d, { dy: 10, r: 12, c: h.kind === "ember" ? "#ff7a2e" : "#9fe8ff" });
      }
    }
  }

  function updateDropsIso() {
    const b = B();
    const p = b.game.player;
    const c = playerCenter();
    const room = S.room;
    for (const drop of room.drops) {
      if (!drop.active) continue;
      if (drop.isoD === undefined) initDrop(drop, null);
      const pt = P(drop.isoX, drop.isoD);
      drop.x = pt.x;
      drop.y = pt.y - 12 - Math.sin(b.game.time * 4 + (drop.id || 0)) * 2;
      if (dist2(c.x, c.d, drop.isoX, drop.isoD) < 40) {
        b.pickupDrop(drop);
        drop.active = false;
      }
    }
    room.drops = room.drops.filter(d => d.active);
    b.game.drops = room.drops;
  }

  // ---------- 房间推进 ----------
  function roomClearedReward() {
    const b = B();
    const game = b.game;
    const room = S.room;
    if (room.cleared) return;
    room.cleared = true;
    S.doorCool = 0.5;
    const isBoss = room.type === "boss";
    const combat = room.combat;
    const secs = Math.max(1, game.time - (combat.startTime || game.time));
    const score = 100 + (combat.maxCombo || 0) * 0.5 - (S.roomHits || 0) * 13 - Math.max(0, secs - 100) * 0.15;
    const rank = score >= 95 ? "S" : score >= 72 ? "A" : score >= 50 ? "B" : score >= 30 ? "C" : "D";
    const gold = isBoss ? 450 : 90 + S.index * 18;
    const xp = isBoss ? 200 : 55;
    game.gold += gold;
    b.gainHeroXp(xp);
    b.earnPopularity(isBoss ? 10 : 3);
    b.questProgress("sweep");
    FLOAT(game.player.x + 14, game.player.z, `+${gold} 金币`, "#ffd75a", 17);
    b.addMessage(isBoss
      ? "Boss 已击败！拾取战利品，走进东侧传送门凯旋。"
      : `房间已清理，东侧大门开启（评级 ${rank}）。`, isBoss ? "good" : "gold");
    if (isBoss) {
      game.stats.bossKills++;
      S.portal = { x: b.ISO.W - 130, d: b.ISO.D / 2, t: 0 };
      b.playSound("victory");
    } else b.playSound("clear");
    FX("ring", game.player.x + 14, game.player.z, { dy: 20, r0: 6, r1: 70, c: "#8ef0bd" });
    b.refreshPanel?.();
  }

  function advanceRoom(dir) {
    const b = B();
    const run = b.game.dungeon;
    if (dir > 0) {
      if (S.index >= run.rooms.length - 1) return;
      loadRoom(S.index + 1, "west");
    } else {
      if (S.index <= 0) return;
      loadRoom(S.index - 1, "east");
    }
    S.fade = 0.5;
    b.playSound("portal");
  }

  function finishRun() {
    const b = B();
    const game = b.game;
    game.bestClear = Math.max(game.bestClear || 0, game.difficulty);
    game.difficulty++;
    game.dungeon.active = false;
    S.run = null;
    b.returnTown(true);
  }

  function leaveToTown() {
    const b = B();
    b.returnTown(false);
  }

  function nearPoint(x, d, r) {
    const c = playerCenter();
    return dist2(c.x, c.d, x, d) <= r;
  }

  function inDoorZone(side) {
    const b = B();
    const R = b.ISO;
    const c = playerCenter();
    if (Math.abs(c.d - R.D / 2) > 100) return false;
    return side === "east" ? c.x > R.W - 90 : c.x < 90;
  }

  function interact() {
    const b = B();
    if (!S.room) return;
    if (S.chest && !S.chest.opened && nearPoint(S.chest.x, S.chest.d, 60)) { openChest(); return; }
    if (S.portal && nearPoint(S.portal.x, S.portal.d, 60)) { finishRun(); return; }
    if (S.index === 0 && inDoorZone("west")) { leaveToTown(); return; }
    if (S.room.cleared && inDoorZone("east") && S.room.type !== "boss") { advanceRoom(1); return; }
    if (S.room.cleared && inDoorZone("west") && S.index > 0) { advanceRoom(-1); return; }
  }

  function useShrine() {
    const b = B();
    const game = b.game;
    const s = S.shrine;
    if (!s || s.used) return;
    s.used = true;
    const roll = Math.random();
    let title;
    if (roll < 0.34) {
      game.dungeon.buffAtk = (game.dungeon.buffAtk || 0) + 0.12;
      title = "力量祝福 · 攻击 +12%";
    } else if (roll < 0.68) {
      game.dungeon.buffSpeed = (game.dungeon.buffSpeed || 0) + 0.08;
      title = "疾风祝福 · 移速 +8%";
    } else {
      const p = game.player;
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.45));
      title = "生命祝福 · 回复 45% 生命";
    }
    b.addMessage(`祭坛回应了你——${title}。`, "good");
    FLOAT(s.x, s.d, title, "#ffe9a8", 16, 74);
    FX("ring", s.x, s.d, { dy: 14, r0: 8, r1: 96, c: "#ffe9a8" });
    b.playSound("rare");
    roomClearedReward();
  }

  function openChest() {
    const b = B();
    const chest = S.chest;
    if (!chest || chest.opened) return;
    chest.opened = true;
    const room = S.room;
    const game = b.game;
    const drops = [
      { kind: "gold", amount: 120 + Math.floor(Math.random() * 90) + game.difficulty * 20 },
      { kind: "item", item: b.rollItem(10, true, 1) },
      { kind: Math.random() < 0.5 ? "heal" : "mana" }
    ];
    if (Math.random() < 0.65) drops.push({ kind: "equip", item: b.rollEquip(1) });
    drops.forEach((d, i) => {
      const drop = { id: (b.uid ? b.uid() : Date.now() + i), ...d, x: 0, y: 0, w: 16, h: 16, vx: 0, vy: 0, active: true };
      drop.isoX = chest.x + (i - 1) * 34;
      drop.isoD = chest.d + (i % 2 ? 24 : -24);
      room.drops.push(drop);
    });
    b.addMessage("宝箱开启：战利品散落一地。", "rare");
    b.playSound("rare");
    FX("ring", chest.x, chest.d, { dy: 14, r0: 6, r1: 64, c: "#ffd75a" });
    roomClearedReward();
  }

  // ---------- 主更新 ----------
  function update(dt) {
    const b = B();
    if (!b || !S.room) return;
    const game = b.game;
    const p = game.player;
    const keys = b.keys;
    const R = b.ISO;
    // 打开面板 / 手册时冻结战场，避免翻包时被怪围殴
    if (game.panelOpen || game.helpOpen) return;
    S.roomTime += dt;
    S.fade = Math.max(0, S.fade - dt);
    S.enterAnim = Math.max(0, S.enterAnim - dt);
    S.doorCool = Math.max(0, S.doorCool - dt);
    S.attackCd = Math.max(0, S.attackCd - dt);
    S.comboT = Math.max(0, S.comboT - dt);
    S.swing = Math.max(0, S.swing - dt);
    S.dodgeT = Math.max(0, S.dodgeT - dt);
    S.dodgeCd = Math.max(0, S.dodgeCd - dt);
    for (const k of Object.keys(S.skillCds)) S.skillCds[k] = Math.max(0, S.skillCds[k] - dt);
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.perfect = Math.max(0, (p.perfect || 0) - dt);
    p.armor = Math.max(0, (p.armor || 0) - dt);
    p.dodgeCd = Math.max(0, (p.dodgeCd || 0) - dt);
    for (const k of ["k", "l", "u", "o", "c"]) p.cds[k] = Math.max(0, (p.cds[k] || 0) - dt);
    p.focus = p.focus || { v: 0, ult: 0 };
    if (p.focus.ult > 0) p.focus.ult = Math.max(0, p.focus.ult - dt);
    p.mp = Math.min(p.maxMp, p.mp + dt * 1.4);
    p.guard = !p.dead && !!keys.q && S.dodgeT <= 0;

    if (p.dead || game.paused) return;

    // 移动
    let mx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    let md = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    if (mx || md) {
      const len = Math.hypot(mx, md);
      mx /= len; md /= len;
      S.lastMoveAngle = Math.atan2(md, mx);
    }
    const c = playerCenter();
    if (S.dodgeT > 0) {
      moveActor({ get x() { return c.x; }, set x(v) { c.x = v; }, get d() { return c.d; }, set d(v) { c.d = v; } }, S.dodgeDx * 760 * dt, S.dodgeDd * 760 * dt, 14);
      applyPlayerOffset(c);
    } else if (mx || md) {
      const speed = (p.speed || 220) * 1.15 * (1 + (b.game.dungeon?.buffSpeed || 0)) * (p.guard ? 0.55 : 1) * (p.focus.ult > 0 ? 1.12 : 1) * (S.attackCd > 0.16 ? 0.72 : 1);
      moveActor({ get x() { return c.x; }, set x(v) { c.x = v; }, get d() { return c.d; }, set d(v) { c.d = v; } }, mx * speed * dt, md * speed * dt, 14);
      applyPlayerOffset(c);
      p.vx = mx * (p.speed || 220);
      p.dir = mx >= 0 ? 1 : -1;
      p.runTime = (p.runTime || 0) + dt * 10;
    } else {
      p.vx = 0;
    }
    syncPlayer();

    // 人物动作逐帧推进：p.move 直接喂给 hero-anim 的姿势时间轴
    if (p.move) {
      p.move.t = (p.move.t || 0) + dt;
      if (p.move.t >= (p.move.def?.dur || 0.3)) p.move = null;
    }
    if (S.strike) {
      S.strike.t -= dt;
      if (S.strike.t <= 0) { resolveStrike(S.strike); S.strike = null; }
    }

    // 按住 J 连续攻击
    if (keys.j && S.attackCd <= 0) tryAttack();

    updateEnemies(dt);
    updateShots(dt);
    updateHazards(dt);
    updateDropsIso();

    // 房间清理判定
    if (!S.room.cleared && S.room.type !== "start" && S.room.type !== "treasure" && S.room.type !== "shrine" &&
      S.room.started && S.room.enemies.every(e => !e.active)) {
      roomClearedReward();
    }
    if (S.room.type === "treasure" && !S.room.cleared && S.chest?.opened) roomClearedReward();
    if (S.shrine && !S.shrine.used && nearPoint(S.shrine.x, S.shrine.d, 58)) useShrine();
    if (S.room.type === "start" && !S.room.cleared) S.room.cleared = true;

    // 走进东门自动推进（需已清理）；Boss 房由传送门 E 结束
    if (S.room.cleared && S.doorCool <= 0 && S.room.type !== "boss" && inDoorZone("east")) {
      advanceRoom(1);
    }

    S.prompt = "";
    if (S.room.type === "boss" && S.room.cleared && S.portal && nearPoint(S.portal.x, S.portal.d, 60)) S.prompt = "E  走进传送门，凯旋回城";
    else if (S.index === 0 && inDoorZone("west")) S.prompt = "E  使用传送阵返回城镇";
    else if (S.chest && !S.chest.opened && nearPoint(S.chest.x, S.chest.d, 60)) S.prompt = "E  打开宝箱";
    else if (S.room.type !== "boss" && S.room.cleared && inDoorZone("east")) S.prompt = "向东走，前往下一间";
    else if (S.room.cleared && S.index > 0 && inDoorZone("west")) S.prompt = "E  返回上一间";
  }

  // ---------- 输入 ----------
  function onKey(key) {
    const b = B();
    if (!b) return;
    const p = b.game.player;
    if (p.dead || b.game.panelOpen || b.game.helpOpen) return;
    if (key === "j") tryAttack();
    else if (key === "shift") tryDodge();
    else if (key === "r") releaseIsoUlt();
    else if (key === "c") bossSkillNova();
    else if (key === "e") interact();
    else if (key === "k" || key === "l" || key === "u" || key === "o") castSkill(key);
  }

  function prompt() {
    return S.prompt ? { text: S.prompt, action: "iso" } : null;
  }

  function isActive() {
    const game = B()?.game;
    return !!(game && game.dungeon?.iso && (game.mode === "dungeon" || (game.mode === "dead" && game.savedInDungeon)));
  }

  function reset() {
    S.run = null; S.room = null; S.shots = []; S.eshots = []; S.portal = null; S.chest = null;
  }

  window.MDIso = {
    enter, update, onKey, prompt, isActive, reset, draw,
    get active() { return isActive(); },
    get room() { return S.room; },
    get state() { return S; },
    skillBar() {
      const b = B();
      const p = b?.game.player;
      if (!p) return [];
      return Object.entries(SKILLS).map(([k, s]) => ({
        glyph: k.toUpperCase(), name: s.name,
        color: (p.mp < s.mp || (p.cds[k] || 0) > 0) ? "#6a86a8" : b.heroClass().color,
        cd: (p.cds[k] || 0) / s.cd, dim: p.mp < s.mp
      }));
    },
    // 调试 / 自动化测试入口：直接进入指定房间或把玩家放到房间坐标
    goto(index) {
      if (!S.room || !B()?.game.dungeon) return;
      loadRoom(clampN(index | 0, 0, B().game.dungeon.rooms.length - 1), "west");
    },
    teleport(x, d) {
      if (!S.room) return;
      const p = B().game.player;
      p.x = clampN(x, 44, B().ISO.W - 44) - p.w / 2;
      p.z = clampN(d, 34, B().ISO.D - 34);
      syncPlayer();
    }
  };

  // ---------- 绘制 ----------
  const COL = {
    wall: "#0c0e12", wall2: "#15191f", wall3: "#1e2428",
    floor: "#22231f", floor2: "#2c2d26", edge: "#090a08",
    line: "rgba(220,210,180,0.05)", moss: "#45502f", rock: "#4a4640",
    rockHi: "#6d675c", rockDark: "#282520", crystal: "#3f6f96",
    crystalHi: "#8fd0ff", iron: "#59606e", gold: "#e8b84a"
  };

  function q(x, d) {
    const pt = P(x, d);
    return { x: B().snap(pt.x), y: B().snap(pt.y) };
  }
  function poly(ctx, pts, fill) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function drawBackdrop(ctx, room) {
    const b = B();
    const R = b.ISO;
    const W = b.BW, H = b.BH;
    b.rect(0, 0, W, H, COL.wall);
    // 后墙砖块
    const backY = q(0, 0).y;
    for (let y = 0; y < backY; y += 12) {
      b.rect(0, y, W, 11, y % 24 ? COL.wall2 : COL.wall3);
      for (let x = (y % 24 ? -10 : 0); x < W; x += 30) {
        b.rect(x, y, 1, 11, "rgba(0,0,0,0.22)");
        b.rect(x + 1, y, 28, 1, "rgba(255,255,255,0.035)");
      }
    }
    // 后墙火把与拱门装饰
    for (let x = 60; x < W - 40; x += 92) {
      const flick = 0.55 + Math.sin(b.game.time * 8 + x) * 0.2;
      b.rect(x, backY - 30, 3, 12, COL.iron);
      b.rect(x - 1, backY - 34, 5, 5, "#ff9a48");
      b.rect(x, backY - 33, 3, 3, flick > 0.6 ? "#ffe28a" : "#ffb347");
    }
    // 地面
    const f0 = q(0, 0), f1 = q(R.W, 0), f2 = q(R.W, R.D), f3 = q(0, R.D);
    poly(ctx, [f0, f1, f2, f3], COL.floor);
    // 地砖网格
    ctx.strokeStyle = COL.line;
    ctx.lineWidth = 1;
    for (let x = 0; x <= R.W; x += 100) {
      const a = q(x, 0), c = q(x, R.D);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    }
    for (let d = 0; d <= R.D; d += 70) {
      const a = q(0, d), c = q(R.W, d);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    }
    // 主题染色
    const theme = b.DUNGEON_THEMES[room.theme % b.DUNGEON_THEMES.length];
    ctx.save();
    ctx.globalAlpha = Math.min(0.28, theme.alpha * 2.2);
    poly(ctx, [f0, f1, f2, f3], theme.tint);
    ctx.restore();
    // 侧墙厚度
    poly(ctx, [q(0, 0), q(0, R.D), { x: q(0, R.D).x, y: q(0, R.D).y + 10 }, { x: q(0, 0).x, y: q(0, 0).y + 10 }], COL.edge);
    poly(ctx, [q(R.W, 0), q(R.W, R.D), { x: q(R.W, R.D).x, y: q(R.W, R.D).y + 10 }, { x: q(R.W, 0).x, y: q(R.W, 0).y + 10 }], COL.edge);
    // 前沿压暗
    const front = q(0, R.D).y;
    b.rect(0, front, W, H - front, COL.edge);
    b.rect(0, front, W, 2, "rgba(120,150,200,0.14)");
  }

  function drawDecor(ctx, room) {
    const b = B();
    const t = b.game.time;
    for (const dr of room.decor || []) {
      const p = q(dr.x, dr.d);
      if (dr.kind === "crack") {
        ctx.save(); ctx.globalAlpha = 0.5; ctx.strokeStyle = "#0c1018"; ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const a = dr.rot + i * 2.1;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.cos(a) * 7, p.y + Math.sin(a) * 3);
          ctx.stroke();
        }
        ctx.restore();
      } else if (dr.kind === "bone") {
        b.rect(p.x - 4, p.y - 2, 7, 1, "#b9b0a0");
        b.rect(p.x + 1, p.y + 1, 5, 1, "#9a9182");
      } else if (dr.kind === "moss") {
        b.rect(p.x - 5, p.y, 4, 1, "#395a3a");
        b.rect(p.x + 1, p.y - 1, 3, 1, "#456b45");
      } else if (dr.kind === "rune") {
        ctx.save(); ctx.globalAlpha = 0.22 + 0.1 * Math.sin(t * 2 + dr.rot);
        ctx.strokeStyle = "#8f7bd6"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 7, 3, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      } else if (dr.kind === "ember") {
        ctx.save(); ctx.globalAlpha = 0.3 + 0.1 * Math.sin(t * 3 + dr.rot);
        b.rect(p.x - 3, p.y - 1, 6, 3, "#5a1e10");
        b.rect(p.x - 1, p.y - 2, 2, 1, "#ff7a2e");
        ctx.restore();
      } else if (dr.kind === "ice") {
        b.rect(p.x - 3, p.y - 1, 6, 1, "#2f5a70");
        b.rect(p.x - 1, p.y - 2, 2, 3, "#7fc8e8");
      }
    }
  }

  function drawObstacle(ctx, o) {
    const b = B();
    {
      const base = [q(o.x, o.d), q(o.x + o.w, o.d), q(o.x + o.w, o.d + o.h), q(o.x, o.d + o.h)];
      // 地面阴影
      ctx.save();
      ctx.globalAlpha = 0.35;
      poly(ctx, base, "#000000");
      ctx.restore();
      const lift = o.kind === "wall" ? 15 : o.kind === "crystal" ? 22 : 18;
      const top = base.map(p => ({ x: p.x, y: p.y - lift }));
      poly(ctx, top, o.kind === "crystal" ? COL.crystal : o.kind === "wall" ? COL.rockDark : COL.rock);
      // 前面
      poly(ctx, [base[3], base[2], top[2], top[3]], o.kind === "crystal" ? "#2f5673" : "#20242f");
      poly(ctx, [base[2], base[1], top[1], top[2]], "#171b24");
      // 高光
      ctx.strokeStyle = o.kind === "crystal" ? COL.crystalHi : COL.rockHi;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(top[0].x, top[0].y); ctx.lineTo(top[1].x, top[1].y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (o.kind === "crystal") {
        ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = "#a8e4ff";
        const c0 = top[0];
        ctx.fillRect(c0.x + 4, c0.y + 4, 2, 2);
        ctx.fillRect(c0.x + (top[1].x - top[0].x) * 0.6, c0.y + 6, 2, 2);
        ctx.restore();
      }
    }
  }

  function drawDoors(ctx, room) {
    const b = B();
    const R = b.ISO;
    const cE = q(R.W - 8, R.D / 2);
    const cW = q(8, R.D / 2);
    drawDoor(ctx, cE, room.cleared && room.type !== "boss", "east");
    drawDoor(ctx, cW, room.cleared || S.index === 0, "west");
  }

  function drawDoor(ctx, p, open, side) {
    const b = B();
    const t = b.game.time;
    ctx.save();
    ctx.globalAlpha = open ? 0.75 : 0.9;
    b.rect(p.x - 12, p.y - 34, 24, 40, open ? "#14313a" : "#15161e");
    b.rect(p.x - 12, p.y - 34, 24, 2, open ? "#6fe0c8" : "#3a4050");
    if (open) {
      for (let i = 0; i < 3; i++) {
        const a = 0.18 + 0.1 * Math.sin(t * 3 + i);
        ctx.globalAlpha = a;
        b.rect(p.x - 9 + i * 6, p.y - 31, 4, 34, "#7fead0");
      }
      ctx.globalAlpha = 0.9;
      b.rect(p.x - 2, p.y - 18, 4, 4, "#e8fff8");
    } else {
      for (let i = 0; i < 4; i++) b.rect(p.x - 10 + i * 6, p.y - 33, 2, 37, "#4a5060");
      b.rect(p.x - 10, p.y - 18, 20, 2, "#4a5060");
    }
    ctx.restore();
    b.text(side === "east" ? "→" : "←", p.x, p.y - 44, open ? "#9ff5df" : "#5a6270", 12, "center", "rgba(0,0,0,0.5)");
  }

  function drawHazards(ctx, room) {
    const b = B();
    const t = b.game.time;
    for (const h of room.hazards) {
      const p = q(h.x, h.d);
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = h.kind === "ember" ? "#3a140c" : "#122a3a";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, b.snap(h.r), b.snap(h.r) * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      const pulse = 0.5 + 0.5 * Math.sin(t * 3 + h.x);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2 + t * 0.4;
        const rx = p.x + Math.cos(a) * b.snap(h.r) * 0.66;
        const ry = p.y + Math.sin(a) * b.snap(h.r) * 0.28;
        b.rect(rx, ry - 2 - pulse * 3, 2, 4, h.kind === "ember" ? "#ff7a2e" : "#9fe8ff");
      }
      ctx.restore();
    }
  }

  function drawShrine(ctx) {
    const b = B();
    const s = S.shrine;
    if (!s) return;
    const p = q(s.x, s.d);
    const t = b.game.time;
    ctx.save();
    ctx.globalAlpha = s.used ? 0.35 : 0.55 + 0.12 * Math.sin(t * 2.4);
    ctx.strokeStyle = "#ffe9a8";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 16, 7, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    b.rect(p.x - 8, p.y - 12, 16, 10, "#4a4258");
    b.rect(p.x - 8, p.y - 12, 16, 2, "#7a6f8e");
    b.rect(p.x - 6, p.y - 4, 12, 2, "#2a2434");
    if (!s.used) {
      const g = 0.55 + 0.2 * Math.sin(t * 4);
      ctx.save();
      ctx.globalAlpha = g;
      ctx.fillStyle = "#ffe9a8";
      ctx.beginPath(); ctx.arc(p.x, p.y - 16, 4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = g * 0.4;
      ctx.beginPath(); ctx.arc(p.x, p.y - 16, 8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    b.text(s.used ? "祭坛（已使用）" : "祝福祭坛", p.x, p.y - 34, s.used ? "#7a7f8e" : "#ffe9a8", 11, "center", "rgba(0,0,0,0.55)");
  }

  function drawChest(ctx) {
    const b = B();
    const chest = S.chest;
    if (!chest) return;
    const p = q(chest.x, chest.d);
    b.rect(p.x - 9, p.y - 12, 18, 11, "#6b4422");
    b.rect(p.x - 9, p.y - 12, 18, 2, "#a06a32");
    b.rect(p.x - 9, p.y - 4, 18, 2, "#3d2410");
    b.rect(p.x - 2, p.y - 9, 4, 5, chest.opened ? "#3a2a12" : "#ffd75a");
    if (!chest.opened) {
      const g = 0.2 + 0.12 * Math.sin(b.game.time * 4);
      ctx.save(); ctx.globalAlpha = g;
      b.rect(p.x - 14, p.y - 20, 28, 20, "#ffd75a");
      ctx.restore();
    }
  }

  function drawPortal(ctx) {
    const b = B();
    if (!S.portal) return;
    const p = q(S.portal.x, S.portal.d);
    const t = b.game.time;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = "rgba(255,215,90,0.22)";
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 16, 7, 0, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const r = 10 + i * 5 + Math.sin(t * 3 + i) * 2;
      ctx.globalAlpha = 0.55 - i * 0.1;
      ctx.strokeStyle = i % 2 ? "#ffe98a" : "#ffd75a";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 18, r, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    b.text("传送门", p.x, p.y - 42, "#ffe9a8", 12, "center", "rgba(0,0,0,0.6)");
  }

  function drawSwing(ctx) {
    const b = B();
    if (S.swing <= 0) return;
    const p = b.game.player;
    const origin = q(p.x + p.w / 2, p.z);
    const prog = 1 - S.swing / 0.2;
    ctx.save();
    ctx.globalAlpha = Math.min(1, S.swing * 5);
    ctx.strokeStyle = "#fff1a8";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = S.swingAngle - 0.9 + i * 0.32;
      const r = b.snap(S.swingReach) * (0.7 + i * 0.12);
      ctx.beginPath();
      ctx.arc(origin.x, origin.y - 12, r, a - 0.45 + prog * 0.3, a + 0.25 + prog * 0.3);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = "#ffd75a";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(origin.x, origin.y - 12, b.snap(S.swingReach) * 0.9, S.swingAngle - 1.2, S.swingAngle + 1.2);
    ctx.stroke();
    ctx.restore();
  }

  function drawShots(ctx) {
    const b = B();
    for (const s of S.shots) {
      const p = q(s.x, s.d);
      const col = s.color || "#fff3d6";
      const rr = Math.max(1, b.snap(s.r));
      const bx = s.vx, bd = s.vd;
      const len = Math.hypot(bx, bd) || 1;
      const tx = p.x - bx / len * Math.min(16, rr * 2.4);
      const ty = (p.y - 14) - (bd / len) * Math.min(12, rr * 2.2);
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, rr * 0.7);
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(p.x, p.y - 14); ctx.stroke();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(p.x, p.y - 14, rr + 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = "#fff8ea";
      ctx.beginPath(); ctx.arc(p.x, p.y - 14, Math.max(1, rr * 0.7), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (const s of S.eshots) {
      const p = q(s.x, s.d);
      const color = s.kind === "boss" ? "#ff9a6a" : typeof s.kind === "string" && s.kind.startsWith("#") ? s.kind : "#b48cff";
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(p.x, p.y - 12, b.snap(s.r) + 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(p.x, p.y - 12, Math.max(1, b.snap(s.r) - 3), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function drawMinimap(ctx) {
    const b = B();
    const run = b.game.dungeon;
    if (!run?.rooms) return;
    const n = run.rooms.length;
    const size = 5, gap = 4;
    let x = Math.round(b.BW / 2 - (n * (size + gap)) / 2);
    const y = 54;
    ctx.save();
    ctx.globalAlpha = 0.9;
    for (const room of run.rooms) {
      let color = "#3a4254";
      if (room.type === "boss") color = "#8a4a5a";
      if (room.type === "treasure") color = "#7a6430";
      if (room.type === "shrine") color = "#5a7aa8";
      if (room.cleared) color = "#5fa47a";
      if (room.id === S.index) color = "#ffe9a8";
      ctx.fillStyle = color;
      ctx.fillRect(x, y, size, size);
      if (room.id === S.index) { ctx.strokeStyle = "#fff6d8"; ctx.strokeRect(x - 1, y - 1, size + 2, size + 2); }
      x += size + gap;
    }
    ctx.restore();
  }

  function draw(ctx) {
    const b = B();
    if (!b || !S.room) return;
    const game = b.game;
    drawBackdrop(ctx, S.room);
    drawDecor(ctx, S.room);
    drawHazards(ctx, S.room);
    drawDoors(ctx, S.room);
    if (S.chest) drawChest(ctx);
    if (S.shrine) drawShrine(ctx);
    drawPortal(ctx);
    // 掉落物（复用既有图标绘制）
    for (const drop of S.room.drops) if (drop.active) b.drawDrop(drop);
    // 按纵深排序：柱子 / 石台会正确遮挡站在它后面的角色
    const actors = [];
    for (const o of S.room.obstacles) actors.push({ d: o.d + o.h + 1, draw: () => drawObstacle(ctx, o) });
    for (const e of game.enemies) if (e.active) actors.push({ d: e.z || 0, draw: () => b.drawEnemy(e) });
    actors.push({ d: game.player.z || 0, draw: () => { b.drawGuardAura?.(game.player); b.drawPlayer(game.player); } });
    actors.sort((a, c) => a.d - c.d).forEach(a => a.draw());
    drawSwing(ctx);
    drawShots(ctx);
    b.drawWorldParticles();
    // 氛围：贴地雾 + 暗角
    const vig = ctx.createRadialGradient(b.BW / 2, b.BH / 2, 90, b.BW / 2, b.BH / 2, 300);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(3,4,10,0.46)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, b.BW, b.BH);
    if (S.fade > 0) {
      ctx.fillStyle = `rgba(2,3,8,${Math.min(0.9, S.fade * 1.8)})`;
      ctx.fillRect(0, 0, b.BW, b.BH);
    }
    drawMinimap(ctx);
  }

  // [[ISO-PART3-END]]
})();
