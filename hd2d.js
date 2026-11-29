/*
 * hd2d.js — HD-2D 氛围后处理层（2026-11-29）
 * ---------------------------------------------------------------
 * 风格参考：《月瘴症 ALIONA》的 HD-2D 演出——像素角色 × 立体景深 × 光影氛围。
 * 接入点：game.js render() 在「世界层画完、HUD 未画」时调用
 *   window.Hd2d?.worldPost?.(ctx, game)
 * 因此景深/泛光只作用于世界画面，HUD 与文字保持像素锐利。
 *
 * 效果清单（全部在 480×270 缓冲上完成，随 2× 最近邻放大）：
 *   1. 移轴景深 tilt-shift：上下远景/近景轻模糊，中景（玩家活动带）锐利
 *   2. 泛光 bloom：暗部压黑后模糊叠加，只有真实光源（火把/灯窗/传送门/魔法）外溢光晕
 *   3. 场景调色：城镇暖调 / 黄昏橙调 / 夜晚蓝调 / 地牢冷蓝 / 室内暖木色
 *   4. 纵深雾：城镇地平线雾霭、地牢顶部深度黑、室内顶棚阴影
 *   5. 体积光：地牢顶部斜射光柱（缓慢摆动）
 *   6. 氛围粒子：白天花粉 / 夜晚萤火 / 地牢浮尘 / 室内光尘（1~2px 像素点）
 *   7. 渐晕 vignette：四周压暗，视线聚焦
 *
 * 开关：
 *   - 右上角「氛围：开/关」按钮，或按 V 键切换
 *   - localStorage("hd2d.enabled") 记忆；URL 加 ?hd2d=0 可强制关闭（A/B 对比用）
 */
(function () {
  "use strict";

  const VERSION = "1.0.0";
  const STORE_KEY = "hd2d.enabled";

  // ---- 开关状态：URL 参数 > localStorage > 默认开 ----
  let urlOverride = null;
  try {
    const q = new URLSearchParams(location.search).get("hd2d");
    if (q === "0") urlOverride = false;
    else if (q === "1") urlOverride = true;
  } catch (e) { /* 忽略 */ }
  let enabled = urlOverride !== null ? urlOverride : (() => {
    try { return localStorage.getItem(STORE_KEY) !== "0"; } catch (e) { return true; }
  })();

  // ---- canvas filter 能力检测（不支持时自动降级：只保留调色/雾/粒子/渐晕）----
  const FILTER_OK = (() => {
    try {
      const c = document.createElement("canvas").getContext("2d");
      c.filter = "blur(2px)";
      return c.filter === "blur(2px)";
    } catch (e) { return false; }
  })();

  // ---- 离屏缓冲与静态遮罩（按缓冲尺寸惰性创建）----
  let bw = 0, bh = 0;
  let bloomCvs = null, bloomCtx = null;
  let dofCvs = null, dofCtx = null;
  let maskCvs = null;
  let vigCvs = null, vigKey = "";

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  function ensureBuffers(w, h) {
    if (bw === w && bh === h && bloomCvs) return;
    bw = w; bh = h;
    bloomCvs = makeCanvas(w, h); bloomCtx = bloomCvs.getContext("2d");
    dofCvs = makeCanvas(w, h); dofCtx = dofCvs.getContext("2d");
    // 移轴遮罩：alpha 通道决定模糊层的保留量
    //   上（远景 山/天空）0.7 → 中景 0（锐利）→ 下（近景 地面）0.45；带区收窄，避免像素被糊掉
    maskCvs = makeCanvas(w, h);
    const mc = maskCvs.getContext("2d");
    const g = mc.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, "rgba(255,255,255,0.7)");
    g.addColorStop(0.3, "rgba(255,255,255,0.4)");
    g.addColorStop(0.42, "rgba(255,255,255,0)");
    g.addColorStop(0.8, "rgba(255,255,255,0)");
    g.addColorStop(1.0, "rgba(255,255,255,0.45)");
    mc.fillStyle = g;
    mc.fillRect(0, 0, w, h);
    vigCvs = null; vigKey = "";
  }

  function vignette(w, h, strength) {
    const key = w + "x" + h + "@" + strength;
    if (vigKey === key && vigCvs) return vigCvs;
    vigCvs = makeCanvas(w, h);
    const vc = vigCvs.getContext("2d");
    const g = vc.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.42, w / 2, h * 0.5, Math.max(w, h) * 0.74);
    g.addColorStop(0, "rgba(8,6,18,0)");
    g.addColorStop(1, `rgba(8,6,18,${strength})`);
    vc.fillStyle = g;
    vc.fillRect(0, 0, w, h);
    vigKey = key;
    return vigCvs;
  }

  // ---- 氛围粒子（模式切换时重建）----
  let pts = [], ptsKey = "";
  const R = Math.random;

  function ensureParticles(key, n, spawn) {
    if (ptsKey === key) return;
    ptsKey = key; pts = [];
    for (let i = 0; i < n; i++) pts.push(spawn(i));
  }

  function drawParticles(ctx, mode, night, t, dt, w, h) {
    if (mode === "dungeon") {
      // 地牢浮尘：缓慢上浮的冷色微粒
      ensureParticles("dungeon", 18, () => ({
        x: R() * w, y: R() * h, vy: -(3 + R() * 6), ph: R() * 6.28, sp: 0.5 + R() * 0.9
      }));
      for (const p of pts) {
        p.y += p.vy * dt;
        if (p.y < -2) { p.y = h + 2; p.x = R() * w; }
        const x = Math.round(p.x + Math.sin(t * p.sp + p.ph) * 3);
        ctx.globalAlpha = 0.28 + 0.18 * Math.abs(Math.sin(t * p.sp * 2 + p.ph));
        ctx.fillStyle = "#afc8ff";
        ctx.fillRect(x, Math.round(p.y), 1, 1);
      }
    } else if (mode === "interior") {
      // 室内光尘：暖色微粒，轻微漂浮
      ensureParticles("interior", 8, () => ({
        x: R() * w, y: R() * h, vy: -(2 + R() * 3), ph: R() * 6.28, sp: 0.4 + R() * 0.7
      }));
      for (const p of pts) {
        p.y += p.vy * dt;
        if (p.y < -2) { p.y = h + 2; p.x = R() * w; }
        ctx.globalAlpha = 0.22 + 0.16 * Math.abs(Math.sin(t * p.sp * 2 + p.ph));
        ctx.fillStyle = "#ffe2ad";
        ctx.fillRect(Math.round(p.x + Math.sin(t * p.sp + p.ph) * 2), Math.round(p.y), 1, 1);
      }
    } else if (night) {
      // 城镇夜晚萤火：闪烁游移的黄绿光点 + 微光晕
      ensureParticles("townN", 12, () => ({
        x: R() * w, y: 60 + R() * (h - 80), vx: (R() - 0.5) * 6, ph: R() * 6.28, sp: 0.5 + R() * 0.9
      }));
      for (const p of pts) {
        p.x += p.vx * dt;
        if (p.x < -2) p.x = w + 2; else if (p.x > w + 2) p.x = -2;
        const x = Math.round(p.x + Math.sin(t * p.sp + p.ph) * 4);
        const y = Math.round(p.y + Math.sin(t * p.sp * 0.8 + p.ph * 1.7) * 3);
        const a = 0.3 + 0.7 * Math.abs(Math.sin(t * p.sp * 1.6 + p.ph));
        ctx.globalAlpha = a * 0.22;
        ctx.fillStyle = "#caff7a";
        ctx.fillRect(x - 1, y - 1, 3, 3);
        ctx.globalAlpha = a;
        ctx.fillRect(x, y, 1, 1);
      }
    } else {
      // 城镇白天花粉：随风缓移的暖白光点
      ensureParticles("townD", 14, () => ({
        x: R() * w, y: 24 + R() * (h - 60), vx: 4 + R() * 5, ph: R() * 6.28, sp: 0.6 + R() * 0.8
      }));
      for (const p of pts) {
        p.x += p.vx * dt;
        if (p.x > w + 2) { p.x = -2; p.y = 24 + R() * (h - 60); }
        ctx.globalAlpha = 0.22 + 0.18 * Math.abs(Math.sin(t * p.sp + p.ph));
        ctx.fillStyle = "#fff0c8";
        ctx.fillRect(Math.round(p.x), Math.round(p.y + Math.sin(t * p.sp + p.ph) * 3), 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- 主入口：世界层后处理 ----
  let lastGt = -1;

  function worldPost(ctx, game) {
    if (!enabled || !ctx || !ctx.canvas) return;
    const w = ctx.canvas.width, h = ctx.canvas.height;
    if (!w || !h) return;
    ensureBuffers(w, h);

    const mode = (game && game.mode) || "town";
    const inDungeon = mode === "dungeon" || (mode === "dead" && game && game.savedInDungeon);
    const ulting = !!(game && game.player && game.player.focus && game.player.focus.ult > 0);   // 究极解放中：氛围层同步提亮
    const phase = ((game && game.dayClock) || 0) / 120;
    const night = phase > 0.72;
    const t = (game && game.time) || 0;
    // 粒子步长：跟随游戏时间（暂停时一起停），防跳变
    let dt = lastGt < 0 ? 0.016 : (t - lastGt);
    lastGt = t;
    if (!(dt > 0 && dt <= 0.1)) dt = 0.016;

    ctx.save();

    // 1) 泛光 bloom：亮部柔光外溢（地牢火把更明显）
    if (FILTER_OK) {
      bloomCtx.save();
      bloomCtx.setTransform(1, 0, 0, 1, 0, 0);
      bloomCtx.clearRect(0, 0, w, h);
      bloomCtx.filter = "blur(3px) brightness(2.1) contrast(3)";   // 强压暗部：只让真实高光外溢，不糊全屏
      bloomCtx.drawImage(ctx.canvas, 0, 0);
      bloomCtx.restore();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = (inDungeon ? 0.18 : 0.14) + (ulting ? 0.08 : 0);
      ctx.drawImage(bloomCvs, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;

      // 2) 移轴景深：上下带区轻模糊，中景锐利（遮罩控制）
      dofCtx.save();
      dofCtx.setTransform(1, 0, 0, 1, 0, 0);
      dofCtx.clearRect(0, 0, w, h);
      dofCtx.filter = "blur(1.6px)";
      dofCtx.drawImage(ctx.canvas, 0, 0);
      dofCtx.filter = "none";
      dofCtx.globalCompositeOperation = "destination-in";
      dofCtx.drawImage(maskCvs, 0, 0);
      dofCtx.globalCompositeOperation = "source-over";
      dofCtx.restore();
      ctx.drawImage(dofCvs, 0, 0);
    }

    // 3) 场景调色（低幅度，不糊像素色板）
    let tint = null;
    if (inDungeon) tint = "rgba(52,72,132,0.08)";
    else if (mode === "interior") tint = "rgba(255,180,105,0.06)";
    else if (mode === "town" || mode === "dead") {
      tint = night ? "rgba(34,44,96,0.03)" : phase > 0.55 ? "rgba(255,140,70,0.03)" : "rgba(255,198,120,0.025)";
    } else tint = "rgba(255,198,120,0.02)";   // 标题画面
    if (tint) { ctx.fillStyle = tint; ctx.fillRect(0, 0, w, h); }
    if (ulting) { ctx.fillStyle = "rgba(255,205,90,0.05)"; ctx.fillRect(0, 0, w, h); }   // 究极金晕

    // 4) 纵深雾
    if (inDungeon) {
      // 顶部深度黑：洞顶压暗，营造深渊感
      const g = ctx.createLinearGradient(0, 0, 0, h * 0.42);
      g.addColorStop(0, "rgba(6,8,20,0.28)");
      g.addColorStop(1, "rgba(6,8,20,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h * 0.42);
    } else if (mode === "town" || mode === "title") {
      // 地平线雾霭：远山与城镇之间的空气感
      const y0 = Math.round(h * 0.4);
      const g = ctx.createLinearGradient(0, y0 - 18, 0, y0 + 34);
      g.addColorStop(0, "rgba(232,226,214,0)");
      g.addColorStop(0.5, "rgba(232,226,214,0.08)");
      g.addColorStop(1, "rgba(232,226,214,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, y0 - 18, w, 52);
    } else if (mode === "interior") {
      // 顶棚阴影
      const g = ctx.createLinearGradient(0, 0, 0, h * 0.3);
      g.addColorStop(0, "rgba(40,24,10,0.18)");
      g.addColorStop(1, "rgba(40,24,10,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h * 0.3);
    }

    // 5) 地牢体积光：只从洞顶裂缝漏下来，0.34H 以下渐隐——不再整根穿过墙面与战场
    if (inDungeon) {
      ctx.globalCompositeOperation = "lighter";
      const fade = ctx.createLinearGradient(0, 0, 0, h * 0.34);
      fade.addColorStop(0, "rgba(185,208,255,0.05)");
      fade.addColorStop(1, "rgba(185,208,255,0)");
      for (let i = 0; i < 3; i++) {
        const bx = 70 + i * 150 + Math.sin(t * 0.22 + i * 2.1) * 10;
        ctx.fillStyle = fade;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + 26, 0);
        ctx.lineTo(bx + 78, h * 0.34);
        ctx.lineTo(bx + 46, h * 0.34);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }

    // 6) 氛围粒子
    drawParticles(ctx, mode === "title" ? "town" : mode, night, t, dt, w, h);

    // 7) 渐晕
    ctx.drawImage(vignette(w, h, inDungeon ? 0.32 : mode === "interior" ? 0.3 : 0.26), 0, 0);

    ctx.restore();
  }

  // ---- 开关 UI ----
  function applyButton(btn) {
    btn.textContent = enabled ? "氛围：开" : "氛围：关";
    btn.title = "HD-2D 氛围层（景深/泛光/雾/粒子）· V 键切换";
  }

  function injectButton() {
    const host = document.querySelector(".header-actions");
    if (!host) return;
    let btn = document.getElementById("hd2dBtn");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "hd2dBtn";
      btn.type = "button";
      btn.className = "utility-button";
      btn.addEventListener("click", () => setEnabled(!enabled));
      host.appendChild(btn);
    }
    applyButton(btn);
  }

  function setEnabled(v) {
    enabled = !!v;
    try { localStorage.setItem(STORE_KEY, enabled ? "1" : "0"); } catch (e) { /* 忽略 */ }
    const btn = document.getElementById("hd2dBtn");
    if (btn) applyButton(btn);
  }

  document.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.key !== "v" && e.key !== "V") return;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    setEnabled(!enabled);
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectButton, { once: true });
  } else {
    injectButton();
  }

  // ---- 对外 API ----
  window.Hd2d = {
    version: VERSION,
    worldPost,
    get enabled() { return enabled; },
    setEnabled,
    toggle: () => setEnabled(!enabled)
  };
})();
