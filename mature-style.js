/* mature-style.js — 冷峻画风开关（只改表现，不改玩法） */
(function () {
  "use strict";
  const KEY = "my-dungeon-visual-style";
  const body = document.body;
  const btn = document.getElementById("styleBtn");
  if (!body) return;

  function readMode() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === "classic" || saved === "mature") return saved;
    } catch (err) {}
    return "mature";
  }

  function apply(mode) {
    const mature = mode !== "classic";
    body.classList.toggle("mature-visual", mature);
    if (btn) {
      btn.textContent = mature ? "画风：冷峻" : "画风：经典";
      btn.setAttribute("aria-pressed", String(mature));
      btn.title = mature ? "当前为冷峻画风，点击切回经典" : "当前为经典画风，点击切到冷峻";
    }
    try { localStorage.setItem(KEY, mature ? "mature" : "classic"); } catch (err) {}
    // 立绘缓存按画风分键；切换后让侧面板重绘一次
    try { window.MyDungeon?.refreshPanel?.(); } catch (err) {}
  }

  apply(readMode());
  btn?.addEventListener("click", () => {
    apply(body.classList.contains("mature-visual") ? "classic" : "mature");
  });
})();
