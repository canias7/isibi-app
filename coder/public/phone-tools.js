// MATE USES THIS PHONE (2026-12-25): the page's part, between the server (src/gloopy-phonetools.mjs) and the app's own plugin
// (coder/mobile: PhoneTools). While Go Farther is open on a phone it asks what a Mate wants of it, does that one thing and answers.
// Also here: the cards for a photo and for what waited while the phone was away, "This phone" in Mate's Settings (on the website:
// the list of your phones), and what comes in from another app's Share, Siri, Shortcuts and the icon's own menu.
//   window.gfPhoneTools.settings(el, call)   draws that part of Settings
(function () {
  'use strict';
  const D = document, A = window.gfPhone || null, C = window.Capacitor || {}, N = (A && C.Plugins && C.Plugins.PhoneTools) || null;
  const ANDROID = !!A && A.platform === 'android';
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const quiet = (p) => p.catch(() => null);
  const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, x) => { try { if (x) localStorage.setItem(k, x); else localStorage.removeItem(k); } catch (e) { /* none */ } } };
  // The things, as Settings shows them: name, what Mate does with it, and for an Android where that differs.
  const THINGS = [
    ['calendar', 'Calendar', 'See, add, change and delete events. Never invites anyone.'],
    ['contacts', 'Contacts', 'Find a person, and add, change or delete one.'],
    ['reminders', 'Reminders', 'See, add, change and tick off reminders.', 'Android has no reminders list. Mate can put an event with an alert in your calendar.'],
    ['alarm', 'Alarms and timers', 'Set one, and cancel the ones Mate set.', 'Set one in your Clock app. Change or cancel it there.'],
    ['location', 'Location', 'Where this phone is, once, when a job needs it.'],
    ['photo', 'Photos', 'Ask you for a photo. You take or pick it yourself.'],
    ['open', 'Maps, calls and messages', 'Open a screen with everything filled in. You press the last button.'],
  ];
  const NEWER = ['contacts.add', 'contacts.change', 'contacts.delete'];
  const OFF = 'gf_phone_off', ME = 'gf_phone_me';
  const off = () => { try { const x = JSON.parse(store.get(OFF) || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
  const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  /** This phone's id and secret, made here and kept only here. */
  function me() {
    let x = null; try { x = JSON.parse(store.get(ME) || 'null'); } catch (e) { x = null; }
    if (!x || !/^[a-f0-9]{16}$/.test(x.id) || !/^[a-f0-9]{64}$/.test(x.key)) { x = { id: hex(8), key: hex(32) }; store.set(ME, JSON.stringify(x)); }
    return x;
  }
  let api = null, phone = null, busyTill = 0, timer = 0, due = 0, beating = false, again = false, none = 0;
  /** What the phone lets the app use now: { things: { calendar: "on" | "ask" | "denied" | "no" }, name }. */
  async function look() { const r = N ? await quiet(N.state()) : null; if (r && r.things) phone = { name: String(r.name || ''), app: String(r.app || ''), things: r.things, acts: r.acts && typeof r.acts === 'object' ? r.acts : {} }; return phone; }
  const now = () => Object.fromEntries(THINGS.map(([k]) => { const s = phone && ['on', 'ask', 'denied'].includes(phone.things[k]) ? phone.things[k] : 'no'; return [k, s !== 'no' && off().includes(k) ? 'off' : s]; }));
  const post = (path, body) => (api ? api('/gloopy/phone/' + path, { method: 'POST', body: JSON.stringify({ ...me(), ...body }) }).catch(() => null) : Promise.resolve(null));

  // ── ASKING THE SERVER ── only while the app is open on the screen: every 4 seconds while a Mate works, every 20 otherwise.
  // (A sooner one already waiting stays: a switch changed while an ask was on its way is told at once.)
  function next(ms) { const at = Date.now() + ms; if (timer && due <= at) return; clearTimeout(timer); due = at; timer = setTimeout(() => { timer = 0; beat(); }, ms); }
  async function beat() {
    if (!N || !api || D.hidden) return;
    if (beating) { again = true; return; }
    beating = true; again = false;
    try {
      if (!phone || !none) await look();
      if (!phone) return;
      const V = window.GloopyView, r = await post('beat', { platform: A.platform, name: phone.name, app: phone.app, things: now(), acts: Object.keys(phone.acts), chat: (V && V.onScreen && V.onScreen()) || '' });
      if (r && r.status === 200 && r.data) { none = 0; if (r.data.busy) busyTill = Math.max(busyTill, Date.now() + 8000); take(r.data); }
      else if (r && r.status === 403) { store.set(ME, ''); none = 1; } // (this id is another phone's: a new one)
      else none = Math.min(none + 1, 6); // (no Mate for this account, or no network: asked less and less often)
    } finally { beating = false; if (again) next(50); else next(none ? 20000 * 2 ** none : Date.now() < busyTill || doing || jobs.length ? 4000 : 20000); }
  }
  const soon = () => { busyTill = Date.now() + 60000; none = 0; next(1200); };

  // ── DOING WHAT WAS ASKED ── one at a time, each once: the server gives a request to the first that takes it.
  const jobs = [], had = new Set(); let doing = false, card = null, later = [], hidden = new Set();
  function take(d) {
    for (const a of [...(d.mine || []).map((x) => ({ ...x, taken: true })), ...(d.asks || [])]) if (!had.has(a.id)) { had.add(a.id); jobs.push(a); }
    // (A card whose request was taken back, by Stop or its time, goes.)
    if (card && card.ask && !(d.mine || []).some((x) => x.id === card.ask.id)) { const c = card; if (!c.fresh) c.end(null); c.fresh = false; }
    later = (d.later || []).filter((x) => !hidden.has(x.id)); run();
  }
  async function run() {
    if (doing) return; doing = true;
    try { while (jobs.length) await one(jobs.shift()); } finally { doing = false; }
    if (!card && later.length) wait(later[0]);
  }
  const why = (e) => { const c = String((e && (e.code || e.message)) || ''); return ['denied', 'off', 'no', 'gone', 'changed', 'same', 'old', 'repeats', 'guests', 'fixed', 'calendar', 'past', 'ios26', 'clock', 'app', 'place'].includes(c) ? c : 'failed'; };
  async function one(a, fromCard) {
    if (!a.taken) {
      let t = null;
      // (A moment without the network, 2026-12-26: asked again, or the request was dropped here and Mate waited for nothing.)
      for (let i = 0; i < 4; i++) { t = await post('take', { ask: a.id, ...(fromCard ? { later: true } : {}), ...(i ? { again: true } : {}) }); if (t && t.status && t.status < 500 && t.status !== 429) break; if (i < 3) await new Promise((ok) => setTimeout(ok, 1000 * (i + 1))); }
      if (!t || t.status !== 200) { if (fromCard) A.toast('That request is over.'); return; }
    }
    let body;
    try { body = { result: a.act === 'photo.ask' ? await photo(a) : await act(a, fromCard) }; } catch (e) { body = { error: e && e.declined ? 'declined' : why(e) }; }
    if (body.result === null) return; // (taken back meanwhile)
    // (The answer is what tells Mate it is done, so a lost one is sent again.)
    let told = false;
    for (let i = 0; i < 4; i++) { const r = await post('answer', { ask: a.id, ...body }); if (r && r.status && r.status < 500 && r.status !== 429) { told = r.status === 200; break; } await new Promise((ok) => setTimeout(ok, 1500 * (i + 1))); }
    if (fromCard) A.toast(body.error ? 'That did not work.' : told ? 'Done. ' + who(a) + ' will go on.' : 'Done on this phone, but ' + who(a) + ' did not hear of it.', '', null, !body.error && told);
    else if (!told && a.act === 'photo.ask' && !body.error) A.toast('That photo did not reach ' + who(a) + '.');
    if (body.error === 'denied') A.toast('This phone does not let Go Farther use that.', 'Open Settings', () => quiet(N.openSettings()));
    soon();
  }
  async function act(a) {
    const thing = a.act.split('.')[0]; await look();
    let s = now()[thing]; if (s === 'no') throw { code: 'no' }; if (s === 'off') throw { code: 'off' };
    if (s === 'denied') throw { code: 'denied' };
    // (What came later, 2026-12-27: the app says what it can do of it and whether the phone lets it. An app that doesn't is older.)
    if (NEWER.includes(a.act)) { const x = phone.acts[a.act]; if (!x) throw { code: 'old' }; if (x === 'denied') throw { code: 'denied' }; if (x === 'ask') s = 'ask'; }
    // The phone's own question, the first time something of that kind is wanted; it may take a while to answer.
    if (s === 'ask') { await post('more', { ask: a.id }); const r = await N.allow(NEWER.includes(a.act) ? { thing, act: a.act } : { thing }); await look(); if (!r || r.state !== 'on') throw { code: 'denied' }; }
    return (await N.act({ act: a.act, args: a.args || {} })) || {};
  }

  // ── CARDS ── one at a time: the gray ask card (ask-card.css), at the end of that Mate's chat (coder.js draws it there: `card` below). With another
  // chat or the list on the screen it stands over that, never over the message box. (2026-12-31)
  const words = (s) => { const t = String(s || ''); return t.charAt(0).toUpperCase() + t.slice(1); };
  const PIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.7" cy="10" r="1.6"/><path d="M4 17.5l5-4.5 3.4 3 3.3-3.3 4.8 4.6"/></svg>';
  const PHONE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>';
  const V = () => window.GloopyView || {}, named = new Map();
  /** The Mate that asks, by its own name. */
  const who = (a) => { const l = (V()._state && V()._state.gloopys) || [], m = l.find((x) => x && x.id === a.chat); return (m && m.name) || named.get(a.chat) || 'Mate'; };
  async function names(a) { if (who(a) !== 'Mate' || named.has(a.chat)) return; const r = await api('/gloopy/chats').catch(() => null); for (const m of (r && r.status === 200 && r.data && Array.isArray(r.data.chats) ? r.data.chats : [])) named.set(m.id, String(m.name || 'Mate')); put(); }
  const html = (c) => { const n = who(c.a), q = c.o.title(n); return '<div class="gf-askc is-live gf-pt" role="group" data-who="' + esc(n) + '" aria-label="' + esc(q) + '"><div class="gf-askc-h"><span class="gf-askc-ic" aria-hidden="true">' + c.o.ic + '</span><b class="gf-askc-q">' + esc(q) + '</b></div>' +
    (c.busy || c.o.text ? '<p class="gf-askc-l"' + (c.busy ? ' role="status"' : '') + '>' + esc(c.busy || c.o.text) + '</p>' : '') + (c.bad ? '<p class="gf-askc-err" role="alert">' + esc(c.bad) + '</p>' : '') +
    '<div class="gf-askc-b"><button type="button" class="gf-askc-no" data-k="no"' + (c.busy ? ' disabled' : '') + '>Not now</button><button type="button" class="gf-askc-yes" data-k="yes"' + (c.busy ? ' disabled' : '') + '>' + esc(c.o.yes) + '</button></div></div>'; };
  let over = null, drew = '', tick = 0;
  const inChat = () => { const e = D.querySelector('#gfGloopyApp .cd-thread .gf-pt'); return !!e && e.getClientRects().length > 0; };
  /** The card where it belongs now: drawn again when what it says or the chat on the screen changed. */
  function put(first) {
    if (!card) { clearInterval(tick); tick = 0; if (over) { over.remove(); over = null; } if (drew) { drew = ''; if (V().redraw) V().redraw(); } return; }
    if (!tick) tick = setInterval(put, 400);
    const at = V().onScreen ? V().onScreen() : '', h = html(card), key = at + '|' + h;
    if (key !== drew) { drew = key; if (V().redraw) V().redraw(first === true && at === card.a.chat); }
    if (at === card.a.chat && inChat()) { if (over) { over.remove(); over = null; } return; }
    if (!over) { over = D.createElement('div'); over.className = 'gf-pt-float'; D.body.append(over); }
    if (over.dataset.h !== h) { over.dataset.h = h; over.innerHTML = h; }
    const box = [...D.querySelectorAll('.cd-composewrap')].filter((e) => e.getClientRects().length && !e.closest('[inert]')).map((e) => e.getBoundingClientRect().top).filter((y) => y > 120 && y < innerHeight).sort((x, y) => x - y)[0];
    over.style.bottom = box ? Math.round(innerHeight - box + 10) + 'px' : '';
  }
  D.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.gf-pt [data-k]'), c = card; if (!b || !c || c.busy) return; if (b.dataset.k === 'no') c.end(false); else if (c.o.go) c.o.go(c); else c.end(true); });
  function show(a, o) {
    if (card) card.end(null);
    return new Promise((ok) => {
      const c = { a, ask: o.ask || null, fresh: true, o, busy: '', bad: '', end: (v) => { if (card === c) { card = null; put(); } ok(v); } };
      card = c; put(true); names(a);
    });
  }
  /** What waited while the phone was away: done only when the person says so. */
  async function wait(a) {
    const yes = await show(a, { ic: PHONE, title: (n) => n + ' wanted to do this while your phone was away', text: words(a.words), yes: 'Do it now' });
    if (yes === null) return; // (another card took its place: it comes back after that one)
    hidden.add(a.id); later = later.filter((x) => x.id !== a.id);
    if (yes) { had.add(a.id); await one(a, true); } else if (yes === false) await post('decline', { ask: a.id });
    if (!card && later.length) wait(later[0]);
  }
  /** A photo: the phone's own camera or picker, opened by the person's press; made smaller here, before it leaves the phone. */
  async function photo(a) {
    const got = await show(a, { ask: a, ic: PIC, title: (n) => n + ' asks for a photo', text: String((a.args && a.args.why) || ''), yes: 'Choose a photo', go: (c) => {
      const i = D.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.hidden = true; i.id = 'gfPtFile';
      const old = D.getElementById('gfPtFile'); if (old) old.remove();
      i.onchange = async () => { const f = i.files && i.files[0]; i.remove(); if (!f) return; c.busy = 'Sending the photo…'; c.bad = ''; put(); const p = await smaller(f); c.busy = ''; if (p) c.end(p); else { c.bad = 'That photo could not be read. Pick another one.'; if (card === c) put(); } };
      D.body.append(i); i.click();
    } });
    if (got === false) throw { declined: true };
    return got ? { photo: got } : null;
  }
  async function smaller(f) {
    try {
      // (As data: the page's own rules load no picture from a blob: address.)
      const im = new Image(); im.src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); }); await im.decode();
      for (const [side, q] of [[2000, .85], [1400, .75], [900, .6]]) {
        const k = Math.min(1, side / Math.max(im.naturalWidth, im.naturalHeight)), c = D.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
        const s = c.toDataURL('image/jpeg', q); if (/^data:image\/jpeg;base64,/.test(s) && s.length < 3900000) return s;
      }
    } catch (e) { /* not a picture the phone can read */ }
    return '';
  }

  // ── FROM OTHER APPS ── a share, Siri, a shortcut, the icon's menu. What was shared goes in a Mate's box and the person sends it;
  // only a question spoken or typed into the person's own Siri or Shortcuts (`send`, which the iPhone's app alone can say) goes by itself.
  let taking = false;
  async function intake() {
    if (!N || !api || taking) return; taking = true;
    try {
      const r = await quiet(N.intake()), l = (r && Array.isArray(r.items) ? r.items : []).slice(0, 5);
      for (const x of l) await bring(x);
    } finally { taking = false; }
  }
  const blobOf = (f) => { const s = atob(String(f.data || '')), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); const n = String(f.name || 'file'), end = (/\.\w{1,10}$/.exec(n) || [''])[0]; return new File([b], n.length > 120 ? n.slice(0, 120 - end.length) + end : n, { type: String(f.type || 'application/octet-stream') }); };
  async function bring(x) {
    const V = window.GloopyView, r = await api('/gloopy/chats').catch(() => null), mates = r && r.status === 200 && r.data && Array.isArray(r.data.chats) ? r.data.chats : [];
    if (!V || !V.give || !mates.length) { A.toast(r && r.status ? 'Mate is not on for this account yet.' : 'That did not reach Mate. Check your connection and share it again.'); return; }
    let files = []; try { files = (Array.isArray(x.files) ? x.files : []).slice(0, 10).map(blobOf); } catch (e) { files = []; }
    const text = String(x.text || '').slice(0, 20000), named = mates.find((m) => m.id === x.mate);
    const to = named || (mates.length === 1 || x.kind !== 'share' ? mates.find((m) => m.id === 'gloopy-main') || mates[0] : await pick(mates));
    if (!to) return;
    if (window.gfPick) window.gfPick('gloopy');
    // (On a phone's width the list may be what shows: the chat comes in front of it.)
    window.dispatchEvent(new CustomEvent('gf:side', { detail: false }));
    const ok = await V.give(to.id, { text, files, send: x.kind === 'ask' && x.send === true && ANDROID === false && !!text });
    if (!ok) A.toast('That did not reach Mate. Try again.'); else if (x.left > 0) A.toast(files.length >= 10 ? 'Only 10 files come over at once. ' + x.left + ' stayed behind.' : x.left === 1 ? 'One file was too large to bring over.' : x.left + ' files were too large to bring over.');
    else if (text.length >= 20000) A.toast('The text was very long: its first 20,000 characters came over.');
  }
  /** Which Mate, when there are several: a list from the bottom, as the phone's others (phone-view.js), with their faces. */
  function pick(mates) {
    return new Promise((ok) => {
      const el = D.createElement('div'); el.className = 'ph-veil gf-pt-over'; const face = (m) => (window.gloopyHTML ? window.gloopyHTML(32, ((m.look && m.look.shape) || 'drip') + ' ' + (window.gloopyTint ? window.gloopyTint(m.look) : '')) : ''); const end = (v) => { el.remove(); D.removeEventListener('keydown', key, true); ok(v); }, key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(null); } };
      el.innerHTML = '<div class="ph-sheet gf-pt-sheet" role="dialog" aria-modal="true" aria-label="Give it to"><span class="ph-grab" aria-hidden="true"></span><b>Give it to</b><div class="gf-pt-list">' + mates.map((m) => '<button type="button" data-m="' + esc(m.id) + '"><span class="ph-ico" aria-hidden="true">' + face(m) + '</span><span>' + esc(m.name || 'Mate') + '</span></button>').join('') + '</div><button type="button" class="gf-pt-no" aria-label="Close">Cancel</button></div>';
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) end(mates.find((m) => m.id === b.dataset.m)); else if (e.target === el || e.target.closest('.gf-pt-no')) end(null); });
      D.addEventListener('keydown', key, true); D.body.append(el);
    });
  }

  // ── "THIS PHONE" IN SETTINGS ──
  let list = null, bad = '';
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? Math.max(1, m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) === 1 ? 'yesterday' : Math.round(m / 1440) + ' days ago'; };
  const row = (t, s, right) => '<div class="cd-gset-row"><span class="cd-gset-what"><b>' + esc(t) + '</b>' + (s ? '<small>' + esc(s) + '</small>' : '') + '</span>' + right + '</div>';
  async function settings(el, call) {
    const mine = N ? me().id : '';
    const paint = () => {
      if (!el.isConnected) return;
      const things = N && phone ? now() : null, others = (list || []).filter((p) => p.id !== mine);
      const said = { on: 'Allowed', ask: 'This phone asks you the first time', denied: 'Not allowed in this phone’s settings', off: 'Off for Mate' };
      el.innerHTML = (A ? '<p class="gls-sub">What your Mates may use on this phone, while Go Farther is open on it. What they find goes into that chat and to the outside AI service that answers there.</p>' + (!N ? '<p class="gls-sub" role="status">Update Go Farther on this phone to use this.</p>' : !things ? '<p class="gls-sub" role="status">Loading…</p>'
        : '<div class="cd-gset-card gf-pt-set">' + THINGS.map(([k, name, hint, droid]) => { const s = things[k], no = s === 'no', free = k === 'photo' || k === 'open' || (ANDROID && k === 'alarm'); return '<label class="cd-gset-row"><span class="cd-gset-what"><b>' + esc(name) + '</b><small>' + esc(no && k === 'alarm' && !ANDROID ? 'Needs iOS 26 or newer.' : k === 'contacts' && !NEWER.every((x) => phone.acts[x]) ? 'Find a person’s number or email. Update the app to add and change them.' : ANDROID && droid ? droid : hint) + '</small>' + (no ? '<small class="gf-pt-st">Not on this phone</small>' : free && s !== 'off' ? '' : '<small class="gf-pt-st' + (s === 'denied' ? ' is-bad' : '') + '">' + said[s] + '</small>') 
          + (s === 'denied' ? '<button type="button" class="cd-gset-pill" data-pt-open>Open Settings</button>' : s === 'ask' ? '<button type="button" class="cd-gset-pill" data-pt-allow="' + k + '">Allow</button>' : '') + '</span>' + (no ? '' : '<input type="checkbox" role="switch" class="cd-gset-tog" data-pt="' + k + '"' + (s === 'off' ? '' : ' checked') + ' aria-label="' + esc(name) + '">') + '</label>'; }).join('') + '</div>') : '')
        + (list ? (others.length ? '<section>' + (A ? '<h3 class="cd-gset-sl">Your other phones</h3>' : '') + '<div class="cd-gset-card">' + others.map((p) => { const on = THINGS.filter(([k]) => p.things && ['on', 'ask'].includes(p.things[k])).map((t) => t[1]); return row(p.name, (p.open ? 'Go Farther is open on it now' : 'Last open ' + ago(p.seen)) + (on.length ? ' · ' + on.join(', ') : ' · Everything is off'), '<button type="button" class="cd-gset-pill" data-pt-gone="' + esc(p.id) + '" aria-label="Remove ' + esc(p.name) + '">Remove</button>'); }).join('') + '</div>' + (A ? '' : '<p class="gls-sub">What a Mate may use is switched on and off on the phone itself, in the same place.</p>') + '</section>'
          : A ? '' : '<p class="gls-sub">Your Mates can use a phone’s calendar, contacts, alarms and more. Sign in to the Go Farther app on your iPhone or Android phone, and it shows here.</p>')
          : bad ? '<p class="gls-err" role="alert">' + esc(bad) + '</p><button type="button" class="cd-gset-pill" data-pt-again>Try again</button>' : A ? '' : '<p class="gls-sub" role="status">Loading…</p>')
        + (A ? '<p class="gls-sub">To be asked before each use, or to never allow one, use Permissions.</p>' : '');
    };
    const read = async () => { bad = ''; const r = await call('/gloopy/phone').catch(() => null); if (r && r.status === 200 && r.data && Array.isArray(r.data.phones)) list = r.data.phones; else if (!list) bad = r && r.data && r.data.paused ? r.data.error : 'Your phones could not be read.'; paint(); };
    el.onchange = (e) => { const k = e.target.dataset && e.target.dataset.pt; if (!k) return; e.stopPropagation(); const l = off().filter((x) => x !== k); if (!e.target.checked) l.push(k); store.set(OFF, l.length ? JSON.stringify(l) : ''); paint(); const b = el.querySelector('[data-pt="' + k + '"]'); if (b) b.focus(); none = 0; next(300); };
    el.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation(); // (a press inside a row is not its switch's)
      if (b.hasAttribute('data-pt-open')) quiet(N.openSettings());
      else if (b.hasAttribute('data-pt-again')) { bad = ''; paint(); read(); }
      else if (b.dataset.ptAllow) { b.disabled = true; await quiet(N.allow({ thing: b.dataset.ptAllow })); await look(); paint(); none = 0; next(300); }
      else if (b.dataset.ptGone) { b.disabled = true; const r = await call('/gloopy/phone/' + b.dataset.ptGone, { method: 'DELETE' }).catch(() => null); if (r && r.status === 200) list = (list || []).filter((p) => p.id !== b.dataset.ptGone); else b.disabled = false; paint(); }
    };
    paint(); if (N) { await look(); paint(); } await read();
    // (Back from the phone's own settings: read again.)
    if (N) { const back = async () => { if (!el.isConnected) { D.removeEventListener('visibilitychange', back); return; } if (!D.hidden) { await look(); paint(); } }; D.addEventListener('visibilitychange', back); }
  }
  // (`card(chat)`: the card that waits in that chat, for coder.js to draw at its end, or ''.)
  window.gfPhoneTools = { settings, title: A ? 'This phone' : 'Your phone', card: (chat) => (card && chat && card.a.chat === chat ? html(card) : '') };

  // ── STARTING ── once someone is signed in (gfPhone.start); on signing out this phone leaves the account's list first.
  if (!N) return;
  const start0 = A.start, sent0 = A.messageSent, out0 = A.signingOut, gone0 = A.signedOut;
  A.start = (call) => { if (!api) { api = call; next(800); setTimeout(intake, 1200); } return start0(call); };
  A.messageSent = () => { soon(); return sent0(); };
  A.signingOut = async () => { await Promise.race([post('leave', {}), new Promise((ok) => setTimeout(ok, 3000))]); forget(); return out0(); };
  A.signedOut = () => { forget(); return gone0(); };
  function forget() { api = null; clearTimeout(timer); timer = 0; store.set(ME, ''); store.set(OFF, ''); jobs.length = 0; later = []; if (card) card.end(null); quiet(Promise.resolve().then(() => N.mates({ list: [] }))); }
  D.addEventListener('visibilitychange', () => { if (!D.hidden) { none = 0; next(300); setTimeout(intake, 300); } });
  try { N.addListener('intake', () => intake()); } catch (e) { /* an older app */ }
  // (The Mates' names, for Siri and Shortcuts to choose from.)
  window.addEventListener('gf:mates', (e) => quiet(Promise.resolve().then(() => N.mates({ list: (Array.isArray(e.detail) ? e.detail : []).slice(0, 30).map((m) => ({ id: String(m.id), name: String(m.name || 'Mate').slice(0, 60) })) }))));
})();
