// "NO INTERNET", AT THE TOP OF A PHONE (2026-12-30): the phone apps and the website at a phone's width; nothing here shows on a computer.
// A small line under the phone's own status bar while nothing can be reached; when it can again, "Back online" for two seconds, then nothing. The
// line has room of its own: the page starts under it (`ph-net` on <html>, `--ph-net` its height), so it lies over no button.
// What the phone says of itself is not always so, both ways. So the server is asked, once and small: after the phone's own word, after a call that
// failed (`gfNet.failed`, from coder.js) and, while the line shows, every few seconds. Any answer at all means there is a connection. A phone that
// says it has one is asked twice before the line shows: one lost call is not "no internet".
// Back again, what was missed is fetched: the page's own listeners of `online` do most of it (sent again here when the phone never said it, or said it
// before anything went through), then the lists and the page that is open. What waits to be sent is not touched here.
(function () {
  'use strict';
  const W = window, D = document, R = D.documentElement, U = W.gfPhoneUI; if (!U) return;
  const TWICE = 1200, BACK = 2000, EVERY = [3000, 5000, 8000, 10000], EASE = 'cubic-bezier(.32,.72,0,1)', calm = matchMedia('(prefers-reduced-motion: reduce)');
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), says = () => navigator.onLine !== false;
  let state = '', tries = 0, timer = 0, looking = false, more = false, told = -1e9, ours = false; // (`state`: '' connected, 'off', 'back'; `told`: when the phone last said it is back)

  /** Whether anything answers. The smallest thing the site has, and only its head. */
  async function answers() {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
    try { return (await fetch('/sw.js?up=' + Date.now(), { method: 'HEAD', cache: 'no-store', signal: c.signal })).status > 0; } catch (e) { return false; } finally { clearTimeout(t); }
  }
  async function look(word) {
    if (!U.on() || D.hidden) return; if (looking) { more = more || word === true; return; } looking = true; clearTimeout(timer);
    let up = await answers(); if (!up && state !== 'off' && says()) { await wait(TWICE); up = await answers(); }
    looking = false; const again = more; more = false; if (D.hidden || !U.on()) return; // (asleep: asked again when it is looked at)
    if (up) { if (state === 'off') back(); } else { off(); if (again) look(); } // (the phone said it is back while this was asked: once more, now)
  }
  function off() { if (state !== 'off') { state = 'off'; tries = 0; show('No internet'); } clearTimeout(timer); timer = setTimeout(look, EVERY[Math.min(tries++, EVERY.length - 1)]); }
  function back() { state = 'back'; show('Back online'); clearTimeout(timer); timer = setTimeout(() => { state = ''; hide(); }, BACK); missed(); }

  // ── WHAT WAS MISSED ──
  function missed() {
    if (performance.now() - told > 1500) { ours = true; try { W.dispatchEvent(new Event('online')); } finally { ours = false; } }
    const on = (V) => V && V.reread && V._state && V._state.root, C = W.CoderView, G = W.GloopyView, P = W.CoderPage && W.CoderPage.cur, quiet = (f) => Promise.resolve().then(f).catch(() => null);
    // (Coder's list is asked for by its own listener, but for one that never came. The Mates' has none; a Mate that could not be opened opens with it.)
    if (on(G)) quiet(() => G.reread()); if (on(C) && (C._state.phase === 'error' || C._state.projectsFailed)) quiet(() => C.reread()); if (P && P.wrap.gfAgain) quiet(() => P.wrap.gfAgain());
    // (A chat or a page that said it could not be opened, with its Try again: tried again. Never a chat behind the list: from there nothing opens by itself. 2026-12-31.)
    for (const b of D.querySelectorAll('#cdOpenRetry, .mks-none [data-mks="again"], .mks-none [data-mks="reopen"]')) if (b.getClientRects().length && !(b.id === 'cdOpenRetry' && U.listOpen())) b.click();
  }

  // ── THE LINE ──
  let box = null;
  const line = () => { if (!box) { box = D.createElement('div'); box.className = 'phn'; box.id = 'phNet'; box.setAttribute('role', 'status'); D.body.prepend(box); } return box; };
  /** The screens that show go from where they were to where they are now; the page itself has moved already. */
  function slide(by) { if (calm.matches || D.querySelector('.phm-run')) return; for (const e of D.querySelectorAll('#gfSideWrap, #phYou, #gfShell > .gf-app, .gf-gate')) if (e.checkVisibility && e.checkVisibility({ checkVisibilityCSS: true })) e.animate([{ transform: 'translate3d(0,' + by + 'px,0)' }, { transform: 'none' }], { duration: 240, easing: EASE }); }
  const moved = () => { if (D.querySelector('.mv')) W.dispatchEvent(new Event('resize')); }; // (a talk with a Mate measures its place itself)
  function show(text) {
    const b = line(), was = R.classList.contains('ph-net'); b.innerHTML = '<span>' + (state === 'back' ? '<i class="ph-dot" aria-hidden="true"></i>' : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M3 3l18 18M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 5-2.7M19 12a10 10 0 0 0-3.4-2.2M2 8.6a15 15 0 0 1 4.3-2.7M22 8.6A15 15 0 0 0 10.6 5M12 19.5h.01"/></svg>') + '<b></b></span>'; b.querySelector('b').textContent = text;
    if (was) return; const h = b.firstChild.offsetHeight + 6; R.style.setProperty('--ph-net', h + 'px'); R.classList.add('ph-net'); slide(-h); if (!calm.matches) b.animate([{ opacity: 0, transform: 'translate3d(0,-' + h + 'px,0)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: EASE }); moved();
  }
  function hide() {
    clearTimeout(timer); if (!box) return; const h = parseFloat(R.style.getPropertyValue('--ph-net')) || 0, was = R.classList.contains('ph-net'); R.classList.remove('ph-net'); R.style.removeProperty('--ph-net'); box.textContent = ''; if (was) { slide(h); moved(); }
  }

  // ── WHEN IT IS ASKED ──
  W.gfNet = {
    /** A call to the server that got no answer (coder.js `call`). */
    failed: (e) => { if (state !== 'off' && !(e && e.name === 'AbortError')) look(); },
    /** One that did: looked at at once, not after the wait. */
    came: () => { if (state === 'off') look(); }, off: () => state === 'off' };
  W.addEventListener('offline', () => { if (state !== 'off') look(); });
  W.addEventListener('online', () => { if (ours) return; told = performance.now(); if (state === 'off') { tries = 0; look(true); } });
  D.addEventListener('visibilitychange', () => { if (!D.hidden && (state === 'off' || !says())) look(); });
  W.addEventListener('gf:ph', () => { if (U.on()) { line(); if (!says()) look(); } else { state = ''; hide(); } });
  if (U.on()) { line(); if (!says()) look(); }
})();
