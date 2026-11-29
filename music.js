/* 我的地下城 · 网易云音乐小部件（单文件自包含，不依赖 game.js）
 *
 * 功能：顶栏「音乐」按钮开关设置卡片；粘贴网易云音乐的歌曲 / 歌单链接（或纯数字 ID），
 *       生成网易云官方外链播放器嵌入画面下方；设置保存在 localStorage，与游戏存档互不影响。
 * 独立性：按钮、卡片、样式、事件、存储全部自理；不读取也不修改 game.js 的任何内部状态，
 *         因此 game.js 后续如何重构都不影响本部件。
 * 键盘协调：卡片内的按键不会冒泡给游戏的全局快捷键（游戏也就不会拦截空格 / 方向键）；
 *           焦点进入表单时合成 keyup，让游戏立刻松开移动 / 攻击等按住的键。
 * 已知限制：外链播放器由网易云提供，受版权保护（VIP / 无版权）的曲目无法外链播放；
 *           播放 / 暂停 / 音量请直接在播放器上操作，游戏无法跨域控制。
 */
(() => {
  "use strict";

  const MUSIC_KEY = "my-dungeon-music-v1";
  // 游戏会响应的按键：焦点进入表单时逐个合成 keyup，让角色立即停下。
  const GAME_KEYS = ["a", "d", "w", " ", "arrowleft", "arrowright", "arrowup", "arrowdown", "j", "k", "e", "i"];

  const state = { open: false, type: "song", id: "", lastInput: "" };

  let dock;
  let input;
  let select;
  let statusLine;
  let typeBadge;
  let removeButton;
  let playerWrap;
  let playerSrc = "";

  // ---------- 链接解析 ----------
  // 支持：song?id= / playlist?id= / #/song?id= / outchain/player?type=&id= / song/123 / 纯数字 ID（按单曲）
  function parseMusicSource(value) {
    const text = String(value || "").trim();
    if (/^\d+$/.test(text)) return { type: "song", id: text };
    if (!/music\.163\.com/i.test(text)) return null;
    const id = text.match(/[?&#/]id=(\d+)/)?.[1] || text.match(/\/(song|playlist)\/(\d+)/)?.[2];
    if (!id) return null;
    const isPlaylist = /playlist/i.test(text) || /[?&]type=0\b/.test(text);
    return { type: isPlaylist ? "playlist" : "song", id };
  }

  // ---------- 本地存储 ----------
  function loadSettings() {
    try {
      const data = JSON.parse(localStorage.getItem(MUSIC_KEY) || "null");
      if (!data || !/^\d+$/.test(String(data.id))) return;
      state.id = String(data.id);
      state.type = data.type === "playlist" ? "playlist" : "song";
      state.lastInput = typeof data.lastInput === "string" ? data.lastInput : state.id;
    } catch (error) {
      // 设置损坏时忽略，不影响功能
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(MUSIC_KEY, JSON.stringify({ version: 1, type: state.type, id: state.id, lastInput: state.lastInput }));
    } catch (error) {
      // 浏览器禁止存储时跳过，播放器本次仍可用
    }
  }

  // ---------- 样式（自注入，不依赖 style.css） ----------
  function injectStyles() {
    if (document.getElementById("mdmusic-style")) return;
    const style = document.createElement("style");
    style.id = "mdmusic-style";
    style.textContent = [
      "#musicDock{max-width:420px;margin-top:10px;padding:10px 12px 12px;background:#1c1728;border:1px solid #44364f;box-shadow:inset 3px 0 0 #7a5fa3;color:#f3e6c7;font-family:'Microsoft YaHei','PingFang SC',sans-serif;font-size:12px}",
      "#musicDock[hidden]{display:none}",
      ".mdmusic-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;color:#9d8ba8;font:700 10px/1 'Courier New','Microsoft YaHei',monospace;letter-spacing:1px}",
      ".mdmusic-head strong{color:#cdb6f0;font-size:12px;letter-spacing:2px}",
      ".mdmusic-badge{padding:3px 6px;color:#b29aba;background:#1c1626;border:1px solid #49394f}",
      ".mdmusic-close{display:grid;place-items:center;width:22px;height:22px;margin-left:auto;padding:0;color:#9b879f;background:#211a2d;border:1px solid #4a3b56;cursor:pointer;font:18px/1 monospace}",
      ".mdmusic-close:hover{color:#f0ddbd;background:#3b2f48}",
      ".mdmusic-form{display:grid;gap:8px}",
      ".mdmusic-form input{width:100%;min-width:0;padding:9px;color:#f0d9ab;background:#1b1625;border:1px solid #6a5067;font-size:12px;font-family:inherit;box-sizing:border-box}",
      ".mdmusic-form input::placeholder{color:#6f6279}",
      ".mdmusic-form input:focus-visible,.mdmusic-form select:focus-visible{outline:2px solid #ffe293;outline-offset:2px}",
      ".mdmusic-row{display:flex;gap:6px}",
      ".mdmusic-row select{flex:0 0 100px;padding:7px;color:#f0d9ab;background:#30253a;border:1px solid #6a5067;cursor:pointer;font-size:11px;font-family:inherit}",
      ".mdmusic-apply{flex:1;padding:8px 10px;color:#ffedc7;background:#73503e;border:1px solid #b48054;box-shadow:inset 0 -3px 0 #4a3432,inset 0 1px 0 #d3a067;cursor:pointer;font-size:11px;font-family:inherit;white-space:nowrap}",
      ".mdmusic-apply:hover{background:#8c6246}",
      ".mdmusic-apply:active{padding-top:10px;padding-bottom:6px;box-shadow:inset 0 -1px 0 #4a3432}",
      ".mdmusic-remove{padding:7px 8px;color:#c9bad3;background:#40344f;border:1px solid #685575;cursor:pointer;font-size:10px;font-family:inherit}",
      ".mdmusic-remove:hover{background:#4d405e}",
      ".mdmusic-player{margin-top:10px}",
      ".mdmusic-player iframe{display:block;width:100%;height:66px;border:0;background:#12101c}",
      ".mdmusic-note{margin:10px 0 0;color:#94869d;font-size:10px;line-height:1.7}",
      ".mdmusic-note.mdmusic-error{color:#ed777c}"
    ].join("\n");
    document.head.appendChild(style);
  }

  // ---------- DOM ----------
  function ensureButton() {
    let button = document.getElementById("musicBtn");
    if (button) return button;
    button = document.createElement("button");
    button.id = "musicBtn";
    button.type = "button";
    button.textContent = "音乐";
    const actions = document.querySelector(".header-actions");
    const anchor = document.getElementById("soundBtn") || document.getElementById("helpBtn");
    if (actions) {
      if (anchor && anchor.parentElement === actions) actions.insertBefore(button, anchor.nextSibling);
      else actions.appendChild(button);
    } else {
      // 极端兜底：页面没有顶栏时，把开关放在卡片上方
      button.style.cssText = "margin:10px 0 0;padding:8px 12px;background:#251e32;color:#c9bbd1;border:1px solid #55445f;cursor:pointer";
      const host = document.querySelector(".app-shell") || document.body;
      host.insertBefore(button, host.firstChild);
    }
    return button;
  }

  function buildDOM() {
    dock = document.getElementById("musicDock");
    if (!dock) {
      dock = document.createElement("section");
      dock.id = "musicDock";
      dock.setAttribute("aria-label", "网易云音乐播放器");
      (document.querySelector(".stage-column") || document.getElementById("gameStage") || document.body).appendChild(dock);
    }
    dock.innerHTML = `
      <div class="mdmusic-head">
        <strong>♪ 网易云音乐</strong>
        <span class="mdmusic-badge"></span>
        <button type="button" class="mdmusic-close" title="收起（音乐继续）" aria-label="收起音乐卡片">−</button>
      </div>
      <div class="mdmusic-form">
        <input id="musicInput" type="text" inputmode="url" placeholder="粘贴歌曲 / 歌单链接，或纯数字 ID" autocomplete="off" spellcheck="false">
        <div class="mdmusic-row">
          <select id="musicType" aria-label="链接类型">
            <option value="auto">自动识别</option>
            <option value="song">单曲</option>
            <option value="playlist">歌单</option>
          </select>
          <button type="button" class="mdmusic-apply">应用并显示播放器</button>
        </div>
        <button type="button" class="mdmusic-remove" hidden>移除播放器（停止音乐）</button>
      </div>
      <div class="mdmusic-player" hidden></div>
      <p class="mdmusic-note"></p>`;
    input = dock.querySelector("#musicInput");
    select = dock.querySelector("#musicType");
    statusLine = dock.querySelector(".mdmusic-note");
    typeBadge = dock.querySelector(".mdmusic-badge");
    removeButton = dock.querySelector(".mdmusic-remove");
    playerWrap = dock.querySelector(".mdmusic-player");
    input.value = state.lastInput;

    // 键盘：卡片内的按键不冒泡给 game.js 的全局快捷键（游戏也就不会拦截空格 / 方向键）。
    dock.addEventListener("keydown", event => {
      event.stopPropagation();
      if (event.key === "Enter") {
        event.preventDefault();
        applyMusic();
      }
      if (event.key === "Escape") event.target.blur();
    });
    // 焦点进入表单：合成 keyup，让游戏立刻松开移动 / 攻击键。
    dock.addEventListener("focusin", () => {
      GAME_KEYS.forEach(key => window.dispatchEvent(new KeyboardEvent("keyup", { key })));
    });

    dock.querySelector(".mdmusic-close").addEventListener("click", () => {
      state.open = false;
      update();
    });
    dock.querySelector(".mdmusic-apply").addEventListener("click", applyMusic);
    removeButton.addEventListener("click", removeMusic);
    ensureButton().addEventListener("click", () => {
      state.open = !state.open;
      update();
    });
  }

  // ---------- 交互 ----------
  function applyMusic() {
    const parsed = parseMusicSource(input.value);
    if (!parsed) {
      statusLine.textContent = "没认出这个链接：请粘贴网易云音乐歌曲或歌单的页面地址，或纯数字 ID。";
      statusLine.classList.add("mdmusic-error");
      return;
    }
    statusLine.classList.remove("mdmusic-error");
    state.lastInput = input.value.trim();
    const chosen = select.value;
    state.type = chosen === "song" || chosen === "playlist" ? chosen : parsed.type;
    state.id = parsed.id;
    state.open = true;
    saveSettings();
    update();
  }

  function removeMusic() {
    if (!state.id) return;
    state.id = "";
    saveSettings();
    update();
  }

  function playerURL() {
    if (!state.id) return "";
    return `https://music.163.com/outchain/player?type=${state.type === "playlist" ? 0 : 2}&id=${state.id}&auto=0&height=66`;
  }

  // 只有播放器地址变化时才重建 iframe，其余刷新不会打断正在播的音乐。
  function update() {
    dock.hidden = !state.open;
    typeBadge.textContent = state.id ? (state.type === "playlist" ? "歌单" : "单曲") : "未接入";
    removeButton.hidden = !state.id;
    const want = playerURL();
    if (want !== playerSrc) {
      playerSrc = want;
      playerWrap.innerHTML = want ? `<iframe title="网易云音乐播放器" src="${want}"></iframe>` : "";
    }
    playerWrap.hidden = !want;
    if (state.id) {
      statusLine.classList.remove("mdmusic-error");
      statusLine.textContent = "播放 / 暂停 / 音量请直接在上方播放器里操作；收起卡片后音乐会继续。当前 ID " + state.id + "。";
    } else {
      statusLine.textContent = "尚未接入播放器。受版权保护（VIP / 无版权）的曲目网易云不允许外链播放，届时播放器会提示无法播放。";
    }
  }

  // ---------- 启动 ----------
  function init() {
    injectStyles();
    loadSettings();
    buildDOM();
    state.open = Boolean(state.id);
    update();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
