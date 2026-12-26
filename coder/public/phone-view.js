// THE PAGE ON A PHONE (2026-12-25): it opens ready to type. The phone apps and the website at a phone's width; a tablet, a computer
// and the desktop app stay as they were. The round button at the top left opens THE ONE MENU: the page slides to the right and its own
// left side shows under it (coder.js and gloopys.js draw its list), to which this file adds the top and +; Coder's has its pages
// (Schedule, Plugins...), Mates' only the account at the bottom, which opens a panel with them (2026-12-26). A tap on the page's edge,
// a swipe or Escape closes it. Messages' list is a whole screen, as it was. The places' tabs are at the bottom of the empty home and
// of a chat with a Mate or a group, and slide with it. They give way to the keyboard (`ph-keys` on <html>). This file also has the panel
// that comes from the bottom, and how menu, chat and pages follow each other, with the browser's and the phone's own way back.
//   window.gfPhoneUI.on()        a phone's width now
//   .listOpen() / .toList()      the menu shows / shows it (the arrow in a chat's bar)
//   .home()                      the empty home shows: nothing over it, nothing said yet (a view marks it with `ph-home`)
//   .sheet(rows, title)          the panel from the bottom: [{ icon, name, note, bad, go }]
// While it is on, <html> has the class `ph` (phone-view.css). The menu shows while <body> has `gf-side-open`, the name the page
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
    pages: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
    book: '<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>', shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>', share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
    team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.6c1.9.9 3 2.8 3 5.4"/>', swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>', box: '<path d="M4 8h16v12H4zM3 4h18v4H3zM10 12h4"/>', diff: '<path d="M12 4v10M7 9h10M7 19h10"/>',
  };
  const ic = (n, s, w) => svg(IC[n], s || 22, w);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const agent = () => (R.classList.contains('gf-msg') ? 'messages' : /^\/gloopy(\/|$)/.test(location.pathname) ? 'gloopy' : 'coder');

  // ── WHERE YOU ARE ── the home or a chat, the menu, or a page, one at a time. The menu opened from the home is a step of its own in the
  // browser's way back ({ ph: 'menu', over }), so Back closes it; from a chat it takes the chat's step. A chat opened from the menu has
  // its own ({ ph: 'chat', direct }), so Back leads to the menu; a page opened from the menu closes to it, one opened in a chat to that.
  let fromList = false, armed = 0, slid = 0;
  const note = (v, push) => { try { history[push ? 'pushState' : 'replaceState'](v, '', location.href); } catch (e) { /* none */ } };
  function put(open) {
    const was = D.body.classList.contains('gf-side-open'); D.body.classList.toggle('gf-side-open', open);
    // (The page stays over the menu until it is back in its place.)
    if (was !== open) { D.body.classList.add('ph-slide'); clearTimeout(slid); if (!open) slid = setTimeout(() => D.body.classList.remove('ph-slide'), 340); }
    ['gfApp', 'gfGloopyApp'].forEach((id) => { const a = $(id); if (a) a.inert = open; }); // (beside the list: neither read out nor typed in)
    { const r = D.querySelector('.gf-rail'); if (r) r.inert = open && !R.classList.contains('gf-msg'); }
    if (was !== open) window.dispatchEvent(new CustomEvent('gf:list', { detail: open }));
  }
  const shown = () => $(agent() === 'gloopy' ? 'gfGloopyApp' : 'gfApp');
  const homely = () => { const a = shown(); return on() && !R.classList.contains('gf-msg') && !!a && !(window.CoderPage && window.CoderPage.cur) && !!(a.matches('.ph-home') || a.querySelector('.ph-home')); };
  const home = () => !listOpen() && homely();
  /** `gf:side`: true shows the menu; false is a chat that opens (a page that opens says so itself, pageOpens). */
  function side(open) {
    if (open) return toList();
    if (!listOpen() || armed > Date.now()) return;
    fromList = false; put(false); note({ ph: 'chat', direct: true }, true);
  }
  function toList() {
    armed = 0; if (!on() || listOpen()) return;
    const s = history.state, h = home(); if (D.activeElement && D.activeElement.blur) D.activeElement.blur();
    put(true); if (s && s.direct) history.back(); else note({ ph: 'menu', over: h ? agent() : '' }, h);
    if ($('gfSideBtn')) $('gfSideBtn').focus({ preventScroll: true });
  }
  /** Messages was left by another place's tab: that place itself, not its menu. */
  const left = () => { armed = 0; put(false); note({ ph: 'chat' }); };
  /** The menu's own button: what was under it shows again. */
  function close() {
    armed = 0; if (!listOpen()) return; const s = history.state;
    if (agent() === 'messages') { const M = window.gfMessages; if (M) M.hide(true); }
    put(false); if (s && s.over && s.over === agent()) history.back(); else note({ ph: 'chat' });
    const b = shown() && shown().querySelector('#cdMenu'); if (b) b.focus({ preventScroll: true });
  }
  /** The phone's own Back, once nothing else is open: false leaves the app. */
  function back() { if (listOpen()) { if (!homely()) return false; close(); return true; } if (home()) return false; toList(); return true; }
  const pageOpens = () => { if (!on()) return; if (armed || listOpen()) { fromList = true; armed = 0; put(false); } else if (!(window.CoderPage && window.CoderPage.cur)) fromList = false; };
  const pageClosed = () => { if (!on()) return; if (fromList) { fromList = false; put(true); note({ ph: 'menu' }); } else if (!listOpen()) note({ ph: 'chat' }); };
  /** The browser's Back or Forward (app.js, once the address's place shows). */
  const popped = () => { if (!on()) return; const h = window.CoderPage && window.CoderPage.hash(); put(!h && !!history.state && history.state.ph === 'menu'); };
  /** Signed in: ready to type, or the menu when the page was only loaded again in it. (Which place: app.js.) */
  function start() { top(); if (on() && !(window.CoderPage && window.CoderPage.hash()) && history.state && history.state.ph === 'menu') put(true); }

  // ── THE MENU'S TOP, ITS PAGES, AND THE TABS ──
  function top() {
    const t = D.querySelector('.gf-sidetop'), col = D.querySelector('.gf-col'); if (!t || !col || $('phTitle')) return;
    t.insertAdjacentHTML('beforeend', '<span class="ph-logo" aria-hidden="true">gofarther<svg><use href="#lpAr"/></svg></span><h1 id="phTitle"></h1><button type="button" class="gf-rb" id="phAdd">' + ic('plus', 22, 1.8) + '</button>');
    const n = D.createElement('nav'); n.id = 'phNav'; n.setAttribute('aria-label', 'Pages'); $('gfColTools').before(n);
    n.onclick = (e) => { const b = e.target.closest('[data-go]'); if (!b) return; arm(); window.dispatchEvent(b.dataset.go ? new CustomEvent('gf:route', { detail: b.dataset.go }) : new CustomEvent('gf:settings')); };
    const me = D.createElement('div'); me.id = 'phMe'; me.innerHTML = '<button type="button" aria-haspopup="dialog"></button>'; col.append(me); me.firstChild.onclick = account;
    window.addEventListener('gf-profile', who); window.addEventListener('gf:plan', who); who();
    $('phAdd').onclick = add; seat(); place(agent());
  }
  // ── THE ACCOUNT, at the bottom of Mates' menu ── the person's own picture and name; in a team its first letter (a team has no picture
  // of its own yet) and its name, with the person's own name small under it.
  function who() {
    const b = $('phMe') && $('phMe').firstChild, P = window.gfProfile, T = window.gfTeam; if (!b || !P) return;
    const me = P.get(), m = T && T.mine ? T.mine() : null, inTeam = !!(T && T.here && T.here()), asks = T && T.list ? (T.list.teams || []).reduce((a, t) => a + (t.asks || 0), 0) : 0;
    const name = m ? m.name : inTeam ? 'Your team' : me.name;
    b.innerHTML = (inTeam ? '<span class="ph-pic is-team" aria-hidden="true">' + esc((name[0] || '?').toUpperCase()) + '</span>' : P.avatarHTML('ph-pic')) + '<span class="ph-name"><b>' + esc(name) + '</b>' + (inTeam ? '<small>' + esc(me.name) + '</small>' : '') + '</span>' + (asks ? '<i class="tm-n" aria-label="' + asks + ' waiting for you">' + asks + '</i>' : '');
  }
  /** What it opens: the place's pages, the team's, and the way to another account or Settings. */
  function account() {
    const T = window.gfTeam, nav = $('gfTeamNav'), at = $('phMe'), go = (to) => () => { arm(); window.dispatchEvent(to ? new CustomEvent('gf:route', { detail: to }) : new CustomEvent('gf:settings')); };
    const rows = MENU.gloopy.map((x) => ({ icon: x[0], name: x[1], go: go(x[2]) })), set = rows.pop();
    if (nav && !nav.hidden) rows.push({ icon: 'team', name: 'Team', go: () => nav.click() });
    if (T && T.list && T.list.on && (T.list.teams.length || T.list.make || (T.list.deleted || []).length || T.here())) rows.push({ icon: 'swap', name: 'Personal and teams', go: () => setTimeout(() => T.menu(at), 0) });
    sheet([...rows, set], 'Account');
  }
  /** A page is on its way from the menu: what closes the side meanwhile is not a chat. */
  const arm = () => { armed = Date.now() + 4000; };
  /** The tabs are one row: in the side menu on a computer, over the page's bottom on a phone (and there in the page's order). */
  function seat() { const r = D.querySelector('.gf-rail'), t = D.querySelector('.gf-sidetop'); if (!r || !t) return; if (on()) { if (r.parentNode !== $('gfShell')) $('gfShell').append(r); } else if (r.previousElementSibling !== t) t.after(r); }
  const NAME = { gloopy: 'Mates', coder: 'Coder', messages: 'Messages' };
  function place(a) {
    if (!$('phTitle')) return;
    $('phTitle').textContent = NAME[a] || 'Coder'; $('phAdd').setAttribute('aria-label', a === 'gloopy' ? 'New Mate or group' : 'New chat');
    const h = (a === 'gloopy' ? [] : MENU[a] || MENU.coder).map((x) => '<button type="button" data-go="' + x[2] + '">' + ic(x[0], 21, 1.8) + '<span>' + x[1] + '</span></button>').join(''), n = $('phNav'); if (n._h !== h) { n.innerHTML = h; n._h = h; } who();
  }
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
    const close = () => { if (shut !== close) return; shut = null; D.removeEventListener('keydown', key, true); v.remove(); if (from && from.isConnected && from.focus) from.focus({ preventScroll: true }); };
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
  function sheet(list, title) {
    const p = panel('ph-sheet', title || 'Menu', '<span class="ph-grab" aria-hidden="true"></span>' + list.map((x, i) => '<button type="button" data-i="' + i + '"' + (x.bad ? ' class="is-bad"' : '') + '><span class="ph-ico">' + (IC[x.icon] ? ic(x.icon) : x.icon || '') + '</span><span><b>' + esc(x.name) + '</b>' + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</span></button>').join(''));
    p.box.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { p.close(); list[Number(b.dataset.i)].go(); }; });
  }
  const MENU = { messages: [['gear', 'Settings', '']], gloopy: [['clock', 'Schedule', 'schedule'], ['plug', 'Plugins', 'skills'], ['shield', 'Permissions', 'permissions'], ['gear', 'Settings', '']], coder: [['pages', 'Pages', 'pages'], ['clock', 'Schedule', 'schedule'], ['plug', 'Plugins', 'skills'], ['book', 'Memory', 'memory'], ['shield', 'Permissions', 'permissions'], ['gear', 'Settings', '']] };

  // ── TOUCHES ── a row held for half a second opens its own menu (Android says so itself, `contextmenu`); on an iPhone's app a pull
  // from the left edge goes back, as Safari's own does on the website.
  let hold = 0, held = 0, at0 = null, edge = null, away = null;
  const rowMenu = (r) => { held = Date.now(); const b = r.querySelector('[data-rowmenu]'); if (b) b.click(); else if (r.dataset.gl) r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); };
  D.addEventListener('touchstart', (e) => {
    clearTimeout(hold); if (!on() || e.touches.length !== 1) { edge = away = null; return; }
    const t = e.touches[0]; at0 = [t.clientX, t.clientY]; held = 0;
    const r = listOpen() && e.target.closest ? e.target.closest('.gf-item[data-chat], .gls-bot[data-gl], .ph-main[data-gl]') : null;
    away = listOpen() && !shut && !R.classList.contains('gf-msg') && !(e.target.closest && e.target.closest('.tm-menu')) ? [t.clientX, t.clientY] : null;
    edge = window.gfPhone && window.gfPhone.platform === 'ios' && t.clientX < 24 && !listOpen() && !home() && !shut ? [t.clientX, t.clientY] : null;
    if (r && !(e.target.closest && e.target.closest('input, .gf-rowmenu'))) hold = setTimeout(() => rowMenu(r), 500);
  }, { passive: true });
  D.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (!at0 || Math.hypot(t.clientX - at0[0], t.clientY - at0[1]) > 10) clearTimeout(hold); }, { passive: true });
  D.addEventListener('touchcancel', () => { away = null; clearTimeout(hold); }, { passive: true });
  D.addEventListener('touchend', (e) => { clearTimeout(hold); if (held) { if (e.cancelable) e.preventDefault(); return; }
    // (A swipe to the left puts the page back.)
    if (away) { const t = e.changedTouches[0], a = away; away = null; if (listOpen() && a[0] - t.clientX > 60 && Math.abs(t.clientY - a[1]) < 60) { if (e.cancelable) e.preventDefault(); return close(); } }
    if (!edge) return; const t = e.changedTouches[0], a = edge; edge = null; if (t.clientX - a[0] > 70 && Math.abs(t.clientY - a[1]) < 60) window.gfPhone.back(); }, { passive: false }); // (the lift after a held row presses nothing)
  D.addEventListener('contextmenu', (e) => { const r = listOpen() && e.isTrusted && e.target.closest && e.target.closest('.gf-item[data-chat], .gls-bot[data-gl], .ph-main[data-gl]'); if (r) { e.preventDefault(); e.stopPropagation(); clearTimeout(hold); if (!held) rowMenu(r); } }, true);

  // Escape closes the menu, once nothing over it is open and the search is not being typed in.
  D.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || e.defaultPrevented || !listOpen() || shut || (e.target.closest && e.target.closest('input, textarea')) || [...D.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]')].some((x) => x.getClientRects().length)) return; close(); });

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
    R.classList.toggle('ph', f); if (shut) shut(); fromList = false; armed = 0; seat();
    if (D.body) put(false); // (made wider in the list, or narrower in a chat: the chat shows)
    window.dispatchEvent(new CustomEvent('gf:ph', { detail: f }));
  }
  if (mq.addEventListener) mq.addEventListener('change', sized);
  R.classList.toggle('ph', on());
  window.gfPhoneUI = { on, listOpen, home, toList, left, close, back, arm, side, start, popped, place, pageOpens, pageClosed, sheet, who, when, span, ic, pair, groups, shut: () => !!shut && (shut(), true) };
})();
