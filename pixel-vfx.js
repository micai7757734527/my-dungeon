/* ============================================================
 * pixel-vfx.js — 自动生成，请勿手改（重新生成：python tools/build_vfx.py <游戏目录>）
 *
 * 怪物猎人式打击感特效层：加载 assets/vfx/ 的帧序列贴图，按 data/vfx.json
 * 的帧率 / 混合模式 / 循环设置播放。自包含：file:// 直接可用，不依赖 fetch。
 *
 * 用法（逻辑坐标 = 游戏世界 960×540）：
 *   PixelVfx.spawn(id, x, y, { mirror, scale, delay })   生成一次性/循环特效
 *   PixelVfx.update()                                    每帧推进（render 里调用）
 *   PixelVfx.draw(ctx, cam)                              世界层绘制（缓冲像素 cam，画在实体之后 UI 之前）
 *   PixelVfx.blit(ctx, id, bx, by, { t, mirror, alpha }) 低层单帧绘制（弹体等绑定实体的循环特效）
 *   PixelVfx.ready                                       贴图是否已全部就绪（未就绪时调用方回退程序化绘制）
 *
 * 尺寸约定：贴图按 960×540 画布设计；游戏内部缓冲为 480×270，
 * 因此统一按 0.5 倍绘制以保持文档尺寸，最近邻缩放。
 */
(() => {
  "use strict";
  const PX = 2;
  const DEFS = {
  "slash": {
    "files": [
      "assets/vfx/slash_0.png",
      "assets/vfx/slash_1.png",
      "assets/vfx/slash_2.png",
      "assets/vfx/slash_3.png"
    ],
    "frames": 4,
    "fps": 24,
    "blend": "lighter",
    "loop": false
  },
  "slash_heavy": {
    "files": [
      "assets/vfx/slash_heavy_0.png",
      "assets/vfx/slash_heavy_1.png",
      "assets/vfx/slash_heavy_2.png",
      "assets/vfx/slash_heavy_3.png"
    ],
    "frames": 4,
    "fps": 20,
    "blend": "lighter",
    "loop": false
  },
  "spark_hit": {
    "files": [
      "assets/vfx/spark_hit_0.png",
      "assets/vfx/spark_hit_1.png",
      "assets/vfx/spark_hit_2.png",
      "assets/vfx/spark_hit_3.png"
    ],
    "frames": 4,
    "fps": 30,
    "blend": "lighter",
    "loop": false
  },
  "spark_crit": {
    "files": [
      "assets/vfx/spark_crit_0.png",
      "assets/vfx/spark_crit_1.png",
      "assets/vfx/spark_crit_2.png",
      "assets/vfx/spark_crit_3.png"
    ],
    "frames": 4,
    "fps": 30,
    "blend": "lighter",
    "loop": false
  },
  "impact_ring": {
    "files": [
      "assets/vfx/impact_ring_0.png",
      "assets/vfx/impact_ring_1.png",
      "assets/vfx/impact_ring_2.png"
    ],
    "frames": 3,
    "fps": 24,
    "blend": "lighter",
    "loop": false
  },
  "burst_slime": {
    "files": [
      "assets/vfx/burst_slime_0.png",
      "assets/vfx/burst_slime_1.png",
      "assets/vfx/burst_slime_2.png",
      "assets/vfx/burst_slime_3.png"
    ],
    "frames": 4,
    "fps": 20,
    "blend": "normal",
    "loop": false
  },
  "burst_skeleton": {
    "files": [
      "assets/vfx/burst_skeleton_0.png",
      "assets/vfx/burst_skeleton_1.png",
      "assets/vfx/burst_skeleton_2.png",
      "assets/vfx/burst_skeleton_3.png"
    ],
    "frames": 4,
    "fps": 20,
    "blend": "normal",
    "loop": false
  },
  "burst_bat": {
    "files": [
      "assets/vfx/burst_bat_0.png",
      "assets/vfx/burst_bat_1.png",
      "assets/vfx/burst_bat_2.png",
      "assets/vfx/burst_bat_3.png"
    ],
    "frames": 4,
    "fps": 20,
    "blend": "normal",
    "loop": false
  },
  "burst_goblin": {
    "files": [
      "assets/vfx/burst_goblin_0.png",
      "assets/vfx/burst_goblin_1.png",
      "assets/vfx/burst_goblin_2.png",
      "assets/vfx/burst_goblin_3.png"
    ],
    "frames": 4,
    "fps": 20,
    "blend": "normal",
    "loop": false
  },
  "burst_boss": {
    "files": [
      "assets/vfx/burst_boss_0.png",
      "assets/vfx/burst_boss_1.png",
      "assets/vfx/burst_boss_2.png",
      "assets/vfx/burst_boss_3.png",
      "assets/vfx/burst_boss_4.png"
    ],
    "frames": 5,
    "fps": 18,
    "blend": "normal",
    "loop": false
  },
  "dust_land": {
    "files": [
      "assets/vfx/dust_land_0.png",
      "assets/vfx/dust_land_1.png",
      "assets/vfx/dust_land_2.png",
      "assets/vfx/dust_land_3.png"
    ],
    "frames": 4,
    "fps": 15,
    "blend": "normal",
    "loop": false
  },
  "dust_run": {
    "files": [
      "assets/vfx/dust_run_0.png",
      "assets/vfx/dust_run_1.png",
      "assets/vfx/dust_run_2.png"
    ],
    "frames": 3,
    "fps": 10,
    "blend": "normal",
    "loop": true
  },
  "star_shot": {
    "files": [
      "assets/vfx/star_shot_0.png",
      "assets/vfx/star_shot_1.png",
      "assets/vfx/star_shot_2.png",
      "assets/vfx/star_shot_3.png"
    ],
    "frames": 4,
    "fps": 12,
    "blend": "lighter",
    "loop": true
  },
  "star_burst": {
    "files": [
      "assets/vfx/star_burst_0.png",
      "assets/vfx/star_burst_1.png",
      "assets/vfx/star_burst_2.png",
      "assets/vfx/star_burst_3.png"
    ],
    "frames": 4,
    "fps": 24,
    "blend": "lighter",
    "loop": false
  },
  "star_mark": {
    "files": [
      "assets/vfx/star_mark_0.png",
      "assets/vfx/star_mark_1.png"
    ],
    "frames": 2,
    "fps": 6,
    "blend": "lighter",
    "loop": true
  },
  "star_detonate": {
    "files": [
      "assets/vfx/star_detonate_0.png",
      "assets/vfx/star_detonate_1.png",
      "assets/vfx/star_detonate_2.png",
      "assets/vfx/star_detonate_3.png"
    ],
    "frames": 4,
    "fps": 22,
    "blend": "lighter",
    "loop": false
  },
  "loot_sparkle": {
    "files": [
      "assets/vfx/loot_sparkle_0.png",
      "assets/vfx/loot_sparkle_1.png",
      "assets/vfx/loot_sparkle_2.png",
      "assets/vfx/loot_sparkle_3.png"
    ],
    "frames": 4,
    "fps": 15,
    "blend": "lighter",
    "loop": false
  },
  "impact_burst": {
    "files": [
      "assets/vfx/impact_burst_0.png",
      "assets/vfx/impact_burst_1.png"
    ],
    "frames": 2,
    "fps": 60,
    "blend": "normal",
    "loop": false
  },
  "kill_star": {
    "files": [
      "assets/vfx/kill_star_0.png",
      "assets/vfx/kill_star_1.png",
      "assets/vfx/kill_star_2.png",
      "assets/vfx/kill_star_3.png"
    ],
    "frames": 4,
    "fps": 30,
    "blend": "lighter",
    "loop": false
  },
  "witch_ring": {
    "files": [
      "assets/vfx/witch_ring_0.png",
      "assets/vfx/witch_ring_1.png",
      "assets/vfx/witch_ring_2.png"
    ],
    "frames": 3,
    "fps": 18,
    "blend": "lighter",
    "loop": false
  },
  "deflect_spark": {
    "files": [
      "assets/vfx/deflect_spark_0.png",
      "assets/vfx/deflect_spark_1.png",
      "assets/vfx/deflect_spark_2.png",
      "assets/vfx/deflect_spark_3.png"
    ],
    "frames": 4,
    "fps": 30,
    "blend": "lighter",
    "loop": false
  },
  "slowmo_lines": {
    "files": [
      "assets/vfx/slowmo_lines_0.png",
      "assets/vfx/slowmo_lines_1.png"
    ],
    "frames": 2,
    "fps": 8,
    "blend": "lighter",
    "loop": true
  }
};
  const images = new Map();
  const active = [];
  let loaded = false;
  let lastNow = performance.now();

  for (const [id, def] of Object.entries(DEFS)) {
    images.set(id, def.files.map(src => {
      const img = new Image();
      img.src = src;
      return img;
    }));
  }
  const pending = [];
  for (const list of images.values()) for (const img of list) pending.push(new Promise(resolve => { if (img.complete) resolve(); else { img.onload = resolve; img.onerror = resolve; } }));
  Promise.all(pending).then(() => { loaded = true; });

  function spawn(id, x, y, opts = {}) {
    const def = DEFS[id];
    if (!def) return null;
    // opts.loop 可将循环特效降为单次播放（如奔跑扬尘按节奏重复生成，实例播完即回收）
    const fx = { def, id, x, y, t: 0, delay: opts.delay || 0, mirror: !!opts.mirror, scale: opts.scale || 1, loop: def.loop && opts.loop !== false };
    active.push(fx);
    return fx;
  }

  function update() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;
    for (const fx of active) { if (fx.delay > 0) fx.delay -= dt; else fx.t += dt; }
    for (let i = active.length - 1; i >= 0; i--) {
      const fx = active[i];
      if (fx.delay > 0) continue;
      if (!fx.loop && fx.t > fx.def.frames / fx.def.fps) active.splice(i, 1);
    }
  }

  // 护眼：lighter 加法泛光全局亮度（命中火花 / 斩击弧光 / 冲击波等）
  const GLOW_SCALE = 0.75;

  function drawFrame(ctx, def, img, bx, by, mirror, scale = 1, alpha = 1) {
    if (!img || !img.complete || !img.naturalWidth) return;
    const w = Math.max(1, Math.round(img.width * 0.5 * scale));
    const h = Math.max(1, Math.round(img.height * 0.5 * scale));
    ctx.save();
    ctx.globalAlpha = alpha * (def.blend === "lighter" ? GLOW_SCALE : 1);
    ctx.globalCompositeOperation = def.blend === "lighter" ? "lighter" : "source-over";
    if (mirror) {
      ctx.translate(bx, by);
      ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      ctx.drawImage(img, bx - w / 2, by - h / 2, w, h);
    }
    ctx.restore();
  }

  function draw(ctx, cam, camY = 0) {
    for (const fx of active) {
      if (fx.delay > 0) continue;
      const n = fx.def.frames;
      const idx = fx.def.loop ? Math.floor(fx.t * fx.def.fps) % n : Math.min(Math.floor(fx.t * fx.def.fps), n - 1);
      drawFrame(ctx, fx.def, images.get(fx.id)[idx], Math.round(fx.x / PX) - cam, Math.round(fx.y / PX) - camY, fx.mirror, fx.scale);
    }
  }

  function blit(ctx, id, bx, by, opts = {}) {
    const def = DEFS[id];
    if (!def) return;
    const n = def.frames;
    const t = opts.t || 0;
    const idx = def.loop ? Math.floor(t * def.fps) % n : Math.min(Math.floor(t * def.fps) + (opts.frame || 0), n - 1);
    drawFrame(ctx, def, images.get(id)[idx], bx, by, !!opts.mirror, opts.scale || 1, opts.alpha === undefined ? 1 : opts.alpha);
  }

  window.PixelVfx = {
    spawn, update, draw, blit,
    get ready() { return loaded; },
    get pendingCount() { return active.length; }
  };
})();
