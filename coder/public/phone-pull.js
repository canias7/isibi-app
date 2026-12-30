// PULL DOWN TO READ A LIST AGAIN (2026-12-30): the phone apps and the website at a phone's width; nothing here runs on a computer.
// Where: Coder's chats, the Mates, a team's messages (#), Schedule and Pages. At the very top a finger that goes down brings the list with it and a
// small round spinner over it; far enough gives a light tick, and letting go asks the server again. The page itself is never loaded again: what is
// typed, open or scrolled stays. It ends when the answer is there; a list that did not come says so in one line.
// Each place reads itself: CoderView, GloopyView and gfMessages have `reread()`, a page's own box `gfAgain()`. They answer true (it came), false (it
// did not: said here) or null (it did not, and the list says so itself).
// Only transform and opacity move, once a frame. The browser's own pull to refresh is stopped only by a pull that is ours (its moves are taken),
// so everywhere else it is as it was. Not ours: a pull from the left edge, two fingers, a list that is not at its top, a box that scrolls inside it,
// a row held for its menu, and anything over the list (a sheet, a menu: the finger is on that then).
(function () {
  'use strict';
  const W = window, D = document, R = D.documentElement, U = W.gfPhoneUI; if (!U) return;
  const $ = (id) => D.getElementById(id), EASE = 'cubic-bezier(.32,.72,0,1)', calm = matchMedia('(prefers-reduced-motion: reduce)');
  // (`FAR`: how far the list has come when letting go reads it again; `REST`: where it waits; an answer sooner than `LEAST` ms still shows the spinner that long.)
  const FAR = 58, REST = 54, LEAST = 450, MOST = 20000, EDGE = 24;
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), at = (d) => (d ? 'translate3d(0,' + d.toFixed(1) + 'px,0)' : '');
  /** How far the list comes for a finger that went `y` down: less and less. */
  const comes = (y) => (y > 0 ? 130 * (1 - Math.exp(-y / 200)) : 0);

  // ── WHERE ──
  const kind = () => (R.classList.contains('gf-msg') ? 'gfMessages' : D.body.classList.contains('gls-side') ? 'GloopyView' : 'CoderView');
  /** What a pull that starts on `el` reads again: { in, scroll, move, top, ask, still }, or null. */
  function place(el) {
    const C = W.CoderPage && W.CoderPage.cur, page = el.closest('.cd-page');
    if (page) return C && C.page === page && C.wrap.gfAgain ? { in: page, scroll: page, move: C.wrap, top: () => page.querySelector('.cd-page-bar').getBoundingClientRect().bottom, ask: C.wrap.gfAgain, still: () => W.CoderPage.cur === C } : null;
    const col = el.closest('#gfSideWrap .gf-col'), k = kind(), V = W[k]; if (!col || !U.listOpen() || U.none() || !V || !V.reread) return null;
    const scroll = k === 'gfMessages' ? col.querySelector('.ms-list') : k === 'GloopyView' ? $('gfRecents') : col;
    return scroll && { in: $('gfSideWrap'), scroll, move: col, top: () => col.getBoundingClientRect().top, ask: () => V.reread(), still: () => U.listOpen() && kind() === k };
  }
  const rolls = (n, way) => (way === 'x' ? n.scrollWidth > n.clientWidth + 1 : n.scrollHeight > n.clientHeight + 1) && /auto|scroll/.test(getComputedStyle(n)[way === 'x' ? 'overflowX' : 'overflowY']);
  /** The boxes from `el` up to the list's own: one that scrolls up and down has the finger for itself. */
  function free(p, el) {
    if (p.scroll.scrollTop > 0) return null; let side = false;
    for (let n = el; n && n !== p.scroll && n !== D.body; n = n.parentElement) { if (rolls(n, 'y')) return null; side = side || rolls(n, 'x'); }
    return { side };
  }

  // ── WHAT SHOWS ── one ring in a box over the gap, which the list's own top cuts off.
  let box = null, tell = null;
  function ring(p) {
    if (box) box.remove(); box = D.createElement('div'); box.className = 'php'; box.setAttribute('aria-hidden', 'true'); box.style.top = Math.round(p.top()) + 'px';
    box.innerHTML = '<span><svg viewBox="0 0 28 28" width="28" height="28" fill="none" stroke-width="2.8" stroke-linecap="round"><circle cx="14" cy="14" r="11"/><path d="M14 3a11 11 0 0 1 11 11"/></svg></span>'; D.body.append(box);
  }
  const say = (t) => { if (!tell) { tell = D.createElement('p'); tell.className = 'php-say'; tell.setAttribute('role', 'status'); D.body.append(tell); } tell.textContent = t; };
  function put(p, d) {
    p.move.style.transform = at(d); const k = Math.min(1, d / FAR), s = box.firstChild;
    s.style.transform = 'translate3d(0,' + ((d - 28) / 2).toFixed(1) + 'px,0) scale(' + (0.5 + k / 2).toFixed(3) + ')'; s.style.opacity = k.toFixed(3); if (!calm.matches) s.firstChild.style.transform = 'rotate(' + Math.round(d * 3.2) + 'deg)';
  }
  /** The list and its ring go from `a` to `b`. */
  function glide(p, a, b, then) {
    const s = box.firstChild, was = [s.style.transform, s.style.opacity]; put(p, b); if (calm.matches) return then && then();
    const o = { duration: 280, easing: EASE }; s.animate([{ transform: was[0], opacity: was[1] }, { transform: s.style.transform, opacity: s.style.opacity }], o);
    p.move.animate([{ transform: at(a) || 'none' }, { transform: at(b) || 'none' }], o).onfinish = then || null;
  }
  /** Nothing of a pull is left. */
  function clear(p) { p.move.style.transform = ''; p.move.style.willChange = ''; if (box) box.remove(); box = null; }

  // ── THE FINGER ──
  let T = null, busy = null;
  function off() { const t = T; T = null; if (!t) return; cancelAnimationFrame(t.raf); ['touchmove', 'touchend', 'touchcancel'].forEach((k) => t.el.removeEventListener(k, k === 'touchmove' ? move : lift)); }
  function start(e) {
    if (T) { const t = T; off(); if (t.on) clear(t.p); } if (busy || !U.on() || e.touches.length !== 1) return;
    const f = e.touches[0], el = e.target; if (f.clientX < EDGE || !el.closest || el.closest('textarea, select, input:focus, [contenteditable="true"]')) return;
    const p = place(el), w = p && free(p, el); if (!w) return;
    T = { p, el, x: f.clientX, y: f.clientY, side: w.side, on: false, dy: 0, raf: 0, far: false };
    // (On what was touched itself too: a list drawn again meanwhile takes that away, and its moves and its end would never come.)
    el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', lift, { passive: false }); el.addEventListener('touchcancel', lift, { passive: false });
  }
  function move(e) {
    if (!T || T.e === e) return; T.e = e; const f = e.touches[0], dy = f.clientY - T.y, dx = Math.abs(f.clientX - T.x);
    if (e.touches.length !== 1) { const t = T; off(); if (t.on) glide(t.p, comes(t.dy), 0, () => clear(t.p)); return; }
    if (!T.on) {
      // (Its first small moves are taken as well, or the browser has begun to scroll and the rest can't be; not where something scrolls sideways.)
      const ours = dy > 0 && dy >= dx; if (dy < 0 || (!ours && dx > 6) || !e.cancelable) return off();
      if (ours || !T.side) e.preventDefault(); if (!ours || dy < 8) return;
      // (A row held till its menu came, or anything else that came over the list meanwhile: the finger is no pull any more.)
      const top = D.elementFromPoint(f.clientX, f.clientY); if (!T.p.still() || !top || !T.p.in.contains(top)) return off();
      T.on = true; T.y += 6; T.p.move.style.willChange = 'transform'; ring(T.p);
    } else if (e.cancelable) e.preventDefault();
    T.dy = f.clientY - T.y; if (!T.raf) T.raf = requestAnimationFrame(frame);
  }
  function frame() { if (!T) return; T.raf = 0; const d = comes(T.dy); put(T.p, d); if (d >= FAR && !T.far) { T.far = true; if (W.gfHaptic) W.gfHaptic('light'); } }
  function lift(e) {
    if (!T || T.e === e) return; const t = T, d = comes(t.dy); off(); if (!t.on) return; if (e.cancelable) e.preventDefault(); // (never a press on the row under it)
    if (e.type === 'touchend' && !e.touches.length && d >= FAR && t.p.still()) return void read(t.p, d); glide(t.p, d, 0, () => { if (!busy && !(T && T.on)) clear(t.p); });
  }

  // ── READ AGAIN ──
  async function read(p, d) {
    const my = busy = { p }, from = performance.now(); let ok = false;
    box.classList.add('is-on'); glide(p, d, REST); say('Loading'); line('');
    try { ok = await Promise.race([Promise.resolve().then(p.ask), wait(MOST).then(() => false)]); } catch (e) { ok = false; }
    await wait(Math.max(0, LEAST - (performance.now() - from))); if (busy !== my) return; // (gone somewhere else meanwhile)
    busy = null; if (!p.still()) return clear(p); glide(p, REST, 0, () => { if (!busy && !(T && T.on)) clear(p); });
    say(ok ? 'Up to date' : ''); if (ok === false) line('Couldn’t reload. Check your connection and try again.');
  }
  let mine = null, lineT = 0;
  /** The one line at the bottom (as the apps' own, phone-app.js); '' takes ours away. */
  function line(text) { clearTimeout(lineT); if (mine) mine.remove(); mine = null; if (!text) return; const was = D.querySelector('.gf-ph-toast'); if (was) was.remove(); mine = D.createElement('div'); mine.className = 'gf-ph-toast'; mine.setAttribute('role', 'status'); D.body.append(mine); mine.textContent = text; lineT = setTimeout(line, 4500, ''); }
  // (Another place opened while it reads: what was moved is back at once, and the answer still lands in its list.)
  const left = () => { if (busy && !busy.p.still()) { const p = busy.p; busy = null; say(''); clear(p); } if (T && T.on && !T.p.still()) { const p = T.p; off(); clear(p); } };
  ['gf:list', 'gf:page', 'gf:agent', 'gf:route', 'gf:ph'].forEach((k) => W.addEventListener(k, () => { left(); setTimeout(left, 0); }));

  // (Where a finger can go down: the moves are listened to there from the start, so that they can be taken; no other box of the page waits for this file.)
  const known = new WeakSet();
  function watch(el) { if (!el || known.has(el)) return; known.add(el); el.classList.add('php-in'); el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false }); }
  watch(D.querySelector('#gfSideWrap .gf-col')); W.addEventListener('gf:page', () => { const C = W.CoderPage && W.CoderPage.cur; if (C && C.wrap.gfAgain) watch(C.page); });
})();
