// FROM GITHUB (2026-12-27): the third tab of Coder's Plugins page (coder-plugins.js hub gives it its place, mate-skills.js draws the page round
// it): Yours, Discover, a plugin's page with what is inside it, and the Add window. The server's side is src/coder-fromgithub.mjs.
//
//   CoderFromGithub.panel(host, ctx)   ctx as in coder-plugins.js; ctx.popts: { confirm: 'name@marketplace', onDone(ok), add: a link ('' for the
//                                      window as it is; it is read at once, unless `look` is false), tab: 'discover', q, note }
//   CoderFromGithub.returned()         whether a GitHub sign-in begun in the Add window just came back: { add: the link typed there } or null
//
// WHAT IS OPENED has an id: 'i:' and an installed one's id, 'l:' and a name in Discover, 'm:' and name@marketplace for one of a marketplace the
// person added; and after '|' the number of a thing inside it.
(function () {
  'use strict';
  const D = document, W = window, HERE = W.gofartherDesktop && W.gofartherDesktop.local && typeof W.gofartherDesktop.local.pluginSync === 'function' ? W.gofartherDesktop.local : null;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const svg = (d, n) => '<svg width="' + (n || 17) + '" height="' + (n || 17) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const FIND = svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', 16), PLUG = '<path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>', BACK = svg('<path d="M19 12H5M11 6l-6 6 6 6"/>', 19), DOC = '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>';
  const KIND = {
    skill: ['Skill', DOC], command: ['Command', '<path d="M16 4 8 20"/>'], auto: ['Automatic', '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>'],
    connector: ['Connector', '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'],
    helper: ['Helper', '<rect x="4" y="9" width="16" height="11" rx="3"/><path d="M12 9V5M9 14v1.500M15 14v1.500M2 13v3M22 13v3"/><circle cx="12" cy="4" r="1"/>'],
    checker: ['Code checker', '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'],
  };
  const GH = (n) => '<svg width="' + n + '" height="' + n + '" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';
  const RUNS = 'This plugin can run code on your computer. Go Farther doesn’t check it.', RUNS1 = 'This runs on your computer. Go Farther doesn’t check it.', DOWN = 'GitHub isn’t answering right now. Try again in a minute.', MARK = 'gf_fg_add';
  const phone = () => !!(W.gfPhoneUI && W.gfPhoneUI.on());
  const why = (r, or) => (r && r.status === 401 ? 'You are not signed in to this account any more.' : r && r.data && typeof r.data.error === 'string' && r.data.error ? r.data.error : or || 'That did not work. Try again.');

  // ── WHAT IS THE SAME ON THE PAGE AND IN THE WINDOW ──
  const icon = (d) => '<span class="fg-ic">' + svg(d) + '</span>', tag = '<span class="fg-tag">Runs code</span>', by = (p) => (p.by ? 'By ' + esc(p.by) : '');
  const see = (p) => (p.see ? '<a class="cx-btn fg-see" href="' + esc(p.see) + '" target="_blank" rel="noopener noreferrer">' + GH(17) + 'See it on GitHub</a>' : '');
  const about = (x) => (x.kind === 'command' && x.about ? x.about : x.kind === 'connector' ? (x.runs ? 'Runs on your computer.' : 'Lets Coder use it. You sign in yourself.') : x.about);
  /** What's inside: `end(x)` is what a row has at its right. */
  const insideHTML = (p, end) => '<h2 class="fg-h">What’s inside</h2><ul class="fg-in">' + (p.inside.length ? p.inside.map((x, n) => { const k = KIND[x.kind], a = about(x); return '<li><button type="button" class="fg-n" data-fg="item" data-n="' + n + '">' + icon(k[1]) + '<span class="fg-tx"><b dir="auto">' + esc(x.name) + (x.runs ? tag : '') + '</b><small dir="auto"><i>' + k[0] + (a ? ' · ' : '') + '</i>' + esc(a) + '</small></span></button>' + (end ? end(x) : '') + '<span class="fg-k">' + k[0] + '</span></li>'; }).join('') : '<li class="fg-nothing">Nothing Coder can use was found inside.</li>') + '</ul>';
  const boxed = (h, t, mono, words) => (t ? '<h2>' + h + '</h2><div class="mks-tx' + (mono ? ' fg-code' : '') + '" dir="auto">' + (words ? window.MateSkills.bolded(t) : esc(t)) + '</div>' : '');
  /** One thing inside, open and read only. `shown`: the numbers of its files that are open. */
  function itemHTML(x, p, shown) {
    const k = KIND[x.kind], said = x.kind === 'skill' ? 'When to use it' : 'What it does';
    let h = boxed(said, x.runs || x.kind === 'auto' ? '' : about(x));
    if (x.when) h += boxed('When it runs', x.when);
    if (x.kind === 'connector' && x.address) h += boxed('Address', x.address);
    if (x.kind === 'checker' || (x.runs && x.kind !== 'auto')) h = boxed('What it does', about(x)) + boxed('When it runs', x.when);
    if (x.code && x.code.length) h += '<h2>The code it runs</h2>' + x.code.map((c) => (c.name ? '<div class="fg-cn" dir="ltr">' + esc(c.name) + '</div>' : '') + '<div class="mks-tx fg-code" dir="ltr">' + esc(c.text) + '</div>').join('');
    else if (x.text) h += boxed('Instructions', x.text, false, true);
    if (x.files && x.files.length) h += '<h2>Files</h2><ul class="fg-files">' + x.files.map((f, i) => { const can = typeof f.text === 'string', on = can && shown.has(i), kind = can ? 'Text file' : 'File'; return '<li>' + (can ? '<button type="button" class="fg-f" data-fg="file" data-n="' + i + '" aria-expanded="' + on + '">' : '<div class="fg-f">') + '<span class="mks-fi">' + svg(DOC, 18) + '</span><span class="fg-tx"><b dir="auto">' + esc(f.name) + '</b><small>' + kind + '</small></span>' + (can ? '</button>' : '</div>') + (on ? '<div class="mks-tx fg-code" dir="auto">' + esc(f.text || '(empty)') + '</div>' : '') + '</li>'; }).join('') + '</ul>';
    return { sub: k[0] + ' · From ' + p.title, icon: k[1], body: h + (x.runs ? '<p class="fg-warn">' + RUNS1 + '</p>' : '') };
  }
  const sw = (p, attrs) => '<button type="button" class="mks-sw" role="switch" data-fg="flip" data-id="' + esc(p.id) + '" aria-checked="' + p.enabled + '" aria-label="' + esc(p.title) + '"' + (attrs || '') + '><span>' + (p.enabled ? 'On' : 'Off') + '</span></button>';

  function panel(host, ctx) {
    const { X, ui, step, unstep, top, alive } = ctx, popts = ctx.popts || {};
    const call = (path, body, method) => X.call(path, body === undefined && !method ? undefined : { method: method || 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) }).catch(() => null), G = '/plugins/from-github';
    const V = { mine: null, list: [], tab: 'yours', q: '', id: '', n: -1, got: new Map(), err: '', busy: new Set(), note: '', cfg: false, files: new Set(), win: null, saves: 0, last: 0, y: 0, y1: 0, sync: null, conn: null };
    const root = D.createElement('div'); root.className = 'mcx fg'; host.append(root);
    const $ = (s) => root.querySelector(s), one = (id) => (V.mine || []).find((p) => p.id === id) || null, scroller = () => root.closest('.cd-page') || {}, toTop = (y) => { scroller().scrollTop = y || 0; };
    // (Told as soon as it is saved, also when the page was left before the answer: the chat's / list went without a plugin just installed. 2026-12-31.)
    const changed = () => { if (X.accountChanged) X.accountChanged(); if (ctx.changed) ctx.changed(); };
    /** The plugin that is opened: its row as it is now, and what was read of it. */
    function cur() {
      const k = V.id.slice(0, 2), x = V.id.slice(2), l = k === 'l:' ? V.list.find((p) => p.name === x) : null, id = k === 'l:' ? (l && l.id) || '' : x, mine = id ? one(id) : null, got = V.got.get(V.id) || {};
      const row = mine || l || got.p || (k === 'm:' ? { name: x.split('@')[0], title: x.split('@')[0], by: '', description: '' } : null);
      return row && { ...(got.p || {}), ...row, see: row.see || (got.p && got.p.see) || '', mine: !!mine, got };
    }

    // ── THE LISTS ──
    const words = () => V.q.toLowerCase().split(/\s+/).filter(Boolean), has = (p, w) => { const h = [p.title, p.name, p.by, p.description].join(' ').toLowerCase(); return w.every((x) => h.includes(x)); };
    const rowHTML = (p, end) => '<div class="fg-row' + (p.enabled === false && V.tab === 'yours' ? ' is-off' : '') + '" data-row="' + esc(p.key) + '"><button type="button" class="fg-n" data-fg="open" data-id="' + esc(p.key) + '">' + icon(PLUG) + '<span class="fg-tx"><b dir="auto">' + esc(p.title) + (p.newer && V.tab === 'yours' ? '<i class="fg-dot" role="img" aria-label="A new version is ready" data-tip="A new version is ready"></i>' : '') + '</b><small dir="auto" class="fg-d">' + esc(p.description) + '</small><small class="fg-by2" dir="auto">' + by(p) + '</small></span></button><span class="fg-by" dir="auto">' + by(p) + '</span>' + end + '</div>';
    const getHTML = (p) => (p.id ? '<span class="fg-ok">Installed</span>' : '<button type="button" class="cx-btn cx-btn-dark" data-fg="get" data-id="' + esc(p.name) + '" aria-label="Install ' + esc(p.title) + '"' + (V.busy.has('l:' + p.name) ? ' disabled' : '') + '>' + (V.busy.has('l:' + p.name) ? 'Installing…' : 'Install') + '</button>');
    function rowsHTML() {
      const none = (t) => '<div class="mcx-none">' + t + '</div>', yo = V.tab === 'yours';
      if (!V.mine) return V.err ? none(esc(V.err) + '<br><button type="button" class="cx-btn" data-fg="again">Try again</button>') : '<div class="mcx-none phs" role="status">Loading…</div>';
      const all = yo ? V.mine : V.list, w = words(), l = w.length ? all.filter((p) => has(p, w)) : all;
      if (!l.length) return none(w.length && all.length ? (yo ? 'No plugin of yours matches “' : 'No plugin in Discover matches “') + esc(V.q.trim()) + '”.' + (yo ? '' : ' With + Add you can use a GitHub link.') : yo ? '<b>No plugins yet</b>Get one from Discover, or add a GitHub link.' : 'Nothing here yet.');
      return l.map((p) => (yo ? rowHTML({ ...p, key: 'i:' + p.id }, sw(p)) : rowHTML({ ...p, key: 'l:' + p.name }, getHTML(p)))).join('');
    }
    const noteHTML = () => '<div class="cx-note" role="status"' + (V.note ? '' : ' hidden') + '>' + esc(V.note) + '</div>';
    const listHTML = () => '<div class="cx-bar"><div class="cx-seg" role="tablist" aria-label="Plugins from GitHub">' + [['yours', 'Yours'], ['discover', 'Discover']].map(([k, n]) => '<button type="button" role="tab" data-fg-tab="' + k + '" aria-selected="' + (V.tab === k) + '"' + (V.tab === k ? ' class="on"' : ' tabindex="-1"') + '>' + n + '</button>').join('') + '</div>' +
      '<label class="cx-search">' + FIND + '<input type="search" aria-label="Search plugins" placeholder="Search" value="' + esc(V.q) + '" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" maxlength="200"></label><span class="cx-addwrap"><button type="button" class="cx-btn cx-add" data-fg="add" aria-haspopup="dialog">+ Add</button></span></div>' + noteHTML() + '<div class="fg-t">' + rowsHTML() + '</div>';
    const drawRows = () => { const t = $('.fg-t'); if (t) t.innerHTML = rowsHTML(); };

    // ── A PLUGIN'S PAGE ──
    // (Not beside an address the computer fills in, https://…/${ROOM}: it is used from there. Connect made a connector of the unfilled one. 2026-12-31.)
    const connHTML = (x) => {
      if (x.kind !== 'connector' || !x.address || x.address.includes('${') || !V.conn) return ''; const c = V.conn.get(X.mateConnectors.urlKey(x.address));
      if (c && c.status === 'ok') return '<span class="fg-ok">Connected</span>'; if (c && c.status === 'disabled') return '<span class="fg-k2">Off</span>'; if (c && c.teamOff) return '';
      return '<button type="button" class="cx-btn" data-fg="connect" data-url="' + esc(x.address) + '" data-key="' + esc(x.key || x.name) + '" data-name="' + esc(x.name) + '" aria-label="Connect ' + esc(x.name) + '"' + (V.busy.has('c:' + x.address) ? ' disabled' : '') + '>' + (V.busy.has('c:' + x.address) ? 'Opening…' : 'Connect') + '</button>';
    };
    const here = (p) => !!(V.sync && V.sync.all !== false && p.mine), hereOff = (p) => here(p) && (V.sync.off || []).includes(p.name.toLowerCase()), needs = (p) => Object.values(p.settings || {}).some((o) => o.required && !(o.sensitive ? o.set : o.value !== undefined && o.value !== '' && o.value !== null));
    function settingsHTML(p) {
      const s = Object.entries(p.settings || {}); if (!p.mine || !(s.length || here(p))) return ''; const open = V.cfg || needs(p);
      const field = ([k, o], i) => { const id = 'fgCfg' + i, l = '<label for="' + id + '">' + esc(o.title || k) + (o.required ? '' : ' <i>Optional</i>') + '</label>' + (o.description ? '<small>' + esc(o.description) + '</small>' : ''), v = Array.isArray(o.value) ? o.value.join(',') : o.value == null ? '' : String(o.value);
        return o.type === 'boolean' ? '<div class="fg-set is-sw"><span>' + l + '</span><input type="checkbox" class="cd-switch" role="switch" id="' + id + '" data-key="' + esc(k) + '"' + (o.value === true ? ' checked' : '') + '></div>' : '<div class="fg-set">' + l + (o.options && o.options.length ? '<select id="' + id + '" data-key="' + esc(k) + '"><option value=""></option>' + o.options.map((x) => '<option' + (String(x) === v ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>' : '<input id="' + id + '" data-key="' + esc(k) + '" type="' + (o.sensitive ? 'password' : o.type === 'number' ? 'number' : 'text') + '"' + (o.type === 'number' ? ' step="any"' : '') + ' autocomplete="off" value="' + (o.sensitive ? '' : esc(v)) + '" placeholder="' + (o.sensitive && o.set ? 'Saved. Type to replace it.' : '') + '">') + '</div>'; };
      return '<div class="fg-cfg"><button type="button" class="fg-link" data-fg="cfg" aria-expanded="' + open + '">Settings</button>' + (open ? (p.enabled && needs(p) ? '<p class="mcx-p">This plugin needs these before it can work.</p>' : '') + (s.length ? '<form novalidate>' + s.map(field).join('') + '<p class="mcx-e" role="alert" hidden></p><button type="submit" class="cx-btn">Save</button></form>' : '') + (here(p) ? '<div class="fg-set is-sw"><span><label for="fgHere">Use it on this computer</label></span><input type="checkbox" class="cd-switch" role="switch" id="fgHere" data-fg-here' + (hereOff(p) ? '' : ' checked') + '></div>' : '') : '') + '</div>';
    }
    function pageHTML(p) {
      const g = p.got, off = p.mine && !p.enabled, k = V.id, busy = V.busy.has(k), dim = off ? ' inert' : '';
      const act = p.mine ? sw(p) + '<button type="button" class="cx-btn mcx-dis" data-fg="remove">Remove</button>' : '<button type="button" class="cx-btn cx-btn-dark fg-get" data-fg="install"' + (busy || !g.p ? ' disabled' : '') + '>' + (busy ? 'Installing…' : 'Install') + '</button>';
      const inside = g.err ? '<div class="mcx-none">' + esc(g.err) + (g.gone ? '' : '<br><button type="button" class="cx-btn" data-fg="reread">Try again</button>') + '</div>' : !g.p ? '<div class="mcx-none phs is-one" role="status">Loading what’s inside…</div>' : insideHTML(g.p, p.mine && !off ? connHTML : null);
      return '<div class="mcx-m fg-m' + (off ? ' is-off' : '') + '"><div class="mcx-hd"><div class="mcx-who">' + icon(PLUG) + '<h1 dir="auto" tabindex="-1">' + esc(p.title) + '</h1></div>' + act + '</div>' + noteHTML() +
        '<div class="mcx-dim"' + dim + '>' + (p.by ? '<p class="fg-p">' + by(p) + '</p>' : '') + (p.description ? '<p class="fg-about" dir="auto">' + esc(p.description) + '</p>' : '') + (p.mine && p.notLoaded ? '<p class="fg-p fg-bad">It isn’t working: ' + esc(p.notLoaded) + '</p>' : '') + (p.mine && !off && p.hooksLeftOut ? '<p class="fg-p">Its automatic parts don’t run, because ' + esc((V.mine.find((x) => x.id === p.hooksLeftOut) || {}).title || p.hooksLeftOut) + ' has the same name. Remove one of the two.</p>' : '') + (hereOff(p) && !off ? '<p class="fg-p">It is off on this computer. Turn it on under Settings.</p>' : '') +
        (p.mine && p.newer && !off ? '<div class="fg-up"><span>A new version is ready.</span><button type="button" class="cx-btn cx-btn-dark" data-fg="update"' + (V.busy.has('u:' + p.id) ? ' disabled' : '') + '>' + (V.busy.has('u:' + p.id) ? 'Updating…' : 'Update') + '</button></div>' : '') + inside + (g.p && g.p.runs && !p.mine ? '<p class="fg-warn">' + RUNS + '</p>' : '') + (g.p ? settingsHTML(p) : '') + '</div>' + (p.see ? '<p class="fg-foot">' + see(p) + '</p>' : '') + '</div>';
    }
    function insidePage(p) { const x = p.got.p.inside[V.n], h = itemHTML(x, p, V.files); return '<div class="mcx-m fg-m"><div class="mcx-hd"><div class="mcx-who">' + icon(h.icon) + '<h1 dir="auto" tabindex="-1">' + esc(x.name) + '</h1>' + (x.runs ? tag : '') + '</div></div><p class="fg-p" dir="auto">' + esc(h.sub) + '</p>' + h.body + '</div>'; }

    // (Drawn again, the keyboard stays where it was, and so does what is typed in a plugin's settings.)
    const AT = ['data-fg', 'data-fg-tab', 'data-id', 'data-n', 'data-url', 'data-key', 'id'], mark = (box, e) => (!e || !box.contains(e) ? '' : e.matches('h1') ? 'h1' : e.matches('.cx-search input') ? '.cx-search input' : AT.filter((a) => e.hasAttribute(a)).map((a) => '[' + a + '="' + CSS.escape(e.getAttribute(a)) + '"]').join(''));
    function draw() {
      const e = D.activeElement, f = mark(root, e), i = e && e.type !== 'number' ? e.selectionStart : null, form = $('.fg-cfg form'), typed = form && form.dataset.id === V.id ? [...form.querySelectorAll('[data-key]')].map((x) => [x.id, x.type === 'checkbox' ? x.checked : x.value]) : [];
      const p = V.id && V.mine ? cur() : null, at = p && V.n >= 0 ? p.got.p && p.got.p.inside[V.n] : null;
      if (V.id && V.mine && !p) { V.id = ''; V.n = -1; if (!V.note) V.note = 'This plugin isn’t installed any more.'; unstep(0); top(); }
      if (p && V.n >= 0 && p.got.p && !at) { V.n = -1; unstep(1); top(); }
      root.innerHTML = !V.id ? listHTML() : !p || (V.n >= 0 && !at && !p.got.err) ? '<div class="mcx-none' + (V.err ? '">' : ' phs is-one" role="status">') + (V.err ? esc(V.err) + '<br><button type="button" class="cx-btn" data-fg="again">Try again</button>' : 'Loading…') + '</div>' : at ? insidePage(p) : pageHTML(p);
      const nf = $('.fg-cfg form'); if (nf) { nf.dataset.id = V.id; for (const [k, v] of typed) { const x = D.getElementById(k); if (x) { if (x.type === 'checkbox') x.checked = v; else x.value = v; } } }
      const n = f && $(f); if (n) { n.focus({ preventScroll: true }); if (typeof i === 'number' && n.matches('input:not([type=checkbox])')) try { n.setSelectionRange(i, i); } catch (er) { /* none */ } }
    }
    function tell(t) { V.note = t || ''; const n = $('.cx-note'); if (n) { n.textContent = V.note; n.hidden = !V.note; } }

    // ── READING ──
    let reading = null;
    const read = () => (reading = reading || (async () => {
      let r, n; do { n = V.saves; r = await call(G); } while (V.saves !== n && r && r.status === 200 && alive());
      reading = null; if (!alive()) return false; V.last = Date.now();
      if (!r || r.status !== 200 || !r.data || !Array.isArray(r.data.installed)) { V.err = why(r, 'Your plugins could not be loaded.'); if (!V.mine) draw(); return false; }
      V.err = ''; V.mine = r.data.installed; V.list = Array.isArray(r.data.list) ? r.data.list : []; draw(); if (V.id) top(); return true;
    })());
    /** What is inside the opened one. Kept while the page is open; `again`: read once more. */
    async function look(again) {
      const at = V.id, k = at.slice(0, 2), p = V.mine && cur(); if (!p) return; const was = V.got.get(at) || {};
      if (was.p && !again && (!p.mine || was.p.settings !== undefined)) return conns(); if (was.on) return; const mine = p.mine; V.got.set(at, { ...was, err: '', on: true });
      const r = await call(G + '/inside?' + (mine || k !== 'l:' ? 'id=' + encodeURIComponent(p.id || at.slice(2)) : 'name=' + encodeURIComponent(at.slice(2)))); if (!alive()) return;
      const ok = r && r.status === 200 && r.data && r.data.plugin; V.got.set(at, ok ? { p: { ...r.data.plugin, settings: mine ? r.data.plugin.settings || null : undefined } } : { p: was.p, err: was.p ? '' : why(r, DOWN), gone: !!(r && r.data && r.data.gone) });
      if (!ok && r && r.data && r.data.gone && mine) { V.saves++; await read(); return; } if (V.id === at) { draw(); if (ok) conns(); }
    }
    /** The connectors as they are now, for the Connect buttons of one that brings some. */
    async function conns() {
      const p = V.id && cur(); if (!p || !p.mine || !p.got.p || !X.mateConnectors || !p.got.p.inside.some((x) => x.address)) return;
      const r = await call('/connectors'); if (!alive() || !r || r.status !== 200 || !Array.isArray(r.data.connectors)) return; V.conn = new Map(r.data.connectors.map((c) => [X.mateConnectors.urlKey(c.url), c])); if (V.id && V.n < 0) draw();
    }
    // (Not without a plan: asked by the page itself, its refusal brought up the card to get one, to somebody who only looks. 2026-12-31.)
    const checkNew = async () => { const r = V.mine && V.mine.length && !(W.gfPlan && W.gfPlan.locked && W.gfPlan.locked()) ? await call(G + '/check', {}) : null; if (!alive() || !r || r.status !== 200 || !Array.isArray(r.data.newer)) return; const n = new Set(r.data.newer); let d = false; for (const p of V.mine) if (!!p.newer !== n.has(p.id)) { p.newer = n.has(p.id); d = true; } if (d && V.n < 0) draw(); };

    // ── DOING ── one after the other.
    let line = Promise.resolve(), waiting = 0;
    const flip = (p) => { if (p.kept === undefined) p.kept = p.enabled; p.enabled = !p.enabled; V.note = ''; draw(); V.saves++; waiting++; const on = p.enabled, go = async () => { const r = await call('/plugins/' + encodeURIComponent(p.id) + '/enabled', { enabled: on }); waiting--; V.saves++; if (r && r.status === 200) changed(); if (!alive()) return; if (r && r.status === 200) { p.kept = on; const also = on && Array.isArray(r.data.alsoOn) ? V.mine.filter((x) => r.data.alsoOn.includes(x.id)) : []; if (also.length) { for (const x of also) x.enabled = x.kept = true; V.note = 'Also on, because ' + p.title + ' needs ' + (also.length > 1 ? 'them' : 'it') + ': ' + also.map((x) => x.title).join(', ') + '.'; draw(); } return; } V.note = why(r, 'Not saved. Try again.'); if (p.enabled === on) p.enabled = p.kept; await read(); draw(); }; line = line.then(go, go); };
    // (`kept`: as the server has it. Not saved, the switch is back there even when the list can't be read again, as with no internet. 2026-12-31.)
    // (And the plugins it needed, which came with it: nothing said there were more, and one of them may run code. 2026-12-31.)
    const leftSay = (r, title) => { const d = (r.data.dependencies || []).map((id) => ((V.mine || []).find((p) => p.id === id) || { title: String(id).split('@')[0] }).title); return (d.length ? ' Also installed, because ' + title + ' needs ' + (d.length > 1 ? 'them' : 'it') + ': ' + d.join(', ') + '.' : '') + (r.data.connectorsLeft && r.data.connectorsLeft.length ? ' Its connector ' + r.data.connectorsLeft.join(', ') + ' was not added: you have as many as there can be.' : ''); };
    /** Installs one: `body` as the server takes it. True when it is in. */
    async function put(body, title, say) { V.saves++; const r = await call(G + '/install', body); V.saves++; if (r && r.status === 200) changed(); if (!alive()) return null; if (!r || r.status !== 200) { say(why(r, title + ' could not be installed. Try again.')); return null; } await read(); if (!alive()) return null; const left = leftSay(r, title); if (left) say(title + ' is installed.' + left); else ui.toast(title + ' is installed'); return r.data.id; }
    async function install(key) {
      if (V.busy.has(key)) return; const p = key === V.id ? cur() : V.list.find((x) => 'l:' + x.name === key), name = key.slice(2); if (!p) return; V.busy.add(key); V.note = ''; draw();
      const stop = () => { V.busy.delete(key); draw(); };
      // (From the list: one that can run code says so before it goes in. Its page says it beside the button.)
      if (key !== V.id) { let got = (V.got.get(key) || {}).p; if (!got) { const r = await call(G + '/inside?name=' + encodeURIComponent(name)); if (!alive()) return; if (!r || r.status !== 200) { V.note = p.title + ': ' + why(r, DOWN); return stop(); } got = { ...r.data.plugin }; V.got.set(key, { p: got }); } if (got.runs && !(await ui.ask('Install ' + p.title + '?', RUNS, 'Install', 'Cancel'))) return stop(); if (!alive()) return; }
      const id = await put(key.startsWith('m:') ? { id: name } : { name }, p.title, (t) => { V.note = t; }); if (!alive()) return; V.busy.delete(key);
      if (id) { if (popts.onDone && popts.confirm === id) popts.onDone(true); if (V.id === key) { if (key.startsWith('m:')) { V.got.set('i:' + id, V.got.get(key)); V.id = 'i:' + id; step({ at: 'cx', id: V.id }); top(); } look(true); } } draw(); if (V.id === key || V.id === 'i:' + id) { const h = $('.mks-sw'); if (h && id) h.focus({ preventScroll: true }); }
    }
    async function update(p) {
      const k = 'u:' + p.id; if (V.busy.has(k)) return; V.busy.add(k); V.note = ''; draw(); V.saves++; const r = await call('/plugins/' + encodeURIComponent(p.id) + '/update', {}); V.saves++; V.busy.delete(k); if (r && r.status === 200) changed(); if (!alive()) return;
      if (!r || r.status !== 200) { V.note = why(r, p.title + ' could not be updated. Try again.'); return draw(); }
      V.got.delete('i:' + p.id); V.got.delete('l:' + p.name); await read(); if (!alive()) return; const left = leftSay(r, p.title); if (left) tell(p.title + ' is up to date.' + left); else ui.toast(p.title + ' is up to date'); if (V.id) { look(true); const h = $('.mcx-hd h1'); if (h) h.focus({ preventScroll: true }); }
    }
    async function remove(p) {
      if (V.busy.has('r:' + p.id)) return; if (!(await ui.ask('Remove ' + p.title + '?', 'Coder won’t be able to use it anymore, and everything it brought goes with it. You can install it again later.', 'Remove', 'Cancel', true)) || !alive()) return;
      V.busy.add('r:' + p.id); await line; V.saves++; const r = await call('/plugins/' + encodeURIComponent(p.id), undefined, 'DELETE'); V.saves++; V.busy.delete('r:' + p.id); if (r && (r.status === 200 || r.status === 404)) changed(); if (!alive()) return;
      if (!r || (r.status !== 200 && r.status !== 404)) { V.note = why(r, p.title + ' could not be removed. Try again.'); return draw(); }
      V.mine = V.mine.filter((x) => x.id !== p.id); for (const l of V.list) if (l.id === p.id) delete l.id; V.got.delete('i:' + p.id); V.got.delete('l:' + p.name); V.id = ''; V.n = -1; V.note = ''; unstep(0); top(); draw(); toTop(V.y); ui.toast(p.title + ' is removed'); const s = $('[data-fg-tab="' + V.tab + '"]'); if (s) s.focus({ preventScroll: true });
    }
    async function connect(b) {
      const u = b.dataset.url, k = 'c:' + u; if (V.busy.has(k)) return; V.busy.add(k); V.note = ''; draw(); const c = V.conn && V.conn.get(X.mateConnectors.urlKey(u)), r = c ? await call('/connectors/' + encodeURIComponent(c.id), {}) : await call('/connectors', { name: b.dataset.key, url: u }); V.busy.delete(k); if (!alive()) return;
      if (r && r.status === 200 && r.data.signIn && W.MateConnectors && W.MateConnectors.oldApp && W.MateConnectors.oldApp()) { V.note = W.MateConnectors.oldApp(); return draw(); }
      if (r && r.status === 200 && r.data.signIn) { V.note = W.gfPhone || W.gofartherDesktop ? 'Finish signing in in your browser, then come back here.' : 'Opening its sign-in…'; draw(); return X.mateConnectors.signIn(r.data.signIn); }
      const st = r && r.status === 200 && r.data.connector; V.note = st && st.status !== 'ok' ? b.dataset.name + ' could not be connected: ' + (st.error || 'it isn’t answering') + '.' : st ? '' : why(r, 'It could not be connected. Try again.'); draw(); conns();
    }
    async function saveSettings(f) {
      const p = cur(), b = f.querySelector('[type=submit]'), e = f.querySelector('.mcx-e'), values = {}; if (!p || b.disabled) return; for (const x of f.querySelectorAll('[data-key]')) values[x.dataset.key] = x.type === 'checkbox' ? x.checked : x.value;
      b.disabled = true; e.hidden = true; const r = await call('/plugins/' + encodeURIComponent(p.id) + '/config', { values }); if (!alive()) return; if (!r || r.status !== 200) { b.disabled = false; e.textContent = why(r, 'These settings could not be saved. Try again.'); e.hidden = false; return; }
      V.cfg = true; f.removeAttribute('data-id'); changed(); ui.toast('Saved'); await look(true); const n = $('.fg-cfg [type=submit]'); if (n) n.focus({ preventScroll: true });
    }
    async function setHere(b) { const p = cur(); if (!p) return; b.disabled = true; try { V.sync = await HERE.setPluginSync({ name: p.name, on: b.checked }); changed(); } catch (e) { V.note = 'Not saved on this computer. Try again.'; } if (alive()) { V.cfg = true; draw(); } }

    // ── THE ADD WINDOW ── everything in one window: a link or a repository, what was found there, one plugin, one thing inside it.
    let gh = null; // (the person's GitHub: { on, login, repos, install, err })
    function add(link, go) {
      if (V.win) return; const w = V.win = { view: 'form', link: link || '', pick: '', q: '', err: '', busy: false, found: null, p: null, n: -1, files: new Set(), put: new Set(), did: false, seq: 0 };
      const L = ui.layer('is-new fg-add', 'Add from GitHub', '<div class="fg-w"></div>', { esc: () => { if (w.view === 'item' || w.view === 'one') back1(); else shut(); }, gone: () => { if (V.win === w) V.win = null; } }), box = L.box.firstChild, q = (s) => box.querySelector(s);
      const shut = (quiet) => { if (V.win !== w) return; w.seq++; V.win = null; L.close(quiet); if (!quiet) unstep(0); if (w.did && !V.id) { V.tab = 'yours'; V.q = ''; draw(); } };
      const can = () => !!(w.link.trim() || w.pick) && !w.busy, mine = (p) => p.id || (V.mine && p.done) || '';
      const at = (p, n, small) => (mine(p) ? '<span class="fg-ok" tabindex="-1">Installed</span>' : '<button type="button" class="mks-b is-k' + (small ? ' is-s' : '') + '" data-w="put" data-n="' + n + '" aria-label="Install ' + esc(p.title) + '"' + (w.put.has(p) ? ' disabled' : '') + '>' + (w.put.has(p) ? 'Installing…' : 'Install') + '</button>');
      const oops = () => (w.err ? '<p class="mcx-e" role="alert">' + esc(w.err) + '</p>' : ''), foot = (b) => '<div class="mks-end">' + b + '</div>', done = (k) => '<button type="button" class="mks-b' + (k ? ' is-k' : '') + '" data-w="done">Done</button>', form = (h) => '<div class="mks-form">' + h + '</div>';
      function reposHTML() {
        if (!gh) return '<div class="fg-rnone" role="status">Loading…</div>'; if (gh.err) return '<div class="fg-rnone">' + esc(gh.err) + '<br><button type="button" class="mks-b is-s" data-w="gh">Try again</button></div>';
        const t = w.q.toLowerCase().trim(), l = gh.repos.filter((r) => r.repo.toLowerCase().includes(t)), more = l.length - 100;
        if (!l.length) return '<div class="fg-rnone">' + (gh.repos.length ? 'No repository matches “' + esc(w.q.trim()) + '”.' : 'No repositories to choose from.') + (gh.install ? '<br><a class="fg-link" href="' + esc(gh.install) + '" target="_blank" rel="noopener noreferrer">Choose which ones Go Farther can see</a>' : '') + '</div>';
        return l.slice(0, 100).map((r) => { const own = r.repo.toLowerCase().startsWith(gh.login.toLowerCase() + '/'); return '<button type="button" role="radio" class="fg-r" data-w="pick" data-id="' + esc(r.repo) + '" aria-checked="' + (w.pick === r.repo) + '">' + GH(18) + '<b dir="auto">' + esc(own ? r.repo.split('/')[1] : r.repo) + '</b><span>' + (r.private ? 'Private' : 'Public') + '</span></button>'; }).join('') + (more > 0 ? '<div class="fg-rnone">' + more + ' more. Search to find one.</div>' : '');
      }
      function html() {
        if (w.view === 'form') return '<form novalidate>' + ui.head('Add from GitHub') + form('<p>Paste a link, or choose one of your own repositories.</p><div class="mks-fd"><label for="fgLink">GitHub link</label><input id="fgLink" placeholder="https://github.com/name/repository" value="' + esc(w.link) + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="url" maxlength="2000"' + (w.err && !w.pick ? ' aria-invalid="true"' : '') + '></div>' + (w.pick ? '' : oops()) +
          (gh && gh.none ? '' : '<div class="fg-lb" id="fgRl">Your repositories</div>' + (gh && !gh.on ? '<button type="button" class="mks-b fg-cgh" data-w="connect"' + (w.busy ? ' disabled' : '') + '>' + GH(17) + 'Connect GitHub</button>' : '<div class="fg-repos"><label class="fg-rq">' + FIND + '<input type="search" aria-label="Search your repositories" placeholder="Search" value="' + esc(w.q) + '" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100"></label><div class="fg-rl" role="radiogroup" aria-labelledby="fgRl">' + reposHTML() + '</div></div>')) + (w.pick ? oops() : '') +
          '<p class="mcx-tr">Plugins can run code on your computer. Only add ones from people you trust. Go Farther doesn’t check them.</p>') + foot('<button type="button" class="mks-b" data-w="done">Cancel</button><button type="submit" class="mks-b is-k"' + (can() ? '' : ' disabled') + '>' + (w.busy ? 'Looking…' : 'Add') + '</button>') + '</form>';
        if (w.view === 'found') { const l = w.found.plugins; return ui.head(l.length + ' plugins found') + form('<p dir="auto">Made by ' + esc(w.found.by) + '. Install the ones you want.</p>' + oops() + '<ul class="fg-in">' + l.map((p, n) => '<li><button type="button" class="fg-n" data-w="open" data-n="' + n + '"' + (w.busy ? ' disabled' : '') + '>' + icon(PLUG) + '<span class="fg-tx"><b dir="auto">' + esc(p.title) + '</b><small dir="auto">' + esc(p.description) + '</small></span></button>' + at(p, n, true) + '</li>').join('') + '</ul><p class="mcx-tr">Press a name to see what’s inside before you install it.</p>') + foot(done()); }
        const p = w.p, hd = (t) => ui.head(t).replace('<h2', '<button type="button" class="mks-r" data-w="back" aria-label="Back">' + BACK + '</button><h2'), got = mine(p), it = at(p, w.found.plugins.indexOf(p));
        // (See it on GitHub at the left; Install, the black one, at the right, and Done in its place once it is installed.)
        if (w.view === 'one') return hd(p.title) + form((got ? '<p>' + it + '</p>' : '') + oops() + '<p dir="auto">' + by(p) + (p.description ? '<br>' + esc(p.description) : '') + '</p>' + insideHTML(p) + (p.runs ? '<p class="mcx-tr">' + RUNS + '</p>' : '')) + foot(see(p).replace('cx-btn fg-see', 'mks-b fg-see') + '<span class="mks-gap"></span>' + (got ? done(true) : it));
        const x = p.inside[w.n], h = itemHTML(x, p, w.files); return hd(x.name) + form('<p dir="auto">' + esc(h.sub) + (x.runs ? tag : '') + '</p>' + h.body);
      }
      function paint(focus) {
        if (V.win !== w) return; const e = D.activeElement, inner = () => q('.mks-form'), y = inner() ? inner().scrollTop : 0, lst = q('.fg-rl'), ly = lst ? lst.scrollTop : 0, f = !focus && e && box.contains(e) ? ['id', 'data-w', 'data-n', 'data-id', 'type'].filter((a) => e.hasAttribute(a)).map((a) => '[' + a + '="' + CSS.escape(e.getAttribute(a)) + '"]').join('') : '', i = e && e.selectionStart;
        box.innerHTML = html(); inner().scrollTop = focus ? 0 : y; const h2 = q('.mks-dh h2'); h2.tabIndex = -1; const l2 = q('.fg-rl'); if (l2) l2.scrollTop = ly; const n = q(focus || f || 'none') || (focus || f ? q('.fg-ok[tabindex]') || q('h2[tabindex]') : null); if (n) { n.focus({ preventScroll: true }); if (typeof i === 'number' && f && n.matches('input')) try { n.setSelectionRange(i, i); } catch (er) { /* none */ } }
        const er = q('.mcx-e'); if (er) er.scrollIntoView({ block: 'nearest' });
      }
      const lit = () => { const b = q('[type=submit]'); if (b) b.disabled = !can(); };
      function back1() { w.seq++; w.busy = false; w.err = ''; if (w.view === 'item') { w.view = 'one'; return paint('[data-fg="item"][data-n="' + w.n + '"]'); } if (w.found.plugins.length > 1) { w.view = 'found'; return paint('[data-w="open"][data-n="' + w.found.plugins.indexOf(w.p) + '"]'); } w.view = 'form'; paint('#fgLink'); }
      async function find() {
        if (!can()) return; w.busy = true; w.err = ''; const s = ++w.seq; paint(); const r = await call(G + '/look', { link: w.link.trim() || 'https://github.com/' + w.pick }); if (V.win !== w || w.seq !== s || !alive()) return; w.busy = false;
        if (!r || r.status !== 200 || !Array.isArray(r.data.plugins)) { w.err = why(r, DOWN); paint(w.pick ? '' : '#fgLink'); return; }
        w.found = r.data; if (r.data.plugins.length === 1) return openOne(r.data.plugins[0]); w.view = 'found'; paint('h2');
      }
      /** One that is kept in another repository is read there first. */
      async function whole(p) {
        if (!p.away) return p; if (w.busy) return null; w.busy = true; w.err = ''; const s = ++w.seq; paint(); const r = await call(G + '/look', { target: p.away }); if (V.win !== w || w.seq !== s || !alive()) return null; w.busy = false; const got = r && r.status === 200 && r.data.plugins, x = got && (got.find((y) => y.name === p.name) || (got.length === 1 && got[0]));
        if (!x) { w.err = p.title + ': ' + (got ? 'it isn’t where this repository says it is.' : why(r, DOWN)); w.put.delete(p); paint(); return null; } delete p.away; return Object.assign(p, x);
      }
      async function openOne(p) { const x = await whole(p); if (!x) { if (w.found.plugins.length === 1 && V.win === w) { w.view = 'form'; paint('#fgLink'); } return; } w.p = x; w.view = 'one'; w.err = ''; paint('h2'); }
      async function putOne(p) { if (!p || w.put.has(p) || mine(p)) return; w.put.add(p); w.err = ''; paint(); const x = await whole(p); if (!x) { w.put.delete(p); return paint(); } const id = await put({ target: x.target }, p.title, (t) => { w.err = t; }); w.put.delete(p); if (!alive()) return; if (id) { p.id = id; w.did = true; if (V.win !== w) { V.tab = 'yours'; V.q = ''; draw(); } } paint(); }
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-w], [data-fg], [data-x]'); if (!b) return; const k = b.dataset.w || b.dataset.fg || 'done', n = Number(b.dataset.n);
        if (k === 'done') shut(); else if (k === 'back') back1(); else if (k === 'open') openOne(w.found.plugins[n]); else if (k === 'put') putOne(w.found.plugins[n]); else if (k === 'gh') { gh = null; paint(); github(); }
        else if (k === 'item') { w.n = n; w.view = 'item'; w.files = new Set(); paint('h2'); } else if (k === 'file') { if (!w.files.delete(n)) w.files.add(n); paint(); }
        else if (k === 'pick') { w.pick = w.pick === b.dataset.id ? '' : b.dataset.id; w.link = ''; w.err = ''; paint(); }
        else if (k === 'connect') signIn();
      });
      box.addEventListener('input', (e) => { if (e.target.id === 'fgLink') { w.link = e.target.value; w.err = ''; const er = q('.mcx-e'); if (er) er.remove(); e.target.removeAttribute('aria-invalid'); if (w.pick) { w.pick = ''; const c = q('.fg-r[aria-checked="true"]'); if (c) c.setAttribute('aria-checked', 'false'); } lit(); } else if (e.target.matches('.fg-rq input')) { w.q = e.target.value; q('.fg-rl').innerHTML = reposHTML(); } });
      box.addEventListener('keydown', (e) => { if (e.target.matches('.fg-rq input') && e.key === 'Enter') e.preventDefault(); if (e.target.matches('.fg-r') && /^Arrow(Up|Down)$/.test(e.key)) { const x = e.target[e.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling']; if (x && x.focus) { e.preventDefault(); x.focus(); } } });
      box.addEventListener('submit', (e) => { e.preventDefault(); find(); });
      async function signIn() {
        if (w.busy) return; w.busy = true; w.err = ''; paint(); const r = await call('/github/start'); if (V.win !== w || !alive()) return; w.busy = false; if (!r || r.status !== 200 || !r.data.url) { w.err = why(r, 'GitHub could not be opened. Try again.'); return paint(); }
        try { sessionStorage.setItem(MARK, JSON.stringify({ at: Date.now(), link: w.link.slice(0, 2000) })); } catch (e) { /* it opens on the page they were on */ } X.mateConnectors.signIn(r.data.url);
      }
      Object.assign(w, { paint, shut, step1: () => { if (w.view === 'form' || w.view === 'found') return false; back1(); return true; } });
      step({ at: 'cxnew' }); paint(phone() ? '' : '#fgLink'); if (phone()) L.box.focus({ preventScroll: true }); github(); if (go && can()) find();
    }
    async function github() {
      if (gh && gh.on && !gh.err) return; const p = () => { if (V.win && V.win.view === 'form') V.win.paint(); }, r = await call('/github'); if (!alive()) return;
      if (!r || r.status !== 200) { gh = { on: true, none: !!r && r.status === 404, err: DOWN, repos: [], login: '' }; return p(); } if (!r.data.connected) { gh = { on: false }; return p(); }
      const l = await call('/github/repos'); if (!alive()) return; const ok = l && l.status === 200 && Array.isArray(l.data.repos); if (!ok && l && l.data && l.data.github_disconnected) { gh = { on: false }; return p(); }
      gh = { on: true, login: String(r.data.login || ''), repos: ok ? l.data.repos.map((x) => ({ repo: String(x.repo || x.full_name || ''), private: !!x.private })).filter((x) => x.repo.includes('/')) : [], install: ok && /^https:\/\/github\.com\//.test(l.data.install || '') ? l.data.install : '', err: ok ? '' : why(l, DOWN) }; p();
    }

    // ── GOING AND COMING BACK ──
    const full = () => V.id + (V.n >= 0 ? '|' + V.n : '');
    function open(id, quiet) {
      const m = /^([ilm]:[^|]+)(?:\|(\d+))?$/.exec(String(id || '')); if (!m) return; if (V.win) V.win.shut(true); if (!V.id) V.y = scroller().scrollTop || 0; else if (V.n < 0) V.y1 = scroller().scrollTop || 0; const same = V.id === m[1];
      V.id = m[1]; V.n = m[2] === undefined ? -1 : Number(m[2]); V.files = new Set(); if (!same) { V.note = ''; V.cfg = false; } if (!quiet) step({ at: V.n >= 0 ? 'cx2' : 'cx', id: full() }); top(); draw(); toTop(0); const h = $('.mcx-hd h1'); if (h) h.focus({ preventScroll: true }); if (V.mine) look();
    }
    /** One step back: in the window, out of it, out of a thing inside, out of the plugin. True while there was one. */
    function back(quiet) {
      if (V.win) { const w = V.win; if (w.step1()) { if (quiet) step({ at: 'cxnew' }); } else w.shut(quiet); return true; } if (!V.id) return false;
      if (V.n >= 0) { const n = V.n; V.n = -1; if (!quiet) unstep(1); top(); draw(); toTop(V.y1); const b = $('[data-fg="item"][data-n="' + n + '"]'); if (b) b.focus({ preventScroll: true }); if (V.mine) look(); return true; }
      const was = V.id; V.id = ''; V.note = ''; if (!quiet) unstep(0); top(); draw(); toTop(V.y); const b = $('[data-fg="open"][data-id="' + CSS.escape(was) + '"]'); if (b) b.focus({ preventScroll: true }); return true;
    }

    // ── PRESSES ──
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fg], [data-fg-tab]'); if (!b) { const r = e.target.closest('.fg-row[data-row]'); if (r && !e.target.closest('button, a')) open(r.dataset.row); return; }
      if (b.dataset.fgTab) { if (b.dataset.fgTab !== V.tab) { V.tab = b.dataset.fgTab; V.note = ''; draw(); $('[data-fg-tab="' + V.tab + '"]').focus({ preventScroll: true }); } return; }
      const k = b.dataset.fg, p = V.id && V.mine ? cur() : null, n = Number(b.dataset.n);
      if (k === 'open') open(b.dataset.id); else if (k === 'add') add(); else if (k === 'again') { V.err = ''; draw(); start(); } else if (k === 'get') install('l:' + b.dataset.id); else if (k === 'flip') { const x = one(b.dataset.id); if (x) flip(x); }
      else if (!p) return; else if (k === 'item') open(V.id + '|' + n); else if (k === 'file') { if (!V.files.delete(n)) V.files.add(n); draw(); } else if (k === 'reread') { look(true); draw(); } else if (k === 'install') install(V.id); else if (k === 'update') update(p); else if (k === 'remove') remove(p); else if (k === 'connect') connect(b); else if (k === 'cfg') { V.cfg = b.getAttribute('aria-expanded') !== 'true'; draw(); }
    });
    root.addEventListener('submit', (e) => { e.preventDefault(); saveSettings(e.target); });
    root.addEventListener('change', (e) => { if (e.target.hasAttribute('data-fg-here')) setHere(e.target); });
    root.addEventListener('input', (e) => { if (e.target.matches('.cx-search input')) { V.q = e.target.value; drawRows(); } });
    root.addEventListener('keydown', (e) => { if (e.target.matches('[data-fg-tab]') && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); $('[data-fg-tab]:not(.on)').click(); } if (e.target.matches('.cx-search input') && e.key === 'Escape' && V.q) { e.preventDefault(); e.stopPropagation(); e.target.value = V.q = ''; drawRows(); } });
    // (This window in front again: a change made in another one, a connector signed in to, or GitHub connected.)
    const again = () => { if (!root.isConnected || !V.mine || waiting || V.busy.size || Date.now() - V.last < 5000) return; read(); if (V.id) conns(); if (V.win && gh && !gh.on) { gh = null; github(); } };
    const shown = (e) => { if (e.persisted) { V.busy.clear(); V.note = ''; draw(); read(); } }, closed = () => { if (V.win) { V.win.busy = false; gh = null; V.win.paint(); github(); } V.note = ''; draw(); conns(); };
    W.addEventListener('focus', again); W.addEventListener('pageshow', shown); W.addEventListener('gf:signin-closed', closed);
    const end = () => { W.removeEventListener('focus', again); W.removeEventListener('pageshow', shown); W.removeEventListener('gf:signin-closed', closed); if (V.win) V.win.shut(true); };

    /** What was asked for with it, once the lists are here. */
    function asked() {
      const c = String(popts.confirm || '').toLowerCase(); if (c) { const [n, m] = c.split('@'); open(one(c) ? 'i:' + c : m === 'gofarther' ? 'l:' + n : 'm:' + c); } else if (popts.add !== undefined) { add(String(popts.add || ''), !!popts.add && popts.look !== false); if (popts.why && V.win) { V.win.err = String(popts.why); V.win.paint(); } } // (`why`: its GitHub sign-in didn't work)
    }
    let first = true;
    const start = async () => { if (!(await read())) return; if (first) { first = false; if (!V.id) asked(); else look(); if (V.id && V.mine && !cur()) draw(); setTimeout(() => { if (alive()) checkNew(); }, 0); if (HERE) HERE.pluginSync().then((s) => { V.sync = s || null; if (alive() && V.id && V.n < 0) draw(); }, () => {}); } };
    V.note = popts.note || ctx.note || ''; if (popts.tab) V.tab = popts.tab; V.q = popts.q || ''; draw(); start();
    return { root: host, open, back, end, at: () => full(), say: (t) => { V.note = t; draw(); }, get word() { const p = V.n >= 0 && V.mine ? cur() : null; return p ? p.title : 'Plugins'; }, set word(x) { /* (its own) */ } };
  }

  function returned() { let v = null; try { v = JSON.parse(sessionStorage.getItem(MARK) || 'null'); sessionStorage.removeItem(MARK); } catch (e) { v = null; } return v && Date.now() - v.at < 30 * 60 * 1000 ? { add: typeof v.link === 'string' ? v.link : '' } : null; }
  window.CoderFromGithub = { panel, returned };
})();
