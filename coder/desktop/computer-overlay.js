// COMPUTER CONTROL'S OVERLAY (owner, 2026-12-17; computer-overlay.html): the border, the tag and what it says, the countdown
// before a step that sends or deletes, and Coder's marks on the screen. Told by the app (window.gfComputer, the preload); the
// tag's Stop and Resume go back to it. The window lets clicks through except while the pointer is on the tag.
"use strict";
(function () {
  const A = window.gfComputer;
  const S = { label: "", waiting: [], paused: false, count: null };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function paint() {
    document.body.classList.toggle("paused", S.paused && !S.count);
    const name = "<b>" + esc(S.label || "Coder") + "</b>";
    $("txt").innerHTML = S.count ? name + " · " + esc(S.count.what) + " in " + S.count.left + " · <span class=\"muted\">Stop to cancel</span>"
      : S.paused ? name + " · paused: you have the mouse"
      : name + " · using your computer · <span class=\"muted\">Esc to stop</span>";
    $("resume").hidden = !(S.paused && !S.count);
    const w = S.waiting || [];
    document.body.classList.toggle("has-wait", w.length > 0);
    $("wait").textContent = w.length ? "Waiting: " + w.slice(0, 3).join(", ") + (w.length > 3 ? " and " + (w.length - 3) + " more" : "") : "";
  }
  function hover(on) { if (A) A.interactive(!!on); }
  $("tag").addEventListener("mouseenter", () => hover(true));
  $("tag").addEventListener("mouseleave", () => hover(false));
  // (On the button's mouseup as well as its click, 2026-12-18: on GitHub's real Windows the tag's Resume got the mouseup of a real
  // click but never its mousedown, so no click came and Resume did nothing. Each press acts once.)
  const press = (id, fn) => { let at = 0; const go = (e) => { if (e.button !== 0) return; const t = Date.now(); if (t - at < 600) return; at = t; fn(); }; $(id).addEventListener("mouseup", go); $(id).addEventListener("click", go); };
  press("stop", () => { if (S.count) { endCount(false); return; } if (A) A.stop(); });
  press("resume", () => { if (A) A.resume(); });
  function endCount(go) { const c = S.count; if (!c) return; clearInterval(c.timer); S.count = null; if (A) A.countdownDone(c.id, go); paint(); }
  if (!A) return;
  A.on("show", (v) => { document.body.classList.add("on"); S.label = v.label || ""; S.waiting = Array.isArray(v.waiting) ? v.waiting : []; S.paused = !!v.paused; paint(); });
  A.on("hide", () => { document.body.classList.remove("on"); endCount(false); hover(false); });
  A.on("countdown", (v) => {
    endCount(false);
    const c = { id: v.id, what: v.what || "Sending", left: Math.max(1, Math.round((v.ms || 3000) / 1000)) };
    c.timer = setInterval(() => { c.left -= 1; if (c.left <= 0) endCount(true); else paint(); }, 1000);
    S.count = c; paint();
  });
  A.on("cancel", () => endCount(false));
  A.on("draw", (v) => {
    const m = document.createElement("div");
    m.className = "mark " + (v.shape === "arrow" ? "arrow" : "circle");
    m.style.left = Number(v.x) + "px"; m.style.top = Number(v.y) + "px";
    let l = null;
    if (v.label) { l = document.createElement("span"); l.className = "lbl"; l.textContent = String(v.label).slice(0, 80); m.appendChild(l); }
    document.body.appendChild(m);
    // (The label kept on the screen, 2026-12-18: near an edge it ran off it and was cut, on GitHub's real Mac and Windows.)
    if (l) { const r = l.getBoundingClientRect(), pad = 6; const dx = r.left < pad ? pad - r.left : r.right > innerWidth - pad ? innerWidth - pad - r.right : 0; if (dx) l.style.marginLeft = Math.round(dx) + "px"; }
    setTimeout(() => m.remove(), 4200);
  });
  paint();
})();
