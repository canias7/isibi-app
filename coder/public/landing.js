// THE FIRST PAGE (2026-12-25): its buttons, the parts behind a switch, and the app window that plays the recordings
// (made by coder/make-landing-clips.mjs). Which view shows is decided in landing-boot.js; signing in itself is app.js.
(function () {
  'use strict';
  const L = window.gfLanding, root = document.getElementById('gfLanding');
  if (!L || !L.web || !root) return;
  const V = '664ee94281', d = document.documentElement;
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
  $('#lpBack').addEventListener('click', () => { if (history.state && history.state.gfSignin) history.back(); else leave(); });
  $('.lp-top .lp-logo').addEventListener('click', (e) => { e.preventDefault(); if (signing()) $('#lpBack').click(); else scrollTo({ top: 0 }); });
  addEventListener('popstate', (e) => { const card = !!(e.state && e.state.gfSignin); if (card && front()) open(); else if (!card && signing() && !/gf_oauth/.test(location.hash)) leave(); });
  window.gfLandingMoved = (to) => {
    // (Signed in: the page's note that the card was open is done with, or signing out would open the card again.)
    if (!to) { L.wants = false; if (history.state && history.state.gfSignin) try { history.replaceState(null, ''); } catch (e) { /* kept, then */ } }
    if (to === 'signin') { scrollTo({ top: 0, behavior: 'instant' }); if (vid) vid.pause(); }
    if (to === 'front' && from) { scrollTo({ top: y, behavior: 'instant' }); from.focus({ preventScroll: true }); from = null; }
    if (to !== 'front') near = false; else look();
  };

  // ── the figures ──
  addEventListener('DOMContentLoaded', () => { if (window.gloopyHTML) $$('[data-critter]').forEach((e) => { e.innerHTML = window.gloopyHTML(60, e.dataset.critter); }); });

  // ── the app window ──
  const vid = $('#lpVid'), play = $('#lpPlay'), tabs = $$('[role=tab]'), panel = $('#lpPanel');
  const small = matchMedia('(max-width:820px)'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  let now = 'coder', near = false, seen = false, stopped = calm.matches, next = 0;
  const file = (ext) => '/landing/' + now + (small.matches ? '-phone' : '') + ext + '?v=' + V;
  const mark = () => { const on = !vid.paused && !vid.ended; play.setAttribute('aria-label', on ? 'Pause the recording' : 'Play the recording'); play.classList.toggle('on', on); };
  const start = () => { const p = vid.play(); if (p) p.catch((e) => { if (e && e.name === 'NotAllowedError') { stopped = true; vid.poster = file('.webp'); vid.load(); mark(); } }); };
  /** The tab's clip, only once the window is near the screen: its still picture, then the clip unless it was stopped. */
  function load() {
    clearTimeout(next);
    if (!near) return;
    vid.poster = file(stopped ? '.webp' : '-start.webp');
    vid.preload = stopped ? 'none' : 'auto';
    vid.replaceChildren(...[['.mp4', 'video/mp4; codecs="avc1.640028"'], ['.webm', 'video/webm; codecs="vp9"']].map(([ext, type]) => { const s = document.createElement('source'); s.src = file(ext); s.type = type; return s; }));
    vid.load(); mark();
    if (seen && !stopped) start();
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
  play.addEventListener('click', () => { clearTimeout(next); stopped = !vid.paused && !vid.ended; if (stopped) vid.pause(); else start(); });
  for (const e of ['play', 'pause', 'ended']) vid.addEventListener(e, mark);
  // When one ends the other starts; someone who asked for less motion plays one at a time.
  vid.addEventListener('ended', () => { if (calm.matches) { stopped = true; return; } next = setTimeout(() => { if (!stopped && front()) choose(now === 'coder' ? 'mate' : 'coder'); }, 1500); });
  small.addEventListener('change', load);
  calm.addEventListener('change', () => { stopped = calm.matches; if (stopped) vid.pause(); load(); });
  function look() {
    const r = panel.getBoundingClientRect(), h = innerHeight;
    if (!r.height || !front()) return;
    const was = seen; seen = r.top < h * 0.8 && r.bottom > h * 0.2;
    if (!near && r.top < h + 700 && r.bottom > -700) { near = true; load(); }
    else if (seen && !was && !stopped && !vid.ended) start();
    else if (!seen && was && !vid.paused) vid.pause();
  }
  new IntersectionObserver(look, { threshold: [0, 0.2, 0.5, 0.8] }).observe(panel);
  new IntersectionObserver(look, { rootMargin: '700px 0px' }).observe(panel);
  look();
})();
