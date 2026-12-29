// THE PERSON'S ACCOUNT ON THE PAGE (2026-12-26): the card over the name at the bottom left (a computer) and the panel under the name on the
// profile (a phone), with Business and Personal; Settings' list, General, Help and Team; and the month's use, in the card and under the tabs
// of a phone. Each row opens the page it has already: coder.js (window.CoderPage.open), team-pages.js, plans.js.
//
//   gfAccount.show(key)       one of its own pages of Settings: set (the list, a phone's), general, help, set-team
//   gfAccount.card(from)      the card opens or closes; false on a phone, which has a page for it
//   gfAccount.sheet()         Business and Personal, from the bottom of a phone
//   gfAccount.meter(title)    the month's use as drawn everywhere; '' while plans are off
//   gfAccount.team()          the team's people and bill as its admin sees them, once asked for; null
//   gfAccount.openSeat(uid, team)   somebody else's row was pressed: their place, read only (seat-view.js) → '' or what went wrong
(function () {
  'use strict';
  /** Where people write to for help. Empty: no Contact support row anywhere. */
  const SUPPORT_ADDRESS = '';
  const D = document, $ = (id) => D.getElementById(id), T = () => window.gfTeam, desk = window.gofartherDesktop, UA = navigator.userAgent || '';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const phone = () => !!(window.gfPhoneUI && window.gfPhoneUI.on()), inApp = /GoFartherApp\//.test(UA), PAGE = () => window.CoderPage;
  const IC = {
    team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.8 20c0-3.6 2.7-5.8 6.2-5.8s6.2 2.2 6.2 5.8M15.8 4.9a3.5 3.5 0 0 1 0 6.2M17.5 14.6c2.3.7 3.7 2.7 3.7 5.4"/>',
    use: '<path d="M4 15.5a8 8 0 1 1 16 0M12 15.5l3.5-4.5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.5a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2.9-1.2 1.8M12 16.5v.01"/>', out: '<path d="M14 4H6v16h8M10 12h10M16.5 8.5L20 12l-3.5 3.5"/>',
    share: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><path d="M16.5 13.5v6M13.5 16.5h6"/>', sw: '<rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="16" cy="12" r="2.6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', log: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', hand: '<path d="M4 8.5h15M15.5 5l3.5 3.5L15.5 12M20 15.5H5M8.5 12L5 15.5 8.5 19"/>',
    star: '<path d="M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z"/>', card: '<path d="M3.5 6h17v12h-17zM3.5 10h17"/>', doc: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4M10 12h5M10 15.5h5"/>', plus: '<path d="M12 5v14M5 12h14"/>', bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5h4"/>',
    sun: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/>', wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3"/>', code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12"/>', set: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/>',
    key: '<circle cx="8.5" cy="12" r="4"/><path d="M12.5 12H21M18 12v3.5"/>', shield: '<path d="M12 3.2l7 2.6v5.4c0 4.6-3 7.8-7 9.6-4-1.8-7-5-7-9.6V5.8z"/>', msg: '<path d="M4.5 5.5h15v10.5h-8.5L7 19.5V16H4.5z"/>', warn: '<path d="M12 4.5L21 19.5H3zM12 10v4.5M12 17v.01"/>',
    book: '<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>', eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    person: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.6-3.9 3.4-6 7-6s6.4 2.1 7 6"/>', undo: '<path d="M4 9h11a5 5 0 0 1 0 10h-4M8 5L4 9l4 4"/>', x: '<path d="M7 7l10 10M17 7L7 17"/>', go: '<path d="M9 5l7 7-7 7"/>', up: '<path d="M5 15l7-7 7 7"/>', down: '<path d="M6 9l6 6 6-6"/>', ok: '<path d="M6 12.5l4 4L18 8"/>',
  };
  const icon = (n, s, w) => '<svg width="' + (s || 21) + '" height="' + (s || 21) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[n] || '') + '</svg>';
  const CHAIR = '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="27" y="8" width="46" height="42" rx="12"/><rect x="25" y="60" width="50" height="18" rx="9"/><path d="M10 44v30M90 44v30M50 80v11M34 92h32"/></svg>';

  // ── ROWS ── [key, icon, name, value, { attr, plain, href, note }]; a group of them is one grey box.
  const row = ([k, i, name, value, o = {}]) => { const tag = o.href ? 'a' : 'button'; return '<' + tag + ' class="ac-row" ' + (o.href ? 'href="' + esc(o.href) + '" target="_blank" rel="noopener"' : 'type="button"') + ' ' + (o.attr || 'data-ac') + '="' + esc(k) + '"><span class="ac-i">' + icon(i, 21) + '</span><span class="ac-n">' + esc(name) + '</span>' + (value ? '<span class="ac-v">' + esc(value) + '</span>' : '') + (o.plain ? '' : icon('go', 16, 2.2)) + '</' + tag + '>'; };
  const group = (rows) => { const l = rows.filter(Boolean); return l.length ? '<div class="ac-group">' + l.map(row).join('') + '</div>' : ''; };

  // ── WHAT IS KNOWN ──
  const boss = () => { const m = T() && T().mine(); return !!m && !m.stop && m.role === 'owner'; }, plans = () => !!(window.gfPlan && window.gfPlan.on());
  const list = () => { const l = T() && T().list; return l && l.on ? l : null; }, me = () => (window.gfProfile ? window.gfProfile.get() : { name: 'You', email: '' });
  const hasMates = () => { const t = D.querySelector('.gf-tab[data-agent="gloopy"]'); return !!t && !t.hidden; };
  const SEEN = new Map(); // (a team as its admin sees it: { v, at })
  const seen = (id) => (SEEN.get(id) || {}).v || null;
  async function ask(id) { const had = SEEN.get(id); if (had && Date.now() - had.at < 20000) return; SEEN.set(id, { v: had && had.v, at: Date.now() }); const r = await T().call('/' + id); if (r.status === 200 && r.data && Array.isArray(r.data.people)) SEEN.set(id, { v: r.data, at: Date.now() }); again(); }

  // ── SETTINGS' PAGES ──
  let page = null, vals = {};
  const theme = () => (window.gfTheme && window.gfTheme.get() === 'dark' ? 'Dark' : window.gfTheme && window.gfTheme.get() === 'system' ? 'System' : 'Light');
  const version = () => { const m = /GoFarther(?:Desktop|App)\/(\d[\w.]*)/.exec(UA); return m ? 'Version ' + m[1] : ''; };
  const oldApp = !window.gfOne && !!(desk && desk.voice), lookElsewhere = oldApp && typeof desk.voice.look === 'function';
  const PAGES = {
    set: () => group([boss() ? ['set-team', 'team', 'Team'] : null, plans() && window.gfPlan.sells && window.gfPlan.sells() ? ['billing', 'card', 'Billing'] : null, plans() ? ['plan', 'use', 'Usage'] : null]) + group([['general', 'gear', 'General']]) + group([['help', 'help', 'Help']]) + (oldApp ? '' : group([['out', 'out', 'Sign out', '', { plain: 1 }]])),
    general: () => { const m = T() && T().mine(); return group([['notifications', 'bell', 'Notifications', vals.bell], lookElsewhere ? null : ['appearance', 'sun', 'Appearance', theme()], ['voice', 'wave', 'Voice']]) + group([hasMates() || vals.mates ? ['mate-settings', 'set', 'Mate settings'] : null, ['settings', 'code', 'Coder settings']]) +
      group([oldApp ? null : ['two-step', 'key', 'Two-step sign-in', vals.two], m && !m.stop && m.role !== 'owner' ? ['team-you', 'eye', 'You and this team'] : null, ['privacy', 'shield', 'Privacy Policy', '', { href: '/privacy' }], ['terms', 'doc', 'Terms of Service', '', { href: '/terms' }]]) + (oldApp ? '' : group([['delete-account', 'bin', 'Delete account']])); },
    help: () => group([['guide', 'book', 'Guide', '', { href: '/docs' }]]) + group([SUPPORT_ADDRESS ? ['support', 'msg', 'Contact support', '', { href: 'mailto:' + SUPPORT_ADDRESS }] : null, ['report', 'warn', 'Report a problem']]) + (version() ? '<p class="ac-ver">' + esc(version()) + '</p>' : ''),
  };
  function draw() {
    if (!page || !page.box.isConnected) { page = null; return; }
    const h = PAGES[page.key](); if (page.h === h) return; const f = D.activeElement, k = f && page.box.contains(f) ? f.dataset.ac : ''; page.h = h; page.box.innerHTML = h; const b = k && page.box.querySelector('[data-ac="' + k + '"]'); if (b) b.focus({ preventScroll: true });
  }
  /** What a row says at its right: asked for when the page opens. */
  function values() {
    const put = (k, v) => { if (v && vals[k] !== v) { vals[k] = v; draw(); } }, A = window.Auth || {};
    if (window.gfNotifyOn) window.gfNotifyOn().then((v) => put('bell', v === null ? '' : v ? 'On' : 'Off'), () => {});
    const two = window.gfOne && desk.one && desk.one.twoFactor ? desk.one.twoFactor() : A.twoFactor && !oldApp ? A.twoFactor.status() : null; if (two) Promise.resolve(two).then((s) => put('two', s && !s.error ? (s.on ? 'On' : 'Off') : ''), () => {});
    if (window.GloopyView && window.GloopyView.there) Promise.resolve(window.GloopyView.there()).then((y) => put('mates', y && 'yes'), () => {});
  }
  async function show(key) {
    if (key === 'set-team') {
      if (T() && T().here && T().here() && !T().list) await T().load(); if (PAGE().hash() !== key) return;
      if (!boss()) return PAGE().open('general', 'replace'); return T().show('set-team');
    }
    const wrap = D.createElement('div'), box = D.createElement('div'); wrap.className = 'cd-sure'; box.className = 'cd-sure-box ac-page'; wrap.append(box);
    const esk = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !D.querySelector('.tm-over, .cd-sure:not(.cd-in-page)')) close(); }, close = () => { D.removeEventListener('keydown', esk); wrap.remove(); };
    D.addEventListener('keydown', esk);
    PAGE().mount(wrap, key, close); page = { key, box, h: '' }; draw(); box.addEventListener('click', press); if (key === 'general') values();
  }
  function press(e) {
    const b = e.target.closest('[data-ac]'); if (!b || b.tagName === 'A') return; const k = b.dataset.ac;
    if (k === 'out') { b.disabled = true; b.querySelector('.ac-n').textContent = 'Signing out…'; if (window.gfSignOut) window.gfSignOut(); return; }
    PAGE().open(k);
  }

  // ── THE MONTH'S USE ── The share of the month's amount that is gone; Mates' and Coder's own parts of it, once the server tells them apart.
  const bar = (n, name, cls) => '<span class="ac-bar' + (cls ? ' ' + cls : '') + '" role="progressbar" aria-label="' + name + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + n + '"><i style="width:' + Math.max(0, Math.min(100, n)) + '%"></i></span>';
  const now = () => (plans() && window.gfPlan.month ? window.gfPlan.month() : null);
  function meter(title) {
    const u = now(); if (!u) return ''; const pct = (x) => Math.round(Number(x) || 0);
    const one = (n, x) => '<div class="ac-part"><span>' + n + '</span>' + bar(pct(x), n) + '<b>' + pct(x) + '%</b></div>';
    return '<div class="ac-use"><div class="ac-ut"><b>' + esc(title || 'This month') + '</b><b>' + u.used + '%</b></div>' + bar(u.used, 'This month', 'is-big') + '<small>Resets ' + (title === null ? '' : 'on ') + esc(u.resets) + '</small>' + (u.split ? one('Mates', u.split.mates) + one('Coder', u.split.coder) : '') + '</div>';
  }

  // ── BUSINESS AND PERSONAL ── both tabs always show; the one there is nothing in yet says how to have it.
  let tab = '', said = '', busy = false; const DONE = '<span class="ac-now" aria-label="In use">' + icon('ok', 15, 2.6) + '</span>';
  const SEAT = (p) => (p.role === 'owner' ? 'Premium (Admin)' : p.kind === 'standard' ? 'Standard' : p.kind === 'premium' || !p.kind ? 'Premium' : ((T().list.prices && T().list.prices.seats) || []).filter((x) => x.id === p.kind).map((x) => x.name)[0] || 'Premium');
  const plain = (n) => '<span class="ac-face" aria-hidden="true">' + esc((String(n || '?')[0] || '?').toUpperCase()) + '</span>';
  const who = (at, pic, name, sub, on, end) => '<button type="button" class="ac-who" data-sw="' + esc(at) + '"' + (on ? ' aria-current="true"' : '') + (busy ? ' disabled' : '') + '>' + pic + '<span class="ac-two"><b>' + esc(name) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (on ? DONE : end || '') + '</button>';
  const missing = (pic, title, sub, to) => '<div class="ac-none"><' + (to ? 'button type="button" data-sw="' + to + '"' : 'div') + ' class="ac-noneb"><span class="ac-big">' + pic + (to ? '<i>' + icon('plus', 17, 2.6) + '</i>' : '') + '</span><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</' + (to ? 'button' : 'div') + '></div>';
  function switchHTML() {
    const L = list(); if (!L) return ''; const here = T().here(), P = me(), biz = (tab || (here ? 'team' : 'own')) === 'team', n = (x) => (x ? '<i class="tm-n" aria-label="' + x + ' waiting for you">' + x + '</i>' : ''), asks = L.teams.reduce((a, t) => a + (t.asks || 0), 0);
    const seg = (k, w, on, end) => '<button type="button" role="tab" id="acTab_' + k + '" aria-selected="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-tab="' + k + '">' + w + (end || '') + '</button>'; let h = '';
    if (biz) {
      const back = (L.deleted || []).map((t) => who('undo:' + t.id, '<span class="ac-face">' + icon('undo', 18) + '</span>', 'Bring back ' + t.name, 'Until ' + T().day(t.until))).join(''), p = L.prices && L.prices.start, sold = (L.prices && L.prices.seats) || [], seats = L.prices && (Number(L.prices.startSeats) || (sold.reduce((a, x) => a + x.cents, 0) === L.prices.startCents ? sold.length : 0)); // (what it starts with: one seat of each kind)
      h = L.teams.map((t) => {
        const own = t.role === 'owner' && !t.stop, v = looks(t) && seen(t.id), mine = { uid: t.uid, name: t.me || P.name, pic: t.pic, role: t.role, kind: t.kind }; if (looks(t)) ask(t.id);
        const people = v ? v.people.filter((x) => own || x.uid === t.uid || x.may) : [mine], face = (x) => (t.id === here && x.pic ? T().face(x, 'ac-face') : plain(x.name));
        return '<section class="ac-team"><h3>' + T().sign(t, 'ac-logo') + '<span>' + esc(t.name) + '</span>' + n(t.asks) + '</h3><div class="ac-list">' + people.map((x) => who((x.uid === t.uid ? 'team:' : 'seat:') + t.id + (x.uid === t.uid ? '' : ':' + x.uid), face(x), x.name, SEAT(x), x.uid === t.uid && t.id === here)).join('') +
          (own ? who('add:' + t.id, '<span class="ac-face ac-chair">' + CHAIR + '</span>', 'Add a seat', '', false, icon('plus', 20, 2)) : '') + '</div></section>';
      }).join('') || (L.make && !inApp ? missing(CHAIR, 'Create a team', L.free || !p ? 'Work together, with one bill' : 'From ' + p.month + ' a month' + (seats > 0 ? ', with ' + seats + (seats === 1 ? ' seat' : ' seats') : ''), 'create') : missing(CHAIR, 'No team yet', 'A team you join shows here'));
      if (back) h += '<div class="ac-list ac-more">' + back + '</div>'; if (L.teams.length && L.make && !inApp) h += '<button type="button" class="ac-link" data-sw="create">Create a team</button>';
    } else h = L.personal === false ? (inApp ? missing(icon('person', 56, 1.5), 'No personal account', '') : missing(icon('person', 56, 1.5), 'Create personal account', '', 'personal'))
      : '<div class="ac-list">' + who('own', here || !window.gfProfile ? plain(here ? (window.Auth && window.Auth.email && window.Auth.email()) || P.name : P.name) : window.gfProfile.avatarHTML('ac-face'), here ? (window.Auth && window.Auth.name && window.Auth.name()) || P.name || P.email || 'Personal' : P.name, (!here && plans() && window.gfPlan.name()) || (L.personal && L.personal.plan) || 'Personal', !here) + '</div>';
    return '<div class="ac-tabs" role="tablist" aria-label="Accounts">' + seg('team', 'Business', biz, biz ? '' : n(asks)) + seg('own', 'Personal', !biz) + '</div>' + (said ? '<p class="ac-said" role="alert">' + esc(said) + '</p>' : '') + '<div class="ac-body" role="tabpanel" aria-labelledby="acTab_' + (biz ? 'team' : 'own') + '">' + h + '</div>';
  }
  const again = () => { if (open) open.draw(); if (window.gfPlan && window.gfPlan.look) window.gfPlan.look(); };
  // ── A TEAMMATE'S PLACE ── for the admin, and a Premium seat where the admin says so; the server decides (`may`).
  const looks = (t) => !t.stop && (t.role === 'owner' || t.kind !== 'standard'), NEXT = 'gf_seat_next';
  const openSeat = async (uid) => (window.gfSeat ? window.gfSeat.open(uid) : 'That can’t be opened just now.');
  /** (Pressed from Personal: the page opened the team first.) */
  function next() { let x = ''; try { x = sessionStorage.getItem(NEXT) || ''; } catch (e) { return; } if (!x || !list()) return; sessionStorage.removeItem(NEXT); const [id, uid] = x.split(':'); if (id === T().here()) openSeat(uid); }
  /** A press in the tabs or the rows under them. (`o`: the card or the panel they are in.) */
  async function pick(e, o) {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; said = ''; o.draw(); const b = o.box.querySelector('[data-tab="' + tab + '"]'); if (b) b.focus(); return; }
    const b = e.target.closest('[data-sw]'); if (!b || busy) return; const [k, id, uid] = b.dataset.sw.split(':'), L = list(), team = L && L.teams.find((x) => x.id === id);
    if (k === 'seat') {
      if (id !== T().here()) { try { sessionStorage.setItem(NEXT, id + ':' + uid); } catch (x) { /* the team opens, without it */ } }
      busy = true; said = ''; o.draw(); said = (id === T().here() ? await openSeat(uid) : await T().go(team)) || ''; busy = false; if (said) o.draw(); else o.close(); return;
    }
    if (k === 'create') { o.close(); return T().business(L.free); } if (k === 'personal') { o.close(); return window.gfPlan && window.gfPlan.show('plans'); }
    if (k === 'add' && id === T().here()) { o.close(); return PAGE().open('team-people'), T().pages.invite(); }
    if ((k === 'team' && id === T().here()) || (k === 'own' && !T().here())) return o.close();
    busy = true; said = ''; o.draw(); said = (await (k === 'undo' ? T().undo(id) : k === 'own' ? T().go(null) : T().go(team, k === 'add' ? '/team/people' : undefined))) || ''; busy = false; o.draw();
  }
  const arrows = (e, o) => { const l = [...o.box.querySelectorAll('[data-tab]')], i = l.indexOf(D.activeElement); if (i < 0 || !/^Arrow(Left|Right)$/.test(e.key)) return; e.preventDefault(); l[1 - i].click(); };

  /** The tab open is a place one is not in now: the use shown is this place's, so not under that one. */
  const elsewhere = () => { const t = T(), at = t && t.here(), L = list(); return !!t && (tab === 'own' ? !!at : tab === 'team' ? !at && !!(L && L.teams.length) : false); };
  // ── THE CARD, on a computer ── over the name at the bottom left; a click beside it or Escape closes it.
  let open = null;
  function card(from) {
    if (phone()) return false; if (open) { open.close(); return true; }
    const box = D.createElement('div'), foot = D.querySelector('.gf-me'); box.className = 'ac-card'; box.id = 'acCard'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Your account'); box.tabIndex = -1; tab = ''; said = '';
    const o = { box, close() { if (open !== o) return; open = null; box.remove(); D.removeEventListener('mousedown', off, true); D.removeEventListener('keydown', key, true); if (foot) foot.classList.remove('is-open'); if (from) { from.setAttribute('aria-expanded', 'false'); if (box.contains(D.activeElement) || D.activeElement === D.body) from.focus({ preventScroll: true }); } },
      draw() {
        const P = me(), m = T() && T().mine(), sw = switchHTML(), f = D.activeElement, k = f && box.contains(f) ? f.dataset.sw || f.dataset.tab || f.dataset.ac : '', y = (box.querySelector('.ac-body') || {}).scrollTop || 0;
        const h = '<div class="ac-top">' + (window.gfProfile ? window.gfProfile.avatarHTML('ac-pic') : plain(P.name)) + '<span class="ac-two"><b>' + esc(P.name) + '</b><small>' + esc(P.email) + '</small></span><button type="button" class="ac-edit" data-ac="' + (m && !m.stop ? 'mine' : 'profile') + '">Edit profile</button></div>' + sw + (now() && !elsewhere() ? '<div class="ac-foot">' + meter(null) + '</div>' : '');
        if (box._h === h) return; box._h = h; box.innerHTML = h; const b = box.querySelector('.ac-body'); if (b) b.scrollTop = y; if (T()) T().faces(box); if (k) { const x = [...box.querySelectorAll('button')].find((z) => (z.dataset.sw || z.dataset.tab || z.dataset.ac) === k); if (x) x.focus({ preventScroll: true }); }
      } };
    const off = (e) => { if (!box.contains(e.target) && !(e.target.closest && e.target.closest('#gfEmail, #gfMeAv, .tm-over'))) o.close(); };
    const key = (e) => { if (e.key === 'Escape' && !D.querySelector('.tm-over')) { e.preventDefault(); e.stopPropagation(); o.close(); } else if (e.key === 'Tab') { const l = [...box.querySelectorAll('button:not(:disabled):not([tabindex="-1"])')], i = l.indexOf(D.activeElement); if (l.length && (e.shiftKey ? i <= 0 : i === l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); } } else arrows(e, o); };
    box.addEventListener('click', (e) => { const a = e.target.closest('[data-ac]'); if (!a) return pick(e, o); o.close(); if (a.dataset.ac === 'mine') T().profile(); else if (oldApp) PAGE().open('general'); else PAGE().open('profile'); });
    open = o; ($('gfShell') || D.body).append(box); o.draw(); if (foot) foot.classList.add('is-open'); if (from) from.setAttribute('aria-expanded', 'true'); D.addEventListener('mousedown', off, true); D.addEventListener('keydown', key, true); box.focus({ preventScroll: true });
    if (T() && T().list && T().list.on) T().load();
    return true;
  }
  /** The same two tabs from the bottom of a phone. */
  function sheet() {
    if (!list() || !phone()) return; tab = ''; said = '';
    const p = window.gfPhoneUI.panel('ph-sheet ac-sheet', 'Business and Personal', ''), o = { box: p.box, close: () => { open = null; p.close(); }, draw() { if (!p.box.isConnected) { if (open === o) open = null; return; } const h = '<span class="ph-grab" aria-hidden="true"></span>' + switchHTML(), y = (p.box.querySelector('.ac-body') || {}).scrollTop || 0; if (p.box._h === h) return; p.box._h = h; p.box.innerHTML = h; const b = p.box.querySelector('.ac-body'); if (b) b.scrollTop = y; T().faces(p.box); } };
    open = o; o.draw(); p.box.addEventListener('click', (e) => pick(e, o)); p.box.addEventListener('keydown', (e) => arrows(e, o)); T().load();
  }

  // ── THE USE UNDER THE TABS OF A PHONE ── a short bar everywhere the tabs are; pressed, a panel says more.
  function strip() {
    const r = D.querySelector('.gf-rail'), u = phone() ? now() : null; let b = $('acUse'); D.documentElement.classList.toggle('ph-use', !!(u && r));
    if (!u || !r) { if (b) b.remove(); return; }
    if (!b) { b = D.createElement('button'); b.type = 'button'; b.id = 'acUse'; b.onclick = () => { const p = window.gfPhoneUI.panel('ph-sheet ac-usage', 'Usage', '<div class="ac-uh"><b>Usage</b><button type="button" class="ac-dn" aria-label="Close">' + icon('down', 20, 2.2) + '</button></div>' + meter()); p.box.parentNode.classList.add('is-blur'); p.box.querySelector('.ac-dn').onclick = p.close; }; r.append(b); }
    const h = bar(u.used, 'Used this month') + '<span>' + u.used + '% used</span>' + icon('up', 14, 2.2); if (b._h !== h) { b._h = h; b.innerHTML = h; b.setAttribute('aria-label', 'Usage: ' + u.used + '% of this month’s amount is used'); }
  }
  const look = () => { next(); strip(); draw(); if (open) open.draw(); };
  ['gf:plan', 'gf-profile', 'resize'].forEach((n) => window.addEventListener(n, look));

  const api = window.gfAccount = {
    show, card, sheet, meter, row, group, icon, look, chair: CHAIR, close: () => { if (open) open.close(); },
    team: () => { if (!boss()) return null; const id = T().here(); ask(id); return seen(id); },
    openSeat,
  };
})();
