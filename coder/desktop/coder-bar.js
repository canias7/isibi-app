// CODER'S BAR (owner, 2026-12-19; coder-bar.html): – hides Coder (it keeps working), □ maximizes or restores, ✕ closes Coder.
(function () {
  "use strict";
  const bar = window.coderBar || null;
  const MAX = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="1.5" y="1.5" width="9" height="9"/></svg>';
  const RESTORE = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="1.5" y="3.5" width="7" height="7"/><path d="M3.5 3.5V1.5h7v7h-2"/></svg>';
  // (A press on a button doesn't move the focus to it: no ring left on – after a click. 2026-12-20.)
  document.addEventListener("mousedown", (e) => { if (e.target && e.target.closest && e.target.closest("[data-act]")) e.preventDefault(); });
  // (Nothing is focused when the bar opens.)
  const unfocus = () => { const a = document.activeElement; if (a && a !== document.body && typeof a.blur === "function") a.blur(); };
  unfocus();
  window.addEventListener("focus", () => { if (!document.documentElement.hasAttribute("data-kb")) unfocus(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Tab") document.documentElement.setAttribute("data-kb", ""); });
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-act]") : null;
    if (b && bar) bar.act(b.getAttribute("data-act"));
  });
  // (A double click on the bar maximizes or restores, as a window's own bar does.)
  document.addEventListener("dblclick", (e) => { if (bar && !(e.target && e.target.closest && e.target.closest("[data-act]"))) bar.act("max"); });
  const paint = (s) => { const m = document.getElementById("max"); if (!m) return; const on = !!(s && s.maximized); m.innerHTML = on ? RESTORE : MAX; m.title = on ? "Restore" : "Maximize"; m.setAttribute("aria-label", m.title); };
  if (bar) bar.onState(paint);
})();
