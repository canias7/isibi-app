// THE PAGE MOVES LIKE AN APP ON A PHONE (2026-12-29): the phone apps and the website at a phone's width; nothing here runs on a computer.
// What the screens are and when they change stays with phone-view.js, app.js and coder.js. This file looks at what shows before and after a
// change, in the same frame, and moves the one over the other:
//   another tab      the highlight glides to it, the new screen fades in over the old one
//   deeper, back     the new screen slides in from the right over the old one, which moves back a little; Back turns it round
//   a pull from the left edge (the iPhone's app) follows the finger, and can be let go halfway
//   pressed          what is under the finger shrinks a touch at once and eases back
//   a new message    rises once; a list's row that comes or goes lets the others glide
//   sheets, menus    leave the way they came (their coming is phone-motion.css), and a sheet is pulled down to close
//   haptics          window.gfHaptic('light' | 'success' | 'warning')
// Only transform and opacity move. An animation keeps nothing (no fill): ended or cut short, the page is what its own classes say, so two
// screens never stay. A screen that is gone already (a page is taken out as it closes) is shown by a picture of itself, a copy nobody can press
// or hear. With `prefers-reduced-motion` nothing moves; the haptics stay.
(function () {
  'use strict';
  const W = window, D = document, R = D.documentElement, U = W.gfPhoneUI; if (!U) return;
  const $ = (id) => D.getElementById(id), css = CSS.escape;

  // ── HAPTICS ── the app's own when the app that is installed has it (from the build with @capacitor/haptics on; an older one stays silent);
  // on the website the browser's, where there is one (an iPhone's has none).
  const inApp = /GoFartherApp\//.test(navigator.userAgent);
  let ticked = -1e9; // (an answered card: its tick is felt, and not the message its answer becomes)
  function haptic(kind) {
    if (kind !== 'light') ticked = performance.now();
    try {
      if (inApp) {
        const C = W.Capacitor || {}, H = C.Plugins && C.Plugins.Haptics; if (!H || (C.isPluginAvailable && !C.isPluginAvailable('Haptics'))) return;
        const p = kind === 'light' ? H.impact && H.impact({ style: 'LIGHT' }) : H.notification && H.notification({ type: kind === 'success' ? 'SUCCESS' : 'WARNING' });
        if (p && p.catch) p.catch(() => {});
      } else if (U.on() && navigator.vibrate) navigator.vibrate(kind === 'light' ? 8 : kind === 'success' ? [10, 60, 14] : [18, 70, 18]);
    } catch (e) { /* none */ }
  }
  W.gfHaptic = haptic;

  const calm = W.matchMedia('(prefers-reduced-motion: reduce)'), CAN = !!R.animate;
  const on = () => CAN && U.on() && !calm.matches;
  const EASE = 'cubic-bezier(.32,.72,0,1)', SLIDE = 340, FADE = 200, BACK = 24; // (BACK: how far, in hundredths, the screen underneath moves)
  let touched = -1e9; const fresh = (ms) => performance.now() - touched < ms; // (the last thing a person did: a screen that changes by itself doesn't move)

  // ── COPIES ── of what is gone from the page or about to be. Scrolled boxes are known from their own scroll events, so none is measured.
  const scrolled = new Map();
  D.addEventListener('scroll', (e) => { const t = e.target; if (t.nodeType === 1 && on()) { if (t.scrollTop > 0) scrolled.set(t, t.scrollTop); else scrolled.delete(t); } }, { capture: true, passive: true });
  const pathTo = (root, n) => { const p = []; for (; n && n !== root; n = n.parentNode) p.unshift([...n.parentNode.childNodes].indexOf(n)); return n ? p : null; };
  const follow = (root, p) => p.reduce((n, i) => n && n.childNodes[i], root);
  // (THEIR OWN SMALL PAGE: a closed shadow tree with the page's own style sheets and, for each picture, an <html> and a <body> with the classes of
  // the moment, so a picture looks the same and nothing on the page finds it: no second #cdMenu, no second dialog. The dark sheet is on in it when it is on in the page.)
  let room = null, looks = ['', ''];
  function theatre() {
    if (room) { for (const [l, c] of room.links) if (c.media !== l.media) c.media = l.media; return room.left ? null : room; } const h = D.createElement('div'), root = h.attachShadow({ mode: 'closed' }); h.className = 'phm-stage'; h.inert = true; h.setAttribute('aria-hidden', 'true'); room = { root, left: 1, links: [] }; const r = room, one = () => { r.left--; };
    for (const l of D.querySelectorAll('link[rel="stylesheet"], head style')) { if (l.href && new URL(l.href).origin !== location.origin) continue; const c = l.cloneNode(true); c.removeAttribute('id'); if (l.href) { r.left++; c.onload = c.onerror = one; room.links.push([l, c]); } root.append(c); }
    one(); D.body.append(h); return null;
  }
  /** A picture's own page: { el, in } (`in`: where it goes). `shell`: inside the app's shell; `now`: with the classes of now, not of the screen before. */
  function scene(shell, now) {
    const t = theatre(); if (!t) return null; const h = D.createElement('html'), b = D.createElement('body'), s = shell && $('gfShell'); [h.className, b.className] = now ? [R.className, D.body.className] : looks; h.classList.add('phm-room'); if (R.dataset.theme) h.dataset.theme = R.dataset.theme; h.append(b);
    if (!s) return { el: h, in: b }; const c = s.cloneNode(false); c.classList.remove('phm-run'); b.append(c); return { el: h, in: c };
  }
  const still = (g) => { g.querySelectorAll('iframe, video, audio').forEach((e) => { e.removeAttribute('src'); e.removeAttribute('srcdoc'); }); return g; };
  /** `n` copied, with the places its boxes were scrolled to: { el, put() } (`put` once it is on the page). */
  function copy(n) {
    const el = n.cloneNode(true), at = [];
    for (const [s, top] of scrolled) { if (n.contains(s)) { const p = pathTo(n, s); if (p) at.push([follow(el, p), top]); } else if (!s.isConnected) scrolled.delete(s); }
    return { el, put: () => at.forEach(([e, top]) => { if (e) e.scrollTop = top; }) };
  }
  /** A page's picture, in its app. `now`: it is there still. */
  function pageCopy(c, now) {
    const at = scene(true, now); if (!at) return null; const g = c.where.cloneNode(false), n = copy(c.page); g.hidden = false; g.removeAttribute('style'); g.classList.remove('phm-keep'); g.classList.add('phm-ghost');
    // (What closes a page may take its inside out first: it is put back into the picture.)
    const to = c.body === c.page ? n.el : follow(n.el, pathTo(c.page, c.body) || []), more = [];
    if (to) for (const w of [c.wrap, ...(c.extra || []).map((x) => x.wrap)]) if (w && !c.page.contains(w)) { const x = copy(w); to.append(x.el); more.push(x); }
    n.el.style.zIndex = 'auto'; g.append(still(n.el)); at.in.append(g); return { root: at.el, el: g, put: () => { n.put(); more.forEach((x) => x.put()); } };
  }
  /** The list as it shows, before another place's is drawn into the same one: only the rows in sight. */
  function listCopy() {
    const L = $('gfSideWrap'), g = D.createElement('div'), H = innerHeight, at = L && scene(true, true); if (!at) return null; g.className = 'phm-ghost phm-list';
    const one = (e) => {
      const r = e.getBoundingClientRect(); if (!r.height || !r.width || r.bottom < 0 || r.top > H) return r.top <= H;
      if (e.children.length > 12 && r.height > H) { for (const k of e.children) if (!one(k)) break; return true; }
      const c = copy(e).el, cs = getComputedStyle(e); if (cs.visibility === 'hidden') return true;
      c.style.cssText += ';position:absolute;box-sizing:border-box;margin:0;transform:none;display:' + cs.display + ' !important;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px'; g.append(c); return true;
    };
    const top = L.querySelector('.gf-sidetop'), col = $('gfRecents') && $('gfRecents').parentNode; if (top) one(top); if (col) for (const k of col.children) if (k.id === 'gfRecents') { for (const x of k.children) if (!one(x)) break; } else one(k);
    at.in.append(g); return { root: at.el, el: g, put: () => {} };
  }

  // ── WHAT SHOWS ── { tab, kind: list | chat | page | you, depth, el, app, c }
  const ORDER = { gloopy: 0, messages: 1, coder: 2, you: 3 }, TOP = /^(general|help|billing|plan|set-team|profile|report)$/, steps = new WeakMap();
  function snap() {
    const s = $('gfShell'); if (!s || s.hidden || !U.on()) return null;
    const b = D.body.classList, msg = R.classList.contains('gf-msg'), c = W.CoderPage && W.CoderPage.cur, open = !!(c && c.page && c.page.isConnected);
    const G = $('gfGloopyApp'), app = open ? c.where : msg ? $('gfMessages') : G && !G.hidden ? G : $('gfApp'); if (!app) return null;
    const tab = b.contains('ph-mine') || b.contains('ph-you') ? 'you' : msg ? 'messages' : app === G ? 'gloopy' : 'coder', at = (kind, depth, el, key) => ({ tab, kind, depth, el, app, key, c: open ? c : null });
    if (open) return at('page', c.set ? (c.hash === 'set' ? 2 : TOP.test(c.hash) ? 3 : 4) : 2 + (steps.get(c.page) || 0) / 10, c.page, c.hash);
    if (b.contains('ph-you')) return at('you', 0, $('phYou'), '');
    if (U.listOpen()) return at('list', 0, $('gfSideWrap'), '');
    return at('chat', U.none() ? 0 : 1, app, '');
  }
  const inside = (app) => [...app.children].filter((e) => !e.classList.contains('cd-page') && e.tagName !== 'STYLE');

  // ── ONE CHANGE AT A TIME ── `run` is what moves now; the next change, a press or the end leaves the page as it is without it.
  let cur = null, raf = 0, silent = false, run = null, ghost = null, under = [], gone = [];
  function end() {
    const r = run; run = null; if (!r) return; clearTimeout(r.t); r.anims.forEach((a) => { a.onfinish = null; a.cancel(); }); r.kept.forEach((e) => e.classList.remove('phm-keep')); r.ghosts.forEach((g) => g.remove());
    const s = $('gfShell'); if (s) s.classList.remove('phm-run'); if (r.done) r.done();
  }
  function begin() { end(); const s = $('gfShell'); s.classList.add('phm-run'); run = { anims: [], kept: [], ghosts: [], t: 0, done: null }; run.t = setTimeout(end, 900); return run; }
  const move = (els, frames, o) => [].concat(els).forEach((e) => { if (e) run.anims.push(e.animate(frames, { easing: EASE, ...o })); });
  const keep = (e) => { e.classList.add('phm-keep'); run.kept.push(e); return e; };
  const add = (g) => { theatre().root.append(g.root); g.put(); run.ghosts.push(g.root); return g.el; };
  let dimmer = null; const dim = () => { if (!dimmer) { dimmer = D.createElement('div'); dimmer.className = 'phm-dim'; dimmer.setAttribute('aria-hidden', 'true'); } if (!dimmer.isConnected) $('gfShell').append(dimmer); return dimmer; };
  /** The two screens beside each other: `top` over `low`, from one place to another (0: there; 1: out at the right). */
  function slide(top, low, a, b, o) {
    const x = (p) => 'translate3d(' + p * 100 + '%,0,0)', y = (p) => 'translate3d(' + (p - 1) * BACK + '%,0,0)';
    move(top, [{ transform: x(a), zIndex: 58 }, { transform: x(b), zIndex: 58 }], o); move(low, [{ transform: y(a), zIndex: 56 }, { transform: y(b), zIndex: 56 }], o);
    move(dim(), [{ opacity: 1 - a }, { opacity: 1 - b }], o);
  }
  /** The list is about to be left (phone-view.js): kept in sight until the next frame says what comes over it, so its rows aren't styled twice more. */
  let early = null; const leaves = () => { if (on() && !silent && fresh(4000) && !(drag && drag.held)) { early = $('gfSideWrap'); early.classList.add('phm-keep'); wake(); } };
  const wake = () => { if (!raf) raf = requestAnimationFrame(changed); };
  function changed() {
    raf = 0; const pre = early; early = null; if (pre) queueMicrotask(() => { if (!run || !run.kept.includes(pre)) pre.classList.remove('phm-keep'); }); const was = cur, now = cur = snap(), g = ghost, off = gone; ghost = null; gone = []; pill(); const before = looks; looks = [R.className, D.body.className];
    if (now && now.kind === 'list') place();
    if (!was || !now) { under = []; return end(); }
    const same = was.tab === now.tab && was.kind === now.kind && was.depth === now.depth && was.el === now.el; if (same) return;
    if (drag && drag.on && !drag.held) { drag = null; end(); } // (the page changed by itself under the finger)
    if (drag && drag.held) { drag.held = false; drag = null; silent = false; trim(now); end(); return heed(was, now); }
    if (silent || !on() || D.hidden || !fresh(4000)) { silent = false; under = []; end(); return heed(was, now); }
    const other = was.tab !== now.tab, page = was.kind === 'page' && (g || (off.includes(was.el) && (looks = before, pageCopy(was.c)))); looks = [R.className, D.body.className];
    begin();
    // (Beside a page of the same app what moves is the inside of the app, not the app that holds them both.)
    const apart = !other && was.app === now.app, old = page ? add(page) : other && was.kind === 'list' && g ? add(g) : was.kind === 'chat' && now.kind === 'page' && apart ? inside(was.app) : was.kind === 'page' ? null : keep(was.el);
    const next = now.kind === 'chat' && was.kind === 'page' && apart ? inside(now.app) : now.el;
    if (other || !old || now.depth === was.depth) {
      const s = other ? (ORDER[now.tab] > ORDER[was.tab] ? 14 : -14) : 0, t = { duration: other ? FADE : 160, easing: 'ease-out' }, list = other && was.kind === 'list' && now.kind === 'list';
      if (old) move(old, [{ zIndex: 56, opacity: 1 }, { zIndex: 56, opacity: 1 }], t); move(next, [{ opacity: 0, zIndex: 58, ...(list || !s ? {} : { transform: 'translate3d(' + s + 'px,0,0)' }) }, { opacity: 1, zIndex: 58, ...(list || !s ? {} : { transform: 'none' }) }], t);
      if (list) move($('gfRecents'), [{ transform: 'translate3d(' + s + 'px,0,0)' }, { transform: 'none' }], t);
      if (other) under = [];
    } else if (now.depth > was.depth) { slide(next, old, 1, 0, { duration: SLIDE }); if (page) under.push({ depth: was.depth, ghost: page }); } else { slide(old, next, 0, 1, { duration: SLIDE }); trim(now); }
    const mine = run; mine.anims[0].onfinish = () => { if (run === mine) end(); }; mine.done = () => heed(was, now);
  }
  const trim = (now) => { under = now.kind === 'page' ? under.filter((x) => x.depth < now.depth) : []; };
  /** A chat opened from its list: what was pressed is behind it now, so the cursor goes to the chat's first button, its way back. */
  function heed(was, now) {
    if (now !== cur || was.kind !== 'list' || now.kind !== 'chat' || !fresh(4000)) return; const a = D.activeElement; if (a && a !== D.body && !was.el.contains(a)) return;
    const b = now.app.querySelector('.mg [aria-label^="Back"], #cdMenu, .ms-tolist'); if (b && b.getClientRects().length) b.focus({ preventScroll: true });
  }
  /** mate-skills.js, before it draws: how deep in its own page it is about to be (a skill, a connector, a plugin opened in it). */
  function step(page, depth) {
    const was = steps.get(page); steps.set(page, depth); if (was === undefined || was === depth || !cur || cur.el !== page) return;
    if (on() && !silent && fresh(4000) && !raf) { end(); ghost = pageCopy(cur.c, true); } wake();
  }

  // ── EACH PLACE'S LIST KEEPS WHERE IT WAS ── they are drawn into the same boxes.
  const tops = {}; let shows = '';
  const whose = () => (R.classList.contains('gf-msg') ? 'messages' : D.body.classList.contains('gls-side') ? 'gloopy' : 'coder'), boxes = () => { const r = $('gfRecents'); return r ? [r, r.parentNode] : []; };
  function place() { const p = whose(); if (p === shows) return; const had = shows; shows = p; if (had && tops[p]) boxes().forEach((e, i) => { if (tops[p][i] && Math.abs(e.scrollTop - tops[p][i]) > 1) e.scrollTop = tops[p][i]; }); }
  D.addEventListener('click', (e) => {
    const b = U.on() && e.target.closest && e.target.closest('.gf-rail .gf-tab'); if (!b) return; if (e.isTrusted) touched = performance.now();
    if (cur && b.getAttribute('aria-current') !== 'page') { if (e.isTrusted) haptic('light'); tops[whose()] = boxes().map((x) => x.scrollTop); shows = whose(); if (on() && cur.kind === 'list' && !raf && b.id !== 'gfTabYou') { end(); ghost = listCopy(); wake(); } }
  }, true);

  // ── THE TABS' HIGHLIGHT ── one, that glides; where the tabs are is measured when their row changes size, or one of them comes or goes.
  let hi = null, spots = null, lit = null;
  function pill() {
    const r = D.querySelector('.gf-shell > .gf-rail'); R.classList.toggle('phm', on() && !!r); if (!r || !on()) { if (hi) hi.remove(); hi = lit = null; return; }
    const t = [...r.querySelectorAll('.gf-tab')].find((x) => x.getAttribute('aria-current') === 'page') || null;
    if (!hi) { hi = D.createElement('i'); hi.className = 'phm-pill'; hi.setAttribute('aria-hidden', 'true'); r.prepend(hi); new ResizeObserver(() => { spots = new Map([...r.querySelectorAll('.gf-tab')].map((x) => [x, [x.offsetLeft, x.offsetTop, x.offsetWidth, x.offsetHeight]])); lit = null; pill(); }).observe(r); r.querySelectorAll('.gf-tab').forEach(eye); tabs.observe(r, { childList: true }); }
    if (t && !(spots && spots.get(t) && spots.get(t)[2])) { spots = new Map([...r.querySelectorAll('.gf-tab')].map((x) => [x, [x.offsetLeft, x.offsetTop, x.offsetWidth, x.offsetHeight]])); lit = null; }
    if (t === lit) return; const s = t && spots.get(t); hi.classList.toggle('is-on', !!s); if (!s) { lit = null; return; }
    hi.classList.toggle('is-moved', !!lit); lit = t; hi.style.width = s[2] + 'px'; hi.style.height = s[3] + 'px'; hi.style.transform = 'translate3d(' + s[0] + 'px,' + s[1] + 'px,0)';
  }

  // ── PRESSED ── at once on the way down, eased back on the way up; a finger that starts to scroll lets go.
  const PRESS = 'button, a[href], summary, label, [role="button"], [role="tab"], [role="option"], [role^="menuitem"], [data-chat], [data-gl], .ph-row, .mks-n';
  let held = null;
  function press(e) {
    if (e.isPrimary === false || e.button > 0) return; touched = performance.now(); letGo(); if (!on()) return;
    let t = e.target; const tab = t.closest && t.closest('.gf-rail'); if (run && !tab && !(drag && drag.on)) { end(); t = D.elementFromPoint(e.clientX, e.clientY) || t; } // (what moves is there at once: the press is on what one sees next, never lost)
    const b = t.closest && t.closest(PRESS); if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true' || b.closest('[inert]') || t.closest('textarea, input:not([type="radio"], [type="checkbox"]), [contenteditable="true"]')) return;
    const n = b.classList.contains('gf-tab') ? b.querySelector(':scope > :not(.ms-dot)') || b : b, w = b.offsetWidth; if (!w || w > innerWidth + 1 || b.offsetHeight > 260) return;
    const s = n !== b ? 0.84 : Math.max(0.9, Math.min(0.985, 1 - 6 / w)), a = n.animate([{ scale: 1 }, { scale: s }], { duration: 90, easing: 'ease-out', fill: 'forwards' });
    held = { a, x: e.clientX, y: e.clientY };
  }
  function letGo() { const h = held; held = null; if (!h) return; const a = h.a, up = () => { a.onfinish = () => a.cancel(); a.updatePlaybackRate(-0.42); a.play(); }; if (a.playState === 'finished') up(); else a.onfinish = up; }
  D.addEventListener('pointerdown', press, true); ['pointerup', 'pointercancel', 'blur'].forEach((k) => W.addEventListener(k, letGo, true));
  D.addEventListener('pointermove', (e) => { if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 10) letGo(); }, { capture: true, passive: true });
  D.addEventListener('keydown', () => { touched = performance.now(); }, true);
  // (A browser's own way back that moved the page itself already, a swipe in Safari or Android's: nothing more moves.)
  const SAFARI = /iPhone|iPad|iPod/.test(navigator.userAgent) && !inApp;
  W.addEventListener('popstate', (e) => { if (e.hasUAVisualTransition || (SAFARI && !fresh(900))) { silent = true; wake(); setTimeout(() => { silent = false; }, 120); } else touched = performance.now(); }, true);

  // ── THE PULL FROM THE LEFT EDGE ── in the iPhone's app, which has none of its own; Safari's and Android's are the system's.
  let drag = null, took = false;
  const OVER = '.ph-veil, .gls-veil, .mks-veil, .plus-veil, .tm-over, .mg-veil, .mg-new, .gf-ph-ask, .mg-menu, .gls-menu, .ms-menu, .cd-sure:not(.cd-in-page), #cdPageView, #cdPhX, #cdPcMin, #cfPane, #ctPane, #cvPane, #cwPane, .cd-peek, .phv, .cd-mdd, .cd-chatmore, .mcx-menu';
  const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  function lift() {
    const now = cur = snap(), P = W.CoderPage; if (!now || !on() || now.kind === 'list' || !now.depth && now.kind === 'chat' || (P && P.unsaved && P.unsaved()) || [...D.querySelectorAll(OVER)].some(seen)) return false;
    const last = under[under.length - 1], lead = now.kind === 'page' ? (last && last.depth < now.depth ? 'copy' : now.depth !== 2 ? '' : U.leads()) : now.kind === 'you' ? '' : 'list'; if (now.kind === 'page' && !lead) return false;
    begin(); clearTimeout(run.t); if (D.activeElement && D.activeElement.matches('input, textarea')) D.activeElement.blur();
    const low = lead === 'copy' ? add(last.ghost) : lead === 'list' ? keep($('gfSideWrap')) : lead === 'you' ? keep($('phYou')) : now.kind === 'you' ? (U.listOpen() ? $('gfSideWrap') : now.app) : inside(now.app);
    drag.top = now.el; drag.low = low; drag.run = run; draw(0); return true;
  }
  function draw(p) { drag.p = p; run.anims.splice(0).forEach((a) => a.cancel()); slide(drag.top, drag.low, p, p, { duration: 1000, fill: 'both' }); run.anims.forEach((a) => a.pause()); }
  D.addEventListener('touchstart', (e) => {
    took = false; if (drag && !drag.held) { end(); drag = null; } if (!on() || drag || e.touches.length !== 1 || !(W.gfPhone && W.gfPhone.platform === 'ios')) return;
    const t = e.touches[0]; if (t.clientX >= 24) return; drag = { x: t.clientX, y: t.clientY, on: false, v: 0, at: e.timeStamp, lx: t.clientX, raf: 0 }; D.addEventListener('touchmove', pull, { passive: false });
  }, { passive: true });
  function pull(e) {
    if (!drag || drag.held) return; const t = e.touches[0], dx = t.clientX - drag.x, dy = t.clientY - drag.y;
    if (!drag.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > dx) return drop(); if (dx < 8) return; letGo(); if (!lift()) return drop(); drag.on = took = true; drag.x = t.clientX; }
    if (e.cancelable) e.preventDefault(); const ms = e.timeStamp - drag.at; if (ms > 0) drag.v = 0.6 * ((t.clientX - drag.lx) / ms) + 0.4 * drag.v; drag.lx = t.clientX; drag.at = e.timeStamp;
    drag.to = Math.max(0, Math.min(1, (t.clientX - drag.x) / innerWidth)); if (!drag.raf) drag.raf = requestAnimationFrame(() => { if (drag && drag.on && !drag.held) { drag.raf = 0; draw(drag.to); } });
  }
  function drop() { D.removeEventListener('touchmove', pull); if (drag && !drag.on) drag = null; }
  function release(e) {
    D.removeEventListener('touchmove', pull); const d = drag; if (!d || !d.on || d.held) { if (d && !d.held) drag = null; return; }
    const mine = d.run; if (run !== mine) { drag = null; return; } if (e.timeStamp - d.at > 90) d.v = 0; cancelAnimationFrame(d.raf);
    const go = e.type === 'touchend' && d.v > -0.15 && (d.p > 0.42 || d.v > 0.45), over = () => { drag = null; end(); };
    mine.anims.splice(0).forEach((a) => a.cancel()); slide(d.top, d.low, d.p, go ? 1 : 0, { duration: Math.max(120, 300 * (go ? 1 - d.p : d.p)), fill: 'both' }); d.held = true; d.owes = go;
    // (The real step back is taken once the old screen is out, with the picture kept until the page has changed; cut short by a press, it is still taken.)
    mine.anims[0].onfinish = () => { if (run !== mine) return; if (!go) return over(); d.owes = false; touched = performance.now(); W.gfPhone.back(); wake(); mine.t = setTimeout(() => { if (run === mine) over(); }, 500); };
    mine.done = () => { if (drag === d) drag = null; if (d.owes) { d.owes = false; silent = true; W.gfPhone.back(); wake(); } };
  }
  D.addEventListener('touchend', release, { passive: true }); D.addEventListener('touchcancel', release, { passive: true });

  // ── SHEETS, MENUS AND POP-UPS ── each leaves the way it came; a sheet from the bottom follows the finger down.
  const LAYER = '.ph-veil, .gf-ph-ask, .plus-veil, .gls-veil, .mks-veil, .tm-over, .mg-veil, .cd-sure, .mg-menu, .gls-menu, .ms-menu, .mg-new', SHEET = '.ph-sheet, .gf-ph-ask > :first-child, .mks-veil.is-new > .mks-box', POP = '.ph-pop, .plus-menu, .mg-menu, .gls-menu, .ms-menu, .mg-new';
  function leave(n) {
    const at = scene(false, true); if (!at) return; const c = copy(n), g = still(c.el), root = at.el; at.in.append(g); theatre().root.append(root); c.put(); g.classList.add('phm-ghost');
    const box = g.matches(POP) ? g : g.firstElementChild || g, sheet = box.matches(SHEET), pop = box.matches(POP), t = { duration: sheet ? 240 : 140, easing: sheet ? EASE : 'ease-in', fill: 'forwards' };
    const a = box.animate(sheet ? [{ transform: 'translate3d(0,100%,0)' }] : pop ? [{ scale: 0.92, opacity: 0 }] : [{ scale: 0.97, opacity: 0 }], t); if (box !== g) g.animate([{ opacity: 0 }], { duration: t.duration, easing: 'ease-out', fill: 'forwards' });
    a.onfinish = () => root.remove(); setTimeout(() => root.remove(), 600);
  }
  function layers(list) {
    const out = [], came = [];
    for (const m of list) { for (const n of m.removedNodes) if (n.nodeType === 1 && n.matches(LAYER) && !n.isConnected) out.push(n); for (const n of m.addedNodes) if (n.nodeType === 1 && n.isConnected && n.matches(LAYER)) came.push(n); }
    came.forEach((n) => { const s = n.querySelector(SHEET); if (s) pullDown(n, s); });
    if (!on() || !fresh(4000)) return;
    for (const n of out) {
      const again = came.find((x) => x.className === n.className); // (drawn again: it neither leaves nor comes)
      if (again) again.getAnimations({ subtree: true }).forEach((a) => { if (/^(ph|phm|plus|gls|mg)-/.test(a.animationName || '')) a.finish(); }); else if (!n.phmGone) leave(n);
    }
  }
  function pullDown(v, box) {
    let y = 0, at = 0, d = 0, vel = 0, ly = 0, live = false;
    const scroller = (t) => { for (let e = t; e && e !== v; e = e.parentElement) if (e.scrollTop > 0) return true; return false; };
    v.addEventListener('touchstart', (e) => { live = on() && e.touches.length === 1 && box.contains(e.target) && !scroller(e.target) && !e.target.closest('input, textarea'); y = ly = e.touches[0].clientY; at = e.timeStamp; d = vel = 0; }, { passive: true });
    v.addEventListener('touchmove', (e) => { if (!live) return; const c = e.touches[0].clientY; if (!d && c - y < 6) { if (c < y - 6) live = false; return; } if (!d) { y = c - 1; letGo(); } if (e.cancelable) e.preventDefault(); d = Math.max(1, c - y); const ms = e.timeStamp - at; if (ms > 0) vel = 0.6 * (c - ly) / ms + 0.4 * vel; ly = c; at = e.timeStamp; box.style.transition = 'none'; box.style.transform = 'translate3d(0,' + d + 'px,0)'; }, { passive: false });
    const done = (e) => {
      if (!live || !d) return; live = false; const h = box.offsetHeight || 1, go = e.type === 'touchend' && (d > Math.min(110, h * 0.4) || (vel > 0.5 && d > 14)); touched = performance.now();
      const a = box.animate([{ transform: 'translate3d(0,' + d + 'px,0)' }, { transform: go ? 'translate3d(0,100%,0)' : 'none' }], { duration: go ? Math.max(90, 220 * (1 - d / h)) : 240, easing: EASE, fill: go ? 'forwards' : 'none' }); box.style.transform = box.style.transition = '';
      if (go) { v.animate([{ opacity: 0 }], { duration: 160, fill: 'forwards' }); a.onfinish = () => { v.phmGone = true; if (v.isConnected) { v.dispatchEvent(new PointerEvent('pointerdown')); v.click(); } /* (as a tap beside it) */ if (v.isConnected) { a.cancel(); v.getAnimations().forEach((x) => x.cancel()); v.phmGone = false; } }; }
    };
    v.addEventListener('touchend', done, { passive: true }); v.addEventListener('touchcancel', done, { passive: true });
  }

  // ── NEW MESSAGES ── after a chat is drawn: the last ones, when there are one to three more than there were in the same chat and their words
  // are not already there. A chat that opens, older ones above, an answer whose words go on: nothing moves.
  const logs = new WeakMap(), SAID = '.cd-user, .cd-ai:not(.mg-dotsb), .ms-m', MINE = '.cd-user-in, .is-going, .is-pend'; // (MINE: just sent, not saved yet)
  const sign = (e) => (e.dataset.m || e.dataset.mm || '') + '|' + e.textContent.slice(0, 80);
  function said(box, key, th) {
    if (!U.on()) return; const l = th ? th.querySelectorAll(SAID) : [], n = l.length, w = logs.get(box), tail = [...l].slice(-6), now = { key, n, sig: new Set(tail.map(sign)), stop: w && w.key === key ? w.stop : undefined }; logs.set(box, now);
    if (!w) return now;
    // (The first message of a new chat: the chat gets its name with it.)
    const first = !w.n && n && n < 3 && !!tail[0].matches(MINE) && fresh(3000); if (first && w.key !== key) now.stop = undefined; if (w.key !== key && !first) return now; const k = n - w.n; if (k < 1 || k > 3 || (!w.n && !first)) return now;
    let own = false; for (const e of tail.slice(-k)) { if (w.sig.has(sign(e))) continue; own = own || e.matches('.cd-user, .is-me'); if (on()) e.animate([{ opacity: 0, transform: 'translate3d(0,14px,0)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE }); }
    if (own && fresh(3000) && performance.now() - ticked > 3000) haptic('light'); return now;
  }
  /** After a chat of Coder's or a Mate's is drawn: its messages, and Send that turned into Stop or back. */
  function drawn(root, key) {
    if (!U.on() || root.hidden) return; const w = said(root, key, root.querySelector('#cdLog .cd-thread')), stop = !!root.querySelector('#cdStop'); if (!w) return;
    if (w.stop !== undefined && w.stop !== stop && on()) root.querySelectorAll('.cd-compose .cd-send').forEach((b) => b.animate([{ scale: 0.7, opacity: 0.2 }, { scale: 1, opacity: 1 }], { duration: 200, easing: EASE })); w.stop = stop;
  }

  // ── A LIST'S ROWS ── one that comes or goes: the ones under it glide to their places.
  let rows = { p: '', ids: [] };
  const idOf = (e) => e.dataset.gl || e.dataset.chat || '';
  function listed() {
    const r = $('gfRecents'); if (!r) return; const p = whose() + (($('glsFind') && $('glsFind').querySelector('input') || {}).value || '') + (($('cdRecentsSearch') || {}).value || ''), l = [...r.querySelectorAll('[data-gl], [data-chat]')].filter((e) => idOf(e) && !e.closest('.gf-rowmenu')), ids = l.map(idOf), was = rows; rows = { p, ids };
    if (!on() || run || raf || was.p !== p || !was.ids.length || !U.listOpen() || !fresh(8000)) return; const A = new Set(was.ids), B = new Set(ids), plus = ids.filter((x) => !A.has(x)), less = was.ids.filter((x) => !B.has(x)); if (plus.length + less.length !== 1 || !l.length) return;
    const i = plus.length ? ids.indexOf(plus[0]) : was.ids.indexOf(less[0]), h = l[Math.min(i, l.length - 1)].offsetHeight, o = { duration: 260, easing: EASE };
    l.slice(i, i + 16).forEach((e, j) => { if (plus.length && !j) e.animate([{ opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1 }], o); else e.animate([{ transform: 'translate3d(0,' + (plus.length ? -h : h) + 'px,0)' }, { transform: 'none' }], o); });
  }

  // ── SWITCHES AND CARDS ── the small tick, and the chosen of Allow, Ask and Never glides.
  D.addEventListener('change', (e) => {
    const t = e.target; if (!e.isTrusted || !U.on() || !t.matches) return; if (t.matches('[type="checkbox"][role="switch"], .cd-switch')) return haptic('light'); if (!t.matches('.gfp-sw input[type="radio"]')) return; haptic('light');
  }, true);
  D.addEventListener('pointerup', (e) => {
    const l = on() && e.target.closest && e.target.closest('.gfp-sw label'), s = l && l.parentNode, was = s && s.querySelector('input:checked + span'), to = l && l.querySelector('input'); if (!was || to.checked || to.disabled || s.disabled) return;
    const a = was.getBoundingClientRect(), f = s.getBoundingClientRect(), bg = getComputedStyle(was).backgroundColor; if (!f.width) return;
    const find = () => { if (s.isConnected) return s; const n = D.elementFromPoint(f.left + f.width / 2, f.top + f.height / 2); return n && n.closest('.gfp-sw'); };
    setTimeout(() => requestAnimationFrame(() => { const n = find(), now = n && n.querySelector('input:checked + span'); if (!now || (now === was)) return; const b = now.getBoundingClientRect(), g = n.getBoundingClientRect(), i = D.createElement('i'); i.className = 'phm-thumb'; i.setAttribute('aria-hidden', 'true'); i.style.cssText = 'left:' + (b.left - g.left) + 'px;top:' + (b.top - g.top) + 'px;width:' + b.width + 'px;height:' + b.height + 'px;background:' + bg; n.prepend(i); n.classList.add('phm-turn');
      i.animate([{ transform: 'translate3d(' + (a.left - f.left - (b.left - g.left)) + 'px,0,0) scaleX(' + a.width / b.width + ')' }, { transform: 'none' }], { duration: 220, easing: EASE }).onfinish = () => { i.remove(); n.classList.remove('phm-turn'); }; setTimeout(() => { i.remove(); n.classList.remove('phm-turn'); }, 500); }), 0);
  }, true);
  const YES = '[data-perm-choice]:not([data-perm-choice="deny"], [data-perm-choice="no"], .is-no), .cd-card-yes, [data-approve]:not([data-approve="deny"]), [data-rcv-ans]:not([data-rcv-ans="deny"], [data-rcv-ans="no"]), [data-gca="yes"]', NO = '[data-perm-choice], .cd-card-no, [data-approve], [data-rcv-ans], [data-gca], [data-ask-send], .mks-b.is-bad[data-yes], .cd-sure .is-bad, .cd-sure-yes.is-bad, .cd-sure .cd-danger, .gls-dlg .is-bad, .tm-over .is-bad';
  D.addEventListener('click', (e) => {
    const b = e.isTrusted && U.on() && e.target.closest && e.target.closest('button, [role="switch"]'); if (!b || b.disabled) return;
    if (b.matches('[role="switch"]:not(input)')) haptic('light'); else if (b.matches(YES)) haptic('success'); else if (b.matches(NO)) haptic('warning');
  }, true);

  // ── WHAT IS LOOKED AT ── a few names of the page's outermost boxes, never the inside of a chat.
  const watch = new MutationObserver((l) => { for (const m of l) if (m.type === 'childList') for (const n of m.removedNodes) if (cur && n === cur.el) gone.push(n); if (l.some((m) => m.attributeName === 'hidden' && m.target.classList.contains('gf-tab'))) spots = null; wake(); });
  // (A tab that comes later or goes, Messages', moves the others while their row stays as wide as it was.)
  const eye = (x) => watch.observe(x, { attributes: true, attributeFilter: ['aria-current', 'hidden'] }), tabs = new MutationObserver((l) => { const n = l.flatMap((m) => [...m.addedNodes, ...m.removedNodes]).filter((x) => x.nodeType === 1 && x.classList.contains('gf-tab')); if (!n.length) return; n.filter((x) => x.isConnected).forEach(eye); spots = null; wake(); });
  function start() {
    const s = $('gfShell'); watch.observe(D.body, { attributes: true, attributeFilter: ['class'] }); watch.observe(R, { attributes: true, attributeFilter: ['class'] }); if (!s) return;
    watch.observe(s, { attributes: true, attributeFilter: ['hidden'] }); const app = (a) => { watch.observe(a, { attributes: true, attributeFilter: ['hidden'], childList: true }); };
    [...s.querySelectorAll('.gf-app')].forEach(app); new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.id === 'gfMessages') app(n); }))).observe(s, { childList: true });
    new MutationObserver(layers).observe(D.body, { childList: true }); if ($('gfRecents')) new MutationObserver(listed).observe($('gfRecents'), { childList: true }); wake();
  }
  W.addEventListener('gf:ph', () => { end(); under = []; wake(); }); if (calm.addEventListener) calm.addEventListener('change', () => { end(); wake(); });
  D.addEventListener('visibilitychange', () => { if (D.hidden) end(); });
  W.gfMotion = { on, step, leaves, drawn, said, haptic, took: () => took };
  // (The pictures' page is made once there is nothing else to do; its style sheets are the ones that are here already.)
  const soon = () => (W.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => { if (on()) theatre(); }, { timeout: 3000 }); if (D.readyState === 'complete') soon(); else W.addEventListener('load', soon); W.addEventListener('gf:ph', soon);
  if (D.body) start(); else D.addEventListener('DOMContentLoaded', start);
})();
