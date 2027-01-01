// MATES' STORAGE (2026-12-28): how full the Mates' computer is, and everything kept for the account's Mates, newest first. The page's pieces are
// mate-more.js's; the server's side is src/mate-storage.mjs.
//
//   MateMore.storage(X)   X is what the page gives (gloopys.js): call(path, init), page(item) (opens a page), versions(o) (a page's versions, coder.js pageVersions), link(id) (its address), mate(id) ({ name, html } of a Mate, or null),
//                         chat(id) (goes to its chat), cloud() (whether the account's cloud Mates are on), local() (the Mates on this computer: { files(el) }, or null)
//
// The computer is never woken to look: its space and its files are what it said last, with when. A number that is not known is not shown.
(function () {
  'use strict';
  const { shell, over, svg, I, esc, quoted, why } = window.MateMore, AT = '/projects/gloopy-main/storage';
  const J = {
    pic: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4"/>', film: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M10 9.500v5l4.5-2.500z"/>', page: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9h17M7 6.800h.01M9.5 6.800h.01"/>', doc: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
    sound: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', zip: '<path d="M4 7.500h16v12H4zM3 4h18v3.500H3zM10 11.500h4"/>', dots: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>', pc: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M9 20h6M12 16v4"/>',
  };
  for (const k of Object.keys(J)) J[k] = J[k].replace(/(\.\d)00\b/g, '$1');
  const TABS = [['all', 'All'], ['pictures', 'Pictures'], ['documents', 'Documents'], ['videos', 'Videos'], ['pages', 'Pages']], NONE = { all: 'Nothing stored yet.', pictures: 'No pictures yet.', documents: 'No documents yet.', videos: 'No videos yet.', pages: 'No pages yet.' };
  const size = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1).replace('.0', '') + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1).replace('.0', '') + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' bytes');
  const gb = (n) => { const v = n / 1073741824; return n > 0 && v < 0.1 ? 'Less than 0.1 GB' : (Math.round(v * 10) / 10) + ' GB'; };
  const hm = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), days = (t) => { const a = new Date(), b = new Date(t); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); return Math.round((a - b) / 864e5); };
  const day = (t) => { if (!t) return ''; const n = days(t), d = new Date(t); return n <= 0 ? 'Today, ' + hm(t) : n === 1 ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
  const iconOf = (x) => J[{ pictures: 'pic', videos: 'film', pages: 'page' }[x.kind] || (/\.(mp3|m4a|wav|ogg|flac)$/i.test(x.name) ? 'sound' : /\.(zip|gz|tar|7z|rar)$/i.test(x.name) ? 'zip' : 'doc')];

  function storage(X) {
    const cloud = X.cloud(), local = X.local(); let hereFind = null, q = '', list = null, next = 0, bad = '', n = 0, menu = null, space = null, chats = null, cut = false; const CUT = '<p class="mm-foot">Only the newest 3,000 files on the cloud computer are listed.</p>';
    if (!cloud) {
      // (Only Mates on this computer: their files are in the person's own folders, and there is no cloud computer to measure.)
      const M = shell({ key: 'storage', title: 'Storage', tabs: () => [], tab: '', find: 'Search', pick() {}, search: (t) => { q = t; if (hereFind) hereFind(q); } }); M.$('.mm-sw').hidden = true; return here(M.rows);
    }
    const M = shell({ key: 'storage', title: 'Storage', tabs: () => TABS, tab: 'all', find: 'Search', wait: 250, top: '<div class="mm-space" hidden></div>', pick: () => { q = ''; load(); if (hereFind) hereFind(''); }, search: (t) => { q = t; load(); if (hereFind) hereFind(q); }, gone: () => shut() }), { $, rows } = M;
    if (local) { const e = document.createElement('div'); rows.after(e); here(e, true); }
    function here(el, under) {
      el.classList.add('mm-here'); el.innerHTML = (under ? '<h2>On this computer</h2>' : '') + '<p class="mm-p">Files of Mates on this computer stay in their folder here, not in your cloud storage.</p><div></div>'; if (local && local.files) Promise.resolve(local.files(el.lastChild, { find: (f) => { hereFind = f; if (q) f(q); } })).catch(() => {});
    }
    /** How full it is: only what the computer said, and when if that was a while ago. */
    function drawSpace() {
      const el = $('.mm-space'), s = space && space.total > 0 && space.used >= 0 ? space : null; el.hidden = false;
      const p = s ? Math.min(100, (s.used / s.total) * 100) : 0;
      el.innerHTML = (s ? '<p><b>' + esc(gb(s.used)) + '</b> of ' + esc(gb(s.total)) + ' used' + (s.at && Date.now() - s.at > 6e5 ? '<small>' + esc(day(s.at)) + '</small>' : '') + '</p><div class="mm-meter' + (p >= 90 ? ' is-full' : '') + '" role="meter" aria-label="Space used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(p) + '"><i style="width:' + (s.used > 0 ? Math.max(0.6, p) : 0).toFixed(2) + '%"></i></div>' : '<p class="mm-p">How full your Mates’ computer is will show here once it can be read.</p>') +
        (chats && chats.near ? '<p class="mm-near">Files sent in chats are almost at their limit. When it is full, the oldest are deleted. Download the ones you want to keep, or delete the ones you don’t need.</p>' : '');
    }
    const row = (x) => {
      const m = x.chat ? X.mate(x.chat) : null, who = m ? m.name : x.on === 'computer' ? 'On the cloud computer' : '';
      return '<div class="mks-row" data-row="' + esc(x.id) + '"><button type="button" class="mks-n" data-do="open"><span class="mks-ic mm-th">' + (x.view && x.kind === 'pictures' && x.size <= 8388608 ? '<img src="' + esc(x.view) + '" alt="" width="40" height="40" loading="lazy" decoding="async">' : svg(iconOf(x), 19)) + '</span><span class="mks-t"><b dir="auto">' + esc(x.name) + '</b><small>' + esc([size(x.size), day(x.at), who, x.pinned && M.tab === 'pages' ? 'Pinned' : ''].filter(Boolean).join(' · ')) + '</small></span></button>' +
        (m ? '<span class="mm-who" data-tip="' + esc(m.name) + '">' + m.html + '</span>' : x.on === 'computer' ? '<span class="mm-who" aria-hidden="true">' + svg(J.pc, 17) + '</span>' : '') + '<button type="button" class="mks-r" data-do="menu" aria-haspopup="menu" aria-expanded="false" aria-label="More for ' + esc(x.name) + '">' + svg(J.dots, 19, 2.4) + '</button></div>';
    };
    function draw() {
      if (!M.alive()) return; shut();
      if (bad) return M.none(bad, () => load()); if (!list) return M.none('Loading…');
      if (!list.length) return M.none(q ? 'Nothing found for ' + quoted(q) + '.' : NONE[M.tab]);
      rows.innerHTML = list.map(row).join('') + (next ? '<div class="mm-end"><button type="button" class="mks-b" data-do="more">Show more</button></div>' : cut ? CUT : '');
    }
    // (A picture that can't be shown gives way to its icon.)
    rows.addEventListener('error', (e) => { const b = e.target.tagName === 'IMG' && e.target.closest('.mm-th'); if (b) b.innerHTML = svg(J.pic, 19); }, true);
    const ask = (after) => X.call(AT + '?kind=' + M.tab + (q ? '&q=' + encodeURIComponent(q) : '') + (after ? '&after=' + after : ''));
    async function load(quiet) {
      const me = ++n; if (!quiet) { list = null; bad = ''; next = 0; draw(); }
      const r = await ask(0); if (me !== n || !M.alive()) return; if (r.status !== 200 || !r.data || !Array.isArray(r.data.items)) { if (quiet) return; bad = why(r, 'Your files could not be loaded.'); return draw(); }
      list = r.data.items; next = r.data.next || 0; if (r.data.space) space = r.data.space; chats = r.data.chats || chats; cut = !!(r.data.computer && r.data.computer.cut); draw(); drawSpace();
    }
    async function more(b) {
      const me = n; b.setAttribute('aria-disabled', 'true'); const from = list.length, r = await ask(next); if (me !== n || !M.alive()) return;
      if (r.status !== 200 || !r.data || !Array.isArray(r.data.items)) { b.removeAttribute('aria-disabled'); return M.err(why(r, 'The rest could not be loaded. Try again.')); }
      const have = new Set(list.map((x) => x.id)), l = r.data.items.filter((x) => !have.has(x.id)), end = b.parentNode; list = [...list, ...l]; next = r.data.next || 0; M.err(''); end.insertAdjacentHTML('beforebegin', l.map(row).join('')); if (!next) end.outerHTML = cut ? CUT : ''; else b.removeAttribute('aria-disabled');
      const f = rows.querySelectorAll('.mks-row')[from]; if (f) f.querySelector('.mks-n').focus({ preventScroll: true });
    }
    // ── ONE FILE ──
    function shut(back) { if (!menu) return; const m = menu; menu = null; m.el.remove(); document.removeEventListener('pointerdown', m.out, true); m.b.setAttribute('aria-expanded', 'false'); if (back && m.b.isConnected) m.b.focus({ preventScroll: true }); }
    function openMenu(b, x) {
      const was = menu && menu.b === b; shut(); if (was) return; const m = x.chat && X.mate(x.chat), el = document.createElement('div'); el.className = 'mks-menu gf-menu mm-menu'; el.setAttribute('role', 'menu');
      el.innerHTML = [['open', 'Open'], ...(x.kind === 'pages' ? [['tab', 'Open in new tab'], ['share', 'Share'], ['vers', 'Versions']] : [['get', 'Download']]), ...(m ? [['chat', 'Go to chat']] : []), ['bin', 'Delete']].map(([k, w]) => '<button type="button" role="menuitem" data-m="' + k + '"' + (k === 'bin' ? ' class="is-bad"' : '') + '>' + w + '</button>').join('');
      b.parentNode.append(el); b.setAttribute('aria-expanded', 'true'); if (el.getBoundingClientRect().bottom > innerHeight - 8) el.classList.add('is-up'); el.firstChild.focus({ preventScroll: true });
      menu = { el, b, out: (e) => { if (!el.contains(e.target) && !b.contains(e.target)) shut(); } }; document.addEventListener('pointerdown', menu.out, true);
      el.onclick = (e) => { const k = e.target.closest('[data-m]'); if (!k) return; shut(true); ({ open: () => open(x), tab: () => tab(x), share: () => share(x), vers: () => vers(x), get: () => get(x), chat: () => X.chat(x.chat), bin: () => drop(x) })[k.dataset.m](); };
      el.onkeydown = (e) => { const l = [...el.children], i = l.indexOf(document.activeElement); if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); return shut(true); } const to = { ArrowDown: (i + 1) % l.length, ArrowUp: (i - 1 + l.length) % l.length, Home: 0, End: l.length - 1 }[e.key]; if (to !== undefined) { e.preventDefault(); l[to].focus(); } };
    }
    function open(x) {
      if (x.kind === 'pages') return X.page(x); if (!x.view) return get(x);
      if (/\.pdf$/i.test(x.name)) { window.open(x.view, '_blank', 'noopener'); return; }
      const v = x.kind === 'videos', W = over({ cls: 'is-file mm-see', label: x.name, html: '<div class="mks-dh"><h2 dir="auto">' + esc(x.name) + '</h2><button type="button" class="mks-r" data-get aria-label="Download">' + svg('<path d="M12 4v11M7.5 11L12 15.5 16.5 11M5 20h14"/>'.replace(/(\.\d)00/g, '$1'), 17) + '</button><button type="button" class="mks-r" data-x aria-label="Close">' + svg(I.x, 17) + '</button></div><div class="mks-view">' + (v ? '<video src="' + esc(x.view) + '" controls playsinline autoplay></video>' : '<img src="' + esc(x.view) + '" alt="' + esc(x.name) + '">') + '</div>' });
      W.box.querySelector('[data-x]').onclick = () => W.close(); W.box.querySelector('[data-get]').onclick = () => get(x); W.box.focus({ preventScroll: true });
      const m = W.box.querySelector('img, video'); m.onerror = () => { m.parentNode.innerHTML = '<p class="mks-none">This file could not be shown. You can download it.</p>'; };
    }
    /** Its own tab, with its comments; and who can open it: the box the Pages list has. */
    async function tab(x) { const u = x.link || await X.link(x.id); if (!u) return; const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove(); }
    async function share(x) {
      const u = x.link || await X.link(x.id); if (!u || !window.GFShare || !M.alive()) return;
      let h = document.querySelector('.gfs-host'); if (!h) { h = document.createElement('div'); h.className = 'gfs-host'; document.body.append(h); }
      window.GFShare.open({ link: u.split('/page/')[1], into: h, api: (path, o) => X.call('/' + path, o), onChange: (s) => { if (s && s.link) x.link = s.link; } });
    }
    /** A page's versions: the panel the Pages list has. One put back is the newest again, so the list is read once more. */
    function vers(x) {
      let W = null;
      const V = X.versions({ title: () => x.name, restored: () => load(true), paint: (err) => {
        if (!M.alive()) return; if (!V.id) return M.err(err ? err : '');
        if (!W) { W = over({ cls: 'is-file mm-vers', label: 'Versions of ' + x.name, html: '<div class="mks-dh"><h2 dir="auto">Versions of ' + esc(x.name) + '</h2><button type="button" class="mks-r" data-x aria-label="Close">' + svg(I.x, 17) + '</button></div><p class="mks-err" role="alert" hidden></p><div class="mm-verl"></div>' }); W.box.querySelector('[data-x]').onclick = () => W.close(); W.box.focus({ preventScroll: true }); }
        const e = W.box.querySelector('.mks-err'), l = W.box.querySelector('.mm-verl'); e.hidden = !err; e.textContent = err || ''; l.innerHTML = V.html(); V.bind(l);
      } });
      M.err(''); V.toggle(x.id);
    }
    async function get(x) {
      M.err(''); const slow = x.on === 'computer' ? setTimeout(() => window.MateSkills.ui.toast('Starting the computer to get it…', true), 1500) : 0;
      const r = await X.call(x.on === 'computer' ? AT + '/file?id=' + encodeURIComponent(x.id) : '/projects/gloopy-main/files/' + encodeURIComponent(x.id), { file: x.name, limit: 120000 }); clearTimeout(slow); if (!M.alive()) return;
      if (!r.blob) return M.err(quoted(x.name) + ' was not downloaded. ' + why(r, 'Try again.'));
      const href = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result || '')); fr.onerror = () => ok(''); fr.readAsDataURL(r.blob); }); if (!href) return M.err(quoted(x.name) + ' could not be saved.');
      const a = document.createElement('a'); a.href = href; a.download = x.name; document.body.append(a); a.click(); a.remove();
    }
    async function drop(x) {
      if (!(await window.MateSkills.ui.ask('Delete ' + quoted(x.name) + '?', x.kind === 'pages' ? 'The page and its link go away for good.' : x.on === 'computer' ? 'It goes away from your Mates’ computer for good.' : 'It goes away for good, also from the chat.', 'Delete', '', true)) || !M.alive()) return;
      const r = await X.call(AT, { method: 'POST', body: JSON.stringify({ remove: x.id }) }); if (!M.alive()) return; if (r.status !== 200 || !r.data || r.data.error) return M.err(quoted(x.name) + ' was not deleted. ' + why(r, 'Try again.'));
      M.err(''); if (list) list = list.filter((y) => y.id !== x.id); const e = rows.querySelector('[data-row="' + CSS.escape(x.id) + '"]'); if (e) e.remove(); if (list && !list.length) draw(); if (r.data.chats) chats = r.data.chats; if (r.data.space) space = r.data.space; drawSpace(); window.MateSkills.ui.toast('Deleted'); $('h1').focus({ preventScroll: true });
    }
    rows.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return; if (b.dataset.do === 'more') { if (b.getAttribute('aria-disabled') !== 'true') more(b); return; }
      const x = list.find((y) => y.id === b.closest('[data-row]').dataset.row); if (x) (b.dataset.do === 'menu' ? openMenu(b, x) : open(x));
    });
    load();
    // (Then how it is right now, if the computer is on: a list that grew is drawn again, unless the person went on.)
    X.call(AT + '?look=1').then((r) => { if (!M.alive() || r.status !== 200 || !r.data) return; if (r.data.space) { space = r.data.space; drawSpace(); } if (r.data.changed && !menu && (!list || list.length <= 60)) load(true); }, () => {});
  }
  window.MateMore.storage = storage;
})();
