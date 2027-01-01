// A CLOUD CHAT'S FILES PANE (2026-12-24): what is in the chat's folder on your cloud computer, to look at: a tree, one file, Copy and
// Download. View only: a change is asked for in the chat. The local chats' pane is the desktop app's own (coder.js deskFilesHTML);
// this one has its look (.cd-sp, .cd-ft, .cd-fv) and is one piece: the server's side is `workfiles` in src/coder-routes.mjs.
//
//   gfCloudFiles.use({ call, root, icons })   the page's request function, its chat element and three icons
//   gfCloudFiles.button(p)                    the folder button for a cloud chat's bar ('' for any other chat)
//   gfCloudFiles.menuItem(p)                  "Files" for its ⋯ menu, on a phone
//   gfCloudFiles.after(p, busy)               the page was drawn: with this chat, working or not
//   gfCloudFiles.save(p, query, name)         downloads one file, or everything (`zip=1`) → '' or what went wrong
(function () {
  'use strict';
  let H = null; // (what use() gave)
  const F = { id: '', open: false, repo: '', list: null, cut: false, none: false, hidden: 0, err: '', wait: false, slow: false, dirs: {}, q: '', file: '', view: null, pic: '', note: '', busy: false, ask: 0 };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PICS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml' };
  const picOf = (f) => PICS[String(f).split('.').pop().toLowerCase()] || '';
  const sizeOf = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  const cloud = (p) => !!(p && p.id && p.where !== 'local' && p.kind !== 'gloopy' && p.agent !== 'gloopy' && !p.archived);
  const at = (p) => '/projects/' + encodeURIComponent(p) + '/workfiles';
  const query = (o) => { const u = new URLSearchParams(); for (const k of Object.keys(o)) if (o[k]) u.set(k, o[k]); const t = u.toString(); return t ? '?' + t : ''; };
  let P = null, wasBusy = false, again = 0;

  const button = (p) => (!cloud(p) || !H ? '' : '<button type="button" class="cd-hbtn cd-term-btn cf-btn' + (F.open && F.id === p.id ? ' is-sel' : '') + '" id="cfBtn" data-cf="toggle" aria-label="Files" data-tip="Files" aria-pressed="' + (F.open && F.id === p.id) + '">' + H.icons.folder + '</button>');
  const menuItem = (p) => (!cloud(p) || !H ? '' : '<button type="button" role="menuitem" class="cf-item" data-cf="toggle">' + (window.gfIcon ? window.gfIcon('files', 16) : '') + 'Files</button>');

  // ── What is asked ──
  /** One question to the server; while the cloud computer wakes, the pane says so, and one with no room yet is asked again. */
  async function get(q, init) {
    const id = F.id, mine = ++F.ask; F.slow = false;
    const done = () => F.id !== id || F.ask !== mine;
    H.call(at(id) + '?awake=1').then((r) => { if (!done() && r.status === 200 && r.data && r.data.awake === false) { F.slow = true; paint(); } }).catch(() => {});
    const r = await H.call(at(id) + query({ repo: F.repo, ...q }), init).catch(() => ({ status: 0, data: null }));
    if (done()) return null;
    F.slow = false; return r;
  }
  const why = (r) => (r.data && r.data.error) || 'Your cloud computer could not be reached. Try again.';
  async function load(quiet) {
    clearTimeout(again);
    if (!quiet) { F.list = null; } F.err = ''; F.wait = false; paint();
    const r = await get({}); if (!r) return;
    if (r.status === 200 && r.data && Array.isArray(r.data.files)) { F.list = r.data.files; F.cut = !!r.data.cut; F.none = !!r.data.none; F.hidden = r.data.hidden || 0; }
    else { F.err = why(r); F.wait = !!(r.data && r.data.waiting); if (F.wait) again = setTimeout(() => { if (F.open) load(); }, 6000); }
    paint();
    if (quiet && F.file && F.list) { if (F.list.includes(F.file)) show(F.file, true); else shutFile(); }
  }
  async function show(file, quiet) {
    F.file = file; F.note = ''; if (!quiet) { F.view = null; F.pic = ''; } paint(!quiet);
    if (picOf(file)) {
      const r = await get({ file, save: '1' }, { file: 'picture' }); if (!r || F.file !== file) return;
      const url = r.blob ? await dataUrl(r.blob, picOf(file)) : '';
      F.view = url ? { size: r.blob.size } : { error: why(r) }; F.pic = url; return paint();
    }
    const r = await get({ file }); if (!r || F.file !== file) return;
    F.view = r.status === 200 && r.data && r.data.ok ? r.data : { error: why(r) }; paint();
  }
  const shutFile = () => { F.file = ''; F.view = null; F.pic = ''; F.note = ''; paint(); };
  const dataUrl = (blob, type) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result || '')); fr.onerror = () => ok(''); fr.readAsDataURL(type ? new Blob([blob], { type }) : blob); });
  /** (A data: address: the page's own rules allow no blob: ones.) */
  async function save(p, q, name) {
    const r = await H.call(at(p.id) + query(q), { file: name }).catch(() => ({ status: 0, data: null }));
    const href = r.blob ? await dataUrl(r.blob) : ''; if (!href) return why(r);
    const a = document.createElement('a'); a.href = href; a.download = q.file ? name : r.name || name; document.body.appendChild(a); a.click(); a.remove();
    return '';
  }

  // ── What is drawn ──
  const rowHTML = (path, depth, dir, open, sub) => '<button type="button" class="cd-ft-row' + (dir ? ' is-dir' : '') + (!dir && F.file === path ? ' is-sel' : '') + '" style="padding-left:' + (8 + depth * 16) + 'px" data-cf="' + (dir ? 'dir' : 'file') + '" data-f="' + esc(path) + '"' + (dir ? ' aria-expanded="' + open + '"' : '') + '>' +
    (dir ? H.icons.folder : H.icons.doc) + '<span class="cd-ft-n">' + esc(path.split('/').pop()) + '</span>' + (sub ? '<span class="cd-ft-d">' + esc(sub) + '</span>' : '') + '</button>';
  function treeHTML() {
    const say = (t) => '<p class="cd-sp-empty">' + t + '</p>';
    if (F.err) return say(esc(F.err)) + '<p class="cd-sp-empty">' + (F.wait ? 'Trying again in a moment…' : '<button type="button" class="cd-fv-act" data-cf="again">Try again</button>') + '</p>';
    if (!F.list) return '<p class="cd-sp-empty" role="status"><span class="cd-spin" aria-hidden="true"></span> ' + (F.slow ? 'Waking your cloud computer…' : 'Loading files…') + '</p>';
    const foot = (F.cut ? say('Showing the first 5,000 files.') : '') + (F.hidden ? say(F.hidden === 1 ? '1 file that holds keys isn’t shown.' : F.hidden + ' files that hold keys aren’t shown.') : '');
    if (!F.list.length) return say(F.none ? 'Files show here once Coder has started working in this chat.' : 'No files yet.') + foot;
    const q = F.q.trim().toLowerCase();
    if (q) { const hits = F.list.filter((f) => f.split('/').pop().toLowerCase().includes(q)).slice(0, 300); return hits.length ? hits.map((f) => rowHTML(f, 0, false, false, f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '')).join('') : say('No files match.'); }
    const top = { d: {}, f: [] }, out = [];
    for (const f of F.list) { const parts = f.split('/'); let n = top; for (const x of parts.slice(0, -1)) n = n.d['/' + x] = n.d['/' + x] || { d: {}, f: [] }; n.f.push(f); }
    const walk = (n, pre, depth) => {
      for (const k of Object.keys(n.d).sort()) { const path = pre + k.slice(1), open = !!F.dirs[path]; out.push(rowHTML(path, depth, true, open)); if (open) walk(n.d[k], path + '/', depth + 1); }
      for (const f of n.f) out.push(rowHTML(f, depth, false));
    };
    walk(top, '', 0);
    return out.join('') + foot;
  }
  function viewHTML() {
    const v = F.view, nm = F.file.split('/').pop(), say = (t) => '<p class="cd-sp-empty">' + t + '</p>';
    const text = v && typeof v.text === 'string';
    const head = '<div class="cd-fv-head"><button type="button" class="cd-fv-act cf-back" data-cf="back" aria-label="Back to the files">‹ Files</button>' + H.icons.doc + '<b data-tip="' + esc(F.file) + '">' + esc(nm) + '</b>' + (text ? '<span class="cd-sp-grey">' + v.lines.toLocaleString('en-US') + (v.lines === 1 ? ' line' : ' lines') + '</span>' : v && v.size != null ? '<span class="cd-sp-grey">' + sizeOf(v.size) + '</span>' : '') +
      '<span class="cf-acts">' + (text && !v.cut ? '<button type="button" class="cd-fv-act" data-cf="copy">' + (F.note === 'Copied' ? 'Copied' : 'Copy') + '</button>' : '') + (v && !v.error ? '<button type="button" class="cd-fv-act" data-cf="save"' + (F.busy ? ' disabled' : '') + '>' + (F.busy ? 'Downloading…' : 'Download') + '</button>' : '') + '</span></div>' +
      (F.note && F.note !== 'Copied' ? '<p class="cd-sp-empty" role="alert">' + esc(F.note) + '</p>' : '');
    return '<div class="cd-fv">' + head + (!v ? '<p class="cd-sp-empty" role="status"><span class="cd-spin" aria-hidden="true"></span> ' + (F.slow ? 'Waking your cloud computer…' : 'Loading…') + '</p>'
      : v.error ? say(esc(v.error)) : F.pic ? '<div class="cd-fv-picbox"><span class="cd-fv-pic cf-pic"><img src="' + F.pic + '" alt="' + esc(nm) + '"></span></div>' : v.binary ? say('This file isn’t text, so it can’t be shown. You can download it.') : v.text === '' ? say('This file is empty.')
        : '<div class="cd-fv-code">' + v.text.split('\n').map((l, i) => '<div class="cd-fv-l"><i>' + (i + 1) + '</i><span>' + esc(l) + '</span></div>').join('') + '</div>' + (v.cut ? '<p class="cd-fv-cut">Showing the start of this file. Download it to see it whole.</p>' : '')) + '</div>';
  }
  function pane() {
    let el = document.getElementById('cfPane');
    if (!el) {
      el = document.createElement('div'); el.id = 'cfPane'; el.className = 'cd-sp cf-pane'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Files');
      el.addEventListener('input', (e) => { if (e.target.id === 'cfQ') { F.q = e.target.value; const t = el.querySelector('.cd-ft'); if (t) t.innerHTML = treeHTML(); } });
      el.addEventListener('change', (e) => { if (e.target.id === 'cfRepo') { F.repo = e.target.value; F.dirs = {}; shutFile(); load(); } });
      el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; e.stopPropagation(); if (F.file) shutFile(); else toggle(false); });
    }
    const root = H.root(); if (root && el.parentNode !== root) root.append(el);
    return el;
  }
  function paint(toFile) {
    const app = document.getElementById('gfApp'), here = F.open && P && F.id === P.id;
    if (app) app.classList.toggle('has-cf', !!here);
    if (!here) { const old = document.getElementById('cfPane'); if (old) old.remove(); return; }
    const el = pane(), more = Array.isArray(P.repos) ? P.repos.map((x) => x.repo) : [], typing = document.activeElement && document.activeElement.id === 'cfQ', body0 = el.querySelector('.cd-sp-body'), top = body0 ? body0.scrollTop : 0;
    const focused = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null, key = focused && focused.dataset.cf ? '[data-cf="' + focused.dataset.cf + '"]' + (focused.dataset.f ? '[data-f="' + CSS.escape(focused.dataset.f) + '"]' : '') : '';
    el.classList.toggle('has-file', !!F.file);
    const html = '<div class="cd-sp-head"><b>Files</b><span class="cd-sp-grey cd-sp-path">· ' + (more.length ? '<select id="cfRepo" aria-label="Repository">' + [P.repo, ...more].map((n, i) => '<option value="' + (i ? esc(n) : '') + '"' + ((i ? n : '') === F.repo ? ' selected' : '') + '>' + esc(n.split('/').pop()) + '</option>').join('') + '</select>' : esc(P.repo ? P.repo.split('/').pop() : 'This chat')) + ' · View only</span><button type="button" class="cd-sp-x" data-cf="shut" aria-label="Close Files">×</button></div>' +
      '<label class="cd-ft-search">' + H.icons.search + '<input type="search" id="cfQ" placeholder="Search files" autocomplete="off" spellcheck="false" value="' + esc(F.q) + '" aria-label="Search files"></label>' +
      '<div class="cd-sp-body"><div class="cd-ft">' + treeHTML() + '</div>' + (F.file ? viewHTML() : '') + '</div>';
    if (el._html === html) return;
    el._html = html; el.innerHTML = html;
    const body = el.querySelector('.cd-sp-body'); body.scrollTop = top;
    if (toFile) { const v = el.querySelector('.cd-fv'); if (v && v.offsetTop > body.scrollTop + body.clientHeight - 160) body.scrollTop = v.offsetTop - body.offsetTop; }
    if (typing) { const i = el.querySelector('#cfQ'); i.focus(); i.setSelectionRange(F.q.length, F.q.length); }
    else if (key) { const k = el.querySelector(key); if (k) k.focus({ preventScroll: true }); }
  }
  function toggle(on) {
    const go = typeof on === 'boolean' ? on : !(F.open && F.id === P.id);
    if (go) { if (F.id !== P.id) Object.assign(F, { id: P.id, repo: '', dirs: {}, q: '' }); Object.assign(F, { file: '', view: null, pic: '', note: '' }); F.open = true; load(); }
    else { F.open = false; F.ask++; clearTimeout(again); paint(); }
    window.dispatchEvent(new CustomEvent('gf:cloud-files'));
    if (go) { const x = document.querySelector('#cfPane .cd-sp-x'); if (x) x.focus({ preventScroll: true }); } else { const b = document.getElementById('cfBtn'); if (b) b.focus(); }
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('[data-cf]'); if (!b || !H || !P) return;
    const a = b.dataset.cf, f = b.dataset.f || '';
    if (a === 'toggle') { e.preventDefault(); return toggle(); }
    if (a === 'shut') return toggle(false);
    if (a === 'again') return load();
    if (a === 'dir') { F.dirs[f] = !F.dirs[f]; return paint(); }
    if (a === 'file') return show(f);
    if (a === 'back') return shutFile();
    if (a === 'copy') { try { await navigator.clipboard.writeText(F.view.text); F.note = 'Copied'; } catch (x) { F.note = 'It could not be copied. Download it instead.'; } paint(); if (F.note === 'Copied') setTimeout(() => { if (F.note === 'Copied') { F.note = ''; paint(); } }, 1600); return; }
    if (a === 'save') { if (F.busy) return; F.busy = true; F.note = ''; paint(); const w = await save(P, { repo: F.repo, file: F.file, save: '1' }, F.file.split('/').pop()); F.busy = false; F.note = w; paint(); }
  });

  window.gfCloudFiles = {
    use(h) { H = h; }, button, menuItem, save, on: (p) => F.open && !!p && F.id === p.id,
    after(p, busy) {
      const was = P; P = cloud(p) ? p : null;
      if (F.open && (!P || F.id !== P.id)) { F.open = false; F.ask++; clearTimeout(again); }
      // (Coder has finished a message: what it changed is there now.)
      if (F.open && wasBusy && !busy && was && P && was.id === P.id) load(true); else if (F.open || document.getElementById('cfPane')) paint();
      wasBusy = !!busy;
    },
  };
})();
