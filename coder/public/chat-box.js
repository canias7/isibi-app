// CODER'S CHAT BOX ON PHONES (2026-12-30; chat-box.css): one line while nobody writes in it, as a Mate's; tapped, or with something in it, two
// rows, with the button that opens "Chat settings": the model, the effort, the repository, its branch, the mode and the context, in one sheet
// from the bottom. What the rows show and do is coder.js's own (`boxNow`, `boxDo`); this file only draws it.
//   window.gfChatBox.use(now, act)     coder.js: `now()` what there is to show, `act` what can be done
//   .wide(more)                        is the box open? (`more`: it holds words or files)
//   .button(dot, off)                  the button in the box; a dot when something behind it needs a look
//   .open(view)                        the sheet: '' the list, or 'model', 'effort', 'repo', 'branch', 'mode', 'env', 'context'
//   .drawn()                           coder.js drew the page again: so does the open sheet
(function () {
  'use strict';
  const D = document, PH = () => window.gfPhoneUI, on = () => !!(PH() && PH().on()), $ = (s, q) => (q || D).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (d, c) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (c ? ' class="' + c + '"' : '') + '>' + d + '</svg>';
  /** THE BUTTON'S LOOK, here and nowhere else: its icon, and a word beside it when there is one. */
  const OPENER = { icon: svg('<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/>'), word: '' };
  const GH = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
  const IC = { gh: GH, branch: svg('<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 4-6 3-12 7"/>'), next: svg('<path d="M9 5l7 7-7 7"/>', 'cs-next'), ck: svg('<path d="M5 12.5l4.5 4.500L19 7"/>', 'cs-ck'), x: svg('<path d="M6 6l12 12M18 6L6 18"/>'), back: svg('<path d="M15 5l-7 7 7 7"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'), pen: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.500l4 4"/>') };
  /** What a model is for, under its name. */
  const FOR = { 'grok-4.7': 'For building, fixing and explaining code' };
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  let now = null, act = null;

  // ── THE BOX ── open while you write in it, while it holds something and while its sheet is up. It never closes under a finger: what is under
  // it would move, and the tap would miss.
  let sheet = null, down = false, soon = 0;
  const FORM = '#gfApp :is(#cdForm, #cdNlForm)', form = () => $(FORM), stay = () => { const f = form(); return !!f && f.classList.contains('is-wide') && (down || !!soon); };
  const wide = (more) => { const f = form(); return !!more || !!sheet || (!!f && f.contains(D.activeElement)) || stay(); };
  const holds = (f) => { const t = $('textarea', f); return !!(t && t.value.trim()) || !!$('.cd-boxatt', f); };
  function sync() {
    const f = form(); if (!f || !on()) return; const w = wide(holds(f)); if (f.classList.contains('is-wide') === w) return;
    const t = $('textarea', f), at = () => { const a = f.getBoundingClientRect(), b = t.getBoundingClientRect(); return [a.height, b.left, a.bottom - b.top]; }, a = at();
    f.classList.toggle('is-wide', w); const b = at();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !f.animate || !a[0]) return;
    const how = { duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)' };
    f.animate([{ height: a[0] + 'px', overflow: 'hidden' }, { height: b[0] + 'px', overflow: 'hidden' }], how); // (its buttons stand on its lower edge, which stays)
    t.animate([{ transform: 'translate(' + (a[1] - b[1]) + 'px,' + (b[2] - a[2]) + 'px)' }, { transform: 'none' }], how);
  }
  const later = () => { clearTimeout(soon); soon = setTimeout(() => { soon = 0; if (!down) sync(); }, 90); };
  D.addEventListener('focusin', (e) => { if (e.target.closest && e.target.closest(FORM)) sync(); });
  D.addEventListener('focusout', (e) => { if (e.target.closest && e.target.closest(FORM)) later(); });
  D.addEventListener('input', (e) => { if (e.target.closest && e.target.closest(FORM)) sync(); });
  D.addEventListener('pointerdown', () => { down = true; }, true);
  for (const n of ['pointerup', 'pointercancel']) D.addEventListener(n, () => { down = false; const f = form(); if (f && f.classList.contains('is-wide')) later(); }, true);
  // (A press on the box's buttons leaves the keyboard as it is; one on the box itself is one on its words.)
  D.addEventListener('mousedown', (e) => {
    if (!on() || !e.target.closest) return; const f = e.target.closest(FORM); if (!f || e.target.closest('textarea, input, a, .cd-boxatt')) return; e.preventDefault();
    if (e.target === f) { const t = $('textarea', f); if (t && !t.disabled) t.focus({ preventScroll: true }); }
  });
  const button = (dot, off) => '<button type="button" class="cb-open' + (OPENER.word ? ' has-word' : '') + '" data-cb-open aria-haspopup="dialog" aria-label="Chat settings' + (dot ? ': ' + esc(dot) : '') + '"' + (off ? ' disabled' : '') + '>' + OPENER.icon + (OPENER.word ? '<span>' + OPENER.word + '</span>' : '') + (dot ? '<i class="cb-dot"></i>' : '') + '</button>';
  D.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-cb-open]')) { e.preventDefault(); open(''); } });

  // ── THE SHEET ── one list; each row opens its choices in the same sheet, and the choice leads back to the list.
  let view = '', q = '', of = '', was = '', parts = false;
  const NAMES = { '': 'Chat settings', model: 'Model', effort: 'Effort', repo: 'Repo', add: 'Add another repo', from: 'Branch', branch: 'Branch', mode: 'Mode', env: 'Environment', context: 'How full it is' };
  const UP = { add: 'repo', from: 'add' };
  const group = (h) => (h ? '<div class="cs-g">' + h + '</div>' : ''), say = (t, bad) => '<p class="cs-say"' + (bad ? ' role="alert"' : '') + '>' + esc(t) + '</p>';
  const row = (to, name, value, o = {}) => { const v = '<span class="cs-n">' + name + (o.note ? '<small' + (o.bad ? ' class="is-bad"' : '') + '>' + esc(o.note) + '</small>' : '') + '</span><span class="cs-v' + (o.warn ? ' is-warn' : '') + '">' + (o.icon || '') + '<span>' + esc(value) + '</span></span>'; return o.still ? '<div class="cs-o">' + v + '</div>' : '<button type="button" class="cs-o" data-to="' + to + '">' + v + IC.next + '</button>'; };
  const pick = (kind, id, name, note, is, icon) => '<button type="button" class="cs-o cs-pick" role="radio" aria-checked="' + !!is + '" data-' + kind + '="' + esc(id) + '">' + (icon ? '<i class="cs-ic">' + icon + '</i>' : '') + '<span class="cs-n">' + esc(name) + (note ? '<small>' + esc(note) + '</small>' : '') + '</span>' + (is ? IC.ck : '') + '</button>';
  const radios = (h, label) => '<div class="cs-g" role="radiogroup" aria-label="' + label + '">' + h + '</div>';
  const search = (label) => '<input type="search" class="cs-q" data-q placeholder="' + label + '" aria-label="' + label + '" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200" value="' + esc(q) + '">';
  function branches(b, def, cur, kind) {
    if (!b) return say('Loading branches…'); if (b.error) return say(b.error, true); if (!b.length) return say('It has no commits yet.');
    const x = q.trim().toLowerCase(), all = b.filter((n) => !x || n.toLowerCase().includes(x)), l = all.slice(0, 200);
    return (b.length > 8 ? search('Search branches') : '') + (l.length ? radios(l.map((n) => pick(kind, n, n, n === def ? 'Default' : '', n === cur, IC.branch)).join(''), 'Branch') : say('No branch matches.')) + (all.length > l.length ? say(l.length + ' of ' + all.length.toLocaleString('en-US') + ' branches shown. Search for the rest.') : '');
  }
  const VIEWS = {
    '': (s) => group(row('model', 'Model', s.modelName) + row('effort', 'Effort', s.effortName) +
      (s.repo ? row('repo', 'Repo', s.repo + (s.more ? ' +' + s.more : ''), { icon: GH, still: !s.canRepo, note: s.repoErr, bad: true }) : row('repo', 'Repo', s.fresh ? 'None' : 'Started from scratch', { still: !s.fresh })) +
      (s.repo ? row('branch', 'Branch', s.branch || 'Default branch', { icon: IC.branch, still: !s.fresh }) : '') +
      row('mode', 'Mode', s.modeName) + (s.env ? row('env', 'Environment', s.env.name) : '') + (s.context ? row('context', 'How full it is', s.context.used + '%', { warn: s.context.used >= 80 }) : '')),
    model: (s) => radios(s.models.map((m) => pick('model', m.id, m.name, FOR[m.id] || '', m.id === s.model)).join(''), 'Model'),
    effort: (s) => radios(s.efforts.map((e) => pick('effort', e.id, e.name, cap(e.note || ''), e.id === s.effort)).join(''), 'Effort'),
    mode: (s) => radios(s.modes.map((m) => pick('mode', m.id, m.name, m.note, m.id === s.mode)).join(''), 'Mode'),
    env: (s) => { const e = s.env; return !e ? '' : e.list ? '<div class="cs-g" role="radiogroup" aria-label="Environment">' + e.list.map((x) => '<div class="cs-two">' + pick('env', x.id, x.name, '', x.id === e.cur) + '<button type="button" class="cs-side" data-envedit="' + esc(x.id) + '" aria-label="Edit ' + esc(x.name) + '">' + IC.pen + '</button></div>').join('') + '</div>' + group('<button type="button" class="cs-o" data-envedit=""><i class="cs-ic">' + IC.plus + '</i><span class="cs-n">New environment</span></button>') : e.failed ? say('Your environments could not be loaded.', true) : say('Loading…'); },
    repo: (s) => (s.fresh ? list(s, 'repo') :
      '<h3 class="cs-h">In this chat</h3>' + group(s.repos.map((r) => '<div class="cs-o"><i class="cs-ic">' + GH + '</i><span class="cs-n">' + esc(r.repo) + '<small>' + esc(r.branch + (r.base && r.base !== r.branch ? ', from ' + r.base : '') + (r.ro ? ' · read-only' : '')) + '</small></span>' + (r.out ? '<button type="button" class="cs-side" data-out="' + esc(r.repo) + '" aria-label="Remove ' + esc(r.repo) + ' from this chat"' + (s.busy || s.adding ? ' disabled' : '') + '>' + IC.x + '</button>' : '') + '</div>').join('')) +
      (s.repoErr ? say(s.repoErr, true) : '') + (s.canAdd ? group('<button type="button" class="cs-o" data-to="add"' + (s.busy ? ' disabled' : '') + '><i class="cs-ic">' + IC.plus + '</i><span class="cs-n">Add another repo' + (s.busy ? '<small>Once Coder is done with this message</small>' : '') + '</span>' + IC.next + '</button>') : '')),
    add: (s) => list(s, 'in'),
    from: (s) => '<h3 class="cs-h">Start ' + esc(of) + ' from</h3>' + branches(s.from && s.from.branches, s.from && s.from.def, '', 'from') + (s.adding ? say('Adding…') : ''),
    branch: (s) => '<h3 class="cs-h">Start ' + esc(s.repo) + ' from</h3>' + branches(s.branches, s.def, s.branch, 'branch'),
    context: (s) => { const c = s.context; if (!c) return '';
      return '<div class="cs-g cs-ctx"><b>' + c.used + '% used</b><small>' + esc(c.foot) + '</small>' + c.bar + '</div>' + (c.can ? group('<button type="button" class="cs-o" data-compact><span class="cs-n">Make room now</span></button>') : '') +
        (c.list ? '<div class="cs-g cs-bd"><button type="button" class="cs-o" data-parts aria-expanded="' + parts + '"><span class="cs-n">What fills it<small>' + esc(c.tokens) + '</small></span>' + IC.next + '</button>' + (parts ? c.list : '') + '</div>' : ''); },
  };
  /** The repositories to choose from. `kind`: 'repo' the one a new chat works on, 'in' one more for this chat. */
  function list(s, kind) {
    const r = act.repos(q), first = kind === 'repo'; if (r.off) return (first ? radios(pick('repo', '', 'Start from scratch', 'An empty folder, no GitHub needed', !s.repo), 'Repo') : '') + say('Connect GitHub on the Connectors page first.');
    const names = [...r.names.slice(0, 200), ...(r.typed ? [r.typed] : [])];
    const one = (n) => (first ? pick('repo', n, n, '', n === s.repo, GH) : '<div class="cs-two"><button type="button" class="cs-o" data-in="' + esc(n) + '"' + (s.adding ? ' disabled' : '') + '><i class="cs-ic">' + GH + '</i><span class="cs-n">' + esc(n) + (s.adding === n ? '<small>Adding…</small>' : '') + '</span></button><button type="button" class="cs-side" data-of="' + esc(n) + '" aria-label="Pick a branch of ' + esc(n) + '"' + (s.adding ? ' disabled' : '') + '>' + IC.branch + '</button></div>');
    return search('Search, or owner/name') + (first && !q.trim() ? radios(pick('repo', '', 'Start from scratch', 'An empty folder, no GitHub needed', !s.repo), 'Repo') : '') +
      (r.loading ? say('Loading your repositories…') : (r.err ? say(r.err, true) : '') + (names.length ? (first ? radios(names.map(one).join(''), 'Your repositories') : group(names.map(one).join(''))) : r.err ? '' : say(q.trim() ? 'No repository matches.' : 'No other repositories.')) + r.notes.map((t) => say(t)).join(''));
  }
  const head = () => '<span class="ph-grab" aria-hidden="true"></span><div class="cs-top"><button type="button" class="cs-back" aria-label="' + (view ? 'Back' : 'Close') + '">' + (view ? IC.back : IC.x) + '</button><h2>' + NAMES[view] + '</h2></div>';
  /** Drawn when something in it is different; what is typed, where the keyboard is and how far it is scrolled stay. */
  function paint(fresh) {
    if (!sheet) return; const s = now(); if (!s || (view === 'context' && !s.context) || (view === 'branch' && !s.repo)) return s ? go('') : shut();
    const h = head() + '<div class="cs-in' + (fresh ? ' is-' + fresh : '') + '">' + VIEWS[view](s) + '</div>', key = h.replace(/ is-(on|up)"/, '"'); if (!fresh && key === was) return; was = key;
    const b = sheet.box, a = D.activeElement, typed = a && b.contains(a) && a.matches('[data-q]') ? [a.selectionStart, a.selectionEnd] : null, at = !fresh && a && b.contains(a) && a !== b ? [...b.querySelectorAll('button')].indexOf(a) : -1, top = b.scrollTop;
    b.innerHTML = h; b.scrollTop = fresh ? 0 : top; b.setAttribute('aria-label', NAMES[view]);
    if (typed && !fresh) { const i = $('[data-q]', b); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(typed[0], typed[1]); } } else if (at >= 0) { const x = b.querySelectorAll('button')[at] || $('.cs-back', b); if (x) x.focus({ preventScroll: true }); }
  }
  function go(to) {
    const from = view, up = to === '' || UP[from] === to; if (from === 'add' && to !== 'from') act.addEnd(); view = to; q = ''; if (to === 'add' && from !== 'from') act.addBegin();
    paint(up ? 'up' : 'on'); const x = up ? $('[data-to="' + (UP[from] === to ? from : from in UP ? 'repo' : from) + '"]', sheet.box) : null; (x || $('.cs-back', sheet.box)).focus({ preventScroll: true });
  }
  const up = () => { if (!sheet || !view) return false; go(UP[view] || ''); return true; };
  const shut = () => { if (sheet) sheet.close(); };
  function open(to) {
    if (!on() || !now || !now()) return false; if (sheet) { go(to || ''); return true; }
    view = to || ''; q = ''; was = ''; parts = false;
    sheet = PH().panel('ph-sheet cs', NAMES[view], '', { back: up, closed: () => { if (view === 'add' || view === 'from') act.addEnd(); sheet = null; view = ''; later(); } });
    sheet.box.onclick = press; sheet.box.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { q = e.target.value; paint(); } });
    paint(); return true;
  }
  function press(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (b.matches('.cs-back')) return up() || shut();
    if (d.to !== undefined) return go(d.to);
    if (d.parts !== undefined) { parts = !parts; return paint(); } if (d.ctxPart) { act.part(d.ctxPart); return paint(); }
    if (d.compact !== undefined) { shut(); return act.compact(); } if (d.envedit !== undefined) { shut(); return act.envEdit(d.envedit); }
    if (d.out) return act.out(d.out); if (d.of) { of = d.of; act.from(of); return go('from'); }
    if (d.in) return act.put(d.in).then(added); if (d.from) return act.put(of, d.from).then(added);
    for (const k of ['model', 'effort', 'mode', 'repo', 'branch', 'env']) if (d[k] !== undefined) { act[k](d[k]); return go(''); }
  }
  /** One more repository is in, or it says why not: the chat's repositories again. */
  const added = () => { if (sheet && (view === 'add' || view === 'from')) go('repo'); };
  window.gfChatBox = { use: (a, b) => { now = a; act = b; }, wide, button, open, drawn: () => paint() };
})();
