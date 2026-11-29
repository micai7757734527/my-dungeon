(() => {
  "use strict";

  // 页面接口：gameCanvas 为必需画布，其余节点不存在时会自动创建。
  const W = 960;
  const H = 540;
  const SAVE_KEY = "my-dungeon-save-v1";
  const TOWN_WIDTH = 3510;   // 城镇总宽：最东地块终点 3470（2026-11-29 主城扩建 +3 地块）+ 余量
  const ROOM_WIDTH = 1600;
  // 地牢是「纵向大厅 + 纵深战场」：房间比屏幕更高，镜头会跟着角色上下移动；
  // 地面本身是一条纵深带，W/S 可以在纵深里走位（清版格斗的分层站位）。
  const ROOM_HEIGHT = 1000;
  const ROOM_GROUND = 920;      // 底层地面顶面
  const DEPTH = 60;             // 地牢纵深半宽（逻辑像素）：1 单位 z = 1 世界像素，纵深带是主战场
  const DEPTH_REACH = 36;       // 攻击 / 受击允许的纵深差：换层错位即可闪避 / 接近，让纵深带真正可玩
  const DEPTH_VIS = Math.round(DEPTH * 0.5);  // 纵深带视觉半高（缓冲像素）= 30，与判定一一对应
  const TOWN_DEPTH = 52;        // 星落镇的纵深半宽：主城也能前后走，街面有了立体层次
  const TOWN_BACK = -28;        // 往后最多退到这里（再往后就走进店面墙里了）
  const TOWN_FRONT = 46;        // 往前最多站到街沿
  const INTERIOR_DEPTH = 30;    // 室内纵深半宽（留一点空间感，不至于贴墙）
  const STEP_UP = 22;           // 自动上台阶的最大高度（楼梯、上下层）
  const GRAVITY = 1500;
  // —— 视觉舒适度（护眼）：全局压低高频强刺激；改成 1 可恢复原始街机强度 ——
  const FX_COMFORT = { shake: 0.45, flash: 0.45, hitStop: 0.75 };
  const RARITIES = [
    { name: "普通", color: "#b8c4c9", multiplier: 1 },
    { name: "优秀", color: "#63d68a", multiplier: 1 },
    { name: "稀有", color: "#68b7ff", multiplier: 1 },
    { name: "史诗", color: "#d69aff", multiplier: 1 }
  ];
  const ITEMS = [
    [
      { name: "史莱姆凝胶", base: 12, icon: "drop" },
      { name: "柔软蝙蝠翼", base: 15, icon: "wing" },
      { name: "锈蚀骨片", base: 18, icon: "bone" },
      { name: "旧银币", base: 22, icon: "coin" },
      { name: "史莱姆核心", base: 26, icon: "drop" },
      { name: "哥布林獠牙", base: 24, icon: "bone" }
    ],
    [
      { name: "月光蘑菇", base: 36, icon: "mushroom" },
      { name: "精炼矿石", base: 45, icon: "ore" },
      { name: "骑士徽章", base: 55, icon: "badge" },
      { name: "萤光孢子", base: 48, icon: "drop" },
      { name: "萤光苔藓", base: 42, icon: "mushroom" },
      { name: "兽人臂铠残件", base: 66, icon: "badge" }
    ],
    [
      { name: "秘蓝水晶", base: 95, icon: "crystal" },
      { name: "古代卷轴", base: 120, icon: "scroll" },
      { name: "黄金雕像", base: 140, icon: "statue" },
      { name: "深渊魔纹布", base: 110, icon: "scroll" },
      { name: "苍白骑士盔", base: 135, icon: "statue" }
    ],
    [
      { name: "星辉龙核", base: 260, icon: "orb" },
      { name: "时沙沙漏", base: 300, icon: "hourglass" },
      { name: "王者宝冠", base: 340, icon: "crown" },
      { name: "魔像能量核", base: 320, icon: "orb" },
      { name: "虚空碎片", base: 360, icon: "crystal" }
    ]
  ];
  // 破甲体系：武器 pierce = 每击削掉的护甲值；怪物 armor 未破时按比例减伤。
  // 碎甲战锤是铁匠铺的破甲侧线：攻击偏低，但一锤下去护甲成片剥落。
  const WEAPONS = [
    { name: "新手短剑", bonus: 0, pierce: 2, cost: 0 },
    { name: "钢铁阔剑", bonus: 5, pierce: 8, cost: 100 },
    { name: "秘银长剑", bonus: 12, pierce: 15, cost: 300 },
    { name: "星辉大剑", bonus: 22, pierce: 24, cost: 700 },
    { name: "星陨·龙魂大剑", bonus: 34, pierce: 30, cost: 1500 }
  ];
  const BREAKER = { name: "碎甲战锤", bonus: 6, pierce: 32, cost: 280, blunt: true, desc: "钝头重锤，专砸铁甲与岩壳。" };
  const ARMOR_TYPES = {
    plate: { name: "铁甲", color: "#c2cfdd" },
    stone: { name: "岩甲", color: "#c0ab86" }
  };
  // 锤子的普攻独立成一套：慢起手、重顿帧、大击退；剑仍用职业原有的快连段。
  const HAMMER_MOVES = { combo: ["hm_1", "hm_2", "hm_3"], air: "hm_air" };
  const ARMORS = [
    { name: "旅人布衣", reduction: 0, cost: 0 },
    { name: "皮甲", reduction: 0.08, cost: 100 },
    { name: "骑士铠甲", reduction: 0.15, cost: 300 },
    { name: "星辉战甲", reduction: 0.25, cost: 700 },
    { name: "星辉龙鳞铠", reduction: 0.32, cost: 1500 }
  ];
  const SHOP_TIERS = [
    null,
    { slots: 4, cost: 180, name: "街角小铺" },
    { slots: 6, cost: 480, name: "热门商馆" },
    { slots: 8, cost: 0, name: "传说百货" }
  ];
  // 冒险委托：显示在顶部目标条与背包页顶部。need 取当前难度档，完成越多数值越大。
  const QUESTS = [
    { id: "kill", name: "清剿怪物", text: "击杀 %n 只怪物", needs: [10, 16, 24], gold: 70, pop: 2 },
    { id: "sweep", name: "清理区域", text: "清理 %n 个地下城区域", needs: [1, 2, 3], gold: 100, pop: 3 },
    { id: "boss", name: "讨伐魔王", text: "击败 %n 只地下城 Boss", needs: [1, 1, 2], gold: 180, pop: 5 },
    { id: "sell", name: "经营店铺", text: "售出 %n 件商品", needs: [5, 10, 18], gold: 80, pop: 2 },
    { id: "build", name: "建设小镇", text: "建造或升级 %n 座设施", needs: [1, 2, 3], gold: 90, pop: 3 },
    { id: "talk", name: "邻里往来", text: "与居民交谈 %n 次", needs: [2, 3, 5], gold: 60, pop: 3 },
    { id: "capture", name: "伙伴收集", text: "收服 %n 只野生伙伴", needs: [1, 2, 2], gold: 120, pop: 3 },
    { id: "enhance", name: "磨砺装备", text: "强化装备 %n 次", needs: [1, 2, 3], gold: 80, pop: 2 }
  ];
  // 三百年代谢：开局已是第 288 年，之后每过一天推进一年，第 300 年触发终章。
  const GUARD_START_YEAR = 288;
  const GUARD_END_YEAR = 300;
  const WARM_MOMENTS = [
    "黛拉把刚烤好的面包放在你门口，敲了两下门就走了。",
    "古斯一边打磨剑，一边嘟囔：「顺手磨的，别多想。」",
    "莉娅巡逻回来，把一朵路边的小花插在你的柜台缝里。",
    "米娜又写满了一页笔记，最后一行是：「今天店主也很好。」",
    "罗伊蹲在门口算账，算着算着开始哼歌。",
    "露娜校准完钟表，顺手把你店里的挂钟也调准了。",
    "波普把最大的一颗蘑菇挑出来，硬塞给你。",
    "镇上的孩子把你的店当成躲雨的地方，走时留下一句谢谢。",
    "面包房飘来的甜味，把整条街都烘得软软的。",
    "有人在你店门口放了一小篮星落麦穗，没说名字。",
    "傍晚的广场上，大家把椅子搬出来，谁也没提地下城。",
    "夜里巡街时，每一扇窗都还亮着一盏等你回来的灯。",
    "黛拉说：别老一个人守着，镇子也是你的家。",
    "你忽然想起，自己已经很久没有梦见那扇门了。",
    "风把招牌吹得吱呀响，像有人在轻轻说：辛苦了。"
  ];
  const ENDING_CREDITS = [
    { s: "三百年之约", size: 22, color: "#ffe9a8", gap: 18 },
    { s: "—— 星落镇守护纪 ——", size: 10, color: "#c2ad86", gap: 30 },
    { s: "你在这座镇上守了很久。", size: 12, color: "#f3e3b8", gap: 18 },
    { s: "久到面包房的炉火换过三代人，", size: 11, color: "#c2ad86", gap: 12 },
    { s: "久到铁匠的义肢比你先记住每一道剑痕。", size: 11, color: "#c2ad86", gap: 22 },
    { s: "莉娅说，你的眼睛里有一场没下完的雪。", size: 11, color: "#c2ad86", gap: 12 },
    { s: "米娜把你的故事写了七卷，还舍不得写结局。", size: 11, color: "#c2ad86", gap: 22 },
    { s: "露娜的记录里，日出每天晚了零点三秒。", size: 11, color: "#c2ad86", gap: 12 },
    { s: "罗伊说：门上的字我替你守着，你别怕。", size: 11, color: "#c2ad86", gap: 22 },
    { s: "黛拉每天多留一盏灯。她说，晚归的人需要。", size: 11, color: "#c2ad86", gap: 26 },
    { s: "三百年里，你把深渊的梦一直按在门后。", size: 11, color: "#e8cf9a", gap: 16 },
    { s: "直到第三百年的清晨，", size: 11, color: "#e8cf9a", gap: 12 },
    { s: "门里终于传来一句很轻的：谢谢。", size: 11, color: "#ffd75a", gap: 28 },
    { s: "你把剑放在柜台上，像放下一件旧货。", size: 11, color: "#c2ad86", gap: 12 },
    { s: "镇民没有哭。他们只是把街灯一盏盏点亮。", size: 11, color: "#c2ad86", gap: 12 },
    { s: "—— 因为有人要来了。", size: 12, color: "#ffe9a8", gap: 30 },
    { s: "企划 · 程序 · 美术", size: 10, color: "#96825e", gap: 14 },
    { s: "星落镇全体镇民", size: 12, color: "#f3e3b8", gap: 18 },
    { s: "特别感谢", size: 10, color: "#96825e", gap: 14 },
    { s: "每一位在深夜推开店门的顾客", size: 11, color: "#f3e3b8", gap: 12 },
    { s: "以及，屏幕前的你", size: 11, color: "#ffd75a", gap: 26 },
    { s: "MY DUNGEON", size: 14, color: "#ffe9a8", gap: 12 },
    { s: "三百年后，故事重新开始。", size: 11, color: "#c2ad86", gap: 18 }
  ];

  // =====================================================================
  //  关卡轮换系统：Boss 图鉴 / Boss 专属武器 / Boss 技能 / 饰品装备
  //  - 每轮地下城由本轮种子随机组合：房间布局、主题配色、怪物阵容、镇守 Boss；
  //  - 击败 Boss 必掉它的专属武器（唯一被动），并领悟该 Boss 的对应技能（C 键）；
  //  - 饰品全部来自打怪掉落：护符(生命) 戒指(攻击) 饰品(暴击/疾速) 徽记(减伤)。
  // =====================================================================
  const BOSSES = [
    {
      id: "golem", name: "古代魔像", title: "遗迹的守卫", color: "#d69aff",
      w: 88, h: 94, hp: 450, damage: 20, speed: 45,
      attacks: ["charge", "rocks"],
      weapon: { name: "魔像裂地锤", bonus: 8, effect: "stun", effectChance: 0.22, desc: "攻击有 22% 概率震晕敌人 0.9 秒" },
      skillId: "bs_golem", skillName: "崩地震荡"
    },
    {
      id: "lich", name: "寒渊巫妖", title: "冰晶的咒主", color: "#7fdcff",
      w: 76, h: 92, hp: 400, damage: 18, speed: 40,
      attacks: ["bolts", "charge"],
      weapon: { name: "巫妖冰晶杖", bonus: 9, effect: "freeze", effectChance: 0.25, desc: "攻击有 25% 概率冻结敌人 1.1 秒" },
      skillId: "bs_lich", skillName: "冰晶连弹"
    },
    {
      id: "crystal", name: "晶核暴君", title: "深地的震源", color: "#ff9a6a",
      w: 92, h: 100, hp: 520, damage: 22, speed: 42,
      attacks: ["shards", "rocks", "charge"],
      weapon: { name: "暴君晶刃", bonus: 11, critAdd: 0.08, desc: "暴击率 +8%" },
      skillId: "bs_crystal", skillName: "晶陨风暴"
    },
    {
      id: "shade", name: "幽暗领主", title: "影中的猎手", color: "#b48cff",
      w: 80, h: 92, hp: 470, damage: 21, speed: 55,
      attacks: ["blink", "charge", "bolts"],
      weapon: { name: "幽影领主刃", bonus: 10, leech: 0.08, desc: "造成伤害的 8% 化为自身生命" },
      skillId: "bs_shade", skillName: "暗影突袭"
    }
  ];
  function bossForRound() {
    const idx = ((game.difficulty - 1) % BOSSES.length + BOSSES.length) % BOSSES.length;
    return BOSSES[idx];
  }
  function equippedBossWeapon() {
    return (game.bossWeapons || []).find(w => w.uid === game.bossWeaponId) || null;
  }
  function gearTotals() {
    const t = { hp: 0, atk: 0, crit: 0, speed: 0, red: 0 };
    for (const slot of EQUIP_SLOTS) {
      const item = game.gear?.[slot.id];
      if (!item?.equip) continue;
      t.hp += item.equip.hp || 0;
      t.atk += item.equip.atk || 0;
      t.crit += item.equip.crit || 0;
      t.speed += item.equip.speed || 0;
      t.red += item.equip.red || 0;
    }
    const bw = equippedBossWeapon();
    if (bw?.critAdd) t.crit += bw.critAdd;
    return t;
  }
  const DUNGEON_THEMES = [
    { id: "moss", name: "幽绿苔窟", tint: "#4a8a4a", alpha: 0.1, glow: "111,227,208" },
    { id: "bone", name: "骸骨回廊", tint: "#c8b88a", alpha: 0.09, glow: "255,214,140" },
    { id: "crystal", name: "秘蓝晶窟", tint: "#5a8ad8", alpha: 0.13, glow: "140,190,255" },
    { id: "ember", name: "熔火裂隙", tint: "#d8643a", alpha: 0.11, glow: "255,150,90" },
    { id: "shadow", name: "幽影迷宫", tint: "#4a3a7a", alpha: 0.15, glow: "170,130,255" },
    { id: "frost", name: "银霜地宫", tint: "#8ac8e8", alpha: 0.11, glow: "170,230,255" }
  ];
  // 饰品：四个栏位，全部来自打怪掉落；数值随稀有度与难度成长
  const EQUIP_SLOTS = [
    { id: "talisman", name: "护符", stat: "生命" },
    { id: "ring", name: "戒指", stat: "攻击" },
    { id: "charm", name: "饰品", stat: "暴击/疾速" },
    { id: "relic", name: "徽记", stat: "减伤" }
  ];
  const EQUIP_POOL = {
    talisman: [
      { name: "粗布护符", hp: 12 }, { name: "月光护符", hp: 24 }, { name: "秘银护符", hp: 40 }, { name: "星辉护符", hp: 60 }
    ],
    ring: [
      { name: "铜纹戒指", atk: 1 }, { name: "玛瑙戒指", atk: 2 }, { name: "秘银戒指", atk: 4 }, { name: "星辉戒指", atk: 6 }
    ],
    charm: [
      { name: "幸运手环", crit: 0.02 }, { name: "疾风手环", speed: 14 }, { name: "幻影手环", crit: 0.06, speed: 10 }, { name: "时空手环", crit: 0.09, speed: 18 }
    ],
    relic: [
      { name: "石纹徽记", red: 0.012 }, { name: "守护徽记", red: 0.022 }, { name: "圣殿徽记", red: 0.036 }, { name: "龙鳞徽记", red: 0.052 }
    ]
  };
  function rollEquip(minRarity = 0, slotId = null) {
    const roll = Math.random() * 100;
    let rarity = roll < 58 ? 0 : roll < 86 ? 1 : roll < 97 ? 2 : 3;
    if (rarity < minRarity) rarity = minRarity;
    const slots = slotId ? [slotId] : EQUIP_SLOTS.map(s => s.id);
    const slot = slots[Math.floor(Math.random() * slots.length)];
    const tpl = EQUIP_POOL[slot][rarity];
    const item = {
      uid: uid++, name: tpl.name, icon: slot, rarity,
      base: Math.round((10 + rarity * 18) * (1 + (game.difficulty - 1) * 0.08)),
      equip: { slot }
    };
    for (const key of ["hp", "atk", "crit", "speed", "red"]) if (tpl[key]) item.equip[key] = tpl[key];
    return item;
  }
  function equipStatText(item) {
    const e = item.equip || {};
    const parts = [];
    if (e.hp) parts.push(`生命 +${e.hp}`);
    if (e.atk) parts.push(`攻击 +${e.atk}`);
    if (e.crit) parts.push(`暴击 +${Math.round(e.crit * 100)}%`);
    if (e.speed) parts.push(`疾速 +${e.speed}`);
    if (e.red) parts.push(`减伤 +${Math.round(e.red * 100)}%`);
    return parts.join(" · ") || "神秘加成";
  }

  // =====================================================================
  //  职业系统 · 模型数据（纯数据，可被 tools/preview_classes.mjs 离线渲染目检）
  //  网格 20×30（缓冲像素）：第 0-10 行头部 / 11-20 行躯干 / 21-29 行腿脚，'.' 为透明。
  //  面向右绘制，朝左时整张镜像；手臂、武器、披风、光环由渲染层按姿势程序化叠加。
  // [[CLASS-SPRITES:START]]
  // ---------------------------------------------------------------------
  // 面部 v3：成年化 —— 发色眉弓 / 窄眼高光 / 直鼻 / 平直薄唇，去掉幼态腮红
  const HERO_FACE = [
    "....SSSSSSSSSSSS....",
    "...sSSSSSSSSSSSSs...",
    "...sSSSSSSSSSSSSs...",
    "...sSSSSSSSSSSSSs...",
    "...sSSHHSSSSHHSSs...",
    "...sSsESSSSSSEsSs...",
    "...sSSSSSSSSSSSSs...",
    "...sSSSSSSSSSSSSs...",
    "...sSSSSSooSSSSSs...",
    "....sSSSSSSSSSSs....",
    "......ssssssss......"
  ];
  const HERO_LEGS = {
    idle: [
      ".....PPPP..PPPP.....",
      ".....PPPP..PPPP.....",
      ".....pPPP..PPPp.....",
      ".....PPPP..PPPP.....",
      ".....PPPP..PPPP.....",
      ".....FFFF..FFFF.....",
      ".....FFFF..FFFF.....",
      ".....FFFF..FFFF.....",
      ".....FFFFF.FFFFF...."
    ],
    runA: [
      ".....PPPP..PPPP.....",
      "....PPPP....PPPP....",
      "....PPP......PPPP...",
      "...PPPP.......PPP...",
      "...PPP.........PPP..",
      "..FFFF.........FFFF.",
      "..FFFF.........FFFF.",
      ".FFFFF..........FFFF",
      "...................."
    ],
    runB: [
      ".....PPPP..PPPP.....",
      "....PPPP....PPPP....",
      "...PPPP......PPP....",
      "..PPP........PPPP...",
      "..PPP.........PPP...",
      ".FFFF.........PPP...",
      ".FFFF........FFFF...",
      "FFFF..........FFFFF.",
      "...................."
    ],
    pass: [
      ".....PPPP..PPPP.....",
      ".....PPPP..PPPP.....",
      ".....PPPP..PPPP.....",
      ".....pPPP..PPPp.....",
      ".....PPPP..PPPP.....",
      ".....FFFF..FFFF.....",
      ".....FFFF..FFFF.....",
      ".....FFFFF.FFFFF....",
      "...................."
    ],
    jump: [
      ".....PPPP..PPPP.....",
      "....PPPPP..PPPPP....",
      "....PPPP....PPPP....",
      "....FFFF....FFFF....",
      "....FFFFF...FFFFF...",
      "....................",
      "....................",
      "....................",
      "...................."
    ],
    kick: [
      ".....PPPP..PPPP.....",
      "....PPPP....PPPPPP..",
      "....PPP......PPFFFF.",
      "...PPPP.............",
      "...PPP..............",
      "..FFFF..............",
      "..FFFF..............",
      ".FFFFF..............",
      "...................."
    ],
    rise: [
      ".....PPPP..PPPP.....",
      "....PPPP....PPPPP...",
      "....PPP......PPP....",
      "...PPPP......PPP....",
      "...FFFF......PPPP...",
      "..FFFFF.....FFFF....",
      "............FFFF....",
      "....................",
      "...................."
    ],
    crouch: [
      ".....PPPP..PPPP.....",
      "....PPPPP..PPPPP....",
      "....PPPP....PPPP....",
      "...FFFFF....FFFFF...",
      "...FFFFF....FFFFF...",
      "....................",
      "....................",
      "....................",
      "...................."
    ]
  };
  const HERO_HAIR = {
    short: [
      ".....HHHHHHHHHH.....",
      "...HHHHHHHHHHHHHH...",
      "..HHHHHHHHHHHHHHHH..",
      "..HHhHHHHHHHHHHhHH..",
      "..HhHH.........HHhH.",
      "..Hh.............Hh.",
      "...h..............h."
    ],
    spiky: [
      "..H..HH..HHH..HH.H..",
      "..HH.HHH.HHHH.HHH.H.",
      "..HHHHHHHHHHHHHHHH..",
      "..HHhHHHHHHHHHHhHH..",
      "..HhHH.........HHhH.",
      "..Hh.............Hh.",
      "...h..............h."
    ],
    wild: [
      "..H..HH..HHHH..HH.H.",
      "..HH.HHH.HHHH.HHH.H.",
      ".HHHHHHHHHHHHHHHHHH.",
      ".HHhHHHHHHHHHHHHhHH.",
      ".HhHHH.........HHhH.",
      ".HhHH...........HHh.",
      ".HhH.............Hh.",
      ".HHh.............hHH",
      ".HH...............HH",
      "..H...............H."
    ],
    ponytail: [
      ".....HHHHHHHHHH.....",
      "...HHHHHHHHHHHHHH...",
      "..HHHHHHHHHHHHHHHH..",
      "..HHhHHHHHHHHHHhHH..",
      "..HhHH.........HHhH.",
      "..Hh.............Hh.",
      "...h..............h."
    ],
    band: [
      ".....HHHHHHHHHH.....",
      "...HHHHHHHHHHHHHH...",
      "..HHHHHHHHHHHHHHHH..",
      "..BBBBBBBBBBBBBBBB..",
      "..HHHH.........HHHH.",
      "..Hh.............Hh.",
      "...h..............h."
    ],
    buns: [
      "...HH.........HH....",
      "..HHHH.......HHHH...",
      "..GHHH.......HHHG...",
      "..HHHHHHHHHHHHHHHH..",
      "..HhHH.........HHhH.",
      "..Hh.............Hh.",
      "...h..............h."
    ],
    long: [
      ".....HHHHHHHHHH.....",
      "...HHHHHHHHHHHHHH...",
      "..HHHHHHHHHHHHHHHH..",
      "..GGhHHHHHHHHHHhGG..",
      "..HhHH.........HHhH.",
      "..Hh.............Hh.",
      "..Hh..............Hh",
      "..HH..............HH",
      "..HHH............HHH",
      "..hHH............HHh"
    ],
    bob: [
      ".....HHHHHHHHHH.....",
      "...HHHHHHHHHHHHHH...",
      "..HHHHHHHHHHHHHHHH..",
      "..HHhHHHHHHHHHHhHH..",
      "..HhHH.........HHhH.",
      "..Hh.............Hh.",
      "..Hh.............Hh.",
      "..HH.............HH.",
      "...h..............h."
    ],
    medium: [
      "....................",
      "...HHHHHHHHHHHHHH...",
      "..HHHHHHHHHHHHHHHH..",
      "..HHhHHHHHHHHHHhHH..",
      "..HhHH.........HHhH.",
      "..Hh.............Hh.",
      "...h..............h."
    ]
  };
  // 画在身体后面的长发层（马尾 / 披发）
  const HERO_HAIR_BACK = {
    ponytail: [
      ".HH.................",
      ".HHH................",
      ".HHHH...............",
      "..HHHH..............",
      "..HHHH..............",
      "..hHHH..............",
      "...hHHH.............",
      "...hHHH.............",
      "....hHH.............",
      ".....hh............."
    ],
    long: [
      "..HH..............HH",
      "..HHH............HHH",
      "..HHHH..........HHHH",
      "..HhHHH........HHHhH",
      "..HhHHH........HHHhH",
      "..HhHHH........HHHhH",
      "..HhHHH........HHHhH",
      "..HhHHH........HHHhH",
      "..HhHHH........HHHhH",
      "..hhHHH........HHHhh"
    ]
  };
  const HERO_HAT = {
    tricorn: [
      ".......TTTTTT.......",
      "......TTTTTTTT......",
      "......tttttttt......",
      "..TTTTTTTTTTTTTTTT.."
    ],
    cowboy: [
      "......TTTTTTTT......",
      "......TTTTTTTT......",
      "......tttttttt......",
      "..TTTTTTTTTTTTTTTT.."
    ],
    cap: [
      "......TTTTTTTT......",
      "......GGGGGGGG......",
      "......tttttttt......",
      "...TTTTTTTTTTTTTTTT."
    ],
    hood: [
      "......AAAAAA........",
      "....AAAAAAAAAA......",
      "...AAAAAAAAAAAA.....",
      "..AAAAAAAAAAAAAAAA..",
      "..AAAA.........AAAA.",
      "..AAA...........AAA.",
      "..AA.............AA.",
      "..AAA...........AAA.",
      "...AA...........AA..",
      "....A.........AA...."
    ]
  };
  const HERO_OUTFIT = {
    tunic: [
      "........sSSs........",
      ".....AAAAAAAAAA.....",
      "....AAAAWWAAAAAA....",
      "....AAAAWWAAAAAA....",
      "....aAAAWWAAAAAa....",
      "....aAAAAAAAAAAa....",
      "....BBBBBGBBBBBa....",
      ".....PPPPPPPPPP.....",
      ".....PPPPPPPPPP.....",
      ".....PPpPPPPpPP....."
    ],
    plate: [
      "........sSSs........",
      ".....aAAAAAAAAa.....",
      "....MMMMmMMMmMMM....",
      "....MMMmMMMMmMMM....",
      "....MMMmMMMMmMMM....",
      "....aMMMMMMMMMMa....",
      "....LLLLLGLLLLLa....",
      ".....PPPPPPPPPP.....",
      ".....PPPPPPPPPP.....",
      ".....PPpPPPPpPP....."
    ],
    wild: [
      "........sSSs........",
      ".....yYYYYYYYYy.....",
      "....YYSSSSSSSSYY....",
      "....SSSSSSSSSLLs....",
      "....SSSSSSSLLLSs....",
      "....sSSSSLLLLSSs....",
      "....sSSLLLLLLSSs....",
      "....sLLLLLLLLLLs....",
      ".....PPPPPPPPPP.....",
      ".....PPpPPPPpPP....."
    ],
    kimono: [
      "........sSSs........",
      ".....AAAAAAAAAA.....",
      "....AAwAAAAAAAAA....",
      "....AAwwAAAAAAAa....",
      "....AAAwwAAAAAAa....",
      "....AAAAwwAAAAAA....",
      "....BBBBBBBBBBBB....",
      ".....AAAAAAAAAA.....",
      ".....AaAAAAAAaA.....",
      ".....AAaAAAAAaAA...."
    ],
    gi: [
      "........sSSs........",
      ".....AAAAAAAAAA.....",
      "....AAWAAAAAAAAA....",
      "....AAWWAAAAAAAA....",
      "....AAAWWAAAAAAA....",
      "....AAAAWWAAAAAA....",
      "....BBBBBBBBAABB....",
      ".....PPPPPPPPPP.....",
      ".....PPPPPPPPPP.....",
      ".....PPpPPPPpPP....."
    ],
    gi_sleeveless: [
      "........sSSs........",
      ".....SSAAAAAASS.....",
      "....SSSAAAAAASSS....",
      "....SSAAAAAAAASS....",
      "....SSAAAAAAAASS....",
      "....SsAAAAAAAAaS....",
      "....BBBBBBBBBBBB....",
      ".....PPPPPPPPPP.....",
      ".....PPPPPPPPPP.....",
      ".....PPpPPPPpPP....."
    ],
    gi_gold: [
      "........sSSs........",
      ".....AAAAAAAAAA.....",
      "....AAGAAAAAAAAA....",
      "....AAGGAAAAAAAA....",
      "....AAAGGAAAAAAA....",
      "....AAAAGGAAAAAA....",
      "....GGGGGGGGGGGG....",
      ".....PPPPPPPPPP.....",
      ".....PPPPPPPPPP.....",
      ".....PPpPPPPpPP....."
    ],
    robe: [
      "........sSSs........",
      ".....AAAAAAAAAA.....",
      "....AAAAAAAAAAAA....",
      "....AAAWWAAAAAAA....",
      "....AAAWWAAAAAAA....",
      "....AAAAAAAAAAAA....",
      "....aAAAAAAAAAAa....",
      "....AAAAAAAAAAAA....",
      "...AAAXAAAAAAXAAA...",
      "...AaAAAAAAAAAAaA..."
    ],
    robe_gem: [
      "........sSSs........",
      ".....aAAAAAAAAa.....",
      "....AAAAAAAAAAAA....",
      "....AAAAAXXAAAAA....",
      "....AAAAAXXAAAAA....",
      "....aAAAAAAAAAAa....",
      "....BBBBBBBBBBBB....",
      "....AAAAAAAAAAAA....",
      "...AAAAAAAAAAAAAA...",
      "...AaAAAAAAAAAAaA..."
    ],
    robe_fur: [
      "........sSSs........",
      ".....YYYYYYYYYY.....",
      "....YAAAAAAAAAAY....",
      "....AAAWWAAAAAAA....",
      "....AAAWWAAAAAAA....",
      "....AAAAAAAAAAAA....",
      "....aAAAAAAAAAAa....",
      "....AAAAAAAAAAAA....",
      "...AAAAAAAAAAAAAA...",
      "...AaAAAAAAAAAAaA..."
    ],
    coat: [
      "........sSSs........",
      ".....AAAAAAAAAA.....",
      "....AAAAWWAAAAAA....",
      "....AAAAWWAAAAAA....",
      "....aAAAWWAAAAAa....",
      "....aAAAWWAAAAAa....",
      "....BBBGBBBBBGBB....",
      ".....AAAAAAAAAA.....",
      ".....AaAAAAAAaA.....",
      ".....AAAAAAAAAA....."
    ],
    vest: [
      "........sSSs........",
      ".....aAAAAAAAAa.....",
      "....AAAAWWAAAAAA....",
      "....AAAWWAAAAAAA....",
      "....AAAWWAAAAAAA....",
      "....aAAWWAAAAAAa....",
      "....LGLGLGLGLGLa....",
      ".....PPPPPPPPPP.....",
      ".....PPPPPPPPPP.....",
      ".....PPpPPPPpPP....."
    ]
  };
  // [[CLASS-SPRITES:END]]
  // ---------------------------------------------------------------------
  // 职业表：tier 0 冒险者 → 1 基础职业(Lv3) → 2 进阶职业(Lv7) → 觉醒(Lv12)。
  // look = 模型组装配置（发型 / 服装 / 帽子 / 武器 / 配色），aura 为二转脚底光环色。
  // combo = 普攻三段，air = 空中攻击，skills = K/L/U/O 技能（按键见 MOVES[key]）。
  // ---------------------------------------------------------------------
  const HERO_BASE_PAL = {
    // 猎人公会基础色：骨白 / 锈铁 / 苔绿 / 炉火铜
    S: "#e8c39e", s: "#c79a72", E: "#241a14", e: "#fff6e2", o: "#a85a3c",
    M: "#bdb6a4", m: "#938c7a", G: "#d9a441", L: "#a8703f", l: "#7a4e2c",
    W: "#d8cdb0", w: "#b3a888", T: "#3a3a30", t: "#a8552f",
    X: "#a8552f", x: "#7a3520", Y: "#d8cdb0", y: "#b3a888"
  };
  const CLASSES = {
    base: {
      name: "冒险者", tier: 0, color: "#e0c080", hp: 1, mp: 1, speed: 220, atk: 0, crit: 0.05, weaponNoun: "剑",
      title: "星落镇的店主猎人",
      desc: "白天看店、晚上下地的万能新手。挥剑三连加一发星辉弹，什么都能应付一点。",
      next: ["sword", "fighter", "gunner", "mage"],
      combo: ["base_1", "base_2", "base_3"], air: "base_air", skills: ["base_star", "base_whirl", "base_guard", "base_meteor"],
      look: { hair: "short", outfit: "tunic", weapon: "sword", sleeve: "long", shield: true, coat: true, mantle: true, scarf: "#b8563a", H: "#3a2a20", h: "#241812", A: "#66704c", a: "#4a5236", B: "#7a4e2c", P: "#44422f", p: "#2f2e20", F: "#33302a", f: "#241810", X: "#a8552f" }
    },
    sword: {
      name: "剑士", tier: 1, color: "#8fd0ff", hp: 1.1, mp: 1, speed: 220, atk: 2, crit: 0.08, weaponNoun: "剑", req: 3, cost: 0,
      title: "以剑锋开路的近卫",
      desc: "攻守均衡的近战。破军斩把敌人撞上墙，升龙斩把敌人挑上天接空中连段。",
      next: ["berserker", "swordmaster"],
      combo: ["sword_1", "sword_2", "sword_3"], air: "sword_air", skills: ["sword_breaker", "sword_rising", "sword_wave", "sword_verdict"],
      look: { hair: "spiky", outfit: "plate", weapon: "sword", sleeve: "long", pauldron: true, H: "#2f3a5c", h: "#1e2538", A: "#3f5a8a", a: "#2c4066", P: "#2f3542", p: "#232833", F: "#2a2220", X: "#5eaee6" }
    },
    berserker: {
      name: "狂战士", tier: 2, base: "sword", color: "#ff6a4a", hp: 1.25, mp: 0.9, speed: 225, atk: 4, crit: 0.1, weaponNoun: "巨剑", req: 7, cost: 200,
      title: "以血换力的狂徒", aura: "#ff5a3c",
      desc: "赤膊巨剑的莽夫。嗜血狂斩燃烧生命连砍六刀，崩山一击能砸裂整片地面。",
      next: [],
      combo: ["ber_1", "ber_2", "ber_3"], air: "sword_air", skills: ["sword_breaker", "sword_rising", "ber_frenzy", "ber_ult"],
      look: { hair: "wild", outfit: "wild", weapon: "greatsword", sleeve: "none", H: "#c8362b", h: "#8a1f1a", L: "#5a3418", P: "#3a2a24", p: "#2a1e18", F: "#2a1e18", f: "#1a1210", X: "#ff5a3c" }
    },
    swordmaster: {
      name: "剑魂", tier: 2, base: "sword", color: "#6fe3d0", hp: 1.05, mp: 1.1, speed: 235, atk: 3, crit: 0.15, weaponNoun: "太刀", req: 7, cost: 200,
      title: "人剑合一的拔刀客", aura: "#6fe3d0",
      desc: "白衣太刀的居合剑客。拔刀斩一瞬贯穿全场，极·鬼剑术在凝滞的时间里留下无数刀痕。",
      next: [],
      combo: ["sm_1", "sm_2", "sm_3"], air: "sword_air", skills: ["sword_breaker", "sword_rising", "sm_iai", "sm_ult"],
      look: { hair: "ponytail", outfit: "kimono", weapon: "katana", sleeve: "long", coat: true, H: "#e8ecf2", h: "#b8c0cc", A: "#eef2f5", a: "#c8d0d8", w: "#6fb8d8", W: "#6fb8d8", B: "#2a3550", P: "#2a3550", p: "#1e2840", F: "#1e2434", X: "#6fe3d0" }
    },
    fighter: {
      name: "格斗家", tier: 1, color: "#ffb347", hp: 1.05, mp: 1, speed: 250, atk: 2, crit: 0.1, weaponNoun: "拳套", req: 3, cost: 0,
      title: "赤手空拳的武者",
      desc: "手缠红布带的道服拳师。出手最快、贴身最狠：崩拳霸体突进，连环踢把敌人踢得下不了地。",
      next: ["striker", "nen"],
      combo: ["fi_1", "fi_2", "fi_3"], air: "fi_air", skills: ["fi_dashpunch", "fi_kicks", "fi_dragon", "fi_quake"],
      look: { hair: "band", outfit: "gi", weapon: "gauntlet", sleeve: "long", hand: "wrap", band: true, H: "#2a2226", h: "#1a1416", A: "#f4f0e6", a: "#d8d0c0", B: "#c8453a", W: "#c8453a", P: "#f4f0e6", p: "#d8d0c0", F: "#8a5a34", X: "#ffb347" }
    },
    striker: {
      name: "散打", tier: 2, base: "fighter", color: "#ff8a3c", hp: 1.1, mp: 1, speed: 255, atk: 4, crit: 0.12, weaponNoun: "拳套", req: 7, cost: 200,
      title: "一击必碎的拳皇", aura: "#ff6a3c",
      desc: "黑衣红带的实战派。寸拳距离极短却伤害极高；烈焰踢把敌人打上天空中六连踢再踹进地面。",
      next: [],
      combo: ["st_1", "st_2", "st_3"], air: "fi_air", skills: ["fi_dashpunch", "fi_kicks", "st_inch", "st_ult"],
      look: { hair: "band", outfit: "gi_sleeveless", weapon: "gauntlet", sleeve: "none", hand: "wrap", band: true, H: "#1a1416", h: "#0e0a0c", A: "#2a2226", a: "#1a1416", B: "#ff5a3c", W: "#ff5a3c", P: "#2a2226", p: "#1a1416", F: "#c8453a", X: "#ff8a3c" }
    },
    nen: {
      name: "气功师", tier: 2, base: "fighter", color: "#ffd75a", hp: 1, mp: 1.3, speed: 245, atk: 3, crit: 0.08, weaponNoun: "念气", req: 7, cost: 200,
      title: "驾驭念气的武僧", aura: "#ffd75a",
      desc: "金发髻白道服的念气大师。气功波贯穿一切，龙虎啸召出一条咆哮的光龙横扫战场。",
      next: [],
      combo: ["ne_1", "ne_2", "ne_3"], air: "fi_air", skills: ["fi_dashpunch", "fi_kicks", "ne_wave", "ne_ult"],
      look: { hair: "buns", outfit: "gi_gold", weapon: "orb", sleeve: "long", H: "#5a3a22", h: "#3e2818", A: "#fffaf0", a: "#e0d8c8", G: "#f0c75a", P: "#fffaf0", p: "#e0d8c8", F: "#f0c75a", X: "#ffd75a" }
    },
    gunner: {
      name: "枪手", tier: 1, color: "#ffe08a", hp: 0.95, mp: 1, speed: 230, atk: 1, crit: 0.1, weaponNoun: "手枪", req: 3, cost: 0,
      title: "火药与帽檐的浪人",
      desc: "普攻就是远程射击，保持距离用银弹连射输出，瞬踢把贴脸的敌人踢开。",
      next: ["ranger", "launcher"],
      combo: ["gu_1", "gu_2", "gu_3"], air: "gu_air", skills: ["gu_kick", "gu_burst", "gu_grenade", "gu_suppress"],
      look: { hair: "medium", hat: "tricorn", outfit: "coat", weapon: "pistol", sleeve: "long", coat: true, H: "#6a4a2e", h: "#4a321e", T: "#3a2a24", t: "#c8453a", A: "#2f5a5a", a: "#234444", W: "#e8e0c8", B: "#5a3418", P: "#3a3a44", p: "#2a2a32", F: "#2a2220", X: "#ffe08a" }
    },
    ranger: {
      name: "漫游枪手", tier: 2, base: "gunner", color: "#ffcf5a", hp: 0.95, mp: 1.05, speed: 245, atk: 3, crit: 0.15, weaponNoun: "双枪", req: 7, cost: 200,
      title: "花式枪术的表演者", aura: "#ffcf5a",
      desc: "红衣宽檐帽的双枪手。乱射向四面八方倾泻子弹，疯狂屠戮在慢动作里瞬移逐个点名。",
      next: [],
      combo: ["ra_1", "ra_2", "ra_3"], air: "gu_air", skills: ["gu_kick", "gu_burst", "ra_storm", "ra_ult"],
      look: { hair: "medium", hat: "cowboy", outfit: "coat", weapon: "dual", sleeve: "long", coat: true, scarf: "#ff5a3c", H: "#c9963a", h: "#9a6e26", T: "#7a4a28", t: "#ffcf5a", A: "#8a2f2f", a: "#6a2222", W: "#1e1e28", B: "#f0c75a", P: "#1e1e28", p: "#12121a", F: "#4a2a1a", X: "#ffcf5a" }
    },
    launcher: {
      name: "枪炮师", tier: 2, base: "gunner", color: "#ffa040", hp: 1.15, mp: 1, speed: 215, atk: 4, crit: 0.08, weaponNoun: "火炮", req: 7, cost: 200,
      title: "把火炮当步枪的重装兵", aura: "#ffa040",
      desc: "护目镜加弹药带的重火力。普攻是爆炸炮弹，格林机枪十六连发，量子爆弹炸出吞没一切的火球。",
      next: [],
      combo: ["la_1", "la_2", "la_3"], air: "la_air", skills: ["gu_kick", "gu_burst", "la_gatling", "la_ult"],
      look: { hair: "medium", hat: "cap", outfit: "vest", weapon: "cannon", sleeve: "long", H: "#3a2a24", h: "#281c18", T: "#3a4a3a", t: "#2a2a2a", G: "#ffcf5a", A: "#5a5a48", a: "#44442f", W: "#2a2a2a", L: "#3a3a2a", P: "#3a3a30", p: "#2a2a24", F: "#2a2420", X: "#ffa040" }
    },
    mage: {
      name: "法师", tier: 1, color: "#b48cff", hp: 0.85, mp: 1.4, speed: 215, atk: 2, crit: 0.08, weaponNoun: "法杖", req: 3, cost: 0,
      title: "兜帽下的元素学徒",
      desc: "法力最深远的施法者。火球炸裂点燃敌人，雷电自动劈向附近目标。",
      next: ["elementalist", "ice"],
      combo: ["ma_1", "ma_2", "ma_3"], air: "ma_air", skills: ["ma_fire", "ma_bolt", "ma_frost", "ma_comet"],
      look: { hair: "medium", hat: "hood", outfit: "robe", weapon: "staff", sleeve: "long", orb: "#70cfff", H: "#4a3226", h: "#2e1e16", A: "#4a3a7a", a: "#362a5c", W: "#f0c75a", P: "#4a3a7a", p: "#362a5c", F: "#2a1e4a", X: "#b48cff" }
    },
    elementalist: {
      name: "元素师", tier: 2, base: "mage", color: "#ff6a8a", hp: 0.85, mp: 1.5, speed: 220, atk: 4, crit: 0.08, weaponNoun: "法杖", req: 7, cost: 200,
      title: "驾驭三系元素的学者", aura: "#ff6a8a",
      desc: "紫发长袍、三颗元素球环绕。陨石砸场，元素集结让冰、火、雷依次降临再一并引爆。",
      next: [],
      combo: ["em_1", "em_2", "em_3"], air: "ma_air", skills: ["ma_fire", "ma_bolt", "em_meteor", "em_ult"],
      look: { hair: "long", outfit: "robe_gem", weapon: "staff", sleeve: "long", orb: "#ff6a8a", orbs: true, H: "#8a4ac8", h: "#5a2a88", A: "#6a2a6a", a: "#4e1e4e", X: "#ffd75a", B: "#2a1e4a", P: "#6a2a6a", p: "#4e1e4e", F: "#2a1e4a" }
    },
    ice: {
      name: "冰结师", tier: 2, base: "mage", color: "#7fdcff", hp: 0.9, mp: 1.45, speed: 220, atk: 4, crit: 0.08, weaponNoun: "法杖", req: 7, cost: 200,
      title: "让时间冻结的寒霜之子", aura: "#7fdcff",
      desc: "蓝发白裘的冰之法师。冰霜之径刺出冰刺，千年寒冰把整片战场冻成冰雕再一击击碎。",
      next: [],
      combo: ["ic_1", "ic_2", "ic_3"], air: "ma_air", skills: ["ic_shard", "ma_bolt", "ic_lance", "ic_ult"],
      look: { hair: "bob", outfit: "robe_fur", weapon: "staff", sleeve: "long", orb: "#7fdcff", crystals: true, H: "#bfe9f5", h: "#7fcfe6", A: "#e8f4fa", a: "#c0d8e4", W: "#5eaee6", Y: "#ffffff", y: "#c8d8e0", P: "#e8f4fa", p: "#c0d8e4", F: "#2a3a5a", X: "#7fdcff" }
    }
  };

  // 姿势表：legs = 腿部帧；near / far = 近侧 / 远侧手臂的手掌相对肩膀的偏移（向前为 +x）。
  // blade = 武器指向；cast = 施法手；spin 类技能在渲染时快速翻转朝向模拟旋转。
  const HERO_POSES = {
    idle: { legs: "idle", near: [0, 9], far: [-1, 9] },
    swingWind: { legs: "runB", near: [-3, 2], far: [-2, 8] },
    slash1: { legs: "runA", near: [6, -1], far: [-2, 8], blade: "forward" },
    slash2: { legs: "runA", near: [4, -7], far: [-2, 6], blade: "up" },
    slashUp: { legs: "rise", near: [3, -9], far: [-2, 7], blade: "up" },
    heavyWind: { legs: "runB", near: [-4, -3], far: [-3, 7], blade: "up" },
    heavyHit: { legs: "runA", near: [6, 3], far: [1, 8], blade: "forwardDown" },
    thrustWind: { legs: "runB", near: [-2, 4], far: [-2, 8] },
    thrust: { legs: "runA", near: [8, 0], far: [-3, 6], blade: "forward" },
    punchWind: { legs: "runB", near: [-2, 4], far: [-2, 8] },
    punch: { legs: "runA", near: [8, 0], far: [-3, 7] },
    punchLow: { legs: "runA", near: [7, 3], far: [-3, 7] },
    punchUp: { legs: "rise", near: [3, -9], far: [-2, 7] },
    kick: { legs: "kick", near: [-2, 6], far: [-4, 4] },
    spin: { legs: "kick", near: [4, 1], far: [-4, 1] },
    cast: { legs: "idle", near: [3, -3], far: [-1, 8], cast: true },
    castUp: { legs: "idle", near: [2, -9], far: [0, 8], cast: true },
    aim: { legs: "runB", near: [7, 0], far: [5, 1] },
    aimUp: { legs: "runB", near: [5, -6], far: [4, -5] },
    iai: { legs: "runB", near: [-1, 5], far: [-2, 8] },
    jump: { legs: "jump", near: [-1, 8], far: [-2, 7] },
    roll: { legs: "crouch", near: [3, 5], far: [-3, 5] },
    rise: { legs: "rise", near: [3, -9], far: [-2, 7], blade: "up" },
    air: { legs: "jump", near: [5, 2], far: [-2, 6], blade: "forwardDown" },
    // —— v2 新增姿势：格挡 / 咆哮 / 滑铲 / 推掌 / 装填 / 架炮 / 扇射 / 砸地收势 ——
    guard: { legs: "idle", near: [3, 6], far: [3, 7], blade: "forward" },
    howl: { legs: "idle", near: [-3, 10], far: [-4, 10] },
    slide: { legs: "crouch", near: [4, 4], far: [-2, 8] },
    palm: { legs: "runA", near: [7, -2], far: [5, -1], cast: true },
    reload: { legs: "runB", near: [-3, 7], far: [2, 6] },
    brace: { legs: "runB", near: [6, 1], far: [4, 3], blade: "forward" },
    fan: { legs: "idle", near: [-6, 2], far: [4, 1], blade: "up" },
    slamHold: { legs: "crouch", near: [6, 6], far: [2, 8], blade: "forwardDown" }
  };

  // ---------------------------------------------------------------------
  // 技能表（步进式招式）。每招 = dur 内按时间触发的步骤：
  //   hit:[前缘偏移, 顶部偏移, 宽, 高] 伤害判定（mult = 攻击基数倍率；hits/every = 多段）
  //   lunge:[速度, 时长] / hop:vy / land:{...} 落地才触发 / tele:距离 / teleNearest / shoot / hazard
  //   stop:顿帧(秒) / shake:震屏 / flash:白闪 / slow:子弹时间 / zoom:镜头冲击 / fx:[程序化特效]
  // ---------------------------------------------------------------------
  const MOVES = {
    // —— 冒险者 ——
    base_1: { name: "横斩", dur: 0.26, poses: [[0, "swingWind"], [0.07, "slash1"]], steps: [{ at: 0.07, hit: [-6, 0, 52, 46], mult: 1, kb: 150, stop: 0.03, shake: 2, tex: "slash", fx: [["arc", 20, 22, { r: 15, c: "#fff2ad" }]] }] },
    base_2: { name: "回斩", dur: 0.28, poses: [[0, "slash1"], [0.07, "slash2"]], steps: [{ at: 0.07, hit: [-6, -6, 52, 56], mult: 1.1, kb: 170, stop: 0.03, shake: 2, tex: "slash", fx: [["arc", 20, 16, { r: 16, a0: -120, a1: 40, c: "#fff2ad" }]] }] },
    base_3: { name: "上挑", dur: 0.36, poses: [[0, "swingWind"], [0.09, "slashUp"]], steps: [{ at: 0.09, hit: [-8, -24, 56, 72], mult: 1.35, kb: 80, up: 320, stop: 0.06, shake: 3, tex: "slash_heavy", fx: [["arc", 18, 10, { r: 18, a0: 20, a1: 150, c: "#fff7d6" }], ["ring", 20, 20, { r0: 4, r1: 16, c: "#ffe9a8" }]] }] },
    base_air: { name: "空中斩", air: true, dur: 0.3, poses: [[0, "air"]], steps: [{ at: 0.05, hit: [-6, 0, 52, 56], mult: 1.2, kb: 100, down: 260, stop: 0.04, shake: 2, tex: "slash", fx: [["arc", 20, 26, { r: 15, a0: 30, a1: 150, c: "#fff2ad" }]] }] },
    // 通用：空中 ↓+攻击 = 坠星斩（俯冲砸地 + 落地冲击波），所有职业共用
    air_slam: { name: "坠星斩", air: true, dur: 0.42, poses: [[0, "air"], [0.06, "heavyHit"]], steps: [
      { at: 0.02, hop: 980 },
      { at: 0.06, hit: [-8, 4, 60, 74], mult: 1.5, kb: 40, down: 620, stop: 0.05, shake: 4, tex: "slash_heavy", fx: [["arc", 18, 26, { r: 18, a0: 40, a1: 150, c: "#ffe9a8" }]] },
      { at: 0, land: { hit: [-56, 0, 150, 46], ground: true, mult: 1.3, up: 300, kb: 200, stop: 0.1, shake: 8, tex: "impact_burst", fx: [["shock", 14, 44, { r: 48, c: "#ffd75a" }], ["burst", 14, 40, { n: 22, c: "#ffe9a8", sp: 220 }]] } }
    ] },
    // —— 碎甲战锤：慢、重、破甲；与剑的「快、轻、连」形成两套手感 ——
    hm_1: { name: "抡锤", dur: 0.46, root: true, sfx: "hammerSwing", poses: [[0, "heavyWind"], [0.14, "slamHold"], [0.2, "heavyHit"]], steps: [{ at: 0.2, hit: [-8, -4, 60, 58], mult: 1.35, kb: 260, stop: 0.1, shake: 5, tex: "impact_burst", sfxHit: "hammerHit", fx: [["shock", 26, 52, { r: 26, c: "#e8d8b0" }], ["burst", 20, 34, { n: 10, c: "#c8b48a", sp: 150 }]] }] },
    hm_2: { name: "回身重砸", dur: 0.54, root: true, sfx: "hammerSwing", poses: [[0, "swingWind"], [0.12, "slamHold"], [0.24, "heavyHit"]], steps: [{ at: 0.24, hit: [-10, -8, 70, 66], mult: 1.55, kb: 180, down: 280, stop: 0.12, shake: 7, tex: "impact_burst", sfxHit: "hammerHit", fx: [["ring", 26, 26, { r0: 6, r1: 30, c: "#e8d8b0" }], ["crack", 34, 54], ["burst", 24, 40, { n: 12, c: "#b8a888", sp: 170 }]] }] },
    hm_3: { name: "碎地一击", dur: 0.72, root: true, sfx: "hammerSwing", poses: [[0, "heavyWind"], [0.14, "slamHold"], [0.3, "heavyHit"]], steps: [{ at: 0.3, hit: [-14, -10, 80, 74], mult: 2.5, down: 420, kb: 320, stop: 0.18, shake: 12, flash: 0.12, zoom: 0.07, tex: "impact_burst", sfxHit: "hammerHit", fx: [["shock", 34, 52, { r: 46, c: "#e8d8b0" }], ["ring", 28, 34, { r0: 8, r1: 46, c: "#c8b48a" }], ["crack", 40, 52], ["burst", 28, 40, { n: 20, c: "#c8b48a", sp: 220 }]] }] },
    hm_air: { name: "落锤", air: true, dur: 0.46, sfx: "hammerSwing", poses: [[0, "air"], [0.12, "heavyHit"]], steps: [{ at: 0.12, hit: [-8, 2, 64, 74], mult: 1.55, kb: 80, down: 560, stop: 0.1, shake: 7, tex: "impact_burst", sfxHit: "hammerHit", fx: [["ring", 24, 30, { r0: 6, r1: 28, c: "#e8d8b0" }], ["shock", 26, 50, { r: 24, c: "#c8b48a" }]] }] },
    base_star: { name: "星辉冲击", key: "k", mp: 12, cd: 1.2, dur: 0.4, poses: [[0, "cast"], [0.12, "castUp"]], desc: "凝聚星辉射出可穿透两个敌人的冲击弹。", steps: [{ at: 0.12, shoot: ["star", 1, 0], vx: 470, mult: 2.0, dx: 6, dy: 12, w: 34, h: 18, life: 1.5, pierce: 2, stop: 0.04, shake: 3, fx: [["flash", 22, 14, { r: 10, c: "#79dfff" }]] }] },
    base_whirl: { name: "回旋斩", key: "l", mp: 20, cd: 3.5, dur: 0.5, spin: true, poses: [[0, "spin"]], desc: "原地回旋连斩三下，最后一击把敌人挑空。", steps: [{ at: 0.08, hit: [-30, -4, 88, 52], mult: 0.55, hits: 3, every: 0.1, kb: 60, stop: 0.02, shake: 2, tex: "slash" }, { at: 0.4, hit: [-30, -20, 88, 70], mult: 1.0, up: 300, kb: 60, stop: 0.06, shake: 4, tex: "slash_heavy", fx: [["ring", 14, 22, { r0: 6, r1: 26, c: "#fff2ad" }]] }] },
    // —— 剑士 ——
    sword_1: { name: "斩击", dur: 0.28, poses: [[0, "swingWind"], [0.08, "slash1"]], steps: [{ at: 0.08, hit: [-6, 0, 58, 48], mult: 1.05, kb: 160, stop: 0.035, shake: 2, tex: "slash", fx: [["arc", 22, 22, { r: 17, c: "#d8ecff" }]] }] },
    sword_2: { name: "二连斩", dur: 0.34, poses: [[0, "slash1"], [0.06, "slash2"], [0.17, "slash1"]], steps: [{ at: 0.06, hit: [-6, -4, 58, 56], mult: 0.7, kb: 80, stop: 0.025, shake: 2, tex: "slash", fx: [["arc", 22, 18, { r: 17, a0: -110, a1: 30, c: "#d8ecff" }]] }, { at: 0.17, hit: [-6, 0, 58, 52], mult: 0.8, kb: 120, stop: 0.03, shake: 2, tex: "slash", fx: [["arc", 22, 20, { r: 17, a0: -30, a1: 100, c: "#d8ecff" }]] }] },
    sword_3: { name: "裂波斩", dur: 0.4, poses: [[0, "heavyWind"], [0.1, "heavyHit"]], steps: [{ at: 0.1, hit: [-8, -8, 64, 60], mult: 1.5, kb: 120, up: 330, stop: 0.07, shake: 4, tex: "slash_heavy", fx: [["arc", 22, 20, { r: 20, a0: -40, a1: 90, c: "#8fd0ff" }], ["shock", 30, 44, { r: 14, c: "#d8ecff" }]] }] },
    sword_air: { name: "落斩", air: true, dur: 0.32, poses: [[0, "air"]], steps: [{ at: 0.05, hit: [-6, 0, 56, 60], mult: 1.3, kb: 80, down: 320, stop: 0.04, shake: 3, tex: "slash_heavy", fx: [["arc", 22, 28, { r: 17, a0: 20, a1: 140, c: "#d8ecff" }]] }] },
    sword_breaker: { name: "破军斩", key: "k", mp: 14, cd: 2.6, dur: 0.42, desc: "向前突进重斩，把敌人轰飞到墙上再弹回来。", poses: [[0, "thrustWind"], [0.06, "thrust"]], steps: [{ lunge: [560, 0.2], at: 0.04 }, { at: 0.06, hit: [-4, 0, 60, 50], mult: 2.4, kb: 440, up: 60, stop: 0.07, shake: 5, tex: "slash_heavy", trail: true, fx: [["arc", 26, 22, { r: 20, a0: -50, a1: 50, c: "#8fd0ff" }], ["flash", 30, 22, { r: 12, c: "#d8ecff" }]] }] },
    sword_rising: { name: "升龙斩", key: "l", mp: 20, cd: 4, dur: 0.6, desc: "挑剑升空把敌人打浮空，再追一段空中斩击。", poses: [[0, "heavyWind"], [0.05, "rise"]], steps: [{ hop: -460, at: 0.05 }, { at: 0.05, hit: [-10, -26, 62, 80], mult: 2.0, up: 430, kb: 50, stop: 0.05, shake: 4, tex: "slash_heavy", fx: [["arc", 16, 10, { r: 20, a0: 30, a1: 170, c: "#8fd0ff" }]] }, { at: 0.22, hit: [-10, -30, 62, 84], mult: 1.1, up: 180, stop: 0.03, shake: 3, tex: "slash", fx: [["arc", 20, 10, { r: 18, a0: -60, a1: 90, c: "#d8ecff" }]] }] },
    // —— 狂战士 ——
    ber_1: { name: "重劈", dur: 0.32, poses: [[0, "heavyWind"], [0.1, "heavyHit"]], steps: [{ at: 0.1, hit: [-8, -6, 64, 58], mult: 1.15, kb: 170, stop: 0.04, shake: 3, tex: "slash_heavy", fx: [["arc", 24, 20, { r: 19, a0: -50, a1: 70, c: "#ffb0a0" }]] }] },
    ber_2: { name: "横扫", dur: 0.34, poses: [[0, "heavyWind"], [0.1, "slash1"]], steps: [{ at: 0.1, hit: [-10, -4, 70, 56], mult: 1.1, kb: 150, stop: 0.04, shake: 3, tex: "slash_heavy", fx: [["arc", 24, 22, { r: 21, a0: -70, a1: 70, c: "#ffb0a0" }]] }] },
    ber_3: { name: "咬切", dur: 0.4, poses: [[0, "swingWind"], [0.1, "slash2"]], steps: [{ at: 0.1, hit: [-8, -20, 66, 72], mult: 1.5, kb: 90, up: 300, stop: 0.06, shake: 4, tex: "slash_heavy", fx: [["arc", 22, 14, { r: 20, a0: -100, a1: 60, c: "#ff8a6a" }]] }] },
    ber_frenzy: { name: "嗜血狂斩", key: "u", mp: 10, hp: 0.08, cd: 6, dur: 0.95, desc: "燃烧 8% 生命值，连续六次狂斩后把敌人挑空。", poses: [[0, "heavyWind"], [0.08, "heavyHit"], [0.2, "swingWind"], [0.3, "slash1"], [0.42, "swingWind"], [0.52, "heavyHit"], [0.66, "slash2"], [0.8, "slashUp"]], steps: [{ at: 0.08, hit: [-8, -4, 68, 58], mult: 0.7, hits: 6, every: 0.13, kb: 60, stop: 0.03, shake: 4, tex: "slash_heavy", fx: [["arc", 24, 20, { r: 20, a0: -60, a1: 70, c: "#ff6a4a" }], ["flame", 14, 30]] }, { at: 0.86, hit: [-8, -20, 68, 74], mult: 1.6, up: 340, stop: 0.08, shake: 6, tex: "slash_heavy", fx: [["arc", 22, 12, { r: 22, a0: 0, a1: 150, c: "#ff8a6a" }], ["ring", 14, 24, { r0: 6, r1: 28, c: "#ff6a4a" }]] }] },
    ber_ult: { name: "血狱崩山击", key: "o", mp: 45, cd: 18, ult: true, dur: 1.3, desc: "跃起后以巨剑砸地，血色冲击波撕裂整片地面并震飞所有敌人。", poses: [[0, "heavyWind"], [0.14, "castUp"], [0.2, "air"], [0.42, "heavyHit"], [0.62, "slamHold"]], steps: [{ hop: -560, at: 0 }, { at: 0.2, hop: 1500 }, { at: 0.25, land: { hit: [-80, 0, 190, 70], ground: true, mult: 7.5, up: 400, kb: 260, stop: 0.14, shake: 14, tex: "impact_burst", flash: 0.35, slow: 0.5, zoom: 0.1, hazard: ["nova", { mult: 2, r: 120, c: "#ff6a4a" }], fx: [["shock", 14, 44, { r: 70, c: "#ff6a4a" }], ["ring", 14, 30, { r0: 8, r1: 60, c: "#ffb0a0" }], ["burst", 14, 36, { n: 40, c: "#ff8a6a", sp: 260 }], ["crack", 14, 44]] } }] },
    // —— 剑魂 ——
    sm_1: { name: "拔刀", dur: 0.24, poses: [[0, "iai"], [0.05, "slash1"]], steps: [{ at: 0.05, hit: [-6, 0, 60, 44], mult: 0.95, kb: 120, stop: 0.03, shake: 2, tex: "slash", fx: [["line", 4, 22, 34, 22, { c: "#bff8ee" }]] }] },
    sm_2: { name: "逆风", dur: 0.26, poses: [[0, "slash1"], [0.06, "slash2"]], steps: [{ at: 0.06, hit: [-6, -14, 60, 66], mult: 1.05, kb: 140, stop: 0.03, shake: 2, tex: "slash", fx: [["arc", 22, 14, { r: 17, a0: -120, a1: 30, c: "#bff8ee" }]] }] },
    sm_3: { name: "流心·刺", dur: 0.36, poses: [[0, "thrustWind"], [0.08, "thrust"]], steps: [{ lunge: [360, 0.14], at: 0.08 }, { at: 0.08, hit: [-4, 14, 84, 22], mult: 1.4, kb: 200, stop: 0.05, shake: 3, tex: "slash_heavy", fx: [["line", 6, 22, 46, 22, { c: "#bff8ee" }]] }] },
    sm_iai: { name: "拔刀斩·极", key: "u", mp: 18, cd: 4, dur: 0.55, desc: "收刀蓄势，一瞬拔刀斩出一道贯穿全场的刀光，第二道刀风追击。", poses: [[0, "iai"], [0.22, "slash1"]], steps: [{ at: 0.22, hit: [-4, 10, 210, 26], mult: 3.4, kb: 280, stop: 0.1, shake: 7, tex: "slash_heavy", flash: 0.14, zoom: 0.06, fx: [["line", 0, 22, 100, 22, { c: "#ffffff", w: 3 }], ["line", 0, 22, 100, 22, { c: "#6fe3d0", w: 1 }], ["burst", 40, 22, { n: 14, c: "#bff8ee", sp: 180 }]] }, { at: 0.4, hit: [-4, 10, 210, 26], mult: 1.2, kb: 60, stop: 0.04, shake: 3, tex: "slash", fx: [["line", 0, 22, 100, 22, { c: "#6fe3d0" }]] }] },
    sm_ult: { name: "极·鬼剑术", key: "o", mp: 45, cd: 18, ult: true, dur: 1.25, desc: "时间凝滞，瞬身穿过敌阵留下无数刀痕，回身一刀全部引爆。", poses: [[0, "iai"], [0.25, "slash1"], [0.5, "iai"], [0.8, "slash2"]], steps: [{ at: 0, stop: 0.28, flash: 0.12, slow: 0.7 }, { at: 0.25, tele: 190, trail: true }, { at: 0.25, hit: [-220, 0, 260, 60], mult: 0.9, hits: 7, every: 0.07, stop: 0.02, shake: 3, tex: "slash", fx: [["line", -100, 16, 20, 16, { c: "#bff8ee" }]] }, { at: 0.82, hit: [-220, 0, 260, 70], mult: 4.2, up: 360, kb: 200, stop: 0.15, shake: 12, flash: 0.3, slow: 0.6, zoom: 0.1, tex: "impact_burst", fx: [["ring", 0, 22, { r0: 10, r1: 70, c: "#6fe3d0" }], ["burst", -60, 22, { n: 40, c: "#bff8ee", sp: 280 }], ["line", -120, 10, 40, 34, { c: "#ffffff", w: 2 }], ["line", -120, 34, 40, 10, { c: "#ffffff", w: 2 }]] }] },
    // —— 格斗家 ——
    fi_1: { name: "刺拳", dur: 0.2, poses: [[0, "punchWind"], [0.05, "punch"]], steps: [{ at: 0.05, hit: [-4, 4, 40, 34], mult: 0.9, kb: 90, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 22, { r: 6, c: "#fff" }]] }] },
    fi_2: { name: "摆拳", dur: 0.24, poses: [[0, "punch"], [0.06, "punchLow"]], steps: [{ at: 0.06, hit: [-4, 6, 42, 36], mult: 1.0, kb: 110, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["arc", 22, 22, { r: 11, a0: -60, a1: 60, c: "#fff" }]] }] },
    fi_3: { name: "回旋踢", dur: 0.34, poses: [[0, "punchLow"], [0.08, "kick"]], steps: [{ at: 0.08, hit: [-6, 0, 50, 50], mult: 1.4, kb: 100, up: 260, stop: 0.05, shake: 3, tex: "spark_crit", fx: [["arc", 22, 20, { r: 16, a0: -90, a1: 90, c: "#fff" }]] }] },
    fi_air: { name: "飞踢", air: true, dur: 0.3, poses: [[0, "kick"]], steps: [{ at: 0.04, hit: [-4, 8, 48, 36], mult: 1.3, kb: 220, down: 200, stop: 0.04, shake: 3, tex: "spark_hit", fx: [["arc", 22, 24, { r: 12, c: "#fff" }]] }] },
    fi_dashpunch: { name: "崩拳", key: "k", mp: 12, cd: 2.4, dur: 0.4, armor: true, desc: "霸体突进，一拳把敌人轰飞。出拳期间不会被打断。", poses: [[0, "punchWind"], [0.05, "punch"]], steps: [{ lunge: [600, 0.16], at: 0.04 }, { at: 0.05, hit: [-4, 4, 44, 40], mult: 2.3, kb: 400, up: 80, stop: 0.08, shake: 5, tex: "spark_crit", flash: 0.08, trail: true, fx: [["flash", 32, 22, { r: 12, c: "#fff" }], ["burst", 30, 22, { n: 10, c: "#fff", sp: 160 }]] }] },
    fi_kicks: { name: "纷影连环踢", key: "l", mp: 20, cd: 4.5, dur: 0.85, desc: "六连踢把敌人踢得站不稳，最后一击踢上天。", poses: [[0, "punchLow"], [0.06, "kick"], [0.2, "punch"], [0.32, "kick"], [0.46, "punchLow"], [0.58, "kick"], [0.7, "punchUp"]], steps: [{ at: 0.06, hit: [-4, -4, 50, 58], mult: 0.5, hits: 6, every: 0.11, kb: 30, up: 90, stop: 0.025, shake: 3, tex: "spark_hit", fx: [["arc", 22, 18, { r: 13, a0: -80, a1: 80, c: "#fff" }]] }, { at: 0.74, hit: [-6, -20, 54, 72], mult: 1.6, up: 420, stop: 0.07, shake: 5, tex: "spark_crit", fx: [["arc", 16, 10, { r: 18, a0: 20, a1: 160, c: "#fff" }], ["ring", 14, 24, { r0: 4, r1: 20, c: "#fff" }]] }] },
    // —— 散打 ——
    st_1: { name: "铁山靠", dur: 0.24, poses: [[0, "punchWind"], [0.06, "punchLow"]], steps: [{ lunge: [200, 0.12], at: 0.04 }, { at: 0.06, hit: [-4, 6, 42, 38], mult: 1.0, kb: 140, stop: 0.035, shake: 3, tex: "spark_hit", fx: [["flash", 30, 22, { r: 7, c: "#ff8a6a" }]] }] },
    st_2: { name: "碎骨", dur: 0.26, poses: [[0, "punchLow"], [0.06, "punch"]], steps: [{ at: 0.06, hit: [-4, 2, 44, 40], mult: 1.15, kb: 150, stop: 0.04, shake: 3, tex: "spark_hit", fx: [["flash", 32, 20, { r: 8, c: "#ff8a6a" }]] }] },
    st_3: { name: "冲天拳", dur: 0.36, poses: [[0, "punch"], [0.08, "punchUp"]], steps: [{ at: 0.08, hit: [-6, -16, 46, 66], mult: 1.5, kb: 70, up: 340, stop: 0.06, shake: 4, tex: "spark_crit", fx: [["arc", 16, 8, { r: 16, a0: 10, a1: 170, c: "#ff8a6a" }], ["flame", 14, 24]] }] },
    st_inch: { name: "寸拳", key: "u", mp: 22, cd: 5.5, dur: 0.5, armor: true, desc: "距离极短、伤害极高。拳劲透体的瞬间画面凝滞。", poses: [[0, "punchLow"], [0.16, "punch"]], steps: [{ at: 0.16, hit: [-6, 4, 26, 38], mult: 5.2, kb: 520, up: 120, stop: 0.16, shake: 10, flash: 0.2, zoom: 0.08, tex: "impact_burst", fx: [["ring", 20, 22, { r0: 3, r1: 34, c: "#ff8a6a" }], ["flash", 22, 22, { r: 16, c: "#fff" }], ["burst", 24, 22, { n: 24, c: "#ffcf5a", sp: 220 }], ["shock", 14, 44, { r: 30, c: "#ff8a6a" }], ["crack", 22, 44]] }] },
    st_ult: { name: "武极·烈焰踢", key: "o", mp: 45, cd: 18, ult: true, dur: 2.2, desc: "一拳把敌人打上天，跃起空中六连踢，最后将其踹进地面引发烈焰冲击。", poses: [[0, "punchWind"], [0.08, "punchUp"], [0.2, "air"], [0.3, "kick"], [0.42, "punch"], [0.54, "kick"], [0.66, "punch"], [0.78, "kick"], [0.9, "air"], [1.1, "air"]], steps: [{ at: 0.08, hit: [-6, -20, 50, 72], mult: 1.4, up: 480, kb: 40, stop: 0.05, shake: 4, tex: "spark_crit", fx: [["arc", 16, 8, { r: 18, a0: 10, a1: 170, c: "#ff8a6a" }]] }, { hop: -500, at: 0.2 }, { at: 0.3, hit: [-8, -40, 58, 100], mult: 0.7, hits: 6, every: 0.12, kb: 0, up: 170, stop: 0.03, shake: 4, tex: "spark_hit", fx: [["arc", 22, 10, { r: 16, a0: -80, a1: 80, c: "#ff8a6a" }], ["flame", 14, 10]] }, { at: 1.0, hop: 1500 }, { at: 0.95, land: { hit: [-90, 0, 200, 70], ground: true, mult: 4.5, kb: 300, down: 500, stop: 0.15, shake: 14, flash: 0.3, slow: 0.6, zoom: 0.1, tex: "impact_burst", hazard: ["nova", { mult: 1.5, r: 110, c: "#ff8a6a" }], fx: [["shock", 14, 44, { r: 60, c: "#ff8a6a" }], ["burst", 14, 40, { n: 36, c: "#ffb347", sp: 240 }], ["ring", 14, 30, { r0: 8, r1: 56, c: "#ffcf5a" }], ["crack", 14, 44]] } }] },
    // —— 气功师 ——
    ne_1: { name: "掌打", dur: 0.2, poses: [[0, "punchWind"], [0.05, "punch"]], steps: [{ at: 0.05, hit: [-4, 4, 40, 36], mult: 0.85, kb: 80, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 22, { r: 6, c: "#ffd75a" }]] }] },
    ne_2: { name: "双掌", dur: 0.24, poses: [[0, "punch"], [0.06, "thrust"]], steps: [{ at: 0.06, hit: [-4, 2, 44, 40], mult: 1.0, kb: 110, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 32, 22, { r: 8, c: "#ffd75a" }]] }] },
    ne_3: { name: "膝撞", dur: 0.34, poses: [[0, "punchLow"], [0.08, "punchUp"]], steps: [{ at: 0.08, hit: [-6, -12, 46, 62], mult: 1.35, kb: 60, up: 300, stop: 0.05, shake: 3, tex: "spark_crit", fx: [["ring", 14, 22, { r0: 4, r1: 18, c: "#ffd75a" }]] }] },
    ne_wave: { name: "气功波", key: "u", mp: 20, cd: 4.5, dur: 0.5, desc: "推出一颗贯穿一切的念气球。", poses: [[0, "cast"], [0.18, "castUp"]], steps: [{ at: 0.18, shoot: ["ki", 1, 0], vx: 390, mult: 2.6, dx: 6, dy: 6, w: 40, h: 32, life: 1.3, pierce: 99, stop: 0.05, shake: 4, fx: [["flash", 22, 16, { r: 14, c: "#ffd75a" }]] }] },
    ne_ult: { name: "念兽·龙虎啸", key: "o", mp: 45, cd: 18, ult: true, dur: 1.4, desc: "凝聚念气召出一条咆哮的光龙，贯穿整片战场并连续撕咬敌人。", poses: [[0, "castUp"], [0.3, "cast"]], steps: [{ at: 0, flash: 0.25, zoom: 0.08, slow: 0.3 }, { at: 0.3, hazard: ["serpent", { mult: 0.9, every: 0.12, speed: 430, life: 1.5 }], fx: [["burst", 20, 22, { n: 30, c: "#ffd75a", sp: 200 }]] }] },
    // —— 枪手 ——
    gu_1: { name: "射击", dur: 0.22, poses: [[0, "aim"]], steps: [{ at: 0.05, shoot: ["bullet", 1, 0], vx: 780, mult: 0.8, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 1.5, fx: [["flash", 34, 10, { r: 5, c: "#fff0bd" }]] }] },
    gu_2: { name: "速射", dur: 0.22, poses: [[0, "aim"]], steps: [{ at: 0.05, shoot: ["bullet", 1, 0], vx: 800, mult: 0.85, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 1.5, fx: [["flash", 34, 10, { r: 5, c: "#fff0bd" }]] }] },
    gu_3: { name: "双枪连射", dur: 0.4, poses: [[0, "aim"]], steps: [{ at: 0.04, shoot: ["bullet", 3, 0.08], vx: 820, mult: 0.6, spread: 14, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 1.5, fx: [["flash", 34, 10, { r: 6, c: "#fff0bd" }]] }] },
    gu_air: { name: "空中射击", air: true, dur: 0.26, poses: [[0, "aimUp"]], steps: [{ at: 0.04, shoot: ["bullet", 1, 0], vx: 600, vy: 220, mult: 1.0, dx: 12, dy: 8, w: 10, h: 4, life: 0.8, stop: 0.03, shake: 2, fx: [["flash", 30, 4, { r: 5, c: "#fff0bd" }]] }] },
    gu_kick: { name: "瞬踢", key: "k", mp: 8, cd: 2.2, dur: 0.36, desc: "近距离回旋踢，把贴脸的敌人踢开。", poses: [[0, "kick"]], steps: [{ at: 0.06, hit: [-6, 0, 52, 50], mult: 1.8, kb: 380, up: 120, stop: 0.05, shake: 4, tex: "spark_crit", fx: [["arc", 22, 20, { r: 16, a0: -80, a1: 80, c: "#fff" }]] }] },
    gu_burst: { name: "银弹连射", key: "l", mp: 16, cd: 3.6, dur: 0.6, desc: "五发银弹扇形连射。", poses: [[0, "aim"]], steps: [{ at: 0.04, shoot: ["bullet", 5, 0.07], vx: 860, mult: 0.85, spread: 30, dx: 14, dy: 10, w: 10, h: 4, life: 0.9, stop: 0.02, shake: 2, fx: [["flash", 34, 10, { r: 6, c: "#fff0bd" }]] }] },
    // —— 漫游枪手 ——
    ra_1: { name: "速射", dur: 0.2, poses: [[0, "aim"]], steps: [{ at: 0.04, shoot: ["bullet", 1, 0], vx: 800, mult: 0.9, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 1.5, fx: [["flash", 34, 10, { r: 5, c: "#ffcf5a" }]] }] },
    ra_2: { name: "翻枪", dur: 0.2, poses: [[0, "aim"]], steps: [{ at: 0.04, shoot: ["bullet", 1, 0], vx: 820, mult: 0.95, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 1.5, fx: [["flash", 34, 10, { r: 5, c: "#ffcf5a" }]] }] },
    ra_3: { name: "双枪乱舞", dur: 0.42, poses: [[0, "aimUp"], [0.14, "aim"]], steps: [{ at: 0.03, shoot: ["bullet", 2, 0.06], vx: 840, mult: 0.6, spread: 24, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 1.5, fx: [["flash", 30, 2, { r: 6, c: "#ffcf5a" }]] }, { at: 0.2, shoot: ["bullet", 2, 0.06], vx: 840, mult: 0.65, spread: 24, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 1.5, fx: [["flash", 34, 10, { r: 6, c: "#ffcf5a" }]] }] },
    ra_storm: { name: "乱射", key: "u", mp: 22, cd: 5.5, dur: 1.0, desc: "向四面八方倾泻十发子弹，同时保持移动射击姿态。", poses: [[0, "aim"], [0.3, "aimUp"], [0.6, "aim"]], steps: [{ at: 0.04, shoot: ["bullet", 10, 0.08], vx: 820, mult: 0.9, spread: 120, dyRand: true, dx: 12, dy: 10, w: 10, h: 4, life: 0.9, stop: 0.02, shake: 2, fx: [["flash", 30, 10, { r: 6, c: "#ffcf5a" }]] }] },
    ra_ult: { name: "疯狂屠戮", key: "o", mp: 45, cd: 18, ult: true, dur: 1.5, desc: "时间放慢，在敌人之间瞬移逐个近距离射击，最后一枪引爆所有火药。", poses: [[0, "aim"], [0.35, "aimUp"], [0.7, "aim"]], steps: [
      { at: 0, slow: 1.0, flash: 0.12 },
      { at: 0.15, teleNearest: 1 }, { at: 0.15, hit: [-6, -10, 50, 60], mult: 1.6, stop: 0.03, shake: 4, tex: "spark_crit", trail: true, fx: [["flash", 28, 10, { r: 10, c: "#ffcf5a" }]] },
      { at: 0.33, teleNearest: 2 }, { at: 0.33, hit: [-6, -10, 50, 60], mult: 1.6, stop: 0.03, shake: 4, tex: "spark_crit", trail: true, fx: [["flash", 28, 10, { r: 10, c: "#ffcf5a" }]] },
      { at: 0.51, teleNearest: 3 }, { at: 0.51, hit: [-6, -10, 50, 60], mult: 1.6, stop: 0.03, shake: 4, tex: "spark_crit", trail: true, fx: [["flash", 28, 10, { r: 10, c: "#ffcf5a" }]] },
      { at: 0.69, teleNearest: 4 }, { at: 0.69, hit: [-6, -10, 50, 60], mult: 1.6, stop: 0.03, shake: 4, tex: "spark_crit", trail: true, fx: [["flash", 28, 10, { r: 10, c: "#ffcf5a" }]] },
      { at: 0.87, teleNearest: 5 }, { at: 0.87, hit: [-6, -10, 50, 60], mult: 1.6, stop: 0.03, shake: 4, tex: "spark_crit", trail: true, fx: [["flash", 28, 10, { r: 10, c: "#ffcf5a" }]] },
      { at: 1.1, hit: [-400, 0, 830, 270], mult: 3.5, up: 320, kb: 220, stop: 0.15, shake: 12, flash: 0.3, zoom: 0.1, tex: "impact_burst", fx: [["ring", 14, 22, { r0: 10, r1: 70, c: "#ffcf5a" }], ["burst", 0, 22, { n: 40, c: "#ffcf5a", sp: 260 }]] }] },
    // —— 枪炮师 ——
    la_1: { name: "炮击", dur: 0.3, poses: [[0, "aim"]], steps: [{ at: 0.08, shoot: ["shell", 1, 0], vx: 560, mult: 1.0, dx: 16, dy: 10, w: 12, h: 8, life: 0.9, aoe: 22, stop: 0.03, shake: 3, fx: [["flash", 40, 10, { r: 8, c: "#ffb347" }]] }] },
    la_2: { name: "连射炮", dur: 0.3, poses: [[0, "aim"]], steps: [{ at: 0.08, shoot: ["shell", 1, 0], vx: 580, mult: 1.1, dx: 16, dy: 10, w: 12, h: 8, life: 0.9, aoe: 22, stop: 0.03, shake: 3, fx: [["flash", 40, 10, { r: 8, c: "#ffb347" }]] }] },
    la_3: { name: "双发炮弹", dur: 0.42, poses: [[0, "aim"]], steps: [{ at: 0.06, shoot: ["shell", 2, 0.14], vx: 600, mult: 0.9, spread: 30, dx: 16, dy: 10, w: 12, h: 8, life: 0.9, aoe: 24, stop: 0.03, shake: 3, fx: [["flash", 40, 10, { r: 9, c: "#ffb347" }]] }] },
    la_air: { name: "空中炮击", air: true, dur: 0.3, poses: [[0, "aimUp"]], steps: [{ at: 0.06, shoot: ["shell", 1, 0], vx: 420, vy: 240, mult: 1.2, dx: 14, dy: 8, w: 12, h: 8, life: 0.9, aoe: 24, stop: 0.04, shake: 3, fx: [["flash", 36, 6, { r: 8, c: "#ffb347" }]] }] },
    la_gatling: { name: "M-137 格林机枪", key: "u", mp: 25, cd: 6.5, dur: 1.5, desc: "架起重机枪倾泻十六发子弹。", poses: [[0, "aim"]], steps: [{ at: 0.05, shoot: ["bullet", 16, 0.075], vx: 880, mult: 0.55, spread: 22, dx: 18, dy: 10, w: 10, h: 4, life: 0.9, stop: 0.015, shake: 1.5, fx: [["flash", 42, 10, { r: 5, c: "#fff0bd" }]] }] },
    la_ult: { name: "量子爆弹", key: "o", mp: 45, cd: 18, ult: true, dur: 1.2, desc: "抛出量子炸弹，短暂延时后炸出吞没一切的火球。", poses: [[0, "aim"], [0.2, "castUp"], [0.45, "aim"]], steps: [{ at: 0.2, flash: 0.1, zoom: 0.06, hazard: ["bomb", { mult: 9, r: 120, fuse: 0.9, stop: 0.15, shake: 14, flash: 0.4, slow: 0.5 }] }] },
    // —— 法师 ——
    ma_1: { name: "杖击", dur: 0.24, poses: [[0, "swingWind"], [0.06, "slash1"]], steps: [{ at: 0.06, hit: [-4, 2, 44, 40], mult: 0.9, kb: 90, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 22, { r: 5, c: "#b48cff" }]] }] },
    ma_2: { name: "回杖", dur: 0.26, poses: [[0, "slash1"], [0.06, "slash2"]], steps: [{ at: 0.06, hit: [-4, -4, 44, 50], mult: 1.0, kb: 110, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 18, { r: 6, c: "#b48cff" }]] }] },
    ma_3: { name: "魔法弹", dur: 0.3, poses: [[0, "cast"]], steps: [{ at: 0.1, shoot: ["magic", 1, 0], vx: 430, mult: 1.25, dx: 10, dy: 10, w: 14, h: 14, life: 1.0, stop: 0.03, shake: 2, fx: [["flash", 24, 10, { r: 8, c: "#b48cff" }]] }] },
    ma_air: { name: "空中魔法弹", air: true, dur: 0.28, poses: [[0, "cast"]], steps: [{ at: 0.08, shoot: ["magic", 1, 0], vx: 400, vy: 60, mult: 1.1, dx: 10, dy: 12, w: 14, h: 14, life: 0.9, stop: 0.03, shake: 2, fx: [["flash", 24, 12, { r: 7, c: "#b48cff" }]] }] },
    ma_fire: { name: "火球术", key: "k", mp: 14, cd: 2.4, dur: 0.45, desc: "火球命中后炸裂成范围火焰，并点燃敌人持续掉血。", poses: [[0, "cast"], [0.16, "castUp"]], steps: [{ at: 0.16, shoot: ["fire", 1, 0], vx: 340, mult: 2.2, dx: 10, dy: 10, w: 18, h: 18, life: 1.4, aoe: 46, burn: true, stop: 0.05, shake: 4, fx: [["flame", 22, 10]] }] },
    ma_bolt: { name: "雷电", key: "l", mp: 18, cd: 3.8, dur: 0.6, desc: "召唤三道落雷依次劈向附近的敌人。", poses: [[0, "castUp"]], steps: [{ at: 0.15, flash: 0.08, hazard: ["bolt", { n: 3, every: 0.12, mult: 1.6, stop: 0.04, shake: 3 }] }] },
    // —— 元素师 ——
    em_1: { name: "杖击", dur: 0.24, poses: [[0, "swingWind"], [0.06, "slash1"]], steps: [{ at: 0.06, hit: [-4, 2, 44, 40], mult: 0.95, kb: 90, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 22, { r: 5, c: "#ff6a8a" }]] }] },
    em_2: { name: "回杖", dur: 0.26, poses: [[0, "slash1"], [0.06, "slash2"]], steps: [{ at: 0.06, hit: [-4, -4, 44, 50], mult: 1.05, kb: 110, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 18, { r: 6, c: "#ff6a8a" }]] }] },
    em_3: { name: "元素弹", dur: 0.3, poses: [[0, "cast"]], steps: [{ at: 0.1, shoot: ["magic", 1, 0], vx: 450, mult: 1.35, dx: 10, dy: 10, w: 14, h: 14, life: 1.0, stop: 0.03, shake: 2, fx: [["flash", 24, 10, { r: 8, c: "#ff6a8a" }]] }] },
    em_meteor: { name: "陨石", key: "u", mp: 26, cd: 6.5, dur: 1.0, desc: "召来三颗燃烧的陨石砸向敌群。", poses: [[0, "castUp"]], steps: [{ at: 0.1, flash: 0.08, hazard: ["meteor", { n: 3, every: 0.2, mult: 3.2, r: 52, burn: true, stop: 0.06, shake: 6 }] }] },
    em_ult: { name: "元素集结", key: "o", mp: 50, cd: 20, ult: true, dur: 2.3, desc: "冰、火、雷三系元素依次降临，最终一并引爆。", poses: [[0, "castUp"], [0.35, "cast"], [0.7, "castUp"], [1.05, "cast"]], steps: [
      { at: 0, flash: 0.25, slow: 0.8, zoom: 0.06 },
      { at: 0.3, hit: [-400, 0, 830, 270], mult: 1.5, freeze: 1.4, stop: 0.06, shake: 5, elem: "ice", tex: "star_burst", hazard: ["pillar", { n: 6, gap: 40, mult: 0.8, freeze: 0.6 }], fx: [["burst", 0, 22, { n: 30, c: "#7fdcff", sp: 200 }]] },
      { at: 1.0, hazard: ["meteor", { n: 4, every: 0.12, mult: 2.2, r: 50, burn: true, stop: 0.04, shake: 5 }] },
      { at: 1.6, flash: 0.08, hazard: ["bolt", { n: 5, every: 0.06, mult: 1.5, stop: 0.03, shake: 3 }] },
      { at: 2.0, hit: [-400, 0, 830, 270], mult: 3.5, up: 340, kb: 200, stop: 0.15, shake: 12, flash: 0.3, tex: "impact_burst", fx: [["ring", 14, 22, { r0: 10, r1: 80, c: "#ff6a8a" }], ["burst", 0, 22, { n: 40, c: "#ffd75a", sp: 260 }]] }] },
    // —— 冰结师 ——
    ic_1: { name: "杖击", dur: 0.24, poses: [[0, "swingWind"], [0.06, "slash1"]], steps: [{ at: 0.06, hit: [-4, 2, 44, 40], mult: 0.95, kb: 90, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 22, { r: 5, c: "#7fdcff" }]] }] },
    ic_2: { name: "回杖", dur: 0.26, poses: [[0, "slash1"], [0.06, "slash2"]], steps: [{ at: 0.06, hit: [-4, -4, 44, 50], mult: 1.05, kb: 110, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 18, { r: 6, c: "#7fdcff" }]] }] },
    ic_3: { name: "冰锥弹", dur: 0.3, poses: [[0, "cast"]], steps: [{ at: 0.1, shoot: ["ice", 1, 0], vx: 440, mult: 1.35, dx: 10, dy: 10, w: 16, h: 12, life: 1.0, freeze: 0.4, stop: 0.03, shake: 2, fx: [["flash", 24, 10, { r: 8, c: "#7fdcff" }]] }] },
    ic_shard: { name: "冰锥术", key: "k", mp: 14, cd: 2.4, dur: 0.45, desc: "冰锥命中后冻伤敌人，累积冰冻时间。", poses: [[0, "cast"], [0.16, "castUp"]], steps: [{ at: 0.16, shoot: ["ice", 1, 0], vx: 400, mult: 2.0, dx: 10, dy: 10, w: 16, h: 12, life: 1.2, freeze: 0.9, stop: 0.05, shake: 3, fx: [["ice", 22, 10]] }] },
    ic_lance: { name: "冰霜之径", key: "u", mp: 22, cd: 5, dur: 0.9, desc: "身前连续刺出六根冰刺，把敌人冻在原地。", poses: [[0, "cast"]], steps: [{ at: 0.1, flash: 0.06, hazard: ["pillar", { n: 6, gap: 34, every: 0.07, mult: 1.3, freeze: 0.8, stop: 0.04, shake: 4 }] }] },
    ic_ult: { name: "千年寒冰", key: "o", mp: 45, cd: 18, ult: true, dur: 1.8, desc: "冻结整片战场，再一击把所有冰雕击碎（冰冻目标受到双倍伤害）。", poses: [[0, "castUp"], [0.5, "cast"], [0.9, "thrust"]], steps: [
      { at: 0.2, hit: [-400, 0, 830, 270], mult: 2.0, freeze: 2.2, stop: 0.1, shake: 8, flash: 0.3, zoom: 0.06, elem: "ice", tex: "star_burst", hazard: ["pillar", { n: 8, gap: 50, mult: 0.6, freeze: 1.0 }], fx: [["burst", 0, 22, { n: 50, c: "#bff8ee", sp: 240 }], ["ring", 14, 22, { r0: 10, r1: 90, c: "#7fdcff" }]] },
      { at: 0.95, hit: [-400, 0, 830, 270], mult: 6.5, up: 380, kb: 240, stop: 0.15, shake: 12, flash: 0.35, slow: 0.6, zoom: 0.1, elem: "ice", shatter: true, tex: "impact_burst", fx: [["burst", 0, 22, { n: 60, c: "#ffffff", sp: 300 }], ["ring", 14, 22, { r0: 10, r1: 100, c: "#bff8ee" }]] }] },
    // —— v2 新增技能：冒险者 / 一转职业补满 u/o 技能位（招式演出与必杀看齐二转） ——
    base_guard: { name: "守护反击", key: "u", mp: 10, cd: 5, armor: true, dur: 0.55, desc: "摆出防御架势获得霸体，架势结束时挥盾反击。", poses: [[0, "guard"], [0.4, "slash1"]], steps: [{ at: 0.42, hit: [-6, -4, 56, 56], mult: 1.8, kb: 260, stop: 0.06, shake: 4, tex: "slash_heavy", fx: [["arc", 22, 20, { r: 16, a0: -60, a1: 60, c: "#ffe9a8" }], ["ring", 16, 22, { r0: 4, r1: 20, c: "#fff2ad" }]] }] },
    base_meteor: { name: "流星落", key: "o", mp: 35, cd: 14, ult: true, dur: 0.95, desc: "跃向空中再化作流星砸落，冲击波荡开整片地面。", poses: [[0, "castUp"], [0.16, "air"], [0.52, "slamHold"]], steps: [{ at: 0.16, hop: -540 }, { at: 0.5, hop: 1300 }, { at: 0.56, land: { hit: [-70, 0, 170, 60], ground: true, mult: 5.5, up: 340, kb: 240, stop: 0.12, shake: 11, tex: "impact_burst", flash: 0.28, slow: 0.4, zoom: 0.08, hazard: ["nova", { mult: 1.6, r: 100, c: "#ffe9a8" }], fx: [["shock", 14, 44, { r: 58, c: "#ffe9a8" }], ["ring", 14, 28, { r0: 8, r1: 52, c: "#fff2ad" }], ["burst", 14, 36, { n: 30, c: "#fff7d6", sp: 240 }]] } }] },
    sword_wave: { name: "剑气·纵横", key: "u", mp: 16, cd: 3.2, dur: 0.45, desc: "挥出一道贯穿三名敌人的剑气。", poses: [[0, "heavyWind"], [0.12, "thrust"]], steps: [{ at: 0.12, shoot: ["wave", 1, 0], vx: 520, mult: 2.2, dx: 8, dy: 10, w: 40, h: 18, life: 1.1, pierce: 3, stop: 0.04, shake: 3, tex: "slash", fx: [["arc", 24, 20, { r: 20, a0: -50, a1: 50, c: "#8fd0ff" }], ["line", 0, 22, 60, 22, { c: "#d8ecff" }]] }] },
    sword_verdict: { name: "裁决·连闪", key: "o", mp: 40, cd: 15, ult: true, dur: 1.35, desc: "化作剑光在敌阵中连续穿梭三闪，最后一剑引发金色爆闪。", poses: [[0, "iai"], [0.3, "slash1"], [0.55, "slash2"], [0.85, "heavyHit"]], steps: [{ at: 0.28, tele: 170, trail: true }, { at: 0.3, hit: [-10, -6, 66, 60], mult: 2.2, kb: 90, stop: 0.06, shake: 5, tex: "slash_heavy", fx: [["arc", 24, 20, { r: 22, a0: -60, a1: 60, c: "#8fd0ff" }], ["line", -40, 22, 80, 22, { c: "#ffffff" }]] }, { at: 0.52, tele: 170, trail: true }, { at: 0.55, hit: [-10, -6, 66, 60], mult: 2.2, kb: 90, stop: 0.06, shake: 5, tex: "slash_heavy", fx: [["arc", 24, 20, { r: 22, a0: 30, a1: 150, c: "#8fd0ff" }]] }, { at: 0.85, hit: [-14, -14, 84, 76], mult: 4.2, up: 360, kb: 220, stop: 0.14, shake: 12, flash: 0.3, slow: 0.5, zoom: 0.1, tex: "impact_burst", fx: [["ring", 16, 24, { r0: 8, r1: 64, c: "#8fd0ff" }], ["burst", 16, 26, { n: 34, c: "#d8ecff", sp: 260 }], ["line", -80, 20, 120, 24, { c: "#ffffff", w: 2 }]] }] },
    fi_dragon: { name: "升龙霸", key: "u", mp: 16, cd: 4, dur: 0.55, desc: "自下而上的升龙拳把敌人轰上天，自己借势腾空追击。", poses: [[0, "punchWind"], [0.06, "rise"], [0.3, "air"]], steps: [{ at: 0.06, hop: -430 }, { at: 0.06, hit: [-8, -26, 58, 80], mult: 2.1, up: 430, kb: 60, stop: 0.06, shake: 5, tex: "spark_crit", fx: [["arc", 16, 10, { r: 20, a0: 30, a1: 170, c: "#ffb347" }], ["flame", 12, 26]] }, { at: 0.3, hit: [-6, -6, 54, 56], mult: 1.3, down: 320, kb: 120, stop: 0.05, shake: 4, tex: "spark_hit", fx: [["arc", 20, 22, { r: 16, c: "#fff" }]] }] },
    fi_quake: { name: "崩山裂地踢", key: "o", mp: 40, cd: 15, ult: true, dur: 1.25, desc: "腾空半月踢把周围敌人卷起，落地坠踢震裂整片地面。", poses: [[0, "punchWind"], [0.18, "spin"], [0.5, "air"], [0.74, "slamHold"]], steps: [{ at: 0.18, hit: [-30, -20, 92, 70], mult: 1.8, up: 360, kb: 120, stop: 0.06, shake: 5, tex: "spark_crit", fx: [["ring", 14, 22, { r0: 6, r1: 40, c: "#ffb347" }], ["arc", 20, 24, { r: 24, a0: -160, a1: -20, c: "#fff" }]] }, { at: 0.5, hop: -480 }, { at: 0.52, hop: 1350 }, { at: 0.78, land: { hit: [-70, 0, 175, 62], ground: true, mult: 5.2, up: 320, kb: 240, stop: 0.13, shake: 12, tex: "impact_burst", flash: 0.3, slow: 0.45, zoom: 0.08, hazard: ["nova", { mult: 1.5, r: 105, c: "#ffb347" }], fx: [["shock", 14, 44, { r: 60, c: "#ffcf5a" }], ["crack", 14, 44], ["burst", 14, 36, { n: 32, c: "#ff8a3c", sp: 240 }]] } }] },
    gu_grenade: { name: "榴弹跳射", key: "u", mp: 14, cd: 3.5, dur: 0.5, desc: "抛射一枚弹跳榴弹，落地炸开并灼烧敌人。", poses: [[0, "reload"], [0.16, "aim"]], steps: [{ at: 0.16, shoot: ["shell", 1, 0], vx: 420, mult: 2.6, dx: 14, dy: 10, w: 14, h: 10, life: 0.75, aoe: 46, stop: 0.05, shake: 5, flash: 0.1, fx: [["flash", 40, 10, { r: 10, c: "#ffb347" }], ["ring", 30, 22, { r0: 6, r1: 30, c: "#ff8a3c" }]] }] },
    gu_suppress: { name: "火力全开", key: "o", mp: 36, cd: 14, ult: true, dur: 1.4, desc: "压低枪身连续倾泻十三发子弹，最后一发火箭弹收尾。", poses: [[0, "reload"], [0.25, "aim"], [0.9, "aimUp"]], steps: [{ at: 0.25, shoot: ["bullet", 13, 0.07], vx: 850, mult: 0.75, spread: 16, dx: 14, dy: 10, w: 10, h: 4, life: 0.85, stop: 0.015, shake: 1.5, fx: [["flash", 36, 10, { r: 6, c: "#ffe08a" }]] }, { at: 1.1, shoot: ["shell", 1, 0], vx: 560, mult: 3.0, dx: 16, dy: 10, w: 14, h: 10, life: 0.7, aoe: 50, stop: 0.09, shake: 7, flash: 0.14, zoom: 0.05, fx: [["flash", 44, 10, { r: 13, c: "#ffb347" }], ["ring", 30, 22, { r0: 8, r1: 36, c: "#ff8a3c" }]] }] },
    ma_frost: { name: "寒冰新星", key: "u", mp: 20, cd: 5, dur: 0.7, desc: "以自身为中心炸开一圈寒霜，重创并冻结近身所有敌人。", poses: [[0, "cast"], [0.2, "castUp"]], steps: [{ at: 0.2, flash: 0.12, stop: 0.08, shake: 6, zoom: 0.05, hit: [-96, -30, 200, 100], mult: 2.4, freeze: 1.1, kb: 140, tex: "star_burst", elem: "ice", fx: [["ring", 12, 22, { r0: 6, r1: 54, c: "#bff8ee" }], ["burst", 0, 24, { n: 26, c: "#9fe8ff", sp: 230 }]] }] },
    ma_comet: { name: "星火天坠", key: "o", mp: 36, cd: 15, ult: true, dur: 1.6, desc: "召来三颗燃烧的星火陨星轰击战场，最后一颗巨型火球炸响。", poses: [[0, "castUp"], [0.5, "cast"], [1.0, "castUp"]], steps: [{ at: 0.15, flash: 0.08, hazard: ["meteor", { n: 3, every: 0.18, mult: 2.6, r: 52, burn: true, stop: 0.06, shake: 5 }] }, { at: 1.05, flash: 0.16, zoom: 0.07, hazard: ["meteor", { n: 1, every: 0.1, mult: 5.2, r: 92, burn: true, stop: 0.1, shake: 10 }] }] },
    // —— Boss 技能：击败对应 Boss 后领悟，按 C 键释放（键位 c） ——
    bs_golem: { name: "崩地震荡", key: "c", mp: 16, cd: 6, dur: 0.6, boss: true, desc: "魔像之力：重击地面引发崩地冲击波，震飞周身所有敌人。", poses: [[0, "heavyWind"], [0.18, "heavyHit"]], steps: [{ at: 0.18, hit: [-60, 0, 150, 66], mult: 2.2, kb: 260, up: 260, stop: 0.1, shake: 10, tex: "impact_burst", flash: 0.12, hazard: ["nova", { mult: 1.1, r: 110, c: "#ffb347" }], fx: [["shock", 14, 44, { r: 52, c: "#ffb347" }], ["burst", 14, 40, { n: 26, c: "#ffd75a", sp: 220 }], ["crack", 14, 44]] }] },
    bs_lich: { name: "冰晶连弹", key: "c", mp: 18, cd: 5, dur: 0.55, boss: true, desc: "巫妖之力：射出三枚贯穿的冰晶魔弹，命中冻结敌人。", poses: [[0, "cast"], [0.16, "castUp"]], steps: [{ at: 0.16, shoot: ["star", 3, 0.06], spread: 26, vx: 500, mult: 1.5, dx: 6, dy: 12, w: 30, h: 16, life: 1.4, pierce: 3, elem: "ice", freeze: 0.9, stop: 0.04, shake: 3, fx: [["flash", 22, 14, { r: 10, c: "#9fe8ff" }]] }] },
    bs_crystal: { name: "晶陨风暴", key: "c", mp: 20, cd: 7, dur: 0.8, boss: true, desc: "暴君之力：召唤六轮晶刺陨落，砸碎整片战场。", poses: [[0, "castUp"], [0.3, "cast"]], steps: [{ at: 0.1, hazard: ["meteor", { mult: 1.0, n: 6, every: 0.15, r: 46, stop: 0.05, shake: 6 }], fx: [["flash", 20, 10, { r: 12, c: "#8ac8e8" }]] }] },
    bs_shade: { name: "暗影突袭", key: "c", mp: 15, cd: 4.5, dur: 0.7, boss: true, desc: "领主之力：化作暗影穿过敌阵，来回撕扯两次。", poses: [[0, "iai"], [0.2, "slash1"], [0.5, "slash2"]], steps: [{ at: 0.05, tele: 180, trail: true }, { at: 0.1, hit: [-210, 0, 250, 56], mult: 1.4, hits: 4, every: 0.08, stop: 0.02, shake: 3, tex: "slash", fx: [["line", -90, 18, 22, 18, { c: "#b48cff" }]] }, { at: 0.5, hit: [-210, 0, 250, 60], mult: 2.2, up: 280, kb: 200, stop: 0.08, shake: 7, tex: "impact_burst", flash: 0.14, fx: [["ring", 0, 22, { r0: 8, r1: 52, c: "#b48cff" }], ["burst", -60, 22, { n: 24, c: "#b48cff", sp: 240 }]] }] }
  };
  const AWAKEN_LEVEL = 12;
  const AWAKEN_COST = 800;
  const HERO_LEVEL_CAP = 40;
  const SWITCH_COST = 80;   // 已转职后在同阶职业之间切换的手续费

  // =====================================================================
  //  城镇建设：地块 / 设施目录 / 城镇等级 / 研究 / 相邻组合
  //  固定建筑的 x/w/spot 必须与渲染层 paintInn / paintShop / paintForge / paintGate 的位置保持一致。
  // =====================================================================
  const SITES = [
    { id: "inn", fixed: true, type: "inn", x: 100, w: 290, spot: 245, label: "旅店" },
    { id: "shop", fixed: true, type: "shop", x: 484, w: 412, spot: 690, label: "冒险者商店" },
    { id: "forge", fixed: true, type: "forge", x: 1000, w: 260, spot: 1100, label: "铁匠铺" },
    { id: "lotC", x: 1300, w: 160, label: "铁匠铺与大门之间" },
    { id: "gate", fixed: true, type: "gate", x: 1554, w: 392, spot: 1740, label: "地下城大门" },
    { id: "lotE", x: 1980, w: 160, label: "大门东侧" },
    { id: "lotF", x: 2170, w: 160, label: "东郊新区" },
    { id: "lotG", x: 2360, w: 160, label: "东郊街心" },
    { id: "lotH", x: 2550, w: 160, label: "东郊街尾" },
    { id: "lotI", x: 2740, w: 160, label: "小镇尽头" },
    { id: "lotJ", x: 2930, w: 160, label: "新城东段" },
    { id: "lotK", x: 3120, w: 160, label: "新城中段" },
    { id: "lotL", x: 3310, w: 160, label: "新城尽头" }
  ];
  const BUILDINGS = {
    potion: { name: "药水铺", cost: 160, pop: 6, rank: 1, time: 6, desc: "每 30 秒酿出 1 瓶药水（治疗 / 法力交替），靠近按 E 领取" },
    bakery: { name: "面包房", cost: 200, pop: 6, rank: 1, time: 7, desc: "每天清晨烤好 1 个蜂蜜面包（按 E 领取），客流 +15%" },
    farm: { name: "农田", cost: 120, pop: 4, rank: 1, time: 5, desc: "每天结出 2 份星落小麦，靠近按 E 收获，可上架出售" },
    garden: { name: "街边花园", cost: 60, pop: 6, rank: 1, time: 3, desc: "人气 +6，可重复建造；与药水铺、面包房相邻有组合" },
    stall: { name: "市集摊位", cost: 220, pop: 5, rank: 1, time: 6, desc: "货架上限 +2" },
    warehouse: { name: "仓库", cost: 200, pop: 4, rank: 1, time: 6, desc: "背包上限 +12" },
    fountain: { name: "喷泉广场", cost: 260, pop: 12, rank: 1, time: 8, desc: "顾客购买意愿 +6%，人气 +12" },
    guild: { name: "冒险者公会", cost: 420, pop: 15, rank: 1, time: 10, desc: "招募冒险者自动下地下城带回战利品；每天发布收购委托" },
    library: { name: "图书馆", cost: 360, pop: 10, rank: 2, time: 9, desc: "解锁研究：用金币与战利品换取永久加成" },
    training: { name: "训练场", cost: 320, pop: 8, rank: 2, time: 8, desc: "花金币锻炼，永久提升生命 / 法力上限" },
    spring: { name: "温泉", cost: 520, pop: 18, rank: 3, time: 12, desc: "泡温泉全恢复，并获得「斗志」：伤害 +15%（升级更久更强）" },
    starTower: { name: "星之塔", cost: 1500, pop: 40, rank: 3, time: 16, landmark: true, desc: "终年星光笼罩：每天清晨降下一份星愿祝福" },
    goldenHall: { name: "黄金商馆", cost: 3000, pop: 60, rank: 4, time: 20, landmark: true, desc: "货架 +4，出售价 +10%，小镇的商业心脏" },
    studio: { name: "游戏公司", cost: 3000, pop: 30, rank: 3, time: 18, desc: "招募团队开发游戏；城民买了掌机就会玩你发布的游戏，评分与粉丝反馈回来" }
  };
  // ---------- 楼层加盖（2026-11-29）：设施可以往上盖，上层是透明剖面，直接能看到楼里的小人（开罗式） ----------
  // FLOOR_HEIGHT：每层在缓冲画面上占 46px；FLOOR_DEFS[type].top 是「二层地板」离地高度（含招牌空间），
  // 上层楼层会叠在首层建筑上方。只有封闭建筑可加盖；农田 / 花园 / 喷泉 / 摊位 / 温泉 / 训练场是露天设施，
  // 地标（星之塔 / 黄金商馆）与旅店 / 商店 / 铁匠铺 / 大门等固定建筑保持原样，不参与加盖。
  const FLOOR_HEIGHT = 46;
  const FLOOR_BUILD_TIME = { 2: 8, 3: 12 };
  // top   = 二层地板离地高度：直接压在首层屋顶（含招牌）最高点上，不再悬空。
  // bodyX / bodyW = 与首层建筑正面等宽的墙体范围（缓冲坐标），保证加盖层不宽出地基。
  // style / trim / roof = 沿用首层建筑的材质与屋面色，画风保持一致。
  const FLOOR_DEFS = {
    potion: { max: 3, top: 80, bodyX: 2, bodyW: 76, style: "plank", winDeco: "planter", tint: "#3d4f45", wall: "#3c4a42", trim: "#46524e", roof: "#46524e",
      f2: { name: "草药实验室", desc: "酿造速度 +40%", pop: 8 },
      f3: { name: "炼金天台", desc: "药水库存 +2，酿造速度再 +25%", pop: 8 } },
    bakery: { max: 2, top: 88, bodyX: 2, bodyW: 76, style: "plank", winDeco: "awning", tint: "#5b4232", wall: "#5a4432", trim: "#5f2a24", roof: "#5f2a24",
      f2: { name: "烘焙工坊", desc: "每天清晨面包 +1", pop: 8 } },
    warehouse: { max: 3, top: 64, bodyX: 4, bodyW: 72, style: "plank", winDeco: "shutter", tint: "#6e5a44", wall: "#5f4c38", trim: "#8f6238", roof: "#8f6238",
      f2: { name: "阁楼货区", desc: "背包上限 +10", pop: 8 },
      f3: { name: "掌柜账房", desc: "出售价 +5%", pop: 8 } },
    guild: { max: 3, top: 94, bodyX: 2, bodyW: 76, style: "stone", winDeco: "arch", tint: "#6a6f66", wall: "#666b63", trim: "#444843", roof: "#444843",
      f2: { name: "作战会议室", desc: "席位 +1，委托报酬 +10%", pop: 8 },
      f3: { name: "英雄纪念堂", desc: "探险速度 +10%，人气 +10", pop: 10 } },
    library: { max: 3, top: 106, bodyX: 4, bodyW: 72, style: "panel", winDeco: "arch", tint: "#454f66", wall: "#414b60", trim: "#31394a", roof: "#31394a",
      f2: { name: "自习室", desc: "研究费用 -15%", pop: 8 },
      f3: { name: "观星阁", desc: "人气 +12", pop: 12 } },
    studio: { max: 3, top: 80, bodyX: 4, bodyW: 72, style: "panel", winDeco: "neon", tint: "#4a463c", wall: "#3f3d4a", trim: "#2a2735", roof: "#2a2735",
      f2: { name: "测试间", desc: "游戏品质 +0.3", pop: 8 },
      f3: { name: "发布礼堂", desc: "人气 +12", pop: 12 } }
  };
  function floorCap(type) { return FLOOR_DEFS[type]?.max || 1; }
  function floorDef(type) { return FLOOR_DEFS[type] || null; }
  function floorStackTop(state) {
    const def = floorDef(state?.type);
    if (!def) return 0;
    return def.top + Math.max(0, (state.floors || 1) - 1) * FLOOR_HEIGHT;
  }
  function floorCost(siteId) {
    const state = siteState(siteId);
    if (!state) return 0;
    return Math.round(BUILDINGS[state.type].cost * ((state.floors || 1) <= 1 ? 1.8 : 3.2) * game.town.bonus.build);
  }
  function extraFloorCount() {
    return Object.values(game.town.sites).reduce((sum, state) =>
      state.state === "done" ? sum + Math.max(0, (state.floors || 1) - 1) : sum, 0);
  }
  function floorUnlockText(state) {
    const def = floorDef(state?.type);
    if (!def || ((state.floors || 1) <= 1 && state.floorState !== "building")) return "";
    const parts = [];
    for (let n = 2; n <= (state.floors || 1); n++) if (def["f" + n]) parts.push(`${n}F ${def["f" + n].name}`);
    if (state.floorState === "building") parts.push(`加盖中 ${Math.ceil(state.floorTimer)}s`);
    return parts.length ? ` · ${parts.join(" · ")}` : "";
  }
  // ---------- 建筑室内（建筑可以走进去） ----------
  // 室内是一屏宽的世界（不滚动），地面高度与城镇一致；门在左侧、柜台在右侧。
  const INTERIOR_WIDTH = 960;
  const INTERIOR_DOOR_X = 150;        // 门口（世界坐标）
  const INTERIOR_COUNTER_X = 700;     // 柜台互动点（世界坐标）
  const INTERIORS = {
    inn: { title: "旅店 · 一楼大厅", keeper: "黛拉", keeperCls: "archer", theme: "inn", wall: "#40342a", floor: "#66462a",
      entrance: "壁炉烧得正旺，锅里炖着今天的蘑菇汤。", action: "inn", actionText: "E  在壁炉旁休息 · 全恢复" },
    shop: { title: "冒险者商店", keeper: "", keeperCls: "", theme: "shop", wall: "#40342a", floor: "#6e5436",
      entrance: "货架上摆满从地下城带回来的战利品。", action: "shop", actionText: "E  查看货架与经营面板" },
    forge: { title: "铁匠铺", keeper: "古斯", keeperCls: "sword", theme: "forge", wall: "#38322c", floor: "#524a3e",
      entrance: "炉火通红，铁砧上还搁着半成品的剑胚。", action: "forge", actionText: "E  强化装备" },
    potion: { title: "药水铺", keeper: "", keeperCls: "", theme: "potion", wall: "#303834", floor: "#524a3e",
      entrance: "满屋草药味，坩埚咕嘟咕嘟冒着绿泡。", action: "potion", actionText: "E  领取酿好的药水" },
    bakery: { title: "面包房", keeper: "", keeperCls: "", theme: "bakery", wall: "#4e382a", floor: "#7c5a3a",
      entrance: "烤炉的余温还在，蜂蜜面包的香气扑了满脸。", action: "bakery", actionText: "E  领取蜂蜜面包" },
    farm: { title: "农田 · 谷仓", keeper: "", keeperCls: "", theme: "farm", wall: "#4e3826", floor: "#685234",
      entrance: "谷仓里堆着今年的星落小麦，麦香干燥而温厚。", action: "farm", actionText: "E  收获星落小麦" },
    guild: { title: "冒险者公会", keeper: "波普", keeperCls: "rogue", theme: "guild", wall: "#3a3428", floor: "#685234",
      entrance: "墙上贴满委托单，几个冒险者正围着火盆吹牛。", action: "guild", actionText: "E  查看委托与寄存箱" },
    library: { title: "图书馆", keeper: "米娜", keeperCls: "mage", theme: "library", wall: "#31303c", floor: "#524a3e",
      entrance: "书架高到看不见顶，米娜正踮脚取一卷旧书。", action: "library", actionText: "E  查看研究项目" },
    training: { title: "训练场", keeper: "", keeperCls: "", theme: "training", wall: "#38322c", floor: "#685c44",
      entrance: "草靶被扎得千疮百孔，空气里有汗和木屑的味道。", action: "training", actionText: "E  锻炼 · 提升生命与法力上限" },
    spring: { title: "温泉", keeper: "", keeperCls: "", theme: "spring", wall: "#34404a", floor: "#60707a",
      entrance: "热气氤氲，水面上漂着几片温热的浮叶。", action: "spring", actionText: "E  泡温泉 · 全恢复并获得斗志" },
    studio: { title: "游戏公司", keeper: "露娜", keeperCls: "mage", theme: "studio", wall: "#2e3040", floor: "#524a3e",
      entrance: "几台显示器亮着，白板上写满了下一部游戏的玩法草图。", action: "studio", actionText: "E  查看工作室与开发计划" },
    goldenHall: { title: "黄金商馆", keeper: "罗伊", keeperCls: "rogue", theme: "golden", wall: "#443826", floor: "#7c6032",
      entrance: "金碧辉煌。罗伊正在数一堆根本不存在的账。", action: "golden", actionText: "E  清点账目" },
    starTower: { title: "星之塔", keeper: "露娜", keeperCls: "mage", theme: "startower", wall: "#232a3e", floor: "#383544",
      entrance: "塔内悬着一幅缓缓旋转的星图，星光落在肩上。", action: "starTower", actionText: "E  仰望星图" },
    warehouse: { title: "仓库", keeper: "", keeperCls: "", theme: "warehouse", wall: "#3e362c", floor: "#685234",
      entrance: "木箱码得整整齐齐，空气里有干草和旧木头的味道。", action: "warehouse", actionText: "E  查看储物情况" }
  };

  // 每栋建筑的室内装潢（墙体材质 / 地面 / 窗位 / 柜台 / 灯 / 环境粒子 / 常驻人影）
  const INTERIOR_DECOR = {
    inn: { wallStyle: "wood", floorStyle: "plank", window: "left", counter: "wood", lamp: "lamp", ceiling: "beam", ambient: "dust", guests: 1 },
    shop: { wallStyle: "wood", floorStyle: "plank", window: "none", counter: "wood", lamp: "lamp", ceiling: "beam", ambient: "dust", guests: 0 },
    forge: { wallStyle: "stone", floorStyle: "stone", window: "right", counter: "metal", lamp: "torch", ceiling: "none", ambient: "sparks", guests: 0 },
    potion: { wallStyle: "stone", floorStyle: "stone", window: "none", counter: "wood", lamp: "lamp", ceiling: "none", ambient: "smoke", guests: 0 },
    bakery: { wallStyle: "plaster", floorStyle: "tile", window: "left", counter: "wood", lamp: "lamp", ceiling: "beam", ambient: "dust", guests: 0 },
    farm: { wallStyle: "wood", floorStyle: "dirt", window: "right", counter: "wood", lamp: "torch", ceiling: "beam", ambient: "flies", guests: 0 },
    guild: { wallStyle: "wood", floorStyle: "plank", window: "none", counter: "wood", lamp: "lamp", ceiling: "beam", ambient: "dust", guests: 2 },
    library: { wallStyle: "wood", floorStyle: "plank", window: "none", counter: "wood", lamp: "candle", ceiling: "none", ambient: "dust", guests: 1 },
    training: { wallStyle: "stone", floorStyle: "dirt", window: "right", counter: "none", lamp: "torch", ceiling: "none", ambient: "dust", guests: 0 },
    spring: { wallStyle: "stone", floorStyle: "water", window: "none", counter: "none", lamp: "none", ceiling: "none", ambient: "steam", guests: 0 },
    studio: { wallStyle: "plaster", floorStyle: "plank", window: "none", counter: "wood", lamp: "lamp", ceiling: "none", ambient: "dust", guests: 1 },
    golden: { wallStyle: "stone", floorStyle: "carpet", window: "none", counter: "gold", lamp: "chandelier", ceiling: "vault", ambient: "gold", guests: 0 },
    startower: { wallStyle: "star", floorStyle: "stone", window: "none", counter: "stone", lamp: "none", ceiling: "none", ambient: "stars", guests: 0 },
    warehouse: { wallStyle: "wood", floorStyle: "dirt", window: "none", counter: "wood", lamp: "torch", ceiling: "beam", ambient: "flies", guests: 0 }
  };

  const RANKS = [
    { name: "偏远村落", pop: 0, rate: 1, buy: 0 },
    { name: "热闹小镇", pop: 60, rate: 0.85, buy: 0.04 },
    { name: "繁荣城市", pop: 180, rate: 0.72, buy: 0.08 },
    { name: "传奇之都", pop: 400, rate: 0.6, buy: 0.12 }
  ];
  const RESEARCH = [
    { id: "herbal", name: "药草学", cost: 120, item: "月光蘑菇", count: 2, desc: "药水铺酿造速度翻倍" },
    { id: "metallurgy", name: "冶金学", cost: 200, item: "精炼矿石", count: 2, desc: "铁匠铺锻造费用 -25%" },
    { id: "marketing", name: "营销术", cost: 150, item: "旧银币", count: 3, desc: "顾客购买意愿 +10%" },
    { id: "architecture", name: "建筑学", cost: 300, item: "骑士徽章", count: 2, desc: "建造费用 -20%，人气 +10" },
    { id: "nighteye", name: "夜视术", cost: 250, item: "萤光孢子", count: 3, desc: "夜间下地下城时掉落品质进一步提升" },
    { id: "agronomy", name: "农业改良", cost: 100, item: "史莱姆凝胶", count: 5, desc: "农田每日产出 +2" },
    { id: "tactics", name: "冒险者培训", cost: 350, item: "秘蓝水晶", count: 1, desc: "冒险者探险速度 +40%" },
    { id: "planning", name: "城市规划", cost: 500, item: "古代卷轴", count: 1, desc: "人气获取 +25%" }
  ];
  const COMBOS = [
    { a: "forge", b: "guild", name: "武装公会", desc: "委托报酬 +30%", bonus: { request: 1.3 } },
    { a: "gate", b: "guild", name: "守门公会", desc: "冒险者探险速度 +20%", bonus: { guildSpeed: 1.2 } },
    { a: "gate", b: "potion", name: "临行药水", desc: "药水铺酿造速度 +30%", bonus: { potion: 1.3 } },
    { a: "potion", b: "guild", name: "整装待发", desc: "冒险者带回的战利品品质提升", bonus: { loot: 1 } },
    { a: "library", b: "guild", name: "战术研究", desc: "人气 +10，委托报酬 +20%", bonus: { pop: 10, request: 1.2 } },
    { a: "training", b: "guild", name: "联合训练", desc: "招募费用 -25%", bonus: { recruit: 0.75 } },
    { a: "farm", b: "bakery", name: "本地食材", desc: "农田每日产出 +1", bonus: { farm: 1 } },
    { a: "bakery", b: "fountain", name: "喷泉茶座", desc: "顾客购买意愿 +5%", bonus: { buy: 0.05 } },
    { a: "spring", b: "fountain", name: "水景疗养", desc: "人气 +10", bonus: { pop: 10 } },
    { a: "garden", b: "potion", name: "香草园", desc: "药水铺酿造速度 +30%", bonus: { potion: 1.3 } },
    { a: "garden", b: "bakery", name: "蜜蜂花园", desc: "人气 +6", bonus: { pop: 6 } },
    { a: "stall", b: "bakery", name: "早市", desc: "客流 +10%", bonus: { rate: 0.9 } },
    { a: "warehouse", b: "farm", name: "粮仓", desc: "农田每日产出 +1", bonus: { farm: 1 } },
    { a: "guild", b: "spring", name: "养精蓄锐", desc: "冒险者探险速度 +15%", bonus: { guildSpeed: 1.15 } },
    { a: "studio", b: "library", name: "玩法研究院", desc: "人气 +10，游戏品质 +0.2", bonus: { pop: 10, gameQuality: 0.2 } }
  ];
  // ---------- 游戏公司：开发玩法常量（与 data/studio.json / docs/游戏公司设定.md 同源） ----------
  const STUDIO_MAX_STAFF = 4;
  const STUDIO_ROLES = ["程序", "画师", "作曲"];
  const STUDIO_GENRES = [
    { id: "action", name: "动作", base: 8 },
    { id: "dungeon", name: "迷宫探索", base: 10 },
    { id: "sim", name: "模拟经营", base: 9 },
    { id: "puzzle", name: "解谜", base: 7 },
    { id: "rpg", name: "RPG", base: 12 }
  ];
  const STUDIO_SIZES = [
    { id: "small", name: "小品", cost: 500, days: 3, cap: 2.5, fans: 4, price: 80 },
    { id: "mid", name: "中型", cost: 1500, days: 7, cap: 3.5, fans: 12, price: 160 },
    { id: "large", name: "大作", cost: 4000, days: 14, cap: 5, fans: 30, price: 400 }
  ];
  const STUDIO_THEMES = [
    { id: "slime", name: "史莱姆物语", need: 50, bonus: 0.1, reqText: "累计击杀 50" },
    { id: "bat", name: "蝙蝠之夜", need: 120, bonus: 0.2, reqText: "累计击杀 120" },
    { id: "skeleton", name: "白骨狂潮", need: 200, bonus: 0.2, reqText: "累计击杀 200" },
    { id: "goblin", name: "哥布林大冒险", need: 300, bonus: 0.3, reqText: "累计击杀 300" },
    { id: "boss", name: "魔像陨落", need: 1, boss: true, bonus: 0.4, reqText: "击败过地下城 Boss" }
  ];
  const STUDIO_HEAT = [1.2, 1.2, 1.2, 1, 1, 1, 0.9, 0.9, 0.8, 0.8, 0.7, 0.6, 0.5, 0.4];
  const STUDIO_REVIEWS_GOOD = [
    "通关了！蝙蝠果汁广告居然是可选任务，细节满分。",
    "玩到凌晨三点，明天上班要迟到了，但这游戏值得。",
    "老板娘边玩边哭，问我还出不出续作。",
    "孩子说这是他玩过最好玩的迷宫游戏！",
    "画面像素很小，讲的故事却很大。",
    // 剧情模块（story.js / 世界观第四卷）扩写的好评池
    "我叫我妈来看结局。她看完说：这游戏比我做的面包还香。",
    "古斯说这是垃圾。但他玩了一整夜。",
    "露娜给了五星。她说：不合逻辑的好玩。",
    "我在游戏里开了一家店。然后我想起我自己就开着店。我哭了。"
  ];
  const STUDIO_REVIEWS_BAD = [
    "第三章卡关了，攻略都没写。",
    "希望能加个手柄震动。",
    "难度曲线像坐火箭。",
    "音乐好听，但读盘太久了。",
    // 剧情模块（story.js / 世界观第四卷）扩写的差评池
    "主角为什么不开口说话？我玩了个哑巴？",
    "罗伊说这游戏有隐藏结局。我找了三天。罗伊承认他骗我。差评。",
    "米娜说这个法术系统的设定有物理依据。我查了。没有。差评。"
  ];
  const STUDIO_AWARDS = ["年度最佳独立游戏", "城民选择奖", "最佳美术提名", "最佳剧本提名", "畅销金榜"];
  const ADV_NAMES = ["雷恩", "莉娅", "加尔文", "米娜", "布兰", "雪莉", "奥托", "菲娜", "罗伊", "艾拉", "塞德里克", "露娜", "哈罗德", "缇娜", "波里斯", "伊芙"];
  const ADV_CLASSES = {
    sword: { name: "剑士", color: "#d9534f", loot: 0, speed: 1.1, extra: 0, trait: "近战稳健，探险稍快" },
    mage: { name: "法师", color: "#8f8ff0", loot: 2, speed: 0.9, extra: 0, trait: "擅长探宝，品质更高" },
    rogue: { name: "盗贼", color: "#5fb27e", loot: -1, speed: 1.2, extra: 1, trait: "手快脚快，多带 1 件" },
    archer: { name: "弓手", color: "#d99a3f", loot: 1, speed: 1, extra: 0, trait: "均衡型，品质略高" }
  };
  const BEAST_SPECIES = {
    rongjiao: { name: "绒角芽", type: "草", color: "#79c66b", hp: 52, attack: 10, defense: 9, speed: 6, catch: 0.45, tier: 1, evolveLevel: 12, evolvesTo: "cangjiao",
      skills: [{ name: "藤鞭", type: "草", power: 12 }, { name: "叶刃", type: "草", power: 17 }, { name: "森之怒", type: "草", power: 23, unlock: 8 }] },
    jinwei: { name: "烬尾狐", type: "火", color: "#ed8a4c", hp: 42, attack: 13, defense: 6, speed: 11, catch: 0.35, tier: 1, evolveLevel: 12, evolvesTo: "yanwei",
      skills: [{ name: "火花", type: "火", power: 13 }, { name: "焰冲", type: "火", power: 18 }, { name: "焚天", type: "火", power: 24, unlock: 8 }] },
    lanlong: { name: "蓝泷鳅", type: "水", color: "#62b8dc", hp: 46, attack: 11, defense: 8, speed: 9, catch: 0.4, tier: 1, evolveLevel: 12, evolvesTo: "lanjiao",
      skills: [{ name: "水泡", type: "水", power: 13 }, { name: "潮击", type: "水", power: 17 }, { name: "怒涛", type: "水", power: 23, unlock: 8 }] },
    libei: { name: "砾背兽", type: "岩", color: "#a89a7c", hp: 60, attack: 12, defense: 11, speed: 4, catch: 0.3, tier: 1, evolveLevel: 12, evolvesTo: "yanjia",
      skills: [{ name: "碎岩", type: "岩", power: 14 }, { name: "震荡", type: "岩", power: 19 }, { name: "山崩", type: "岩", power: 25, unlock: 8 }] },
    cangjiao: { name: "苍角鹿", type: "草", color: "#4f9e5c", hp: 72, attack: 17, defense: 13, speed: 9, catch: 0.3, tier: 2, art: "rongjiao",
      skills: [{ name: "藤鞭", type: "草", power: 13 }, { name: "叶刃", type: "草", power: 19 }, { name: "森之怒", type: "草", power: 25 }] },
    yanwei: { name: "焰尾狐", type: "火", color: "#d3582f", hp: 60, attack: 20, defense: 9, speed: 16, catch: 0.25, tier: 2, art: "jinwei",
      skills: [{ name: "火花", type: "火", power: 14 }, { name: "焰冲", type: "火", power: 20 }, { name: "焚天", type: "火", power: 26 }] },
    lanjiao: { name: "蓝蛟", type: "水", color: "#3f8fbd", hp: 66, attack: 18, defense: 12, speed: 13, catch: 0.28, tier: 2, art: "lanlong",
      skills: [{ name: "水泡", type: "水", power: 14 }, { name: "潮击", type: "水", power: 19 }, { name: "怒涛", type: "水", power: 25 }] },
    yanjia: { name: "岩甲兽", type: "岩", color: "#8a7b60", hp: 82, attack: 19, defense: 17, speed: 5, catch: 0.22, tier: 2, art: "libei",
      skills: [{ name: "碎岩", type: "岩", power: 15 }, { name: "震荡", type: "岩", power: 21 }, { name: "山崩", type: "岩", power: 27 }] }
  };
  const NPC_DEFS = [
    { id: "liya", name: "莉娅", cls: "sword", x: 410, favorite: "骑士徽章", lines: [
      "剑刃要护住身后的人。", "你的伙伴很有精神，下次一起去探险吧。", "地下城里最珍贵的宝物，是愿意回来的人。",
      "最近和你说话，心里会踏实很多。", "等你忙完店里的生意，陪我练一场？", "镇上的灯火，一盏盏都亮起来了。",
      "有你在的城镇，我才敢把背后交出去。", "要是有一天能一直留在星落镇就好了。", "……和你在一起的时候，剑都变得温柔了。"
    ] },
    { id: "mina", name: "米娜", cls: "mage", x: 940, favorite: "秘蓝水晶", lines: [
      "水晶会回应耐心。", "火、草、水彼此克制，出招前要多观察。", "我听见地底传来伙伴的呼唤。",
      "知识在书页里，也在人与人的交谈里。", "你的镇子每天都有新的故事。", "星之塔的光，和你眼里的很像。",
      "我读过所有传说，最美的是此刻。", "和你聊天，比读懂一整卷古书还开心。", "如果心动能被测量，那一定是满分。"
    ] },
    { id: "luoyi", name: "罗伊", cls: "rogue", x: 1380, favorite: "月光蘑菇", lines: [
      "蘑菇也是寻宝的暗号。", "先把野生伙伴打虚弱，捕捉会更容易。", "别告诉公会，我把捕捉球藏在了旧靴子里。",
      "嘿，最近手气不错？我看你眼神就知道了。", "东边那块空地，可是我盯着的好位置。", "跟你合伙做生意，肯定赚翻。",
      "全镇就你最懂我的梗。", "认识你之后，我连偷懒都变少了。", "说真的——遇见你，是我最大的收获。"
    ] },
    // 剧情模块（story.js / 世界观第二卷）新增镇民：旅店老板娘 / 铁匠 / 哥布林商人 / 公会接待员
    { id: "daila", name: "黛拉", cls: "archer", x: 330, favorite: "星落小麦", lines: [
      "新来的？店在东边，铺面早给你留好了。", "二楼不许喝酒！——说的就是你，罗伊。",
      "今天的炖肉多放了蘑菇，别问哪来的。", "钱赚够了也得吃饭。坐下，一碗。"
    ] },
    { id: "gus", name: "古斯", cls: "sword", x: 1180, favorite: "精炼矿石", lines: [
      "生锈短剑？拿来。", "这种破烂也拿来？……行了，放着。",
      "给你磨了。二十铜板。没钱先欠着。", "别谢我，给钱。"
    ] },
    { id: "pop", name: "波普", cls: "rogue", x: 1965, favorite: "旧银币", lines: [
      "哇，人类店主！要卖东西吗？公会的价格乘一点一！", "买卖公平！哥布林不骗哥布林——你不是哥布林，但我也不骗你。",
      "成交！愿你的敌人永远比你慢一步。", "耳朵？别提了，换个话题。"
    ] },
    { id: "luna", name: "露娜", cls: "mage", x: 2345, favorite: "古代卷轴", lines: [
      "今日委托已发布。请按时交付，逾期不计入业绩。", "请签字。……用这里通用的签字方式就行。",
      "你的店铺数据很异常。请继续保持。", "根据记录——算了，今天的记录先不谈。"
    ] }
  ];

  // ---------------------------------------------------------------------
  //  猎人外观表：公会冒险者 / 镇民 NPC 与主角共用同一套「骨骼 + 20×30 模型」，
  //  只替换发型、服装、武器与配色；肩甲、胸带、腰包由统一的猎装层程序化叠加。
  // ---------------------------------------------------------------------
  const ADV_LOOKS = {
    sword: { hair: "spiky", outfit: "plate", weapon: "sword", sleeve: "long", pauldron: true, H: "#3a2a24", h: "#241812", A: "#8a3a36", a: "#5e2a28", M: "#c9ccd6", m: "#9aa4b0", P: "#3a3f4a", p: "#2a2e36", F: "#2a2220", X: "#ff8a7a" },
    mage: { hair: "long", hat: "hood", outfit: "robe", weapon: "staff", sleeve: "long", orb: "#8f8ff0", H: "#4a3226", h: "#2e1e16", A: "#4a3a7a", a: "#362a5c", P: "#4a3a7a", p: "#362a5c", F: "#2a1e4a", X: "#b9b9ff" },
    rogue: { hair: "short", outfit: "coat", weapon: "dagger", sleeve: "long", coat: true, scarf: "#5fb27e", H: "#4a3226", h: "#2e1e16", A: "#3a5a44", a: "#2a4232", P: "#2a3230", p: "#1e2624", F: "#241c14", X: "#7fdc9a" },
    archer: { hair: "ponytail", outfit: "tunic", weapon: "bow", sleeve: "long", H: "#6a4a2e", h: "#46301c", A: "#6a5a38", a: "#4e4228", B: "#8a5a34", P: "#4a4232", p: "#363026", F: "#2a2220", X: "#ffd07a" }
  };
  // 镇民 NPC：在同款猎人模型上保留各自的发色 / 服饰 / 职业武器
  const NPC_HUNTER_LOOKS = {
    liya: { ...ADV_LOOKS.sword, hair: "ponytail", H: "#e8c87a", h: "#b98d3e", A: "#3f5a8a", a: "#2c4066", M: "#d8e2ea", X: "#8fd0ff" },
    mina: { ...ADV_LOOKS.mage, hair: "long", H: "#c9b8f0", h: "#8f7ac8", orb: "#b48cff", X: "#b48cff" },
    luoyi: { ...ADV_LOOKS.rogue, hair: "short", H: "#6a4a2e", h: "#46301c", scarf: "#8fdc7a", A: "#3a5a3a", a: "#28422a", X: "#8fdc7a" },
    daila: { ...ADV_LOOKS.archer, hair: "buns", H: "#a85a3a", h: "#7a3a24", A: "#7a4a3a", a: "#5a3226", X: "#ffcf5a" },
    gus: { ...ADV_LOOKS.sword, hair: null, beard: true, outfit: "vest", weapon: "hammer", M: "#8a8f96", m: "#666c74", A: "#5a4a3a", a: "#3e3226", P: "#4a423a", X: "#ff8a3c", H: "#9a9a9a", h: "#6a6a6a" },
    pop: { ...ADV_LOOKS.rogue, hair: null, hat: "hood", outfit: "vest", weapon: "dagger", S: "#8fbf5a", s: "#649436", H: "#3a5a2a", h: "#243c18", A: "#6a4a2a", a: "#4a3218", X: "#ffd75a" },
    luna: { ...ADV_LOOKS.rogue, hair: "bob", H: "#3a3a4a", h: "#242432", outfit: "coat", weapon: null, scarf: null, glasses: true, A: "#3a3a5a", a: "#28283e", P: "#2a2a3a", X: "#8fd0ff" }
  };

  // 婚礼风格与誓言（AutoClaw 城建扩展）
  const WEDDING_STYLES = [
    { id: "star", name: "星空婚礼", desc: "星光与誓言交织的夜晚", tint: "rgba(30,28,80,0.32)", particle: "star" },
    { id: "garden", name: "花园婚礼", desc: "花海之中微风见证", tint: null, particle: "petal" },
    { id: "classic", name: "传统喜宴", desc: "红金喜帐全城同庆", tint: "rgba(120,30,30,0.16)", particle: "confetti" },
    { id: "spring", name: "温泉婚礼", desc: "氤氲热气里最亲密的约定", tint: "rgba(210,235,240,0.12)", particle: "steam" }
  ];
  const WEDDING_VOWS = [
    "「无论地底多深，我都愿与你并肩」",
    "「无论城镇多远，我都愿与你同在」",
    "「从今天起，星落镇的每一天都有你」"
  ];
  const siteById = id => SITES.find(site => site.id === id) || SITES[0];

  // 每日小事件：onNewDay 时约 55% 概率触发一条，当天生效
  const TOWN_EVENTS = [
    { id: "market", name: "赶集日", desc: "今天的顾客特别慷慨（购买意愿 +10%）", mods: { buy: 0.1 }, festival: true },
    { id: "rain", name: "阴雨天", desc: "街上行人变少（客流 -25%），但冒险者收获更好", mods: { rate: 1.25, loot: 1 } },
    { id: "harvest", name: "丰收祭", desc: "农田与面包房今天格外多产", mods: { farm: 2, bakery: 1 }, festival: true },
    { id: "caravan", name: "商队来访", desc: "今天出售的商品能多卖两成", mods: { price: 1.2 } },
    { id: "lantern", name: "灯会", desc: "入夜后街上灯笼全亮，连顾客的脚步都慢了下来", mods: {}, festival: true }
  ];

  // 城镇志：一次性里程碑与奖励（自动达成）
  const MILESTONES = [
    { id: "first_sale", name: "开张大吉", desc: "完成第一笔交易", done: state => state.stats.sales >= 1, reward: { gold: 50 } },
    { id: "sales_10", name: "口碑渐起", desc: "累计成交 10 笔", done: state => state.stats.sales >= 10, reward: { gold: 100, pop: 5 } },
    { id: "build_1", name: "破土动工", desc: "建成第一座设施", done: () => builtCount() >= 1, reward: { gold: 80 } },
    { id: "build_5", name: "街区成型", desc: "建成 5 座设施", done: () => builtCount() >= 5, reward: { gold: 200, pop: 10 } },
    { id: "build_all", name: "百业兴旺", desc: "12 种基础设施各建一座", done: () => Object.keys(BUILDINGS).every(type => BUILDINGS[type].landmark || hasBuilding(type)), reward: { gold: 600, pop: 20 } },
    { id: "adv_3", name: "人才济济", desc: "公会同时有 3 名冒险者", done: state => state.town.adventurers.length >= 3, reward: { gold: 200 } },
    { id: "research_4", name: "学问之都", desc: "完成 4 项研究", done: state => state.town.research.length >= 4, reward: { gold: 250 } },
    { id: "clear_3", name: "深渊征服者", desc: "通关第 3 轮地下城", done: state => state.bestClear >= 3, reward: { gold: 400, pop: 15 } },
    { id: "resident_8", name: "人丁兴旺", desc: "居民达到 8 人", done: state => state.town.residents.length >= 8, reward: { gold: 300, pop: 10 } },
    { id: "rank_3", name: "繁荣城市", desc: "城镇升到繁荣城市", done: () => townRank() >= 2, reward: { gold: 300 } },
    { id: "rank_4", name: "传奇之都", desc: "城镇升到传奇之都", done: () => townRank() >= 3, reward: { gold: 800, pop: 30 } },
    { id: "rich", name: "金币如山", desc: "持有金币超过 5000", done: state => state.gold >= 5000, reward: { pop: 20 } },
    { id: "first_game", name: "处女作", desc: "发布第一款游戏", done: state => state.town.studio.releases.length >= 1, reward: { gold: 200, pop: 10 } },
    { id: "fans_100", name: "星光工作室", desc: "工作室粉丝达到 100", done: state => state.town.studio.fans >= 100, reward: { gold: 400, pop: 15 } },
    { id: "wedding", name: "永结同心", desc: "举办一场全城婚礼", done: state => state.town.social.weddingDone, reward: { gold: 500, pop: 30 } },
    { id: "skyline", name: "空中街区", desc: "把一座设施加盖到 3 层", done: () => Object.values(game.town.sites).some(state => (state.floors || 1) >= 3), reward: { gold: 300, pop: 15 } }
  ];

  let canvas;
  let ctx;
  let sidePanel;
  let messageLog;
  let game;
  let lastTime = 0;
  let accumulator = 0;
  let saveClock = 0;
  let panelDirty = true;
  let audioContext = null;
  let sfxBus = null;
  let uid = 1;
  const keys = Object.create(null);
  const uiButtons = [];
  const uiPointer = { x: -1, y: -1, hit: false };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const rand = (min, max) => min + Math.random() * (max - min);
  const randi = (min, max) => Math.floor(rand(min, max + 1));
  const choose = list => list[Math.floor(Math.random() * list.length)];
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const centerX = entity => entity.x + entity.w / 2;
  const centerY = entity => entity.y + entity.h / 2;
  const formatGold = value => Math.floor(value).toLocaleString("zh-CN");

  function defaultGame() {
    const town = createTownState();
    return {
      mode: "title",
      paused: false,
      helpOpen: false,
      sound: (() => { try { return localStorage.getItem("my-dungeon-sound") !== "0"; } catch (error) { return true; } })(),
      hadSave: false,
      storageOK: true,
      time: 0,
      day: 1,
      dayClock: 0,
      gold: 60,
      weaponTier: 0,
      armorTier: 0,
      weaponPlus: 0,
      armorPlus: 0,
      breakerOwned: false,
      weaponKind: "sword",
      armorHintShown: false,
      shopTier: 1,
      difficulty: 1,
      bestClear: 0,
      gear: { talisman: null, ring: null, charm: null, relic: null },
      bossWeapons: [],
      bossWeaponId: null,
      activeBossSkill: 0,
      salesStreak: 0,
      questsDone: 0,
      quest: { id: "kill", name: "清剿怪物", text: "击杀 %n 只怪物", need: 10, have: 0, gold: 70, pop: 2 },
      legend: { year: GUARD_START_YEAR, cycle: 1, completed: false, introShown: false },
      inventory: [],
      shelf: [],
      hero: { level: 1, xp: 0, cls: "base", awaken: false, bossSkills: [] },
      beasts: { party: [createBeast("rongjiao", 4)], active: 0, balls: 3, captureBonus: 0, food: 2, seen: {} },
      relations: Object.fromEntries(NPC_DEFS.map(npc => [npc.id, { affinity: 0, lastTalkDay: 0, lastGiftDay: 0, rewards: [] }])),
      selectedNpc: null,
      npcLine: "",
      npcMood: "neutral",
      npcAction: "none",
      npcEmote: "",
      npcBeat: 0,
      battle: null,
      town,
      potions: { heal: 0, mana: 0 },
      bread: 0,
      player: createPlayer(town),
      cameraX: 0,
      cameraY: 0,
      dungeon: null,
      interior: null,
      enemies: [],
      drops: [],
      projectiles: [],
      rocks: [],
      enemyShots: [],
      hazards: [],
      fx: [],
      particles: [],
      floaters: [],
      customers: [],
      customerTimer: 5,
      messages: [],
      stats: { kills: 0, sales: 0, revenue: 0, runs: 0, bossKills: 0, captured: 0, lastRevenue: 0, todaySales: 0 },
      activeTab: "inventory",
      panelOpen: false,
      priceFactor: 1,
      screenShake: 0,
      flash: 0,
      flashWhite: 0,
      hitStop: 0,
      slowmo: 0,
      zoom: 0,
      combo: { n: 0, t: 0 },
      banner: null,
      titleSelection: 0
    };
  }

  function createPlayer(town) {
    const cls = CLASSES[(typeof game !== "undefined" && game && game.hero && game.hero.cls) || "base"] || CLASSES.base;
    const training = clamp(town?.training || 0, 0, 20);
    const maxHp = Math.round((100 + training * 5) * cls.hp);
    const maxMp = Math.round(50 * cls.mp);
    return {
      focus: { v: 0, ult: 0 },
      x: 690,
      y: 390,
      w: 28,
      h: 44,
      vx: 0,
      vy: 0,
      dir: 1,
      z: 0,                       // 纵深位置：0 = 场地中线，负 = 更远（上），正 = 更近（下）
      onGround: false,
      hp: maxHp,
      maxHp,
      mp: maxMp,
      maxMp,
      speed: cls.speed,
      attackCd: 0,
      attackTimer: 0,
      skillCd: 0,
      invuln: 0,
      runTime: 0,
      buff: 0,
      dead: false,
      move: null,
      cds: { k: 0, l: 0, u: 0, o: 0, c: 0 },
      comboIdx: 0,
      comboTimer: 0,
      dodgeTimer: 0,
      dodgeCd: 0,
      dodgeDir: 1,
      perfect: 0,
      armor: 0,
      buffer: null,
      airAttacks: 0,
      ghosts: [],
      ghostTick: 0
    };
  }
  function beastStats(beast) {
    const base = BEAST_SPECIES[beast.species] || BEAST_SPECIES.rongjiao;
    const growth = Math.max(0, beast.level - 1);
    return { maxHp: base.hp + growth * 4, attack: base.attack + growth * 2, defense: base.defense + growth, speed: base.speed + growth };
  }

  function createBeast(species, level = 3) {
    const beast = { uid: uid++, species, level: clamp(level | 0, 1, 50), xp: 0, hp: 1 };
    beast.hp = beastStats(beast).maxHp;
    return beast;
  }

  function activeBeast() {
    return game.beasts.party[game.beasts.active] || game.beasts.party[0] || null;
  }

function heroXpNeed() { return Math.round(18 * game.hero.level + 12); }

  function beastXpNeed(beast) { return 20 + 10 * beast.level; }

  function gainHeroXp(amount) {
    if (game.hero.level >= HERO_LEVEL_CAP) return;
    const wasUnlocked = advanceUnlocked();
    game.hero.xp += Math.max(0, Math.round(amount));
    while (game.hero.level < HERO_LEVEL_CAP && game.hero.xp >= heroXpNeed()) {
      game.hero.xp -= heroXpNeed();
      game.hero.level++;
      applyTraining();
      // 升级反馈：满血满蓝 + 金币奖励 + 光效，让每一次升级都值得期待
      const bonus = 40 + game.hero.level * 20;
      game.gold += bonus;
      game.player.hp = game.player.maxHp;
      game.player.mp = game.player.maxMp;
      burst(centerX(game.player), centerY(game.player), "#ffd75a", 24);
      vfxSpawn("witch_ring", centerX(game.player), centerY(game.player));
      addFloater(game.player.x, game.player.y - 26, `Lv.${game.hero.level}！`, "#ffd75a", 20);
      addMessage(`★ 角色升至 Lv.${game.hero.level}！生命法力全回复，额外获得 ${bonus} 金币。`, "rare");
      playSound("upgrade");
    }
    // 跨进转职等级：醒目提示，免得玩家不知道能转职
    if (!wasUnlocked && advanceUnlocked()) {
      const opts = advanceOptions();
      const names = opts.map(o => o.name).join(" / ");
      addMessage(`★ 已达到 Lv.${game.hero.level}！可以转职为「${names}」了——按 V 打开「职业」页，或到冒险者公会办理。${opts.some(o => !o.ready) ? "（攒够金币即可完成转职）" : ""}`, "rare");
      game.banner = { text: `转职解锁 · ${names}`, t: 2.2, maxT: 2.2, color: "#ffd75a", big: true };
      playSound("rare");
    }
    panelDirty = true;
  }

  function gainBeastXp(beast, amount) {
    if (!beast || beast.level >= 50) return;
    beast.xp += Math.max(0, Math.round(amount));
    while (beast.level < 50 && beast.xp >= beastXpNeed(beast)) {
      beast.xp -= beastXpNeed(beast);
      beast.level++;
      addMessage(`${BEAST_SPECIES[beast.species].name} 升至 Lv.${beast.level}！`, "good");
      playSound("upgrade");
      tryEvolve(beast);
    }
    panelDirty = true;
  }

  // 达到进化等级时切换形态，并补满进化后的生命
  function tryEvolve(beast) {
    const species = BEAST_SPECIES[beast.species];
    if (!species?.evolvesTo || beast.level < species.evolveLevel) return;
    const next = BEAST_SPECIES[species.evolvesTo];
    if (!next) return;
    beast.species = species.evolvesTo;
    beast.hp = beastStats(beast).maxHp;
    markBeastSeen(beast.species, true);
    addMessage(`★ ${species.name} 进化成了 ${next.name}！属性全面提升。`, "rare");
    window.Story?.on?.("evolve", { from: species.name, to: next.name });   // 剧情钩子：进化趣评
    playSound("evolve");
  }

  function healBeasts() {
    for (const beast of game.beasts.party) beast.hp = beastStats(beast).maxHp;
  }

  function ensureDOM() {
    canvas = document.getElementById("gameCanvas");
    let fallback = false;
    if (!canvas) {
      fallback = true;
      const host = document.getElementById("gameStage") || document.getElementById("app") || document.body;
      const shell = document.createElement("div");
      shell.id = "dungeonGameShell";
      shell.style.cssText = "display:grid;grid-template-columns:minmax(0,960px) 320px;gap:12px;max-width:1300px;margin:16px auto;padding:12px;background:#171426;color:#fff;font-family:monospace;box-sizing:border-box";
      const stage = document.createElement("div");
      stage.id = "gameStage";
      stage.style.cssText = "min-width:0;align-self:start";
      canvas = document.createElement("canvas");
      canvas.id = "gameCanvas";
      canvas.width = W;
      canvas.height = H;
      canvas.style.cssText = "display:block;width:100%;height:auto;background:#111;image-rendering:pixelated;outline:3px solid #5b4266;cursor:pointer";
      stage.appendChild(canvas);
      messageLog = document.createElement("div");
      messageLog.id = "messageLog";
      messageLog.style.cssText = "min-height:58px;margin-top:8px;padding:8px 12px;background:#211d31;border:2px solid #514563;color:#d9d2bd;font-size:13px;line-height:1.6";
      stage.appendChild(messageLog);
      sidePanel = document.createElement("aside");
      sidePanel.id = "sidePanel";
      sidePanel.style.cssText = "min-width:0;max-height:650px;overflow:auto;padding:12px;background:#211d31;border:2px solid #514563;color:#f4ecd7;font-size:13px";
      shell.append(stage, sidePanel);
      host.appendChild(shell);
    }
    screen = canvas.getContext("2d");
    screen.imageSmoothingEnabled = false;
    buffer = document.createElement("canvas");
    buffer.width = BW;
    buffer.height = BH;
    ctx = buffer.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    canvas.setAttribute("tabindex", "0");
    canvas.setAttribute("aria-label", "我的地下城游戏画布，使用键盘操作");
    sidePanel = document.getElementById("sidePanel") || sidePanel;
    messageLog = document.getElementById("messageLog") || messageLog;
    if (!sidePanel) {
      sidePanel = document.createElement("aside");
      sidePanel.id = "sidePanel";
      sidePanel.hidden = true;
      document.body.appendChild(sidePanel);
    }
    if (!messageLog) {
      messageLog = document.createElement("div");
      messageLog.id = "messageLog";
      messageLog.hidden = true;
      document.body.appendChild(messageLog);
    }
    if (fallback) document.body.style.background = "#100e1b";
  }

  function init() {
    ensureDOM();
    fitCanvas();
    loadPixelFonts();
    injectCityStyles();
    game = defaultGame();
    const hasSave = loadGame();
    game.hadSave = hasSave;
    game.mode = "title";
    bindEvents();
    addMessage("欢迎来到星落镇，冒险者与店主的双重生活开始了！", "info");
    window.Story?.install?.({ say: addMessage, get: () => game });   // 剧情模块（story.js）挂接
    // 扩展模块挂接点（docs/扩展模块说明.md 第六节）：面板刷新 / 升级经验 / 消息
    window.MyDungeon = {
      refreshPanel: () => { panelDirty = true; renderSidePanel(); },
      gainXp: amount => gainHeroXp(amount),
      gainGold: amount => { game.gold += Math.max(0, Math.round(amount)); panelDirty = true; },
      message: (text, type = "info") => addMessage(text, type),
      enterDungeon,
      enterBuilding: id => enterBuilding(id),
      exitBuilding: () => exitBuilding(),
      openDialogue: id => openNpcDialogue(NPC_DEFS.find(npc => npc.id === id)),
      gateSpot: siteById("gate")?.spot
    };
    // 45° 斜俯视地牢桥（iso-dungeon.js）：只暴露既有能力，数值 / 掉落 / 存档全部沿用本文件
    window.MDIsoBridge = {
      game, keys, ISO, isoProject, BW, BH,
      snap, rect, text, measure, plate, bar, blob, box, lightPool, iconCoin,
      drawPlayer, drawEnemy, drawDrop, drawWorldParticles, drawGuardAura,
      addMessage, addFloater, burst, shake, playSound, fxAt, vfxSpawn,
      hitEnemy, hurtPlayer, pickupDrop, createEnemy, normalizeEnemyArmor,
      attackBase, weaponPierce, gearTotals, heroClass, activeWeapon, equippedBossWeapon,
      addCombo, gainHeroXp, earnPopularity, questProgress, rollItem, rollEquip,
      returnTown, bossForRound, BOSSES, DUNGEON_THEMES, ARMOR_TYPES, moves: MOVES,
      clamp, rand, randi, isNight, currentRoom,
      uid: () => uid++,
      refreshPanel: () => { panelDirty = true; renderSidePanel(); }
    };
    renderSidePanel();
    updateExternalUI();
    requestAnimationFrame(loop);
    window.dispatchEvent(new CustomEvent("dungeon-game-ready", { detail: { canvas, game } }));
  }

  function bindEvents() {
    window.addEventListener("keydown", event => {
      const key = event.key.toLowerCase();
      if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(key)) event.preventDefault();
      keys[key] = true;
      if (event.repeat) return;
      // 对话覆盖层优先接管输入：E / 空格 / Enter 推进，Esc 结束，其余按键吞掉
      if (game.dialogue) {
        if (key === "e" || key === " " || key === "enter") { event.preventDefault(); advanceDialogue(); return; }
        if (key === "escape") { closeDialogue(); return; }
        return;
      }
      if (game.mode === "ending") {
        event.preventDefault();
        if (key === "enter" || key === " " || key === "escape") handleEndingKey();
        return;
      }
      if (key === "r" && game.mode === "dungeon" && !game.paused && !game.helpOpen && !game.battle && !window.MDIso?.isActive()) releaseUlt();
      if (key === "b") toggleTheater();
      if (key === "escape") {
        if (game.town.placing) { game.town.placing = null; panelDirty = true; playSound("close"); return; }
        if (game.helpOpen) { game.helpOpen = false; playSound("close"); }
        else if (game.panelOpen) { game.panelOpen = false; playSound("close"); }
        else if (game.mode !== "title") {
          game.paused = !game.paused;
          playSound(game.paused ? "close" : "ui");
        }
        panelDirty = true;
        return;
      }
      if (key === "h") {
        if (game.mode !== "title") {
          game.helpOpen = !game.helpOpen;
          playSound(game.helpOpen ? "ui" : "close");
        }
        return;
      }
      if (game.mode === "title") {
        if (key === "enter" || key === " ") startGame(false);
        return;
      }
      if (game.mode === "dead") {
        if (key === "enter" || key === " ") respawn();
        return;
      }
      if (game.paused || game.helpOpen) return;
      if (game.wedding) {
        if (key === "e") skipWeddingPhase();
        return;
      }
      if (game.battle) {
        if (key === "1") battleAction("skill", 0);
        if (key === "2") battleAction("skill", 1);
        if (key === "3") battleAction("skill", 2);
        if (key === "4") battleAction("switch");
        if (key === "5") battleAction("capture");
        if (key === "6") battleAction("flee");
        return;
      }
      // 斜俯视地牢：战斗输入交给新系统（八方向攻击 / 闪避 / 技能），不再走横版连招；
      // 背包 / 伙伴 / 职业等面板键仍由下方原有逻辑处理
      if (window.MDIso?.isActive() && ["j", "k", "l", "u", "o", "e", "c", "q", "shift", " "].includes(key)) {
        window.MDIso.onKey(key);
        return;
      }
      if (key === "j") basicAttack();
      if (key === "shift") tryDodge();
      if (key === "k") castSkill("k");
      if (key === "l") castSkill("l");
      if (key === "u") castSkill("u");
      if (key === "o") castSkill("o");
      if (key === "c") castSkill("c");   // Boss 技能：击败对应 Boss 后领悟
      if (key === "e") interact();
      if (key === "i") togglePanel("inventory");
      if (key === "p") togglePanel("beasts");
      if (key === "v") togglePanel("career");
      if (key === "b") togglePanel("build");
      if (key === "1") usePotion("heal");
      if (key === "2") usePotion("mana");
      if (key === "3") eatBread();
    });
    window.addEventListener("keyup", event => { keys[event.key.toLowerCase()] = false; });
    window.addEventListener("blur", () => {
      Object.keys(keys).forEach(key => { keys[key] = false; });
      if (game.mode === "dungeon" && !game.paused) game.paused = true;
    });
    canvas.addEventListener("pointerdown", event => {
      canvas.focus();
      unlockAudio();
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * W / rect.width;
      const y = (event.clientY - rect.top) * H / rect.height;
      for (let i = uiButtons.length - 1; i >= 0; i--) {
        const button = uiButtons[i];
        if (x >= button.x && x <= button.x + button.w && y >= button.y && y <= button.y + button.h) {
          button.action();
          if (!game.battle) playSound("ui");
          return;
        }
      }
    });
    let hoverKey = null;
    let hoverAt = 0;
    canvas.addEventListener("pointermove", event => {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * W / rect.width;
      const y = (event.clientY - rect.top) * H / rect.height;
      let hit = null;
      for (let i = uiButtons.length - 1; i >= 0; i--) {
        const button = uiButtons[i];
        if (x >= button.x && x <= button.x + button.w && y >= button.y && y <= button.y + button.h) { hit = button; break; }
      }
      uiPointer.x = x; uiPointer.y = y; uiPointer.hit = !!hit;
      canvas.style.cursor = hit ? "pointer" : "default";
      const key = hit ? hit.label || `${hit.x},${hit.y}` : null;
      if (key !== hoverKey) {
        hoverKey = key;
        const now = performance.now();
        if (key && now - hoverAt > 70) { hoverAt = now; playSound("hover"); }
      }
    });
    canvas.addEventListener("pointerleave", () => { hoverKey = null; uiPointer.hit = false; canvas.style.cursor = "default"; });
    document.addEventListener("pointerover", event => {
      const button = event.target.closest instanceof Function ? event.target.closest("button") : null;
      if (!button || button.disabled) return;
      const now = performance.now();
      if (now - hoverAt > 90) { hoverAt = now; playSound("hover"); }
    });
    sidePanel.addEventListener("click", handlePanelClick);
    sidePanel.addEventListener("change", event => {
      if (event.target.id === "priceFactor") game.priceFactor = Number(event.target.value);
    });
    document.getElementById("pauseBtn")?.addEventListener("click", () => {
      if (game.mode !== "title") {
        game.paused = !game.paused;
        playSound(game.paused ? "close" : "ui");
      }
    });
    document.getElementById("helpBtn")?.addEventListener("click", () => {
      if (game.mode !== "title") {
        game.helpOpen = !game.helpOpen;
        playSound(game.helpOpen ? "ui" : "close");
      }
    });
    document.getElementById("soundBtn")?.addEventListener("click", event => {
      game.sound = !game.sound;
      event.currentTarget.textContent = game.sound ? "音效/配乐：开" : "音效/配乐：关";
      try { localStorage.setItem("my-dungeon-sound", game.sound ? "1" : "0"); } catch (error) {}
      if (game.sound) {
        playSound("ui");
        bgm.start();
      } else {
        bgm.stop();
      }
    });
    if (!game.sound) {
      const soundBtn = document.getElementById("soundBtn");
      if (soundBtn) soundBtn.textContent = "音效/配乐：关";
    }
    document.getElementById("theaterBtn")?.addEventListener("click", toggleTheater);
    document.getElementById("startBtn")?.addEventListener("click", () => startGame(false));
    document.getElementById("newGameBtn")?.addEventListener("click", () => startGame(true));
    window.addEventListener("pagehide", saveGame);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) saveGame();
    });
  }

  function startGame(forceNew) {
    unlockAudio();
    const prevLegend = game?.legend ? { ...game.legend } : null;
    if (forceNew || (game.hadSave && !game.storageOK)) {
      if (forceNew && game.hadSave && !window.confirm("确定开始新游戏吗？现有本地存档将被覆盖。")) return;
      game = defaultGame();
      if (prevLegend?.completed) game.legend.cycle = Math.min(99, (prevLegend.cycle || 1) + 1);
      game.mode = "town";
      game.hadSave = false;
      addMessage(
        game.legend.cycle > 1
          ? `第 ${game.legend.cycle} 次轮回。新的守护者推开了星落镇的门。`
          : "新的冒险开始了！先去东侧地下城看看吧。",
        game.legend.cycle > 1 ? "rare" : "info"
      );
      // 新游戏后重新接入扩展模块（docs/扩展模块说明.md 第六节第 1 条）
      window.dispatchEvent(new CustomEvent("dungeon-game-ready", { detail: { canvas, game } }));
    } else {
      game.mode = game.dungeon?.active && game.savedInDungeon ? "dungeon" : "town";
      if (game.mode === "dungeon") restoreDungeonRuntime();
      else {
        game.player.x = siteById("shop").spot;
        game.player.y = 390;
      }
    }
    if (!game.legend) game.legend = { year: GUARD_START_YEAR, cycle: 1, completed: false, introShown: false };
    if (!game.legend.introShown) {
      game.legend.introShown = true;
      addMessage(`三百年之约，还剩 ${Math.max(0, GUARD_END_YEAR - game.legend.year)} 年。`, "rare");
      addMessage("镇上的人都很好。好到你几乎忘了，自己是被留下来守门的。", "info");
      addMessage("你偶尔会梦见更早的星落镇——梦见自己已经在这里站了很久。", "info");
    }
    const startScreen = document.getElementById("startScreen");
    if (startScreen) startScreen.hidden = true;
    if (!game.town.hotItems?.length) rollHotItems();
    game.paused = false;
    game.helpOpen = false;
    game.panelOpen = true;
    panelDirty = true;
    playSound("start");
    if (game.legend.year >= GUARD_END_YEAR && !game.legend.completed) startEnding();
  }

  function loop(timestamp) {
    const frame = Math.min((timestamp - lastTime) / 1000 || 0, 0.1);
    lastTime = timestamp;
    accumulator += frame;
    const step = 1 / 60;
    while (accumulator >= step) {
      // 打击顿帧：世界整体冻结（贴图特效与 HUD 照常播，制造「打击帧」的分量感）
      if (game.hitStop > 0 && !game.paused && !game.helpOpen && game.mode !== "title" && game.mode !== "dead" && !game.wedding && !game.battle) {
        game.hitStop = Math.max(0, game.hitStop - step);
        game.time += step;
        accumulator -= step;
        continue;
      }
      if (!game.paused && !game.helpOpen && game.mode !== "title" && game.mode !== "dead" && !game.wedding && !game.dialogue) update(step);
      else {
        game.time += step;
        if (game.wedding) { updateWedding(step); updateParticles(step); }
      }
      accumulator -= step;
    }
    render();
    if (panelDirty) renderSidePanel();
    updateExternalUI();
    requestAnimationFrame(loop);
  }

  function update(dt) {
    game.time += dt;
    if (game.mode === "ending") { updateEnding(dt); return; }
    if (game.player.hp > 0 && game.player.hp <= game.player.maxHp * 0.3 && game.mode !== "title") {
      game.heartbeatTimer = (game.heartbeatTimer || 0) - dt;
      if (game.heartbeatTimer <= 0) { game.heartbeatTimer = 1.15; playSound("lowhp"); }
    } else game.heartbeatTimer = 0;
    if (game.mode === "dungeon") {
      // 与洞顶滴水动画同拍的水声，只取两滴，避免过密
      if (!game.dripMarks) game.dripMarks = [0, 0, 0, 0];
      for (const i of [0, 2]) {
        const phase = (game.time * 0.45 + i * 0.29) % 1;
        if (phase >= 0.96 && game.dripMarks[i] === 0) {
          game.dripMarks[i] = 1;
          if (Math.random() < 0.7) playSound("drip");
        } else if (phase < 0.9) game.dripMarks[i] = 0;
      }
    }
    game.screenShake = Math.max(0, game.screenShake - dt * 18);
    game.flash = Math.max(0, game.flash - dt * 3);
    game.flashWhite = Math.max(0, game.flashWhite - dt * 2.6);
    game.slowmo = Math.max(0, game.slowmo - dt);
    game.zoom = Math.max(0, game.zoom - dt * 0.55);
    game.combo.t -= dt;
    if (game.combo.t <= 0) game.combo.n = 0;
    if (game.banner) { game.banner.t -= dt; if (game.banner.t <= 0) game.banner = null; }
    const wdt = dt * (game.slowmo > 0 ? SLOWMO_SCALE : 1);
    updateParticles(wdt);
    if (game.mode === "dungeon") { updateFx(wdt); updateHazards(wdt); }
    // 45° 斜俯视地牢：由 iso-dungeon.js 接管移动 / 战斗 / 房间推进；横版物理与旧连招不参与
    if (game.mode === "dungeon" && window.MDIso?.isActive()) {
      game.cameraX = 0;
      game.cameraY = 0;
      window.MDIso.update(wdt);
      saveClock += dt;
      if (saveClock >= 5) {
        saveClock = 0;
        saveGame();
      }
      return;
    }
    if (game.battle) {
      updateBeastBattle(dt);
      updateCamera();
      return;
    }
    updatePlayer(wdt);
    if (game.mode === "town") updateTown(dt);
    if (game.mode === "interior") updateTown(dt);   // 室内时外面的时间与生意照常运转
    if (game.mode === "dungeon") updateDungeon(wdt);
    updateCamera();
    saveClock += dt;
    if (saveClock >= 5) {
      saveClock = 0;
      saveGame();
    }
  }

  function updatePlayer(dt) {
    const p = game.player;
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.attackTimer = Math.max(0, p.attackTimer - dt);
    p.skillCd = Math.max(0, p.skillCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.buff = Math.max(0, (p.buff || 0) - dt);
    p.armor = Math.max(0, (p.armor || 0) - dt);
    p.perfect = Math.max(0, (p.perfect || 0) - dt);
    p.dodgeCd = Math.max(0, (p.dodgeCd || 0) - dt);
    p.comboTimer = Math.max(0, (p.comboTimer || 0) - dt);
    for (const k of ["k", "l", "u", "o"]) p.cds[k] = Math.max(0, (p.cds[k] || 0) - dt);
    p.focus = p.focus || { v: 0, ult: 0 };
    if (p.focus.ult > 0) p.focus.ult = Math.max(0, p.focus.ult - dt);
    p.guard = game.mode === "dungeon" && !p.dead && !!keys.q && p.attackTimer <= 0;
    if (p.guard && !p.guardHeld) p.guardT = game.time;
    p.guardHeld = p.guard;
    for (let i = p.ghosts.length - 1; i >= 0; i--) {
      p.ghosts[i].life -= dt * 2.6;
      if (p.ghosts[i].life <= 0) p.ghosts.splice(i, 1);
    }
    p.mp = Math.min(p.maxMp, p.mp + dt * (game.mode === "dungeon" ? 1.4 : 2));
    const left = keys.a || keys.arrowleft;
    const right = keys.d || keys.arrowright;
    const direction = (right ? 1 : 0) - (left ? 1 : 0);
    // 2.5D 纵深：地牢 / 城镇 / 室内都能 W·S（或 ↑↓）前后走位，跳跃统一交给空格
    const inDungeon = game.mode === "dungeon";
    const inTown = game.mode === "town";
    const zMin = inDungeon ? -DEPTH : inTown ? TOWN_BACK : game.mode === "interior" ? -INTERIOR_DEPTH : 0;
    const zMax = inDungeon ? DEPTH : inTown ? TOWN_FRONT : game.mode === "interior" ? INTERIOR_DEPTH : 0;
    const depthInput = zMax ? ((keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0)) : 0;
    if (zMax) {
      if (depthInput && p.dodgeTimer <= 0 && !p.move) p.z = clamp((p.z || 0) + depthInput * 200 * dt, zMin, zMax);
      p.z = clamp(p.z || 0, zMin, zMax);
    } else p.z = 0;
    // 位移来源优先级：招式步进 > 翻滚 > 常规移动
    if (p.move) {
      updateMove(p, dt);
      if (p.move && p.move.lungeVx !== undefined && p.move.lungeVx !== null) p.vx = p.dir * p.move.lungeVx;
      else if (p.move) p.vx = p.move.def.air && !p.onGround ? direction * 140 : direction * (p.move.def.root ? 18 : 55);   // 出招时可小幅走位；重锤几乎扎在原地
    } else if (p.dodgeTimer > 0) {
      p.dodgeTimer -= dt;
      p.vx = p.dodgeDir * 470;
      p.ghostTick -= dt;
      if (p.ghostTick <= 0) {
        p.ghostTick = 0.05;
        p.ghosts.push({ x: p.x, y: p.y, dir: p.dir, pose: "roll", time: game.time, life: 0.8,
          clip: window.HeroAnim && window.HeroAnim.locoFor(heroLookClass(), "roll"),
          u: clamp(1 - p.dodgeTimer / 0.28, 0, 1) });
      }
    } else {
      p.vx = direction * (p.speed || 220) * (p.guard ? 0.55 : p.focus && p.focus.ult > 0 ? 1.12 : 1);
      if (direction) {
        p.dir = direction;
        p.runTime += dt * 10;
      }
    }
    const jump = keys[" "];
    if (jump && p.onGround && !p.jumpLatch && !p.move && p.dodgeTimer <= 0) {
      p.vy = -555;
      p.onGround = false;
      p.jumpLatch = true;
      playSound("jump");
    }
    if (!jump) p.jumpLatch = false;
    if (keys.j && !p.dead && game.mode === "dungeon") {
      if (p.move) bufferInput("attack");     // 连按 / 按住不丢输入，过半自动衔接下一段
      else if (p.dodgeTimer <= 0) basicAttack();
    }
    const wasOnGround = p.onGround;
    const fallSpeed = p.vy;
    moveBody(p, dt, currentPlatforms());
    if (p.onGround && !p.move && Math.abs(p.vx) > 30) {
      p.stepTimer = (p.stepTimer || 0) + dt;
      const interval = Math.abs(p.vx) > 160 ? 0.26 : 0.36;
      if (p.stepTimer >= interval) {
        p.stepTimer = 0;
        p.stepFlip = !p.stepFlip;
        const echo = game.mode === "dungeon";
        playSound(p.stepFlip ? (echo ? "stepD" : "step") : (echo ? "stepD2" : "step2"));
      }
    } else {
      p.stepTimer = 0;
    }
    if (!wasOnGround && p.onGround && fallSpeed > 160) playSound(game.mode === "dungeon" ? "landD" : "land");
    if (p.onGround) p.airAttacks = 0;
    const width = game.mode === "town" ? TOWN_WIDTH : game.mode === "interior" ? INTERIOR_WIDTH : ROOM_WIDTH;
    p.x = clamp(p.x, 0, width - p.w);
    if (p.y > (game.mode === "dungeon" ? ROOM_HEIGHT + 120 : H + 100)) hurtPlayer(999, p.x);
  }
  function currentPlatforms() {
    if (game.mode === "town") {
      return [{ x: 0, y: 450, w: TOWN_WIDTH, h: 90 }];
    }
    if (game.mode === "interior") {
      return [{ x: 0, y: 450, w: INTERIOR_WIDTH, h: 90 }];
    }
    return game.dungeon?.rooms[game.dungeon.room]?.platforms || [{ x: 0, y: ROOM_GROUND, w: ROOM_WIDTH, h: 80 }];
  }

  // 地形碰撞：高台 / 中层台地是实心的，侧面会挡人，只能走楼梯或从低侧上去。
  // 楼梯（带 dir 的 step）是单向坡道：顺着上升方向走近低端会自动抬脚，
  // 反向或从侧面走过则直接穿过 —— 这样楼梯不会把地面战场切成两半，也不会卡住角色。
  function moveBody(body, dt, platforms, gravity = true) {
    let stepped = false;
    if (gravity) body.vy += GRAVITY * dt;
    body.x += body.vx * dt;
    let stepTop = null;
    for (const platform of platforms) {
      if (!overlap(body, platform)) continue;
      const rise = body.y + body.h - platform.y;
      if (rise <= 0) continue;                     // 脚已在台面之上，不参与侧面碰撞
      const stairDir = platform.dir || 0;
      const canStep = body.vx !== 0 && platform.h <= 40 && rise <= STEP_UP &&
        (!stairDir || Math.sign(body.vx) === stairDir);
      if (canStep) {
        // 矮台阶 / 低台：顺着低的一侧走上去（同一帧跨两级时取更高的那级）
        if (stepTop === null || platform.y < stepTop) stepTop = platform.y;
        continue;
      }
      // 楼梯是单向坡道：反向或从侧面走时直接穿过，不能把地面战场切成两半
      if (platform.step) continue;
      // 已经走过去的实心台面不再横向推人，避免上 / 下平台时被身后的台面挤住
      if (body.vx > 0 && platform.x + platform.w <= body.x + 2) continue;
      if (body.vx < 0 && platform.x >= body.x + body.w - 2) continue;
      if (body.vx === 0) continue;                 // 垂直方向的碰撞交给下一步
      if (body.vx > 0) body.x = platform.x - body.w;
      else body.x = platform.x + platform.w;
      body.vx = 0;
    }
    if (stepTop !== null) {
      body.y = stepTop - body.h;
      if (body.vy > 0) body.vy = 0;
      stepped = true;
    }
    const prevFeet = body.y + body.h;
    body.y += body.vy * dt;
    body.onGround = false;
    for (const platform of platforms) {
      if (!overlap(body, platform)) continue;
      if (platform.step) {
        // 楼梯单向：只有从上方落下来才接住，从下面 / 侧面走过不会被顶住
        if (body.vy > 0 && prevFeet <= platform.y + 2) {
          body.y = platform.y - body.h;
          body.vy = 0;
          body.onGround = true;
        }
        continue;
      }
      if (body.vy > 0) {
        body.y = platform.y - body.h;
        body.vy = 0;
        body.onGround = true;
      } else if (body.vy < 0) {
        body.y = platform.y + platform.h;
        body.vy = 0;
      }
    }
    if (stepped && !body.onGround && body.vy >= 0) body.onGround = true;
  }

  function updateCamera() {
    const width = game.mode === "town" ? TOWN_WIDTH : game.mode === "interior" ? INTERIOR_WIDTH : ROOM_WIDTH;
    const height = game.mode === "dungeon" ? ROOM_HEIGHT : H;
    const target = centerX(game.player) - W * 0.45;
    game.cameraX += (clamp(target, 0, width - W) - game.cameraX) * 0.12;
    game.cameraX = Math.round(game.cameraX);
    // 纵向镜头：地牢里跟着角色上下走，城里 / 室内保持平面
    const targetY = centerY(game.player) - H * 0.55;
    game.cameraY = (game.cameraY || 0) + (clamp(targetY, 0, Math.max(0, height - H)) - (game.cameraY || 0)) * 0.12;
    game.cameraY = Math.round(game.cameraY / PX) * PX;
  }

  function nearestInteraction() {
    if (game.wedding) return null;
    if (game.mode === "town") {
      const spots = [
        { x: siteById("inn").spot, range: 95, text: "E  进入旅店", action: "enter", site: "inn" },
        { x: siteById("shop").spot, range: 115, text: "E  进入冒险者商店", action: "enter", site: "shop" },
        { x: siteById("forge").spot, range: 105, text: "E  进入铁匠铺", action: "enter", site: "forge" },
        { x: siteById("gate").spot, range: 125, text: `E  ${game.dungeon?.active ? "继续" : "进入"}地下城 · 难度 ${game.difficulty}${isNight() ? "（夜间掉落提升）" : ""}`, action: "gate" },
        ...NPC_DEFS.map(npc => ({ x: game.town.social.partnerId === npc.id ? game.town.social.partnerX : npc.x, range: 58, text: `E  与 ${npc.name} 交谈 · ♥${game.relations[npc.id]?.affinity || 0}`, action: "npc", npcId: npc.id })),
        ...townBuildingSpots()
      ];
      const px = centerX(game.player);
      let best = null;
      for (const spot of spots) {
        const distance = Math.abs(px - spot.x);
        if (distance < spot.range && (!best || distance < best.distance)) best = { ...spot, distance };
      }
      return best;
    }
    if (game.mode === "interior") {
      const interior = game.interior;
      const def = interior?.def;
      if (!def) return null;
      const px = centerX(game.player);
      let best = null;
      for (const spot of interiorSpots(def)) {
        const distance = Math.abs(px - spot.x);
        if (distance < (spot.range || 95) && (!best || distance < best.distance)) best = { ...spot, distance };
      }
      const doorDistance = Math.abs(px - INTERIOR_DOOR_X);
      if (doorDistance < 85 && (!best || doorDistance < best.distance)) return { text: "E  走出门，回到街上", action: "exitBuilding" };
      return best;
    }
    if (game.mode === "dungeon") {
      // 斜俯视地牢：门 / 宝箱 / 传送门的提示由新系统给出
      if (game.dungeon?.iso && window.MDIso) return window.MDIso.prompt();
      if (Math.abs(centerX(game.player) - 65) < 90) return { text: "E  使用传送阵返回城市", action: "return" };
      const room = currentRoom();
      if (room?.wild?.active && Math.abs(centerX(game.player) - room.wild.x) < 75) {
        const species = BEAST_SPECIES[room.wild.species];
        return { text: `E  挑战野生 ${species.name} · Lv.${room.wild.level}`, action: "wild" };
      }
      if (room?.cleared && Math.abs(centerX(game.player) - 1510) < 110) {
        return { text: game.dungeon.room === 3 ? "E  完成探险并凯旋回城" : "E  前往下一层", action: "next" };
      }
    }
    return null;
  }

  function interact() {
    const target = nearestInteraction();
    if (!target) return;
    if (target.action === "rest") restPlayer();
    if (target.action === "shop") togglePanel("shop", true);
    if (target.action === "forge") togglePanel("forge", true);
    if (target.action === "gate") enterDungeon();
    if (target.action === "enter") enterBuilding(target.site);
    if (target.action === "exitBuilding") exitBuilding();
    if (target.action === "interiorAction") runInteriorAction(target.sub || "main");
    if (target.action === "career") togglePanel("career", true);
    if (target.action === "site") interactSite(target.site);
    if (target.action === "return") returnTown(false);
    if (target.action === "next") nextRoom();
    if (target.action === "wild") startBeastBattle();
    if (target.action === "npc") {
      game.selectedNpc = target.npcId;
      const npc = NPC_DEFS.find(entry => entry.id === target.npcId);
      refreshNpcChat(npc, "greet");
      togglePanel("npc", true);
      openNpcDialogue(npc);
    }
  }

  function togglePanel(tab, forceOpen = false) {
    if (game.activeTab === tab && game.panelOpen && !forceOpen) {
      game.panelOpen = false;
      playSound("close");
    } else {
      game.activeTab = tab;
      game.panelOpen = true;
      playSound("tab");
    }
    panelDirty = true;
  }

  function restPlayer() {
    game.player.hp = game.player.maxHp;
    game.player.mp = game.player.maxMp;
    healBeasts();
    addMessage("在温暖的壁炉旁休息片刻，你与伙伴的状态都已恢复。", "good");
    burst(game.player.x + 14, game.player.y, "#8ef0bd", 12);
    playSound("heal");
    panelDirty = true;
  }

  function enterDungeon() {
    unlockAudio();
    // 新地牢：45° 斜俯视房间制，交给 iso-dungeon.js 接管（旧横版地牢保留为回退）
    if (window.MDIso) { window.MDIso.enter(); panelDirty = true; return; }
    if (!game.dungeon?.active) {
      game.dungeon = createDungeon();
      game.stats.runs++;
      addMessage(`地下城第 ${game.difficulty} 轮开启，小心里面的怪物！`, "info");
      if (isNight()) addMessage("夜色加成：今晚的战利品品质更高。", "good");
    }
    game.mode = "dungeon";
    game.savedInDungeon = true;
    restoreDungeonRuntime();
    loadRoom(game.dungeon.room || 0, true);
    game.dungeon.tutorialAt = game.time;
    game.panelOpen = false;
    panelDirty = true;
    playSound("portal");
  }

  // 简易可复现随机：同一轮种子生成同一套关卡（布局 / 主题 / 阵容）
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 每个区域的怪物阵容池：不同区域出不同怪，每轮再从池中随机抽取组合
  const ROOM_POOLS = [
    [["slime", "bat"], ["slime", "goblin"], ["goblin", "bat"], ["slime", "ghost"]],
    [["skeleton", "bat"], ["ghost", "skeleton"], ["imp", "bat"], ["goblin", "skeleton"]],
    [["mage", "skeleton"], ["golem", "mage"], ["ghost", "mage"], ["imp", "golem"]]
  ];

  function createDungeon() {
    // 关卡轮换：每轮地下城由种子随机决定布局、主题、怪物阵容与镇守 Boss
    const seed = Math.floor(Math.random() * 1e9);
    const rng = mulberry32(seed);
    const pool = dungeonLayouts();
    const order = pool.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const boss = bossForRound();
    const rooms = [];
    for (let i = 0; i < 3; i++) {
      const platforms = pool[order[i]];
      const comp = ROOM_POOLS[i][Math.floor(rng() * ROOM_POOLS[i].length)];
      const count = 4 + Math.floor(rng() * 2) + (game.difficulty >= 3 ? 1 : 0);
      // 怪物只刷在石阶右侧的空地，避免出生就卡在第一级台阶里
      const firstStep = platforms.find(p => p.step);
      const spawnStart = Math.max(420, (firstStep ? firstStep.x : 0) + 140);
      const spawnSpan = 1450 - spawnStart;
      const specs = [];
      for (let k = 0; k < count; k++) {
        const type = comp[Math.floor(rng() * comp.length)];
        specs.push({
          type,
          x: spawnStart + (k + 0.5) * (spawnSpan / count) + rand(-25, 25),
          y: (type === "bat" || type === "ghost" || type === "imp") ? rand(560, 700) : ROOM_GROUND - 60,
          z: rand(-DEPTH, DEPTH) * 0.8
        });
      }
      // 高层台地驻守一个远程怪：玩家必须走石阶上去才能解决它，让高低差真正参与战斗
      const perch = platforms.find(p => p.perch);
      if (perch) {
        const type = i === 0 ? "imp" : "mage";
        specs.push({
          type, x: perch.x + perch.w - 56, y: perch.y - ENEMY_CONFIGS[type].h, z: 0,
          perch: { x: perch.x + 8, x2: perch.x + perch.w - 8, y: perch.y }
        });
      }
      rooms.push({
        platforms,
        theme: Math.floor(rng() * DUNGEON_THEMES.length),
        specs, enemies: [], drops: [], started: false, cleared: false, announced: false,
        wild: Math.random() < 0.38 ? createWild(i) : null
      });
    }
    if (!rooms.some(room => room.wild)) {
      const index = randi(0, 2);
      rooms[index].wild = createWild(index);
    }
    const bossSpecs = [{ type: "boss", x: 1110, y: ROOM_GROUND - 130, z: 0, bossId: boss.id }];
    if (game.difficulty >= 3) {
      bossSpecs.push({ type: "imp", x: 860, y: ROOM_GROUND - 320, z: -DEPTH * 0.7 });
      bossSpecs.push({ type: "ghost", x: 1360, y: ROOM_GROUND - 320, z: DEPTH * 0.7 });
    }
    rooms.push({
      platforms: pool[order[3]],
      theme: Math.floor(rng() * DUNGEON_THEMES.length),
      specs: bossSpecs, enemies: [], drops: [], started: false, cleared: false, announced: false
    });
    return { active: true, room: 0, seed, rooms };
  }

  // 楼梯：从 fromY 一层层升到 toY。dir=1 向右上升 / dir=-1 向左上升。
  // 每级台阶记录 dir，碰撞时只有沿上升方向走近低端才允许自动抬脚。
  function stairFlight(x, fromY, toY, dir = 1, stepW = 26, stepH = 20) {
    const steps = Math.max(1, Math.round((fromY - toY) / stepH));
    const list = [];
    for (let i = 0; i < steps; i++) {
      list.push({ x: dir > 0 ? x + i * stepW : x - (i + 1) * stepW, y: fromY - (i + 1) * stepH, w: stepW, h: stepH, step: true, dir });
    }
    return list;
  }

  // 八张纵向大厅共用一套「可验证连通」的骨架：
  //   地面 → 贴左墙的石阶 A → 中层台地 P1 → 石阶 B → 高层台地 P2（补给点 + 远程怪栖位）
  // 石阶全部朝右上升，玩家从左边一路走上去；台面侧面是实心的，所以楼梯贴边架设，
  // 不会把地面战场切成两半。可选的跳台离 P2 只有 60px 高 / 66px 远，正常跳跃即可到达。
  function dungeonLayouts() {
    const hall = ({ base = 120, p1W = 520, p1Y = 780, p2W = 360, p2Y = 640, jump = true }) => {
      const flightA = stairFlight(base, ROOM_GROUND, p1Y, 1);
      const topA = flightA[flightA.length - 1];
      const p1X = topA.x + topA.w;
      const p1 = { x: p1X, y: p1Y, w: p1W, h: 22 };
      const flightB = stairFlight(p1X + 40, p1Y, p2Y, 1);
      const topB = flightB[flightB.length - 1];
      const p2 = { x: topB.x + topB.w, y: p2Y, w: p2W, h: 22, loot: true, perch: true };
      const list = [{ x: 0, y: ROOM_GROUND, w: ROOM_WIDTH, h: 80 }, ...flightA, p1, ...flightB, p2];
      if (jump) {
        list.push({ x: p2.x + p2W + 66, y: p2Y - 60, w: 150, h: 20, bonus: true });
      } else {
        list.push({ x: p1X + p1W - 150, y: p1Y - 70, w: 130, h: 20, bonus: true });
      }
      return list;
    };
    return [
      hall({ base: 120, p1W: 520, p1Y: 780, p2W: 360, p2Y: 640, jump: true }),
      hall({ base: 320, p1W: 440, p1Y: 800, p2W: 420, p2Y: 660, jump: true }),
      hall({ base: 180, p1W: 580, p1Y: 760, p2W: 340, p2Y: 620, jump: true }),
      hall({ base: 420, p1W: 400, p1Y: 800, p2W: 400, p2Y: 640, jump: true }),
      hall({ base: 150, p1W: 560, p1Y: 780, p2W: 400, p2Y: 640, jump: false }),
      hall({ base: 260, p1W: 480, p1Y: 760, p2W: 380, p2Y: 620, jump: true }),
      hall({ base: 360, p1W: 520, p1Y: 800, p2W: 320, p2Y: 660, jump: true }),
      hall({ base: 200, p1W: 500, p1Y: 780, p2W: 440, p2Y: 640, jump: true })
    ];
  }

  // 旧存档 / 战斗中途恢复：给 Boss 怪补齐图鉴信息（专属武器与技能按轮换表）
  function patchBossMeta(room) {
    const specBossId = room?.specs?.find(spec => spec.type === "boss")?.bossId;
    for (const enemy of room?.enemies || []) {
      if (enemy.type !== "boss" || enemy.bossId) continue;
      const boss = BOSSES.find(b => b.id === specBossId) || bossForRound();
      enemy.bossId = boss.id;
      enemy.bossName = boss.name;
      enemy.attackPool = boss.attacks.slice();
    }
  }

  function restoreDungeonRuntime() {
    if (!game.dungeon) return;
    const room = currentRoom();
    game.enemies = room?.enemies || [];
    game.enemies.forEach(normalizeEnemyArmor);
    patchBossMeta(room);
    game.drops = room?.drops || [];
    game.projectiles = [];
    game.rocks = [];
    game.enemyShots = [];
  }

  function currentRoom() {
    return game.dungeon?.rooms[game.dungeon.room] || null;
  }

  function loadRoom(index, preservingPosition = false) {
    game.dungeon.room = index;
    const room = currentRoom();
    if (!room.started) {
      room.enemies = room.specs.map(spec => createEnemy(spec.type, spec.x, spec.y, spec.z || 0, spec));
      room.started = true;
      room.drops = [];
      room.combat = { startTime: game.time, hits: 0, maxCombo: 0, perfects: 0 };
      seedRoomLoot(room);
    }
    game.enemies = room.enemies;
    game.enemies.forEach(normalizeEnemyArmor);
    patchBossMeta(room);
    game.drops = room.drops;
    game.projectiles = [];
    game.rocks = [];
    game.enemyShots = [];
    if (!preservingPosition || game.player.x > ROOM_WIDTH - 100) {
      game.player.x = 75;
      game.player.y = ROOM_GROUND - 90;
    }
    game.player.z = 0;
    game.player.vx = 0;
    game.player.vy = 0;
    game.cameraX = 0;
    game.cameraY = clamp(centerY(game.player) - H * 0.55, 0, ROOM_HEIGHT - H);
    const bossInfo = BOSSES.find(b => b.id === (room.specs.find(spec => spec.type === "boss")?.bossId || game.dungeon?.bossId)) || BOSSES[0];
    addMessage(index === 3 ? `⚠ Boss 房：${bossInfo.name}——${bossInfo.title}苏醒了！` : `进入地下城 ${index + 1} 号区域 · ${DUNGEON_THEMES[(room.theme ?? 0) % DUNGEON_THEMES.length].name}，清除怪物开启东侧大门。`, index === 3 ? "bad" : "info");
    if (!room.perchHinted && room.specs?.some(spec => spec.perch)) {
      room.perchHinted = true;
      addMessage("高台上的远程怪物正在俯射——沿石阶爬上去，才能解决它。", "info");
    }
    window.Story?.on?.("room", { index, night: isNight() });   // 剧情钩子：地牢分层台词 / 终章触发
  }

  function nextRoom() {
    const room = currentRoom();
    if (!room?.cleared) return;
    if (game.dungeon.room < 3) {
      loadRoom(game.dungeon.room + 1);
      playSound("portal");
    } else {
      game.bestClear = Math.max(game.bestClear, game.difficulty);
      game.difficulty++;
      game.dungeon.active = false;
      returnTown(true);
    }
  }

  function returnTown(completed) {
    game.mode = "town";
    game.savedInDungeon = false;
    game.player.x = 1660;
    game.player.y = 390;
    game.player.z = 0;
    game.player.vx = 0;
    game.player.vy = 0;
    game.cameraX = clamp(game.player.x - W / 2, 0, TOWN_WIDTH - W);
    game.enemies = [];
    game.drops = [];
    game.projectiles = [];
    game.rocks = [];
    game.enemyShots = [];
    game.panelOpen = true;
    game.activeTab = completed ? "shop" : "inventory";
    if (completed) {
      addMessage(`凯旋！第 ${game.bestClear} 轮地下城已征服，下一轮敌人会更强。`, "good");
      const clearBonus = 300 + game.bestClear * 60;
      gainHeroXp(120);
      game.gold += clearBonus;
      addMessage(`冒险公会发放了 ${clearBonus} 金币通关奖励，经验 +120。`, "gold");
    } else addMessage("返回星落镇。已探索的房间会保留，可以继续挑战。", "info");
    if (advanceUnlocked()) addMessage(`你已达到可转职等级（${advanceOptions().map(o => o.name).join(" / ")}），按 V 或前往冒险者公会转职。`, "rare");
    window.Story?.on?.("returnTown", { completed });   // 剧情钩子：终章结局
    panelDirty = true;
    saveGame();
    playSound("portal");
  }

  // 上层探索区放一点固定补给：只认布局里标记为 loot 的高层台地（保证爬得上去）
  function seedRoomLoot(room) {
    const ledge = room.platforms.find(p => p.loot);
    if (!ledge) return;
    const x = ledge.x + ledge.w * 0.3;
    room.drops.push({ id: uid++, kind: "gold", amount: randi(40, 80) + game.difficulty * 12, x, y: ledge.y - 26, w: 16, h: 16, vx: 0, vy: 0, active: true });
    room.drops.push({ id: uid++, kind: Math.random() < 0.6 ? "heal" : "mana", x: x + 30, y: ledge.y - 26, w: 16, h: 18, vx: 0, vy: 0, active: true });
  }

  const ENEMY_CONFIGS = {
    slime: { w: 36, h: 28, hp: 35, damage: 8, speed: 55, armor: 0 },
    bat: { w: 38, h: 26, hp: 25, damage: 10, speed: 75, armor: 0 },
    skeleton: { w: 32, h: 46, hp: 60, damage: 14, speed: 48, armor: 20, armorType: "plate" },
    goblin: { w: 34, h: 40, hp: 46, damage: 12, speed: 88, armor: 0 },
    ghost: { w: 32, h: 40, hp: 30, damage: 12, speed: 58, armor: 0 },
    imp: { w: 30, h: 30, hp: 28, damage: 11, speed: 70, armor: 0 },
    mage: { w: 30, h: 46, hp: 44, damage: 14, speed: 36, armor: 0 },
    golem: { w: 44, h: 54, hp: 115, damage: 19, speed: 26, armor: 40, armorType: "stone" },
    boss: { w: 88, h: 94, hp: 450, damage: 20, speed: 45, armor: 60, armorType: "stone" }
  };

  function enemyArmorBase(type, scale = 1) {
    const c = ENEMY_CONFIGS[type];
    return c && c.armor ? Math.round(c.armor * scale) : 0;
  }

  function createEnemy(type, x, y, z = 0, spec = null) {
    const scale = 1 + (game.difficulty - 1) * 0.15 + (game.dungeon?.room || 0) * 0.06;
    let c = ENEMY_CONFIGS[type];
    if (type === "boss") {
      // Boss 按本轮轮换表取数值（大小 / 血量 / 攻击 / 行为池）
      const boss = BOSSES.find(b => b.id === spec?.bossId) || bossForRound();
      c = { w: boss.w, h: boss.h, hp: boss.hp, damage: boss.damage, speed: boss.speed, armor: 60, armorType: "stone" };
    }
    const armor = enemyArmorBase(type, scale);
    const enemy = {
      id: uid++, type, x, y, w: c.w, h: c.h, vx: 0, vy: 0, z: clamp(z, -DEPTH, DEPTH), homeZ: clamp(z, -DEPTH, DEPTH),
      hp: Math.round(c.hp * scale), maxHp: Math.round(c.hp * scale),
      armor, armorMax: armor, armorType: c.armorType || "", armorBroken: false,
      damage: Math.round(c.damage * (1 + (game.difficulty - 1) * 0.12)),
      speed: c.speed, dir: -1, active: true, onGround: false,
      baseY: y, phase: rand(0, Math.PI * 2), hopCd: rand(0.2, 1),
      hurt: 0, attackCd: rand(1, 2), telegraph: 0, attackType: "", chargeTimer: 0
    };
    if (type === "boss") {
      const boss = BOSSES.find(b => b.id === spec?.bossId) || bossForRound();
      enemy.bossId = boss.id;
      enemy.bossName = boss.name;
      enemy.attackPool = boss.attacks.slice();
    }
    if (type === "imp" || type === "mage") {
      enemy.ranged = true;
      enemy.shootCd = rand(1.4, 2.6);
      enemy.shootEvery = type === "imp" ? 3.1 : 2.7;
    }
    if (spec?.perch) enemy.perch = spec.perch;   // 高台栖位：不落地，只在台面范围内走动
    if (type === "ghost") enemy.phantom = true;
    return enemy;
  }

  // 兼容旧存档：老房间的怪物没有护甲字段，按当前怪物类型补齐。
  function normalizeEnemyArmor(enemy) {
    if (!enemy) return enemy;
    if (enemy.armorMax === undefined) {
      const c = ENEMY_CONFIGS[enemy.type] || {};
      const base = enemyArmorBase(enemy.type, 1 + (game.difficulty - 1) * 0.15 + (game.dungeon?.room || 0) * 0.06);
      enemy.armorMax = base;
      enemy.armor = enemy.armor === undefined ? base : clamp(Number(enemy.armor) || 0, 0, base);
      enemy.armorType = c.armorType || "";
    }
    if (enemy.armorBroken === undefined) enemy.armorBroken = (enemy.armorMax || 0) > 0 && (enemy.armor || 0) <= 0;
    return enemy;
  }

  function updateDungeon(dt) {
    const p = game.player;
    for (const enemy of game.enemies) {
      if (!enemy.active) continue;
      enemy.hurt = Math.max(0, enemy.hurt - dt);
      if (enemy.hitT > 0) enemy.hitT = Math.max(0, enemy.hitT - dt);
      enemy.phase += dt;
      // 状态：冰冻 / 硬直 / 燃烧
      if (enemy.frozen > 0) enemy.frozen -= dt;
      if (enemy.stun > 0) enemy.stun -= dt;
      if (enemy.burn > 0) tickBurn(enemy, dt);
      if (!enemy.active) continue;
      if (enemy.perch) updatePerch(enemy, dt);
      else if (enemy.type === "bat" || enemy.type === "ghost" || enemy.type === "imp") updateBat(enemy, dt);
      else if (enemy.type === "boss") updateBoss(enemy, dt);
      else if (enemy.type === "mage") updateCaster(enemy, dt);
      else updateWalker(enemy, dt);
      enemy.z = clamp(enemy.z || 0, -DEPTH, DEPTH);
      if (enemy.active && overlap(p, enemy) && Math.abs((p.z || 0) - (enemy.z || 0)) <= DEPTH_REACH * 0.7) hurtPlayer(enemy.damage, centerX(enemy));
    }
    updateProjectiles(dt);
    updateRocks(dt);
    updateEnemyShots(dt);
    updateDrops(dt);
    const room = currentRoom();
    if (room && !room.cleared && room.started && room.enemies.every(enemy => !enemy.active)) {
      room.cleared = true;
      earnPopularity(game.dungeon.room === 3 ? 10 : 3);
      if (game.dungeon.room === 3) {
        const bossInfo = BOSSES.find(b => b.id === (room.specs.find(spec => spec.type === "boss")?.bossId || game.dungeon?.bossId)) || BOSSES[0];
        addMessage(`${bossInfo.name}已被击败！拾取战利品与专属武器后，从东侧传送门回城。`, "good");
        game.stats.bossKills++;
        game.gold += 450;
        gainHeroXp(200);
        addFloater(game.player.x, game.player.y - 30, "+450 金币", "#ffd75a", 18);
        addMessage("Boss 清理奖励：450 金币、经验 +200！", "gold");
      } else {
        // 每清空一个区域都给一份固定奖励，让推进节奏更爽快
        const clearGold = 100 + game.dungeon.room * 30;
        game.gold += clearGold;
        gainHeroXp(60);
        addFloater(game.player.x, game.player.y - 30, `+${clearGold} 金币`, "#ffd75a", 17);
        addMessage(`区域已清理，东侧大门开启！清理奖励：${clearGold} 金币、经验 +60。`, "gold");
      }
      // 区域战斗评级：受击少、连击高、完美闪避多、清得快 → 评级越高，额外奖励越多
      const combat = room.combat || { startTime: game.time, hits: 0, maxCombo: 0, perfects: 0 };
      const secs = Math.max(1, game.time - (combat.startTime || game.time));
      const score = 100 + Math.min(40, (combat.maxCombo || 0) * 0.6) + (combat.perfects || 0) * 10 - (combat.hits || 0) * 14 - Math.max(0, secs - 90) * 0.2;
      const rank = score >= 95 ? "S" : score >= 75 ? "A" : score >= 55 ? "B" : score >= 35 ? "C" : "D";
      const rankGold = { S: 140 + game.dungeon.room * 40, A: 90 + game.dungeon.room * 30, B: 55 + game.dungeon.room * 20, C: 25, D: 0 }[rank];
      const rankPop = { S: 4, A: 3, B: 2, C: 1, D: 0 }[rank];
      if (rankGold) game.gold += rankGold;
      if (rankPop) earnPopularity(rankPop);
      if (rank === "S") {
        room.drops.push({ id: uid++, kind: "item", item: rollItem(12, false, 1), x: 1490, y: 330, w: 20, h: 20, vx: 0, vy: 0, active: true });
      }
      addFloater(game.player.x, game.player.y - 40, `评级 ${rank}`, rank === "S" ? "#ffd75a" : "#8ef0bd", 20);
      addMessage(`战斗评级 ${rank}！额外奖励 ${rankGold} 金币、人气 +${rankPop}${rank === "S" ? "，并掉落一件稀有战利品" : ""}。`, rank === "S" ? "rare" : "good");
      questProgress("sweep");
      playSound("clear");
      burst(1490, 390, "#8ef0bd", 24);
      panelDirty = true;
    }
  }

  // 纵深 AI（v2：让纵深真正可玩）：
  // 敌人不再瞬间吸到玩家同一层。进入仇恨(x 范围)后才缓慢靠层；蓄力 / 硬直中冻结追层，
  // 给玩家「看到前摇 → 换层闪避」的窗口；脱战则慢慢回到自己的出生层，保留房间的层次结构。
  function alignDepthToPlayer(enemy, dt, speed, aggroRange = 460, freeze = false) {
    if (freeze || enemy.frozen > 0 || enemy.stun > 0) return;
    const p = game.player;
    const cur = enemy.z || 0;
    if (Math.abs(centerX(p) - centerX(enemy)) < aggroRange) {
      const delta = (p.z || 0) - cur;
      if (Math.abs(delta) > 2) enemy.z = clamp(cur + Math.sign(delta) * Math.min(Math.abs(delta), speed * dt), -DEPTH, DEPTH);
    } else if (enemy.homeZ !== undefined) {
      const hd = enemy.homeZ - cur;
      if (Math.abs(hd) > 2) enemy.z = clamp(cur + Math.sign(hd) * Math.min(Math.abs(hd), 16 * dt), -DEPTH, DEPTH);
    }
  }

  function updateWalker(enemy, dt) {
    const p = game.player;
    const distance = centerX(p) - centerX(enemy);
    enemy.dir = distance >= 0 ? 1 : -1;
    // 纵深：缓慢靠层；蓄力中冻结追层，给玩家「看到前摇 → 换层闪避」的窗口
    alignDepthToPlayer(enemy, dt, enemy.type === "slime" ? 16 : enemy.type === "golem" ? 18 : 24, 460, enemy.telegraph > 0);
    const depthDelta = (p.z || 0) - (enemy.z || 0);
    if (enemy.frozen > 0 || enemy.stun > 0) {
      enemy.vx = 0;
    } else if (enemy.type === "slime") {
      enemy.hopCd -= dt;
      if (enemy.onGround && enemy.hopCd <= 0 && Math.abs(distance) < 520) {
        enemy.vy = -rand(270, 370);
        enemy.vx = enemy.dir * enemy.speed * 1.8;
        enemy.hopCd = rand(0.8, 1.35);
      }
      if (enemy.onGround) enemy.vx *= 0.8;
    } else if (enemy.type === "golem") {
      // 石卫兵：重甲慢速，贴身震地拍击（范围伤害，跳起或后撤可躲）
      if (enemy.telegraph > 0) {
        enemy.telegraph -= dt;
        enemy.vx = 0;
        if (enemy.telegraph <= 0) {
          const slam = { x: enemy.x - 22, y: enemy.y + 6, w: enemy.w + 44, h: enemy.h + 14 };
          fxAt("shock", centerX(enemy), enemy.y + enemy.h - 4, { r: 42, c: "#d8b06a" });
          fxAt("crack", centerX(enemy), enemy.y + enemy.h - 6);
          shake(7);
          playSound("boss");
          if (overlap(slam, p) && Math.abs((p.z || 0) - (enemy.z || 0)) <= DEPTH_REACH) hurtPlayer(enemy.damage, centerX(enemy));
        }
      } else {
        enemy.vx = Math.abs(distance) < 520 && Math.abs(distance) > 44 ? enemy.dir * enemy.speed : 0;
        if (Math.abs(distance) < 92 && Math.abs(depthDelta) <= DEPTH_REACH * 0.8 && enemy.attackCd <= 0) {
          enemy.attackCd = 2.3;
          enemy.telegraph = 0.55;
          addFloater(centerX(enemy) - 12, enemy.y - 20, "震地！", "#ffb347", 16);
        }
        enemy.attackCd -= dt;
      }
    } else {
      // 骷髅兵 / 哥布林：贴身后蓄力前摇（可被完美闪避），随后挥刀
      if (enemy.telegraph > 0) {
        enemy.telegraph -= dt;
        enemy.vx = 0;
        if (enemy.telegraph <= 0) {
          const strike = { x: enemy.dir > 0 ? enemy.x + enemy.w : enemy.x - 44, y: enemy.y, w: 44, h: enemy.h };
          fxAt("arc", centerX(enemy) + enemy.dir * 22, centerY(enemy) - 6, { r: 14, a0: -80, a1: 80, c: "#ffd9a0", dir: enemy.dir });
          playSound("swing");
          if (overlap(strike, p) && Math.abs((p.z || 0) - (enemy.z || 0)) <= DEPTH_REACH) hurtPlayer(enemy.damage, centerX(enemy));
        }
      } else {
        enemy.vx = Math.abs(distance) < 500 && Math.abs(distance) > 36 ? enemy.dir * enemy.speed : 0;
        if (Math.abs(distance) < 58 && Math.abs(depthDelta) <= DEPTH_REACH * 0.6 && enemy.attackCd <= 0) {
          enemy.attackCd = 1.4;
          enemy.telegraph = 0.38;
          addFloater(centerX(enemy) - 6, enemy.y - 20, "!", "#ff5a4a", 18);
        }
        enemy.attackCd -= dt;
      }
    }
    const fallV = enemy.vy;
    moveBody(enemy, dt, currentPlatforms());
    enemyLanding(enemy, fallV);
    enemyBounds(enemy);
  }

  function updateBat(enemy, dt) {
    const p = game.player;
    // 被击飞 / 冰冻 / 硬直时改为受物理摆布
    if (enemy.launched || enemy.frozen > 0 || enemy.stun > 0) {
      if (enemy.frozen > 0 || enemy.stun > 0) enemy.vx *= 0.9;
      const fallV = enemy.vy;
      moveBody(enemy, dt, currentPlatforms());
      enemyLanding(enemy, fallV);
      enemyBounds(enemy);
      if (!enemy.launched) {
        enemy.y = clamp(enemy.y, 100, ROOM_GROUND - 120);
        enemy.baseY = enemy.y;
      }
      return;
    }
    const dx = centerX(p) - centerX(enemy);
    const dy = centerY(p) - centerY(enemy);
    enemy.dir = dx >= 0 ? 1 : -1;
    alignDepthToPlayer(enemy, dt, 20, 500, false);
    const depthDelta = (p.z || 0) - (enemy.z || 0);
    if (Math.abs(dx) < 500) {
      enemy.vx = clamp(dx * 1.2, -enemy.speed * 1.6, enemy.speed * 1.6);
      enemy.x += enemy.vx * dt;
      enemy.y += clamp(dy * 0.65, -65, 65) * dt;
    } else {
      enemy.x += Math.sin(enemy.phase) * 25 * dt;
      enemy.y = enemy.baseY + Math.sin(enemy.phase * 2) * 35;
    }
    enemy.y = clamp(enemy.y, 100, ROOM_GROUND - 120);
    // 小恶魔：悬停吐火弹
    if (enemy.ranged) {
      enemy.shootCd -= dt;
      if (enemy.shootCd <= 0 && Math.abs(dx) < 480 && Math.abs(depthDelta) <= DEPTH_REACH * 1.6) {
        enemy.shootCd = enemy.shootEvery || 3.1;
        spawnEnemyShot(enemy, { speed: 265 });
        fxAt("flash", centerX(enemy), centerY(enemy), { r: 7, c: "#ff9a4a" });
      }
    }
  }

  // 咒术师：地面远程怪，与目标保持施法距离，蓄力后射出魔弹
  function updateCaster(enemy, dt) {
    const p = game.player;
    const distance = centerX(p) - centerX(enemy);
    enemy.dir = distance >= 0 ? 1 : -1;
    alignDepthToPlayer(enemy, dt, 10, 520, enemy.telegraph > 0);
    const depthDelta = (p.z || 0) - (enemy.z || 0);
    enemy.attackCd -= dt;
    if (enemy.telegraph > 0) {
      enemy.telegraph -= dt;
      enemy.vx = 0;
      if (enemy.telegraph <= 0) spawnEnemyShot(enemy, { speed: 300 });
    } else {
      const abs = Math.abs(distance);
      enemy.vx = abs > 330 ? enemy.dir * enemy.speed : abs < 210 ? -enemy.dir * enemy.speed * 0.8 : 0;
      if (enemy.attackCd <= 0 && abs < 520 && Math.abs(depthDelta) <= DEPTH_REACH * 1.6) {
        enemy.attackCd = enemy.shootEvery || 2.7;
        enemy.telegraph = 0.42;
      }
    }
    const fallV = enemy.vy;
    moveBody(enemy, dt, currentPlatforms());
    enemyLanding(enemy, fallV);
    enemyBounds(enemy);
  }

  // 高台远程怪：钉在台面上走位与施法，不会掉下去；玩家只能爬石阶上来处理它
  function updatePerch(enemy, dt) {
    const p = game.player;
    const perch = enemy.perch;
    enemy.y = perch.y - enemy.h;
    enemy.vy = 0;
    enemy.onGround = true;
    const distance = centerX(p) - centerX(enemy);
    enemy.dir = distance >= 0 ? 1 : -1;
    const depthDelta = (p.z || 0) - (enemy.z || 0);
    if (Math.abs(depthDelta) > 2) enemy.z = clamp((enemy.z || 0) + Math.sign(depthDelta) * Math.min(Math.abs(depthDelta), 70 * dt), -DEPTH, DEPTH);
    enemy.x = clamp(enemy.x + Math.sign(distance) * Math.min(Math.abs(distance), enemy.speed * 0.7 * dt), perch.x, Math.max(perch.x, perch.x2 - enemy.w));
    enemy.attackCd -= dt;
    if (enemy.telegraph > 0) {
      enemy.telegraph -= dt;
      if (enemy.telegraph <= 0) spawnEnemyShot(enemy, { speed: 300 });
    } else if (enemy.attackCd <= 0 && Math.abs(distance) < 620 && Math.abs(depthDelta) <= DEPTH_REACH * 1.8) {
      enemy.attackCd = enemy.shootEvery || 2.7;
      enemy.telegraph = 0.42;
    }
  }

  // 敌方弹体：伤害玩家，可用走位 / 纵深错层躲避
  function spawnEnemyShot(enemy, o = {}) {
    const p = game.player;
    const dx = centerX(p) - centerX(enemy);
    const dy = centerY(p) - centerY(enemy);
    const dist = Math.max(1, Math.hypot(dx, dy));
    const speed = o.speed || 240;
    game.enemyShots.push({
      id: uid++, x: centerX(enemy) - 5, y: centerY(enemy) - 5, w: 10, h: 10,
      vx: dx / dist * speed, vy: dy / dist * speed,
      dmg: Math.max(4, enemy.damage), life: 2.4, active: true,
      kind: enemy.type === "imp" ? "impfire" : "bolt", z: enemy.z || 0, t: 0
    });
    playSound("swing");
  }

  function updateEnemyShots(dt) {
    const p = game.player;
    for (const shot of game.enemyShots) {
      if (!shot.active) continue;
      shot.t += dt;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      shot.life -= dt;
      if (shot.life <= 0 || shot.x < -40 || shot.x > ROOM_WIDTH + 40 || shot.y < -80 || shot.y > ROOM_HEIGHT + 40) { shot.active = false; continue; }
      if (overlap(shot, p) && Math.abs((p.z || 0) - (shot.z || 0)) <= DEPTH_REACH) {
        hurtPlayer(shot.dmg, shot.x + 5);
        shot.active = false;
        burst(shot.x + 5, shot.y + 5, shot.kind === "impfire" ? "#ff9a4a" : "#b48cff", 8);
      }
    }
    game.enemyShots = game.enemyShots.filter(shot => shot.active);
  }

  function updateBoss(enemy, dt) {
    const p = game.player;
    const dx = centerX(p) - centerX(enemy);
    enemy.dir = dx >= 0 ? 1 : -1;
    alignDepthToPlayer(enemy, dt, 32, 760, enemy.telegraph > 0 || enemy.chargeTimer > 0);
    const depthDelta = (p.z || 0) - (enemy.z || 0);
    const enraged = enemy.hp < enemy.maxHp / 2;
    enemy.attackCd -= dt;
    if (enemy.chargeTimer > 0) {
      enemy.chargeTimer -= dt;
      enemy.vx = enemy.dir * (enraged ? 350 : 290);
    } else if (enemy.telegraph > 0) {
      enemy.telegraph -= dt;
      enemy.vx = 0;
      if (enemy.telegraph <= 0) executeBossAttack(enemy);
    } else {
      enemy.vx = Math.abs(dx) > 150 ? enemy.dir * enemy.speed : 0;
      if (enemy.attackCd <= 0 && Math.abs(dx) < 700) {
        const pool = enemy.attackPool || ["charge", "rocks"];
        enemy.attackType = pool[Math.floor(Math.random() * pool.length)];
        enemy.telegraph = enraged ? 0.42 : 0.7;
        enemy.attackCd = enraged ? 1.55 : 2.5;
        const hints = { charge: "蓄力冲锋！", rocks: "落石来袭！", bolts: "魔弹齐射！", shards: "晶刺风暴！", blink: "影袭将至！" };
        addFloater(centerX(enemy) - 20, enemy.y - 20, hints[enemy.attackType] || "攻击来袭！", "#ffcf5a", 18);
      }
    }
    moveBody(enemy, dt, currentPlatforms());
    enemy.x = clamp(enemy.x, 150, ROOM_WIDTH - enemy.w - 30);
  }

  function executeBossAttack(enemy) {
    if (enemy.attackType === "charge") {
      enemy.chargeTimer = 0.62;
      playSound("boss");
    } else if (enemy.attackType === "bolts") {
      // 寒渊巫妖：三连魔弹朝目标扇形射出
      const dx = centerX(game.player) - centerX(enemy);
      const dy = centerY(game.player) - centerY(enemy);
      const dist = Math.max(1, Math.hypot(dx, dy));
      const speed = 265;
      const base = Math.atan2(dy, dx);
      for (let i = -1; i <= 1; i++) {
        const a = base + i * 0.24;
        game.enemyShots.push({
          id: uid++, x: centerX(enemy) - 6, y: centerY(enemy) - 6, w: 12, h: 12,
          vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
          dmg: Math.round(enemy.damage * 0.8), life: 2.6, active: true,
          kind: "bolt", z: enemy.z || 0, t: 0
        });
      }
      fxAt("flash", centerX(enemy), centerY(enemy), { r: 10, c: "#7fdcff" });
      playSound("boss");
    } else if (enemy.attackType === "blink") {
      // 幽暗领主：暗影闪现到目标身侧，挥出暗影斩
      burst(centerX(enemy), centerY(enemy), "#b48cff", 14);
      const side = game.player.x > 480 ? -1 : 1;
      enemy.x = clamp(game.player.x + side * 92, 150, ROOM_WIDTH - enemy.w - 30);
      enemy.dir = centerX(game.player) >= centerX(enemy) ? 1 : -1;
      fxAt("arc", centerX(enemy) + enemy.dir * 22, centerY(enemy), { r: 20, a0: -75, a1: 75, c: "#b48cff", dir: enemy.dir });
      const slash = { x: enemy.dir > 0 ? enemy.x + enemy.w : enemy.x - 62, y: enemy.y, w: 62, h: enemy.h };
      if (overlap(slash, game.player) && Math.abs((game.player.z || 0) - (enemy.z || 0)) <= DEPTH_REACH) hurtPlayer(Math.round(enemy.damage * 1.1), centerX(enemy));
      playSound("skill");
    } else if (enemy.attackType === "shards") {
      // 晶核暴君：更密集的晶刺雨
      for (let i = 0; i < 6; i++) {
        game.rocks.push({
          x: clamp(game.player.x + (i - 2.5) * 72 + rand(-20, 20), 120, ROOM_WIDTH - 60),
          y: -50 - i * 40, w: 24, h: 30, vy: 0, delay: i * 0.09, active: true, shard: true
        });
      }
      playSound("boss");
    } else {
      for (let i = 0; i < 4; i++) {
        game.rocks.push({
          x: clamp(game.player.x + (i - 1.5) * 90 + rand(-25, 25), 120, ROOM_WIDTH - 60),
          y: -50 - i * 45, w: 28, h: 32, vy: 0, delay: i * 0.12, active: true
        });
      }
      playSound("boss");
    }
  }

  function updateProjectiles(dt) {
    for (const shot of game.projectiles) {
      if (!shot.active) continue;
      if (shot.delay > 0) { shot.delay -= dt; continue; }
      shot.t += dt;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      shot.life -= dt;
      if (shot.life > 0 && shot.x > -30 && shot.x < ROOM_WIDTH + 30 && shot.y > -60 && shot.y < H + 40) {
        for (const enemy of game.enemies) {
          if (!enemy.active || shot.hitIds.has(enemy.id) || !overlap(shot, enemy)) continue;
          const dir = shot.vx >= 0 ? 1 : -1;
          shot.hitIds.add(enemy.id);
          hitEnemy(enemy, shot.dmg, dir, {
            kb: shot.kb, up: shot.up, down: shot.down,
            stop: Math.min(shot.stop || 0, 0.045), shake: shot.shake,
            elem: shot.elem, freeze: shot.freeze, burn: shot.burn,
            tex: shot.kind === "shell" || shot.kind === "fire" || shot.kind === "ki" ? "spark_crit" : undefined,
            hx: dir > 0 ? enemy.x + 3 : enemy.x + enemy.w - 3, hy: centerY(shot)
          });
          if (shot.pierce <= 0) { shot.active = false; break; }
          shot.pierce--;
        }
      } else shot.active = false;
      if (!shot.active) explodeShot(shot);
    }
    game.projectiles = game.projectiles.filter(shot => shot.active);
  }
  function updateRocks(dt) {
    for (const rock of game.rocks) {
      if (!rock.active) continue;
      if (rock.delay > 0) { rock.delay -= dt; continue; }
      rock.vy += GRAVITY * 0.85 * dt;
      rock.y += rock.vy * dt;
      if (overlap(rock, game.player)) {
        hurtPlayer(18 + game.difficulty * 2, centerX(rock));
        rock.active = false;
      }
      if (rock.y + rock.h >= ROOM_GROUND) {
        rock.active = false;
        burst(rock.x + 14, ROOM_GROUND - 6, "#a58a78", 9);
        game.screenShake = 5;
        playSound("hit");
      }
    }
    game.rocks = game.rocks.filter(rock => rock.active);
  }

  // 攻击入口已由「职业系统 · 战斗引擎」接管：
  //   J = 普攻三段连招（空中为空中攻击），K / L / U / O = 技能，Shift = 闪避翻滚。
  // tryAttack / trySkill（旧版单体实现）已被 startMove / castSkill / basicAttack 取代。

  function killEnemy(enemy, dir = 1) {
    enemy.active = false;
    game.stats.kills++;
    questProgress("kill");
    if (enemy.type === "boss") questProgress("boss");
    gainHeroXp(enemy.type === "boss" ? 180 : 22 + 6 * game.difficulty);
    // 同行伙伴跟着长经验：带着精灵下地下城也能升级
    const partner = activeBeast();
    if (partner && partner.hp > 0) gainBeastXp(partner, enemy.type === "boss" ? 40 : 5 + game.difficulty * 2);
    burst(centerX(enemy), centerY(enemy), enemy.type === "boss" ? "#e6a5ff" : "#ffd477", enemy.type === "boss" ? 45 : 18);
    vfxSpawn("kill_star", centerX(enemy), centerY(enemy));
    if (enemy.type === "boss") {
      vfxSpawn("impact_burst", centerX(enemy), centerY(enemy), { scale: 1.5 });
      game.flashWhite = 0.25;
      game.slowmo = Math.max(game.slowmo, 0.6);
      game.hitStop = Math.max(game.hitStop, 0.15 * FX_COMFORT.hitStop);
      game.zoom = 0.08;
    } else game.hitStop = Math.max(game.hitStop, 0.06 * FX_COMFORT.hitStop);
    const room = currentRoom();
    if (room && !room.cleared && room.started && room.enemies.every(e => !e.active)) {
      game.slowmo = Math.max(game.slowmo, 0.4);
      vfxSpawn("witch_ring", centerX(enemy), centerY(enemy));
    }
    dropLoot(enemy);
    playSound(enemy.type === "boss" ? "victory" : "defeat");
    panelDirty = true;
  }

  function dropLoot(enemy) {
    const room = currentRoom();
    if (!room) return;
    const gold = enemy.type === "boss" ? randi(280, 420) : randi(16, 34) + game.difficulty * 7;
    room.drops.push({ id: uid++, kind: "gold", amount: gold, x: centerX(enemy), y: enemy.y, w: 16, h: 16, vx: rand(-60, 60), vy: -250, active: true });
    // 手气好的怪物会多掉一袋金币
    if (enemy.type === "boss" || Math.random() < 0.22) {
      room.drops.push({ id: uid++, kind: "gold", amount: Math.round(gold * 0.6), x: centerX(enemy) + 14, y: enemy.y - 8, w: 16, h: 16, vx: rand(-70, 70), vy: -rand(230, 300), active: true });
    }
    // 击败 Boss：必掉专属武器（每只 Boss 一把，武器库自动收集），并领悟对应技能
    if (enemy.type === "boss") {
      const boss = BOSSES.find(b => b.id === enemy.bossId) || bossForRound();
      const owned = (game.bossWeapons || []).find(w => w.bossId === boss.id);
      if (!owned) {
        const weapon = { uid: uid++, bossId: boss.id, name: boss.weapon.name, bonus: boss.weapon.bonus + (game.difficulty - 1) * 2, icon: "bossWeapon", rarity: 3 };
        game.bossWeapons.push(weapon);
        game.bossWeaponId = weapon.uid;
        addMessage(`★ 击败 ${boss.name}！获得专属武器「${weapon.name}」并已自动装备。`, "rare");
      } else {
        owned.bonus = Math.max(owned.bonus, boss.weapon.bonus + (game.difficulty - 1) * 2);
        addMessage(`击败 ${boss.name}！专属武器「${owned.name}」攻击提升至 +${owned.bonus}。`, "rare");
        game.bossWeaponId = owned.uid;
      }
      if (!(game.hero.bossSkills || []).includes(boss.skillId)) {
        game.hero.bossSkills.push(boss.skillId);
        addMessage(`★ 领悟了 ${boss.name} 的技能「${boss.skillName}」！按 C 键释放。`, "rare");
      } else game.activeBossSkill = (game.activeBossSkill || 0) + 1;
      game.flashWhite = Math.max(game.flashWhite, 0.2);
    }
    const count = enemy.type === "boss" ? 4 : (Math.random() < 0.88 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const item = rollLoot(enemy.type, enemy.type === "boss" && i === 0);
      room.drops.push({ id: uid++, kind: "item", item, x: centerX(enemy) + i * 18, y: enemy.y - i * 8, w: 20, h: 20, vx: rand(-90, 90), vy: -rand(220, 310), active: true });
    }
    // 打怪获取饰品：普通怪概率掉，Boss 必掉一件高稀有度
    const equipDrop = enemy.type === "boss" ? rollEquip(2) : (Math.random() < 0.18 ? rollEquip(0) : null);
    if (equipDrop) room.drops.push({ id: uid++, kind: "equip", item: equipDrop, x: centerX(enemy) - 20, y: enemy.y - 6, w: 20, h: 20, vx: rand(-80, 80), vy: -rand(230, 300), active: true });
    if (enemy.type !== "boss" && Math.random() < 0.24) {
      const kind = Math.random() < 0.6 ? "heal" : "mana";
      room.drops.push({ id: uid++, kind, x: centerX(enemy) - 15, y: enemy.y, w: 16, h: 18, vx: rand(-50, 50), vy: -210, active: true });
    }
    game.drops = room.drops;
  }

  function rollItem(shift = 0, guaranteeRare = false, minRarity = 0) {
    const roll = Math.random() * 100 - shift;
    let rarity = roll < 60 ? 0 : roll < 87 ? 1 : roll < 97 ? 2 : 3;
    if (guaranteeRare) rarity = Math.random() < 0.82 ? 2 : 3;
    if (rarity < minRarity) rarity = minRarity;
    const template = choose(ITEMS[rarity]);
    return {
      uid: uid++, name: template.name, icon: template.icon, rarity,
      base: Math.round(template.base * (1 + (game.difficulty - 1) * 0.08))
    };
  }

  function rollLoot(enemyType, guaranteeRare = false) {
    return rollItem(lootShift(), guaranteeRare, enemyType === "boss" && !guaranteeRare ? 1 : 0);
  }

  function updateDrops(dt) {
    const p = game.player;
    for (const drop of game.drops) {
      if (!drop.active) continue;
      const dx = centerX(p) - (drop.x + drop.w / 2);
      const dy = centerY(p) - (drop.y + drop.h / 2);
      const distance = Math.hypot(dx, dy);
      if (distance < 105) {
        drop.vx += dx * dt * 14;
        drop.vy += dy * dt * 10;
        drop.x += drop.vx * dt;
        drop.y += drop.vy * dt;
      } else {
        moveBody(drop, dt, currentPlatforms());
        drop.vx *= 0.98;
      }
      if (distance < 30) pickupDrop(drop);
    }
    const room = currentRoom();
    if (room) room.drops = room.drops.filter(drop => drop.active);
    game.drops = room ? room.drops : game.drops.filter(drop => drop.active);
  }

  function pickupDrop(drop) {
    if (!drop.active) return;
    if (drop.kind === "item" && game.inventory.length >= inventoryCapacity()) {
      if (!drop.fullWarned) {
        addMessage(`背包已满（${inventoryCapacity()} 件），先回城出售一些战利品吧。`, "bad");
        drop.fullWarned = true;
      }
      return;
    }
    drop.active = false;
    if (drop.kind === "gold") {
      game.gold += drop.amount;
      addFloater(game.player.x, game.player.y - 12, `+${drop.amount} 金币`, "#ffd75a", 15);
      playSound("coin");
    } else if (drop.kind === "equip") {
      const slot = drop.item.equip?.slot;
      const old = slot ? game.gear[slot] : null;
      game.gear[slot] = drop.item;
      if (old) {
        old.equip = old.equip || { slot };
        game.inventory.push(old);
      }
      addMessage(`装备 [${RARITIES[drop.item.rarity].name}] ${drop.item.name}（${equipStatText(drop.item)}${old ? "，替换下的旧饰品已入背包" : ""}）`, drop.item.rarity >= 2 ? "rare" : "info");
      addFloater(game.player.x, game.player.y - 12, drop.item.name, RARITIES[drop.item.rarity].color, 14);
      applyGearStats();
      playSound(drop.item.rarity >= 2 ? "rare" : "pickup");
    } else if (drop.kind === "item") {
      game.inventory.push(drop.item);
      addMessage(`获得 [${RARITIES[drop.item.rarity].name}] ${drop.item.name}`, drop.item.rarity >= 2 ? "rare" : "info");
      addFloater(game.player.x, game.player.y - 12, drop.item.name, RARITIES[drop.item.rarity].color, 14);
      playSound(drop.item.rarity >= 2 ? "rare" : "pickup");
    } else if (drop.kind === "heal") {
      game.player.hp = Math.min(game.player.maxHp, game.player.hp + 20);
      addFloater(game.player.x, game.player.y - 12, "+20 生命", "#79ee9b", 15);
      playSound("heal");
    } else if (drop.kind === "mana") {
      game.player.mp = Math.min(game.player.maxMp, game.player.mp + 15);
      addFloater(game.player.x, game.player.y - 12, "+15 法力", "#70cfff", 15);
      playSound("heal");
    }
    panelDirty = true;
  }

  function hurtPlayer(amount, sourceX) {
    const p = game.player;
    // 完美闪避窗口：不受伤，触发子弹时间
    if (p.perfect > 0 && game.mode === "dungeon") { perfectDodge(sourceX); return; }
    if (p.invuln > 0 || p.dead || game.mode !== "dungeon") return;
    // 守式：持盾格挡大幅减伤并积攒 FOCUS；刚举盾 0.25s 内触发完美守式（参考《月瘴症》守式姿态）
    if (p.guard) {
      if (game.time - (p.guardT || 0) < 0.25) { perfectGuard(sourceX); return; }
      p.focus = p.focus || { v: 0, ult: 0 };
      p.focus.v = Math.min(100, p.focus.v + 8);
      addFloater(p.x, p.y - 20, "守式", "#9fd6ea", 13);
      vfxSpawn("deflect_spark", centerX(p), centerY(p));
      game.screenShake = Math.max(game.screenShake, 3);
    }
    const armored = p.armor > 0;
    const gear = gearTotals();
    let reduction = Math.min(0.62, ARMORS[game.armorTier].reduction + (game.armorPlus || 0) * 0.015 + gear.red);
    if (p.guard) reduction = Math.min(0.85, reduction + 0.45);
    const actual = Math.max(1, Math.round(amount * (1 - reduction) * (armored ? 0.45 : 1)));
    p.hp -= actual;
    p.invuln = 0.65;
    const roomCombat = currentRoom()?.combat;
    if (game.mode === "dungeon" && roomCombat) roomCombat.hits = (roomCombat.hits || 0) + 1;
    if (!armored && !p.guard) {
      p.vx = centerX(p) < sourceX ? -220 : 220;
      p.vy = -210;
      game.screenShake = Math.max(game.screenShake, 8);
      game.flash = 0.35;
    } else {
      game.screenShake = Math.max(game.screenShake, 3);
      addFloater(p.x, p.y - 22, "霸体！", heroClass().color, 14);
    }
    addFloater(p.x, p.y - 10, `-${actual}`, "#ff8080", 20);
    playSound("hurt");
    if (p.hp <= 0) playerDied();
    panelDirty = true;
  }

  function playerDied() {
    const p = game.player;
    p.hp = 0;
    p.dead = true;
    game.mode = "dead";
    game.dungeon.active = false;
    const lost = Math.floor(game.inventory.length * 0.1);
    for (let i = 0; i < lost; i++) game.inventory.splice(randi(0, game.inventory.length - 1), 1);
    game.deathLoss = lost;
    game.enemies = [];
    game.drops = [];
    game.enemyShots = [];
    saveGame();
    playSound("death");
  }

  function respawn() {
    game.mode = "town";
    game.savedInDungeon = false;
    game.player = createPlayer(game.town);
    game.player.x = 220;
    game.player.y = 390;
    game.cameraX = 0;
    game.dungeon = null;
    game.panelOpen = true;
    game.activeTab = "inventory";
    applyGearStats();
    addMessage("你在旅店醒来。装备与金币保住了，继续加油吧！", "info");
    window.Story?.on?.("death", {});   // 剧情钩子：死亡归回台词
    panelDirty = true;
    playSound("start");
  }

  // =====================================================================
  // =====================================================================
  //  职业系统 · 战斗引擎（连招 / 技能步进 / 打击交互 / 程序化特效 / 场地效果 / 转职）
  //  所有招式都是「数据驱动」的步进表（见 MOVES）：按时间轴触发判定、位移、
  //  弹体、场地效果与镜头反馈（顿帧 / 震屏 / 白闪 / 子弹时间 / 变焦）。
  // =====================================================================
  const SLOWMO_SCALE = 0.3;
  const heroClass = () => CLASSES[game.hero.cls] || CLASSES.base;
  const awakenMult = () => (game.hero.awaken ? 1.25 : 1);
  // 当前装备的武器：长剑线按铁匠铺阶级，碎甲战锤是单独一条破甲侧线。
  function activeWeapon() {
    return game.weaponKind === "breaker" && game.breakerOwned ? BREAKER : WEAPONS[game.weaponTier];
  }
  function weaponPierce() {
    return (activeWeapon().pierce || 0) + (game.weaponPlus || 0) * 2;
  }
  // 角色外观：换上碎甲战锤时，交给 HeroAnim 一个带锤子外观的职业副本。
  function heroLookClass() {
    const cls = heroClass();
    if (game.weaponKind === "breaker" && game.breakerOwned) {
      if (window.HeroAnim?.withWeapon) {
        try { return window.HeroAnim.withWeapon(cls, "hammer"); } catch (error) { /* 回退到手绘锤子 */ }
      }
      return { ...cls, look: { ...cls.look, weapon: "hammer" } };
    }
    return cls;
  }
  function attackBase() {
    return 10 + activeWeapon().bonus + (equippedBossWeapon()?.bonus || 0) + gearTotals().atk + (game.weaponPlus || 0) * 2 + (game.hero.level - 1) * 2 + heroClass().atk;
  }
  function currentPoseName(m) {
    let name = "idle";
    for (const [t, pose] of m.def.poses) if (m.t >= t) name = pose;
    return name;
  }
  function shake(power) { game.screenShake = Math.max(game.screenShake, power); }
  function addCombo() {
    game.combo.n++;
    game.combo.t = 2.5;
    const combat = currentRoom()?.combat;
    if (combat) combat.maxCombo = Math.max(combat.maxCombo || 0, game.combo.n);
  }
  function comboRank() {
    const n = game.combo?.n || 0;
    if (n >= 100) return "SSS";
    if (n >= 70) return "SS";
    if (n >= 50) return "S";
    if (n >= 35) return "A";
    if (n >= 20) return "B";
    if (n >= 10) return "C";
    if (n >= 5) return "D";
    return "";
  }
  // 连击增伤：每一击 +0.5%，最高 +30%，让连段与浮空连真正有收益
  function comboBonus() { return 1 + Math.min(0.3, (game.combo?.n || 0) * 0.005); }
  const COMBO_RANK_COLORS = { D: "#c2d86a", C: "#7ec850", B: "#58a8e8", A: "#d69aff", S: "#ff9a3c", SS: "#ff6a4a", SSS: "#ffd75a" };

  // ---------- 招式启动 / 步进 ----------
  function startMove(def) {
    const p = game.player;
    if (!def) return false;
    if (def.mp && p.mp < def.mp) { addMessage(`法力不足，${def.name} 需要 ${def.mp} 点法力。`, "bad"); playSound("empty"); return false; }
    if (def.hp && p.hp <= p.maxHp * def.hp + 2) { addMessage("生命值太低，无法燃烧生命发动。", "bad"); playSound("empty"); return false; }
    if (def.mp) p.mp -= def.mp;
    if (def.hp) p.hp = Math.max(1, p.hp - Math.round(p.maxHp * def.hp));
    if (def.key) p.cds[def.key] = def.cd * (game.hero.awaken ? 0.85 : 1);
    p.move = { def, t: 0, fired: new Set(), counts: {}, airSeen: false };
    p.attackTimer = def.dur;
    p.comboTimer = 0;
    if (def.sfx) playSound(def.sfx);
    if (def.armor) p.armor = def.dur + 0.1;
    game.banner = def.key
      ? { text: def.name, t: def.ult ? 1.4 : 0.8, maxT: def.ult ? 1.4 : 0.8, color: heroClass().color, big: !!def.ult }
      : null;
    if (def.ult) { playSound("skill"); }
    return true;
  }

  // ---------- 输入缓冲 ----------
  // 招式进行中按下的攻击 / 技能 / 闪避会记在缓冲里，收招或取消窗口一到就立刻衔接，
  // 这是「手感顺滑」的关键：连按不会丢输入。
  function bufferInput(kind, key = "") {
    const p = game.player;
    p.buffer = { kind, key, t: game.time };
  }
  function consumeBuffer() {
    const p = game.player;
    const b = p.buffer;
    if (!b) return false;
    p.buffer = null;
    if (game.time - b.t > 0.32) return false;     // 过期缓冲作废
    if (b.kind === "attack") { basicAttack(true); return true; }
    if (b.kind === "dodge") { tryDodge(); return true; }
    if (b.kind === "skill") { castSkill(b.key); return true; }
    return false;
  }

  function castSkill(key) {
    const p = game.player;
    if (game.mode !== "dungeon" || game.paused || p.dead || p.dodgeTimer > 0) return;
    if (p.move) { bufferInput("skill", key); return; }   // 收招后自动接技能
    // Boss 技能：击败对应 Boss 后领悟，按键位 c 释放当前选中的 Boss 技能
    if (key === "c") {
      const learned = game.hero.bossSkills || [];
      if (!learned.length) { playSound("empty"); return; }
      const idx = ((game.activeBossSkill || 0) % learned.length + learned.length) % learned.length;
      const id = learned[idx];
      if ((p.cds.c || 0) > 0) { playSound("empty"); return; }
      if (startMove(MOVES[id])) {
        game.activeBossSkill = (idx + 1) % learned.length;
        addFloater(p.x, p.y - 40, `领悟技：${MOVES[id].name}`, "#d69aff", 15);
      }
      return;
    }
    const id = heroClass().skills.find(mid => MOVES[mid].key === key);
    if (!id) return;
    if ((p.cds[key] || 0) > 0) { playSound("empty"); return; }
    startMove(MOVES[id]);
  }

  // 朝向修正：站桩出手时自动面向最近的敌人（清版格斗的「贴身自动转身」）
  // 键盘玩家不用先按方向再按攻击，贴脸的怪也不会被背对着挥空
  function faceNearbyTarget(range = 82) {
    const p = game.player;
    if (keys.a || keys.d || keys.arrowleft || keys.arrowright) return;   // 有方向输入就不抢朝向
    let best = null, bestDx = range;
    for (const e of game.enemies) {
      if (!e.active) continue;
      if (Math.abs((e.z || 0) - (p.z || 0)) > DEPTH_REACH) continue;
      const dx = centerX(e) - centerX(p);
      const dy = Math.abs(centerY(e) - centerY(p));
      if (Math.abs(dx) <= bestDx && dy < 64) { bestDx = Math.abs(dx); best = e; }
    }
    if (best) p.dir = centerX(best) >= centerX(p) ? 1 : -1;
  }

  function basicAttack(fromBuffer = false) {
    const p = game.player;
    if (game.mode !== "dungeon" || p.dead) return;
    if (p.move) { bufferInput("attack"); return; }
    if (p.dodgeTimer > 0) p.dodgeTimer = 0;          // 翻滚中按攻击：直接取消翻滚挥刀
    faceNearbyTarget();
    const c = heroClass();
    const hammer = !!activeWeapon().blunt;
    const style = hammer ? HAMMER_MOVES : { combo: c.combo, air: c.air };
    const holdDown = keys.s || keys.arrowdown;
    // —— 空中 ——
    if (!p.onGround) {
      p.airAttacks = (p.airAttacks || 0) + 1;
      if (holdDown) {                                 // ↓+攻击：坠星斩（砸地）
        startMove(MOVES.air_slam);
        return;
      }
      startMove(MOVES[style.air]);                    // 空中连斩 / 落锤
      // 剑：前两段空中攻击给一点滞空；锤：不出滞空，落得更快
      if (!hammer && p.airAttacks <= 2) p.vy = Math.min(p.vy || 0, -110);
      return;
    }
    // —— 地面 ——
    p.airAttacks = 0;
    if (holdDown) {                                   // ↓+攻击：剑上挑 / 锤碎地
      p.comboIdx = style.combo.length - 1;
      startMove(MOVES[style.combo[style.combo.length - 1]]);
      return;
    }
    const idx = p.comboTimer > 0 ? (p.comboIdx + 1) % style.combo.length : 0;
    p.comboIdx = idx;
    startMove(MOVES[style.combo[idx]]);
  }

  function ghostTrail(p, m) {
    if (m.t - (m.lastGhost || 0) < 0.035) return;
    m.lastGhost = m.t;
    // 残影记住「招式 + 进度」，逐帧模型才能画出真实的运动拖影
    p.ghosts.push({ x: p.x, y: p.y, dir: p.dir, pose: currentPoseName(m), time: game.time, life: 0.7,
      clip: window.HeroAnim && window.HeroAnim.clipForDef(heroLookClass(), m.def),
      u: clamp(m.t / (m.def.dur || 0.3), 0, 1) });
  }

  function updateMove(p, dt) {
    const m = p.move;
    if (!m) return;
    const def = m.def;
    m.t += dt;
    let lungeVx;
    def.steps.forEach((step, i) => {
      const at = step.at || 0;
      if (m.t < at && !step.land) return;
      if (step.lunge) {
        if (m.t >= at && m.t < at + step.lunge[1]) lungeVx = step.lunge[0];
        if (step.trail) ghostTrail(p, m);
        return;
      }
      if (step.land) {
        if (m.t < at) return;
        if (!p.onGround) { m.airSeen = true; return; }
        if (!m.fired.has(i) && (m.airSeen || m.t >= def.dur - 0.08)) {
          m.fired.add(i);
          execHit(p, step.land, step.land.hit);
          if (step.land.hazard) spawnHazard(p, step.land.hazard);
        }
        return;
      }
      if (step.hits && step.every) {
        const k = Math.min(step.hits, Math.floor((m.t - at) / step.every) + 1);
        m.counts[i] = m.counts[i] || 0;
        while (m.counts[i] < k) { m.counts[i]++; execHit(p, step, step.hit); }
        return;
      }
      if (!m.fired.has(i)) { m.fired.add(i); execStep(p, step); }
    });
    if (def.trailAlways) ghostTrail(p, m);
    m.lungeVx = lungeVx;
    // 取消窗口：普通连招过半即可被缓冲的攻击 / 闪避打断，连段不会卡顿（技能招式不可取消）
    if (!def.key && m.t >= def.dur * 0.55 && p.buffer) {
      p.move = null;
      p.comboTimer = 0.45;
      if (consumeBuffer()) return;
    }
    if (m.t >= def.dur) {
      p.move = null;
      p.comboTimer = def.key ? 0 : 0.45;
      consumeBuffer();
    }
  }

  function execStep(p, step) {
    if (step.hit) execHit(p, step, step.hit);
    if (step.shoot) fireProjectiles(p, step);
    if (step.hop !== undefined) { p.vy = step.hop; p.onGround = false; }
    if (step.tele) teleport(p, p.dir * step.tele);
    if (step.teleNearest) teleportNearest(p, step.teleNearest);
    if (step.hazard) spawnHazard(p, step.hazard);
    if (step.flash) game.flashWhite = Math.max(game.flashWhite, step.flash);
    if (step.slow) game.slowmo = Math.max(game.slowmo, step.slow);
    if (step.zoom) game.zoom = Math.max(game.zoom, step.zoom);
    if (step.stop && step.stop >= 0.1) game.hitStop = Math.max(game.hitStop, step.stop * 0.6 * FX_COMFORT.hitStop);
    // 带命中的招式由 execHit 逐次命中时生成特效；这里只补「没有判定」的纯表现特效，避免同一下攻击叠两层刀光
    if (step.fx && !step.hit && !step.land) for (const f of step.fx) spawnFx(p, f);
    if (step.trail && p.move) ghostTrail(p, p.move);
  }

  function applyStepFeedback(step) {
    if (step.flash) game.flashWhite = Math.max(game.flashWhite, step.flash);
    if (step.slow) game.slowmo = Math.max(game.slowmo, step.slow);
    if (step.zoom) game.zoom = Math.max(game.zoom, step.zoom);
  }

  function groundYUnder(p) {
    if (p.onGround) return p.y + p.h;
    let best = ROOM_GROUND;
    for (const plat of currentPlatforms()) {
      if (centerX(p) >= plat.x && centerX(p) <= plat.x + plat.w && plat.y >= p.y + p.h) best = Math.min(best, plat.y);
    }
    return best;
  }

  function hitBox(p, h, step) {
    let [dx, dy, w, hh] = h;
    let x, y;
    if (w >= 500) { // 全屏判定：以玩家为中心
      x = centerX(p) - w / 2;
      y = 0;
    } else if (step && step.ground) { // 地面判定：从地面往上
      x = centerX(p) + dx;
      y = groundYUnder(p) - hh;
    } else {
      x = p.dir > 0 ? p.x + p.w + dx : p.x - dx - w;
      y = p.y + dy;
    }
    return { x, y, w, h: hh };
  }

  function execHit(p, step, h) {
    const dir = p.dir;
    const box = hitBox(p, h, step);
    let any = false;
    let hitCount = 0;
    for (const enemy of game.enemies) {
      if (!enemy.active || !overlap(box, enemy)) continue;
      // 纵深判定：站位差得太多就打不到（清版格斗的「错身」）
      if (Math.abs((p.z || 0) - (enemy.z || 0)) > DEPTH_REACH) continue;
      any = true;
      hitCount++;
      const crit = Math.random() < Math.min(0.85, heroClass().crit + gearTotals().crit);
      const dmg = attackBase() * step.mult * rand(0.92, 1.08) * (crit ? 1.6 : 1) * awakenMult() * comboBonus();
      const hx = dir > 0 ? enemy.x + 3 : enemy.x + enemy.w - 3;
      const hy = clamp(centerY(box) + rand(-8, 8), enemy.y + 6, enemy.y + enemy.h - 6);
      hitEnemy(enemy, dmg, dir, { kb: step.kb, up: step.up, down: step.down, stop: step.stop, shake: step.shake, elem: step.elem, freeze: step.freeze, burn: step.burn, shatter: step.shatter, tex: step.tex, crit, hx, hy });
    }
    if (any) {
      p.mp = Math.min(p.maxMp, p.mp + Math.min(3.5, 1.2 * hitCount));
      if (game.time - (game.lastHitSfx || 0) > 0.07) {
        game.lastHitSfx = game.time;
        playSound(step.sfxHit || (step.tex === "impact_burst" ? "boss" : "hit"));
      }
    } else if ((step.shake || 0) >= 6) shake(4);
    applyStepFeedback(step);
    if (step.fx) for (const f of step.fx) spawnFx(p, f);
  }

  // ---------- 单体受击（含状态 / 浮空 / 撞墙 / 连击 / 镜头反馈） ----------
  function hitEnemy(enemy, dmg, dir, o = {}) {
    if (!enemy.active) return;
    normalizeEnemyArmor(enemy);
    const frozen = (enemy.frozen || 0) > 0;
    const mult = frozen ? (o.shatter ? 2 : 1.25) : 1;
    // 破甲：护甲没碎之前按比例吃掉伤害；每次命中还会削一层护甲，归零即碎裂。
    const armor = enemy.armor || 0;
    const armorName = ARMOR_TYPES[enemy.armorType]?.name || "护甲";
    let reduction = 0;
    let chip = 0;
    let broke = false;
    if (armor > 0) {
      reduction = Math.min(0.6, armor / (armor + 45));
      chip = Math.max(1, Math.round((weaponPierce() + 3) * (o.crit ? 1.4 : 1) * (frozen ? 1.6 : 1)));
      enemy.armor = Math.max(0, armor - chip);
      broke = enemy.armor <= 0;
    }
    const vulnerable = enemy.armorBroken ? 1.12 : 1;
    const ultMult = game.player.focus && game.player.focus.ult > 0 ? 1.3 : 1;   // 究极解放：伤害 ×1.3
    const actual = Math.max(1, Math.round(dmg * mult * ultMult * (1 - reduction) * vulnerable));
    enemy.hp -= actual;
    enemy.hurt = 0.12;
    enemy.hitDir = dir || 1;      // 受击方向偏移（纯渲染）
    enemy.hitT = 0.16;
    enemy.stun = Math.max(enemy.stun || 0, o.stop ? 0.3 : 0.14);
    if (broke) {
      const who = enemy.type === "boss" ? (enemy.bossName || BOSSES.find(b => b.id === enemy.bossId)?.name || "Boss") : enemy.type === "skeleton" ? "骷髅兵" : enemy.type === "golem" ? "石卫兵" : "怪物";
      enemy.armorBroken = true;
      enemy.stun = Math.max(enemy.stun, 0.7);
      addFloater(centerX(enemy), enemy.y - 26, "破甲！", "#ffd75a", 20);
      vfxSpawn("impact_ring", centerX(enemy), centerY(enemy), { scale: 1.1 });
      vfxSpawn("spark_crit", centerX(enemy), centerY(enemy));
      burst(centerX(enemy), centerY(enemy), ARMOR_TYPES[enemy.armorType]?.color || "#cfd8e4", 22);
      shake(4);
      playSound("armorBreak");
      addMessage(`${who}的${armorName}被击碎，防御大幅下降！`, "good");
    }
    // 命中往纵深方向推一点：被打的人会往后退半步，站位被推开（斜俯视地牢用平面深度，不做这条推挤）
    if (!game.dungeon?.iso && o.kb && Math.abs((enemy.z || 0) - (game.player.z || 0)) > 0.5) {
      const sign = Math.sign((enemy.z || 0) - (game.player.z || 0));
      enemy.z = clamp((enemy.z || 0) + sign * Math.min(10, o.kb * 0.05), -DEPTH, DEPTH);
    }
    if (enemy.type !== "boss") {
      if (o.kb) { enemy.vx = dir * o.kb; enemy.launched = true; }
      if (o.up) { enemy.vy = -o.up; enemy.launched = true; enemy.onGround = false; enemy.bounces = enemy.bounces || 1; }
      if (o.down) { enemy.vy = Math.max(o.down, 220); enemy.launched = true; enemy.bounces = 1; }
    }
    if (o.freeze) enemy.frozen = Math.max(enemy.frozen || 0, o.freeze);
    if (o.burn) enemy.burn = Math.max(enemy.burn || 0, 2.5);
    addCombo();
    gainFocus(o.crit ? 9 : 5);
    const hx = o.hx ?? centerX(enemy);
    const hy = o.hy ?? centerY(enemy);
    const color = o.elem === "ice" ? "#9fe8ff" : o.elem === "fire" ? "#ffb07a" : reduction > 0 ? "#c8d6e4" : o.crit ? "#ffd75a" : "#fff1a8";
    addFloater(hx - 10, enemy.y - 8, `-${actual}${o.crit ? "!" : ""}`, color, actual >= attackBase() * 2.2 || o.crit ? 18 : 14);
    if (chip > 0) addFloater(hx + 4, hy - 16, `甲 -${chip}`, "#a9bccf", 11);
    if (reduction > 0 && weaponPierce() < 12 && !game.armorHintShown) {
      game.armorHintShown = true;
      addMessage(`${armorName}吃掉了 ${Math.round(reduction * 100)}% 的伤害——去铁匠铺打造「碎甲战锤」，破甲高了打起来会轻松得多。`, "info");
    }
    if (vfxReady()) {
      vfxSpawn(o.crit ? "spark_crit" : "spark_hit", hx, hy, { mirror: dir < 0 });
      if (o.tex === "slash" || o.tex === "slash_heavy") vfxSpawn(o.tex, centerX(enemy) - dir * 14, hy, { mirror: dir < 0, scale: o.tex === "slash_heavy" ? 1 : 0.8 });
      if (o.tex === "impact_burst") vfxSpawn("impact_burst", hx, hy);
      if (o.tex === "star_burst") vfxSpawn("star_burst", hx, hy, { scale: 0.9 });
      if (enemy.type === "boss") vfxSpawn("impact_ring", centerX(enemy), centerY(enemy), { scale: 1.2 });
      // 暴击：金色冲击环 + 一帧半的微顿帧，强调「这一下很重」
      if (o.crit) {
        vfxSpawn("impact_ring", hx, hy, { scale: 1.25 });
        game.hitStop = Math.max(game.hitStop, 0.025 * FX_COMFORT.hitStop);
      }
    }
    fxAt("flash", hx, hy, { r: o.crit ? 9 : 6, c: "#fff3d6" });
    if (o.stop) game.hitStop = Math.max(game.hitStop, o.stop * FX_COMFORT.hitStop);
    if (o.shake) shake(o.shake);
    if (enemy.hp <= 0 && o.crit) game.zoom = Math.max(game.zoom, 0.04);   // 暴击终结：轻微拉近
    // 专属武器唯一被动 + 吸血：在命中结算末尾统一触发，避免重复计算
    const bw = equippedBossWeapon();
    if (bw && game.player.hp > 0) {
      if (bw.effect === "stun" && Math.random() < (bw.effectChance || 0) && !enemy.stunnedOnce) {
        enemy.stunnedOnce = true;
        enemy.stun = Math.max(enemy.stun || 0, 0.9);
        addFloater(centerX(enemy), enemy.y - 38, "震晕！", "#ffb347", 15);
      }
      if (bw.effect === "freeze" && Math.random() < (bw.effectChance || 0)) {
        enemy.frozen = Math.max(enemy.frozen || 0, 1.1);
        addFloater(centerX(enemy), enemy.y - 38, "冻结！", "#7fdcff", 15);
      }
      if (bw.leech) game.player.hp = Math.min(game.player.maxHp, game.player.hp + Math.max(1, Math.round(actual * bw.leech)));
    }
    if (enemy.hp <= 0) killEnemy(enemy, dir);
  }

  // 撞墙弹反（被击飞的敌人高速撞上房间边界）
  function enemyBounds(enemy) {
    const minX = 8, maxX = ROOM_WIDTH - enemy.w - 8;
    const before = enemy.x;
    enemy.x = clamp(enemy.x, minX, maxX);
    if (enemy.x !== before && enemy.launched && Math.abs(enemy.vx) > 220 && enemy.hp > 0) {
      enemy.vx = -enemy.vx * 0.55;
      const hx = before > enemy.x ? maxX - 2 : minX + 2;
      vfxSpawn("spark_crit", hx, centerY(enemy));
      vfxSpawn("impact_ring", centerX(enemy), centerY(enemy), { scale: 0.8 });
      burst(hx, centerY(enemy), "#ffffff", 10);
      const extra = Math.max(1, Math.round(attackBase() * 0.6));
      enemy.hp -= extra;
      enemy.stun = Math.max(enemy.stun || 0, 0.3);
      addCombo();
      addFloater(centerX(enemy) - 12, enemy.y - 10, `撞墙 -${extra}`, "#ffcf5a", 14);
      shake(4);
      game.hitStop = Math.max(game.hitStop, 0.03 * FX_COMFORT.hitStop);
      if (enemy.hp <= 0) killEnemy(enemy, enemy.vx > 0 ? 1 : -1);
    }
  }

  // 落地弹跳（浮空连击的收尾反馈）
  function enemyLanding(enemy, fallV) {
    if (!enemy.launched || !enemy.onGround) return;
    if ((enemy.bounces || 0) > 0 && fallV > 240) {
      enemy.vy = -Math.min(fallV * 0.42, 260);
      enemy.bounces = (enemy.bounces || 1) - 1;
      enemy.onGround = false;
      vfxSpawn("impact_ring", centerX(enemy), enemy.y + enemy.h - 4, { scale: 0.7 });
      vfxSpawn("dust_land", centerX(enemy), enemy.y + enemy.h - 2);
      burst(centerX(enemy), enemy.y + enemy.h - 6, "#d8c8a8", 8);
      shake(3);
    } else {
      enemy.launched = false;
      enemy.vx *= 0.3;
      enemy.bounces = 0;
    }
  }

  function tickBurn(enemy, dt) {
    enemy.burn -= dt;
    enemy.burnTick = (enemy.burnTick || 0) - dt;
    if (enemy.burnTick <= 0) {
      enemy.burnTick = 0.5;
      const d = Math.max(1, Math.round(attackBase() * 0.2));
      enemy.hp -= d;
      addFloater(centerX(enemy), enemy.y - 4, `-${d}`, "#ff8a4a", 12);
      fxAt("flame", centerX(enemy) + rand(-8, 8), centerY(enemy));
      if (enemy.hp <= 0) killEnemy(enemy, 1);
    }
  }

  // ---------- 闪避 / 完美闪避 ----------
  function tryDodge() {
    const p = game.player;
    if (game.mode === "title" || game.mode === "dead" || game.paused || p.dead) return;
    if (p.dodgeCd > 0 || p.dodgeTimer > 0) return;
    // 闪避取消：普通攻击过半即可翻滚打断；太早或技能招式则先记进缓冲，收招后自动翻滚
    if (p.move) {
      if (p.move.def.key || p.move.t < p.move.def.dur * 0.5) { bufferInput("dodge"); return; }
      p.move = null;
    }
    const direction = ((keys.d || keys.arrowright) ? 1 : 0) - ((keys.a || keys.arrowleft) ? 1 : 0) || p.dir;
    p.dodgeDir = direction;
    p.dir = direction;
    p.dodgeTimer = 0.28;
    p.dodgeCd = 0.7;
    p.invuln = Math.max(p.invuln, 0.24);
    p.perfect = 0.13;
    p.ghostTick = 0;
    if (game.mode === "dungeon") {
      vfxSpawn("dust_land", centerX(p), p.y + p.h - 2);
      playSound("jump");
    }
  }

  function perfectDodge(sourceX) {
    const p = game.player;
    p.focus = p.focus || { v: 0, ult: 0 };
    p.focus.v = Math.min(100, p.focus.v + 25);
    p.perfect = 0;
    p.invuln = Math.max(p.invuln, 0.4);
    game.slowmo = Math.max(game.slowmo, 0.7);
    const roomCombat = currentRoom()?.combat;
    if (roomCombat) roomCombat.perfects = (roomCombat.perfects || 0) + 1;
    p.mp = Math.min(p.maxMp, p.mp + 12);
    addFloater(p.x, p.y - 16, "完美闪避！", "#7fdcff", 18);
    vfxSpawn("deflect_spark", sourceX > centerX(p) ? p.x + p.w : p.x, centerY(p));
    vfxSpawn("witch_ring", centerX(p), centerY(p));
    playSound("rare");
    game.banner = { text: "完美闪避", t: 0.6, maxT: 0.6, color: "#7fdcff" };
  }

  // ---------- 瞬移 ----------
  function teleport(p, dx) {
    for (let i = 0; i < 4; i++) p.ghosts.push({ x: p.x, y: p.y, dir: p.dir, pose: p.move ? currentPoseName(p.move) : "idle", time: game.time, life: 0.6 - i * 0.1 });
    p.x = clamp(p.x + dx, 20, ROOM_WIDTH - p.w - 20);
    vfxSpawn("deflect_spark", centerX(p), centerY(p));
  }

  function teleportNearest(p, skipCount) {
    const m = p.move;
    const visited = m.visited || (m.visited = new Set());
    let list = game.enemies.filter(e => e.active && !visited.has(e.id));
    if (!list.length) list = game.enemies.filter(e => e.active);
    if (!list.length) return;
    list.sort((a, b) => Math.abs(centerX(a) - centerX(p)) - Math.abs(centerX(b) - centerX(p)));
    const target = list[(skipCount - 1) % list.length];
    visited.add(target.id);
    for (let i = 0; i < 3; i++) p.ghosts.push({ x: p.x, y: p.y, dir: p.dir, pose: "aim", time: game.time, life: 0.5 - i * 0.12 });
    const toRight = centerX(target) >= centerX(p);
    p.x = clamp(centerX(target) - (toRight ? p.w + 26 : -26), 20, ROOM_WIDTH - p.w - 20);
    p.dir = toRight ? 1 : -1;
    vfxSpawn("deflect_spark", centerX(p), centerY(p));
  }

  // ---------- FOCUS 战斗底盘（参考《月瘴症 ALIONA》：攻式/守式/究极/回避） ----------
  function gainFocus(n) {
    const f = game.player.focus;
    if (!f || f.ult > 0) return;
    f.v = Math.min(100, f.v + n);
  }
  function releaseUlt() {
    const p = game.player;
    const f = p.focus;
    if (!f || f.v < 100 || f.ult > 0) return;
    f.v = 0;
    f.ult = 6;
    game.flashWhite = 0.35;
    game.slowmo = 0.4;
    game.zoom = 0.14;
    game.banner = { text: `究极 · ${heroClass().name}`, t: 1.6, maxT: 1.6, color: "#ffd75a", big: true };
    burst(centerX(p), centerY(p), "#ffd75a", 34);
    vfxSpawn("witch_ring", centerX(p), centerY(p));
    vfxSpawn("star_burst", centerX(p), centerY(p), { scale: 1.3 });
    playSound("upgrade");
    addMessage("FOCUS 满百——究极解放！6 秒内伤害 ×1.3、身法强化。", "rare");
    panelDirty = true;
  }
  function perfectGuard(sourceX) {
    const p = game.player;
    p.focus = p.focus || { v: 0, ult: 0 };
    p.focus.v = Math.min(100, p.focus.v + 25);
    p.invuln = Math.max(p.invuln, 0.35);
    game.slowmo = Math.max(game.slowmo, 0.45);
    game.flashWhite = 0.18;
    const roomCombat = currentRoom()?.combat;
    if (roomCombat) roomCombat.perfects = (roomCombat.perfects || 0) + 1;
    addFloater(p.x, p.y - 24, "完美守式！", "#ffe9a8", 16);
    vfxSpawn("deflect_spark", sourceX > centerX(p) ? p.x + p.w : p.x, centerY(p), { scale: 1.3 });
    playSound("armorBreak");
    panelDirty = true;
  }
  function drawGuardAura(p) {
    if (!p.guard || game.mode !== "dungeon") return;
    lightPool(centerX(p), p.y + p.h - 1, 15, "#9fd6ea", 0.3);
  }
  function toggleTheater() {
    const shell = document.getElementById("app");
    if (!shell) return;
    const on = shell.classList.toggle("theater");
    const btn = document.getElementById("theaterBtn");
    if (btn) btn.textContent = on ? "退出沉浸" : "沉浸模式";
    window.dispatchEvent(new Event("resize"));
    playSound("ui");
  }

  // ---------- 弹体（子弹 / 炮弹 / 法弹 / 火球 / 冰锥 / 念气球 / 星辉弹） ----------
  function fireProjectiles(p, step) {
    const [kind, n, every] = step.shoot;
    const fan = (step.spread || 0) * Math.PI / 180;
    const speed = Math.hypot(step.vx, step.vy || 0);
    const dir = p.dir >= 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const base = Math.atan2(step.vy || 0, Math.abs(step.vx));
      const off = n > 1 ? (i / (n - 1) - 0.5) * fan : (step.spread ? rand(-fan, fan) * 0.25 : 0);
      let a = base + off;
      if (step.dyRand) a += rand(-0.7, 0.7);
      const w = step.w || 10, h = step.h || 4;
      const x = dir > 0 ? p.x + p.w + (step.dx || 0) - w / 2 : p.x - (step.dx || 0) - w / 2;
      game.projectiles.push({
        id: uid++, kind, x, y: p.y + (step.dy ?? 10), w, h,
        vx: Math.cos(a) * speed * dir, vy: Math.sin(a) * speed,
        dmg: attackBase() * step.mult * awakenMult() * comboBonus(),
        life: step.life || 0.9, active: true, pierce: step.pierce || 0, aoe: step.aoe || 0,
        kb: step.kb || 0, up: step.up || 0, down: step.down || 0,
        stop: step.stop || 0, shake: step.shake || 0, elem: step.elem,
        freeze: step.freeze || 0, burn: step.burn || false,
        hitIds: new Set(), t: 0, dir, delay: i * (every || 0), noWatch: true
      });
    }
    shake((step.shake || 1.5) * 0.7);
  }

  function explodeShot(shot) {
    const cx = shot.x + shot.w / 2, cy = shot.y + shot.h / 2;
    const dir = shot.vx >= 0 ? 1 : -1;
    if (shot.aoe) {
      for (const enemy of game.enemies) {
        if (!enemy.active) continue;
        const ex = centerX(enemy), ey = centerY(enemy);
        if (Math.hypot(ex - cx, ey - cy) > shot.aoe + enemy.w / 2) continue;
        hitEnemy(enemy, shot.dmg, Math.sign(ex - cx) || dir, {
          kb: shot.kb || 120, up: shot.up || 160, stop: shot.stop, shake: shot.shake,
          elem: shot.elem, freeze: shot.freeze, burn: shot.burn,
          hx: clamp(ex - dir * 6, ex - 10, ex + 10), hy: ey
        });
      }
      const color = shot.kind === "fire" ? "#ff8a4a" : shot.kind === "ice" ? "#9fe8ff" : shot.kind === "ki" ? "#ffd75a" : shot.kind === "shell" ? "#ffb347" : "#b48cff";
      fxAt("flash", cx, cy, { r: shot.aoe * 0.55, c: "#ffffff" });
      fxAt("ring", cx, cy, { r0: 6, r1: shot.aoe * 0.8, c: color });
      fxAt("burst", cx, cy, { n: 16, c: color, sp: 200 });
      if (shot.kind === "fire") fxAt("flame", cx, cy - 10);
      vfxSpawn(shot.kind === "ki" ? "star_burst" : "impact_burst", cx, cy, { scale: shot.kind === "ki" ? 1.2 : 0.9 });
      shake(Math.max(shot.shake || 2, 3));
      game.hitStop = Math.max(game.hitStop, (shot.stop || 0.03) * FX_COMFORT.hitStop);
    } else if (shot.kind === "star" || shot.kind === "ki") {
      vfxSpawn("star_burst", cx, cy, { scale: shot.kind === "ki" ? 1.2 : 0.9 });
      fxAt("flash", cx, cy, { r: 8, c: "#79dfff" });
    } else if (shot.kind === "ice") {
      fxAt("ice", cx, cy);
    }
  }

  // ---------- 程序化特效层（game.fx） ----------
  const FX_DUR = { arc: 0.22, ring: 0.3, burst: 0.5, flash: 0.12, shock: 0.35, line: 0.16, flame: 0.5, ice: 0.6, crack: 1.6, boltfx: 0.25 };
  function fxAt(kind, x, y, o = {}) {
    game.fx.push({ kind, x, y, t: 0, dur: FX_DUR[kind] || 0.3, ...o });
  }
  function spawnFx(p, f) {
    const kind = f[0];
    if (kind === "line") {
      fxAt("line", centerX(p) + p.dir * f[1], p.y + f[2], { dx1: f[3], dy1: f[4], c: (f[5] || {}).c, w: (f[5] || {}).w, dir: p.dir });
      return;
    }
    const o = f[3] || {};
    fxAt(kind, centerX(p) + p.dir * f[1], p.y + f[2], { ...o, dir: p.dir });
  }
  function updateFx(dt) {
    for (const f of game.fx) f.t += dt;
    game.fx = game.fx.filter(f => f.t < f.dur);
  }
  function drawFx() {
    // 特效坐标本身就是缓冲像素（和 centerX / p.y 同一坐标系），数值不要再除以 PX，
    // 否则刀光半径只有设计值的一半，画面里几乎看不见。
    const S = v => Math.max(1, Math.round(v));
    for (const f of game.fx) {
      const q = clamp(f.t / f.dur, 0, 1);
      const bx = snap(f.x), by = snap(f.y);
      const dir = f.dir || 1;
      if (f.kind === "arc") {
        const r = S(f.r || 15);
        const a0 = (f.a0 ?? -70) * Math.PI / 180, a1 = (f.a1 ?? 70) * Math.PI / 180;
        const span = a1 - a0;
        const head = a0 + span * q;                       // 刀尖随进度扫过的角度
        const tail = Math.min(span, Math.PI * 1.05);      // 拖尾最长约 190°
        const n = Math.min(40, Math.max(12, Math.round(Math.abs(tail) * r / 1.4)));
        for (let k = 0; k <= n; k++) {
          const u = k / n;
          const a = head - tail * u;
          const rad = r * (1 - 0.06 * u);
          const alpha = (1 - u * 0.9) * (1 - q * 0.5);
          const px = bx + Math.round(dir * Math.cos(a) * rad);
          const py = by + Math.round(Math.sin(a) * rad);
          const thick = u < 0.22 ? 3 : 2;                 // 刀尖更厚的月牙截面
          rect(px, py, thick, 2, hexToRgba(f.c || "#fff2ad", alpha));
          if (u < 0.16) rect(px, py, 1, 2, hexToRgba("#ffffff", alpha * 0.9));
        }
      } else if (f.kind === "ring") {
        const rr = S((f.r0 || 4) + ((f.r1 || 20) - (f.r0 || 4)) * (1 - (1 - q) * (1 - q)));
        const c = hexToRgba(f.c || "#ffe9a8", 1 - q);
        for (let k = 0; k < 20; k++) {
          const a = k / 20 * Math.PI * 2;
          rect(bx + Math.round(Math.cos(a) * rr), by + Math.round(Math.sin(a) * rr * 0.7), 2, 2, c);
        }
      } else if (f.kind === "burst") {
        const n = f.n || 12, sp = f.sp || 180;
        for (let i = 0; i < n; i++) {
          const a = seeded(i * 7.13 + f.x * 0.37) * Math.PI * 2;
          const v = (0.4 + seeded(i * 3.7) * 0.6) * sp;
          const t = f.t;
          const px = snap(f.x + Math.cos(a) * v * t);
          const py = snap(f.y + Math.sin(a) * v * t + 300 * t * t);
          rect(px, py, 2, 2, hexToRgba(f.c || "#fff", (1 - q) * 0.95));
        }
      } else if (f.kind === "flash") {
        ctx.globalCompositeOperation = "lighter";
        blob(bx, by, S((f.r || 8) * (1 - q * 0.6)), S((f.r || 8) * 0.8 * (1 - q * 0.6)), hexToRgba(f.c || "#ffffff", (1 - q) * 0.8));
        ctx.globalCompositeOperation = "source-over";
      } else if (f.kind === "shock") {
        const rr = S((f.r || 20) * (0.2 + 0.8 * q));
        const c = hexToRgba(f.c || "#fff2ad", 1 - q);
        for (let k = 0; k <= 10; k++) {
          const a = Math.PI + k / 10 * Math.PI;
          rect(bx + Math.round(Math.cos(a) * rr), by + Math.round(Math.sin(a) * rr * 0.5), 2, 2, c);
        }
        rect(bx - rr, by - 1, 3, 2, c);
        rect(bx + rr - 3, by - 1, 3, 2, c);
      } else if (f.kind === "line") {
        const x1 = bx + dir * S(f.dx1 ?? 30), y1 = by + S(f.dy1 ?? 0);
        ctx.globalAlpha = 1 - q;
        pline(bx, by, x1, y1, (f.w || 2) + 1, "#ffffff");
        pline(bx, by, x1, y1, f.w || 2, f.c || "#bff8ee");
        ctx.globalAlpha = 1;
      } else if (f.kind === "flame") {
        for (let i = 0; i < 5; i++) {
          const t = (f.t + i * 0.1) % f.dur;
          const h2 = 4 - Math.round(t * 5);
          const px = snap(f.x + (seeded(i * 9.1) - 0.5) * 16);
          const py = snap(f.y - t * 42);
          const c = t < 0.16 ? "#fff2b0" : t < 0.33 ? "#ffb347" : "#ff7a2e";
          rect(px, py, 2, Math.max(1, h2), c);
          rect(px + 1, py - 1, 1, 1, "#fff2b0");
        }
      } else if (f.kind === "ice") {
        for (let i = 0; i < 4; i++) {
          const px = snap(f.x + (seeded(i * 5.3) - 0.5) * 20);
          const py = snap(f.y - f.t * 26 - i * 4);
          ctx.globalAlpha = 1 - q;
          rect(px, py - 1, 1, 3, "#bff8ee");
          rect(px - 1, py, 3, 1, "#7fdcff");
          rect(px, py, 1, 1, "#ffffff");
          ctx.globalAlpha = 1;
        }
      } else if (f.kind === "crack") {
        ctx.globalAlpha = 1 - q * 0.7;
        for (let i = 0; i < 5; i++) {
          const len = S(12 + seeded(i * 3.3) * 22);
          const side = i % 2 ? 1 : -1;
          const jx = side * (i + 1) * 0.8;
          pline(bx, by, bx + Math.round(side * len), by + Math.round((seeded(i * 7.7) - 0.5) * 6), 1, "#4a3028");
          pline(bx, by - 1, bx + Math.round(side * len), by - 1 + Math.round((seeded(i * 7.7) - 0.5) * 6), 1, hexToRgba(f.c || "#ffb347", 0.5));
        }
        ctx.globalAlpha = 1;
      } else if (f.kind === "boltfx") {
        const alpha = 1 - q;
        let px = bx, py = 30;
        ctx.globalAlpha = alpha;
        pline(px, py, px + Math.round((seeded(1) - 0.5) * 10), 60, 2, "#7fdcff");
        let prevX = px, prevY = py;
        for (let yy = 60; yy <= f.gy - 20; yy += 26) {
          const nx = bx + Math.round((seeded(yy) - 0.5) * 18);
          pline(prevX, prevY, nx, yy, 1, "#ffffff");
          prevX = nx; prevY = yy;
        }
        pline(prevX, prevY, bx, f.gy - 4, 1, "#ffffff");
        ctx.globalAlpha = alpha * 0.8;
        rect(bx - 6, f.gy - 6, 12, 4, "#9fe8ff");
        ctx.globalAlpha = 1;
      }
    }
  }
  // ---------- 场地效果（落雷 / 陨石 / 冰刺 / 光龙 / 量子爆弹 / 冲击波） ----------
  function spawnHazard(p, spec) {
    const [kind, o] = spec;
    const dir = p.dir;
    const gy = groundYUnder(p);
    if (kind === "bolt") game.hazards.push({ kind, ...o, i: 0, timer: 0, used: new Set(), px: centerX(p), gy });
    else if (kind === "meteor") game.hazards.push({ kind, ...o, i: 0, timer: 0, used: new Set(), px: centerX(p), gy });
    else if (kind === "pillar") game.hazards.push({ kind, ...o, i: 0, timer: 0, x0: centerX(p) + dir * 26, dir, gy });
    else if (kind === "serpent") game.hazards.push({ kind, ...o, x: centerX(p) + dir * 24, dir, y: gy - 36, t: 0, hits: new Map(), gy });
    else if (kind === "bomb") game.hazards.push({ kind, ...o, x: centerX(p), y: p.y + 10, vx: dir * 230, vy: -330, t: 0, gy });
    else if (kind === "nova") game.hazards.push({ kind, ...o, x: centerX(p), y: gy - 6, t: 0, hit: new Set(), gy });
  }

  function hazardDamage(enemy, mult, o = {}) {
    const dmg = attackBase() * mult * awakenMult() * comboBonus() * rand(0.9, 1.1);
    const dir = centerX(enemy) >= (o.fromX ?? centerX(game.player)) ? 1 : -1;
    hitEnemy(enemy, dmg, dir, { kb: o.kb ?? 90, up: o.up, down: o.down, stop: o.stop, shake: o.shake, elem: o.elem, freeze: o.freeze, burn: o.burn, shatter: o.shatter, tex: o.tex, crit: Math.random() < Math.min(0.85, heroClass().crit + gearTotals().crit) });
  }

  function updateHazards(dt) {
    for (const hz of game.hazards) {
      if (hz.kind === "bolt") {
        hz.timer += dt;
        while (hz.i < hz.n && hz.timer >= hz.i * (hz.every || 0.12)) {
          const rest = game.enemies.filter(e => e.active && !hz.used.has(e.id));
          const pool = rest.length ? rest : game.enemies.filter(e => e.active);
          const target = pool.length
            ? pool[Math.floor(Math.random() * Math.min(2, pool.length))]
            : null;
          const x = target ? centerX(target) : hz.px + rand(-220, 220);
          hz.used.add(target ? target.id : -hz.i);
          game.fx.push({ kind: "boltfx", x, y: 0, t: 0, dur: 0.25, gy: hz.gy });
          for (const enemy of game.enemies) {
            if (!enemy.active) continue;
            if (Math.abs(centerX(enemy) - x) > 16 + enemy.w / 2) continue;
            hazardDamage(enemy, hz.mult, { up: 130, stop: hz.stop, shake: hz.shake, elem: "light", tex: "spark_crit", fromX: x, kb: 60 });
          }
          shake(hz.shake || 3);
          playSound("skill");
          hz.i++;
        }
      } else if (hz.kind === "meteor") {
        hz.timer += dt;
        while (hz.i < hz.n && hz.timer >= hz.i * (hz.every || 0.2)) {
          const rest = game.enemies.filter(e => e.active && !hz.used.has(e.id));
          const pool = rest.length ? rest : game.enemies.filter(e => e.active);
          const target = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
          const x = target ? centerX(target) + rand(-30, 30) : hz.px + rand(-160, 160);
          hz.used.add(target ? target.id : -hz.i);
          game.hazards.push({ kind: "rock", x, y: -40, vy: 0, t: 0, gy: hz.gy, mult: hz.mult, r: hz.r, burn: hz.burn, stop: hz.stop, shake: hz.shake });
          hz.i++;
        }
      } else if (hz.kind === "rock") {
        hz.t += dt;
        hz.vy += 1600 * dt;
        hz.y += hz.vy * dt;
        if (hz.y >= hz.gy - 10) {
          for (const enemy of game.enemies) {
            if (!enemy.active) continue;
            if (Math.abs(centerX(enemy) - hz.x) > hz.r + enemy.w / 2 || centerY(enemy) < hz.gy - hz.r * 1.4) continue;
            hazardDamage(enemy, hz.mult, { up: 300, kb: 160, stop: hz.stop, shake: hz.shake, elem: "fire", burn: hz.burn, tex: "spark_crit" });
          }
          fxAt("shock", hz.x, hz.gy, { r: hz.r, c: "#ff8a4a" });
          fxAt("burst", hz.x, hz.gy - 14, { n: 22, c: "#ffb347", sp: 240 });
          fxAt("flame", hz.x, hz.gy - 16);
          vfxSpawn("impact_burst", hz.x, hz.gy - 10);
          vfxSpawn("impact_ring", hz.x, hz.gy - 12, { scale: 0.9 });
          shake(hz.shake || 5);
          game.hitStop = Math.max(game.hitStop, (hz.stop || 0.05) * FX_COMFORT.hitStop);
          hz.dead = true;
        }
      } else if (hz.kind === "pillar") {
        hz.timer += dt;
        while (hz.i < hz.n && hz.timer >= hz.i * (hz.every || 0.12)) {
          game.hazards.push({ kind: "spike", x: hz.x0 + hz.dir * hz.i * (hz.gap || 34), t: 0, gy: hz.gy, mult: hz.mult, freeze: hz.freeze, hit: false });
          hz.i++;
        }
      } else if (hz.kind === "spike") {
        hz.t += dt;
        if (!hz.hit && hz.t < 0.14) {
          hz.hit = true;
          for (const enemy of game.enemies) {
            if (!enemy.active) continue;
            if (Math.abs(centerX(enemy) - hz.x) > 14 + enemy.w / 2 || centerY(enemy) < hz.gy - 46) continue;
            hazardDamage(enemy, hz.mult, { up: 180, kb: 40, stop: 0.03, shake: 3, elem: "ice", freeze: hz.freeze, fromX: hz.x });
          }
          shake(3);
        }
        if (hz.t > 0.75) hz.dead = true;
      } else if (hz.kind === "serpent") {
        hz.t += dt;
        hz.x += hz.dir * hz.speed * dt;
        for (const enemy of game.enemies) {
          if (!enemy.active) continue;
          if (Math.abs(centerX(enemy) - hz.x) > 34 + enemy.w / 2 || Math.abs(centerY(enemy) - (hz.y + 16)) > 46) continue;
          const last = hz.hits.get(enemy.id) ?? -1;
          if (hz.t - last < (hz.every || 0.12)) continue;
          hz.hits.set(enemy.id, hz.t);
          hazardDamage(enemy, hz.mult, { up: 150, kb: 70, stop: 0.02, shake: 3, elem: "light", tex: "star_burst", fromX: hz.x - hz.dir * 30 });
          fxAt("flash", centerX(enemy), centerY(enemy), { r: 10, c: "#ffd75a" });
        }
        if (hz.t > (hz.life || 1.4) || hz.x < -60 || hz.x > ROOM_WIDTH + 60) {
          fxAt("burst", hz.x, hz.y + 16, { n: 30, c: "#ffd75a", sp: 240 });
          vfxSpawn("star_burst", hz.x, hz.y + 16, { scale: 1.3 });
          hz.dead = true;
        }
      } else if (hz.kind === "bomb") {
        hz.t += dt;
        hz.vy += 1200 * dt;
        hz.x += hz.vx * dt;
        hz.y += hz.vy * dt;
        if (hz.y >= hz.gy - 6) {
          hz.y = hz.gy - 6;
          hz.vy = -Math.abs(hz.vy) * 0.42;
          hz.vx *= 0.7;
          if (Math.abs(hz.vy) < 80) hz.vy = 0;
        }
        if (hz.t > (hz.fuse || 0.9)) {
          for (const enemy of game.enemies) {
            if (!enemy.active) continue;
            if (Math.hypot(centerX(enemy) - hz.x, centerY(enemy) - (hz.gy - 30)) > hz.r + enemy.w / 2) continue;
            hazardDamage(enemy, hz.mult, { up: 380, kb: 260, stop: hz.stop, shake: hz.shake, elem: "fire", tex: "impact_burst" });
          }
          fxAt("shock", hz.x, hz.gy, { r: hz.r * 0.7, c: "#ffb347" });
          fxAt("ring", hz.x, hz.gy - 20, { r0: 8, r1: hz.r * 0.8, c: "#ffcf5a" });
          fxAt("burst", hz.x, hz.gy - 20, { n: 44, c: "#ffb347", sp: 320 });
          fxAt("flame", hz.x, hz.gy - 24);
          vfxSpawn("impact_burst", hz.x, hz.gy - 20, { scale: 1.6 });
          vfxSpawn("impact_burst", hz.x, hz.gy - 20, { scale: 1.2 });
          vfxSpawn("impact_ring", hz.x, hz.gy - 20, { scale: 1.5 });
          if (hz.flash) game.flashWhite = Math.max(game.flashWhite, hz.flash);
          if (hz.slow) game.slowmo = Math.max(game.slowmo, hz.slow);
          shake(hz.shake || 12);
          game.hitStop = Math.max(game.hitStop, (hz.stop || 0.14) * FX_COMFORT.hitStop);
          playSound("boss");
          hz.dead = true;
        }
      } else if (hz.kind === "nova") {
        hz.t += dt;
        const q = clamp(hz.t / 0.42, 0, 1);
        const front = (1 - (1 - q) * (1 - q)) * hz.r;
        for (const enemy of game.enemies) {
          if (!enemy.active || hz.hit.has(enemy.id)) continue;
          if (Math.abs(centerX(enemy) - hz.x) > front) continue;
          hz.hit.add(enemy.id);
          hazardDamage(enemy, hz.mult, { up: 300, kb: 200, stop: 0.04, shake: 4, tex: "spark_crit", fromX: hz.x });
        }
        if (hz.t > 0.5) hz.dead = true;
      }
    }
    game.hazards = game.hazards.filter(hz => !hz.dead && !(hz.kind === "bolt" && hz.i >= hz.n) && !(hz.kind === "meteor" && hz.i >= hz.n) && !(hz.kind === "pillar" && hz.i >= hz.n && !game.hazards.some(o => o.kind === "spike")));
  }

  function drawHazards() {
    for (const hz of game.hazards) {
      if (hz.kind === "rock") {
        const bx = snap(hz.x), by = snap(hz.y);
        rect(bx - 4, by - 5, 8, 8, "#6b5c4e");
        rect(bx - 2, by - 4, 4, 3, "#a89784");
        ctx.globalCompositeOperation = "lighter";
        blob(bx, by - 8, 6, 5, "rgba(255,140,60,0.4)");
        rect(bx - 1, by - 10, 2, 3, "#ffb347");
        ctx.globalCompositeOperation = "source-over";
      } else if (hz.kind === "spike") {
        const grow = clamp(hz.t / 0.12, 0, 1);
        const shrink = hz.t > 0.45 ? clamp((0.75 - hz.t) / 0.3, 0, 1) : 1;
        const hgt = Math.round(34 * grow * shrink);
        if (hgt < 1) continue;
        const bx = snap(hz.x), gy = snap(hz.gy);
        for (let i = 0; i < hgt; i++) {
          const wdt = Math.max(1, Math.round(10 * (1 - i / hgt)));
          rect(bx - (wdt >> 1), gy - i, wdt, 1, i % 3 === 0 ? "#dff6ff" : "#9fd8f0");
        }
        rect(bx, gy - hgt, 1, 2, "#ffffff");
        ctx.globalCompositeOperation = "lighter";
        rect(bx - 6, gy - 6, 12, 6, "rgba(160,220,255,0.25)");
        ctx.globalCompositeOperation = "source-over";
      } else if (hz.kind === "bomb") {
        const bx = snap(hz.x), by = snap(hz.y);
        const blink = Math.floor(hz.t * (6 + hz.t * 10)) % 2;
        rect(bx - 4, by - 4, 8, 8, "#2a2226");
        rect(bx - 3, by - 3, 3, 3, "#4a3a40");
        rect(bx - 1, by - 6, 2, 2, blink ? "#ff5a4a" : "#ffd0c0");
        ctx.globalCompositeOperation = "lighter";
        blob(bx, by - 6, 5, 3, `rgba(255,90,74,${0.2 + 0.3 * (blink ? 1 : 0)})`);
        ctx.globalCompositeOperation = "source-over";
      } else if (hz.kind === "serpent") {
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 9; i++) {
          const sx = hz.x - hz.dir * i * 9;
          const sy = hz.y + 16 + Math.sin(game.time * 10 - i * 0.8) * 5;
          const r = 7 - (i >> 1);
          const bx = snap(sx), by = snap(sy);
          blob(bx, by, r, Math.max(2, r - 1), `rgba(255,215,90,${0.7 - i * 0.06})`);
          if (i % 2 === 0) rect(bx - 1, by - 1, 2, 2, "#fffbe6");
        }
        const hx = snap(hz.x), hy = snap(hz.y + 16);
        // 龙首：角 + 眼 + 张口
        rect(hx - 3, hy - 8, 2, 4, "#ffd75a");
        rect(hx + 2, hy - 8, 2, 4, "#ffd75a");
        rect(hx - 4, hy - 3, 9, 6, "#ffd75a");
        rect(hx - 4, hy - 3, 9, 1, "#fffbe6");
        const eye = Math.floor(game.time * 8) % 2 ? "#ffffff" : "#ff8a4a";
        rect(hz.dir > 0 ? hx + 2 : hx - 3, hy - 2, 2, 2, eye);
        rect(hz.dir > 0 ? hx + 4 : hx - 6, hy + 1, 3, 1, "#fffbe6");
        ctx.globalCompositeOperation = "source-over";
      }
    }
  }

  // ---------- 转职 / 觉醒 ----------
  // 转职可选项：只看等级 = 已解锁（用于提示）；ready 再看金币 = 按钮可点
  function advanceOptions() {
    const cls = heroClass();
    const out = [];
    for (const id of cls.next) {
      const t = CLASSES[id];
      if (game.hero.level >= (t.req || 1)) out.push({ id, name: t.name, ready: game.gold >= (t.cost || 0) });
    }
    if (cls.tier === 2 && !game.hero.awaken && game.hero.level >= AWAKEN_LEVEL)
      out.push({ id: "awaken", name: "觉醒", ready: game.gold >= AWAKEN_COST });
    return out;
  }
  function advanceUnlocked() { return advanceOptions().length > 0; }
  function advanceReady() { return advanceOptions().some(o => o.ready); }

  function advanceClass(id) {
    const target = CLASSES[id];
    const hero = game.hero;
    if (!target) return;
    if (game.mode !== "town") { addMessage("回到城镇后再转职吧。", "info"); return; }
    if (target.tier !== heroClass().tier + 1 || !heroClass().next.includes(id)) { addMessage("只能转职为当前职业的进阶方向。", "bad"); return; }
    if (hero.level < (target.req || 1)) { addMessage(`转职需要角色等级 Lv.${target.req}。`, "bad"); return; }
    if (game.gold < (target.cost || 0)) { addMessage(`转职需要 ${target.cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= target.cost || 0;
    const from = heroClass();
    hero.cls = id;
    applyTraining();
    const p = game.player;
    p.hp = p.maxHp;
    p.mp = p.maxMp;
    p.ghosts = [];
    p.move = null;
    game.flashWhite = 0.3;
    game.slowmo = 0.5;
    game.banner = { text: `转职 · ${target.name}`, t: 1.6, maxT: 1.6, color: target.color, big: true };
    burst(centerX(p), centerY(p), target.color, 30);
    vfxSpawn("witch_ring", centerX(p), centerY(p));
    vfxSpawn("star_burst", centerX(p), centerY(p), { scale: 1.4 });
    addMessage(`★ 转职成功！你从「${from.name}」成为了「${target.name}」——${target.title}。`, "rare");
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }

  // 同阶职业切换：转职后想换流派时不必重开档，保留等级 / 装备 / 觉醒
  function switchClass(id) {
    const hero = game.hero;
    const target = CLASSES[id];
    const from = heroClass();
    if (!target || id === hero.cls) return;
    if (game.mode !== "town") { addMessage("回到城镇后再切换职业吧。", "info"); return; }
    if (from.tier < 1) { addMessage("先在职业页完成第一次转职。", "info"); return; }
    if (target.tier !== from.tier) { addMessage("只能在同阶职业之间切换。", "bad"); return; }
    if (hero.level < (target.req || 1)) { addMessage(`切换需要角色等级 Lv.${target.req}。`, "bad"); return; }
    if (game.gold < SWITCH_COST) { addMessage(`职业切换需要 ${SWITCH_COST} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= SWITCH_COST;
    hero.cls = id;
    applyTraining();
    const p = game.player;
    p.hp = p.maxHp;
    p.mp = p.maxMp;
    p.ghosts = [];
    p.move = null;
    game.flashWhite = 0.25;
    game.slowmo = 0.4;
    game.banner = { text: `职业切换 · ${target.name}`, t: 1.4, maxT: 1.4, color: target.color, big: true };
    burst(centerX(p), centerY(p), target.color, 24);
    vfxSpawn("witch_ring", centerX(p), centerY(p));
    addMessage(`职业切换：从「${from.name}」转为「${target.name}」——${target.title}。等级、装备与觉醒状态保留。`, "rare");
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }

  function awakenHero() {
    const hero = game.hero;
    const cls = heroClass();
    if (hero.awaken) return;
    if (game.mode !== "town") { addMessage("回到城镇后再觉醒吧。", "info"); return; }
    if (hero.level < AWAKEN_LEVEL) { addMessage(`觉醒需要角色等级 Lv.${AWAKEN_LEVEL}。`, "bad"); return; }
    if (game.gold < AWAKEN_COST) { addMessage(`觉醒需要 ${AWAKEN_COST} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= AWAKEN_COST;
    hero.awaken = true;
    applyTraining();
    const p = game.player;
    p.hp = p.maxHp;
    p.mp = p.maxMp;
    game.flashWhite = 0.4;
    game.slowmo = 0.8;
    game.zoom = 0.1;
    game.banner = { text: `觉醒 · ${cls.name}`, t: 2, maxT: 2, color: "#ffd75a", big: true };
    burst(centerX(p), centerY(p), "#ffd75a", 40);
    vfxSpawn("witch_ring", centerX(p), centerY(p), { scale: 1.3 });
    vfxSpawn("impact_burst", centerX(p), centerY(p));
    addMessage(`★ ${cls.name} 觉醒！技能伤害 +25%、冷却 -15%，身披金环。`, "rare");
    playSound("victory");
    panelDirty = true;
    saveGame();
  }

  // ---------- 角色面板（侧栏 HTML） ----------
  function heroHTML() {
    const hero = game.hero;
    const cls = heroClass();
    const p = game.player;
    const xpPct = Math.min(100, Math.round(hero.xp / heroXpNeed() * 100));
    let html = `<div class="hero-card"><img src="${heroPortrait(hero.cls)}" alt="${cls.name}"><div><strong style="color:${cls.color}">${cls.name}${hero.awaken ? " · 觉醒" : ""}</strong><small>${cls.title}</small><p>${cls.desc}</p></div></div>`;
    html += `<div class="hero-stats">
      <div><em>等级</em><span>Lv.${hero.level} <i class="xp"><b style="width:${xpPct}%"></b></i></span></div>
      <div><em>生命</em><span>${Math.ceil(p.hp)}/${p.maxHp}</span></div>
      <div><em>法力</em><span>${Math.floor(p.mp)}/${p.maxMp}</span></div>
      <div><em>攻击基数</em><span>${Math.round(attackBase())}${hero.awaken ? " ×1.25" : ""}</span></div>
      <div><em>暴击</em><span>${Math.round(Math.min(0.85, cls.crit + gearTotals().crit) * 100)}%</span></div>
      <div><em>移速</em><span>${Math.round(p.speed || cls.speed)}</span></div>
    </div>`;
    html += `<h3 class="sub-heading">技能</h3><div class="skill-list">`;
    const rows = [
      ...cls.combo.map(id => [MOVES[id], "J 连段"]),
      [MOVES[cls.air], "空中 J"],
      ...cls.skills.map(id => [MOVES[id], `键位 ${MOVES[id].key.toUpperCase()}`])
    ];
    for (const [m, key] of rows) {
      const meta = [
        m.mp ? `法力 ${m.mp}` : "",
        m.hp ? `生命 ${Math.round(m.hp * 100)}%` : "",
        `冷却 ${(m.cd || m.dur).toFixed(1)}s`
      ].filter(Boolean).join(" · ");
      html += `<div class="skill-row"><kbd>${key}</kbd><div><strong>${m.name}${m.ult ? " <em class='ult-tag'>必杀</em>" : ""}</strong><small>${meta}</small><p>${m.desc || "普攻连段的一式。"}</p></div></div>`;
    }
    html += `</div>`;
    if (game.dungeon?.iso) html += `<p class="panel-note">斜俯视地牢中：J 普攻（拳师 / 剑士按职业连段逐帧出招，枪手 / 法师发射弹丸）· Shift 闪避 · Q 守式；K / L / U / O = 裂空斩 / 回旋斩 / 星辉波 / 守护领域。</p>`;
    if ((game.hero.bossSkills || []).length) html += `<p class="panel-note">已领悟 Boss 技能 ${game.hero.bossSkills.length} 个，按 C 键释放（「饰品」页可切换出战）。</p>`;
    if (cls.next.length) {
      html += `<h3 class="sub-heading">转职 <em>Lv.${cls.next.map(id => CLASSES[id].req).join(" / ")} 解锁</em></h3>`;
      for (const id of cls.next) {
        const t = CLASSES[id];
        const eligible = hero.level >= (t.req || 1) && game.gold >= (t.cost || 0);
        html += `<div class="adv-card"><img src="${heroPortrait(id)}" alt="${t.name}"><div><strong style="color:${t.color}">${t.name}</strong><small>${t.title}</small><p>${t.desc}</p><small>需要 Lv.${t.req}${t.cost ? ` · ${t.cost} 金币` : " · 免费"}</small></div><button type="button" data-action="advance" data-cls="${id}" ${eligible ? "" : "disabled"}>转职</button></div>`;
      }
    } else if (cls.tier === 2 && !hero.awaken) {
      const eligible = hero.level >= AWAKEN_LEVEL && game.gold >= AWAKEN_COST;
      html += `<h3 class="sub-heading">觉醒</h3><div class="adv-card"><img src="${heroPortrait(hero.cls)}" alt=""><div><strong style="color:#ffd75a">觉醒 · ${cls.name}</strong><p>技能伤害 +25%、冷却 -15%，身披金环。</p><small>需要 Lv.${AWAKEN_LEVEL} · ${AWAKEN_COST} 金币</small></div><button type="button" data-action="awaken" ${eligible ? "" : "disabled"}>觉醒</button></div>`;
    } else if (hero.awaken) {
      html += `<h3 class="sub-heading">觉醒完成</h3><div class="empty-state">金环加身，技能全面强化。</div>`;
    }
    // 已转职后：允许在同阶职业之间自由切换（保留等级 / 装备 / 觉醒）
    if (cls.tier >= 1) {
      const alts = Object.entries(CLASSES).filter(([id, t]) => id !== hero.cls && t.tier === cls.tier);
      if (alts.length) {
        html += `<h3 class="sub-heading">职业切换 <em>同阶 · ${SWITCH_COST} 金币</em></h3><div class="switch-list">`;
        for (const [id, t] of alts) {
          const eligible = hero.level >= (t.req || 1) && game.gold >= SWITCH_COST;
          html += `<div class="switch-row" style="border-left-color:${t.color}"><img src="${heroPortrait(id)}" alt="${t.name}"><div class="switch-info"><strong style="color:${t.color}">${t.name}</strong><small>${t.title} · Lv.${t.req || 1}</small></div><button type="button" data-action="switch-class" data-cls="${id}" class="pixel-button small"${eligible ? "" : " disabled"}>切换 ${SWITCH_COST}</button></div>`;
        }
        html += `</div><p class="panel-note">转职后仍可在同阶职业间切换，等级、装备、觉醒与已学技能全部保留。</p>`;
      }
    }
    return html;
  }

  // ---------- 战斗 HUD：技能栏 / 连击 / 技能横幅 ----------
  function drawCombatHud() {
    if (game.mode !== "dungeon") return;
    const p = game.player;
    const cls = heroClass();
    // ---- 参考设计：左下 FOCUS 菱形仪 + 右侧姿态动作纵列 + 底部武器/生命条 ----
    const focus = p.focus || { v: 0, ult: 0 };
    const fullFocus = focus.v >= 100;
    const ulting = focus.ult > 0;
    // 右侧动作纵列：攻式 / 守式 / 回避 / 究极 + 技能键
    const entries = [
      { glyph: "J", name: "攻式", color: "#fff0bd", cd: 0, dim: false },
      { glyph: "Q", name: "守式", color: p.guard ? "#9fd6ea" : "#c2ad86", cd: 0, dim: false, active: p.guard },
      { glyph: "SH", name: "回避", color: "#c2ad86", cd: p.dodgeCd / 0.7, dim: false },
      { glyph: "R", name: ulting ? "究极中" : "究极", color: "#ffd75a", cd: 0, dim: !fullFocus && !ulting, pulse: fullFocus && !ulting }
    ];
    if (game.dungeon?.iso && window.MDIso?.skillBar) {
      entries.push(...window.MDIso.skillBar());
    } else {
      for (const key of ["k", "l", "u", "o"]) {
        const id = cls.skills.find(mid => MOVES[mid].key === key);
        entries.push({ glyph: key.toUpperCase(), name: id ? MOVES[id].name : "—", color: id && MOVES[id].ult ? "#ffd75a" : cls.color, cd: id ? (p.cds[key] || 0) / (MOVES[id].cd || 1) : 0, dim: id ? p.mp < MOVES[id].mp : true });
      }
    }
    // 领悟的 Boss 技能：C 键释放当前选中的那一发
    const learned = game.hero.bossSkills || [];
    if (learned.length) {
      const bsId = learned[((game.activeBossSkill || 0) % learned.length + learned.length) % learned.length];
      if (bsId && MOVES[bsId]) entries.push({ glyph: "C", name: MOVES[bsId].name, color: "#d69aff", cd: (p.cds.c || 0) / (MOVES[bsId].cd || 1), dim: p.mp < MOVES[bsId].mp });
    }
    // 右侧键位纵列：复古金属键帽，按下 / 激活时点亮
    const colX = BW - 25;
    let ey = 72;
    for (const e of entries) {
      const y = ey + (e.pulse ? Math.round(Math.sin(game.time * 8)) : 0);
      const act = !!e.active || (e.key === "r" && (fullFocus || ulting));
      rect(colX + 1, y + 2, 20, 14, "rgba(0,0,0,0.5)");
      rect(colX, y, 20, 15, "#0b0906");
      rect(colX, y, 20, 1, act ? "#ffe6ae" : "#6d5b3d");
      rect(colX + 1, y + 1, 18, 11, e.dim ? "#221c13" : "#3b3324");
      rect(colX + 1, y + 1, 18, 1, act ? "#d2a45a" : "#564a35");
      rect(colX + 1, y + 12, 18, 2, "#191309");
      text(e.glyph, colX + 10, y + 2, e.dim ? "#6a86a8" : e.color, 10, "center", "#080604");
      rect(colX + 8, y + 12, 4, 1, e.dim ? "#3a4560" : e.color);
      if (e.cd > 0.02) {
        ctx.globalAlpha = 0.72;
        rect(colX + 1, y + 1 + 11 - Math.round(11 * Math.min(1, e.cd)), 18, Math.round(11 * Math.min(1, e.cd)), "rgba(10,8,16,0.92)");
        ctx.globalAlpha = 1;
      }
      if (act) box(colX - 1, y - 1, 22, 17, "rgba(255,224,160,0.55)");
      ey += 17;
    }
    // 左下 FOCUS 菱形仪：命中 / 守式 / 完美闪避积攒，满百按 R 解放究极
    const fcx = 34, fcy = 233, fr = 14;
    const fscale = fullFocus && !ulting ? 1 + Math.sin(game.time * 7) * 0.05 : 1;
    ctx.save();
    ctx.translate(fcx, fcy);
    ctx.scale(fscale, fscale);
    if (fullFocus && !ulting) {
      // 满百时的柔光外溢，提示可解放但不遮画面
      ctx.globalCompositeOperation = "lighter";
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 26);
      glow.addColorStop(0, "rgba(255,215,90,0.22)");
      glow.addColorStop(1, "rgba(255,215,90,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
    const diaPath = () => { ctx.beginPath(); ctx.moveTo(0, -fr); ctx.lineTo(fr, 0); ctx.lineTo(0, fr); ctx.lineTo(-fr, 0); ctx.closePath(); };
    diaPath(); ctx.fillStyle = "rgba(10,8,16,0.78)"; ctx.fill();
    ctx.save();
    diaPath(); ctx.clip();
    const fh = Math.round(2 * fr * clamp(focus.v / 100, 0, 1));
    if (fh > 0) rect(-fr, fr - fh, 2 * fr, fh, ulting ? "#ffe98a" : fullFocus ? "#ffd75a" : "#c9a53a");
    ctx.restore();
    diaPath(); ctx.strokeStyle = ulting ? "#ffe98a" : fullFocus ? "#ffd75a" : "#8a7440"; ctx.lineWidth = 1; ctx.stroke();
    text(String(Math.round(focus.v)), 0, -6, fullFocus || ulting ? "#ffe98a" : "#fff0bd", 11, "center", "rgba(0,0,0,0.6)");
    ctx.restore();
    text(ulting ? "究极" : "FOCUS", fcx, fcy + fr + 2, ulting ? "#ffe98a" : "#c2ad86", 10, "center");
    // 底部中央：武器名 + 生命条（参考《月瘴症》护行剑 · HP 95/100）
    const barW = 118, barX = BW / 2 - 20;
    const lowHp = p.hp <= p.maxHp * 0.3;
    text(activeWeapon().name, barX - 6, 241, "#ffe9a8", 12, "right", "rgba(0,0,0,0.7)");
    bar(barX, 244, barW, 6, Math.max(0, p.hp / p.maxHp), lowHp ? "#ff6a5a" : C.hp, C.hpDark);
    text(`HP ${Math.max(0, Math.ceil(p.hp))}/${p.maxHp}`, barX + barW + 6, 241, lowHp ? "#ff9a8a" : "#f7ead0", 10, "left", "rgba(0,0,0,0.7)");
    // 第一次下本 / 每次重新进本的前 10 秒：把核心交互手势打在画面上，避免“只会平A”
    const tutorialAge = game.dungeon?.tutorialAt !== undefined ? game.time - game.dungeon.tutorialAt : 99;
    if (game.dungeon && game.dungeon.room === 0 && tutorialAge < 8) {
      const alpha = (tutorialAge > 6.5 ? clamp((8 - tutorialAge) / 1.5, 0, 1) : 1) * 0.9;
      ctx.globalAlpha = alpha;
      const tw = 300;
      plate(BW / 2 - tw / 2, 96, tw, 30);
      if (game.dungeon.iso) {
        text("WASD 八方向走位 · J 普攻（近战连段 / 远程射击）", BW / 2, 99, "#fff0bd", 12, "center");
        text("Shift 闪避；敌人亮红光时闪避触发完美反击", BW / 2, 112, C.uiMuted, 12, "center");
      } else {
        text("J×3 连斩 · S+J 上挑 · 空中 J 追击", BW / 2, 99, "#fff0bd", 12, "center");
        text("Shift 闪避；敌人亮红光时闪避触发完美反击", BW / 2, 112, C.uiMuted, 12, "center");
      }
      ctx.globalAlpha = 1;
    }
    if (game.combo && game.combo.n >= 2) {
      const rank = comboRank();
      const color = COMBO_RANK_COLORS[rank] || "#fff0bd";
      const jitter = game.combo.t > 2.34 ? Math.round(Math.sin(game.time * 42)) : 0;
      text(String(game.combo.n), BW - 46 + jitter, 78, color, 24, "right", "rgba(0,0,0,0.6)");
      text("HIT", BW - 12, 90, "#ffe9a8", 12, "right", "rgba(0,0,0,0.6)");
      if (rank) text(rank, BW - 12, 74, color, 24, "right", "rgba(0,0,0,0.6)");
    }
    if (game.banner) {
      const b = game.banner;
      ctx.globalAlpha = clamp(b.t / 0.35, 0, 1);
      const y = 186;
      if (b.big) {
        rect(110, y - 5, 260, 2, b.color);
        rect(110, y + 21, 260, 2, b.color);
        rect(104, y, 4, 18, b.color);
        rect(372, y, 4, 18, b.color);
      }
      text(b.text, BW / 2, y, b.color, 24, "center", "rgba(0,0,0,0.6)");
      if (b.big) text("· 必杀 ·", BW / 2, y + 22, "#ffe9a8", 12, "center");
      ctx.globalAlpha = 1;
    }
  }

  // =====================================================================
  //  城镇建设系统（玩法数据全部在 game.town）
  //  - 地块 / 设施目录 / 组合 / 等级常量见文件头部；
  //  - 设施绘制函数在渲染层之后的「城镇建设：设施绘制」区，坐标为缓冲像素；
  //  - 拆除返还 50%；建造期间不能互动；人气 = 设施 + 组合 + 经营行为。
  // =====================================================================
  const townHotspots = [];

  function defaultBonus() {
    return { rate: 1, buy: 0, shelf: 0, inv: 0, potion: 1, farm: 2, guildSpeed: 1, loot: 0, request: 1, recruit: 1, forge: 1, build: 1, popGain: 1, price: 1, gameQuality: 0 };
  }

  function defaultStudio() {
    return { staff: [], project: null, releases: [], fans: 0, reviews: [], awards: [], handhelds: 0 };
  }

  function normalizeStudio(saved) {
    const studio = defaultStudio();
    if (!saved || typeof saved !== "object") return studio;
    return {
      ...studio,
      ...saved,
      staff: Array.isArray(saved.staff) ? saved.staff.filter(member => member && typeof member === "object").slice(0, STUDIO_MAX_STAFF) : [],
      project: saved.project && typeof saved.project === "object" ? saved.project : null,
      releases: Array.isArray(saved.releases) ? saved.releases.filter(release => release && typeof release === "object").slice(0, 30) : [],
      fans: Math.max(0, Number(saved.fans) || 0),
      reviews: Array.isArray(saved.reviews) ? saved.reviews.slice(-20) : [],
      awards: Array.isArray(saved.awards) ? saved.awards.slice(-20) : [],
      handhelds: Math.max(0, Number(saved.handhelds) || 0)
    };
  }

  function createTownState() {
    return {
      sites: {},             // 地块 id -> { type, state: "building" | "done", timer }
      placing: null,         // 正在选址的设施类型
      earned: 0,             // 动态人气（成交 / 通关 / 委托……）
      rank: 0,
      bonus: defaultBonus(),
      research: [],
      knownCombos: [],
      potionStock: { heal: 0, mana: 0, timer: 0, cycle: 0 },
      bakery: { ready: 0 },
      farm: { ready: 0 },
      guild: { level: 1, delivery: [], request: null, requestCooldown: false },
      adventurers: [],
      candidates: [],
      training: 0,
      residents: [],
      milestones: [],
      event: null,
      hotItems: [],
      social: { partnerId: null, weddingDone: false, style: null, partnerX: 690 },
      studio: defaultStudio(),
      uiClock: 0
    };
  }

  function siteState(id) { return game.town.sites[id] || null; }
  function hasBuilding(type) { return Object.values(game.town.sites).some(state => state.type === type && state.state === "done"); }
  function siteOfType(type) {
    return SITES.find(site => { const state = siteState(site.id); return state && state.type === type && state.state === "done"; }) || null;
  }
  function builtCount() { return Object.values(game.town.sites).filter(state => state.state === "done").length; }
  function freeSites() { return SITES.filter(site => !site.fixed && !siteState(site.id)); }
  function townBonuses() { return game.town.bonus; }
  function isNight() { return game.dayClock / 120 > 0.72; }
  function inventoryCapacity() { return 24 + game.town.bonus.inv; }
  function shelfCapacity() { return SHOP_TIERS[game.shopTier].slots + game.town.bonus.shelf; }
  function gearCost(item) { return Math.round(item.cost * game.town.bonus.forge); }
  function buildCost(type) { return Math.round(BUILDINGS[type].cost * game.town.bonus.build); }
  function trainingCost() { return Math.round((60 + game.town.training * 30) * (1 - 0.15 * (trainingLevel() - 1))); }
  function guildSlots() { return 1 + game.town.guild.level + ((siteOfType("guild")?.level || 1) - 1) + ((siteOfType("guild")?.floors || 1) >= 2 ? 1 : 0); }
  function guildUpgradeCost() { return [0, 300, 600][game.town.guild.level] || 0; }
  function damageMultiplier() {
    const heroBonus = 1 + (game.hero.level - 1) * 0.04;
    return (game.player.buff > 0 ? 1.1 + 0.05 * springLevel() : 1) * heroBonus;
  }
  function lootShift() { return isNight() ? 12 + game.town.bonus.loot * 6 : 0; }

  // ---------- 相邻组合 / 人气 / 城镇等级 ----------
  function occupiedType(site) {
    const state = siteState(site.id);
    if (state) return state.state === "done" ? state.type : null;
    return site.fixed ? site.type : null;
  }
  function activeCombos() {
    const result = [];
    for (let i = 0; i < SITES.length - 1; i++) {
      const left = occupiedType(SITES[i]);
      const right = occupiedType(SITES[i + 1]);
      if (!left || !right) continue;
      for (const combo of COMBOS) {
        if ((combo.a === left && combo.b === right) || (combo.a === right && combo.b === left)) {
          result.push({ ...combo, sites: [SITES[i].id, SITES[i + 1].id] });
        }
      }
    }
    return result;
  }
  function townPopularity() {
    let pop = game.town.earned;
    for (const state of Object.values(game.town.sites)) {
      if (state.state !== "done") continue;
      pop += Math.round(BUILDINGS[state.type].pop * (1 + 0.5 * ((state.level || 1) - 1)));
      const fl = state.floors || 1;
      if (fl > 1) {
        const def = floorDef(state.type);
        for (let n = 2; n <= fl; n++) pop += def?.["f" + n]?.pop || 0;
      }
    }
    for (const combo of activeCombos()) pop += combo.bonus.pop || 0;
    if (game.town.research.includes("architecture")) pop += 10;
    return Math.round(pop);
  }
  function townRank() {
    const pop = townPopularity();
    let rank = 0;
    for (let i = 0; i < RANKS.length; i++) if (pop >= RANKS[i].pop) rank = i;
    return rank;
  }
  function recalcTown() {
    const town = game.town;
    const bonus = defaultBonus();
    for (const state of Object.values(town.sites)) {
      if (state.state !== "done") continue;
      const lv = state.level || 1;
      if (state.type === "bakery") bonus.rate *= 0.85;
      if (state.type === "fountain") bonus.buy += 0.06 * lv;
      if (state.type === "stall") bonus.shelf += 2 * lv;
      if (state.type === "warehouse") bonus.inv += 12 * lv;
      if (state.type === "guild") { bonus.guildSpeed *= 1 + 0.1 * (lv - 1); bonus.request *= 1 + 0.15 * (lv - 1); }
      if (state.type === "goldenHall") { bonus.shelf += 4; bonus.price += 0.1; }
      const fl = state.floors || 1;
      if (fl > 1) {
        if (state.type === "potion") { if (fl >= 2) bonus.potion *= 1.4; if (fl >= 3) bonus.potion *= 1.25; }
        if (state.type === "warehouse") { if (fl >= 2) bonus.inv += 10; if (fl >= 3) bonus.price += 0.05; }
        if (state.type === "guild") { if (fl >= 2) bonus.request *= 1.1; if (fl >= 3) bonus.guildSpeed *= 1.1; }
        if (state.type === "studio" && fl >= 2) bonus.gameQuality += 0.3;
      }
    }
    for (const id of town.research) {
      if (id === "herbal") bonus.potion *= 2;
      if (id === "metallurgy") bonus.forge *= 0.75;
      if (id === "marketing") bonus.buy += 0.1;
      if (id === "architecture") bonus.build *= 0.8;
      if (id === "agronomy") bonus.farm += 2;
      if (id === "tactics") bonus.guildSpeed *= 1.4;
      if (id === "planning") bonus.popGain *= 1.25;
    }
    for (const combo of activeCombos()) {
      const b = combo.bonus;
      if (b.rate) bonus.rate *= b.rate;
      bonus.buy += b.buy || 0;
      bonus.shelf += b.shelf || 0;
      bonus.farm += b.farm || 0;
      bonus.guildSpeed *= b.guildSpeed || 1;
      bonus.loot += b.loot || 0;
      bonus.request *= b.request || 1;
      bonus.recruit *= b.recruit || 1;
      bonus.potion *= b.potion || 1;
    }
    const event = TOWN_EVENTS.find(item => town.event && item.id === town.event.id);
    if (event) {
      if (event.mods.rate) bonus.rate *= event.mods.rate;
      if (event.mods.buy) bonus.buy += event.mods.buy;
      if (event.mods.loot) bonus.loot += event.mods.loot;
      if (event.mods.price) bonus.price *= event.mods.price;
      if (event.mods.farm) bonus.farm += event.mods.farm;
    }
    bonus.rate *= Math.pow(0.97, Math.max(0, town.residents.length - 2));
    if (town.social.partnerId) bonus.rate *= 0.95;
    const previous = town.rank;
    town.rank = townRank();
    bonus.rate *= RANKS[town.rank].rate;
    bonus.buy += RANKS[town.rank].buy;
    town.bonus = bonus;
    if (town.rank > previous && game.mode !== "title") {
      addMessage(`城镇升级！星落镇成为了「${RANKS[town.rank].name}」：客流更快，顾客更阔绰。`, "good");
      window.Story?.on?.("rankUp", { rank: town.rank });   // 剧情钩子：城镇升级台词 / 第三章
      burst(game.player.x + 14, game.player.y - 10, "#ffd75a", 30);
      playSound("upgrade");
      panelDirty = true;
    }
  }
  function earnPopularity(amount) {
    game.town.earned += amount * game.town.bonus.popGain;
    recalcTown();
  }

  // ---------- 养成：设施升级 / 居民 / 每日事件 / 里程碑 ----------
  function upgradeCost(siteId) {
    const state = siteState(siteId);
    if (!state) return 0;
    return Math.round(BUILDINGS[state.type].cost * (state.level >= 2 ? 2.8 : 1.6) * game.town.bonus.build);
  }
  function upgradeBuilding(siteId) {
    const state = siteState(siteId);
    if (!state || state.state !== "done") return;
    if ((state.level || 1) >= 3) { addMessage("这座设施已是最高等级。", "info"); return; }
    const cost = upgradeCost(siteId);
    if (game.gold < cost) { addMessage(`升级需要 ${cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= cost;
    state.level = (state.level || 1) + 1;
    recalcTown();
    questProgress("build");
    addMessage(`${BUILDINGS[state.type].name} 升级到 Lv.${state.level}！效果全面增强。`, "good");
    const site = siteById(siteId);
    burst(site.x + site.w / 2, 400, "#ffd75a", 20);
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }
  // ---------- 楼层加盖：费用 = 造价 ×1.8（→2F）/ ×3.2（→3F），吃建筑学折扣 ----------
  function addFloor(siteId) {
    const state = siteState(siteId);
    const site = siteById(siteId);
    if (!state || !site || state.state !== "done") return;
    const def = floorDef(state.type);
    if (!def) { addMessage("这种设施是露天结构，没法往上盖。", "info"); return; }
    const floors = state.floors || 1;
    if (floors >= def.max) { addMessage("已经盖到顶层啦。", "info"); return; }
    if (state.floorState === "building") { addMessage("楼上正在施工，稍等一下。", "info"); return; }
    const cost = floorCost(siteId);
    if (game.gold < cost) { addMessage(`加盖第 ${floors + 1} 层需要 ${cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= cost;
    state.floorState = "building";
    state.floorTimer = FLOOR_BUILD_TIME[floors + 1] || 10;
    addMessage(`${BUILDINGS[state.type].name} 开始加盖第 ${floors + 1} 层（${state.floorTimer} 秒）。`, "info");
    burst(site.x + site.w / 2, 380, "#e8c775", 14);
    playSound("build");
    panelDirty = true;
    saveGame();
  }
  function finishFloor(siteId) {
    const state = siteState(siteId);
    const site = siteById(siteId);
    if (!state || !site) return;
    state.floors = (state.floors || 1) + 1;
    state.floorState = "idle";
    state.floorTimer = 0;
    recalcTown();
    questProgress("build");
    const def = floorDef(state.type);
    const unlock = def?.["f" + state.floors];
    addMessage(`${BUILDINGS[state.type].name} 盖到了 ${state.floors} 层！${unlock ? `解锁「${unlock.name}」：${unlock.desc}` : "楼上住进了新居民。"}`, "good");
    window.Story?.on?.("build", { type: state.type, floor: state.floors });   // 剧情钩子：加盖台词
    burst(site.x + site.w / 2, 360, "#8ef0bd", 24);
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }
  function springLevel() { return siteOfType("spring")?.level || 1; }
  function trainingLevel() { return siteOfType("training")?.level || 1; }
  function researchCost(entry) {
    const lib = siteOfType("library");
    const discount = 0.1 * ((lib?.level || 1) - 1) + ((lib?.floors || 1) >= 2 ? 0.15 : 0);
    return Math.round(entry.cost * (1 - discount));
  }
  function residentTarget() { return Math.min(14, 2 + Math.floor(townPopularity() / 45) + extraFloorCount()); }
  function moveInResidents() {
    const town = game.town;
    let moved = 0;
    while (town.residents.length < residentTarget()) {
      const used = new Set([...town.residents.map(resident => resident.name), ...town.adventurers.map(adv => adv.name)]);
      const pool = ADV_NAMES.filter(name => !used.has(name));
      if (!pool.length) break;
      town.residents.push({
        id: uid++, name: pool[randi(0, pool.length - 1)],
        x: rand(150, TOWN_WIDTH - 150), targetX: rand(150, TOWN_WIDTH - 150), dir: 1, walk: 0, wait: rand(0.5, 3),
        z: rand(-14, 30),
        color: choose(["#a9806a", "#6e94a9", "#8f7ab0", "#a98f52", "#6f9a7e", "#a96e6e", "#72947f"]),
        hair: choose(["#543e39", "#e1c07a", "#754e38", "#3e4c68", "#8a6a4a"])
      });
      moved++;
    }
    if (moved) {
      addMessage(`${moved} 位新居民搬进了星落镇，现在共有 ${town.residents.length} 位居民。`, "good");
      earnPopularity(2 * moved);
    }
  }
  function updateResidents(dt) {
    for (const resident of game.town.residents) {
      if (resident.wait > 0) { resident.wait -= dt; continue; }
      const dx = resident.targetX - resident.x;
      if (Math.abs(dx) < 6) {
        resident.wait = rand(1.5, 4);
        resident.targetX = clamp(resident.x + rand(-220, 220), 40, TOWN_WIDTH - 60);
      } else {
        resident.dir = dx > 0 ? 1 : -1;
        resident.x += resident.dir * 40 * dt;
        resident.walk += dt * 7;
      }
    }
  }
  function rollDailyEvent() {
    const town = game.town;
    // 固定节日节拍：6 天赶集、12 天丰收祭、15 天灯会；其余日子维持 55% 随机
    const day = game.day;
    const fixed = day % 15 === 0 ? "lantern" : day % 12 === 5 ? "harvest" : day % 6 === 0 ? "market" : null;
    const event = fixed
      ? TOWN_EVENTS.find(item => item.id === fixed)
      : Math.random() < 0.55 ? choose(TOWN_EVENTS) : null;
    if (event) {
      town.event = { id: event.id, name: event.name, desc: event.desc };
      addMessage(`今日事件：「${event.name}」— ${event.desc}`, "rare");
      if (event.festival) game.banner = { text: `节日 · ${event.name}`, t: 1.8, maxT: 1.8, color: "#ffd75a", big: true };
    } else town.event = null;
  }
  // 每日热销：从常见战利品里抽 2 种，卖它们有溢价与人气加成
  function rollHotItems() {
    const pool = [...ITEMS[0], ...ITEMS[1], ...ITEMS[2]];
    const names = [];
    let guard = 0;
    while (names.length < 2 && guard++ < 40) {
      const name = choose(pool).name;
      if (!names.includes(name)) names.push(name);
    }
    game.town.hotItems = names;
    if (names.length) addMessage(`今日热销：${names.join("、")}（售价 +30%，人气 +2）。`, "good");
  }
  function starTowerBlessing() {
    if (!hasBuilding("starTower")) return;
    const blessings = [
      { text: "星愿：银色星光洒进钱袋，获得 150 金币", apply: () => { game.gold += 150; } },
      { text: "星愿：小镇名声传得更远，人气 +12", apply: () => earnPopularity(12) },
      { text: "星愿：星辰刻印在身，3 分钟伤害 +15%", apply: () => { game.player.buff = Math.max(game.player.buff, 180); } },
      { text: "星愿：药水铺的大锅咕嘟作响，治疗与法力药水各 +2", apply: () => { game.potions.heal = Math.min(99, game.potions.heal + 2); game.potions.mana = Math.min(99, game.potions.mana + 2); } }
    ];
    const blessing = choose(blessings);
    blessing.apply();
    addMessage(`星之塔的${blessing.text}`, "rare");
    panelDirty = true;
  }
  function checkMilestones() {
    const town = game.town;
    for (const milestone of MILESTONES) {
      if (town.milestones.includes(milestone.id)) continue;
      if (!milestone.done(game)) continue;
      town.milestones.push(milestone.id);
      if (milestone.reward.gold) game.gold += milestone.reward.gold;
      if (milestone.reward.pop) earnPopularity(milestone.reward.pop);
      addMessage(`达成里程碑「${milestone.name}」— ${milestone.desc}！奖励 ${milestone.reward.gold || 0} 金币${milestone.reward.pop ? ` 与 ${milestone.reward.pop} 人气` : ""}。`, "gold");
      window.Story?.on?.("milestone", { name: milestone.name });   // 剧情钩子：里程碑趣评
      playSound("victory");
      panelDirty = true;
      break;
    }
  }

  // ---------- 建造 / 拆除 ----------
  function canBuild(type) {
    const info = BUILDINGS[type];
    if (!info) return { ok: false, reason: "未知设施" };
    if (type !== "garden" && hasBuilding(type)) return { ok: false, reason: "已建造" };
    if (game.town.rank < info.rank - 1) return { ok: false, reason: `需要「${RANKS[info.rank - 1].name}」` };
    if (game.gold < buildCost(type)) return { ok: false, reason: "金币不足" };
    if (!freeSites().length) return { ok: false, reason: "没有空地" };
    return { ok: true, reason: "" };
  }
  function startPlacing(type) {
    const status = canBuild(type);
    if (!status.ok) { addMessage(`无法建造 ${BUILDINGS[type]?.name || ""}：${status.reason}。`, "bad"); playSound("empty"); return; }
    game.town.placing = type;
    game.activeTab = "build";
    game.panelOpen = true;
    panelDirty = true;
    addMessage(`选择一块高亮的空地建造「${BUILDINGS[type].name}」，按 ESC 取消。`, "info");
    playSound("ui");
  }
  function placeBuilding(siteId, type = game.town.placing) {
    const site = siteById(siteId);
    if (!site || site.fixed || siteState(siteId) || !type) return false;
    const status = canBuild(type);
    if (!status.ok) { addMessage(`无法建造：${status.reason}。`, "bad"); playSound("empty"); game.town.placing = null; panelDirty = true; return false; }
    game.gold -= buildCost(type);
    game.town.sites[siteId] = { type, state: "building", timer: BUILDINGS[type].time, level: 1, floors: 1, floorState: "idle", floorTimer: 0 };
    game.town.placing = null;
    addMessage(`${BUILDINGS[type].name} 开始建造（${BUILDINGS[type].time} 秒）。`, "info");
    burst(site.x + site.w / 2, 430, "#e8c775", 14);
    playSound("build");
    panelDirty = true;
    saveGame();
    return true;
  }
  function finishBuilding(siteId) {
    const state = siteState(siteId);
    const site = siteById(siteId);
    if (!state || !site) return;
    state.state = "done";
    if (state.type === "bakery") game.town.bakery.ready = Math.min(3, game.town.bakery.ready + 1);
    if (state.type === "guild") { generateCandidates(); generateRequest(); }
    recalcTown();
    questProgress("build");
    addMessage(`建造完成：${BUILDINGS[state.type].name}！${BUILDINGS[state.type].desc}`, "good");
    window.Story?.on?.("build", { type: state.type });   // 剧情钩子：建造台词
    burst(site.x + site.w / 2, 380, "#8ef0bd", 24);
    playSound("upgrade");
    announceCombos();
    panelDirty = true;
    saveGame();
  }
  function announceCombos() {
    for (const combo of activeCombos()) {
      if (game.town.knownCombos.includes(combo.name)) continue;
      game.town.knownCombos.push(combo.name);
      addMessage(`组合发动：「${combo.name}」— ${combo.desc}`, "rare");
      window.Story?.on?.("combo", { name: combo.name });   // 剧情钩子：组合台词
    }
    if (game.town.knownCombos.length > 40) game.town.knownCombos.splice(0, 20);
  }
  function demolish(siteId) {
    const state = siteState(siteId);
    const site = siteById(siteId);
    if (!state || !site || site.fixed) return;
    const refund = Math.floor(BUILDINGS[state.type].cost * 0.5);
    delete game.town.sites[siteId];
    game.gold += refund;
    if (state.type === "guild") {
      game.town.adventurers = [];
      game.town.candidates = [];
      game.town.guild.request = null;
    }
    recalcTown();
    addMessage(`已拆除${BUILDINGS[state.type].name}，返还 ${refund} 金币。`, "info");
    burst(site.x + site.w / 2, 420, "#a58a78", 12);
    panelDirty = true;
    saveGame();
  }

  // ---------- 游戏公司：开发 / 发售 / 反馈 ----------
  function defaultStudio() {
    return {
      fans: 0,
      staff: [],
      project: null,
      releases: [],
      switchRateBonus: 0,
      consolesSold: 0,
      petition: null,
      reviewLog: [],
      awardDay: 0,
      awards: []
    };
  }
  function normalizeStudio(saved) {
    const st = defaultStudio();
    if (!saved || typeof saved !== "object") return st;
    st.fans = Math.max(0, Number(saved.fans) | 0);
    st.switchRateBonus = clamp(Number(saved.switchRateBonus) || 0, 0, 0.15);
    st.consolesSold = Math.max(0, Number(saved.consolesSold) | 0);
    st.awardDay = Math.max(0, Number(saved.awardDay) | 0);
    st.staff = Array.isArray(saved.staff) ? saved.staff.slice(0, STUDIO_MAX_STAFF).filter(m => m && typeof m === "object" && typeof m.name === "string").map(m => ({
      name: String(m.name).slice(0, 8),
      role: STUDIO_ROLES.includes(m.role) ? m.role : "程序",
      skill: clamp(Number(m.skill) | 0 || 1, 1, 3)
    })) : [];
    st.project = saved.project && typeof saved.project === "object" && saved.project.phase
      ? {
          sizeId: String(saved.project.sizeId || "small"),
          genreId: clamp(saved.project.genreId | 0, 0, STUDIO_GENRES.length - 1),
          themeId: clamp(saved.project.themeId | 0, 0, STUDIO_THEMES.length - 1),
          daysLeft: Math.max(0, Number(saved.project.daysLeft) | 0),
          totalDays: Math.max(1, Number(saved.project.totalDays) | 0),
          points: Math.max(0, Number(saved.project.points) | 0),
          phase: saved.project.phase === "polish" ? "polish" : "dev",
          name: String(saved.project.name || "《新游戏》").slice(0, 16)
        }
      : null;
    st.releases = Array.isArray(saved.releases) ? saved.releases.filter(r => r && typeof r.name === "string").slice(0, 8).map(r => ({
      itemUid: Number(r.itemUid) | 0,
      name: String(r.name).slice(0, 20),
      stars: clamp(Number(r.stars) | 0 || 3, 1, 5),
      quality: clamp(Number(r.quality) || 3, 0, 5),
      day: Math.max(1, Number(r.day) | 0),
      age: Math.max(0, Number(r.age) | 0),
      sold: Math.max(0, Number(r.sold) | 0),
      revenue: Math.max(0, Number(r.revenue) | 0),
      price: Math.max(1, Number(r.price) | 0 || 80),
      master: Boolean(r.master)
    })) : [];
    st.petition = saved.petition && typeof saved.petition.text === "string"
      ? { text: String(saved.petition.text).slice(0, 40), count: clamp(Number(saved.petition.count) | 0, 0, 9) }
      : null;
    st.reviewLog = Array.isArray(saved.reviewLog) ? saved.reviewLog.slice(0, 6).filter(r => r && typeof r.text === "string").map(r => ({
      text: String(r.text).slice(0, 60),
      stars: clamp(Number(r.stars) | 0 || 3, 1, 5),
      day: Math.max(1, Number(r.day) | 0)
    })) : [];
    st.awards = Array.isArray(saved.awards) ? saved.awards.slice(0, 12).filter(a => a && typeof a.name === "string").map(a => ({
      name: String(a.name).slice(0, 20),
      game: String(a.game || "").slice(0, 20),
      day: Math.max(1, Number(a.day) | 0)
    })) : [];
    return st;
  }
  function hasStudio() { return hasBuilding("studio"); }
  function studioLevel() { return siteOfType("studio")?.level || 1; }
  // 掌机持有率 = 镇上原本就有的老掌机（随城镇等级提升）+ 你实际卖出去的每一台
  // 这样「购买程度」才会随着 NPC 一台台买走而肉眼可见地涨，不再是卡住不动的数字
  function switchOwnedShare() {
    const sold = Math.max(0, Number(game.town.studio?.consolesSold) || 0);
    return sold / Math.max(24, cityPopulation());
  }
  function switchRate() {
    const base = [0.05, 0.10, 0.16, 0.22][game.town.rank] || 0.05;
    return clamp(base + switchOwnedShare() * 0.6 + (game.town.studio.switchRateBonus || 0), 0, 0.85);
  }
  function cityPopulation() { return 12 + game.town.residents.length * 8 + game.town.adventurers.length * 5; }
  function studioHireCost() { return 150 + game.town.studio.staff.length * 50; }
  function staffDevPerDay() { return game.town.studio.staff.length * 4 + game.town.studio.staff.reduce((sum, m) => sum + m.skill, 0) * 2; }
  function genreTrend(genre) { return 0.8 + ((game.day * 13 + genre.base * 7) % 50) / 100; }
  function themeUnlocked(theme) { return theme.boss ? game.bestClear >= 1 : game.stats.kills >= theme.need; }
  function hireStaff() {
    const st = game.town.studio;
    if (!hasStudio()) return;
    if (st.staff.length >= STUDIO_MAX_STAFF) { addMessage("团队满员了（上限 4 人）。", "info"); return; }
    const cost = studioHireCost();
    if (game.gold < cost) { addMessage(`招募需要 ${cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= cost;
    const member = { name: choose(ADV_NAMES), role: choose(STUDIO_ROLES), skill: randi(1, 3) };
    st.staff.push(member);
    addMessage(`${member.role} ${member.name} 加入了工作室（技能 Lv.${member.skill}）！`, "good");
    playSound("pickup");
    panelDirty = true;
    saveGame();
  }
  function startProjectPlan(sizeId) {
    game.studioPlan = { ...(game.studioPlan || { genreId: 0, themeId: 0 }), sizeId };
    panelDirty = true;
  }
  function pickGenre(index) {
    game.studioPlan = { ...(game.studioPlan || { sizeId: "small", themeId: 0 }), genreId: clamp(index | 0, 0, STUDIO_GENRES.length - 1) };
    panelDirty = true;
  }
  function pickTheme(index) {
    const theme = STUDIO_THEMES[clamp(index | 0, 0, STUDIO_THEMES.length - 1)];
    if (!theme || !themeUnlocked(theme)) { addMessage(`题材还没解锁：${theme ? theme.reqText : ""}。`, "bad"); return; }
    game.studioPlan = { ...(game.studioPlan || { sizeId: "small", genreId: 0 }), themeId: clamp(index | 0, 0, STUDIO_THEMES.length - 1) };
    panelDirty = true;
  }
  function confirmProject() {
    const st = game.town.studio;
    const plan = game.studioPlan || (game.studioPlan = { sizeId: "small", genreId: 0, themeId: 0 });
    const size = STUDIO_SIZES.find(s => s.id === plan.sizeId) || STUDIO_SIZES[0];
    const genre = STUDIO_GENRES[clamp(plan.genreId | 0, 0, STUDIO_GENRES.length - 1)];
    const theme = STUDIO_THEMES[clamp(plan.themeId | 0, 0, STUDIO_THEMES.length - 1)];
    if (!size || !genre || !theme) return;
    if (st.project) { addMessage("已经有一个项目在做了。", "info"); return; }
    if (st.staff.length < 1) { addMessage("先招募至少 1 名团队成员再立项。", "bad"); playSound("empty"); return; }
    if (game.gold < size.cost) { addMessage(`立项需要 ${size.cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= size.cost;
    st.project = {
      sizeId: size.id,
      genreId: clamp(plan.genreId | 0, 0, STUDIO_GENRES.length - 1),
      themeId: clamp(plan.themeId | 0, 0, STUDIO_THEMES.length - 1),
      daysLeft: size.days,
      totalDays: size.days,
      points: 0,
      phase: "dev",
      name: `《${theme.name}》`
    };
    addMessage(`立项成功！开始开发 ${st.project.name}（${size.name} · ${genre.name}，周期 ${size.days} 天）。`, "good");
    playSound("ui");
    panelDirty = true;
    saveGame();
  }
  function computeQuality(plan, polishBonus) {
    const genre = STUDIO_GENRES[clamp(plan.genreId | 0, 0, STUDIO_GENRES.length - 1)];
    const size = STUDIO_SIZES.find(s => s.id === plan.sizeId) || STUDIO_SIZES[0];
    const theme = STUDIO_THEMES[clamp(plan.themeId | 0, 0, STUDIO_THEMES.length - 1)] || STUDIO_THEMES[0];
    const staffSkill = game.town.studio.staff.reduce((sum, m) => sum + m.skill, 0);
    const base = plan.points * 0.35 + genre.base * 0.3 + staffSkill * 0.15 + polishBonus + theme.bonus
      + (plan.fixPetition ? 0.3 : 0) + (townBonuses().gameQuality || 0);
    return clamp(base * genreTrend(genre), 0, size.cap * (studioLevel() >= 3 ? 1.1 : 1));
  }
  function starsFromQuality(q) {
    const table = q >= 4.5 ? [60, 30, 8, 2, 0] : q >= 3.5 ? [25, 40, 25, 8, 2] : q >= 2.5 ? [8, 25, 40, 20, 7] : [2, 12, 32, 34, 20];
    let roll = Math.random() * 100;
    for (let i = 0; i < table.length; i++) {
      if (roll < table[i]) return 5 - i;
      roll -= table[i];
    }
    return 1;
  }
  function polishAndRelease(grade) {
    const st = game.town.studio;
    const p = st.project;
    if (!p || p.phase !== "polish") return;
    const costs = [0, 300, 800];
    const cost = costs[grade] || 0;
    if (game.gold < cost) { addMessage(`打磨需要 ${cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= cost;
    let bonus = [0, 0.5, 1][grade] || 0;
    if (grade >= 1 && st.petition) {
      bonus += 0.3;
      addMessage("打磨方案采纳了玩家请愿的反馈！", "good");
      st.petition = null;
    }
    const quality = computeQuality(p, bonus);
    const stars = clamp(starsFromQuality(quality), 1, 5);
    const size = STUDIO_SIZES.find(s => s.id === p.sizeId) || STUDIO_SIZES[0];
    const theme = STUDIO_THEMES[clamp(p.themeId | 0, 0, STUDIO_THEMES.length - 1)] || STUDIO_THEMES[0];
    const price = Math.max(10, Math.round(size.price * (1 + Math.max(0, quality - 2) * 0.3)));
    const item = { uid: uid++, name: `《${theme.name}》`, icon: "cartridge", rarity: stars >= 5 ? 3 : stars >= 4 ? 2 : stars >= 3 ? 1 : 0, base: price };
    st.releases.unshift({
      itemUid: item.uid, name: item.name, stars, quality: Math.round(quality * 10) / 10,
      day: game.day, age: 0, sold: 0, revenue: 0, price, master: false
    });
    if (st.releases.length > 8) st.releases.length = 8;
    st.fans += size.fans;
    if (game.shelf.length < shelfCapacity()) {
      game.shelf.push({ id: uid++, item, factor: 1, price: item.base });
      addMessage(`新作发售：${item.name}（${"★".repeat(stars)}${"☆".repeat(5 - stars)}）已上架，粉丝 +${size.fans}！`, "gold");
      window.Story?.on?.("release", { name: item.name, stars });   // 剧情钩子：发售趣评
    } else {
      game.inventory.push(item);
      addMessage(`新作发售：${item.name}（${"★".repeat(stars)}${"☆".repeat(5 - stars)}）！货架已满，卡带放进背包了。`, "gold");
    }
    st.project = null;
    earnPopularity(6);
    playSound("rare");
    panelDirty = true;
    saveGame();
  }
  function stockSwitch() {
    if (game.shelf.some(entry => entry.item.name === "Switch 掌机")) { addMessage("货架上已经有一台 Switch 了，先等顾客买走。", "info"); return; }
    if (game.gold < 990) { addMessage("进货一台 Switch 需要 990 金币。", "bad"); playSound("empty"); return; }
    if (game.shelf.length >= shelfCapacity()) { addMessage("货架已满，先腾个位置。", "bad"); playSound("empty"); return; }
    game.gold -= 990;
    const item = { uid: uid++, name: "Switch 掌机", icon: "console", rarity: 2, base: 1800 };
    game.shelf.push({ id: uid++, item, factor: 1, price: item.base });
    addMessage("Switch 掌机已进货并上架（售价 1800）。屋顶带蓝色掌机标识的顾客会专门进店问货。", "good");
    playSound("ui");
    panelDirty = true;
    saveGame();
  }
  function studioOnShelfSale(item) {
    const st = game.town.studio;
    if (!st) return;
    if (item.name === "Switch 掌机") {
      const before = switchRate();
      st.consolesSold++;
      st.fans += 1;
      const after = switchRate();
      earnPopularity(3);
      addMessage(`城民抱回了 Switch 掌机！掌机持有率 ${Math.round(before * 100)}% → ${Math.round(after * 100)}%，工作室多了 1 位玩家。`, "good");
      panelDirty = true;
      saveGame();
      return;
    }
    const release = st.releases.find(r => r.itemUid === item.uid);
    if (release) {
      release.sold++;
      release.revenue += Math.round(item.base * townBonuses().price);
      st.fans += 2;
      earnPopularity(2);
      addMessage(`城民买走了 ${item.name}，粉丝 +2！`, "good");
    }
  }
  function studioDaily() {
    if (!hasStudio()) return;
    const st = game.town.studio;
    // 项目推进
    if (st.project && st.project.phase === "dev") {
      st.project.points += staffDevPerDay();
      st.project.daysLeft -= 1;
      if (st.project.daysLeft <= 0) {
        st.project.phase = "polish";
        addMessage(`${st.project.name} 开发完成！选择打磨方案后即可发售。`, "good");
      }
    }
    // 卡带被动销量（城民掌机玩家）
    const pop = cityPopulation();
    let salesToday = 0;
    for (const rel of st.releases) {
      rel.age += 1;
      if (rel.age > STUDIO_HEAT.length) continue;
      const heat = STUDIO_HEAT[rel.age - 1];
      const units = Math.round(pop * switchRate() * (0.4 + rel.stars / 5) * heat * (0.35 + 0.15 * studioLevel()) * 0.25);
      if (units <= 0) continue;
      const price = Math.round(rel.price * (rel.master ? 2 : 1) * townBonuses().price);
      const revenue = units * price;
      game.gold += revenue;
      rel.sold += units;
      rel.revenue += revenue;
      st.fans += Math.max(1, Math.round(units * 0.5));
      earnPopularity(Math.min(3, Math.ceil(units / 3)));
      salesToday += units;
    }
    if (salesToday > 0) addMessage(`掌机玩家今天买走了 ${salesToday} 份卡带，工作室入账颇丰。`, "gold");
    // 每日反馈
    const active = st.releases.filter(r => r.age <= STUDIO_HEAT.length);
    if (active.length && Math.random() < 0.5) {
      const rel = choose(active);
      const good = rel.stars >= 3 ? Math.random() < 0.75 : Math.random() < 0.35;
      const text = choose(good ? STUDIO_REVIEWS_GOOD : STUDIO_REVIEWS_BAD);
      const stars = good ? Math.max(3, rel.stars) : Math.max(1, rel.stars - 2);
      st.reviewLog.unshift({ text, stars, day: game.day });
      if (st.reviewLog.length > 6) st.reviewLog.length = 6;
      if (good) {
        st.fans += 2;
        addMessage(`粉丝来信：${text}`, "good");
      } else {
        st.petition = st.petition && st.petition.text === text ? st.petition : { text, count: 0 };
        st.petition.count++;
        addMessage(st.petition.count >= 2 ? `玩家请愿：${text}——下次开发记得回应！` : `粉丝来信：${text}`, "info");
      }
    }
    // 季度颁奖（每 30 天）
    if (game.day - st.awardDay >= 30) {
      st.awardDay = game.day;
      const best = st.releases.filter(r => !r.master).sort((a, b) => b.quality - a.quality)[0];
      if (best && best.quality >= 3.5) {
        best.master = true;
        const name = choose(STUDIO_AWARDS);
        st.awards.unshift({ name, game: best.name, day: game.day });
        if (st.awards.length > 12) st.awards.length = 12;
        game.gold += 300;
        addMessage(`颁奖：${best.name} 获得「${name}」！神作卡带价格翻倍，奖金 300 金币。`, "rare");
        playSound("rare");
      }
    }
    panelDirty = true;
    saveGame();
  }

  // ---------- 每日与产出 ----------
  function updateTownBuildings(dt) {
    const town = game.town;
    for (const [id, state] of Object.entries(town.sites)) {
      if (state.state !== "building") continue;
      state.timer -= dt;
      if (state.timer <= 0) finishBuilding(id);
    }
    for (const [id, state] of Object.entries(town.sites)) {
      if (state.floorState !== "building") continue;
      state.floorTimer -= dt;
      if (state.floorTimer <= 0) finishFloor(id);
    }
    if (hasBuilding("potion")) {
      const stock = town.potionStock;
      const level = siteOfType("potion")?.level || 1;
      stock.timer += dt;
      const interval = (30 / town.bonus.potion) * [1, 0.75, 0.55][level - 1];
      const cap = 2 + level + ((siteOfType("potion")?.floors || 1) >= 3 ? 2 : 0);
      if (stock.timer >= interval) {
        stock.timer -= interval;
        if (stock.cycle % 2 === 0) stock.heal = Math.min(cap, stock.heal + 1);
        else stock.mana = Math.min(cap, stock.mana + 1);
        stock.cycle++;
        addMessage(stock.cycle % 2 ? "药水铺酿好了 1 瓶治疗药水。" : "药水铺酿好了 1 瓶法力药水。", "info");
      }
    }
    for (const adv of town.adventurers) updateAdventurer(adv, dt);
    updateResidents(dt);
    const partner = partnerNpc();
    if (partner && !game.wedding) {
      const targetX = game.player.x + (game.player.dir > 0 ? -34 : 34);
      const dx = targetX - game.town.social.partnerX;
      if (Math.abs(dx) > 8) game.town.social.partnerX += (dx > 0 ? 1 : -1) * Math.min(95, Math.abs(dx) * 2) * dt;
    }
    town.uiClock += dt;
    if (town.uiClock >= 1) {
      town.uiClock = 0;
      checkMilestones();
      if (game.panelOpen && ["build", "guild", "research", "studio"].includes(game.activeTab)) panelDirty = true;
    }
  }
  function onNewDay() {
    const town = game.town;
    // 昨日营收总结：让每一天都有看得见的赚钱反馈
    const totalRevenue = game.stats.revenue || 0;
    const dayRevenue = Math.max(0, totalRevenue - (game.stats.lastRevenue || 0));
    game.stats.lastRevenue = totalRevenue;
    game.stats.todaySales = 0;
    // 守护纪年：每过一天推进一年；第 300 年进入终章
    if (!game.legend) game.legend = { year: GUARD_START_YEAR, cycle: 1, completed: false, introShown: true };
    if (!game.legend.completed) {
      game.legend.year = Math.min(GUARD_END_YEAR, game.legend.year + 1);
      addMessage(`守护第 ${game.legend.year} 年 · 星落镇的清晨照常到来。`, "info");
      if (game.legend.year % 3 === 0) {
        const gift = choose(["bread", "heal", "mana", "gold"]);
        if (gift === "bread") { game.bread = Math.min(99, game.bread + 2); addMessage("镇民把刚出炉的面包放在你门口（面包 +2）。", "good"); }
        else if (gift === "heal") { game.potions.heal = Math.min(99, game.potions.heal + 1); addMessage("黛拉塞给你一瓶热汤（治疗药水 +1）。", "good"); }
        else if (gift === "mana") { game.potions.mana = Math.min(99, game.potions.mana + 1); addMessage("露娜留给你一瓶月露（魔力药水 +1）。", "good"); }
        else { game.gold += 30; addMessage("门口的罐子里多了 30 枚铜币，不知道是谁放的。", "gold"); }
      }
      if (game.legend.year >= GUARD_END_YEAR) { startEnding(); return; }
    }
    if (Math.random() < 0.72) addMessage(choose(WARM_MOMENTS), "good");
    if (dayRevenue > 0) {
      const rebate = Math.round(dayRevenue * 0.08);
      game.gold += rebate;
      earnPopularity(2);
      gainHeroXp(15);
      addMessage(`昨日店铺营收 ${dayRevenue} 金币（累计 ${totalRevenue}）→ 商会返点 ${rebate} 金币、人气 +2、经验 +15。`, "gold");
    }
    rollDailyEvent();
    rollHotItems();
    window.Story?.on?.("newDay", { day: game.day, event: town.event?.name || "" });   // 剧情钩子：每日问候/彩蛋
    recalcTown();
    if (hasBuilding("bakery")) {
      const level = siteOfType("bakery")?.level || 1;
      const floorBonus = (siteOfType("bakery")?.floors || 1) >= 2 ? 1 : 0;
      const eventMods = TOWN_EVENTS.find(item => town.event && item.id === town.event.id)?.mods || {};
      town.bakery.ready = Math.min(2 + level + floorBonus, town.bakery.ready + level + floorBonus + (eventMods.bakery || 0));
      addMessage(`面包房烤好了新鲜的蜂蜜面包（今天共 ${town.bakery.ready} 个）。`, "good");
    }
    if (hasBuilding("farm")) {
      const level = siteOfType("farm")?.level || 1;
      town.farm.ready = Math.min(8 + 2 * (level - 1), town.farm.ready + town.bonus.farm + (level - 1));
      addMessage(`农田里的星落小麦成熟了（${town.farm.ready} 份）。`, "good");
    }
    studioDaily();
    moveInResidents();
    starTowerBlessing();
    const partner = partnerNpc();
    if (partner) {
      const gifts = [
        () => { const gold = randi(20, 60); game.gold += gold; return `一份 ${gold} 金币的零花钱`; },
        () => { game.potions.heal = Math.min(99, game.potions.heal + 1); return "一瓶治疗药水"; },
        () => { game.bread = Math.min(99, game.bread + 1); return "一个蜂蜜面包"; }
      ];
      addMessage(`${partner.name}：早上好，亲爱的！这是送给你的${choose(gifts)()}。`, "good");
    }
    generateCandidates();
    if (town.guild.requestCooldown) {
      town.guild.requestCooldown = false;
      generateRequest();
    }
    panelDirty = true;
  }
  function collectPotions() {
    const stock = game.town.potionStock;
    if (stock.heal + stock.mana <= 0) { addMessage("药水铺还在酿造，稍后再来。", "info"); return; }
    game.potions.heal += stock.heal;
    game.potions.mana += stock.mana;
    addMessage(`领取了治疗药水 ×${stock.heal}、法力药水 ×${stock.mana}（地下城按 1 / 2 使用）。`, "good");
    stock.heal = 0;
    stock.mana = 0;
    playSound("pickup");
    panelDirty = true;
    saveGame();
  }
  function collectBakery() {
    const town = game.town;
    if (town.bakery.ready <= 0) { addMessage("面包房今天已经售罄，明天清晨再来。", "info"); return; }
    game.bread += town.bakery.ready;
    addMessage(`领取了蜂蜜面包 ×${town.bakery.ready}（按 3 食用，回复 30 生命）。`, "good");
    town.bakery.ready = 0;
    playSound("pickup");
    panelDirty = true;
    saveGame();
  }
  function harvestFarm() {
    const town = game.town;
    if (town.farm.ready <= 0) { addMessage("小麦还在生长，明天再来看看。", "info"); return; }
    const space = inventoryCapacity() - game.inventory.length;
    if (space <= 0) { addMessage("背包已满，无法收获。", "bad"); playSound("empty"); return; }
    const count = Math.min(space, town.farm.ready);
    for (let i = 0; i < count; i++) game.inventory.push({ uid: uid++, name: "星落小麦", icon: "wheat", rarity: 0, base: 24 });
    town.farm.ready -= count;
    addMessage(`收获星落小麦 ×${count}，可以上架出售。`, "good");
    playSound("pickup");
    panelDirty = true;
    saveGame();
  }
  function usePotion(kind) {
    const p = game.player;
    if (game.mode === "dead" || game.paused) return;
    if (game.potions[kind] <= 0) { addMessage(kind === "heal" ? "没有治疗药水了，去药水铺领取吧。" : "没有法力药水了。", "bad"); playSound("empty"); return; }
    if (kind === "heal" && p.hp >= p.maxHp) { addMessage("生命已满。", "info"); return; }
    if (kind === "mana" && p.mp >= p.maxMp) { addMessage("法力已满。", "info"); return; }
    game.potions[kind]--;
    if (kind === "heal") { p.hp = Math.min(p.maxHp, p.hp + 45); addFloater(p.x, p.y - 12, "+45 生命", "#79ee9b", 15); }
    else { p.mp = Math.min(p.maxMp, p.mp + 30); addFloater(p.x, p.y - 12, "+30 法力", "#70cfff", 15); }
    burst(centerX(p), centerY(p), kind === "heal" ? "#8ef0bd" : "#79dfff", 10);
    playSound("heal");
    panelDirty = true;
  }
  function eatBread() {
    const p = game.player;
    if (game.mode === "dead" || game.paused) return;
    if (game.bread <= 0) { addMessage("没有面包了。", "bad"); playSound("empty"); return; }
    if (p.hp >= p.maxHp) { addMessage("生命已满。", "info"); return; }
    game.bread--;
    p.hp = Math.min(p.maxHp, p.hp + 30);
    addFloater(p.x, p.y - 12, "+30 生命", "#79ee9b", 15);
    playSound("heal");
    panelDirty = true;
  }
  function soakSpring() {
    const p = game.player;
    if (p.buff > 0) { addMessage("斗志还在生效中，不用再泡了。", "info"); return; }
    p.hp = p.maxHp;
    p.mp = p.maxMp;
    healBeasts();
    p.buff = 300 + 300 * springLevel();
    addMessage(`温泉的热气驱散了疲惫：状态全满，获得「斗志」${Math.round(p.buff / 60)} 分钟（伤害 +${Math.round((damageMultiplier() - 1) * 100)}%）。`, "good");
    burst(p.x + 14, p.y, "#a4fff0", 16);
    playSound("heal");
    panelDirty = true;
    saveGame();
  }
  function applyTraining() {
    const training = clamp(game.town?.training || 0, 0, 20);
    const heroBonus = (game.hero.level - 1) * 4;
    const cls = heroClass();
    game.player.maxHp = Math.round(Math.min(250 + heroBonus, 100 + training * 5 + heroBonus) * cls.hp);
    game.player.maxMp = Math.round(Math.min(120, 50 + training * 3) * cls.mp);
    game.player.speed = cls.speed;
  }
  function trainAt() {
    const town = game.town;
    if (town.training >= 15 + 5 * trainingLevel()) { addMessage("训练场教官说你的体能已经到极限了。", "info"); return; }
    const cost = trainingCost();
    if (game.gold < cost) { addMessage(`训练需要 ${cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= cost;
    town.training++;
    const p = game.player;
    applyTraining();
    p.hp = Math.min(p.maxHp, p.hp + 5);
    p.mp = Math.min(p.maxMp, p.mp + 3);
    addMessage(`训练完成！生命上限 ${p.maxHp}，法力上限 ${p.maxMp}。`, "good");
    burst(centerX(p), centerY(p), "#ffcf72", 16);
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }

  // ---------- 伙伴战斗 / 捕捉 / NPC 好感 ----------
  // 野生伙伴等级：随地下城难度增长，但**永远不会超过你最强伙伴 3 级**。
  // （旧公式 2 + 难度 + 楼层 会随轮次无限膨胀，后期直接劝退。）
  function wildLevelFor(index, elite = false) {
    const best = (game.beasts.party || []).reduce((max, beast) => Math.max(max, beast.level || 1), 0) || 4;
    const base = 2 + game.difficulty + index + (elite ? 2 : 0);
    return clamp(Math.min(base, best + 3), 1, 50);
  }
  function createWild(index) {
    const pools = [["rongjiao", "lanlong"], ["jinwei", "rongjiao"], ["libei", "jinwei", "lanlong"]];
    const elite = game.difficulty >= 2 && Math.random() < 0.28;
    return {
      species: choose(pools[index]),
      level: wildLevelFor(index, elite),
      elite,
      x: 880 + index * 140,
      y: ROOM_GROUND - 44,
      active: true
    };
  }

  function battleLog(text) {
    if (!game.battle) return;
    game.battle.log.push(text);
    if (game.battle.log.length > 4) game.battle.log.shift();
  }

  function startBeastBattle() {
    const wild = currentRoom()?.wild;
    if (game.mode !== "dungeon" || !wild?.active || game.battle) return;
    const healthy = game.beasts.party.findIndex(beast => beast.hp > 0);
    if (healthy < 0) {
      addMessage("所有伙伴都需要休息，先回旅店恢复吧。", "bad");
      return;
    }
    if (!activeBeast() || activeBeast().hp <= 0) game.beasts.active = healthy;
    // 战斗界面不继承场景镜头变焦，避免整个对战 UI 被放大裁切
    game.zoom = 0;
    const wildBeast = createBeast(wild.species, wild.level);
    wildBeast.elite = Boolean(wild.elite);
    const firstBeast = activeBeast();
    game.battle = {
      wild: wildBeast, turn: 1, log: [],
      fx: { playerLunge: 0, wildLunge: 0, playerHurt: 0, wildHurt: 0 },
      numbers: [],
      effects: [],
      shown: { player: firstBeast.hp, wild: wildBeast.hp },
      lock: 0,
      flash: 0,
      hitStop: 0
    };
    markBeastSeen(wild.species);
    game.panelOpen = false;
    battleLog(`野生的 ${wild.elite ? "★精英 " : ""}${BEAST_SPECIES[wild.species].name} 出现了！`);
    battleLog(`上吧，${BEAST_SPECIES[activeBeast().species].name}！`);
    playSound("encounter");
    panelDirty = true;
  }

  function beastEffectiveness(attackType, defenseType) {
    const beats = { 火: "草", 草: "水", 水: "火" };
    if (beats[attackType] === defenseType) return 1.5;
    if (beats[defenseType] === attackType) return 0.75;
    return 1;
  }

  function beastStrike(attacker, defender, skillIndex) {
    const attackSpecies = BEAST_SPECIES[attacker.species];
    const defenseSpecies = BEAST_SPECIES[defender.species];
    const skill = attackSpecies.skills[skillIndex] || attackSpecies.skills[0];
    const attack = beastStats(attacker);
    const defense = beastStats(defender);
    const effectiveness = beastEffectiveness(skill.type, defenseSpecies.type);
    const damage = Math.max(1, Math.round((skill.power + attack.attack - defense.defense / 2) * effectiveness * rand(0.9, 1.1)));
    defender.hp = Math.max(0, defender.hp - damage);
    const battle = game.battle;
    if (battle) {
      const defenderIsWild = defender === battle.wild;
      battle.fx[defenderIsWild ? "wildHurt" : "playerHurt"] = 1;
      battle.fx[defenderIsWild ? "playerLunge" : "wildLunge"] = 1;
      battle.numbers.push({
        text: `-${damage}`,
        side: defenderIsWild ? "wild" : "player",
        color: effectiveness > 1 ? "#ffd75a" : effectiveness < 1 ? "#a9c4d8" : "#ff9b91",
        life: 0.9,
        maxLife: 0.9
      });
      // 按《视觉特效设定》在受击点播放火花，克制/精英命中升级为暴击爆发 + 冲击环
      const crit = effectiveness > 1 || (defenderIsWild && battle.wild.elite);
      const hitX = defenderIsWild ? 374 : 104;
      const hitY = 90;
      battle.effects.push({ id: crit ? "spark_crit" : "spark_hit", x: hitX, y: hitY, t: 0, scale: crit ? 1.5 : 1.2 });
      if (crit) battle.effects.push({ id: "impact_ring", x: hitX, y: hitY, t: 0, scale: 1 });
      if (crit) battle.flash = 0.12;
      if (crit) battle.hitStop = 0.06;
      game.screenShake = Math.max(game.screenShake, crit ? 5 : 3);
    }
    const effectText = effectiveness > 1 ? "，效果出众！" : effectiveness < 1 ? "，收效一般。" : "。";
    battleLog(`${attackSpecies.name} 使用 ${skill.name}，造成 ${damage} 伤害${effectText}`);
    playSound("hit");
  }

  // 回合战斗的动画与血条平滑，仅在对战期间运行
  function updateBeastBattle(dt) {
    const battle = game.battle;
    if (!battle) return;
    battle.lock = Math.max(0, battle.lock - dt);
    battle.flash = Math.max(0, battle.flash - dt);
    // 克制/精英命中的短暂顿帧，对应《视觉特效设定》的 hit-stop
    if (battle.hitStop > 0) {
      battle.hitStop = Math.max(0, battle.hitStop - dt);
      return;
    }
    for (const key of ["playerLunge", "wildLunge", "playerHurt", "wildHurt"]) {
      battle.fx[key] = Math.max(0, battle.fx[key] - dt * 5);
    }
    const player = activeBeast();
    if (player) battle.shown.player += (player.hp - battle.shown.player) * Math.min(1, dt * 10);
    battle.shown.wild += (battle.wild.hp - battle.shown.wild) * Math.min(1, dt * 10);
    for (const number of battle.numbers) number.life -= dt;
    battle.numbers = battle.numbers.filter(number => number.life > 0);
    for (const effect of battle.effects) effect.t += dt;
    battle.effects = battle.effects.filter(effect => effect.t < 0.6);
  }

  function finishBeastBattle(message, type = "good") {
    game.battle = null;
    game.player.invuln = 0.8;
    addMessage(message, type);
    panelDirty = true;
    saveGame();
  }

  function winBeastBattle() {
    const wild = game.battle.wild;
    const beast = activeBeast();
    if (currentRoom()?.wild) currentRoom().wild.active = false;
    game.battle = null;
    const gained = Math.round((18 + wild.level * 6) * (wild.elite ? 1.6 : 1));
    gainBeastXp(beast, gained);
    // 全队分享：没出战的伙伴也能拿到一部分经验，不用挨个刷
    for (const member of game.beasts.party) {
      if (member !== beast && (member.hp || 0) > 0) gainBeastXp(member, Math.round(gained * 0.35));
    }
    // 胜利后小幅恢复出战伙伴，减少频繁回城
    const heal = Math.min(beastStats(beast).maxHp - beast.hp, 12);
    if (heal > 0) beast.hp += heal;
    finishBeastBattle(`${wild.elite ? "★精英 " : ""}${BEAST_SPECIES[wild.species].name} 被击败，伙伴获得 ${gained} 经验${heal > 0 ? `，恢复 ${heal} 生命` : ""}！`);
    playSound("huntwin");
  }

  function loseBeastBattle() {
    const loss = Math.min(50, Math.floor(game.gold * 0.1));
    game.gold -= loss;
    for (const beast of game.beasts.party) beast.hp = 1;
    game.beasts.active = 0;
    game.battle = null;
    playSound("defeat");
    returnTown(false);
    addMessage(`伙伴们失去了战斗能力，已安全回城。救援费用 ${loss} 金币。`, "bad");
    saveGame();
  }

  function handleBeastFaint() {
    const fallen = activeBeast();
    battleLog(`${BEAST_SPECIES[fallen.species].name} 倒下了！`);
    const next = game.beasts.party.findIndex(beast => beast.hp > 0);
    if (next < 0) {
      loseBeastBattle();
      return true;
    }
    game.beasts.active = next;
    if (game.battle) game.battle.shown.player = game.beasts.party[next].hp;
    battleLog(`上吧，${BEAST_SPECIES[activeBeast().species].name}！`);
    return true;
  }

  function enemyBeastTurn() {
    const player = activeBeast();
    const wild = game.battle.wild;
    beastStrike(wild, player, randi(0, 1));
    if (player.hp <= 0) return handleBeastFaint();
    return false;
  }

  function captureChance() {
    const wild = game.battle?.wild;
    if (!wild) return 0;
    const ratio = wild.hp / beastStats(wild).maxHp;
    const elitePenalty = wild.elite ? 0.08 : 0;
    return clamp(0.12 + BEAST_SPECIES[wild.species].catch * (1 - ratio) + game.beasts.captureBonus - elitePenalty, 0.05, 0.9);
  }

  function tryCaptureBeast() {
    if (game.beasts.balls <= 0) { battleLog("没有捕捉球了，可在伙伴面板购买。"); playSound("empty"); return; }
    if (game.beasts.party.length >= 6) { battleLog("伙伴队伍已满，无法继续捕捉。"); playSound("empty"); return; }
    game.beasts.balls--;
    const wild = game.battle.wild;
    if (Math.random() < captureChance()) {
      const active = activeBeast();
      if (currentRoom()?.wild) currentRoom().wild.active = false;
      game.beasts.party.push(wild);
      markBeastSeen(wild.species, true);
      game.stats.captured = (game.stats.captured || 0) + 1;
      questProgress("capture");
      game.battle = null;
      gainBeastXp(active, Math.round((18 + wild.level * 6) / 2));
      for (const member of game.beasts.party) {
        if (member !== active && member !== wild && (member.hp || 0) > 0) gainBeastXp(member, Math.round((18 + wild.level * 6) * 0.2));
      }
      playSound("capture");
      window.Story?.on?.("capture", { species: BEAST_SPECIES[wild.species].name });   // 剧情钩子：捕捉趣评
      finishBeastBattle(`成功收服 ${BEAST_SPECIES[wild.species].name}！它已加入伙伴队伍。`);
      return;
    }
    battleLog("捕捉球剧烈晃动……还是让它挣脱了！");
    enemyBeastTurn();
    if (game.battle) game.battle.turn++;
  }

  function fleeBeastBattle() {
    if (Math.random() < 0.7) {
      playSound("flee");
      finishBeastBattle("你带着伙伴安全撤离了战斗。", "info");
      return;
    }
    battleLog("没能逃走！野生伙伴抓住了机会。");
    playSound("empty");
    enemyBeastTurn();
    if (game.battle) game.battle.turn++;
  }

  function battleAction(action, skillIndex = 0) {
    if (!game.battle || game.paused || game.helpOpen) return;
    if (game.battle.lock > 0) return;
    if (action === "capture") { tryCaptureBeast(); if (game.battle) game.battle.lock = 0.45; panelDirty = true; return; }
    if (action === "flee") { fleeBeastBattle(); if (game.battle) game.battle.lock = 0.45; panelDirty = true; return; }
    if (action === "switch") { switchBeast(); if (game.battle) game.battle.lock = 0.45; panelDirty = true; return; }
    const player = activeBeast();
    const wild = game.battle.wild;
    if (!player || player.hp <= 0) return;
    const skill = BEAST_SPECIES[player.species].skills[skillIndex];
    if (!skill || (skill.unlock && player.level < skill.unlock)) {
      battleLog(`Lv.${skill?.unlock || "?"} 才能领悟这个技能。`);
      playSound("empty");
      return;
    }
    const playerFirst = beastStats(player).speed >= beastStats(wild).speed;
    if (!playerFirst && enemyBeastTurn()) {
      if (game.battle) game.battle.turn++;
      return;
    }
    if (!game.battle) return;
    beastStrike(player, wild, skillIndex);
    if (wild.hp <= 0) { winBeastBattle(); return; }
    if (playerFirst) {
      enemyBeastTurn();
      if (!game.battle) return;
    }
    game.battle.turn++;
    game.battle.lock = 0.45;
    panelDirty = true;
  }

  function buyBall() {
    if (game.beasts.balls >= 99) { addMessage("捕捉球已经装满了。", "info"); return; }
    if (game.gold < 25) { addMessage("购买捕捉球需要 25 金币。", "bad"); playSound("empty"); return; }
    game.gold -= 25;
    game.beasts.balls++;
    addMessage("购入 1 枚捕捉球。", "gold");
    playSound("coin");
    panelDirty = true;
    saveGame();
  }

  function buyFood() {
    if (game.beasts.food >= 20) { addMessage("伙伴口粮已经带满了。", "info"); return; }
    if (game.gold < 30) { addMessage("购买伙伴口粮需要 30 金币。", "bad"); playSound("empty"); return; }
    game.gold -= 30;
    game.beasts.food++;
    addMessage("购入 1 份伙伴口粮。", "gold");
    playSound("coin");
    panelDirty = true;
    saveGame();
  }

  function useFood() {
    const beast = activeBeast();
    if (!beast) return;
    if (game.beasts.food <= 0) { addMessage("没有伙伴口粮了，可在伙伴面板购买。", "bad"); playSound("empty"); return; }
    game.beasts.food--;
    const maxHp = beastStats(beast).maxHp;
    const healed = Math.max(0, Math.min(maxHp - beast.hp, Math.round(maxHp * 0.35) + 10));
    beast.hp += healed;
    // 口粮也能喂出经验：不想打对战时，用金币慢慢养
    const xp = 18 + beast.level * 2;
    gainBeastXp(beast, xp);
    addMessage(`喂下伙伴口粮，${BEAST_SPECIES[beast.species].name}${healed > 0 ? ` 恢复 ${healed} 点生命` : "吃得很开心"}，经验 +${xp}。`, "good");
    playSound("heal");
    panelDirty = true;
    saveGame();
  }

  // 图鉴：0 未发现 / 1 已遇见 / 2 已拥有
  function markBeastSeen(speciesId, owned = false) {
    if (!BEAST_SPECIES[speciesId]) return;
    const current = game.beasts.seen[speciesId] || 0;
    game.beasts.seen[speciesId] = Math.max(current, owned ? 2 : 1);
  }

  function setActiveBeast(index) {
    if (!game.beasts.party[index] || game.battle) return;
    game.beasts.active = index;
    addMessage(`${BEAST_SPECIES[game.beasts.party[index].species].name} 现在是出战伙伴。`, "info");
    playSound("swap");
    panelDirty = true;
    saveGame();
  }

  // 战斗中轮换伙伴，消耗本回合并承受一次攻击
  function switchBeast() {
    const party = game.beasts.party;
    const alive = party.map((beast, index) => index).filter(index => party[index].hp > 0);
    if (alive.length <= 1) {
      battleLog("没有其他能战斗的伙伴了。");
      playSound("empty");
      return;
    }
    const next = alive[(alive.indexOf(game.beasts.active) + 1) % alive.length];
    game.beasts.active = next;
    battleLog(`换人！上吧，${BEAST_SPECIES[party[next].species].name}！`);
    playSound("swap");
    if (game.battle) game.battle.shown.player = party[next].hp;
    enemyBeastTurn();
    if (game.battle) game.battle.turn++;
  }

  function checkNpcRewards(npc, relation) {
    for (const threshold of [20, 50, 80]) {
      if (relation.affinity < threshold || relation.rewards.includes(threshold)) continue;
      relation.rewards.push(threshold);
      if (threshold === 20) {
        game.beasts.balls = Math.min(99, game.beasts.balls + 2);
        addMessage(`${npc.name} 的好感达到 20，送你 2 枚捕捉球！`, "good");
      } else if (threshold === 50) {
        gainHeroXp(30);
        addMessage(`${npc.name} 的好感达到 50，分享了冒险经验！`, "good");
      } else {
        game.beasts.captureBonus = Math.min(0.5, game.beasts.captureBonus + 0.05);
        addMessage(`${npc.name} 的好感达到 80，永久捕捉率 +5%！`, "rare");
      }
    }
  }

  function applyNpcChat(chat, fallbackText) {
    if (chat && chat.t) {
      game.npcLine = chat.t;
      game.npcMood = chat.mood || "neutral";
      game.npcAction = chat.action || "none";
      game.npcEmote = chat.emote || "";
    } else {
      game.npcLine = fallbackText || "……";
      game.npcMood = "neutral";
      game.npcAction = "none";
      game.npcEmote = "";
    }
    // 对话覆盖层开着时同步换台词与表情
    if (game.dialogue) {
      game.dialogue.text = game.npcLine;
      game.dialogue.mood = game.npcMood;
      game.dialogue.action = game.npcAction;
      game.dialogue.shown = 0;
      game.dialogue.full = false;
    }
  }

  // 右侧小剧场：每次换台词都换表情 / 手势，并让 CSS 动画重新起拍。
  function refreshNpcChat(npc, kind = "talk") {
    if (!npc) return;
    const relation = game.relations[npc.id];
    const chat = window.NpcChat?.line?.(npc.id, relation?.affinity || 0, game.day, game.npcBeat || 0, kind);
    game.npcBeat = (game.npcBeat || 0) + 1;
    const fallback = npc.lines[(game.day + Math.floor((relation?.affinity || 0) / 10)) % npc.lines.length];
    applyNpcChat(chat, fallback);
  }

  function npcBanter() {
    const npc = NPC_DEFS.find(entry => entry.id === game.selectedNpc);
    if (!npc) return;
    refreshNpcChat(npc, "banter");
    playSound("ui");
    panelDirty = true;
  }

  function npcTalk(id) {
    const npc = NPC_DEFS.find(entry => entry.id === id);
    const relation = game.relations[id];
    if (!npc || !relation) return;
    game.selectedNpc = id;
    refreshNpcChat(npc, "talk");
    if (relation.lastTalkDay !== game.day) {
      relation.lastTalkDay = game.day;
      relation.affinity = clamp(relation.affinity + 2, 0, 100);
      questProgress("talk");
      addMessage(`${npc.name}：${game.npcLine}（今日交谈，好感 +2）`, "info");
      checkNpcRewards(npc, relation);
    } else addMessage(`${npc.name}：${game.npcLine}`, "info");
    playSound("ui");
    panelDirty = true;
    saveGame();
  }

  function npcGift(itemUid) {
    const npc = NPC_DEFS.find(entry => entry.id === game.selectedNpc);
    const relation = game.relations[game.selectedNpc];
    const index = game.inventory.findIndex(item => item.uid === itemUid);
    if (!npc || !relation || index < 0) return;
    if (relation.lastGiftDay === game.day) { addMessage(`${npc.name} 今天已经收过礼物了。`, "info"); return; }
    const [item] = game.inventory.splice(index, 1);
    const favorite = item.name === npc.favorite;
    relation.lastGiftDay = game.day;
    relation.affinity = clamp(relation.affinity + (favorite ? 12 : 4), 0, 100);
    const giftChat = window.NpcChat?.gift?.(npc.id, favorite, item.name);
    applyNpcChat(giftChat, favorite ? "这正是我喜欢的！谢谢你，我会好好珍惜。" : "谢谢你的心意，这份礼物很特别。");
    addMessage(`送给 ${npc.name} ${item.name}，好感 +${favorite ? 12 : 4}${favorite ? "（偏爱礼物！）" : "。"}`, "good");
    checkNpcRewards(npc, relation);
    playSound(favorite ? "rare" : "pickup");
    panelDirty = true;
    saveGame();
  }

  // ---------- 求婚 / 婚礼 / 伴侣（AutoClaw 城建扩展） ----------
  function partnerNpc() {
    const id = game.town.social.partnerId;
    return id ? NPC_DEFS.find(npc => npc.id === id) : null;
  }
  function forgeRing() {
    if (game.inventory.some(item => item.name === "求婚戒指")) { addMessage("你已经有一枚求婚戒指了。", "info"); return; }
    if (game.inventory.length >= inventoryCapacity()) { addMessage("背包已满，先整理一下。", "bad"); playSound("empty"); return; }
    if (game.gold < 500) { addMessage("锻造求婚戒指需要 500 金币。", "bad"); playSound("empty"); return; }
    game.gold -= 500;
    game.inventory.push({ uid: uid++, name: "求婚戒指", icon: "ring", rarity: 2, base: 400 });
    addMessage("锻造完成：一枚闪着星辉的求婚戒指！送给好感满 100 的那位吧。", "good");
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }
  function proposeNpc() {
    const npc = NPC_DEFS.find(entry => entry.id === game.selectedNpc);
    const relation = npc && game.relations[npc.id];
    if (!npc || !relation) return;
    if (game.town.social.partnerId) { addMessage("你已经有一位伴侣了。", "info"); return; }
    if (relation.affinity < 100) { addMessage(`${npc.name} 的好感还未满 100（当前 ${relation.affinity}），再多相处吧。`, "bad"); playSound("empty"); return; }
    const ringIndex = game.inventory.findIndex(item => item.name === "求婚戒指");
    if (ringIndex < 0) { addMessage("需要一枚求婚戒指——去铁匠铺锻造一枚吧（500 金币）。", "bad"); playSound("empty"); return; }
    game.inventory.splice(ringIndex, 1);
    game.town.social.partnerId = npc.id;
    game.town.social.partnerX = npc.x;
    const proposal = window.NpcChat?.propose?.(npc.id);
    game.npcLine = `${npc.name} 含泪接过了戒指：「${proposal?.t || "我愿意！"}」`;
    game.npcMood = "shy";
    game.npcAction = "heart";
    game.npcEmote = "❤";
    game.npcBeat = (game.npcBeat || 0) + 1;
    addMessage(`${npc.name} 接受了求婚！再次与她交谈，就可以筹备全城婚礼。`, "gold");
    burst(centerX(game.player), centerY(game.player), "#ff8b91", 26);
    playSound("wedding");
    panelDirty = true;
    saveGame();
  }
  function openWeddingPicker() {
    game.weddingPicker = true;
    game.panelOpen = false;
    panelDirty = true;
    playSound("ui");
  }
  function startWedding(styleId) {
    const style = WEDDING_STYLES.find(entry => entry.id === styleId) || WEDDING_STYLES[0];
    const partner = partnerNpc();
    if (!partner || !game.town.social.partnerId) return;
    const plaza = siteById("shop");
    const cx = plaza.x + plaza.w / 2;
    const guests = [];
    for (const npc of NPC_DEFS) if (npc.id !== partner.id) guests.push({ ref: npc, tx: cx + rand(-230, 230), homeX: npc.x });
    for (const resident of game.town.residents) guests.push({ ref: resident, tx: cx + rand(-250, 250) });
    for (const adv of game.town.adventurers) if (adv.state === "idle") guests.push({ ref: adv, tx: cx + rand(-260, 260) });
    for (const customer of game.customers) if (customer.state !== "leaving") guests.push({ ref: customer, tx: cx + rand(-270, 270) });
    game.wedding = { style, phase: "gather", t: 0, cx, guests, line: 0 };
    game.player.x = cx - 40;
    game.player.vx = 0;
    game.player.dir = 1;
    game.town.social.partnerX = cx + 40;
    game.weddingPicker = false;
    game.panelOpen = false;
    panelDirty = true;
    playSound("wedding");
    addMessage(`「${style.name}」开始了！全城 ${guests.length + 1} 位来宾赶来见证这一刻。`, "good");
  }
  function updateWedding(dt) {
    const wedding = game.wedding;
    if (!wedding) return;
    wedding.t += dt;
    for (const guest of wedding.guests) {
      const dx = guest.tx - guest.ref.x;
      if (Math.abs(dx) > 4) {
        guest.ref.dir = dx > 0 ? 1 : -1;
        guest.ref.x += guest.ref.dir * 62 * dt;
        guest.ref.walk = (guest.ref.walk || 0) + dt * 8;
      }
    }
    if (wedding.phase === "gather") {
      if (wedding.t >= 3) { wedding.phase = "vows"; wedding.t = 0; wedding.line = 0; }
    } else if (wedding.phase === "vows") {
      const index = Math.min(WEDDING_VOWS.length - 1, Math.floor(wedding.t / 1.6));
      if (index !== wedding.line) { wedding.line = index; playSound("ui"); }
      if (wedding.t >= 1.6 * WEDDING_VOWS.length) {
        wedding.phase = "rings";
        wedding.t = 0;
        playSound("wedding");
        burst(wedding.cx - 40, 400, "#ff8b91", 18);
        burst(wedding.cx + 40, 400, "#ff8b91", 18);
      }
    } else if (wedding.phase === "rings") {
      if (wedding.t >= 2.5) {
        wedding.phase = "celebrate";
        wedding.t = 0;
        playSound("wedding");
        for (let i = 0; i < 3; i++) burst(wedding.cx + rand(-200, 200), rand(260, 400), choose(["#ffd75a", "#ff8b91", "#a4fff0"]), 18);
      }
    } else if (wedding.phase === "celebrate") {
      spawnWeddingParticles(wedding);
      if (wedding.t >= 6) finishWedding();
    }
  }
  function skipWeddingPhase() {
    const wedding = game.wedding;
    if (!wedding) return;
    if (wedding.phase === "gather") { wedding.phase = "vows"; wedding.t = 0; }
    else if (wedding.phase === "vows") { wedding.phase = "rings"; wedding.t = 0; playSound("wedding"); }
    else if (wedding.phase === "rings") { wedding.phase = "celebrate"; wedding.t = 0; playSound("wedding"); }
    else finishWedding();
  }
  function spawnWeddingParticles(wedding) {
    const colors = { star: ["#bff8ee", "#6fe3d0", "#fff6d6"], petal: ["#f2a0b8", "#fff3c4", "#ffffff"], classic: ["#c8453a", "#f0c75a", "#fff0bd"], spring: ["#e8f4f6", "#d4ecf2", "#ffffff"] }[wedding.style.particle] || ["#fff0bd"];
    for (let i = 0; i < 2; i++) {
      const falling = wedding.style.particle === "petal" || wedding.style.particle === "classic";
      game.particles.push({
        x: wedding.cx + rand(-320, 320),
        y: falling ? rand(60, 120) : rand(280, 420),
        vx: falling ? rand(-25, 25) : rand(-40, 40),
        vy: falling ? rand(45, 85) : rand(-45, -15),
        life: rand(0.8, 1.6), maxLife: 1.6,
        color: choose(colors), size: choose([2, 3])
      });
    }
  }
  function finishWedding() {
    const wedding = game.wedding;
    const style = wedding.style;
    let giftTotal = 0;
    for (const guest of wedding.guests) {
      if (guest.homeX !== undefined) guest.ref.x = guest.homeX;
      giftTotal += randi(20, 45);
    }
    game.gold += giftTotal;
    game.town.social.weddingDone = true;
    game.town.social.style = style.id;
    earnPopularity(50);
    addMessage(`「${style.name}」礼成！全城来宾送上 ${giftTotal} 金币贺礼，星落镇人气大涨。`, "gold");
    addMessage("从此以后，伴侣会每天清晨问候你，逛街时也陪在你身边。", "good");
    window.Story?.on?.("wedding", { partner: partnerNpc()?.name || "", style: style.name });   // 剧情钩子：婚礼尾声
    game.wedding = null;
    panelDirty = true;
    saveGame();
    playSound("victory");
  }

  // ---------- 冒险者公会 ----------
  function generateCandidates() {
    if (!hasBuilding("guild")) { game.town.candidates = []; return; }
    const used = new Set(game.town.adventurers.map(adv => adv.name));
    const pool = ADV_NAMES.filter(name => !used.has(name));
    game.town.candidates = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      const name = pool.splice(randi(0, pool.length - 1), 1)[0];
      const cls = choose(Object.keys(ADV_CLASSES));
      const level = randi(1, 1 + game.town.rank + game.town.guild.level - 1);
      game.town.candidates.push({ name, cls, level, cost: recruitCost(level) });
    }
  }
  function recruitCost(level) { return Math.round((60 + level * 40) * game.town.bonus.recruit); }
  function recruit(index) {
    const town = game.town;
    const cand = town.candidates[index];
    if (!cand) return;
    if (town.adventurers.length >= guildSlots()) { addMessage(`公会席位已满（${guildSlots()} 人），先升级公会。`, "bad"); playSound("empty"); return; }
    if (game.gold < cand.cost) { addMessage(`招募 ${cand.name} 需要 ${cand.cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= cand.cost;
    town.candidates.splice(index, 1);
    const guildSite = siteOfType("guild");
    const home = guildSite ? guildSite.x + guildSite.w / 2 : 1200;
    town.adventurers.push({
      id: uid++, name: cand.name, cls: cand.cls, level: cand.level, expeditions: 0,
      state: "idle", timer: 24, x: home, targetX: home, dir: 1, walk: 0, wait: rand(0.5, 2),
      z: rand(-10, 26)
    });
    addMessage(`${ADV_CLASSES[cand.cls].name} ${cand.name}（Lv.${cand.level}）加入了公会，会定期下地下城带回战利品。`, "good");
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }
  function expeditionInterval(adv) { return 55 / (ADV_CLASSES[adv.cls].speed * game.town.bonus.guildSpeed); }
  function updateAdventurer(adv, dt) {
    adv.timer -= dt;
    if (adv.state === "idle") {
      if (adv.wait > 0) adv.wait -= dt;
      else {
        const dx = adv.targetX - adv.x;
        if (Math.abs(dx) < 6) {
          adv.wait = rand(1, 3.5);
          const guildSite = siteOfType("guild");
          const home = guildSite ? guildSite.x + guildSite.w / 2 : 1200;
          adv.targetX = clamp(home + rand(-260, 220), 40, TOWN_WIDTH - 60);
        } else {
          adv.dir = dx > 0 ? 1 : -1;
          adv.x += adv.dir * 48 * dt;
          adv.walk += dt * 8;
        }
      }
      if (adv.timer <= 0) {
        adv.state = "exploring";
        adv.timer = 8;
        addMessage(`${ADV_CLASSES[adv.cls].name} ${adv.name} 出发前往地下城。`, "info");
      }
    } else if (adv.timer <= 0) adventurerReturns(adv);
  }
  function adventurerReturns(adv) {
    adv.state = "idle";
    adv.timer = expeditionInterval(adv);
    adv.expeditions++;
    const cls = ADV_CLASSES[adv.cls];
    const shift = cls.loot * 8 + adv.level * 3 + game.town.bonus.loot * 8;
    const count = 1 + cls.extra + (Math.random() < 0.35 ? 1 : 0);
    const items = [];
    for (let i = 0; i < count; i++) items.push(rollItem(shift));
    if (game.town.guild.delivery.length + items.length > 12) {
      const gold = items.reduce((sum, item) => sum + item.base, 0);
      game.gold += gold;
      addMessage(`${cls.name} ${adv.name} 带回 ${count} 件战利品，寄存箱已满，直接换成了 ${gold} 金币。`, "gold");
    } else {
      game.town.guild.delivery.push(...items);
      addMessage(`${cls.name} ${adv.name} 从地下城带回 ${count} 件战利品，已放入公会寄存箱。`, "good");
    }
    earnPopularity(2);
    if (adv.expeditions % 4 === 0 && adv.level < 5) {
      adv.level++;
      addMessage(`${adv.name} 升到了 Lv.${adv.level}！`, "good");
    }
    panelDirty = true;
    saveGame();
  }
  function collectDelivery() {
    const town = game.town;
    if (!town.guild.delivery.length) { addMessage("寄存箱是空的，等冒险者们回来吧。", "info"); return; }
    const space = inventoryCapacity() - game.inventory.length;
    if (space <= 0) { addMessage("背包已满，先上架或出售一些战利品。", "bad"); playSound("empty"); return; }
    const taken = town.guild.delivery.splice(0, space);
    game.inventory.push(...taken);
    addMessage(`从寄存箱取出 ${taken.length} 件战利品。`, "good");
    playSound("pickup");
    panelDirty = true;
    saveGame();
  }
  function generateRequest() {
    const town = game.town;
    if (!hasBuilding("guild") || town.guild.request || town.guild.requestCooldown) return;
    const template = choose([...ITEMS[0], ...ITEMS[1]]);
    const count = randi(2, 4);
    const reward = Math.round((template.base * count * 1.5 + 40) * town.bonus.request);
    town.guild.request = { name: template.name, count, reward };
    addMessage(`公会委托：收购 ${template.name} ×${count}，报酬 ${reward} 金币。`, "info");
    panelDirty = true;
  }
  function deliverRequest() {
    const request = game.town.guild.request;
    if (!request) return;
    const indexes = game.inventory.map((item, index) => item.name === request.name ? index : -1).filter(index => index >= 0);
    if (indexes.length < request.count) {
      addMessage(`委托需要 ${request.name} ×${request.count}，背包里只有 ${indexes.length} 件。`, "bad");
      playSound("empty");
      return;
    }
    for (const index of indexes.slice(0, request.count).reverse()) game.inventory.splice(index, 1);
    game.gold += request.reward;
    game.town.guild.request = null;
    game.town.guild.requestCooldown = true;
    addMessage(`完成公会委托！获得 ${request.reward} 金币与 8 点人气。`, "gold");
    earnPopularity(8);
    playSound("sale");
    panelDirty = true;
    saveGame();
  }
  function upgradeGuild() {
    const cost = guildUpgradeCost();
    if (!cost) return;
    if (game.gold < cost) { addMessage(`升级公会需要 ${cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= cost;
    game.town.guild.level++;
    addMessage(`冒险者公会升至 Lv.${game.town.guild.level}，可招募 ${guildSlots()} 名冒险者。`, "good");
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }

  // ---------- 研究 ----------
  function researchStatus(entry) {
    const owned = game.inventory.filter(item => item.name === entry.item).length;
    return {
      done: game.town.research.includes(entry.id),
      owned,
      enough: owned >= entry.count && game.gold >= researchCost(entry),
      hasLibrary: hasBuilding("library")
    };
  }
  function startResearch(id) {
    const entry = RESEARCH.find(item => item.id === id);
    if (!entry) return;
    const status = researchStatus(entry);
    if (!status.hasLibrary) { addMessage("需要先建造图书馆。", "bad"); return; }
    if (status.done) return;
    if (status.owned < entry.count) { addMessage(`研究需要 ${entry.item} ×${entry.count}，背包里只有 ${status.owned} 件。`, "bad"); playSound("empty"); return; }
    if (game.gold < researchCost(entry)) { addMessage(`研究需要 ${researchCost(entry)} 金币。`, "bad"); playSound("empty"); return; }
    let removed = 0;
    for (let i = game.inventory.length - 1; i >= 0 && removed < entry.count; i--) {
      if (game.inventory[i].name === entry.item) { game.inventory.splice(i, 1); removed++; }
    }
    game.gold -= researchCost(entry);
    game.town.research.push(entry.id);
    recalcTown();
    earnPopularity(5);
    addMessage(`研究完成：「${entry.name}」— ${entry.desc}`, "rare");
    playSound("rare");
    panelDirty = true;
    saveGame();
  }

  // ---------- 城建设施的互动点 ----------
  function townBuildingSpots() {
    const spots = [];
    for (const site of SITES) {
      const state = siteState(site.id);
      if (!state || state.state !== "done") continue;
      const text = buildingActionText(site);
      if (text) spots.push({ x: site.x + site.w / 2, range: 90, text, action: "enter", site: site.id });
    }
    return spots;
  }
  function buildingActionText(site) {
    const type = site.fixed ? site.type : siteState(site.id)?.type;
    const def = INTERIORS[type];
    return def ? `E  进入${def.title.split(" · ")[0]}` : null;
  }
  function interactSite(siteId) {
    const type = siteState(siteId)?.type;
    if (type === "potion") collectPotions();
    else if (type === "bakery") collectBakery();
    else if (type === "farm") harvestFarm();
    else if (type === "spring") soakSpring();
    else if (type === "training") trainAt();
    else if (type === "guild") {
      if (game.town.guild.delivery.length) collectDelivery();
      togglePanel("guild", true);
    } else if (type === "library") togglePanel("research", true);
    else if (type === "studio") togglePanel("studio", true);
  }

  // ---------- 进出建筑（室内是一屏宽的场景，可以走动、按 E 办事） ----------
  function enterBuilding(siteId) {
    const site = SITES.find(entry => entry.id === siteId);
    const type = site?.fixed ? site.type : siteState(siteId)?.type;
    const def = INTERIORS[type];
    if (!def) return;
    game.interior = { siteId, type, def, returnX: game.player.x };
    game.mode = "interior";
    game.player.x = INTERIOR_DOOR_X;
    game.player.y = 390;
    game.player.z = 0;
    game.player.vx = 0;
    game.player.vy = 0;
    game.cameraX = 0;
    addMessage(`走进${def.title}。${def.entrance}`, "info");
    playSound("ui");
    panelDirty = true;
  }
  function exitBuilding() {
    const back = game.interior;
    game.mode = "town";
    game.interior = null;
    if (back) {
      game.player.x = clamp(back.returnX, 40, TOWN_WIDTH - 60);
      game.player.y = 390;
      game.player.z = 0;
      game.player.vx = 0;
      game.player.vy = 0;
    }
    playSound("close");
    panelDirty = true;
  }
  function runInteriorAction(kind = "main") {
    const interior = game.interior;
    if (!interior) return;
    if (kind === "sleep") return sleepAtInn();
    switch (interior.type) {
      case "inn": return restPlayer();
      case "shop": return togglePanel("shop", true);
      case "forge": return togglePanel("forge", true);
      case "goldenHall": return showGoldenHallInfo();
      case "starTower": return showStarTowerInfo();
      case "warehouse": return showWarehouseInfo();
      default: return interactSite(interior.siteId);
    }
  }

  // 室内的互动点位（默认柜台；旅店多一个「住宿」点）
  function interiorSpots(def) {
    const list = [];
    if (def.action) list.push({ x: INTERIOR_COUNTER_X, range: 95, text: def.actionText, action: "interiorAction", sub: "main" });
    if (def.theme === "inn") list.push({ x: 300, range: 80, text: "E  住宿：睡到明早（20 金币）", action: "interiorAction", sub: "sleep" });
    if (def.theme === "guild") list.push({ x: 470, range: 95, text: "E  转职 · 查看职业", action: "career" });
    return list;
  }

  // 旅店住宿：直接睡到第二天，推进日常（面包房/农田/公会委托/进货清单都会刷新）
  function sleepAtInn() {
    if (game.gold < 20) { addMessage("住宿需要 20 金币。", "bad"); playSound("empty"); return; }
    game.gold -= 20;
    game.player.hp = game.player.maxHp;
    game.player.mp = game.player.maxMp;
    healBeasts();
    game.dayClock = 0;
    game.day++;
    onNewDay();
    addMessage(`你在旅店一觉睡到天亮。第 ${game.day} 天开始了，体力与伙伴都已恢复。`, "good");
    burst(centerX(game.player), centerY(game.player), "#ffd98a", 14);
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }

  // 黄金商馆：看账
  function showGoldenHallInfo() {
    const stats = game.stats || {};
    const today = Math.max(0, (stats.revenue || 0) - (stats.lastRevenue || 0));
    earnPopularity(1);
    addMessage(`账房先生翻开账本：累计营收 ${stats.revenue || 0} 金币、成交 ${stats.sales || 0} 笔；今日入账 ${today} 金币，人气 +1。`, "gold");
    panelDirty = true;
  }

  // 星之塔：看星象与自身状态
  function showStarTowerInfo() {
    const event = game.town.event?.name || "风平浪静";
    const buff = game.player.buff > 0 ? `斗志还剩 ${Math.floor(game.player.buff / 60)}:${String(Math.floor(game.player.buff % 60)).padStart(2, "0")}` : "暂无祝福";
    addMessage(`星图缓缓转动。今日星象：${event}；你的状态：${buff}。露娜说：「每一颗星，都是某个人许下的愿望。」`, "rare");
  }

  // 仓库：看储物
  function showWarehouseInfo() {
    addMessage(`仓库一览：背包 ${game.inventory.length}/${inventoryCapacity()} 件，货架 ${game.shelf.length}/${shelfCapacity()} 格，公会寄存箱 ${game.town.guild.delivery.length} 件。`, "info");
  }
  function saleMessage(customer, item, price) {
    if (customer.kind === "adventurer") return `冒险者买下了 ${item.name}（为下一次探险做准备），收入 ${price} 金币。`;
    if (customer.kind === "noble") return `贵族顾客慷慨地买下了 ${item.name}，收入 ${price} 金币！`;
    return `成交！${item.name} 售出，收入 ${price} 金币。`;
  }

  function updateTown(dt) {
    const clockBefore = game.dayClock;
    game.dayClock += dt;
    if (clockBefore < 72 && game.dayClock >= 72) playSound("bell");
    if (game.dayClock >= 120) {
      game.dayClock -= 120;
      game.day++;
      addMessage(`第 ${game.day} 天开始了，星落镇又迎来了新的顾客。`, "info");
      onNewDay();
    }
    updateTownBuildings(dt);
    game.customerTimer -= dt;
    if (game.customerTimer <= 0) {
      if (game.shelf.length) spawnCustomer();
      const consoleOnShelf = game.shelf.some(entry => entry.item.name === "Switch 掌机");
      game.customerTimer = consoleOnShelf
        ? rand(3.2, 5.5)
        : Math.max(2.2, (rand(6, 12) - (game.shopTier - 1) * 1.5) * townBonuses().rate);
    }
    for (const customer of game.customers) {
      if (customer.state === "walking") {
        const dx = customer.targetX - customer.x;
        customer.dir = dx >= 0 ? 1 : -1;
        customer.x += customer.dir * customer.speed * dt;
        customer.walk += dt * 8;
        if (Math.abs(dx) < 8) {
          customer.state = "browsing";
          customer.browse = rand(1.2, 2.2);
          const preset = customer.presetItemUid ? game.shelf.find(entry => entry.item.uid === customer.presetItemUid) : null;
          customer.itemUid = (preset || choose(game.shelf))?.item.uid || null;
        }
      } else if (customer.state === "browsing") {
        customer.browse -= dt;
        if (customer.browse <= 0) resolveCustomer(customer);
      } else if (customer.state === "leaving") {
        customer.x += customer.dir * customer.speed * 1.15 * dt;
        customer.walk += dt * 8;
      }
    }
    game.customers = game.customers.filter(customer => customer.state !== "leaving" || (customer.x > -100 && customer.x < TOWN_WIDTH + 100));
  }

  function spawnCustomer() {
    const fromLeft = Math.random() < 0.5;
    const colors = ["#f19b72", "#79b9d1", "#b99ade", "#e1b45f", "#7fc49a"];
    const roll = Math.random();
    const kind = hasBuilding("guild") && roll < 0.35 ? "adventurer" : townRank() >= 2 && roll > 0.85 ? "noble" : "villager";
    const palette = kind === "adventurer" ? ["#c9a06e", "#a9b2bb", "#b3a07a", "#8a7a5a"] : kind === "noble" ? ["#c8a2ff", "#e8d0ff", "#b89ade", "#d9c2f0"] : colors;
    // 货架上有掌机时，会专门走来一位「掌机买家」，进店后直奔 Switch
    const consoleEntry = (game.shelf || []).find(entry => entry?.item?.name === "Switch 掌机");
    const consoleBuyer = !!consoleEntry && Math.random() < 0.7;
    game.customers.push({
      id: uid++, x: fromLeft ? -40 : TOWN_WIDTH + 40, y: 408, w: 26, h: 42,
      // 顾客也走纵深：站位有前有后，街面看起来才是一条有厚度的街
      z: rand(-14, 32),
      targetX: consoleBuyer ? rand(664, 716) : rand(625, 735), dir: fromLeft ? 1 : -1, speed: consoleBuyer ? rand(95, 115) : rand(58, 82),
      state: "walking", browse: 0, walk: 0, color: choose(palette), hair: choose(["#543e39", "#e1c07a", "#754e38", "#3e4c68"]),
      kind, priceMul: kind === "noble" ? 1.25 : consoleBuyer ? 1.15 : 1,
      coin: true, consoleBuyer, presetItemUid: consoleBuyer ? consoleEntry.item.uid : null,
      itemUid: null, resolved: false, mood: ""
    });
  }

  function resolveCustomer(customer) {
    if (customer.resolved) return;
    customer.resolved = true;
    const stock = game.shelf.find(entry => entry.item.uid === customer.itemUid) || choose(game.shelf);
    let bought = false;
    if (stock) {
      const factorChance = stock.factor === 0.8 ? 0.97 : stock.factor === 1 ? 0.86 : 0.62;
      const rarityChance = [1, 0.96, 0.88, 0.74][stock.item.rarity];
      const kindBonus = customer.kind === "adventurer" ? 0.12 : customer.kind === "noble" ? 0.1 : 0;
      const consoleBonus = customer.consoleBuyer && stock.item.name === "Switch 掌机" ? 0.4 : 0;
      const chance = clamp(factorChance * rarityChance + (game.shopTier - 1) * 0.08 + townBonuses().buy + kindBonus + consoleBonus, 0.18, 0.98);
      if (Math.random() < chance) {
        bought = true;
        const index = game.shelf.findIndex(entry => entry.id === stock.id);
        if (index >= 0) game.shelf.splice(index, 1);
        const hot = (game.town.hotItems || []).includes(stock.item.name);
        const price = Math.round(stock.price * (customer.priceMul || 1) * townBonuses().price * (hot ? 1.3 : 1));
        game.gold += price;
        game.stats.sales++;
        game.stats.todaySales = (game.stats.todaySales || 0) + 1;
        game.stats.revenue += price;
        earnPopularity(hot ? 3 : 1);
        gainHeroXp(4 + Math.round(price / 60));   // 经营也涨经验：赚钱=升级
        studioOnShelfSale(stock.item);
        customer.mood = "♥";
        addMessage(`${hot ? "【热销】" : ""}${saleMessage(customer, stock.item, price)}`, "gold");
        questProgress("sell");
        // 连卖：每连续成交 5 单给一笔额外奖励，失败一次归零
        game.salesStreak = (game.salesStreak || 0) + 1;
        if (game.salesStreak % 5 === 0) {
          const streakGold = 20 + game.salesStreak * 6;
          game.gold += streakGold;
          earnPopularity(2);
          addMessage(`连续成交 ${game.salesStreak} 单！额外奖励 ${streakGold} 金币、人气 +2。`, "gold");
          addFloater(customer.x, customer.y - 30, `连卖 x${game.salesStreak}`, "#ffe9a8", 16);
        }
        // 心情好的顾客会多给一笔小费
        if (Math.random() < 0.22) setTimeout(() => {
          if (game.mode !== "town") return;
          const tip = Math.max(5, Math.round(price * 0.25));
          game.gold += tip;
          game.stats.revenue += tip;
          addMessage(`顾客回头多给了 ${tip} 金币小费：「这家店真有眼光！」`, "gold");
          addFloater(customer.x, customer.y - 34, `小费 +${tip}`, "#ffe9a8", 15);
          playSound("coin");
          panelDirty = true;
        }, 700);
        window.Story?.on?.("deal", { item: stock.item.name, price, kind: customer.kind });   // 剧情钩子：成交闲聊（低概率）
        addFloater(customer.x, customer.y - 20, `+${price} 金币`, "#ffd75a", 17);
        burst(customer.x + 12, customer.y, "#ffd75a", 12);
        playSound("sale");
        panelDirty = true;
      } else {
        customer.mood = "…";
        game.salesStreak = 0;
        addMessage(`顾客觉得 ${stock.item.name} 有点贵，离开了。`, "info");
        playSound("empty");
      }
    }
    customer.state = "leaving";
    customer.dir = customer.x < TOWN_WIDTH / 2 ? -1 : 1;
    if (!bought && !stock) customer.mood = "?";
  }

  function listItem(itemUid) {
    const index = game.inventory.findIndex(item => item.uid === itemUid);
    if (index < 0) return;
    const maxSlots = shelfCapacity();
    if (game.shelf.length >= maxSlots) {
      addMessage("货架已满，请先下架商品或升级店铺。", "bad");
      return;
    }
    const factor = game.priceFactor;
    const item = game.inventory.splice(index, 1)[0];
    game.shelf.push({ id: uid++, item, factor, price: Math.max(1, Math.round(item.base * factor)) });
    addMessage(`${item.name} 已上架，标价 ${Math.max(1, Math.round(item.base * factor))} 金币。`, "good");
    playSound("ui");
    panelDirty = true;
    saveGame();
  }

  function unlistItem(entryId) {
    const index = game.shelf.findIndex(entry => entry.id === entryId);
    if (index < 0) return;
    if (game.inventory.length >= inventoryCapacity()) {
      addMessage("背包已满，无法下架这件商品。", "bad");
      return;
    }
    const entry = game.shelf.splice(index, 1)[0];
    game.inventory.push(entry.item);
    addMessage(`${entry.item.name} 已下架并放回背包。`, "info");
    panelDirty = true;
    saveGame();
  }

  function upgradeShop() {
    if (game.shopTier >= 3) return;
    const cost = SHOP_TIERS[game.shopTier].cost;
    if (game.gold < cost) {
      addMessage(`升级店铺需要 ${cost} 金币。`, "bad");
      playSound("empty");
      return;
    }
    game.gold -= cost;
    game.shopTier++;
    addMessage(`店铺升级为「${SHOP_TIERS[game.shopTier].name}」！货架与客流提升。`, "good");
    burst(game.player.x, game.player.y, "#ffd75a", 25);
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }

  function buyGear(type) {
    const isWeapon = type === "weapon";
    const tier = isWeapon ? game.weaponTier : game.armorTier;
    const data = isWeapon ? WEAPONS : ARMORS;
    if (tier >= data.length - 1) return;
    const next = data[tier + 1];
    const cost = gearCost(next);
    if (game.gold < cost) {
      addMessage(`锻造 ${next.name} 需要 ${cost} 金币。`, "bad");
      playSound("empty");
      return;
    }
    game.gold -= cost;
    if (isWeapon) { game.weaponTier++; game.weaponKind = "sword"; }
    else game.armorTier++;
    addMessage(`锻造成功：${next.name} 已装备！`, "good");
    playSound("upgrade");
    burst(game.player.x, game.player.y, "#ffcf72", 20);
    panelDirty = true;
    saveGame();
  }

  function buyBreaker() {
    if (game.breakerOwned) return;
    if (game.gold < BREAKER.cost) {
      addMessage(`打造 ${BREAKER.name} 需要 ${BREAKER.cost} 金币。`, "bad");
      playSound("empty");
      return;
    }
    game.gold -= BREAKER.cost;
    game.breakerOwned = true;
    game.weaponKind = "breaker";
    addMessage(`打造成功：${BREAKER.name} 已装备。锤子起手慢，但破甲和击退都更狠。`, "good");
    playSound("upgrade");
    burst(game.player.x, game.player.y, "#9fd6ea", 20);
    panelDirty = true;
    saveGame();
  }

  function setWeaponKind(kind) {
    if (kind === "breaker" && !game.breakerOwned) return;
    game.weaponKind = kind === "breaker" ? "breaker" : "sword";
    addMessage(`已装备 ${activeWeapon().name}。`, "info");
    playSound("swap");
    panelDirty = true;
    saveGame();
  }

  // ---------- 饰品 / Boss 专属武器：装备管理 ----------
  // 饰品加成落到角色面板：生命上限随护符变化（保留当前血量比例），速度随疾速饰品变化
  function applyGearStats() {
    const p = game.player;
    if (!p) return;
    const cls = heroClass();
    const training = clamp(game.town?.training || 0, 0, 20);
    const baseHp = Math.round((100 + training * 5) * cls.hp);
    const t = gearTotals();
    const ratio = p.maxHp ? clamp(p.hp / p.maxHp, 0, 1) : 1;
    p.maxHp = Math.max(30, baseHp + t.hp);
    p.hp = clamp(Math.round(p.maxHp * ratio), 1, p.maxHp);
    p.speed = cls.speed + t.speed;
  }

  function equipAccessory(itemUid) {
    const index = game.inventory.findIndex(item => item.uid === itemUid && item.equip);
    if (index < 0) return;
    const item = game.inventory[index];
    const slot = item.equip.slot;
    if (!EQUIP_SLOTS.some(s => s.id === slot)) return;
    game.inventory.splice(index, 1);
    const previous = game.gear[slot];
    if (previous) game.inventory.push(previous);
    game.gear[slot] = item;
    applyGearStats();
    addMessage(`已装备「${item.name}」（${EQUIP_SLOTS.find(s => s.id === slot).name}）：${equipStatText(item)}`, "good");
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }

  function unequipAccessory(slot) {
    const item = game.gear[slot];
    if (!item) return;
    if (game.inventory.length >= inventoryCapacity()) { addMessage("背包已满，先整理一些战利品再卸下。", "bad"); playSound("empty"); return; }
    game.gear[slot] = null;
    game.inventory.push(item);
    applyGearStats();
    addMessage(`已卸下「${item.name}」。`, "info");
    playSound("close");
    panelDirty = true;
    saveGame();
  }

  function equipBossWeapon(weaponUid) {
    const weapon = (game.bossWeapons || []).find(w => w.uid === weaponUid);
    if (!weapon) return;
    game.bossWeaponId = weaponUid;
    addMessage(`已装备 Boss 专属武器「${weapon.name}」（攻击 +${weapon.bonus}）。`, "good");
    playSound("upgrade");
    panelDirty = true;
    saveGame();
  }

  function setActiveBossSkill(index) {
    if (!(game.hero.bossSkills || []).length) return;
    game.activeBossSkill = clamp(index, 0, game.hero.bossSkills.length - 1);
    panelDirty = true;
    saveGame();
  }

  function enhanceCost(kind) {
    const plus = kind === "weapon" ? (game.weaponPlus || 0) : (game.armorPlus || 0);
    const tier = kind === "weapon" ? game.weaponTier : game.armorTier;
    return Math.round((160 + plus * 120) * (1 + tier * 0.6));
  }
  function enhanceGear(kind) {
    const isWeapon = kind === "weapon";
    const plus = isWeapon ? (game.weaponPlus || 0) : (game.armorPlus || 0);
    if (plus >= 5) { addMessage("这件装备已经强化到 +5 了。", "info"); return; }
    const cost = enhanceCost(kind);
    const needOre = plus >= 3;
    const oreIndex = needOre ? game.inventory.findIndex(item => item.name === "精炼矿石") : -1;
    if (needOre && oreIndex < 0) { addMessage("强化到 +3 以上需要 1 块精炼矿石（地下城掉落）。", "bad"); playSound("empty"); return; }
    if (game.gold < cost) { addMessage(`强化需要 ${cost} 金币。`, "bad"); playSound("empty"); return; }
    game.gold -= cost;
    if (needOre) game.inventory.splice(oreIndex, 1);
    if (isWeapon) game.weaponPlus = plus + 1;
    else game.armorPlus = plus + 1;
    addMessage(`${isWeapon ? "武器" : "防具"}强化成功：+${plus + 1}${isWeapon ? `（攻击 +${(plus + 1) * 2} / 破甲 +${(plus + 1) * 2}）` : `（减伤 +${((plus + 1) * 1.5).toFixed(1)}%）`}。`, "good");
    playSound("upgrade");
    burst(game.player.x, game.player.y, "#ffcf72", 16);
    panelDirty = true;
    questProgress("enhance");
    saveGame();
  }

  function handlePanelClick(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    unlockAudio();
    const action = button.dataset.action;
    if (action === "tab") togglePanel(button.dataset.tab, true);
    if (action === "close") { game.panelOpen = false; panelDirty = true; playSound("close"); }
    if (action === "list") listItem(Number(button.dataset.uid));
    if (action === "unlist") unlistItem(Number(button.dataset.id));
    if (action === "stock-switch") stockSwitch();
    if (action === "upgrade-shop") upgradeShop();
    if (action === "buy-weapon") buyGear("weapon");
    if (action === "buy-armor") buyGear("armor");
    if (action === "buy-breaker") buyBreaker();
    if (action === "use-weapon") setWeaponKind(button.dataset.kind);
    if (action === "equip-item") equipAccessory(Number(button.dataset.uid));
    if (action === "unequip-slot") unequipAccessory(button.dataset.slot);
    if (action === "equip-bossweapon") equipBossWeapon(Number(button.dataset.uid));
    if (action === "boss-skill") setActiveBossSkill(Number(button.dataset.index));
    if (action === "advance") advanceClass(button.dataset.cls);
    if (action === "awaken") awakenHero();
    if (action === "enhance-weapon") enhanceGear("weapon");
    if (action === "enhance-armor") enhanceGear("armor");
    if (action === "switch-class") switchClass(button.dataset.cls);
    if (action === "rest") restPlayer();
    if (action === "build") startPlacing(button.dataset.type);
    if (action === "build-at") placeBuilding(button.dataset.site, button.dataset.type || game.town.placing);
    if (action === "cancel-build") { game.town.placing = null; panelDirty = true; playSound("close"); }
    if (action === "demolish") demolish(button.dataset.site);
    if (action === "upgrade") upgradeBuilding(button.dataset.site);
    if (action === "floor") addFloor(button.dataset.site);
    if (action === "collect-potions") collectPotions();
    if (action === "collect-bakery") collectBakery();
    if (action === "harvest") harvestFarm();
    if (action === "soak") soakSpring();
    if (action === "train") trainAt();
    if (action === "collect-delivery") collectDelivery();
    if (action === "deliver-request") deliverRequest();
    if (action === "recruit") recruit(Number(button.dataset.index));
    if (action === "upgrade-guild") upgradeGuild();
    if (action === "research") startResearch(button.dataset.id);
    if (action === "buy-ball") buyBall();
    if (action === "buy-food") buyFood();
    if (action === "use-food") useFood();
    if (action === "set-active") setActiveBeast(Number(button.dataset.index));
    if (action === "talk") npcTalk(game.selectedNpc);
    if (action === "npc-banter") npcBanter();
    if (action === "gift") npcGift(Number(button.dataset.uid));
    if (action === "propose") proposeNpc();
    if (action === "wedding-open") openWeddingPicker();
    if (action === "buy-ring") forgeRing();
    if (action === "studio-hire") hireStaff();
    if (action === "studio-size") startProjectPlan(button.dataset.size);
    if (action === "studio-genre") pickGenre(Number(button.dataset.index));
    if (action === "studio-theme") pickTheme(Number(button.dataset.index));
    if (action === "studio-confirm") confirmProject();
    if (action === "studio-polish") polishAndRelease(Number(button.dataset.grade) | 0);
    if (action === "studio-switch") stockSwitch();
  }

  function renderSidePanel() {
    panelDirty = false;
    if (!sidePanel) return;
    messageLog.innerHTML = game.messages.slice(-4).reverse().map(message => `<div class="log-${message.type}">${escapeHTML(message.text)}</div>`).join("");
    if (!game.panelOpen || game.mode === "title") {
      sidePanel.innerHTML = `<div class="panel-empty"><strong>${game.mode === "title" ? "星落镇欢迎你" : "冒险日志"}</strong><p>${game.mode === "title" ? "经营战利品小店，深入 4 层地下城<br>捕捉并培养伙伴，与冒险者交朋友<br>进度自动保存在本地，随时继续" : "按 I 打开背包、V 查看职业、P 查看伙伴；靠近人物或设施按 E 互动。"}</p></div>`;
      return;
    }
    const tabs = [["inventory", "背包"], ["career", "职业"], ["beasts", "伙伴"], ["shop", "店铺"], ["forge", "铁匠铺"], ["gear", "饰品"], ["build", "建设"], ["guild", "公会"], ["research", "研究"], ["studio", "工作室"]];
    const careerGlow = advanceUnlocked();
    let html = `<div class="game-tabs">${tabs.map(([id, name]) => `<button type="button" data-action="tab" data-tab="${id}" class="tab-btn ${game.activeTab === id ? "active" : ""}" style="${id === "career" && careerGlow ? "color:#ffd75a" : ""}">${name}${id === "career" && careerGlow ? " ★" : ""}</button>`).join("")}<button type="button" data-action="close" class="tab-btn panel-close" title="关闭面板">×</button></div>`;
    if (game.activeTab === "inventory") html += inventoryHTML();
    if (game.activeTab === "shop") html += shopHTML();
    if (game.activeTab === "forge") html += forgeHTML();
    if (game.activeTab === "gear") html += gearHTML();
    if (game.activeTab === "career") html += heroHTML();
    if (game.activeTab === "build") html += buildHTML();
    if (game.activeTab === "guild") html += guildHTML();
    if (game.activeTab === "research") html += researchHTML();
    if (game.activeTab === "beasts") html += beastsHTML();
    if (game.activeTab === "npc") html += npcHTML();
    if (game.activeTab === "studio") html += studioHTML();
    sidePanel.innerHTML = html;
  }

  function beastsHTML() {
    const heroProgress = game.hero.level >= HERO_LEVEL_CAP ? 1 : game.hero.xp / heroXpNeed();
    const cards = game.beasts.party.map((beast, index) => {
      const species = BEAST_SPECIES[beast.species];
      const stats = beastStats(beast);
      const xpText = beast.level >= 50 ? "已满级" : `经验 ${beast.xp}/${beastXpNeed(beast)}`;
      const xpPct = beast.level >= 50 ? 100 : Math.round(beast.xp / beastXpNeed(beast) * 100);
      const evoText = species.evolvesTo
        ? `Lv.${species.evolveLevel} 进化为 ${BEAST_SPECIES[species.evolvesTo].name}`
        : "最终形态";
      const skillsText = species.skills.map(skill => {
        const locked = skill.unlock && beast.level < skill.unlock;
        return `${skill.name}（${skill.type}·${skill.power}${locked ? `，需 Lv.${skill.unlock}` : ""}）`;
      }).join(" / ");
      return `<div class="gear-card"><div class="panel-heading"><h3 style="color:${species.color}">${species.name}${beast.elite ? " ★" : ""} · Lv.${beast.level}</h3><span>${index === game.beasts.active ? "出战中" : species.type}</span></div>
        <p>生命 ${Math.ceil(beast.hp)}/${stats.maxHp} · 攻击 ${stats.attack} · 防御 ${stats.defense} · 速度 ${stats.speed}</p>
        <div class="rank-bar" style="margin:4px 0 6px"><i style="width:${xpPct}%;background:${species.color}"></i></div>
        <small>${skillsText}<br>${xpText} · ${evoText}</small>
        ${index === game.beasts.active ? "" : `<button type="button" data-action="set-active" data-index="${index}" class="pixel-button small">设为出战</button>`}</div>`;
    }).join("");
    return `<section class="panel-section"><div class="panel-heading"><h2>角色与伙伴</h2><span>P</span></div>
      <div class="rank-block"><div class="rank-line"><span>冒险店主 <strong>Lv.${game.hero.level}</strong></span><span>${game.hero.level >= HERO_LEVEL_CAP ? "已满级" : `经验 ${game.hero.xp}/${heroXpNeed()}`}</span></div><div class="rank-bar"><i style="width:${Math.round(heroProgress * 100)}%"></i></div></div>
      <p class="panel-note">伙伴升级方式：击败或收服野生伙伴（全队分享经验）、带它下地下城击杀怪物、喂食口粮。野生伙伴等级最高只会比你最强的伙伴高 3 级。</p>
      <div class="shop-stats"><span>伙伴 <strong>${game.beasts.party.length}/6</strong></span><span>捕捉球 <strong>${game.beasts.balls}</strong></span><span>口粮 <strong>${game.beasts.food}</strong></span><span>已收服 <strong>${game.stats.captured || 0}</strong></span><span>捕捉加成 <strong>+${Math.round(game.beasts.captureBonus * 100)}%</strong></span></div>
      <button type="button" data-action="buy-ball" class="pixel-button wide">购买捕捉球 · 25 金币</button>
      <button type="button" data-action="buy-food" class="pixel-button wide">购买伙伴口粮 · 30 金币</button>
      <button type="button" data-action="use-food" class="pixel-button wide secondary">喂食出战伙伴（恢复约 35% 生命）</button>
      ${cards}
      <h3 class="sub-heading">伙伴图鉴 <em>${Object.values(game.beasts.seen).filter(value => value > 0).length}/8</em></h3>
      ${codexHTML()}</section>`;
  }

  function codexHTML() {
    const statusText = value => value === 2 ? "已拥有" : value === 1 ? "已遇见" : "未发现";
    return `<div class="item-list">${["rongjiao", "jinwei", "lanlong", "libei"].map(baseId => {
      const base = BEAST_SPECIES[baseId];
      const next = base.evolvesTo ? BEAST_SPECIES[base.evolvesTo] : null;
      const baseState = game.beasts.seen[baseId] || 0;
      const nextState = base.evolvesTo ? game.beasts.seen[base.evolvesTo] || 0 : 0;
      return `<div class="item-row"><span class="item-gem" style="color:${base.color}">◆</span><div class="item-info">
        <strong>${base.name}${next ? ` → ${next.name}` : ""}</strong>
        <small>${base.type}系 · ${statusText(baseState)}${next ? ` · 进化形态 ${statusText(nextState)}` : ""}</small></div></div>`;
    }).join("")}</div>`;
  }

  function npcHTML() {
    const npc = NPC_DEFS.find(entry => entry.id === game.selectedNpc);
    if (!npc) return `<section class="panel-section"><div class="empty-state">靠近城市中的冒险者，按 E 与他们交谈。</div></section>`;
    const relation = game.relations[npc.id];
    const giftUsed = relation.lastGiftDay === game.day;
    const mood = game.npcMood || "neutral";
    const action = game.npcAction || "none";
    const emote = game.npcEmote || "";
    const moodLabel = { neutral: "平静", laugh: "笑场", shy: "害羞", angry: "炸毛", think: "盘算", surprise: "震惊", sad: "低落", flirty: "撩人中", proud: "得意" }[mood] || "平静";
    const actionLabel = { wave: "挥手", point: "指着你", chin: "托腮", fist: "握拳", heart: "比心", shrug: "摊手", cast: "施法", none: "" }[action] || "";
    const gifts = game.inventory.length ? game.inventory.map(item => `<div class="item-row"><span class="item-gem" style="color:${RARITIES[item.rarity].color}">◆</span><div class="item-info"><strong>${escapeHTML(item.name)}</strong><small>${item.name === npc.favorite ? "偏爱礼物 · 好感 +12" : "普通礼物 · 好感 +4"}</small></div><button type="button" data-action="gift" data-uid="${item.uid}" class="pixel-button small"${giftUsed ? " disabled" : ""}>送礼</button></div>`).join("") : `<div class="empty-state">背包里没有可赠送的战利品</div>`;
    return `<section class="panel-section npc-panel"><div class="panel-heading"><h2>${npc.name} · ${ADV_CLASSES[npc.cls].name}</h2><span>♥ ${relation.affinity}/100</span></div>
      <div class="rank-bar"><i style="width:${relation.affinity}%"></i></div>
      <div class="npc-theater mood-${mood} action-${action}" data-beat="${game.npcBeat || 0}">
        <div class="npc-theater-glow"></div>
        ${emote ? `<span class="npc-emote">${escapeHTML(emote)}</span>` : ""}
        <button type="button" class="npc-portrait-hit" data-action="npc-banter" title="戳一下，看她/他什么反应" aria-label="戳一下${npc.name}">
          <img class="npc-portrait" src="${npcPortrait(npc, mood, action)}" alt="${npc.name}的立绘">
        </button>
        <div class="npc-stage-tag"><span>${moodLabel}</span>${actionLabel ? `<em>${actionLabel}</em>` : ""}</div>
      </div>
      <div class="npc-plate"><strong>${npc.name}</strong><small>${ADV_CLASSES[npc.cls].name} · ♥ ${relation.affinity}</small></div>
      <div class="npc-speech"><span class="npc-quote">“</span><p>${escapeHTML(game.npcLine || npc.lines[0])}</p></div>
      <button type="button" data-action="npc-banter" class="pixel-button wide secondary">再接一句 · 看反应</button>
      <button type="button" data-action="talk" class="pixel-button wide">${relation.lastTalkDay === game.day ? "继续聊聊" : "今日交谈 · 好感 +2"}</button>
      <p class="panel-note npc-fineprint">偏爱：${npc.favorite}。每天首次交谈 +2 好感，每天可送 1 件礼物。「再接一句」不消耗好感，只负责逗人。</p>
      ${game.town.social.partnerId === npc.id ? `<div class="partner-tag">♥ 你们是一对${game.town.social.weddingDone ? ` · 「${WEDDING_STYLES.find(style => style.id === game.town.social.style)?.name || ""}」已礼成` : " · 已订婚"}</div>` : ""}
      ${!game.town.social.partnerId && relation.affinity >= 100 ? `<button type="button" data-action="propose" class="pixel-button wide">💍 求婚${game.inventory.some(item => item.name === "求婚戒指") ? "" : "（需先在铁匠铺锻造戒指）"}</button>` : ""}
      ${game.town.social.partnerId === npc.id && !game.town.social.weddingDone ? `<button type="button" data-action="wedding-open" class="pixel-button wide">✧ 举办全城婚礼 ✧</button>` : ""}
      <div class="shop-stats"><span>20 ♥<strong>捕捉球 ×2</strong></span><span>50 ♥<strong>角色经验</strong></span><span>80 ♥<strong>捕捉率 +5%</strong></span></div>
      <h3 class="sub-heading">选择礼物</h3><div class="item-list">${gifts}</div></section>`;
  }

  function inventoryHTML() {
    const items = [...game.inventory].sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name, "zh-CN"));
    const quest = game.quest;
    const questPct = quest ? Math.round(Math.min(1, (quest.have || 0) / quest.need) * 100) : 0;
    return `<section class="panel-section"><div class="panel-heading"><h2>冒险背包</h2><span>${game.inventory.length}/${inventoryCapacity()}</span></div>
      <div class="request-box"><div class="request-head"><strong>冒险委托 · ${quest ? quest.name : "暂无"}</strong><span>已完成 ${game.questsDone || 0}</span></div>
      <p>${quest ? `${quest.text.replace("%n", quest.need)}（${Math.min(quest.have || 0, quest.need)}/${quest.need}）· 奖励 ${quest.gold} 金币 + ${quest.pop} 人气` : "新的委托正在路上。"}</p>
      <div class="rank-bar"><i style="width:${questPct}%"></i></div></div>
      <p class="panel-note">战利品需要在城市中上架，顾客才会购买。</p>
      ${items.length ? `<div class="item-list">${items.map(item => item.equip ? `<div class="item-row rarity-${item.rarity}">
        <span class="item-gem" style="color:${RARITIES[item.rarity].color}">◆</span>
        <div class="item-info"><strong>${escapeHTML(item.name)}</strong><small style="color:${RARITIES[item.rarity].color}">${EQUIP_SLOTS.find(s => s.id === item.equip.slot)?.name || "饰品"} · ${equipStatText(item)}</small></div>
        <button type="button" data-action="equip-item" data-uid="${item.uid}" class="pixel-button small">装备</button></div>` : `<div class="item-row rarity-${item.rarity}">
        <span class="item-gem" style="color:${RARITIES[item.rarity].color}">◆</span>
        <div class="item-info"><strong>${escapeHTML(item.name)}</strong><small style="color:${RARITIES[item.rarity].color}">${RARITIES[item.rarity].name} · 基准 ${item.base} 金币</small></div>
        <button type="button" data-action="list" data-uid="${item.uid}" class="pixel-button small">上架</button></div>`).join("")}</div>` : `<div class="empty-state">背包空空如也<br><small>去城市最东侧的地下城寻找战利品吧</small></div>`}
      <div class="stat-grid"><span>击败怪物<strong>${game.stats.kills}</strong></span><span>最高通关<strong>${game.bestClear || "—"}</strong></span></div></section>`;
  }

  function shopHTML() {
    const tier = SHOP_TIERS[game.shopTier];
    const upgradeCost = tier.cost;
    const hot = game.town.hotItems || [];
    const hotOnShelf = hot.filter(name => game.shelf.some(entry => entry.item.name === name));
    const consoleEntry = game.shelf.find(entry => entry.item.name === "Switch 掌机");
    const consoleSold = game.town.studio.consolesSold || 0;
    const perConsole = Math.max(1, Math.round(0.6 / Math.max(24, cityPopulation()) * 100));
    const ratePct = Math.round(switchRate() * 100);
    return `<section class="panel-section"><div class="panel-heading"><h2>${tier.name}</h2><span>Lv.${game.shopTier}</span></div>
      <div class="shop-stats"><span>货架 <strong>${game.shelf.length}/${shelfCapacity()}</strong></span><span>成交 <strong>${game.stats.sales}</strong></span><span>营收 <strong>${formatGold(game.stats.revenue)}</strong></span><span>连卖 <strong>${game.salesStreak || 0}</strong></span></div>
      <div class="request-box"><div class="request-head"><strong>Switch 掌机专柜</strong><span>持有率 ${ratePct}% · 已售 ${consoleSold} 台</span></div>
        <p>掌机是一件普通商品：进货后上架，NPC 会头顶金币专门进店问货。每卖出一台，持有率立刻 +${perConsole}%，工作室的卡带也会多一位玩家。</p>
        <div class="rank-bar"><i style="width:${ratePct}%"></i></div>
        ${consoleEntry
          ? `<small class="center-note">货架上有 1 台，掌机买家正在路上（头顶蓝色掌机标识）。</small>`
          : `<button type="button" data-action="stock-switch" class="pixel-button wide"${game.gold >= 990 && game.shelf.length < shelfCapacity() ? "" : " disabled"}>进货 1 台 · 990 金币（标价 1800）</button>
             <small class="center-note">${game.gold < 990 ? `还差 ${990 - game.gold} 金币` : game.shelf.length >= shelfCapacity() ? "货架已满，先腾一个位置" : "进货后自动上架，不用再点一次"}</small>`}
      </div>
      ${hot.length ? `<div class="request-box"><div class="request-head"><strong>今日热销</strong><span>售价 +30% · 人气 +2</span></div><p>${hot.map(name => `<span class="loot-tag">${escapeHTML(name)}</span>`).join("")}</p>${hotOnShelf.length ? "" : `<small>货架上还没有热销品，上架它们能多赚 30%。</small>`}</div>` : ""}
      <label class="price-label">上架定价 <select id="priceFactor"><option value="0.8" ${game.priceFactor === 0.8 ? "selected" : ""}>80% · 快销</option><option value="1" ${game.priceFactor === 1 ? "selected" : ""}>100% · 标准</option><option value="1.2" ${game.priceFactor === 1.2 ? "selected" : ""}>120% · 高价</option></select></label>
      <p class="panel-note">价格越高，顾客购买意愿越低；高品质商品更难卖。</p>
      ${game.shelf.length ? `<div class="item-list shelf-list">${game.shelf.map(entry => `<div class="item-row rarity-${entry.item.rarity}"><span class="item-gem" style="color:${RARITIES[entry.item.rarity].color}">◆</span><div class="item-info"><strong>${escapeHTML(entry.item.name)}</strong><small>${Math.round(entry.factor * 100)}% 定价 · ${entry.price} 金币</small></div><button type="button" data-action="unlist" data-id="${entry.id}" class="pixel-button small">下架</button></div>`).join("")}</div>` : `<div class="empty-state">货架还没有商品<br><small>从背包选择战利品上架，顾客会自动进店</small></div>`}
      ${game.shopTier < 3 ? `<button type="button" data-action="upgrade-shop" class="pixel-button wide">升级店铺 · ${upgradeCost} 金币</button><small class="center-note">下一级：${SHOP_TIERS[game.shopTier + 1].slots} 个货架，客流更快</small>` : `<div class="max-level">店铺已升至最高级</div>`}</section>`;
  }

  function bossWeaponHTML() {
    const list = game.bossWeapons || [];
    if (!list.length) return `<p class="panel-note">击败地下城镇守 Boss 后可获得它的专属武器，这里会自动收录。</p>`;
    return `<div class="item-list">${list.map(w => {
      const boss = BOSSES.find(b => b.id === w.bossId) || { name: "Boss" };
      const on = game.bossWeaponId === w.uid;
      return `<div class="item-row rarity-3"><span class="item-gem" style="color:#d69aff">⚔</span>
        <div class="item-info"><strong>${escapeHTML(w.name)}${on ? "（已装备）" : ""}</strong><small style="color:#d69affff">${boss.name}掉落 · 攻击 +${w.bonus}</small></div>
        ${on ? "" : `<button type="button" data-action="equip-bossweapon" data-uid="${w.uid}" class="pixel-button small">装备</button>`}</div>`;
    }).join("")}</div>`;
  }

  function bossSkillHTML() {
    const learned = game.hero.bossSkills || [];
    if (!learned.length) return `<p class="panel-note">击败 Boss 后可领悟它的专属技能，按 C 键释放。</p>`;
    return `<div class="item-list">${learned.map((id, index) => {
      const m = MOVES[id];
      if (!m) return "";
      const on = (game.activeBossSkill || 0) % learned.length === index;
      return `<div class="item-row rarity-2"><span class="item-gem" style="color:#7fdcff">✧</span>
        <div class="item-info"><strong>${m.name}${on ? "（当前释放）" : ""}</strong><small>法力 ${m.mp} · 冷却 ${m.cd}s · ${m.desc || ""}</small></div>
        ${on ? "" : `<button type="button" data-action="boss-skill" data-index="${index}" class="pixel-button small">切换</button>`}</div>`;
    }).join("")}</div>`;
  }

  function gearHTML() {
    const slots = EQUIP_SLOTS.map(slot => {
      const item = game.gear[slot.id];
      return `<div class="gear-card"><small>${slot.name} · ${slot.stat}</small>
        ${item ? `<h3>${escapeHTML(item.name)}</h3><p>${equipStatText(item)}</p><button type="button" data-action="unequip-slot" data-slot="${slot.id}" class="pixel-button small secondary">卸下</button>`
          : `<h3 class="muted">空</h3><p>打怪掉落后自动装备。</p>`}</div>`;
    }).join("");
    return `<section class="panel-section"><div class="panel-heading"><h2>饰品与专属</h2><span>⚔ ✧</span></div>
      <h3 class="sub-heading">饰品栏（打怪掉落，替换下的自动入背包）</h3>
      <div class="build-list">${slots}</div>
      <h3 class="sub-heading">Boss 专属武器</h3>
      ${bossWeaponHTML()}
      <h3 class="sub-heading">Boss 技能（按 C 释放）</h3>
      ${bossSkillHTML()}</section>`;
  }

  function forgeHTML() {
    const weapon = WEAPONS[game.weaponTier];
    const armor = ARMORS[game.armorTier];
    const nextWeapon = WEAPONS[game.weaponTier + 1];
    const nextArmor = ARMORS[game.armorTier + 1];
    const weaponPlus = game.weaponPlus || 0;
    const armorPlus = game.armorPlus || 0;
    const oreOwned = game.inventory.filter(item => item.name === "精炼矿石").length;
    return `<section class="panel-section"><div class="panel-heading"><h2>炉火铁匠铺</h2><span>⚒</span></div>
      <div class="gear-card"><small>长剑线${game.weaponKind === "breaker" ? "（当前装备碎甲战锤）" : ""}</small><h3>${weapon.name} +${weaponPlus}</h3><p>攻击 +${weapon.bonus + weaponPlus * 2} · 破甲 +${weapon.pierce + weaponPlus * 2} · 轻击</p>${nextWeapon ? `<button type="button" data-action="buy-weapon" class="pixel-button wide">锻造 ${nextWeapon.name} · ${gearCost(nextWeapon)} 金币</button><small>攻击 +${nextWeapon.bonus} · 破甲 +${nextWeapon.pierce}</small>` : `<div class="max-level">已是最高级武器</div>`}
      ${weaponPlus < 5 ? `<button type="button" data-action="enhance-weapon" class="pixel-button wide secondary"${game.gold >= enhanceCost("weapon") && (weaponPlus < 3 || oreOwned > 0) ? "" : " disabled"}>强化 +${weaponPlus + 1} · ${enhanceCost("weapon")} 金币${weaponPlus >= 3 ? " + 精炼矿石×1" : ""}</button><small class="center-note">每级 +2 攻击 / +2 破甲${weaponPlus >= 3 ? ` · 仓库精炼矿石 ${oreOwned}` : ""}</small>` : `<div class="max-level">武器已强化至 +5</div>`}</div>
      <div class="gear-card"><small>破甲装备</small><h3>${game.breakerOwned ? BREAKER.name : "尚未打造"}</h3><p>攻击 +${BREAKER.bonus} · 破甲 +${BREAKER.pierce} · 重击</p><small class="center-note">锤：起手慢、顿帧长、击退远；剑：出手快、连段顺。</small>${!game.breakerOwned
        ? `<button type="button" data-action="buy-breaker" class="pixel-button wide"${game.gold >= BREAKER.cost ? "" : " disabled"}>打造 ${BREAKER.name} · ${BREAKER.cost} 金币</button><small>对铁甲、岩甲特别有效；攻击低于同阶长剑</small>`
        : game.weaponKind === "breaker"
          ? `<button type="button" data-action="use-weapon" data-kind="sword" class="pixel-button wide secondary">换回 ${WEAPONS[game.weaponTier].name}</button><small class="center-note">当前正装备碎甲战锤</small>`
          : `<button type="button" data-action="use-weapon" data-kind="breaker" class="pixel-button wide secondary">装备 ${BREAKER.name}</button><small class="center-note">面对铁甲、岩甲怪物时换上它</small>`}</div>
      <div class="gear-card"><small>当前防具</small><h3>${armor.name} +${armorPlus}</h3><p>伤害减免 ${Math.round((armor.reduction + armorPlus * 0.015) * 100)}%</p>${nextArmor ? `<button type="button" data-action="buy-armor" class="pixel-button wide">锻造 ${nextArmor.name} · ${gearCost(nextArmor)} 金币</button><small>减伤 ${Math.round(nextArmor.reduction * 100)}%</small>` : `<div class="max-level">已是最高级防具</div>`}
      ${armorPlus < 5 ? `<button type="button" data-action="enhance-armor" class="pixel-button wide secondary"${game.gold >= enhanceCost("armor") && (armorPlus < 3 || oreOwned > 0) ? "" : " disabled"}>强化 +${armorPlus + 1} · ${enhanceCost("armor")} 金币${armorPlus >= 3 ? " + 精炼矿石×1" : ""}</button><small class="center-note">每级 +1.5% 减伤${armorPlus >= 3 ? ` · 仓库精炼矿石 ${oreOwned}` : ""}</small>` : `<div class="max-level">防具已强化至 +5</div>`}</div>
      <button type="button" data-action="buy-ring" class="pixel-button wide secondary">💍 锻造求婚戒指 · 500 金币（好感满 100 可求婚）</button>
      <button type="button" data-action="tab" data-tab="gear" class="pixel-button wide secondary">✧ 查看饰品与 Boss 专属</button>
      <button type="button" data-action="rest" class="pixel-button wide secondary">回旅店免费休息</button></section>`;
  }

  // ---------- 侧面板：建设 / 公会 / 研究 ----------
  function buildHTML() {
    const town = game.town;
    const rank = RANKS[town.rank];
    const next = RANKS[town.rank + 1];
    const pop = townPopularity();
    const progress = next ? clamp((pop - rank.pop) / (next.pop - rank.pop), 0, 1) : 1;
    let html = `<section class="panel-section"><div class="panel-heading"><h2>城镇建设</h2><span>Lv.${town.rank + 1} ${rank.name}</span></div>
      <div class="rank-block"><div class="rank-line"><span>★ 人气 <strong>${pop}</strong> · 居民 ${town.residents.length}</span><span>${next ? `距「${next.name}」还需 ${next.pop - pop}` : "已达最高城镇等级"}</span></div>
      ${town.event ? `<div class="event-box"><strong>今日事件：${town.event.name}</strong><span>${town.event.desc}</span></div>` : ""}
      <div class="rank-bar"><i style="width:${Math.round(progress * 100)}%"></i></div></div>
      <p class="panel-note">成交、通关与委托都会积累人气；人气让城镇升级（客流更快、顾客更阔绰），并解锁高级设施。</p>`;
    if (town.placing) {
      html += `<div class="placing-box"><strong>正在选址：${BUILDINGS[town.placing].name}</strong><p>点击地图上高亮的空地，或在下面选择：</p>
      <div class="lot-grid">${freeSites().map(site => `<button type="button" data-action="build-at" data-site="${site.id}" class="pixel-button small">${site.label}</button>`).join("")}</div>
      <button type="button" data-action="cancel-build" class="pixel-button wide secondary">取消建造</button></div>`;
    }
    html += `<h3 class="sub-heading">可建造设施</h3><div class="build-list">`;
    for (const [type, info] of Object.entries(BUILDINGS)) {
      const status = canBuild(type);
      const built = type !== "garden" && hasBuilding(type);
      const locked = town.rank < info.rank - 1;
      const reason = locked ? `需要「${RANKS[info.rank - 1].name}」` : built ? "已建造" : status.reason;
      html += `<div class="build-card${locked ? " locked" : ""}"><div class="build-card-head"><strong>${info.name}</strong><span class="cost">◆ ${buildCost(type)}</span></div><p>${info.desc}</p>
      <div class="build-card-foot"><small>人气 +${info.pop} · ${info.time} 秒${type === "garden" ? " · 可重复" : ""}</small>
      ${built ? `<span class="tag-done">已建造</span>` : locked ? `<span class="tag-locked">${reason}</span>` : `<button type="button" data-action="build" data-type="${type}" class="pixel-button small"${status.ok ? "" : " disabled"}>${status.ok ? "建造" : reason}</button>`}</div></div>`;
    }
    html += `</div>`;
    const combos = activeCombos();
    html += `<h3 class="sub-heading">相邻组合${combos.length ? `<em>${combos.length} 组生效中</em>` : ""}</h3>`;
    html += combos.length
      ? `<div class="combo-list">${combos.map(combo => `<div class="combo-row"><strong>✦ ${combo.name}</strong><small>${combo.desc}</small></div>`).join("")}</div>`
      : `<p class="panel-note">把特定设施建在相邻地块上会发动组合，例如：铁匠铺 + 冒险者公会 → 武装公会。</p>`;
    const builtSites = SITES.filter(site => siteState(site.id));
    if (builtSites.length) {
      html += `<h3 class="sub-heading">设施一览<small>点「升级」提升设施等级</small></h3><div class="site-list">`;
      for (const site of builtSites) {
        const state = siteState(site.id);
        const info = BUILDINGS[state.type];
        const floorTag = (state.floors || 1) > 1 ? ` · ${(state.floors || 1)}F` : "";
        html += `<div class="site-row"><div class="site-info"><strong>${info.name}<em class="lv-tag">Lv.${state.level || 1}${floorTag}</em></strong><small>${site.label}${state.state === "building" ? ` · 建造中 ${Math.ceil(state.timer)} 秒` : siteActionSummary(site)}${floorUnlockText(state)}</small></div>${siteButtons(site)}</div>`;
      }
      html += `</div>`;
    }
    html += `<h3 class="sub-heading">城镇志<small>${town.milestones.length}/${MILESTONES.length}</small></h3><div class="milestone-list">`;
    for (const milestone of MILESTONES) {
      const done = town.milestones.includes(milestone.id);
      html += `<div class="milestone-row${done ? " done" : ""}"><div class="adv-info"><strong>${done ? "✓ " : ""}${milestone.name}</strong><small>${milestone.desc} · 奖励 ${milestone.reward.gold || 0} 金币${milestone.reward.pop ? ` +${milestone.reward.pop} 人气` : ""}</small></div>${done ? `<span class="tag-done">已达成</span>` : `<span class="tag-locked">进行中</span>`}</div>`;
    }
    html += `</div>`;
    return html + `</section>`;
  }
  function siteActionSummary(site) {
    const town = game.town;
    switch (siteState(site.id).type) {
      case "potion": return `治疗 ${town.potionStock.heal} · 法力 ${town.potionStock.mana}`;
      case "bakery": return `面包 ×${town.bakery.ready}`;
      case "farm": return `小麦 ×${town.farm.ready}`;
      case "spring": return game.player.buff > 0 ? `斗志 ${Math.ceil(game.player.buff)} 秒` : "可泡温泉";
      case "training": return `已训练 ${town.training} 次 · 生命上限 ${game.player.maxHp}`;
      case "guild": return `冒险者 ${town.adventurers.length}/${guildSlots()} · 寄存箱 ${town.guild.delivery.length}`;
      case "library": return `研究 ${town.research.length}/${RESEARCH.length}`;
      case "starTower": return "每天清晨降下星愿祝福";
      case "goldenHall": return "货架 +4 · 出售价 +10%";
      case "studio": {
        const p = game.town.studio.project;
        return p ? (p.phase === "polish" ? "打磨完成后发售" : `开发中 · 剩 ${Math.max(0, p.daysLeft)} 天`) : `粉丝 ${game.town.studio.fans} · 团队 ${game.town.studio.staff.length}/4`;
      }
      default: return "被动生效";
    }
  }
  function siteButtons(site) {
    const state = siteState(site.id);
    if (!state || state.state !== "done") return "";
    const buttons = [];
    const type = state.type;
    if (state.level < 3) buttons.push(`<button type="button" data-action="upgrade" data-site="${site.id}" class="pixel-button small">升级 ${upgradeCost(site.id)}</button>`);
    const fdef = floorDef(type);
    if (fdef && (state.floors || 1) < fdef.max) {
      if (state.floorState === "building") buttons.push(`<button type="button" class="pixel-button small secondary" disabled>加盖中 ${Math.ceil(state.floorTimer)}s</button>`);
      else buttons.push(`<button type="button" data-action="floor" data-site="${site.id}" class="pixel-button small">加盖 ${(state.floors || 1) + 1}F · ${floorCost(site.id)}</button>`);
    }
    if (type === "potion") buttons.push(`<button type="button" data-action="collect-potions" class="pixel-button small">领取药水</button>`);
    if (type === "bakery") buttons.push(`<button type="button" data-action="collect-bakery" class="pixel-button small">领取面包</button>`);
    if (type === "farm") buttons.push(`<button type="button" data-action="harvest" class="pixel-button small">收获</button>`);
    if (type === "spring") buttons.push(`<button type="button" data-action="soak" class="pixel-button small">泡温泉</button>`);
    if (type === "training") buttons.push(`<button type="button" data-action="train" class="pixel-button small">训练 ${trainingCost()}</button>`);
    if (type === "guild") {
      buttons.push(`<button type="button" data-action="tab" data-tab="guild" class="pixel-button small">公会</button>`);
      if (game.town.guild.delivery.length) buttons.push(`<button type="button" data-action="collect-delivery" class="pixel-button small">取出 ×${game.town.guild.delivery.length}</button>`);
    }
    if (type === "library") buttons.push(`<button type="button" data-action="tab" data-tab="research" class="pixel-button small">研究</button>`);
    if (type === "studio") buttons.push(`<button type="button" data-action="tab" data-tab="studio" class="pixel-button small">工作室</button>`);
    buttons.push(`<button type="button" data-action="demolish" data-site="${site.id}" class="pixel-button small secondary">拆除</button>`);
    return `<div class="site-actions">${buttons.join("")}</div>`;
  }
  function studioHTML() {
    const town = game.town;
    const st = town.studio;
    if (!hasBuilding("studio")) return lockedPanel("游戏公司", "城镇达到「繁荣城市」后，在「建设」里建造游戏公司。招募团队、开发游戏、上架 Switch，让星落镇玩上你做的游戏。");
    const plan = game.studioPlan || { sizeId: "small", genreId: 0, themeId: 0 };
    const size = STUDIO_SIZES.find(s => s.id === plan.sizeId) || STUDIO_SIZES[0];
    let html = `<section class="panel-section"><div class="panel-heading"><h2>游戏公司</h2><span>Lv.${studioLevel()} · 粉丝 ${st.fans}</span></div>`;
    const switchPct = Math.round(switchRate() * 100);
    html += `<div class="shop-stats"><span>团队 <strong>${st.staff.length}/${STUDIO_MAX_STAFF}</strong></span><span>掌机持有率 <strong>${switchPct}%</strong></span><span>已售出掌机 <strong>${st.consolesSold}</strong></span></div>`;
    html += `<div class="rank-bar"><i style="width:${switchPct}%"></i></div>`;
    if (st.project) {
      const p = st.project;
      if (p.phase === "dev") {
        const done = p.totalDays - Math.max(0, p.daysLeft);
        html += `<div class="gear-card"><small>开发中</small><h3>${escapeHTML(p.name)}</h3>
          <div class="rank-bar"><i style="width:${Math.round((done / p.totalDays) * 100)}%"></i></div>
          <p>剩余 ${Math.max(0, p.daysLeft)} 天 · 开发点数 ${p.points}（每天 +${staffDevPerDay()}）</p>
          <small>项目期间每天都会推进，记得回来收反馈。</small></div>`;
      } else {
        html += `<div class="gear-card"><small>开发完成！</small><h3>选择打磨方案：${escapeHTML(p.name)}</h3>
          <button type="button" data-action="studio-polish" data-grade="0" class="pixel-button wide secondary">直接发售 · 免费</button>
          <button type="button" data-action="studio-polish" data-grade="1" class="pixel-button wide"${game.gold >= 300 ? "" : " disabled"}>常规打磨 · 300 金币（品质 +0.5）</button>
          <button type="button" data-action="studio-polish" data-grade="2" class="pixel-button wide"${game.gold >= 800 ? "" : " disabled"}>精修 · 800 金币（品质 +1.0）</button>
          ${st.petition ? `<small class="center-note">采纳打磨会自动回应玩家请愿：品质额外 +0.3</small>` : ""}</div>`;
      }
    } else {
      html += `<h3 class="sub-heading">新项目企划</h3>`;
      html += `<div class="lot-grid">${STUDIO_SIZES.map(s => `<button type="button" data-action="studio-size" data-size="${s.id}" class="pixel-button small ${plan.sizeId === s.id ? "" : "secondary"}"${game.gold >= s.cost ? "" : " disabled"}>${s.name} · ${s.cost}G</button>`).join("")}</div>`;
      html += `<div class="lot-grid">${STUDIO_GENRES.map((g, i) => `<button type="button" data-action="studio-genre" data-index="${i}" class="pixel-button small ${plan.genreId === i ? "" : "secondary"}">${g.name}·基础${g.base}</button>`).join("")}</div>`;
      html += `<div class="lot-grid">${STUDIO_THEMES.map((t, i) => {
        const ok = themeUnlocked(t);
        return `<button type="button" data-action="studio-theme" data-index="${i}" class="pixel-button small ${plan.themeId === i ? "" : "secondary"}"${ok ? "" : " disabled"}>${t.name}${ok ? "" : `（${t.reqText}）`}</button>`;
      }).join("")}</div>`;
      const canStart = game.gold >= size.cost && st.staff.length >= 1;
      html += `<button type="button" data-action="studio-confirm" class="pixel-button wide"${canStart ? "" : " disabled"}>开始开发 · ${size.cost} 金币（周期 ${size.days} 天）</button>`;
      if (st.staff.length < 1) html += `<small class="center-note">先招募至少 1 名团队成员才能立项</small>`;
    }
    html += `<h3 class="sub-heading">团队（每人每天 +4 点数，技能计入品质）</h3>`;
    html += st.staff.length ? st.staff.map(member => `<div class="item-row"><div class="adv-info"><strong>${member.role} · ${escapeHTML(member.name)}</strong><small>技能 Lv.${member.skill}</small></div></div>`).join("") : `<div class="empty-state">还没有团队成员</div>`;
    html += `<button type="button" data-action="studio-hire" class="pixel-button wide"${st.staff.length >= STUDIO_MAX_STAFF || game.gold < studioHireCost() ? " disabled" : ""}>招募成员 · ${studioHireCost()} 金币</button>`;
    html += `<h3 class="sub-heading">发售中的游戏</h3>`;
    html += st.releases.length ? st.releases.map(rel => `<div class="item-row"><div class="adv-info"><strong>${escapeHTML(rel.name)}${rel.master ? " 🏆" : ""}</strong><small>${"★".repeat(rel.stars)}${"☆".repeat(5 - rel.stars)} · 已售 ${rel.sold} 份 · 收入 ${rel.revenue} 金币${rel.age > STUDIO_HEAT.length ? " · 已进入长尾" : ""}</small></div></div>`).join("") : `<div class="empty-state">还没有发布任何游戏</div>`;
    html += `<h3 class="sub-heading">Switch 生态</h3>`;
    const perConsole = Math.max(1, Math.round((0.6 / Math.max(24, cityPopulation())) * 100));
    html += `<p class="panel-note">城里 ${switchPct}% 的家庭有掌机（累计售出 ${st.consolesSold} 台，约每卖 1 台 +${perConsole}%）。把 Switch 上架到店铺货架，城民会时不时专门进店问货；每卖出一台，持有率立刻上涨，你的游戏就多一批买家，掌机玩家每天还会直接订购卡带。</p>`;
    html += `<button type="button" data-action="studio-switch" class="pixel-button wide"${game.gold >= 990 && game.shelf.length < shelfCapacity() ? "" : " disabled"}>上架 Switch · 990 金币（货架价 1800）</button>`;
    if (st.petition) html += `<div class="milestone-row"><div class="adv-info"><strong>玩家请愿</strong><small>${escapeHTML(st.petition.text)}——打磨发售可回应，品质额外 +0.3</small></div></div>`;
    if (st.reviewLog.length) html += `<h3 class="sub-heading">最新反馈</h3>` + st.reviewLog.slice(0, 4).map(r => `<div class="item-row"><div class="adv-info"><strong>${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)}</strong><small>${escapeHTML(r.text)}</small></div></div>`).join("");
    if (st.awards.length) html += `<h3 class="sub-heading">领奖台</h3>` + st.awards.map(a => `<div class="item-row"><div class="adv-info"><strong>🏆 ${escapeHTML(a.name)}</strong><small>${escapeHTML(a.game)} · 第 ${a.day} 天</small></div></div>`).join("");
    return html + `</section>`;
  }
  function guildHTML() {
    const town = game.town;
    if (!hasBuilding("guild")) return lockedPanel("冒险者公会", "在「建设」里建造冒险者公会后，可以招募冒险者自动下地下城，并接取收购委托。");
    const guild = town.guild;
    let html = `<section class="panel-section"><div class="panel-heading"><h2>冒险者公会</h2><span>Lv.${guild.level} · ${town.adventurers.length}/${guildSlots()} 人</span></div>`;
    const upgradeCost = guildUpgradeCost();
    if (upgradeCost) html += `<button type="button" data-action="upgrade-guild" class="pixel-button wide secondary">升级公会 · ${upgradeCost} 金币（席位 ${guildSlots() + 1}）</button>`;
    html += `<div class="request-box"><div class="request-head"><strong>寄存箱</strong><span>${guild.delivery.length}/12 件</span></div><p>`;
    html += guild.delivery.length
      ? `${guild.delivery.slice(0, 6).map(item => `<span class="loot-tag" style="color:${RARITIES[item.rarity].color}">${escapeHTML(item.name)}</span>`).join("")}${guild.delivery.length > 6 ? `<span class="loot-tag">…</span>` : ""}`
      : "冒险者会把地下城带回来的战利品放在这里。";
    html += `</p><button type="button" data-action="collect-delivery" class="pixel-button small"${guild.delivery.length ? "" : " disabled"}>全部取出</button></div>`;
    if (guild.request) {
      const owned = game.inventory.filter(item => item.name === guild.request.name).length;
      html += `<div class="request-box"><div class="request-head"><strong>今日委托</strong><span>报酬 ${guild.request.reward} 金币</span></div>
      <p>收购 ${escapeHTML(guild.request.name)} ×${guild.request.count}（背包 ${owned}）</p>
      <button type="button" data-action="deliver-request" class="pixel-button small"${owned >= guild.request.count ? "" : " disabled"}>交付委托</button></div>`;
    } else {
      html += `<div class="request-box muted"><div class="request-head"><strong>今日委托</strong></div><p>${guild.requestCooldown ? "今天的委托已完成，明天发布新的。" : "明天公会会发布新的收购委托。"}</p></div>`;
    }
    html += `<h3 class="sub-heading">冒险者</h3>`;
    html += town.adventurers.length
      ? `<div class="adv-list">${town.adventurers.map(adv => {
          const cls = ADV_CLASSES[adv.cls];
          const pct = adv.state === "exploring" ? 100 : clamp(1 - adv.timer / expeditionInterval(adv), 0, 1);
          return `<div class="adv-row" style="border-left-color:${cls.color}"><div class="adv-info"><strong style="color:${cls.color}">${cls.name} ${escapeHTML(adv.name)}</strong><small>Lv.${adv.level} · 探险 ${adv.expeditions} 次 · ${adv.state === "exploring" ? "<em>正在地下城…</em>" : `${Math.ceil(adv.timer)} 秒后出发`}</small><div class="adv-bar"><i style="width:${Math.round(pct * 100)}%;background:${cls.color}"></i></div></div></div>`;
        }).join("")}</div>`
      : `<div class="empty-state">还没有冒险者<br><small>从下面的候选人中招募</small></div>`;
    html += `<h3 class="sub-heading">今日候选人<small>每天刷新</small></h3>`;
    html += town.candidates.length
      ? `<div class="cand-list">${town.candidates.map((cand, index) => {
          const cls = ADV_CLASSES[cand.cls];
          return `<div class="cand-row" style="border-left-color:${cls.color}"><div class="adv-info"><strong style="color:${cls.color}">${cls.name} ${escapeHTML(cand.name)}</strong><small>Lv.${cand.level} · ${cls.trait}</small></div><button type="button" data-action="recruit" data-index="${index}" class="pixel-button small"${game.gold >= cand.cost && town.adventurers.length < guildSlots() ? "" : " disabled"}>招募 ${cand.cost}</button></div>`;
        }).join("")}</div>`
      : `<p class="panel-note">候选人明天刷新。</p>`;
    return html + `</section>`;
  }
  function researchHTML() {
    const town = game.town;
    if (!hasBuilding("library")) return lockedPanel("图书馆 · 研究", "在「建设」里建造图书馆后，可以用金币与地下城战利品研究永久加成。");
    let html = `<section class="panel-section"><div class="panel-heading"><h2>研究</h2><span>${town.research.length}/${RESEARCH.length}</span></div>
    <p class="panel-note">研究消耗背包里的指定战利品与金币，效果永久生效。</p><div class="research-list">`;
    for (const entry of RESEARCH) {
      const status = researchStatus(entry);
      html += `<div class="research-row${status.done ? " done" : ""}"><div class="adv-info"><strong>${entry.name}</strong><small>${entry.desc}</small><small class="req">需要 ${entry.item} ×${entry.count}（背包 ${status.owned}）· ◆ ${entry.cost}</small></div>${status.done ? `<span class="tag-done">已完成</span>` : `<button type="button" data-action="research" data-id="${entry.id}" class="pixel-button small"${status.enough ? "" : " disabled"}>研究</button>`}</div>`;
    }
    return html + `</div></section>`;
  }
  function lockedPanel(title, text) {
    return `<section class="panel-section"><div class="panel-heading"><h2>${title}</h2></div><div class="empty-state">尚未建造<br><small>${text}</small></div><button type="button" data-action="tab" data-tab="build" class="pixel-button wide">前往城镇建设</button></section>`;
  }

  // ---------- 城建面板样式（动态注入，避免占用 style.css） ----------
  function injectCityStyles() {
    if (document.getElementById("cityStyles")) return;
    const style = document.createElement("style");
    style.id = "cityStyles";
    style.textContent = [
      /* ---------- 侧栏外框、滚动条 ---------- */
      ".side-panel{background:radial-gradient(circle at 50% -10%,#4a3418 0,transparent 55%),linear-gradient(180deg,#3a2618 0%,#2a1b10 55%,#1c1209 100%);border:2px solid #c9963a;box-shadow:0 0 0 3px #140d07,0 0 0 5px #5a3c22,0 16px 32px #050302aa,inset 0 1px 0 #7a5630;}",
      ".side-panel::-webkit-scrollbar{width:10px;}",
      ".side-panel::-webkit-scrollbar-track{background:#170f08;}",
      ".side-panel::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#c9963a,#7a5520);border:2px solid #170f08;}",
      /* ---------- 页签 ---------- */
      ".game-tabs{flex-wrap:wrap;gap:5px;padding:9px 9px 10px;background:linear-gradient(180deg,#4a3018,#33200f);border-bottom:2px solid #8f6424;box-shadow:0 6px 14px #00000066;}",
      ".game-tabs .tab-btn:not(.panel-close){flex:1 1 22%;padding:7px 2px;font-size:10.5px;letter-spacing:0;}",
      ".tab-btn{background:linear-gradient(180deg,#2c1c10,#1e140b);border:1px solid #6b4a2f;box-shadow:inset 0 1px 0 #5a3c2255;transition:background .12s,color .12s,box-shadow .12s;}",
      ".tab-btn:hover{color:#fff0cc;background:linear-gradient(180deg,#5a3c22,#3a2618);border-color:#c9963a;box-shadow:0 0 8px #ffd75a33;}",
      ".tab-btn.active{color:#2a1f14;background:linear-gradient(180deg,#f4e4b8,#d8bf8a);border-color:#f0c75a;box-shadow:inset 0 -2px 0 #b99a60,0 0 10px #ffd75a44;}",
      ".tab-btn.panel-close{flex:0 0 29px;color:#c2ad86;background:linear-gradient(180deg,#2c1c10,#1e140b);}",
      /* ---------- 区块与标题 ---------- */
      ".panel-section{padding:15px 13px 22px;animation:panelIn .18s ease-out;}",
      "@keyframes panelIn{from{opacity:0;transform:translateY(5px);}to{opacity:1;transform:none;}}",
      ".panel-heading{margin-bottom:13px;padding-bottom:9px;border-bottom:1px solid #5a3c22;box-shadow:0 1px 0 #c9963a22;}",
      ".panel-heading h2{color:#f0c75a;font-size:20px;letter-spacing:1px;text-shadow:0 1px 0 #000,0 0 10px #ffd75a33;}",
      ".panel-heading>span{padding:4px 8px;color:#2a1f14;background:linear-gradient(180deg,#f4e4b8,#d8bf8a);border:1px solid #8f6424;box-shadow:0 1px 0 #6b4a2f;font:10px/1 var(--font-ascii);}",
      ".panel-note{margin:0 0 13px;padding-left:8px;color:#a99370;border-left:2px solid #5a3c22;font-size:11px;line-height:1.75;}",
      ".sub-heading{display:flex;justify-content:space-between;align-items:baseline;margin:17px 0 9px;color:#e6c98a;font-size:13px;letter-spacing:1px;}",
      ".sub-heading em,.sub-heading small{color:#96825e;font-size:10px;font-style:normal;font-weight:400;}",
      /* ---------- 角色卡与属性 ---------- */
      ".hero-card{display:flex;align-items:center;gap:12px;margin-bottom:12px;padding:12px;background:linear-gradient(135deg,#33210f,#22170d 70%);border:1px solid #7a5520;box-shadow:inset 0 0 0 1px #c9963a22,0 6px 16px #00000066;}",
      ".hero-card img{width:62px;height:86px;flex:0 0 62px;object-fit:contain;image-rendering:pixelated;background:radial-gradient(circle at 50% 68%,#ffd75a26,transparent 72%),#1a110a;border:1px solid #8f6424;box-shadow:inset 0 0 12px #00000088;}",
      ".hero-card strong{display:block;font-size:18px;letter-spacing:1px;text-shadow:0 1px 0 #000;}",
      ".hero-card small{display:block;margin:2px 0 6px;color:#c2ad86;font-size:10px;letter-spacing:1px;}",
      ".hero-card p{margin:0;color:#a99370;font-size:10.5px;line-height:1.65;}",
      ".hero-stats{display:grid;grid-template-columns:1fr 1fr;gap:6px;}",
      ".hero-stats>div{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 8px;background:linear-gradient(180deg,#241a10,#1a110a);border:1px solid #4a3018;border-left:2px solid #8f6424;}",
      ".hero-stats em{color:#96825e;font-size:10px;font-style:normal;white-space:nowrap;}",
      ".hero-stats span{color:#f3e3b8;font-size:11px;text-align:right;}",
      ".hero-stats .xp{display:inline-block;width:42px;height:6px;margin-left:4px;background:#0f0a06;border:1px solid #4a3018;vertical-align:middle;}",
      ".hero-stats .xp b{display:block;height:100%;background:linear-gradient(90deg,#c9963a,#ffd75a);}",
      /* ---------- 技能列表 ---------- */
      ".skill-list{display:grid;gap:6px;}",
      ".skill-row{display:flex;align-items:flex-start;gap:9px;padding:8px 9px;background:linear-gradient(180deg,#241a10,#1b120a);border:1px solid #4a3018;border-left:2px solid #8f6424;transition:background .12s,border-color .12s;}",
      ".skill-row:hover{background:#2b1e12;border-color:#7a5520;}",
      ".skill-row kbd{flex:0 0 auto;min-width:30px;padding:4px 5px;color:#2a1f14;background:linear-gradient(180deg,#f4e4b8,#cbb486);border:1px solid #8f6424;box-shadow:0 1px 0 #6b4a2f;font:10px/1.2 var(--font-ascii);text-align:center;white-space:nowrap;}",
      ".skill-row>div{min-width:0;flex:1;}",
      ".skill-row strong{display:block;color:#f0c75a;font-size:12px;}",
      ".skill-row small{display:block;margin-top:2px;color:#96825e;font-size:9.5px;}",
      ".skill-row p{margin:3px 0 0;color:#a99370;font-size:10px;line-height:1.55;}",
      ".ult-tag{display:inline-block;margin-left:4px;padding:1px 5px;color:#ffd75a;background:#3a2410;border:1px solid #8f6424;font:9px/1.4 var(--font-ascii);font-style:normal;vertical-align:1px;}",
      /* ---------- 等级 / 进度条 ---------- */
      ".rank-block{margin-bottom:12px;padding:11px 12px;background:linear-gradient(180deg,#241a10,#1b120a);border:1px solid #5a3c22;border-left:3px solid #c9963a;box-shadow:inset 0 0 0 1px #c9963a11;}",
      ".rank-line{display:flex;justify-content:space-between;gap:8px;margin-bottom:8px;color:#a99370;font-size:10px;}",
      ".rank-line strong{color:#ffd985;font:700 15px/1 var(--font-ascii);text-shadow:0 1px 0 #000;}",
      ".rank-bar{height:8px;background:#0f0a06;border:1px solid #4a3018;box-shadow:inset 0 1px 3px #000;}",
      ".rank-bar i{display:block;height:100%;background:linear-gradient(90deg,#c9943f,#ffd985);box-shadow:0 0 8px #ffd75a66;transition:width .3s;}",
      /* ---------- 委托 / 热销 / 标签 ---------- */
      ".request-box{margin-bottom:11px;padding:11px;background:linear-gradient(135deg,#2a1d12,#1e140b);border:1px solid #5a3c22;border-left:3px solid #c9963a;}",
      ".request-box.muted{opacity:.68;}",
      ".request-head{display:flex;justify-content:space-between;gap:8px;margin-bottom:7px;color:#e8cf9a;font-size:12px;}",
      ".request-head span{color:#ffd36f;font:700 11px/1.2 var(--font-ascii);text-align:right;}",
      ".request-box p{margin:0 0 8px;color:#a99370;font-size:10.5px;line-height:1.7;}",
      ".request-box small{color:#8f7c5c;font-size:10px;}",
      ".loot-tag{display:inline-block;margin:0 5px 4px 0;padding:2px 7px;color:#e6d6b6;background:#2a1d12;border:1px solid #6b4a2f;font-size:10px;}",
      /* ---------- 装备 / 商店 ---------- */
      ".shop-stats{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;margin-bottom:12px;padding:10px;background:linear-gradient(180deg,#241a10,#1a110a);border:1px solid #4a3018;}",
      ".shop-stats span{flex:1 1 44%;color:#96825e;font-size:10px;}",
      ".shop-stats strong{display:inline-block;margin-top:4px;color:#ffd985;font:700 12px/1 var(--font-ascii);}",
      ".gear-card{margin-bottom:11px;padding:12px;background:linear-gradient(135deg,#2a1d12,#1e140b);border:1px solid #5a3c22;border-left:3px solid #8f6424;}",
      ".gear-card>small{color:#8f7c5c;font:10px/1 var(--font-ascii);}",
      ".gear-card h3{margin:6px 0;color:#f0c75a;font-size:17px;text-shadow:0 1px 0 #000;}",
      ".gear-card p{margin:0 0 7px;color:#a99370;font-size:11px;}",
      ".gear-card .pixel-button{white-space:normal;line-height:1.6;}",
      ".gear-card .pixel-button+small,.gear-card>small.center-note{display:block;margin-top:7px;text-align:center;color:#8f7c5c;font-size:10px;}",
      ".max-level{margin-top:10px;padding:9px;color:#f0c75a;background:#33200f;border:1px solid #8f6424;text-align:center;font-size:11px;}",
      /* ---------- 转职 / 职业切换 ---------- */
      ".adv-card{display:flex;align-items:center;gap:10px;margin-bottom:8px;padding:9px 10px;background:linear-gradient(135deg,#2a1d12,#1e140b);border:1px solid #5a3c22;border-left:3px solid #8f6424;}",
      ".adv-card img{width:40px;height:56px;flex:0 0 40px;object-fit:contain;image-rendering:pixelated;background:#1a110a;border:1px solid #4a3018;}",
      ".adv-card>div{min-width:0;flex:1;}",
      ".adv-card strong{display:block;font-size:13px;}",
      ".adv-card small{display:block;color:#96825e;font-size:9.5px;line-height:1.5;}",
      ".adv-card p{margin:3px 0;color:#a99370;font-size:10px;line-height:1.55;}",
      ".switch-list{display:grid;gap:6px;}",
      ".switch-row{display:flex;align-items:center;gap:9px;padding:8px 9px;background:linear-gradient(180deg,#241a10,#1a110a);border:1px solid #4a3018;border-left:3px solid #8f6424;}",
      ".switch-row img{width:32px;height:44px;flex:0 0 32px;object-fit:contain;image-rendering:pixelated;background:#1a110a;border:1px solid #4a3018;}",
      ".switch-info{min-width:0;flex:1;}",
      ".switch-info strong{display:block;font-size:12px;}",
      ".switch-info small{display:block;color:#96825e;font-size:9.5px;line-height:1.5;}",
      /* ---------- 建设 ---------- */
      ".build-list{display:grid;gap:8px;}",
      ".build-card{padding:10px;background:linear-gradient(180deg,#241a10,#1a110a);border:1px solid #4a3018;border-left:3px solid #8f6424;}",
      ".build-card.locked{opacity:.6;border-left-color:#4a3018;}",
      ".build-card-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;}",
      ".build-card-head strong{color:#f0dcae;font-size:13px;}",
      ".build-card .cost{color:#ffd36f;font:700 12px/1 var(--font-ascii);}",
      ".build-card p{margin:0 0 8px;color:#a99370;font-size:10.5px;line-height:1.6;}",
      ".build-card-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;}",
      ".build-card-foot small{color:#8f7c5c;font-size:9.5px;}",
      ".placing-box{margin-bottom:12px;padding:10px;background:#2e2114;border:1px dashed #c99a55;}",
      ".placing-box strong{color:#ffdf9a;font-size:13px;}",
      ".placing-box p{margin:6px 0;color:#a99370;font-size:11px;}",
      ".lot-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;}",
      ".combo-list{display:grid;gap:6px;}",
      ".combo-row{padding:8px 10px;background:#2a1d12;border:1px solid #5a3c22;border-left:3px solid #e0b35c;}",
      ".combo-row strong{display:block;color:#ffd985;font-size:12px;}",
      ".combo-row small{color:#a99370;font-size:10px;}",
      /* ---------- 地块 / 公会 / 研究 ---------- */
      ".site-list{display:grid;gap:6px;}",
      ".site-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 9px;background:linear-gradient(180deg,#241a10,#1a110a);border:1px solid #4a3018;}",
      ".site-info strong{display:block;color:#e6d6b6;font-size:12px;}",
      ".site-info small{color:#96825e;font-size:10px;}",
      ".site-actions{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;}",
      ".tag-done{padding:4px 7px;color:#8fd9a8;background:#1f2a24;border:1px solid #4d6a58;font-size:10px;}",
      ".tag-locked{padding:4px 7px;color:#c9a0e0;background:#2a2036;border:1px solid #5a4a66;font-size:10px;}",
      ".adv-list,.cand-list{display:grid;gap:6px;}",
      ".adv-row,.cand-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 9px;background:linear-gradient(180deg,#241a10,#1a110a);border:1px solid #4a3018;border-left:3px solid #8f6424;}",
      ".adv-info{min-width:0;flex:1;}",
      ".adv-info strong{display:block;font-size:12px;}",
      ".adv-info small{display:block;color:#96825e;font-size:10px;line-height:1.5;}",
      ".adv-info small em{color:#8fd3ff;font-style:normal;}",
      ".adv-bar{height:5px;margin-top:5px;background:#0f0a06;border:1px solid #3a2a1a;}",
      ".adv-bar i{display:block;height:100%;}",
      ".research-list{display:grid;gap:6px;}",
      ".research-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px;background:linear-gradient(180deg,#241a10,#1a110a);border:1px solid #4a3018;border-left:3px solid #5f7fb0;}",
      ".research-row.done{opacity:.6;border-left-color:#4f9d6b;}",
      ".research-row .req{color:#c9a86e;}",
      ".lv-tag{display:inline-block;margin-left:6px;padding:1px 5px;color:#ffd985;background:#2a1d12;border:1px solid #6b4a2f;font:700 9px/1.4 var(--font-ascii);font-style:normal;vertical-align:1px;}",
      ".event-box{display:flex;flex-direction:column;gap:3px;margin-bottom:10px;padding:8px 10px;background:#2a1d12;border:1px solid #7a5c2e;border-left:3px solid #e0b35c;}",
      ".event-box strong{color:#ffd985;font-size:12px;}",
      ".event-box span{color:#a99370;font-size:10px;}",
      ".milestone-list{display:grid;gap:6px;}",
      ".milestone-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 9px;background:linear-gradient(180deg,#241a10,#1a110a);border:1px solid #4a3018;border-left:3px solid #9a6f9a;}",
      ".milestone-row.done{opacity:.75;border-left-color:#4f9d6b;}",
      ".partner-tag{margin-top:8px;padding:8px 10px;color:#ff9fb0;background:#2a1e26;border:1px solid #7a4a5a;font-size:11px;text-align:center;}",
      /* ---------- 通用小件 ---------- */
      ".empty-state{padding:30px 10px;color:#c2ad86;background:linear-gradient(180deg,#241a10,#1a110a);border:2px dashed #5a3c22;text-align:center;font-size:12px;line-height:2;}",
      ".empty-state small{color:#8f7c5c;font-size:11px;}",
      ".stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:13px;}",
      ".stat-grid span{color:#96825e;font-size:10px;padding:8px;background:#1a110a;border:1px solid #4a3018;text-align:center;}",
      ".stat-grid strong{display:block;margin-top:5px;color:#ffd985;font:12px/1 var(--font-ascii);}",
      ".price-label{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0;color:#f3e3b8;font-size:11px;}",
      ".price-label select{max-width:155px;padding:7px;color:#2a1f14;background:linear-gradient(180deg,#f4e4b8,#d8bf8a);border:1px solid #8f6424;font-size:11px;}",
      ".pixel-button[disabled]{opacity:.45;cursor:not-allowed;filter:none;box-shadow:none;}",
      ".pixel-button{transition:background .12s,filter .12s,box-shadow .12s;}",
      ".pixel-button:hover{box-shadow:inset 0 2px 0 #d79a5f,inset 0 -3px 0 #4a2f1a,0 0 10px #ffd75a33;}"
    ].join("");
    (document.head || document.body).appendChild(style);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
  }

  function addMessage(text, type = "info") {
    if (!game) return;
    game.messages.push({ text, type, time: Date.now() });
    if (game.messages.length > 30) game.messages.shift();
    panelDirty = true;
  }

  let stageLabelNode = null;
  function updateExternalUI() {
    setText("goldText", formatGold(game.gold));
    setText("areaText", game.mode === "dungeon" ? `地下城 ${game.dungeon.room + 1}/${game.dungeon.rooms?.length || 4}` : game.mode === "town" ? "星落镇" : "我的地下城");
    setText("dayText", `第 ${game.day} 天 · 守护 ${game.legend?.year || GUARD_START_YEAR}/${GUARD_END_YEAR} 年`);
    setText("questText", currentQuest());
    setText("saveStatus", game.storageOK ? "本地自动存档" : "存档不可用");
    if (!stageLabelNode) stageLabelNode = document.querySelector(".frame-bottom > span:not([class])");
    if (stageLabelNode) {
      const stage = game.mode === "title" ? "MY DUNGEON / 我的地下城"
        : game.mode === "dungeon" && game.dungeon ? `DUNGEON ${game.dungeon.room + 1}/${game.dungeon.rooms?.length || 4} / 地下城`
        : game.mode === "interior" ? "STAR FALL TOWN / 室内" : "STAR FALL TOWN / 星落镇";
      if (stageLabelNode.textContent !== stage) stageLabelNode.textContent = stage;
    }
    const hpBar = document.getElementById("hpBar");
    if (hpBar) {
      const hpWidth = `${clamp(game.player.hp / game.player.maxHp * 100, 0, 100)}%`;
      if (hpBar.style.width !== hpWidth) hpBar.style.width = hpWidth;
    }
    const mpBar = document.getElementById("mpBar");
    if (mpBar) {
      const mpWidth = `${clamp(game.player.mp / game.player.maxMp * 100, 0, 100)}%`;
      if (mpBar.style.width !== mpWidth) mpBar.style.width = mpWidth;
    }
    setText("hpText", `${Math.ceil(game.player.hp)}/${game.player.maxHp}`);
    setText("mpText", `${Math.floor(game.player.mp)}/${game.player.maxMp}`);
  }

  function setText(id, value) {
    const node = document.getElementById(id);
    if (node && node.textContent !== String(value)) node.textContent = value;
  }

  function questTier() { return Math.min(2, Math.floor((game.questsDone || 0) / 3)); }
  function makeQuest(id) {
    const def = QUESTS.find(item => item.id === id) || QUESTS[0];
    return {
      id: def.id, name: def.name, text: def.text,
      need: def.needs[questTier()] || def.needs[0], have: 0,
      gold: def.gold + (game.questsDone || 0) * 10, pop: def.pop
    };
  }
  function newQuest(excludeId = "") {
    const pool = QUESTS.filter(def => def.id !== excludeId);
    return makeQuest(choose(pool).id);
  }
  function completeQuest() {
    const quest = game.quest;
    if (!quest) return;
    game.gold += quest.gold;
    earnPopularity(quest.pop);
    gainHeroXp(20);
    game.questsDone = (game.questsDone || 0) + 1;
    addMessage(`委托完成：${quest.name}！奖励 ${quest.gold} 金币、人气 +${quest.pop}、经验 +20。`, "rare");
    playSound("rare");
    game.quest = newQuest(quest.id);
    addMessage(`新的冒险委托：${game.quest.name} — ${game.quest.text.replace("%n", game.quest.need)}。`, "info");
    panelDirty = true;
    saveGame();
  }
  function questProgress(type, amount = 1) {
    const quest = game.quest;
    if (!quest || quest.id !== type) return;
    quest.have = Math.min(quest.need, (quest.have || 0) + amount);
    if (quest.have >= quest.need) completeQuest();
    else panelDirty = true;
  }
  function normalizeQuest(saved) {
    const def = saved && QUESTS.find(item => item.id === saved.id);
    if (!def) return makeQuest("kill");
    const need = clamp(Number(saved.need) | 0 || def.needs[0], 1, 99);
    return {
      id: def.id, name: def.name, text: def.text, need,
      have: clamp(Number(saved.have) | 0, 0, need),
      gold: clamp(Number(saved.gold) | 0 || def.gold, 1, 9999),
      pop: clamp(Number(saved.pop) | 0 || def.pop, 0, 50)
    };
  }
  function currentQuest() {
    const quest = game.quest;
    if (!quest) return "整理行囊，准备出发";
    return `${quest.name}：${quest.text.replace("%n", quest.need)}（${Math.min(quest.have, quest.need)}/${quest.need}）`;
  }

  function normalizeBeasts(saved) {
    const party = Array.isArray(saved?.party) ? saved.party.filter(beast => beast && BEAST_SPECIES[beast.species]).slice(0, 6).map(beast => {
      const normalized = { uid: Number(beast.uid) || uid++, species: beast.species, level: clamp(Number(beast.level) | 0, 1, 50), xp: Math.max(0, Number(beast.xp) | 0), hp: 1 };
      const maxHp = beastStats(normalized).maxHp;
      normalized.hp = clamp(Number.isFinite(Number(beast.hp)) ? Number(beast.hp) : maxHp, 0, maxHp);
      return normalized;
    }) : [];
    if (!party.length) party.push(createBeast("rongjiao", 4));
    const seen = {};
    if (saved?.seen && typeof saved.seen === "object") {
      for (const [id, value] of Object.entries(saved.seen)) {
        if (BEAST_SPECIES[id]) seen[id] = clamp(Number(value) | 0, 0, 2);
      }
    }
    return {
      party,
      active: clamp(Number(saved?.active) | 0, 0, party.length - 1),
      balls: clamp(Number(saved?.balls) | 0, 0, 99),
      captureBonus: clamp(Number(saved?.captureBonus) || 0, 0, 0.5),
      food: clamp(Number(saved?.food) | 0, 0, 20),
      seen
    };
  }

  function normalizeRelations(saved) {
    const relations = {};
    for (const npc of NPC_DEFS) {
      const relation = saved?.[npc.id] || {};
      relations[npc.id] = {
        affinity: clamp(Number(relation.affinity) | 0, 0, 100),
        lastTalkDay: Math.max(0, Number(relation.lastTalkDay) | 0),
        lastGiftDay: Math.max(0, Number(relation.lastGiftDay) | 0),
        rewards: Array.isArray(relation.rewards) ? relation.rewards.filter(value => [20, 50, 80].includes(value)) : []
      };
    }
    return relations;
  }

  function saveGame() {
    if (!game || game.mode === "title" || game.battle) return;
    const snapshot = {
      version: 3,
      gold: game.gold, day: game.day, dayClock: game.dayClock,
      weaponTier: game.weaponTier, armorTier: game.armorTier, shopTier: game.shopTier,
      weaponPlus: game.weaponPlus, armorPlus: game.armorPlus, salesStreak: game.salesStreak,
      breakerOwned: game.breakerOwned, weaponKind: game.weaponKind,
      quest: game.quest, questsDone: game.questsDone,
      legend: game.legend,
      difficulty: game.difficulty, bestClear: game.bestClear,
      gear: game.gear, bossWeapons: game.bossWeapons, bossWeaponId: game.bossWeaponId, activeBossSkill: game.activeBossSkill,
      inventory: game.inventory, shelf: game.shelf, stats: game.stats,
      hero: game.hero, beasts: game.beasts, relations: game.relations,
      player: { hp: game.player.hp, mp: game.player.mp },
      town: game.town, potions: game.potions, bread: game.bread, buff: game.player.buff,
      dungeon: game.dungeon?.iso ? null : game.dungeon,
      savedInDungeon: game.dungeon?.iso ? false : game.mode === "dungeon" || (game.mode === "dead" ? false : game.savedInDungeon),
      uid
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot));
      game.storageOK = true;
      game.hadSave = true;
    } catch (error) {
      game.storageOK = false;
      if (!game.storageWarned) {
        game.storageWarned = true;
        addMessage("浏览器禁止本地存档，本次仍可正常游玩。", "bad");
      }
    }
  }

  function loadGame() {
    let snapshot;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      snapshot = JSON.parse(raw);
      if (!snapshot || ![1, 2, 3].includes(snapshot.version)) return false;
    } catch (error) {
      game.storageOK = false;
      return false;
    }
    game.gold = clamp(Number(snapshot.gold) || 0, 0, 9999999);
    game.day = Math.max(1, Number(snapshot.day) || 1);
    game.dayClock = Number(snapshot.dayClock) || 0;
    game.weaponTier = clamp(snapshot.weaponTier | 0, 0, WEAPONS.length - 1);
    game.armorTier = clamp(snapshot.armorTier | 0, 0, ARMORS.length - 1);
    game.weaponPlus = clamp(Number(snapshot.weaponPlus) | 0, 0, 5);
    game.armorPlus = clamp(Number(snapshot.armorPlus) | 0, 0, 5);
    game.breakerOwned = !!snapshot.breakerOwned;
    game.weaponKind = game.breakerOwned && snapshot.weaponKind === "breaker" ? "breaker" : "sword";
    game.salesStreak = Math.max(0, Number(snapshot.salesStreak) | 0);
    game.questsDone = Math.max(0, Number(snapshot.questsDone) | 0);
    game.quest = normalizeQuest(snapshot.quest);
    const savedLegend = snapshot.legend || {};
    game.legend = {
      year: clamp(Number(savedLegend.year) | 0 || GUARD_START_YEAR, GUARD_START_YEAR, GUARD_END_YEAR),
      cycle: Math.max(1, Math.min(99, Number(savedLegend.cycle) | 0 || 1)),
      completed: Boolean(savedLegend.completed),
      introShown: Boolean(savedLegend.introShown)
    };
    game.shopTier = clamp(snapshot.shopTier | 0, 1, 3);
    game.difficulty = Math.max(1, snapshot.difficulty | 0);
    game.bestClear = Math.max(0, snapshot.bestClear | 0);
    game.town = mergeTown(snapshot.town);
    recalcTown();
    if (hasBuilding("guild")) {
      generateCandidates();
      generateRequest();
    }
    game.inventory = Array.isArray(snapshot.inventory) ? snapshot.inventory.filter(validItem).slice(0, inventoryCapacity()) : [];
    game.shelf = Array.isArray(snapshot.shelf) ? snapshot.shelf.filter(entry => entry && validItem(entry.item) && [0.8, 1, 1.2].includes(entry.factor)).slice(0, shelfCapacity()) : [];
    game.stats = { ...game.stats, ...(snapshot.stats || {}) };
    // 旧存档没有 lastRevenue：以当前累计营收作为基线，避免首日误报一大笔营收
    if (!Number.isFinite(Number(snapshot.stats?.lastRevenue))) game.stats.lastRevenue = game.stats.revenue || 0;
    game.hero = {
      level: clamp(Number(snapshot.hero?.level) | 0 || 1, 1, HERO_LEVEL_CAP),
      xp: Math.max(0, Number(snapshot.hero?.xp) | 0),
      cls: CLASSES[snapshot.hero?.cls] ? snapshot.hero.cls : "base",
      awaken: Boolean(snapshot.hero?.awaken),
      bossSkills: Array.isArray(snapshot.hero?.bossSkills) ? snapshot.hero.bossSkills.filter(id => MOVES[id]?.boss) : []
    };
    // 饰品 / Boss 专属武器 / Boss 技能出战位（旧存档自动补默认值）
    const savedGear = snapshot.gear || {};
    game.gear = {};
    for (const slot of EQUIP_SLOTS) {
      const item = savedGear[slot.id];
      game.gear[slot.id] = item && item.equip && item.equip.slot === slot.id ? item : null;
    }
    game.bossWeapons = Array.isArray(snapshot.bossWeapons)
      ? snapshot.bossWeapons.filter(w => w && typeof w.name === "string").map(w => ({ ...w, uid: Number(w.uid) || uid++ }))
      : [];
    game.bossWeaponId = Number(snapshot.bossWeaponId) || null;
    if (game.bossWeaponId && !game.bossWeapons.some(w => w.uid === game.bossWeaponId)) game.bossWeaponId = null;
    game.activeBossSkill = Math.max(0, Number(snapshot.activeBossSkill) | 0);
    if (snapshot.beasts) game.beasts = normalizeBeasts(snapshot.beasts);
    game.relations = normalizeRelations(snapshot.relations);
    applyTraining();
    game.player.hp = clamp(Number(snapshot.player?.hp) || 100, 1, game.player.maxHp);
    game.player.mp = clamp(Number(snapshot.player?.mp) || 50, 0, game.player.maxMp);
    game.player.buff = clamp(Number(snapshot.buff) || 0, 0, 600);
    game.potions = { heal: clamp(Number(snapshot.potions?.heal) | 0, 0, 99), mana: clamp(Number(snapshot.potions?.mana) | 0, 0, 99) };
    game.bread = clamp(Number(snapshot.bread) | 0, 0, 99);
    game.dungeon = validDungeon(snapshot.dungeon) ? snapshot.dungeon : null;
    if (game.dungeon) {
      // 旧存档地牢补齐轮换字段：种子 / 主题 / Boss 图鉴信息
      if (!Number.isFinite(game.dungeon.seed)) game.dungeon.seed = Math.floor(Math.random() * 1e9);
      if (!Number.isFinite(game.dungeon.bossId)) game.dungeon.bossId = bossForRound().id;
      game.dungeon.rooms.forEach((room, index) => {
        if (!Number.isFinite(room.theme)) room.theme = (index + 1) % DUNGEON_THEMES.length;
        const bossSpec = room.specs?.find(spec => spec.type === "boss");
        if (bossSpec && !bossSpec.bossId) bossSpec.bossId = game.dungeon.bossId;
      });
      // 旧存档的地牢是一层楼，这里统一换成新的纵向大厅（楼梯 + 上层探索区）
      const layouts = dungeonLayouts();
      game.dungeon.rooms.forEach((room, index) => {
        if (!Array.isArray(room.platforms) || !room.platforms.some(platform => platform.y === ROOM_GROUND)) room.platforms = layouts[index];
        for (const enemy of room.enemies || []) {
          enemy.z = clamp(Number(enemy.z) || 0, -DEPTH, DEPTH);
          if (!Number.isFinite(enemy.y) || enemy.y > ROOM_GROUND - 10) enemy.y = ROOM_GROUND - 70;
        }
      });
      for (const room of game.dungeon.rooms) {
        if (!room.wild) continue;
        room.wild.level = clamp(Number(room.wild.level) | 0 || 3, 1, 50);
        room.wild.x = clamp(Number(room.wild.x) || 880, 150, ROOM_WIDTH - 180);
        room.wild.y = ROOM_GROUND - 44;
        room.wild.active = room.wild.active !== false;
      }
    }
    game.savedInDungeon = Boolean(snapshot.savedInDungeon && game.dungeon?.active);
    uid = Math.max(Number(snapshot.uid) || 1, ...game.inventory.map(item => item.uid + 1), ...game.shelf.map(entry => entry.id + 1), ...game.town.guild.delivery.map(item => item.uid + 1), ...game.town.adventurers.map(adv => (adv.id || 0) + 1), ...game.town.residents.map(res => (res.id || 0) + 1), ...game.beasts.party.map(beast => beast.uid + 1), ...game.bossWeapons.map(w => w.uid + 1));
    applyGearStats();
    return true;
  }

  function validItem(item) {
    return item && Number.isFinite(item.uid) && typeof item.name === "string" && item.name.length < 30 && Number.isFinite(item.base) && item.rarity >= 0 && item.rarity <= 3;
  }

  function validDungeon(dungeon) {
    return dungeon && dungeon.active && Array.isArray(dungeon.rooms) && dungeon.rooms.length === 4 && dungeon.room >= 0 && dungeon.room <= 3 && dungeon.rooms.every(room => !room.wild || (BEAST_SPECIES[room.wild.species] && Number.isFinite(room.wild.x) && Number.isFinite(room.wild.y)));
  }

  // ---------- 城镇存档合并（v1 存档自动补一个空城镇） ----------
  function mergeTown(saved) {
    const town = createTownState();
    if (!saved || typeof saved !== "object") return town;
    const sites = {};
    if (saved.sites && typeof saved.sites === "object") {
      for (const site of SITES) {
        const state = saved.sites[site.id];
        if (site.fixed || !state || !BUILDINGS[state.type]) continue;
        sites[site.id] = {
          type: state.type,
          state: state.state === "done" ? "done" : "building",
          timer: state.state === "done" ? 0 : Math.max(0.1, Number(state.timer) || BUILDINGS[state.type].time),
          level: clamp(Number(state.level) | 0 || 1, 1, 3),
          floors: clamp(Number(state.floors) | 0 || 1, 1, floorCap(state.type)),
          floorState: state.state === "done" && state.floorState === "building" ? "building" : "idle",
          floorTimer: Math.max(0.1, Number(state.floorTimer) || 8)
        };
      }
    }
    town.sites = sites;
    town.earned = Math.max(0, Number(saved.earned) || 0);
    town.research = Array.isArray(saved.research) ? saved.research.filter(id => RESEARCH.some(entry => entry.id === id)) : [];
    town.potionStock.heal = clamp(Number(saved.potionStock?.heal) | 0, 0, 8);
    town.potionStock.mana = clamp(Number(saved.potionStock?.mana) | 0, 0, 8);
    town.bakery.ready = clamp(Number(saved.bakery?.ready) | 0, 0, 6);
    town.farm.ready = clamp(Number(saved.farm?.ready) | 0, 0, 8);
    town.guild.level = clamp(Number(saved.guild?.level) | 0, 1, 3);
    town.guild.delivery = Array.isArray(saved.guild?.delivery) ? saved.guild.delivery.filter(validItem).slice(0, 12) : [];
    const request = saved.guild?.request;
    town.guild.request = request && typeof request.name === "string" && ITEMS.flat().some(item => item.name === request.name)
      ? { name: request.name, count: clamp(Number(request.count) | 0, 1, 9), reward: Math.max(1, Number(request.reward) | 0) }
      : null;
    town.guild.requestCooldown = Boolean(saved.guild?.requestCooldown);
    town.adventurers = Array.isArray(saved.adventurers)
      ? saved.adventurers.filter(adv => adv && ADV_CLASSES[adv.cls] && typeof adv.name === "string").slice(0, 4).map(normalizeAdventurer)
      : [];
    town.candidates = Array.isArray(saved.candidates)
      ? saved.candidates.filter(cand => cand && ADV_CLASSES[cand.cls] && typeof cand.name === "string").slice(0, 3)
        .map(cand => ({ name: String(cand.name), cls: cand.cls, level: clamp(Number(cand.level) | 0, 1, 5), cost: Math.max(1, Number(cand.cost) | 0) }))
      : [];
    town.training = clamp(Number(saved.training) | 0, 0, 20);
    town.knownCombos = Array.isArray(saved.knownCombos) ? saved.knownCombos.filter(name => typeof name === "string") : [];
    town.studio = normalizeStudio(saved.studio);
    town.residents = Array.isArray(saved.residents)
      ? saved.residents.filter(res => res && typeof res.name === "string").slice(0, 14)
        .map(res => ({
          id: Number(res.id) || uid++, name: String(res.name),
          x: clamp(Number(res.x) || 300, 40, TOWN_WIDTH - 60), targetX: clamp(Number(res.x) || 300, 40, TOWN_WIDTH - 60),
          dir: 1, walk: 0, wait: 1,
          color: typeof res.color === "string" ? res.color : "#b99ade",
          hair: typeof res.hair === "string" ? res.hair : "#543e39"
        }))
      : [];
    town.milestones = Array.isArray(saved.milestones) ? saved.milestones.filter(id => MILESTONES.some(item => item.id === id)) : [];
    town.hotItems = Array.isArray(saved.hotItems)
      ? saved.hotItems.filter(name => ITEMS.flat().some(item => item.name === name)).slice(0, 2)
      : [];
    town.event = saved.event && TOWN_EVENTS.some(item => item.id === saved.event.id)
      ? { id: saved.event.id, name: String(saved.event.name || ""), desc: String(saved.event.desc || "") }
      : null;
    const social = saved.social || {};
    town.social = {
      partnerId: typeof social.partnerId === "string" && NPC_DEFS.some(npc => npc.id === social.partnerId) ? social.partnerId : null,
      weddingDone: Boolean(social.weddingDone),
      style: typeof social.style === "string" ? social.style : null,
      partnerX: clamp(Number(social.partnerX) || 690, 40, TOWN_WIDTH - 60)
    };
    return town;
  }
  function normalizeAdventurer(adv) {
    const x = clamp(Number(adv.x) || 1200, 40, TOWN_WIDTH - 60);
    return {
      id: Number(adv.id) || uid++, name: String(adv.name), cls: adv.cls,
      level: clamp(Number(adv.level) | 0, 1, 5), expeditions: Math.max(0, Number(adv.expeditions) | 0),
      state: "idle", timer: Math.max(6, Number(adv.timer) || 30),
      x, targetX: x, dir: 1, walk: 0, wait: 1
    };
  }

  function unlockAudio() {
    if (!game.sound || audioContext) return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (AudioCtor) audioContext = new AudioCtor();
  }

  function playSound(name) {
    if (!game?.sound) return;
    unlockAudio();
    if (!audioContext) return;
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    const sounds = {
      ui: [[440, 0.04, 0]], jump: [[280, 0.05, 0], [420, 0.06, 0.04]],
      swing: [[180, 0.045, 0]], hit: [[120, 0.06, 0], [85, 0.07, 0.04]],
      hammerSwing: [[110, 0.12, 0], [72, 0.18, 0.05]],
      hammerHit: [[120, 0.04, 0], [64, 0.14, 0.03], [880, 0.04, 0.01]],
      skill: [[330, 0.08, 0], [660, 0.12, 0.05]], hurt: [[95, 0.13, 0]],
      coin: [[740, 0.04, 0], [980, 0.07, 0.04]], pickup: [[520, 0.05, 0], [660, 0.06, 0.04]],
      rare: [[440, 0.07, 0], [660, 0.07, 0.07], [880, 0.12, 0.14]],
      heal: [[380, 0.08, 0], [570, 0.12, 0.08]], portal: [[220, 0.1, 0], [440, 0.1, 0.08], [660, 0.16, 0.16]],
      defeat: [[160, 0.05, 0], [240, 0.08, 0.04]], clear: [[440, 0.08, 0], [554, 0.08, 0.08], [660, 0.16, 0.16]],
      sale: [[660, 0.05, 0], [880, 0.06, 0.05], [1100, 0.1, 0.11]],
      upgrade: [[330, 0.07, 0], [494, 0.07, 0.07], [660, 0.07, 0.14], [880, 0.15, 0.21]],
      start: [[262, 0.08, 0], [392, 0.08, 0.08], [523, 0.14, 0.16]],
      boss: [[80, 0.18, 0], [65, 0.2, 0.1]], empty: [[130, 0.09, 0]],
      armorBreak: [[880, 0.03, 0], [1320, 0.05, 0.02], [392, 0.12, 0.07]],
      victory: [[392, 0.1, 0], [523, 0.1, 0.1], [659, 0.1, 0.2], [784, 0.25, 0.3]],
      death: [[220, 0.15, 0], [165, 0.18, 0.15], [110, 0.3, 0.32]],
      wedding: [[523, 0.1, 0], [659, 0.1, 0.1], [784, 0.1, 0.2], [1047, 0.26, 0.3]],
      hover: [[1240, 0.016, 0]],
      tab: [[620, 0.03, 0]],
      close: [[330, 0.04, 0], [220, 0.05, 0.03]],
      build: [[170, 0.05, 0], [120, 0.09, 0.03]],
      swap: [[440, 0.05, 0], [330, 0.06, 0.05]],
      encounter: [[110, 0.16, 0], [164, 0.14, 0.06], [220, 0.2, 0.14]],
      huntwin: [[392, 0.08, 0], [523, 0.08, 0.08], [659, 0.08, 0.16], [784, 0.08, 0.24], [1046, 0.28, 0.32]],
      flee: [[520, 0.06, 0], [380, 0.09, 0.05], [260, 0.12, 0.1]],
      evolve: [[523, 0.06, 0], [659, 0.06, 0.06], [784, 0.06, 0.12], [1046, 0.06, 0.18], [1318, 0.3, 0.24]],
      capture: [[660, 0.04, 0], [880, 0.05, 0.04], [1320, 0.12, 0.09]],
      step: [[205, 0.03, 0]],
      step2: [[238, 0.03, 0]],
      land: [[90, 0.09, 0], [150, 0.05, 0.02]],
      lowhp: [[62, 0.12, 0], [52, 0.16, 0.145]],
      bell: [[196, 0.7, 0], [392, 0.5, 0.02], [98, 0.9, 0]],
      drip: [[1240, 0.04, 0], [620, 0.1, 0.03]],
      stepD: [[196, 0.028, 0], [165, 0.032, 0.13, 0.3], [132, 0.045, 0.27, 0.14]],
      stepD2: [[232, 0.028, 0], [194, 0.032, 0.13, 0.3], [155, 0.045, 0.27, 0.14]],
      landD: [[90, 0.09, 0], [150, 0.05, 0.02], [88, 0.07, 0.15, 0.3], [70, 0.09, 0.3, 0.14]],
      endingStart: [[196, 0.8, 0], [392, 0.6, 0.02], [523, 0.8, 0.2], [659, 1.0, 0.42], [784, 1.4, 0.66]],
      endingBell: [[262, 0.9, 0], [330, 1.1, 0.02], [392, 1.4, 0.04], [523, 1.8, 0.08]],
      shimmer: [[1568, 0.12, 0], [2093, 0.16, 0.09], [2637, 0.24, 0.2], [3136, 0.3, 0.34]],
      page: [[1046, 0.03, 0], [784, 0.05, 0.04], [1318, 0.04, 0.08]]
    };
    if (!sfxBus) {
      sfxBus = audioContext.createGain();
      sfxBus.gain.value = 0.9;
      const soften = audioContext.createBiquadFilter();
      soften.type = "lowpass";
      soften.frequency.value = 6800;
      sfxBus.connect(soften).connect(audioContext.destination);
    }
    const level = name === "hover" ? 0.007 : name === "drip" ? 0.006 : name === "step" || name === "step2" ? 0.009 : name === "stepD" || name === "stepD2" ? 0.01 : name === "tab" ? 0.016 : name === "lowhp" ? 0.016 : name === "bell" ? 0.018 : name === "endingStart" ? 0.018 : name === "endingBell" ? 0.016 : name === "shimmer" ? 0.012 : name === "page" ? 0.008 : name === "land" || name === "landD" ? 0.026 : name === "build" || name === "encounter" ? 0.03 : 0.025;
    const wave = ["skill", "portal", "huntwin", "evolve", "capture", "flee", "hover", "step", "step2", "stepD", "stepD2", "page"].includes(name) ? "triangle" : ["encounter", "land", "landD", "lowhp", "bell", "drip", "endingStart", "endingBell", "shimmer"].includes(name) ? "sine" : "square";
    for (const [frequency, duration, delay, gainScale = 1] of sounds[name] || sounds.ui) {
      const start = audioContext.currentTime + delay;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = wave;
      oscillator.frequency.value = frequency;
      // 软起音 + 指数收尾，消除方波硬切造成的爆音
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(level * gainScale, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain).connect(sfxBus);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.02);
    }
  }

  // ---------- 程序化配乐：怪物猎人式管弦 + 太鼓 ----------
  const BGM_MASTER = 0.34;
  const BGM_BPM = { title: 72, town: 100, dungeon: 88, hunt: 150, ending: 50, epilogue: 66 };
  const NOTE_BASE = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
  function noteFreq(name) {
    const match = /^([A-G]#?)(-?\d)$/.exec(name);
    if (!match) return 440;
    const midi = (Number(match[2]) + 1) * 12 + NOTE_BASE[match[1]];
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  const bgm = {
    running: false, track: null, desired: "town", ducked: 1, intensity: 0,
    bus: null, wet: null, noise: null, timer: null, step: 0, nextTime: 0, switchAt: 0, pending: null,
    start() {
      if (this.running || !game.sound) return;
      unlockAudio();
      if (!audioContext) return;
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      if (!this.bus) {
        this.bus = audioContext.createGain();
        const comp = audioContext.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 18;
        comp.ratio.value = 3.4;
        comp.attack.value = 0.008;
        comp.release.value = 0.3;
        this.bus.gain.value = 0.0001;
        this.bus.connect(comp).connect(audioContext.destination);
        // 立体声卷积混响：给管弦与鼓点留出空间感
        const convolver = audioContext.createConvolver();
        convolver.buffer = makeImpulse(2.6, 2.8);
        this.wet = audioContext.createGain();
        this.wet.gain.value = 0.26;
        this.bus.connect(convolver).connect(this.wet).connect(comp);
        const buffer = audioContext.createBuffer(1, Math.floor(audioContext.sampleRate * 0.6), audioContext.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        this.noise = buffer;
      }
      this.running = true;
      this.track = null;
      this.step = 0;
      this.nextTime = audioContext.currentTime + 0.08;
      this.bus.gain.cancelScheduledValues(audioContext.currentTime);
      this.bus.gain.setValueAtTime(0.0001, audioContext.currentTime);
      this.bus.gain.linearRampToValueAtTime(BGM_MASTER, audioContext.currentTime + 1.2);
      this.timer = setInterval(() => this.tick(), 80);
    },
    stop() {
      if (!this.running) return;
      this.running = false;
      this.track = null;
      this.pending = null;
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      if (this.bus && audioContext) {
        const now = audioContext.currentTime;
        this.bus.gain.cancelScheduledValues(now);
        this.bus.gain.setValueAtTime(this.bus.gain.value, now);
        this.bus.gain.linearRampToValueAtTime(0.0001, now + 0.4);
      }
    },
    setTrack(name) {
      if (name === this.desired && (this.track === name || this.pending === name)) return;
      this.desired = name;
      if (!this.running || !audioContext) return;
      if (this.track === name) return;
      const now = audioContext.currentTime;
      this.pending = name;
      this.switchAt = now + 0.42;
      this.bus.gain.cancelScheduledValues(now);
      this.bus.gain.setValueAtTime(Math.max(0.0001, this.bus.gain.value), now);
      this.bus.gain.linearRampToValueAtTime(0.0001, this.switchAt);
    },
    setDucked(value) {
      if (value === this.ducked) return;
      this.ducked = value;
      if (!this.running || !audioContext || !this.pending) {
        if (this.running && audioContext) {
          const now = audioContext.currentTime;
          this.bus.gain.cancelScheduledValues(now);
          this.bus.gain.setValueAtTime(Math.max(0.0001, this.bus.gain.value), now);
          this.bus.gain.linearRampToValueAtTime(BGM_MASTER * value, now + 0.3);
        }
      }
    },
    tick() {
      if (!this.running || !audioContext) return;
      const now = audioContext.currentTime;
      if (this.pending && now >= this.switchAt) {
        this.track = this.pending;
        this.pending = null;
        this.step = 0;
        this.nextTime = now + 0.05;
        this.bus.gain.cancelScheduledValues(now);
        this.bus.gain.setValueAtTime(0.0001, now);
        this.bus.gain.linearRampToValueAtTime(BGM_MASTER * this.ducked, now + 0.5);
        if (this.wet) {
          const wetLevel = { title: 0.42, town: 0.24, dungeon: 0.34, hunt: 0.3, ending: 0.52, epilogue: 0.46 }[this.track] ?? 0.26;
          this.wet.gain.cancelScheduledValues(now);
          this.wet.gain.setValueAtTime(this.wet.gain.value, now);
          this.wet.gain.linearRampToValueAtTime(wetLevel, now + 0.6);
        }
        if (this.track === "hunt") {
          warDrum(now + 0.01, 1, 98);
          lowBrass(now + 0.03, "D2", 1.2, 0.85);
          gong(now + 0.02, 1);
          hornNote(now + 0.06, "D4", 0.32, 0.9);
          hornNote(now + 0.36, "A4", 0.55, 0.9);
          if (this.intensity > 0) warDrum(now + 0.44, 0.55, 140);
        } else if (this.track === "dungeon") {
          taiko(now + 0.03, 0.8, 82);
        }
      }
      if (!this.track) return;
      if (this.nextTime < now - 0.4) this.nextTime = now + 0.05;
      const stepDur = 60 / BGM_BPM[this.track] / 4;
      while (this.nextTime < now + 0.3) {
        scheduleBgmStep(this.track, this.step, this.nextTime);
        this.step++;
        this.nextTime += stepDur;
      }
    }
  };

  // 生成一段噪声脉冲响应，用作立体声混响
  function makeImpulse(seconds, decay) {
    const rate = audioContext.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = audioContext.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  function bgmTone(type, freq, time, dur, level, options = {}) {
    if (!audioContext) return;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const filter = audioContext.createBiquadFilter();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), time);
    if (options.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.slideTo), time + (options.slideTime || dur));
    if (options.detune) osc.detune.value = options.detune;
    if (options.vibrato) {
      // 轻微的延迟颤音，让长音更像真人演奏
      const lfo = audioContext.createOscillator();
      const lfoGain = audioContext.createGain();
      lfo.frequency.value = options.vibratoRate || 5;
      lfoGain.gain.setValueAtTime(0, time);
      lfoGain.gain.linearRampToValueAtTime(options.vibrato, time + Math.min(0.35, dur * 0.5));
      lfo.connect(lfoGain).connect(osc.detune);
      lfo.start(time);
      lfo.stop(time + dur + 0.06);
    }
    filter.type = options.filterType || "lowpass";
    filter.frequency.setValueAtTime(options.cutoff || 2400, time);
    filter.Q.value = options.q || 0.7;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), time + (options.attack || 0.01));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    if (options.pan != null) {
      const panner = audioContext.createStereoPanner();
      panner.pan.value = options.pan;
      osc.connect(filter).connect(gain).connect(panner).connect(bgm.bus);
    } else {
      osc.connect(filter).connect(gain).connect(bgm.bus);
    }
    osc.start(time);
    osc.stop(time + dur + 0.06);
  }

  function bgmNoise(time, dur, level, cutoff, type = "lowpass", pan = 0) {
    if (!audioContext || !bgm.noise) return;
    const source = audioContext.createBufferSource();
    const filter = audioContext.createBiquadFilter();
    const gain = audioContext.createGain();
    source.buffer = bgm.noise;
    filter.type = type;
    filter.frequency.setValueAtTime(cutoff, time);
    filter.Q.value = 0.9;
    gain.gain.setValueAtTime(Math.max(0.0002, level), time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    source.connect(filter).connect(gain);
    if (pan && audioContext.createStereoPanner) {
      const panner = audioContext.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner).connect(bgm.bus);
    } else {
      gain.connect(bgm.bus);
    }
    source.start(time, Math.random() * 0.2);
    source.stop(time + dur + 0.03);
  }

  // 太鼓：低频下滑 + 鼓皮噪声 + 鼓边泛音
  function taiko(time, velocity = 1, pitch = 92) {
    bgmTone("sine", pitch, time, 0.3, 0.5 * velocity, { slideTo: pitch * 0.42, slideTime: 0.2, cutoff: 800, attack: 0.005 });
    bgmTone("triangle", pitch * 2.02, time, 0.09, 0.11 * velocity, { cutoff: 1200, attack: 0.004 });
    bgmNoise(time, 0.07, 0.14 * velocity, 1000);
    bgmNoise(time, 0.02, 0.045 * velocity, 3800, "highpass");
  }

  // 铜锣：长衰减金属泛音，带微下滑
  function gong(time, velocity = 1) {
    bgmNoise(time, 1.8, 0.11 * velocity, 480, "bandpass");
    for (const [freq, level, slide] of [[98, 0.17, 92], [147, 0.1, 139], [221, 0.075, 208], [294, 0.05, 278], [392, 0.03, 370]]) {
      bgmTone("sine", freq, time, 2.2, level * velocity, { attack: 0.015, slideTo: slide, slideTime: 1.8 });
    }
  }

  function hornNote(time, name, dur, velocity = 1, pan = 0.2) {
    const freq = noteFreq(name);
    bgmTone("sawtooth", freq, time, dur, 0.072 * velocity, { cutoff: 1650, detune: -7, attack: 0.05, pan, vibrato: 4, vibratoRate: 5.2 });
    bgmTone("sawtooth", freq, time, dur, 0.052 * velocity, { cutoff: 1250, detune: 8, attack: 0.06, pan, vibrato: 5, vibratoRate: 5.6 });
    bgmTone("sine", freq / 2, time, dur, 0.03 * velocity, { cutoff: 500, attack: 0.04, pan });
  }

  function stringNote(time, name, dur, velocity = 1, pan = -0.24) {
    const freq = noteFreq(name);
    bgmTone("sawtooth", freq, time, dur, 0.042 * velocity, { cutoff: 2400, attack: dur > 0.5 ? 0.12 : 0.02, pan, vibrato: 3, vibratoRate: 5 });
    bgmTone("sawtooth", freq, time, dur, 0.03 * velocity, { cutoff: 1800, detune: 9, attack: 0.03, pan });
  }

  function choirNote(time, names, dur, velocity = 1) {
    names.forEach((name, index) => {
      const pan = (index % 2 === 0 ? -1 : 1) * 0.18;
      bgmTone("triangle", noteFreq(name), time, dur, 0.027 * velocity, { cutoff: 900, attack: 0.4, pan, vibrato: 4, vibratoRate: 4.6 });
      bgmTone("sine", noteFreq(name) * 1.004, time, dur, 0.023 * velocity, { cutoff: 700, attack: 0.45, pan: -pan });
    });
  }

  function bassNote(time, name, dur, velocity = 1) {
    bgmTone("sine", noteFreq(name), time, dur, 0.14 * velocity, { cutoff: 380, attack: 0.015 });
    bgmTone("triangle", noteFreq(name), time, dur, 0.045 * velocity, { cutoff: 650, attack: 0.02 });
  }

  function pluckNote(time, name, velocity = 1, pan = -0.1) {
    bgmTone("triangle", noteFreq(name), time, 0.4, 0.06 * velocity, { cutoff: 3200, attack: 0.003, pan });
    bgmTone("sine", noteFreq(name) * 2, time, 0.12, 0.018 * velocity, { cutoff: 4200, attack: 0.002, pan });
  }

  function fluteNote(time, name, dur, velocity = 1) {
    bgmTone("triangle", noteFreq(name), time, dur, 0.055 * velocity, { cutoff: 2400, attack: 0.08, pan: 0.14, vibrato: 6, vibratoRate: 5.4 });
    bgmNoise(time, dur * 0.6, 0.008 * velocity, 3200, "highpass");
  }

  // 战鼓：短促、有推进感，负责怪物猎人式的节奏骨架
  function warDrum(time, velocity = 1, pitch = 118) {
    bgmTone("sine", pitch, time, 0.24, 0.5 * velocity, { slideTo: pitch * 0.48, slideTime: 0.17, cutoff: 620, attack: 0.004 });
    bgmTone("triangle", pitch * 2.1, time, 0.08, 0.1 * velocity, { cutoff: 1100, attack: 0.003 });
    bgmNoise(time, 0.08, 0.15 * velocity, 760);
    bgmNoise(time + 0.01, 0.025, 0.045 * velocity, 2800, "highpass");
  }

  // 沙锤 / 铃鼓：给快节奏段落增加颗粒感
  function shaker(time, velocity = 1, pan = 0.26) {
    bgmNoise(time, 0.05, 0.028 * velocity, 6200, "highpass", pan);
    bgmNoise(time + 0.055, 0.035, 0.018 * velocity, 7400, "highpass", pan);
  }

  // 低音铜管：一锤定音式的和声底座
  function lowBrass(time, name, dur, velocity = 1, pan = 0) {
    const freq = noteFreq(name);
    bgmTone("sawtooth", freq, time, dur, 0.05 * velocity, { cutoff: 900, attack: 0.07, pan, detune: -6 });
    bgmTone("sawtooth", freq * 1.004, time, dur, 0.038 * velocity, { cutoff: 760, attack: 0.09, pan });
    bgmTone("sine", freq / 2, time, dur, 0.03 * velocity, { cutoff: 300, attack: 0.05 });
  }

  // 弦乐固定音型：短促、有颗粒，制造狩猎曲的持续推力
  function stringOstinato(time, name, velocity = 1, pan = -0.25) {
    const freq = noteFreq(name);
    bgmTone("sawtooth", freq, time, 0.15, 0.03 * velocity, { cutoff: 2800, attack: 0.008, pan });
    bgmTone("triangle", freq * 2, time, 0.09, 0.012 * velocity, { cutoff: 4600, attack: 0.004, pan });
  }

  const BGM_CHORDS = {
    hunt: [
      ["D2", "D3", "F3", "A3", "C4"],
      ["A#1", "A#2", "D3", "F3", "A3"],
      ["F2", "F3", "A3", "C4", "E4"],
      ["C2", "C3", "E3", "G3", "A#3"]
    ],
    dungeon: [
      ["D2", "D3", "F3", "A3", "E4"],
      ["D2", "D3", "F3", "A3", "E4"],
      ["A#1", "A#2", "D3", "F3", "A3"],
      ["A1", "A2", "C#3", "E3", "G3"]
    ],
    town: [
      ["D2", "D3", "F#3", "A3", "E4"],
      ["B1", "B2", "D3", "F#3", "A3"],
      ["G1", "G2", "B2", "D3", "A3"],
      ["A1", "A2", "C#3", "E3", "A3"]
    ],
    title: [
      ["D2", "D3", "F3", "A3", "C4"],
      ["A#1", "A#2", "D3", "F3", "A3"],
      ["F2", "F3", "A3", "C4", "E4"],
      ["A1", "A2", "C#3", "E3", "G3"]
    ],
    ending: [
      ["D2", "D3", "F3", "A3", "E4"],
      ["A#1", "A#2", "D3", "F3", "A3"],
      ["F2", "F3", "A3", "C4", "G4"],
      ["C2", "C3", "E3", "G3", "D4"]
    ],
    epilogue: [
      ["F2", "F3", "A3", "C4", "G4"],
      ["C2", "C3", "E3", "G3", "D4"],
      ["D2", "D3", "F3", "A3", "E4"],
      ["A#1", "A#2", "D3", "F3", "A3"]
    ]
  };

  // [小节, 拍位, 音名, 时值, 力度]
  const HUNT_HORN = [
    [0, 0, "D4", 0.5, 0.9], [0, 3, "F4", 0.35, 0.75], [0, 6, "G4", 0.35, 0.75], [0, 8, "A4", 0.8, 1], [0, 12, "C5", 0.6, 0.9],
    [1, 0, "A4", 0.45, 0.8], [1, 6, "G4", 0.35, 0.7], [1, 8, "F4", 0.6, 0.8], [1, 12, "E4", 0.5, 0.7],
    [2, 0, "D4", 0.5, 0.85], [2, 3, "F4", 0.35, 0.7], [2, 6, "A4", 0.4, 0.8], [2, 8, "D5", 0.9, 1], [2, 12, "C5", 0.6, 0.9],
    [3, 0, "A4", 0.5, 0.8], [3, 4, "G4", 0.4, 0.7], [3, 8, "F4", 0.6, 0.8], [3, 12, "D4", 1.2, 0.75],
    [4, 0, "F4", 0.4, 0.8], [4, 4, "G4", 0.4, 0.75], [4, 8, "A4", 0.7, 0.9], [4, 12, "C5", 0.5, 0.85],
    [5, 0, "D5", 0.9, 1], [5, 6, "C5", 0.35, 0.8], [5, 8, "A4", 0.6, 0.85], [5, 12, "G4", 0.5, 0.75],
    [6, 0, "F4", 0.4, 0.8], [6, 4, "E4", 0.4, 0.7], [6, 8, "D4", 0.8, 0.85], [6, 12, "C4", 0.5, 0.7],
    [7, 0, "D4", 1.8, 0.9]
  ];

  const TOWN_FLUTE = [
    [0, 0, "D5", 1.2, 0.8], [0, 4, "F#5", 0.6, 0.65], [0, 8, "A5", 0.9, 0.8], [0, 12, "G5", 0.6, 0.6],
    [1, 2, "F#5", 0.8, 0.7], [1, 6, "E5", 0.6, 0.6], [1, 10, "D5", 1.4, 0.75],
    [2, 0, "B4", 1.0, 0.7], [2, 6, "D5", 0.6, 0.6], [2, 8, "E5", 0.8, 0.7], [2, 12, "F#5", 0.7, 0.65],
    [3, 0, "A5", 1.6, 0.85],
    [4, 0, "D5", 0.8, 0.75], [4, 3, "E5", 0.5, 0.6], [4, 6, "F#5", 0.6, 0.65], [4, 8, "A5", 1.0, 0.8], [4, 12, "B5", 0.7, 0.7],
    [5, 4, "A5", 0.8, 0.7], [5, 8, "F#5", 0.6, 0.6], [5, 12, "E5", 0.8, 0.65],
    [6, 0, "D5", 1.0, 0.7], [6, 4, "E5", 0.5, 0.6], [6, 6, "F#5", 0.6, 0.65], [6, 10, "A5", 1.2, 0.75],
    [7, 0, "F#5", 0.8, 0.65], [7, 4, "E5", 0.6, 0.6], [7, 8, "D5", 1.8, 0.8]
  ];

  const TITLE_FLUTE = [
    [0, 2, "A4", 1.2, 0.65], [0, 10, "F4", 1.0, 0.6],
    [1, 0, "D4", 1.8, 0.7],
    [2, 4, "F4", 1.0, 0.6], [2, 12, "A4", 1.2, 0.65],
    [3, 0, "C5", 0.9, 0.7], [3, 8, "A4", 1.4, 0.6]
  ];

  // 终章：缓慢、温柔、带一点告别感的旋律
  const ENDING_FLUTE = [
    [0, 0, "A4", 1.6, 0.5], [0, 8, "F4", 1.8, 0.45],
    [1, 4, "D4", 1.4, 0.5], [1, 12, "F4", 1.2, 0.42],
    [2, 0, "A4", 1.8, 0.5], [2, 8, "C5", 1.5, 0.48],
    [3, 0, "G4", 2.4, 0.45],
    [4, 2, "F4", 1.4, 0.4], [4, 10, "A4", 1.2, 0.42],
    [5, 0, "C5", 2.0, 0.5], [5, 8, "A4", 1.4, 0.4],
    [6, 0, "G4", 1.6, 0.42], [6, 8, "F4", 2.4, 0.45],
    [7, 0, "D4", 3.0, 0.4]
  ];
  // 尾声：天亮了，新的脚步走进来
  const EPILOGUE_FLUTE = [
    [0, 0, "F4", 1.2, 0.5], [0, 6, "A4", 0.8, 0.5], [0, 10, "C5", 1.2, 0.55],
    [1, 0, "G4", 1.2, 0.5], [1, 8, "E4", 1.6, 0.45],
    [2, 0, "A4", 1.2, 0.55], [2, 6, "C5", 0.8, 0.5], [2, 10, "D5", 1.6, 0.6],
    [3, 0, "C5", 2.4, 0.5],
    [4, 0, "F4", 0.8, 0.45], [4, 4, "A4", 0.8, 0.5], [4, 8, "C5", 1.2, 0.55],
    [5, 0, "D5", 1.6, 0.6], [5, 8, "C5", 1.4, 0.5],
    [6, 0, "A4", 1.2, 0.5], [6, 6, "G4", 1.0, 0.45], [6, 10, "E4", 1.4, 0.45],
    [7, 0, "F4", 3.2, 0.5]
  ];

  function octaveUp(name) {
    return name.replace(/\d+$/, value => String(Number(value) + 1));
  }

  function scheduleBgmStep(track, step, time) {
    const beat = step % 16;
    const bar = Math.floor(step / 16) % 8;
    const chord = BGM_CHORDS[track][bar % 4];
    if (track === "hunt") {
      for (const [at, velocity] of [[0, 1], [3, 0.55], [6, 0.8], [8, 0.9], [11, 0.6], [14, 0.75]]) {
        if (beat === at) taiko(time, velocity);
      }
      if (bar % 4 === 3 && beat >= 13) taiko(time, 0.45 + (beat - 13) * 0.15, 118);
      if (bgm.intensity > 0 && beat % 2 === 1) taiko(time, 0.28, 132);
      if (beat === 0 || beat === 8) warDrum(time, beat === 0 ? 1 : 0.75, 104);
      if (beat === 4 || beat === 12) warDrum(time, 0.42, 136);
      if (bgm.intensity > 1 && (beat === 2 || beat === 6 || beat === 10 || beat === 14)) warDrum(time, 0.3, 152);
      if (beat === 0) lowBrass(time, chord[0], 0.9, 0.75);
      if (beat === 8) lowBrass(time, chord[2], 0.45, 0.45);
      if (bgm.intensity > 0 && bar % 2 === 1 && beat === 0) lowBrass(time, chord[3], 0.7, 0.4, 0.2);
      if (beat % 2 === 0) shaker(time, beat % 4 === 0 ? 0.4 : 0.24, beat % 4 === 0 ? 0.28 : -0.26);
      if (beat % 2 === 1) stringOstinato(time, chord[0], bgm.intensity > 0 ? 0.5 : 0.32, 0.32);
      if (beat % 2 === 1) bgmNoise(time, 0.035, 0.045, 7600, "highpass");
      if (bgm.intensity > 0 && beat % 4 === 2) bgmNoise(time, 0.03, 0.03, 8600, "highpass");
      if (beat % 2 === 0) {
        const tone = chord[1 + [0, 1, 2, 3][(beat / 2) % 4]];
        stringNote(time, tone, 0.16, beat === 0 || beat === 8 ? 0.95 : 0.55);
      }
      if (beat === 0) bassNote(time, chord[0], 0.9, 0.95);
      if (beat === 6 || beat === 14) bassNote(time, chord[0], 0.32, 0.6);
      if (beat === 8) bassNote(time, octaveUp(chord[0]), 0.55, 0.5);
      if (beat === 0 && bar % 2 === 0) choirNote(time, chord.slice(1), 1.6, 0.9);
      if (beat === 0 && bar % 4 === 0) gong(time, 0.5);
      for (const [motifBar, motifBeat, name, dur, velocity] of HUNT_HORN) {
        if (motifBar !== bar || motifBeat !== beat) continue;
        hornNote(time, name, dur, velocity);
        if (bgm.intensity > 0) hornNote(time, octaveUp(name), dur, velocity * 0.45, -0.22);
      }
      return;
    }
    if (track === "dungeon") {
      if (beat === 0) {
        bassNote(time, chord[0], 3.2, 0.75);
        choirNote(time, chord.slice(1), 3.4, bar % 2 === 0 ? 0.6 : 0.4);
        if (bar % 4 === 0) gong(time, 0.45);
      }
      if (beat === 8) bassNote(time, chord[0], 1.2, 0.4);
      if (beat === 0 || beat === 8) taiko(time, beat === 0 ? 0.75 : 0.45, 82);
      if (beat === 6 || beat === 14) taiko(time, 0.22, 130);
      if (beat === 0 || beat === 8) warDrum(time, beat === 0 ? 0.32 : 0.18, 84);
      if (beat === 4 || beat === 12) stringOstinato(time, chord[0], 0.28, 0.3);
      if (bar % 4 === 0 && beat === 0) bgmNoise(time, 1.8, 0.02, 480, "bandpass");
      if (beat % 2 === 0) {
        const tone = beat % 8 === 0 ? chord[1] : chord[3];
        stringNote(time, tone, 0.18, 0.4, -0.3);
      }
      if (bar % 4 === 2 && beat === 12) {
        bgmTone("sine", noteFreq(chord[4]), time, 1.8, 0.028, { cutoff: 4000, attack: 0.005, pan: 0.3 });
      }
      if (bar % 4 === 3 && beat === 12) fluteNote(time, chord[3], 0.7, 0.5);
      return;
    }
    if (track === "town") {
      if (beat % 2 === 0) {
        const pick = chord[1 + [0, 1, 2, 3, 2, 1, 2, 3][(beat / 2) % 8]];
        pluckNote(time + (beat % 4 === 2 ? 0.035 : 0), pick, beat === 0 ? 0.85 : 0.55);
      }
      if (beat === 0) {
        bassNote(time, chord[0], 1.5, 0.65);
        stringNote(time, chord[2], 1.8, 0.3);
        if (bar % 4 === 0) gong(time, 0.2);
      }
      if (beat === 8) bassNote(time, chord[2], 0.8, 0.4);
      if (beat === 4 || beat === 12) bgmNoise(time, 0.04, 0.028, 6200, "highpass");
      if (beat === 10) taiko(time, 0.16, 160);
      if (beat === 4 || beat === 12) warDrum(time, 0.14, 168);
      if (beat % 4 === 2) shaker(time, 0.1, 0.2);
      for (const [motifBar, motifBeat, name, dur, velocity] of TOWN_FLUTE) {
        if (motifBar === bar && motifBeat === beat) fluteNote(time, name, dur, velocity);
      }
      return;
    }
    if (track === "ending") {
      if (beat === 0) {
        bassNote(time, chord[0], 4.4, 0.5);
        choirNote(time, chord.slice(1, 4), 4.6, 0.42);
        if (bar % 4 === 0) gong(time, 0.16);
      }
      if (beat === 0 || beat === 4 || beat === 8 || beat === 12) {
        const note = chord[1 + beat / 4];
        pluckNote(time, note, beat === 0 ? 0.6 : 0.42, -0.16);
      }
      if (beat === 6 || beat === 14) {
        bgmTone("sine", noteFreq(chord[4]) * 2, time, 1.4, 0.018, { cutoff: 5200, attack: 0.02, pan: 0.28 });
      }
      for (const [motifBar, motifBeat, name, dur, velocity] of ENDING_FLUTE) {
        if (motifBar === bar && motifBeat === beat) fluteNote(time, name, dur, velocity);
      }
      return;
    }
    if (track === "epilogue") {
      if (beat === 0) {
        bassNote(time, chord[0], 3.6, 0.5);
        choirNote(time, chord.slice(1, 4), 3.8, 0.4);
        stringNote(time, chord[2], 2.0, 0.28, 0.2);
      }
      if (beat % 2 === 0) {
        const pick = chord[1 + [0, 1, 2, 3, 2, 1, 2, 3][(beat / 2) % 8]];
        pluckNote(time, pick, beat % 8 === 0 ? 0.65 : 0.4, 0.14);
      }
      if (beat === 4 || beat === 12) bgmNoise(time, 0.05, 0.02, 7200, "highpass");
      if (beat === 8 && bar % 2 === 0) {
        bgmTone("sine", noteFreq(chord[4]) * 2, time, 1.8, 0.02, { cutoff: 5600, attack: 0.02, pan: -0.2 });
      }
      for (const [motifBar, motifBeat, name, dur, velocity] of EPILOGUE_FLUTE) {
        if (motifBar === bar && motifBeat === beat) fluteNote(time, name, dur, velocity);
      }
      return;
    }
    // title：慢速合唱、竖琴琶音与长笛
    if (beat === 0) {
      choirNote(time, chord.slice(1), 3.6, 0.55);
      bassNote(time, chord[0], 3.4, 0.5);
      if (bar % 4 === 0) gong(time, 0.28);
    }
    if (beat === 4 || beat === 8 || beat === 12) {
      pluckNote(time, chord[1 + [0, 1, 2][(beat / 4 - 1) % 3]], 0.4, 0.2);
    }
    for (const [motifBar, motifBeat, name, dur, velocity] of TITLE_FLUTE) {
      if (motifBar === bar && motifBeat === beat) fluteNote(time, name, dur, velocity);
    }
  }

  function updateBgm() {
    if (!game) return;
    const inDungeon = game.mode === "dungeon" || (game.mode === "dead" && game.savedInDungeon);
    const endingTrack = game.mode === "ending" ? (game.ending?.phase === "epilogue" ? "epilogue" : "ending") : null;
    const wanted = endingTrack || (game.mode === "title" ? "title" : game.battle ? "hunt" : inDungeon ? "dungeon" : "town");
    if (!game.sound) {
      if (bgm.running) bgm.stop();
      return;
    }
    if (!bgm.running) bgm.start();
    if (bgm.running) {
      if (bgm.pending && !audioContext) bgm.pending = null;
      // 浏览器自动播放策略：首次交互前上下文可能仍挂起，降频重试恢复
      if (audioContext && audioContext.state === "suspended" && game.time - (bgm.resumeTry || 0) > 1) {
        bgm.resumeTry = game.time;
        audioContext.resume().catch(() => {});
      }
      bgm.setTrack(wanted);
      const wild = game.battle?.wild;
      if (game.battle && wild) {
        const player = activeBeast();
        const danger = player && player.hp / Math.max(1, beastStats(player).maxHp) < 0.35;
        const weak = wild.hp / Math.max(1, beastStats(wild).maxHp) < 0.5;
        const boss = wild.type === "boss";
        // Boss 半血视为「怒り」状态：鼓点加密、铜管与战鼓叠层
        bgm.intensity = boss ? (weak || danger ? 2 : 1) : (danger || weak ? 1 : 0);
      } else {
        bgm.intensity = 0;
      }
      let duck = 1;
      if (document.hidden) duck = 0.15;
      else if (game.paused || game.helpOpen || game.wedding) duck = 0.3;
      else if (game.panelOpen) duck = 0.62;
      bgm.setDucked(duck);
    }
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      game.particles.push({ x, y, vx: rand(-150, 150), vy: rand(-210, 40), life: rand(0.25, 0.75), maxLife: 0.75, color, size: choose([2, 3, 4, 5]) });
    }
  }

  function slashParticles(x, y, direction, color) {
    for (let i = 0; i < 7; i++) game.particles.push({ x, y: y + rand(-18, 18), vx: direction * rand(70, 210), vy: rand(-60, 60), life: 0.16, maxLife: 0.16, color, size: 3 });
  }

  function addFloater(x, y, text, color, size = 16) {
    game.floaters.push({ x, y, text, color, size, life: 1, maxLife: 1 });
  }

  function updateParticles(dt) {
    if (game.particles.length > 320) game.particles.splice(0, game.particles.length - 320);
    for (const particle of game.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 380 * dt;
    }
    game.particles = game.particles.filter(particle => particle.life > 0);
    for (const floater of game.floaters) {
      floater.life -= dt;
      floater.y -= 35 * dt;
    }
    game.floaters = game.floaters.filter(floater => floater.life > 0);
  }

  // =====================================================================
  //  像素渲染层
  //  逻辑坐标 960×540 不变（物理 / 相机 / UI 命中区域都沿用），所有画面先绘制到
  //  480×270 的内部缓冲，再最近邻放大 2 倍到画布，得到统一的粗颗粒像素画面。
  //  本层只负责“画”：不读取也不修改任何玩法数值。
  // =====================================================================
  const PX = 2;
  const BW = W / PX;
  const BH = H / PX;
  const FONT_MAIN = '"FusionPixel12", "Microsoft YaHei", "PingFang SC", sans-serif';
  const FONT_TINY = '"ArkPixel10", "FusionPixel12", monospace';
  const ASCII_ONLY = /^[\x20-\x7e]*$/;
  let screen = null;
  let buffer = null;
  let cache = Object.create(null);
  const spriteChecked = new WeakSet();

  // ---------- 怪物猎人式特效层接入（贴图帧序列：assets/vfx/，参数：data/vfx.json，加载器：pixel-vfx.js） ----------
  const VFX_BURST_IDS = { slime: "burst_slime", bat: "burst_bat", skeleton: "burst_skeleton", boss: "burst_boss" };
  const vfxWatch = { room: -1, enemies: new Map(), drops: new Map(), shots: new Map() };
  let vfxSlashShown = false;
  let vfxAirborne = false;
  let vfxRunMark = 0;
  const vfxReady = () => typeof window !== "undefined" && window.PixelVfx && window.PixelVfx.ready;

  function vfxSpawn(id, x, y, opts) {
    if (vfxReady()) window.PixelVfx.spawn(id, x, y, opts);
  }

  // 渲染侧观察状态变化触发特效，不改任何玩法逻辑：
  // 敌人掉血 → 命中火花（Boss 加冲击环）；敌人消失 → 死亡碎屑；掉落物出现/拾取 → 闪光；
  // 弹体消失 → 星辉爆裂；落地 / 奔跑扬尘在 drawPlayer 里观察。
  // 渲染侧观察状态变化触发特效（不改玩法逻辑）：敌人消失 → 死亡碎屑；掉落物出现/拾取 → 闪光。
  // 命中火花 / 弹体爆裂已由战斗引擎显式触发，这里不再重复。
  function updateVfxObserver() {
    if (!vfxReady() || game.mode !== "dungeon") {
      vfxWatch.room = -1;
      vfxWatch.enemies.clear();
      vfxWatch.drops.clear();
      vfxWatch.shots.clear();
      return;
    }
    if (game.dungeon.room !== vfxWatch.room) {
      vfxWatch.room = game.dungeon.room;
      vfxWatch.enemies.clear();
      vfxWatch.drops.clear();
      vfxWatch.shots.clear();
    }
    for (const enemy of game.enemies) {
      const prev = vfxWatch.enemies.get(enemy.id);
      if (prev) {
        if (prev.active && !enemy.active) {
          vfxSpawn(VFX_BURST_IDS[enemy.type] || "burst_slime", centerX(enemy), centerY(enemy), enemy.type === "boss" ? { scale: 1.5 } : undefined);
        }
        // Boss 转阶段：血量跨过 66% / 33% 时给一次镜头演出（只在渲染侧观察，不改 AI）
        if (enemy.type === "boss" && prev.active && enemy.active && enemy.maxHp > 0) {
          const before = prev.hp / enemy.maxHp, after = enemy.hp / enemy.maxHp;
          [0.66, 0.33].forEach((cut, i) => {
            if (before > cut && after <= cut && !enemy["phaseCue" + i]) {
              enemy["phaseCue" + i] = true;
              const bossName = enemy.bossName || BOSSES.find(b => b.id === enemy.bossId)?.name || "Boss";
              game.banner = { text: `${bossName} · ${i === 0 ? "觉醒" : "暴走"}`, t: 1.4, maxT: 1.4, color: "#ffd0f0", big: true };
              game.zoom = Math.max(game.zoom, 0.06);
              game.flashWhite = Math.max(game.flashWhite, 0.12);
              game.hitStop = Math.max(game.hitStop, 0.06);
              vfxSpawn("impact_ring", centerX(enemy), centerY(enemy), { scale: 1.6 });
              playSound("boss");
            }
          });
        }
      }
      vfxWatch.enemies.set(enemy.id, { hp: enemy.hp, active: enemy.active });
    }
    const seenDrops = new Set();
    for (const drop of game.drops) {
      seenDrops.add(drop.id);
      if (!vfxWatch.drops.has(drop.id)) vfxSpawn("loot_sparkle", drop.x + drop.w / 2, drop.y + drop.h / 2);
      vfxWatch.drops.set(drop.id, { x: drop.x + drop.w / 2, y: drop.y + drop.h / 2 });
    }
    for (const [id, pos] of vfxWatch.drops) {
      if (!seenDrops.has(id)) {
        vfxSpawn("loot_sparkle", pos.x, pos.y);
        vfxWatch.drops.delete(id);
      }
    }
  }
  // 调色板：参考怪物猎人的自然色系（大地、森林、兽骨、炉火、黄铜）
  const C = {
    sky0: "#4b6270", sky1: "#6a7d8a", sky2: "#8f978f", sky3: "#b3ab97",
    cloud: "#c9c3b2", cloudShade: "#9aa09a",
    mountFar: "#6c7a82", mountFarDark: "#59666e", mountNear: "#485660", mountNearDark: "#3a4650", snow: "#d5d3c4",
    forestFar: "#3a503e", forestMid: "#2c3f31", forestNear: "#223027", giantTree: "#1e3325", giantLeaf: "#2f4c36",
    grass0: "#74804a", grass1: "#5b673a", grass2: "#454f2c", grassDark: "#333c21",
    dirt0: "#9a8156", dirt1: "#836c46", dirt2: "#6b5737", dirtDark: "#524027",
    wood0: "#9a6a3e", wood1: "#7d5230", wood2: "#5e3c22", woodDark: "#40291a",
    plank: "#b8854f", plankShade: "#8f6238",
    thatch0: "#d8b35a", thatch1: "#b9923f", thatch2: "#8d6d2e",
    stone0: "#a3a190", stone1: "#7f8172", stone2: "#5d6052", stoneDark: "#42453a",
    moss: "#5e7440",
    brass0: "#d9b45a", brass1: "#b98a34", brass2: "#7d5620",
    iron0: "#d7dde3", iron1: "#a9b2bb", iron2: "#727c87",
    skin: "#f2c9a0", skinShade: "#d4a27a",
    leather0: "#b07a4a", leather1: "#8a5a34", leather2: "#62402a",
    cloth: "#c6bb9c", clothShade: "#a69a80",
    red: "#a03a32", redDark: "#76241f",
    hair: "#4a3226", hairDark: "#2e1e16",
    slime0: "#8fae4e", slime1: "#5f7d33", slime2: "#3f5522", slimeHi: "#d6e89a",
    wing0: "#9a6038", wing1: "#6e4228", membrane: "#bf7f5a", membraneDark: "#8f523e",
    bone0: "#efe6cf", bone1: "#cfc3a5", bone2: "#a59a80", boneDark: "#6f6656",
    rock0: "#8b7a6a", rock1: "#6b5c4e", rock2: "#4e4238", rockHi: "#a89784",
    ember0: "#ffb347", ember1: "#ff7a2e", ember2: "#ffd98a",
    eyeRed: "#ff5a4a",
    cave0: "#10161d", cave1: "#171f27", cave2: "#212a32", cave3: "#2d3840", cave4: "#3b474f",
    root0: "#4a3524", root1: "#33241a",
    glow0: "#6fe3d0", glow1: "#3fb8a8", glow2: "#bff8ee",
    uiBg: "rgba(18,15,11,0.82)", uiLine: "#b98a4a", uiLineDark: "#6e4f22", uiText: "#f0e2c0", uiMuted: "#c0ad8a",
    parchment: "#d8c898", parchmentDark: "#c0ae80", ink: "#261e14", inkSoft: "#524230",
    hp: "#6fd36a", hpDark: "#2f7a35", mp: "#f0c04a", mpDark: "#8f6a1e", gold: "#ffd75a",
    hurt: "#ff7a6a", heal: "#8ef0bd", mana: "#70cfff",
    glass: "#8aa4ac", glassLit: "#ffd98a",
    portalReturn: "#6fe3d0", portalNext: "#f0c75a", portalTown: "#b48cff"
  };

  // ---------- 基础绘制工具（单位：缓冲像素） ----------
  const snap = value => Math.round(value / PX);
  // 纵深位移：站在更靠前的敌人 / 玩家整体往下画，形成 2.5D 站位错位
  const depthOffset = e => Math.round((e?.z || 0) * DEPTH_VIS / DEPTH);   // 纵深位移：1 单位 z = 1 世界像素，视觉站位与判定范围一一对应
  // 45° 斜俯视地牢（iso-dungeon.js）投影：x = 房间横向，d = 纵深（存在 z 里），
  // 返回逻辑像素坐标；绘制时统一 snap 到缓冲像素。地图与角色共用同一套投影，保证站位一致。
  const ISO = { W: 1600, D: 420, X0: 70, SX: 0.5, SHEAR: 0.12, Y0: 170, SY: 0.62 };
  const isoProject = (x, d) => ({ x: ISO.X0 + x * ISO.SX + (d - ISO.D / 2) * ISO.SHEAR, y: ISO.Y0 + d * ISO.SY });
  const depthShadow = (e, width = 12) => {
    const z = e?.z || 0;
    const back = clamp(1 - (z + DEPTH) / (DEPTH * 2), 0, 1);   // 0=最前，1=最后
    return { w: Math.round(width * (1.15 - back * 0.35)), a: 0.34 - back * 0.14 };
  };
  const seeded = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  function rect(x, y, w, h, color) {
    if (!(w > 0) || !(h > 0)) return;
    ctx.fillStyle = color;
    ctx.fillRect(x | 0, y | 0, w | 0, h | 0);
  }
  function box(x, y, w, h, color) {
    rect(x, y, w, 1, color); rect(x, y + h - 1, w, 1, color);
    rect(x, y, 1, h, color); rect(x + w - 1, y, 1, h, color);
  }
  function dither(x, y, w, h, color, offset = 0) {
    ctx.fillStyle = color;
    for (let yy = 0; yy < h; yy++) for (let xx = (yy + offset) % 2; xx < w; xx += 2) ctx.fillRect(x + xx, y + yy, 1, 1);
  }
  function blob(cx, cy, rx, ry, color) {
    ctx.fillStyle = color;
    for (let dy = -ry; dy < ry; dy++) {
      const t = 1 - (dy * dy) / (ry * ry);
      if (t <= 0) continue;
      const half = Math.round(rx * Math.sqrt(t));
      ctx.fillRect(cx - half, cy + dy, half * 2, 1);
    }
  }
  function shade(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const f = c => Math.max(0, Math.min(255, Math.round(c * amount)));
    return "#" + [n >> 16 & 255, n >> 8 & 255, n & 255].map(f).map(c => c.toString(16).padStart(2, "0")).join("");
  }
  // 两个十六进制色之间的线性插值：分时段天空 / 云层染色用
  function mixHex(a, b, t) {
    const na = parseInt(a.slice(1), 16), nb = parseInt(b.slice(1), 16);
    const ch = shift => Math.round(((na >> shift & 255) * (1 - t)) + ((nb >> shift & 255) * t));
    return "#" + [16, 8, 0].map(shift => ch(shift).toString(16).padStart(2, "0")).join("");
  }
  function fontFor(str, size) {
    const ascii = ASCII_ONLY.test(str);
    const px = ascii ? size : size >= 18 ? 24 : 12;
    return { px, font: `${px}px ${ascii && px <= 10 ? FONT_TINY : FONT_MAIN}` };
  }
  const measureCache = new Map();
  function measure(str, size = 12) {
    const key = `${size}|${str}`;
    const hit = measureCache.get(key);
    if (hit !== undefined) return hit;
    const f = fontFor(str, size);
    ctx.font = f.font;
    const width = Math.round(ctx.measureText(str).width);
    if (measureCache.size > 400) measureCache.clear();
    measureCache.set(key, width);
    return width;
  }
  function text(str, x, y, color, size = 12, align = "left", shadow = null) {
    const f = fontFor(str, size);
    let ax = Math.round(x);
    let width = 0;
    if (align !== "left") {
      width = measure(str, size);
      if (align === "center") ax -= Math.round(width / 2);
      else ax -= width;
    }
    const ay = Math.round(y);
    ctx.font = f.font;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    if (shadow) { ctx.fillStyle = shadow; ctx.fillText(str, ax + 1, ay + 1); }
    ctx.fillStyle = color;
    ctx.fillText(str, ax, ay);
    return width;
  }
  function blit(sprite, x, y, pal, flip = false) {
    if (!spriteChecked.has(sprite)) {
      spriteChecked.add(sprite);
      const w = sprite[0].length;
      sprite.forEach((row, index) => { if (row.length !== w) throw new Error(`精灵第 ${index} 行宽度 ${row.length} ≠ ${w}`); });
    }
    x = Math.round(x); y = Math.round(y);
    const w = sprite[0].length;
    for (let r = 0; r < sprite.length; r++) {
      const row = sprite[r];
      let c = 0;
      while (c < w) {
        const ch = row[flip ? w - 1 - c : c];
        if (ch === "." || ch === " ") { c++; continue; }
        let run = 1;
        while (c + run < w && row[flip ? w - 1 - c - run : c + run] === ch) run++;
        const color = pal[ch];
        if (color) { ctx.fillStyle = color; ctx.fillRect(x + c, y + r, run, 1); }
        c += run;
      }
    }
  }

  // 冷峻画风的镇民模型：以脚底为锚点拉高、收窄，并加一圈硬描边。
  function blitVillager(sprite, x, y, pal, flip = false) {
    if (!isMatureVisual()) {
      blit(sprite, x, y, pal, flip);
      return;
    }
    const outline = { H: "#100c08", h: "#100c08", S: "#100c08", s: "#100c08", E: "#100c08", n: "#100c08", B: "#100c08", C: "#100c08", c: "#100c08", W: "#100c08" };
    ctx.save();
    ctx.translate(x + 6, y + 21);
    ctx.scale(0.92, 1.10);
    ctx.translate(-(x + 6), -(y + 21));
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) blit(sprite, x + dx, y + dy, outline, flip);
    blit(sprite, x, y, pal, flip);
    ctx.restore();
  }
  function cached(key, w, h, painter) {
    let layer = cache[key];
    if (!layer) {
      layer = document.createElement("canvas");
      layer.width = w; layer.height = h;
      const previous = ctx;
      ctx = layer.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      painter(ctx);
      ctx = previous;
      cache[key] = layer;
    }
    return layer;
  }
  function tile(img, offset, y = 0) {
    const w = img.width;
    for (let x = -(((Math.round(offset) % w) + w) % w); x < BW; x += w) ctx.drawImage(img, x, y);
  }
  function heart(x, y, color) {
    rect(x + 1, y, 2, 1, color); rect(x + 4, y, 2, 1, color);
    rect(x, y + 1, 7, 2, color); rect(x + 1, y + 3, 5, 1, color);
    rect(x + 2, y + 4, 3, 1, color); rect(x + 3, y + 5, 1, 1, color);
  }

  // ---------- 手绘像素精灵（'.' 为透明） ----------
  const VILLAGER_TOP = {
    human: [
      "....HHHHH....",
      "...HHHHHHH...",
      "...hSSSSEH...",
      "...hSSSSSH...",
      "....sSSSs....",
      "....sSSs.....",
      "..CCCCCCCCC..",
      ".CCCCCCCCCC..",
      ".ScCCCCCCCcS.",
      ".ScCWWWWWCcS.",
      ".ScCWWWWWCcS.",
      "..cCWWWWWc...",
      "...cWWWWc....",
      "...CCCCCC....",
      "....cCCc....."
    ],
    cat: [
      "..H.......H..",
      ".HHH.....HHH.",
      ".HHHHHHHHHHH.",
      ".HHHHHHHHHHH.",
      ".HHSSSSSSSHH.",
      ".HHSESSSSESH.",
      ".HHSSSnnSSSH.",
      "..HHSSSSSSHH.",
      "...CCCCCCCC..",
      "..CCCCCCCCCC.",
      "..CcCCWWCCcC.",
      "..ScCCWWCCcS.",
      ".H.cWWWWc....",
      "..HcWWWWc....",
      ".H.CCCCCC...."
    ]
  };
  const VILLAGER_LEGS = {
    humanA: [
      "....CCC.CCC..",
      "....CCC.CCC..",
      "....CCC.CCC..",
      "....BBB.BBB..",
      "...BBBB.BBBB.",
      "............."
    ],
    humanB: [
      "...CCC...CCC.",
      "...CCC...CCC.",
      "..CCC.....CCC",
      "..BBB.....BBB",
      ".BBBB....BBBB",
      "............."
    ],
    catA: [
      ".H.CCC.CCC...",
      "..HCCC.CCC...",
      "...CCC.CCC...",
      "...HHH.HHH...",
      "..HHHH.HHHH..",
      "............."
    ],
    catB: [
      "..HCCC..CCC..",
      "...CCC...CCC.",
      "..CCC.....CCC",
      "..HHH.....HHH",
      ".HHHH....HHHH",
      "............."
    ]
  };
  function villagerPalette(customer, isCat) {
    return {
      H: isCat ? customer.hair : customer.hair, h: shade(customer.hair, 0.75),
      S: C.skin, s: C.skinShade, E: "#2a1f1a", n: "#d8705a", B: C.wood2,
      C: customer.color, c: shade(customer.color, 0.72), W: C.cloth
    };
  }

  // ---------- 职业模型渲染（分层组装，局部坐标 20×30，面向右；朝左由外层翻转） ----------
  // [[CLASS-RENDER:START]]
  function heroPalette(cls, ghost) {
    if (ghost) {
      const g = {};
      for (const k of Object.keys(HERO_BASE_PAL)) g[k] = ghost;
      return g;
    }
    return { ...HERO_BASE_PAL, ...cls.look };
  }
  // 粗像素线（Bresenham，方形笔刷）
  function pline(x0, y0, x1, y1, w, color) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let guard = 0; guard < 64; guard++) {
      rect(x0 - (w >> 1), y0 - (w >> 1), w, w, color);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function drawPistol(hx, hy, flash) {
    rect(hx, hy, 5, 2, "#2a2226");
    rect(hx + 5, hy, 3, 1, "#d7dde3");
    rect(hx + 1, hy, 3, 1, "#a9b2bb");
    rect(hx + 1, hy + 2, 1, 2, "#5a3418");
    if (flash) { rect(hx + 8, hy - 1, 3, 3, "#fff0bd"); rect(hx + 9, hy - 2, 1, 5, "#fff0bd88"); }
  }
  function drawCannon(hx, hy) {
    rect(hx - 2, hy - 2, 9, 5, "#3a3a44");
    rect(hx + 7, hy - 1, 10, 3, "#727c87");
    rect(hx + 16, hy - 1, 1, 3, "#d7dde3");
    rect(hx - 1, hy - 1, 6, 1, "#a9b2bb");
    rect(hx + 2, hy + 3, 2, 1, "#2a2226");
  }
  // 武器：按姿势拿在近侧手里（局部坐标）
  function drawWeapon(look, pal, hx, hy, pose, time) {
    const weapon = look.weapon;
    if (!weapon) return;
    if (weapon === "sword" || weapon === "greatsword" || weapon === "katana" || weapon === "dagger") {
      const great = weapon === "greatsword", kat = weapon === "katana", dag = weapon === "dagger";
      const len = great ? 17 : kat ? 13 : dag ? 6 : 13;
      const thick = great ? 3 : kat ? 1 : dag ? 1 : 2;
      const blade = great ? "#c9ccd6" : kat ? "#f4f8ff" : dag ? "#aeb8c4" : "#d7dde3";
      const edge = kat ? "#6fe3d0" : dag ? "#e6eef8" : "#ffffff";
      const guard = great ? "#8f6424" : "#c9963a";
      if (pose.blade === "forward") {
        pline(hx, hy + 1, hx + len, hy + 1, thick, blade);
        rect(hx + 1, hy, len - 1, 1, edge);
      } else if (pose.blade === "up") {
        pline(hx, hy, hx + Math.round(len * 0.55), hy - Math.round(len * 0.8), thick, blade);
      } else if (pose.blade === "forwardDown") {
        pline(hx, hy + 1, hx + Math.round(len * 0.7), hy + 1 + Math.round(len * 0.6), thick, blade);
      } else {
        pline(hx + 1, hy + 2, hx + 3, hy + 2 + Math.round(len * 0.7), thick, blade);
      }
      rect(hx - 1, hy + (pose.blade === "up" ? -1 : 1), 3, 1, guard);
      if (kat && !pose.blade) {
        // 收势时太刀入鞘：腰间刀鞘
        rect(3, 17, 14, 2, "#1e2434");
        rect(16, 17, 2, 2, "#c9963a");
      }
      return;
    }
    if (weapon === "hammer") {
      // 猎人的重锤：短柄 + 粗铁头，和剑的细长剪影明确区分
      let ex = hx + 8, ey = hy - 5;
      if (pose.blade === "forward") { ex = hx + 10; ey = hy + 1; }
      else if (pose.blade === "up") { ex = hx + 5; ey = hy - 9; }
      else if (pose.blade === "forwardDown") { ex = hx + 8; ey = hy + 8; }
      pline(hx, hy, ex, ey, 2, "#7a4a28");
      pline(hx, hy, ex, ey, 1, "#b07a4a");
      rect(ex - 3, ey - 3, 7, 7, "#343945");
      rect(ex - 2, ey - 2, 5, 5, "#76808f");
      rect(ex - 2, ey - 3, 5, 1, "#c9d2dd");
      rect(ex - 3, ey, 1, 2, "#c9963a"); rect(ex + 3, ey, 1, 2, "#c9963a");
      return;
    }
    if (weapon === "bow") {
      // 长弓：弓弦贴着手臂一侧，弓臂向前鼓出；蓄力时弦被拉开
      const pull = pose.near[0] >= 6 ? 2 : 0;
      pline(hx, hy - 10, hx - pull, hy, 1, "#d8c8a0");
      pline(hx - pull, hy, hx, hy + 10, 1, "#d8c8a0");
      pline(hx, hy - 10, hx + 2, hy - 4, 2, "#8a5a34");
      pline(hx + 2, hy - 4, hx + 2, hy + 4, 2, "#8a5a34");
      pline(hx + 2, hy + 4, hx, hy + 10, 2, "#8a5a34");
      rect(hx, hy - 10, 2, 1, "#c9963a"); rect(hx, hy + 10, 2, 1, "#c9963a");
      rect(hx + 1, hy - 1, 2, 3, "#5a3418");
      if (pull) { rect(hx - 2, hy, 4, 1, "#fff2b8"); rect(hx - 4, hy, 2, 1, "#d7dde3"); }
      return;
    }
    if (weapon === "staff") {
      const orb = look.orb || "#70cfff";
      if (pose.blade) {
        pline(hx, hy + 1, hx + 10, hy + 1, 1, "#8a5a34");
        rect(hx + 9, hy, 3, 3, orb);
        return;
      }
      pline(hx, hy - 11, hx, hy + 3, 1, "#8a5a34");
      rect(hx - 1, hy - 13, 3, 3, orb);
      rect(hx, hy - 12, 1, 1, "#ffffff");
      if (pose.cast) {
        ctx.globalCompositeOperation = "lighter";
        rect(hx - 3, hy - 15, 7, 7, hexToRgba(orb, 0.28));
        rect(hx - 1, hy - 13, 3, 3, hexToRgba("#ffffff", 0.5));
        ctx.globalCompositeOperation = "source-over";
      }
      return;
    }
    if (weapon === "pistol" || weapon === "dual") { drawPistol(hx, hy, pose.near[0] >= 5 && Math.floor(time * 20) % 3 === 0); return; }
    if (weapon === "cannon") { drawCannon(hx, hy); return; }
    if (weapon === "gauntlet") {
      rect(hx - 1, hy - 1, 4, 4, pal.M);
      rect(hx, hy, 2, 2, pal.m);
      rect(hx - 1, hy - 1, 2, 1, pal.W);
      if (pose.near[0] >= 6) { rect(hx - 8, hy, 6, 1, "#ffffffaa"); rect(hx - 11, hy + 2, 8, 1, "#ffffff55"); }
      return;
    }
    if (weapon === "orb") {
      const pulse = Math.sin(time * 6) > 0 ? 1 : 0;
      ctx.globalCompositeOperation = "lighter";
      rect(hx - 1, hy - 6 - pulse, 7, 7, hexToRgba("#ffd75a", 0.25));
      ctx.globalCompositeOperation = "source-over";
      rect(hx + 1, hy - 4 - pulse, 3, 3, "#ffd75a");
      rect(hx + 2, hy - 4 - pulse, 1, 1, "#fffbe6");
    }
  }
  // 手臂：肩→肘→手两段，袖长按服装；远侧手用暗一阶色
  function drawArm(sx, sy, hand, pal, look, isFar, pose, time) {
    const hx = Math.round(sx + hand[0]), hy = Math.round(sy + hand[1]);
    const ex = Math.round(sx + hand[0] * 0.45), ey = Math.round(sy + hand[1] * 0.55);
    const bare = look.sleeve === "none";
    const upper = bare ? (isFar ? pal.s : pal.S) : (isFar ? pal.a : pal.A);
    const fore = look.sleeve === "short" ? (isFar ? pal.s : pal.S) : upper;
    pline(sx, sy, ex, ey, 2, upper);
    pline(ex, ey, hx, hy, 2, fore);
    if (look.pauldron !== false) rect(sx - 1, sy - 1, 3, 2, isFar ? pal.m : pal.M);
    let handColor = isFar ? pal.s : pal.S;
    if (look.hand === "wrap") handColor = pal.W;
    else if (look.weapon === "gauntlet") handColor = isFar ? pal.m : pal.M;
    if (look.weapon !== "gauntlet") rect(hx, hy, 2, 2, handColor);
    if (isFar && look.weapon === "dual" && pose.near[0] >= 4) drawPistol(hx, hy, Math.floor(time * 20) % 3 === 1);
    if (isFar && look.weapon === "cannon" && pose.near[0] >= 4) rect(hx - 1, hy - 1, 3, 3, "#727c87");
    if (!isFar) drawWeapon(look, pal, hx, hy, pose, time);
  }
  // 猎装层：胸前斜挎带 + 腰带 + 侧挂小包。所有角色共用，统一「猎人」气质。
  function drawMantle(pal) {
    const cloth = pal.a || "#4a5236";
    const clothHi = pal.A || "#66704c";
    const fur = pal.W || "#d8cdb0";
    const furD = pal.w || "#b3a888";
    // 毛领与肩惧
    rect(4, 11, 12, 2, furD);
    rect(5, 10, 10, 1, fur);
    rect(6, 10, 2, 1, "#fffaf0"); rect(11, 10, 2, 1, "#fffaf0");
    rect(3, 13, 3, 3, cloth); rect(14, 13, 3, 3, cloth);
    rect(4, 12, 12, 2, cloth);
    rect(4, 12, 12, 1, clothHi);
    // 骨扣与皮绳
    rect(9, 13, 2, 2, pal.Y || "#d8cdb0");
    rect(10, 13, 1, 1, pal.G || "#d9a441");
    pline(5, 14, 8, 16, 1, pal.l || "#7a4e2c");
  }
  function drawHunterKit(pal) {
    const leather = pal.l || "#8a5a34";
    const leatherHi = pal.L || "#b07a4a";
    const buckle = pal.G || "#f0c75a";
    pline(13, 12, 7, 19, 1, leather);
    rect(9, 15, 1, 1, buckle);
    rect(5, 19, 10, 2, leather);
    rect(5, 19, 10, 1, leatherHi);
    rect(9, 19, 2, 2, buckle);
    rect(10, 19, 1, 1, "#fff2b8");
    rect(3, 18, 3, 4, leather);
    rect(3, 18, 3, 1, leatherHi);
    rect(4, 20, 1, 1, buckle);
    // 兽骨护符：胸前的狩猎战利品，给剪影加一点“猎人”信息
    const bone = pal.Y || "#d8cdb0";
    const boneD = pal.y || "#b3a888";
    rect(11, 13, 2, 2, bone);
    rect(11, 14, 2, 1, boneD);
    rect(12, 13, 1, 1, pal.E || "#241a14");
    pline(12, 15, 12, 16, 1, boneD);
    // 腰带下挂的两颗獗牙
    rect(14, 21, 1, 2, bone);
    rect(13, 22, 1, 1, boneD);
    rect(15, 21, 1, 1, boneD);
  }
  // 圆盾：平时挂在大腿外侧，使用「守护反击」时举到胸前
  function drawShield(pal, raised) {
    if (raised) {
      rect(10, 11, 8, 10, pal.l);
      rect(11, 12, 6, 8, pal.M);
      rect(11, 12, 6, 1, "#ffffff");
      rect(13, 14, 2, 4, pal.X);
      rect(12, 16, 4, 1, pal.X);
      rect(13, 15, 2, 2, pal.G);
    } else {
      rect(15, 21, 4, 5, pal.l);
      rect(16, 22, 2, 3, pal.M);
      rect(16, 22, 2, 1, pal.X);
    }
  }
  function drawCoatTails(pal, run) {
    const sway = run >= 0 ? -2 : 0;
    rect(5 + sway, 19, 4, 8, pal.a); rect(11 + sway, 19, 4, 8, pal.a);
    rect(5 + sway, 19, 4, 1, pal.A); rect(11 + sway, 19, 4, 1, pal.A);
  }
  function drawScarf(color, time, run) {
    for (let i = 0; i < 8; i++) {
      const wave = Math.round(Math.sin(time * 7 + i * 0.8) * 1.2);
      rect(7 - i, 11 + wave + (i >> 2), 1, 2 - (i >> 2), i % 3 === 2 ? shade(color, 0.8) : color);
    }
  }
  function drawBandTails(color, time) {
    for (let i = 0; i < 6; i++) rect(2 - i, 3 + Math.round(Math.sin(time * 8 + i * 0.9) * 1.3) + (i >> 1), 1, 1, color);
  }
  // 前层配饰：二转光环 / 觉醒金环 / 元素球 / 冰晶
  function drawHeroAura(cls, look, time) {
    const awakened = !!game.hero.awaken;
    const color = awakened ? "#ffd75a" : cls.aura;
    if (color) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.22 + Math.sin(time * 4) * 0.08;
      rect(2, 27, 16, 2, color);
      rect(4, 26, 12, 1, color);
      for (let i = 0; i < 3; i++) {
        const t = (time * 0.6 + i * 0.33) % 1;
        ctx.globalAlpha = (1 - t) * 0.8;
        rect(4 + ((i * 7 + Math.floor(time)) % 12), 27 - Math.round(t * 22), 1, 1, color);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    if (awakened) {
      ctx.globalCompositeOperation = "lighter";
      const w = Math.round(Math.sin(time * 5) * 2);
      rect(1 + w, 28, 18 - w * 2, 1, "#ffd75a");
      rect(10 + Math.round(Math.cos(time * 3) * 10), 14 + Math.round(Math.sin(time * 3) * 12), 1, 1, "#fff7d6");
      ctx.globalCompositeOperation = "source-over";
    }
    if (look.orbs) {
      const colors = ["#ff6a4a", "#7fdcff", "#ffe36a"];
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 3; i++) {
        const angle = time * 2.2 + i * 2.094;
        const x = 10 + Math.round(Math.cos(angle) * 11), y = 16 + Math.round(Math.sin(angle) * 5);
        rect(x - 1, y - 1, 4, 4, hexToRgba(colors[i], 0.3));
        ctx.globalCompositeOperation = "source-over";
        rect(x, y, 2, 2, colors[i]);
        ctx.globalCompositeOperation = "lighter";
      }
      ctx.globalCompositeOperation = "source-over";
    }
    if (look.crystals) {
      for (let i = 0; i < 3; i++) {
        const angle = time * 1.4 + i * 2.094;
        const x = 10 + Math.round(Math.cos(angle) * 11), y = 6 + Math.round(Math.sin(angle * 1.3) * 4) + i * 3;
        rect(x, y - 1, 1, 3, "#bff8ee"); rect(x - 1, y, 3, 1, "#7fdcff"); rect(x, y, 1, 1, "#ffffff");
      }
    }
  }
  function isMatureVisual() {
    return typeof document !== "undefined" && !!document.body && document.body.classList.contains("mature-visual");
  }
  // 组装一个职业模型。run = 跑步帧（0-3），-1 表示使用姿势自带的腿部帧
  function drawHeroModel(cls, poseName, run, time, opts = {}) {
    const look = cls.look;
    const pal = heroPalette(cls, opts.ghost);
    const pose = HERO_POSES[poseName] || HERO_POSES.idle;
    let near = pose.near, far = pose.far;
    const running = run >= 0 && poseName === "idle";
    if (running) { const sw = run % 2 ? 2 : -2; near = [sw, 9]; far = [-sw, 9]; }
    const legs = running ? ["runA", "pass", "runB", "pass"][run & 3] : pose.legs;
    const bob = running ? (run % 2 ? -1 : 0) : (poseName === "idle" && !pose.blade && !pose.cast && Math.floor(time * 2) % 2 ? 1 : 0);
    const mature = !opts.portrait && isMatureVisual();
    // 冷峻画风：以脚底为锚点纵向拉长、横向收窄，碰撞与招式节奏不变
    if (mature) { ctx.save(); ctx.translate(0, 30); ctx.scale(0.92, 1.10); ctx.translate(0, -30); }
    // 后层
    if (HERO_HAIR_BACK[look.hair]) blit(HERO_HAIR_BACK[look.hair], 0, 2, pal);
    if (look.coat) drawCoatTails(pal, running ? run : -1);
    if (look.scarf) drawScarf(look.scarf, time, running ? run : -1);
    if (look.weapon === "cannon") { rect(1, 12, 4, 8, pal.m); rect(1, 12, 4, 1, pal.M); rect(2, 14, 2, 2, pal.l || "#3a3a2a"); }
    if (look.weapon === "greatsword") { pline(3, 21, 10, 3, 3, "#c9ccd6"); pline(4, 21, 11, 3, 1, "#ffffff"); rect(6, 10, 5, 1, "#8f6424"); }
    if (look.band) drawBandTails(pal.B, time);
    ctx.save();
    ctx.translate(0, bob);
    drawArm(3, 12, far, pal, look, true, pose, time);
    ctx.restore();
    blit(HERO_LEGS[legs], 0, 21, pal);
    ctx.save();
    ctx.translate(0, bob);
    blit(HERO_OUTFIT[look.outfit], 0, 11, pal);
    if (look.mantle) drawMantle(pal);
    drawHunterKit(pal);
    blit(HERO_FACE, 0, 0, pal);
    if (look.hair && HERO_HAIR[look.hair]) blit(HERO_HAIR[look.hair], 0, 0, pal);
    if (look.beard) { rect(5, 8, 10, 3, look.H || pal.h); rect(6, 8, 8, 1, pal.s); }
    if (look.glasses) {
      rect(4, 5, 12, 1, "#3a4450");
      rect(5, 6, 3, 2, "rgba(160,220,255,0.45)");
      rect(12, 6, 3, 2, "rgba(160,220,255,0.45)");
    }
    if (look.hat && HERO_HAT[look.hat]) blit(HERO_HAT[look.hat], 0, 0, pal);
    if (look.shield) drawShield(pal, poseName === "guard" || poseName === "guardHold");
    drawArm(16, 12, near, pal, look, false, pose, time);
    ctx.restore();
    if (mature) ctx.restore();
    if (!opts.ghost) drawHeroAura(cls, look, time);
  }
  const portraitCache = Object.create(null);
  // 侧面板用的立绘：与游戏内同一套逐帧骨骼模型（成人比例），失败回退旧拼装
  function heroPortrait(clsId, poseName = "idle", scale = 5) {
    const key = `${clsId}:${poseName}:${scale}`;
    if (portraitCache[key]) return portraitCache[key];
    const cls = typeof clsId === "object" && clsId ? clsId : CLASSES[clsId] || CLASSES.base;
    const canvas = document.createElement("canvas");
    canvas.width = 20 * scale; canvas.height = 30 * scale;
    const c2 = canvas.getContext("2d");
    c2.imageSmoothingEnabled = false;
    let drawn = false;
    if (window.HeroAnim && window.HeroAnim.ready()) {
      try {
        const clip = window.HeroAnim.locoFor(cls, "idle");
        if (clip) {
          c2.save();
          c2.scale(scale, scale);
          if (isMatureVisual()) { c2.translate(0, 30); c2.scale(0.92, 1.10); c2.translate(0, -30); }   // 立绘同步成年向拉伸
          window.HeroAnim.blitClip(c2, clip, 0.35, 1);
          c2.restore();
          drawn = true;
        }
      } catch (e) { drawn = false; }
    }
    if (!drawn) {
      const previous = ctx;
      ctx = c2;
      ctx.scale(scale, scale);
      drawHeroModel(cls, poseName, -1, 1.3, { portrait: true });
      ctx = previous;
    }
    portraitCache[key] = canvas.toDataURL();
    return portraitCache[key];
  }

  // 右侧对话小剧场的像素半身立绘：64×64，按心情重画眼睛/眉毛/嘴，按动作加手势。
  const NPC_LOOKS = {
    liya: { skin: "#f2c9a0", skinD: "#c98f66", hair: "#e8c87a", hairD: "#b98d3e", outfit: "#3f5a8a", outfitD: "#2c4066", accent: "#8fd0ff", eye: "#3a5a8a", style: "ponytail", prop: "pauldron" },
    mina: { skin: "#f4d3b0", skinD: "#cfa47e", hair: "#c9b8f0", hairD: "#8f7ac8", outfit: "#4a3a7a", outfitD: "#362a5c", accent: "#b48cff", eye: "#6a4aa8", style: "long", prop: "crystal" },
    luoyi: { skin: "#e8b98a", skinD: "#bd8a5a", hair: "#6a4a2e", hairD: "#46301c", outfit: "#3a5a3a", outfitD: "#28422a", accent: "#8fdc7a", eye: "#4a7a3a", style: "short", prop: "coin" },
    daila: { skin: "#f0c9a8", skinD: "#c99470", hair: "#a85a3a", hairD: "#7a3a24", outfit: "#8a4a3a", outfitD: "#643226", accent: "#ffcf5a", eye: "#7a3a2a", style: "bun", prop: "ladle" },
    gus: { skin: "#d9a878", skinD: "#b07f50", hair: "#9a9a9a", hairD: "#6a6a6a", outfit: "#5a4a3a", outfitD: "#3e3226", accent: "#ff8a3c", eye: "#4a3a2a", style: "bald", prop: "hammer", beard: "#c8c8c8" },
    pop: { skin: "#8fbf5a", skinD: "#649436", hair: "#3a5a2a", hairD: "#243c18", outfit: "#6a4a2a", outfitD: "#4a3218", accent: "#ffd75a", eye: "#e8d84a", style: "hood", prop: "pouch", ears: true, teeth: true },
    luna: { skin: "#f2d0b8", skinD: "#c9a184", hair: "#3a3a4a", hairD: "#242432", outfit: "#3a3a5a", outfitD: "#28283e", accent: "#8fd0ff", eye: "#4a4a6a", style: "bob", prop: "clipboard", glasses: true }
  };
  const npcPortraitCache = Object.create(null);
  const npcPortraitCanvasCache = Object.create(null);   // 对话大立绘直接复用同一张画布，避免 dataURL 异步
  function npcPortrait(npc, mood = "neutral", action = "none") {
    const id = npc?.id || "unknown";
    const MATURE = isMatureVisual();
    const key = `${id}:${mood}:${action}:${MATURE ? "m" : "c"}`;
    if (npcPortraitCache[key]) return npcPortraitCache[key];
    const L = NPC_LOOKS[id] || NPC_LOOKS.liya;
    const canvas = document.createElement("canvas");
    canvas.width = 64; canvas.height = 64;
    const g = canvas.getContext("2d");
    g.imageSmoothingEnabled = false;
    const px = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x | 0, y | 0, w | 0, h | 0); };
    const OUT = "#241610";
    const INK = "#2a1a12";
    const WHITE = "#fff8e8";
    const BLUSH = "#e88a8a";
    if (MATURE) {
      // 立绘暗色氛围底：四周压暗，人物从暗背景里透出来，替代透明背景的平面感
      const bg = g.createRadialGradient(32, 30, 10, 32, 32, 46);
      bg.addColorStop(0, "rgba(14,11,9,0)");
      bg.addColorStop(1, "rgba(14,11,9,0.62)");
      g.fillStyle = bg;
      g.fillRect(0, 0, 64, 64);
    }

    // 肩背与衣领
    for (let y = 46; y < 64; y++) {
      const half = MATURE ? 15 + Math.round((y - 46) * 0.95) : 11 + Math.round((y - 46) * 0.72);
      px(32 - half, y, half * 2, 1, L.outfit);
    }
    px(13, 46, 38, 2, OUT);
    px(15, 48, 34, 16, L.outfit);
    px(15, 48, 34, 3, L.outfitD);
    px(24, 47, 16, 3, L.outfitD);
    if (MATURE) {
      // 衣褶与锁骨：成熟体的衣料要有垂坠感，不再是平面色块
      px(22, 52, 2, 12, L.outfitD);
      px(40, 52, 2, 12, L.outfitD);
      px(27, 49, 10, 1, L.outfitD);
      px(25, 51, 14, 1, "rgba(255,232,200,0.12)");
    }
    px(29, 42, 6, MATURE ? 9 : 7, L.skinD);
    px(29, 42, 5, MATURE ? 8 : 6, L.skin);
    if (MATURE) px(29, 42, 5, 2, L.skinD);   // 下颌投在颈上的阴影
    if (MATURE) {
      // 更宽的肩线与硬领口，拉开头肩比，不改变角色年龄设定
      px(10, 49, 4, 12, OUT); px(11, 50, 3, 11, L.outfitD);
      px(50, 49, 4, 12, OUT); px(50, 50, 3, 11, L.outfitD);
      px(26, 46, 12, 2, OUT); px(28, 46, 8, 2, L.outfitD);
    }

    // 后发（长发/马尾在头后先铺一层）
    if (L.style === "long" || L.style === "bob" || L.style === "ponytail") {
      px(17, 14, 30, 28, OUT);
      px(19, 16, 26, 24, L.hairD);
      if (L.style === "long") { px(17, 26, 7, 16, OUT); px(19, 25, 5, 15, L.hairD); px(42, 26, 7, 16, OUT); px(42, 25, 5, 15, L.hairD); }
      if (L.style === "bob") { px(17, 26, 7, 12, OUT); px(19, 25, 5, 11, L.hairD); px(42, 26, 7, 12, OUT); px(42, 25, 5, 11, L.hairD); }
    }

    // 头与耳朵
    px(21, 13, 22, 2, OUT);
    px(19, 15, 26, 20, OUT);
    px(19, 23, 26, 14, OUT);
    px(21, 37, 22, 3, OUT);
    px(22, 15, 20, 23, L.skin);
    px(20, 22, 24, 14, L.skin);
    px(22, 36, 20, 2, L.skinD);
    px(18, 26, 3, 6, OUT);
    px(43, 26, 3, 6, OUT);
    px(19, 27, 2, 4, L.skinD);
    px(43, 27, 2, 4, L.skinD);
    if (L.ears) {
      px(13, 22, 6, 4, OUT); px(14, 22, 5, 3, L.skinD); px(11, 25, 4, 7, OUT); px(12, 25, 3, 6, L.skinD);
      px(45, 22, 6, 4, OUT); px(45, 22, 5, 3, L.skinD); px(49, 25, 4, 7, OUT); px(49, 25, 3, 6, L.skinD);
    }

    // 头发
    if (L.style === "bald") {
      px(23, 16, 6, 2, L.skinD);
      px(23, 40, 18, 4, OUT); px(24, 40, 16, 3, L.beard || L.hair);
      px(23, 36, 4, 4, L.beard || L.hair); px(37, 36, 4, 4, L.beard || L.hair);
      px(31, 38, 2, 2, L.skinD);
    } else if (L.style === "hood") {
      px(17, 10, 30, 8, OUT); px(19, 12, 26, 6, L.outfitD);
      px(15, 16, 6, 24, OUT); px(17, 17, 4, 22, L.outfitD);
      px(43, 16, 6, 24, OUT); px(43, 17, 4, 22, L.outfitD);
      px(20, 17, 4, 8, L.hair); px(40, 17, 4, 8, L.hair);
    } else {
      px(21, 11, 22, 8, OUT);
      px(22, 12, 20, 6, L.hair);
      px(19, 17, 4, 13, OUT); px(41, 17, 4, 13, OUT);
      px(20, 17, 3, 12, L.hair); px(41, 17, 3, 12, L.hair);
      px(24, 12, 10, 2, L.hairD);
      if (L.style === "ponytail") {
        px(43, 16, 7, 17, OUT); px(44, 17, 5, 15, L.hairD); px(47, 20, 4, 11, L.hair);
      } else if (L.style === "bun") {
        px(27, 5, 10, 7, OUT); px(28, 6, 8, 5, L.hairD); px(30, 7, 4, 2, L.hair);
      } else if (L.style === "short") {
        px(21, 14, 5, 4, L.hair); px(38, 14, 5, 4, L.hair);
      }
    }

    if (MATURE && L.style !== "bald" && L.style !== "hood") {
      px(22, 18, 20, 2, L.skinD);   // 刘海在额头上投下的阴影
    }

    // 表情：眉毛
    if (mood === "angry") { px(24, 23, 4, 1, INK); px(28, 24, 2, 1, INK); px(36, 24, 2, 1, INK); px(38, 23, 4, 1, INK); }
    else if (mood === "sad") { px(25, 24, 4, 1, INK); px(24, 25, 2, 1, INK); px(35, 24, 4, 1, INK); px(38, 25, 2, 1, INK); }
    else if (mood === "surprise") { px(25, 22, 4, 1, INK); px(36, 22, 4, 1, INK); }
    else if (mood === "think") { px(25, 23, 4, 1, INK); px(36, 24, 4, 1, INK); }
    else if (mood === "proud" || mood === "flirty") { px(25, 23, 4, 1, INK); px(36, 23, 4, 1, INK); }
    else { px(25, 24, 4, 1, L.hairD); px(36, 24, 4, 1, L.hairD); }

    // 表情：眼睛
    if (mood === "laugh") {
      px(25, 28, 4, 1, INK); px(26, 27, 1, 1, INK); px(27, 27, 1, 1, INK);
      px(36, 28, 4, 1, INK); px(37, 27, 1, 1, INK); px(38, 27, 1, 1, INK);
    } else if (mood === "proud") {
      px(25, 28, 4, 1, INK); px(36, 28, 4, 1, INK);
    } else if (mood === "flirty") {
      px(25, 28, 4, 1, INK); px(36, 27, 4, 2, WHITE); px(38, 28, 1, 1, L.eye);
    } else if (mood === "surprise") {
      px(24, 26, 5, 5, OUT); px(25, 27, 3, 3, WHITE); px(26, 28, 1, 1, L.eye);
      px(35, 26, 5, 5, OUT); px(36, 27, 3, 3, WHITE); px(37, 28, 1, 1, L.eye);
    } else if (mood === "shy") {
      px(25, 28, 3, 2, INK); px(37, 28, 3, 2, INK); px(26, 28, 1, 1, WHITE); px(38, 28, 1, 1, WHITE);
      if (MATURE) { px(26, 29, 2, 1, L.skin); px(38, 29, 2, 1, L.skin); }
    } else if (mood === "sad") {
      px(25, 28, 3, 2, INK); px(26, 29, 1, 1, WHITE); px(37, 28, 3, 2, INK); px(38, 29, 1, 1, WHITE);
    } else if (mood === "think") {
      px(26, 27, 3, 2, INK); px(37, 28, 3, 2, INK); px(27, 27, 1, 1, WHITE); px(38, 28, 1, 1, WHITE);
    } else if (MATURE) {
      // 冷峻画风：眼睛压扁一像素，降低圆润感；不做任何性化处理
      px(25, 28, 3, 2, INK); px(37, 28, 3, 2, INK);
      px(26, 28, 1, 1, WHITE); px(38, 28, 1, 1, WHITE);
      px(25, 26, 3, 1, L.hairD); px(37, 26, 3, 1, L.hairD);
    } else {
      px(25, 27, 3, 3, INK); px(37, 27, 3, 3, INK);
      px(26, 27, 1, 1, WHITE); px(38, 27, 1, 1, WHITE);
    }

    // 眼镜
    if (L.glasses) {
      px(23, 25, 7, 1, "#c9a15a"); px(23, 31, 7, 1, "#c9a15a");
      px(23, 25, 1, 7, "#c9a15a"); px(29, 25, 1, 7, "#c9a15a");
      px(35, 25, 7, 1, "#c9a15a"); px(35, 31, 7, 1, "#c9a15a");
      px(35, 25, 1, 7, "#c9a15a"); px(41, 25, 1, 7, "#c9a15a");
      px(30, 28, 5, 1, "#c9a15a");
    }

    // 鼻子与嘴
    px(32, 31, 2, 3, L.skinD);
    if (mood === "laugh") {
      px(29, 34, 7, 5, OUT); px(30, 35, 5, 3, "#5a2020"); px(31, 37, 3, 1, "#d86a6a"); px(30, 35, 5, 1, WHITE);
    } else if (mood === "surprise") {
      px(30, 34, 5, 5, OUT); px(31, 35, 3, 3, "#5a2020");
    } else if (mood === "sad") {
      px(29, 36, 7, 1, INK); px(28, 35, 1, 1, INK); px(36, 35, 1, 1, INK);
    } else if (mood === "angry") {
      px(29, 36, 7, 1, INK); px(28, 35, 1, 2, INK); px(36, 35, 1, 2, INK);
    } else if (mood === "smirk" || mood === "flirty" || mood === "proud") {
      px(29, 35, 6, 1, INK); px(35, 34, 1, 1, INK);
    } else if (mood === "shy") {
      px(31, 35, 3, 1, INK);
    } else if (mood === "think") {
      px(30, 35, 3, 1, INK);
    } else if (MATURE) {
      px(31, 35, 2, 1, INK);
    } else {
      px(30, 35, 4, 1, INK);
    }

    if (MATURE) {
      // 硬阴影下颌 + 收窄的下巴尖，减少圆润感
      px(23, 36, 3, 3, L.skinD); px(38, 36, 3, 3, L.skinD); px(26, 39, 12, 1, L.skinD);
      px(30, 40, 5, 1, L.skinD); px(31, 41, 3, 1, L.skinD);
    }

    // 腮红与尖牙
    if (mood === "shy" || mood === "flirty" || (!MATURE && mood === "laugh")) {
      px(22, 32, 3, 1, MATURE ? "#c98a80" : BLUSH); px(40, 32, 3, 1, MATURE ? "#c98a80" : BLUSH);
    }
    if (L.teeth) {
      px(31, 37, 1, 2, WHITE); px(34, 37, 1, 2, WHITE);
    }

    // 身份小道具
    if (L.prop === "pauldron") {
      px(13, 49, 10, 9, OUT); px(14, 50, 8, 7, "#c9ccd6"); px(15, 51, 6, 1, "#ffffff"); px(17, 55, 3, 1, L.accent);
      px(46, 52, 3, 9, OUT); px(47, 52, 1, 8, "#eef2f5"); px(45, 59, 5, 1, "#c9963a");
    } else if (L.prop === "crystal") {
      px(47, 8, 6, 8, OUT); px(48, 9, 4, 2, L.accent); px(49, 11, 3, 3, L.accent); px(50, 14, 1, 2, L.accent); px(49, 10, 1, 1, WHITE);
    } else if (L.prop === "coin") {
      px(45, 54, 8, 8, OUT); px(46, 55, 6, 6, "#e8c05a"); px(48, 56, 2, 4, "#fff2b8");
    } else if (L.prop === "ladle") {
      px(46, 51, 3, 12, OUT); px(47, 51, 1, 11, "#8a5a34"); px(43, 47, 8, 5, OUT); px(44, 48, 6, 3, "#9aa0a8");
    } else if (L.prop === "hammer") {
      px(46, 50, 3, 13, OUT); px(47, 50, 1, 12, "#8a5a34"); px(41, 46, 13, 6, OUT); px(42, 47, 11, 4, "#9aa0a8"); px(44, 48, 7, 1, "#ffffff");
    } else if (L.prop === "pouch") {
      px(11, 52, 10, 9, OUT); px(12, 53, 8, 7, "#8a5a34"); px(14, 52, 4, 2, "#c9963a"); px(15, 55, 2, 1, "#ffd75a");
    } else if (L.prop === "clipboard") {
      px(45, 49, 10, 13, OUT); px(46, 50, 8, 11, "#e8dcc4"); px(48, 53, 4, 1, "#8a6a4a"); px(48, 55, 4, 1, "#8a6a4a"); px(48, 57, 3, 1, "#8a6a4a");
    }

    // 动作手势（画在立绘边缘，避免遮住脸）
    if (action === "wave") {
      px(46, 34, 3, 15, OUT); px(47, 35, 1, 13, L.skinD); px(47, 27, 7, 7, OUT); px(48, 28, 5, 5, L.skin); px(50, 26, 1, 3, OUT); px(53, 27, 1, 3, OUT);
    } else if (action === "point") {
      px(46, 40, 8, 3, OUT); px(47, 41, 6, 1, L.skinD); px(52, 38, 3, 6, OUT); px(53, 39, 1, 4, L.skin);
    } else if (action === "chin") {
      px(39, 41, 7, 3, OUT); px(40, 42, 5, 1, L.skinD); px(37, 36, 5, 6, OUT); px(38, 37, 3, 4, L.skin);
    } else if (action === "fist") {
      px(45, 42, 8, 9, OUT); px(46, 43, 6, 7, L.skin); px(46, 44, 6, 1, L.skinD); px(46, 48, 6, 1, L.skinD);
    } else if (action === "heart") {
      px(24, 50, 6, 6, OUT); px(35, 50, 6, 6, OUT); px(25, 51, 4, 4, L.skin); px(36, 51, 4, 4, L.skin);
      px(29, 46, 6, 2, "#ff6a8a"); px(28, 48, 7, 4, "#ff6a8a"); px(29, 52, 5, 3, "#ff6a8a"); px(30, 55, 3, 1, "#ff6a8a");
    } else if (action === "shrug") {
      px(8, 45, 5, 6, OUT); px(9, 46, 3, 4, L.skin); px(51, 45, 5, 6, OUT); px(52, 46, 3, 4, L.skin);
    } else if (action === "cast") {
      px(46, 37, 3, 12, OUT); px(47, 38, 1, 10, L.skinD); px(47, 32, 7, 7, OUT); px(48, 33, 5, 5, L.skin); px(49, 30, 2, 2, L.accent); px(52, 28, 1, 1, WHITE);
    }

    if (MATURE) {
      // 电影侧光：右侧大幅压暗，左脸保留亮部，再加左缘冷色轮廓光
      g.globalCompositeOperation = "source-atop";
      const shadeGrad = g.createLinearGradient(38, 0, 64, 0);
      shadeGrad.addColorStop(0, "rgba(12,9,7,0)");
      shadeGrad.addColorStop(1, "rgba(12,9,7,0.46)");
      g.fillStyle = shadeGrad;
      g.fillRect(0, 0, 64, 64);
      const rim = g.createLinearGradient(10, 0, 26, 0);
      rim.addColorStop(0, "rgba(190,210,235,0.20)");
      rim.addColorStop(1, "rgba(190,210,235,0)");
      g.fillStyle = rim;
      g.fillRect(0, 0, 26, 64);
      g.globalCompositeOperation = "source-over";
    }

    npcPortraitCanvasCache[key] = canvas;
    npcPortraitCache[key] = canvas.toDataURL();
    return npcPortraitCache[key];
  }
  function npcPortraitCanvas(npc, mood = "neutral", action = "none") {
    npcPortrait(npc, mood, action);   // 命中缓存则直接返回
    const key = `${npc?.id || "unknown"}:${mood}:${action}:${isMatureVisual() ? "m" : "c"}`;
    return npcPortraitCanvasCache[key] || null;
  }
  // ---------- 对话大立绘：画布内覆盖层（参考《月瘴症》木屋对话） ----------
  const DIALOGUE_MOOD = { neutral: "平静", laugh: "笑场", shy: "害羞", angry: "炸毛", think: "盘算", surprise: "震惊", sad: "低落", flirty: "撩人", proud: "得意" };
  function openNpcDialogue(npc) {
    if (!npc) return;
    game.dialogue = {
      npcId: npc.id,
      name: npc.name,
      cls: ADV_CLASSES[npc.cls]?.name || "",
      text: game.npcLine || (npc.lines && npc.lines[0]) || "……",
      mood: game.npcMood || "neutral",
      action: game.npcAction || "none",
      shown: 0, full: false, lastDraw: 0
    };
    playSound("tab");
  }
  function advanceDialogue() {
    const d = game.dialogue;
    if (!d) return;
    if (!d.full) { d.shown = d.text.length; d.full = true; }
    else closeDialogue();
  }
  function closeDialogue() {
    if (!game.dialogue) return;
    game.dialogue = null;
    playSound("close");
  }
  function drawDialogueOverlay() {
    const d = game.dialogue;
    if (!d) return;
    uiButtons.length = 0;
    const now = performance.now();
    const dt = d.lastDraw ? Math.min(0.05, (now - d.lastDraw) / 1000) : 0.016;
    d.lastDraw = now;
    if (!d.full) {
      d.shown = Math.min(d.text.length, d.shown + dt * 34);
      if (d.shown >= d.text.length) d.full = true;
    }
    // 背景压暗 + 上下电影黑边（不覆盖对话框本体）
    ctx.fillStyle = "rgba(6,5,12,0.42)";
    ctx.fillRect(0, 0, BW, BH);
    ctx.fillStyle = "rgba(5,4,9,0.9)";
    ctx.fillRect(0, 0, BW, 16);
    ctx.fillRect(0, 250, BW, BH - 250);
    // 大立绘：左侧 2 倍整数放大（nearest），底边压在对话框之后
    const portrait = npcPortraitCanvas({ id: d.npcId }, d.mood, d.action);
    const px0 = 6, py0 = 70, ps = 128;
    lightPool(px0 + ps / 2, py0 + ps * 0.74, 88, "#ffd98a", 0.12);
    if (portrait) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(portrait, px0, py0, ps, ps);
      ctx.restore();
    }
    // 对话框
    const bx = 138, by = 196, bw2 = 332, bh2 = 62;
    ctx.fillStyle = "rgba(12,9,16,0.94)";
    ctx.fillRect(bx, by, bw2, bh2);
    box(bx, by, bw2, bh2, C.brass1);
    box(bx + 2, by + 2, bw2 - 4, bh2 - 4, "rgba(122,85,32,0.55)");
    rect(bx + 4, by + 4, bw2 - 8, 1, "rgba(255,228,166,0.16)");
    // 名牌
    const accent = NPC_LOOKS[d.npcId]?.accent || C.brass0;
    const nameW = measure(d.name, 12);
    const sub = `${d.cls} · ${DIALOGUE_MOOD[d.mood] || "平静"}`;
    const subW = measure(sub, 12);
    ctx.fillStyle = "rgba(26,17,10,0.95)";
    ctx.fillRect(bx + 6, by - 18, nameW + subW + 32, 18);
    box(bx + 6, by - 18, nameW + subW + 32, 18, accent);
    text(d.name, bx + 12, by - 16, "#fff0c8", 12);
    text(sub, bx + 12 + nameW + 10, by - 14, C.uiMuted, 12);
    // 打字机正文（中文字宽约 12px，按 24 字换行）
    const shownText = d.text.slice(0, Math.floor(d.shown));
    let line = "", ly = by + 9;
    for (const ch of shownText) {
      if (line.length >= 24) { text(line, bx + 10, ly, C.uiText, 12); line = ""; ly += 16; }
      line += ch;
    }
    if (line) text(line, bx + 10, ly, C.uiText, 12);
    // CONTINUE ▼：正文打完后呼吸闪烁
    if (d.full) {
      const blink = 0.5 + 0.5 * Math.sin(game.time * 6);
      ctx.globalAlpha = 0.45 + blink * 0.55;
      text("CONTINUE ▼", bx + bw2 - 10, by + bh2 - 16, "#ffe7a8", 12, "right");
      ctx.globalAlpha = 1;
    }
    text("E 推进 · Esc 结束", bx + 10, by + bh2 - 16, "rgba(194,173,134,0.75)", 12);
  }
  // 武器小图标（HUD 用）：按职业武器类型
  function iconWeapon(x, y, cls) {
    const weapon = cls.look.weapon;
    if (weapon === "gauntlet") {
      rect(x, y + 1, 7, 5, "#d7dde3"); rect(x, y, 5, 1, "#a9b2bb"); rect(x + 1, y + 2, 5, 1, "#a9b2bb"); rect(x + 1, y + 6, 2, 2, "#c8453a"); rect(x + 4, y + 6, 2, 2, "#c8453a");
    } else if (weapon === "pistol" || weapon === "dual" || weapon === "cannon") {
      rect(x, y + 1, 8, 2, "#d7dde3"); rect(x, y + 1, 8, 1, "#ffffff"); rect(x + 1, y + 3, 2, 3, "#8a5a34"); rect(x + 6, y + 3, 2, 2, "#727c87");
    } else if (weapon === "staff" || weapon === "orb") {
      rect(x + 3, y + 2, 1, 7, "#8a5a34"); rect(x + 2, y, 3, 3, cls.look.orb || "#ffd75a"); rect(x + 3, y, 1, 1, "#ffffff");
    } else if (weapon === "hammer") {
      rect(x + 3, y + 2, 2, 7, "#8a5a34");
      rect(x, y, 8, 4, "#343945"); rect(x + 1, y + 1, 6, 2, "#76808f"); rect(x, y, 6, 1, "#c9d2dd"); rect(x, y + 4, 8, 1, "#c9963a");
    } else {
      rect(x + 2, y, 2, 7, weapon === "katana" ? "#f4f8ff" : "#d7dde3"); rect(x + 2, y, 1, 7, weapon === "katana" ? "#6fe3d0" : "#ffffff");
      rect(x + 1, y + 7, 4, 1, "#c9963a"); rect(x + 2, y + 8, 2, 2, "#5e3c22");
    }
  }
  // [[CLASS-RENDER:END]]

  // [[HERO-ANIM:HOOK]] 逐帧动作层（hero-anim.js）：把绘图原语与精灵表交给动作模块
  if (window.HeroAnim) {
    window.HeroAnim.install({
      getCtx: () => ctx,
      setCtx: next => { const prev = ctx; ctx = next; return prev; },
      rect, blit, pline, hexToRgba, shade, clamp,
      sprites: {
        FACE: HERO_FACE, LEGS: HERO_LEGS, HAIR: HERO_HAIR, HAT: HERO_HAT,
        OUTFIT: HERO_OUTFIT, HAIR_BACK: HERO_HAIR_BACK
      },
      heroPalette, poses: HERO_POSES, moves: MOVES, classes: CLASSES,
      drawHeroModel, isAwakened: () => !!(game && game.hero && game.hero.awaken)
    });
  }

  // ---------- 像素图标 ----------
  function iconCoin(x, y) {
    rect(x + 1, y, 5, 7, C.brass1); rect(x, y + 1, 7, 5, C.brass1);
    rect(x + 1, y + 1, 5, 5, C.brass0); rect(x + 2, y + 1, 2, 2, "#fff2b8");
    rect(x + 3, y + 2, 1, 3, C.brass2);
  }
  function iconSword(x, y, style) {
    rect(x + 1, y, 2, 7, style.blade); rect(x + 1, y, 1, 7, style.edge);
    rect(x, y + 7, 4, 1, C.brass1); rect(x + 1, y + 8, 2, 2, C.woodDark);
  }
  function iconArmor(x, y) {
    const color = heroClass().look.A || C.cloth;
    rect(x, y + 1, 9, 6, color); rect(x + 1, y, 7, 1, color);
    rect(x + 1, y + 3, 7, 1, shade(color, 0.7)); rect(x + 2, y + 7, 2, 2, color); rect(x + 5, y + 7, 2, 2, color);
  }

  // ---------- 静态图层：天空 / 远山 / 森林 ----------
  // 分时段天空：三张预烘焙层（白昼 / 黄昏 / 夜晚），按 dayClock 交叉淡入。
  const SKY_THEMES = {
    day:   ["#2f4f7a", "#496d92", "#6c8fa8", "#93aeb8", "#bcc7ba", "#d9d3b6"],
    dusk:  ["#2b2f5e", "#4a4576", "#7d5a78", "#b06f68", "#dd9366", "#efbe86"],
    night: ["#070b1c", "#0f1730", "#182246", "#243055", "#33405f", "#4a5268"]
  };
  function skySheet(kind) {
    return cached(`sky-${kind}`, BW, BH, () => {
      const bands = SKY_THEMES[kind];
      const step = BH / bands.length;
      bands.forEach((color, i) => {
        const y0 = Math.round(i * step), y1 = Math.round((i + 1) * step);
        rect(0, y0, BW, y1 - y0, color);
        if (i > 0) dither(0, y0 - 3, BW, 6, color, i);
      });
      // 地平线辉光：白昼淡、黄昏浓、夜晚冷
      const glow = kind === "dusk" ? "rgba(255,176,104,0.34)" : kind === "day" ? "rgba(255,240,200,0.12)" : "rgba(120,150,220,0.08)";
      const g = ctx.createLinearGradient(0, BH * 0.42, 0, BH);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.72, glow);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, BH * 0.42, BW, BH * 0.58);
      if (kind === "night") {
        // 星点与淡银河：烘焙进层里，帧内不再逐点重算
        for (let i = 0; i < 130; i++) {
          const x = (i * 97 + 31) % BW;
          const y = 2 + ((i * 53 + 11) % Math.round(BH * 0.6));
          const s = seeded(i * 3.7);
          if (s < 0.34) continue;
          ctx.fillStyle = `rgba(226,232,255,${0.16 + s * 0.55})`;
          ctx.fillRect(x, y, s > 0.94 ? 2 : 1, 1);
        }
        ctx.fillStyle = "rgba(160,176,230,0.05)";
        for (let i = 0; i < 54; i++) ctx.fillRect((i * 61) % BW, 18 + ((i * 17) % 118), 9, 1);
      }
    });
  }
  function skyState(phase) {
    const p = clamp(phase, 0, 1);
    if (p < 0.06) return { base: "night", overlay: "day", t: p / 0.06 };            // 黎明
    if (p < 0.5) return { base: "day", overlay: null, t: 0 };                        // 白昼
    if (p < 0.58) return { base: "day", overlay: "dusk", t: (p - 0.5) / 0.08 };      // 白日→黄昏
    if (p < 0.7) return { base: "dusk", overlay: null, t: 0 };                       // 黄昏
    if (p < 0.8) return { base: "dusk", overlay: "night", t: (p - 0.7) / 0.1 };      // 黄昏→夜晚
    return { base: "night", overlay: null, t: 0 };                                   // 夜晚
  }
  function drawSky(phase) {
    const s = skyState(phase);
    ctx.drawImage(skySheet(s.base), 0, 0);
    if (s.overlay && s.t > 0.002) {
      ctx.save();
      ctx.globalAlpha = clamp(s.t, 0, 1);
      ctx.drawImage(skySheet(s.overlay), 0, 0);
      ctx.restore();
    }
  }
  // 日月：太阳左升右落，月亮夜间反向划弧；都在远山之前绘制，会被山体自然遮挡
  function celestial(phase) {
    const disc = (cx, cy, r, top, bottom) => {
      for (let dy = -r; dy <= r; dy++) {
        const w = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)) * 2);
        rect(cx - w / 2, cy + dy, w, 1, dy < -r * 0.2 ? top : bottom);
      }
    };
    if (phase > 0.04 && phase < 0.68) {
      const t = clamp((phase - 0.04) / 0.64, 0, 1);
      const x = Math.round(26 + t * 428);
      const y = Math.round(170 - Math.sin(t * Math.PI) * 132);
      const warm = phase > 0.5;
      lightPool(x, y, warm ? 68 : 52, warm ? "#ff9a4a" : "#ffe9a8", warm ? 0.16 : 0.11);
      disc(x, y, warm ? 10 : 9, "#fff8dc", warm ? "#ffb15a" : "#ffe9a8");
    }
    let mt = -1;
    if (phase >= 0.7) mt = (phase - 0.7) / 0.3;
    else if (phase < 0.06) mt = phase / 0.06;
    if (mt >= 0) {
      const x = Math.round(phase >= 0.7 ? 402 - mt * 350 : 52 - mt * 34);
      const y = Math.round(phase >= 0.7 ? 158 - Math.sin(mt * Math.PI) * 116 : 158 + mt * 40);
      lightPool(x, y, 56, "#cdd8ff", 0.10);
      disc(x, y, 8, "#f2f4ff", "#cfd6ee");
      rect(x - 3, y - 2, 3, 2, "rgba(150,160,200,0.45)");
      rect(x + 2, y + 1, 2, 2, "rgba(150,160,200,0.35)");
    }
  }
  function nightWeight(phase) {
    if (phase < 0.06) return 1 - phase / 0.06;
    if (phase < 0.7) return 0;
    if (phase < 0.8) return (phase - 0.7) / 0.1;
    return 1;
  }
  function pixelMountain(cx, top, width, base, light, dark, cap) {
    for (let y = top; y < base; y += 3) {
      const half = Math.round((y - top) / (base - top) * width / 2);
      rect(cx - half, y, half, 3, light);
      rect(cx, y, half, 3, dark);
      if (y < top + (base - top) * 0.16) rect(cx - half, y, half * 2, 3, cap);
    }
  }
  // 三层远山：越远越淡、雪帽越明显；层间用雾带拉开空气透视
  const MOUNT_THEMES = {
    far:  { base: 208, light: "#5b7286", dark: "#4b6072", cap: "#d6dcd8" },
    mid:  { base: 214, light: "#44596a", dark: "#384a5a", cap: "#aebbb8" },
    near: { base: 221, light: "#2f424d", dark: "#263741", cap: null }
  };
  function mountainSheet(layer) {
    return cached(`mount-${layer}`, 960, BH, () => {
      const th = MOUNT_THEMES[layer];
      if (layer === "far") {
        [[30, 96, 260], [200, 76, 240], [352, 116, 300], [532, 70, 270], [722, 108, 290], [882, 84, 240]]
          .forEach(([x, top, w]) => pixelMountain(x, top, w, th.base, th.light, th.dark, th.cap));
        rect(0, 150, 960, 10, "rgba(200,208,214,0.10)");
      } else if (layer === "mid") {
        [[80, 132, 280], [280, 118, 300], [480, 138, 320], [720, 126, 290], [910, 140, 220]]
          .forEach(([x, top, w]) => pixelMountain(x, top, w, th.base, th.light, th.dark, th.cap));
      } else {
        [[60, 158, 240], [240, 150, 280], [460, 162, 300], [700, 154, 270], [900, 166, 200]]
          .forEach(([x, top, w]) => pixelMountain(x, top, w, th.base, th.light, th.dark, null));
        rect(0, 202, 960, 8, "rgba(30,44,52,0.16)");
      }
    });
  }
  function mountainHaze(phase) {
    const warm = phase > 0.5 && phase < 0.72;
    const rgb = warm ? "255,176,120" : "196,208,220";
    const a = warm ? 0.1 : 0.055;
    const g = ctx.createLinearGradient(0, 138, 0, 200);
    g.addColorStop(0, `rgba(${rgb},0)`);
    g.addColorStop(0.5, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 138, BW, 62);
  }
  function forestLayer() {
    return cached("forest", 960, BH, () => {
      // 林线分两层：后排更淡更矮，前排压暗，和远山形成空气透视
      for (let x = -20; x < 980; x += 52) blob(x, 198 + Math.round(seeded(x * 1.7) * 7), 30, 14, C.forestFar);
      for (let x = -20; x < 980; x += 46) blob(x, 206 + Math.round(seeded(x) * 6), 34, 16, C.forestFar);
      rect(712, 118, 12, 100, C.giantTree);
      rect(716, 118, 3, 100, C.giantLeaf);
      blob(718, 100, 72, 38, C.giantTree);
      blob(690, 86, 40, 22, C.giantTree);
      blob(752, 84, 44, 24, C.giantTree);
      blob(700, 84, 18, 9, C.giantLeaf);
      blob(748, 74, 14, 7, C.giantLeaf);
      rect(735, 140, 22, 5, C.giantTree);
      for (let x = 0; x < 960; x += 38) blob(x + 10, 216, 30, 12, C.forestMid);
      rect(0, 220, 960, 50, C.forestNear);
    });
  }

  // ---------- 城镇：静态场景 ----------
  const TOWN_GROUND = 225;
  const TOWN_FRONTAGE = 211;   // 建筑门面底线 = 街道后走道的后沿（建筑立在街道尽头，HD-2D 层序）
  const TOWN_WINDOWS = [];
  function paintTree(x, ground, variant, small = false) {
    if (small) {
      const trunk = variant ? C.wood1 : C.wood2;
      rect(x - 2, ground - 24, 5, 24, trunk);
      rect(x - 5, ground - 2, 6, 2, trunk); rect(x + 2, ground - 3, 6, 3, trunk);
      blob(x, ground - 34, 15, 11, variant ? C.forestMid : C.forestNear);
      blob(x + 8, ground - 30, 8, 6, variant ? C.grass2 : C.forestFar);
      blob(x - 4, ground - 37, 5, 3, C.grass0);
      return;
    }
    const trunk = variant ? C.wood1 : C.wood2;
    rect(x - 3, ground - 44, 7, 44, trunk);
    rect(x - 1, ground - 44, 2, 44, C.wood0);
    rect(x - 8, ground - 3, 7, 3, trunk); rect(x + 3, ground - 4, 8, 4, trunk);
    const dark = variant ? C.forestMid : C.forestNear;
    const mid = variant ? C.grass2 : C.forestFar;
    blob(x, ground - 62, 26, 20, dark);
    blob(x - 12, ground - 54, 14, 11, dark);
    blob(x + 14, ground - 56, 14, 12, dark);
    blob(x - 2, ground - 68, 18, 12, mid);
    blob(x + 10, ground - 62, 12, 9, mid);
    blob(x - 8, ground - 64, 7, 4, C.grass0);
    blob(x + 6, ground - 72, 5, 3, C.grass0);
  }
  function paintBarrel(x, ground) {
    rect(x + 1, ground - 12, 10, 12, C.wood0); rect(x, ground - 10, 12, 8, C.wood0);
    rect(x + 1, ground - 12, 3, 12, C.plank); rect(x, ground - 9, 12, 1, C.iron2); rect(x, ground - 4, 12, 1, C.iron2);
    rect(x + 1, ground - 13, 10, 1, C.plankShade);
  }
  function paintCrate(x, ground, w = 12) {
    rect(x, ground - w, w, w, C.plank); box(x, ground - w, w, w, C.wood2);
    rect(x + 1, ground - w + 1, w - 2, 1, C.wood0); rect(x + 1, ground - 2, w - 2, 1, C.plankShade);
    for (let i = 2; i < w - 1; i += 3) rect(x + i, ground - w + 2, 1, w - 4, C.plankShade);
  }
  function paintSack(x, ground) {
    rect(x + 1, ground - 10, 8, 10, C.cloth); rect(x, ground - 7, 10, 7, C.cloth);
    rect(x + 3, ground - 12, 4, 2, C.clothShade); rect(x + 1, ground - 3, 8, 3, C.clothShade);
  }
  function paintLamp(x, ground) {
    rect(x, ground - 36, 2, 36, C.woodDark); rect(x - 2, ground - 1, 6, 2, C.stoneDark);
    rect(x - 3, ground - 44, 8, 8, C.brass1); rect(x - 2, ground - 43, 6, 6, C.glassLit); rect(x - 1, ground - 42, 3, 3, "#fff6d0");
    rect(x - 4, ground - 45, 10, 1, C.brass2); rect(x - 1, ground - 46, 4, 1, C.brass2);
  }
  function paintWindow(x, y, lit) {
    rect(x - 1, y - 1, 20, 20, C.woodDark);
    rect(x, y, 18, 18, lit ? C.glassLit : C.glass);
    if (!lit) { rect(x + 1, y + 1, 7, 7, "#c8ecec"); rect(x + 10, y + 10, 7, 7, "#7fb8c4"); }
    rect(x + 8, y, 2, 18, C.wood1); rect(x, y + 8, 18, 2, C.wood1);
    TOWN_WINDOWS.push([x, y]);
  }
  function paintSign(x, y, label, w, bg = C.woodDark) {
    rect(x - 2, y - 2, w + 4, 20, C.wood2);
    rect(x, y, w, 16, bg);
    rect(x, y, w, 1, C.brass1); rect(x, y + 15, w, 1, C.woodDark);
    text(label, x + w / 2, y + 2, C.uiText, 12, "center");
  }
  function paintInn() {
    const x = 52, y = 150, w = 140;
    for (let yy = y; yy < TOWN_GROUND; yy += 6) rect(x, yy, w, 6, (yy / 6) % 2 ? C.wood0 : C.plankShade);
    for (let yy = y; yy < TOWN_GROUND; yy += 6) rect(x, yy + 5, w, 1, C.woodDark);
    rect(x, y, 5, TOWN_GROUND - y, C.wood2); rect(x + w - 5, y, 5, TOWN_GROUND - y, C.wood2);
    for (let i = 0; i < 7; i++) {
      const inset = i * 10;
      rect(x - 12 + inset, y - 42 + i * 6, w + 24 - inset * 2, 6, i % 2 ? C.thatch0 : C.thatch1);
    }
    rect(x - 12, y - 6, w + 24, 6, C.thatch2);
    rect(x - 12, y - 7, w + 24, 1, C.thatch1);
    rect(x + 108, y - 52, 16, 46, C.stone1);
    for (let yy = y - 50; yy < y - 8; yy += 8) { rect(x + 108, yy, 16, 1, C.stone2); rect(x + 116, yy, 1, 8, C.stone2); }
    rect(x + 106, y - 54, 20, 3, C.stoneDark);
    rect(x + 60, y + 35, 24, TOWN_GROUND - y - 35, C.woodDark);
    rect(x + 62, y + 37, 20, TOWN_GROUND - y - 37, C.wood1);
    rect(x + 64, y + 39, 16, 1, C.wood0); rect(x + 64, y + 55, 16, 1, C.wood0);
    rect(x + 78, y + 52, 2, 2, C.brass0);
    rect(x + 56, y + 31, 32, 4, C.stone1);
    paintWindow(x + 14, y + 18, false);
    paintWindow(x + 98, y + 18, false);
    paintSign(x + 52, y + 8, "旅店", 40);
    rect(x + 50, y + 6, 2, 2, C.brass1); rect(x + 92, y + 6, 2, 2, C.brass1);
    paintBarrel(x + w + 4, TOWN_FRONTAGE);
    paintCrate(x - 22, TOWN_FRONTAGE);
    paintCrate(x - 20, TOWN_FRONTAGE - 12, 10);
  }
  function paintShop() {
    const x = 250, y = 136, w = 190;
    for (let xx = x; xx < x + w; xx += 8) rect(xx, y, 8, TOWN_GROUND - y, ((xx - x) / 8) % 2 ? C.plank : C.plankShade);
    for (let xx = x + 7; xx < x + w; xx += 8) rect(xx, y, 1, TOWN_GROUND - y, C.woodDark);
    rect(x - 8, y - 10, w + 16, 10, C.wood1);
    rect(x - 8, y - 10, w + 16, 2, C.wood0);
    rect(x - 8, y - 1, w + 16, 1, C.woodDark);
    for (let xx = x - 4; xx < x + w + 4; xx += 12) {
      const stripe = Math.floor((xx - x + 4) / 12) % 2;
      rect(xx, y + 16, 12, 12, stripe ? C.red : C.cloth);
      rect(xx, y + 26, 12, 2, stripe ? C.redDark : C.clothShade);
    }
    rect(x + 40, y + 50, 110, 39, C.woodDark);
    for (let i = 0; i < 3; i++) {
      const ix = x + 48 + i * 34;
      rect(ix, y + 54, 12, 14, C.red); rect(ix + 3, y + 51, 6, 3, C.wood2); rect(ix + 2, y + 57, 3, 3, "#ffb0a8");
      rect(ix + 16, y + 56, 10, 12, "#5eaee6"); rect(ix + 18, y + 53, 6, 3, C.wood2);
    }
    rect(x + 60, y + 66, 70, TOWN_GROUND - y - 66, C.wood1);
    rect(x + 60, y + 66, 70, 3, C.plank);
    rect(x + 66, y + 72, 58, 1, C.woodDark);
    rect(x + 70, y + 58, 10, 8, C.bone1); rect(x + 72, y + 60, 2, 2, C.boneDark); rect(x + 76, y + 60, 2, 2, C.boneDark);
    paintSign(x + 65, y - 30, "冒险者商店", 72, C.wood1);
    rect(x + 64, y - 32, 2, 20, C.woodDark); rect(x + 136, y - 32, 2, 20, C.woodDark);
    paintCrate(x + 4, TOWN_FRONTAGE, 14); paintCrate(x + 6, TOWN_FRONTAGE - 14, 10); paintSack(x + 164, TOWN_FRONTAGE);
    paintWindow(x + 14, y + 44, false); paintWindow(x + 156, y + 44, false);
  }
  function paintForge() {
    const x = 500, y = 150, w = 120;
    for (let yy = y; yy < TOWN_GROUND; yy += 8) {
      for (let xx = x + (((yy - y) / 8) % 2 ? -10 : 0); xx < x + w; xx += 20) {
        rect(xx, yy, 20, 8, C.stone1); rect(xx, yy, 20, 1, C.stone0); rect(xx, yy + 7, 20, 1, C.stoneDark);
      }
    }
    rect(x - 6, y - 22, w + 12, 22, C.stoneDark);
    for (let i = 0; i < 4; i++) rect(x - 6 + i * 4, y - 22 + i * 5, w + 12 - i * 8, 5, i % 2 ? C.stone2 : C.stoneDark);
    rect(x + 96, y - 56, 18, 36, C.stone1);
    for (let yy = y - 54; yy < y - 20; yy += 9) { rect(x + 96, yy, 18, 1, C.stone2); rect(x + 105, yy, 1, 9, C.stone2); }
    rect(x + 94, y - 58, 22, 3, C.stoneDark);
    rect(x + 18, y + 36, 44, TOWN_GROUND - y - 36, C.stoneDark);
    rect(x + 22, y + 40, 36, TOWN_GROUND - y - 40, "#1a0f0a");
    rect(x + 16, y + 34, 48, 3, C.stone0);
    for (let i = 0; i < 4; i++) { rect(x + 20 + i * 9, y + 32 - (i === 1 || i === 2 ? 2 : 0), 6, 3, C.stone0); }
    rect(x + 74, y + 10, 24, 14, C.woodDark); rect(x + 76, y + 12, 20, 10, C.iron2);
    rect(x + 78, y + 14, 16, 2, C.iron0); rect(x + 84, y + 16, 4, 6, C.iron1);
    for (let i = 0; i < 12; i++) rect(x + 3 + Math.floor(i / 3), y + 52 - i, 2, 1, C.iron0);
    rect(x + 2, y + 52, 5, 3, C.brass1); rect(x + 4, y + 55, 2, 6, C.woodDark);
    rect(x + 76, y + 54, 24, 6, C.stone1); rect(x + 80, y + 60, 16, TOWN_GROUND - y - 60, C.wood2);
    rect(x + 78, y + 50, 20, 4, C.iron2); rect(x + 74, y + 48, 8, 3, C.iron1); rect(x + 94, y + 48, 6, 3, C.iron1);
    rect(x + 80, y + 50, 16, 1, C.iron0);
    paintSign(x + 40, y + 8, "铁匠铺", 48, C.iron2);
    paintBarrel(x + w + 6, TOWN_FRONTAGE);
    rect(x + w + 2, TOWN_GROUND - 8, 8, 8, C.rock2); rect(x + w + 3, TOWN_GROUND - 9, 5, 2, C.rockHi);
  }
  function paintGate() {
    const x = 812, base = TOWN_GROUND;
    rect(x - 14, base - 60, 20, 60, C.bone2); rect(x + 118, base - 60, 20, 60, C.bone2);
    for (let i = 0; i < 6; i++) {
      rect(x - 20 - i * 3, base - 62 - i * 7, 6, 10, C.bone1);
      rect(x + 134 + i * 3, base - 62 - i * 7, 6, 10, C.bone1);
    }
    rect(x, base - 100, 124, 100, C.bone1);
    rect(x + 10, base - 108, 104, 10, C.bone1);
    rect(x + 4, base - 98, 116, 4, C.bone0);
    rect(x + 8, base - 104, 100, 4, C.bone0);
    rect(x + 6, base - 60, 10, 58, C.bone0); rect(x + 108, base - 60, 10, 58, C.bone0);
    rect(x + 84, base - 92, 34, 60, C.bone2);
    rect(x + 20, base - 80, 24, 20, C.cave1); rect(x + 80, base - 80, 24, 20, C.cave1);
    rect(x + 24, base - 76, 16, 12, C.cave0); rect(x + 84, base - 76, 16, 12, C.cave0);
    rect(x + 22, base - 62, 20, 4, C.bone2); rect(x + 82, base - 62, 20, 4, C.bone2);
    rect(x + 56, base - 64, 12, 10, C.bone2); rect(x + 58, base - 62, 8, 8, C.cave0);
    rect(x + 30, base - 48, 64, 4, C.bone2);
    rect(x + 12, base - 52, 8, 24, C.bone2); rect(x + 104, base - 52, 8, 24, C.bone2);
    rect(x + 40, base - 104, 70, 2, C.bone2); rect(x + 30, base - 92, 3, 14, C.bone2); rect(x + 92, base - 96, 3, 10, C.bone2);
    rect(x + 54, base - 58, 16, 14, C.cave0);
    rect(x + 36, base - 42, 52, 42, C.cave0);
    for (let i = 0; i < 6; i++) rect(x + 36 + i * 9, base - 46, 6, 6 - (i % 2), C.bone0);
    for (let i = 0; i < 5; i++) rect(x + 38 + i * 10, base - 4 - (i % 2), 7, 4 + (i % 2), C.bone0);
    rect(x + 32, base - 50, 4, 50, C.bone0); rect(x + 88, base - 50, 4, 50, C.bone0);
    rect(x - 30, base - 6, 24, 6, C.rock2); rect(x - 24, base - 10, 10, 4, C.rockHi);
    rect(x + 130, base - 8, 20, 8, C.rock2); rect(x + 134, base - 11, 8, 3, C.rockHi);
    rect(x + 150, base - 6, 3, 6, C.bone1); rect(x + 153, base - 7, 8, 2, C.bone1);
    paintSign(x + 36, base - 126, "地下城", 52, C.wood2);
    rect(x + 50, base - 128, 2, 4, C.brass1); rect(x + 72, base - 128, 2, 4, C.brass1);
  }
  function townLayer() {
    return cached("town", TOWN_WIDTH / PX, BH, () => {
      const width = TOWN_WIDTH / PX;
      // 草坪带：建筑身后的远处绿化（196..211）
      rect(0, 196, width, 15, C.grass1);
      dither(0, 196, width, 6, C.grass0);
      for (let x = 0; x < width; x += 24) rect(x + Math.round(seeded(x) * 12), 200 + Math.round(seeded(x + 1) * 12), 6, 2, C.grass2);
      // 建筑先画：底沿被街道后走道盖住，读作「建筑立在街道尽头」（HD-2D 前后遮挡）
      paintInn(); paintShop(); paintForge(); paintGate();
      // 多层街道带：后 / 中 / 前三层明暗递进，脚部可及范围 211..248 全覆盖
      const bandTop = TOWN_FRONTAGE, midY = 228, frontY = 245;
      rect(0, bandTop, width, midY - bandTop, shade(C.dirt0, 0.8));
      rect(0, midY, width, frontY - midY, C.dirt0);
      rect(0, frontY, width, BH - frontY, C.dirt1);
      rect(0, bandTop, width, 2, C.stoneDark);
      dither(0, midY + 3, width, 5, C.dirt1);
      dither(0, frontY + 3, width, 5, C.dirt2);
      for (let x = 0; x < width; x += 9) {
        const r = seeded(x * 3);
        if (r < 0.55) rect(x + 2, midY + 3 + Math.round(r * 28), 2 + Math.round(r * 3), 2, C.dirt2);
        if (r > 0.9) rect(x, midY + 10 + Math.round(r * 26), 3, 2, C.dirtDark);
      }
      // 建筑基座落影：把房子「压」在后走道上
      const ao = ctx.createLinearGradient(0, bandTop + 2, 0, bandTop + 16);
      ao.addColorStop(0, "rgba(8,9,16,0.36)");
      ao.addColorStop(1, "rgba(8,9,16,0)");
      ctx.fillStyle = ao;
      ctx.fillRect(0, bandTop + 2, width, 14);
      for (let x = 6; x < width; x += 17) {
        const gy = 215 + Math.round(seeded(x + 7) * 3);
        rect(x, gy, 1, 4, C.grassDark); rect(x + 2, gy - 1, 1, 5, C.grassDark); rect(x + 4, gy + 1, 1, 3, C.grassDark);
        if (seeded(x + 11) > 0.86) { rect(x + 1, gy - 3, 3, 3, seeded(x + 13) > 0.5 ? "#f3e27a" : "#f2a0b8"); rect(x + 2, gy - 2, 1, 1, "#fff6d0"); }
      }
      // 树 / 路灯站在中走道（画在街道带之后）
      [16, 72, 214, 236, 452, 472, 632, 648, 690, 768, 968, 1466].forEach((x, i) => paintTree(x, TOWN_GROUND, i % 2));
      [1078, 1172, 1268, 1362, 3290].forEach((x, i) => paintTree(x, TOWN_GROUND, i % 2, true));
      paintLamp(150, TOWN_GROUND); paintLamp(468, TOWN_GROUND); paintLamp(640, TOWN_GROUND); paintLamp(780, TOWN_GROUND);
      paintLamp(982, TOWN_GROUND); paintLamp(1458, TOWN_GROUND);
      paintLamp(1970, TOWN_GROUND); paintLamp(2160, TOWN_GROUND); paintLamp(2540, TOWN_GROUND); paintLamp(2920, TOWN_GROUND);
      paintLamp(3110, TOWN_GROUND); paintLamp(3478, TOWN_GROUND);
    });
  }

  // ---------- 城镇：动态 ----------
  // 柔边像素云：多瓣 blob + 顶部高光 + 底部阴影，按白昼/黄昏/夜晚预染色
  const CLOUD_TONES = {
    day:   { main: "#e8e8dc", shade: "#b7bfba", hi: "#fbfbf0" },
    dusk:  { main: "#e9b58c", shade: "#b07a66", hi: "#ffd9b0" },
    night: { main: "#5c698b", shade: "#3f4b6a", hi: "#8794b4" }
  };
  function cloudSprite(tone, variant) {
    return cached(`cloud-${tone}-${variant}`, 64, 22, () => {
      const th = CLOUD_TONES[tone];
      const lobes = [
        [[8, 14, 10, 6], [21, 12, 13, 7], [35, 13, 11, 6]],
        [[6, 15, 12, 5], [22, 11, 15, 8], [40, 14, 10, 5], [50, 15, 8, 4]],
        [[11, 13, 9, 6], [27, 15, 14, 6], [45, 12, 10, 7]]
      ][variant % 3];
      for (const [x, y, rx, ry] of lobes) blob(x, y + 2, rx, ry, th.shade);
      for (const [x, y, rx, ry] of lobes) blob(x, y, rx - 1, ry - 1, th.main);
      for (const [x, y, rx, ry] of lobes) ctx.fillRect(x - Math.round(rx * 0.35), y - Math.round(ry * 0.55), Math.round(rx * 0.8), 1, th.hi);
    });
  }
  function cloudTone(phase) {
    if (phase >= 0.58 && phase < 0.8) return "dusk";
    if (phase >= 0.8 || phase < 0.06) return "night";
    return "day";
  }
  function drawCloudBands(cam, phase) {
    const tone = cloudTone(phase);
    const drift = game.time;
    const layers = [
      { sp: 0.03, y: 30, sc: 0.8, a: 0.5, xs: [40, 340, 700, 980] },
      { sp: 0.055, y: 52, sc: 1.05, a: 0.68, xs: [140, 500, 840] },
      { sp: 0.09, y: 78, sc: 1.45, a: 0.82, xs: [250, 680, 1040] }
    ];
    for (let li = 0; li < layers.length; li++) {
      const L = layers[li];
      for (let i = 0; i < L.xs.length; i++) {
        const span = 1140;
        const x = ((L.xs[i] - cam * L.sp - drift * (7 + li * 5)) % span + span) % span - 100;
        ctx.save();
        ctx.globalAlpha = L.a;
        ctx.drawImage(cloudSprite(tone, i + li), Math.round(x), L.y, Math.round(64 * L.sc), Math.round(22 * L.sc));
        ctx.restore();
      }
    }
  }
  function drawSmoke(x, y, rate) {
    for (let i = 0; i < 4; i++) {
      const t = (game.time * 0.5 + i * 0.25) % 1;
      const alpha = Math.round((1 - t) * 110);
      ctx.fillStyle = `rgba(200,200,190,${alpha / 255})`;
      const size = 4 + Math.round(t * 8);
      ctx.fillRect(Math.round(x + Math.sin(t * 6 + i) * 4 - size / 2), Math.round(y - t * 36 - size / 2), size, size);
    }
  }
  function drawSpark(x, y, index) {
    const t = (game.time * 1.4 + index * 0.37) % 1;
    ctx.fillStyle = index % 2 ? C.ember2 : C.ember0;
    ctx.fillRect(Math.round(x + Math.sin(index * 2 + t * 8) * 5), Math.round(y - t * 22), 1, 1);
  }
  // 通用柔光与接地阴影
  function lightPool(x, y, radius, color, alpha) {
    if (alpha <= 0) return;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, hexToRgba(color, alpha));
    gradient.addColorStop(0.5, hexToRgba(color, alpha * 0.5));
    gradient.addColorStop(1, hexToRgba(color, 0));
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 1;
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }
  function groundShadow(x, y, radius, squash = 0.35) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, squash);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    gradient.addColorStop(0, "rgba(0,0,0,0.32)");
    gradient.addColorStop(0.6, "rgba(0,0,0,0.16)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  function drawTorch(x, y, scale = 1) {
    rect(x, y + 8 * scale, 3 * scale, 12 * scale, C.wood2);
    rect(x - 1, y + 17 * scale, 5 * scale, 2, C.iron2);
    rect(x, y + 7 * scale, 3 * scale, 2, C.iron1);
    const slow = Math.sin(game.time * 2.7 + x * 0.73) * 0.5 + 0.5;
    const fast = Math.sin(game.time * 17 + x * 1.9) * 0.5 + 0.5;
    const flicker = Math.round(fast);
    // 柔和光晕代替硬边方块
    lightPool(x + 1.5, y + 2, 40 * scale, "#ff9a48", 0.045 + slow * 0.04);
    lightPool(x + 1.5, y + 3, 17 * scale, "#ffcf86", 0.08 + fast * 0.06);
    rect(x - 2, y + 2 - flicker, 7, 8, C.ember1);
    rect(x - 1, y - flicker, 5, 7, C.ember0);
    rect(x, y + 3 - flicker, 3, 4, C.ember2);
    rect(x + 1, y + 1 - flicker, 1, 2, "#fff6d8");
    const rise = (game.time * 0.8 + x * 0.17) % 1;
    rect(x + 1 + Math.round(Math.sin(game.time * 4 + x) * 2), y - 3 - rise * 14, 1, 1, `rgba(255,190,110,${0.55 - rise * 0.5})`);
  }
  function drawPortal(x, y, isReturn) {
    const color = isReturn ? C.portalReturn : C.portalNext;
    rect(x - 6, y + 36, 50, 9, C.stone2); rect(x - 6, y + 36, 50, 2, C.stone0);
    rect(x - 6, y + 4, 8, 34, C.stone1); rect(x + 36, y + 4, 8, 34, C.stone1);
    rect(x - 6, y, 50, 6, C.stone1); rect(x - 6, y, 50, 2, C.stone0);
    ctx.fillStyle = isReturn ? "rgba(111,227,208,0.22)" : "rgba(240,199,90,0.22)";
    ctx.fillRect(x + 2, y + 6, 34, 30);
    for (let i = 0; i < 5; i++) {
      const wobble = Math.round(Math.sin(game.time * 4 + i * 1.3) * 3);
      rect(x + 4 + i * 7 + (wobble >> 1), y + 9 + Math.abs(wobble), 3, 24 - Math.abs(wobble) * 2, color);
    }
    rect(x + 14 + Math.round(Math.sin(game.time * 3) * 6), y + 14, 4, 14, isReturn ? C.glow2 : "#fff3c4");
  }
  // ---------- 城镇建设：设施绘制（缓冲像素坐标，地面 y = TOWN_GROUND） ----------
  function paintPotionShop(x, g) {
    for (let yy = g - 52; yy < g; yy += 6) rect(x + 6, yy, 68, 6, ((g - yy) / 6) % 2 ? "#4c463a" : "#3e3a32");
    rect(x + 6, g - 52, 4, 52, C.wood2); rect(x + 70, g - 52, 4, 52, C.wood2); rect(x + 37, g - 52, 3, 52, C.wood2);
    for (let i = 0; i < 6; i++) rect(x + 2 + i * 5, g - 80 + i * 5, 76 - i * 10, 5, i % 2 ? "#46524e" : "#39453f");
    rect(x + 2, g - 56, 76, 4, "#2e3734");
    rect(x + 30, g - 30, 16, 30, C.woodDark); rect(x + 32, g - 28, 12, 28, C.wood1); rect(x + 41, g - 16, 2, 2, C.brass0);
    for (const wx of [12, 54]) {
      rect(x + wx, g - 44, 14, 14, C.woodDark); rect(x + wx + 1, g - 43, 12, 12, C.glass);
      rect(x + wx + 6, g - 43, 2, 12, C.wood1); rect(x + wx + 1, g - 38, 12, 2, C.wood1);
    }
    paintSign(x + 14, g - 74, "药水铺", 52, C.wood1);
    rect(x + 56, g - 12, 20, 12, "#2f2a3a"); rect(x + 54, g - 14, 24, 4, C.iron2); rect(x + 57, g - 13, 18, 2, C.glow1);
    const bub = (game.time * 1.5) % 1;
    rect(x + 64 + Math.round(Math.sin(game.time * 4) * 3), g - 14 - Math.round(bub * 8), 2, 2, C.glow2);
    rect(x + 60, g - 20 - Math.round((game.time * 10) % 14), 2, 3, "rgba(190,240,225,0.5)");
    paintCrate(x + 2, g, 8);
  }
  function paintBakery(x, g) {
    for (let yy = g - 56; yy < g; yy += 6) rect(x + 6, yy, 68, 6, ((g - yy) / 6) % 2 ? "#6a523a" : "#584432");
    rect(x + 6, g - 56, 4, 56, C.wood2); rect(x + 70, g - 56, 4, 56, C.wood2);
    for (let i = 0; i < 6; i++) rect(x + 2 + i * 5, g - 84 + i * 5, 76 - i * 10, 5, i % 2 ? "#77352c" : "#5f2a24");
    rect(x + 2, g - 60, 76, 4, C.redDark);
    rect(x + 58, g - 88, 10, 14, C.stone1); rect(x + 56, g - 90, 14, 3, C.stoneDark);
    for (let i = 0; i < 3; i++) {
      const t = (game.time * 0.4 + i / 3) % 1;
      const s = 2 + Math.round(t * 5);
      ctx.fillStyle = `rgba(230,230,220,${Math.round((1 - t) * 90) / 255})`;
      ctx.fillRect(x + 61 + Math.round(Math.sin(t * 6 + i) * 3 - s / 2), g - 92 - Math.round(t * 28), s, s);
    }
    rect(x + 32, g - 30, 16, 30, C.woodDark); rect(x + 34, g - 28, 12, 28, C.wood1); rect(x + 43, g - 16, 2, 2, C.brass0);
    for (let i = 0; i < 8; i++) rect(x + 8 + i * 8, g - 50, 8, 7, i % 2 ? C.cloth : C.red);
    for (const wx of [12, 54]) {
      rect(x + wx, g - 38, 14, 12, C.woodDark); rect(x + wx + 1, g - 37, 12, 10, C.glassLit);
      rect(x + wx + 3, g - 33, 8, 4, "#d9913f"); rect(x + wx + 5, g - 35, 4, 2, "#f0c070");
    }
    paintSign(x + 14, g - 78, "面包房", 52, C.redDark);
    paintSack(x + 4, g);
  }
  function paintFarm(x, g) {
    rect(x + 2, g - 6, 76, 6, C.dirt2);
    for (let row = 0; row < 3; row++) { rect(x + 4, g - 18 + row * 6, 72, 4, C.dirtDark); rect(x + 4, g - 18 + row * 6, 72, 1, C.dirt2); }
    const growth = clamp(game.dayClock / 120, 0, 1);
    const ready = game.town.farm.ready > 0;
    for (let i = 0; i < 12; i++) {
      const px = x + 8 + i * 6;
      const h = 2 + Math.round(growth * 6);
      rect(px, g - 18 - h, 1, h, ready ? C.thatch0 : C.grass1);
      if (ready) rect(px - 1, g - 20 - h, 3, 2, C.brass0);
    }
    rect(x + 38, g - 40, 2, 34, C.wood2); rect(x + 30, g - 32, 18, 2, C.wood2);
    rect(x + 35, g - 46, 8, 7, C.thatch0); rect(x + 33, g - 48, 12, 3, C.wood1);
    rect(x + 37, g - 44, 1, 1, C.ink); rect(x + 40, g - 44, 1, 1, C.ink);
    rect(x, g - 10, 80, 2, C.plank); rect(x + 2, g - 14, 2, 14, C.wood2); rect(x + 76, g - 14, 2, 14, C.wood2); rect(x + 39, g - 12, 2, 12, C.wood2);
    paintSign(x + 16, g - 58, "农田", 36, C.wood1);
  }
  function paintGarden(x, g) {
    rect(x + 2, g - 4, 76, 4, C.grass1);
    for (let i = 0; i < 5; i++) blob(x + 10 + i * 15, g - 6 - (i % 2) * 2, 7, 5, i % 2 ? C.grass2 : C.forestFar);
    const colors = ["#b5a55e", "#a56a72", "#7a6f9e", "#c9bd92", "#b56a4e"];
    for (let i = 0; i < 9; i++) {
      const fx = x + 8 + i * 8;
      const fy = g - 12 - (i % 3) * 2;
      rect(fx, fy, 1, 6, C.grassDark);
      rect(fx - 1, fy - 4, 3, 3, colors[i % 5]);
      rect(fx, fy - 3, 1, 1, "#fff6d0");
    }
    rect(x + 30, g - 10, 20, 3, C.wood1); rect(x + 32, g - 7, 2, 7, C.wood2); rect(x + 46, g - 7, 2, 7, C.wood2);
    paintLamp(x + 70, g);
  }
  function paintStall(x, g) {
    rect(x + 8, g - 40, 3, 40, C.wood2); rect(x + 69, g - 40, 3, 40, C.wood2);
    for (let i = 0; i < 8; i++) rect(x + 2 + i * 10, g - 50, 10, 11, i % 2 ? C.cloth : C.red);
    rect(x, g - 53, 80, 3, C.wood1);
    rect(x + 10, g - 22, 60, 5, C.plank); rect(x + 12, g - 17, 3, 17, C.wood2); rect(x + 65, g - 17, 3, 17, C.wood2);
    const goods = [C.brass0, "#8fd9a8", "#c8a2ff", "#ff9f6b", C.glass];
    for (let i = 0; i < 5; i++) {
      rect(x + 14 + i * 11, g - 28, 7, 6, goods[i]);
      rect(x + 15 + i * 11, g - 27, 2, 2, "rgba(255,255,255,0.6)");
    }
    paintCrate(x + 60, g, 10); paintSack(x + 2, g);
  }
  function paintWarehouse(x, g) {
    for (let yy = g - 48; yy < g; yy += 8) for (let xx = x + 6; xx < x + 74; xx += 16) rect(xx, yy, 16, 8, ((xx + yy) / 8) % 2 ? C.plank : C.plankShade);
    rect(x + 6, g - 48, 68, 2, C.wood0); rect(x + 6, g - 48, 2, 48, C.wood2); rect(x + 72, g - 48, 2, 48, C.wood2);
    rect(x + 30, g - 30, 20, 30, C.woodDark); rect(x + 32, g - 28, 16, 28, C.wood1);
    rect(x + 32, g - 20, 16, 2, C.plankShade); rect(x + 32, g - 10, 16, 2, C.plankShade);
    paintSign(x + 22, g - 62, "仓库", 36, C.wood2);
    paintCrate(x + 58, g, 12); paintCrate(x + 60, g - 12, 8); paintBarrel(x + 4, g);
  }
  function paintFountain(x, g) {
    rect(x + 10, g - 18, 60, 18, C.stone1); rect(x + 8, g - 20, 64, 3, C.stone0); rect(x + 10, g - 18, 60, 1, C.stoneDark);
    rect(x + 14, g - 17, 52, 5, C.glass); rect(x + 16, g - 16, 48, 2, "#7f9aa4");
    for (let i = 0; i < 6; i++) rect(x + 18 + i * 8, g - 16 + (Math.sin(game.time * 3 + i) > 0 ? 0 : 1), 4, 1, "#ffffffaa");
    rect(x + 37, g - 42, 6, 24, C.stone1); rect(x + 34, g - 44, 12, 3, C.stone0);
    const jet = (game.time * 2) % 1;
    rect(x + 39, g - 50 + Math.round(jet * 4), 2, 6 - Math.round(jet * 3), "#8fa9b2");
    rect(x + 34 - Math.round(jet * 4), g - 40 + Math.round(jet * 12), 1, 2, "#8fa9b2");
    rect(x + 46 + Math.round(jet * 4), g - 40 + Math.round(jet * 12), 1, 2, "#8fa9b2");
    rect(x + 2, g - 4, 76, 4, C.grass1);
    for (let i = 0; i < 5; i++) { rect(x + 8 + i * 16, g - 7, 2, 3, C.grassDark); rect(x + 7 + i * 16, g - 9, 4, 3, i % 2 ? "#f2a0b8" : C.brass0); }
  }
  function paintGuild(x, g) {
    for (let yy = g - 64; yy < g; yy += 8) {
      for (let xx = x + 6 + ((((g - yy) / 8) % 2) ? -8 : 0); xx < x + 74; xx += 16) {
        rect(xx, yy, 16, 8, C.stone1); rect(xx, yy, 16, 1, C.stone0); rect(xx, yy + 7, 16, 1, C.stoneDark);
      }
    }
    rect(x + 2, g - 70, 76, 7, C.stoneDark);
    for (let i = 0; i < 3; i++) rect(x + 2 + i * 4, g - 70 - i * 5, 76 - i * 8, 5, i % 2 ? C.stone2 : C.stoneDark);
    rect(x + 30, g - 36, 20, 36, C.cave0); rect(x + 28, g - 38, 24, 2, C.stone0);
    rect(x + 35, g - 60, 10, 9, C.brass0); rect(x + 37, g - 51, 6, 3, C.brass1); rect(x + 39, g - 48, 2, 2, C.brass1);
    rect(x + 39, g - 58, 2, 7, C.red); rect(x + 36, g - 56, 8, 2, C.red);
    for (const side of [8, 62]) for (let i = 0; i < 5; i++) rect(x + side + i * 2, g - 62 + Math.round(Math.sin(game.time * 4 + i) * 1), 2, 14 - i * 2, i % 2 ? C.red : C.redDark);
    rect(x + 8, g - 66, 2, 8, C.woodDark); rect(x + 70, g - 66, 2, 8, C.woodDark);
    paintSign(x + 18, g - 92, "公会", 36, C.wood2);
    drawTorch(x + 22, g - 48); drawTorch(x + 56, g - 48);
    rect(x + 76, g - 28, 4, 28, C.wood2); rect(x + 68, g - 30, 20, 14, C.parchment);
    rect(x + 67, g - 31, 22, 2, C.woodDark);
    for (let i = 0; i < 3; i++) rect(x + 70, g - 27 + i * 3, 14, 1, C.parchmentDark);
  }
  function paintLibrary(x, g) {
    rect(x + 8, g - 76, 64, 76, "#454f66"); rect(x + 8, g - 76, 64, 2, "#4e586e");
    rect(x + 8, g - 76, 3, 76, "#333c50"); rect(x + 69, g - 76, 3, 76, "#333c50");
    rect(x + 4, g - 80, 72, 5, "#31394a"); rect(x + 12, g - 86, 56, 6, "#252c3a");
    for (const wx of [14, 52]) {
      rect(x + wx, g - 66, 14, 20, "#3a4359"); blob(x + wx + 7, g - 66, 7, 4, "#3a4359");
      rect(x + wx + 2, g - 64, 10, 16, C.glassLit);
      rect(x + wx + 6, g - 64, 2, 16, "#3a4359"); rect(x + wx + 2, g - 57, 10, 2, "#3a4359");
    }
    rect(x + 32, g - 36, 16, 36, "#3a2b2a"); blob(x + 40, g - 36, 8, 5, "#3a2b2a");
    rect(x + 46, g - 20, 2, 2, C.brass0);
    rect(x + 26, g - 80, 28, 6, C.parchment); rect(x + 28, g - 79, 11, 4, C.red); rect(x + 41, g - 79, 11, 4, "#3f6fb0");
    rect(x + 39, g - 80, 2, 6, C.woodDark);
    rect(x + 28, g - 2, 24, 2, C.stone1);
    paintSign(x + 18, g - 104, "图书馆", 48, "#3a4359");
  }
  function paintTraining(x, g) {
    rect(x + 2, g - 3, 76, 3, C.dirt1);
    rect(x, g - 16, 80, 2, C.wood1); rect(x + 2, g - 20, 2, 20, C.wood2); rect(x + 76, g - 20, 2, 20, C.wood2); rect(x + 39, g - 18, 2, 18, C.wood2);
    rect(x + 18, g - 44, 3, 44, C.wood2); rect(x + 10, g - 36, 20, 2, C.wood1);
    rect(x + 14, g - 50, 11, 9, C.thatch0); rect(x + 15, g - 46, 9, 2, C.red);
    rect(x + 17, g - 48, 1, 1, C.ink); rect(x + 21, g - 48, 1, 1, C.ink);
    rect(x + 62, g - 56, 2, 56, C.wood2);
    for (let i = 0; i < 7; i++) rect(x + 64 + i * 2, g - 55 + Math.round(Math.sin(game.time * 5 + i) * 1), 2, 9 - i, C.red);
    rect(x + 36, g - 18, 22, 2, C.wood1); rect(x + 37, g - 16, 2, 16, C.wood2); rect(x + 55, g - 16, 2, 16, C.wood2);
    rect(x + 40, g - 30, 1, 12, C.iron1); rect(x + 45, g - 33, 1, 15, C.iron1); rect(x + 50, g - 29, 1, 11, C.iron1);
    paintSign(x + 14, g - 64, "训练场", 52, C.wood1);
  }
  function paintSpring(x, g) {
    rect(x + 4, g - 14, 72, 14, C.rock1);
    for (let i = 0; i < 8; i++) rect(x + 5 + i * 9, g - 18 + (i % 2) * 2, 9, 6, i % 2 ? C.rock0 : C.rock2);
    rect(x + 12, g - 12, 56, 7, C.glass); rect(x + 14, g - 11, 52, 3, "#5f8a94");
    for (let i = 0; i < 6; i++) rect(x + 16 + i * 9, g - 10 + (Math.sin(game.time * 2.5 + i) > 0 ? 0 : 1), 4, 1, "#e0fbff");
    for (let i = 0; i < 4; i++) {
      const t = (game.time * 0.35 + i * 0.25) % 1;
      const s = 3 + Math.round(t * 6);
      ctx.fillStyle = `rgba(240,244,248,${Math.round((1 - t) * 120) / 255})`;
      ctx.fillRect(x + 16 + i * 16 + Math.round(Math.sin(game.time + i) * 3 - s / 2), g - 18 - Math.round(t * 34), s, s);
    }
    rect(x, g - 22, 2, 22, C.wood2); rect(x + 78, g - 22, 2, 22, C.wood2); rect(x, g - 22, 80, 2, C.wood1);
    paintLamp(x + 72, g);
    paintSign(x + 24, g - 52, "温泉", 36, "#3f5a6a");
  }
  function paintEmptyLot(site, active) {
    const x = snap(site.x), g = TOWN_GROUND, w = snap(site.w);
    rect(x + 4, g - 2, w - 8, 2, C.dirt2);
    rect(x + 6, g - 12, 2, 12, C.wood2); rect(x + w - 8, g - 12, 2, 12, C.wood2); rect(x + 6, g - 12, w - 12, 1, C.wood1);
    rect(x + w / 2 - 1, g - 24, 2, 20, C.wood2);
    rect(x + w / 2 - 14, g - 36, 28, 14, C.parchment);
    box(x + w / 2 - 14, g - 36, 28, 14, C.woodDark);
    text("空地", x + w / 2, g - 33, C.ink, 12, "center");
    if (active) {
      box(x - 2, g - 50, w + 4, 50, Math.sin(game.time * 6) > 0 ? C.brass0 : C.brass1);
      if (game.mode === "town") {
        townHotspots.push({ x: site.x - Math.round(game.cameraX), y: 300, w: site.w, h: 150, action: () => placeBuilding(site.id, game.town.placing) });
      }
    }
  }
  function paintConstruction(site, state) {
    const x = snap(site.x), g = TOWN_GROUND, w = snap(site.w);
    const progress = 1 - clamp(state.timer / BUILDINGS[state.type].time, 0, 1);
    const h = 20 + Math.round(progress * 40);
    rect(x + 4, g - h, 3, h, C.plank); rect(x + w - 7, g - h, 3, h, C.plank);
    rect(x + 4, g - h, w - 8, 2, C.plank); rect(x + 4, g - Math.round(h / 2), w - 8, 2, C.plank);
    for (let xx = x + 8; xx < x + w - 8; xx += 10) rect(xx, g - h + 2, 1, h - 2, C.plankShade);
    rect(x + w / 2 - 30, g - h - 16, 60, 14, C.parchment);
    box(x + w / 2 - 30, g - h - 16, 60, 14, C.woodDark);
    text(`${BUILDINGS[state.type].name} ${Math.ceil(state.timer)}s`, x + w / 2, g - h - 13, C.ink, 12, "center");
    if (Math.random() < 0.2) {
      game.particles.push({ x: site.x + rand(10, site.w - 10), y: 450 - h * 2 + rand(0, 12), vx: rand(-20, 20), vy: rand(-40, -10), life: 0.5, maxLife: 0.5, color: "#e3d3a8", size: 2 });
    }
  }
  function paintStarTower(x, g) {
    rect(x + 28, g - 84, 24, 84, "#3a4370"); rect(x + 28, g - 84, 24, 2, "#5a64a0");
    rect(x + 30, g - 84, 3, 84, "#2c3358"); rect(x + 47, g - 84, 3, 84, "#2c3358");
    for (let i = 0; i < 4; i++) {
      rect(x + 33, g - 70 - i * 16, 14, 8, "#1a1f3a");
      rect(x + 34 + (i % 2) * 6, g - 68 - i * 16, 4, 4, C.glow0);
    }
    rect(x + 22, g - 92, 36, 8, "#4a5590"); rect(x + 24, g - 98, 32, 6, "#3a4370");
    const tw = Math.sin(game.time * 3) > 0;
    rect(x + 38, g - 112, 2, 10, tw ? C.glow2 : C.glow1); rect(x + 35, g - 108, 8, 2, tw ? C.glow2 : C.glow1);
    rect(x + 39, g - 106, 1, 1, "#ffffff");
    for (let i = 0; i < 3; i++) {
      const t = (game.time * 0.5 + i / 3) % 1;
      ctx.fillStyle = `rgba(160,220,255,${Math.round((1 - t) * 100) / 255})`;
      ctx.fillRect(x + 36 + Math.round(Math.sin(game.time * 2 + i * 2) * 8), g - 116 - Math.round(t * 14), 2, 2);
    }
    rect(x + 20, g - 2, 40, 2, C.stone1);
    paintSign(x + 18, g - 124, "星之塔", 48, "#2c3358");
  }
  function paintGoldenHall(x, g) {
    for (let yy = g - 60; yy < g; yy += 6) rect(x + 6, yy, 68, 6, ((g - yy) / 6) % 2 ? C.plank : C.plankShade);
    rect(x + 6, g - 60, 4, 60, C.wood2); rect(x + 70, g - 60, 4, 60, C.wood2);
    rect(x + 2, g - 66, 76, 6, C.brass1); rect(x + 2, g - 68, 76, 2, C.brass0);
    rect(x + 30, g - 34, 20, 34, C.woodDark); rect(x + 32, g - 32, 16, 32, C.wood1); rect(x + 39, g - 20, 2, 2, C.brass0);
    for (const cx of [12, 26, 46, 60]) {
      rect(x + cx, g - 52, 6, 44, C.stone0); rect(x + cx, g - 52, 2, 44, C.stone1);
      rect(x + cx - 2, g - 54, 10, 3, C.stone0);
    }
    for (let i = 0; i < 8; i++) rect(x + 8 + i * 8, g - 48, 8, 6, i % 2 ? C.red : C.cloth);
    rect(x + 39, g - 74, 2, 8, C.woodDark); rect(x + 33, g - 78, 14, 8, C.brass0); rect(x + 36, g - 76, 8, 4, C.brass2);
    paintSign(x + 14, g - 92, "黄金商馆", 60, C.wood2);
    drawTorch(x + 16, g - 44); drawTorch(x + 62, g - 44);
  }
  function paintStudio(x, g) {
    const w = 72;
    rect(x + 4, g - 52, w, 52, "#4a463c");
    rect(x + 4, g - 52, w, 2, "#5a564a");
    rect(x + 4, g - 3, w, 3, C.woodDark);
    rect(x + 4, g - 52, 2, 52, C.wood2); rect(x + w + 2, g - 52, 2, 52, C.wood2);
    for (let yy = g - 62; yy < g - 52; yy += 5) {
      rect(x + 2, yy, w + 4, 5, (Math.round(yy / 5) % 2) ? "#33303e" : "#2a2735");
      rect(x + 2, yy + 4, w + 4, 1, "#1f1d28");
    }
    rect(x + 30, g - 22, 14, 22, C.wood1);
    rect(x + 31, g - 21, 12, 20, C.plank);
    rect(x + 41, g - 12, 2, 2, C.brass0);
    const night = isNight();
    for (const wx of [x + 10, x + 48]) {
      rect(wx, g - 44, 18, 13, C.woodDark);
      rect(wx + 1, g - 43, 16, 11, night ? "#cfe8ff" : C.glass);
      if (night) {
        rect(wx + 3, g - 41, 10, 1, "#7fd0ff");
        rect(wx + 3, g - 38, 12, 1, "#7fd0ff");
        const cursor = Math.floor(game.time * 2) % 2;
        rect(wx + 12 + cursor * 2, g - 41, 2, 2, "#eaffff");
      } else {
        rect(wx + 2, g - 42, 2, 8, "#e8f6ff");
      }
    }
    rect(x + 34, g - 70, 2, 8, C.iron2);
    rect(x + 31, g - 72, 8, 3, C.iron1);
    if (Math.sin(game.time * 4) > 0) rect(x + 33, g - 75, 4, 3, C.eyeRed);
    paintSign(x + 8, g - 78, "游戏公司", 56, "#5e3c78");
    const bx = x + 58, by = g - 27;
    rect(bx, by + 19, 10, 1, "rgba(0,0,0,0.22)");
    rect(bx + 2, by + 4, 7, 14, "#3a4468");
    rect(bx + 2, by + 4, 7, 2, "#2e3856");
    rect(bx + 3, by, 5, 5, C.skin);
    rect(bx + 3, by - 1, 5, 2, "#2e2438");
    rect(bx + 3, by + 1, 5, 2, "#dfe9f2");
    rect(bx + 4, by + 2, 1, 1, "#1a2028"); rect(bx + 6, by + 2, 1, 1, "#1a2028");
    rect(bx + 3, by + 18, 2, 6, C.woodDark); rect(bx + 6, by + 18, 2, 6, C.woodDark);
  }
  const FACILITY_PAINTERS = {
    potion: paintPotionShop, bakery: paintBakery, farm: paintFarm, garden: paintGarden, stall: paintStall,
    warehouse: paintWarehouse, fountain: paintFountain, guild: paintGuild, library: paintLibrary,
    training: paintTraining, spring: paintSpring, starTower: paintStarTower, goldenHall: paintGoldenHall,
    studio: paintStudio
  };
  function paintFacility(site, type) {
    (FACILITY_PAINTERS[type] || paintGarden)(snap(site.x), TOWN_GROUND);
  }
  // ---------- 建筑外观收尾层：立体感 / 台阶 / 夜间门灯（对所有建成设施生效） ----------
  const BUILDING_BODY_H = { potion: 52, bakery: 56, stall: 40, warehouse: 48, guild: 64, library: 76, studio: 52, goldenHall: 60, starTower: 84 };
  function drawSiteFinish(site, type) {
    const x = snap(site.x), g = TOWN_GROUND, w = snap(site.w);
    const h = BUILDING_BODY_H[type] || 0;
    if (h > 0) {
      const top = g - h;
      rect(x + w - 9, top, 6, h, "rgba(30,20,12,0.16)");       // 右缘立体阴影
      rect(x + w - 10, top, 1, h, "rgba(255,244,214,0.10)");   // 明暗交界
      rect(x + 3, top, w - 10, 2, "rgba(255,244,214,0.14)");   // 檐口高光
      rect(x + 3, top + 2, w - 10, 3, "rgba(30,20,12,0.13)");  // 檐下投影
      // 夜间门灯（白天不点亮）
      if (isNight()) {
        const lx = x + w / 2 + 16;
        rect(lx, g - 24, 1, 6, C.woodDark);
        rect(lx - 3, g - 18, 7, 8, "#40291a");
        rect(lx - 2, g - 17, 5, 6, C.glassLit);
        lightPool(lx, g - 13, 42, "#ffd98a", 0.12);
      }
    }
    // 门口台阶
    rect(x + w / 2 - 17, g, 34, 2, C.stone0);
    rect(x + w / 2 - 13, g + 2, 26, 1, "rgba(30,20,12,0.30)");
    // 接地阴影
    rect(x + 2, g - 1, w - 6, 1, "rgba(20,14,10,0.18)");
  }
  // ---------- 楼层剖面（开罗式透明楼层）：上层墙体半透明，天空透过来，能直接看到楼里的小人 ----------
  function drawUpperFloors(site, state) {
    const def = floorDef(state.type);
    if (!def) return;
    if (state.floorState === "building") drawFloorConstruction(site, state, def);
    const floors = state.floors || 1;
    // 加盖层严格对齐首层建筑的正立面（bodyX / bodyW），不再用整块地基宽度
    const x = snap(site.x) + (def.bodyX || 3);
    const w = def.bodyW || (snap(site.w) - 6);
    for (let i = 1; i < floors; i++) {
      drawFloorRoom(x, w, TOWN_GROUND - def.top - (i - 1) * FLOOR_HEIGHT, i + 1, site, state, def, i === floors - 1);
    }
  }
  function drawFloorRoom(rx, rw, bottom, floorNo, site, state, def, isTop = false) {
    const top = bottom - FLOOR_HEIGHT;
    const style = def.style || "plank";
    const wall = def.wall || def.tint;
    const trim = def.trim || shade(def.tint, 0.6);
    // 剖面背墙：半透明，天空透进来，能直接看到楼里的小人
    ctx.fillStyle = hexToRgba(wall, 0.62);
    ctx.fillRect(rx, top, rw, FLOOR_HEIGHT);
    // 墙体材质沿用首层的做法：木墙压纹 / 石墙错缝 / 板墙横缝
    if (style === "stone") {
      for (let row = 0, y = top + 8; y < bottom - 8; y += 9, row++) {
        const off = row % 2 ? 7 : 0;
        for (let x = rx - off; x < rx + rw; x += 15) {
          rect(x + 1, y, 13, 7, hexToRgba(shade(wall, 1.14), 0.55));
          rect(x + 1, y + 7, 14, 1, "rgba(24,20,16,0.24)");
        }
      }
    } else if (style === "panel") {
      for (let y = top + 9; y < bottom - 8; y += 11) {
        rect(rx + 1, y, rw - 2, 1, "rgba(18,16,24,0.28)");
        rect(rx + 1, y + 1, rw - 2, 1, "rgba(255,255,255,0.05)");
      }
      for (let x = rx + 12; x < rx + rw - 6; x += 24) rect(x, top + 9, 1, bottom - top - 17, "rgba(10,10,16,0.16)");
    } else {
      for (let x = rx + 4; x < rx + rw - 2; x += 8) rect(x, top + 10, 1, bottom - top - 18, "rgba(24,16,10,0.16)");
      for (let y = top + 16; y < bottom - 8; y += 13) rect(rx + 1, y, rw - 2, 1, "rgba(255,244,214,0.05)");
    }
    // 室内纵深：顶部压暗、地面反暖，让透明剖面也有空间感
    const depth = ctx.createLinearGradient(0, top, 0, bottom);
    depth.addColorStop(0, "rgba(8,12,18,0.34)");
    depth.addColorStop(0.5, "rgba(8,12,18,0.05)");
    depth.addColorStop(1, "rgba(255,236,200,0.08)");
    ctx.fillStyle = depth; ctx.fillRect(rx, top, rw, FLOOR_HEIGHT);
    // 侧面明暗：右缘略暗、左缘提亮，剖面盒才有厚度
    rect(rx + rw - 8, top + 3, 8, FLOOR_HEIGHT - 9, "rgba(0,0,0,0.10)");
    rect(rx + 3, top + 3, 1, FLOOR_HEIGHT - 9, "rgba(255,244,214,0.05)");
    // 楼层顶板 + 本层地面（和首层同材质）
    rect(rx, top, rw, 3, shade(trim, 1.12));
    rect(rx, top + 3, rw, 1, "rgba(24,16,10,0.30)");
    rect(rx, bottom - 6, rw, 6, style === "stone" ? C.stone1 : C.plank);
    rect(rx, bottom - 6, rw, 1, style === "stone" ? C.stone0 : "#f2e6c8");
    rect(rx, bottom - 1, rw, 1, "rgba(22,16,10,0.35)");
    rect(rx, bottom - 8, rw, 2, "rgba(20,14,10,0.16)");
    // 两侧立柱
    rect(rx, top, 3, FLOOR_HEIGHT, style === "stone" ? C.stone2 : C.wood2);
    rect(rx + rw - 3, top, 3, FLOOR_HEIGHT, style === "stone" ? C.stone2 : C.wood2);
    rect(rx, top, 1, FLOOR_HEIGHT, "rgba(255,244,214,0.16)");
    rect(rx + rw - 3, top, 1, FLOOR_HEIGHT, "rgba(0,0,0,0.20)");
    // 最低一层向下压一条挑檐，与首层屋顶搭接，消除悬空缝隙
    if (floorNo === 2) {
      rect(rx - 2, bottom, rw + 4, 4, trim);
      rect(rx - 2, bottom, rw + 4, 1, shade(trim, 1.35));
      rect(rx - 2, bottom + 3, rw + 4, 1, "rgba(18,12,8,0.30)");
    }
    // 楼层接缝投影，让叠层有厚度
    rect(rx, bottom, rw, 2, "rgba(10,7,4,0.13)");
    // 窗户先画在墙上，家具随后压在前景
    drawFloorWindow(def, rx, rw, top, bottom);
    drawFloorProps(state.type, rx, top, rw, bottom, floorNo);
    // 楼层牌：和外观门牌同一套木框 + 黄铜描边
    rect(rx + 5, top + 4, 16, 11, "rgba(30,22,14,0.78)");
    box(rx + 5, top + 4, 16, 11, trim);
    text(`${floorNo}F`, rx + 13, top + 5, "#ffe9b8", 10, "center");
    // 楼上的居民小人（开罗式）：在屋里走来走去
    const residents = game.town.residents;
    if (residents.length) {
      const res = residents[(floorNo * 7 + Math.floor(site.x / 97)) % residents.length];
      const span = Math.max(8, rw - 34);
      const t = (game.time * 9 + floorNo * 41 + site.x * 0.13) % (span * 2);
      const mx = rx + 16 + (t < span ? t : span * 2 - t);
      const dir = t < span ? 1 : -1;
      const step = Math.floor(game.time * 6 + floorNo) % 2;
      rect(mx + (dir > 0 ? 1 : 0), top + 22, 5, 4, res.hair);
      rect(mx + 1, top + 25, 3, 3, C.skin);
      rect(mx, top + 28, 5, 6, res.color);
      rect(mx + (step ? 0 : 1), top + 34, 2, 4, C.woodDark);
      rect(mx + 3 + (step ? 1 : 0), top + 34, 2, 4, C.woodDark);
    }
    if (isTop) {
      // 顶层檐口 + 主题屋顶细节：和首层屋顶用同一套压边
      const roof = def.roof || shade(trim, 0.9);
      rect(rx - 3, top - 4, rw + 6, 4, roof);
      rect(rx - 3, top - 4, rw + 6, 1, shade(roof, 1.3));
      rect(rx - 2, top - 1, rw + 4, 1, "rgba(0,0,0,0.20)");
      rect(rx + 4, top - 6, rw - 8, 2, shade(roof, 1.15));
      drawFloorRoofDetail(state.type, rx, rw, top, roof, trim, site);
    }
  }
  // 加盖层窗户：按建筑类型悬挂百叶 / 雨棚 / 花箱 / 霓虹条，夜里透出灯光
  function drawFloorWindow(def, rx, rw, top, bottom) {
    const night = isNight();
    const trim = def.trim || shade(def.tint, 0.6);
    const deco = def.winDeco;
    for (const wx of [rx + Math.round(rw * 0.32), rx + Math.round(rw * 0.64)]) {
      if (deco === "arch") {
        rect(wx - 2, top + 6, 17, 1, trim);
        rect(wx - 1, top + 7, 15, 1, trim);
      }
      if (deco === "shutter") {
        rect(wx - 6, top + 9, 4, 13, shade(trim, 0.8));
        rect(wx + 15, top + 9, 4, 13, shade(trim, 0.8));
        for (let sy = top + 11; sy < top + 21; sy += 3) {
          rect(wx - 6, sy, 4, 1, "rgba(0,0,0,0.22)");
          rect(wx + 15, sy, 4, 1, "rgba(0,0,0,0.22)");
        }
      }
      if (deco === "awning") {
        for (let i = 0; i < 6; i++) rect(wx - 4 + i * 4, top + 4, 4, 4, i % 2 ? "#f0e0c0" : "#a83a32");
        for (let i = 0; i < 6; i++) rect(wx - 4 + i * 4, top + 8, 3, 2, i % 2 ? "#f0e0c0" : "#a83a32");
        rect(wx - 4, top + 4, 24, 1, "rgba(255,255,255,0.12)");
      }
      // 窗框 + 玻璃
      rect(wx - 2, top + 8, 17, 15, trim);
      rect(wx, top + 10, 13, 11, night ? C.glassLit : C.glass);
      rect(wx + 6, top + 10, 1, 11, shade(trim, 1.12));
      rect(wx, top + 15, 13, 1, shade(trim, 1.12));
      if (!night) rect(wx + 1, top + 11, 4, 4, "rgba(255,255,255,0.30)");
      else lightPool(wx + 6, top + 16, 22, "#ffd98a", 0.06);
      if (deco === "planter") {
        rect(wx - 3, top + 23, 19, 4, "#5e3c22");
        rect(wx - 2, top + 24, 17, 1, "#7a4e2c");
        const sway = Math.round(Math.sin(game.time * 1.5 + wx) * 1);
        blob(wx, top + 21 + sway, 3, 3, "#6f9a4a");
        blob(wx + 5, top + 20 - sway, 3, 3, "#8fb45a");
        blob(wx + 10, top + 21 + sway, 3, 3, "#557a3c");
        rect(wx + 2, top + 18, 2, 2, "#e86a8a");
        rect(wx + 9, top + 18, 2, 2, "#f0c75a");
      }
      if (deco === "neon") {
        const blink = 0.5 + Math.abs(Math.sin(game.time * 2.6 + wx)) * 0.5;
        ctx.globalAlpha = blink;
        rect(wx - 1, top + 24, 15, 2, "#6fd0ff");
        ctx.globalAlpha = 1;
        if (night) lightPool(wx + 6, top + 25, 18, "#6fd0ff", 0.14);
      }
    }
  }
  // 顶层屋顶的主题签名：一眼能认出是谁家加盖的
  function drawFloorRoofDetail(type, rx, rw, top, roof, trim, site) {
    const t = game.time;
    if (type === "potion") {
      // 天台花架，藤蔓垂下来
      rect(rx + 3, top - 13, rw - 6, 2, C.wood1);
      for (let i = 0; i < 4; i++) rect(rx + 7 + i * 17, top - 12, 2, 9, C.wood2);
      for (let i = 0; i < 6; i++) {
        const vx = rx + 8 + i * 11 + Math.round(Math.sin(t * 1.2 + i));
        rect(vx, top - 11, 1, 7, "#4d6b3a");
        blob(vx, top - 5, 4, 3, i % 2 ? "#6f9a4a" : "#4d6b3a");
      }
      rect(rx + 6, top - 5, 8, 5, "#8f5a3a"); blob(rx + 10, top - 8, 4, 3, "#8fb45a");
      rect(rx + rw - 14, top - 5, 8, 5, "#8f5a3a"); blob(rx + rw - 10, top - 8, 4, 3, "#6f9a4a");
    } else if (type === "bakery") {
      // 面包房：烟囱 + 挂面包牌
      rect(rx + rw - 26, top - 16, 10, 13, C.stone1);
      rect(rx + rw - 28, top - 18, 14, 3, C.stoneDark);
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.35 + i / 3) % 1;
        ctx.globalAlpha = (1 - p) * 0.4;
        ctx.fillStyle = "#e6e6dc";
        ctx.beginPath(); ctx.arc(rx + rw - 21 + Math.sin(p * 6 + i) * 4, top - 20 - p * 22, 3 + p * 4, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      rect(rx + 10, top - 15, 1, 8, C.woodDark);
      rect(rx + 5, top - 8, 14, 6, "#c98f33");
      rect(rx + 7, top - 7, 10, 2, "#f4e0a0");
      rect(rx + 5, top - 8, 14, 1, "#e6c27a");
    } else if (type === "warehouse") {
      // 仓库：吊臂 + 滑轮 + 轻微摆动的货箱
      rect(rx + rw - 36, top - 12, 38, 3, C.wood2);
      rect(rx + rw - 36, top - 15, 3, 6, C.wood1);
      rect(rx + rw - 8, top - 9, 1, 11, "#40291a");
      ctx.save(); ctx.strokeStyle = "#727c87"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(rx + rw - 7, top - 8, 3, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      const sway = Math.round(Math.sin(t * 1.4 + rx) * 2);
      rect(rx + rw - 13 + sway, top + 2, 10, 9, C.plank);
      box(rx + rw - 13 + sway, top + 2, 10, 9, C.wood2);
      rect(rx + rw - 11 + sway, top + 4, 6, 1, "rgba(255,244,214,0.25)");
    } else if (type === "guild") {
      // 公会：城垛 + 中央战旗
      for (let i = 0; i < 5; i++) {
        rect(rx + 4 + i * 15, top - 8, 8, 4, roof);
        rect(rx + 4 + i * 15, top - 8, 8, 1, shade(roof, 1.3));
      }
      const cx = rx + Math.round(rw / 2);
      rect(cx, top - 26, 1, 18, C.woodDark);
      const wave = Math.round(Math.sin(t * 3 + site.x * 0.1) * 2);
      rect(cx + 1, top - 25, 13 + wave, 8, C.red);
      rect(cx + 1, top - 25, 13 + wave, 1, "#d9534f");
      rect(cx + 5, top - 22, 5, 2, "#f0c75a");
    } else if (type === "library") {
      // 图书馆：观星小圆顶 + 望远镜
      rect(rx + 14, top - 8, 34, 4, shade(roof, 1.08));
      rect(rx + 19, top - 11, 24, 3, shade(roof, 1.16));
      rect(rx + 25, top - 13, 12, 2, shade(roof, 1.24));
      rect(rx + 29, top - 16, 4, 3, C.brass1);
      rect(rx + 31, top - 17, 2, 2, "#fff6d6");
      ctx.save(); ctx.translate(rx + 40, top - 10); ctx.rotate(-0.45);
      rect(0, -2, 16, 4, "#5a5468"); rect(15, -3, 4, 6, "#9a9ac0");
      ctx.restore();
    } else if (type === "studio") {
      // 游戏公司：天线 + 闪烁信号灯 + 霓虹招牌
      rect(rx + 13, top - 22, 1, 18, C.iron1);
      rect(rx + 9, top - 26, 10, 1, C.iron1);
      rect(rx + 12, top - 29, 3, 2, "#3a3a48");
      const blink = Math.sin(t * 4.2) > 0;
      rect(rx + 12, top - 31, 3, 2, blink ? "#ff5a5a" : "#5a2a2a");
      if (blink) lightPool(rx + 13, top - 30, 22, "#ff5a5a", 0.14);
      const neon = 0.55 + Math.abs(Math.sin(t * 2.2)) * 0.45;
      rect(rx + rw - 28, top - 13, 22, 9, "#26222e");
      ctx.globalAlpha = neon;
      rect(rx + rw - 26, top - 11, 18, 5, "#6fd0ff");
      rect(rx + rw - 24, top - 9, 3, 1, "#fff6d6");
      ctx.globalAlpha = 1;
      if (blink) lightPool(rx + rw - 17, top - 10, 26, "#6fd0ff", 0.12);
    }
  }
  function drawFloorProps(type, rx, top, rw, bottom, floorNo = 2) {
    const mid = rx + Math.round(rw / 2);
    const night = isNight();
    // 每层中央吊灯：随时间轻晃，夜里亮
    const lampX = mid + Math.round(Math.sin(game.time * 0.9 + rx * 0.1) * 3);
    rect(lampX, top + 1, 1, 7, C.woodDark);
    rect(lampX - 4, top + 8, 9, 6, "#40291a");
    rect(lampX - 3, top + 9, 7, 4, night ? "#ffe9a8" : "#e8c775");
    if (night) lightPool(lampX, top + 12, 30, "#ffd98a", 0.10);
    // 底部墙裙线
    rect(rx, bottom - 8, rw, 1, shade("#8a5a36", 0.7));
    switch (type) {
      case "potion":
        if (floorNo === 2) {
          // 草药实验室：实验台 + 药瓶架 + 晾草杆
          rect(rx + 6, bottom - 18, 26, 12, C.wood1); rect(rx + 6, bottom - 18, 26, 2, "#f2e6c8");
          rect(rx + 7, bottom - 24, 7, 6, "#79c66b"); rect(rx + 15, bottom - 26, 7, 8, "#8fd0ec"); rect(rx + 23, bottom - 23, 6, 6, "#d69aff");
          rect(mid + 2, top + 10, 2, 12, C.wood2); rect(mid - 4, top + 10, 13, 2, C.wood2);
          const bub = (game.time * 2) % 1;
          rect(rx + 9, bottom - 28 - Math.round(bub * 6), 2, 2, "rgba(159,216,160,0.8)");
        } else {
          // 炼金天台：坩埚阵 + 星图台
          for (let i = 0; i < 3; i++) rect(rx + 8 + i * 10, bottom - 14, 8, 8, ["#79c66b", "#d69aff", "#8fd0ec"][i]);
          rect(mid + 4, bottom - 16, 12, 10, "#5c656e"); rect(mid + 6, bottom - 20, 8, 4, "#9fe8c8");
          rect(rx + rw - 16, top + 10, 12, 9, "#2e3450"); rect(rx + rw - 14, top + 12, 3, 2, "#ffe9a8"); rect(rx + rw - 10, top + 14, 2, 2, "#dfe8ff");
        }
        break;
      case "bakery":
        // 烘焙工坊：揉面台 + 磨粉袋 + 吊篮
        rect(rx + 6, bottom - 16, 28, 10, C.wood1); rect(rx + 7, bottom - 20, 12, 4, "#f0e0c0");
        rect(rx + 36, bottom - 18, 12, 12, "#e0d6b8"); rect(rx + 36, bottom - 18, 12, 2, "#f4ecd7");
        rect(mid + 6, top + 10, 1, 7, "#3a2a1e"); rect(mid + 2, top + 17, 9, 5, "#c9a36e");
        rect(rx + rw - 14, bottom - 12, 10, 6, "#d9a441");
        break;
      case "warehouse":
        if (floorNo === 2) {
          // 阁楼货区：木箱金字塔 + 滑轮吊钩
          for (let i = 0; i < 3; i++) rect(rx + 8 + i * 9, bottom - 10 - i * 7, 8, 7, i % 2 ? C.plank : C.plankShade);
          const hook = Math.round(Math.sin(game.time * 1.2 + rx) * 3);
          rect(mid + 6, top + 2, 1, 12, "#40291a");
          rect(mid + 3, top + 14, 7, 6, "#8f6424");
          rect(mid + 6 + hook, top + 20, 1, 10, "#727c87");
          rect(mid + 3 + hook, top + 30, 7, 8, "#727c87");
        } else {
          // 掌柜账房：算桌 + 账本 + 钱箱
          rect(rx + 6, bottom - 16, 24, 10, C.wood1); rect(rx + 6, bottom - 16, 24, 2, "#f2e6c8");
          rect(rx + 8, bottom - 22, 9, 6, "#c8453a"); rect(rx + 18, bottom - 21, 9, 5, "#6fa8dc");
          rect(mid + 8, bottom - 14, 12, 8, "#8f6424"); rect(mid + 8, bottom - 14, 12, 2, "#f0c75a");
        }
        break;
      case "guild":
        if (floorNo === 2) {
          // 作战会议室：大桌 + 地图 + 双旗
          rect(mid - 10, bottom - 16, 22, 8, C.wood1); rect(mid - 8, bottom - 20, 18, 4, "#d9cfae");
          rect(mid - 6, bottom - 19, 3, 2, "#4f7ac8"); rect(mid - 1, bottom - 19, 4, 2, "#79c66b");
          rect(rx + 8, top + 8, 2, 14, C.woodDark); rect(rx + 10, top + 8, 7, 5, C.red);
          rect(rx + rw - 12, top + 8, 2, 14, C.woodDark); rect(rx + rw - 10, top + 8, 7, 5, "#f0c75a");
        } else {
          // 英雄纪念堂：奖杯架 + 半身像
          rect(rx + 6, top + 20, 18, 2, C.wood2);
          rect(rx + 9, top + 13, 6, 7, "#f0c75a"); rect(rx + 10, top + 10, 4, 3, "#fff6d6");
          rect(mid + 2, bottom - 16, 10, 10, "#a89a7c"); rect(mid + 4, bottom - 20, 6, 5, "#a89a7c"); rect(mid + 5, bottom - 19, 1, 1, "#4a4458");
        }
        break;
      case "library":
        if (floorNo === 2) {
          // 自习室：双书桌 + 台灯
          rect(rx + 6, bottom - 14, 16, 6, C.wood1); rect(mid + 4, bottom - 14, 16, 6, C.wood1);
          rect(rx + 10, bottom - 20, 8, 5, "#f4ecd7"); rect(mid + 8, bottom - 20, 8, 5, "#d9cfae");
          rect(rx + 30, top + 12, 2, 10, C.woodDark); rect(rx + 27, top + 10, 8, 4, night ? "#ffe9a8" : "#e8c775");
        } else {
          // 观星阁：望远镜 + 星球仪
          rect(mid - 2, top + 10, 3, 16, "#4a4458");
          ctx.save(); ctx.translate(mid + 8, top + 14); ctx.rotate(-0.5);
          rect(0, -3, 18, 6, "#5a5468"); rect(17, -4, 5, 8, "#8f8fb0");
          ctx.restore();
          ctx.fillStyle = "#6fa8dc"; ctx.beginPath(); ctx.arc(rx + 12, bottom - 16, 6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#79c66b"; ctx.beginPath(); ctx.arc(rx + 10, bottom - 18, 2, 0, Math.PI * 2); ctx.fill();
        }
        break;
      case "studio":
        if (floorNo === 2) {
          // 测试间：双机台 + 缠线杆
          rect(rx + 8, bottom - 16, 13, 10, C.wood1); rect(rx + 10, bottom - 22, 9, 6, "#3a4468"); rect(rx + 11, bottom - 21, 7, 4, "#7fd0ff");
          rect(mid + 4, bottom - 16, 13, 10, C.wood1); rect(mid + 6, bottom - 22, 9, 6, "#3a4468"); rect(mid + 7, bottom - 21, 7, 4, "#cfe8ff");
          const cursor = Math.floor(game.time * 2) % 2;
          rect(rx + 12 + cursor * 2, bottom - 20, 2, 2, "#eaffff");
        } else {
          // 发布礼堂：讲台 + 横幅 + 掌机展示柜
          rect(mid - 6, bottom - 14, 14, 8, C.wood1); rect(mid - 4, bottom - 18, 10, 4, "#c9a36e");
          rect(rx + 8, top + 8, 26, 4, "#8f2c28"); rect(rx + 12, top + 9, 18, 1, "#f0c75a");
          rect(rx + rw - 20, bottom - 14, 14, 8, "#2a2c3a"); rect(rx + rw - 18, bottom - 12, 4, 4, "#d9a441");
        }
        break;
      default:
        // 通用居家层：木箱 + 盆栽
        rect(mid - 5, bottom - 12, 12, 8, C.wood1);
        rect(rx + rw - 14, bottom - 10, 8, 4, "#8a5a36"); rect(rx + rw - 12, bottom - 14, 4, 4, "#79c66b");
    }
  }
  function drawFloorConstruction(site, state, def) {
    const x = snap(site.x) + (def.bodyX || 3), w = def.bodyW || (snap(site.w) - 6);
    const stackTop = floorStackTop({ type: state.type, floors: (state.floors || 1) + 1 });
    const base = TOWN_GROUND - stackTop + FLOOR_HEIGHT;
    const total = FLOOR_BUILD_TIME[(state.floors || 1) + 1] || 10;
    const progress = 1 - clamp(state.floorTimer / total, 0, 1);
    const h = Math.max(4, Math.round(FLOOR_HEIGHT * progress));
    rect(x + 3, base - FLOOR_HEIGHT, 3, FLOOR_HEIGHT, C.plank);
    rect(x + w - 6, base - FLOOR_HEIGHT, 3, FLOOR_HEIGHT, C.plank);
    rect(x + 3, base - FLOOR_HEIGHT, w - 6, 2, C.plank);
    rect(x + 3, base - Math.round(FLOOR_HEIGHT / 2), w - 6, 2, C.plank);
    if (h > 4) {
      ctx.fillStyle = hexToRgba(def.wall || def.tint, 0.5);
      ctx.fillRect(x + 5, base - h, w - 10, h - 2);
    }
    rect(x + w / 2 - 34, base - FLOOR_HEIGHT - 14, 68, 12, C.parchment);
    box(x + w / 2 - 34, base - FLOOR_HEIGHT - 14, 68, 12, C.woodDark);
    text(`加盖 ${(state.floors || 1) + 1}F ${Math.ceil(state.floorTimer)}s`, x + w / 2, base - FLOOR_HEIGHT - 11, C.ink, 12, "center");
    if (Math.random() < 0.15) game.particles.push({ x: site.x + rand(10, site.w - 10), y: 450 - 2 * stackTop + rand(0, 12), vx: rand(-20, 20), vy: rand(-40, -10), life: 0.5, maxLife: 0.5, color: "#e3d3a8", size: 2 });
  }
  function drawComboSparks() {
    for (const combo of activeCombos()) {
      const a = siteById(combo.sites[0]);
      const b = siteById(combo.sites[1]);
      const x = Math.round((a.x + a.w + b.x) / 4);
      const y = 152 + Math.round(Math.sin(game.time * 3) * 2);
      const glow = Math.sin(game.time * 6) > 0;
      rect(x, y - 5, 1, 11, glow ? C.brass0 : C.brass1);
      rect(x - 5, y, 11, 1, glow ? C.brass0 : C.brass1);
      rect(x - 1, y - 1, 3, 3, "#fff6d6");
    }
  }
  function drawTownSites() {
    townHotspots.length = 0;
    const placing = game.town.placing;
    for (const site of SITES) {
      if (site.fixed) continue;
      const state = siteState(site.id);
      if (!state) paintEmptyLot(site, placing);
      else if (state.state === "building") paintConstruction(site, state);
      else { paintFacility(site, state.type); drawSiteFinish(site, state.type); drawUpperFloors(site, state); drawLevelBadge(site); }
    }
    drawComboSparks();
  }
  function drawLevelBadge(site) {
    const state = siteState(site.id);
    const level = state?.level || 1;
    if (level < 2) return;
    const def = floorDef(state?.type);
    const stackTop = floorStackTop(state);
    const floors = state?.floors || 1;
    const faceCenter = snap(site.x) + (def?.bodyX || 0) + Math.round((def?.bodyW || (snap(site.w) - 6)) / 2);
    const badgeW = 9 + level * 6;
    const x = faceCenter - Math.round(badgeW / 2);
    const y = !stackTop ? TOWN_GROUND - 118 : floors > 1 ? TOWN_GROUND - stackTop - 38 : TOWN_GROUND - def.top - 6;
    rect(x - 3, y - 3, badgeW, 10, "rgba(30,22,14,0.78)");
    box(x - 3, y - 3, badgeW, 10, C.brass2);
    for (let i = 0; i < level; i++) {
      const sx = x + i * 6;
      rect(sx, y, 1, 3, C.brass0); rect(sx - 1, y + 1, 3, 1, C.brass0);
      rect(sx, y - 1, 1, 1, "#fff6d6"); rect(sx - 1, y + 3, 3, 1, C.brass1);
    }
  }
  // 镇民 / 顾客与主角、NPC 使用同一套 20×30 猎人骨骼；
  // 按发色与衣色生成外观并缓存成小图，避免几十个小人每帧重画骨骼。
  const CITIZEN_LOOKS = new Map();
  function citizenLook(color, hair, kind) {
    const key = `${color}|${hair}|${kind}`;
    let look = CITIZEN_LOOKS.get(key);
    if (!look) {
      const noble = kind === "noble", adventurer = kind === "adventurer";
      look = {
        hair: noble ? "bob" : "short", outfit: noble ? "coat" : "tunic", coat: noble,
        weapon: null, sleeve: "long", pauldron: false,
        hat: adventurer ? "cap" : noble ? "tricorn" : null,
        H: hair, h: shade(hair, 0.75), T: "#3a2a24", t: shade(color, 0.8),
        A: color, a: shade(color, 0.72), B: shade(color, 0.58),
        P: "#4a4238", p: "#363026", F: "#2a2220", X: shade(color, 1.25)
      };
      CITIZEN_LOOKS.set(key, look);
    }
    return look;
  }
  const CITIZEN_SPRITES = new Map();
  function citizenSprite(look, run) {
    const mature = isMatureVisual();
    const key = `${look.H}|${look.A}|${look.outfit}|${look.hat}|${run}|${mature ? 1 : 0}`;
    let sprite = CITIZEN_SPRITES.get(key);
    if (sprite) return sprite;
    sprite = document.createElement("canvas");
    sprite.width = 20; sprite.height = 34;
    const g2 = sprite.getContext("2d");
    g2.imageSmoothingEnabled = false;
    const prev = ctx;
    ctx = g2;
    try {
      ctx.save();
      ctx.translate(0, 4);
      if (mature) { ctx.translate(0, 30); ctx.scale(0.92, 1.10); ctx.translate(0, -30); }
      drawHeroModel({ look, color: look.A }, "idle", run, 0, { portrait: true });
      ctx.restore();
    } finally {
      ctx = prev;
    }
    CITIZEN_SPRITES.set(key, sprite);
    return sprite;
  }
  function drawCitizen(look, bx, by, dir, run) {
    const sprite = citizenSprite(look, run);
    ctx.save();
    ctx.translate(dir < 0 ? bx + 20 : bx, by - 12);
    if (dir < 0) ctx.scale(-1, 1);
    ctx.drawImage(sprite, 0, 0);
    ctx.restore();
  }
  function drawResident(resident) {
    const bx = snap(resident.x);
    const by = snap(408) + 1 + depthOffset(resident);
    const isCat = resident.id % 4 === 0;
    const shadow = depthShadow(resident, 10);
    rect(Math.round(isCat ? bx + 2 : bx + 10 - shadow.w / 2), by + 20, shadow.w, 1, `rgba(0,0,0,${shadow.a})`);
    if (isCat) {
      const frame = Math.floor(resident.walk) % 2;
      const sprite = VILLAGER_TOP.cat.concat(frame ? VILLAGER_LEGS.catB : VILLAGER_LEGS.catA);
      blitVillager(sprite, bx, by, {
        H: resident.hair, h: shade(resident.hair, 0.75), S: C.skin, s: C.skinShade, E: "#2a1f1a",
        n: "#d8705a", B: C.wood2, C: resident.color, c: shade(resident.color, 0.72), W: C.cloth
      }, resident.dir < 0);
      return;
    }
    const moving = resident.wait <= 0 && Math.abs((resident.targetX ?? resident.x) - resident.x) >= 6;
    drawCitizen(citizenLook(resident.color, resident.hair, "resident"), bx, by, resident.dir, moving ? Math.floor(resident.walk) & 3 : -1);
  }
  function paintBeast(speciesId, bx, by, flip = false, scale = 1) {
    const species = BEAST_SPECIES[speciesId];
    const artId = species.art || speciesId;
    const dark = shade(species.color, 0.62);
    const light = shade(species.color, 1.25);
    const outline = "#2B2233";
    ctx.save();
    ctx.translate(bx + (flip ? 20 * scale : 0), by);
    ctx.scale(flip ? -scale : scale, scale);
    rect(2, 18, 16, 2, "rgba(0,0,0,0.28)");
    // 两遍绘制：先铺 1px 深梅色轮廓，再填色，符合《美术设定》统一描边规范
    const paint = (expand, isOutline) => {
      const px = (x, y, w, h, color) => rect(x - expand, y - expand, w + expand * 2, h + expand * 2, isOutline ? outline : color);
      if (artId === "rongjiao") {
        px(4, 7, 12, 11, species.color); px(6, 4, 9, 8, light);
        px(7, 1, 3, 5, dark); px(11, 0, 3, 5, species.color); px(14, 2, 3, 4, light);
        px(2, 11, 4, 5, dark); px(15, 12, 4, 4, dark);
        px(5, 16, 4, 3, dark); px(12, 16, 4, 3, dark);
        px(8, 7, 2, 2, "#233326"); px(13, 7, 2, 2, "#233326");
      } else if (artId === "jinwei") {
        px(5, 8, 11, 10, species.color); px(8, 4, 9, 9, light);
        px(8, 1, 4, 5, dark); px(14, 0, 3, 6, species.color);
        px(1, 7, 6, 5, dark); px(0, 4, 4, 5, species.color); px(1, 2, 3, 3, "#ffd36b");
        px(6, 16, 4, 3, dark); px(13, 16, 4, 3, dark);
        px(11, 7, 2, 2, "#342018"); px(15, 7, 2, 2, "#342018");
        px(16, 10, 3, 2, "#fff0c2");
      } else if (artId === "lanlong") {
        px(3, 8, 14, 9, species.color); px(7, 5, 10, 10, light);
        px(1, 6, 5, 4, dark); px(0, 3, 3, 5, species.color); px(0, 12, 4, 4, dark);
        px(8, 2, 3, 5, "#a8e6ef"); px(12, 3, 3, 4, "#a8e6ef");
        px(5, 16, 5, 3, dark); px(13, 15, 4, 3, dark);
        px(11, 8, 2, 2, "#173147"); px(15, 8, 2, 2, "#173147");
        px(7, 11, 8, 2, "#a8e6ef");
      } else {
        px(3, 8, 15, 10, species.color); px(6, 5, 11, 11, dark);
        px(5, 3, 5, 5, light); px(10, 1, 5, 6, species.color); px(14, 4, 4, 4, light);
        px(1, 11, 5, 5, dark); px(16, 10, 4, 6, species.color);
        px(4, 16, 5, 3, dark); px(13, 16, 5, 3, dark);
        px(11, 8, 2, 2, "#28251f"); px(16, 9, 2, 2, "#28251f");
        px(8, 7, 6, 2, light);
      }
      if ((species.tier || 1) > 1) {
        // 进化形态：星冠与光点
        px(8, -5, 4, 3, "#ffe9a8");
        px(6, -3, 2, 3, "#ffd75a"); px(12, -3, 2, 3, "#ffd75a");
        px(17, 2, 2, 2, "#fff3c4"); px(-2, 1, 2, 2, "#ffe9a8");
      }
    };
    paint(1, true);
    paint(0, false);
    // 眼神高光，让像素精灵更鲜活
    const glints = { rongjiao: [[8, 7], [13, 7]], jinwei: [[11, 7], [15, 7]], lanlong: [[11, 8], [15, 8]], libei: [[11, 8], [16, 9]] };
    for (const [gx, gy] of glints[artId] || []) rect(gx, gy, 1, 1, "#f4ffe9");
    ctx.restore();
  }

  function drawWildBeast(wild) {
    const bx = snap(wild.x);
    const by = snap(wild.y) + Math.round(Math.sin(game.time * 3) * 1);
    const species = BEAST_SPECIES[wild.species];
    // 类型光环与地面投影，提升地下城里的辨识度
    const aura = ctx.createRadialGradient(bx + 10, by + 12, 2, bx + 10, by + 12, 22);
    aura.addColorStop(0, hexToRgba(species.color, 0.35));
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.fillRect(bx - 12, by - 10, 44, 44);
    if (wild.elite) {
      ctx.strokeStyle = `rgba(255,215,90,${0.45 + Math.sin(game.time * 4) * 0.25})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx + 10, Math.max(10, by + 8), 15, 0, Math.PI * 2);
      ctx.stroke();
    }
    paintBeast(wild.species, bx, by, false, 1);
    text(`${wild.elite ? "★" : ""}${species.name} Lv.${wild.level}`, bx + 10, by - 13, wild.elite ? "#ffe08a" : "#d9f4ff", 10, "center", "rgba(0,0,0,0.75)");
  }

  function drawAdventurer(adv, label = "") {
    const cls = ADV_CLASSES[adv.cls] || ADV_CLASSES.sword;
    // 冒险者 / 镇民与主角共用同一套骨骼模型；只按身份换装，不再用小人拼贴
    const look = adv.look || NPC_HUNTER_LOOKS[adv.npcId] || ADV_LOOKS[adv.cls] || ADV_LOOKS.sword;
    const model = { look, color: cls.color };
    const bx = snap(adv.x);
    const by = snap(408) + 1 + depthOffset(adv);
    // 只有真正在街上走动时才播放跑步帧；站立 / 交谈时保持待机
    const walking = adv.targetX !== undefined && Math.abs(adv.targetX - adv.x) >= 6;
    const run = walking ? Math.floor(adv.walk) & 3 : -1;
    const shadow = depthShadow(adv, 10);
    rect(Math.round(bx + 10 - shadow.w / 2), by + 20, shadow.w, 1, `rgba(0,0,0,${shadow.a})`);
    ctx.save();
    // 模型脚底在局部 y=30，整体上移 8px 对齐原来的行人身高基准线
    ctx.translate(adv.dir < 0 ? bx + 20 : bx, by - 8);
    if (adv.dir < 0) ctx.scale(-1, 1);
    drawHeroModel(model, "idle", run, game.time, {});
    ctx.restore();    const badge = label || `Lv.${adv.level}`;
    const badgeWidth = Math.max(21, Math.ceil(measure(badge, 10)) + 8);
    const badgeX = Math.round(bx + 10 - badgeWidth / 2);
    rect(badgeX, by - 20, badgeWidth, 9, C.uiBg);
    rect(badgeX + 1, by - 19, badgeWidth - 2, 1, C.uiLineDark);
    text(badge, bx + 10, by - 19, C.uiText, 10, "center");
  }

  // ---------- 婚礼绘制（缓冲坐标） ----------
  function drawWeddingAltar() {
    const wedding = game.wedding;
    const cx = snap(wedding.cx), g = TOWN_GROUND;
    const style = wedding.style;
    if (style.id === "star") {
      rect(cx - 30, g - 70, 3, 70, "#4a5590"); rect(cx + 27, g - 70, 3, 70, "#4a5590");
      for (let i = 0; i < 6; i++) rect(cx - 30 + i * 11, g - 76 - (i === 0 || i === 5 ? 2 : Math.round(Math.sin(i) * 2)), 11, 4, "#5a64a0");
      const tw = Math.sin(game.time * 4) > 0;
      rect(cx - 2, g - 90, 3, 14, tw ? C.glow2 : C.glow1); rect(cx - 6, g - 86, 11, 3, tw ? C.glow2 : C.glow1);
    } else if (style.id === "garden") {
      for (let i = 0; i < 7; i++) {
        const h = 60 - Math.abs(3 - i) * 8;
        rect(cx - 33 + i * 10, g - h, 2, h, C.wood2);
        blob(cx - 32 + i * 10, g - h - 3, 5, 4, i % 2 ? "#f2a0b8" : "#fff3c4");
      }
    } else if (style.id === "classic") {
      for (let i = 0; i < 4; i++) {
        rect(cx - 36 + i * 24, g - 66, 3, 66, C.redDark);
        rect(cx - 40 + i * 24, g - 74, 11, 9, C.red);
        rect(cx - 38 + i * 24, g - 71, 7, 3, C.brass0);
      }
      rect(cx - 44, g - 80, 88, 6, C.red);
      rect(cx - 44, g - 80, 88, 1, C.brass0);
    } else {
      rect(cx - 30, g - 60, 3, 60, C.wood1); rect(cx + 27, g - 60, 3, 60, C.wood1);
      rect(cx - 34, g - 66, 68, 4, C.plank);
      for (let i = 0; i < 3; i++) {
        const t = (game.time * 0.4 + i / 3) % 1;
        ctx.fillStyle = `rgba(240,244,248,${Math.round((1 - t) * 110) / 255})`;
        ctx.fillRect(cx - 14 + i * 14, g - 72 - Math.round(t * 24), 4, 4);
      }
    }
    rect(cx - 44, g - 1, 88, 3, style.id === "classic" ? C.red : C.cloth);
    if (wedding.phase === "vows" || wedding.phase === "rings") {
      const t = (Math.sin(game.time * 3) + 1) / 2;
      heart(snap(wedding.cx - 40) + 3, g - 46 - Math.round(t * 3), "#ff6b7a");
      heart(snap(wedding.cx + 40) + 3, g - 46 - Math.round(t * 3), "#ff6b7a");
    }
  }
  function drawWeddingBanner() {
    const wedding = game.wedding;
    if (wedding.style.tint) { ctx.fillStyle = wedding.style.tint; ctx.fillRect(0, 0, BW, BH); }
    const label = wedding.phase === "gather" ? "宾客入场中…"
      : wedding.phase === "vows" ? WEDDING_VOWS[wedding.line]
      : wedding.phase === "rings" ? "交换戒指…"
      : "礼成！全城欢呼！";
    plate(120, 30, 240, 40);
    text(`♥ ${wedding.style.name} ♥`, 240, 34, "#ff8b91", 12, "center");
    text(label, 240, 50, C.uiText, 12, "center", "rgba(0,0,0,0.6)");
    text("E 跳过当前环节", BW - 8, BH - 16, C.uiMuted, 10, "right");
  }
  function drawWeddingPicker() {
    rect(0, 0, BW, BH, "rgba(12,9,6,0.8)");
    board(70, 74, 340, 190);
    text("筹备婚礼", 240, 88, "#ffe9a8", 24, "center", "#5a3a1a");
    text("选择一种风格，全城的人都会来观礼：", 240, 122, C.uiText, 12, "center");
    WEDDING_STYLES.forEach((style, index) => drawWeddingStyleButton(180, 280 + index * 56, 600, 46, style));
    drawCanvasButton(W / 2 - 80, 500, 160, 34, "再想想", () => { game.weddingPicker = false; playSound("ui"); });
  }
  function drawWeddingStyleButton(x, y, w, h, style) {
    const bx = snap(x), by = snap(y), bw = snap(w), bh = snap(h);
    slat(bx, by, bw, bh, false);
    text(style.name, bx + 10, by + 6, "#ffe9a8", 12);
    text(style.desc, bx + 66, by + 6, C.uiMuted, 12);
    uiButtons.push({ x, y, w, h, action: () => startWedding(style.id) });
  }

  // =====================================================================
  //  室内场景（建筑内部，一屏宽，不滚动）
  //  · 只用绘制，不读写玩法数值；玩家/NPC 与世界坐标一致（snap 后进缓冲区）
  // =====================================================================
  function drawInterior() {
    const def = game.interior?.def || INTERIORS.shop;
    const decor = INTERIOR_DECOR[def.theme] || INTERIOR_DECOR.shop;
    const t = game.time;
    const groundY = Math.round(TOWN_GROUND);

    drawInteriorWall(decor, def, groundY, t);
    drawInteriorFloor(decor, def, groundY, t);
    if (decor.window === "left") drawInteriorWindow(52, 44, 88, 68, t, 1, decor);
    else if (decor.window === "right") drawInteriorWindow(340, 42, 94, 72, t, -1, decor);
    drawInteriorDoor(groundY, def, decor);
    drawInteriorCeiling(decor, t);

    // 主题道具（在柜台与人物之前，作为背景层）
    drawInteriorProps(def, t);
    // 主题精修层：吊牌 / 摆件 / 动效小物
    drawInteriorExtras(def, t);
    // 主题氛围陈设：补满墙面与地面的留白，各店互不相同但共用同一套像素画法
    drawInteriorDressing(def, decor, t);

    // 常驻人影（公会里的冒险者、图书馆的读者……）
    const guestLabels = { inn: "住客", guild: "冒险者", library: "读者", studio: "员工" };
    for (let i = 0; i < (decor.guests || 0); i++) {
      const classes = ["sword", "archer", "mage", "rogue"];
      drawAdventurer({ cls: classes[(def.theme.length + i) % classes.length], x: 250 + i * 240, dir: 1, walk: 0 }, guestLabels[def.theme] || "镇民");
    }

    // 柜台后的店主（上移少许，让上半身从柜台后探出来）
    if (def.keeper && decor.counter !== "none") {
      ctx.save();
      ctx.translate(0, -44);
      const keeperNpc = NPC_DEFS.find(entry => entry.name === def.keeper);
      drawAdventurer({ cls: def.keeperCls, npcId: keeperNpc?.id, x: INTERIOR_COUNTER_X + 70, dir: -1, walk: 0 }, `${def.keeper}`);
      ctx.restore();
    }

    if (decor.counter !== "none") drawInteriorCounter(decor, def);

    drawPlayer(game.player);
    drawInteriorAmbient(decor, t);

    // 夜里室内整体偏冷的薄暮色，衬托窗外的月亮与柜台暖光
    if (isNight()) { ctx.fillStyle = "rgba(22,20,48,0.18)"; ctx.fillRect(0, 0, BW, BH); }

    const vig = ctx.createRadialGradient(BW / 2, BH / 2, 120, BW / 2, BH / 2, 300);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.42)");
    ctx.fillStyle = vig; ctx.fillRect(0, 0, BW, BH);
  }

  // ---- 室内：墙 ----
  function drawInteriorWall(decor, def, groundY, t) {
    const base = def.wall || "#5a4436";
    rect(0, 0, BW, groundY, base);
    if (decor.wallStyle === "stone") {
      for (let y = 0, row = 0; y < groundY; y += 22, row++) {
        for (let x = row % 2 ? -22 : 0; x < BW; x += 44) {
          rect(x, y, 42, 20, shade(base, 1.07));
          box(x, y, 42, 20, shade(base, 0.76));
        }
      }
      rect(0, 0, BW, 7, shade(base, 0.66));
    } else if (decor.wallStyle === "plaster") {
      rect(0, 0, BW, groundY, base);
      for (let x = 0; x < BW; x += 72) rect(x, 0, 7, groundY, shade(base, 0.74));
      rect(0, 56, BW, 7, shade(base, 0.74));
      rect(0, 0, BW, 5, shade(base, 0.74));
    } else if (decor.wallStyle === "star") {
      rect(0, 0, BW, groundY, base);
      for (let i = 0; i < 48; i++) {
        const sx = (i * 97) % BW;
        const sy = (i * 53) % groundY;
        ctx.globalAlpha = 0.18 + Math.abs(Math.sin(t * 1.6 + i)) * 0.55;
        rect(sx, sy, 1, 1, i % 7 ? "#dfe8ff" : "#ffd98a");
        ctx.globalAlpha = 1;
      }
      rect(0, 0, BW, groundY, "rgba(20,26,50,0.2)");
    } else {
      for (let x = 0; x < BW; x += 16) rect(x, 0, 1, groundY, "rgba(0,0,0,0.06)");
      for (let y = 0; y < groundY; y += 14) rect(0, y, BW, 1, "rgba(255,255,255,0.035)");
    }
    // 护墙板（石墙 / 星空墙不装）
    if (decor.wallStyle !== "stone" && decor.wallStyle !== "star") {
      rect(0, 152, BW, groundY - 152, shade(base, 0.68));
      rect(0, 152, BW, 2, shade(base, 1.25));
      for (let x = 4; x < BW; x += 26) { rect(x, 160, 22, groundY - 168, shade(base, 0.77)); rect(x, 160, 22, 1, shade(base, 1.12)); }
    }
    ctx.fillStyle = "rgba(185,195,210,0.06)";
    ctx.fillRect(0, 0, BW, groundY);
    // 墙脚环境光遮蔽 + 左右墙角压暗，让平视房间有体积感
    const ao = ctx.createLinearGradient(0, groundY - 26, 0, groundY);
    ao.addColorStop(0, "rgba(0,0,0,0)");
    ao.addColorStop(1, "rgba(0,0,0,0.20)");
    ctx.fillStyle = ao; ctx.fillRect(0, groundY - 26, BW, 26);
    const lv = ctx.createLinearGradient(0, 0, 26, 0);
    lv.addColorStop(0, "rgba(0,0,0,0.16)"); lv.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = lv; ctx.fillRect(0, 0, 26, groundY);
    const rv = ctx.createLinearGradient(BW - 26, 0, BW, 0);
    rv.addColorStop(0, "rgba(0,0,0,0)"); rv.addColorStop(1, "rgba(0,0,0,0.16)");
    ctx.fillStyle = rv; ctx.fillRect(BW - 26, 0, 26, groundY);
  }

  // ---- 室内：地面 ----
  function drawInteriorFloor(decor, def, groundY, t) {
    const base = def.floor || "#8a5a36";
    rect(0, groundY, BW, BH - groundY, base);
    if (decor.floorStyle === "stone") {
      for (let x = 0; x < BW; x += 26) rect(x, groundY, 1, BH - groundY, "rgba(0,0,0,0.16)");
      for (let y = groundY + 18; y < BH; y += 22) rect(0, y, BW, 1, "rgba(0,0,0,0.14)");
    } else if (decor.floorStyle === "tile") {
      for (let x = 0; x < BW; x += 20) {
        for (let y = groundY; y < BH; y += 12) {
          const alt = (Math.floor(x / 20) + Math.floor((y - groundY) / 12)) % 2;
          rect(x, y, 20, 12, alt ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.07)");
        }
        rect(x, groundY, 1, BH - groundY, "rgba(0,0,0,0.10)");
      }
    } else if (decor.floorStyle === "dirt") {
      for (let i = 0; i < 110; i++) rect((i * 53) % BW, groundY + 3 + (i * 29) % (BH - groundY - 4), 2, 1, "rgba(0,0,0,0.12)");
      for (let i = 0; i < 12; i++) rect((i * 71) % BW, groundY + 6 + (i * 17) % (BH - groundY - 10), 4, 1, "rgba(255,255,255,0.05)");
    } else if (decor.floorStyle === "carpet") {
      rect(0, groundY, BW, BH - groundY, base);
      rect(18, groundY + 4, BW - 36, BH - groundY - 8, "#8f2c28");
      rect(22, groundY + 8, BW - 44, BH - groundY - 16, "#a8352e");
      rect(18, groundY + 4, BW - 36, 1, "#f0c75a");
      rect(18, BH - 5, BW - 36, 1, "#f0c75a");
    } else if (decor.floorStyle === "water") {
      rect(0, groundY, BW, BH - groundY, "#4f7480");
      for (let y = groundY + 6; y < BH; y += 10) {
        ctx.globalAlpha = 0.35;
        rect(0, y, BW, 1, "#8fc4d4");
        ctx.globalAlpha = 1;
      }
      for (let i = 0; i < 8; i++) {
        const rx = (i * 61 + Math.sin(t + i) * 20) % BW;
        const ry = groundY + 6 + (i * 13) % (BH - groundY - 8);
        ctx.globalAlpha = 0.25;
        rect(rx, ry, 26, 1, "#d8eef4");
        ctx.globalAlpha = 1;
      }
    } else {
      for (let y = groundY + 7; y < BH; y += 8) rect(0, y, BW, 1, "rgba(0,0,0,0.14)");
      for (let x = -30; x < BW + 30; x += 30) {
        rect(x + 8, groundY + 2, 1, 20, "rgba(0,0,0,0.10)");
        rect(x + 22, groundY + 12, 1, 20, "rgba(0,0,0,0.10)");
      }
    }
    rect(0, groundY, BW, 2, "rgba(255,255,255,0.09)");
    // 靠墙一侧的地面阴影，拉出前后景
    const fs = ctx.createLinearGradient(0, groundY, 0, groundY + 22);
    fs.addColorStop(0, "rgba(0,0,0,0.24)");
    fs.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = fs; ctx.fillRect(0, groundY, BW, 22);
  }

  // ---- 室内：窗 ----
  function drawInteriorWindow(x, y, w, h, t, dir, decor) {
    const night = isNight();
    rect(x - 4, y - 4, w + 8, h + 8, "#3a2a1e");
    const sky = ctx.createLinearGradient(0, y + 4, 0, y + h - 4);
    if (night) { sky.addColorStop(0, "#131a30"); sky.addColorStop(1, "#2c3a58"); }
    else { sky.addColorStop(0, "#8fd0ec"); sky.addColorStop(1, "#dff0d8"); }
    ctx.fillStyle = sky; ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
    if (night) {
      // 夜空：月亮 + 星
      ctx.fillStyle = "#f3ecc9";
      ctx.beginPath(); ctx.arc(x + w - 26, y + 20, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#2c3a58";
      ctx.beginPath(); ctx.arc(x + w - 30, y + 18, 6, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 10; i++) {
        ctx.globalAlpha = 0.4 + Math.abs(Math.sin(t * 1.2 + i)) * 0.5;
        rect(x + 8 + (i * 29) % (w - 16), y + 8 + (i * 17) % (h - 26), 1, 1, "#e8eeff");
        ctx.globalAlpha = 1;
      }
    } else {
      rect(x + 4, y + h - 18, w - 8, 14, "#9fc06a");
      rect(x + 8, y + h - 22, 16, 5, "#78a552");
      rect(x + w - 34, y + h - 24, 14, 6, "#6f9a4a");
      blob(x + 18 + Math.sin(t * 0.3) * 4, y + 16, 12, 4, "rgba(255,255,255,0.72)");
      blob(x + w - 28, y + 30, 9, 3, "rgba(255,255,255,0.50)");
    }
    rect(x + w / 2 - 2, y + 4, 4, h - 8, "#3a2a1e");
    rect(x + 4, y + h / 2 - 1, w - 8, 3, "#3a2a1e");
    if (!night) rect(x + 9, y + 9, 20, 2, "rgba(255,255,255,0.55)");
    // 窗台
    rect(x - 6, y + h + 2, w + 12, 4, "#6a4426");
    rect(x - 6, y + h + 2, w + 12, 1, "#8a5a36");
    // 窗帘与帘杆（按墙体风格取色）
    const curtain = decor && (decor.wallStyle === "stone" ? "#4f6a54" : decor.wallStyle === "plaster" ? "#c9b48a" : "#7a3e32");
    rect(x - 12, y - 8, w + 24, 2, "#40291a");
    rect(x - 10, y - 6, 8, h + 10, curtain);
    rect(x + w + 2, y - 6, 8, h + 10, curtain);
    for (let i = 0; i < 3; i++) {
      rect(x - 8 + i * 2, y - 4, 1, h + 6, "rgba(0,0,0,0.18)");
      rect(x + w + 4 + i * 2, y - 4, 1, h + 6, "rgba(0,0,0,0.18)");
    }
    rect(x - 11, y + 16, 10, 2, "#c9963a");
    rect(x + w + 1, y + 16, 10, 2, "#c9963a");
    // 窗台盆栽
    rect(x + w - 24, y + h - 4, 10, 6, "#8f5a3a");
    rect(x + w - 23, y + h - 5, 8, 2, "#b8744a");
    blob(x + w - 19, y + h - 9, 4, 3, "#6f9a4a");
    blob(x + w - 24, y + h - 8, 3, 2, "#8fb45a");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = night ? "rgba(160,190,255,0.05)" : "rgba(255,238,190,0.07)";
    ctx.beginPath();
    if (dir >= 0) {
      ctx.moveTo(x + 4, y + 4); ctx.lineTo(x + w - 4, y + 4);
      ctx.lineTo(x + w + 58, TOWN_GROUND); ctx.lineTo(x + 28, TOWN_GROUND);
    } else {
      ctx.moveTo(x + 4, y + 4); ctx.lineTo(x + w - 4, y + 4);
      ctx.lineTo(x + w - 28, TOWN_GROUND); ctx.lineTo(x - 58, TOWN_GROUND);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    if (night) lightPool(x + w / 2, y + h, 54, "#bfd4ff", 0.06);
  }

  // ---- 室内：门 ----
  function drawInteriorDoor(groundY, def, decor) {
    const wood = decor.wallStyle === "stone" ? "#3a4238" : "#3a2a1e";
    rect(44, 128, 48, groundY - 128 + 2, wood);
    rect(48, 134, 40, groundY - 134 + 2, "#2a1c14");
    rect(48, 134, 40, 3, shade(wood, 1.5));
    rect(80, 176, 3, 6, "#f0c75a");
    rect(34, groundY, 70, 8, "#6e5134");
    rect(34, groundY, 70, 2, "#8a5a36");
    // 门牌
    rect(56, 118, 24, 8, "#c9a36e");
    box(56, 118, 24, 8, "#40291a");
  }

  // ---- 室内：天花板与灯 ----
  function drawInteriorCeiling(decor, t) {
    if (decor.ceiling === "beam") {
      rect(0, 0, BW, 9, "#4a2f1c");
      for (let x = 16; x < BW; x += 84) { rect(x, 0, 7, 30, "#5e3c22"); rect(x, 29, 7, 3, "#40291a"); }
    } else if (decor.ceiling === "vault") {
      for (let x = 0; x < BW; x += 40) {
        ctx.strokeStyle = "rgba(240,199,90,0.20)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(x + 20, -62, 94, 0.3, Math.PI - 0.3); ctx.stroke();
      }
    }
    if (decor.lamp === "chandelier") {
      rect(200, 0, 2, 36, "#8f6424");
      rect(168, 36, 66, 5, "#c9963a");
      for (let i = 0; i < 5; i++) {
        rect(175 + i * 13, 41, 2, 7, "#8f6424");
        rect(172 + i * 13, 48, 8, 7, i % 2 ? "#ffe9a8" : "#f0c75a");
      }
      lightPool(202, 62, 112, "#ffd98a", 0.15);
    } else if (decor.lamp === "torch") {
      for (const bx of [96, 380]) {
        rect(bx, 96, 4, 15, "#40291a");
        const fh = 10 + Math.sin(t * 12 + bx) * 4;
        rect(bx - 2, 96 - fh, 8, fh, "#ffb347");
        rect(bx, 96 - fh + 2, 4, fh - 4, "#ffe9a8");
        lightPool(bx + 2, 96, 64, "#ffb36a", 0.13 + Math.sin(t * 9 + bx) * 0.02);
      }
    } else if (decor.lamp === "candle") {
      for (const bx of [120, 300, 424]) {
        rect(bx, 118, 3, 10, "#d9cfae");
        const fh = 5 + Math.sin(t * 7 + bx) * 2;
        rect(bx, 118 - fh, 3, fh, "#ffe9a8");
        lightPool(bx + 1, 116, 42, "#ffd98a", 0.09);
      }
    } else if (decor.lamp === "lamp") {
      rect(200, 0, 2, 44, "#3a2a1e");
      rect(188, 44, 26, 4, "#40291a");
      rect(190, 48, 22, 8, "#f0c75a");
      rect(194, 48, 14, 5, "#ffe9a8");
      lightPool(201, 60, 88, "#ffd98a", 0.10 + Math.sin(t * 2.4) * 0.012);
    }
  }

  // ---- 室内：环境粒子 ----
  function drawInteriorAmbient(decor, t) {
    const kind = decor.ambient || "dust";
    if (kind === "sparks") {
      for (let i = 0; i < 18; i++) {
        const px = 172 + ((i * 37 + t * 24) % 116);
        const py = 210 - ((i * 53 + t * 92) % 118);
        ctx.globalAlpha = 0.3 + Math.abs(Math.sin(t * 6 + i)) * 0.5;
        rect(px, py, 1, 1, i % 2 ? "#ffd98a" : "#ff8a4a");
        ctx.globalAlpha = 1;
      }
    } else if (kind === "steam") {
      for (let i = 0; i < 7; i++) {
        const py = 218 - ((t * 14 + i * 26) % 130);
        ctx.globalAlpha = Math.max(0, py / 150) * 0.45;
        ctx.fillStyle = "#eaf7fb";
        ctx.beginPath(); ctx.arc(80 + i * 56 + Math.sin(t + i) * 10, py, 9 + (i % 3) * 3, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (kind === "stars") {
      for (let i = 0; i < 16; i++) {
        const px = (i * 61 + Math.sin(t * 0.7 + i) * 26 + 30) % BW;
        const py = 30 + (i * 29) % 180;
        ctx.globalAlpha = 0.35 + Math.abs(Math.sin(t * 1.4 + i)) * 0.5;
        rect(px, py, i % 5 ? 1 : 2, i % 5 ? 1 : 1, i % 3 ? "#dfe8ff" : "#ffd98a");
        ctx.globalAlpha = 1;
      }
    } else if (kind === "gold") {
      for (let i = 0; i < 12; i++) {
        const px = (i * 79 + t * 6) % BW;
        const py = 60 + (i * 41 + Math.sin(t + i) * 20) % 150;
        ctx.globalAlpha = 0.25 + Math.abs(Math.sin(t * 2 + i)) * 0.45;
        rect(px, py, 1, 1, "#ffe9a8");
        ctx.globalAlpha = 1;
      }
    } else if (kind === "flies") {
      for (let i = 0; i < 6; i++) {
        const px = 120 + (i * 61 + Math.sin(t * 0.9 + i * 2) * 40) % 320;
        const py = 120 + Math.sin(t * 1.3 + i) * 40 + 40;
        ctx.globalAlpha = 0.3 + Math.abs(Math.sin(t * 3 + i)) * 0.35;
        rect(px, py, 1, 1, "#c9d86a");
        ctx.globalAlpha = 1;
      }
    } else if (kind === "smoke") {
      for (let i = 0; i < 5; i++) {
        const py = 200 - ((t * 10 + i * 34) % 140);
        ctx.globalAlpha = Math.max(0, py / 200) * 0.3;
        ctx.fillStyle = "#9fd8a0";
        ctx.beginPath(); ctx.arc(196 + Math.sin(t + i) * 12, py, 8 + (i % 3) * 4, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else {
      for (let i = 0; i < 14; i++) {
        const px = ((i * 137 + t * 6 * (0.4 + (i % 3) * 0.2)) % 460) + 10;
        const py = 60 + ((i * 53 + Math.sin(t * 0.6 + i) * 18 + t * 4) % 150);
        ctx.globalAlpha = 0.18 + (i % 4) * 0.04;
        rect(px, py, 1, 1, "#fff3c8");
        ctx.globalAlpha = 1;
      }
    }
  }

  // 柜台（缓冲坐标），在玩家与店主之间；不同店铺材质与台面小物不同
  function drawInteriorCounter(decor, def) {
    const style = decor.counter || "wood";
    const x = 292, y = 172, w = 140, h = 32;
    const palette = {
      wood: { body: "#7d5230", top: "#b8854f", edge: "#40291a", panel: "#6a4426", light: "#ffd98a" },
      stone: { body: "#84887f", top: "#a7aaa0", edge: "#444843", panel: "#6f736a", light: "#cfd6d0" },
      metal: { body: "#4e5560", top: "#8f9aa6", edge: "#2a2f36", panel: "#3f454e", light: "#dfe8ee" },
      gold: { body: "#c9963a", top: "#f0c75a", edge: "#8f6424", panel: "#a87a2e", light: "#ffe9a8" }
    }[style] || { body: "#7d5230", top: "#b8854f", edge: "#40291a", panel: "#6a4426", light: "#ffd98a" };
    rect(x - 2, y + h - 2, w + 4, 6, "rgba(0,0,0,0.22)");
    rect(x, y, w, h, palette.body);
    rect(x, y, w, 7, palette.top);
    rect(x, y + h - 4, w, 4, palette.edge);
    for (let i = x + 8; i < x + w - 8; i += 22) rect(i, y + 12, 16, h - 20, palette.panel);
    box(x, y, w, h, palette.edge);
    if (style === "metal") for (let i = x + 6; i < x + w - 6; i += 18) rect(i, y + 2, 12, 1, "rgba(255,255,255,0.25)");
    // 台面小物：按店铺主题
    if (def.theme === "potion") {
      for (let i = 0; i < 4; i++) { const bx = x + 14 + i * 18; rect(bx, y - 8, 8, 8, ["#79c66b", "#8fd0ec", "#d69aff", "#c8453a"][i]); rect(bx + 1, y - 10, 6, 2, "#d9cfae"); }
    } else if (def.theme === "forge") {
      rect(x + 16, y - 6, 22, 5, "#4e4238"); rect(x + 18, y - 9, 16, 3, "#ff8a4a");
      rect(x + 96, y - 5, 16, 4, "#727c87");
    } else if (def.theme === "bakery") {
      for (let i = 0; i < 3; i++) { rect(x + 18 + i * 26, y - 7, 16, 6, "#d9a441"); rect(x + 20 + i * 26, y - 9, 12, 2, "#f4e0a0"); }
    } else if (def.theme === "studio") {
      rect(x + 92, y - 9, 16, 9, "#2a2c3a"); rect(x + 94, y - 7, 12, 5, "#79b9d1");
    } else if (def.theme === "startower") {
      rect(x + 60, y - 8, 18, 6, "#dfe8ff"); rect(x + 64, y - 10, 10, 2, "#ffd98a");
    } else if (def.theme === "guild") {
      rect(x + 16, y - 7, 22, 6, "#f4ecd7"); rect(x + 18, y - 5, 18, 1, "#8f6b44"); rect(x + 18, y - 3, 14, 1, "#b08a58");
    } else if (def.theme === "golden") {
      for (let i = 0; i < 3; i++) { rect(x + 74 + i * 16, y - 6, 12, 5, "#f0c75a"); rect(x + 76 + i * 16, y - 8, 8, 2, "#fff6d6"); }
    } else {
      rect(x + 12, y - 5, 10, 6, "#d9cfae"); rect(x + 12, y - 8, 10, 3, "#f0c75a");
      rect(x + 34, y - 4, 8, 5, "#8fd0ec");
      rect(x + 112, y - 6, 14, 7, "#5e3c22"); rect(x + 112, y - 8, 14, 2, "#b8854f");
    }
    lightPool(x + w - 26, y - 6, 46, palette.light, 0.10);
  }

  function drawInteriorProps(def, t) {
    const theme = def.theme;
    switch (theme) {
      case "inn": {
        // 楼梯（左后）
        rect(96, 60, 74, 92, "#4a3226");
        for (let i = 0; i < 6; i++) rect(100 + i * 11, 148 - i * 14, 66 - i * 11, 6, "#6a4426");
        rect(96, 56, 74, 5, "#b8854f");
        // 壁炉：石砌炉体 + 木壁炉架 + 吊锅
        rect(150, 150, 84, 74, "#6b5c4e");
        for (let y = 154, row = 0; y < 170; y += 8, row++) {
          for (let x = 152 + (row % 2 ? 6 : 0); x < 230; x += 14) {
            rect(x, y, 12, 6, shade("#6b5c4e", 1.05 + (row % 3) * 0.03));
            rect(x, y + 6, 13, 1, "rgba(30,24,20,0.28)");
          }
        }
        rect(146, 144, 92, 5, "#8a5a36");
        rect(146, 144, 92, 1, "#b8854f");
        rect(158, 170, 68, 50, "#2a1c14");
        rect(158, 170, 68, 3, "rgba(0,0,0,0.35)");
        // 吊锅
        rect(191, 149, 1, 13, "#3a2a1e");
        blob(192, 170, 10, 6, "#3a3430");
        rect(182, 166, 20, 2, "#5a5048");
        rect(184, 172, 16, 1, "rgba(0,0,0,0.4)");
        for (let i = 0; i < 4; i++) {
          const fh = 10 + Math.sin(t * 9 + i * 1.7) * 5;
          rect(168 + i * 14, 214 - fh, 8, fh, i % 2 ? "#ff7a2e" : "#ffb347");
        }
        for (let i = 0; i < 5; i++) {
          const ex = 166 + i * 13, ey = 212 - (i % 2) * 2;
          rect(ex, ey, 2, 1, i % 2 ? "#ffd98a" : "#ff7a2e");
        }
        lightPool(192, 200, 74, "#ff9a4a", 0.16 + Math.sin(t * 8) * 0.02);
        // 酒桶与长凳
        rect(250, 190, 28, 34, "#8a5a36"); rect(250, 190, 28, 3, "#b8854f"); rect(248, 198, 32, 2, "#5e3c22"); rect(248, 210, 32, 2, "#5e3c22");
        rect(300, 206, 60, 5, "#8a5a36"); rect(306, 211, 4, 14, "#6e5134"); rect(348, 211, 4, 14, "#6e5134");
        // 墙上挂画
        rect(330, 56, 40, 30, "#5e3c22"); rect(334, 60, 32, 22, "#8fb9c8"); rect(334, 74, 32, 8, "#9fc06a");
        break;
      }
      case "shop": {
        // 满墙货架
        for (let s = 0; s < 2; s++) {
          const bx = 96 + s * 168;
          rect(bx, 60, 150, 86, "#5e3c22");
          rect(bx, 60, 150, 4, "#b8854f");
          for (let row = 0; row < 3; row++) {
            const sy = 82 + row * 26;
            rect(bx + 3, sy, 144, 2, "#7d5230");
            for (let i = 0; i < 8; i++) {
              const colors = ["#c8453a", "#d9a441", "#6fa8dc", "#79c66b"];
              rect(bx + 6 + i * 18, sy - 12, 9, 12, colors[(i + row) % colors.length]);
              rect(bx + 7 + i * 18, sy - 14, 7, 3, "#d9cfae");
            }
          }
          box(bx, 60, 150, 86, "#40291a");
        }
        // 木箱与秤
        rect(120, 190, 30, 30, "#8f6b44"); rect(120, 190, 30, 3, "#b08a58");
        rect(200, 196, 24, 24, "#8f6b44"); rect(200, 196, 24, 3, "#b08a58");
        rect(360, 186, 3, 22, "#8f6424"); rect(348, 182, 28, 4, "#c9963a"); rect(356, 178, 4, 5, "#f0c75a");
        break;
      }
      case "forge": {
        // 熔炉
        rect(150, 132, 92, 92, "#4e4238");
        rect(158, 166, 76, 58, "#1e1610");
        for (let i = 0; i < 3; i++) {
          const fh = 12 + Math.sin(t * 11 + i * 2.1) * 6;
          rect(172 + i * 18, 220 - fh, 12, fh, i % 2 ? "#ff7a2e" : "#ffd98a");
        }
        lightPool(196, 196, 86, "#ff8a3a", 0.20 + Math.sin(t * 9) * 0.03);
        // 烟囱
        rect(176, 60, 44, 74, "#4e4238"); rect(182, 60, 32, 6, "#2a2622");
        // 铁砧 + 水桶（放在熔炉旁边，不被柜台挡住）
        rect(248, 196, 44, 8, "#727c87"); rect(256, 204, 10, 22, "#3f454e"); rect(278, 204, 10, 22, "#3f454e");
        rect(248, 194, 44, 2, "#d7dde3");
        rect(96, 198, 24, 22, "#5e3c22"); rect(96, 198, 24, 3, "#b8854f"); rect(94, 204, 28, 2, "#40291a");
        // 武器架
        rect(390, 96, 4, 100, "#5e3c22"); rect(384, 92, 16, 5, "#40291a");
        for (let i = 0; i < 3; i++) { rect(392, 104 + i * 26, 30, 3, "#d7dde3"); rect(418, 101 + i * 26, 8, 9, "#8f6424"); }
        break;
      }
      case "potion": {
        // 坩埚
        rect(160, 178, 56, 30, "#3a4238"); rect(154, 174, 68, 8, "#5c656e");
        lightPool(188, 178, 66, "#79c66b", 0.14 + Math.sin(t * 3) * 0.03);
        for (let i = 0; i < 3; i++) {
          const by = 168 - ((t * 16 + i * 18) % 46);
          ctx.globalAlpha = Math.max(0, (168 - by) / 50) * 0.5;
          ctx.fillStyle = "#9fd8a0";
          ctx.beginPath(); ctx.arc(180 + i * 8, by, 5, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
        // 药瓶架
        rect(300, 84, 120, 78, "#5e3c22");
        for (let row = 0; row < 2; row++) {
          const sy = 112 + row * 30;
          rect(303, sy, 114, 2, "#7d5230");
          for (let i = 0; i < 6; i++) {
            const colors = ["#79c66b", "#8fd0ec", "#d69aff", "#ffb07a"];
            rect(308 + i * 18, sy - 14, 8, 14, colors[(i + row) % colors.length]);
            rect(309 + i * 18, sy - 17, 6, 3, "#d9cfae");
          }
        }
        box(300, 84, 120, 78, "#40291a");
        // 草药捆
        rect(112, 196, 30, 18, "#4d6b3a"); rect(114, 190, 26, 8, "#6f9a4a"); rect(124, 186, 8, 12, "#4d6b3a");
        break;
      }
      case "bakery": {
        // 烤炉（圆拱）：砖缝 + 拱边 + 炉口暖光
        rect(140, 120, 96, 104, "#8a5a36");
        for (let i = 0; i < 8; i++) rect(142 + i * 12, 118 - Math.round(Math.sin((i / 7) * Math.PI) * 10), 12, 10, "#8a5a36");
        for (let y = 126, row = 0; y < 176; y += 9, row++) {
          for (let x = 144 + (row % 2 ? 7 : 0); x < 234; x += 15) {
            rect(x, y, 13, 7, shade("#8a5a36", 1.03 + (row % 3) * 0.035));
            rect(x, y + 7, 14, 1, "rgba(40,24,14,0.28)");
          }
        }
        rect(154, 172, 68, 4, "#5a3a24");
        rect(154, 172, 4, 50, "#5a3a24");
        rect(218, 172, 4, 50, "#5a3a24");
        rect(156, 176, 64, 46, "#2a1c14");
        rect(156, 176, 64, 2, "rgba(0,0,0,0.4)");
        lightPool(188, 196, 70, "#ff9a4a", 0.13 + Math.sin(t * 7) * 0.02);
        // 炉口里慢慢鼓起的面包
        const rise = Math.round(Math.sin(t * 0.8) * 1);
        for (let i = 0; i < 3; i++) { rect(164 + i * 18, 208 - rise, 12, 8 + rise, "#d9a441"); rect(166 + i * 18, 207 - rise, 8, 2, "#f4e0a0"); }
        // 挂着的面包铲
        rect(246, 126, 2, 34, "#6d4a33");
        rect(242, 158, 10, 6, "#b8854f");
        rect(243, 159, 8, 2, "rgba(255,244,214,0.30)");
        // 面包架
        rect(300, 88, 132, 82, "#5e3c22");
        for (let row = 0; row < 2; row++) {
          const sy = 120 + row * 34;
          rect(303, sy, 126, 2, "#7d5230");
          for (let i = 0; i < 7; i++) { rect(308 + i * 17, sy - 12, 13, 10, i % 2 ? "#d9a441" : "#c98f33"); rect(310 + i * 17, sy - 13, 9, 2, "#f4e0a0"); }
        }
        box(300, 88, 132, 82, "#40291a");
        // 面粉袋
        rect(96, 190, 30, 32, "#e0d6b8"); rect(96, 190, 30, 3, "#f4ecd7"); rect(100, 186, 22, 6, "#c9bfa0");
        rect(132, 198, 26, 24, "#e0d6b8"); rect(132, 198, 26, 3, "#f4ecd7");
        break;
      }
      case "farm": {
        // 谷仓大门
        rect(96, 96, 84, 128, "#6d4a33");
        rect(102, 102, 72, 122, "#4a3226");
        rect(102, 102, 34, 122, "#553a29");
        rect(136, 102, 4, 122, "#2a1c14");
        rect(102, 160, 72, 4, "#2a1c14");
        // 麦捆与干草
        for (let i = 0; i < 3; i++) {
          const sx = 210 + i * 46;
          rect(sx, 168, 34, 46, "#d9b35a"); rect(sx, 168, 34, 4, "#f0d07a");
          rect(sx + 4, 180, 26, 2, "#b9923f"); rect(sx + 4, 196, 26, 2, "#b9923f");
          rect(sx + 15, 164, 4, 50, "#8d6d2e");
        }
        for (let i = 0; i < 2; i++) {
          const hx = 370 + i * 40;
          rect(hx, 196, 36, 20, "#c9a36e"); rect(hx + 4, 190, 28, 8, "#b08a58");
        }
        // 草叉
        rect(340, 96, 3, 100, "#8f6b44"); rect(332, 96, 20, 4, "#727c87");
        for (let i = 0; i < 3; i++) rect(333 + i * 7, 96, 2, 14, "#a9b2bb");
        break;
      }
      case "guild": {
        // 委托板
        rect(96, 52, 116, 84, "#5e3c22");
        rect(101, 57, 106, 74, "#c9a36e");
        for (let i = 0; i < 6; i++) {
          const px = 108 + (i % 3) * 34, py = 64 + Math.floor(i / 3) * 36;
          rect(px, py, 26, 26, "#f4ecd7"); rect(px + 2, py + 4, 22, 2, "#8f6b44");
          rect(px + 2, py + 9, 18, 1, "#b08a58"); rect(px + 2, py + 12, 20, 1, "#b08a58"); rect(px + 2, py + 15, 14, 1, "#b08a58");
          rect(px + 11, py - 2, 3, 3, "#c8453a");
        }
        box(96, 52, 116, 84, "#40291a");
        // 火盆
        rect(244, 194, 30, 12, "#4e4238"); rect(252, 206, 14, 16, "#3a3630");
        const fh2 = 14 + Math.sin(t * 10) * 5;
        rect(250, 194 - fh2, 18, fh2, "#ffb347"); rect(254, 194 - fh2 + 3, 10, fh2 - 5, "#ffe9a8");
        lightPool(259, 188, 70, "#ff9a4a", 0.15);
        // 长桌
        rect(320, 200, 76, 6, "#8a5a36"); rect(326, 206, 5, 20, "#6e5134"); rect(386, 206, 5, 20, "#6e5134");
        rect(340, 194, 8, 7, "#d9cfae"); rect(360, 194, 8, 7, "#8fd0ec");
        // 挂旗
        rect(300, 32, 40, 26, "#8f2c28"); rect(306, 38, 28, 3, "#f0c75a"); rect(318, 32, 4, 26, "#40291a");
        break;
      }
      case "library": {
        // 左侧高书架 + 梯子
        rect(96, 40, 96, 184, "#5e3c22");
        for (let row = 0; row < 5; row++) {
          const sy = 62 + row * 34;
          rect(99, sy, 90, 2, "#7d5230");
          for (let i = 0; i < 10; i++) {
            const bh = 24 - (i % 3) * 5;
            const colors = ["#c8453a", "#6fa8dc", "#79c66b", "#d9a441", "#b99ade"];
            rect(102 + i * 8.6, sy + 26 - bh, 6, bh, colors[(i + row) % colors.length]);
          }
        }
        box(96, 40, 96, 184, "#40291a");
        rect(150, 150, 4, 74, "#8f6b44"); rect(150, 156, 4, 3, "#8f6b44");
        // 阅读桌与烛台
        rect(330, 196, 92, 6, "#8a5a36"); rect(336, 202, 5, 22, "#6e5134"); rect(410, 202, 5, 22, "#6e5134");
        rect(360, 186, 16, 10, "#f4ecd7"); rect(362, 182, 12, 4, "#d9cfae");
        rect(392, 182, 3, 14, "#d9cfae");
        ctx.globalAlpha = 0.9; rect(392, 176, 3, 6, "#ffe9a8"); ctx.globalAlpha = 1;
        lightPool(393, 178, 50, "#ffd98a", 0.10);
        // 书堆
        for (let i = 0; i < 4; i++) rect(300 + (i % 2) * 3, 216 - i * 4, 24, 4, ["#c8453a", "#6fa8dc", "#79c66b", "#d9a441"][i]);
        break;
      }
      case "training": {
        // 草靶 + 木人桩
        rect(130, 150, 30, 66, "#b08a58"); rect(134, 150, 22, 30, "#d9a441"); rect(136, 186, 10, 30, "#8f6b44");
        rect(124, 214, 46, 6, "#6e5134");
        rect(210, 140, 10, 96, "#8f6b44"); rect(196, 158, 38, 8, "#a07a4a"); rect(196, 190, 38, 8, "#a07a4a"); rect(212, 132, 16, 14, "#b08a58");
        // 沙袋
        rect(300, 96, 3, 40, "#5e3c22"); rect(282, 136, 40, 56, "#8a6b42"); rect(282, 136, 40, 4, "#a07a4a"); rect(282, 186, 40, 4, "#6e5134");
        // 兵器架
        rect(360, 150, 4, 92, "#5e3c22");
        for (let i = 0; i < 3; i++) { rect(364, 160 + i * 24, 34, 3, "#d7dde3"); rect(394, 156 + i * 24, 8, 11, "#8f6424"); }
        rect(356, 146, 46, 5, "#40291a");
        break;
      }
      case "spring": {
        // 池边石与竹篱
        rect(96, 150, 4, 74, "#6f9a4a"); for (let i = 0; i < 5; i++) rect(88, 158 + i * 13, 20, 3, "#8fb45a");
        for (let i = 0; i < 3; i++) {
          const sx = 150 + i * 130;
          rect(sx, 208, 22, 12, "#7a7a6a"); rect(sx + 3, 202, 16, 7, "#8d8d7a");
        }
        // 石灯笼
        rect(392, 150, 20, 26, "#7a7a6a"); rect(396, 154, 12, 12, "#ffd98a");
        lightPool(402, 160, 50, "#ffd98a", 0.10);
        rect(396, 176, 12, 20, "#6a6a5a"); rect(390, 196, 24, 8, "#7a7a6a");
        break;
      }
      case "studio": {
        // 显示器墙
        rect(96, 88, 170, 62, "#2a2c3a");
        for (let i = 0; i < 3; i++) { rect(104 + i * 54, 96, 46, 34, "#79b9d1"); rect(108 + i * 54, 100, 38, 2, "#dff6ff"); rect(108 + i * 54, 108, 30, 2, "#dff6ff"); rect(108 + i * 54, 116, 34, 2, "#dff6ff"); }
        rect(96, 146, 170, 4, "#40404e");
        // 白板
        rect(300, 92, 130, 74, "#e8e8e0"); rect(306, 104, 60, 2, "#8a8a80"); rect(306, 116, 80, 2, "#8a8a80"); rect(306, 128, 46, 2, "#8a8a80");
        rect(300, 92, 130, 3, "#b0b0a8");
        // 沙发
        rect(310, 196, 100, 26, "#8f4a4a"); rect(310, 188, 100, 10, "#a85a5a"); rect(318, 194, 40, 8, "#7a3a3a");
        // 海报
        rect(120, 44, 34, 34, "#3a3d4e"); rect(124, 48, 26, 18, "#d9a441"); rect(124, 68, 26, 4, "#8fd0ec");
        break;
      }
      case "golden": {
        // 金库门
        rect(96, 88, 96, 112, "#6a5a3a");
        rect(102, 94, 84, 100, "#8f7a4a");
        ctx.strokeStyle = "#f0c75a"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(144, 144, 30, 0, Math.PI * 2); ctx.stroke();
        rect(138, 138, 12, 12, "#f0c75a");
        // 金砖堆
        for (let i = 0; i < 3; i++) {
          for (let r = 0; r < 2; r++) {
            const bx = 224 + i * 22, by = 194 - r * 9;
            rect(bx, by, 18, 8, "#f0c75a"); rect(bx + 1, by + 1, 16, 2, "#fff6d6"); rect(bx, by + 7, 18, 1, "#8f6424");
          }
        }
        // 雕像
        rect(340, 96, 34, 74, "#a89a7c"); rect(346, 82, 22, 18, "#a89a7c"); rect(350, 86, 4, 4, "#4a4458"); rect(360, 86, 4, 4, "#4a4458");
        rect(336, 170, 42, 10, "#8f7a4a");
        // 挂毯
        rect(390, 48, 44, 70, "#8f2c28"); rect(396, 56, 32, 3, "#f0c75a"); rect(396, 100, 32, 3, "#f0c75a"); rect(410, 48, 4, 70, "#40291a");
        break;
      }
      case "startower": {
        // 星图
        ctx.save();
        ctx.translate(200, 110);
        ctx.strokeStyle = "rgba(180,200,255,0.32)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, 56, 22, t * 0.1, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, 30, 56, -t * 0.06, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 18; i++) {
          const a = i * 0.9 + t * 0.05;
          const r = 18 + (i % 5) * 9;
          ctx.fillStyle = i % 3 ? "rgba(220,230,255,0.8)" : "rgba(255,215,120,0.9)";
          ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r * 0.7, 2, 2);
        }
        ctx.restore();
        lightPool(200, 110, 90, "#9fb4ff", 0.10 + Math.sin(t * 1.5) * 0.02);
        // 望远镜
        rect(330, 190, 4, 32, "#4a4458"); rect(356, 196, 4, 28, "#4a4458");
        ctx.save(); ctx.translate(345, 190); ctx.rotate(-0.5);
        rect(-4, -5, 46, 10, "#5a5468"); rect(38, -7, 10, 14, "#8f8fb0");
        ctx.restore();
        // 星尘书
        rect(120, 196, 30, 10, "#4a4458"); rect(120, 194, 30, 3, "#8f8fb0");
        break;
      }
      case "warehouse": {
        // 木箱堆
        for (let i = 0; i < 3; i++) {
          const bx = 100 + (i % 2) * 62, by = 186 - Math.floor(i / 2) * 38;
          rect(bx, by, 56, 36, "#8f6b44"); rect(bx, by, 56, 3, "#b08a58");
          rect(bx + 24, by, 8, 36, "#6e5134"); rect(bx, by + 16, 56, 3, "#6e5134");
        }
        // 货架
        rect(300, 84, 130, 78, "#5e3c22");
        for (let row = 0; row < 2; row++) {
          const sy = 112 + row * 30;
          rect(303, sy, 124, 2, "#7d5230");
          for (let i = 0; i < 5; i++) { rect(308 + i * 24, sy - 16, 18, 16, ["#c9a36e", "#b08a58", "#8f6b44"][i % 3]); }
        }
        box(300, 84, 130, 78, "#40291a");
        // 油灯
        rect(460, 150, 3, 18, "#8f6424"); rect(456, 144, 11, 8, "#d9cfae");
        lightPool(461, 148, 44, "#ffd98a", 0.12);
        break;
      }
      default: break;
    }
  }

  // ---------- 室内精修：每个主题的第二层陈设（挂在主题道具之后、人物之前） ----------
  function drawInteriorExtras(def, t) {
    const theme = def.theme;
    switch (theme) {
      case "inn": {
        // 吧台酒瓶架 + 菜单板 + 吊灯 + 打盹的猫
        rect(322, 96, 130, 6, "#5e3c22");
        for (let i = 0; i < 7; i++) { rect(328 + i * 18, 82, 7, 14, ["#6fa8dc", "#79c66b", "#c8453a", "#d9a441"][i % 4]); rect(329 + i * 18, 79, 5, 3, "#d9cfae"); }
        rect(96, 44, 56, 40, "#40291a"); rect(100, 48, 48, 32, "#2e2418");
        text("菜 单", 124, 56, "#ffe9b8", 10, "center");
        for (let i = 0; i < 3; i++) rect(104, 62 + i * 7, 40 - i * 6, 1, "#b08a58");
        rect(296, 0, 2, 30, "#3a2a1e"); rect(284, 30, 26, 4, "#40291a"); rect(288, 34, 18, 6, "#ffe9a8");
        lightPool(297, 40, 70, "#ffd98a", 0.12);
        rect(322, 200, 18, 8, "#e8b04a"); rect(336, 198, 8, 6, "#e8b04a");
        rect(318, 202 + Math.round(Math.sin(t * 3) * 1), 5, 3, "#c98f33");
        break;
      }
      case "shop": {
        // 悬挂价签牌（轻摆）+ 收银钱箱
        for (let i = 0; i < 3; i++) {
          const sway = Math.round(Math.sin(t * 1.6 + i * 1.4) * 2);
          rect(150 + i * 90, 36, 1, 10, "#3a2a1e");
          rect(144 + i * 90 + sway, 46, 13, 10, "#f4ecd7"); box(144 + i * 90 + sway, 46, 13, 10, "#40291a");
          rect(147 + i * 90 + sway, 50, 7, 1, "#c8453a");
        }
        rect(438, 196, 26, 16, "#8f6424"); rect(438, 196, 26, 3, "#f0c75a"); rect(448, 200, 6, 2, "#8f6424");
        break;
      }
      case "forge": {
        // 风箱（缓慢压缩）+ 淬火桶蒸汽 + 挂具横杆
        const pump = Math.round(Math.abs(Math.sin(t * 1.2)) * 6);
        rect(60, 120, 40, 22, "#6e5134"); rect(60 + pump, 124, 36 - pump, 14, "#8a5a36");
        rect(98, 128, 8, 4, "#5e3c22");
        rect(104, 196, 30, 24, "#5e3c22"); rect(106, 200, 26, 18, "#3f5a6a");
        for (let i = 0; i < 3; i++) {
          const py = 200 - ((t * 12 + i * 14) % 36);
          ctx.globalAlpha = Math.max(0, (200 - py) / 40) * 0.5;
          ctx.fillStyle = "#dfeef2";
          ctx.beginPath(); ctx.arc(114 + i * 5, py, 3 + (i % 2) * 2, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
        rect(396, 78, 60, 3, "#5e3c22");
        for (let i = 0; i < 4; i++) { rect(402 + i * 14, 81, 2, 14, "#727c87"); rect(399 + i * 14, 95, 8, 5, "#8f6424"); }
        break;
      }
      case "potion": {
        // 晾草架（轻摆）+ 标本罐 + 天平
        rect(88, 60, 150, 3, "#5e3c22");
        for (let i = 0; i < 5; i++) {
          const sway = Math.round(Math.sin(t * 1.5 + i * 1.1) * 2);
          rect(98 + i * 26 + sway, 63, 1, 7, "#4d6b3a");
          rect(94 + i * 26 + sway, 70, 9, 7, "#6f9a4a");
        }
        rect(250, 178, 14, 18, "#a7c4b0"); rect(251, 182, 12, 10, "#79c66b"); rect(250, 176, 14, 3, "#d9cfae");
        rect(268, 182, 14, 14, "#a7c4b0"); rect(269, 186, 12, 8, "#8fd0ec"); rect(268, 180, 14, 3, "#d9cfae");
        rect(350, 176, 3, 20, "#8f6424"); rect(340, 172, 24, 2, "#c9963a");
        rect(338, 174, 6, 4, "#c9963a"); rect(360, 174, 6, 4, "#c9963a");
        break;
      }
      case "bakery": {
        // 悬挂面包篮（轻摆）+ 价目黑板
        for (let i = 0; i < 2; i++) {
          const sway = Math.round(Math.sin(t * 1.4 + i) * 2);
          rect(262 + i * 60 + sway, 40, 1, 9, "#3a2a1e");
          rect(254 + i * 60 + sway, 49, 17, 6, "#c9a36e");
          rect(256 + i * 60 + sway, 46, 13, 4, "#d9a441");
        }
        rect(96, 44, 58, 42, "#40291a"); rect(100, 48, 50, 34, "#2e2418");
        text("今日烘焙", 125, 56, "#ffe9b8", 10, "center");
        for (let i = 0; i < 2; i++) rect(104, 64 + i * 8, 42 - i * 8, 1, "#b08a58");
        break;
      }
      case "farm": {
        // 谷仓阁楼圆窗（暖光）+ 种子袋 + 锄头
        ctx.fillStyle = "#2a1c14"; ctx.beginPath(); ctx.arc(300, 76, 16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffd98a"; ctx.beginPath(); ctx.arc(300, 76, 12, 0, Math.PI * 2); ctx.fill();
        rect(288, 75, 24, 2, "#2a1c14"); rect(299, 64, 2, 24, "#2a1c14");
        rect(380, 196, 22, 26, "#e0d6b8"); rect(380, 196, 22, 3, "#f4ecd7"); rect(384, 192, 14, 5, "#c9bfa0");
        rect(408, 170, 3, 52, "#8f6b44"); rect(404, 166, 12, 5, "#727c87");
        break;
      }
      case "guild": {
        // 英雄盾徽 + 委托信箱
        rect(360, 44, 34, 38, "#c9963a"); box(360, 44, 34, 38, "#8f6424");
        rect(366, 50, 22, 26, "#8f2c28"); rect(372, 56, 10, 10, "#f0c75a");
        rect(300, 100, 24, 30, "#5e3c22"); rect(302, 102, 20, 24, "#40291a");
        rect(308, 96, 8, 4, "#c9a36e");
        break;
      }
      case "library": {
        // 地球仪 + 阅读区地毯
        rect(220, 178, 3, 26, "#5e3c22"); rect(212, 202, 20, 6, "#8a5a36");
        ctx.fillStyle = "#6fa8dc"; ctx.beginPath(); ctx.arc(221, 172, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#79c66b"; ctx.beginPath(); ctx.arc(217, 168, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(226, 176, 4, 0, Math.PI * 2); ctx.fill();
        rect(160, 210, 120, 10, "rgba(140,60,40,0.35)");
        break;
      }
      case "training": {
        // 训练纪录牌 + 跳马
        rect(240, 44, 64, 30, "#40291a"); rect(244, 48, 56, 22, "#2e2418");
        text("训练纪录", 272, 56, "#ffe9b8", 10, "center");
        rect(250, 62, 44, 1, "#b08a58");
        rect(150, 190, 26, 8, "#c9a36e"); rect(156, 198, 4, 22, "#6e5134"); rect(168, 198, 4, 22, "#6e5134");
        break;
      }
      case "spring": {
        // 竹丛 + 温泉蛋锅
        for (let i = 0; i < 3; i++) {
          const bx = 60 + i * 9, bh = 60 + i * 9;
          rect(bx, 190 - bh, 4, bh, i % 2 ? "#8fb45a" : "#6f9a4a");
          for (let n = 0; n < 3; n++) rect(bx - 3, 190 - bh + 8 + n * 12, 10, 2, "#8fb45a");
        }
        rect(330, 198, 22, 10, "#4e4238"); rect(333, 194, 16, 6, "#5c656e");
        rect(337, 192, 3, 3, "#f4ecd7"); rect(344, 191, 3, 3, "#f4ecd7");
        break;
      }
      case "studio": {
        // 吊扇（旋转）+ 奖杯架
        rect(240, 0, 2, 22, "#3a3d4e"); rect(230, 22, 22, 4, "#2a2c3a");
        ctx.save(); ctx.translate(241, 28); ctx.rotate(t * 4);
        for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI * 2 / 3); rect(0, -1, 22, 3, "#5a5e70"); }
        ctx.restore();
        rect(320, 60, 90, 4, "#5e3c22");
        for (let i = 0; i < 3; i++) { rect(330 + i * 28, 50, 10, 10, "#f0c75a"); rect(332 + i * 28, 46, 6, 4, "#fff6d6"); rect(329 + i * 28, 60, 12, 2, "#8f6424"); }
        break;
      }
      case "golden": {
        // 大天平 + 红毯台阶
        rect(260, 160, 4, 40, "#8f6424"); rect(244, 156, 36, 3, "#c9963a");
        for (const px of [244, 276]) { rect(px - 6, 159, 12, 2, "#c9963a"); rect(px - 4, 161, 2, 8, "#c9963a"); rect(px + 2, 161, 2, 8, "#c9963a"); rect(px - 6, 169, 12, 3, "#f0c75a"); }
        rect(180, 224, 200, 6, "#8f2c28"); rect(180, 224, 200, 1, "#f0c75a");
        break;
      }
      case "startower": {
        // 悬浮水晶（上下漂）+ 星盘底座
        const fy = 150 + Math.round(Math.sin(t * 1.8) * 4);
        rect(288, fy, 10, 14, "#9fe8ff"); rect(290, fy - 3, 6, 3, "#d0f2ff");
        ctx.globalAlpha = 0.35; rect(286, fy + 18, 14, 2, "#9fe8ff"); ctx.globalAlpha = 1;
        lightPool(293, fy + 7, 40, "#9fe8ff", 0.12);
        rect(220, 196, 40, 6, "#4a4458"); rect(232, 184, 16, 12, "#5a5468");
        break;
      }
      case "warehouse": {
        // 滑轮吊钩（轻摆）+ 记数板
        const hookSway = Math.round(Math.sin(t * 1.2) * 3);
        rect(220, 44, 2, 12, "#40291a"); rect(216, 56, 10, 6, "#8f6424");
        rect(220 + hookSway, 62, 1, 22, "#727c87");
        rect(217 + hookSway, 84, 7, 9, "#727c87"); box(217 + hookSway, 84, 7, 9, "#3f454e");
        rect(340, 60, 50, 36, "#40291a"); rect(344, 64, 42, 28, "#2e2418");
        for (let i = 0; i < 4; i++) rect(348, 68 + i * 6, 36 - i * 5, 1, "#b08a58");
        break;
      }
      default: break;
    }
  }

  // ---------- 室内氛围层：按主题补墙面 / 地面陈设（在人物与柜台之前绘制） ----------
  // 目标：让每栋建筑的室内不再是同一个空房间；但所有物件都复用 C 调色板 + 1px 描边，
  // 与首层外观、楼上剖面保持同一套画风。
  function drawInteriorDressing(def, decor, t) {
    const theme = def.theme;
    // 统一的壁灯：木托 + 暖光，避免每个房间只靠天花板灯
    const wallLamp = (lx, ly, color = "#ffd98a") => {
      rect(lx, ly, 2, 9, "#40291a");
      rect(lx - 3, ly + 8, 8, 3, "#3a2a1e");
      rect(lx - 2, ly + 9, 6, 4, color);
      rect(lx, ly + 10, 2, 2, "#fff6d6");
      lightPool(lx + 1, ly + 12, 46, color, 0.09);
    };
    // 地面小地毯：梯形透视，区分每间店的主色
    const rug = (x, w, c1, c2) => {
      ctx.fillStyle = "rgba(20,14,10,0.25)";
      ctx.beginPath(); ctx.moveTo(x + 14, 210); ctx.lineTo(x + w - 14, 210); ctx.lineTo(x + w - 6, 222); ctx.lineTo(x + 6, 222); ctx.closePath(); ctx.fill();
      ctx.fillStyle = c1;
      ctx.beginPath(); ctx.moveTo(x + 16, 211); ctx.lineTo(x + w - 16, 211); ctx.lineTo(x + w - 9, 220); ctx.lineTo(x + 9, 220); ctx.closePath(); ctx.fill();
      ctx.fillStyle = c2;
      ctx.beginPath(); ctx.moveTo(x + 26, 214); ctx.lineTo(x + w - 26, 214); ctx.lineTo(x + w - 18, 218); ctx.lineTo(x + 18, 218); ctx.closePath(); ctx.fill();
      rect(x + 9, 220, w - 18, 1, c2);
      for (let i = x + 10; i < x + w - 10; i += 6) rect(i, 221, 2, 1, "rgba(255,244,214,0.22)");
    };
    switch (theme) {
      case "inn": {
        // 鹿角标本 + 挂着的蒜串 + 壁灯 + 地毯
        rect(252, 50, 3, 18, C.bone2); rect(249, 54, 9, 2, C.bone1); rect(249, 60, 7, 2, C.bone1);
        rect(262, 54, 9, 2, C.bone1); rect(262, 60, 7, 2, C.bone1); rect(253, 46, 1, 5, C.woodDark);
        for (let i = 0; i < 4; i++) { rect(214 + i * 6, 66, 4, 5, "#e8dcc0"); rect(215 + i * 6, 71, 2, 3, "#c9bfa0"); }
        rect(210, 58, 1, 9, C.woodDark); rect(210, 62, 26, 1, C.woodDark);
        // 右侧墙上酒架
        rect(376, 100, 80, 4, C.wood2);
        for (let i = 0; i < 5; i++) { rect(382 + i * 15, 90, 7, 10, ["#6fa8dc", "#79c66b", "#c8453a", "#d9a441", "#8fd0ec"][i]); rect(383 + i * 15, 88, 5, 2, C.cloth); }
        wallLamp(300, 108);
        rug(296, 120, "#6e4030", "#8a5040");
        break;
      }
      case "shop": {
        // 矮展示台 + 挂秤 + 地毯
        rect(170, 178, 96, 5, C.plank); rect(174, 183, 4, 28, C.wood2); rect(258, 183, 4, 28, C.wood2);
        for (let i = 0; i < 4; i++) { rect(180 + i * 22, 170, 12, 8, ["#c8453a", "#d9a441", "#6fa8dc", "#79c66b"][i]); rect(182 + i * 22, 168, 8, 2, C.cloth); }
        rect(300, 106, 2, 10, C.woodDark); rect(292, 116, 18, 2, C.brass1);
        rect(292, 118, 7, 7, C.brass1); rect(303, 118, 7, 7, C.brass1);
        wallLamp(252, 100, "#ffe1a0");
        rug(176, 100, "#6e5436", "#8a6a44");
        break;
      }
      case "forge": {
        // 墙上盾牌 + 挂钳 + 煤堆
        rect(244, 88, 44, 8, C.woodDark);
        rect(250, 78, 32, 26, C.iron2); box(250, 78, 32, 26, C.iron1);
        rect(258, 84, 16, 12, C.brass1); rect(264, 88, 4, 4, C.iron0);
        for (let i = 0; i < 3; i++) { rect(248 + i * 14, 96, 3, 14, C.iron1); rect(246 + i * 14, 108, 7, 4, C.iron2); }
        rect(122, 214, 26, 10, "#2a2622");
        for (let i = 0; i < 5; i++) blob(126 + i * 5, 220 - (i % 2), 3, 2, i % 2 ? "#4e4238" : "#3a342e");
        wallLamp(304, 104, "#ffb36a");
        rug(160, 76, "#5a3a2a", "#6e4834");
        break;
      }
      case "potion": {
        // 草药挂帘 + 药瓶壁架 + 研钵台
        rect(178, 48, 1, 14, C.woodDark); rect(178, 62, 96, 2, C.wood2);
        for (let i = 0; i < 7; i++) {
          const sway = Math.round(Math.sin(t * 1.4 + i) * 1);
          rect(184 + i * 13 + sway, 64, 1, 8, "#4d6b3a");
          rect(181 + i * 13 + sway, 72, 7, 6, ["#6f9a4a", "#557a3c", "#8fb45a"][i % 3]);
        }
        rect(226, 96, 74, 4, C.wood2);
        for (let i = 0; i < 5; i++) { rect(232 + i * 14, 84, 8, 12, ["#79c66b", "#8fd0ec", "#d69aff", "#ffb07a", "#c8453a"][i]); rect(233 + i * 14, 82, 6, 2, C.cloth); }
        // 左侧墙上的草药标本挂框
        rect(112, 92, 40, 30, C.wood2); rect(115, 95, 34, 24, "#d8c898");
        blob(123, 106, 5, 6, "#557a3c"); rect(122, 112, 2, 6, "#8f6b44");
        rect(134, 101, 10, 2, "#8f6b44"); rect(134, 107, 8, 2, "#b08a58"); rect(134, 113, 10, 1, "#b08a58");
        // 草药木桶（放在坩埚右侧，避让开火口）
        rect(238, 194, 26, 30, C.wood1); rect(238, 194, 26, 3, C.plank); rect(236, 202, 30, 2, C.wood2); rect(236, 214, 30, 2, C.wood2);
        blob(249, 190, 12, 5, "#4d6b3a"); blob(244, 186, 6, 4, "#6f9a4a"); blob(255, 187, 6, 4, "#8fb45a");
        wallLamp(300, 104, "#bfe8c8");
        rug(150, 76, "#3d4f45", "#4d6b5a");
        break;
      }
      case "bakery": {
        // 面粉罐壁架 + 擀面杖 + 挂布
        rect(238, 74, 58, 4, C.wood2);
        for (let i = 0; i < 4; i++) { rect(242 + i * 14, 62, 10, 12, "#e0d6b8"); rect(243 + i * 14, 60, 8, 2, "#f4ecd7"); rect(244 + i * 14, 66, 6, 3, "#c9bfa0"); }
        rect(232, 96, 3, 26, C.wood2); rect(258, 96, 3, 26, C.wood2); rect(230, 94, 34, 3, C.wood1);
        rect(244, 128, 2, 9, "#d9a441"); rect(242, 137, 7, 7, "#c98f33");
        // 挂在墙钩上的擀面杖
        rect(212, 106, 2, 10, C.woodDark);
        rect(200, 118, 30, 4, "#e0cfa8"); rect(196, 117, 5, 6, C.wood2); rect(231, 117, 5, 6, C.wood2);
        wallLamp(300, 100, "#ffd98a");
        rug(178, 104, "#6e4a30", "#8a6040");
        break;
      }
      case "farm": {
        // 墙上镰刀 + 干草堆 + 木桶
        rect(252, 52, 46, 4, C.wood2);
        rect(258, 58, 3, 22, C.wood1);
        ctx.save(); ctx.strokeStyle = C.iron1; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(266, 80, 14, -1.2, 0.9); ctx.stroke();
        ctx.restore();
        for (let i = 0; i < 3; i++) rect(300, 58 + i * 9, 3, 6, C.iron2);
        rect(178, 196, 30, 16, C.thatch1); rect(180, 190, 26, 7, C.thatch0); rect(196, 198, 3, 14, C.thatch2);
        rect(240, 192, 14, 30, C.wood1); rect(240, 192, 14, 3, C.plank); rect(238, 200, 18, 2, C.wood2); rect(238, 210, 18, 2, C.wood2);
        wallLamp(300, 104, "#ffdb8a");
        break;
      }
      case "guild": {
        // 交叉双剑 + 长凳 + 木箱
        rect(238, 52, 3, 40, C.iron1); rect(270, 52, 3, 40, C.iron1);
        rect(250, 84, 14, 4, C.brass1);
        rect(240, 92, 14, 4, C.woodDark); rect(260, 92, 14, 4, C.woodDark);
        rect(180, 206, 58, 5, C.wood1); rect(184, 211, 4, 14, C.wood2); rect(230, 211, 4, 14, C.wood2);
        rect(226, 186, 24, 20, C.plank); box(226, 186, 24, 20, C.wood2);
        wallLamp(244, 100, "#ffd08a");
        rug(170, 72, "#5e3a2a", "#7a4a34");
        break;
      }
      case "library": {
        // 立式书柜 + 墙面星图 + 烛台
        rect(262, 74, 4, 150, C.wood2); rect(326, 74, 4, 150, C.wood2);
        rect(266, 74, 60, 4, C.wood2); rect(266, 106, 60, 3, C.wood2); rect(266, 138, 60, 3, C.wood2);
        for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) {
          const bh = 14 - (i % 3) * 3;
          rect(270 + i * 11, 100 + r * 32 - bh, 7, bh, ["#c8453a", "#6fa8dc", "#79c66b", "#d9a441", "#b99ade"][(i + r) % 5]);
        }
        rect(266, 146, 60, 3, C.wood2);
        rect(236, 70, 3, 8, C.woodDark); rect(233, 64, 9, 6, "#f0e6c0");
        rect(250, 70, 3, 8, C.woodDark); rect(247, 64, 9, 6, "#f0e6c0");
        wallLamp(300, 160, "#ffd98a");
        rug(158, 112, "#5a2e26", "#7a3e32");
        break;
      }
      case "training": {
        // 木人靶 + 沙地脚印 + 负重石
        rect(168, 96, 42, 4, C.wood2); rect(172, 100, 3, 18, C.wood1); rect(196, 100, 3, 18, C.wood1);
        rect(174, 118, 26, 20, "#c9a36e"); rect(180, 122, 14, 4, C.red);
        rect(178, 138, 18, 4, C.wood2); rect(184, 142, 5, 20, C.wood2);
        rect(226, 192, 16, 14, C.rock1); rect(222, 204, 24, 4, C.rock2);
        for (let i = 0; i < 8; i++) rect(150 + i * 12, 218 - (i % 3), 6, 2, "rgba(90,68,41,0.35)");
        rect(112, 60, 26, 34, "#8f2c28"); rect(116, 66, 18, 2, "#f0c75a"); rect(116, 80, 18, 2, "#f0c75a");
        wallLamp(300, 150, "#ffb36a");
        break;
      }
      case "spring": {
        // 吊纸灯 + 温泉石组 + 木桶
        for (let i = 0; i < 3; i++) {
          const lx = 170 + i * 56, sway = Math.round(Math.sin(t + i) * 1);
          rect(lx, 0, 1, 26 + i * 4, "#3a2a1e");
          rect(lx - 7, 26 + i * 4, 15, 12, "#efe3c8"); rect(lx - 5, 29 + i * 4, 11, 6, "#ffd98a");
          lightPool(lx, 34 + i * 4, 36, "#ffd98a", 0.08);
        }
        for (let i = 0; i < 4; i++) blob(226 + i * 15, 216, 9, 6, i % 2 ? C.rock1 : C.rock2);
        rect(232, 196, 12, 4, C.rock0); rect(250, 190, 10, 4, C.rock0);
        rect(300, 202, 18, 6, C.wood1); rect(300, 202, 18, 2, C.plank); rect(304, 208, 3, 10, C.wood2); rect(312, 208, 3, 10, C.wood2);
        break;
      }
      case "studio": {
        // 海报墙 + 卡带架 + 盆栽 + 地毯
        rect(232, 34, 26, 34, "#3a3d4e"); rect(236, 38, 18, 16, "#d9a441"); rect(236, 56, 18, 3, "#8fd0ec");
        rect(262, 40, 18, 26, "#2a2c3a"); rect(265, 43, 12, 12, "#79b9d1"); rect(265, 57, 12, 2, "#cfe8ff");
        rect(270, 96, 28, 4, "#5e3c22");
        for (let i = 0; i < 2; i++) rect(274 + i * 11, 88, 7, 8, ["#c8453a", "#6fa8dc"][i]);
        rect(268, 178, 8, 26, "#8a5a36"); rect(266, 204, 12, 20, "#7a3a2a");
        blob(272, 172, 10, 8, C.grass2); blob(266, 168, 6, 5, C.grass1); blob(278, 168, 6, 5, C.grass0);
        wallLamp(300, 118, "#a8e0ff");
        rug(176, 104, "#3a4052", "#4a5268");
        break;
      }
      case "golden": {
        // 金柱 + 肖像画 + 金币袋
        rect(190, 34, 10, 190, C.brass2); rect(192, 34, 6, 190, C.brass1);
        rect(190, 34, 10, 6, C.brass0); rect(190, 218, 10, 6, C.brass0);
        rect(230, 52, 54, 62, C.brass1); rect(234, 56, 46, 54, "#3a2f24");
        rect(246, 66, 22, 30, "#8f7a4a"); rect(252, 74, 10, 12, "#c9a36e"); rect(236, 100, 42, 6, C.brass0);
        for (let i = 0; i < 3; i++) { rect(196 + i * 12, 200, 10, 8, C.brass0); rect(198 + i * 12, 194, 6, 6, C.cloth); }
        wallLamp(300, 130, "#ffe9a8");
        rug(206, 120, "#7a2a26", "#8f2c28");
        break;
      }
      case "startower": {
        // 星座挂图 + 星尘书架 + 浮空烛
        rect(258, 46, 64, 62, "#1c2238"); box(258, 46, 64, 62, "#3a4370");
        for (let i = 0; i < 10; i++) {
          const sx = 266 + (i * 37) % 48, sy = 54 + (i * 23) % 46;
          rect(sx, sy, i % 4 ? 1 : 2, 1, i % 3 ? "#dfe8ff" : "#ffd98a");
        }
        ctx.save(); ctx.strokeStyle = "rgba(160,190,255,0.35)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(270, 70); ctx.lineTo(286, 60); ctx.lineTo(300, 78); ctx.lineTo(314, 66); ctx.stroke();
        ctx.restore();
        rect(332, 150, 46, 4, "#4a4458");
        for (let i = 0; i < 4; i++) rect(336 + i * 10, 136, 7, 14, ["#4a4458", "#5a5468", "#3a3450", "#46405e"][i]);
        const fy = 120 + Math.round(Math.sin(t * 1.6) * 3);
        rect(304, fy, 4, 8, "#ffe9a8"); lightPool(306, fy + 4, 30, "#ffd98a", 0.10);
        break;
      }
      case "warehouse": {
        // 绳圈 + 麻袋 + 油灯
        ctx.save(); ctx.strokeStyle = "#a07a4a"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(246, 92, 12, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(246, 92, 6, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        rect(232, 176, 24, 34, C.cloth); rect(232, 176, 24, 3, C.clothShade); rect(238, 170, 12, 7, C.clothShade);
        rect(232, 194, 24, 2, C.clothShade);
        rect(260, 190, 22, 22, C.cloth); rect(260, 190, 22, 3, C.clothShade); rect(266, 184, 10, 7, C.clothShade);
        rect(260, 202, 22, 2, C.clothShade);
        rect(300, 196, 16, 12, "#5e3c22"); rect(300, 196, 16, 2, C.plank);
        rect(244, 140, 2, 8, "#40291a"); rect(240, 148, 10, 8, "#d9cfae");
        lightPool(245, 152, 34, "#ffd98a", 0.08);
        break;
      }
      default: break;
    }
  }

  function drawStreetDepth(cam) {
    // 前沿人行道：路缘 + 花坛，最前一排的行人脚部会被半遮（HD-2D 式前后遮挡）
    rect(cam, 250, BW, 2, C.stoneDark);
    rect(cam, 252, BW, 1, shade(C.stone1, 0.9));
    for (let px = Math.floor(cam / 170) * 170 + 60; px < cam + BW; px += 170) {
      rect(px, 253, 30, 14, C.stone1);
      rect(px, 253, 30, 2, shade(C.stone1, 1.18));
      rect(px, 265, 30, 2, C.stoneDark);
      rect(px + 3, 256, 24, 3, C.dirtDark);
      blob(px + 15, 251, 13, 5, C.grass2);
      blob(px + 8, 249, 5, 3, "#f2a0b8");
      blob(px + 15, 248, 5, 3, "#f3e27a");
      blob(px + 22, 249, 5, 3, "#e88ab0");
      blob(px + 15, 246, 4, 2, C.grass0);
    }
  }
  // 节日装饰：固定节拍触发的街头灯笼 / 彩旗 / 摊位（纯表现，不参与碰撞）
  function drawBunting(x1, y1, x2, y2) {
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = Math.round(x1 + (x2 - x1) * t);
      const y = Math.round(y1 + (y2 - y1) * t + Math.sin(t * Math.PI) * 4);
      rect(x, y, 1, 1, "#b8945a");
      if (i < n) {
        const col = i % 3 === 0 ? "#c8453a" : i % 3 === 1 ? "#ffd75a" : "#5a9ac8";
        rect(x, y + 1, 4, 3, col);
      }
    }
  }
  function drawStall(x, ground, color) {
    rect(x - 14, ground - 4, 28, 4, C.wood2);
    rect(x - 12, ground - 16, 24, 12, "rgba(30,20,14,0.28)");
    rect(x - 13, ground - 18, 26, 3, color);
    rect(x - 13, ground - 18, 26, 1, "rgba(255,255,255,0.22)");
    for (let i = 0; i < 5; i++) rect(x - 13 + i * 5, ground - 18, 2, 3, "#f0e2c0");
    rect(x - 11, ground - 6, 6, 4, C.wood1);
    rect(x, ground - 7, 8, 5, C.plank);
    rect(x - 2, ground - 11, 4, 4, "#ffd75a");
  }
  function drawFestivalDecor() {
    const ev = game.town.event;
    if (!ev) return;
    const festive = ev.id === "lantern" || ev.id === "harvest" || ev.id === "market";
    if (!festive) return;
    const night = clamp((game.dayClock / 120 - 0.72) / 0.28, 0, 1);
    // 灯笼：挂在沿街灯杆上，夜里光晕更亮；尺寸加大到 5×6，远看也能认出是红灯笼
    for (const x of [150, 468, 640, 780, 982, 1458, 1970, 2160, 2540, 2920, 3110, 3478]) {
      const sway = Math.round(Math.sin(game.time * 1.4 + x * 0.03));
      rect(x + sway, 164, 1, 8, "#6a4a2a");
      rect(x - 2 + sway, 172, 5, 6, "#c8453a");
      rect(x - 2 + sway, 172, 5, 1, "#ffd75a");
      rect(x - 2 + sway, 177, 5, 1, "#ffd75a");
      rect(x - 1 + sway, 178, 3, 1, "#c8453a");
      rect(x + sway, 179, 1, 3, "#ffd75a");
      lightPool(x + sway, 175, 12 + night * 12, "#ffb15a", 0.09 + night * 0.18);
    }
    if (ev.id === "market" || ev.id === "harvest") {
      for (const x of [180, 400, 620, 840, 1060, 1280, 1500, 1720, 1940, 2160, 2380, 2600, 2820, 3040, 3260]) {
        drawStall(x, 198, ev.id === "harvest" ? "#d8a24a" : "#a8453a");
        drawBunting(x + 14, 164, x + 180, 168);
      }
    }
  }
  // 右下时计：市日 + 一天中的时段进度（16 点环形刻度），不挡中央提示与底部键位条
  function drawTownClock() {
    if (game.mode !== "town") return;
    const p = clamp((game.dayClock || 0) / 120, 0, 1);
    const fest = !!TOWN_EVENTS.find(item => item.id === game.town.event?.id)?.festival;
    const x = 398, y = 220, w = 76, h = 30;
    plate(x, y, w, h);
    if (fest) box(x + 1, y + 1, w - 2, h - 2, C.brass0);
    const cx = x + 12, cy = y + 15, r = 10;
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + (i / 16) * Math.PI * 2;
      const dx = Math.round(Math.cos(a) * r), dy = Math.round(Math.sin(a) * r);
      rect(cx + dx - 1, cy + dy - 1, 2, 2, i / 16 <= p ? (fest ? "#ffe3a0" : "#ffd75a") : "#3a2c20");
    }
    if (p >= 0.7 || p < 0.06) { rect(cx - 2, cy - 2, 5, 4, "#dfe8ff"); rect(cx + 1, cy - 1, 2, 2, "#2a2440"); }
    else { rect(cx - 2, cy - 2, 5, 4, "#ffd75a"); rect(cx - 1, cy - 1, 2, 2, "#fff6d0"); }
    const label = p < 0.06 ? "黎明" : p < 0.5 ? "白昼" : p < 0.7 ? "黄昏" : "夜晚";
    text("市日", x + w - 5, y + 3, fest ? "#ffe3a0" : C.uiMuted, 12, "right");
    text(label, x + w - 5, y + 15, C.uiText, 12, "right");
  }
  function drawTown() {
    const cam = Math.round((game.mode === "title" ? 620 + Math.sin(game.time * 0.08) * 120 : game.cameraX) / PX);
    const phase = clamp((game.dayClock || 0) / 120, 0, 1);
    drawSky(phase);
    celestial(phase);
    drawCloudBands(cam, phase);
    tile(mountainSheet("far"), cam * 0.04);
    tile(mountainSheet("mid"), cam * 0.07);
    mountainHaze(phase);
    tile(mountainSheet("near"), cam * 0.10);
    tile(forestLayer(), cam * 0.2);
    // 夜间压色：让山林一起沉进冷蓝，不再保持白天的灰绿
    const nw = nightWeight(phase);
    if (nw > 0) {
      const ng = ctx.createLinearGradient(0, 50, 0, 236);
      ng.addColorStop(0, "rgba(14,22,48,0)");
      ng.addColorStop(0.4, `rgba(14,22,48,${0.3 * nw})`);
      ng.addColorStop(1, `rgba(14,22,48,${0.2 * nw})`);
      ctx.fillStyle = ng;
      ctx.fillRect(0, 50, BW, 186);
    }
    ctx.save();
    ctx.translate(-cam, 0);
    ctx.drawImage(townLayer(), 0, 0);
    drawTownSites();
    drawFestivalDecor();   // 节日装饰：灯笼 / 彩旗 / 摊位，画在建筑之后、行人之前
    drawHunterDecor(cam, phase);   // 猎人公会：任务板 / 兽骨图腾 / 旗帜 / 火盆
    // 2.5D 纵深：街上所有会动的人按 z 从远到近排序绘制，前后站位不会穿模
    const actors = [];
    for (const customer of game.customers) actors.push({ z: customer.z || 0, draw: () => drawCustomer(customer) });
    for (const adv of game.town.adventurers) if (adv.state === "idle") actors.push({ z: adv.z || 0, draw: () => drawAdventurer(adv) });
    for (const resident of game.town.residents) actors.push({ z: resident.z || 0, draw: () => drawResident(resident) });
    for (const npc of NPC_DEFS) {
      const partnered = game.town.social.partnerId === npc.id;
      const npcX = partnered ? game.town.social.partnerX : npc.x;
      const label = partnered ? `${npc.name} ♥♥ 伴侣` : `${npc.name} ♥${game.relations[npc.id]?.affinity || 0}`;
      const npcZ = npc.z !== undefined ? npc.z : ((npc.x % 5) - 2) * 9;
      actors.push({ z: npcZ, draw: () => drawAdventurer({ cls: npc.cls, npcId: npc.id, x: npcX, z: npcZ, dir: partnered ? (game.player.x >= npcX ? 1 : -1) : npc.id === "mina" ? -1 : 1, walk: partnered ? game.time * 4 : 0 }, label) });
    }
    if (game.mode !== "title") actors.push({ z: game.player.z || 0, draw: () => drawPlayer(game.player) });
    actors.sort((a, b) => a.z - b.z);
    for (const actor of actors) actor.draw();
    drawStreetDepth(cam);   // 前沿路缘与花坛：半遮最前一排的行人（HD-2D 前后遮挡）
    if (game.wedding) drawWeddingAltar();
    if (vfxReady()) window.PixelVfx.draw(ctx, cam);
    drawWorldParticles();
    ctx.restore();
    drawTownEffects(cam);
    if (game.wedding) drawWeddingBanner();
  }
  // ---------- 猎人公会：城镇装饰 ----------
  function drawBanner(x, y, w, h, cloth, dark, trim) {
    const sway = Math.round(Math.sin(game.time * 1.6 + x) * 1);
    rect(x - 3, y, w + 6, 2, C.wood2);            // 横杆
    rect(x - 2, y - 1, 2, 4, C.brass1);
    rect(x + w, y - 1, 2, 4, C.brass1);
    for (let i = 0; i < h; i += 4) {
      const ox = Math.round(Math.sin(game.time * 1.8 + i * 0.22) * 0.8) + Math.round(sway * (i / h));
      rect(x + ox, y + 2 + i, w, 4, i % 8 < 4 ? cloth : dark);
    }
    rect(x + 2, y + 4, 1, h - 8, trim);
    rect(x + w - 3, y + 4, 1, h - 8, trim);
    // 兽骨头骨徽记
    rect(x + 4, y + 10, 5, 5, C.bone1);
    rect(x + 5, y + 11, 1, 1, C.cave0); rect(x + 7, y + 11, 1, 1, C.cave0);
    rect(x + 5, y + 13, 3, 1, C.bone2);
    // 燕尾与骨珠
    rect(x + sway, y + h, 3, 2, cloth); rect(x + w - 3 + sway, y + h, 3, 2, cloth);
    rect(x + 3 + sway, y + h + 2, 2, 2, C.bone1);
    rect(x + w - 4 + sway, y + h + 2, 2, 2, C.bone1);
  }
  function drawHunterDecor(cam, phase) {
    // 三面公会旗：挂在建筑右侧的空白端墙上，避开树冠与门窗
    drawBanner(184, 150, 13, 40, "#4f6038", "#354426", "#d9a441");
    drawBanner(424, 146, 13, 42, "#8a3f28", "#5e2a1c", "#e0b060");
    drawBanner(606, 152, 13, 38, "#3f4c50", "#2a3336", "#b9a06a");

    // 地下城拱门上的巨型兽骨双角：镇口最像“怪物猎人”的地标
    for (const side of [-1, 1]) {
      const hx = side < 0 ? 806 : 968;
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        const x = hx + side * Math.round(Math.sin(t * 1.5) * 11) + (side < 0 ? -3 : 0);
        const y = 124 - Math.round(i * 2.6);
        rect(x, y, 3, 3, i % 3 === 0 ? C.bone0 : C.bone1);
        if (i % 3 === 0) rect(x + 1, y + 1, 1, 1, C.bone2);
      }
      // 角根皮革绑带
      rect(hx - (side < 0 ? 4 : 0), 118, 7, 3, C.leather1);
      rect(hx - (side < 0 ? 4 : 0), 121, 7, 1, C.leather2);
      rect(hx - (side < 0 ? 3 : 0), 119, 1, 1, C.brass1);
    }
    // 门楣上的兽骨护符
    rect(884, 120, 6, 6, C.bone1);
    rect(885, 122, 1, 2, C.cave0); rect(888, 122, 1, 2, C.cave0);
    rect(883, 118, 2, 3, C.bone0); rect(889, 118, 2, 3, C.bone0);
    rect(884, 126, 6, 1, C.leather1);

    // 公会任务板：两块兽骨钉 + 红蜡印的委托单
    const bx = 705, gy = TOWN_GROUND;
    rect(bx + 2, gy - 2, 4, 3, C.woodDark);
    rect(bx + 34, gy - 2, 4, 3, C.woodDark);
    rect(bx - 2, gy - 32, 42, 32, C.wood2);
    rect(bx, gy - 30, 38, 28, "#6a4a2c");
    rect(bx, gy - 30, 38, 2, C.wood0);
    for (let i = 0; i < 5; i++) rect(bx + 4 + i * 7, gy - 27, 1, 23, "rgba(40,26,14,.35)");
    rect(bx + 5, gy - 26, 12, 10, "#cdbb92");
    rect(bx + 20, gy - 25, 13, 12, "#d8c8a0");
    rect(bx + 6, gy - 24, 10, 1, "#8a7a5a");
    rect(bx + 6, gy - 21, 8, 1, "#8a7a5a");
    rect(bx + 21, gy - 22, 11, 1, "#8a7a5a");
    rect(bx + 21, gy - 19, 9, 1, "#8a7a5a");
    rect(bx + 14, gy - 23, 2, 2, "#a03a32");
    rect(bx + 28, gy - 24, 2, 2, "#a03a32");
    // 顶部的兽骨头骨与獠牙
    rect(bx + 16, gy - 35, 6, 4, C.bone1);
    rect(bx + 17, gy - 34, 1, 1, C.cave0); rect(bx + 20, gy - 34, 1, 1, C.cave0);
    rect(bx + 15, gy - 38, 2, 4, C.bone0); rect(bx + 21, gy - 38, 2, 4, C.bone0);

    // 兽骨图腾：叠骨 + 双角 + 羽饰，路口的地标
    const tx = 1012;
    rect(tx + 3, gy - 2, 4, 3, C.woodDark);
    rect(tx, gy - 32, 10, 32, C.bone2);
    rect(tx + 1, gy - 32, 8, 3, C.bone1);
    rect(tx - 4, gy - 28, 18, 5, C.bone1);
    rect(tx + 2, gy - 27, 2, 2, C.cave0); rect(tx + 8, gy - 27, 2, 2, C.cave0);
    rect(tx + 4, gy - 30, 4, 2, C.bone0);
    rect(tx - 1, gy - 23, 12, 2, C.bone0);
    rect(tx - 5, gy - 40, 2, 9, C.bone1); rect(tx + 10, gy - 42, 2, 11, C.bone1);
    rect(tx - 6, gy - 41, 4, 2, C.bone0); rect(tx + 9, gy - 43, 4, 2, C.bone0);
    rect(tx - 9, gy - 36, 2, 7, "#a8552f");
    rect(tx + 13, gy - 38, 2, 8, "#5b6b45");
    rect(tx - 9, gy - 37, 2, 2, C.brass1); rect(tx + 13, gy - 39, 2, 2, C.brass1);

    // 街边火盆：暖光锚点
    const fx = 668;
    rect(fx - 5, gy - 6, 14, 5, C.stone2);
    rect(fx - 3, gy - 9, 10, 3, C.stone1);
    rect(fx - 1, gy - 10, 6, 2, "#1a130e");
    const flick = Math.sin(game.time * 9) > 0 ? 1 : 0;
    rect(fx + 1, gy - 14 - flick, 3, 4 + flick, C.ember1);
    rect(fx + 2, gy - 17 - flick, 1, 4, C.ember2);
    lightPool(fx + 2, gy - 12, 24, "#ff9a4a", 0.13);
  }
  // 镜头前缘的暗色草丛：屏幕空间，微微飘动
  function drawForegroundFoliage(cam) {
    const t = game.time;
    ctx.save();
    for (const side of [0, 1]) {
      const base = side ? BW - 2 : 2;
      const dir = side ? -1 : 1;
      for (let i = 0; i < 12; i++) {
        const x = base + dir * (i * 5 + (i % 3) * 2);
        const h = 14 + ((i * 17) % 18);
        const sway = Math.round(Math.sin(t * 1.3 + i * 0.7) * 1.5);
        const y = BH - 12 - h;
        rect(x + sway, y, 2, h, i % 3 ? "#1d2a1e" : "#243424");
        if (i % 4 === 0) rect(x + sway - 1, y + 2, 4, 2, "#2c3d28");
      }
      // 两片大蕨叶，压住画面角
      for (let k = 0; k < 5; k++) {
        const x = base + dir * (k * 3);
        const y = BH - 18 - k * 3;
        rect(x, y, 7 + k * 2, 2, k % 2 ? "#1a2519" : "#22301f");
      }
    }
    ctx.restore();
  }
  // 远处掠过的飞龙剪影：每隔半分钟一次，先看见影子再听见风
  function drawWyvernSky(cam) {
    const cycle = 34;
    const t = game.time % cycle;
    if (t > 15) return;
    const p = t / 15;
    const dir = 1;
    const x = Math.round(-34 + p * 548);
    const y = Math.round(48 + Math.sin(p * 3.1) * 7);
    const flap = Math.sin(game.time * 7) > 0 ? 0 : 4;
    ctx.save();
    ctx.globalAlpha = 0.42;
    const ink = "#151a18";
    rect(x, y, 10, 3, ink);
    rect(x + 8, y - 1, 6, 3, ink);          // 头颈
    rect(x + 13, y - 2, 2, 2, ink);         // 角
    rect(x + 14, y + 1, 3, 1, ink);         // 吻
    rect(x - 6, y - 1, 7, 1, ink);          // 尾
    rect(x - 9, y, 3, 1, ink);
    // 双翼：向上拍时展开成斜线，向下拍时压低
    for (const wy of [-1, 1]) {
      const lift = wy < 0 ? -flap : flap;
      for (let i = 0; i < 9; i++) {
        const wx = x + 4 + i * 2 * (wy < 0 ? -1 : 1);
        const yy = y + 1 + Math.round(i * (wy < 0 ? -0.55 : 0.55)) + lift;
        rect(wx, yy, 2, 1, ink);
      }
    }
    ctx.restore();
  }
  function drawTownEffects(cam) {
    drawSmoke(170 - cam, 96, 0.5);
    drawSmoke(605 - cam, 92, 0.6);
    drawForegroundFoliage(cam);
    drawWyvernSky(cam);
    for (let i = 0; i < 3; i++) drawSpark(536 - cam, 222, i);
    const phase = game.dayClock / 120;
    const night = phase > 0.72 ? (phase - 0.72) / 0.28 : 0;
    const dusk = phase > 0.55 ? Math.min(1, (phase - 0.55) / 0.17) * 0.5 : 0;
    if (dusk > 0) { ctx.fillStyle = `rgba(120,70,40,${dusk * 0.12})`; ctx.fillRect(0, 0, BW, BH); }
    if (night > 0) { ctx.fillStyle = `rgba(30,28,80,${night * 0.24})`; ctx.fillRect(0, 0, BW, BH); }
    // 白天阳光斜射，缓慢移动的光柱
    if (phase < 0.55) {
      const strength = 1 - phase / 0.55;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 3; i++) {
        const bx = 40 + i * 172 - ((cam * 0.06 + game.time * 5) % 172);
        ctx.fillStyle = `rgba(255,214,150,${0.05 * strength})`;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + 42, 0);
        ctx.lineTo(bx + 96, 226);
        ctx.lineTo(bx + 30, 226);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    if (phase > 0.6) {
      const glow = Math.min(1, (phase - 0.6) / 0.15);
      ctx.globalAlpha = glow;
      for (const [wx, wy] of TOWN_WINDOWS) {
        rect(wx - cam + 1, wy + 1, 7, 7, C.glassLit); rect(wx - cam + 10, wy + 10, 7, 7, C.glassLit);
        ctx.globalAlpha = glow;
        lightPool(wx - cam + 8, wy + 8, 26, "#ffd98a", 0.16 * glow);
      }
      ctx.globalAlpha = 1;
    }
    // 地下城入口：洞口里的紫色漩涡
    const gx = 848 - cam;
    ctx.fillStyle = "rgba(180,140,255,0.22)";
    ctx.fillRect(gx, 185, 52, 40);
    for (let i = 0; i < 6; i++) {
      const wobble = Math.round(Math.sin(game.time * 3 + i * 1.1) * 3);
      rect(gx + 3 + i * 8 + (wobble >> 1), 188 + Math.abs(wobble), 3, 34 - Math.abs(wobble) * 2, C.portalTown);
    }
    rect(gx + 20 + Math.round(Math.sin(game.time * 2) * 8), 196, 4, 18, "#e6dcff");
    drawTorch(807 - cam, 190); drawTorch(939 - cam, 190);
    // 地面草簇与小花，让街面更有生气
    for (let i = 0; i < 42; i++) {
      const sx = 30 + i * 71 - cam;
      if (sx < -8 || sx > BW + 8) continue;
      const sway = Math.round(Math.sin(game.time * 1.6 + i) * 0.6);
      const gy = 232 + (i % 4);
      rect(sx, gy, 1, 4, "#6f9457");
      rect(sx + 1 + sway, gy + 1, 1, 3, "#7fae63");
      rect(sx - 1, gy + 2, 1, 2, "#5d7f4a");
      if (i % 5 === 0) rect(sx + 1, gy - 2, 2, 2, i % 10 === 0 ? "#ffd75a" : "#f4a7c0");
    }
  }

  // ---------- 地牢 ----------
  const ROOM_BH = ROOM_HEIGHT / PX;        // 地牢房间在缓冲像素里的总高（比屏幕高，镜头可上下跟随）
  const DUNGEON_GROUND = snap(ROOM_GROUND); // 地面在缓冲像素里的 Y
  const GLOWS = [];
  function paintRibs(x, base, flip) {
    for (let i = 0; i < 5; i++) {
      const rootX = x + i * 9;
      const height = 70 - i * 10;
      for (let s = 0; s < 24; s++) {
        const t = s / 23;
        const px = rootX + (flip ? -1 : 1) * Math.round(Math.sin(t * Math.PI) * (28 - i * 3));
        rect(px, base - 8 - Math.round(t * height), 3, 5, i % 2 ? C.bone1 : C.bone2);
      }
    }
    rect(x - 4, base - 8, 52, 5, C.bone2);
  }
  function paintPlatform(platform) {
    const x = snap(platform.x), y = snap(platform.y), w = snap(platform.w), h = snap(platform.h);
    const band = DEPTH_VIS;   // 纵深带半高（缓冲像素），与 depthOffset 完全一致
    if (platform.y >= ROOM_GROUND - 10) {
      // 底层地面 = 三条走道的纵深带：后 / 中 / 前三层明暗递进，像立体沙盘里层层退后的桥面
      const lane1 = y - Math.round(band / 3), lane2 = y + Math.round(band / 3);
      rect(x, y - band, w, lane1 - (y - band), shade(C.cave3, 0.72));
      rect(x, lane1, w, lane2 - lane1, shade(C.cave3, 0.88));
      rect(x, lane2, w, (y + band) - lane2, C.cave3);
      rect(x, y - band, w, 1, C.stone1);
      rect(x, y, w, 2, C.stone1); rect(x, y + 2, w, 1, C.cave4);
      dither(x, y + 3, w, 6, C.cave4);
      for (let xx = x; xx < x + w; xx += 37) rect(xx + Math.round(seeded(xx) * 20), y + 8 + Math.round(seeded(xx + 3) * 20), 5, 1, C.cave2);
      for (let xx = x; xx < x + w; xx += 53) if (seeded(xx + 9) > 0.45) rect(xx, y, 6 + Math.round(seeded(xx) * 8), 1, C.moss);
      const lipY = y + band;
      rect(x, lipY, w, Math.max(2, ROOM_BH - lipY), C.cave1);
      rect(x, lipY, w, 2, C.stoneDark);
      dither(x, lipY + 2, w, Math.max(0, ROOM_BH - lipY - 2), C.cave0, 1);
      return;
    }
    if (platform.step) {
      // 楼梯台阶：保持薄台阶画法，逐级上升
      rect(x, y + 2, w, h - 4, C.stone1);
      rect(x, y, w, 2, C.stone0); rect(x, y + 2, w, 1, C.moss);
      rect(x, y + h - 2, w, 2, C.stoneDark);
      return;
    }
    // 高处平台 = 一块台地：顶面纵深带（可站立范围）+ 前立面，前后走位都贴合台面
    rect(x, y - band, w, band, shade(C.stone1, 1.12));
    rect(x, y - band, w, 1, C.stone0);
    rect(x, y, w, band, C.stone1);
    rect(x, y, w, 1, C.moss);
    rect(x, y + band, w, band + 2, C.stone1);
    rect(x, y + band, w, 1, C.stoneDark);
    rect(x - 2, y + band * 2 + 2, 4, 2, C.stoneDark); rect(x + w - 2, y + band * 2 + 2, 4, 2, C.stoneDark);
    for (let xx = x + 10; xx < x + w - 6; xx += 23) rect(xx, y + band + 2, 1, band, C.stone2);
    for (let xx = x + 6; xx < x + w - 6; xx += 41) if (seeded(xx + 5) > 0.55) rect(xx, y - band + 2, 5, 1, C.moss);
  }
  function roomLayer(index) {
    const roomRef = game.dungeon?.rooms[index];
    const themeId = Number(roomRef?.theme) || 0;
    const seedTag = game.dungeon?.seed || 0;
    return cached(`room${index}-${seedTag}-${themeId}v3`, ROOM_WIDTH / PX, ROOM_BH, () => {
      const width = ROOM_WIDTH / PX;
      rect(0, 0, width, ROOM_BH, C.cave0);
      rect(0, 48, width, DUNGEON_GROUND - 48, C.cave1);
      dither(0, 42, width, 6, C.cave1, 1);
      rect(0, 120, width, DUNGEON_GROUND - 120, C.cave2);
      dither(0, 114, width, 6, C.cave2);
      for (let yy = 48; yy < DUNGEON_GROUND; yy += 16) {
        const off = ((yy - 48) / 16) % 2 ? 20 : 0;
        for (let xx = -20 + off; xx < width; xx += 40) {
          const r = seeded(xx * 7 + yy);
          rect(xx, yy, 40, 16, r > 0.8 ? C.cave3 : C.cave2);
          rect(xx, yy, 40, 1, C.cave3); rect(xx, yy + 15, 40, 1, C.cave0); rect(xx, yy, 1, 16, C.cave0);
          if (r > 0.86) rect(xx + 6 + Math.round(r * 10), yy + 5, 8, 2, C.cave4);
        }
      }
      for (let x = 10; x < width; x += 37) {
        const len = 14 + Math.round(seeded(x) * 34);
        for (let i = 0; i < len; i += 3) rect(x - Math.floor(i / 6), 48 - 0 + i, Math.max(1, 3 - Math.floor(i / 9)), 3, C.cave2);
      }
      for (let x = 60; x < width; x += 140) {
        const h = 60 + Math.round(seeded(x + 2) * 90);
        for (let i = 0; i < h; i += 2) rect(x + Math.round(Math.sin(i * 0.25 + x) * 2), 40 + i, 1 + (i % 6 === 0 ? 1 : 0), 2, i % 8 < 4 ? C.root0 : C.root1);
      }
      // 空气透视：越高的墙面越远越冷，接近地面渐亮（HD-2D 式纵深雾）
      const haze = ctx.createLinearGradient(0, 40, 0, DUNGEON_GROUND - 20);
      haze.addColorStop(0, "rgba(9,12,24,0.5)");
      haze.addColorStop(0.6, "rgba(9,12,24,0.22)");
      haze.addColorStop(1, "rgba(9,12,24,0)");
      ctx.fillStyle = haze;
      ctx.fillRect(0, 40, width, DUNGEON_GROUND - 60);
      // 远景拱门剪影：退进雾里的洞口，像多层街道向后延伸
      for (const [ax, aw, ah] of [[285, 66, 88], [855, 52, 70], [1035, 60, 80], [1335, 46, 62]]) {
        const ay = DUNGEON_GROUND - 120 - Math.round(ah * 0.35);
        rect(ax, ay + 6, aw, ah, C.cave0);
        rect(ax - 3, ay + ah + 2, aw + 6, 3, C.stoneDark);
        rect(ax + 4, ay + 8, aw - 8, 2, shade(C.cave0, 1.8));
        ctx.globalAlpha = 0.45;
        rect(ax + 8, ay + ah - 12, aw - 16, 3, C.glow1);
        ctx.globalAlpha = 1;
      }
      GLOWS[index] = [];
      paintRibs(180, DUNGEON_GROUND, false);
      paintRibs(600, DUNGEON_GROUND, true);
      for (let x = 75; x < width; x += 150) {
        rect(x - 10, 56, 20, DUNGEON_GROUND - 56, C.cave3);
        rect(x - 10, 56, 20, 3, C.cave4); rect(x - 12, 60, 24, 4, C.cave3);
        rect(x - 8, 64, 3, DUNGEON_GROUND - 64, C.cave4); rect(x + 5, 64, 3, DUNGEON_GROUND - 64, C.cave2);
        rect(x - 10, 50, 20, 6, C.cave3);
      }
      const room = game.dungeon.rooms[index];
      for (const platform of room.platforms) paintPlatform(platform);
      for (let x = 20; x < width - 40; x += 29) {
        const r = seeded(x + 40);
        if (r < 0.3) {
          const gy = DUNGEON_GROUND - 2;
          rect(x, gy - 2, 2, 2, C.glow1); rect(x + 4, gy - 3, 3, 3, C.glow1); rect(x + 1, gy - 2, 1, 1, C.glow2);
          GLOWS[index].push([x + 3, gy - 2]);
        } else if (r > 0.9) {
          rect(x, DUNGEON_GROUND - 3, 7, 2, C.bone2); rect(x + 5, DUNGEON_GROUND - 4, 2, 2, C.bone1);
        }
      }
      for (const platform of room.platforms) {
        if (platform.y < ROOM_GROUND - 460 && seeded(platform.x) > 0.4) {
          const px = snap(platform.x) + 8, py = snap(platform.y);
          rect(px, py - 2, 2, 2, C.glow1); rect(px + 3, py - 3, 3, 3, C.glow1);
          GLOWS[index].push([px + 3, py - 2]);
        }
      }
      rect(728, 150, 60, 80, C.cave3);
      rect(728, 150, 60, 3, C.cave4); rect(728, 150, 3, 80, C.cave4); rect(785, 150, 3, 80, C.cave4);
      for (let i = 0; i < 5; i++) rect(728 + i * 12, 146 - (i === 2 ? 4 : i === 1 || i === 3 ? 2 : 0), 12, 6, C.cave3);
      rect(0, DUNGEON_GROUND - 4, 20, 4, C.cave4);
      // 主题色调：同轮地下城整体染色（幽绿 / 骸骨 / 晶蓝 / 熔火 / 幽影 / 银霜）
      const theme = DUNGEON_THEMES[themeId % DUNGEON_THEMES.length];
      ctx.globalAlpha = theme.alpha;
      ctx.fillStyle = theme.tint;
      ctx.fillRect(0, 0, width, ROOM_BH);
      ctx.globalAlpha = 1;
    });
  }
  function drawLockedDoor() {
    rect(734, 156, 48, DUNGEON_GROUND - 156, C.stone2);
    for (let yy = 160; yy < DUNGEON_GROUND - 4; yy += 10) { rect(734, yy, 48, 1, C.stoneDark); rect(758 + (yy % 20 ? -6 : 6), yy, 1, 10, C.stoneDark); }
    rect(748, 180, 20, 16, C.stoneDark); rect(752, 184, 4, 4, C.cave0); rect(760, 184, 4, 4, C.cave0); rect(755, 190, 6, 2, C.cave0);
    rect(734, 200, 48, 2, C.iron2); rect(756, 198, 4, 6, C.iron1);
  }
  // 标出玩家当前所在的纵深层：一条横贯地面的柔和亮线 + 脚下标记，
  // 让 W / S 的前后走位立刻可读，纵深带不再只是装饰。
  function drawPlayerLane() {
    const p = game.player;
    const y = DUNGEON_GROUND + depthOffset(p);   // 缓冲坐标：玩家当前层的地面线
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 4);
    ctx.save();
    ctx.globalAlpha = 0.10 + 0.08 * pulse;
    rect(0, y - 2, ROOM_WIDTH / PX, 4, "#9fe8ff");
    ctx.globalAlpha = 0.45 + 0.3 * pulse;
    rect(0, y, ROOM_WIDTH / PX, 1, "#cdeeff");
    const mx = snap(p.x) + 8;
    ctx.globalAlpha = 0.85;
    rect(mx - 5, y - 3, 10, 1, "#fff2ad");
    rect(mx - 3, y - 4, 6, 1, "#fff2ad");
    ctx.restore();
  }
  function drawDungeon() {
    const cam = Math.round(game.cameraX / PX);
    const camY = Math.round((game.cameraY || 0) / PX);
    const room = game.dungeon.room;
    ctx.drawImage(roomLayer(room), -cam, -camY);
    ctx.save();
    ctx.translate(-cam, -camY);
    for (const [x, y] of GLOWS[room] || []) {
      const glow = DUNGEON_THEMES[(currentRoom()?.theme || 0) % DUNGEON_THEMES.length].glow;
      ctx.fillStyle = `rgba(${glow},${0.08 + Math.sin(game.time * 3 + x) * 0.04})`;
      ctx.fillRect(x - 6, y - 6, 16, 16);
    }
    for (let x = 75; x < ROOM_WIDTH / PX; x += 150) {
      drawTorch(x - 1, DUNGEON_GROUND - 118);
      const tf = 0.5 + Math.sin(game.time * 2.7 + (x - 1) * 0.73) * 0.25 + Math.sin(game.time * 17 + (x - 1) * 1.9) * 0.12;
      lightPool(x + 1, DUNGEON_GROUND - 12, 46, "#ff9a48", 0.028 + tf * 0.03);
      lightPool(x + 1, DUNGEON_GROUND - 6, 22, "#ffcf86", 0.02 + tf * 0.02);
    }
    drawTorch(716, DUNGEON_GROUND - 80); drawTorch(794, DUNGEON_GROUND - 80);
    lightPool(717, DUNGEON_GROUND - 10, 44, "#ff9a48", 0.04 + Math.sin(game.time * 13) * 0.012);
    lightPool(795, DUNGEON_GROUND - 10, 44, "#ff9a48", 0.04 + Math.sin(game.time * 13 + 2) * 0.012);
    // 玩家随身暖光，照亮身边一小圈墙面与地面
    const torchLightX = snap(game.player.x) + 8;
    const torchLightY = snap(game.player.y) + depthOffset(game.player) + 26;
    lightPool(torchLightX, torchLightY, 58, "#ffcf9a", 0.07 + Math.sin(game.time * 7) * 0.012);
    lightPool(torchLightX, torchLightY + 4, 26, "#ffe6c2", 0.045 + Math.sin(game.time * 9 + 1) * 0.008);
    // 洞顶滴水与角落蛛网，增加手工细节
    for (let i = 0; i < 4; i++) {
      const drip = (game.time * 0.45 + i * 0.29) % 1;
      const dx = 88 + i * 112;
      rect(dx, DUNGEON_GROUND - 112 + drip * 106, 1, 2, "rgba(170,210,255,0.45)");
      if (drip > 0.96) rect(dx - 2, DUNGEON_GROUND - 6, 5, 1, "rgba(150,190,240,0.28)");
    }
    ctx.strokeStyle = "rgba(220,225,235,0.1)";
    ctx.beginPath();
    const webY = DUNGEON_GROUND - 200;
    ctx.moveTo(18, webY); ctx.lineTo(46, webY + 16); ctx.lineTo(28, webY + 16); ctx.lineTo(54, webY + 32);
    ctx.moveTo(18, webY); ctx.lineTo(18, webY + 28);
    ctx.stroke();
    drawPortal(17, DUNGEON_GROUND - 48, true);
    if (currentRoom()?.cleared) drawPortal(738, DUNGEON_GROUND - 44, false);
    else drawLockedDoor();
    for (const drop of game.drops) if (drop.active) drawDrop(drop);
    for (const rock of game.rocks) if (rock.active && rock.delay <= 0) drawRock(rock);
    drawHazards();   // 场地效果（冰刺 / 落石 / 爆弹 / 光龙）画在角色下层
    drawPlayerLane();   // 玩家当前纵深层的地面亮线，让前后走位可读
    // 按纵深排序绘制：站位靠后的先画，靠前的后画，前后遮挡才说得通
    const actors = [];
    for (const enemy of game.enemies) if (enemy.active) actors.push({ z: enemy.z || 0, draw: () => drawEnemy(enemy) });
    if (currentRoom()?.wild?.active) actors.push({ z: 0, draw: () => drawWildBeast(currentRoom().wild) });
    actors.push({ z: game.player.z || 0, draw: () => { drawGuardAura(game.player); drawPlayer(game.player); } });
    // 制造厂装置：由 economy.js 提供世界层绘制，和角色一起按纵深排序，
    // 这样玩家走到机器前面时会挡住机器，而不是被整张贴图盖住。
    for (const actor of window.MDExt?.worldActors?.(ctx, game) || []) actors.push(actor);
    actors.sort((a, b) => a.z - b.z).forEach(actor => actor.draw());
    for (const shot of game.projectiles) drawProjectile(shot);
    for (const shot of game.enemyShots) drawEnemyShot(shot);
    drawFx();        // 程序化刀光 / 冲击环 / 爆闪
    drawWorldParticles();
    // 前景栏沿：最前一排的角色下半身会被栏杆半遮（HD-2D 式前后遮挡）
    const parapetTop = DUNGEON_GROUND + DEPTH_VIS - 4;
    rect(cam, parapetTop, BW, 3, C.stone1);
    rect(cam, parapetTop + 3, BW, 2, C.stoneDark);
    for (let px = Math.floor(cam / 26) * 26 + 6; px < cam + BW; px += 26) {
      rect(px, parapetTop + 3, 4, 13, C.stone1);
      rect(px, parapetTop + 3, 1, 13, shade(C.stone1, 0.7));
      rect(px + 4, parapetTop + 8, 22, 2, shade(C.stone1, 0.9));
    }
    ctx.restore();
    if (vfxReady()) window.PixelVfx.draw(ctx, cam, camY);
    ctx.fillStyle = "rgba(6,8,14,0.16)";
    ctx.fillRect(0, 0, BW, BH);
    // 地牢氛围：贴地雾气、暗角与漂浮尘埃（屏幕空间，跟随镜头外的画面）
    for (let i = 0; i < 3; i++) {
      const fogY = 172 + i * 15 + Math.sin(game.time * 0.5 + i * 1.7) * 2;
      const fog = ctx.createLinearGradient(0, fogY, 0, fogY + 16);
      fog.addColorStop(0, "rgba(120,145,190,0)");
      fog.addColorStop(0.5, `rgba(120,145,190,${0.035 + i * 0.008})`);
      fog.addColorStop(1, "rgba(120,145,190,0)");
      ctx.fillStyle = fog;
      ctx.fillRect(0, fogY, BW, 16);
    }
    const vignette = ctx.createRadialGradient(BW / 2, BH / 2, 90, BW / 2, BH / 2, 280);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(3,4,10,0.5)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, BW, BH);
    // 前景空气感：贴近镜头的下边缘轻微压暗，像微缩模型镜外的距离感
    const fgFog = ctx.createLinearGradient(0, BH - 26, 0, BH);
    fgFog.addColorStop(0, "rgba(8,8,18,0)");
    fgFog.addColorStop(1, "rgba(8,8,18,0.42)");
    ctx.fillStyle = fgFog;
    ctx.fillRect(0, BH - 26, BW, 26);
    for (let i = 0; i < 12; i++) {
      const drift = (game.time * 0.06 + i * 0.083) % 1;
      const x = (i * 97 + Math.sin(game.time * 0.6 + i) * 8) % BW;
      const y = 34 + drift * 180;
      rect(x, y, 1, 1, `rgba(200,220,255,${0.14 - drift * 0.1})`);
    }
  }

  // ---------- 实体（全部在世界缓冲坐标内绘制，由外层平移镜头） ----------
  function drawPlayer(p) {
    const cls = heroLookClass();
    // 动作系统字段兜底，避免旧存档或未初始化时渲染中断
    p.ghosts = p.ghosts || [];
    p.dodgeTimer = p.dodgeTimer || 0;
    p.perfect = p.perfect || 0;
    p.armor = p.armor || 0;
    p.move = p.move || null;
    p.runTime = p.runTime || 0;
    const isoMode = !!game.dungeon?.iso;
    const isoS = isoMode ? isoProject(p.x + p.w / 2, p.z) : null;
    const bx = isoMode ? snap(isoS.x) - 10 : snap(p.x) - 3;
    const by = isoMode ? snap(isoS.y) - 28 : snap(p.y) - 8 + depthOffset(p);
    // 无敌帧不再整帧消失（0.65 秒里看不见自己很容易被连打），改成半透明闪烁
    const invulnBlink = p.invuln > 0 && p.dodgeTimer <= 0 && p.perfect <= 0 && Math.floor(p.invuln * 16) % 2;
    // 纵深落点阴影：随前后站位缩放明暗，跳起时留在地面，站位关系一眼可读
    const psh = depthShadow(p, 13);
    if (isoMode) blob(bx + 10, by + 28, 13, 2, "rgba(10,6,14,0.38)");
    else blob(bx + 10, snap(groundYUnder(p)) + depthOffset(p), psh.w, 2, `rgba(10,6,14,${psh.a.toFixed(2)})`);
    const moving = p.onGround && Math.abs(p.vx) > 0 && !p.move && p.dodgeTimer <= 0;
    if (vfxReady()) {
      if (!p.onGround) vfxAirborne = true;
      else if (vfxAirborne) {
        vfxAirborne = false;
        vfxSpawn("dust_land", centerX(p), p.y + p.h - 2);
        vfxSpawn("impact_ring", centerX(p), p.y + p.h - 6, { scale: 0.6 });
      }
      if (moving && game.time - vfxRunMark > 0.2) {
        vfxRunMark = game.time;
        vfxSpawn("dust_run", centerX(p) - p.dir * 7, p.y + p.h - 3, { mirror: p.dir < 0, loop: false });
      }
    }
    // 残影（翻滚 / 突进时由引擎写入 p.ghosts）
    if (p.ghosts.length && !isoMode) {
      const ghostColor = game.hero.awaken ? "#ffd75a" : (cls.aura || cls.color);
      for (const g of p.ghosts) {
        ctx.globalAlpha = clamp(g.life, 0, 1) * 0.5;
        ctx.save();
        ctx.translate(g.dir < 0 ? snap(g.x) - 3 + 20 : snap(g.x) - 3, snap(g.y) - 8 + depthOffset(g));
        if (g.dir < 0) ctx.scale(-1, 1);
        const ghostDrawn = g.clip && window.HeroAnim && window.HeroAnim.drawGhost(g, cls);
        if (!ghostDrawn) drawHeroModel(cls, g.pose, -1, g.time, { ghost: ghostColor });
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    let poseName = "idle";
    let run = -1;
    let drawDir = p.dir;
    let yShift = 0;
    if (p.dodgeTimer > 0) {
      poseName = "roll";
      yShift = 3;
      drawDir = Math.floor(p.dodgeTimer * 16) % 2 ? 1 : -1;
    } else if (p.move) {
      poseName = currentPoseName(p.move);
      if (p.move.def.spin) drawDir = Math.floor(p.move.t * 14) % 2 ? -p.dir : p.dir;
    } else if (!p.onGround) poseName = "jump";
    else if (moving) run = Math.floor(p.runTime) & 3;
    ctx.save();
    ctx.globalAlpha = invulnBlink ? 0.35 : 1;
    // 空气透视：越靠后越暗（与怪物一致，城镇 / 地牢通用）
    if (ctx.filter !== undefined) ctx.filter = `brightness(${(1 - clamp((DEPTH - (p.z || 0)) / (DEPTH * 2), 0, 1) * 0.18).toFixed(2)})`;
    ctx.translate(drawDir < 0 ? bx + 20 : bx, by + yShift);
    if (drawDir < 0) ctx.scale(-1, 1);
    // 逐帧动作模型（hero-anim.js）；未安装时回退程序化姿势绘制
    const frameDrawn = window.HeroAnim && window.HeroAnim.drawHero(p, cls, { time: game.time });
    if (!frameDrawn) drawHeroModel(cls, poseName, run, game.time, {});
    ctx.restore();
    // 霸体：全身职业色描边闪烁
    if (p.armor > 0) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.22 + Math.sin(game.time * 30) * 0.1;
      rect(bx, by, 20, 30, cls.color);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
  }

  function drawSlime(bx, by, e) {
    const squash = e.onGround ? (Math.sin(e.phase * 5) > 0 ? 1 : 0) : -1;
    rect(bx + 3, by + 13, 12, 1, "rgba(0,0,0,0.25)");
    rect(bx + 2, by + 3 + squash, 14, 11 - squash, C.slime1);
    rect(bx + 4, by + 1 + squash, 10, 2, C.slime1);
    rect(bx + 1, by + 6 + squash, 16, 8 - squash, C.slime1);
    rect(bx + 3, by + 3 + squash, 9, 5, C.slime0);
    rect(bx + 4, by + 3 + squash, 3, 2, C.slimeHi);
    rect(bx + 1, by + 12, 16, 2, C.slime2);
    // v2 细节：左右暗色描边 + 顶部弧形高光 + 头顶小水珠
    rect(bx + 1, by + 6 + squash, 1, 8 - squash, C.slime2);
    rect(bx + 16, by + 6 + squash, 1, 8 - squash, C.slime2);
    rect(bx + 5, by + 2 + squash, 3, 1, C.slimeHi);
    rect(bx + 4, by + 3 + squash, 1, 2, C.slimeHi);
    if ((Math.floor(game.time * 2 + e.phase) % 3) === 0) rect(bx + 13, by, 1, 2, C.slimeHi);
    // 兽角：一只小怪也有“可剥取”的猎人感
    rect(bx + 4, by - 1 + squash, 1, 3, C.bone1);
    rect(bx + 13, by - 1 + squash, 1, 3, C.bone1);
    rect(bx + 4, by - 1 + squash, 1, 1, C.bone0);
    rect(bx + 13, by - 1 + squash, 1, 1, C.bone0);
    const dirX = e.dir > 0 ? 3 : 0;
    rect(bx + 5 + dirX, by + 7 + squash, 2, 3, "#1f2a1f");
    rect(bx + 11 + dirX, by + 7 + squash, 2, 3, "#1f2a1f");
    rect(bx + 8 + dirX, by + 11 + squash, 2, 1, C.slime2);
  }

  function drawBat(bx, by, e) {
    const dir = e.dir > 0 ? 1 : -1;
    const flap = Math.sin(e.phase * 12) > 0 ? 0 : 4;
    rect(bx, by + 1 + flap, 7, 3, C.membraneDark); rect(bx + 2, by + 4 + flap, 6, 3, C.membrane);
    rect(bx + 12, by + 1 + flap, 7, 3, C.membraneDark); rect(bx + 11, by + 4 + flap, 6, 3, C.membrane);
    // v2 细节：翼膜脉络
    rect(bx + 4, by + 4 + flap, 1, 3, C.membraneDark); rect(bx + 14, by + 4 + flap, 1, 3, C.membraneDark);
    rect(bx + 6, by + 4, 7, 7, C.wing1); rect(bx + 7, by + 9, 5, 2, C.membraneDark);
    rect(bx + 3, by + 10, 4, 1, C.wing1); rect(bx + 2, by + 11, 2, 1, C.wing1);
    const hx = dir > 0 ? bx + 12 : bx + 1;
    // 耳朵
    rect(hx + (dir > 0 ? 0 : 2), by, 1, 2, C.wing0);
    rect(hx + (dir > 0 ? 3 : 1), by, 1, 2, C.wing0);
    rect(hx, by + 2, 5, 5, C.wing0);
    rect(hx + (dir > 0 ? 5 : -2), by + 4, 2, 1, "#e8c07a");
    rect(hx + (dir > 0 ? 3 : 1), by + 3, 1, 1, "#ffd34a");
    // 背脊骨刺
    rect(hx + 1, by - 1, 1, 2, C.bone1); rect(hx + 3, by - 1, 1, 2, C.bone0);
    // 獠牙
    rect(hx + (dir > 0 ? 2 : 2), by + 6, 1, 1, "#ffffff");
    rect(hx + (dir > 0 ? 4 : 0), by + 6, 1, 1, "#ffffff");
    rect(hx + 1, by + 1, 2, 1, C.wing0);
  }

  function drawSkeleton(bx, by, e) {
    const step = Math.floor(e.phase * 4) % 2;
    const dir = e.dir > 0 ? 1 : -1;
    rect(bx + 3, by + 22, 10, 1, "rgba(0,0,0,0.25)");
    rect(bx + 4, by, 8, 7, C.bone0);
    rect(bx + 5, by + 2, 2, 2, C.boneDark); rect(bx + 9, by + 2, 2, 2, C.boneDark);
    // v2 细节：眼窝幽光闪烁 + 牙齿
    if (Math.floor(game.time * 4) % 2) { rect(bx + 5, by + 3, 1, 1, "#7fe8ff"); rect(bx + 9, by + 3, 1, 1, "#7fe8ff"); }
    rect(bx + 7, by + 5, 1, 1, "#d8d0c0"); rect(bx + 9, by + 5, 1, 1, "#d8d0c0");
    rect(bx + 5, by + 7, 6, 2, C.bone1); rect(bx + 6, by + 7, 1, 2, C.boneDark); rect(bx + 9, by + 7, 1, 2, C.boneDark);
    rect(bx + 7, by + 9, 2, 1, C.bone1);
    rect(bx + 7, by + 10, 2, 10, C.bone1);
    for (let r = 0; r < 4; r++) { rect(bx + 4, by + 10 + r * 2, 3, 1, C.bone0); rect(bx + 9, by + 10 + r * 2, 3, 1, C.bone0); }
    rect(bx + 5, by + 19, 6, 2, C.bone1);
    if (step) {
      rect(bx + 4, by + 21, 2, 2, C.bone0); rect(bx + 10, by + 21, 2, 2, C.bone0);
      rect(bx + 3, by + 22, 3, 1, C.bone1); rect(bx + 10, by + 22, 3, 1, C.bone1);
    } else {
      rect(bx + 5, by + 21, 2, 2, C.bone0); rect(bx + 9, by + 21, 2, 2, C.bone0);
      rect(bx + 4, by + 22, 3, 1, C.bone1); rect(bx + 9, by + 22, 3, 1, C.bone1);
    }
    rect(bx + (dir > 0 ? 11 : 3), by + 11, 1, 6, C.bone0);
    rect(bx + (dir > 0 ? 12 : 2), by + 8, 2, 10, "#8a7a5a");
    rect(bx + (dir > 0 ? 12 : 2), by + 8, 2, 3, "#b3a07a");
    // v2 细节：锈剑缺口
    rect(bx + (dir > 0 ? 12 : 2), by + 13, 1, 1, "#5a4a34");
  }

  // 哥布林：绿色小体型掠夺者，速度快、爱倒地打滚
  function drawGoblin(bx, by, e) {
    const step = Math.floor(e.phase * 6) % 2;
    const dir = e.dir > 0 ? 1 : -1;
    const bob = step ? 1 : 0;
    rect(bx + 3, by + 19, 11, 1, "rgba(0,0,0,0.25)");
    // 腿脚
    if (step) { rect(bx + 4, by + 16, 3, 4, "#3e5a2e"); rect(bx + 10, by + 16, 3, 4, "#3e5a2e"); }
    else { rect(bx + 5, by + 16, 3, 4, "#3e5a2e"); rect(bx + 9, by + 16, 3, 4, "#3e5a2e"); }
    // 身体与破旧腰布
    rect(bx + 4, by + 9 + bob, 9, 8, "#5a7a3e");
    rect(bx + 5, by + 14 + bob, 7, 3, "#6a5232");
    // 大脑袋与尖耳
    rect(bx + 3, by + 2 + bob, 11, 8, "#6a9a48");
    rect(bx + 1, by + 4 + bob, 2, 3, "#6a9a48"); rect(bx + 14, by + 4 + bob, 2, 3, "#6a9a48");
    // 眼与牙
    const ex = dir > 0 ? bx + 9 : bx + 5;
    rect(ex, by + 5 + bob, 2, 2, "#ffd34a"); rect(ex + 3, by + 5 + bob, 1, 2, "#ffd34a");
    rect(bx + 7, by + 9 + bob, 1, 2, "#ffffff"); rect(bx + 10, by + 9 + bob, 1, 2, "#ffffff");
    // 小弯刀
    const wx = dir > 0 ? bx + 15 : bx - 3;
    rect(wx, by + 6 + bob, 2, 9, "#8a7a5a");
    rect(wx + (dir > 0 ? 0 : -1), by + 4 + bob, 2, 3, "#c2cfdd");
  }

  // 幽影：半透明飘浮，尾巴摇曳
  function drawGhost(bx, by, e) {
    const bob = Math.round(Math.sin(e.phase * 3) * 1.5);
    ctx.globalAlpha = (e.hurt > 0 ? 0.4 : 0.8);
    rect(bx + 3, by + 1 + bob, 10, 2, "#cfe0f8");
    rect(bx + 2, by + 3 + bob, 12, 9, "#dfeafa");
    rect(bx + 1, by + 5 + bob, 14, 6, "#eef5ff");
    rect(bx + 2, by + 11 + bob, 12, 3, "#dfeafa");
    rect(bx + 3, by + 14 + bob, 3, 2, "#dfeafa"); rect(bx + 8, by + 14 + bob, 3, 3, "#cfe0f8"); rect(bx + 12, by + 14 + bob, 2, 2, "#dfeafa");
    const ex = e.dir > 0 ? bx + 8 : bx + 4;
    rect(ex, by + 6 + bob, 2, 3, "#2a3a5a"); rect(ex + 4, by + 6 + bob, 2, 3, "#2a3a5a");
    ctx.globalAlpha = 1;
  }

  // 小恶魔：红色飞行怪，金角蝠翼
  function drawImp(bx, by, e) {
    const flap = Math.sin(e.phase * 12) > 0 ? 0 : 3;
    const dir = e.dir > 0 ? 1 : -1;
    rect(bx - 1, by + 2 + flap, 5, 3, "#8a2f2a"); rect(bx, by + 5 + flap, 4, 2, "#a83a30");
    rect(bx + 11, by + 2 + flap, 5, 3, "#8a2f2a"); rect(bx + 11, by + 5 + flap, 4, 2, "#a83a30");
    rect(bx + 4, by + 4, 7, 8, "#c8453a");
    rect(bx + 5, by + 1, 5, 4, "#e05a48");
    rect(bx + 4, by - 1, 1, 2, "#ffd75a"); rect(bx + 10, by - 1, 1, 2, "#ffd75a");
    const ex = dir > 0 ? bx + 8 : bx + 5;
    rect(ex, by + 2, 1, 1, "#ffd75a"); rect(ex + 2, by + 2, 1, 1, "#ffd75a");
    rect(bx + 5, by + 9, 5, 1, "#8a2f2a");
    rect(dir > 0 ? bx + 1 : bx + 13, by + 11, 2, 1, "#c8453a");
  }

  // 咒术师：紫袍克匠，杖头符文闪烁
  function drawMage(bx, by, e) {
    const bob = Math.floor(e.phase * 4) % 2;
    const dir = e.dir > 0 ? 1 : -1;
    rect(bx + 3, by + 21, 10, 1, "rgba(0,0,0,0.25)");
    rect(bx + 3, by + 10 + bob, 10, 11, "#3a2a6a");
    rect(bx + 2, by + 18 + bob, 12, 4, "#2a1e50");
    rect(bx + 5, by + 8 + bob, 6, 3, "#4a3a8a");
    rect(bx + 4, by + 3 + bob, 8, 6, "#4a3a8a");
    rect(bx + 5, by + 5 + bob, 6, 3, "#1a1030");
    const ex = dir > 0 ? bx + 9 : bx + 5;
    rect(ex, by + 6 + bob, 1, 1, "#7fdcff"); rect(ex + 2, by + 6 + bob, 1, 1, "#7fdcff");
    const wx = dir > 0 ? bx + 12 : bx + 1;
    rect(wx, by + 6 + bob, 1, 12, "#6a4a2e");
    rect(wx - 1, by + 4 + bob, 3, 3, Math.floor(game.time * 6) % 2 ? "#7fdcff" : "#b48cff");
  }

  // 石卫兵：满身苔痕的岩石巨人，蓄力时前倾
  function drawGolem(bx, by, e) {
    const lean = e.telegraph > 0 ? 2 : 0;
    rect(bx + 4, by + 25, 16, 2, "rgba(0,0,0,0.3)");
    rect(bx + 5, by + 4 + lean, 12, 10, C.rock1);
    rect(bx + 6, by + 2 + lean, 10, 3, C.rock2);
    rect(bx + 7, by + 8 + lean, 2, 2, "#ffb347"); rect(bx + 12, by + 8 + lean, 2, 2, "#ffb347");
    rect(bx + 3, by + 14, 16, 10, C.rock1);
    rect(bx + 3, by + 14, 16, 2, C.rockHi);
    rect(bx + 1, by + 15, 3, 8, C.rock2); rect(bx + 18, by + 15, 3, 8, C.rock2);
    rect(bx + 6, by + 24, 4, 4, C.rock2); rect(bx + 12, by + 24, 4, 4, C.rock2);
    rect(bx + 4, by + 16, 3, 1, C.moss); rect(bx + 13, by + 19, 3, 1, C.moss);
  }

  function drawBoss(enemy) {
    const isoMode = !!game.dungeon?.iso;
    const isoS = isoMode ? isoProject(enemy.x + enemy.w / 2, enemy.z) : null;
    const bx = isoMode ? snap(isoS.x) - 22 : snap(enemy.x);
    const by = isoMode ? snap(isoS.y) - 47 : snap(enemy.y) + depthOffset(enemy);
    const w = 44;
    if (enemy.telegraph > 0) drawBossBrackets(bx, by, w, 47);
    ctx.save();
    ctx.translate(bx + (enemy.dir < 0 ? w : 0), by);
    ctx.scale(enemy.dir < 0 ? -1 : 1, 1);
    const lean = enemy.chargeTimer > 0 ? 3 : enemy.telegraph > 0 ? -2 : 0;
    const rage = enemy.hp < enemy.maxHp / 2;
    rect(4, 45, 36, 2, "rgba(0,0,0,0.35)");
    rect(6, 8, 32, 36, C.rock1); rect(2, 16, 40, 24, C.rock1); rect(10, 2, 24, 8, C.rock1);
    rect(2, 14, 10, 6, C.rock2); rect(4, 8, 8, 6, C.rock2); rect(0, 20, 8, 8, C.rock2); rect(1, 28, 7, 8, C.rock2);
    rect(10, 0, 8, 3, C.rock2); rect(20, 0, 6, 3, C.rock2);
    // v2 细节：头顶碎晶与肩部苔痕
    rect(13, -2, 2, 2, C.rockHi); rect(22, -1, 2, 1, C.rockHi);
    rect(3, 15, 2, 1, "#5a7a4a");
    rect(12, 3, 18, 2, C.rockHi); rect(3, 17, 6, 2, C.rockHi);
    rect(26 + lean, 10, 18, 14, C.rock0); rect(28 + lean, 8, 14, 3, C.rockHi);
    rect(28 + lean, 22, 18, 9, C.rock0); rect(30 + lean, 22, 16, 2, C.rockHi);
    for (let i = 0; i < 5; i++) rect(31 + lean + i * 3, 20, 2, 3, C.bone0);
    const eye = enemy.telegraph > 0 && Math.floor(game.time * 12) % 2 ? "#ffffff" : rage ? C.eyeRed : C.ember2;
    rect(33 + lean, 13, 4, 2, eye); rect(40 + lean, 13, 3, 2, eye);
    const pulse = 0.55 + Math.sin(game.time * 6) * 0.25;
    ctx.fillStyle = rage ? `rgba(255,122,46,${pulse})` : `rgba(255,179,71,${pulse * 0.6})`;
    ctx.fillRect(12, 20, 2, 10); ctx.fillRect(14, 30, 8, 2); ctx.fillRect(20, 14, 2, 8); ctx.fillRect(24, 26, 6, 2); ctx.fillRect(8, 36, 10, 2);
    rect(8, 40, 8, 7, C.rock2); rect(26, 40, 8, 7, C.rock2);
    rect(8, 45, 8, 2, C.rockHi); rect(26, 45, 8, 2, C.rockHi);
    ctx.restore();
  }

  function drawBossBrackets(bx, by, w, h) {
    const color = Math.floor(game.time * 12) % 2 ? C.ember0 : C.eyeRed;
    const l = 8;
    for (const [cx, cy, sx, sy] of [[-6, -6, 1, 1], [w + 6, -6, -1, 1], [-6, h + 6, 1, -1], [w + 6, h + 6, -1, -1]]) {
      rect(bx + cx + (sx < 0 ? -l : 0), by + cy, l, 2, color);
      rect(bx + cx + (sx < 0 ? -2 : 0), by + cy + (sy < 0 ? -l : 0), 2, l, color);
    }
  }

  function drawEnemy(enemy) {
    // 受击方向偏移：命中瞬间把怪物朝击退方向推几像素，再快速回位
    const hitPush = enemy.hitT > 0 ? Math.round((enemy.hitDir || 1) * Math.min(1, enemy.hitT / 0.16) * 5) : 0;
    const isoMode = !!game.dungeon?.iso;
    const isoS = isoMode ? isoProject(enemy.x + enemy.w / 2, enemy.z) : null;
    const bx = isoMode ? snap(isoS.x) - Math.round(snap(enemy.w) / 2) + hitPush : snap(enemy.x) + hitPush;
    const by = isoMode ? snap(isoS.y) - snap(enemy.h) - (enemy.isoHover || 0) : snap(enemy.y) + depthOffset(enemy);
    // 纵深落点阴影：宽度和明暗随前后站位变化，飞行怪也投到地面，站位关系一眼可读
    const esh = depthShadow(enemy, Math.max(7, Math.round(snap(enemy.w) * 0.55)));
    if (isoMode) blob(bx + Math.round(snap(enemy.w) / 2), by + snap(enemy.h), esh.w, 2, `rgba(10,6,14,0.36)`);
    else blob(bx + Math.round(snap(enemy.w) / 2), snap(groundYUnder(enemy)) + depthOffset(enemy), esh.w, 2, `rgba(10,6,14,${esh.a.toFixed(2)})`);
    // 空气透视：越靠后越暗，前后站位多一层可读线索
    const backness = isoMode ? clamp((enemy.z || 0) / ISO.D, 0, 1) : clamp((DEPTH - (enemy.z || 0)) / (DEPTH * 2), 0, 1);
    ctx.save();
    if (ctx.filter !== undefined) ctx.filter = `brightness(${(1 - backness * 0.22).toFixed(2)})`;
    if (enemy.hurt > 0) ctx.globalAlpha = 0.55;
    // 纵深外的敌人稍微压暗：一眼能看出「这只还打不到，先换层靠近」
    else if (!isoMode && game.mode === "dungeon" && Math.abs((enemy.z || 0) - (game.player.z || 0)) > DEPTH_REACH) ctx.globalAlpha = 0.6;
    if (enemy.type === "slime") drawSlime(bx, by, enemy);
    else if (enemy.type === "bat") drawBat(bx, by, enemy);
    else if (enemy.type === "skeleton") drawSkeleton(bx, by, enemy);
    else if (enemy.type === "goblin") drawGoblin(bx, by, enemy);
    else if (enemy.type === "ghost") drawGhost(bx, by, enemy);
    else if (enemy.type === "imp") drawImp(bx, by, enemy);
    else if (enemy.type === "mage") drawMage(bx, by, enemy);
    else if (enemy.type === "golem") drawGolem(bx, by, enemy);
    else drawBoss(enemy);
    ctx.restore();
    // Boss 名牌：提醒玩家本轮镇守的是谁
    if (enemy.type === "boss") {
      text(`${enemy.bossName || BOSSES.find(b => b.id === enemy.bossId)?.name || "Boss"}`, bx + snap(enemy.w) / 2, by - 30, "#ffd0f0", 12, "center", "rgba(10,6,16,0.7)");
    }
    // 冰冻：蓝冰覆盖 + 高光
    if (enemy.frozen > 0) {
      ctx.globalAlpha = 0.45;
      rect(bx, by, snap(enemy.w), snap(enemy.h), "#a8e4ff");
      ctx.globalAlpha = 0.8;
      rect(bx + 2, by + 2, 1, 3, "#ffffff");
      rect(bx + snap(enemy.w) - 4, by + 4, 1, 2, "#dff6ff");
      box(bx, by, snap(enemy.w), snap(enemy.h), "#cff0ff");
      ctx.globalAlpha = 1;
    }
    // 燃烧：头顶火苗
    if (enemy.burn > 0) {
      for (let i = 0; i < 3; i++) {
        const t = (game.time * 3 + i * 0.33) % 1;
        rect(bx + 2 + i * 5, by - 3 - Math.round(t * 9), 2, Math.max(1, 3 - Math.round(t * 2)), t < 0.5 ? "#ffb347" : "#ff7a2e");
      }
    }
    // 蓄力前摇标记
    if (enemy.telegraph > 0) {
      text("!", bx + snap(enemy.w) / 2, by - 16, Math.floor(game.time * 10) % 2 ? "#ff5a4a" : "#ffd75a", 24, "center");
    }
    // 护甲条：铁甲/岩甲没碎之前一直显示，让玩家看得见“打不动”的原因
    if (enemy.type !== "boss" && (enemy.armorMax || 0) > 0 && (enemy.armor || 0) > 0) {
      const width = snap(enemy.w);
      const armorColor = ARMOR_TYPES[enemy.armorType]?.color || "#c2cfdd";
      rect(bx, by - 11, width, 4, "#1d1b24");
      const aw = Math.round((width - 2) * clamp((enemy.armor || 0) / enemy.armorMax, 0, 1));
      if (aw > 0) {
        rect(bx + 1, by - 10, aw, 2, armorColor);
        rect(bx + 1, by - 10, aw, 1, "rgba(255,255,255,0.45)");
      }
    }
    if (enemy.type !== "boss" && enemy.hp < enemy.maxHp) {
      const width = snap(enemy.w);
      rect(bx, by - 6, width, 4, "#2a1a14");
      rect(bx + 1, by - 5, Math.round((width - 2) * clamp(enemy.hp / enemy.maxHp, 0, 1)), 2, C.eyeRed);
    }
  }
  function drawCustomer(customer) {
    const isCat = customer.id % 3 === 0;
    const bx = snap(customer.x);
    const by = snap(customer.y) + 1 + depthOffset(customer);
    const shadow = depthShadow(customer, 10);
    rect(Math.round(isCat ? bx + 2 : bx + 10 - shadow.w / 2), by + 20, shadow.w, 1, `rgba(0,0,0,${shadow.a})`);
    if (isCat) {
      const frame = Math.floor(customer.walk) % 2;
      const sprite = VILLAGER_TOP.cat.concat(frame ? VILLAGER_LEGS.catB : VILLAGER_LEGS.catA);
      blitVillager(sprite, bx, by, villagerPalette(customer, true), customer.dir < 0);
      if (customer.kind === "adventurer") { rect(bx + 1, by - 1, 11, 2, C.iron1); rect(bx + 2, by - 3, 9, 2, C.iron1); rect(bx + 5, by - 6, 3, 3, C.red); }
      else if (customer.kind === "noble") { rect(bx, by - 2, 13, 2, "#5b3d7a"); rect(bx + 4, by - 7, 5, 5, "#5b3d7a"); rect(bx + 8, by - 9, 2, 2, "#c8a2ff"); }
    } else {
      // 与主角同款猎人模型；走路时才播放跑步帧
      const run = customer.state === "walking" ? Math.floor(customer.walk) & 3 : -1;
      drawCitizen(citizenLook(customer.color, customer.hair, customer.kind), bx, by, customer.dir, run);
    }
    const lift = isCat ? 0 : 8;
    // 头顶金币标识：这位顾客是来花钱的（掌机买家头顶多一道蓝色横杠）
    if (customer.state !== "leaving" && customer.coin !== false) {
      const bob = Math.round(Math.sin(game.time * 3.2 + customer.id) * 1.5);
      const cx = bx + (isCat ? 5 : 9), cy = by - 18 - lift + bob;
      rect(cx - 1, cy - 1, 9, 9, "rgba(20,14,24,0.55)");
      iconCoin(cx, cy);
      if (customer.consoleBuyer) {
        rect(cx - 1, cy - 3, 9, 1, "#8fd0ff");
        rect(cx + 1, cy + 8, 6, 4, "#273a5e");
        rect(cx + 2, cy + 9, 4, 2, "#8fd0ff");
        rect(cx + 7, cy + 9, 1, 1, "#ffd75a");
      }
    }
    if (customer.mood === "♥") heart(bx + (isCat ? 3 : 6), by - 8 - lift, "#ff6b7a");
    else if (customer.mood === "…") { for (let i = 0; i < 3; i++) rect(bx + (isCat ? 4 : 8) + i * 3, by - 5 - lift, 1, 1, C.uiText); }
    else if (customer.mood) text(customer.mood, bx + (isCat ? 6 : 10), by - 14 - lift, C.uiText, 12, "center");
  }

  function drawDrop(drop) {
    const bx = snap(drop.x);
    const by = snap(drop.y + Math.sin(game.time * 5 + drop.id) * 2);
    if (drop.kind === "gold") iconCoin(bx + 4, by + 4);
    else if (drop.kind === "heal" || drop.kind === "mana") {
      const col = drop.kind === "heal" ? "#e96772" : "#5eaee6";
      rect(bx + 6, by + 1, 4, 2, C.wood2); rect(bx + 5, by + 3, 6, 2, C.glass);
      rect(bx + 4, by + 5, 8, 9, col); rect(bx + 5, by + 6, 2, 4, "#ffffffaa"); rect(bx + 4, by + 5, 8, 1, C.glass);
    } else {
      const color = RARITIES[drop.item.rarity].color;
      ctx.fillStyle = `${color}44`;
      ctx.fillRect(bx - 2, by - 2, 14, 14);
      rect(bx + 3, by + 1, 4, 1, color); rect(bx + 1, by + 2, 8, 5, color); rect(bx + 3, by + 7, 4, 2, color);
      rect(bx + 2, by + 2, 2, 2, "#ffffffcc");
    }
  }

  function drawRock(rock) {
    const bx = snap(rock.x);
    const by = snap(rock.y);
    if (rock.shard) {
      rect(bx + 5, by, 5, 15, "#8ac8e8"); rect(bx + 3, by + 4, 9, 8, "#5eaee6");
      rect(bx + 6, by + 1, 2, 6, "#dff6ff");
      return;
    }
    rect(bx + 3, by, 10, 14, C.rock2); rect(bx + 1, by + 4, 14, 9, C.rock2);
    rect(bx + 3, by + 2, 4, 4, C.rockHi); rect(bx + 9, by + 6, 3, 5, C.rock1);
  }

  // 敌方弹体：小恶魔火弹 / 咒术师与巫妖的魔弹
  function drawEnemyShot(shot) {
    if (shot.delay > 0) return;
    const bx = snap(shot.x);
    const by = snap(shot.y);
    const fire = shot.kind === "impfire";
    const core = fire ? "#ffd34a" : "#cfe0ff";
    const body = fire ? "#ff8a3c" : "#8a76d8";
    const glow = fire ? "rgba(255,140,60,0.4)" : "rgba(160,130,255,0.4)";
    ctx.globalCompositeOperation = "lighter";
    blob(bx + 2, by + 2, 8, 7, glow);
    ctx.globalCompositeOperation = "source-over";
    blob(bx + 2, by + 2, 5, 4, body);
    blob(bx + 3, by + 2, 2, 2, core);
    // 拖尾
    const tx = -Math.sign(shot.vx) * 6;
    rect(bx + 2 + tx, by + 2, 3, 1, fire ? "rgba(255,150,80,0.5)" : "rgba(170,150,255,0.5)");
  }

  function drawProjectile(shot) {
    if (shot.delay > 0) return;
    const bx = snap(shot.x);
    const by = snap(shot.y);
    const dir = shot.vx >= 0 ? 1 : -1;
    if (shot.kind === "star" && vfxReady()) {
      window.PixelVfx.blit(ctx, "star_shot", bx + dir * 2, by + 3, { t: game.time, mirror: dir < 0 });
      window.PixelVfx.blit(ctx, "star_shot", bx - dir * 5, by + 3, { t: game.time - 0.08, mirror: dir < 0, alpha: 0.55 });
      window.PixelVfx.blit(ctx, "star_shot", bx - dir * 11, by + 3, { t: game.time - 0.16, mirror: dir < 0, alpha: 0.3 });
      return;
    }
    if (shot.kind === "bullet") {
      rect(bx - dir * 6, by + 1, 6, 1, "#c9b26a");
      rect(bx, by, 5, 2, "#fff7d6");
      rect(bx + dir * 4, by, 2, 1, "#ffffff");
      return;
    }
    if (shot.kind === "shell") {
      rect(bx - dir * 8, by + 1, 7, 2, "rgba(120,100,80,0.5)");
      rect(bx - 2, by, 6, 4, "#ffb347");
      rect(bx + dir * 3, by + 1, 2, 2, "#ff7a2e");
      rect(bx - dir * 1, by, 2, 1, "#fff2b0");
      return;
    }
    if (shot.kind === "fire") {
      const flick = Math.floor(game.time * 20) % 2;
      ctx.globalCompositeOperation = "lighter";
      blob(bx + 2, by + 3, 7 + flick, 6, "rgba(255,140,60,0.45)");
      ctx.globalCompositeOperation = "source-over";
      blob(bx + 2, by + 3, 5, 4, "#ff7a2e");
      blob(bx + 3, by + 3, 3, 2, "#ffb347");
      rect(bx + 3, by + 2, 2, 2, "#fff2b0");
      rect(bx - dir * 6, by + 2, 3, 2, "rgba(255,140,60,0.5)");
      rect(bx - dir * 10, by + 3, 2, 1, "rgba(255,140,60,0.3)");
      return;
    }
    if (shot.kind === "ice") {
      ctx.globalCompositeOperation = "lighter";
      blob(bx + 4, by + 3, 6, 5, "rgba(160,220,255,0.4)");
      ctx.globalCompositeOperation = "source-over";
      rect(bx + 3, by - 1, 1, 8, "#dff6ff");
      rect(bx, by + 1, 8, 1, "#9fd8f0");
      rect(bx + 1, by, 6, 3, "#bff0ff");
      rect(bx + 3, by + 2, 2, 2, "#ffffff");
      rect(bx - dir * 5, by + 2, 2, 2, "rgba(190,240,255,0.6)");
      return;
    }
    if (shot.kind === "ki") {
      const pulse = Math.sin(game.time * 14) > 0 ? 1 : 0;
      ctx.globalCompositeOperation = "lighter";
      blob(bx + 5, by + 4, 11 + pulse, 9 + pulse, "rgba(255,215,90,0.35)");
      blob(bx + 5, by + 4, 8, 7, "rgba(255,215,90,0.5)");
      ctx.globalCompositeOperation = "source-over";
      blob(bx + 5, by + 4, 6, 5, "#ffd75a");
      blob(bx + 5, by + 4, 3, 2, "#fffbe6");
      rect(bx - dir * 8, by + 3, 5, 2, "rgba(255,215,90,0.4)");
      rect(bx - dir * 14, by + 4, 4, 1, "rgba(255,215,90,0.25)");
      return;
    }
    if (shot.kind === "wave") {
      // 剑气：新月形斩击波（剑士 u 技能）
      ctx.globalCompositeOperation = "lighter";
      blob(bx + dir * 4, by + 8, 16, 10, "rgba(143,208,255,0.28)");
      ctx.globalCompositeOperation = "source-over";
      rect(bx + dir * 2, by + 4, 10, 2, "#d8ecff");
      rect(bx + dir * 6, by + 6, 8, 2, "#8fd0ff");
      rect(bx + dir * 8, by + 8, 6, 2, "#d8ecff");
      rect(bx + dir * 4, by + 10, 4, 1, "#8fd0ff");
      rect(bx - dir * 4, by + 7, 6, 1, "rgba(216,236,255,0.5)");
      return;
    }
    // magic
    const t = Math.floor(game.time * 10) % 2;
    ctx.globalCompositeOperation = "lighter";
    blob(bx + 3, by + 3, 6, 6, "rgba(180,140,255,0.4)");
    ctx.globalCompositeOperation = "source-over";
    blob(bx + 3, by + 3, 4 + t, 4, "#b48cff");
    rect(bx + 3, by + 2, 2, 2, "#e8dcff");
  }

  function drawWorldParticles() {
    for (const particle of game.particles) {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      const size = Math.max(1, Math.round(particle.size / PX));
      rect(snap(particle.x), snap(particle.y), size, size, particle.color);
    }
    ctx.globalAlpha = 1;
    for (const floater of game.floaters) {
      ctx.globalAlpha = clamp(floater.life / 0.3, 0, 1);
      const size = floater.size >= 18 ? 24 : 12;
      text(floater.text, snap(floater.x), snap(floater.y) - (size === 24 ? 8 : 0), floater.color, size, "center", "rgba(0,0,0,0.6)");
    }
    ctx.globalAlpha = 1;
  }

  // ---------- HUD：猎人姓名牌 / 大怪物血条 / 道具栏式按键提示 ----------
  function plate(x, y, w, h) {
    const c = Math.max(1, Math.min(3, Math.floor(h / 5), Math.floor(w / 5)));
    ctx.save();
    // 投影
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = "#000";
    ctx.fillRect(x + 1, y + 2, w, h);
    // 切角铁牌
    ctx.globalAlpha = 0.91;
    ctx.fillStyle = C.uiBg;
    ctx.beginPath();
    ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c); ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    // 铜边 + 内高光
    ctx.strokeStyle = C.uiLine;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,232,180,0.075)";
    ctx.fillRect(x + c, y + 1, w - c * 2, 1);
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(x + c, y + h - 2, w - c * 2, 1);
    // 铆钉：让面板像铆接的铁牌
    if (w >= 16 && h >= 12) {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      for (const [px, py] of [[x + 3, y + 3], [x + w - 5, y + 3], [x + 3, y + h - 5], [x + w - 5, y + h - 5]]) ctx.fillRect(px, py, 2, 2);
      ctx.fillStyle = "rgba(232,200,140,0.75)";
      for (const [px, py] of [[x + 3, y + 3], [x + w - 5, y + 3], [x + 3, y + h - 5], [x + w - 5, y + h - 5]]) ctx.fillRect(px, py, 1, 1);
    }
    ctx.restore();
  }
  function bar(x, y, w, h, ratio, color, dark) {
    rect(x, y, w, h, "#1a130e");
    box(x, y, w, h, "#4a3a26");
    const innerW = w - 2;
    const fill = Math.round(innerW * clamp(ratio, 0, 1));
    if (fill <= 0) return;
    // 分段槽：每 6px 亮 5px，像猎人血槽的刻度
    for (let i = 0; i < fill; i++) {
      if (i % 6 === 5) continue;
      rect(x + 1 + i, y + 1, 1, h - 2, color);
    }
    rect(x + 1, y + 1, fill, 1, "rgba(255,255,255,0.22)");
    rect(x + 1, y + h - 2, fill, 1, dark);
    // 末端烁光，便于一眼读出剩余量
    if (fill > 1) rect(x + fill, y + 1, 1, h - 2, "rgba(255,246,214,0.5)");
  }
  // ---------- 复古机械键帽：深框 + 骨键面 + 刻字，按下时琥珀点亮 ----------
  const KEYCAP_KEYS = {
    "WASD": ["w", "a", "s", "d"], "A D": ["a", "d"], "W S": ["w", "s"],
    "SPACE": [" "], "空格": [" "], "SHIFT": ["shift"],
    "J": ["j"], "K": ["k"], "L": ["l"], "U": ["u"], "O": ["o"],
    "Q": ["q"], "E": ["e"], "R": ["r"], "C": ["c"], "F": ["f"], "G": ["g"],
    "I": ["i"], "P": ["p"], "B": ["b"], "V": ["v"], "H": ["h"], "ESC": ["escape"]
  };
  function keycapHeld(label) {
    const list = KEYCAP_KEYS[label] || KEYCAP_KEYS[String(label).toUpperCase()];
    return !!list && list.some(code => keys[code]);
  }
  // 返回键帽宽度；h 固定 13，键面 9 行 + 键裙 2 行 + 落影
  function keycap(x, y, label, size = 10) {
    const w = Math.max(12, measure(label, size) + 9);
    const h = 13;
    const on = keycapHeld(label);
    rect(x + 1, y + 2, w, h - 1, "rgba(0,0,0,0.55)");
    rect(x, y, w, h, "#070605");
    rect(x, y, w, 1, on ? "#ffe6ae" : "#a68a5c");
    rect(x, y + 1, w, h - 3, on ? "#cfa04e" : "#574b36");
    rect(x, y + 1, w, 1, on ? "#ffe9b4" : "#857049");
    rect(x + 1, y + h - 3, w - 2, 2, on ? "#8a6426" : "#2c2418");
    rect(x + 1, y + h - 4, w - 2, 1, on ? "#efc98c" : "#443a28");
    rect(x, y + h - 1, w, 1, "#040403");
    text(label, x + Math.round(w / 2), y + 2, on ? "#2b1c08" : "#fdf2d8", size, "center", on ? "rgba(255,240,200,0.30)" : "#0a0805");
    return w;
  }
  function keyHints(items, x, y, align = "left") {
    const caps = items.map(([key, label]) => {
      const cap = key === "空格" ? "SPACE" : key;
      const kw = Math.max(12, measure(cap, 10) + 9);
      return { cap, label, kw, w: kw + 4 + measure(label, 12) };
    });
    const sum = caps.reduce((acc, c) => acc + c.w, 0);
    const maxW = BW - x - 8;
    let gap = 10;
    if (sum + gap * (caps.length - 1) > maxW) gap = Math.max(4, Math.floor((maxW - sum) / Math.max(1, caps.length - 1)));
    const total = sum + gap * (caps.length - 1);
    let cx = align === "right" ? x - total : align === "center" ? x - total / 2 : x;
    caps.forEach(c => {
      keycap(cx, y, c.cap);
      text(c.label, cx + c.kw + 4, y + 2, C.uiMuted, 12);
      cx += c.w + gap;
    });
    return total;
  }
  // 常驻转职提示：达到可转职等级后，镇上 / 室内一直显示，直到转职完成
  function drawAdvanceHint() {
    if (game.paused || game.mode === "dead") return;
    if (game.mode !== "town" && game.mode !== "interior") return;
    const opts = advanceOptions();
    if (!opts.length) return;
    const ready = opts.some(o => o.ready);
    const label = `${ready ? "★" : "☆"} 可转职：${opts.map(o => o.name).join("/")} · 按 V 或前往公会`;
    const w = measure(label, 12) + 24;
    const x = Math.round(BW / 2 - w / 2);
    const y = 206;
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 4);
    ctx.save();
    rect(x, y, w, 18, "rgba(30,20,10,0.88)");
    box(x, y, w, 18, ready ? `rgba(255,215,90,${(0.5 + 0.4 * pulse).toFixed(2)})` : "rgba(180,160,120,0.5)");
    rect(x + 2, y + 1, w - 4, 1, "rgba(255,228,166,0.18)");
    text(label, BW / 2, y + 3, ready ? "#ffd75a" : "#d8c89a", 12, "center");
    ctx.restore();
  }
  function drawHUD() {
    const p = game.player;
    plate(6, 6, 166, 42);
    text(`Lv.${game.hero.level} 冒险店主`, 12, 10, C.uiText, 12);
    bar(12, 26, 112, 6, p.hp / p.maxHp, C.hp, C.hpDark);
    bar(12, 35, 112, 5, p.mp / p.maxMp, C.mp, C.mpDark);
    text(`${Math.ceil(p.hp)}/${p.maxHp}`, 128, 24, C.uiText, 10);
    text(`${Math.floor(p.mp)}/${p.maxMp}`, 128, 33, C.uiMuted, 10);
    const companion = activeBeast();
    if (companion) {
      const species = BEAST_SPECIES[companion.species];
      plate(6, 52, 166, 16);
      text(`${species.name} Lv.${companion.level} · ${Math.ceil(companion.hp)}/${beastStats(companion).maxHp}`, 12, 55, species.color, 12);
    }
    plate(178, 6, 92, 16);
    iconCoin(184, 10);
    text(formatGold(game.gold), 196, 8, C.gold, 12);
    plate(178, 26, 106, 46);
    iconWeapon(183, 30, heroLookClass());
    text(activeWeapon().name, 196, 30, game.weaponKind === "breaker" ? "#9fd6ea" : C.uiText, 12);
    iconArmor(183, 46);
    text(ARMORS[game.armorTier].name, 196, 46, C.uiText, 12);
    text(`破甲 +${weaponPierce()}`, 196, 60, "#9fd6ea", 10);
    const bw = equippedBossWeapon();
    if (bw) {
      plate(178, 74, 106, 14);
      text("⚔", 183, 76, "#d69aff", 11);
      text(`${bw.name} +${bw.bonus}`, 196, 76, "#d8b8ff", 10);
    }
    // 繁荣度 / 城镇等级只在镇上出现；下地下城就收起来，留一块干净的格斗画面
    if (game.mode !== "dungeon") {
      // 镇务牌：右上角紧凑账本，不压街景；人气 / 今日 / 累计（小城总经济）/ 掌机普及
      const cardX = 300, cardY = 44, cardW = 174, cardH = 50;
      const today = Math.max(0, (game.stats.revenue || 0) - (game.stats.lastRevenue || 0));
      const ratePct = Math.round(switchRate() * 100);
      plate(cardX, cardY, cardW, cardH);
      text(`★ ${townPopularity()}`, cardX + 5, cardY + 2, C.gold, 12);
      text(RANKS[game.town.rank].name, cardX + cardW - 5, cardY + 2, C.uiMuted, 12, "right");
      text(`今日 +${formatGold(today)}G`, cardX + 5, cardY + 15, C.uiMuted, 12);
      text(`${game.stats.todaySales || 0} 笔`, cardX + cardW - 5, cardY + 15, C.uiMuted, 12, "right");
      text(`累计 ${formatGold(game.stats.revenue || 0)}G`, cardX + 5, cardY + 28, C.gold, 12);
      text(`掌机 ${ratePct}%`, cardX + cardW - 5, cardY + 28, "#8fd0ff", 12, "right");
      rect(cardX + 5, cardY + 42, cardW - 10, 3, "#1b1410");
      rect(cardX + 5, cardY + 42, Math.round((cardW - 10) * clamp(switchRate(), 0, 1)), 3, "#5eaee6");
      rect(cardX + 5, cardY + 43, Math.round((cardW - 10) * clamp(switchRate(), 0, 1)), 1, "#a8e2ff");
    }
    if (p.buff > 0) {
      plate(178, 106, 120, 14);
      text(`斗志 ${Math.floor(p.buff / 60)}:${String(Math.floor(p.buff % 60)).padStart(2, "0")}`, 238, 108, C.glow2, 12, "center");
    }
    const room = game.dungeon?.room || 0;
    const area = game.mode === "town" ? `星落镇 · 第 ${game.day} 天${game.town.event ? ` · ${game.town.event.name}` : ""}`
      : game.mode === "interior" ? (game.interior?.def?.title || "室内")
      : game.mode === "dungeon" ? (game.dungeon?.iso
        ? `地下城 · ${({ start: "入口", combat: "战斗房", elite: "精英房", treasure: "宝箱房", shrine: "祭坛房", boss: "Boss 房" })[window.MDIso?.room?.type] || "房间"}`
        : (room === 3 ? "地下城 · Boss 房" : `地下城 · 区域 ${room + 1}/3`)) : "冒险暂止";
    const areaWidth = measure(area, 12) + 20;
    plate(BW - 6 - areaWidth, 26, areaWidth, 16);
    text(area, BW - 14, 28, "#fff0bd", 12, "right");
    drawTownClock();
    if (game.mode === "town" && game.banner) {
      const b = game.banner;
      ctx.globalAlpha = clamp(b.t / 0.35, 0, 1);
      text(b.text, BW / 2, 186, b.color, 24, "center", "rgba(0,0,0,0.7)");
      ctx.globalAlpha = 1;
    }
    const hint = "H 帮助 · ESC 暂停";
    const hintWidth = measure(hint, 12) + 16;
    plate(BW - 6 - hintWidth, 6, hintWidth, 16);
    text(hint, BW - 14, 8, C.uiMuted, 12, "right");
    const bossEnemy = game.mode === "dungeon" ? game.enemies.find(enemy => enemy.active && enemy.type === "boss") : null;
    if (bossEnemy) {
      const bossLabel = bossEnemy.bossName || BOSSES.find(b => b.id === bossEnemy.bossId)?.name || "古代魔像";
      text(bossLabel, 62, 246, C.uiText, 12, "right", "rgba(0,0,0,0.6)");
        rect(68, 245, 180, 8, "#2a1a14"); box(68, 245, 180, 8, C.uiLineDark);
        const fill = Math.round(178 * clamp(bossEnemy.hp / bossEnemy.maxHp, 0, 1));
        if (fill > 0) {
          rect(69, 246, fill, 3, bossEnemy.hp < bossEnemy.maxHp / 2 ? C.eyeRed : C.ember1);
          rect(69, 249, fill, 1, C.ember0);
        }
        if ((bossEnemy.armorMax || 0) > 0) {
          const aw = Math.round(178 * clamp((bossEnemy.armor || 0) / bossEnemy.armorMax, 0, 1));
          rect(69, 251, 178, 2, "#241f28");
          if (aw > 0) {
            rect(69, 251, aw, 2, ARMOR_TYPES[bossEnemy.armorType]?.color || "#c0ab86");
            rect(69, 251, aw, 1, "rgba(255,255,255,0.35)");
          }
        }
    }
    const interaction = nearestInteraction();
    const promptKey = !game.paused && game.mode !== "dead" && interaction ? interaction.text : "";
    if (promptKey !== game.promptKey) {
      game.promptKey = promptKey;
      if (promptKey) { playSound("tab"); game.promptShownAt = game.time; }
    }
    if (interaction && !game.paused && game.mode !== "dead") {
      // 提示前缀的按键也做成复古键帽：E / F / V / 空格 …
      const m = /^([A-Z]|空格)\s+(.*)$/.exec(interaction.text);
      const capLabel = m ? (m[1] === "空格" ? "SPACE" : m[1]) : null;
      const body = m ? m[2] : interaction.text;
      const capW = capLabel ? Math.max(12, measure(capLabel, 10) + 9) : 0;
      const tinyW = capLabel ? capW + 5 + measure(body, 12) : measure(interaction.text, 12);
      const w = tinyW + 24;
      const x = Math.round(BW / 2 - w / 2);
      const appear = clamp((game.time - (game.promptShownAt || 0)) / 0.16, 0, 1);
      const rise = Math.round((1 - appear) * 4);
      const pulse = 0.55 + 0.35 * Math.sin(game.time * 5);
      ctx.save();
      ctx.globalAlpha = 0.25 + 0.75 * appear;
      rect(x, 224 + rise, w, 18, C.uiBg);
      box(x, 224 + rise, w, 18, hexToRgba(C.uiLine, pulse));
      rect(x + 2, 224 + rise + 1, w - 4, 1, "rgba(255,228,166,0.18)");
      if (capLabel) {
        const startX = Math.round(BW / 2 - tinyW / 2);
        keycap(startX, 226 + rise, capLabel);
        text(body, startX + capW + 5, 227 + rise, "#fff0bd", 12);
      } else {
        text(interaction.text, BW / 2, 227 + rise, "#fff0bd", 12, "center");
      }
      ctx.restore();
    }
    drawAdvanceHint();   // 达到可转职等级时，在互动提示上方常驻显示
    // 底部操作条：皮革手册的底边，带一条琥珀分界与骨钉
    const hudGrad = ctx.createLinearGradient(0, 256, 0, BH);
    hudGrad.addColorStop(0, "rgba(38,31,22,0.94)");
    hudGrad.addColorStop(1, "rgba(16,13,9,0.96)");
    ctx.fillStyle = hudGrad;
    ctx.fillRect(0, 256, BW, BH - 256);
    rect(0, 256, BW, 1, "#8a6a3c");
    rect(0, 257, BW, 1, "rgba(0,0,0,0.55)");
    for (let i = 0; i < 10; i++) rect(4 + i * 52, 267, 2, 2, "rgba(226,196,138,0.22)");
    const hints = game.mode === "dungeon"
      ? (game.dungeon?.iso
        ? [["WASD", "走位"], ["J", "攻击"], ["Shift", "闪避"], ["Q", "守式"], ["K", "技能"], ["E", "互动"]]
        : [["A D", "移动"], ["W S", "走位"], ["空格", "跳"], ["J", "攻击"], ["Shift", "闪避"], ["K", "技能"], ["E", "互动"]])
      : [["A D", "移动"], ["W S", "前后"], ["空格", "跳"], ["J", "挥击"], ["Shift", "翻滚"], ["E", "互动"]];
    keyHints(hints, 8, 257);
    if (game.mode === "dungeon") {
      const remaining = game.enemies.filter(enemy => enemy.active).length;
      text(remaining ? `剩余怪物 ${remaining}` : (game.dungeon?.iso ? "房间已清理" : "区域已清理"), BW - 34, 220, remaining ? "#efb77d" : "#8fe0ac", 12, "right");
      const carry = [];
      if (game.potions.heal) carry.push(`1 治疗×${game.potions.heal}`);
      if (game.potions.mana) carry.push(`2 法力×${game.potions.mana}`);
      if (game.bread) carry.push(`3 面包×${game.bread}`);
      if (carry.length) {
        const label = carry.join("  ");
        const cw = measure(label, 12) + 14;
        plate(BW - 6 - cw, 214, cw, 14);
        text(label, BW - 10, 216, C.uiMuted, 12, "right");
      }
    }
  }

  // ---------- 界面：木板 / 羊皮纸 / 按钮 ----------
  function board(x, y, w, h) {
    // 猎人公会木牌：熏黑皮革 + 黄铜包边 + 四角铆钉
    rect(x - 4, y - 4, w + 8, h + 8, "#0c0a07");
    rect(x - 3, y - 3, w + 6, h + 6, C.brass2);
    rect(x - 3, y - 3, w + 6, 1, C.brass1);
    rect(x, y, w, h, "#2a241a");
    for (let yy = y; yy < y + h; yy += 11) rect(x, yy, w, 1, "rgba(0,0,0,0.22)");
    rect(x, y, w, 1, "#4a4032");
    box(x + 3, y + 3, w - 6, h - 6, "rgba(185,138,74,0.30)");
    for (const [cx, cy] of [[x + 1, y + 1], [x + w - 4, y + 1], [x + 1, y + h - 4], [x + w - 4, y + h - 4]]) {
      rect(cx, cy, 3, 3, C.brass1);
      rect(cx, cy, 1, 1, C.brass0);
    }
  }
  function parchment(x, y, w, h) {
    rect(x - 2, y - 2, w + 4, h + 4, C.brass1);
    rect(x, y, w, h, C.parchment);
    rect(x, y, w, 2, "#f4e8c4"); rect(x, y + h - 3, w, 3, C.parchmentDark);
    rect(x, y, 2, h, "#f4e8c4"); rect(x + w - 3, y, 3, h, C.parchmentDark);
    rect(x + 6, y + 6, 2, 2, C.parchmentDark); rect(x + w - 8, y + 6, 2, 2, C.parchmentDark);
  }
  function slat(x, y, w, h, primary) {
    rect(x, y, w, h, primary ? C.plank : C.wood1);
    rect(x, y, w, 1, primary ? C.wood0 : C.plankShade);
    rect(x, y + h - 2, w, 2, primary ? C.wood2 : C.woodDark);
    rect(x, y, 1, h, C.wood2); rect(x + w - 1, y, 1, h, C.wood2);
    rect(x + 2, y + 2, 2, 2, C.brass0); rect(x + w - 4, y + 2, 2, 2, C.brass0);
    rect(x + 2, y + h - 4, 2, 2, C.brass1); rect(x + w - 4, y + h - 4, 2, 2, C.brass1);
  }
  function drawEmblem(cx, cy) {
    // 交叉的双剑：两道 45° 像素斜线
    for (let i = 0; i < 24; i++) {
      rect(cx - 12 + i, cy - 12 + i, 2, 1, C.iron0);
      rect(cx + 11 - i, cy - 12 + i, 2, 1, C.iron0);
    }
    rect(cx + 8, cy + 12, 6, 2, C.brass1); rect(cx - 13, cy + 12, 6, 2, C.brass1);
    rect(cx + 10, cy + 14, 3, 4, C.woodDark); rect(cx - 12, cy + 14, 3, 4, C.woodDark);
    blob(cx, cy, 3, 3, C.brass0);
  }
  function drawCart(cx, y) {
    rect(cx - 16, y + 6, 32, 8, C.plank); rect(cx - 16, y + 6, 32, 2, C.wood0); rect(cx - 16, y + 13, 32, 1, C.woodDark);
    rect(cx - 18, y + 2, 4, 12, C.wood2); rect(cx + 14, y + 2, 4, 12, C.wood2);
    blob(cx - 3, y + 3, 10, 4, C.cloth); rect(cx + 6, y + 1, 6, 5, C.skin); rect(cx + 10, y, 2, 2, C.hair);
    blob(cx - 11, y + 17, 4, 4, C.woodDark); blob(cx + 11, y + 17, 4, 4, C.woodDark);
    rect(cx - 12, y + 16, 2, 2, C.wood0); rect(cx + 10, y + 16, 2, 2, C.wood0);
    rect(cx + 18, y + 10, 10, 2, C.wood2);
  }
  function menuRow(label, y, action) {
    rect(150, y, 180, 20, "rgba(255,255,255,0.06)");
    rect(150, y, 2, 20, C.brass1);
    rect(157, y + 6, 2, 2, C.brass0); rect(159, y + 8, 2, 2, C.brass0); rect(161, y + 10, 2, 2, C.brass0); rect(157, y + 12, 2, 2, C.brass0);
    text(label, 168, y + 4, C.uiText, 12);
    uiButtons.push({ x: 300, y: y * PX, w: 360, h: 40, action });
  }

  // ============================ 终章：三百年之约 ============================
  function startEnding() {
    if (game.mode === "ending") return;
    if (!game.legend) game.legend = { year: GUARD_END_YEAR, cycle: 1, completed: false, introShown: true };
    const total = ENDING_CREDITS.reduce((sum, line) => sum + line.size + line.gap, 0);
    const cardDuration = 3.8;
    game.ending = { phase: "credits", t: 0, creditsDuration: (total + BH + 40) / 16 + cardDuration, nextPage: 4.2, cardDuration };
    game.mode = "ending";
    game.panelOpen = false;
    game.paused = false;
    game.helpOpen = false;
    game.legend.year = GUARD_END_YEAR;
    saveGame();
    playSound("endingStart");
  }
  function updateEnding(dt) {
    const e = game.ending;
    if (!e) { game.mode = "title"; return; }
    e.t += dt;
    if (e.phase === "credits") {
      if (e.t >= (e.nextPage || 7)) { e.nextPage = e.t + 7; playSound("page"); }
      if (e.t >= e.creditsDuration) {
        e.phase = "epilogue";
        e.t = 0;
        e.fadeSfx = false;
        e.bellSfx = false;
        e.stepClock = 0;
        playSound("shimmer");
      }
      return;
    }
    if (!e.fadeSfx && e.t >= 4.5) { e.fadeSfx = true; playSound("shimmer"); }
    if (!e.bellSfx && e.t >= 12.2) { e.bellSfx = true; playSound("endingBell"); }
    if (e.t > 0.5 && e.t < 8) {
      e.stepClock = (e.stepClock || 0) + dt;
      if (e.stepClock >= 0.44) { e.stepClock = 0; playSound("step2"); }
    }
  }
  function handleEndingKey() {
    const e = game.ending;
    if (!e) return;
    if (e.phase === "credits") {
      e.phase = "epilogue";
      e.t = 0;
      e.fadeSfx = false;
      e.bellSfx = false;
      e.stepClock = 0;
      playSound("shimmer");
    }
    else if (e.phase === "epilogue" && e.t < 13) { e.t = 13; }
    else finishEnding();
  }
  function finishEnding() {
    game.legend.completed = true;
    game.legend.year = GUARD_END_YEAR;
    saveGame();
    game.ending = null;
    game.mode = "title";
    game.panelOpen = false;
    game.hadSave = true;
    playSound("ui");
  }

  function drawEnding() {
    const e = game.ending;
    rect(0, 0, BW, BH, "#07060a");
    if (!e) return;
    if (e.phase === "credits") {
      const t = e.t;
      // 漂浮的余烬，让黑场不完全是死的
      for (let i = 0; i < 26; i++) {
        const x = (i * 97 + t * 3) % BW;
        const y = BH - ((t * 7 + i * 41) % BH);
        rect(x, y, 1, 1, `rgba(255,214,150,${0.05 + (i % 3) * 0.02})`);
      }
      lightPool(240, 120, 150, "#c9963a", 0.045);
      const cardDuration = e.cardDuration || 3.8;
      const cardIn = clamp(t / 0.9, 0, 1);
      const cardOut = clamp((cardDuration - t) / 0.6, 0, 1);
      const cardAlpha = Math.min(cardIn, cardOut);
      if (cardAlpha > 0.01) {
        lightPool(240, 126, 96, "#c9963a", 0.08 * cardAlpha);
        ctx.globalAlpha = cardAlpha;
        text("三 百 年 之 约", 240, 112, "#ffe9a8", 26, "center", "#000000");
        rect(180, 124, 120, 1, "rgba(201,150,58,0.7)");
        text("星落镇守护纪", 240, 140, "#c2ad86", 11, "center", "#000000");
        text(`第 ${game.legend.cycle} 轮回 · 第 ${GUARD_END_YEAR} 年`, 240, 157, "#8f7c5c", 8, "center");
        ctx.globalAlpha = 1;
      }
      const scrollT = Math.max(0, t - cardDuration);
      let y = BH + 14 - scrollT * 16;
      for (const line of ENDING_CREDITS) {
        const alpha = clamp(Math.min((y - 12) / 26, (BH - 22 - y) / 34), 0, 1);
        if (alpha > 0.01 && y > -line.size - 10 && y < BH + line.size + 10) {
          ctx.globalAlpha = alpha;
          text(line.s, 240, y, line.color, line.size, "center", "#000000");
          ctx.globalAlpha = 1;
        }
        y += line.size + line.gap;
      }
      const topFade = ctx.createLinearGradient(0, 0, 0, 58);
      topFade.addColorStop(0, "rgba(5,4,9,1)");
      topFade.addColorStop(1, "rgba(5,4,9,0)");
      ctx.fillStyle = topFade;
      ctx.fillRect(0, 0, BW, 58);
      const bottomFade = ctx.createLinearGradient(0, BH - 46, 0, BH);
      bottomFade.addColorStop(0, "rgba(5,4,9,0)");
      bottomFade.addColorStop(1, "rgba(5,4,9,1)");
      ctx.fillStyle = bottomFade;
      ctx.fillRect(0, BH - 46, BW, 46);
      drawEndingGrain();
      drawEndingBars();
      if (t > cardDuration) text("Enter 跳过", 240, BH - 16, "#6f6048", 8, "center");
      if (t < 1.2) {
        ctx.fillStyle = `rgba(5,4,9,${1 - t / 1.2})`;
        ctx.fillRect(0, 0, BW, BH);
      }
      const tail = clamp((t - (e.creditsDuration - 2)) / 2, 0, 1);
      if (tail > 0) {
        ctx.fillStyle = `rgba(5,4,9,${tail})`;
        ctx.fillRect(0, 0, BW, BH);
      }
      return;
    }
    const t = e.t;
    const sky = ctx.createLinearGradient(0, 0, 0, 214);
    sky.addColorStop(0, "#161428");
    sky.addColorStop(0.34, "#332640");
    sky.addColorStop(0.62, "#6a4050");
    sky.addColorStop(0.84, "#b86a58");
    sky.addColorStop(1, "#ffc47a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, BW, 214);
    const nuit = clamp(1 - t / 7, 0, 1);
    if (nuit > 0) {
      ctx.fillStyle = `rgba(10,10,26,${0.42 * nuit})`;
      ctx.fillRect(0, 0, BW, 214);
    }
    // 星星在日出时慢慢退场
    const starAlpha = clamp(1 - t / 7, 0, 1);
    if (starAlpha > 0.02) {
      for (let i = 0; i < 42; i++) {
        const sx = (i * 73 + 11) % BW;
        const sy = 8 + ((i * 37) % 96);
        const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(t * 0.9 + i));
        rect(sx, sy, 1, 1, `rgba(232,228,255,${starAlpha * twinkle * 0.7})`);
      }
    }
    // 太阳、光晕与朝阳光束
    const rise = Math.min(1, t / 7);
    const sunY = 156 - rise * 34;
    lightPool(330, sunY, 70, "#ffcf8a", 0.2 + rise * 0.12);
    for (let dy = -10; dy <= 10; dy++) {
      const w = Math.round(Math.sqrt(100 - dy * dy) * 2);
      rect(330 - w / 2, sunY + dy, w, 1, dy < -2 ? "#fff6d8" : "#ffdca0");
    }
    ctx.save();
    ctx.globalAlpha = 0.07 + rise * 0.05;
    ctx.fillStyle = "#ffe0a8";
    for (let i = 0; i < 5; i++) {
      const rx = 330 + (i - 2) * 26;
      ctx.beginPath();
      ctx.moveTo(330, sunY);
      ctx.lineTo(rx - 10, 214);
      ctx.lineTo(rx + 10, 214);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // 光束里缓慢漂浮的尘埃
    for (let i = 0; i < 10; i++) {
      const p = (t * 0.08 + i * 0.13) % 1;
      const dx = 300 + Math.sin(i * 2.3 + t * 0.4) * 26 + p * 40;
      const dy = 184 - p * 74;
      rect(dx, dy, 1, 1, `rgba(255,235,190,${0.05 + (1 - p) * 0.06})`);
    }
    // 缓慢飘动的云带
    for (let i = 0; i < 3; i++) {
      const cx = ((i * 150 + t * (3 + i)) % (BW + 120)) - 60;
      const cy = 52 + i * 22;
      rect(cx, cy, 80 - i * 12, 2, "rgba(255,220,190,0.08)");
      rect(cx + 14, cy + 3, 44, 1, "rgba(255,220,190,0.06)");
    }
    // 早起的鸟
    if (t > 3.5) {
      for (let i = 0; i < 3; i++) {
        const bx = 90 + i * 120 + t * 12;
        const by = 62 + i * 9 + Math.sin(t * 2 + i) * 2;
        const flap = Math.sin(t * 8 + i) > 0 ? 1 : 0;
        rect(bx, by, 2, 1, "rgba(28,20,32,0.55)");
        rect(bx + 2, by - flap, 2, 1, "rgba(28,20,32,0.55)");
        rect(bx + 4, by, 2, 1, "rgba(28,20,32,0.55)");
      }
    }
    // 远山与近山，远山带一点视差
    for (let x = -8; x < BW + 8; x += 8) {
      const h = 16 + Math.round(Math.sin(x * 0.021) * 10 + Math.sin(x * 0.055) * 5);
      rect(x - Math.min(9, t * 0.35), 160 - h, 8, h + 4, "#2b2340");
    }
    for (let x = 0; x < BW; x += 8) {
      const h = 20 + Math.round(Math.sin(x * 0.03) * 8 + Math.sin(x * 0.07) * 4);
      rect(x, 168 - h, 8, h + 2, "#241d33");
    }
    // 地平线暖光，把屋顶从夜色里托出来
    const horizon = ctx.createLinearGradient(0, 172, 0, 214);
    horizon.addColorStop(0, "rgba(255,170,110,0)");
    horizon.addColorStop(1, `rgba(255,170,110,${0.12 + rise * 0.14})`);
    ctx.fillStyle = horizon;
    ctx.fillRect(0, 172, BW, 42);
    // 天亮的整体暖色
    ctx.fillStyle = `rgba(255,150,90,${0.04 + rise * 0.08})`;
    ctx.fillRect(0, 0, BW, 214);
    // 镇上的房子：窗灯随着旅人进城一盏盏亮起
    const houses = [[0, 190, 52, 30], [56, 184, 40, 36], [100, 192, 34, 28], [190, 186, 44, 34], [238, 192, 30, 28], [272, 184, 40, 36], [316, 190, 34, 30], [356, 182, 48, 38], [410, 190, 70, 30]];
    for (const [hx, hy, hw, hh] of houses) {
      rect(hx, hy, hw, hh, "#171021");
      for (let row = 0; row < 6; row++) rect(hx + row * 2, hy - row * 2, hw - row * 4, 2, "#171021");
      rect(hx + 10, hy - 10, hw - 20, 1, `rgba(255,180,120,${0.1 + rise * 0.12})`);
      const lit = clamp((t - 5 - hx * 0.012) / 1.4, 0, 1);
      if (lit > 0) {
        lightPool(hx + 10, hy + 12, 8, "#ffcf8a", 0.16 * lit);
        rect(hx + 8, hy + 10, 4, 6, `rgba(255,210,130,${0.3 + 0.55 * lit})`);
        rect(hx + hw - 12, hy + 14, 4, 6, `rgba(255,190,110,${0.18 + 0.5 * lit})`);
      } else {
        rect(hx + 8, hy + 10, 4, 6, "rgba(70,58,84,0.55)");
        rect(hx + hw - 12, hy + 14, 4, 6, "rgba(70,58,84,0.4)");
      }
    }
    rect(0, 214, BW, BH - 214, "#2a1d16");
    rect(0, 214, BW, 2, `rgba(255,175,115,${0.05 + rise * 0.06})`);
    rect(0, 218, BW, BH - 218, "#3a281c");
    for (let i = 0; i < 9; i++) rect(150 + i * 18, 224 + i * 3, 60 - i * 4, 2, "#4a3424");
    for (let i = 0; i < 7; i++) {
      rect(186 + i * 16, 230 + i * 3, 2 + (i % 2), 1, `rgba(255,205,130,${0.08 + 0.05 * Math.sin(t + i)})`);
    }
    lightPool(167, 220, 76, "#ffb070", 0.05 + rise * 0.04);
    // 街上的灯串
    for (let i = 0; i < 11; i++) {
      const lx = 36 + i * 40;
      const ly = 201 + Math.round(Math.sin(i * 1.7 + t * 0.7) * 1);
      const glow = 0.12 + 0.08 * (0.5 + 0.5 * Math.sin(t * 1.6 + i));
      rect(lx, ly, 2, 3, "#3a2410");
      rect(lx, ly + 1, 2, 1, `rgba(255,206,120,${0.35 + glow})`);
      lightPool(lx + 1, ly + 2, 7, "#ffcf8a", glow);
    }
    // 大门
    rect(118, 180, 10, 42, "#3a281c");
    rect(206, 180, 10, 42, "#3a281c");
    rect(118, 176, 98, 8, "#4a3424");
    rect(126, 184, 82, 36, "#241811");
    lightPool(167, 181, 9, "#ffcf8a", 0.12);
    rect(166, 178, 3, 4, "rgba(255,210,130,0.8)");
    // 旧守夜人：逆光剪影，化作光粒与一盏灯
    const fade = clamp(1 - Math.max(0, t - 4.5) / 3.5, 0, 1);
    lightPool(167, 198, 36, "#ffcf8a", 0.16 + 0.12 * (1 - fade));
    if (fade > 0) {
      const beam = ctx.createLinearGradient(0, 120, 0, 214);
      beam.addColorStop(0, "rgba(255,214,150,0)");
      beam.addColorStop(0.75, `rgba(255,214,150,${0.07 * fade})`);
      beam.addColorStop(1, "rgba(255,214,150,0)");
      ctx.fillStyle = beam;
      ctx.fillRect(158, 120, 18, 94);
      ctx.globalAlpha = fade;
      drawEndingFigure(167, 214, "#1b1220", false, 0);
      ctx.globalAlpha = 1;
      for (let i = 0; i < 24; i++) {
        const p = (t * 0.2 + i / 24) % 1;
        const angle = i * 2.4 + t * 0.8;
        const px = 167 + Math.cos(angle) * (5 + p * 12);
        const py = 208 - p * 76;
        rect(px, py, 1, 1, `rgba(255,224,160,${(1 - p) * fade * 0.85})`);
      }
    }
    const lamp = clamp(1 - fade / 0.7, 0, 1);
    if (lamp > 0) {
      lightPool(167, 197, 18, "#ffd79a", 0.2 * lamp);
      rect(165, 192, 4, 6, "#3a2410");
      rect(166, 193, 2, 3, `rgba(255,220,150,${0.55 + 0.35 * lamp})`);
    }
    // 新旅人：从东边走进来
    const nx = 430 - Math.min(1, t / 7) * 150;
    const walking = t < 8;
    const bob = walking ? Math.sin(t * 9) * 1 : 0;
    if (walking && t > 0.6) {
      for (let i = 0; i < 3; i++) {
        const d = (t * 2.2 + i * 0.33) % 1;
        rect(nx + 8 + d * 10, 212 - d * 2, 1, 1, `rgba(220,190,150,${(1 - d) * 0.3})`);
      }
    }
    if (t > 0.5) drawEndingFigure(nx, 214 + bob, "#c98a4a", true, t);
    lightPool(nx + 5, 206, 18, "#ffb070", 0.08);
    lightPool(nx, 216, 26, "#ffb070", 0.05);
    // 跟在后面的小猫
    if (t > 1.6) drawEndingCat(nx - 20 + Math.sin(t * 9) * 1, 214, t);
    // 空气里慢慢浮起的暖色光点
    if (t > 7) {
      for (let i = 0; i < 14; i++) {
        const fx = 40 + ((i * 67 + Math.sin(t * 0.6 + i) * 20 + BW) % BW);
        const fy = 198 + Math.sin(t * 1.2 + i * 1.3) * 8;
        rect(fx, fy, 1, 1, `rgba(255,214,150,${0.12 + 0.2 * (0.5 + 0.5 * Math.sin(t * 2 + i))})`);
      }
    }
    // 门口悄悄出来送行的镇民
    if (t > 9) {
      const shown = clamp((t - 9) / 1.2, 0, 1);
      ctx.globalAlpha = shown;
      drawEndingFolk(104, 214, "#241528", false, t);
      drawEndingFolk(378, 214, "#241528", true, t);
      ctx.globalAlpha = 1;
    }
    // 字幕逐句淡入淡出（底部压暗，保证在亮地面上也读得清）
    const captionBg = ctx.createLinearGradient(0, 230, 0, 260);
    captionBg.addColorStop(0, "rgba(5,4,9,0)");
    captionBg.addColorStop(1, "rgba(5,4,9,0.62)");
    ctx.fillStyle = captionBg;
    ctx.fillRect(0, 230, BW, 30);
    const captions = [
      ["第三百年的清晨，星落镇的门自己开了。", 0, "#f3e3b8"],
      ["旧守夜人的影子，慢慢化成了一盏灯。", 3, "#f3e3b8"],
      ["一个陌生的旅人，背着旧货箱走进来。", 6, "#f3e3b8"],
      ["他抬头看见满街的灯，和柜台上的剑。", 9, "#f3e3b8"],
      ["「这里……需要人守着，对吗？」", 12, "#ffd75a"]
    ];
    for (const [line, start, color] of captions) {
      if (t < start || t > start + 3.4) continue;
      const a = clamp(Math.min((t - start) / 0.45, (start + 3.2 - t) / 0.45), 0, 1);
      ctx.globalAlpha = a;
      text(line, 240, 238, color, 10, "center", "#1a1008");
      ctx.globalAlpha = 1;
    }
    // 终场木牌
    if (t >= 13) {
      const u = clamp((t - 13) / 1.1, 0, 1);
      const a = 1 - (1 - u) * (1 - u);
      ctx.fillStyle = `rgba(5,4,9,${0.3 * a})`;
      ctx.fillRect(0, 0, BW, BH);
      lightPool(240, 132, 100, "#ffd75a", 0.04 + 0.02 * Math.sin(t * 2.2));
      ctx.globalAlpha = a;
      board(112, 74, 256, 118);
      text("至此，通关", 240, 100, "#ffe9a8", 26, "center", "#4a2e14");
      text("三百年后，新的守护者推开了门。", 240, 130, "#c2ad86", 10, "center", "#20140a");
      text(`第 ${game.legend.cycle} 轮回 · 守护仍在继续`, 240, 148, "#8f7c5c", 9, "center");
      text("—— 献给每一个愿意留下的人 ——", 240, 162, "#8f7c5c", 8, "center");
      text("按 Enter 回到标题", 240, 178, "#ffd75a", 9, "center");
      // 木牌上扫过一道光
      const sweep = clamp((t - 13.4) / 1.8, 0, 1);
      if (sweep > 0 && sweep < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(112, 74, 256, 118);
        ctx.clip();
        const sx = 100 + sweep * 300;
        const shine = ctx.createLinearGradient(sx - 50, 0, sx + 50, 0);
        shine.addColorStop(0, "rgba(255,240,200,0)");
        shine.addColorStop(0.5, "rgba(255,240,200,0.22)");
        shine.addColorStop(1, "rgba(255,240,200,0)");
        ctx.fillStyle = shine;
        ctx.fillRect(100, 70, 300, 130);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 18; i++) {
        const p = (t * 0.12 + i * 0.11) % 1;
        const px = 120 + ((i * 53 + Math.sin(t * 0.7 + i) * 30) % 240);
        const py = 190 - p * 120;
        rect(px, py, 1, 1, `rgba(255,220,150,${(1 - p) * a * 0.35})`);
      }
    }
    // 暗角：开头收紧，随天亮慢慢打开
    const focus = 1 - clamp((t - 1) / 7, 0, 1);
    const vignette = ctx.createRadialGradient(240, 130, 80 + focus * 26, 240, 130, 250 - focus * 16);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, `rgba(0,0,0,${0.3 + focus * 0.2})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, BW, BH);
    if (t < 0.7) {
      ctx.fillStyle = `rgba(255,228,180,${(1 - t / 0.7) * 0.35})`;
      ctx.fillRect(0, 0, BW, BH);
    }
    if (t < 1.4) {
      ctx.fillStyle = `rgba(5,4,9,${1 - t / 1.4})`;
      ctx.fillRect(0, 0, BW, BH);
    }
    drawEndingGrain();
    drawEndingBars();
  }

  function drawEndingFigure(x, baseY, color, traveler, t) {
    const walking = traveler && t > 0.5 && t < 8;
    const swing = walking ? Math.sin(t * 10) : 0;
    const bob = walking ? Math.abs(swing) * 0.8 : 0;
    rect(x - 7, baseY - 1, 15, 2, "rgba(0,0,0,0.28)");
    // 腿：交替迈步
    rect(x - 4 + swing * 1.4, baseY - 8, 3, 8, color);
    rect(x + 2 - swing * 1.4, baseY - 8, 3, 8, color);
    if (traveler) {
      rect(x - 4 + swing * 1.4, baseY - 2, 4, 2, "#6b4a2f");
      rect(x + 1 - swing * 1.4, baseY - 2, 4, 2, "#6b4a2f");
    }
    rect(x - 5, baseY - 19 + bob, 11, 12, color);
    if (traveler) {
      rect(x - 9, baseY - 17 + bob, 4, 9, "#8a5a34");
      rect(x - 8, baseY - 16 + bob, 2, 4, "#a06a3e");
      rect(x + 3, baseY - 17 + bob, 2, 10, "#6b4a2f");
      rect(x + 6, baseY - 10 + bob, 6, 2, "#c2ad86");
      rect(x - 5, baseY - 20 + bob, 11, 2, "#a8433a");
      rect(x - 7 - Math.abs(swing) * 2, baseY - 20 + bob, 2, 4, "#a8433a");
      rect(x - 4 - swing * 2, baseY - 15 + bob, 1, 6, "#b8794a");
    } else {
      rect(x - 7, baseY - 18, 3, 14, color);
      rect(x + 5, baseY - 17, 2, 12, color);
    }
    rect(x - 3, baseY - 25 + bob, 7, 6, traveler ? "#e8c090" : color);
    rect(x - 4, baseY - 27 + bob, 8, 3, traveler ? "#4a3226" : color);
    if (traveler) rect(x + 3, baseY - 23 + bob, 1, 1, "#3a2418");
  }

  function drawEndingCat(x, baseY, t) {
    const bob = Math.abs(Math.sin(t * 9)) * 1;
    rect(x - 4, baseY - 4 - bob, 8, 3, "#2a1a32");
    rect(x + 3, baseY - 8 - bob, 3, 4, "#2a1a32");
    rect(x + 3, baseY - 9 - bob, 1, 2, "#2a1a32");
    rect(x + 5, baseY - 9 - bob, 1, 2, "#2a1a32");
    rect(x + 5, baseY - 7 - bob, 1, 1, "rgba(255,200,130,0.65)");
    rect(x + 5, baseY - 5 - bob, 1, 2, "rgba(255,190,120,0.3)");
    const tail = Math.sin(t * 5) * 2;
    rect(x - 6, baseY - 5 - bob + tail * 0.4, 2, 1, "#2a1a32");
  }

  function drawEndingFolk(x, baseY, color, wave, t) {
    rect(x - 6, baseY - 1, 13, 2, "rgba(0,0,0,0.22)");
    rect(x - 3, baseY - 15, 7, 11, color);
    rect(x - 2, baseY - 21, 5, 6, color);
    rect(x + 3, baseY - 15, 1, 11, "rgba(255,190,120,0.28)");
    if (wave) {
      const up = Math.sin(t * 4) * 2;
      rect(x + 4, baseY - 20 + up, 1, 7, color);
    } else {
      rect(x - 4, baseY - 14, 1, 7, color);
      rect(x + 4, baseY - 13, 1, 3, "rgba(255,210,130,0.5)");
    }
    rect(x + 1, baseY - 19, 1, 1, "rgba(255,210,140,0.55)");
  }

  function drawEndingGrain() {
    for (let i = 0; i < 90; i++) {
      const gx = (Math.random() * BW) | 0;
      const gy = (Math.random() * BH) | 0;
      rect(gx, gy, 1, 1, Math.random() > 0.5 ? "rgba(255,240,220,0.035)" : "rgba(0,0,0,0.055)");
    }
    for (let y = 1; y < BH; y += 4) rect(0, y, BW, 1, "rgba(0,0,0,0.022)");
  }

  function drawEndingBars() {
    rect(0, 0, BW, 10, "#050409");
    rect(0, BH - 10, BW, 10, "#050409");
    rect(0, 10, BW, 1, "rgba(201,150,58,0.24)");
    rect(0, BH - 11, BW, 1, "rgba(201,150,58,0.2)");
  }

  function drawTitle() {
    uiButtons.length = 0;
    // 手绘像素夜景：星空、月亮、山脊、小镇与地下城入口
    const t = game.time;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, BH);
    skyGrad.addColorStop(0, "#080a1c");
    skyGrad.addColorStop(0.5, "#161632");
    skyGrad.addColorStop(1, "#262041");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, BW, BH);
    for (let i = 0; i < 84; i++) {
      const x = (i * 73 + 13) % BW;
      const y = (i * 41 + 7) % 168;
      const twinkle = 0.3 + 0.7 * Math.abs(Math.sin(t * 1.2 + i * 0.7));
      rect(x, y, i % 11 === 0 ? 2 : 1, 1, `rgba(240,236,208,${0.2 + twinkle * 0.6})`);
    }
    for (let dy = -15; dy <= 15; dy++) {
      const width = Math.round(Math.sqrt(225 - dy * dy) * 2);
      rect(392 - width / 2, 50 + dy, width, 1, dy < -4 ? "#f8f1d6" : "#e6dcb9");
    }
    lightPool(392, 50, 56, "#f4e7c0", 0.09);
    for (let x = 0; x < BW; x += 8) {
      const heightFar = 24 + Math.round(Math.sin(x * 0.021) * 11 + Math.sin(x * 0.047) * 5);
      rect(x, 158 - heightFar, 8, heightFar + 2, "#12132c");
      const heightNear = 14 + Math.round(Math.sin(x * 0.033 + 2) * 7);
      rect(x, 168 - heightNear, 8, heightNear + 2, "#191a38");
    }
    const houses = [[10, 204, 48, 34], [62, 196, 40, 42], [108, 206, 34, 32], [150, 198, 46, 40], [204, 208, 30, 30], [240, 198, 42, 40], [288, 206, 36, 32], [330, 196, 48, 42], [386, 206, 34, 32], [426, 200, 48, 38]];
    for (const [hx, hy, hw, hh] of houses) {
      rect(hx, hy, hw, hh, "#0c0b18");
      for (let row = 0; row < 7; row++) rect(hx + row * 2, hy - row * 2, hw - row * 4, 2, "#0c0b18");
      const glow = 0.55 + 0.35 * Math.sin(t * 0.9 + hx);
      rect(hx + 8, hy + 10, 5, 7, `rgba(255,203,110,${glow})`);
      rect(hx + hw - 14, hy + 14, 5, 7, `rgba(246,180,90,${0.4 + glow * 0.4})`);
      lightPool(hx + 10, hy + 14, 14, "#ffc46a", 0.05);
    }
    rect(0, 230, BW, 40, "#07060d");
    for (let row = 0; row < 17; row++) {
      const width = 22 + row * 5;
      rect(240 - width / 2, 196 + row * 2, width, 2, "#05040a");
    }
    rect(198, 214, 4, 16, "#241811");
    rect(278, 214, 4, 16, "#241811");
    lightPool(202, 216, 26, "#ff9d4d", 0.2);
    lightPool(276, 216, 26, "#ff9d4d", 0.2);
    for (let i = 0; i < 10; i++) {
      const rise = (t * 0.1 + i * 0.11) % 1;
      rect(150 + i * 24 + Math.sin(t + i) * 4, 214 - rise * 58, 1, 1, `rgba(255,190,110,${0.4 - rise * 0.34})`);
    }
    // 上下压暗，保证标题与按钮可读
    const topShade = ctx.createLinearGradient(0, 0, 0, 128);
    topShade.addColorStop(0, "rgba(8,6,12,0.94)");
    topShade.addColorStop(0.55, "rgba(8,6,12,0.72)");
    topShade.addColorStop(0.85, "rgba(8,6,12,0.35)");
    topShade.addColorStop(1, "rgba(8,6,12,0)");
    ctx.fillStyle = topShade;
    ctx.fillRect(0, 0, BW, 128);
    const bottomShade = ctx.createLinearGradient(0, 150, 0, BH);
    bottomShade.addColorStop(0, "rgba(8,6,12,0)");
    bottomShade.addColorStop(1, "rgba(8,6,12,0.92)");
    ctx.fillStyle = bottomShade;
    ctx.fillRect(0, 150, BW, BH - 150);
    // 阴影层之后重绘月面，保留月光通透感与环形山
    lightPool(392, 50, 82, "#f6e9c6", 0.1);
    for (let dy = -15; dy <= 15; dy++) {
      const width = Math.round(Math.sqrt(225 - dy * dy) * 2);
      rect(392 - width / 2, 50 + dy, width, 1, dy < -5 ? "#fff6d9" : "#efe4c2");
    }
    rect(385, 44, 4, 3, "rgba(196,184,150,0.5)");
    rect(398, 52, 5, 4, "rgba(196,184,150,0.42)");
    rect(389, 57, 3, 2, "rgba(196,184,150,0.36)");
    rect(401, 43, 2, 2, "rgba(196,184,150,0.32)");
    rect(378, 57, 60, 2, "rgba(24,24,46,0.22)");
    rect(388, 60, 40, 1, "rgba(24,24,46,0.14)");
    // 标题两侧的铜饰短线与菱形端点
    const titleWidth = measure("我的地下城", 30);
    const halfTitle = Math.round(titleWidth / 2);
    for (const dir of [-1, 1]) {
      const sx = 240 + dir * (halfTitle + 12);
      rect(dir < 0 ? sx - 26 : sx, 28, 26, 1, "rgba(232,199,117,0.62)");
      rect(sx + (dir < 0 ? -1 : 0), 26, 3, 3, C.brass1);
      rect(sx + (dir < 0 ? 0 : 1), 27, 1, 1, C.brass0);
    }
    text("我的地下城", 240, 16, "#ffe9a8", 30, "center", "#3a2410");
    text("MY DUNGEON", 240, 52, "#e8c775", 10, "center", "#2a1a0c");
    rect(170, 66, 140, 1, "rgba(232,199,117,0.7)");
    rect(206, 69, 68, 1, "rgba(232,199,117,0.22)");
    text("白天经营小店，夜晚深入地底", 240, 78, "#f7ead0", 12, "center", "rgba(0,0,0,0.75)");
    text("把每一次冒险，变成星落镇的繁荣", 240, 94, "#f7ead0", 12, "center", "rgba(0,0,0,0.75)");
    if (game.legend?.completed) {
      text(`第 ${game.legend.cycle} 轮回 · 三百年之约已完成`, 240, 118, "#ffd75a", 11, "center", "rgba(0,0,0,0.85)");
      text("新的守护者正在镇上等你", 240, 134, "#cbb894", 10, "center", "rgba(0,0,0,0.85)");
    }
    if (game.hadSave) {
      drawCanvasButton(W / 2 - 238, 456, 220, 44, "继续冒险", () => startGame(false), true);
      drawCanvasButton(W / 2 + 18, 456, 220, 44, "开始新游戏", () => startGame(true));
    } else {
      drawCanvasButton(W / 2 - 130, 456, 260, 44, "开始冒险", () => startGame(false), true);
    }
    text("原创程序像素 · 自动保存 · 离线可玩", 240, 256, "#cbb894", 10, "center", "rgba(0,0,0,0.85)");
  }

  function drawDeath() {
    rect(0, 0, BW, BH, "rgba(30,10,10,0.7)");
    board(90, 60, 300, 176);
    text("探险失败", 240, 76, "#ff9b91", 24, "center", "#4a1410");
    drawCart(240, 106);
    text("你被旅店老板救回了星落镇", 240, 138, C.uiText, 12, "center");
    text(`遗失了 ${game.deathLoss || 0} 件未上架战利品，金币与装备保留`, 240, 156, C.uiMuted, 12, "center");
    drawCanvasButton(W / 2 - 120, 360, 240, 40, "在旅店醒来", respawn, true);
    text("按 Enter 继续", 240, 208, C.uiMuted, 12, "center");
  }

  function drawPause() {
    rect(0, 0, BW, BH, "rgba(12,9,6,0.7)");
    board(140, 48, 200, 172);
    text("游戏暂停", 240, 62, "#ffe2a0", 24, "center", "#4a2e14");
    text("怪物、顾客与所有计时均已暂停", 240, 94, C.uiMuted, 12, "center");
    menuRow("继续游戏", 120, () => { game.paused = false; });
    menuRow("操作说明", 146, () => { game.paused = false; game.helpOpen = true; });
    menuRow("保存并返回标题", 172, () => { saveGame(); game.mode = "title"; game.paused = false; });
  }

  function drawBeastBattle() {
    const battle = game.battle;
    const player = activeBeast();
    if (!battle || !player) return;
    const wild = battle.wild;
    const playerSpecies = BEAST_SPECIES[player.species];
    const wildSpecies = BEAST_SPECIES[wild.species];
    const playerStats = beastStats(player);
    const wildStats = beastStats(wild);
    drawBattleStage(playerSpecies, wildSpecies);
    // 月光光柱与双方接地阴影，加强舞台光影
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const beam = ctx.createLinearGradient(0, 20, 0, 132);
    beam.addColorStop(0, "rgba(200,190,255,0.10)");
    beam.addColorStop(1, "rgba(200,190,255,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(228, 20);
    ctx.lineTo(252, 20);
    ctx.lineTo(340, 132);
    ctx.lineTo(140, 132);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    groundShadow(104 + Math.round(battle.fx.playerLunge * 14), 127, 34, 0.3);
    groundShadow(374 - Math.round(battle.fx.wildLunge * 14), 127, 40, 0.3);
    text(`伙伴对战 · 回合 ${battle.turn}`, 240, 18, "#ffe2a0", 24, "center", "#4a2e14");
    const bob = Math.round(Math.sin(game.time * 2.4) * 1.5);
    const lungeP = Math.round(battle.fx.playerLunge * 14);
    const lungeW = Math.round(battle.fx.wildLunge * 14);
    const blinkP = battle.fx.playerHurt > 0.55 && Math.floor(game.time * 16) % 2 === 0;
    const blinkW = battle.fx.wildHurt > 0.55 && Math.floor(game.time * 16) % 2 === 0;
    ctx.save();
    if (blinkP) ctx.globalAlpha = 0.55;
    paintBeast(player.species, 74 + lungeP, 60 + bob, false, 3);
    ctx.restore();
    ctx.save();
    if (blinkW) ctx.globalAlpha = 0.55;
    paintBeast(wild.species, 344 - lungeW, 60 - bob, true, 3);
    ctx.restore();
    if (window.PixelVfx && window.PixelVfx.ready) {
      for (const effect of battle.effects) {
        window.PixelVfx.blit(ctx, effect.id, effect.x, effect.y, {
          t: effect.t,
          scale: effect.scale,
          alpha: Math.max(0, 1 - effect.t / 0.6)
        });
      }
    }
    // 程序化冲击光，贴图未就绪时也能读出命中反馈
    for (const effect of battle.effects) {
      if (effect.id === "impact_ring") continue;
      const life = 1 - effect.t / 0.3;
      if (life <= 0) continue;
      for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 2 + effect.t * 8;
        const length = 5 + (1 - life) * 11;
        rect(Math.round(effect.x + Math.cos(angle) * length), Math.round(effect.y + Math.sin(angle) * length), 3, 3, `rgba(255,245,190,${0.9 * life})`);
      }
      rect(effect.x - 1, effect.y - 1, 2, 2, `rgba(255,255,255,${0.9 * life})`);
    }
    text(`${playerSpecies.name}${player.elite ? " ★" : ""} · Lv.${player.level}${playerStats.speed >= wildStats.speed ? " · 先手" : ""}`, 104, 44, playerSpecies.color, 12, "center");
    text(`野生 ${wild.elite ? "★" : ""}${wildSpecies.name} · Lv.${wild.level}${playerStats.speed < wildStats.speed ? " · 先手" : ""}`, 372, 44, wildSpecies.color, 12, "center");
    bar(40, 126, 150, 8, Math.max(0, battle.shown.player) / playerStats.maxHp, battle.shown.player / playerStats.maxHp < 0.3 ? "#e2574c" : C.hp, C.hpDark);
    bar(290, 126, 150, 8, Math.max(0, battle.shown.wild) / wildStats.maxHp, battle.shown.wild / wildStats.maxHp < 0.3 ? "#e2574c" : C.hp, C.hpDark);
    for (let i = 1; i < 4; i++) {
      rect(40 + i * 37, 126, 1, 8, "rgba(0,0,0,0.28)");
      rect(290 + i * 37, 126, 1, 8, "rgba(0,0,0,0.28)");
    }
    text(`${Math.ceil(player.hp)}/${playerStats.maxHp}`, 115, 136, C.uiText, 10, "center");
    text(`${Math.ceil(wild.hp)}/${wildStats.maxHp}`, 365, 136, C.uiText, 10, "center");
    for (const number of battle.numbers) {
      const progress = 1 - number.life / number.maxLife;
      const y = 116 - Math.round(progress * 22);
      ctx.globalAlpha = Math.min(1, number.life / 0.35);
      text(number.text, number.side === "wild" ? 372 : 108, y, number.color, 12, "center", "rgba(0,0,0,0.65)");
      ctx.globalAlpha = 1;
    }
    const logs = battle.log.slice(-2);
    logs.forEach((line, index) => text(line, 240, 150 + index * 12, index === logs.length - 1 ? "#fff0bd" : C.uiMuted, 12, "center"));
    text(`捕捉率 ${Math.round(captureChance() * 100)}% · 捕捉球 ${game.beasts.balls}${wild.elite ? " · 精英更警觉" : ""}`, 240, 176, C.glow2, 12, "center");
    rect(26, 188, 428, 16, "rgba(10,8,16,0.72)");
    text(typeTip(wildSpecies.type), 240, 192, "#d3e0f2", 10, "center", "rgba(0,0,0,0.7)");
    const labels = [0, 1, 2].map(index => {
      const skill = playerSpecies.skills[index];
      if (!skill) return `${index + 1} —`;
      const locked = skill.unlock && player.level < skill.unlock;
      const mark = beastEffectiveness(skill.type, wildSpecies.type) > 1 ? "↑" : beastEffectiveness(skill.type, wildSpecies.type) < 1 ? "↓" : "";
      return locked ? `${index + 1} ${skill.name}（Lv.${skill.unlock}）` : `${index + 1} ${skill.name} ${skill.power}${mark}`;
    });
    drawCanvasButton(52, 414, 272, 32, labels[0], () => battleAction("skill", 0), true);
    drawCanvasButton(344, 414, 272, 32, labels[1], () => battleAction("skill", 1));
    drawCanvasButton(636, 414, 272, 32, labels[2], () => battleAction("skill", 2));
    drawCanvasButton(52, 452, 272, 32, "4 换伙伴", () => battleAction("switch"));
    drawCanvasButton(344, 452, 272, 32, `5 捕捉 ${Math.round(captureChance() * 100)}%`, () => battleAction("capture"));
    drawCanvasButton(636, 452, 272, 32, "6 逃跑 70%", () => battleAction("flee"));
    if (battle.flash > 0) rect(0, 0, BW, BH, `rgba(255,255,255,${Math.min(0.5 * FX_COMFORT.flash, battle.flash * 4)})`);
  }

  function drawBattleStage(playerSpecies, wildSpecies) {
    rect(0, 0, BW, BH, "rgba(8,6,14,0.93)");
    board(20, 12, 440, 244);
    // 冷紫地牢夜空，取自《美术设定》砖墙色系
    rect(26, 18, 428, 112, "#181226");
    for (let i = 0; i < 6; i++) {
      rect(26, 26 + i * 16, 428, 16, `rgba(${32 + i * 4},${26 + i * 4},${46 + i * 5},0.55)`);
    }
    ctx.fillStyle = "rgba(226,214,255,0.12)";
    ctx.beginPath();
    ctx.arc(240, 46, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(240,232,255,0.35)";
    ctx.beginPath();
    ctx.arc(240, 46, 10, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 9; i++) {
      rect(40 + (i * 53) % 400, 26 + (i * 31) % 58, 1, 1, "rgba(220,210,255,0.5)");
    }
    // 洞穴剪影与地面
    for (let x = 26; x < 454; x += 26) {
      const h = 10 + ((x * 7) % 22);
      rect(x, 130 - h, 24, h, "#141020");
    }
    rect(26, 130, 428, 64, "#2a2438");
    rect(26, 130, 428, 2, "#5c4f6e");
    rect(26, 134, 428, 1, "#362e40");
    for (let i = 0; i < 40; i++) {
      rect(30 + (i * 37) % 420, 142 + (i * 17) % 46, 2, 1, "rgba(255,240,255,0.05)");
    }
    battleAura(95, 104, playerSpecies.color);
    battleAura(365, 104, wildSpecies.color);
    // 缓慢上升的尘埃
    for (let i = 0; i < 14; i++) {
      const t = (game.time * 0.22 + i * 0.071) % 1;
      rect(38 + (i * 131) % 404, 128 - Math.round(t * 86), 1, 1, `rgba(226,216,255,${0.3 - t * 0.22})`);
    }
  }

  function battleAura(cx, cy, color) {
    const gradient = ctx.createRadialGradient(cx, cy, 3, cx, cy, 40);
    gradient.addColorStop(0, hexToRgba(color, 0.3));
    gradient.addColorStop(0.6, hexToRgba(color, 0.1));
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(cx - 40, cy - 40, 80, 80);
  }

  function hexToRgba(hex, alpha) {
    const value = parseInt(hex.slice(1), 16);
    return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
  }

  function typeTip(defenseType) {
    const beats = { 火: "草", 草: "水", 水: "火" };
    const weak = Object.keys(beats).find(key => beats[key] === defenseType);
    return weak ? `提示：${weak} ＞ ${defenseType}（↑ 克制 · ↓ 受制）` : "提示：岩石系没有克制关系，稳定输出";
  }

  // 终章预览：把守护纪年直接推到指定年份（帮助面板里的开发者入口）
  function jumpGuardYear(target) {
    if (!game.legend) game.legend = { year: GUARD_START_YEAR, cycle: 1, completed: false, introShown: true };
    const year = clamp(Math.round(target), GUARD_START_YEAR, GUARD_END_YEAR);
    game.legend.completed = false;
    game.legend.year = year;
    game.day = Math.max(game.day, year);          // 天数与纪年对齐，面板显示不会倒回去
    game.dayClock = 0;
    saveGame();
    panelDirty = true;
    playSound("upgrade");
    addMessage(`守护纪年已推进到第 ${year} 年（第 ${game.day} 天）。再过去一天，终章就会开始。`, "rare");
  }
  function previewEnding() {
    if (!game.legend) game.legend = { year: GUARD_END_YEAR, cycle: 1, completed: false, introShown: true };
    game.legend.completed = false;
    game.legend.year = GUARD_END_YEAR;
    game.day = Math.max(game.day, GUARD_END_YEAR);
    saveGame();
    startEnding();
  }

  function drawHelp() {
    rect(0, 0, BW, BH, "rgba(12,9,6,0.86)");
    parchment(30, 18, 420, 232);
    text("冒险者手册", 240, 28, C.ink, 24, "center");
    rect(48, 56, 384, 1, C.parchmentDark);
    const lines = [
      "A / D 或 ← / →   左右移动（城镇）",
      "地牢：WASD 走位 · J 普攻 · Shift 闪避 · Q 守式",
      "K 裂空斩 / L 回旋斩 / U 星辉波 / O 守护领域",
      "R 究极解放（FOCUS 满百）· C 已领悟技能",
      "空格 跳跃 · 闪避完美时机触发慢动作",
      "E 开门 / 宝箱 / 传送阵 / 设施 / NPC",
      "地牢清怪后：向东进入下一间，向西返回",
      "V 职业 · 转职 / 觉醒      Esc 取消 / 暂停"
    ];
    lines.forEach((line, index) => {
      text(line, 50, 56 + index * 12, C.ink, 10);
    });
    text("剑快连、锤重击：碎甲战锤破骷髅兵与魔像的护甲", 240, 158, C.inkSoft, 10, "center");
    text("每轮地下城布局 / 主题 / 怪物随机；Boss 掉专属武器", 240, 170, C.inkSoft, 10, "center");
    text("饰品在面板「饰品」页；建设可「加盖楼层」", 240, 182, C.inkSoft, 10, "center");
    // 底部按钮行：左右为终章预览（开发者选项），中间是关闭
    const canPreview = game.mode === "town" || game.mode === "interior";
    if (canPreview) text("开发者选项 · 终章预览", 240, 204, "rgba(90,58,26,0.72)", 10, "center");
    drawCanvasButton(W / 2 - 95, 430, 190, 36, "明白了", () => { game.helpOpen = false; });
    if (canPreview) {
      drawCanvasButton(W / 2 - 330, 430, 200, 36, "跳到第 299 年", () => { jumpGuardYear(GUARD_END_YEAR - 1); game.helpOpen = false; });
      drawCanvasButton(W / 2 + 140, 430, 200, 36, "直接看结局", () => { game.helpOpen = false; previewEnding(); });
    }
  }

  function drawCanvasButton(x, y, w, h, label, action, primary = false) {
    const bx = snap(x), by = snap(y), bw = snap(w), bh = snap(h);
    const hot = uiPointer.hit && uiPointer.x >= x && uiPointer.x <= x + w && uiPointer.y >= y && uiPointer.y <= y + h;
    if (game.mode === "title") drawTitlePlaque(bx, by, bw, bh, primary, hot);
    else {
      slat(bx, by, bw, bh, primary);
      if (hot) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "rgba(255,222,150,0.10)";
        ctx.fillRect(bx, by, bw, bh);
        ctx.restore();
        rect(bx, by, bw, 1, "rgba(255,240,190,0.75)");
        rect(bx, by + bh - 1, bw, 1, "rgba(255,240,190,0.35)");
      }
    }
    const size = bh >= 26 ? 24 : 12;
    text(label, bx + bw / 2, by + Math.round((bh - size) / 2) - 1, hot ? "#fff7de" : C.uiText, size, "center", "rgba(0,0,0,0.55)");
    uiButtons.push({ x, y, w, h, action, label });
  }

  // 标题界面的铜饰木牌按钮：深色底、双层铜边、悬停时扫光
  function drawTitlePlaque(x, y, w, h, primary, hot) {
    const pulse = primary ? 0.1 + 0.04 * Math.sin(game.time * 2.2) : 0.05;
    lightPool(x + w / 2, y + h / 2, w * 0.62, "#ffcf7a", pulse + (hot ? 0.1 : 0));
    rect(x, y, w, h, primary ? "#241610" : "#180f0a");
    const fill = ctx.createLinearGradient(0, y, 0, y + h);
    fill.addColorStop(0, primary ? "rgba(122,80,38,0.55)" : "rgba(72,48,28,0.5)");
    fill.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    const frame = hot ? "#ffe4a6" : primary ? C.brass0 : C.brass2;
    rect(x, y, w, 1, frame);
    rect(x, y + h - 1, w, 1, frame);
    rect(x, y, 1, h, frame);
    rect(x + w - 1, y, 1, h, frame);
    rect(x + 2, y + 2, w - 4, 1, "rgba(255,230,170,0.25)");
    for (const [cx, cy] of [[4, 4], [w - 6, 4], [4, h - 6], [w - 6, h - 6]]) rect(x + cx, y + cy, 2, 2, primary ? C.brass0 : C.brass1);
    const mid = y + Math.floor(h / 2);
    rect(x + 8, mid, 9, 1, "rgba(240,199,90,0.4)");
    rect(x + w - 17, mid, 9, 1, "rgba(240,199,90,0.4)");
    if (hot) {
      const sweep = ((game.time * 110) % (w + 48)) - 24;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(255,232,180,0.14)";
      ctx.fillRect(x + sweep, y + 1, 14, h - 2);
      ctx.restore();
    }
  }

  // ---------- 画布适配与字体加载 ----------
  function fitCanvas() {
    const host = canvas.parentElement;
    if (!host || typeof ResizeObserver === "undefined") return;
    const apply = () => {
      const available = host.clientWidth || 0;
      if (!available) return;
      const scale = Math.floor(available / W);
      canvas.style.width = scale >= 1 ? `${scale * W}px` : "100%";
    };
    new ResizeObserver(apply).observe(host);
    apply();
  }
  function loadPixelFonts() {
    if (!document.fonts || typeof document.fonts.load !== "function") return;
    const loads = ['12px "FusionPixel12"', '24px "FusionPixel12"', '10px "ArkPixel10"'].map(spec => document.fonts.load(spec));
    Promise.all(loads).then(() => { cache = Object.create(null); if (typeof measureCache !== "undefined") measureCache.clear(); }, () => {});
  }

  // ---------- 总渲染：全部画到 480×270 缓冲，再 2 倍最近邻放大 ----------
  function render() {
    if (!ctx || !buffer) return;
    if (window.PixelVfx) window.PixelVfx.update();
    updateVfxObserver();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, BW, BH);
    if (game.mode === "ending") {
      uiButtons.length = 0;
      drawEnding();
      if (screen) {
        screen.imageSmoothingEnabled = false;
        screen.drawImage(buffer, 0, 0, W, H);
      }
      return;
    }
    const shake = Math.round(game.screenShake * FX_COMFORT.shake / PX);
    ctx.save();
    if (shake > 0) ctx.translate(Math.round(rand(-shake, shake)), Math.round(rand(-shake, shake)));
    if (game.mode === "dungeon" || (game.mode === "dead" && game.savedInDungeon)) {
      if (game.dungeon?.iso && window.MDIso) window.MDIso.draw(ctx);
      else drawDungeon();
    }
    else if (game.mode === "interior") drawInterior();
    else drawTown();
    ctx.restore();
    window.Hd2d?.worldPost?.(ctx, game);   // HD-2D 氛围层（hd2d.js）：移轴景深/泛光/调色/雾/粒子，HUD 之前执行保持 HUD 锐利
    if (game.mode !== "title") drawHUD();
    drawCombatHud();   // 战斗 HUD：技能栏 / 连击 / 技能横幅（内部按模式过滤）
    if (game.flash > 0) {
      ctx.fillStyle = `rgba(255,70,80,${game.flash * 0.35 * FX_COMFORT.flash})`;
      ctx.fillRect(0, 0, BW, BH);
    }
    uiButtons.length = 0;
    if (game.mode === "town") uiButtons.push(...townHotspots);
    if (game.battle) drawBeastBattle();
    if (game.mode === "title") drawTitle();
    if (game.mode === "dead") drawDeath();
    if (game.dialogue) drawDialogueOverlay();
    if (game.paused) drawPause();
    if (game.helpOpen) drawHelp();
    if (game.weddingPicker) drawWeddingPicker();
    if (screen) {
      screen.imageSmoothingEnabled = false;
      screen.drawImage(buffer, 0, 0, W, H);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
