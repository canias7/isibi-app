// THE PAGE ON A PHONE (2026-12-25): it opens on a list, as a messages app does. The phone apps and the website at a phone's width; a
// tablet, a computer and the desktop app stay as they were. The list is the page's own left side (coder.js and gloopys.js draw its
// rows), shown whole: this file adds its top (the three lines, the name, +), the menu under the three lines, the panel that comes
// from the bottom, and how list, chat and pages follow each other, with the browser's and the phone's own way back.
//   window.gfPhoneUI.on()        a phone's width now
//   .listOpen() / .toList()      the list shows / shows it (the arrow in a chat's bar)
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
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 5l-7 7 7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    files: '<path d="M3 6h6l2 2h10v11H3z"/>', term: '<path d="M5 7l5 5-5 5M13 17h6"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    dots: '<circle cx="5" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="19" cy="12" r=".9"/>', git: '<circle cx="6" cy="6" r="2.4"/><circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="9" r="2.4"/><path d="M6 8.4v7.2M18 11.4c0 3-4 3.6-10 4.4"/>',
    pages: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
    book: '<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>', shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>', share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>', box: '<path d="M4 8h16v12H4zM3 4h18v4H3zM10 12h4"/>', diff: '<path d="M12 4v10M7 9h10M7 19h10"/>',
  };
  const ic = (n, s, w) => svg(IC[n], s || 22, w);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const agent = () => (/^\/gloopy(\/|$)/.test(location.pathname) ? 'gloopy' : 'coder');

  // ── WHERE YOU ARE ── the list, a chat or a page, one at a time. A chat opened from the list has its own step in the browser's way
  // back ({ ph: 'chat', direct }), so Back leads to the list; a page opened from the menu closes to the list, one opened in a chat to it.
  let fromList = false, armed = 0;
  const note = (v, push) => { try { history[push ? 'pushState' : 'replaceState'](v, '', location.href); } catch (e) { /* none */ } };
  function put(open) {
    const was = D.body.classList.contains('gf-side-open'); D.body.classList.toggle('gf-side-open', open);
    ['gfApp', 'gfGloopyApp'].forEach((id) => { const a = $(id); if (a) a.inert = open; }); // (under the list: neither read out nor typed in)
    if (was !== open) window.dispatchEvent(new CustomEvent('gf:list', { detail: open }));
  }
  /** `gf:side`: true shows the list; false is a chat that opens (a page that opens says so itself, pageOpens). */
  function side(open) {
    if (open) return toList();
    if (!listOpen() || armed > Date.now()) return;
    fromList = false; put(false); note({ ph: 'chat', direct: true }, true);
  }
  function toList() {
    armed = 0; if (!on() || listOpen()) return;
    const s = history.state; if (D.activeElement && D.activeElement.blur) D.activeElement.blur();
    put(true); if (s && s.direct) history.back(); else note(null);
  }
  const pageOpens = () => { if (!on()) return; if (armed || listOpen()) { fromList = true; armed = 0; put(false); } else if (!(window.CoderPage && window.CoderPage.cur)) fromList = false; };
  const pageClosed = () => { if (!on()) return; if (fromList) { fromList = false; put(true); } else if (!listOpen()) note({ ph: 'chat' }); };
  /** The browser's Back or Forward (app.js, once the address's place shows). */
  const popped = () => { if (!on()) return; const h = window.CoderPage && window.CoderPage.hash(); put(!h && !(history.state && history.state.ph === 'chat')); };
  const LAST = 'gf_last_place', keep = (a) => { try { localStorage.setItem(LAST, a); } catch (e) { /* none */ } };
  /** Signed in: the list, in the place used last; unless the address names a chat or a page, or the page was only loaded again in one. */
  function start() {
    top(); if (!on()) return;
    const q = new URLSearchParams(location.search); let ask = '', last = '';
    try { ask = sessionStorage.getItem('gf_ask') || ''; last = localStorage.getItem(LAST) || ''; } catch (e) { /* none */ }
    if (window.CoderPage && window.CoderPage.hash()) { armed = Infinity; return; }
    if (ask || q.has('chat') || q.has('github') || q.has('connector') || (history.state && history.state.ph === 'chat') || !/^\/(gloopy\/?)?$/.test(location.pathname)) return;
    if (last === 'gloopy' && agent() === 'coder') { try { history.replaceState(null, '', '/gloopy'); } catch (e) { /* none */ } }
    put(true);
  }

  // ── THE LIST'S TOP ──
  function top() {
    const col = D.querySelector('.gf-col'); if (!col || $('phTop')) return;
    const t = D.createElement('div'); t.id = 'phTop'; t.className = 'ph-top';
    t.innerHTML = '<button type="button" id="phMenu" aria-label="Menu" aria-haspopup="dialog">' + ic('menu', 25, 2.1) + '</button><h1 id="phTitle"></h1><button type="button" id="phAdd" class="ph-add">' + ic('plus', 22, 2.2) + '</button>';
    col.prepend(t); $('phMenu').onclick = menu; $('phAdd').onclick = add; place(agent());
  }
  function place(a) {
    if ($('phTitle')) { $('phTitle').textContent = a === 'gloopy' ? 'Mates' : 'Coder'; $('phAdd').setAttribute('aria-label', a === 'gloopy' ? 'New Mate or group' : 'New chat'); }
    if (on() && listOpen()) keep(a);
  }
  const press = (id) => { const b = $(id); if (b) b.click(); };
  /** GROUPS OF MATES, once the page has them: window.gfMateGroups = { list() → entries as GET /gloopy/groups gives them, open(id), create() }; its `gf:mate-groups` event draws the list again. */
  const groups = () => (window.gfMateGroups && typeof window.gfMateGroups.create === 'function' ? window.gfMateGroups : null);
  const fig = (h, k) => (typeof window.gloopyHTML === 'function' ? window.gloopyHTML(h, k) : '');
  const pair = (h, a, b) => '<span class="ph-stk" style="--h:' + h + 'px">' + '<span>' + fig(Math.round(h * 0.64), a) + '</span><span>' + fig(Math.round(h * 0.64), b) + '</span></span>';
  function add() {
    if (agent() !== 'gloopy') return press('cdSideNew');
    const G = groups(); if (!G) return press('glsNew');
    sheet([{ icon: fig(38, 'fox'), name: 'New Mate', note: 'Its own name, job and memory', go: () => press('glsNew') }, { icon: pair(42, 'cat', 'owl'), name: 'New group', note: 'Put 2 to 6 Mates in one chat', go: () => G.create() }], 'New');
  }

  // ── A PANEL OVER THE PAGE ── from the bottom, or the menu from the left: a tap beside it, Escape, the phone's Back or a pull closes it.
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
    let at = null; const left = cls === 'ph-draw';
    v.addEventListener('touchstart', (e) => { at = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
    v.addEventListener('touchend', (e) => { if (!at) return; const t = e.changedTouches[0], dx = t.clientX - at[0], dy = t.clientY - at[1]; at = null; if (left ? dx < -60 && Math.abs(dy) < 60 : dy > 60 && box.scrollTop <= 0) close(); }, { passive: true });
    v.addEventListener('click', (e) => { if (e.target === v) close(); });
    shut = close; D.addEventListener('keydown', key, true); D.body.append(v); box.focus({ preventScroll: true });
    return { box, close };
  }
  function sheet(list, title) {
    const p = panel('ph-sheet', title || 'Menu', '<span class="ph-grab" aria-hidden="true"></span>' + list.map((x, i) => '<button type="button" data-i="' + i + '"' + (x.bad ? ' class="is-bad"' : '') + '><span class="ph-ico">' + (IC[x.icon] ? ic(x.icon) : x.icon || '') + '</span><span><b>' + esc(x.name) + '</b>' + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</span></button>').join(''));
    p.box.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { p.close(); list[Number(b.dataset.i)].go(); }; });
  }
  const MENU = { gloopy: [['clock', 'Schedule', 'schedule'], ['plug', 'Plugins', 'skills'], ['shield', 'Permissions', 'permissions'], ['gear', 'Settings', '']], coder: [['pages', 'Pages', 'pages'], ['clock', 'Schedule', 'schedule'], ['plug', 'Plugins', 'skills'], ['book', 'Memory', 'memory'], ['shield', 'Permissions', 'permissions'], ['gear', 'Settings', '']] };
  function menu() {
    const a = agent(), who = $('gfEmail') ? $('gfEmail').textContent : '', T = window.gfTeam, w = T && T.where ? T.where() : null; // (Personal and teams: team.js, 2026-12-25)
    const p = panel('ph-draw', a === 'gloopy' ? 'Mate' : 'Coder', '<h2>' + (a === 'gloopy' ? 'Mate' : 'Coder') + '</h2>' + MENU[a].map((x) => '<button type="button" data-go="' + x[2] + '">' + ic(x[0], 23) + '<b>' + x[1] + '</b></button>').join('') + (w && w.team ? '<button type="button" data-team>' + w.icon + '<b>Team</b>' + w.asks + '</button>' : '') + '<button type="button" class="ph-who" ' + (w ? 'data-places aria-haspopup="menu" aria-label="' + esc(who + ', ' + w.words) + '. Personal and teams' : 'data-go="" aria-label="' + esc(who) + ', Settings') + '"><span class="gf-meav">' + ($('gfMeAv') ? $('gfMeAv').innerHTML : '') + '</span>' + (w ? '<span class="ph-two"><b>' + esc(who) + '</b><small>' + esc(w.words) + '</small></span>' + w.updown : '<b>' + esc(who) + '</b>') + '</button>');
    if (w) { const t = p.box.querySelector('[data-team]'); if (t) t.onclick = () => { p.close(); T.show('team'); }; p.box.querySelector('[data-places]').onclick = () => T.menu(p.box.parentNode, p.close); }
    p.box.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { p.close(); armed = Date.now() + 4000; window.dispatchEvent(b.dataset.go ? new CustomEvent('gf:route', { detail: b.dataset.go }) : new CustomEvent('gf:settings')); }; });
  }

  // ── TOUCHES ── a row held for half a second opens its own menu (Android says so itself, `contextmenu`); on an iPhone's app a pull
  // from the left edge goes back, as Safari's own does on the website.
  let hold = 0, held = 0, at0 = null, edge = null;
  const rowMenu = (r) => { held = Date.now(); const b = r.querySelector('[data-rowmenu]'); if (b) b.click(); else if (r.dataset.gl) r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); };
  D.addEventListener('touchstart', (e) => {
    clearTimeout(hold); if (!on() || e.touches.length !== 1) { edge = null; return; }
    const t = e.touches[0]; at0 = [t.clientX, t.clientY]; held = 0;
    const r = listOpen() && e.target.closest ? e.target.closest('.gf-item[data-chat], .gls-bot[data-gl]') : null;
    edge = window.gfPhone && window.gfPhone.platform === 'ios' && t.clientX < 24 && !listOpen() && !shut ? [t.clientX, t.clientY] : null;
    if (r && !(e.target.closest && e.target.closest('input, .gf-rowmenu'))) hold = setTimeout(() => rowMenu(r), 500);
  }, { passive: true });
  D.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (!at0 || Math.hypot(t.clientX - at0[0], t.clientY - at0[1]) > 10) clearTimeout(hold); }, { passive: true });
  D.addEventListener('touchcancel', () => clearTimeout(hold), { passive: true });
  D.addEventListener('touchend', (e) => { clearTimeout(hold); if (held) { if (e.cancelable) e.preventDefault(); return; } if (!edge) return; const t = e.changedTouches[0], a = edge; edge = null; if (t.clientX - a[0] > 70 && Math.abs(t.clientY - a[1]) < 60) window.gfPhone.back(); }, { passive: false }); // (the lift after a held row presses nothing)
  D.addEventListener('contextmenu', (e) => { const r = listOpen() && e.isTrusted && e.target.closest && e.target.closest('.gf-item[data-chat], .gls-bot[data-gl]'); if (r) { e.preventDefault(); e.stopPropagation(); clearTimeout(hold); if (!held) rowMenu(r); } }, true);

  // ── TIMES ── now, 2m, 9:12 AM (`hours`: 3h), Yesterday, Mon, Dec 3.
  const dayOf = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }, days = (d) => Math.round((dayOf(Date.now()) - dayOf(d)) / 864e5);
  function when(at, hours) {
    const t = Number(at); if (!t) return ''; const m = Math.floor((Date.now() - t) / 60e3), n = days(t), d = new Date(t);
    return m < 1 ? 'now' : m < 60 ? m + 'm' : n <= 0 ? (hours ? Math.floor(m / 60) + 'h' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : n === 1 ? 'Yesterday' : n < 7 ? d.toLocaleDateString([], { weekday: 'short' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  const span = (at) => { const n = days(Number(at) || 0); return n <= 0 ? 'Today' : n < 7 ? 'This week' : 'Earlier'; };

  function sized() {
    const f = on(); if (R.classList.contains('ph') === f) return;
    R.classList.toggle('ph', f); if (shut) shut(); fromList = false; armed = 0;
    if (D.body) put(false); // (made wider in the list, or narrower in a chat: the chat shows)
    window.dispatchEvent(new CustomEvent('gf:ph', { detail: f }));
  }
  if (mq.addEventListener) mq.addEventListener('change', sized);
  R.classList.toggle('ph', on());
  window.gfPhoneUI = { on, listOpen, toList, side, start, popped, place, pageOpens, pageClosed, sheet, when, span, ic, pair, groups, shut: () => !!shut && (shut(), true) };
})();
