// ONE APP, THREE PLACES (2026-12-22; desktop/one-view.js holds the switch, off by default). Only the desktop app with that
// switch on gives the page `gofartherDesktop.one`; a browser, the phone app and today's app never do, and nothing here runs.
//
// What it adds to the page: the three square icons above the sidebar (Assistant, Screen control, Coder; the same ones, in the
// same place on the screen, are in the voice view: desktop/voice-places.js), the Assistant's empty side, and in Settings what
// the voice view's own menu has too: Two-factor, Delete data on this computer and Delete account.
(function () {
  'use strict';
  const D = window.gofartherDesktop, one = D && D.one;
  if (!one) return; // (split view's second pane is a frame with no `one`: it stays as it is)
  const root = document.documentElement;
  root.classList.add('gf-one');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ── THE PLACES ── One entry each, left to right: another one is one more entry here, in desktop/voice-places.js and in
  // desktop/one-view.js. `side`: the page's own sidebar and chat show; `soon`: an empty sidebar and these words at the right;
  // `away`: the app shows something else (the voice view).
  const PLACES = [
    // (The Assistant's icon is a placeholder until it has its own.)
    { id: 'assistant', name: 'Assistant', soon: 'Coming soon', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/><path d="M19 16v4M17 18h4"/></svg>' },
    { id: 'screen', name: 'Screen control', away: true, icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>' },
    { id: 'coder', name: 'Coder', side: true, icon: '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M30 34L14 50l16 16"/><path d="M42 70l16-40"/><path d="M66 70h20"/></svg>' },
  ];
  const known = (id) => PLACES.find((p) => p.id === id);
  let now = 'coder';

  const wrap = document.getElementById('gfSideWrap'), app = document.getElementById('gfApp');
  const bar = document.createElement('nav');
  bar.className = 'gf-places'; bar.id = 'gfPlaces'; bar.setAttribute('aria-label', 'Go Farther');
  bar.innerHTML = PLACES.map((p) => '<button type="button" class="gf-place" data-place="' + p.id + '" aria-label="' + p.name + '" data-tip="' + p.name + '">' + p.icon + '</button>').join('');
  wrap.before(bar); // (above the sidebar, not in it)
  const soon = document.createElement('section');
  soon.className = 'gf-soon'; soon.id = 'gfSoon'; soon.hidden = true;
  app.after(soon);

  function draw() {
    const p = known(now);
    root.dataset.place = now;
    bar.querySelectorAll('[data-place]').forEach((b) => { if (b.dataset.place === now) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    // (Coder's page is only hidden, never closed: its chats keep running and its place is kept.)
    root.classList.toggle('gf-one-away', !p.side);
    soon.hidden = !!p.side;
    soon.innerHTML = p.side ? '' : '<h1>' + esc(p.name) + '</h1><p>' + esc(p.soon) + '</p>';
    tellSquares();
  }
  const shutPage = () => { if (window.CoderPage && window.CoderPage.cur) { if (window.CoderPage.cur.set) window.CoderPage.back(); else window.CoderPage.close(); } };
  /** The window shows this place. */
  function show(id) {
    const p = known(id); if (!p || p.away) return;
    if (id === now) return;
    if (!p.side) shutPage(); // (a page or Settings open over Coder closes, as going to another chat does)
    now = id; draw();
  }
  function to(id) {
    if (!known(id)) return;
    if (id === now) { if (document.body.classList.contains('cd-set-open')) shutPage(); return; }
    show(id);
    Promise.resolve(one.go(id)).catch(() => {});
  }
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-place]'); if (b) to(b.dataset.place); });
  one.onPlace(show);
  Promise.resolve(one.place()).then((r) => { if (r) show(r.place); }, () => {});
  // (Coder's keys, Esc that stops a job say, do nothing while another side shows.)
  window.addEventListener('keydown', (e) => { if (!known(now).side && !bar.contains(e.target)) e.stopImmediatePropagation(); }, true);

  // Where the squares are, so the voice view has them at the same place on the screen.
  let told = '';
  function tellSquares() {
    const f = bar.firstElementChild && bar.firstElementChild.getBoundingClientRect();
    if (!f || !f.width) return;
    const k = f.left + ',' + f.top; if (k === told) return;
    told = k; Promise.resolve(one.squares({ x: f.left, y: f.top })).catch(() => {});
  }
  window.addEventListener('resize', tellSquares);
  new MutationObserver(tellSquares).observe(document.getElementById('gfShell'), { attributes: true, attributeFilter: ['hidden', 'class'] });

  // The name and picture at the bottom left open the profile; the gear, Settings.
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('#gfMeAv, #gfEmail') || !window.CoderPage) return;
    e.stopImmediatePropagation(); openProfile();
  }, true);
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'gfEmail' && window.CoderPage) { e.preventDefault(); e.stopImmediatePropagation(); openProfile(); } }, true);
  function openProfile() { window.dispatchEvent(new CustomEvent('gf:side', { detail: false })); window.CoderPage.setHash('profile'); window.dispatchEvent(new CustomEvent('gf:route', { detail: 'profile' })); }

  // ── SETTINGS, PROFILE: TWO-FACTOR AND THE DELETIONS ── the same steps and words as the voice view's Profile (voice-panels.js);
  // the app does them. showProfile (coder.js) puts this under its own rows, and puts it back when it draws again.
  const T = { tf: null, setup: null, open: '', busy: '', err: '' };
  const WIPE_TEXT = 'This deletes Coder’s chats, undo snapshots, memory, activity, saved settings and logs on this computer, and the voice’s saved words and screen-control settings. Your project files and your account are not touched. This can’t be undone.';
  const DEL_TEXT = 'This removes your chats, settings, memory, connectors and plugins from Go Farther. Files on your computer aren’t touched. This can’t be undone.';
  const box = document.createElement('div'); box.className = 'gf-one-prof';
  const row = (k, name, val, btn) => '<div class="cd-set-kv"><span>' + name + (val ? ' <b>' + val + '</b>' : '') + '</span><button type="button" class="cd-set-mini" data-op="' + k + '" aria-expanded="' + (T.open === k) + '">' + btn + '</button></div>';
  const code = (label) => '<input type="text" class="gf-one-in" id="gfOneCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code" aria-label="' + label + '">';
  const errHTML = () => (T.err ? '<p class="cd-set-err" role="alert">' + esc(T.err) + '</p>' : '');
  function tfBody() {
    if (!T.tf) return '<p>Loading…</p>';
    if (T.tf.error) return '<p class="cd-set-err" role="alert">' + esc(T.tf.error) + '</p>';
    if (T.tf.on) return '<p>Signing in asks for the 6-digit code from your authenticator app. Enter the current code to turn it off.</p>' + code('The current code') + errHTML() + '<button type="button" class="cd-set-mini cd-set-mini-dark" data-go="tfoff"' + (T.busy ? ' disabled' : '') + '>Turn off</button>';
    const s = T.setup;
    if (!s) return '<p>Loading…</p>';
    if (s.error) return '<p class="cd-set-err" role="alert">' + esc(s.error) + '</p>';
    return '<p>Scan with your authenticator app, then enter the code it shows.</p>' + (/^data:image\/svg\+xml[;,]/.test(s.qr) ? '<img class="gf-one-qr" src="' + esc(s.qr) + '" alt="QR code for your authenticator app" width="132" height="132">' : '') +
      '<p class="gf-one-key">Can’t scan? <code>' + esc(String(s.secret || '').replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')) + '</code></p>' + code('The code it shows') + errHTML() + '<button type="button" class="cd-set-mini cd-set-mini-dark" data-go="tfon"' + (T.busy ? ' disabled' : '') + '>Turn on</button>';
  }
  const delBody = (k, text) => '<p>' + text + '</p><input type="text" class="gf-one-in" id="gfOneDel" maxlength="20" autocomplete="off" spellcheck="false" placeholder="Type DELETE to confirm" aria-label="Type DELETE to confirm">' + errHTML() + '<button type="button" class="cd-set-mini gf-one-red" data-go="' + k + '" disabled>' + (T.busy === k ? 'Deleting…' : 'Delete') + '</button>';
  function paint() {
    const more = (k, h) => (T.open === k ? '<div class="gf-one-more" data-more="' + k + '">' + h + '</div>' : '');
    box.innerHTML = '<div class="cd-set-card cd-set-rows">' +
      row('tf', 'Two-factor', T.tf && !T.tf.error ? (T.tf.on ? 'On' : 'Off') : '', T.open === 'tf' ? 'Close' : T.tf && T.tf.on ? 'Turn off' : 'Turn on') + more('tf', T.open === 'tf' ? tfBody() : '') +
      row('wipe', 'Delete data on this computer', '', T.open === 'wipe' ? 'Cancel' : 'Delete') + more('wipe', delBody('wipe', T.busy === 'wiped' ? 'Go Farther is restarting to delete its data on this computer.' : WIPE_TEXT)) +
      row('del', 'Delete account', '', T.open === 'del' ? 'Cancel' : 'Delete') + more('del', delBody('del', DEL_TEXT)) + '</div>';
  }
  const call = (f) => Promise.resolve().then(f).catch(() => null).then((r) => r || { error: 'Something went wrong. Try again.' });
  async function openRow(k) {
    T.open = T.open === k ? '' : k; T.err = ''; T.busy = ''; paint();
    const i = box.querySelector('.gf-one-in'); if (i) i.focus();
    if (T.open === 'tf' && T.tf && !T.tf.on && !T.tf.error) { T.setup = null; paint(); T.setup = await call(() => one.twoFactorEnroll()); if (T.open === 'tf') { paint(); const c = box.querySelector('.gf-one-in'); if (c) c.focus(); } }
  }
  box.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-op]'), g = e.target.closest('[data-go]');
    if (o) { openRow(o.dataset.op); return; }
    if (!g || g.disabled || T.busy) return;
    const k = g.dataset.go, v = (box.querySelector('.gf-one-in') || {}).value || '';
    if ((k === 'tfon' || k === 'tfoff') && !/^\d{6}$/.test(v.trim())) { T.err = 'Enter the 6-digit code from your authenticator app.'; paint(); box.querySelector('.gf-one-in').focus(); return; }
    T.busy = k; T.err = ''; paint();
    const r = await call(() => (k === 'tfon' ? one.twoFactorEnable(T.setup.factorId, v.trim()) : k === 'tfoff' ? one.twoFactorDisable(v.trim()) : k === 'wipe' ? one.wipe(v.trim()) : one.deleteAccount(v.trim())));
    T.busy = '';
    if (!r.ok) T.err = r.error || 'Something went wrong. Try again.';
    else if (k === 'tfon' || k === 'tfoff') { T.tf = { on: r.on === true }; T.setup = null; T.open = ''; }
    else if (k === 'wipe') T.busy = 'wiped';
    paint();
  });
  box.addEventListener('input', (e) => { if (e.target.id === 'gfOneDel') { const b = box.querySelector('[data-go]'); if (b) b.disabled = !!T.busy || e.target.value.trim() !== 'DELETE'; } });

  window.gfOne = {
    places: PLACES, place: () => now, to,
    /** Something of Coder's was asked for by name (a chat's notification): its side shows. */
    coder: () => { show('coder'); Promise.resolve(one.go('coder')).catch(() => {}); },
    setLook: (v) => { Promise.resolve(one.setLook(v)).catch(() => {}); },
    profile(into) {
      if (!box.isConnected) { Object.assign(T, { tf: null, setup: null, open: '', busy: '', err: '' }); paint(); call(() => one.twoFactor()).then((r) => { T.tf = r; paint(); }); }
      into.append(box);
    },
  };
  draw();
})();
