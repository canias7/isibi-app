// MATES' SKILLS (2026-12-26): the Plugins page as it is for Mates. A small switch in the top bar, Skills or Connectors; under Skills, Yours
// and the Marketplace. Coder's Plugins page is this one too (coder-plugins.js hub gives `coder`), with Coder's own skills: CODERS, below.
//
//   MateSkills.hub({ X, tab, note })   opens it; X is what the page gives coder-plugins.js: call(path, init), fold(words) and mateConnectors (mate-connectors.js)
//
// The server's side is /mate-skills. A skill is a name, when to use it, instructions and files; the texts are shown as they were typed,
// never as a page. The browser's and the phone's Back go one step at a time: a pop-up, editing, the opened skill, the list, out. Each step
// is an entry of the history, { mks: { at, id, market } }, at the page's one address. Leaving with something unsaved asks first.
(function () {
  'use strict';
  const D = document, esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  /** Instructions to read: words between two ** are bold, without the stars; everything else, a path or code with stars too, as it was written. */
  const bolded = (t) => esc(t).split(/(`[^`\n]*`)/).map((x, i) => (i % 2 ? x : x.replace(/(^|[\s(\[])\*\*(?![\s*/.])([^*\n]*[^\s*/])\*\*(?![\w*/])/g, '$1<b>$2</b>'))).join('');
  const svg = (d, n, w) => '<svg width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = {
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>', find: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', sort: '<path d="M7 4v16M7 20l-3-3M7 20l3-3M13 6h8M13 12h6M13 18h4"/>',
    ok: '<path d="M5 12.5l4.5 4.5L19 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', pen: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="m9 12 2 2 4-4"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    sheet: '<path d="M6 3h8l5 5v13H6zM9 12h7v6H9zM12.5 12v6M9 15h7"/>', code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>', doc: '<path d="M6 3h8l5 5v13H6zM14 3v5h5M9 13h6M9 17h4"/>', note: '<path d="M5 4h14v16H5zM9 9h6M9 13h6"/>', pic: '<path d="M4 5h16v14H4zM4 16l4.5-4.5L13 16l2.5-2.5L20 18"/><circle cx="15.5" cy="9" r="1.2"/>',
  };
  // How long an answer is waited for before the page says that none came (a file on its way has no such limit).
  const WAIT = { read: 30000, change: 60000 };
  // The most there can be, as the server has it.
  const MOST = { name: 60, when: 250, text: 20000, skills: 100, files: 20, file: 10 * 1048576, all: 25 * 1048576, fname: 120 };
  const SORTED = {
    yours: [['new', 'Newest first'], ['old', 'Oldest first'], ['az', 'Name A to Z'], ['za', 'Name Z to A'], ['used', 'Last used'], ['most', 'Most used'], ['on', 'On first'], ['mine', 'Made by me first']],
    market: [['pop', 'Most popular', 'Popular'], ['trend', 'Trending'], ['new', 'Newest first'], ['upd', 'Recently updated'], ['az', 'Name A to Z'], ['za', 'Name Z to A'], ['gf', 'Made by Go Farther first', 'Go Farther first']],
  };
  const GF = 'Go Farther';
  const REVIEW = 'Go Farther reviews every skill for safety and security, but can’t guarantee it will work as intended.';
  const num = (n) => Number(n) || 0, by = (f) => (a, b) => num(b[f]) - num(a[f]), name = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base', numeric: true }), tie = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const then = (...l) => (a, b) => { for (const f of l) { const n = f(a, b); if (n) return n; } return 0; }, first = (t) => (a, b) => (t(b) ? 1 : 0) - (t(a) ? 1 : 0);
  const ORDER = {
    yours: { new: then(by('at'), name), old: then((a, b) => num(a.at) - num(b.at), name), az: then(name, by('at')), za: then((a, b) => name(b, a), by('at')), used: then(by('usedAt'), by('at'), name), most: then(by('uses'), by('at'), name), on: then(first((s) => s.on), by('at'), name), mine: then(first((s) => s.mine), by('at'), name) },
    market: { pop: then(by('adds'), name), trend: then(by('week'), by('adds'), name), new: then(by('at'), name), upd: then(by('updatedAt'), name), az: name, za: (a, b) => name(b, a), gf: then(first((m) => m.by === GF), by('adds'), name) },
  };
  const phone = () => !!(window.gfPhoneUI && window.gfPhoneUI.on());
  const long = (t) => [...String(t || '')].length, nfc = (t) => String(t || '').normalize('NFC'), com = (n) => Number(n).toLocaleString('en-US');
  const whyNot = (r, or, who = 'Mate') => (r && r.status === 401 ? 'You are not signed in to this account any more. Copy what you want to keep before you leave.' : r && r.data && typeof r.data.error === 'string' && r.data.error.replace(/^Coder (?=could not be reached)/, who + ' ')) || or || 'That did not work. Try again.';
  const mb = (n) => (n < 1024 ? num(n) + ' bytes' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (Math.ceil(n / 104857.6) / 10) + ' MB');
  const quoted = (t) => '“\u2068' + t + '\u2069”'; // (kept apart from the sentence, whichever way it is written)

  // ── FILES ── what a file is called and drawn as
  /** A text file's words, whichever way the computer that wrote it saved them, as the server reads a SKILL.md. `cut`: only its beginning. */
  const wordsOf = (buf, cut) => { const b = new Uint8Array(buf), as = (e, fatal) => new TextDecoder(e, { fatal: !!fatal }).decode(b, { stream: !!cut }); if (b[0] === 0xff && b[1] === 0xfe) return as('utf-16le'); if (b[0] === 0xfe && b[1] === 0xff) return as('utf-16be'); try { return as('utf-8', true); } catch (e) { return as('windows-1252'); } };
  const ext = (n) => (/\.([A-Za-z0-9]{1,8})$/.exec(String(n || '')) || [])[1] || '';
  const guess = (n) => { const e = ext(n).toLowerCase(); return /^(xlsx?|csv|ods|tsv)$/.test(e) ? 'Excel' : /^(py|js|mjs|ts|sh|rb|ps1|php|pl|r|sql)$/.test(e) ? 'Script' : e === 'pdf' ? 'PDF' : /^docx?$/.test(e) ? 'Word' : /^(txt|md)$/.test(e) ? 'Text' : /^(png|jpe?g|gif|webp|svg|heic|bmp)$/.test(e) ? 'Picture' : /^(zip|gz|tar|7z|rar)$/.test(e) ? 'Zip' : 'File'; };
  const kindOf = (f) => f.kind || guess(f.name);
  const bare = (f) => { const e = ext(f.name), b = e ? f.name.slice(0, -e.length - 1) : ''; return b && kindOf(f) !== 'File' ? b : f.name; };
  const iconOf = (k) => I[/excel|sheet|csv|table|numbers/i.test(k) ? 'sheet' : /script|code/i.test(k) ? 'code' : /^text|markdown|note/i.test(k) ? 'note' : /picture|image|photo/i.test(k) ? 'pic' : 'doc'];

  // ── A BOX OVER THE PAGE ── Escape, Tab kept inside, focus given back; on a phone it stays above the keyboard.
  const open = [];
  const SHUT = '<button type="button" class="mks-r" data-x aria-label="Close">' + svg(I.x, 18) + '</button>'; // (the X of every window with fields)
  /** The top of a window: its name and the X. (For the other files' windows too, with `above`.) */
  const head = (name, id) => '<div class="mks-dh"><h2 dir="auto"' + (id ? ' id="' + esc(id) + '"' : '') + '>' + esc(name) + '</h2>' + SHUT + '</div>';
  /** Keeps the window `v` above a phone's keyboard; `stack`: its buttons go under each other when they don't fit side by side. Gives back what ends that. */
  function above(v, stack) {
    const W = window.visualViewport, row = () => { const r = stack && v.querySelector('.mks-end'); if (!r) return; r.classList.remove('is-tall'); const l = [...r.children]; r.classList.toggle('is-tall', l.reduce((n, b) => n + b.offsetWidth + 9, -9) > r.clientWidth); };
    const fit = () => { row(); if (!W) return; v.style.setProperty('--mks-kb', Math.max(0, Math.round(window.innerHeight - W.height - W.offsetTop)) + 'px'); v.style.setProperty('--mks-h', Math.round(W.height) + 'px');
      // (A phone turned round with its keyboard up leaves so little that all of the box scrolls, not only what is between its title and its buttons.)
      v.classList.toggle('is-low', W.height < 300); const a = D.activeElement; if (!v.contains(a) || !a.matches('input, textarea')) return; const r = a.getBoundingClientRect(); if (r.top > W.height - 60 || r.bottom < 60) a.scrollIntoView({ block: 'nearest' }); };
    const o = stack && new MutationObserver(row); if (o) o.observe(v, { childList: true, subtree: true });
    if (W) { W.addEventListener('resize', fit); W.addEventListener('scroll', fit); } fit();
    return () => { if (o) o.disconnect(); if (W) { W.removeEventListener('resize', fit); W.removeEventListener('scroll', fit); } };
  }
  function layer(cls, label, html, o) {
    const from = D.activeElement, v = D.createElement('div'); v.className = 'mks-veil ' + cls;
    v.innerHTML = '<div class="mks-box" role="' + (o.role || 'dialog') + '" aria-modal="true" aria-label="' + esc(label) + '" tabindex="-1">' + html + '</div>';
    const box = v.firstChild, L = { box };
    const key = (e) => {
      if (open[open.length - 1] !== L || e.isComposing || D.querySelector('body > .cd-sure-ask')) return; // (the page's own "are you sure" over it has the keys: Esc closed this one and left the question standing. 2027-01-01)
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return o.esc(); }
      if (e.key !== 'Tab') return;
      const f = [...box.querySelectorAll('button, input, textarea, [tabindex="0"]')].filter((x) => !x.disabled && x.tabIndex >= 0 && !x.closest('[inert]') && x.getClientRects().length), a = D.activeElement; if (!f.length) return e.preventDefault();
      if (!box.contains(a) || a === box || (e.shiftKey ? a === f[0] : a === f[f.length - 1])) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
    };
    L.close = (quiet) => { const i = open.indexOf(L); if (i < 0) return; open.splice(i, 1); D.removeEventListener('keydown', key, true); rest(); v.remove(); if (!quiet && from && from.isConnected && from.focus) from.focus({ preventScroll: true }); if (o.gone) o.gone(); };
    let down = null; v.addEventListener('pointerdown', (e) => { down = e.target; }); v.addEventListener('click', (e) => { if (e.target === v && down === v) o.esc(); });
    D.addEventListener('keydown', key, true); const rest = above(v);
    D.body.append(v); open.push(L); return L;
  }
  /** Yes or no; `no` is what the other button says. */
  const ask = (title, text, yes, no, bad) => new Promise((done) => {
    let said = false;
    const L = layer('is-ask', title, '<h2 dir="auto">' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="mks-end"><button type="button" class="mks-b" data-no>' + esc(no || 'Cancel') + '</button><button type="button" class="mks-b is-k' + (bad ? ' is-bad' : '') + '" data-yes>' + esc(yes) + '</button></div>', { role: 'alertdialog', esc: () => L.close(), gone: () => done(said) });
    L.box.querySelector('[data-no]').onclick = () => L.close(); L.box.querySelector('[data-yes]').onclick = () => { said = true; L.close(); };
    L.box.querySelector('[data-no]').focus();
  });
  /** A question whose answer no longer matters goes, as if it was answered no. */
  const hush = () => [...open].forEach((L) => { if (L.box.getAttribute('role') === 'alertdialog') L.close(true); });
  let toastT = 0;
  /** THE ONE SHORT BLACK NOTE (2027-01-01): Coder's, the Mates' and the phone apps'. At the bottom, over the box you write in where there is one.
   *  Something done has a tick and stays two seconds; a whole sentence, or something not done (`no`), five. `o`: act and fn, one thing to press; cls, whose it is. */
  function toast(t, no, o = {}) {
    D.querySelectorAll('.mks-toast').forEach((x) => x.remove()); const e = D.createElement('div'); e.className = 'mks-toast' + (o.cls ? ' ' + o.cls : ''); e.setAttribute('role', 'status'); overBox(e); D.body.append(e);
    e.innerHTML = (no ? '' : svg(I.ok, 17, 2.2)) + '<span>' + esc(t) + '</span>'; if (o.act) { const b = D.createElement('button'); b.type = 'button'; b.textContent = o.act; b.onclick = () => { e.remove(); o.fn(); }; e.append(b); }
    clearTimeout(toastT); toastT = setTimeout(() => e.remove(), no || o.act || String(t).length > 36 ? 5000 : 2000); return e;
  }
  /** Where a note stands: over the chat's own box when nothing lies on it, else at the bottom (mate-skills.css). */
  function overBox(e) {
    for (const f of D.querySelectorAll('.cd-compose, .mg-box')) { const r = f.getBoundingClientRect(), x = r.left + r.width / 2, at = r.width > 1 && r.height > 1 && D.elementFromPoint(x, r.top + r.height / 2); if (!at || !f.contains(at)) continue; const line = [...f.parentNode.querySelectorAll(':scope > :is(.cd-bgline, .cd-goalbar, .cd-loopline)')].map((l) => l.getBoundingClientRect()).filter((l) => l.height > 1); // (and over a line that stands on it, such as "2 running tasks")
      Object.assign(e.style, { left: x + 'px', bottom: innerHeight - Math.min(r.top, ...line.map((l) => l.top)) + 10 + 'px', marginLeft: 0 }); return; }
  }

  // WHAT IS CODER'S OWN IN THE SKILLS PART (2026-12-27; src/coder-skills-page.mjs): a skill is typed as /name, so that is how it is written, and its name is
  // made one that can be typed when it is saved. Go Farther's 21 stand beside the person's own, and can only be switched off.
  const CODERS = {
    api: '/coder-skills', kept: 'gf_coder_skills_sort', slash: '/', market: 'Discover', max: { name: 64, skills: 50 }, eg: ['product-photos', 'When I add new pictures to the shop', 'What Coder should do'],
    sorts: [['az', 'A to Z'], ['za', 'Z to A'], ['new', 'Newest first'], ['old', 'Oldest first'], ['on', 'On first'], ['mine', 'Made by me first']],
    tidy: (t) => { const n = String(t || '').trim().replace(/^\//, ''); return /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(n) || long(n) > 64 ? n : n.normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^[-_]+|[-_]+$/g, ''); },
  };
  function hub({ X, tab, note, coder, skill }) {
    // (Coder's page is not the Mates' one: it was told that Mate could not be reached. 2026-12-29.)
    const why = coder ? (r, or) => whyNot(r, or, 'Go Farther') : whyNot;
    // (CODER'S PLUGINS PAGE IS THIS ONE TOO, 2026-12-27: `coder` is { tabs: [[key, word, its page's key in coder.js PAGE], …], pane(key, ctx) }. A pane is what
    // a tab but Skills shows: { root, at(), back(quiet), open(id, quiet), say(note), end() }, as mate-connectors.js make gives; ctx is what make takes.)
    const TABS = coder ? coder.tabs : [['skills', 'Skills', 'skills'], ['connectors', 'Connectors', 'pconnectors']], HASH = /^(skills|plugins|pconnectors)$/;
    const paneOf = (k, x) => (coder ? coder.pane(k, x) : k === 'connectors' ? window.MateConnectors.make({ X: X.mateConnectors, ...x }) : null), topOf = (h) => (TABS.find((t) => t[2] === h) || TABS[0])[0];
    const C = coder ? CODERS : null, MAX = C ? { ...MOST, ...C.max } : MOST, SORTS = C ? { ...SORTED, yours: C.sorts } : SORTED, KEPT = C ? C.kept : 'gf_mate_skills_sort', MARKET = C ? C.market : 'Marketplace';
    const nm = (x) => (C ? C.slash : '') + x.name, tidy = (t) => (C ? C.tidy(t) : t.trim()); // (a skill's name as it is written on the page, and as it is kept)
    const P = window.CoderPage, call = async (p, i) => { const r = await X.call((C ? C.api : '/mate-skills') + p, i && (i.raw || i.file) ? i : { limit: i ? WAIT.change : WAIT.read, ...i }); if (C && coder.changed && i && i.method && !i.raw && r && r.status === 200) coder.changed(); return r; }, at1 = (id, market) => '/' + (market ? 'market/' : '') + encodeURIComponent(id);
    const panes = {}; let kept = {}; const pane = () => panes[V.top] || null; try { kept = JSON.parse(localStorage.getItem(KEPT) || '{}') || {}; } catch (e) { /* none */ }
    const sortOf = (t) => (Object.prototype.hasOwnProperty.call(ORDER[t], kept[t]) ? kept[t] : SORTS[t][0][0]);
    // (`at`: the opened skill, { id, market, s, err }; `edit`: what is typed in it; `fresh`: the one just made, first in the list whatever the order.)
    const V = { top: TABS.some((t) => t[0] === tab) ? tab : 'skills', tab: 'yours', q: { yours: '', market: '' }, skills: null, market: [], err: '', say: '', fresh: '', at: null, edit: null, busy: new Set(), n: 0, scroll: 0, menu: false }; // (`n`: how many changes were saved)
    const page = D.createElement('div'); page.className = 'cx sk pgx mks'; page.setAttribute('role', 'dialog'); page.setAttribute('aria-label', 'Plugins');
    page.innerHTML = '<div class="cx-in"><div class="mks-body' + (coder ? ' is-cp pgx-body' : '') + '"></div></div>';
    const body = page.querySelector('.mks-body'), $ = (s) => page.querySelector(s), alive = () => page.isConnected, rowOf = (id) => $('[data-row="' + CSS.escape(id) + '"]');
    const keyOf = () => TABS.find((t) => t[0] === V.top)[2];
    if (!coder && P.hash() === 'plugins') P.setHash('skills', 'replace'); // (the address without a tab is Skills here)
    const here = !!(P.cur && P.cur.page.classList.contains('mks-page')); // (pressed in the sidebar while it is open: its list)
    P.mount(page, keyOf(), () => { off(); page.remove(); });
    if (here && history.state && history.state.mks) try { history.pushState(null, '', location.href); } catch (e) { /* none */ }
    const cur = P.cur, bar = cur.page.querySelector('.cd-page-bar'), sw = D.createElement('div'); cur.page.classList.add('mks-page');
    sw.className = 'mks-top'; sw.setAttribute('role', 'tablist'); sw.setAttribute('aria-label', coder ? 'Plugins' : 'Skills or Connectors'); if (coder) sw.classList.add('is-3'); bar.append(sw);
    // (ONE ARROW, 2026-12-26: over an opened skill the page's own says where one step back leads, and goes there, as a phone's round one does.)
    const arrow = bar.querySelector('.cd-page-back'), words = arrow.lastChild, out = words.nodeType === 3 ? words.textContent : '';
    const drawTop = () => { const o = pane(), m = o && o.at(); if (window.gfMotion) window.gfMotion.step(cur.page, V.edit || /\|/.test(m || '') ? 2 : V.at || m ? 1 : 0); if (out) words.textContent = m ? (coder ? o.word || TABS.find((t) => t[0] === V.top)[1] : 'Your connectors') : !V.at ? out : V.at.market ? MARKET : 'Skills'; sw.hidden = !coder && !!V.at; sw.innerHTML = TABS.map(([k, n]) => '<button type="button" role="tab" data-mks-top="' + k + '" aria-selected="' + (V.top === k) + '"' + (V.top === k ? '' : ' tabindex="-1"') + '>' + n + '</button>').join(''); };
    sw.onclick = (e) => { const b = e.target.closest('[data-mks-top]'); if (!b) return; if (b.dataset.mksTop === V.top) { const o = pane(); if (V.at || (o && o.at())) cur.step(); } else { toTop(b.dataset.mksTop, true); sw.querySelector('[aria-selected="true"]').focus({ preventScroll: true }); } };
    const arrows = (box) => box.addEventListener('keydown', (e) => { if (!/^Arrow(Left|Right)$/.test(e.key) || !e.target.matches('.mks-top [role="tab"], .mks-tabs [role="tab"]')) return; const l = [...e.target.parentNode.children], o = l[(l.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]; if (o && o !== e.target) { e.preventDefault(); o.click(); } });
    arrows(sw); arrows(body);
    let path = location.pathname + location.search;
    function toTop(k, push) { const o = pane(); if (push && o) while (o.back(true)); if (o && o.redo) { o.end(); delete panes[V.top]; } if (push && V.at) V.at = null; V.top = k; V.say = ''; V.menu = false; if (push) P.setHash(keyOf()); path = location.pathname + location.search; cur.hash = keyOf(); draw(); cur.page.scrollTop = 0; if (k === 'skills' && !pane() && !V.skills) load(); }

    // ── ONE STEP BACK AT A TIME ──
    let skip = 0, pop = null, seen = null; // (`pop`: New skill's window; `seen`: a file's)
    // (A step taken while one back is on its way waits for it: pushed at once, the back would take that one away.)
    let late = []; const step = (x) => { if (skip) { late.push(x); return; } try { history[deep() >= DEEP[x.at] ? 'replaceState' : 'pushState']({ mks: x }, '', path); } catch (e) { /* none */ } };
    // (How deep an entry is: the list 0, an opened skill or New skill 1, editing or a file 2. After a reload or a Forward an entry can be deeper than what shows.)
    const DEEP = { open: 1, new: 1, edit: 2, file: 2, cx: 1, cxnew: 1, cx2: 2 }, deep = () => { const m = history.state && history.state.mks; return (m && DEEP[m.at]) || 0; };
    let going = 0, want = 0; // (entries that are being gone back, and how deep that leads)
    const unstep = (to) => { while (late.length && DEEP[late[late.length - 1].at] > to) late.pop(); const n = late.length ? 0 : deep() - going - to; if (n > 0) { skip++; want = to; going += n; history.go(-n); } };
    const same = (a, b) => a.name === b.name && a.when === b.when && a.text === b.text && a.files.map((f) => f.id || f.key).join() === b.files.map((f) => f.id || f.key).join();
    const dirty = () => (pop ? pop.typed() : !!V.edit && !same(V.edit.now, V.edit.was));
    // (One question at a time, whoever asks: its answer goes to all of them.)
    let asked = null; const leave = (t) => (asked = asked || ask('Leave without saving?', t || (pop ? 'What you typed will be lost.' : 'Your changes will be lost.'), 'Leave', 'Keep editing', true).then((y) => { asked = null; return y; }));
    cur.unsaved = () => (dirty() ? { ask: leave, drop: forget, hush } : null);
    const forget = () => { hush(); if (V.edit) { V.edit.files.stop(); V.edit = null; } if (pop) { const p = pop; pop = null; p.files.stop(); p.L.close(true); } if (seen) { const L = seen; seen = null; L.close(true); } };
    const mates = (p) => /^\/gloopy(\/|$)/.test(p);
    // (A skill of Coder's is known by its name, so a new name is a new id: an entry of the history that still has the old one is put right when it is reached.)
    const moved = new Map(), renew = () => { const m = history.state && history.state.mks; if (!m || !moved.has(m.id)) return; let id = m.id; while (moved.has(id)) id = moved.get(id); try { history.replaceState({ mks: { ...m, id } }, '', location.pathname + location.search); } catch (e) { /* none */ } };
    function popped(e) {
      renew();
      // (Our own step back is let by; pressed again while it was on its way, the browser may tell of both at once, further back than ours.)
      if (skip) { skip--; if (skip || (deep() === want && HASH.test(P.hash()))) { e.stopImmediatePropagation(); if (!skip) { going = 0; const l = late; late = []; l.forEach(step); } return; } late = []; going = 0; }
      if (dirty()) {
        e.stopImmediatePropagation(); if (!pop && !deep()) step({ at: 'open', id: V.at.id }); step(pop ? { at: 'new' } : { at: 'edit', id: V.at.id });
        if (open.some((L) => L.box.getAttribute('role') === 'alertdialog')) return;
        leave().then((y) => { if (y) { forget(); draw(); history.back(); } }); return;
      }
      const h = P.hash(); if (!HASH.test(h) || mates(location.pathname) !== mates(path)) return; // (the desktop app's address is the same for Mates and Coder)
      const was = V.edit ? '[data-mks="edit"]' : seen ? '.mks-f[data-id="' + CSS.escape(seen.file) + '"]' : pop ? '.mks-new' : '', back = () => { const b = was && $(was); if (b) b.focus({ preventScroll: true }); }; e.stopImmediatePropagation(); shutMenu(); forget();
      const k = topOf(h); if (k !== V.top) { V.at = null; toTop(k); }
      const s = (history.state && history.state.mks) || null;
      const cx = pane(); if (cx) { const id = s && /^cx2?$/.test(s.at) ? s.id : ''; if (cx.at() && cx.at() !== id) cx.back(true); else if (!id) cx.back(true); if (id && cx.at() !== id) cx.open(id, true); return; }
      if (s && s.id && k === 'skills') { if (V.at && V.at.id === s.id) { draw(); back(); } else show(s.id, s.market === true); } else if (V.at) closed(); else { draw(); back(); }
    }
    // (Whatever else on the page leads away from what is not saved: asked first, then pressed again.)
    let again = false;
    function pressed(e) {
      const t = e.target; if (again || !t.closest || page.contains(t) || t.closest('.mks-veil, .mks-pick, .tm-over') || !dirty()) return;
      // (A team's window asks by itself too: goTo. The account's card: its tabs lead nowhere, and going to a team or to Personal asks by itself, auth.js goTo. It closes under the question.)
      const card = t.closest('.ac-card, .ac-sheet'); if (card && t.closest('[data-tab], [data-sw^="team:"], [data-sw="own"]')) return;
      const b = t.closest('button, a, [role="button"], [data-chat]'); if (!b || b.getAttribute('aria-haspopup') === 'menu' || (/^gf(Email|MeAv)$/.test(b.id) && window.gfAccount && !phone())) return; // (the name opens the account's card, over the page)
      e.preventDefault(); e.stopImmediatePropagation(); if (card && window.gfAccount) window.gfAccount.close(); const own = b.id ? '#' + CSS.escape(b.id) : b.dataset.gl ? '[data-gl="' + CSS.escape(b.dataset.gl) + '"]' : b.dataset.chat ? '[data-chat="' + CSS.escape(b.dataset.chat) + '"]' : '';
      leave().then((y) => { if (!y) return; if (V.edit && b === arrow) return stopEdit(); forget(); const x = b.isConnected || card ? b : own && D.querySelector(own); if (x) { again = true; try { x.click(); } finally { again = false; } } });
    }
    // (Settings by its keys, Ctrl or Cmd and a comma, leads away as well.)
    const byKeys = (e) => { if (e.key !== ',' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || !dirty()) return; e.preventDefault(); e.stopImmediatePropagation(); if (!open.some((L) => L.box.getAttribute('role') === 'alertdialog')) leave().then((y) => { if (y) { forget(); P.open('set'); } }); };
    // (Not in the desktop app: it asks nothing for this, and the window would only refuse to close or to load again.)
    const unload = (e) => { if (dirty() && !window.gofartherDesktop) { e.preventDefault(); e.returnValue = ''; } };
    const tip = () => $('.mks-rev.is-open'), noTip = () => { const r = tip(); if (r) { r.classList.remove('is-open'); r.querySelector('.mks-i').setAttribute('aria-expanded', 'false'); } };
    const keys = (e) => { if (e.key !== 'Escape' || open.length || e.defaultPrevented || e.isComposing) return; if (V.menu) { e.preventDefault(); shutMenu(true); } else if (tip()) noTip(); else if (V.edit) cancel(); else if (C) { e.preventDefault(); if (!cur.step()) P.close(); } }; // (Coder's page is left by Escape, as its other pages are)
    const outside = (e) => { if (V.menu && !(e.target.closest && e.target.closest('.mks-sort'))) shutMenu(); const r = tip(); if (r && !r.contains(e.target)) noTip(); };
    window.addEventListener('popstate', popped, true); window.addEventListener('keydown', byKeys, true); D.addEventListener('click', pressed, true); window.addEventListener('beforeunload', unload); D.addEventListener('keydown', keys); D.addEventListener('pointerdown', outside, true);
    // ── FILES DROPPED ── anywhere over New skill's window, or on the page while it is edited: added, as Add files does. Anywhere else a word says
    // where they go. (The browser never opens one in the page's place.)
    const DRAG = ['dragenter', 'dragover', 'drop']; let dragT = 0; const mark = (e) => { D.querySelectorAll('.mks-drop').forEach((x) => { if (x !== e) x.classList.remove('mks-drop'); }); if (e) e.classList.add('mks-drop'); clearTimeout(dragT); if (e) dragT = setTimeout(mark, 900); };
    function dragged(e) {
      const d = e.dataTransfer; if (!d || ![...(d.types || [])].includes('Files')) return; e.preventDefault(); e.stopImmediatePropagation();
      const top = open[open.length - 1], E = V.edit, on = pop && top === pop.L ? pop.L.box : E && !top && cur.page.contains(e.target) ? $('.mks-form') : null, wait = pop ? pop.wait() : E && E.busy;
      if (e.type !== 'drop') { d.dropEffect = 'copy'; return mark(wait ? null : on); }
      mark(); if (!on) return toast(pop || E ? (top && top !== (pop && pop.L) ? 'Answer the question first, then drop the files again.' : 'Drop the files on the skill you are editing.') : 'To add files to a skill, open New skill or edit one of yours.', true);
      if (wait) return toast('One moment. Drop the files again when it is done.', true);
      const said = [], l = []; [...(d.items || [])].filter((i) => i.kind === 'file').forEach((i) => { const f = i.getAsFile(), dir = i.webkitGetAsEntry && i.webkitGetAsEntry(); if (dir && dir.isDirectory) said.push(quoted(dir.name) + ' was not added: it is a folder.'); else if (f) l.push(f); });
      if (l.length || said.length) (pop ? pop.take : E.files.add)(l, said);
    }
    DRAG.forEach((k) => window.addEventListener(k, dragged, true));
    function off() { for (const k of Object.keys(panes)) { panes[k].end(); delete panes[k]; } late = []; going = 0; window.removeEventListener('popstate', popped, true); window.removeEventListener('keydown', byKeys, true); D.removeEventListener('click', pressed, true); window.removeEventListener('beforeunload', unload); D.removeEventListener('keydown', keys); D.removeEventListener('pointerdown', outside, true); DRAG.forEach((k) => window.removeEventListener(k, dragged, true)); mark(); forget(); }
    /** The arrow over an opened skill, and the phone's Back (phone-app.js): true while there is a step inside the page. */
    cur.step = () => { if (pane()) return pane().back(); if (V.menu) shutMenu(true); else if (V.edit) cancel(); else if (V.at) goList(); else return false; return true; };
    arrow.onclick = () => { if (!((V.at || (pane() && pane().at()) || phone()) && cur.step())) P.close(); };

    // ── READING ──
    async function load(quiet) { // (`quiet`: again, behind what shows; one that fails leaves the list as it is)
      if (!quiet) { V.err = ''; if (V.top === 'skills' && !pane() && !V.at) draw(); }
      let n, r; do { n = V.n; r = await call(''); if (!alive()) return; } while (V.n !== n && r && r.status === 200); // (something was saved meanwhile: that answer is an old one)
      if (!r || r.status !== 200 || !r.data || !Array.isArray(r.data.skills)) { if (quiet) return; V.err = why(r, 'Your skills could not be loaded.'); }
      // (A switch that is on its way keeps its row, and what was pressed.)
      else { V.err = ''; V.skills = r.data.skills.map((x) => { const o = V.busy.has('on:' + x.id) && find(x.id); return o ? Object.assign(o, x, { on: o.on }) : x; }); V.market = Array.isArray(r.data.market) ? r.data.market : []; order(); }
      if (V.top === 'skills' && !pane() && !V.at) { if ($('.mks-rows')) fill(); else draw(); }
    }
    /** The list's rows again, when the list shows; what is typed over them stays. */
    function fill() { const h = $('.mks-head'); if (!h) return; h.classList.toggle('is-none', V.tab === 'yours' && !!V.skills && !V.skills.length); $('.mks-rows').setAttribute('aria-busy', String(!V.skills && !V.err)); drawRows(); }
    /** One that was deleted, here or somewhere else. */
    function gone(id, market) { if (market) { V.market = V.market.filter((x) => x.id !== id); return; } const s = find(id), m = s && s.from && find(s.from, true); if (m) m.added = false; if (V.skills) V.skills = V.skills.filter((x) => x.id !== id); }
    /** The order is made when the list is asked for, so a switch does not move its row away from the finger. */
    function order() { if (!V.skills) return; V.skills.sort(then(ORDER.yours[sortOf('yours')], tie)); V.market.sort(then(ORDER.market[sortOf('market')], tie)); const i = V.fresh ? V.skills.findIndex((s) => s.id === V.fresh) : -1; if (i > 0) V.skills.unshift(...V.skills.splice(i, 1)); }
    const find = (id, market) => (market ? V.market : V.skills || []).find((x) => x.id === id);
    const full = () => ((V.skills || []).filter((s) => !s.team && !s.ours).length >= MAX.skills ? 'You have ' + MAX.skills + ' skills' + (C ? ' of your own' : '') + ', the most there can be. Delete one to make room.' : '');

    // ── THE LIST ──
    const byOf = (s) => '<small dir="auto">By <bdi>' + esc(s.by) + '</bdi></small>';
    const addHTML = (m, k) => (m.added ? '<span class="mks-added" tabindex="-1">' + svg(I.ok, 16, 2.2) + 'Added</span>' : '<button type="button" class="mks-b' + (k ? ' is-k' : ' is-s') + '" data-mks="add" data-id="' + esc(m.id) + '" aria-label="Add ' + esc(nm(m)) + '"' + (V.busy.has('add:' + m.id) ? ' aria-disabled="true">Adding…' : '>Add') + '</button>');
    const onOff = (s) => '<button type="button" role="switch" class="mks-sw" data-mks="on" data-id="' + esc(s.id) + '" aria-checked="' + !!s.on + '" aria-label="' + esc(nm(s)) + '"><span aria-hidden="true">' + (s.on ? 'On' : 'Off') + '</span></button>';
    const row = (s, m) => '<div class="mks-row' + (!m && !s.on ? ' is-off' : '') + '" role="listitem" data-row="' + esc(s.id) + '"><button type="button" class="mks-n" data-mks="open" data-id="' + esc(s.id) + '"><span class="mks-ic">' + svg(I.book, 18) + '</span><span class="mks-t"><b dir="auto">' + esc(nm(s)) + '</b>' + byOf(s) + '</span></button>' + (m ? addHTML(s) : onOff(s)) + '</div>';
    function rows() {
      const m = V.tab === 'market', words = X.fold(V.q[V.tab]).split(/\s+/).filter(Boolean);
      if (V.err) return '<div class="mks-none" role="alert"><p>' + esc(V.err) + '</p><button type="button" class="mks-b" data-mks="again">Try again</button></div>';
      if (!V.skills) return '<p class="mks-none phs" role="status">Loading…</p>';
      const l = (m ? V.market : V.skills).filter((s) => { const t = X.fold([nm(s), s.by, s.when].join('\n')); return words.every((w) => t.includes(w)); });
      if (C && m && !V.market.length) return '<div class="mks-none is-empty" role="status"><span class="mks-ic">' + svg(I.book, 22) + '</span><h2>No skills here yet</h2><p>Skills made by other people will show up here.</p></div>';
      if (l.length) return '<div role="list" aria-label="' + (m ? MARKET : 'Your skills') + '">' + l.map((s) => row(s, m)).join('') + '</div>';
      if (words.length && (m || V.skills.length)) return '<p class="mks-none" role="status">Nothing found for ' + esc(quoted(V.q[V.tab].trim())) + '.</p>';
      return m ? '<p class="mks-none" role="status">There is nothing in the Marketplace yet.</p>' : '<div class="mks-none"><p><b>No skills yet</b></p><p>A skill tells your Mates how you want something done.</p><button type="button" class="mks-b" data-mks="market">See the Marketplace</button></div>';
    }
    const menuHTML = () => { const k = sortOf(V.tab); return '<div class="mks-menu gf-menu" role="menu" aria-label="Sort by">' + SORTS[V.tab].map(([v, n]) => '<button type="button" role="menuitemradio" tabindex="-1" aria-checked="' + (v === k) + '" data-mks="sort" data-id="' + v + '">' + n + (v === k ? svg(I.ok, 16, 2.2) : '') + '</button>').join('') + '</div>'; };
    function listHTML() {
      const m = V.tab === 'market', s = SORTS[V.tab].find((x) => x[0] === sortOf(V.tab)), what = m && !C ? 'Search the Marketplace' : 'Search', bare = C && m && !V.market.length; // (`bare`: nothing to put in an order)
      return '<div class="mks-head is-' + V.tab + (!m && V.skills && !V.skills.length ? ' is-none' : '') + '"><div class="mks-tabs" role="tablist" aria-label="Your skills or ' + (C ? MARKET : 'the Marketplace') + '">' + [['yours', 'Yours'], ['market', MARKET]].map(([k, n]) => '<button type="button" role="tab" data-mks="' + k + '" aria-selected="' + (V.tab === k) + '"' + (V.tab === k ? '' : ' tabindex="-1"') + '>' + n + '</button>').join('') + '</div>' +
        '<label class="mks-q">' + svg(I.find, 16) + '<input type="search" placeholder="' + what + '" aria-label="' + (m ? (C ? 'Search ' + MARKET : what) : 'Search your skills') + '" autocomplete="off" spellcheck="false" maxlength="200" value="' + esc(V.q[V.tab]) + '"></label>' +
        '<button type="button" class="mks-b is-k mks-new" data-mks="new" aria-label="New skill"><span>' + (C ? '+ ' : '') + 'New skill</span>' + (C ? '' : svg(I.plus, 19)) + '</button>' +
        (bare ? '' : '<div class="mks-sort"><button type="button" class="mks-sb" data-mks="menu" aria-haspopup="menu" aria-expanded="' + V.menu + '" aria-label="Sort by: ' + s[1] + '">' + svg(I.sort, 17) + '<span>' + s[1] + '</span>' + (s[2] ? '<span class="mks-short">' + s[2] + '</span>' : '') + '</button>' + (V.menu ? menuHTML() : '') + '</div>') + '</div>' +
        '<p class="mks-err" role="alert"' + (V.say ? '>' + esc(V.say) : ' hidden>') + '</p><div class="mks-rows" aria-busy="' + (!V.skills && !V.err) + '">' + rows() + '</div>';
    }
    /** The rows again; the keyboard stays on the button it was on, or goes to the tab when that row is gone. */
    const drawRows = () => { const r = $('.mks-rows'); if (!r) return; const f = r.contains(D.activeElement) && D.activeElement, was = f && f.dataset.id; r.innerHTML = rows(); if (was) (r.querySelector('[data-mks="' + f.dataset.mks + '"][data-id="' + CSS.escape(was) + '"]') || $('.mks-tabs [aria-selected="true"]')).focus({ preventScroll: true }); };
    const say = (t) => { V.say = t || ''; const p = $('.mks-err'); if (p) { p.textContent = V.say; p.hidden = !V.say; if (V.say) p.scrollIntoView({ block: 'center' }); } };
    function shutMenu(back) { if (!V.menu) return; V.menu = false; const s = $('.mks-sort'); if (!s) return; const m = s.querySelector('.mks-menu'), b = s.querySelector('.mks-sb'); if (m) m.remove(); b.setAttribute('aria-expanded', 'false'); if (back) b.focus(); }
    function showMenu() { V.menu = true; const s = $('.mks-sort'); s.insertAdjacentHTML('beforeend', menuHTML()); s.querySelector('.mks-sb').setAttribute('aria-expanded', 'true'); const m = s.querySelector('.mks-menu'), foot = [...D.querySelectorAll('.gf-rail')].find((x) => phone() && x.getClientRects().length); const end = foot ? foot.getBoundingClientRect().top : window.innerHeight, room = end - m.getBoundingClientRect().top - 10, h = Math.max(room, Math.min(m.scrollHeight, 150, end - 18));
      m.style.maxHeight = h + 'px'; if (h > room) m.style.marginTop = room - h + 'px'; /* (no room under the button: over it) */ s.querySelector('[aria-checked="true"]').focus(); }
    function pick(v) { kept = { ...kept, [V.tab]: v }; try { localStorage.setItem(KEPT, JSON.stringify(kept)); } catch (e) { /* none */ } V.fresh = ''; V.menu = false; order(); draw(); $('.mks-sb').focus(); }
    /** A switch follows the last press; one pressed while the press before is on its way is sent after it. */
    async function flip(id) {
      const s = find(id); if (!s) return; const k = 'on:' + id, was0 = !!s.on, show1 = () => { const r = rowOf(id); if (r) { r.classList.toggle('is-off', !s.on); const b = r.querySelector('.mks-sw'); b.setAttribute('aria-checked', String(!!s.on)); b.firstChild.textContent = s.on ? 'On' : 'Off'; } };
      s.on = !was0; say(''); show1(); if (V.busy.has(k)) return; V.busy.add(k);
      let was = was0; while (s.on !== was) { const want = s.on, r = await call(at1(id) + '/on', { method: 'POST', body: JSON.stringify({ on: want }) }); if (r && r.status === 200) { was = want; V.n++; } else { s.on = was; if (alive()) { if (r && r.status === 404) { gone(id); fill(); } else show1(); say(quoted(nm(s)) + ' was not switched ' + (want ? 'on' : 'off') + '. ' + why(r)); } break; } }
      V.busy.delete(k);
    }
    async function add(id) {
      const m = find(id, true) || (V.at && V.at.market && V.at.id === id && V.at.s), k = 'add:' + id; if (!m || m.added || V.busy.has(k)) return; const f = full(); if (f) return say(f);
      const put = () => { if (!alive() || (V.at && V.at.id !== id)) return; const box = V.at ? $('.mks-acts') : V.tab === 'market' && rowOf(id), old = box && box.querySelector('[data-mks="add"], .mks-added'), had = old && old === D.activeElement; if (!old) return; old.outerHTML = addHTML(m, !!V.at); if (had) box.querySelector('[data-mks="add"], .mks-added').focus({ preventScroll: true }); };
      V.busy.add(k); say(''); put();
      const r = await call(at1(id, true) + '/add', { method: 'POST' }); V.busy.delete(k);
      if (r && r.status === 200 && r.data && r.data.skill) { m.added = true; V.n++; if (V.skills) V.skills = [r.data.skill, ...V.skills.filter((s) => s.id !== r.data.skill.id)]; order(); } else if (alive()) say(quoted(m.name) + ' was not added. ' + why(r));
      put();
    }

    // ── AN OPENED SKILL ──
    const fileHTML = (f, x) => '<span class="mks-fi">' + svg(iconOf(kindOf(f)), 18) + '</span><span class="mks-t"><b dir="auto">' + esc(bare(f)) + '</b><small>' + (x || esc(kindOf(f))) + '</small></span>';
    function openedHTML() {
      const A = V.at, s = A.s || find(A.id, A.market) || {}, has = !!(A.s && typeof A.s.text === 'string'), own = !A.market && !s.team && (!C || s.mine), files = (has && A.s.files) || [];
      return '<div class="mks-hd"><div class="mks-t"><h1 tabindex="-1" dir="auto">' + esc(s.name ? nm(s) : 'Skill') + '</h1>' + (s.by && !(s.mine && !s.team) ? byOf(s) + (s.edited && !s.mine ? '<small class="mks-ed">Edited by you</small>' : '') : '') + '</div>' +
        (has ? '<div class="mks-acts">' + (A.market ? addHTML(find(A.id, true) || s, true) : own ? '<button type="button" class="mks-r" data-mks="edit" aria-label="Edit ' + esc(nm(s)) + '" data-tip="Edit">' + svg(I.pen, 18) + '</button><button type="button" class="mks-r is-bin" data-mks="delete" aria-label="Delete ' + esc(nm(s)) + '" data-tip="Delete">' + svg(I.bin, 18) + '</button>' : '') + '</div>' : '') + '</div>' +
        (has && !s.edited && (s.reviewed || A.market) ? '<div class="mks-rev">' + svg(I.shield, 17) + '<span>Reviewed by Go Farther</span><button type="button" class="mks-i" data-mks="info" aria-label="About the review" aria-expanded="false" aria-describedby="mksTip">' + svg(I.info, 16) + '</button><span class="mks-tip" role="tooltip" id="mksTip">' + REVIEW + '</span></div>' : '') +
        '<p class="mks-err" role="alert"' + (V.say ? '>' + esc(V.say) : ' hidden>') + '</p>' +
        (A.err ? '<div class="mks-none" role="alert"><p>' + esc(A.err) + '</p><button type="button" class="mks-b" data-mks="reopen">Try again</button></div>' : !has ? '<p class="mks-none phs is-one" role="status">Loading…</p>' :
          (s.when ? '<h2>When to use it</h2><div class="mks-tx" dir="auto">' + esc(s.when) + '</div>' : '') + '<h2>Instructions</h2><div class="mks-tx" dir="auto">' + bolded(s.text) + '</div>' + keeps(s.settings) +
          (files.length ? '<h2>Files</h2><div class="mks-files">' + files.map((f) => '<button type="button" class="mks-f" data-mks="file" data-id="' + esc(f.id) + '" aria-label="' + esc(f.name + ', ' + kindOf(f)) + '">' + fileHTML(f) + '</button>').join('') + '</div>' : ''));
    }
    /** What a skill's own settings block sets (allowed-tools, hooks, …): kept as it is through an edit, and named here. */
    const keeps = (l) => (Array.isArray(l) && l.length ? '<p class="mks-keeps">It also has settings of its own: ' + esc(l.join(', ')) + '. They stay as they are.</p>' : '');
    const head = () => { const h = $('h1'); if (h) h.focus({ preventScroll: true }); };
    const pencil = () => { const b = $('[data-mks="edit"]'); if (b) b.focus({ preventScroll: true }); };
    function show(id, market) { const A = V.at = { id, market: !!market, s: null, err: '' }; V.say = ''; draw(); cur.page.scrollTop = 0; head(); return read(A); }
    async function read(A) {
      const k0 = 'on:' + A.id, turned = V.busy.has(k0), n0 = V.n; A.err = ''; const r = await call(at1(A.id, A.market)); if (!alive() || V.at !== A || V.edit) return;
      if (r && r.status === 200 && r.data && r.data.skill) { A.s = r.data.skill; const s = !A.market && find(A.id); if (s) { const { text, files, on, ...rest } = A.s; Object.assign(s, rest, turned || V.busy.has(k0) ? {} : { on },  Array.isArray(files) ? { files: files.length } : {}); }
        // (Added or deleted in another window since the list was read: so here too.)
        const m = A.market && V.skills && V.n === n0 && !V.busy.has('add:' + A.id) && find(A.id, true); if (m && !!A.s.added !== V.skills.some((x) => x.from === A.id)) { m.added = !!A.s.added; load(true); } }
      else if (!(A.s && typeof A.s.text === 'string') || (r && r.status === 404)) { if (r && r.status === 404) { A.s = { ...(A.s || find(A.id, A.market)), text: null }; gone(A.id, A.market); } A.err = why(r, r && r.status === 404 ? 'This skill was deleted.' : 'This skill could not be opened.'); } else return;
      const f = D.activeElement, k = f && page.contains(f) ? f.dataset.mks || (f.tagName === 'H1' ? 'h1' : '') : ''; draw(); if (k === 'h1') head(); else if (k) { const b = $('[data-mks="' + k + '"]'); if (b) b.focus({ preventScroll: true }); }
    }
    function goOpen(id, market) { V.scroll = cur.page.scrollTop; step({ at: 'open', id, market: !!market }); show(id, market); }
    function closed() { const id = V.at && V.at.id; V.at = null; V.say = ''; draw(); cur.page.scrollTop = V.scroll; const r = id && rowOf(id); if (r) r.querySelector('.mks-n').focus({ preventScroll: true }); if (!V.skills) load(); }
    function goList() { unstep(0); closed(); }
    async function del() {
      const s = V.at && V.at.s; if (!s || V.busy.has('del')) return; V.busy.add('del');
      if (await ask('Delete ' + quoted(nm(s)) + '?', s.from ? 'You can add it from the Marketplace again.' + (s.edited ? ' Your changes will be lost.' : '') : 'Its instructions and files will be deleted. This can’t be undone.', 'Delete', '', true)) {
        const l = body.querySelectorAll('.mks-acts .mks-r'), lock = (y) => l.forEach((b) => { b.disabled = y; }); lock(true); const r = await call(at1(s.id), { method: 'DELETE' });
        if (alive()) {
          if (r && (r.status === 200 || r.status === 404)) { V.n++; gone(s.id); if (C) load(true); /* (one of ours it stood in for is back) */ if (V.at && V.at.id === s.id) { goList(); const t = $('.mks-tabs [aria-selected="true"]'); if (t) t.focus({ preventScroll: true }); } else fill(); }
          else { lock(false); say(quoted(nm(s)) + ' was not deleted. ' + why(r)); }
        }
      }
      V.busy.delete('del');
    }
    /** One of its files: to look at, when it is words or a picture, and to download. */
    async function file(id) {
      const A = V.at, f = A && A.s && (A.s.files || []).find((x) => x.id === id); if (!f || seen) return; step({ at: 'file', id: A.id, market: A.market });
      const e = ext(f.name).toLowerCase(), pic = /^(png|jpe?g|gif|webp|bmp)$/.test(e), words = !pic && (/^(text|script)$/i.test(kindOf(f)) || /^(txt|md|csv|tsv|json|xml|ya?ml|html?|svg|css|js|mjs|ts|py|sh|rb|ps1|sql|log|ini|toml)$/.test(e)), look = pic || words;
      const shut = () => { if (seen === L) { seen = null; L.close(); unstep(1); } };
      const L = seen = layer('is-file', f.name, '<div class="mks-dh"><div class="mks-t"><h2 dir="auto">' + esc(f.name) + '</h2><small>' + esc(kindOf(f) + ' · ' + mb(f.size)) + '</small></div><button type="button" class="mks-r" data-x aria-label="Close">' + svg(I.x, 18) + '</button></div><div class="mks-view"' + (look ? ' tabindex="0"' : '') + '>' + (look ? '<p class="mks-none" role="status">Loading…</p>' : '<p class="mks-none">This kind of file can’t be shown here. Download it to open it.</p>') + '</div><p class="mks-err" role="alert" hidden></p><div class="mks-end"><button type="button" class="mks-b is-k" data-get>Download</button></div>', { esc: () => shut() });
      L.file = f.id; const view = L.box.querySelector('.mks-view'), err = L.box.querySelector('.mks-err'), get = L.box.querySelector('[data-get]'); L.box.querySelector('[data-x]').onclick = shut; get.focus();
      let blob = null, on = null; const bytes = () => (blob ? Promise.resolve(blob) : (on = on || call(at1(A.id, A.market) + '/files/' + encodeURIComponent(f.id), { file: f.name }).then((r) => { on = null; if (r && r.blob) return (blob = r.blob); throw new Error(why(r, 'This file could not be opened.')); })));
      const url = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('This file could not be saved.')); r.readAsDataURL(b); });
      get.onclick = async () => { if (get.disabled) return; get.disabled = true; err.hidden = true; try { const a = D.createElement('a'); a.href = await url(await bytes()); if (look && !drawn) show(); a.download = f.name; D.body.append(a); a.click(); a.remove(); } catch (x) { err.textContent = x.message; err.hidden = false; } get.disabled = false; };
      if (!look) return;
      // (One that could not be shown is shown after all once it came for Download.)
      let drawn = false; const show = async () => { try {
        const b = await bytes(); if (seen !== L || drawn) return; drawn = true;
        if (pic) { const i = new Image(); i.alt = f.name; i.onerror = () => { view.innerHTML = '<p class="mks-none">This picture can’t be shown here. Download it to open it.</p>'; }; i.src = await url(new Blob([b], { type: 'image/' + (e === 'jpg' ? 'jpeg' : e) })); view.replaceChildren(i); }
        else { const p = D.createElement('pre'); p.dir = 'auto'; p.textContent = wordsOf(await b.slice(0, 400000).arrayBuffer(), b.size > 400000); view.replaceChildren(p); if (b.size > 400000) view.insertAdjacentHTML('beforeend', '<p class="mks-none">Only the beginning is shown. Download it to see all of it.</p>'); }
      } catch (x) { if (seen === L) view.innerHTML = '<p class="mks-none" role="alert">' + esc(x.message) + '</p>'; } }; await show();
    }

    // ── WRITING ONE ── the same boxes in the page itself (the pencil) and in New skill's window
    const EG = C ? C.eg : ['Budget check', 'When I ask where my money goes', 'What your Mate should do'], FIELDS = [['name', 'Name', EG[0], MAX.name, 'The name'], ['when', 'When to use it', EG[1], MAX.when, '“When to use it”'], ['text', 'Instructions', EG[2], MAX.text, 'The instructions']];
    const boxes = (v, ph) => FIELDS.map(([k, n, eg, max]) => '<div class="mks-fd"><label for="mks-' + k + '">' + n + '</label>' + (k === 'name' ? '<input type="text" autocomplete="off" value="' + esc(v.name) + '"' : '<textarea rows="1"') + ' id="mks-' + k + '" dir="auto" data-f="' + k + '" data-max="' + max + '"' + (ph ? ' placeholder="' + eg + '"' : '') + ' aria-describedby="mks-c-' + k + '">' + (k === 'name' ? '' : '\n' + esc(v[k]) + '</textarea>') + '<small class="mks-c" id="mks-c-' + k + '" hidden></small></div>').join('');
    const grow = (e) => { if (e.tagName !== 'TEXTAREA') return; const p = cur.page.scrollTop, f = e.closest('.mks-form'), q = f.scrollTop; e.style.height = 'auto'; e.style.height = e.scrollHeight + (e.offsetHeight - e.clientHeight) + 'px'; cur.page.scrollTop = p; f.scrollTop = q; };
    // (A name is kept with each letter and its accent as one, so it is counted so.)
    const size = (k, t) => long(k === 'name' ? nfc(t) : t);
    const count = (e) => { const n = size(e.dataset.f, e.value), max = Number(e.dataset.max), c = e.parentNode.querySelector('.mks-c'), over = n - max; c.hidden = n < max * 0.9; c.classList.toggle('is-bad', over > 0); c.textContent = over > 0 ? com(over) + ' over the limit of ' + com(max) : com(n) + ' of ' + com(max); if (over > 0) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid'); if (C) told(e); };
    /** Under the box, for Coder's: how a name in words will be typed; and what is easy to miss in the instructions, settings of their own and characters that don't show. */
    const told = (e) => { const k = e.dataset.f, n = tidy(e.value), h = k === 'name' ? (n && n !== e.value.trim() && !over(e) ? '<p>It will be ' + esc(C.slash + n) + '.</p>' : '') : k === 'text' ? coder.notes(e.value) : ''; let d = e.parentNode.querySelector('.mks-keeps'); if (!h) { if (d) d.remove(); return; } if (!d) { d = D.createElement('div'); d.className = 'mks-keeps is-in'; d.setAttribute('role', 'status'); e.parentNode.append(d); } if (d.innerHTML !== h) d.innerHTML = h; };
    const over = (e) => size(e.dataset.f, e.value) > Number(e.dataset.max);
    /** What stops it from being saved: [the box, why], or null. */
    function bad(v, files) {
      if (!v.name.trim()) return ['name', 'Give it a name.']; if (!tidy(v.name)) return ['name', 'Give it a name with letters or numbers, like product-photos.'];
      for (const [k, , , max, n] of FIELDS) { const l = size(k, v[k].trim()); if (l > max) return [k, n + ' can be up to ' + com(max) + ' characters. ' + (k === 'text' ? 'These have ' : 'This has ') + com(l) + '.']; }
      if (!v.text.trim()) return ['text', 'Write the instructions.'];
      return files.busy() ? ['', 'Wait until the files are uploaded.'] : null;
    }
    /** Its files: `list` holds { id, name, size, kind } and, on the way up, { key, name, size, up }. `tell(lines)` says which one was not added, and why. */
    function filesOf(list, redraw, tell) {
      const F = { busy: () => list.some((f) => f.key && !f.id), ids: () => list.map((f) => f.id), stop: () => { list.forEach((f) => { if (f.ctl) f.ctl.abort(); }); } };
      /** Why this one can't be added, or ''. (`max`: one that is only read, a whole skill perhaps, with a limit of its own.) */
      F.no = (f, max) => {
        const no = (w) => quoted(f.name) + ' was not added: ' + w;
        if (long(nfc(f.name)) > MAX.fname) return no('its name is longer than ' + MAX.fname + ' characters.');
        if (f.size > (max || MAX.file)) return no('it is ' + mb(f.size) + ', and a file can be up to ' + mb(max || MAX.file) + '.');
        if (max) return '';
        if (list.length >= MAX.files) return no('a skill can have up to ' + MAX.files + ' files.');
        if (list.some((x) => nfc(x.name).toLowerCase() === nfc(f.name).toLowerCase())) return no('there is a file with that name already.');
        return list.reduce((n, x) => n + num(x.size), 0) + f.size > MAX.all ? no('a skill’s files can be up to ' + mb(MAX.all) + ' together.') : '';
      };
      F.send = (p, f, ctl, tick) => call(p + '?name=' + encodeURIComponent(f.name), { method: 'POST', raw: f, signal: ctl.signal, progress: tick });
      F.add = async (files, before) => {
        const said = [...(before || [])], jobs = [];
        for (const f of files) { const no = F.no(f); if (no) { said.push(no); continue; } const o = { key: 'k' + Math.random().toString(36).slice(2), name: f.name, size: f.size, kind: guess(f.name), up: 0, ctl: new AbortController() }; list.push(o); jobs.push([f, o]); }
        tell(said); redraw();
        for (const [f, o] of jobs) {
          if (!list.includes(o)) continue; const r = await F.send('/upload', f, o.ctl, (p) => { o.up = p; const e = D.querySelector('[data-up="' + o.key + '"]'); if (e) e.textContent = word(o); });
          if (!list.includes(o)) continue; o.ctl = null;
          if (r && r.status === 200 && r.data && r.data.file) Object.assign(o, r.data.file); else { list.splice(list.indexOf(o), 1); said.push(quoted(o.name) + ' was not added: ' + why(r, 'it could not be uploaded.')); tell(said); }
          redraw();
        }
      };
      F.drop = (k) => { const i = list.findIndex((f) => (f.key || f.id) === k); if (i < 0) return; if (list[i].ctl) list[i].ctl.abort(); list.splice(i, 1); redraw(); };
      return F;
    }
    const word = (f) => (f.up >= 1 ? 'Saving…' : f.up ? 'Uploading ' + Math.round(f.up * 100) + '%' : 'Uploading…');
    const filesHTML = (l) => l.map((f) => '<span class="mks-f' + (f.id ? '' : ' is-up') + '">' + fileHTML(f, f.id ? '' : '<i data-up="' + f.key + '">' + word(f) + '</i>') + '<button type="button" class="mks-fx" data-drop="' + esc(f.key || f.id) + '" aria-label="Remove ' + esc(f.name) + '">' + svg(I.x, 11, 3) + '</button></span>').join('');
    const pickFiles = (go) => { D.querySelectorAll('.mks-pick').forEach((x) => x.remove()); const i = D.createElement('input'); i.type = 'file'; i.multiple = true; i.className = 'mks-pick'; i.setAttribute('aria-hidden', 'true'); i.tabIndex = -1; i.onchange = () => { const l = [...i.files]; i.remove(); if (l.length) go(l); }; D.body.append(i); i.click(); };
    /** The pencil's page and New skill's window are wired the same. `now`: what is typed. Gives what says why something failed. */
    function wire(box, now, files, save) {
      const err = box.querySelector('.mks-ferr');
      box.querySelectorAll('[data-f]').forEach((e) => { grow(e); count(e); e.oninput = () => { now[e.dataset.f] = e.value; grow(e); count(e); }; });
      // (Narrower or wider, the words take more lines or fewer: a phone turned round, a window pulled smaller.)
      if (window.ResizeObserver) { let w = 0; const ro = new ResizeObserver(() => { if (!box.isConnected) return ro.disconnect(); if (box.clientWidth !== w) { w = box.clientWidth; box.querySelectorAll('textarea').forEach(grow); } }); ro.observe(box); }
      box.addEventListener('click', (e) => { const x = e.target.closest('[data-drop]'); if (!x) return; const i = [...box.querySelectorAll('[data-drop]')].indexOf(x); files().drop(x.dataset.drop); const n = box.querySelectorAll('[data-drop]'), to = n[Math.min(i, n.length - 1)] || (box.closest('.mks-box') || box).querySelector('[data-addf]'); if (to) to.focus({ preventScroll: true }); });
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } });
      return (t) => { const l = [].concat(t || []); err.innerHTML = l.map((x) => '<span dir="auto">' + esc(x) + '</span>').join(''); err.hidden = !l.length; if (l.length) err.scrollIntoView({ block: 'nearest' }); };
    }
    /** While it is being saved nothing can be typed; not saved after all, the keyboard is back where it was. */
    const locks = (form, go, busy) => { const f = form.contains(D.activeElement) && D.activeElement; return (y) => { busy(y); go.setAttribute('aria-disabled', String(y)); go.textContent = y ? 'Saving…' : 'Save'; form.inert = y; if (!f) return; if (y) f.blur(); else if (f.isConnected) f.focus({ preventScroll: true }); }; }; // (coder-keys.js puts it on the window's first button meanwhile)
    const showBad = (box, tell, b) => { tell(b[1]); const e = b[0] && box.querySelector('[data-f="' + b[0] + '"]'); if (e) { e.setAttribute('aria-invalid', 'true'); e.focus(); } };

    /** The box the server's answer is about, or ''. */
    const fieldOf = (r) => { const f = r && r.data && (r.data.field || (r.data.exists ? 'name' : '')); return FIELDS.some((x) => x[0] === f) ? f : ''; };
    const editHTML = () => '<div class="mks-form">' + boxes(V.edit.now) + keeps(V.at.s.settings) + '<div class="mks-fd"><h2>Files</h2><div class="mks-files is-edit"><span class="mks-fl"></span><button type="button" class="mks-f mks-af" data-addf><span class="mks-fi">' + svg(I.plus, 18) + '</span><b>Add files</b></button></div></div>' +
      '<p class="mks-err mks-ferr" role="alert" hidden></p></div><div class="mks-end"><button type="button" class="mks-b" data-mks="unedit">Cancel</button><button type="button" class="mks-b is-k" data-mks="save">Save</button></div>';
    function edit() {
      const s = V.at && V.at.s; if (!s || V.edit || V.at.market || s.team || (C && !s.mine) || V.busy.has('del')) return; const list = (s.files || []).map((f) => ({ ...f })); step({ at: 'edit', id: s.id });
      const E = V.edit = { now: { name: s.name, when: s.when || '', text: s.text, files: list }, was: { name: s.name, when: s.when || '', text: s.text, files: list.slice() }, rev: s.rev, busy: false }; V.say = '';
      const put = () => { const f = $('.mks-fl'); if (f && V.edit === E) f.innerHTML = filesHTML(list); }; E.tell = () => {}; E.files = filesOf(list, put, (l) => { if (V.edit === E) E.tell(l); }); draw(); put();
      E.tell = wire($('.mks-form'), E.now, () => E.files, save); $('[data-addf]').onclick = () => pickFiles((l) => E.files.add(l)); cur.page.scrollTop = 0; const n = $('#mks-text'); n.focus({ preventScroll: true }); n.setSelectionRange(n.value.length, n.value.length);
    }
    function stopEdit(saved) { if (!V.edit) return; const stale = V.edit.stale; hush(); if (!saved) V.edit.files.stop(); V.edit = null; unstep(1); draw(); cur.page.scrollTop = 0; pencil(); if (stale || saved) read(V.at); }
    async function cancel() { if (!V.edit || V.edit.busy) return; if (dirty() && !(await leave())) return; stopEdit(); }
    async function save() {
      const E = V.edit, A = V.at; if (!E || E.busy) return; const b = bad(E.now, E.files); if (b) return showBad($('.mks-form'), E.tell, b);
      if (same(E.now, E.was) && !E.stale) return stopEdit();
      const go = $('[data-mks="save"]'), lock = locks($('.mks-form'), go, (y) => { E.busy = y; }); lock(true); E.tell('');
      const r = await call(at1(A.id), { method: 'PUT', body: JSON.stringify({ name: tidy(E.now.name), when: E.now.when.trim(), text: E.now.text, files: E.files.ids(), rev: E.rev }) });
      if (!alive()) return; const s = r && r.status === 200 && r.data && r.data.skill; if (s) { V.n++; const mine = find(A.id); if (mine) Object.assign(mine, s, { files: E.now.files.length }); order(); if (s.id !== A.id) { const was = A.id; A.id = s.id; moved.delete(s.id); moved.set(was, s.id); renew(); } if (C) load(true); }
      // (Left while it was on its way: it is saved, and shown as it is now.)
      if (V.edit !== E) { if (s && !V.edit) { if (V.at && V.at.id === s.id) read(V.at); else fill(); } return; }
      lock(false);
      if (s) {
        A.s = { ...A.s, name: tidy(E.now.name), when: E.now.when.trim(), text: E.now.text, ...s, files: Array.isArray(s.files) ? s.files : E.now.files }; stopEdit(true); return toast('Skill saved');
      }
      // (Changed somewhere else since it was opened: what is typed stays, and a second Save is the person's own yes to it.)
      if (r && r.status === 409 && r.data && r.data.changed) {
        lock(true); const n = await call(at1(A.id)); if (!alive() || V.edit !== E) return; lock(false); E.stale = true;
        if (n && n.status === 200 && n.data && n.data.skill) { E.rev = n.data.skill.rev; const there = new Set((n.data.skill.files || []).map((f) => f.id)), was = new Set(E.was.files.map((f) => f.id)); E.now.files.filter((f) => was.has(f.id) && !there.has(f.id)).forEach((f) => E.files.drop(f.key || f.id)); }
        return E.tell('This skill was changed somewhere else while you were editing it. What you typed is still here. Save again to replace that change, or Cancel to see it.');
      }
      if (r && r.status === 404) E.stale = true; // (deleted: Cancel shows that)
      showBad($('.mks-form'), E.tell, [fieldOf(r), why(r, 'The skill was not saved. Try again.')]);
    }

    /** New skill: a window over the page, a sheet from the bottom on a phone. */
    function fresh() {
      if (pop) return; const f0 = full(); if (f0) return say(f0); say(''); step({ at: 'new' });
      const now = { name: '', when: '', text: '' }, list = [], came = new Set(); let busy = false, reading = null, tell = () => {};
      const L = layer('is-new', 'New skill', '<div class="mks-dh"><h2>New skill</h2>' + SHUT + '</div><div class="mks-form">' + boxes(now, true) + '<div class="mks-files is-edit"></div><p class="mks-err mks-ferr" role="alert" hidden></p></div><div class="mks-end"><button type="button" class="mks-b mks-af" data-addf>' + svg(I.plus, 16) + '<span>Add files</span></button><span class="mks-gap"></span><button type="button" class="mks-b is-k" data-save>Save</button></div>', { esc: () => shut() });
      const box = L.box, q = (s) => box.querySelector(s), put = () => { q('.mks-files').innerHTML = filesHTML(list); }, addB = q('[data-addf] span'), files = filesOf(list, put, (l) => tell(l));
      const me = pop = { L, wait: () => !!(busy || reading), take: (l, said) => take(l, said), files: { stop: () => { files.stop(); if (reading) reading.abort(); } }, typed: () => !!(busy || reading || now.name.trim() || now.when.trim() || now.text.trim() || list.length) };
      const end = () => { if (pop !== me) return; pop = null; hush(); me.files.stop(); L.close(); unstep(0); };
      const shut = async () => { if (busy) return; if (!me.typed() || await leave()) end(); };
      const go = q('[data-save]'), save1 = async () => {
        if (busy) return; const b = reading ? ['', 'Wait until the file is read.'] : bad(now, files); if (b) return showBad(box, tell, b);
        const lock = locks(q('.mks-form'), go, (y) => { busy = y; }); lock(true); tell('');
        const r = await call('', { method: 'POST', body: JSON.stringify({ name: tidy(now.name), when: now.when.trim(), text: now.text, files: files.ids() }) }); lock(false);
        const s = r && r.status === 200 && r.data && r.data.skill; if (!s) return pop === me ? showBad(box, tell, [fieldOf(r), why(r, 'The skill was not saved. Try again.')]) : undefined;
        V.n++; if (V.skills) V.skills = [s, ...V.skills.filter((x) => x.id !== s.id)]; V.fresh = s.id; if (!alive()) return; order(); if (pop !== me) return fill();
        V.tab = 'yours'; V.q.yours = ''; end(); draw(); cur.page.scrollTop = 0; const n = rowOf(s.id); (n ? n.querySelector('.mks-n') : $('.mks-new')).focus({ preventScroll: true }); toast('Skill saved'); if (V.err) load(); else if (C) load(true);
      };
      /** Files that were picked or dropped: one that is a whole skill fills in the boxes; every other one becomes a file of this skill. */
      const take = async (l, no0) => {
        const plain = [], said = [...(no0 || [])];
        for (const f of l) {
          if (!/\.(md|txt|zip|skill)$/i.test(f.name)) { plain.push(f); continue; }
          const no = files.no(f, /\.(zip|skill)$/i.test(f.name) ? MAX.all : MAX.file); if (no) { said.push(no); continue; }
          reading = new AbortController(); addB.textContent = 'Reading…'; const r = await files.send('/read', f, reading); reading = null; addB.textContent = 'Add files'; if (pop !== me) return;
          if (!r || r.status !== 200 || !r.data) { said.push(quoted(f.name) + ' was not added: ' + why(r, 'it could not be read.')); continue; }
          if (r.data.notSkill || typeof r.data.text !== 'string') { plain.push(f); continue; }
          if ((now.name.trim() || now.when.trim() || now.text.trim()) && !(await ask('Fill in from ' + quoted(f.name) + '?', 'This file is a whole skill. It replaces the name, when to use it and the instructions you typed.', 'Replace', 'Keep mine'))) { if (pop === me) plain.push(f); continue; }
          if (pop !== me) return;
          for (const k of ['name', 'when', 'text']) { now[k] = String(r.data[k] || ''); const e = q('[data-f="' + k + '"]'); e.value = now[k]; grow(e); count(e); }
          // (The files of the skill whose words went go with them; those the person added stay.)
          list.splice(0, list.length, ...list.filter((x) => !came.has(x))); came.clear();
          for (const x of Array.isArray(r.data.files) ? r.data.files : []) { const w = files.no(x); if (w) said.push(w); else { list.push(x); came.add(x); } }
          put();
        }
        if (pop === me) await files.add(plain, said);
      };
      tell = wire(q('.mks-form'), now, () => files, save1); go.onclick = save1; q('[data-x]').onclick = shut; q('[data-addf]').onclick = () => { if (!reading && !busy) pickFiles((l) => take(l)); };
      if (phone()) box.focus({ preventScroll: true }); else q('#mks-name').focus();
    }

    // ── DRAWING ──
    function draw() {
      // (The other tabs' own part, mate-connectors.js for one. It stays as it is while the page is open.)
      const n = note || ''; let o = pane(); if (!o) { o = paneOf(V.top, { ui: { ...window.MateSkills.ui, why }, step, unstep, top: () => drawTop(), alive, note: n, close: () => P.close() }); if (o) panes[V.top] = o; } else if (n) o.say(n);
      note = ''; drawTop(); body.classList.toggle('mks-body', !o);
      if (o) { if (o.root.parentNode !== body) body.replaceChildren(o.root); return; }
      body.innerHTML = V.edit ? editHTML() : V.at ? openedHTML() : listHTML();
    }
    body.addEventListener('input', (e) => { if (e.target.matches('.mks-q input')) { V.q[V.tab] = e.target.value; drawRows(); } });
    body.addEventListener('keydown', (e) => {
      if (e.target.matches('.mks-q input') && e.key === 'Escape' && e.target.value) { e.preventDefault(); e.target.value = V.q[V.tab] = ''; return drawRows(); }
      const m = e.target.closest('.mks-menu'); if (!m) return; const l = [...m.children], i = l.indexOf(D.activeElement), to = { ArrowDown: (i + 1) % l.length, ArrowUp: (i + l.length - 1) % l.length, Home: 0, End: l.length - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); l[to].focus(); } else if (e.key === 'Tab') shutMenu();
    });
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mks]'); if (!b || pane()) return; const k = b.dataset.mks, id = b.dataset.id;
      if (k === 'open') goOpen(id, V.tab === 'market'); else if (k === 'on') flip(id); else if (k === 'add') add(id);
      else if (k === 'yours' || k === 'market') { V.tab = k; V.menu = false; V.say = ''; order(); draw(); $('.mks-tabs [aria-selected="true"]').focus({ preventScroll: true }); }
      else if (k === 'menu') { if (V.menu) shutMenu(true); else showMenu(); } else if (k === 'sort') pick(id); else if (k === 'new') fresh(); else if (k === 'again') { load(); $('.mks-tabs [aria-selected="true"]').focus({ preventScroll: true }); }
      else if (k === 'reopen') { read(V.at); draw(); head(); } else if (k === 'edit') edit(); else if (k === 'unedit') cancel(); else if (k === 'save') save(); else if (k === 'delete') del(); else if (k === 'file') file(id);
      else if (k === 'info') b.setAttribute('aria-expanded', String(b.parentNode.classList.toggle('is-open')));
    });
    // (Loaded again in an opened skill: it opens once more.)
    const s0 = V.top === 'skills' && history.state && history.state.mks;
    if (s0 && s0.id && !skill) { if (s0.market) V.tab = 'market'; show(s0.id, s0.market === true); } else draw();
    if (pane()) { const h = history.state && history.state.mks; if (h && /^cx2?$/.test(h.at) && h.id) pane().open(h.id, true); else if (h) unstep(0); }
    if (s0 && !pane()) unstep(s0.id ? 1 : 0); // (what was being written, or the file that was open, is not open again)
    const first = pane() ? null : load();
    // (`skill`: the one a chat's card opens, by its name.)
    if (skill && first) first.then(() => { const w = String(skill).toLowerCase(), s = alive() && !V.at && !V.edit && !pop && (V.skills || []).find((x) => x.name.toLowerCase() === w); if (s) goOpen(s.id); });
    return page;
  }
  window.MateSkills = { hub, bolded, ui: { layer, ask, toast, overBox, head, above, SHUT } };
})();
