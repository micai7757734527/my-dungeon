/* voice.js — 《我的地下城》全对话配音播放引擎（2026-11-29 配音任务）
 *
 * 设计目标：衔接流畅、没有卡顿感。
 *   · 全局单队列串行播放：任何来源（剧情 say / 场景 scene / 小剧场 / 日志兜底）的语音
 *     都进入同一条队列，逐段无缝衔接（段间 180–320ms 自然停顿），绝不重叠、不抢话。
 *   · 场景（scene）由引擎接管为「声画同步」：显示一句 → 播完一句（+呼吸间隙）→ 下一句，
 *     替代原先固定毫秒定时器，读白与文字节奏完全对齐。
 *   · 音频缺失 / 加载失败 / 未解锁自动播放时静默降级：只影响声音，不影响文本与游戏逻辑。
 *
 * 依赖：voice-map.js（STORY_VOICE_LIST / STORY_VOICE_MAP / STORY_VOICE_DATA / STORY_VOICE_CAST）。
 * 加载顺序：story.js → chat.js → voice.js → game.js（voice.js 包装 NpcChat 供小剧场配音）。
 * 开关：页面右上「配音：开/关」按钮，偏好存 localStorage("my-dungeon-voice-v1")。
 */
(function () {
  "use strict";

  // 2026-11-29：关闭全对话配音。引擎与音频文件保留，改回 true 即可恢复。
  const VOICE_ENABLED = false;

  const PREF_KEY = "my-dungeon-voice-v1";
  const GAP_IN_LINE = 180;      // 同一句台词内多个片段（旁白→角色）之间的间隙
  const GAP_BETWEEN = 320;      // 相邻两条台词（两次 say）之间的间隙
  const GAP_SCENE_BEAT = 500;   // 场景内：一句配音结束后、下一句显示前的呼吸间隙
  const DEBOUNCE_MS = 900;      // 同一文本的重复触发防抖
  const FADE_IN = 70;           // 起播淡入（ms），消除硬切的"啪"声
  const FADE_OUT = 220;         // 收尾淡出（ms），让尾音自然收进混响

  const MAP = window.STORY_VOICE_MAP || {};
  const DATA = window.STORY_VOICE_DATA || {};
  const SPECIES = DATA.species || {};
  const VOWS = DATA.vows || {};
  const NPC_NAMES = DATA.npcNames || [];

  // ------------------------------------------------------------------
  // 状态
  // ------------------------------------------------------------------
  function loadPref() {
    try { return localStorage.getItem(PREF_KEY) !== "off"; } catch (error) { return true; }
  }
  function savePref(on) {
    try { localStorage.setItem(PREF_KEY, on ? "on" : "off"); } catch (error) { /* 忽略 */ }
  }

  const state = {
    on: loadPref(),
    unlocked: false,             // 浏览器自动播放策略：首次用户手势后解锁
    queue: [],                   // 待播任务 { ids, index, resolve }
    playing: false,
    clips: new Map(),            // stem → HTMLAudioElement 缓存
    lastTextAt: new Map(),       // 文本防抖
    button: null
  };

  // ------------------------------------------------------------------
  // 音频片段
  // ------------------------------------------------------------------
  function getClip(id) {
    if (state.clips.has(id)) return state.clips.get(id);
    const audio = new Audio("assets/voice/" + id + ".mp3");
    audio.preload = "auto";
    audio.volume = 1;
    state.clips.set(id, audio);
    return audio;
  }

  function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

  // ------------------------------------------------------------------
  // 台词解析：游戏文本 → 音频片段序列（全部未命中返回 null，安全降级）
  // ------------------------------------------------------------------
  function resolve(text) {
    if (!state.on || typeof text !== "string") return null;
    text = text.trim();
    if (!text) return null;
    // 1. 精确匹配
    if (MAP[text]) return MAP[text].slice();
    // 2. NPC 常驻交谈日志：「名字：台词（今日交谈，好感 +2）」→ 提取台词
    for (const name of NPC_NAMES) {
      const prefix = name + "：";
      if (text.startsWith(prefix)) {
        let inner = text.slice(prefix.length);
        const paren = inner.indexOf("（");
        if (paren > 0) inner = inner.slice(0, paren);
        inner = inner.trim();
        if (MAP[inner]) return MAP[inner].slice();
        break;
      }
    }
    // 3. 小剧场送礼：文本形如「道具名？台词」→ 取「？」之后
    const qm = text.indexOf("？");
    if (qm > 0) {
      const rest = text.slice(qm + 1).trim();
      if (rest && MAP[rest]) return MAP[rest].slice();
    }
    // 4. 收服趣评：「物种名」趣评正文 → 物种名 + 趣评两段衔接
    const capture = text.match(/^「(.+?)」(.+)$/);
    if (capture && SPECIES[capture[1]]) {
      const quip = capture[2].trim();
      if (MAP[quip]) return [SPECIES[capture[1]]].concat(MAP[quip]);
    }
    // 5. 婚礼誓词：「伴侣名」在你耳边小声说：「…」→ 伴侣音色誓词
    const vowAt = text.indexOf("在你耳边小声说");
    if (vowAt > 0) {
      const partner = text.slice(0, vowAt).trim();
      if (VOWS[partner]) return [VOWS[partner]];
    }
    // 6. 引语提取：取第一段「…」，精确匹配已登记台词（露娜星图等系统日志中的对话）
    const quote = text.match(/「([^「」]+)」/);
    if (quote && MAP[quote[1]]) return MAP[quote[1]].slice();
    return null;
  }

  // ------------------------------------------------------------------
  // 全局串行队列：保证多来源语音一条接一条，永不重叠
  // ------------------------------------------------------------------
  function enqueueIds(ids) {
    if (!state.on || !ids || !ids.length) return Promise.resolve();
    return new Promise(jobResolve => {
      state.queue.push({ ids: ids.slice(), index: 0, resolve: jobResolve });
      pump();
    });
  }

  function pump() {
    if (state.playing || !state.queue.length) return;
    const job = state.queue.shift();
    state.playing = true;
    playJob(job).finally(() => {
      state.playing = false;
      pump();
    });
  }

  async function playJob(job) {
    while (job.index < job.ids.length && state.on) {
      try {
        await waitUnlock();                    // 等待首次手势解锁后开播（未解锁前队首挂起）
        if (!state.on) break;
        const audio = getClip(job.ids[job.index]);
        await playAudio(audio);
        if (job.index < job.ids.length - 1) await sleep(GAP_IN_LINE);
      } catch (error) { /* 单段失败（缺文件等）→ 跳过，不阻塞后续 */ }
      job.index += 1;
      if (job.index >= job.ids.length) {
        await sleep(GAP_BETWEEN);              // 台词之间留出自然停顿，衔接顺滑
      }
    }
    try { job.resolve(); } catch (error) { /* 忽略 */ }
  }

  // 播放单段音频：ended 正常结束；error / play() 被拒 / 中途暂停 / 超时兜底均不会卡住队列
  // 起播淡入 + 收尾淡出，避免逐段硬切带来的"机械拼接"感。
  function playAudio(audio) {
    return new Promise(resolvePlay => {
      let settled = false;
      let watchdog = null;
      let cap = null;
      let fadeTimer = null;
      let fadingOut = false;

      const stopFade = () => {
        if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
      };
      const fadeTo = (target, ms) => {
        stopFade();
        const from = audio.volume;
        const began = (typeof performance !== "undefined" ? performance.now() : Date.now());
        fadeTimer = setInterval(() => {
          const now = (typeof performance !== "undefined" ? performance.now() : Date.now());
          const t = ms > 0 ? Math.min(1, (now - began) / ms) : 1;
          try { audio.volume = Math.max(0, Math.min(1, from + (target - from) * t)); } catch (error) { stopFade(); }
          if (t >= 1) stopFade();
        }, 16);
      };
      const done = () => {
        if (settled) return;
        settled = true;
        if (watchdog) clearInterval(watchdog);
        if (cap) clearTimeout(cap);
        stopFade();
        audio.removeEventListener("ended", onEnd);
        audio.removeEventListener("error", onError);
        resolvePlay();
      };
      const onEnd = () => done();
      const onError = () => done();
      const maybeFadeOut = () => {
        if (fadingOut || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
        const remain = audio.duration - audio.currentTime;
        if (remain <= FADE_OUT / 1000 + 0.05) {
          fadingOut = true;
          fadeTo(0, Math.max(40, remain * 1000));
        }
      };
      audio.addEventListener("ended", onEnd);
      audio.addEventListener("error", onError);
      watchdog = setInterval(() => {
        if (audio.ended) { done(); return; }
        if (audio.paused && audio.currentTime > 0) { done(); return; }   // 被外部暂停（如关闭配音）
        if (Number.isFinite(audio.duration) && audio.duration > 0 && audio.currentTime >= audio.duration - 0.03) { done(); return; }
        maybeFadeOut();
      }, 80);
      cap = setTimeout(done, 45000);            // 绝对兑底，避免异常文件卡住整条队列
      try {
        audio.volume = 0;
        audio.currentTime = 0;
        const promise = audio.play();
        if (promise && typeof promise.then === "function") {
          promise.then(() => fadeTo(1, FADE_IN)).catch(() => done());
        } else {
          fadeTo(1, FADE_IN);
        }
      } catch (error) { done(); }
    });
  }

  function waitUnlock() {
    return new Promise(resolveWait => {
      if (state.unlocked) { resolveWait(); return; }
      const handler = () => {
        state.unlocked = true;
        document.removeEventListener("pointerdown", handler);
        document.removeEventListener("keydown", handler);
        resolveWait();
      };
      document.addEventListener("pointerdown", handler);
      document.addEventListener("keydown", handler);
    });
  }

  // ------------------------------------------------------------------
  // 对外接口：单句（story.js say / 各类钩子）
  // ------------------------------------------------------------------
  function onSay(text) {
    if (!state.on) return;
    try {
      const key = String(text || "");
      const now = Date.now();
      const last = state.lastTextAt.get(key) || 0;
      if (now - last < DEBOUNCE_MS) return;       // 防抖：同一句短时间不重复播
      state.lastTextAt.set(key, now);
      if (state.lastTextAt.size > 300) state.lastTextAt.clear();
      const clips = resolve(key);
      if (clips && clips.length) enqueueIds(clips);
    } catch (error) { /* 配音异常不影响文本 */ }
  }

  // ------------------------------------------------------------------
  // 对外接口：场景（story.js scene）——声画同步链式播放
  // ------------------------------------------------------------------
  async function playScene(lines, gap, renderLine) {
    for (const line of Array.isArray(lines) ? lines : []) {
      const text = typeof line === "string" ? line : (line && line.text);
      const type = typeof line === "string" ? "info" : ((line && line.type) || "info");
      if (!text) continue;
      try { renderLine(text, type); } catch (error) { /* 渲染失败继续 */ }
      const clips = resolve(text);
      if (clips && clips.length) {
        await enqueueIds(clips);                  // 播完这句（队列串行，不会与别的语音抢）
        await sleep(GAP_SCENE_BEAT);
      } else {
        await sleep(Math.max(600, gap || 1800));  // 无配音：保持接近原版的阅读节奏
      }
    }
  }

  // ------------------------------------------------------------------
  // 小剧场钩子：包装 window.NpcChat（chat.js 加载后调用）
  // ------------------------------------------------------------------
  function hookChat() {
    const chat = window.NpcChat;
    if (!chat || chat.__voiced) return;
    const wrap = methodName => {
      const original = chat[methodName];
      if (typeof original !== "function") return;
      chat[methodName] = function (...args) {
        const result = original.apply(this, args);
        try {
          if (result && typeof result.t === "string") onSay(result.t);
        } catch (error) { /* 忽略 */ }
        return result;
      };
    };
    try {
      wrap("line"); wrap("gift"); wrap("propose");
      chat.__voiced = true;
    } catch (error) { /* 包装失败则小剧场无配音 */ }
  }

  // ------------------------------------------------------------------
  // 冒险日志兜底：捕获 game.js 直接写入日志的对话（NPC 交谈台词 / 星图引语等）
  // story.js 自己渲染的台词带 data-story 标记，已由 say() 钩子处理，这里跳过避免重复。
  // ------------------------------------------------------------------
  function watchLog() {
    const attach = () => {
      const log = document.getElementById("messageLog");
      if (!log) { setTimeout(attach, 500); return; }
      new MutationObserver(changes => {
        for (const change of changes) {
          for (const node of change.addedNodes || []) {
            if (node.nodeType !== 1) continue;
            if (node.dataset && node.dataset.story) continue;   // 剧情行已由 say() 处理
            const text = (node.textContent || "").trim();
            if (text) onSay(text);
          }
        }
      }).observe(log, { childList: true });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", attach);
    else attach();
  }

  // ------------------------------------------------------------------
  // 开关按钮（插入页头，独立于游戏自带的音效开关）
  // ------------------------------------------------------------------
  function refreshButton() {
    if (state.button) state.button.textContent = state.on ? "配音：开" : "配音：关";
  }
  function buildButton() {
    const bar = document.querySelector(".header-actions");
    if (!bar) { setTimeout(buildButton, 600); return; }
    const button = document.createElement("button");
    button.id = "voiceBtn";
    button.className = "utility-button";
    button.type = "button";
    button.title = "全对话配音开关（story / chat / 日志台词）";
    button.addEventListener("click", () => {
      state.on = !state.on;
      savePref(state.on);
      if (!state.on) stopAll();
      refreshButton();
    });
    state.button = button;
    refreshButton();
    bar.insertBefore(button, bar.firstChild);
  }
  function stopAll() {
    state.queue.length = 0;
    for (const audio of state.clips.values()) {
      try { audio.pause(); } catch (error) { /* 忽略 */ }
    }
  }

  // ------------------------------------------------------------------
  // 首次手势解锁自动播放 + 启动
  // ------------------------------------------------------------------
  function unlockOnce() {
    state.unlocked = true;
    document.removeEventListener("pointerdown", unlockOnce);
    document.removeEventListener("keydown", unlockOnce);
  }
  document.addEventListener("pointerdown", unlockOnce);
  document.addEventListener("keydown", unlockOnce);

  if (VOICE_ENABLED) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => { hookChat(); watchLog(); buildButton(); });
    } else {
      hookChat(); watchLog(); buildButton();
    }
  }

  // ------------------------------------------------------------------
  // 调试接口
  // ------------------------------------------------------------------
  if (VOICE_ENABLED) {
    window.StoryVoice = {
      get enabled() { return state.on; },
      get busy() { return state.playing || state.queue.length > 0; },
      resolve,                                  // resolve("文本") → 片段数组 / null
      onSay,                                    // 单句入口（story.js say 钩子）
      playScene,                                // 场景入口（story.js scene 钩子）
      toggle() {
        state.on = !state.on;
        savePref(state.on);
        if (!state.on) stopAll();
        refreshButton();
        return state.on;
      },
      totalLines() { return (window.STORY_VOICE_LIST || []).length; }
    };
  }
})();
