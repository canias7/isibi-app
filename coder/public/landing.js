// THE FIRST PAGE (2026-12-25): its buttons, the parts behind a switch, and the app window: a Mate being made, played with
// code (landing-mate.js), and Coder's recording (made by coder/make-landing-clips.mjs). Which view shows is decided in landing-boot.js; signing in itself is app.js.
(function () {
  'use strict';
  const L = window.gfLanding, root = document.getElementById('gfLanding');
  if (!L || !L.web || !root) return;
  const V = 'ff4bf08e21', d = document.documentElement;
  const backTo = document.getElementById('lpBack'); // (on the sign-in card)
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)];

  // ── the parts still to come (their words are in templates, so an ordinary visit has none of them) ──
  for (const t of $$('template[data-part]')) if (L.parts.includes(t.dataset.part)) t.replaceWith(t.content);
  if (/^#lp-[a-z]+$/.test(location.hash)) { const at = document.querySelector(location.hash); if (at) at.scrollIntoView(); }

  // ── Sign in and Get started: today's card; Back, or the browser's own, comes back here ──
  let y = 0, from = null;
  const front = () => d.classList.contains('gf-front'), signing = () => d.classList.contains('gf-signin-view');
  const open = () => { if (typeof window.gfSignin === 'function') window.gfSignin(); else L.wants = true; }; // (pressed before app.js is there: it opens the card itself)
  if (front() && history.state && history.state.gfSignin) L.wants = true; // (loaded again on the card: the card)
  const leave = () => { document.getElementById('gfGate').classList.remove('signing'); L.show('front'); };
  $$('[data-signin]').forEach((b) => b.addEventListener('click', () => {
    y = scrollY; from = b;
    try { history.pushState({ gfSignin: true }, '', location.pathname + location.search); } catch (e) { /* the card opens all the same */ }
    open();
  }));
  backTo.addEventListener('click', () => { if (history.state && history.state.gfSignin) history.back(); else leave(); });
  $('.lp-top .lp-logo').addEventListener('click', (e) => { e.preventDefault(); if (signing()) backTo.click(); else scrollTo({ top: 0 }); });
  addEventListener('popstate', (e) => { const card = !!(e.state && e.state.gfSignin); if (card && front()) open(); else if (!card && signing() && !/gf_oauth/.test(location.hash)) leave(); });
  window.gfLandingMoved = (to) => {
    // (Signed in: the page's note that the card was open is done with, or signing out would open the card again.)
    if (!to) { L.wants = false; if (history.state && history.state.gfSignin) try { history.replaceState(null, ''); } catch (e) { /* kept, then */ } }
    if (to === 'signin') { scrollTo({ top: 0, behavior: 'instant' }); rest(); }
    if (to === 'front' && from) { scrollTo({ top: y, behavior: 'instant' }); from.focus({ preventScroll: true }); from = null; }
    if (to !== 'front') near = false; else look();
  };

  // ── the figures ──
  addEventListener('DOMContentLoaded', () => { if (window.gloopyHTML) $$('[data-critter]').forEach((e) => { e.innerHTML = window.gloopyHTML(60, e.dataset.critter); }); });

  // ── the app window: a Mate being made, drawn with code (landing-mate.js), and Coder's recording ──
  const vid = $('#lpVid'), stage = $('#lpMate'), play = $('#lpPlay'), tabs = $$('[role=tab]'), panel = $('#lpPanel');
  const small = matchMedia('(max-width:820px)'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  let now = 'mate', near = false, seen = false, stopped = calm.matches, next = 0, film = null;
  const mate = () => now === 'mate', going = () => (mate() ? !!film && film.playing() : !vid.paused && !vid.ended);
  const file = (ext) => '/landing/' + now + (small.matches ? '-phone' : '') + ext + '?v=' + V;
  const mark = () => { const on = going(); play.setAttribute('aria-label', on ? 'Pause' : 'Play'); play.classList.toggle('on', on); };
  const rest = () => { clearTimeout(next); if (film) film.pause(); vid.pause(); };
  const start = () => {
    if (mate()) { if (film) film[film.ended() ? 'again' : 'play'](); return; }
    const p = vid.play(); if (p) p.catch((e) => { if (e && e.name === 'NotAllowedError') { stopped = true; vid.poster = file('.webp'); vid.load(); mark(); } });
  };
  /** The film, made once the app's figures are there (gloopy.js). It goes round: out, and in again from the start. */
  function reel() {
    if (film || !window.gfMateFilm || !window.gloopyHTML) return film;
    film = window.gfMateFilm(stage, { changed: mark, ended: () => {
      if (calm.matches) { stopped = true; return; }
      stage.classList.add('out');
      next = setTimeout(() => { stage.classList.remove('out'); if (mate() && seen && !stopped && front()) film.again(); else film.first(); }, 380);
    } });
    return film;
  }
  /** What the tab shows, only once the window is near the screen: its first picture, then it plays unless it was stopped. */
  function load() {
    clearTimeout(next); stage.classList.remove('out'); stage.hidden = !mate(); vid.hidden = mate();
    if (!near) return;
    rest();
    if (mate()) {
      vid.replaceChildren(); vid.removeAttribute('poster'); vid.load(); stage.classList.toggle('ph', small.matches);
      if (reel()) { if (stopped) film.end(); else film.first(); }
    } else {
      vid.poster = file(stopped ? '.webp' : '-start.webp');
      vid.preload = stopped ? 'none' : 'auto';
      vid.replaceChildren(...[['.mp4', 'video/mp4; codecs="avc1.640028"'], ['.webm', 'video/webm; codecs="vp9"']].map(([ext, type]) => { const s = document.createElement('source'); s.src = file(ext); s.type = type; return s; }));
      vid.load();
    }
    mark(); if (seen && !stopped) start();
  }
  function choose(t, focus) {
    now = t;
    tabs.forEach((b) => { const on = b.dataset.clip === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    panel.setAttribute('aria-labelledby', 'lpTab-' + t);
    $$('[data-says]').forEach((p) => { p.hidden = p.dataset.says !== t; });
    load();
  }
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => choose(b.dataset.clip));
    b.addEventListener('keydown', (e) => { const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); choose(tabs[(to + tabs.length) % tabs.length].dataset.clip, true); });
  });
  play.addEventListener('click', () => { clearTimeout(next); stage.classList.remove('out'); stopped = going(); if (stopped) rest(); else start(); });
  for (const e of ['play', 'pause', 'ended']) vid.addEventListener(e, mark);
  // The Mate goes round by itself. Coder's ends, then the Mates come back; with less motion asked for, nothing starts by itself.
  vid.addEventListener('ended', () => { if (calm.matches) { stopped = true; return; } next = setTimeout(() => { if (!stopped && front() && !mate()) choose('mate'); }, 1500); });
  small.addEventListener('change', load);
  calm.addEventListener('change', () => { stopped = calm.matches; load(); });
  addEventListener('DOMContentLoaded', () => { if (near && mate() && !film) load(); });
  function look() {
    const r = panel.getBoundingClientRect(), h = innerHeight;
    if (!r.height || !front()) return;
    const was = seen; seen = r.top < h * 0.8 && r.bottom > h * 0.2;
    if (!near && r.top < h + 700 && r.bottom > -700) { near = true; load(); }
    else if (seen && !was && !stopped && !(mate() ? !film : vid.ended)) start();
    else if (!seen && was && going()) rest();
  }
  new IntersectionObserver(look, { threshold: [0, 0.2, 0.5, 0.8] }).observe(panel);
  new IntersectionObserver(look, { rootMargin: '700px 0px' }).observe(panel);
  look();
})();
