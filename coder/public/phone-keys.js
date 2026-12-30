// DRAGGING A CHAT DOWN PUTS THE KEYBOARD AWAY (2026-12-30): the phone apps and the website at a phone's width; nothing here runs on a computer.
// With the keyboard open (`ph-keys` on <html>, phone-view.js), a finger that drags the messages down lets go of the box: the phone puts its
// keyboard away, as it does by itself for any box that is left. What was typed stays in the box. The messages go on scrolling under the finger; no
// touch is taken from the page, so a press on a button in the chat is a press as before, and a drag up (to newer messages) leaves the keyboard.
// It needs nothing of the app: the box let go of is enough on an iPhone, on Android and in a browser.
(function () {
  'use strict';
  const D = document, R = D.documentElement, U = window.gfPhoneUI; if (!U) return;
  const LOG = '.cd-log, .ms-log', FAR = 32; // (Coder's, a Mate's and a group's messages; a team's. How far down, in points.)
  let from = null;
  const writes = (a) => !!a && !!a.matches && a.matches('textarea, input, [contenteditable="true"]');
  function move(e) {
    if (!from || e.touches.length !== 1) return stop(); const t = e.touches[0], dy = t.clientY - from[1];
    if (dy < 0) { from = [t.clientX, t.clientY]; return; } // (up first, then down: from where it turned)
    if (dy < FAR || dy < Math.abs(t.clientX - from[0]) * 1.5) return; stop();
    if (R.classList.contains('ph-keys') && writes(D.activeElement)) D.activeElement.blur();
  }
  function stop() { from = null; D.removeEventListener('touchmove', move); }
  D.addEventListener('touchstart', (e) => {
    stop(); if (!U.on() || e.touches.length !== 1 || !R.classList.contains('ph-keys')) return; const el = e.target; if (!el.closest || !el.closest(LOG) || writes(el) || !writes(D.activeElement)) return;
    from = [e.touches[0].clientX, e.touches[0].clientY]; D.addEventListener('touchmove', move, { passive: true });
  }, { passive: true });
  D.addEventListener('touchend', stop, { passive: true }); D.addEventListener('touchcancel', stop, { passive: true });
})();
