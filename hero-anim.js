/* ============================================================
 * hero-anim.js — 逐帧动作模型层（战魂铭人式）
 *
 * 设计要点：
 *  1. 角色 = 一套「骨骼参数」（躯干前倾 / 头 / 双臂 / 双腿 / 武器角度 / 根位移）。
 *  2. 动作 = 关键帧表；把旧的动作表 poses（windup → hit → 收招）换算成关键帧，
 *     再用缓动采样出 8~32 张帧图，烘焙成横向图集（一帧一格的位图）。
 *  3. 播放时只做 drawImage，不再每帧重画几百个 fillRect；
 *     帧图按需烘焙 + LRU 淘汰，内存可控。
 *  4. 武器拖尾用同一套骨骼在 u-Δ 上采样，画出像素弧光（斩击的「丝滑感」来源）。
 *
 * 由 game.js 通过 window.HeroAnim.install(api) 注入绘图原语与精灵表；
 * api 未注入时 ready() 为 false，游戏自动回退旧的程序化绘制。
 * ============================================================ */
(() => {
  "use strict";

  const FW = 56;          // 单帧图集格宽（角色 20×30 + 武器/前倾余量）
  const FH = 52;
  const AX = 16;          // 角色局部原点(0,0) 在帧格里的位置
  const AY = 13;
  const D2R = Math.PI / 180;
  const MAX_CLIPS = 128;  // 图集缓存上限（超出后淘汰最早使用的）

  let api = null;
  const clips = new Map();     // key -> clip
  const order = [];            // LRU 顺序
  const clsIds = new Map();    // class 对象 -> id
  const weaponVariants = new Map();   // `${classId}@${weapon}` -> 带武器外观的 class 副本
  const moveIds = new Map();   // MOVES 定义对象 -> id
  const animState = new WeakMap();

  // ---------------------------------------------------------------- 工具
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rad = deg => deg * D2R;
  const vec = (deg, len) => [Math.cos(rad(deg)) * len, Math.sin(rad(deg)) * len];
  // 腿/躯干用：0° = 正向下，正值向前（+x）
  const vecD = (deg, len) => [Math.sin(rad(deg)) * len, Math.cos(rad(deg)) * len];

  function ease(type, t) {
    t = clamp(t, 0, 1);
    if (type === "in") return t * t;                           // 加速：起手蓄力 → 出手
    if (type === "out") return 1 - Math.pow(1 - t, 3);         // 减速：命中 → 收招
    if (type === "linear") return t;
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  // ---------------------------------------------------------------- 姿势 → 骨骼
  // 角度约定：0° = 正下方（腿）/ 正前方（武器），正值向 +x（角色面朝方向）。
  // legs = [大腿绝对角, 小腿绝对角]；hipY = 髋部高度；tilt = 躯干前倾（像素，正=前倾）。
  const P = (o) => Object.assign({
    near: [0, 9], far: [-1, 9], blade: null,
    legN: [0, 0], legF: [0, 0], hipY: 19.6, tilt: 0,
    headX: 0, headY: 0, oy: 0, bendN: 0, bendF: 0, rot: 0, weapon: true
  }, o);

  const POSE_RIG = {
    idle:      P({}),
    swingWind: P({ near: [-3, 2], far: [-2, 8], blade: -35, legN: [10, 4], legF: [-10, -2], tilt: -2, oy: 0 }),
    slash1:    P({ near: [6, -1], far: [-2, 8], blade: 6, legN: [16, 2], legF: [-14, -4], tilt: 2 }),
    slash2:    P({ near: [4, -7], far: [-2, 6], blade: -48, legN: [14, 0], legF: [-13, -4], tilt: 1.5 }),
    slashUp:   P({ near: [3, -9], far: [-2, 7], blade: -72, legN: [8, -2], legF: [-10, -2], tilt: -1 }),
    heavyWind: P({ near: [-4, -3], far: [-3, 7], blade: -62, legN: [8, 6], legF: [-8, 6], tilt: -3, oy: 1 }),
    heavyHit:  P({ near: [6, 3], far: [1, 8], blade: 42, legN: [20, 4], legF: [-18, -2], tilt: 3, oy: 1 }),
    thrustWind: P({ near: [-2, 4], far: [-2, 8], blade: -20, legN: [6, 2], legF: [-8, -2], tilt: -2 }),
    thrust:    P({ near: [8, 0], far: [-3, 6], blade: 0, legN: [22, 4], legF: [-20, -4], tilt: 2.5 }),
    punchWind: P({ near: [-2, 4], far: [-2, 8], legN: [6, 2], legF: [-8, 0], tilt: -2 }),
    punch:     P({ near: [8, 0], far: [-3, 7], legN: [18, 2], legF: [-16, -2], tilt: 2 }),
    punchLow:  P({ near: [7, 3], far: [-3, 7], legN: [12, 2], legF: [-12, 0], tilt: 1.5 }),
    punchUp:   P({ near: [3, -9], far: [-2, 7], legN: [6, 0], legF: [-6, 0], tilt: -1 }),
    kick:      P({ near: [-2, 6], far: [-4, 4], legN: [74, -4], legF: [-8, 0], hipY: 20, tilt: -1 }),
    spin:      P({ near: [4, 1], far: [-4, 1], legN: [40, 0], legF: [-20, 0], hipY: 20, tilt: 0, blade: 10 }),
    cast:      P({ near: [3, -3], far: [-1, 8], blade: -62, legN: [4, 0], legF: [-4, 0] }),
    castUp:    P({ near: [2, -9], far: [0, 8], blade: -86, legN: [3, 0], legF: [-3, 0] }),
    aim:       P({ near: [7, 0], far: [5, 1], blade: 0, legN: [8, 2], legF: [-8, -2] }),
    aimUp:     P({ near: [5, -6], far: [4, -5], blade: -28, legN: [8, 2], legF: [-8, -2] }),
    iai:       P({ near: [-1, 5], far: [-2, 8], blade: -30, legN: [8, 2], legF: [-10, -2], tilt: -2 }),
    jump:      P({ near: [-1, 8], far: [-2, 7], legN: [30, -18], legF: [-10, 4] }),
    roll:      P({ near: [3, 5], far: [-3, 5], legN: [50, -40], legF: [30, -30], hipY: 22 }),
    rise:      P({ near: [3, -9], far: [-2, 7], blade: -70, legN: [12, 0], legF: [-12, -2] }),
    air:       P({ near: [5, 2], far: [-2, 6], blade: 26, legN: [26, -10], legF: [-6, 4] }),
    // —— v2 新增姿势：格挡 / 咆哮 / 滑铲 / 推掌 / 装填 / 架炮 / 扇射 / 砸地收势 ——
    guard:     P({ near: [3, 6], far: [3, 7], blade: 4, legN: [8, 2], legF: [-8, -2], tilt: 1 }),
    howl:      P({ near: [-3, 10], far: [-4, 10], legN: [-4, 0], legF: [4, 0], tilt: -3 }),
    slide:     P({ near: [4, 4], far: [-2, 8], legN: [58, -28], legF: [-14, -6], hipY: 23, tilt: 7 }),
    palm:      P({ near: [7, -2], far: [5, -1], legN: [16, 2], legF: [-14, -4], tilt: 2.5, bendN: 2 }),
    reload:    P({ near: [-3, 7], far: [2, 6], legN: [6, 2], legF: [-8, -2], tilt: -1.5 }),
    brace:     P({ near: [6, 1], far: [4, 3], blade: 6, legN: [18, 6], legF: [-12, 0], tilt: 4 }),
    fan:       P({ near: [-6, 2], far: [4, 1], blade: -84, legN: [2, 0], legF: [-4, 0], tilt: -1 }),
    slamHold:  P({ near: [6, 6], far: [2, 8], blade: 48, legN: [10, -6], legF: [-10, -8], hipY: 23, tilt: 5 })
  };

  const STRIKE_POSES = new Set(["slash1", "slash2", "slashUp", "heavyHit", "thrust", "punch",
    "punchLow", "punchUp", "kick", "spin", "rise", "air", "aim", "palm", "brace", "fan", "slamHold", "slide"]);
  const WIND_POSES = new Set(["swingWind", "heavyWind", "thrustWind", "punchWind", "iai", "cast", "castUp", "reload", "guard", "howl"]);

  const REST_BLADE = { sword: 84, greatsword: 86, katana: 86, staff: -90, pistol: 0, dual: 0, cannon: 0, orb: -90, gauntlet: 0, hammer: -30 };

  function rigOf(name) { return Object.assign({}, POSE_RIG[name] || POSE_RIG.idle); }

  function rigLerp(a, b, t) {
    return {
      near: [lerp(a.near[0], b.near[0], t), lerp(a.near[1], b.near[1], t)],
      far: [lerp(a.far[0], b.far[0], t), lerp(a.far[1], b.far[1], t)],
      blade: lerp(a.blade || 0, b.blade || 0, t),
      legN: [lerp(a.legN[0], b.legN[0], t), lerp(a.legN[1], b.legN[1], t)],
      legF: [lerp(a.legF[0], b.legF[0], t), lerp(a.legF[1], b.legF[1], t)],
      hipY: lerp(a.hipY, b.hipY, t), tilt: lerp(a.tilt, b.tilt, t),
      headX: 0, headY: 0, oy: lerp(a.oy || 0, b.oy || 0, t),
      bendN: 0, bendF: 0, rot: 0, weapon: true
    };
  }

  // ---------------------------------------------------------------- 关键帧采样
  function sampleRig(clip, u) {
    const kfs = clip.kfs;
    if (kfs.length === 1) return Object.assign({}, kfs[0].rig, { pose: normKeyName(kfs[0].name) });
    u = clamp(u, 0, 1);
    let i = 0;
    while (i < kfs.length - 2 && u > kfs[i + 1].u) i++;
    const a = kfs[i], b = kfs[i + 1] || kfs[i];
    const span = Math.max(1e-6, b.u - a.u);
    const t = ease(b.ease || "inout", clamp((u - a.u) / span, 0, 1));
    const ra = a.rig, rb = b.rig;
    return {
      near: [lerp(ra.near[0], rb.near[0], t), lerp(ra.near[1], rb.near[1], t)],
      far: [lerp(ra.far[0], rb.far[0], t), lerp(ra.far[1], rb.far[1], t)],
      blade: lerp(ra.blade, rb.blade, t),
      legN: [lerp(ra.legN[0], rb.legN[0], t), lerp(ra.legN[1], rb.legN[1], t)],
      legF: [lerp(ra.legF[0], rb.legF[0], t), lerp(ra.legF[1], rb.legF[1], t)],
      hipY: lerp(ra.hipY, rb.hipY, t),
      tilt: lerp(ra.tilt, rb.tilt, t),
      headX: lerp(ra.headX, rb.headX, t),
      headY: lerp(ra.headY, rb.headY, t),
      oy: lerp(ra.oy, rb.oy, t),
      bendN: lerp(ra.bendN, rb.bendN, t),
      bendF: lerp(ra.bendF, rb.bendF, t),
      rot: lerp(ra.rot, rb.rot, t),
      weapon: t < 0.5 ? ra.weapon : rb.weapon,
      pose: normKeyName(t < 0.5 ? a.name : b.name)
    };
  }

  // ---------------------------------------------------------------- 动作 → 关键帧
  function normalizeRig(rig, look) {
    const r = Object.assign({}, rig);
    if (r.blade === null || r.blade === undefined) r.blade = restBlade(look);
    return r;
  }

  // 招式第一个伤害帧的时间（用于把「出招帧」对齐到真正打到人的那一刻）
  function firstHitTime(def, dur) {
    let t = Infinity;
    for (const s of def.steps || []) {
      if (s.hit || s.shoot) t = Math.min(t, s.at || 0);
      if (s.land && s.land.hit) t = Math.min(t, s.at || 0);
    }
    return Number.isFinite(t) ? t : dur * 0.25;
  }

  function moveKeyframes(def, look) {
    const dur = def.dur || 0.3;
    const src = (def.poses && def.poses.length ? def.poses : [[0, "idle"]]).slice();
    const names = new Set(src.map(p => p[1]));
    let ks;
    if (names.size <= 1) {
      // 单姿势招式（射击 / 施法 / 蓄力）：补出「预备 → 出招 → 保持 → 收招」
      const poseName = src[0][1];
      const base = normalizeRig(rigOf(poseName), look);
      const wind = normalizeRig(rigOf(poseName), look);
      wind.near = [base.near[0] * 0.5 - 1.5, base.near[1] * 0.5 + 1];
      wind.far = [base.far[0] * 0.6 - 0.5, base.far[1] + 1];
      wind.blade = base.blade - 26;
      wind.tilt = base.tilt - 2.5;
      wind.hipY = base.hipY + 0.6;
      const hitU = clamp(firstHitTime(def, dur) / dur, 0.12, 0.45);
      ks = [
        { u: 0, name: poseName + "Wind", ease: "linear", rig: wind },
        { u: hitU, name: poseName, ease: "in", rig: base },
        { u: Math.min(0.85, hitU + 0.28), name: poseName + "Hold", ease: "out", rig: base }
      ];
    } else {
      ks = src.map(([t, name]) => ({ u: clamp(t / dur, 0, 1), name, rig: normalizeRig(rigOf(name), look) }));
    }
    if (ks[0].u > 0.002) ks.unshift({ u: 0, name: ks[0].name, rig: ks[0].rig });
    // 收招：回 idle
    ks.push({ u: 1, name: "idle", rig: normalizeRig(rigOf("idle"), look) });
    // 去重
    const uniq = [];
    for (const k of ks) {
      const last = uniq[uniq.length - 1];
      if (last && Math.abs(last.u - k.u) < 1e-4) uniq[uniq.length - 1] = k;
      else uniq.push(k);
    }
    // 起手淡入：第一帧不硬切，从 idle 抺 35% 进来（0 帧过渡）
    if (uniq[0].u === 0) {
      const blended = rigLerp(normalizeRig(rigOf("idle"), look), uniq[0].rig, 0.45);
      uniq[0] = { u: 0, name: "blendIn", rig: blended };
      if (uniq[1]) uniq[1].u = Math.max(uniq[1].u, 0.1);
    }
    return uniq.map((k, i) => {
      const next = uniq[i + 1];
      let e = "inout";
      if (next) {
        if (STRIKE_POSES.has(normKeyName(next.name))) e = "in";      // 蓄力 → 爆发
        else if (STRIKE_POSES.has(normKeyName(k.name))) e = "out";   // 命中 → 收招
        else if (WIND_POSES.has(normKeyName(next.name))) e = "out";
      }
      return { u: k.u, name: k.name, ease: e, rig: k.rig };
    });
  }

  // 抽出的姿势名（去掉合成后缀）
  function normKeyName(name) {
    return String(name).replace(/(Wind|Hold|Windx)$/, "");
  }

  // ---------------------------------------------------------------- 循环动作（位移/待机/受击）
  function locoClip(id) {
    const n = id === "idle" ? 24 : id === "run" ? 14 : 6;
    const frames = [];
    for (let i = 0; i < n; i++) {
      const u = id === "idle" ? i / n : i / (n - 1);
      const r = rigOf("idle");
      if (id === "idle") {
        const ph = u * Math.PI * 2;
        const breath = Math.sin(ph);
        r.oy = 0;
        r.headY = breath > 0.35 ? -1 : 0;
        r.near = [0, 9 + (breath > 0.35 ? -1 : 0)];
        r.far = [-1, 9 + (breath > 0.35 ? -1 : 0)];
        r.tilt = 0.3 * breath;
        r.legN = [1, 0]; r.legF = [-1, 0];
      } else if (id === "run") {
        const ph = u * Math.PI * 2;
        const swing = Math.sin(ph);
        r.tilt = 2.2;
        r.oy = -Math.round(Math.abs(swing) * 1.2);
        r.hipY = 19.6;
        r.legN = [30 * swing, 30 * swing * 0.35 + 8];
        r.legF = [-30 * swing, -30 * swing * 0.35 - 4];
        r.near = [3 - 4 * swing, 8 - Math.abs(swing)];
        r.far = [-2 + 4 * swing, 8 - Math.abs(swing)];
        r.headY = -1;
      } else if (id === "jump") {
        r.tilt = 1.5;
        r.legN = [lerp(24, 40, u), lerp(-16, -26, u)];
        r.legF = [lerp(-6, -14, u), lerp(0, -10, u)];
        r.near = [lerp(0, 4, u), lerp(6, -4, u)];
        r.far = [lerp(-2, -1, u), lerp(6, 0, u)];
        r.headY = 0;
      } else if (id === "fall") {
        r.tilt = -0.5;
        r.legN = [lerp(10, 4, u), lerp(-4, 2, u)];
        r.legF = [lerp(-4, -8, u), lerp(2, -2, u)];
        r.near = [6, 2]; r.far = [-3, 6];
        r.oy = 0;
      } else if (id === "land") {
        const k = Math.sin(u * Math.PI);
        r.hipY = 19.6 + 3 * k;
        r.legN = [18 * k, -14 * k];
        r.legF = [-14 * k, -10 * k];
        r.tilt = 2 * k;
        r.near = [2, 9 + k]; r.far = [-2, 9 + k];
        r.headY = Math.round(k);
      } else if (id === "hurt") {
        const k = Math.sin(u * Math.PI);
        r.tilt = -4 * k;
        r.headX = -1;
        r.near = [-2, 4 - 3 * k];
        r.far = [-3, 6 - 3 * k];
        r.legN = [-6 * k, 0]; r.legF = [4 * k, 0];
      } else if (id === "roll") {
        // 翻滚：抱膝成球，整帧旋转（烘焙时贴回，像素不糊）
        const k = Math.sin(clamp(u * 1.1, 0, 1) * Math.PI);
        r.rot = 360 * ease("inout", u);
        r.hipY = 22.5;
        r.legN = [lerp(14, 132, k), lerp(0, -42, k)];
        r.legF = [lerp(-6, 118, k), lerp(0, -32, k)];
        r.near = [lerp(0, 3, k), lerp(9, 10, k)];
        r.far = [lerp(-1, -2, k), lerp(9, 10, k)];
        r.tilt = 8 * k;
        r.headY = Math.round(4 * k);
        r.headX = Math.round(2 * k);
        r.oy = -1 * k;
      }
      frames.push({ u: i / Math.max(1, n - 1), rig: r });
    }
    // 站地类动作贴地（跳 / 落 / 翻滚不贴，空中和旋转需要自由高度）
    const grounded = id === "idle" || id === "run" || id === "land" || id === "hurt";
    if (grounded) for (const f of frames) groundRig(f.rig);
    // 循环动作最后一个关键帧回到第一帧（idle/run 无缝循环）
    const loop = id === "idle" || id === "run";
    const kfs = frames.map((f, i) => ({ u: i / n, name: id, ease: "linear", rig: f.rig }));
    if (loop) kfs.push({ u: 1, name: id, ease: "linear", rig: frames[0].rig });
    else kfs[kfs.length - 1].u = 1;
    return { id, loop, n, kfs };
  }

  const LOCO = {};

  // ---------------------------------------------------------------- 绘制
  function shearedBlit(sprite, x, y, pal, shear) {
    if (!sprite) return;
    const rows = sprite.length, w = sprite[0].length;
    for (let r = 0; r < rows; r++) {
      // 上部偏移更大：正数 = 肩部前倾（而不是屁股前顶）
      const shift = Math.round(shear * (1 - r / Math.max(1, rows - 1)));
      const row = sprite[r];
      let c = 0;
      while (c < w) {
        const ch = row[c];
        if (ch === "." || ch === " ") { c++; continue; }
        let run = 1;
        while (c + run < w && row[c + run] === ch) run++;
        const color = pal[ch];
        if (color) api.rect(x + c + shift, y + r, run, 1, color);
        c += run;
      }
    }
  }

  function drawScarf(color, t, rig) {
    const back = Math.round(rig.tilt) - 1;
    for (let i = 0; i < 8; i++) {
      const wave = Math.round(Math.sin(t * 7 + i * 0.8) * 1.2);
      api.rect(7 - i + back, 11 + wave + (i >> 2), 1, 2 - (i >> 2), i % 3 === 2 ? api.shade(color, 0.8) : color);
    }
  }
  function drawBandTails(color, t) {
    for (let i = 0; i < 6; i++) api.rect(2 - i, 3 + Math.round(Math.sin(t * 8 + i * 0.9) * 1.3) + (i >> 1), 1, 1, color);
  }
  function drawCoatTails(pal, rig) {
    const sway = Math.round(rig.tilt * -1) - 1;
    api.rect(5 + sway, 19, 4, 8, pal.a); api.rect(11 + sway, 19, 4, 8, pal.a);
    api.rect(5 + sway, 19, 4, 1, pal.A); api.rect(11 + sway, 19, 4, 1, pal.A);
  }
  // 猎装层：胸前斜挎带 + 腰带 + 侧挂小包（与手绘模型同一套像素位置）
  function drawHunterKit(pal, tilt) {
    const leather = pal.l || "#8a5a34";
    const leatherHi = pal.L || "#b07a4a";
    const buckle = pal.G || "#f0c75a";
    api.pline(13 + Math.round(tilt * 0.6), 12, 7, 19, 1, leather);
    api.rect(9, 15, 1, 1, buckle);
    api.rect(5, 19, 10, 2, leather);
    api.rect(5, 19, 10, 1, leatherHi);
    api.rect(9, 19, 2, 2, buckle);
    api.rect(10, 19, 1, 1, "#fff2b8");
    api.rect(3, 18, 3, 4, leather);
    api.rect(3, 18, 3, 1, leatherHi);
    api.rect(4, 20, 1, 1, buckle);
  }
  // 圆盾：挂在大腿外侧，守护架势举到胸前
  function drawShield(pal, raised) {
    if (raised) {
      api.rect(10, 11, 8, 10, pal.l);
      api.rect(11, 12, 6, 8, pal.M);
      api.rect(11, 12, 6, 1, "#ffffff");
      api.rect(13, 14, 2, 4, pal.X);
      api.rect(12, 16, 4, 1, pal.X);
      api.rect(13, 15, 2, 2, pal.G);
    } else {
      api.rect(15, 21, 4, 5, pal.l);
      api.rect(16, 22, 2, 3, pal.M);
      api.rect(16, 22, 2, 1, pal.X);
    }
  }

  function drawLeg(rig, pal, near) {
    // 与旧手绘精灵对位：远腿在 x7、近腿在 x13，腿宽 4，中间留 2px 缝
    const hipX = near ? 13 : 7;
    const pants = pal.P || "#545c78";
    const pantsColor = near ? pants : api.shade(pants, 0.78);
    const boot = pal.F || "#3a2818";
    const bootColor = near ? boot : api.shade(boot, 0.78);
    const joint = legJoints(rig, near);
    // 髋部下移（蹲 / 落）时补齐骨盆，避免躯干和腿之间漏一道缝
    if (rig.hipY > 20.5) {
      api.rect(5, 20, 10, Math.round(rig.hipY - 20), pants);
    }
    spanLine(joint.hip[0], joint.hip[1], joint.knee[0], joint.knee[1], 4, pantsColor);
    spanLine(joint.knee[0], joint.knee[1], joint.ankle[0], joint.ankle[1], 4, pantsColor);
    api.rect(Math.round(joint.knee[0]) - 2, Math.round(joint.knee[1]), 4, 1, pantsColor);
    const fx = Math.round(joint.ankle[0]), fy = Math.round(joint.ankle[1]);
    api.rect(fx - 2, fy - 1, 4, 3, bootColor);
    api.rect(fx - 2, fy + 2, 4, 1, api.shade(bootColor, 0.82));
  }

  // 水平笔画：逐行画 w 宽横段（斜腿不会因方刷重叠变粗）
  function spanLine(x0, y0, x1, y1, w, color) {
    const steps = Math.max(Math.abs(Math.round(x1) - Math.round(x0)), Math.abs(Math.round(y1) - Math.round(y0)), 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = Math.round(x0 + (x1 - x0) * t);
      const y = Math.round(y0 + (y1 - y0) * t);
      api.rect(x - (w >> 1), y, w, 1, color);
    }
  }

  function drawArmAt(shoulder, hand, pal, look, isFar, bend, t, rig, isNear) {
    const hx = Math.round(shoulder[0] + hand[0]);
    const hy = Math.round(shoulder[1] + hand[1]);
    const ex = Math.round(shoulder[0] + hand[0] * 0.45 + bend * -0.8);
    const ey = Math.round(shoulder[1] + hand[1] * 0.55 + Math.abs(bend) * 0.4);
    const bare = look.sleeve === "none";
    const upper = bare ? (isFar ? pal.s : pal.S) : (isFar ? pal.a : pal.A);
    const fore = look.sleeve === "short" ? (isFar ? pal.s : pal.S) : upper;
    api.pline(shoulder[0], shoulder[1], ex, ey, 2, upper);
    api.pline(ex, ey, hx, hy, 2, fore);
    if (look.pauldron !== false) api.rect(shoulder[0] - 1, shoulder[1] - 1, 3, 2, isFar ? pal.m : pal.M);
    let handColor = isFar ? pal.s : pal.S;
    if (look.hand === "wrap") handColor = pal.W;
    else if (look.weapon === "gauntlet") handColor = isFar ? pal.m : pal.M;
    if (look.weapon !== "gauntlet") api.rect(hx, hy, 2, 2, handColor);
    if (!isNear) {
      if (look.weapon === "dual" && rig.near[0] >= 4) drawPistol(hx, hy, 0);
      else if (look.weapon === "cannon" && rig.near[0] >= 4) api.rect(hx - 1, hy - 1, 3, 3, "#727c87");
      return { x: hx, y: hy };
    }
    if (rig.weapon !== false) drawWeaponAt(look, pal, hx, hy, rig, t);
    return { x: hx, y: hy };
  }

  function drawPistol(hx, hy, angle, flash) {
    const v = vec(angle || 0, 1);
    const a = [v[0], v[1]];
    api.pline(hx, hy, hx + a[0] * 5, hy + a[1] * 5, 2, "#2a2226");
    api.pline(hx + a[0] * 5, hy + a[1] * 5, hx + a[0] * 8, hy + a[1] * 8, 1, "#d7dde3");
    api.rect(hx - 1, hy + 1, 2, 2, "#5a3418");
    if (flash) { api.rect(Math.round(hx + a[0] * 8), Math.round(hy + a[1] * 8) - 1, 3, 3, "#fff0bd"); }
  }

  // 武器几何：bladeLen 用于拖尾采样
  function weaponGeom(look) {
    const w = look.weapon;
    if (w === "greatsword") return { len: 18, thick: 3, blade: true, kind: "great" };
    if (w === "katana") return { len: 14, thick: 1, blade: true, kind: "katana" };
    if (w === "sword") return { len: 12, thick: 2, blade: true, kind: "sword" };
    if (w === "hammer") return { len: 9, thick: 3, blade: true, kind: "hammer" };
    if (w === "staff" || w === "orb") return { len: 12, thick: 1, blade: true, kind: "staff" };
    if (w === "pistol" || w === "dual") return { len: 8, thick: 2, blade: false, kind: "gun" };
    if (w === "cannon") return { len: 14, thick: 4, blade: false, kind: "cannon" };
    return { len: 3, thick: 3, blade: false, kind: "fist" };
  }

  function weaponTip(look, rig, hand) {
    const g = weaponGeom(look);
    const a = (rig.blade === null || rig.blade === undefined) ? restBlade(look) : rig.blade;
    const v = vec(a, g.len);
    return [hand[0] + v[0], hand[1] + v[1]];
  }

  function restBlade(look) {
    const w = look.weapon;
    return REST_BLADE[w] === undefined ? 70 : REST_BLADE[w];
  }

  // 腿关节：大腿 4.05 + 小腿 4.05（髋 19.6 → 踝 27.7，靴底落在 y≈30；腿长比旧版 +19%，成人比例）
  const THIGH = 4.05, SHIN = 4.05;
  function legJoints(rig, near) {
    const hipX = near ? 13 : 7;
    const a = near ? rig.legN : rig.legF;
    const hip = [hipX, rig.hipY];
    const knee = [hipX + Math.sin(rad(a[0])) * THIGH, rig.hipY + Math.cos(rad(a[0])) * THIGH];
    const ankle = [knee[0] + Math.sin(rad(a[1])) * SHIN, knee[1] + Math.cos(rad(a[1])) * SHIN];
    return { hip, knee, ankle };
  }
  // 脚底局部 y（踝 + 靴底 2px）
  function footBottom(rig, near) {
    return legJoints(rig, near).ankle[1] + 2.4;
  }
  // 站地类动作的贴地修正：把最低的那只脚拉回地面(y=30)，髋高自动跟随
  function groundRig(rig) {
    const bottom = Math.max(footBottom(rig, true), footBottom(rig, false));
    rig.hipY -= (bottom - 29.6);
    return rig;
  }

  function drawWeaponAt(look, pal, hx, hy, rig, t) {
    const g = weaponGeom(look);
    const a = (rig.blade === null || rig.blade === undefined) ? restBlade(look) : rig.blade;
    const dir = vec(a, g.len);
    const tx = Math.round(hx + dir[0]), ty = Math.round(hy + dir[1]);
    if (g.kind === "hammer") {
      // 短木柄 + 大铁头：轮廓比剑明显更粗，一眼能看出是重锤
      const back = vec(a, -3);
      api.rect(Math.round(hx + back[0]) - 1, Math.round(hy + back[1]) - 1, 3, 3, "#8a5a34");
      api.pline(hx, hy, tx, ty, 2, "#7a4a28");
      api.pline(hx, hy, tx, ty, 1, "#b07a4a");
      const cx = Math.round(tx), cy = Math.round(ty);
      api.rect(cx - 3, cy - 4, 7, 8, "#343945");
      api.rect(cx - 2, cy - 3, 5, 6, "#76808f");
      api.rect(cx - 2, cy - 4, 5, 1, "#c9d2dd");
      api.rect(cx - 3, cy - 1, 1, 2, "#c9963a");
      api.rect(cx + 3, cy - 1, 1, 2, "#c9963a");
      api.rect(cx - 1, cy + 1, 3, 1, "#2a2e36");
      return;
    }
    if (g.kind === "sword" || g.kind === "katana" || g.kind === "great") {
      const blade = g.kind === "great" ? "#c9ccd6" : g.kind === "katana" ? "#f4f8ff" : "#d7dde3";
      const edge = g.kind === "katana" ? "#6fe3d0" : "#ffffff";
      const guard = g.kind === "great" ? "#8f6424" : "#c9963a";
      api.pline(hx, hy, tx, ty, g.thick, blade);
      api.pline(hx, hy, tx, ty, 1, edge);
      // 护手 + 剑柄（朝反方向）
      const back = vec(a, -2);
      api.rect(Math.round(hx + back[0]) - 1, Math.round(hy + back[1]) - 1, 3, 2, guard);
      if (g.kind === "katana" && rig.blade > 55) {
        api.rect(3, 17, 14, 2, "#1e2434");
        api.rect(16, 17, 2, 2, "#c9963a");
      }
      return;
    }
    if (g.kind === "staff") {
      const orb = look.orb || "#70cfff";
      api.pline(hx, hy, tx, ty, 1, "#8a5a34");
      api.rect(tx - 1, ty - 1, 3, 3, orb);
      api.rect(tx, ty - 1, 1, 1, "#ffffff");
      if (look.orbs) {
        api.getCtx().globalCompositeOperation = "lighter";
        api.rect(tx - 3, ty - 3, 7, 7, api.hexToRgba(orb, 0.22));
        api.getCtx().globalCompositeOperation = "source-over";
      }
      return;
    }
    if (g.kind === "gun") { drawPistol(hx, hy, a); return; }
    if (g.kind === "cannon") {
      const v = vec(a, 3);
      const px = Math.round(hx + v[0]), py = Math.round(hy + v[1]);
      api.rect(px - 3, py - 2, 8, 4, "#3a3a44");
      api.pline(px + 1, py, tx, ty, 3, "#727c87");
      api.rect(Math.round(tx) - 1, Math.round(ty) - 1, 2, 2, "#d7dde3");
      return;
    }
    // 拳套 / 宝珠
    if (look.weapon === "gauntlet") {
      api.rect(hx - 1, hy - 1, 4, 4, pal.M);
      api.rect(hx, hy, 2, 2, pal.m);
      api.rect(hx - 1, hy - 1, 2, 1, pal.W);
      return;
    }
    if (look.weapon === "orb") {
      const pulse = Math.sin(t * 6) > 0 ? 1 : 0;
      api.getCtx().globalCompositeOperation = "lighter";
      api.rect(hx - 1, hy - 6 - pulse, 7, 7, api.hexToRgba("#ffd75a", 0.25));
      api.getCtx().globalCompositeOperation = "source-over";
      api.rect(hx + 1, hy - 4 - pulse, 3, 3, "#ffd75a");
      api.rect(hx + 2, hy - 4 - pulse, 1, 1, "#fffbe6");
    }
  }

  function drawAura(cls, look, t, ghost) {
    if (ghost) return;
    const clsObj = cls;
    const awakened = !!api.awakened;
    const color = awakened ? "#ffd75a" : clsObj.aura;
    const g = api.getCtx();
    if (color) {
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = 0.22 + Math.sin(t * 4) * 0.08;
      api.rect(2, 27, 16, 2, color);
      api.rect(4, 26, 12, 1, color);
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.6 + i * 0.33) % 1;
        g.globalAlpha = (1 - k) * 0.8;
        api.rect(4 + ((i * 7 + Math.floor(t)) % 12), 27 - Math.round(k * 22), 1, 1, color);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }
    if (awakened) {
      g.globalCompositeOperation = "lighter";
      const w = Math.round(Math.sin(t * 5) * 2);
      api.rect(1 + w, 28, 18 - w * 2, 1, "#ffd75a");
      api.rect(10 + Math.round(Math.cos(t * 3) * 10), 14 + Math.round(Math.sin(t * 3) * 12), 1, 1, "#fff7d6");
      g.globalCompositeOperation = "source-over";
    }
    if (look.orbs) {
      const colors = ["#ff6a4a", "#7fdcff", "#ffe36a"];
      g.globalCompositeOperation = "lighter";
      for (let i = 0; i < 3; i++) {
        const angle = t * 2.2 + i * 2.094;
        const x = 10 + Math.round(Math.cos(angle) * 11), y = 16 + Math.round(Math.sin(angle) * 5);
        api.rect(x - 1, y - 1, 4, 4, api.hexToRgba(colors[i], 0.3));
        g.globalCompositeOperation = "source-over";
        api.rect(x, y, 2, 2, colors[i]);
        g.globalCompositeOperation = "lighter";
      }
      g.globalCompositeOperation = "source-over";
    }
    if (look.crystals) {
      for (let i = 0; i < 3; i++) {
        const angle = t * 1.4 + i * 2.094;
        const x = 10 + Math.round(Math.cos(angle) * 11), y = 6 + Math.round(Math.sin(angle * 1.3) * 4) + i * 3;
        api.rect(x, y - 1, 1, 3, "#bff8ee"); api.rect(x - 1, y, 3, 1, "#7fdcff"); api.rect(x, y, 1, 1, "#ffffff");
      }
    }
  }

  // 画一帧角色（局部坐标：脚下 y=30，身体宽 20）
  function drawRig(cls, rig, t, opts) {
    const look = cls.look;
    const pal = api.heroPalette(cls, opts && opts.ghost);
    const g = api.getCtx();
    g.save();
    g.translate(Math.round(rig.ox || 0), Math.round(rig.ox === undefined ? rig.oy : rig.oy));
    const tilt = rig.tilt;
    const spr = api.sprites;
    // 后层
    if (spr.HAIR_BACK[look.hair]) shearedBlit(spr.HAIR_BACK[look.hair], 0, 2, pal, tilt * 0.8);
    if (look.coat) drawCoatTails(pal, rig);
    if (look.scarf) drawScarf(look.scarf, t, rig);
    if (look.band) drawBandTails(pal.B, t);
    if (look.weapon === "cannon" && !opts.ghost) {
      api.rect(1, 12, 4, 8, pal.m); api.rect(1, 12, 4, 1, pal.M); api.rect(2, 14, 2, 2, pal.l || "#3a3a2a");
    }
    if (look.weapon === "greatsword" && rig.weapon === false) {
      api.pline(3, 21, 10, 3, 3, "#c9ccd6"); api.pline(4, 21, 11, 3, 1, "#ffffff"); api.rect(6, 10, 5, 1, "#8f6424");
    }
    const shoulderShift = Math.round(tilt * 0.6);
    drawArmAt([3 + shoulderShift, 12], rig.far, pal, look, true, rig.bendF, t, rig, false);
    drawLeg(rig, pal, false);
    drawLeg(rig, pal, true);
    const headShift = Math.round(tilt) + Math.round(rig.headX);
    const headY = Math.round(rig.headY + tilt * 0.15);
    api.blit(spr.FACE, headShift, headY, pal);
    if (look.hair && spr.HAIR[look.hair]) api.blit(spr.HAIR[look.hair], headShift, headY, pal);
    if (look.hat && spr.HAT[look.hat]) api.blit(spr.HAT[look.hat], headShift, headY, pal);
    const outfit = spr.OUTFIT[look.outfit] || spr.OUTFIT.tunic;
    shearedBlit(outfit, 0, 10, pal, tilt);
    drawHunterKit(pal, tilt);
    if (look.shield) drawShield(pal, rig.pose === "guard");
    drawArmAt([16 + shoulderShift, 12], rig.near, pal, look, false, rig.bendN, t, rig, true);
    if (!(opts && opts.noAura)) drawAura(cls, look, t, opts && opts.ghost);
    g.restore();
  }

  // ---------------------------------------------------------------- 烘焙
  const perfNow = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const stats = { baked: 0, lastMs: 0, maxMs: 0 };
  let scratchCanvas = null;
  function scratch() {
    if (!scratchCanvas) {
      scratchCanvas = document.createElement("canvas");
      scratchCanvas.width = FW;
      scratchCanvas.height = FH;
    }
    return scratchCanvas;
  }
  function makeClip(key, clsId, cls, source) {
    const t0 = perfNow();
    const n = Math.max(2, source.n);
    const canvas = document.createElement("canvas");
    canvas.width = FW * n;
    canvas.height = FH;
    const c2d = canvas.getContext("2d");
    c2d.imageSmoothingEnabled = false;
    const prev = api.setCtx(c2d);
    try {
      for (let i = 0; i < n; i++) {
        const u = source.loop ? i / n : i / (n - 1);
        const rig = sampleRig({ kfs: source.kfs }, u);
        const rot = rig.rot || 0;
        const cell = i * FW;
        if (!rot) {
          c2d.save();
          c2d.translate(cell + AX, AY);
          drawRig(cls, rig, i / 12 + 0.4, { noAura: true });
          c2d.restore();
        } else {
          // 旋转类（翻滚）：先画到无旋转的临时格，再整格旋转贴回（最近邻，像素不糊）
          const tmp = scratch();
          const tc = tmp.getContext("2d");
          tc.setTransform(1, 0, 0, 1, 0, 0);
          tc.clearRect(0, 0, FW, FH);
          tc.imageSmoothingEnabled = false;
          api.setCtx(tc);
          tc.save();
          tc.translate(AX, AY);
          drawRig(cls, rig, i / 12 + 0.4, { noAura: true, noRot: true });
          tc.restore();
          api.setCtx(c2d);
          const px = cell + AX + 10, py = AY + 16;
          c2d.save();
          c2d.translate(px, py);
          c2d.rotate(rad(rot));
          c2d.translate(-px, -py);
          c2d.drawImage(tmp, cell, 0);
          c2d.restore();
        }
      }
    } finally {
      api.setCtx(prev);
    }
    const clip = { key, clsId, canvas, n, kfs: source.kfs, loop: !!source.loop, frames: n };
    clips.set(key, clip);
    order.push(key);
    stats.baked++;
    stats.lastMs = Math.round(perfNow() - t0);
    stats.maxMs = Math.max(stats.maxMs, stats.lastMs);
    while (order.length > MAX_CLIPS) {
      const dead = order.shift();
      if (dead !== key) clips.delete(dead);
    }
    return clip;
  }

  function getClip(clsId, cls, key, build) {
    let clip = clips.get(key);
    if (clip) return clip;
    const source = build();
    if (!source) return null;
    return makeClip(key, clsId, cls, source);
  }

  function moveClipFor(clsId, cls, moveId, def) {
    const key = "mv:" + clsId + ":" + moveId;
    return getClip(clsId, cls, key, () => {
      const kfs = moveKeyframes(def, cls.look);
      if (!def.air) for (const k of kfs) groundRig(k.rig);
      const n = clamp(Math.round((def.dur || 0.3) * 30), 6, 40);
      return { n, kfs, loop: false };
    });
  }

  function locoClipFor(clsId, cls, id) {
    const key = "loco:" + clsId + ":" + id;
    return getClip(clsId, cls, key, () => {
      if (!LOCO[id]) LOCO[id] = locoClip(id);
      const src = LOCO[id];
      return { n: src.n, loop: src.loop,
        kfs: src.kfs.map(k => {
          const rig = normalizeRig(k.rig, cls.look);
          if (id === "idle" || id === "run" || id === "land" || id === "hurt") groundRig(rig);
          return { u: k.u, name: k.name, ease: k.ease, rig };
        }) };
    });
  }

  // ---------------------------------------------------------------- 拖尾
  function drawBladeTrail(cls, clip, u, look, t) {
    const g = weaponGeom(look);
    if (!g.blade) return;
    const clsColor = cls.aura || cls.color || "#ffffff";
    const g2 = api.getCtx();
    const span = 0.09;
    const steps = 9;
    let prev = null;
    g2.save();
    g2.globalCompositeOperation = "lighter";
    for (let i = steps; i >= 0; i--) {
      const uu = Math.max(0, u - span * (i / steps));
      const rig = sampleRig(clip, uu);
      const shoulder = [16 + Math.round(rig.tilt * 0.6), 12];
      const hand = [shoulder[0] + rig.near[0], shoulder[1] + rig.near[1]];
      const tip = weaponTip(look, rig, hand);
      if (prev) {
        const speed = Math.hypot(tip[0] - prev[0], tip[1] - prev[1]);
        if (speed < 0.9) { prev = tip; continue; }
        const age = i / steps;
        const alpha = (1 - age) * 0.55;
        for (let s = 0; s < 5; s++) {
          const f = 0.35 + (s / 4) * 0.65;
          const ax = Math.round(hand[0] + (tip[0] - hand[0]) * f);
          const ay = Math.round(hand[1] + (tip[1] - hand[1]) * f);
          if (s === 4) api.rect(ax - 1, ay - 1, 2, 2, api.hexToRgba("#ffffff", alpha));
          else if (s >= 2) api.rect(ax, ay, 2, 2, api.hexToRgba(clsColor, alpha * 0.9));
          else api.rect(ax, ay, 1, 1, api.hexToRgba(clsColor, alpha * 0.5));
        }
      }
      prev = tip;
    }
    g2.restore();
  }

  // ---------------------------------------------------------------- 状态解析
  function playerFlags(p) {
    let st = animState.get(p);
    if (!st) { st = { grounded: p.onGround, landUntil: 0, hp: p.hp, hurtUntil: 0, now: 0 }; animState.set(p, st); }
    const now = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
    const dt = clamp(now - (st.now || now), 0, 0.2);
    st.now = now;
    if (!st.grounded && p.onGround) st.landUntil = now + 0.14;
    if (p.hp < st.hp - 0.5) st.hurtUntil = now + 0.18;
    st.grounded = p.onGround;
    st.hp = p.hp;
    return st;
  }

  function resolve(p, opts) {
    const cls = opts.cls;
    const clsId = opts.clsId;
    const st = playerFlags(p);
    const now = st.now;
    if (p.move && p.move.def) {
      const m = p.move;
      const id = moveIds.get(m.def) || ("m" + (m.def.dur || 0));
      const clip = moveClipFor(clsId, cls, id, m.def);
      return clip ? { clip, u: clamp(m.t / (m.def.dur || 0.3), 0, 1) } : null;
    }
    if (p.dodgeTimer > 0) {
      const clip = locoClipFor(clsId, cls, "roll");
      return clip ? { clip, u: clamp(1 - p.dodgeTimer / 0.28, 0, 1) } : null;
    }
    if (!p.onGround) {
      const rising = p.vy < 40;
      const clip = locoClipFor(clsId, cls, rising ? "jump" : "fall");
      const u = rising ? clamp(1 + p.vy / 555, 0, 1) : clamp(p.vy / 620, 0, 1);
      return clip ? { clip, u } : null;
    }
    if (now < st.hurtUntil) {
      const clip = locoClipFor(clsId, cls, "hurt");
      return clip ? { clip, u: clamp(1 - (st.hurtUntil - now) / 0.18, 0, 1) } : null;
    }
    if (now < st.landUntil) {
      const clip = locoClipFor(clsId, cls, "land");
      return clip ? { clip, u: clamp(1 - (st.landUntil - now) / 0.14, 0, 1) } : null;
    }
    if (Math.abs(p.vx) > 20) {
      const clip = locoClipFor(clsId, cls, "run");
      const u = (((p.runTime || 0) % 4) + 4) % 4 / 4;
      return clip ? { clip, u } : null;
    }
    const clip = locoClipFor(clsId, cls, "idle");
    const u = (now * 0.85) % 1;
    return clip ? { clip, u } : null;
  }

  // ---------------------------------------------------------------- 预烘培队列
  // 职业切换后每一帧最多烘 2 条动作，避免第一次出招时卡一下。
  let prewarmClass = null;
  let prewarmQueue = [];
  function ensurePrewarm(cls, clsId) {
    if (prewarmClass === clsId) return;
    prewarmClass = clsId;
    prewarmQueue = [];
    if (String(clsId).includes("@")) return;   // 武器外观副本只在出招时按需烘焙
    const list = [].concat(cls.combo || [], cls.air ? [cls.air] : [], cls.skills || []);
    for (const mid of list) if (api.moves[mid]) prewarmQueue.push(mid);
  }
  function pumpPrewarm(cls, clsId, budget) {
    let n = 0;
    while (n < budget && prewarmQueue.length) {
      const mid = prewarmQueue.shift();
      const def = api.moves[mid];
      if (def) { try { moveClipFor(clsId, cls, mid, def); } catch (e) { /* 忽略单条失败 */ } }
      n++;
    }
  }

  // ---------------------------------------------------------------- 招式扩展
  // 每个职业的普攻从三段变四段：前两段控场、第三段绞肉、第四段「终结技」拉开距离。
  // 只往运行时数据里注入，不改文件，也不碰已有招式。
  function stepsFor(kind, color) {
    const arc = (r, a0, a1, c) => ["arc", 20, 20, { r, a0, a1, c }];
    if (kind === "blade") return [
      { at: 0.09, hit: [-8, -6, 58, 54], mult: 0.55, kb: 40, stop: 0.03, shake: 2, tex: "slash", fx: [arc(16, -70, 40, color)] },
      { at: 0.17, hit: [-8, -2, 60, 58], mult: 0.6, kb: 60, stop: 0.03, shake: 2, tex: "slash", fx: [arc(17, -110, 30, color)] },
      { at: 0.27, hit: [-10, -8, 66, 66], mult: 0.8, kb: 90, up: 120, stop: 0.04, shake: 3, tex: "slash", fx: [arc(18, -40, 80, color)] },
      { at: 0.35, hit: [-12, -18, 74, 84], mult: 1.9, up: 380, kb: 200, stop: 0.09, shake: 7, flash: 0.1, zoom: 0.05, tex: "slash_heavy",
        fx: [arc(22, 20, 150, "#fff7d6"), ["ring", 16, 24, { r0: 6, r1: 32, c: color }], ["burst", 16, 26, { n: 18, c: color, sp: 200 }]] }
    ];
    if (kind === "fist") return [
      { at: 0.07, hit: [-4, 2, 44, 40], mult: 0.55, kb: 40, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 22, { r: 7, c: color }]] },
      { at: 0.14, hit: [-4, 6, 46, 42], mult: 0.6, kb: 60, stop: 0.03, shake: 2, tex: "spark_hit", fx: [["flash", 30, 26, { r: 8, c: color }]] },
      { at: 0.22, hit: [-6, -2, 50, 54], mult: 0.85, kb: 90, up: 140, stop: 0.05, shake: 3, tex: "spark_crit", fx: [arc(16, -80, 80, color)] },
      { at: 0.3, hit: [-6, -22, 54, 84], mult: 1.9, up: 420, kb: 120, stop: 0.09, shake: 7, flash: 0.12, zoom: 0.05, tex: "spark_crit",
        fx: [arc(16, 10, 170, "#fff7d6"), ["ring", 14, 26, { r0: 6, r1: 30, c: color }], ["burst", 14, 26, { n: 20, c: color, sp: 220 }]] }
    ];
    if (kind === "gun") return [
      { at: 0.07, shoot: ["bullet", 2, 0.07], vx: 820, mult: 0.55, spread: 8, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 2, fx: [["flash", 34, 10, { r: 6, c: color }]] },
      { at: 0.18, shoot: ["bullet", 3, 0.06], vx: 860, mult: 0.5, spread: 22, dx: 14, dy: 10, w: 10, h: 4, life: 0.8, stop: 0.02, shake: 2, fx: [["flash", 34, 8, { r: 7, c: color }]] },
      { at: 0.3, shoot: ["shell", 1, 0], vx: 520, mult: 2.2, dx: 16, dy: 10, w: 14, h: 10, life: 0.7, aoe: 40, stop: 0.08, shake: 6, flash: 0.1, zoom: 0.05, fx: [["flash", 42, 10, { r: 12, c: color }], ["ring", 30, 22, { r0: 6, r1: 28, c: color }]] }
    ];
    // staff
    return [
      { at: 0.1, shoot: ["magic", 2, 0.08], vx: 460, mult: 0.6, spread: 14, dx: 10, dy: 8, w: 14, h: 14, life: 0.9, stop: 0.02, shake: 2, fx: [["flash", 24, 10, { r: 7, c: color }]] },
      { at: 0.2, shoot: ["magic", 3, 0.07], vx: 480, mult: 0.55, spread: 24, dx: 10, dy: 10, w: 14, h: 14, life: 0.9, stop: 0.02, shake: 2, fx: [["flash", 26, 12, { r: 8, c: color }]] },
      { at: 0.32, hazard: ["nova", { mult: 1.6, r: 84, c: color }], stop: 0.08, shake: 6, flash: 0.1, zoom: 0.05, fx: [["ring", 14, 22, { r0: 8, r1: 46, c: color }], ["burst", 0, 24, { n: 24, c: color, sp: 220 }]] }
    ];
  }

  function injectFinishers(apiIn) {
    const M = apiIn.moves, C = apiIn.classes;
    const SPEC = {
      base: { kind: "blade", name: "星坠连斩", poses: [[0, "heavyWind"], [0.09, "slash2"], [0.17, "slash1"], [0.27, "heavyHit"], [0.35, "slashUp"]] },
      sword: { kind: "blade", name: "回身三连·裂", poses: [[0, "heavyWind"], [0.09, "slash1"], [0.17, "slash2"], [0.27, "heavyHit"], [0.35, "slashUp"]] },
      berserker: { kind: "blade", name: "血怒·狂袭", poses: [[0, "heavyWind"], [0.09, "heavyHit"], [0.17, "slash1"], [0.27, "heavyHit"], [0.35, "slashUp"]] },
      swordmaster: { kind: "blade", name: "居合·三连", poses: [[0, "iai"], [0.09, "slash1"], [0.17, "iai"], [0.27, "slash2"], [0.35, "slashUp"]] },
      fighter: { kind: "fist", name: "崩拳连打", poses: [[0, "punchWind"], [0.07, "punch"], [0.14, "punchLow"], [0.22, "kick"], [0.3, "punchUp"]] },
      striker: { kind: "fist", name: "碎骨连击", poses: [[0, "punchWind"], [0.07, "punchLow"], [0.14, "punch"], [0.22, "kick"], [0.3, "punchUp"]] },
      nen: { kind: "fist", name: "念气缠身", poses: [[0, "punchWind"], [0.07, "punch"], [0.14, "thrust"], [0.22, "punchLow"], [0.3, "punchUp"]] },
      gunner: { kind: "gun", name: "三连速射·爆发", poses: [[0, "aim"], [0.08, "aimUp"], [0.18, "aim"], [0.3, "aimUp"]] },
      ranger: { kind: "gun", name: "乱舞扫射", poses: [[0, "aimUp"], [0.08, "aim"], [0.18, "aimUp"], [0.3, "aim"]] },
      launcher: { kind: "gun", name: "重型炮击", poses: [[0, "aim"], [0.08, "aimUp"], [0.18, "aim"], [0.3, "aimUp"]] },
      mage: { kind: "staff", name: "魔法连弹", poses: [[0, "cast"], [0.1, "castUp"], [0.2, "cast"], [0.32, "castUp"]] },
      elementalist: { kind: "staff", name: "元素冲击", poses: [[0, "castUp"], [0.1, "cast"], [0.2, "castUp"], [0.32, "cast"]] },
      ice: { kind: "staff", name: "霜华绽裂", poses: [[0, "cast"], [0.1, "castUp"], [0.2, "cast"], [0.32, "castUp"]] }
    };
    for (const cid of Object.keys(SPEC)) {
      const cls = C[cid];
      const sp = SPEC[cid];
      if (!cls || !cls.combo) continue;
      const id = "fx4_" + cid;
      if (M[id]) continue;
      M[id] = {
        name: sp.name, dur: 0.5, poses: sp.poses,
        steps: stepsFor(sp.kind, cls.color || "#ffffff")
      };
      cls.combo = cls.combo.concat([id]);
    }
  }

  // ---------------------------------------------------------------- 公共接口
  function drawFrame(ctx, clip, u, opts) {
    const idx = clamp(Math.floor(u * clip.n), 0, clip.n - 1);
    const alpha = opts && opts.alpha !== undefined ? opts.alpha : 1;
    const g = ctx;
    const prevAlpha = g.globalAlpha;
    if (alpha !== 1) g.globalAlpha = prevAlpha * alpha;
    g.drawImage(clip.canvas, idx * FW, 0, FW, FH, -AX, -AY, FW, FH);
    g.globalAlpha = prevAlpha;
  }

  const HeroAnim = {
    rev: 1,
    install(apiIn) {
      api = apiIn;
      clsIds.clear();
      weaponVariants.clear();
      for (const id of Object.keys(api.classes)) clsIds.set(api.classes[id], id);
      moveIds.clear();
      for (const id of Object.keys(api.moves)) moveIds.set(api.moves[id], id);
      api.awakened = false;
      injectFinishers(api);
    },
    ready() { return !!api; },
    classes() { return api ? api.classes : {}; },
    moves() { return api ? api.moves : {}; },

    /** 同一职业换上另一把手持武器的外观副本（目前用于碎甲战锤）；按职业+武器缓存 */
    withWeapon(cls, weapon) {
      if (!cls || !weapon) return cls;
      const baseId = clsIds.get(cls) || "base";
      const key = baseId + "@" + weapon;
      let variant = weaponVariants.get(key);
      if (!variant) {
        variant = Object.assign({}, cls, { look: Object.assign({}, cls.look, { weapon }) });
        weaponVariants.set(key, variant);
        clsIds.set(variant, key);
      }
      return variant;
    },

    /** 画主角；返回 false 表示尚未安装（调用方回退旧绘制） */
    drawHero(p, cls, opts = {}) {
      if (!api) return false;
      const clsId = clsIds.get(cls) || "base";
      api.awakened = !!(api.isAwakened && api.isAwakened());
      ensurePrewarm(cls, clsId);
      pumpPrewarm(cls, clsId, 2);
      let st = null;
      try { st = resolve(p, { cls, clsId }); } catch (e) { return false; }
      if (!st || !st.clip) return false;
      const ctx = api.getCtx();
      // 拖尾画在角色下面，避免遮脸
      if (p.move && !opts.ghost) {
        try { drawBladeTrail(cls, st.clip, st.u, cls.look, opts.time || 0); } catch (e) { /* 忽略 */ }
      }
      drawFrame(ctx, st.clip, st.u, opts);
      // 光环 / 元素球不烘焙，实时画（与帧率无关，转起来才顺）
      drawAura(cls, cls.look, opts.time || 0, false);
      return true;
    },

    /** 画残影：ghost = { x, y, dir, clip, u }（透明度已由调用方用 globalAlpha 控制） */
    drawGhost(g, cls) {
      if (!api) return false;
      if (!g.clip) return false;
      const ctx = api.getCtx();
      drawFrame(ctx, g.clip, g.u, {});
      return true;
    },

    /** 把一条动作的某一帧画到 ctx 的局部原点（脚下 y=30 / 身体宽 20） */
    blitClip(ctx, clip, u, alpha) {
      if (!clip) return;
      drawFrame(ctx, clip, u, { alpha: alpha === undefined ? 1 : alpha });
    },

    /** 预览用：拖尾 + 帧图 + 光环（与游戏内 drawHero 同一条路径） */
    drawPreview(ctx, cls, clip, u, withTrail, time) {
      if (!clip) return;
      if (withTrail) {
        try { drawBladeTrail(cls, clip, clamp(u, 0, 1), cls.look, time || 0); } catch (e) { /* 忽略 */ }
      }
      drawFrame(ctx, clip, u, {});
      drawAura(cls, cls.look, time || 0, false);
    },

    clipFor(cls, moveId) {
      if (!api) return null;
      const clsId = clsIds.get(cls) || "base";
      const def = api.moves[moveId];
      return def ? moveClipFor(clsId, cls, moveId, def) : null;
    },

    clipForDef(cls, def) {
      if (!api || !def) return null;
      const clsId = clsIds.get(cls) || "base";
      const id = moveIds.get(def) || ("m" + (def.dur || 0));
      return moveClipFor(clsId, cls, id, def);
    },

    locoFor(cls, id) {
      if (!api) return null;
      return locoClipFor(clsIds.get(cls) || "base", cls, id);
    },

    report() {
      const out = { installed: !!api, clips: clips.size, loco: {}, poses: Object.keys(POSE_RIG).length,
        baked: Array.from(clips.keys()), combos: {}, finishers: 0, bakeMs: [stats.lastMs, stats.maxMs] };
      for (const cid of Object.keys(api.classes)) {
        out.combos[cid] = (api.classes[cid].combo || []).length;
        if (api.moves["fx4_" + cid]) out.finishers++;
      }
      for (const id of ["idle", "run", "jump", "fall", "land", "roll", "hurt"]) {
        const c = clips.get("loco:base:" + id);
        out.loco[id] = c ? c.n : 0;
      }
      return out;
    },

    /** 目检用：把一个职业的全部动作排成联络表 */
    debugSheet(clsId, scale = 2) {
      const cls = api.classes[clsId] || api.classes.base;
      const rows = ["idle", "run", "jump", "fall", "land", "roll", "hurt"];
      const moved = Object.keys(api.moves).filter(m => (api.classes[clsId] || {}));
      const strips = [];
      for (const id of rows) {
        const c = locoClipFor(clsId, cls, id);
        if (c) strips.push({ label: id, clip: c });
      }
      for (const mid of Object.keys(api.moves)) {
        const def = api.moves[mid];
        if (!def || !def.poses) continue;
        strips.push({ label: mid, clip: moveClipFor(clsId, cls, mid, def) });
      }
      const rowH = FH * scale + 12;
      const maxW = Math.max(...strips.map(s => s.clip.n * FW * scale)) + 4;
      const cv = document.createElement("canvas");
      cv.width = Math.min(maxW, 2400);
      cv.height = rowH * strips.length + 4;
      const c2 = cv.getContext("2d");
      c2.imageSmoothingEnabled = false;
      c2.fillStyle = "#1a1622";
      c2.fillRect(0, 0, cv.width, cv.height);
      c2.font = "10px monospace";
      strips.forEach((s, i) => {
        c2.fillStyle = "#c9b8e0";
        c2.fillText(s.label + " x" + s.clip.n, 2, i * rowH + 10);
        for (let f = 0; f < s.clip.n; f++) {
          c2.drawImage(s.clip.canvas, f * FW, 0, FW, FH, f * FW * scale, i * rowH + 12, FW * scale, FH * scale);
        }
      });
      return cv;
    },

    /** 字符图：把一帧的轮廓打出来，方便无图形环境下比对比例
     *  kind='old' → 旧程序化模型（arg = 姿势名）；kind='clip' → 新烘焙帧（arg = [clip, u]）
     */
    ascii(clsId, kind, arg) {
      const cls = api.classes[clsId] || api.classes.base;
      const pal = api.heroPalette(cls);
      const FAMILY = { F: "b", f: "b", P: "p", p: "p", S: "s", s: "s", M: "m", m: "m", H: "h", h: "h" };
      const table = [];
      for (const k of Object.keys(pal)) {
        const hex = (pal[k] || "").toLowerCase();
        if (!/^#[0-9a-f]{6}$/.test(hex)) continue;
        const ch = FAMILY[k] || "c";
        for (const mul of [1, 0.95, 0.9, 0.86, 0.82, 0.78, 0.75, 0.72, 0.6]) {
          table.push([parseInt(api.shade(hex, mul).slice(1), 16), ch]);
        }
      }
      for (const wc of ["#d7dde3", "#ffffff", "#c9ccd6", "#6fe3d0", "#f4f8ff", "#c9963a", "#8f6424", "#727c87", "#2a2226", "#1e2434"]) {
        table.push([parseInt(wc.slice(1), 16), "w"]);
      }
      const classify = (r, g, b) => {
        const v = (r << 16) | (g << 8) | b;
        let best = null, bestD = 1e9;
        for (const [tv, ch] of table) {
          const d = Math.abs(((tv >> 16) & 255) - r) + Math.abs(((tv >> 8) & 255) - g) + Math.abs((tv & 255) - b);
          if (d < bestD) { bestD = d; best = ch; }
          if (d === 0) break;
        }
        return bestD <= 24 ? best : "?";
      };
      const cv = document.createElement("canvas");
      cv.width = FW; cv.height = FH;
      const c2 = cv.getContext("2d");
      c2.imageSmoothingEnabled = false;
      if (kind === "old") {
        const prev = api.setCtx(c2);
        try { api.drawHeroModel(cls, arg || "idle", -1, 1.3, {}); } finally { api.setCtx(prev); }
      } else {
        const [clip, u] = arg;
        const idx = clamp(Math.floor(u * clip.n), 0, clip.n - 1);
        c2.drawImage(clip.canvas, idx * FW, 0, FW, FH, 0, 0, FW, FH);
      }
      // 输出窗口：以局部原点(0,0)=帧内(AX,AY) 为中心，左右各 16px，高 34px
      const img = c2.getImageData(0, 0, FW, FH).data;
      const rows = [];
      for (let y = 0; y < 34; y++) {
        let line = "";
        for (let x = 0; x < 34; x++) {
          const sx = AX - 17 + x, sy = AY - 3 + y;
          if (sx < 0 || sy < 0 || sx >= FW || sy >= FH) { line += " "; continue; }
          const i = (sy * FW + sx) * 4;
          if (img[i + 3] < 20) { line += "."; continue; }
          line += classify(img[i], img[i + 1], img[i + 2]);
        }
        rows.push(line.replace(/\s+$/, ""));
      }
      return rows.join("\n");
    },

    /** 自检：逐帧墨迹包围盒 / 墨量 / 帧间差异（没有肉眼也能发现空帧、出框、停滞） */    selfCheck(clsId, wanted) {
      const cls = api.classes[clsId] || api.classes.base;
      const list = [];
      const loco = ["idle", "run", "jump", "fall", "land", "roll", "hurt"];
      for (const id of loco) {
        const c = locoClipFor(clsId, cls, id);
        if (c) list.push({ id, clip: c });
      }
      for (const mid of wanted || ["base_1", "base_2", "base_3", "base_air"]) {
        const def = api.moves[mid];
        if (def) list.push({ id: mid, clip: moveClipFor(clsId, cls, mid, def) });
      }
      const out = [];
      for (const item of list) {
        const c = item.clip;
        const g = c.canvas.getContext("2d");
        const stats = [];
        let prevData = null;
        for (let i = 0; i < c.n; i++) {
          const img = g.getImageData(i * FW, 0, FW, FH).data;
          let minX = FW, minY = FH, maxX = -1, maxY = -1, ink = 0, diff = 0;
          for (let y = 0; y < FH; y++) {
            for (let x = 0; x < FW; x++) {
              const a = img[(y * FW + x) * 4 + 3];
              if (a > 8) {
                ink++;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
              if (prevData) diff += Math.abs(a - prevData[(y * FW + x) * 4 + 3]);
            }
          }
          stats.push({ box: [minX, minY, maxX, maxY], ink, diff: Math.round(diff / 255) });
          prevData = img;
        }
        const boxes = stats.map(s => s.box);
        out.push({
          id: item.id, n: c.n,
          x: [Math.min(...boxes.map(b => b[0])), Math.max(...boxes.map(b => b[2]))],
          y: [Math.min(...boxes.map(b => b[1])), Math.max(...boxes.map(b => b[3]))],
          ink: [Math.min(...stats.map(s => s.ink)), Math.max(...stats.map(s => s.ink))],
          diffs: stats.slice(1).map(s => s.diff)
        });
      }
      return out;
    },

    /** 目检用：某个职业某个招式的单条帧带 */
    debugStrip(clsId, moveId, scale = 3) {
      const cls = api.classes[clsId] || api.classes.base;
      const def = api.moves[moveId];
      if (!def) return null;
      const clip = moveClipFor(clsId, cls, moveId, def);
      const cv = document.createElement("canvas");
      cv.width = clip.n * FW * scale;
      cv.height = FH * scale;
      const c2 = cv.getContext("2d");
      c2.imageSmoothingEnabled = false;
      for (let i = 0; i < clip.n; i++) c2.drawImage(clip.canvas, i * FW, 0, FW, FH, i * FW * scale, 0, FW * scale, FH * scale);
      return cv;
    }
  };

  window.HeroAnim = HeroAnim;
})();
