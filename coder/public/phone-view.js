// THE PAGE ON A PHONE (2026-12-25): it opens ready to type. The phone apps and the website at a phone's width; a tablet, a computer
// and the desktop app stay as they were. THE TABS are at the bottom (2026-12-26): Mates, # for a team, Coder and the person; on the lists,
// in the chats and on every page, gone only for the keyboard (`ph-keys` on <html>) and while talking. A place's LIST is a whole page: its
// own left side (coder.js, gloopys.js and messages.js draw it) under a top bar this file makes, with a button of two lines that opens a
// small menu of the place's pages. A chat's arrow, the phone's Back and the browser's lead to the list. THE PROFILE is the last tab: the
// account, the teams and Settings. This file also has the panel that comes from the bottom, and how list, chat and pages follow each other.
//   window.gfPhoneUI.on()        a phone's width now
//   .listOpen() / .toList()      the list shows / shows it (the arrow in a chat's bar)
//   .menu() / .you()             the small menu of its pages / the profile
//   .pill(n)                     what is in a chat's back button: the arrow, and how many other chats have something new
//   .home()                      the empty home shows: nothing over it, nothing said yet (a view marks it with `ph-home`)
//   .sheet(rows, title)          the panel from the bottom: [{ icon, name, note, bad, go }]
// While it is on, <html> has the class `ph` (phone-view.css). The list shows while <body> has `gf-side-open`, the name the page
// always had for its left side being open, so what opens or closes that side works here too.
(function () {
  'use strict';
  const D = document, R = D.documentElement;
  if (/GoFartherDesktop\//.test(navigator.userAgent) || window.gofartherDesktop || location.pathname === '/pane' || !window.matchMedia) return;
  const mq = window.matchMedia('(max-width: 760px)'), $ = (id) => D.getElementById(id);
  const on = () => mq.matches, listOpen = () => on() && D.body.classList.contains('gf-side-open');
  const svg = (d, s, w) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const IC = {
    menu: '<path d="M4 9h16M4 15h10"/>', plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 5l-7 7 7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    files: '<path d="M3 6h6l2 2h10v11H3z"/>', term: '<path d="M5 7l5 5-5 5M13 17h6"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    min: '<path d="M6 17h12"/>', dots: '<circle cx="5" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="19" cy="12" r=".9"/>', git: '<circle cx="6" cy="6" r="2.4"/><circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="9" r="2.4"/><path d="M6 8.4v7.2M18 11.4c0 3-4 3.6-10 4.4"/>',
    pages: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>', clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.2V12l3 1.9"/>', plug: '<path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4"/>',
    book: '<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>', shield: '<path d="M12 3.2l7 2.6v5.4c0 4.6-3 7.8-7 9.6-4-1.8-7-5-7-9.6V5.8z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
    pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>', share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
    team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.8 20c0-3.6 2.7-5.8 6.2-5.8s6.2 2.2 6.2 5.8M15.8 4.9a3.5 3.5 0 0 1 0 6.2M17.5 14.6c2.3.7 3.7 2.7 3.7 5.4"/>', eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    use: '<path d="M4 15.5a8 8 0 1 1 16 0M12 15.5l3.5-4.5"/>', help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.5a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2.9-1.2 1.8M12 16.5v.01"/>', out: '<path d="M14 4H6v16h8M10 12h10M16.5 8.5L20 12l-3.5 3.5"/>', set: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/>',
    go: '<path d="M9 5l7 7-7 7"/>', ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', undo: '<path d="M4 9h11a5 5 0 0 1 0 10h-4M8 5L4 9l4 4"/>', left: '<path d="M14.5 5l-7 7 7 7"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>', box: '<path d="M4 8h16v12H4zM3 4h18v4H3zM10 12h4"/>', diff: '<path d="M12 4v10M7 9h10M7 19h10"/>',
  };
  const ic = (n, s, w) => svg(IC[n], s || 22, w);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const agent = () => (R.classList.contains('gf-msg') ? 'messages' : /^\/gloopy(\/|$)/.test(location.pathname) ? 'gloopy' : 'coder');

  // ── WHERE YOU ARE ── a place's list, one of its chats (or its empty home), a page, or the profile, one at a time. In the browser's way back
  // the list is { ph: 'menu' }; a chat opened from it is a step of its own ({ ph: 'chat', direct }), so Back leads to the list, also from the
  // one the page opened with (seed). A page opened from the list closes to it, one opened in a chat to that, one from the profile to the profile.
  let fromList = false, armed = 0, last = '', mine = null, fromYou = false; // (`mine`: the profile shows; what is under it, { under, agent })
  const note = (v, push) => { try { history[push ? 'pushState' : 'replaceState'](v, '', location.href); } catch (e) { /* none */ } };
  function put(open) {
    const was = D.body.classList.contains('gf-side-open'); D.body.classList.toggle('gf-side-open', open); quiet();
    if (was !== open) window.dispatchEvent(new CustomEvent('gf:list', { detail: open }));
  }
  /** No Mates yet: their page is one, New Mate under the list's own bar, and is there in place of the empty list. (`v`: gloopys.js says so.) */
  const none = (v) => { const c = D.body.classList; if (v !== undefined && v !== c.contains('ph-none')) { c.toggle('ph-none', v); quiet(); } return c.contains('ph-none') && agent() === 'gloopy'; };
  const topBar = () => '<button type="button" class="gf-rb" data-ph-two aria-label="Pages" aria-haspopup="menu">' + ic('menu', 22, 1.8) + '</button><span class="ph-logo" aria-hidden="true">gofarther<svg><use href="#lpAr"/></svg></span><button type="button" class="gf-rb ph-plus" data-gl-plus aria-label="New Mate or group">' + ic('plus', 22, 2) + '</button>';
  D.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-ph-two]')) menu(); });
  /** What is under the list or the profile is neither read out nor typed in. */
  const quiet = () => { const o = D.body.classList.contains('gf-side-open') && !none(); ['gfApp', 'gfGloopyApp'].forEach((id) => { const a = $(id); if (a) a.inert = o || !!mine; }); ['gfSideWrap', 'gfMessages'].forEach((id) => { const a = $(id); if (a) a.inert = !!mine; }); };
  const shown = () => $(agent() === 'gloopy' ? 'gfGloopyApp' : 'gfApp');
  const homely = () => { const a = shown(); return on() && !R.classList.contains('gf-msg') && !!a && !(window.CoderPage && window.CoderPage.cur) && !!(a.matches('.ph-home') || a.querySelector('.ph-home')); };
  const home = () => !listOpen() && homely();
  /** `gf:side`: true shows the list; false is a chat that opens (a page that opens says so itself, pageOpens). */
  function side(open) {
    if (open) return toList();
    if (armed > Date.now()) return; if (mine) youOff();
    if (!listOpen()) return;
    fromList = false; put(false); note({ ph: 'chat', direct: true }, true);
  }
  function toList() {
    armed = 0; if (!on() || listOpen() || none()) return;
    const s = history.state; if (D.activeElement && D.activeElement.blur) D.activeElement.blur();
    put(true); if (s && s.direct) { going = true; history.back(); } else note({ ph: 'menu' });
    const b = $(agent() === 'messages' ? 'phAdd' : 'gfSideBtn'); if (b) b.focus({ preventScroll: true });
  }
  /** Messages was left by another place's tab: that place itself, not its list. */
  const left = () => { armed = 0; put(false); note({ ph: 'chat' }); };
  /** The phone's own Back, once nothing else is open: false leaves the app. */
  function back() {
    if (mine) { if (history.state && history.state.ph === 'you') history.back(); else youOff(); return true; }
    if (listOpen() || none()) return false; toList(); return true;
  }
  const pageOpens = () => {
    if (!on()) return; const had = window.CoderPage && window.CoderPage.cur;
    if (mine) { fromYou = { ...mine }; fromList = false; armed = 0; mine = null; D.body.classList.remove('ph-you'); put(false); }
    else if (armed || listOpen()) { fromList = true; fromYou = false; armed = 0; put(false); } else if (!had) fromList = fromYou = false;
    lit();
  };
  /** (`msg`: the page was over Messages, which looks after its own list.) */
  const pageClosed = (msg) => {
    if (!on() || (msg === true && !fromYou)) return;
    if (fromYou) { const y = fromYou; fromYou = false; y.n = (y.n || 0) + 1; youShow(y); note({ ph: 'you', ...y }); }
    else if (fromList) { fromList = false; put(true); note({ ph: 'menu' }); } else if (!listOpen()) note({ ph: 'chat' });
    lit();
  };
  /** The browser's Back or Forward (app.js, once the address's place shows). */
  const popped = () => {
    if (!on()) return; const h = window.CoderPage && window.CoderPage.hash(), s = history.state || {};
    if ((!h || h === 'messages') && s.ph === 'you') { if (mine && (mine.n || 0) > (s.n || 0)) return history.back(); fromYou = false; return youShow({ under: s.under, agent: s.agent, n: s.n }); } // (the profile again under a page that closed to it: one step)
    if (!h || h === 'messages') fromYou = false; if (!h && s.ph === 'menu' && !came) return history.back(); // (a second step of the list that shows already)
    mine = null; D.body.classList.remove('ph-you'); put(!h && s.ph === 'menu'); lit();
  };
  // (Before the page looks at the address: Back closes what is open over the page, and nothing else; and from a chat it leads to that
  // place's own list, also when the place was changed by its tab since the list was left.)
  let skip = false, going = false, came = true;
  window.addEventListener('popstate', (e) => {
    if (!on()) return; if (skip) { skip = false; return e.stopImmediatePropagation(); }
    if (shut) { e.stopImmediatePropagation(); shut(); skip = true; return history.forward(); }
    if (going && (mine || !listOpen())) { going = false; e.stopImmediatePropagation(); skip = true; return history.forward(); } // (a row or the profile was tapped before the step back to the list was done)
    const s = history.state || {}, own = going || !listOpen(), at = /^\/gloopy(\/|$)/.test(location.pathname) ? 'gloopy' : 'coder'; going = false; came = own || !!mine || last !== at;
    if (s.ph === 'menu' && /^(gloopy|coder)$/.test(last) && last !== at && !mine && own && !R.classList.contains('gf-msg') && !(window.CoderPage && window.CoderPage.cur) && /^\/(gloopy\/?)?$/.test(location.pathname)) history.replaceState(s, '', last === 'gloopy' ? '/gloopy' : '/');
  });
  /** Signed in: ready to type, or the list or the profile when the page was only loaded again in it. (Which place: app.js.) */
  function start() { top(); const s = history.state || {}, h = window.CoderPage && window.CoderPage.hash(); if (!on() || (h && h !== 'messages')) return; if (s.ph === 'menu' && !h) put(true); else if (s.ph === 'you') youShow({ under: s.under, agent: s.agent, n: s.n }); }
  /** The first chat has its place's list behind it, as one opened from the list has. (app.js, once the place is known.) */
  function seed() { if (!on() || mine || listOpen() || (history.state && history.state.ph) || !/^\/(gloopy\/?)?$/.test(location.pathname) || R.classList.contains('gf-msg')) return; const to = location.href; try { history.replaceState({ ph: 'menu' }, '', location.pathname); history.pushState({ ph: 'chat', direct: true }, '', to); } catch (e) { /* none */ } }

  // ── THE LIST'S TOP, AND THE TABS ──
  function top() {
    const t = D.querySelector('.gf-sidetop'), r = D.querySelector('.gf-rail'); if (!t || !r || $('phTitle')) return;
    t.insertAdjacentHTML('beforeend', '<span class="ph-logo" aria-hidden="true">gofarther<svg><use href="#lpAr"/></svg></span><h1 id="phTitle"></h1><button type="button" class="gf-rb" id="phAdd">' + ic('plus', 22, 1.8) + '</button>');
    r.insertAdjacentHTML('beforeend', '<button type="button" class="gf-tab" id="gfTabYou" aria-label="Profile"></button>');
    const v = D.createElement('section'); v.id = 'phYou'; v.setAttribute('aria-label', 'Profile'); $('gfShell').append(v);
    r.addEventListener('click', tapped, true);
    window.addEventListener('gf-profile', who); window.addEventListener('gf:plan', who); who();
    $('phAdd').onclick = add; seat(); place(agent());
  }
  /** A tab pressed: the profile, the way back from it or from a page, or the list of the place one is in already. */
  function tapped(e) {
    const b = on() && e.target.closest && e.target.closest('.gf-tab'); if (!b || switching) return;
    if (b.id === 'gfTabYou') { const P = window.CoderPage; if (fromYou && P && P.cur) return P.cur.set ? P.back() : P.close(); if (!mine) you(); return; }
    const a = b.dataset.agent, P = window.CoderPage, same = a === agent(), page = !!(P && P.cur), was = fromYou; if (!a) return;
    armed = 0; fromYou = false;
    if (page) { if (!same || was) fromList = false; if (same || a === 'messages') { if (P.cur.set) P.back(); else P.close(); } }
    if (mine) { if (mine.agent === 'messages' && a !== 'messages') mine.under = 'chat'; youOff(); } else if (same && !page) toList(); lit();
  }
  /** Which tab is lit while the profile shows, or a page of it: the last one. (Which place is on: app.js and messages.js.) */
  function lit() { const b = $('gfTabYou'), y = !!(mine || fromYou); D.body.classList.toggle('ph-mine', y); if (b) { b.classList.toggle('on', y); if (y) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); D.querySelectorAll('.gf-rail .gf-tab[data-agent]').forEach((t) => { if (!y && t.classList.contains('on')) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); }); } }

  // ── THE PROFILE, the last tab ── who one is, the switch between the teams and Personal, and what is about the account: each opens the page it
  // has already. What is switched off for the account is not there.
  let switching = false;
  const turn = (a) => { const b = D.querySelector('.gf-rail .gf-tab[data-agent="' + a + '"]'); if (!b || agent() === a) return; switching = true; try { b.click(); } finally { switching = false; } };
  function you() { if (!on() || mine) return; const y = { under: listOpen() || fromList ? 'menu' : 'chat', agent: agent() }; if (window.CoderPage && window.CoderPage.cur) { fromList = fromYou = false; window.CoderPage.close(true); try { history.replaceState({ ph: 'chat' }, '', y.agent === 'messages' ? '/messages' : y.agent === 'gloopy' ? '/gloopy' : '/'); } catch (e) { /* none */ } } if (D.activeElement && D.activeElement.blur) D.activeElement.blur(); youShow(y); note({ ph: 'you', ...y }, true); }
  function youShow(y) {
    if (y.agent === 'messages') { if (!R.classList.contains('gf-msg') && window.gfMessages) window.gfMessages.show(); } else if (y.agent) turn(y.agent);
    mine = y; said = ''; busy = false; D.body.classList.add('ph-you'); put(y.under === 'menu'); lit(); who(); $('phYou').scrollTop = 0;
  }
  function youOff() { const y = mine; if (!y) return; mine = null; D.body.classList.remove('ph-you'); quiet(); lit(); note({ ph: y.under }); }
  let said = '', busy = false;
  const line = (i, name, go, end) => ({ i, name, go, end });
  function who() {
    const P = window.gfProfile, T = window.gfTeam, b = $('gfTabYou'), v = $('phYou'); if (!b || !P) return;
    const me = P.get(), L = T && T.list && T.list.on ? T.list : null, at = T && T.here ? T.here() : '', m = T && T.mine ? T.mine() : null, asks = L ? L.teams.reduce((a, t) => a + (t.asks || 0), 0) : 0;
    b.innerHTML = P.avatarHTML('ph-pic'); b.classList.toggle('needs-you', !!asks); b.setAttribute('aria-label', 'Profile' + (asks ? ', ' + asks + ' waiting for you' : ''));
    if (!mine) return; const had = D.activeElement && v.contains(D.activeElement) ? D.activeElement.dataset.y : '';
    const to = (key, a) => () => { arm(); if (a && !(a === 'coder' && agent() === 'messages')) turn(a); window.dispatchEvent(new CustomEvent('gf:route', { detail: key })); };
    const n = (x) => (x ? '<i class="tm-n" aria-label="' + x + ' waiting for you">' + x + '</i>' : ''), first = (t) => esc((String(t || '?')[0] || '?').toUpperCase());
    const move = (f) => async () => { if (busy) return; busy = true; said = ''; who(); said = (await f()) || ''; busy = false; who(); };
    const sw = L && (L.teams.length || (L.deleted || []).length || at) ? [...L.teams.map((t) => ({ pic: '<i class="ph-ltr is-team">' + first(t.name) + '</i>', name: t.name, on: t.id === at, n: t.id === at ? 0 : t.asks, go: move(() => T.go(t)) })), { pic: '<i class="ph-ltr">' + first(at ? me.email || me.name : me.name) + '</i>', name: 'Personal', on: !at, go: move(() => T.go(null)) },
      ...(L.deleted || []).map((t) => ({ i: 'undo', name: 'Bring back ' + t.name, go: move(() => T.undo(t.id)) }))] : [];
    const team = m && !m.stop ? [...(m.kind !== 'standard' ? [line('team', 'Team', to('team'), n(m.asks))] : []), line('eye', 'You and this team', to('team-you'))] : [];
    const mates = D.querySelector('.gf-rail .gf-tab[data-agent="gloopy"]'), acct = [line('gear', 'General', to('settings', 'coder')), ...(mates && !mates.hidden ? [line('set', 'Mate settings', to('settings', 'gloopy'))] : []), ...(window.gfPlan && window.gfPlan.on() ? [line('use', 'Plan and usage', to('plan'))] : []), line('help', 'Help', () => { location.href = '/docs'; })];
    const all = [], card = (rows) => (rows.length ? '<div class="ph-card">' + rows.map((x) => '<button type="button" data-y="' + (all.push(x) - 1) + '"' + (x.on ? ' aria-current="true"' : '') + (busy ? ' disabled' : '') + '>' + (x.pic || ic(x.i, 23, 1.8)) + '<span>' + esc(x.name) + '</span>' + (x.end || n(x.n)) + (x.pic || x.i === 'undo' ? (x.on ? ic('ok', 21, 2) : '') : x.i === 'out' ? '' : ic('go', 18, 2)) + '</button>').join('') + '</div>' : '');
    const html = '<div class="ph-me' + (sw.length ? ' has-team' : '') + '">' + P.avatarHTML('ph-face') + '<h1>' + esc(me.name) + '</h1><p>' + esc(me.email) + (m && !m.stop ? ' · ' + esc(T.kind(m)) : '') + '</p><button type="button" class="ph-edit" data-y="edit">Edit profile</button></div>' + card(sw) + (said ? '<p class="ph-said" role="alert">' + esc(said) + '</p>' : '') + card(team) + card(acct) + card([line('out', 'Sign out', () => { if (window.gfSignOut && !busy) { busy = true; who(); window.gfSignOut(); } })]);
    v.innerHTML = html; v.onclick = (e) => { const x = e.target.closest('[data-y]'); if (!x || x.disabled) return; if (x.dataset.y === 'edit') { if (m && !m.stop) T.profile(); else to('profile', 'coder')(); } else { const r = all[Number(x.dataset.y)]; if (!r.on) r.go(); } };
    if (had) { const f = v.querySelector('[data-y="' + had + '"]'); if (f) f.focus({ preventScroll: true }); }
  }
  /** A page is on its way from the list or the profile: what closes the side meanwhile is not a chat. */
  const arm = () => { armed = Date.now() + 4000; };
  /** The tabs are one row: in the side menu on a computer, over the page's bottom on a phone (and there in the page's order). */
  function seat() { const r = D.querySelector('.gf-rail'), t = D.querySelector('.gf-sidetop'); if (!r || !t) return; if (on()) { if (r.parentNode !== $('gfShell')) $('gfShell').append(r); } else if (r.previousElementSibling !== t) t.after(r); }
  const NAME = { gloopy: 'Mates', coder: 'Coder', messages: 'Messages' };
  function place(a) {
    last = a; if (!$('phTitle')) return; quiet();
    $('phTitle').textContent = NAME[a] || 'Coder'; $('phAdd').setAttribute('aria-label', a === 'gloopy' ? 'New Mate or group' : 'New chat'); two(); who();
  }
  /** The button of two lines: closes the left side of a narrow computer, opens the pages' menu here. (Messages has no pages of its own.) */
  function two() { const b = $('gfSideBtn'), f = on(); if (!b) return; b.setAttribute('aria-label', f ? 'Pages' : 'Close the menu'); if (f) b.setAttribute('aria-haspopup', 'menu'); else b.removeAttribute('aria-haspopup'); b.classList.toggle('is-none', f && !(MENU[last] || MENU.coder).length); }
  /** What is in a chat's back button. */
  const pill = (n) => svg(IC.left, 25, 2.4) + (n ? '<span class="ph-n" aria-hidden="true">' + (n > 99 ? '99+' : n) + '</span>' : '');
  const press = (id) => { const b = $(id); if (b) b.click(); };
  /** GROUPS OF MATES, once the page has them: window.gfMateGroups = { list() → entries as GET /gloopy/groups gives them, open(id), create() }; its `gf:mate-groups` event draws the list again. */
  const groups = () => (window.gfMateGroups && typeof window.gfMateGroups.create === 'function' ? window.gfMateGroups : null);
  const fig = (h, k) => (typeof window.gloopyHTML === 'function' ? window.gloopyHTML(h, k) : '');
  const pair = (h, a, b) => '<span class="ph-stk" style="--h:' + h + 'px">' + '<span>' + fig(Math.round(h * 0.64), a) + '</span><span>' + fig(Math.round(h * 0.64), b) + '</span></span>';
  function add() {
    if (agent() === 'messages') { const b = D.querySelector('#gfMsgSide .ms-find [data-a="new"]'); if (b) b.click(); return; }
    if (agent() !== 'gloopy') return press('cdSideNew');
    const G = groups(); if (!G) return press('glsNew');
    sheet([{ icon: fig(42, 'fox'), name: 'New Mate', note: 'Its own name, job and memory', go: () => press('glsNew') }, { icon: pair(42, 'cat', 'owl'), name: 'New group', note: 'Put 2 to 6 Mates in one chat', go: () => G.create() }], 'New');
  }

  // ── A PANEL OVER THE PAGE ── from the bottom: a tap beside it, Escape, the phone's Back or a pull closes it.
  let shut = null;
  function panel(cls, label, html) {
    if (shut) shut();
    const from = D.activeElement, v = D.createElement('div'); v.className = 'ph-veil'; v.innerHTML = '<div class="' + cls + '" role="dialog" aria-modal="true" aria-label="' + esc(label) + '" tabindex="-1">' + html + '</div>';
    const box = v.firstChild, rows = () => [...box.querySelectorAll('button')];
    const close = () => { if (shut !== close) return; shut = null; D.removeEventListener('keydown', key, true); v.remove(); D.querySelectorAll('#gfSideBtn, [data-ph-two]').forEach((b) => b.removeAttribute('aria-expanded')); if (from && from.isConnected && from.focus) from.focus({ preventScroll: true }); };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
      const b = rows(), i = b.indexOf(D.activeElement); if (!b.length) return;
      if (e.key === 'Tab' && (e.shiftKey ? i <= 0 : i === b.length - 1)) { e.preventDefault(); b[e.shiftKey ? b.length - 1 : 0].focus(); }
    };
    let at = null;
    v.addEventListener('touchstart', (e) => { at = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
    v.addEventListener('touchend', (e) => { if (!at) return; const t = e.changedTouches[0], dx = t.clientX - at[0], dy = t.clientY - at[1]; at = null; if (dy > 60 && Math.abs(dx) < 90 && box.scrollTop <= 0) close(); }, { passive: true });
    v.addEventListener('click', (e) => { if (e.target === v) close(); });
    shut = close; D.addEventListener('keydown', key, true); D.body.append(v); box.focus({ preventScroll: true });
    return { box, close };
  }
  /** The place's pages, in a small menu over the button of two lines. */
  function menu() {
    const b = none() ? D.querySelector('[data-ph-two]') : $('gfSideBtn'), rows = MENU[agent()] || []; if (!on() || !(listOpen() || none()) || !rows.length || !b) return;
    if (!(history.state && history.state.over)) note({ ...(history.state || {}), over: true }, true); // (a step of its own, so the browser's Back has one to take)
    const p = panel('ph-pop', 'Pages', rows.map((x) => '<button type="button" role="menuitem" data-go="' + x[2] + '">' + ic(x[0], 25, 1.8) + '<span>' + x[1] + '</span></button>').join('')), at = b.getBoundingClientRect();
    p.box.parentNode.classList.add('is-pop'); p.box.setAttribute('role', 'menu'); p.box.style.top = at.top - 2 + 'px'; p.box.style.left = at.left - 2 + 'px'; b.setAttribute('aria-expanded', 'true');
    p.box.addEventListener('keydown', (e) => { const l = [...p.box.children], i = l.indexOf(D.activeElement), to = { ArrowDown: i + 1, ArrowUp: i < 0 ? l.length - 1 : i - 1 + l.length, Home: 0, End: l.length - 1 }[e.key]; if (to !== undefined) { e.preventDefault(); l[to % l.length].focus(); } });
    p.box.onclick = (e) => { const x = e.target.closest('[data-go]'); if (!x) return; p.close(); arm(); window.dispatchEvent(new CustomEvent('gf:route', { detail: x.dataset.go })); };
  }
  function sheet(list, title) {
    const p = panel('ph-sheet', title || 'Menu', '<span class="ph-grab" aria-hidden="true"></span>' + list.map((x, i) => '<button type="button" data-i="' + i + '"' + (x.bad ? ' class="is-bad"' : '') + '><span class="ph-ico">' + (IC[x.icon] ? ic(x.icon) : x.icon || '') + '</span><span><b>' + esc(x.name) + '</b>' + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</span></button>').join(''));
    p.box.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { p.close(); list[Number(b.dataset.i)].go(); }; });
  }
  const MENU = { messages: [], gloopy: [['clock', 'Schedule', 'schedule'], ['plug', 'Plugins', 'skills'], ['shield', 'Permissions', 'permissions']], coder: [['pages', 'Pages', 'pages'], ['clock', 'Schedule', 'schedule'], ['plug', 'Plugins', 'skills'], ['book', 'Memory', 'memory'], ['shield', 'Permissions', 'permissions']] };

  // ── TOUCHES ── a row held for half a second opens its own menu (Android says so itself, `contextmenu`); on an iPhone's app a pull
  // from the left edge goes back, as Safari's own does on the website.
  let hold = 0, held = 0, at0 = null, edge = null;
  const rowMenu = (r) => { held = Date.now(); const b = r.querySelector('[data-rowmenu]'); if (b) b.click(); else if (r.dataset.gl) r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); };
  D.addEventListener('touchstart', (e) => {
    clearTimeout(hold); if (!on() || e.touches.length !== 1) { edge = null; return; }
    const t = e.touches[0]; at0 = [t.clientX, t.clientY]; held = 0;
    const r = listOpen() && e.target.closest ? e.target.closest('.gf-item[data-chat], .gls-bot[data-gl], .ph-main[data-gl]') : null;
    edge = window.gfPhone && window.gfPhone.platform === 'ios' && t.clientX < 24 && (mine || !listOpen()) && !shut ? [t.clientX, t.clientY] : null;
    if (r && !(e.target.closest && e.target.closest('input, .gf-rowmenu'))) hold = setTimeout(() => rowMenu(r), 500);
  }, { passive: true });
  D.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (!at0 || Math.hypot(t.clientX - at0[0], t.clientY - at0[1]) > 10) clearTimeout(hold); }, { passive: true });
  D.addEventListener('touchcancel', () => { clearTimeout(hold); }, { passive: true });
  D.addEventListener('touchend', (e) => { clearTimeout(hold); if (held) { if (e.cancelable) e.preventDefault(); return; }
    if (!edge) return; const t = e.changedTouches[0], a = edge; edge = null; if (t.clientX - a[0] > 70 && Math.abs(t.clientY - a[1]) < 60) window.gfPhone.back(); }, { passive: false }); // (the lift after a held row presses nothing)
  D.addEventListener('contextmenu', (e) => { const r = listOpen() && e.isTrusted && e.target.closest && e.target.closest('.gf-item[data-chat], .gls-bot[data-gl], .ph-main[data-gl]'); if (r) { e.preventDefault(); e.stopPropagation(); clearTimeout(hold); if (!held) rowMenu(r); } }, true);

  // ── TIMES ── now, 2m, 9:12 AM (`hours`: 3h), Yesterday, Mon, Dec 3.
  const dayOf = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }, days = (d) => Math.round((dayOf(Date.now()) - dayOf(d)) / 864e5);
  function when(at, hours) {
    const t = Number(at); if (!t) return ''; const m = Math.floor((Date.now() - t) / 60e3), n = days(t), d = new Date(t);
    return m < 1 ? 'now' : m < 60 ? m + 'm' : n <= 0 ? (hours ? Math.floor(m / 60) + 'h' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : n === 1 ? 'Yesterday' : n < 7 ? d.toLocaleDateString([], { weekday: 'short' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  const span = (at) => { const n = days(Number(at) || 0); return n <= 0 ? 'Today' : n < 7 ? 'This week' : 'Earlier'; };

  // ── THE KEYBOARD ── open while a box is being written in and the window has lost a good part of its height (an iPhone's Safari
  // takes it from the visual viewport alone): <html> has `ph-keys`, and the tabs give it their room.
  let tall = 0, wide = 0;
  function keys() {
    const v = window.visualViewport, h = v && Math.abs(v.scale - 1) < 0.01 ? v.height : innerHeight, a = D.activeElement;
    if (innerWidth !== wide) { wide = innerWidth; tall = 0; } tall = Math.max(tall, h, innerHeight);
    R.classList.toggle('ph-keys', on() && !!a && !!a.matches && a.matches('textarea, input, [contenteditable="true"]') && tall - h > 120);
  }
  window.addEventListener('resize', keys); if (window.visualViewport) window.visualViewport.addEventListener('resize', keys); D.addEventListener('focusin', keys); D.addEventListener('focusout', () => setTimeout(keys, 0)); keys();

  function sized() {
    const f = on(); if (R.classList.contains('ph') === f) return;
    R.classList.toggle('ph', f); if (shut) shut(); fromList = fromYou = false; mine = null; armed = 0; seat(); two();
    if (D.body) { D.body.classList.remove('ph-you'); lit(); put(false); } // (made wider in the list, or narrower in a chat: the chat shows)
    window.dispatchEvent(new CustomEvent('gf:ph', { detail: f }));
  }
  if (mq.addEventListener) mq.addEventListener('change', sized);
  R.classList.toggle('ph', on());
  window.gfPhoneUI = { on, listOpen, home, toList, left, menu, you, pill, back, arm, seed, none, topBar, side, start, popped, place, pageOpens, pageClosed, sheet, who, when, span, ic, pair, groups, shut: () => !!shut && (shut(), true) };
})();
