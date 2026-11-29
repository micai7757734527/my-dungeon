/* ============================================================
   hunter-grade.js — 「猎人公会」大气层（世界渲染后、HUD 之前）
   ------------------------------------------------------------
   在 480×270 缓冲区上工作，随 2× 最近邻放大，保持像素一致：
     1. 场景调色：城镇冷天光 + 暖土色，地牢冷雾 + 炉火暖底
     2. 体积雾：两层缓慢横移的雾团，贴地平线/地面
     3. 空气粒子：城镇孢子与飞絮，地牢火星与灰烬
     4. 斜射光柱：地牢顶部的琥珀光，缓慢摆动
     5. 暗角 + 细颗粒，压掉“糖果感”
   开关由 hunter-style.js 控制；关闭后完全跳过，零开销。
   ============================================================ */
(function () {
  "use strict";

  const KEY = "hunter-atmosphere";
  let on = true;
  try { on = localStorage.getItem(KEY) !== "0"; } catch (e) {}

  const R = Math.random;
  let W = 0, H = 0;
  let vig = null, vigKey = "";
  let grain = null;
  let mistWarm = null, mistCool = null;
  let particles = [], particleKey = "";
  let last = 0;
  let scene = "town";

  function cv(w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  // 柔和雾团：一堆低透明度径向渐变，只落在指定纵向区间
  function makeMist(w, h, y0, y1, tint) {
    const c = cv(w, h);
    const g = c.getContext("2d");
    for (let i = 0; i < 46; i++) {
      const x = R() * w;
      const y = y0 + R() * (y1 - y0);
      const r = 18 + R() * 46;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(${tint},${0.05 + R() * 0.06})`);
      rg.addColorStop(0.55, `rgba(${tint},${0.02 + R() * 0.03})`);
      rg.addColorStop(1, `rgba(${tint},0)`);
      g.fillStyle = rg;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return c;
  }

  function makeGrain(w, h) {
    const c = cv(w, h);
    const g = c.getContext("2d");
    const img = g.createImageData(w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 110 + (R() * 60 | 0);
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = R() < 0.55 ? 0 : (R() * 26 | 0);
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function ensure(w, h) {
    if (W === w && H === h && vig) return;
    W = w; H = h;
    vig = null; vigKey = "";
    grain = makeGrain(w, h);
    mistWarm = makeMist(w, h, h * 0.30, h * 0.78, "210,200,168");
    mistCool = makeMist(w, h, h * 0.52, h * 0.95, "150,178,176");
  }

  function vignette(w, h, strength) {
    const key = w + "x" + h + "@" + strength;
    if (vig && vigKey === key) return vig;
    const c = cv(w, h);
    const g = c.getContext("2d");
    const rg = g.createRadialGradient(w * 0.5, h * 0.44, Math.min(w, h) * 0.36, w * 0.5, h * 0.5, Math.max(w, h) * 0.76);
    rg.addColorStop(0, "rgba(10,9,6,0)");
    rg.addColorStop(0.72, `rgba(10,9,6,${strength * 0.35})`);
    rg.addColorStop(1, `rgba(8,7,4,${strength})`);
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);
    const top = g.createLinearGradient(0, 0, 0, h * 0.16);
    top.addColorStop(0, "rgba(6,8,9,.34)");
    top.addColorStop(1, "rgba(6,8,9,0)");
    g.fillStyle = top;
    g.fillRect(0, 0, w, h * 0.16);
    const bot = g.createLinearGradient(0, h * 0.84, 0, h);
    bot.addColorStop(0, "rgba(8,6,3,0)");
    bot.addColorStop(1, "rgba(8,6,3,.42)");
    g.fillStyle = bot;
    g.fillRect(0, h * 0.84, w, h * 0.16);
    vig = c; vigKey = key;
    return c;
  }

  function ensureParticles(key, n, spawn) {
    if (particleKey === key) return;
    particleKey = key;
    particles = [];
    for (let i = 0; i < n; i++) particles.push(spawn());
  }

  function stepParticles(dt) {
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.ph += dt * (p.sp || 1);
      if (p.x < -6) p.x = W + 4;
      if (p.x > W + 6) p.x = -4;
      if (p.y < -8) { p.y = H + 4; p.x = R() * W; }
      if (p.y > H + 8) { p.y = -4; p.x = R() * W; }
    }
  }

  function drawParticles(ctx, t) {
    for (const p of particles) {
      const x = p.x + Math.sin(p.ph * 1.7) * (p.sway || 1.2);
      ctx.globalAlpha = p.a * (0.55 + 0.45 * Math.abs(Math.sin(p.ph * 2 + p.tw)));
      ctx.fillStyle = p.c;
      if (p.size > 1) ctx.fillRect(x | 0, p.y | 0, p.size, p.size);
      else ctx.fillRect(x | 0, p.y | 0, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  function drawLightShafts(ctx, w, h, t) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 3; i++) {
      const bx = w * (0.18 + i * 0.26) + Math.sin(t * 0.11 + i * 1.7) * 14;
      const topW = 26 + i * 6;
      const botW = 96 + i * 20;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(255,196,110,.10)");
      g.addColorStop(0.55, "rgba(255,176,90,.045)");
      g.addColorStop(1, "rgba(255,160,70,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx - topW / 2, 0);
      ctx.lineTo(bx + topW / 2, 0);
      ctx.lineTo(bx + botW / 2 + 40, h * 0.82);
      ctx.lineTo(bx - botW / 2 + 20, h * 0.82);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function draw(ctx, game) {
    if (!ctx) return;
    const w = ctx.canvas.width, h = ctx.canvas.height;
    if (!w || !h) return;
    ensure(w, h);

    const now = performance.now();
    let dt = last ? (now - last) / 1000 : 0.016;
    last = now;
    dt = Math.max(0, Math.min(dt, 0.05));
    const t = now / 1000;

    const mode = game?.mode || "town";
    const isDungeon = mode === "dungeon" || (mode === "dead" && game?.savedInDungeon);
    const isInterior = mode === "interior";
    scene = isDungeon ? "dungeon" : isInterior ? "interior" : "town";

    ctx.save();

    // ---- 1. 场景调色 ----
    const grade = ctx.createLinearGradient(0, 0, 0, h);
    if (scene === "dungeon") {
      grade.addColorStop(0, "rgba(96,124,140,.75)");
      grade.addColorStop(0.42, "rgba(150,150,134,.6)");
      grade.addColorStop(1, "rgba(132,92,58,.8)");
    } else if (scene === "interior") {
      grade.addColorStop(0, "rgba(140,110,72,.7)");
      grade.addColorStop(1, "rgba(96,66,38,.85)");
    } else {
      grade.addColorStop(0, "rgba(132,158,170,.72)");
      grade.addColorStop(0.5, "rgba(198,188,158,.55)");
      grade.addColorStop(1, "rgba(150,112,66,.7)");
    }
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = scene === "dungeon" ? 0.42 : scene === "interior" ? 0.34 : 0.40;
    ctx.fillStyle = grade;
    ctx.fillRect(0, 0, w, h);

    // 光源：城镇斜阳 / 地牢炉火
    ctx.globalCompositeOperation = "screen";
    if (scene === "town") {
      const sun = ctx.createRadialGradient(w * 0.76, h * 0.16, 8, w * 0.76, h * 0.16, w * 0.62);
      sun.addColorStop(0, "rgba(255,206,132,.22)");
      sun.addColorStop(0.4, "rgba(255,180,104,.08)");
      sun.addColorStop(1, "rgba(255,160,90,0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);
    } else if (scene === "dungeon") {
      const fire = ctx.createLinearGradient(0, h * 0.55, 0, h);
      fire.addColorStop(0, "rgba(255,150,70,0)");
      fire.addColorStop(1, "rgba(255,140,60,.10)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = fire;
      ctx.fillRect(0, h * 0.55, w, h * 0.45);
      drawLightShafts(ctx, w, h, t);
    } else {
      const lamp = ctx.createRadialGradient(w * 0.5, h * 0.3, 10, w * 0.5, h * 0.3, w * 0.7);
      lamp.addColorStop(0, "rgba(255,190,110,.12)");
      lamp.addColorStop(1, "rgba(255,170,90,0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = lamp;
      ctx.fillRect(0, 0, w, h);
    }

    // ---- 2. 体积雾 ----
    const mist = scene === "dungeon" ? mistCool : mistWarm;
    const spd = scene === "dungeon" ? 6 : 10;
    const off = (t * spd) % w;
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = scene === "dungeon" ? 0.62 : 0.50;
    ctx.drawImage(mist, -off, 0);
    ctx.drawImage(mist, w - off, 0);
    ctx.globalAlpha = scene === "dungeon" ? 0.30 : 0.24;
    const off2 = (t * spd * 1.8 + 137) % w;
    ctx.drawImage(mist, -off2, -6);
    ctx.drawImage(mist, w - off2, -6);

    // ---- 3. 空气粒子 ----
    if (scene === "dungeon") {
      ensureParticles("dungeon", 26, () => ({
        x: R() * w, y: R() * h, vx: (R() - 0.5) * 4, vy: -(6 + R() * 10),
        a: 0.35 + R() * 0.4, c: R() < 0.5 ? "#ffb060" : "#9fb4b8",
        size: R() < 0.2 ? 2 : 1, ph: R() * 6.28, sp: 0.8 + R(), sway: 1.6, tw: R() * 6.28
      }));
    } else {
      ensureParticles("town", 30, () => ({
        x: R() * w, y: R() * h, vx: 3 + R() * 7, vy: (R() - 0.6) * 4,
        a: 0.22 + R() * 0.32, c: R() < 0.45 ? "#efe0b0" : (R() < 0.5 ? "#c8d8a8" : "#e8c890"),
        size: R() < 0.16 ? 2 : 1, ph: R() * 6.28, sp: 0.6 + R() * 0.8, sway: 2.4, tw: R() * 6.28
      }));
    }
    stepParticles(dt);
    ctx.globalCompositeOperation = "screen";
    drawParticles(ctx, t);

    // ---- 4. 暗角 + 颗粒 ----
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.drawImage(vignette(w, h, scene === "dungeon" ? 0.78 : 0.68), 0, 0);

    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = 0.5;
    const gx = (R() * 4 | 0) - 2;
    const gy = (R() * 4 | 0) - 2;
    ctx.drawImage(grain, gx, gy);

    ctx.restore();
  }

  // 挂到 HD-2D 的世界后处理钩子上（hd2d.js 先加载）
  window.Hd2d = window.Hd2d || {};
  const prev = window.Hd2d.worldPost;
  window.Hd2d.worldPost = function (ctx, game) {
    if (typeof prev === "function") prev.call(this, ctx, game);
    if (on) {
      try { draw(ctx, game); } catch (e) { /* 单帧失败不拖垮游戏 */ }
    }
  };

  window.HunterGrade = {
    get enabled() { return on; },
    setEnabled(v) {
      on = !!v;
      try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) {}
    },
    version: "1.0.0"
  };
})();
