// ONE APP, THREE PLACES (2026-12-22; desktop/one-view.js holds the switch, on since 2026-12-23). Only the desktop app with that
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
    { id: 'assistant', name: 'Mates', soon: 'Coming soon', icon: '<svg viewBox="-.5 -.5 13 13" aria-hidden="true"><path class="gg-body" d="M6 0h2v1.03h-2zM5 1h2v1.03h-2zM4 2h4v1.03h-4zM2 3h8v1.03h-8zM1 4h10v1.03h-10zM1 5h10v1.03h-10zM1 6h10v1.03h-10zM1 7h10v1.03h-10zM0 8h12v1.03h-12zM0 9h12v1.03h-12zM0 10h2v1.03h-2zM3 10h4v1.03h-4zM8 10h4v1.03h-4zM4 11h2v1.03h-2zM9 11h2v1.03h-2z"/><path class="gg-white" d="M3 5h2v1.03h-2zM7 5h2v1.03h-2zM3 6h2v1.03h-2zM7 6h2v1.03h-2z"/></svg>' },
    { id: 'screen', name: 'Screen control', away: true, icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/></svg>' },
    { id: 'coder', name: 'Coder', side: true, icon: '<svg viewBox="-.5 -.5 13 13" aria-hidden="true"><path class="gg-body" d="M1 1h10v1.03h-10zM0 2h12v1.03h-12zM0 3h12v1.03h-12zM0 4h12v1.03h-12zM0 5h12v1.03h-12zM0 6h12v1.03h-12zM0 7h12v1.03h-12zM0 8h12v1.03h-12zM0 9h12v1.03h-12zM0 10h12v1.03h-12zM1 11h10v1.03h-10z"/><path class="gg-white" d="M3 3h1v1.03h-1zM7 3h1v1.03h-1zM2 4h1v1.03h-1zM7 4h1v1.03h-1zM1 5h1v1.03h-1zM6 5h1v1.03h-1zM2 6h1v1.03h-1zM5 6h1v1.03h-1zM3 7h1v1.03h-1zM5 7h1v1.03h-1zM8 7h3v1.03h-3z"/></svg>' },
  ];
  const known = (id) => PLACES.find((p) => p.id === id);
  // THE ASSISTANT IS GLOOPY (2026-12-24) once it has a computer for this account: its chat and the sidebar show, as Coder's do.
  // While the server says it is paused, its place shows the same screens, which say so (`off`; gloopys.js). Coming soon is only for
  // when the server has not said.
  let gloopy = false, off = false;
  const sided = (p) => !!p.side || (p.id === 'assistant' && gloopy);
  let now = 'coder';

  const wrap = document.getElementById('gfSideWrap'), app = document.getElementById('gfApp');
  const nav = document.createElement('nav');
  nav.className = 'gf-places'; nav.id = 'gfPlaces'; nav.setAttribute('aria-label', 'Go Farther');
  nav.innerHTML = PLACES.map((p) => '<button type="button" class="gf-place" data-place="' + p.id + '" aria-label="' + p.name + '" data-tip="' + p.name + '">' + p.icon + '</button>').join('');
  wrap.before(nav); // (above the sidebar, not in it)
  const soon = document.createElement('section');
  soon.className = 'gf-soon'; soon.id = 'gfSoon'; soon.hidden = true;
  app.after(soon);

  function draw() {
    const p = known(now);
    root.dataset.place = now;
    nav.querySelectorAll('[data-place]').forEach((b) => { if (b.dataset.place === now) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    // (Coder's page is only hidden, never closed: its chats keep running and its place is kept.)
    root.classList.toggle('gf-one-away', !sided(p));
    soon.hidden = sided(p);
    soon.innerHTML = sided(p) ? '' : '<h1>' + esc(p.name) + '</h1><p>' + esc(p.soon) + '</p>';
    tellSquares();
  }
  const shutPage = () => { if (window.CoderPage && window.CoderPage.cur) { if (window.CoderPage.cur.set) window.CoderPage.back(); else window.CoderPage.close(); } };
  /** The window shows this place. */
  function show(id) {
    const p = known(id); if (!p || p.away) return;
    if (id === now) { if (id === 'assistant' && !gloopy) gloopyLook(); return; } // (pressed again: it may be there by now)
    if (!sided(p) || gloopy) shutPage(); // (a page or Settings open over Coder closes, as going to another chat does)
    now = id; lent = false; draw();
    if (gloopy) window.gfPick(id === 'assistant' ? 'gloopy' : 'coder'); else if (id === 'assistant') gloopyLook();
  }
  /** Gloopy's own figure on its square, once it is there. */
  function mine() { const b = nav.querySelector('[data-place="assistant"]'); if (b && typeof window.gloopyHTML === 'function') b.innerHTML = '<span class="gf-place-g" aria-hidden="true">' + window.gloopyHTML(26) + '</span>'; }
  function gloopyLook() {
    const G = window.GloopyView;
    if (!G || !G.there || !window.gfPick) return;
    Promise.resolve(G.there()).then((yes) => { if (gloopy || (!yes && !(G.paused && G.paused()))) return; gloopy = true; off = !yes; if (yes) mine(); if (now === 'assistant') { draw(); window.gfPick('gloopy'); } }).catch(() => {});
  }
  // (The page loaded again with the app still on Mates, as switching teams does: the app says so before the rest of the page is there,
  // and that look found nothing. Looked again once the page is up: the sidebar had stayed empty. 2026-12-26.)
  window.addEventListener('gf:agent', () => { if (now === 'assistant' && !gloopy) gloopyLook(); });
  // THE APP'S SETTINGS FROM GLOOPY'S PLACE WHILE IT IS OFF: the whole app's, as from Coder (Gloopy's own have nothing to set yet).
  // They are drawn in Coder's part of the page, which is lent for as long as they are open; then Gloopy's shows again.
  let lent = false, seen = false;
  const giveBack = () => { if (!lent) return; lent = false; if (now === 'assistant') { draw(); window.gfPick('gloopy'); } };
  function lend(e) {
    if (!off || lent || now !== 'assistant' || !(e.type === 'gf:settings' || (window.CoderPage && window.CoderPage.setKeys[e.detail]))) return;
    lent = true; seen = false; shutPage(); root.classList.add('gf-one-away'); window.gfPick('coder');
    setTimeout(() => { if (!seen) giveBack(); }, 10000); // (they did not open)
  }
  window.addEventListener('gf:settings', lend); window.addEventListener('gf:route', lend); // (before Coder's own, which open them)
  new MutationObserver(() => { if (document.body.classList.contains('cd-set-open')) seen = true; else if (seen) giveBack(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  let picked = '';
  function to(id) {
    if (!known(id)) return;
    picked = id;
    const quiet = id !== 'coder' ? quietDictation() : null;
    if (id === now) { if (document.body.classList.contains('cd-set-open')) shutPage(); return show(id); }
    if (!sided(known(now)) && document.body.classList.contains('cd-set-open')) shutPage(); // (Settings opened from the Assistant)
    show(id);
    // (Screen control's voice opens the microphone: only once a dictation has let go of it. Another place picked meanwhile wins.)
    if (id !== 'screen') { Promise.resolve(one.go(id)).catch(() => {}); return; }
    Promise.resolve(quiet).then(() => (picked === id ? one.go(id) : null)).catch(() => {});
  }
  // (The window opened or came to the front: Chromium puts the keyboard on the page's first button, which drew a ring round the
  //  Assistant's icon though nobody pressed Tab; seen on real Windows, 2026-12-22. Tabbing to it still shows it.)
  // (And on the button for the first Tab, "Go to the message box", which then sat over the icons, 2026-12-23: coder-keys.js.)
  let front = 0, tabbed = 0;
  const first = (e) => !!e && (nav.contains(e) || !!(e.classList && e.classList.contains('gf-skip')));
  window.addEventListener('focus', () => { front = Date.now(); const a = document.activeElement; if (first(a) && Date.now() - tabbed > 1000) a.blur(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab') tabbed = Date.now(); }, true);
  document.addEventListener('focusin', (e) => { if (first(e.target) && !e.relatedTarget && Date.now() - front < 300 && Date.now() - tabbed > 1000 && e.target.matches(':focus-visible')) e.target.blur(); });
  nav.addEventListener('click', (e) => { const b = e.target.closest('[data-place]'); if (b) to(b.dataset.place); });
  // (`top`: on a Mac with the window filling the screen, the menu bar's height, kept free above the icons; desktop/main.js oneTop.)
  const inset = (n) => { root.style.setProperty('--o-in', (Number(n) || 0) + 'px'); tellSquares(); };
  one.onPlace((id, top) => { inset(top); if (id !== 'coder') quietDictation(); if (id === 'screen') mateHush(); show(id); });
  const mateHush = (t) => { const v = window.gfMateVoice; if (v && v.on()) return v.end(t); }; // (a Mate's voice chat: Screen control has the microphone, or nobody is there)
  if (one.onQuiet) one.onQuiet(() => { quietDictation(); mateHush('The voice chat ended while the app was closed or the computer locked.'); }); // (the window closed, the computer asleep or locked)
  Promise.resolve(one.place()).then((r) => { if (r) { inset(r.top); show(r.place); } }, () => {});
  // (Coder's keys, Esc that stops a job say, do nothing while another side shows.)
  window.addEventListener('keydown', (e) => { if (!sided(known(now)) && !nav.contains(e.target) && !document.body.classList.contains('cd-set-open') && !(e.target.closest && e.target.closest('.gf-me'))) e.stopImmediatePropagation(); }, true);

  // ── CODER'S VOICE, IN THE MESSAGE BOX ── the app runs it (desktop/main.js coderVoiceStart: the voice view's own engine, its window
  // never shown) and sends what to draw; coder.js puts these pieces in its box and draws again when it starts or ends.
  const V = { on: false, busy: false, word: 'Listening', muted: false, bars: new Array(64).fill(3), who: '', text: '', note: '', pop: false, sub: '', set: null };
  const changed = [];
  const MIC = (off) => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>' + (off ? '<path d="M4 4l16 16"/>' : '') + '</svg>';
  const bar = (h) => Math.round(12 + Math.min(1, h / 70) * 88) + '%';
  const lineIn = () => (V.note ? '<span class="is-note">' + esc(V.note) + '</span>' : V.text ? '<b>' + (V.who === 'person' ? 'You' : 'Coder') + '</b> ' + esc(V.text) : '');
  // THE OPTIONS, small floating pills over the box's right end: the command center's Voice panel's own
  // values (the app sends them: every voice, each with its sample, the voice models, the sliders' limits), one shared set.
  const OPT_IC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 8h9M18 8h3M3 16h3M12 16h9"/><circle cx="15" cy="8" r="2.6"/><circle cx="9" cy="16" r="2.6"/></svg>';
  const val = (k) => { const s = V.set || {}; return k === 'voice' ? ((s.voices || []).find((v) => v.id === s.voice) || { name: '' }).name : k === 'speed' ? Number(s.speed).toFixed(1) + '×' : s.volume + '%'; };
  const pick = (k, v, name, on, more) => '<div class="gf-cv-tab' + (on ? ' is-on' : '') + '"><button type="button" role="menuitemradio" aria-checked="' + on + '" data-cv-set="' + k + '" data-v="' + esc(v) + '"><span>' + esc(name) + '</span>' + (on ? '<i aria-hidden="true">✓</i>' : '') + '</button>' + (more || '') + '</div>';
  function popHTML() {
    if (!V.pop || !V.set) return '';
    const s = V.set;
    const slider = (k, name, min, max, step, ends) => '<div class="gf-cv-box"><label for="gfCvR">' + name + ': <span id="gfCvRv">' + val(k) + '</span></label><input type="range" id="gfCvR" data-cv-range="' + k + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + s[k] + '"><div><span>' + ends[0] + '</span><span>' + ends[1] + '</span></div></div>';
    const sub = V.sub === 'voice' ? '<div class="gf-cv-list" id="gfCvList" role="menu" aria-label="Voice">' + ((s.voiceModels || []).length > 1 ? '<small>Voice model</small>' + s.voiceModels.map((m) => pick('voiceModel', m.id, m.name, m.id === s.voiceModel)).join('') + '<small>Voice</small>' : '') +
        s.voices.map((v) => pick('voice', v.id, v.name, v.id === s.voice, '<button type="button" class="gf-cv-play" data-cv-play="' + esc(v.id) + '" aria-label="Play a sample of ' + esc(v.name) + '">▶</button>')).join('') + '</div>'
      : V.sub === 'speed' ? slider('speed', 'Speaking speed', s.speeds[0], s.speeds[1], 0.1, [s.speeds[0] + '×', s.speeds[1] + '×']) : V.sub === 'volume' ? slider('volume', 'Volume', 0, 100, 1, ['0', '100%']) : '';
    return '<div class="gf-cv-pop" id="gfCvPop">' + sub + '<div class="gf-cv-tabs" role="menu" aria-label="Voice options">' + [['voice', 'Voice'], ['speed', 'Speed'], ['volume', 'Volume']].map(([k, n]) => '<div class="gf-cv-tab' + (V.sub === k ? ' is-on' : '') + '"><button type="button" role="menuitem" aria-haspopup="true" aria-expanded="' + (V.sub === k) + '" data-cv-sub="' + k + '"><span>' + n + '</span><em>' + esc(val(k)) + '</em><i aria-hidden="true">‹</i></button></div>').join('') + '</div></div>';
  }
  function drawPop() {
    const host = document.getElementById('gfCvPops'); if (!host) return;
    const at = (document.getElementById('gfCvList') || {}).scrollTop || 0;
    host.innerHTML = popHTML();
    const l = document.getElementById('gfCvList'); if (l) { if (at) l.scrollTop = at; else { const on = l.querySelector('.is-on [data-cv-set="voice"]'); if (on) l.scrollTop = Math.max(0, on.parentElement.offsetTop - 90); } }
    const b = document.getElementById('gfCvOpt'); if (b) b.setAttribute('aria-expanded', String(V.pop));
    const line = document.getElementById('gfCvLine'); if (line) line.style.visibility = V.pop ? 'hidden' : ''; // (the pills are over it)
  }
  function pop() { V.pop = !V.pop; V.sub = ''; drawPop(); if (V.pop) Promise.resolve(D.voice.settings()).then((s) => { V.set = s; drawPop(); }, () => {}); }
  const shutPop = () => { if (!V.pop) return false; V.pop = false; V.sub = ''; drawPop(); return true; };
  async function save(patch) { V.set = { ...V.set, ...patch }; const s = await Promise.resolve(D.voice.save(patch)).catch(() => null); if (s && Array.isArray(s.voices)) V.set = s; }
  const voice = {
    on: () => V.on,
    onChange: (f) => changed.push(f),
    row: () => '<div class="gf-cv-wave" id="gfCvWave" aria-hidden="true">' + V.bars.map((h) => '<i style="height:' + bar(h) + '"></i>').join('') + '</div><span class="gf-cv-word" id="gfCvWord" role="status">' + V.word + '</span><div id="gfCvPops">' + popHTML() + '</div>' +
      '<button type="button" class="cd-vbtn gf-cv-b" id="gfCvOpt" data-cv="opt" aria-haspopup="true" aria-expanded="' + V.pop + '" aria-label="Voice options" data-tip="Voice options">' + OPT_IC + '</button>' +
      '<button type="button" class="cd-vbtn gf-cv-mute" id="gfCvMute" data-cv="mute" aria-pressed="' + V.muted + '" aria-label="' + (V.muted ? 'Unmute' : 'Mute') + '" data-tip="' + (V.muted ? 'Unmute' : 'Mute') + '">' + MIC(V.muted) + '</button>',
    end: () => '<button type="button" class="cd-vbtn gf-cv-end" id="gfCvEnd" data-cv="stop" aria-label="End voice mode" data-tip="End voice mode"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>',
    line: () => '<div class="gf-cv-line" id="gfCvLine">' + lineIn() + '</div>',
    async start() {
      if (V.on || V.busy) return;
      V.busy = true;
      try {
        await quietDictation(); await mateHush(); // (one user of the microphone at a time)
        const r = await Promise.resolve(one.voice('start')).catch(() => null);
        if (r && r.on) turned(true); else if (r && r.error) tip(r.error);
      } finally { V.busy = false; }
    },
    stop: () => { Promise.resolve(one.voice('stop')).catch(() => {}); turned(false); },
  };
  function tip(text) { const f = document.querySelector('#gfApp .cd-compose'); if (!f) return; const t = document.createElement('span'); t.className = 'cd-vmode-tip'; t.setAttribute('role', 'status'); t.textContent = text; f.appendChild(t); setTimeout(() => t.remove(), 3500); }
  /** A dictation going on (here, or in split view's other pane) stops, its words kept in its box. */
  async function quietDictation() {
    const ws = [window]; for (const f of document.querySelectorAll('iframe')) { try { if (f.contentWindow.gfDictation) ws.push(f.contentWindow); } catch (e) { /* not ours */ } }
    for (const w of ws) { try { if (w.gfDictation && w.gfDictation.active()) await Promise.race([w.gfDictation.stop(), new Promise((ok) => setTimeout(ok, 1500))]); } catch (e) { /* gone */ } }
  }
  function turned(on) {
    if (V.on === on) return;
    Object.assign(V, { on, word: 'Listening', muted: false, who: '', text: '', note: '', bars: new Array(64).fill(3), pop: false, sub: '' });
    changed.forEach((f) => f());
  }
  function paintVoice() {
    const $ = (id) => document.getElementById(id), w = $('gfCvWave'); if (!w) return;
    for (let i = 0; i < w.children.length; i++) w.children[i].style.height = bar(V.bars[i] || 3);
    if ($('gfCvWord').textContent !== V.word) $('gfCvWord').textContent = V.word;
    const m = $('gfCvMute'), on = String(V.muted);
    if (m.getAttribute('aria-pressed') !== on) { m.setAttribute('aria-pressed', on); m.setAttribute('aria-label', V.muted ? 'Unmute' : 'Mute'); m.dataset.tip = V.muted ? 'Unmute' : 'Mute'; m.innerHTML = MIC(V.muted); }
    const l = $('gfCvLine'), h = lineIn(); if (l && l.dataset.h !== h) { l.innerHTML = h; l.dataset.h = h; l.scrollTop = l.scrollHeight; }
  }
  if (one.onVoice) one.onVoice((v) => {
    if (!v || !v.on) { turned(false); return; }
    turned(true);
    for (const k of ['word', 'who', 'text', 'note']) if (typeof v[k] === 'string') V[k] = v[k];
    V.muted = v.muted === true; if (Array.isArray(v.bars)) V.bars = v.bars.map(Number);
    paintVoice();
  });
  document.addEventListener('mousedown', (e) => { if (e.target.closest && e.target.closest('[data-cv], .gf-cv-pop button')) e.preventDefault(); }); // (the box keeps its cursor)
  document.addEventListener('click', (e) => {
    if (!V.on || !e.target.closest) return;
    const c = (s) => e.target.closest(s), sub = c('[data-cv-sub]'), set = c('[data-cv-set]'), play = c('[data-cv-play]');
    if (sub) { V.sub = V.sub === sub.dataset.cvSub ? '' : sub.dataset.cvSub; drawPop(); return; }
    if (set) { save({ [set.dataset.cvSet]: set.dataset.v }); drawPop(); return; }
    if (play) { Promise.resolve(one.voice('sample', play.dataset.cvPlay)).catch(() => {}); return; }
    if (c('.gf-cv-pop')) return;
    const b = c('[data-cv]'); if (!b) { shutPop(); return; }
    if (b.dataset.cv === 'opt') pop();
    else if (b.dataset.cv === 'stop') voice.stop(); else { V.muted = !V.muted; paintVoice(); Promise.resolve(one.voice('mute', V.muted)).catch(() => {}); }
  });

  document.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.cvRange; if (!k || !V.set) return; const v = Number(e.target.value); save({ [k]: v }); const t = document.getElementById('gfCvRv'), em = document.querySelector('[data-cv-sub="' + k + '"] em'); if (t) t.textContent = val(k); if (em) em.textContent = val(k); });
  // (Esc closes the open list only: it doesn't also stop Coder's job.)
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && V.on && shutPop()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // Where the squares are, so the voice view has them at the same place on the screen.
  let told = '';
  function tellSquares() {
    const f = nav.firstElementChild && nav.firstElementChild.getBoundingClientRect();
    if (!f || !f.width) return;
    const dark = root.dataset.theme === 'dark', k = f.left + ',' + f.top + ',' + f.width + ',' + dark; if (k === told) return;
    told = k; Promise.resolve(one.squares({ x: f.left, y: f.top, w: f.width, dark })).catch(() => {});
  }
  window.addEventListener('resize', tellSquares);
  new MutationObserver(tellSquares).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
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
  const DEL_TEXT = 'This removes what your account has on Go Farther: settings, connectors, plugins, pages and chat records. Chats, memory and files on your computer aren’t touched. This can’t be undone.';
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
    places: PLACES, place: () => now, to, voice,
    /** Something of Coder's was asked for by name (a chat's notification): its side shows. */
    coder: () => { show('coder'); Promise.resolve(one.go('coder')).catch(() => {}); },
    /** The app just opened: the place this account was in last (app.js). The window is not brought to the front for it. */
    begin: (id) => { show(id); Promise.resolve(one.place(id)).then((r) => { if (r && r.place !== id && r.place !== 'screen' && !document.hidden) return one.go(id); }).catch(() => {}); },
    setLook: (v) => { Promise.resolve(one.setLook(v)).catch(() => {}); },
    profile(into) {
      if (!box.isConnected) { Object.assign(T, { tf: null, setup: null, open: '', busy: '', err: '' }); paint(); call(() => one.twoFactor()).then((r) => { T.tf = r; paint(); }); }
      into.append(box);
    },
  };
  draw();
})();
