/* hunter-style.js — 猎人公会画风开关（默认开，只改表现） */
(function () {
  "use strict";
  const KEY = "my-dungeon-hunter-style";
  const body = document.body;
  if (!body) return;

  let on = true;
  try { on = localStorage.getItem(KEY) !== "0"; } catch (e) {}

  function apply(v) {
    on = !!v;
    body.classList.toggle("hunter-visual", on);
    try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) {}
    try { window.HunterGrade?.setEnabled(on); } catch (e) {}
    const btn = document.getElementById("hunterBtn");
    if (btn) {
      btn.textContent = on ? "猎风：开" : "猎风：关";
      btn.setAttribute("aria-pressed", String(on));
      btn.title = on ? "当前为猎人公会画风，点击关闭" : "点击开启猎人公会画风：大地色、雾、火星与皮革 UI";
    }
  }

  function mount() {
    if (document.getElementById("hunterBtn")) return;
    const host = document.querySelector(".header-actions");
    if (!host) return;
    const btn = document.createElement("button");
    btn.id = "hunterBtn";
    btn.type = "button";
    btn.className = "utility-button";
    const anchor = document.getElementById("styleBtn");
    if (anchor) host.insertBefore(btn, anchor);
    else host.appendChild(btn);
    btn.addEventListener("click", () => apply(!on));
    apply(on);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  apply(on);
})();
