// A CLOUD CHAT'S TERMINAL PANE (2026-12-25): real shells in the chat's own folder on your cloud computer, a tab each, drawn with xterm.js.
// It has the look and the keys of the local chats' pane (coder.js deskTerm, .cd-tp), and on a phone a row of the keys its keyboard lacks.
// The server's side: src/coder-cloudterm.mjs, and on the computer container/coder-term.mjs.
//
//   gfCloudTerm.use({ call, icon })    the page's request function (its `stream: true` gives the answer as it comes) and the icon
//   gfCloudTerm.button(p), menuItem(p) the button for a cloud chat's bar, and "Terminal" for its ⋯ menu, on a phone
//   gfCloudTerm.after(p)               the page was drawn, with this chat (null: none)
//   gfCloudTerm.key(e)                 a key pressed on the page: Ctrl+` opens or closes it → true when it was that
//
// ONE PANE AT A TIME: gfCloudPane (below) knows the panes of a cloud chat; opening one closes the others.
//
// WHAT IS TYPED goes to the shell in order and once: one request at a time for each terminal, numbered, sent again when its answer is lost.
// WHAT IS PRINTED comes as one stream for all the tabs, asked again from where it was: after a reload, a lost line, or a hidden tab.
(function () {
  'use strict';
  const PANES = {};
  window.gfCloudPane = window.gfCloudPane || {
    add(name, shut) { PANES[name] = shut; },
    /** `name` opens: the others close. */
    only(name) { for (const k of Object.keys(PANES)) if (k !== name) PANES[k](); if (name !== 'files') { const x = document.querySelector('#cfPane [data-cf="shut"]'); if (x) x.click(); } },
  };
  window.addEventListener('gf:cloud-files', () => { if (window.gfCloudFiles && window.gfCloudFiles.on && P && window.gfCloudFiles.on(P)) for (const k of Object.keys(PANES)) PANES[k](); });

  let H = null, P = null;
  const T = { svc: '', id: '', open: false, tabs: [], cur: '', say: '', bad: '', asleep: false, big: false, w: 0, ctrl: false, stream: null, run: 0 };
  const me = Math.random().toString(36).slice(2, 10);
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const TOUCH = () => matchMedia('(pointer: coarse)').matches;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cloud = (p) => !!(p && p.id && p.where !== 'local' && p.kind !== 'gloopy' && p.agent !== 'gloopy' && !p.archived);
  const at = (what) => '/projects/' + encodeURIComponent(T.id) + '/term' + (what ? '/' + what : '');
  const keep = (v) => { try { if (v) sessionStorage.setItem('gf_cloud_term', v); else sessionStorage.removeItem('gf_cloud_term'); } catch (e) { /* no storage: closed after a reload */ } };
  const kept = () => { try { return sessionStorage.getItem('gf_cloud_term') || ''; } catch (e) { return ''; } };
  const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const $ = (id) => document.getElementById(id);
  const theme = () => (document.documentElement.dataset.theme === 'dark' ? { background: '#262626', foreground: '#f0f0f0', cursor: '#f0f0f0', selectionBackground: '#4b4b4b' } : { background: '#ffffff', foreground: '#1e1e1e', cursor: '#1e1e1e', selectionBackground: '#d4d4d4' });
  new MutationObserver(() => { for (const x of T.tabs) if (x.xt) x.xt.options.theme = theme(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const button = (p) => { if (!cloud(p) || !H) return ''; const on = T.open && T.id === p.id; return '<button type="button" class="cd-hbtn cd-term-btn ct-btn' + (on ? ' is-sel' : '') + '" id="ctBtn" data-ct="toggle" aria-label="Terminal" data-tip="Terminal (Ctrl+`)" aria-pressed="' + on + '">' + H.icon + '</button>'; };
  const menuItem = (p) => (!cloud(p) || !H ? '' : '<button type="button" role="menuitem" class="ct-item" data-ct="toggle">' + (window.gfIcon ? window.gfIcon('term', 16) : '') + 'Terminal</button>');
  const cur = () => T.tabs.find((x) => x.id === T.cur) || null;

  let lib = null;
  const loadXterm = () => lib || (lib = new Promise((ok, no) => {
    if (window.Terminal && window.FitAddon && window.SearchAddon) return ok();
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/vendor/xterm.css'; document.head.append(css);
    const next = (l) => { if (!l.length) return ok(); const s = document.createElement('script'); s.src = l[0]; s.onload = () => next(l.slice(1)); s.onerror = no; document.head.append(s); };
    next(['/vendor/xterm.js', '/vendor/xterm-addon-fit.js', '/vendor/xterm-addon-web-links.js', '/vendor/xterm-addon-search.js']);
  }).catch((e) => { lib = null; throw e; }));

  // ── The pane ──
  function pane() {
    let el = $('ctPane'); if (el) return el;
    el = document.createElement('div'); el.id = 'ctPane'; el.className = 'cd-tp is-float ct-pane'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Terminal');
    el.innerHTML = '<div class="cd-tp-edge" id="ctEdge" aria-hidden="true"></div><div class="cd-tp-head"><span class="cd-tp-ic" aria-hidden="true">&gt;_</span><span class="cd-tp-tabs" id="ctTabs" role="tablist"></span><button type="button" class="cd-tp-ib" data-ct="new" aria-label="New terminal" data-tip="New terminal">+</button><span class="cd-tp-sp"></span><button type="button" class="cd-tp-ib ct-big" data-ct="big" aria-label="Wider" data-tip="Wider">⤢</button><button type="button" class="cd-tp-ib" data-ct="shut" aria-label="Close the terminal pane" data-tip="Close">×</button></div>' +
      '<div class="cd-tp-body" id="ctBody"></div><div class="ct-say" id="ctSay" role="status" hidden></div>' +
      '<div class="ct-keys" role="toolbar" aria-label="Keys">' + [['esc', 'Esc', 'Escape'], ['tab', 'Tab', 'Tab'], ['ctrl', 'Ctrl', 'Control'], ['left', '←', 'Left'], ['up', '↑', 'Up'], ['down', '↓', 'Down'], ['right', '→', 'Right'], ['paste', 'Paste', 'Paste']].map(([k, l, a]) => '<button type="button" data-ctk="' + k + '" aria-label="' + a + '"' + (k === 'ctrl' ? ' aria-pressed="false"' : '') + '>' + l + '</button>').join('') + '</div>';
    document.body.append(el);
    // (The keys never take the keyboard away from the terminal: it would close on a phone.)
    el.querySelector('.ct-keys').addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
    el.querySelector('.ct-keys').addEventListener('click', (e) => { const b = e.target.closest('[data-ctk]'); if (b) press(b.dataset.ctk); });
    $('ctEdge').addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return; e.preventDefault();
      const mv = (m) => { T.w = Math.round(Math.max(300, Math.min(innerWidth - 380, innerWidth - 10 - m.clientX))); T.big = false; place(); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    return el;
  }
  const place = () => {
    const app = $('gfApp'), el = $('ctPane'); if (app) app.classList.toggle('has-ct', T.open); if (!el) return;
    document.documentElement.style.setProperty('--ct-w', T.w ? T.w + 'px' : T.big ? '58vw' : 'min(max(340px, 34vw), 560px)');
    // (A phone's keyboard covers the page's bottom: the pane ends above it.)
    const v = window.visualViewport; el.style.setProperty('--ct-kb', v && innerWidth <= 640 ? Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)) + 'px' : '0px');
    requestAnimationFrame(fit);
  };
  let fitting = 0;
  function fit() {
    const x = cur(); if (!T.open || !x || !x.xt || !x.el.offsetParent) return;
    try { x.fit.fit(); } catch (e) { return; }
    clearTimeout(fitting); fitting = setTimeout(() => { if (x.end || !x.live) return; const s = x.xt.cols + 'x' + x.xt.rows; if (s === x.size) return; x.size = s; H.call(at('resize'), { method: 'POST', body: JSON.stringify({ id: x.id, cols: x.xt.cols, rows: x.xt.rows }) }).catch(() => {}); }, 150);
  }
  addEventListener('resize', () => { if (T.open) place(); });
  if (window.visualViewport) { visualViewport.addEventListener('resize', () => { if (T.open) place(); }); visualViewport.addEventListener('scroll', () => { if (T.open) place(); }); }

  function paint() {
    const el = $('ctPane'); if (!el) return;
    const l = T.tabs;
    $('ctTabs').innerHTML = l.map((x) => '<span class="cd-tp-tab' + (x.id === T.cur ? ' on' : '') + '" role="tab" aria-selected="' + (x.id === T.cur) + '"><button type="button" data-ct="tab" data-id="' + x.id + '">' + (l.length > 1 ? 'Terminal ' + x.n : 'Terminal') + '</button><button type="button" class="cd-tp-tx" data-ct="close" data-id="' + x.id + '" aria-label="Close Terminal ' + x.n + '">×</button></span>').join('');
    const bar = $('ctTabs'), on = bar.querySelector('.on'); if (on) { const s = on.offsetLeft - bar.offsetLeft; if (s < bar.scrollLeft) bar.scrollLeft = s; else if (s + on.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = s + on.offsetWidth - bar.clientWidth; }
    for (const x of l) if (x.el) x.el.hidden = x.id !== T.cur;
    const say = $('ctSay'), html = T.bad ? '<span role="alert">' + esc(T.bad) + '</span> <button type="button" data-ct="again">Try again</button>' : T.asleep ? 'Your cloud computer is asleep. <button type="button" data-ct="wake">Wake it</button>' : T.say ? '<span class="cd-spin" aria-hidden="true"></span> ' + esc(T.say) : '';
    say.hidden = !html; if (say._html !== html) { say._html = html; say.innerHTML = html; }
    say.classList.toggle('is-only', !cur());
    const k = el.querySelector('[data-ctk="ctrl"]'); k.setAttribute('aria-pressed', String(T.ctrl)); k.classList.toggle('on', T.ctrl);
  }

  // ── A tab ──
  function tabOf(id, n) {
    const x = { id, n, at: 0, out: '', seq: 0, busy: false, live: false, end: null, size: '' };
    const el = document.createElement('div'); el.className = 'cd-tp-x'; el.dataset.term = id; $('ctBody').append(el); x.el = el;
    const xt = new window.Terminal({ allowProposedApi: true, cursorBlink: true, scrollback: 5000, fontSize: TOUCH() ? 13 : 12.5, fontFamily: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace', theme: theme() });
    x.xt = xt; x.fit = new window.FitAddon.FitAddon(); xt.loadAddon(x.fit); xt.open(el);
    try { xt.loadAddon(new window.WebLinksAddon.WebLinksAddon((e, url) => { if (e.metaKey || e.ctrlKey || TOUCH()) window.open(url, '_blank', 'noopener'); })); } catch (e) { /* no links */ }
    try { x.find = new window.SearchAddon.SearchAddon(); xt.loadAddon(x.find); } catch (e) { /* no find */ }
    xt.attachCustomKeyEventHandler((ev) => {
      if (isToggle(ev) || isShut(ev)) return false;
      return ev.type !== 'keydown' || !keyDo(ev, x);
    });
    el.addEventListener('contextmenu', (e) => { if (TOUCH()) return; e.preventDefault(); menu(x, e.clientX, e.clientY); });
    xt.onData((d) => {
      if (T.ctrl && d.length === 1) { const c = d.toUpperCase().charCodeAt(0); if (c >= 64 && c < 96) d = String.fromCharCode(c - 64); else if (d === ' ') d = '\0'; T.ctrl = false; paint(); }
      type(x, d);
    });
    T.tabs.push(x); T.tabs.sort((a, b) => a.n - b.n);
    return x;
  }
  function drop(x) { if (x.xt) x.xt.dispose(); x.el.remove(); T.tabs = T.tabs.filter((y) => y !== x); if (T.cur === x.id) T.cur = T.tabs.length ? T.tabs[T.tabs.length - 1].id : ''; }
  // (Which start of the computer's service this page's terminals are from: one missing from the same start was closed somewhere else.)
  const goneSaid = (run) => (run && T.svc ? (run === T.svc ? 'This terminal was closed from another window or device.' : 'This terminal closed: your cloud computer started again.') : 'This terminal closed: from another window or device, or as your cloud computer started again.');
  function ended(x, end) {
    if (x.end) return; x.end = end || { code: 0 }; x.live = false;
    x.xt.write('\r\n[' + (end.why === 'idle' ? 'This terminal was closed: nobody used it for a while.' : end.why === 'gone' ? goneSaid(end.run) : 'The shell ended.') + ' Close this tab, or open a new one with +.]\r\n');
  }

  // ── What is typed ──
  function type(x, d) { if (x.end || !d) return; x.out += d; if (!x.busy) send(x); }
  async function send(x) {
    x.busy = true;
    while (x.out && !x.end && T.tabs.includes(x)) {
      if (!x.live) { await nap(60); continue; } // (typed before the shell was there)
      let n = Math.min(x.out.length, 16000); const c = x.out.charCodeAt(n - 1); if (n < x.out.length && c >= 0xd800 && c < 0xdc00) n--;
      const part = x.out.slice(0, n), seq = ++x.seq; let ok = false;
      x.out = x.out.slice(n);
      for (let i = 0; i < 6 && !ok && !x.end; i++) {
        const r = await H.call(at('input'), { method: 'POST', body: JSON.stringify({ id: x.id, from: me, seq, data: part }) }).catch(() => ({ status: 0 }));
        if (r.status === 200) { ok = true; if (r.data && r.data.asleep) { T.asleep = true; x.out = ''; paint(); } else if (r.data && r.data.gone) ended(x, { why: 'gone', run: r.data.run }); } else if (r.status >= 400 && r.status < 500 && r.status !== 429) break; else await nap(400 * 2 ** i);
      }
      if (!ok && !x.end) { x.out = ''; x.xt.write('\r\n[What you typed did not reach your cloud computer. Check your connection and type it again.]\r\n'); }
    }
    x.busy = false;
  }
  const ARROW = { up: 'A', down: 'B', right: 'C', left: 'D' };
  function press(k) {
    const x = cur(); if (!x) return;
    if (k === 'ctrl') { T.ctrl = !T.ctrl; paint(); } else if (k === 'paste') act(x, 'paste');
    else { const c = T.ctrl; T.ctrl = false; if (c) paint(); type(x, k === 'esc' ? '\x1b' : k === 'tab' ? '\t' : c ? '\x1b[1;5' + ARROW[k] : (x.xt.modes.applicationCursorKeysMode ? '\x1bO' : '\x1b[') + ARROW[k]); }
    x.xt.focus();
  }

  // ── What is printed ──
  async function listen() {
    const run = ++T.run; if (T.stream) T.stream.abort();
    let bad = 0;
    while (T.open && run === T.run && !document.hidden) {
      const ctrl = T.stream = new AbortController(), id = T.id;
      const r = await H.call(at('stream') + '?at=' + T.tabs.filter((x) => x.live || x.end).map((x) => x.id + '.' + x.at).join(','), { signal: ctrl.signal, stream: true }).catch(() => ({ status: 0 }));
      if (run !== T.run || T.id !== id) { ctrl.abort(); return; }
      let again = false; const res = r.stream || r.res, live = res && res.body && /event-stream/.test(res.headers.get('content-type') || '');
      if (live) again = await read(res, () => run === T.run);
      else if (r.status === 200 && ((r.data && r.data.asleep) || (res && (await res.json().catch(() => ({}))).asleep))) { T.asleep = true; T.say = ''; paint(); return; }
      if (run !== T.run) return;
      if (again) { bad = 0; if (T.say) { T.say = ''; paint(); } continue; }
      if (r.status === 404 || r.status === 401) return;
      if (++bad >= 3) { T.say = 'Connecting again…'; paint(); }
      await nap(Math.min(8000, 400 * 2 ** bad));
    }
  }
  /** One stream, read to its end. True when it ended as it should. */
  async function read(res, mine) {
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', got = false;
    try {
      for (;;) {
        const { value, done } = await rd.read(); if (done || !mine()) { if (!done) rd.cancel().catch(() => {}); return got; }
        buf += dec.decode(value, { stream: true });
        for (let i = buf.indexOf('\n\n'); i >= 0; i = buf.indexOf('\n\n')) { const l = buf.slice(0, i); buf = buf.slice(i + 2); if (!l.startsWith('data: ')) continue; let e; try { e = JSON.parse(l.slice(6)); } catch (x) { continue; } got = true; take(e); }
      }
    } catch (e) { return got && mine(); }
  }
  function take(e) {
    if (T.say === 'Connecting again…') { T.say = ''; paint(); }
    if (Array.isArray(e.list)) {
      const ids = new Set(e.list.map((r) => r.id)); let drew = false;
      for (const r of e.list) { let x = T.tabs.find((y) => y.id === r.id); if (!x && gone.has(r.id)) continue; if (!x) { x = tabOf(r.id, r.n); drew = true; } x.n = r.n; x.running = r.busy; if (!r.end && !x.end) x.live = true; if (r.end) x.ending = r.end; }
      for (const x of T.tabs) if (x.live && !ids.has(x.id)) ended(x, { why: 'gone', run: e.run });
      if (e.run) T.svc = e.run;
      if (!T.cur && T.tabs.length) { T.cur = T.tabs[T.tabs.length - 1].id; drew = true; }
      paint(); if (drew) fit();
      // (The last of what it printed comes just after.)
      setTimeout(() => { for (const x of T.tabs) if (x.ending && !x.end) ended(x, x.ending); }, 60);
    }
    if (e.id) { const x = T.tabs.find((y) => y.id === e.id); if (!x) return; if (e.fresh) x.xt.reset(); x.at = e.at; if (e.data) x.xt.write(e.data); }
  }

  // ── Opened, closed ──
  /** Closed here: its tab doesn't come back while the computer still names it (it did, 2026-12-25). One it couldn't be told of does. */
  const gone = new Set();
  async function close(x) {
    const where = at('close'); gone.add(x.id); let ok = false;
    for (let i = 0; i < 5 && !ok; i++) { if (i) await nap(500 * 2 ** i); const r = await H.call(where, { method: 'POST', body: JSON.stringify({ id: x.id }) }).catch(() => ({ status: 0 })); ok = r.status === 200 || (r.status >= 400 && r.status < 500 && r.status !== 429); }
    if (!ok) gone.delete(x.id);
  }
  async function add(id) {
    const chat = T.id; T.bad = ''; T.asleep = false; T.say = 'Opening a terminal…'; paint();
    try { await loadXterm(); } catch (e) { T.say = ''; T.bad = 'The terminal’s screen didn’t load.'; return paint(); }
    if (!T.open || T.id !== chat) return;
    const slow = setTimeout(() => { if (T.say) { T.say = 'Waking your cloud computer…'; paint(); } }, 1800);
    const had = cur(), body = { id: id || 'term-' + Math.random().toString(36).slice(2, 12), cols: had ? had.xt.cols : 80, rows: had ? had.xt.rows : 24 };
    const r = await H.call(at('open'), { method: 'POST', body: JSON.stringify(body) }).catch(() => ({ status: 0, data: null }));
    clearTimeout(slow);
    if (T.id !== chat) return;
    T.say = '';
    if (r.status !== 200 || !r.data || !r.data.ok) { T.bad = (r.data && r.data.error) || 'Your cloud computer could not be reached. Check your connection.'; return paint(); }
    if (!T.open) return;
    let x = T.tabs.find((y) => y.id === body.id); if (!x) x = tabOf(body.id, r.data.n || 1);
    x.live = true; T.cur = x.id; paint(); fit(); x.xt.focus(); listen();
  }
  /** `quiet`: opened by the page itself after a reload; a sleeping computer is left asleep. */
  async function openPane(quiet) {
    window.gfCloudPane.only('term');
    if (T.id !== P.id) clear(); T.id = P.id; T.open = true; T.bad = ''; T.asleep = false; keep(P.id);
    pane().hidden = false; place(); paint(); told();
    const live = T.tabs.filter((x) => !x.end); if (live.length) { listen(); const c = cur(); if (c) c.xt.focus(); return; }
    T.say = 'Opening a terminal…'; paint();
    const chat = T.id, r = await H.call(at('')).catch(() => ({ status: 0, data: null })), l = ((r.data && r.data.terms) || []).filter((x) => !gone.has(x.id));
    if (!T.open || T.id !== chat) return;
    if (r.status === 200 && l.some((x) => !x.end)) {
      try { await loadXterm(); } catch (e) { T.say = ''; T.bad = 'The terminal’s screen didn’t load.'; return paint(); }
      if (!T.open || T.id !== chat) return;
      for (const x of l) if (!x.end && !T.tabs.some((y) => y.id === x.id)) tabOf(x.id, x.n).live = true;
      T.cur = T.tabs[T.tabs.length - 1].id; T.say = ''; paint(); fit(); if (!TOUCH()) cur().xt.focus(); return listen();
    }
    if (quiet && r.data && r.data.asleep) { T.say = ''; T.asleep = true; return paint(); }
    return add();
  }
  function clear() { T.run++; if (T.stream) T.stream.abort(); for (const x of [...T.tabs]) drop(x); T.cur = ''; T.say = T.bad = ''; T.asleep = false; }
  function shut(forget) {
    if (!T.open) return; T.open = false; T.run++; if (T.stream) T.stream.abort(); if (forget !== false) keep('');
    const el = $('ctPane'); if (el) el.hidden = true; shutFind(); place(); told();
  }
  const told = () => { const b = $('ctBtn'); if (b) { b.classList.toggle('is-sel', T.open); b.setAttribute('aria-pressed', String(T.open)); } window.dispatchEvent(new CustomEvent('gf:cloud-term')); };
  function toggle() { if (T.open && T.id === P.id) { shut(); const b = $('ctBtn'); if (b) b.focus(); } else openPane(false); }
  window.gfCloudPane.add('term', shut);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { T.run++; if (T.stream) T.stream.abort(); } else if (T.open && !T.asleep && T.tabs.length) listen(); });

  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ct]'); if (!b || !H || !P) return;
    const a = b.dataset.ct, x = T.tabs.find((y) => y.id === b.dataset.id);
    if (a === 'toggle') toggle(); else if (a === 'shut') shut(); else if (a === 'new') { if (!T.say) add(); }
    else if (a === 'again') add(); else if (a === 'wake') { const c = cur(); if (c && !c.end) c.live = false; add(c && !c.end ? c.id : ''); }
    else if (a === 'big') { T.big = !T.big; T.w = 0; place(); }
    else if (a === 'tab' && x) { T.cur = x.id; paint(); fit(); x.xt.focus(); }
    else if (a === 'close' && x) { close(x); x.end = x.end || { code: 0 }; drop(x); T.bad = ''; if (!T.tabs.length) shut(); else { paint(); fit(); } }
  });

  // ── Copy, paste, clear, select all, find: the local terminal's own keys and menu (coder.js deskTermKey) ──
  const isToggle = (e) => e.ctrlKey && !e.metaKey && !e.altKey && (e.key === '`' || e.code === 'Backquote');
  const isShut = (e) => (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === '\\' || (e.code === 'Backslash' && !/^[!-~]$/.test(e.key || '')));
  async function act(x, what) {
    const xt = x.xt;
    if (what === 'copy') { const t = xt.getSelection(); if (t) { try { await navigator.clipboard.writeText(t); } catch (e) { /* refused */ } } }
    else if (what === 'paste') { let t = ''; try { t = await navigator.clipboard.readText(); } catch (e) { T.bad = ''; } if (t) xt.paste(t); }
    else if (what === 'all') xt.selectAll(); else if (what === 'clear') xt.clear(); else if (what === 'find') return find(x);
    xt.focus();
  }
  function keyDo(ev, x) {
    const k = (ev.key || '').toLowerCase(), mod = MAC ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && ev.shiftKey && !ev.metaKey; if (ev.altKey) return false;
    const a = mod ? { c: 'copy', v: 'paste', k: 'clear', a: 'all', f: 'find' }[k] : '';
    if (a === 'copy' && !x.xt.hasSelection()) return MAC;
    if (a) { ev.preventDefault(); act(x, a); return true; }
    if (!MAC && ev.ctrlKey && !ev.shiftKey && !ev.metaKey) { if (k === 'c' && x.xt.hasSelection()) { ev.preventDefault(); act(x, 'copy'); x.xt.clearSelection(); return true; } if (k === 'v') { ev.preventDefault(); act(x, 'paste'); return true; } }
    return false;
  }
  function menu(x, cx, cy) {
    document.querySelectorAll('.cd-tp-ctx').forEach((m) => m.remove());
    const m = document.createElement('div'), key = (l) => (MAC ? '⌘' : 'Ctrl+Shift+') + l; m.className = 'cd-tp-ctx gf-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = [['copy', 'Copy', key('C'), !x.xt.hasSelection()], ['paste', 'Paste', key('V')], ['all', 'Select all', key('A')], ['find', 'Find', key('F')], ['clear', 'Clear', key('K')]].map(([a, l, k, off]) => '<button type="button" role="menuitem" data-a="' + a + '"' + (off ? ' disabled' : '') + '><span>' + l + '</span><kbd>' + k + '</kbd></button>').join('');
    document.body.append(m); const r = m.getBoundingClientRect(); m.style.left = Math.min(cx, innerWidth - r.width - 8) + 'px'; m.style.top = Math.min(cy, innerHeight - r.height - 8) + 'px';
    const end = () => { m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', out, true); }, away = (e) => { if (!m.contains(e.target)) end(); }, out = (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(); x.xt.focus(); } };
    addEventListener('pointerdown', away, true); addEventListener('keydown', out, true);
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) { end(); act(x, b.dataset.a); } });
  }
  const shutFind = () => { const b = document.querySelector('#ctBody .cd-tp-find'); if (b) b.remove(); };
  function find(x) {
    if (!x.find) return; shutFind();
    const bar = document.createElement('div'); bar.className = 'cd-tp-find';
    bar.innerHTML = '<input type="text" placeholder="Find" aria-label="Find in the terminal" autocomplete="off" spellcheck="false"><span></span><button type="button" data-f="prev" aria-label="Previous match">↑</button><button type="button" data-f="next" aria-label="Next match">↓</button><button type="button" data-f="x" aria-label="Close find">✕</button>';
    $('ctBody').append(bar);
    const inp = bar.querySelector('input'), n = bar.querySelector('span'), opts = { decorations: { matchOverviewRuler: '#e0b14a', activeMatchColorOverviewRuler: '#c47a12', matchBackground: '#f6e3a8', activeMatchBackground: '#f0b44a' } };
    const go = (back, typing) => { const c = cur(); if (!c || !c.find) return; const q = inp.value; if (!q) { c.find.clearDecorations(); n.textContent = ''; return; } if (!(back ? c.find.findPrevious(q, opts) : c.find.findNext(q, { ...opts, incremental: !!typing }))) n.textContent = 'No results'; };
    const end = () => { const c = cur(); if (c && c.find) c.find.clearDecorations(); bar.remove(); if (c) c.xt.focus(); };
    if (!x.hooked) { x.hooked = true; x.find.onDidChangeResults((r) => { const s = document.querySelector('#ctBody .cd-tp-find span'); if (s) s.textContent = r.resultCount ? r.resultIndex + 1 + ' of ' + r.resultCount : 'No results'; }); }
    inp.oninput = () => go(false, true); inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); } };
    bar.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { if (b.dataset.f === 'x') end(); else go(b.dataset.f === 'prev'); } });
    const s = x.xt.getSelection(); if (s && !/\n/.test(s)) inp.value = s; inp.focus(); inp.select(); if (inp.value) go(false);
  }

  document.addEventListener('keydown', (e) => { if (!e.defaultPrevented) window.gfCloudTerm.key(e); });
  window.gfCloudTerm = {
    use(h) { H = h; }, button, menuItem, on: (p) => T.open && !!p && T.id === p.id,
    after(p) {
      P = cloud(p) ? p : null;
      if (T.id && (!P || T.id !== P.id)) { shut(!!P); clear(); T.id = ''; }
      else if (T.open) { const a = $('gfApp'); if (a && !a.classList.contains('has-ct')) place(); }
      // (After a reload: the pane that was open is there again.)
      if (P && !T.open && kept() === P.id) openPane(true);
    },
    key(e) {
      if (!P || !H) return false;
      if (isToggle(e)) { e.preventDefault(); toggle(); return true; }
      if (T.open && isShut(e) && document.activeElement && document.activeElement.closest && document.activeElement.closest('#ctPane')) { e.preventDefault(); shut(); return true; }
      return false;
    },
  };
})();
