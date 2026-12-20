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
  // ONLY THE KEYBOARD FOCUSES A BUTTON HERE (owner-approved fix, 2026-12-20, found live: after – or ✕ and the logo, Coder's window
  // came back with a white ring on –). Showing a window gives its first view the "initial focus", which landed on – as if Tab
  // had been pressed, and the ring showed once the bar had the keyboard. So the buttons are out of the Tab order (tabindex -1,
  // coder-bar.html) until a Tab is pressed here, or in the page just before (the app tells); a focus no Tab gave is let go at
  // once, and the page gets the keyboard back.
  const KB = "data-kb";
  const btns = () => Array.from(document.querySelectorAll("[data-act]"));
  const kbOn = () => document.documentElement.hasAttribute(KB);
  const kb = (on) => {
    if (on) document.documentElement.setAttribute(KB, ""); else document.documentElement.removeAttribute(KB);
    for (const b of btns()) b.tabIndex = on ? 0 : -1;
  };
  const tabbed = () => { try { return !!(bar && bar.tabbed && bar.tabbed()); } catch { return false; } };
  const away = () => { unfocus(); if (bar && bar.away) bar.away(); };
  kb(false);
  window.addEventListener("focus", () => {
    if (kbOn()) return;
    if (tabbed()) { kb(true); const b = btns()[0]; if (b) b.focus(); return; }
    away();
  });
  window.addEventListener("blur", () => { kb(false); unfocus(); });
  document.addEventListener("pointerdown", () => kb(false), true);
  // (Tab with nothing focused here starts at – (Shift+Tab at ✕), whatever was clicked last.)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    kb(true);
    const a = document.activeElement;
    if (!a || a === document.body || !a.closest("[data-act]")) { const l = btns(); const b = e.shiftKey ? l[l.length - 1] : l[0]; if (b) { e.preventDefault(); b.focus(); } }
  }, true);
  document.addEventListener("focusin", (e) => { const t = e.target; if (t && t !== document.body && !kbOn()) away(); });
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-act]") : null;
    if (b && bar) bar.act(b.getAttribute("data-act"));
  });
  // (A double click on the bar maximizes or restores, as a window's own bar does.)
  document.addEventListener("dblclick", (e) => { if (bar && !(e.target && e.target.closest && e.target.closest("[data-act]"))) bar.act("max"); });
  const paint = (s) => { const m = document.getElementById("max"); if (!m) return; const on = !!(s && s.maximized); m.innerHTML = on ? RESTORE : MAX; m.title = on ? "Restore" : "Maximize"; m.setAttribute("aria-label", m.title); };
  if (bar) bar.onState(paint);
})();
