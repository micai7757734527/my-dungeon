/* ============================================================
 * transit.js — 「我的地下城」扩展：城镇地洞 + 跳洞进场动画
 *
 * 对应设定：「地上到地下有个地洞，玩家可以跳进去，有个进场动画效果」。
 * 独立文件，不修改 game.js；依赖 economy.js 导出的 window.MDExt 内核。
 *
 * 玩法：
 *   城镇地下城大门东侧多了一个地洞（草缘洞口 + 警示牌，底部有幽光）。
 *   走到洞口按 S / ↓（或在大门范围按 E）→ 主角跑到洞口、跃起、坠入 →
 *   镜头向洞口推进并变暗 → 竖井下坠（shaft_scene.png 镜像平铺滚动）→
 *   落地扬尘，进入地下城。回城时从洞口爬出来。
 *
 * 过场期间游戏本体暂停，键盘被吞掉（keyup 例外，避免按键卡住）；
 * 下坠 / 推进阶段按任意键可跳过。
 * ============================================================ */
(() => {
  "use strict";

  const PX = 2;
  const SCREEN_W = 960;
  const SCREEN_H = 540;
  const HOLE_X = 1940;        // 地洞中心（世界坐标）：大门建筑东侧、路灯之前
  const HOLE_SIGN_X = 1898;   // 警示牌
  const GATE_SPOT = 1740;     // 同 game.js SITES.gate.spot
  const GATE_RANGE = 125;     // 同 game.js nearestInteraction 的大门互动范围
  const GROUND = 450;         // 城镇地面（世界坐标）
  const RETURN_X = 1660;      // game.js returnTown() 把玩家放回的位置
  const TOWN_WIDTH = 3510;    // 同 game.js TOWN_WIDTH（2026-11-29 主城扩建）
  const HOLE_RANGE = 90;

  const MD = window.MDExt;
  if (!MD) {
    console.warn("[transit.js] 没有找到 window.MDExt，请确认 economy.js 先于 transit.js 加载。");
    return;
  }

  const img = {
    hole: MD.loadImage("assets/props/hole_mouth.png"),
    sign: MD.loadImage("assets/props/hole_sign.png"),
    shaft: MD.loadImage("assets/art/shaft_scene.png")
  };

  let cin = null;         // 过场：{ phase: run | hop | drop | zoom | fall | land, t, ... }
  let snap = null;        // 暂停前抓下的一帧画面（960×540）
  let scroll = 0;         // 竖井滚动距离（屏幕像素）
  let landDusted = false;
  let emerge = null;      // 回城出土：{ t, hx, hy }
  let prevMode = "";

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeIn = t => t * t * t;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const playerCenter = () => MD.game.player.x + MD.game.player.w / 2;
  const pixelVfx = (id, x, y) => { if (window.PixelVfx && window.PixelVfx.ready) window.PixelVfx.spawn(id, x, y); };

  // ==================================================================
  // 过场流程
  // ==================================================================
  function start() {
    const g = MD.game;
    const p = g.player;
    if (MD.isModalOpen()) MD.closeModal();
    cin = { phase: "run", t: 0, fromX: p.x, target: HOLE_X - p.w / 2 };
    p.vx = 0;
    p.vy = 0;
    MD.unlockAudio();
  }
  function beginHop() {
    const g = MD.game;
    cin.phase = "hop";
    cin.t = 0;
    g.player.vy = -470;
    g.player.onGround = false;
    MD.sound("jump");
    pixelVfx("dust_land", playerCenter(), GROUND);
  }
  function beginZoom() {
    const g = MD.game;
    snap = document.createElement("canvas");
    snap.width = SCREEN_W;
    snap.height = SCREEN_H;
    snap.getContext("2d").drawImage(MD.canvas, 0, 0);
    g.paused = true;                         // 冻结本体；画面由快照 + 过场覆盖
    cin.phase = "zoom";
    cin.t = 0;
    cin.hx = HOLE_X - g.cameraX;
    cin.hy = GROUND - 8;
    MD.sound("portal");
  }
  function beginFall() {
    cin.phase = "fall";
    cin.t = 0;
    scroll = 0;
  }
  function switchToDungeon() {
    const g = MD.game;
    g.paused = false;
    // 模拟在门口按 E：把玩家临时挪到大门互动点，交给游戏本体进入地下城
    const p = g.player;
    const savedX = p.x;
    p.x = GATE_SPOT - p.w / 2;
    MD.setInternalDispatch(true);
    try {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "e", bubbles: true, cancelable: true }));
    } finally {
      MD.setInternalDispatch(false);
    }
    if (g.mode === "dungeon") {
      cin = { phase: "land", t: 0 };
      landDusted = false;
    } else {
      p.x = savedX;
      p.y = GROUND - p.h;
      p.vy = 0;
      p.onGround = true;
      cin = null;
      snap = null;
      MD.msg("地洞里好像被什么堵住了……请走到地下城大门前按 E 进入。", "bad");
    }
  }
  function fastForward() {
    if (!cin) return;
    if (cin.phase === "zoom") beginFall();
    else if (cin.phase === "fall") switchToDungeon();
    else if (cin.phase === "land") cin.t = 0.9;
  }

  function tick(dt) {
    if (!MD.ready) return;
    const g = MD.game;
    const p = g.player;

    // 从地下城回城 → 从洞口爬出来
    if (!cin && !emerge && prevMode === "dungeon" && g.mode === "town" && Math.abs(p.x - RETURN_X) < 2) emergeStart();
    prevMode = g.mode;
    if (emerge) {
      emerge.t += dt;
      if (emerge.t > 0.6) emerge = null;
    }
    if (!cin) return;

    cin.t += dt;
    switch (cin.phase) {
      case "run": {
        // 游戏本体仍在运行；这里按绝对路径挪动主角（本体每帧把 vx 置 0，不会抢）
        const dist = cin.target - cin.fromX;
        const step = Math.min(Math.abs(dist), 270 * cin.t);
        p.x = cin.fromX + Math.sign(dist) * step;
        p.dir = dist < 0 ? -1 : 1;
        p.runTime += dt * 10;
        if (step >= Math.abs(dist)) beginHop();
        break;
      }
      case "hop": {
        // 本体的物理把主角落回地面（onGround 重新为 true）→ 视为落进洞口
        if (p.onGround) {
          p.y = 560;
          p.vy = 0;
          p.onGround = false;
          cin.phase = "drop";              // 再让本体渲染一帧（主角已在画面外），然后抓快照
          MD.sound("defeat");
          pixelVfx("dust_land", playerCenter(), GROUND);
        } else if (cin.t > 1.2) beginHop();
        break;
      }
      case "drop":
        beginZoom();
        break;
      case "zoom":
        if (cin.t >= 0.75) beginFall();
        break;
      case "fall":
        scroll += (320 + 1100 * Math.min(1, cin.t / 1.5)) * dt;
        if (cin.t >= 1.7) switchToDungeon();
        break;
      case "land": {
        if (!landDusted && p.onGround && g.mode === "dungeon") {
          landDusted = true;
          pixelVfx("dust_land", p.x + p.w / 2, p.y + p.h);
          g.screenShake = 6;
          MD.sound("clear");
        }
        if (cin.t >= 0.9) { cin = null; snap = null; }
        break;
      }
      default:
        cin = null;
    }
  }

  function emergeStart() {
    const g = MD.game;
    const p = g.player;
    p.x = HOLE_X - p.w / 2;
    p.y = GROUND - p.h;
    p.vx = 0;
    p.vy = 0;
    p.onGround = true;
    g.cameraX = clamp(p.x + p.w / 2 - SCREEN_W * 0.45, 0, TOWN_WIDTH - SCREEN_W);
    emerge = { t: 0, hx: HOLE_X - g.cameraX, hy: GROUND - 10 };
    pixelVfx("dust_land", p.x + p.w / 2, GROUND);
    g.screenShake = 3;
    MD.sound("clear");
    MD.msg("你顺着竖井爬回了星落镇，拍了拍身上的土。", "info");
  }

  // ==================================================================
  // 按键
  // ==================================================================
  function onKey(event) {
    if (!MD.ready) return false;
    if (event.type !== "keydown") return false;     // keyup 一律放行，避免本体按键状态卡住
    if (cin) {
      if (!event.repeat && (cin.phase === "zoom" || cin.phase === "fall")) fastForward();
      return true;
    }
    const g = MD.game;
    if (g.mode !== "town" || g.paused || g.helpOpen || g.battle || g.wedding || emerge) return false;
    if (event.repeat) return false;
    const key = event.key.toLowerCase();
    const cx = playerCenter();
    const nearHole = Math.abs(cx - HOLE_X) < HOLE_RANGE;
    const nearGate = Math.abs(cx - GATE_SPOT) < GATE_RANGE;
    if ((key === "s" || key === "arrowdown") && nearHole) { start(); return true; }
    if (key === "e" && (nearHole || nearGate)) { start(); return true; }
    return false;
  }

  // ==================================================================
  // 绘制：地洞（缓冲坐标）
  // ==================================================================
  function draw(cam) {
    const g = MD.game;
    const sctx = MD.ctx;
    if (g.mode !== "town") return;
    const bx = Math.round(HOLE_X / PX) - cam;
    if (bx < -40 || bx > 520) return;

    // 底部幽光：吸引玩家跳下去的钩子
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 450);
    sctx.fillStyle = `rgba(111,227,208,${0.18 + pulse * 0.22})`;
    sctx.fillRect(bx - 6, 249, 12, 8);
    if (img.hole.done) sctx.drawImage(img.hole.img, bx - 15, 221);
    else { sctx.fillStyle = "#10161d"; sctx.fillRect(bx - 12, 225, 24, 30); }
    if (img.sign.done) sctx.drawImage(img.sign.img, Math.round(HOLE_SIGN_X / PX) - cam - 6, 210);

    if (!cin && !emerge && Math.abs(playerCenter() - HOLE_X) < HOLE_RANGE) {
      const label = "S / ↓  跳进地洞";
      sctx.font = '12px "FusionPixel12", "ArkPixel10", monospace';
      const w = Math.round(sctx.measureText(label).width) + 20;
      MD.plate(240 - w / 2, 205, w, 13);
      MD.text(label, 240, 206, "#bff8ee", 12, "center");
    }
  }

  // ==================================================================
  // 绘制：过场（屏幕坐标 960×540）
  // ==================================================================
  function drawScreen() {
    const sctx = MD.ctx;
    if (!sctx) return;
    if (emerge) drawEmerge(sctx);
    if (!cin) return;
    if (cin.phase === "zoom") drawZoom(sctx);
    else if (cin.phase === "fall") drawFall(sctx);
    else if (cin.phase === "land") drawLand(sctx);
  }
  function bufferText(sctx, str, x, y, color, align = "center", shadow = "rgba(0,0,0,0.7)") {
    sctx.save();
    sctx.setTransform(PX, 0, 0, PX, 0, 0);
    MD.text(str, x, y, color, 12, align, shadow);
    sctx.restore();
  }
  function drawZoom(sctx) {
    const t = clamp(cin.t / 0.75, 0, 1);
    const s = 1 + 1.9 * easeIn(t);
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(snap, cin.hx - cin.hx * s, cin.hy - cin.hy * s, SCREEN_W * s, SCREEN_H * s);
    const dark = smooth((cin.t - 0.2) / 0.5);
    if (dark > 0) { sctx.fillStyle = `rgba(4,5,9,${dark})`; sctx.fillRect(0, 0, SCREEN_W, SCREEN_H); }
    // 向洞口汇聚的速度线
    if (t > 0.25) {
      sctx.strokeStyle = `rgba(191,248,238,${(t - 0.25) * 0.9})`;
      sctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        const angle = (i / 14) * Math.PI * 2 + 0.3;
        const r0 = 520 - 300 * t;
        const r1 = r0 - 70 * t;
        sctx.beginPath();
        sctx.moveTo(cin.hx + Math.cos(angle) * r0, cin.hy + Math.sin(angle) * r0);
        sctx.lineTo(cin.hx + Math.cos(angle) * r1, cin.hy + Math.sin(angle) * r1);
        sctx.stroke();
      }
    }
  }
  function drawFall(sctx) {
    const t = cin.t;
    sctx.imageSmoothingEnabled = false;
    sctx.fillStyle = "#05060a";
    sctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    sctx.globalAlpha = smooth(t / 0.25);
    if (img.shaft.done) {
      // 竖井图镜像平铺：A 正放、B 倒放交替，接缝处天然无缝
      const period = SCREEN_H * 2;
      const offset = ((scroll % period) + period) % period;
      const drawAt = (y, flip) => {
        if (y > SCREEN_H || y + SCREEN_H < 0) return;
        if (!flip) sctx.drawImage(img.shaft.img, 0, y, SCREEN_W, SCREEN_H);
        else {
          sctx.save();
          sctx.translate(0, y + SCREEN_H);
          sctx.scale(1, -1);
          sctx.drawImage(img.shaft.img, 0, 0, SCREEN_W, SCREEN_H);
          sctx.restore();
        }
      };
      for (let k = -1; k <= 1; k++) {
        drawAt(-offset + k * period, false);
        drawAt(-offset + k * period + SCREEN_H, true);
      }
    }
    // 风线
    sctx.fillStyle = "rgba(200,220,235,0.45)";
    for (let i = 0; i < 26; i++) {
      const x = (i * 137 + 40) % SCREEN_W;
      const len = 26 + (i % 5) * 16;
      const y = ((((i * 211 + 60) - scroll * 1.7) % SCREEN_H) + SCREEN_H) % SCREEN_H;
      sctx.fillRect(x, y, 2, len);
    }
    sctx.globalAlpha = 1;
    // 两侧渐暗
    let grad = sctx.createLinearGradient(0, 0, 160, 0);
    grad.addColorStop(0, "rgba(5,6,10,0.9)"); grad.addColorStop(1, "rgba(5,6,10,0)");
    sctx.fillStyle = grad; sctx.fillRect(0, 0, 160, SCREEN_H);
    grad = sctx.createLinearGradient(SCREEN_W, 0, SCREEN_W - 160, 0);
    grad.addColorStop(0, "rgba(5,6,10,0.9)"); grad.addColorStop(1, "rgba(5,6,10,0)");
    sctx.fillStyle = grad; sctx.fillRect(SCREEN_W - 160, 0, 160, SCREEN_H);
    if (t > 0.35) bufferText(sctx, "深入地下……", 240, 236, "#bff8ee", "center");
    const out = smooth((t - 1.4) / 0.3);
    if (out > 0) { sctx.fillStyle = `rgba(5,6,10,${out})`; sctx.fillRect(0, 0, SCREEN_W, SCREEN_H); }
  }
  function drawLand(sctx) {
    const t = cin.t;
    const dark = 1 - smooth(t / 0.45);
    if (dark > 0) { sctx.fillStyle = `rgba(5,6,10,${dark})`; sctx.fillRect(0, 0, SCREEN_W, SCREEN_H); }
    const a = smooth((t - 0.08) / 0.15) * (1 - smooth((t - 0.6) / 0.2));
    if (a > 0) {
      sctx.globalAlpha = a;
      const g = MD.game;
      const room = g.dungeon?.room || 0;
      const label = room === 3 ? "地下城 · Boss 房" : `地下城 · 区域 ${room + 1}　清除怪物开启东侧大门`;
      bufferText(sctx, label, 240, 200, "#fff0bd");
      sctx.globalAlpha = 1;
    }
  }
  function drawEmerge(sctx) {
    const r = 12 + 760 * smooth(emerge.t / 0.5);
    sctx.fillStyle = "#05060a";
    sctx.beginPath();
    sctx.rect(0, 0, SCREEN_W, SCREEN_H);
    sctx.arc(emerge.hx, emerge.hy, r, 0, Math.PI * 2, true);
    sctx.fill("evenodd");
  }

  MD.onTick(tick);
  MD.onDraw(draw);
  MD.onScreen(drawScreen);
  MD.onKey(onKey);
})();
