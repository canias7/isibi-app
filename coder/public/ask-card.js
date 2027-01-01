// THE ASK CARD (2026-12-30; ask-card.css): one card for everything set to Ask, Coder's and the Mates', on the site and on phones. A grey bubble in
// the chat under the last words: what it is about in one short question, one grey line when it helps, and in the darker box exactly what will be run
// or sent. Under it Decline and Allow (this one time), and "Add a note instead", which opens a field in the card: its words go along with the no.
// Payments, sign-ins, codes, a Mate's keys and questions have cards of their own and never come here (a sign-in's and its like look the same: mateAskCard, gloopy-here.js). A plan, a possible key in what Coder would save,
// a password it would type and a copy of the folder it is done with are this card too, with buttons of their own (`own`, 2026-12-31).
//   window.gfAskCard.coder(e, X)      the words for one of Coder's asks (a `permission` event), or null when it has a card of its own
//   .mate(e, X)                   the same for a Mate's (an `approval` event); .here(e, X) for a Mate's on this computer
//   .is(e)                        whether one of Coder's asks is drawn as this card
//   .card(id, words, X, how)      the card. `how`: { live, sent, err, foot, by }; `by`, where its answer goes: 'perm' and 'approve' (coder.js), 'gca' (Coder's card in a Mate's chat), 'rcv' (Remote Control)
//   .wire(root, X)                after each draw (coder.js wire)
//   .back()                       closes the open note; true when there was one (a phone's way back)
//   .answered(text, step)             a message a card's button wrote, "Denied: …" → { ok, how, what, note }
// `X` is what coder.js lends it: { S, esc, see, hidden, draw, who, badge, gh, posts, caps, rel, home, when, answer, call, voice … }.
(function () {
  'use strict';
  const D = document, svg = (d, n) => '<svg viewBox="0 0 24 24" width="' + (n || 20) + '" height="' + (n || 20) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  /** THE ICONS, here and nowhere else: a command, and every other tool. (A connector has its own logo.) */
  const CMD = svg('<path d="m5 7 5.5 5L5 17M12.5 18H19.5"/>'), WEB = svg('<path d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 9h18M7 6h.01M10 6h.01"/>'), LOCK = svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), PLAN = svg('<rect x="5" y="3.5" width="14" height="17.5" rx="2"/><path d="M9 3.5h6v3H9z"/><path d="M9 11h6M9 15h4"/>'), MONEY = svg('<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 12h.01M17.5 12h.01"/>'), TOOL = svg('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>');
  const MIC = svg('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>', 18), STOP = svg('<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>', 18);
  const NOTE_MAX = 2000, TOUCH = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
  const flat = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim(), cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), strs = (l) => (Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []);
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t), base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '', plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const host = (u) => { try { return new URL(String(u)).host; } catch (e) { return String(u || ''); } };
  // (A reason that only says the row is set to Ask, or asks the card's own question again, is left out: the card is that. Every other one stays.)
  const PLAIN = /^(?:Your (?:Permissions|Tools|Connectors) page says to ask (?:first|before (?:Coder|Mate) uses .+)\.|(?:Coder|Mate) wants to (?:use|fetch content from|search the web for:?) .+|Do you want to (?:create|make this edit to) .+\?|Coder requested permissions to (?:use|read from|write to|edit) .+, but you haven[’']t granted it yet\.)$/;
  const reason = (t) => { const s = flat(t); return !s || PLAIN.test(s) ? '' : s; };
  const low = (t) => t.charAt(0).toLowerCase() + t.slice(1), EACH = (who) => 'Each run counts as a message to ' + who + '.';
  const asks = (t) => { const s = flat(t).replace(/[.:]+$/, ''); return !s ? '' : /[?]$/.test(s) ? cap(s) : cap(s) + '?'; };

  /** A Mate's schedule's times as the Schedule page and Coder's card have them: "every day at 08:00 (Europe/Madrid)" is "every day at 8:00 AM", and another zone is said by its place. A name in “…” stays as it is. (2027-01-01) */
  // (Its day too: "Mon 4 Jan" is "Mon, Jan 4" where the month is said first, as in Coder's list.)
  const monthFirst = () => /^\D/.test(new Date(2000, 0, 4).toLocaleDateString([], { month: 'short', day: 'numeric' }));
  const clocks = (t) => String(t == null ? '' : t).split(/(“[^”]*”)/).map((s, i) => (i % 2 ? s : s.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)(?=, \d)/g, (m, w, d, mo) => (monthFirst() ? w + ', ' + mo.slice(0, 3) + ' ' + d : m)).replace(/(^|[ ,])([01]\d|2[0-3]):([0-5]\d)(?![\d:]|\s?[AP]M\b)/g, (m, b, h, mi) => b + new Date(2000, 0, 1, +h, +mi).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })).replace(/ \((UTC|[A-Za-z_]+(?:\/[\w+-]+)+)\)/, (m, z) => { let own = ''; try { own = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* none */ } return z === own ? '' : ' (' + z.split('/').pop().replace(/_/g, ' ') + ' time)'; }))).join('');

  /** Where "what: which" is parted: the first ": " that is not inside “a name”, or -1. ("Publish the page “Sales: March”: …" is not a page called “Sales”.) */
  const colon = (t) => { for (let i = 0, q = 0; i < t.length; i++) { if (t[i] === '“') q++; else if (t[i] === '”') q = Math.max(0, q - 1); else if (!q && t[i] === ':' && t[i + 1] === ' ') return i; } return -1; };

  // ── WHAT IS IN THE BOX ──
  const code = (X, t) => ({ cls: ' is-code', html: X.see(t), hid: X.hidden(t) }), words = (X, t) => ({ cls: '', html: X.see(t), hid: X.hidden(t) }), rest = (n) => (n > 0 ? '<p class="gf-askc-left">' + plural(n, 'more line') + (n === 1 ? ' is' : ' are') + ' too long to show here.</p>' : '');
  const list = (X, l) => ({ cls: '', html: l.map((t) => '<div>' + X.see(t) + '</div>').join(''), hid: l.some((t) => X.hidden(t)) });
  // (A text as long as the most its card is sent, `most`, was cut there: said so, and never left to look whole.)
  const ends = (box, t, most) => (box && String(t == null ? '' : t).length >= most ? { ...box, after: (box.after || '') + '<p class="gf-askc-left">The rest is too long to show here.</p>' } : box);
  /** Files by their names, ten at most: `all`, how many there are. */
  const files = (X, l, all) => ({ ...list(X, l), after: all > l.length ? '<p class="gf-askc-left">And ' + (all - l.length) + ' more</p>' : '' });
  function command(X, lines, more, hosts) {
    const t = lines.join('\n');
    return { cls: ' is-code', html: X.see(t), hid: X.hidden(t), after: rest(Number(more) || 0) + (hosts.length ? '<p class="gf-askc-left">Also opens, for this command only: ' + hosts.map((h) => '<code>' + X.esc(h) + '</code>').join(', ') + '</p>' : '') };
  }
  /** A file's change, line by line: what goes in red, what comes in green. */
  function diff(X, c) {
    const lines = strs(c && c.lines), t = lines.join('\n');
    return { cls: ' is-diff', html: lines.map((l) => { const s = l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : ''; return '<div class="' + (s ? 'is-' + s : '') + '">' + (s ? l[0] + ' ' + X.see(l.slice(1)) : X.see(l)) + '</div>'; }).join('') || '<div>' + (c && c.kind === 'update' ? '(nothing)' : '(an empty file)') + '</div>', hid: X.hidden(t), after: rest(Number(c && c.more) || 0) };
  }
  function counts(c) {
    const l = strs(c && c.lines), upd = !!c && c.kind === 'update', own = !!c && Number.isInteger(c.add) && Number.isInteger(c.del), add = own ? c.add : upd ? l.filter((x) => x[0] === '+').length : l.length, del = !upd ? 0 : own ? c.del : l.filter((x) => x[0] === '-').length;
    if (!c) return ''; if (!upd) return add ? 'A new file, ' + plural(add, 'line') : 'A new, empty file';
    return !add && !del ? '' : (add === del ? plural(add, 'line') + ' changed' : [add ? plural(add, 'line') + ' added' : '', del ? (add ? del : plural(del, 'line')) + ' taken out' : ''].filter(Boolean).join(', ')) + (c.all === true ? ', everywhere in the file' : '');
  }

  // ── A CONNECTOR'S STEP ── the question from its tool's own name ("create_issue" → "Create this issue in Linear?"), and what it is given by field.
  const READ = { search: 'Search', find: 'Search', query: 'Search', list: 'List', get: 'Read', read: 'Read', fetch: 'Read', retrieve: 'Read', view: 'Read', look: '' };
  const DO = 'create add insert append post send upload update edit change set delete remove archive move copy duplicate share invite cancel close open reopen merge publish schedule reply assign start stop run rename complete convert import export draft book approve reject resolve restore enable disable comment label tag pin mark star follow join leave save write replace trash apply deploy generate pause reset rebase test'.split(' '), SAME = { execute: 'run', invoke: 'run', modify: 'change', patch: 'change' }; // (Another word for one of them.)
  const CAPS = /^(?:id|url|sql|api|pdf|csv|html|css|json|xml|svg|sms|dns)$/, up = (t) => t.split(' ').map((x) => (CAPS.test(x) ? x.toUpperCase() : x)).join(' ');
  const INTO = /^(?:page|row|record|item|card|entry|contact|note|task|event|comment|file)s?$/, one = (w) => w.replace(/ies$/, 'y').replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1');
  function ofTool(tool, app, args) {
    const own = new Set(flat(app).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)), me = flat(app), part = (t) => t.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
    // (An app whose own name has a capital inside, "OneDrive", is one word where its tool says it: it was asked "Share one drive file in OneDrive?". And a tool
    // named "Save a file in OneDrive" is the question as it stands. 2027-01-01.)
    const raw = flat(/[a-z\d][A-Z]/.test(me) ? String(tool || '').split(me).map(part).join(' ' + me + ' ') : part(String(tool || ''))), all = raw.toLowerCase().split(' ').filter(Boolean);
    if (/ (?:in|from)$/.test(raw.slice(0, -me.length - 1)) && raw.slice(-me.length - 1) === ' ' + me && DO.includes(all[0])) return cap(raw) + '?';
    let w = all.filter((x) => !own.has(x)); const v = Object.hasOwn(SAME, w[0] || '') ? SAME[w[0]] : w[0] || '', of = w.slice(1).filter((x, i) => !(i === 0 && /^(?:an?|the|this|new)$/.test(x))), name = 'Use “' + cut(cap(raw), 60) + '” in ' + app + '?';
    if (!raw || !/^[a-z][a-z ]*$/.test(w.join(' '))) return name;
    const many = (x) => /[^s]s$/.test(x) && !/(?:us|is)$/.test(x), what = up(of.join(' ')), last = of[of.length - 1] || '';
    if (Object.hasOwn(READ, v)) return !READ[v] ? name : !of.length ? (READ[v] === 'Search' ? 'Search ' + app + '?' : name) : READ[v] + (READ[v] === 'Read' && !many(last) && !of.some((x) => /^(?:of|in|on|from|for|or|and)$/.test(x)) ? ' this ' : ' ') + what + ' in ' + app + '?';
    if (!DO.includes(v) || !of.length) return name;
    if (/^(?:to|from|in|on|of|for|by|with|as|and|or)$/.test(last)) return name; // ("Deploy to vercel": the app's own name was taken out behind it)
    if (of.length > 2 || of.some((x) => /^(?:to|from|in|on|of|for|by|with|as|and|or|all|every|each|my|your)$/.test(x))) return cap(v) + ' ' + what + ' in ' + app + '?';
    // (Several by its name, but only one is sent: "Add this page", not "these pages".)
    const l = args && typeof args === 'object' ? Object.entries(args).find(([k, x]) => k.toLowerCase() === last && Array.isArray(x)) : null, single = !many(last) || (l && l[1].length === 1), it = (single ? 'this ' : 'these ') + [...of.slice(0, -1), single && many(last) ? one(last) : last].map(up).join(' ');
    return (v === 'create' && INTO.test(last) ? 'Add ' : cap(v) + ' ') + it + (['add', 'append', 'insert', 'upload', 'import'].includes(v) || (v === 'create' && INTO.test(last)) ? ' to ' : ['delete', 'remove'].includes(v) ? ' from ' : ' in ') + app + '?';
  }
  const label = (k) => cap(String(k).replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()), WRAP = /^(?:properties|fields|data|args|arguments|input|params|parameters|attributes|payload)$/i, TITLE = /^(?:title|subject|name|summary|headline)$/i, BODY = /^(?:body|text|content|message|description|markdown|html|comment|note|notes)$/i;
  /** A moment written for computers ("2026-12-31T15:00:00Z") in the person's own time; one with no zone of its own is not one, and stays, and so
      does a day there is not ("2027-04-31" was shown as May 1). */
  const moment = (t) => { if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/.test(t)) return t; const d = new Date(t), day = new Date(t.slice(0, 10) + 'T00:00:00Z'); return Number.isFinite(d.getTime()) && Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === t.slice(0, 10) ? d.toLocaleString([], { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' (your time)' : t; };
  /**
   * WHAT A LONG ID IS CALLED (2026-12-30: "Project id: <20 letters>" told nobody which project): the name this connector itself gave for that very id,
   * earlier in this chat, or "". Only from an answer of a tool for that kind of thing ("list_projects" for a project's id), never from what a query or a
   * search brought back; only the exact id; and none when it was given two names. The card says it beside the id, never in its place: others write names.
   */
  const ONE = (t) => one(t.toLowerCase());
  function called(X, e, app, key, id) {
    const kind = (/^(.+?)[_\s-]*(?:id|ref)$/i.exec(String(key).replace(/([a-z\d])([A-Z])/g, '$1_$2')) || [])[1], TW = window.ToolWords;
    if (!kind || typeof id !== 'string' || id.length < 8 || !/^[\w.:-]+$/.test(id) || !X.before || !TW) return '';
    const noun = ONE(kind.split(/[_\s-]+/).pop()), evs = X.before(e), names = new Set(), key2 = flat(app).toLowerCase();
    const look = (v, deep) => {
      if (typeof v === 'string') { if (deep < 3 && /^\s*[[{]/.test(v) && v.includes(id)) look(TW.json(v), deep + 1); return; }
      if (!v || typeof v !== 'object' || deep > 6) return;
      if (Array.isArray(v)) { v.forEach((x) => look(x, deep + 1)); return; }
      if ((v.id === id || v.ref === id) && typeof v.name === 'string' && flat(v.name)) names.add(flat(v.name));
      for (const x of Object.values(v)) look(x, deep + 1);
    };
    for (const s of evs) {
      if (!s || s.type !== 'bash' || s.tool !== 'connector' || !s.id) continue;
      const m = /^([^:]+?): ([\s\S]+)$/.exec(flat(s.command)); if (!m || m[1].toLowerCase() !== key2) continue;
      const w = m[2].replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); if (!w.some((x) => /^(?:list|get|read|fetch|retrieve|create)$/.test(x)) || ONE(w[w.length - 1] || '') !== noun) continue;
      const got = evs.find((x) => x && x.type === 'result' && x.id === s.id); if (got && !Number(got.code) && String(got.output || '').includes(id)) look(String(got.output), 0);
    }
    return names.size === 1 ? cut([...names][0], 60) : '';
  }
  const say = (v) => (v === null || v === undefined || v === '' ? '(empty)' : v === true ? 'Yes' : v === false ? 'No' : moment(String(v)));
  /** What is sent, in plain words: every value, each with its field's name. Not to be read as fields (cut short, or no fields at all): as it is. */
  function fields(X, input, name0, tool) {
    const t = String(input || ''); let a; try { a = JSON.parse(t); } catch (e) { a = null; }
    if (!t.trim() || t.trim() === '{}') return null;
    if (!a || typeof a !== 'object' || Array.isArray(a)) return code(X, t);
    const rows = [];
    // (Files that go along, each with nothing but its name and maybe its size, are one line: "March.pdf (1.2 MB), Prices.xlsx (12 KB)". 2027-01-01.)
    const oneFile = (x) => { const k = x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x) : [], n = k.filter((y) => y !== 'size'); return n.length === 1 && /^(?:file|path|file_?name)$/i.test(n[0]) && k.every((y) => typeof x[y] === 'string' && x[y].trim()) ? x[n[0]] + (k.length > 1 ? ' (' + x.size + ')' : '') : ''; };
    const walk = (v, path, deep) => {
      const key = path[path.length - 1] || '';
      if (v === null || typeof v !== 'object') { rows.push([path, key, say(v)]); return; }
      if (deep > 7) { rows.push([path, key, JSON.stringify(v)]); return; }
      if (Array.isArray(v)) { const l = v.length ? v.map(oneFile) : ['']; if (l.every(Boolean)) rows.push([path, key, l.join(', ')]); else if (v.every((x) => x === null || typeof x !== 'object')) rows.push([path, key, v.map(say).join(', ') || '(empty)']); else v.forEach((x, i) => walk(x, v.length > 1 ? [...path, String(i + 1)] : path, deep + 1)); return; }
      const k = Object.keys(v); if (!k.length) rows.push([path, key, '(empty)']); for (const x of k) walk(v[x], [...path, x], deep + 1);
    };
    walk(a, [], 0);
    // (Its heading is its OWN name or title: on top, or in the thing its tool is for ("create_pages" and `pages`). A guest's name, a status's or
    // one of several keeps its field's name before it, as any other value: an event with Ana as its first guest was headed "Ana". 2027-01-01)
    const only = Object.keys(a).length === 1, its = new Set(flat(String(tool || '').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ')).toLowerCase().split(' ').map(one)), mine = (r) => r[0].slice(0, -1).every((k, i) => WRAP.test(k) || (only && !i) || its.has(one(k.toLowerCase())));
    const heads = rows.filter((r) => TITLE.test(r[1]) && r[2].length <= 200 && r[2] !== '(empty)' && mine(r)), head = rows.indexOf(heads.sort((x, y) => x[0].length - y[0].length)[0]), long = rows.filter((r) => BODY.test(r[1]) && r[2] !== '(empty)'), body = long.length === 1 ? rows.indexOf(long[0]) : -1;
    const name = (p) => p.filter((k) => !WRAP.test(k)).map((k, i) => (i ? label(k).toLowerCase() : label(k))).join(', ') || label(p[p.length - 1] || 'Value');
    const row = (r) => { const n = name0 ? name0(r[1], r[2]) : ''; return '<div><span class="gf-askc-k">' + X.see(n ? name(r[0]).replace(/ (?:id|ref)$/i, '') : name(r[0])) + ':</span> ' + X.see(n ? n + ' (' + r[2] + ')' : r[2]) + '</div>'; };
    return { cls: '', html: (head >= 0 ? '<b>' + X.see(rows[head][2]) + '</b>' : '') + rows.map((r, i) => (i === head || i === body ? '' : row(r))).join('') + (body >= 0 ? '<div>' + X.see(rows[body][2]) + '</div>' : ''), hid: X.hidden(rows.map((r) => r[0].join() + r[2]).join('')) };
  }
  const parsed = (t) => { try { return JSON.parse(String(t || '')); } catch (e) { return null; } };
  /** "Use Notion · ana@work.dev: Create page" → its app, its account and its tool. ("(ana@work.dev)" is an older one's; any other "(…)" is the app's own name. 2026-12-31) */
  function parts(what) {
    const m = /^(?:Use )?([^:]+?): ([\s\S]+)$/.exec(flat(what)), a = m && /^(.+?)(?: · (.+)| \(([^()]*@[^()]*)\))$/.exec(m[1]);
    return m ? { app: a ? a[1] : m[1], acct: a ? a[2] || a[3] : '', tool: m[2] } : null;
  }
  // (The long number Microsoft gives a mail, an event, a contact, a page or a task tells nobody anything. Each of our own tools that takes one beside the
  // thing's name, title or subject looks whether the two belong together before it does anything (src/ms365-*.mjs), so the card says the name alone. Known by
  // the logo: another's server has its own, whatever it calls itself. One with no name beside it stays. 2027-01-01)
  const NAMED = ['outlook.svg', 'onenote.svg', 'microsoft-to-do.svg'];
  const noId = (e, input) => {
    const a = NAMED.includes(e.logo) ? parsed(input) : null; if (!a || typeof a !== 'object') return input;
    const has = (v) => typeof v === 'string' && !!v.trim(), bare = (v) => (Array.isArray(v) ? v.map(bare) : !v || typeof v !== 'object' ? v : Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'id' || !(has(v.subject) || has(v.title) || has(v.name))).map(([k, x]) => [k, bare(x)])));
    return JSON.stringify(bare(a));
  };
  /** A Microsoft app's words (ask-words.js, 2027-01-01): its question, grey lines and what is sent, or null for any other. */
  const ms = (e, app, tool, input) => (window.gfAskWords ? window.gfAskWords(e.logo, app, tool, parsed(noId(e, input)), say) : null);
  const lost = (c) => (c.w && c.w.lost ? 'You can’t get it back.' : '');
  const msBox = (X, l) => { const s = X.see; return { cls: '', html: l.map((r) => (r.h ? '<b>' + s(r.h) + '</b>' : '<div>' + (r.k ? '<span class="gf-askc-k">' + s(r.k) + ':</span> ' + s(r.v) : s(r.t) + (r.g ? ' <span class="gf-askc-k">' + s(r.g) + '</span>' : '')) + '</div>')).join(''), hid: l.some((r) => X.hidden([r.h, r.k, r.v, r.t, r.g].join(''))) }; };
  function connector(X, e, what, input) {
    const m = parts(what), app = m ? m.app : flat(e.app || e.site || 'the connector'), acct = m ? m.acct : '', tool = m ? m.tool : flat(what), w = ms(e, app, tool, input);
    return { ic: X.gh(e) || (e.tool !== 'connector' && /^GitHub$/i.test(app) && typeof e.logo !== 'string') ? X.mark : X.badge(app, typeof e.logo === 'string' ? e.logo : ''), q: (w && w.q) || ofTool(tool, app, parsed(input)), w, l: [acct ? 'With ' + acct : '', ...(w ? w.l : [])], box: w && w.rows ? msBox(X, w.rows) : fields(X, noId(e, input), (k, v) => called(X, e, m ? flat(what).replace(/^Use /, '').slice(0, -(tool.length + 2)) : app, k, v), tool) };
  }

  /**
   * WHAT CAN'T COME BACK, THROUGH A CONNECTOR (2026-12-30: its card had a wrench, the tool's old name, and said three times that there is no way back): its
   * logo, the question with the app's name in it, one warning, and what is sent. A file in it, and anything else its own card tells, stays.
   */
  function goneIn(X, e, what, input, warn) {
    const c = connector(X, e, what, input), t = asks(e.sure.title), app = flat((parts(what) || {}).app || e.site || e.app), step = flat(what).slice(0, 200), BACK = /\bget (?:this|these|it|them) back\.$/;
    const said = new RegExp('(?:^|[^\\w])' + app.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w])').test(t), l = strs(e.sure.lines).filter((x) => !(step && flat(x).startsWith(step))), back = l.filter((x) => BACK.test(flat(x)));
    // (One that may have a trash is said so; for the rest the card's own warning, when it has one, says it.)
    const maybe = back.find((x) => /may not/.test(x)), one = maybe || warn || back[0] || '';
    // (Of a Microsoft app it is known: what goes to a trash says so on a grey line of its own, and isn't said to be gone for good. ask-words.js)
    const w = c.w, GONE = /undone|\bback\b/, q = w && /^(?:Delete|Empty|Take) /.test(w.q) ? w.q : ''; if (q) return { ic: c.ic, q, l: [...c.l, ...l.filter((x) => !BACK.test(flat(x)))], warn: w.bin ? (GONE.test(warn || '') ? '' : warn) : w.lost ? 'You can’t get this back.' : one, box: c.box };
    return { ic: c.ic, q: app && !said ? t.replace(/(?: forever)?\?$/, (x) => ' in ' + app + x) : t, l: [...c.l, ...l.filter((x) => !BACK.test(flat(x)) || /\d/.test(x))], warn: one, box: c.box };
  }

  /**
   * A STEP OF CODER'S OWN BROWSER, said as a Mate's is (2026-12-31): the button by its name in the question, then the site and what the step means.
   * `what` is container/coder-browser-safety.mjs's (stepRisk): Click "Delete account" (a permanent deletion). Words it does not know stay whole, in the box.
   */
  const MEANS = { delete: ['This can’t be undone.', ''], authorize: ['This gives an app access.', ''], download: ['', 'Saved in your Downloads folder'], sensitive: ['', 'This field is for private details.'] };
  function inBrowser(X, e, why, w) {
    const t = flat(e.what), on = e.site ? 'On ' + e.site : '', name = (q) => { try { return flat(JSON.parse(q)); } catch (er) { return flat(q.slice(1, -1)); } };
    const got = e.risk === 'download' && /^Download ("(?:[^"\\]|\\.)*")(?: from (\S+))?(?: \(([\d.]+ [KM]B)\))?$/.exec(t);
    if (got) return w('Download this file?', [got[2] ? 'From ' + got[2] : '', MEANS.download[1]], list(X, [name(got[1]) + (got[3] ? ', ' + got[3] : '')]));
    const m = Object.hasOwn(MEANS, e.risk || '') && (/^(Click) (?:("(?:[^"\\]|\\.)*")|a link)(?: \([^()]*\))?$/.exec(t) || /^(Type into) a sensitive field(?: \(("(?:[^"\\]|\\.)*")\))?$/.exec(t));
    if (!m) return w('Do this in the browser?', [on, e.risk === 'checker' ? why : ''], words(X, t));
    return { ...w(m[1] + ' ' + (m[2] ? '“' + name(m[2]) + '”' : m[1] === 'Click' ? 'this link' : 'this field') + '?', [on, MEANS[e.risk][1]]), warn: MEANS[e.risk][0] };
  }

  // ── CODER'S ── by the tool, in plain words. Null: it has a card of its own.
  const OWN = ['plan', 'secret_scan', 'browser_password', 'browser_handoff'], is = (e) => !!e && !OWN.includes(e.tool) && !(e.tool === 'exit_worktree' && e.keepRemove) && !(e.tool === 'gloopy' && e.kind !== 'step');
  /**
   * AN ASK WHOSE BUTTONS SAY THEIR OWN WORDS (2026-12-31): the same card, and `picks`, its choices as coder.js has them (permOptions): [choice, label].
   * Each button sends what it always sent. No note is offered but on a plan (`plan`): what is written there goes along with whichever button is pressed.
   */
  function own(e, X) {
    if (!e || !X.picks) return null;
    const w = (ic, q, l, box) => ({ ic, q, l: [e.agent && !X.mate ? 'Asked by the helper “' + e.agent + '”' : '', ...l], box: box || null, picks: X.picks(e) });
    // (All of a plan is in the box, as it was written: headings, lists, tables, code. One too long to be sent whole can't be said yes to.)
    if (e.tool === 'plan') {
      const text = String(e.plan || ''), too = !!e.withheld, box = !too && text.trim() ? { cls: ' is-plan', html: X.prose(text), hid: X.hidden(text) } : null;
      return { ...w(PLAN, too ? 'This plan is too long to show' : box ? 'Go ahead with this plan?' : 'Stop planning and start?', [too ? 'So it can’t be approved here. Ask for a shorter one.' : box ? '' : 'Coder wrote no plan.'], box), plan: { keys: X.planKeys(e) } };
    }
    // (The value itself never reaches the page: `masked` is its first four characters and dots, container/coder-commitscan.mjs.)
    if (e.tool === 'secret_scan') {
      const hits = (Array.isArray(e.hits) ? e.hits : []).filter((h) => h && typeof h.file === 'string'), more = Number(e.more) > 0 ? Number(e.more) : 0, act = cap(flat(e.action) || 'commit'), left = strs(e.left), not = left.length ? 'Not checked: ' + left.join('; ') + '.' : '';
      if (!hits.length && not) return w(LOCK, act + ' this without a full check?', ['It is too large to check all of it for keys.', not]);
      const row = (h) => '<div>' + X.see(h.file + ':' + (Number(h.line) || 0)) + '<span class="gf-askc-k"> · ' + X.see(h.kind || 'Secret') + ' · </span>' + X.see(h.masked || '') + (h.commit ? '<span class="gf-askc-k"> · commit ' + X.see(String(h.commit).slice(0, 7)) + '</span>' : '') + '</div>';
      return w(LOCK, act + ' this with a possible secret in it?', ['Found in ' + plural(hits.length + more, 'place') + '. It would leave this computer.'], { cls: '', html: hits.map(row).join(''), hid: hits.some((h) => X.hidden(h.file + h.kind + h.masked)), after: (more ? '<p class="gf-askc-left">And ' + more + ' more</p>' : '') + (not ? '<p class="gf-askc-left">It is also too large to check all of it. ' + X.see(not) + '</p>' : '') });
    }
    // (Asked every time, and never with the password itself: the site whose box it is, the page's own when that is another, and whether it can be read on the way.)
    if (e.tool === 'browser_password') return { ...w(LOCK, 'Type a password on ' + (e.site || 'this site') + '?', ['In Coder’s own browser', e.inside ? 'The password box is part of ' + e.site + ', inside a page of ' + e.inside : '']), warn: e.insecure ? 'This page isn’t secure: others on the network could read the password.' : '' };
    // (A STEP ONLY THE PERSON CAN DO, in Coder's browser, 2027-01-01: a Mate's card for the same, in the same words. Its black button opens the browser; the answer is given there.)
    if (e.tool === 'browser_handoff') return w(WEB, 'Do this step for me?', [e.site ? 'On ' + e.site : '', flat(e.task).replace(/([^.!?…])$/, '$1.') + ' Then I’ll go on.', e.reason || '']);
    // (What removing would lose, by name. `cd-pl-wt`: Enter keeps it, coder.js.)
    if (e.tool === 'exit_worktree') {
      const files = strs(e.files), commits = strs(e.commits), t = flat(e.why), m = /^(New work appeared in it since you were asked\. )?It has (.+), which would be lost\.$/.exec(t), part = (h, l, more) => (l.length ? '<b>' + h + '</b>' + l.map((x) => '<div>' + X.see(x) + '</div>').join('') + (Number(more) > 0 ? '<div class="gf-askc-k">and ' + Number(more) + ' more</div>' : '') : '');
      const lost = m ? cap(m[2].replace(/\buncommitted (?=files?\b|changes\b)/, '').replace(' not pushed or not on the original branch', '')) + ' would be lost.' : t, html = part('Files not committed', files, e.moreFiles) + part('Commits not on another branch', commits, e.moreCommits);
      return { ...w(TOOL, 'Remove this copy of the folder?', [m && m[1] ? m[1] : '', X.home(e.path || '') + (e.branch ? ', branch ' + e.branch : '')], html ? { cls: '', html, hid: X.hidden([...files, ...commits].join('')) } : null), warn: lost, cls: ' cd-pl-wt' };
    }
    return null;
  }
  /**
   * WHAT ASKS EVEN ON ALWAYS ALLOW (container/mate-sure.mjs, install-source.mjs, gloopy-money.mjs, mate-leaving.mjs), in Coder and with a Mate: its command in the box,
   * as every command (`said`, its lines: a Mate's in the cloud brings it as one of them, short, and whole in `detail` when it is long). Sending money and a
   * file with a password in it have buttons of their own, and no note. (2026-12-31)
   */
  const RAN = /^Run a command: ([^]+)$/, BACK = /^Money sent this way often can[’']t be taken back\.$/;
  const sentBox = (X, e, d) => { const m = parts(e.step || e.what), w = m && ms(e, m.app, m.tool, d); return w && w.rows ? msBox(X, w.rows) : fields(X, noId(e, d), null, m ? m.tool : ''); };
  function sure(e, X, said, hosts = []) {
    const s = e.sure, rows = strs(e.lines), d = e.detail ? String(e.detail) : '', at = said.findIndex((t) => RAN.test(t)), cmd = at < 0 ? '' : RAN.exec(said[at])[1], same = !!cmd && (!d || flat(d).startsWith(flat(cmd).replace(/…$/, '')));
    let l = same ? said.filter((t, i) => i !== at) : said, box = rows.length ? command(X, rows, e.more, hosts) : d ? (e.kind === 'connector' ? sentBox(X, e, d) : ends(code(X, d), d, 1500)) : same ? ends(code(X, cmd), said[at], 300) : null, warn = '';
    if (s.kind === 'money') { warn = l.find((t) => BACK.test(t)) || ''; l = l.filter((t) => t !== warn); }
    // (Where in the file it stands, never what it says. In the box, as what Coder finds before a commit.)
    if (s.kind === 'secrets') { l = l.map((t) => t.replace(/^It goes to: /, 'To ')); const to = (t) => /^(?:To |“Send without it” )/.test(t), found = l.filter((t) => !to(t)); if (!box && found.length) { box = list(X, found); l = l.filter(to); } }
    const mine = s.kind === 'money' || s.kind === 'secrets';
    return { ic: s.kind === 'money' ? MONEY : s.kind === 'secrets' ? LOCK : rows.length || cmd || RAN.test(flat(e.step)) ? CMD : TOOL, q: asks(s.title), l, box, warn, ...(mine ? { picks: [['no', s.no || 'Decline'], ['yes', s.yes || 'Allow'], ...(s.clean ? [['clean', s.clean]] : [])] } : {}) };
  }
  /**
   * A PAGE OF CODER'S, in the words of a Mate's (container/mate-cards.mjs pageCard; 2026-12-31): the question says who will see it, then which page, then what else a yes does.
   * `what` is container/coder-resources.mjs's and coder-page-quickstart.mjs's. Null: not one of theirs, and it stays as it came.
   */
  function page(X, e, t, why, w) {
    const m = /^(Publish the page|Publish a new version of the page|Start the (.+?) page) ?(?:“([^]+)”)? ?(?:\(([^()]*)\))?((?: from | with | on | as |: )[^]*)$/.exec(t); if (!m) return null;
    const act = /with a public link anyone can open|anyone with its link can open it/.test(m[5]) ? 'public' : / on its public link/.test(m[5]) ? 'change' : / as a private page/.test(m[5]) ? 'private' : ''; if (!act) return null;
    const at = '“' + (m[3] || 'Page') + '”', again = /new version/.test(m[1]), n = Number((/Also makes (\d+) edits?/.exec(m[5]) || [])[1]) || 0, file = (/^ from (?:its data file )?([^]+?)(?= with a public link| on its public link| as a private page)/.exec(m[5]) || [])[1] || (/\.\w+$/.test(m[4] || '') ? m[4] : ''), caps = X.caps(e), id = m[4] && m[4] !== file ? m[4] : '';
    return { ...w({ public: 'Make this page public?', change: 'Change this public page?', private: again ? 'Publish a new version of this page?' : 'Publish this page?' }[act], [at, { public: 'Anyone with the link can open it.', change: 'Anyone with the link will see the change.', private: 'Only you can open it.' }[act], again && act === 'public' ? 'This is a new version of it.' : '', m[2] ? 'It starts as a ' + m[2] + ' page' + (/the type[’']s sample content/.test(m[5]) ? ', with sample content.' : '.') : '', file ? 'From ' + file : '',
      /discarding any newer version/.test(m[5]) ? 'It replaces any newer version.' : '', n ? 'It also makes ' + plural(n, 'change') + ' to its file.' : '', why], caps ? { cls: '', html: caps, hid: false } : null), said: { public: 'Make the page ' + at + ' public', change: 'Change the public page ' + at, private: 'Publish the page ' + at }[act], ...(id ? { more: code(X, id) } : {}) };
  }
  /**
   * A WORKFLOW (2026-12-31): what it is for and its steps, in the words its script begins with (`meta`, container/coder-agents.mjs splitScript); one that names
   * no steps, its helpers. The script is read here as text, never run, and is itself one press away, under Details, as on a key's card.
   */
  function metaOf(src) {
    const m = /^\s*export\s+const\s+meta\s*=\s*(?=\{)/.exec(src), t = m ? [...src.slice(m[0].length, 8000).matchAll(/(["'`])((?:\\[^]|(?!\1)[^\\])*)\1|\/\/.*|\/\*[^]*?\*\/|[\w$.+-]+|[{}[\]:,]/g)].filter((x) => !/^\/[/*]/.test(x[0])) : []; let i = 0;
    const is1 = (c) => !t[i] || (!t[i][1] && t[i][0] === c), read = () => {
      const x = t[i++]; if (!x) return ''; if (x[1]) return x[2].replace(/\\([^])/g, (a, c) => (/[nrt]/.test(c) ? ' ' : c));
      if (x[0] === '[') { const l = []; while (!is1(']')) { if (is1(',')) i++; else l.push(read()); } i++; return l; }
      if (x[0] === '{') { const o = Object.create(null); while (!is1('}')) { if (is1(',')) { i++; continue; } const k = read(); if (is1(':')) { i++; o[k] = read(); } } i++; return o; }
      return x[0];
    };
    return t.length ? read() : {};
  }
  function workflow(X, e, t, k, why, w) {
    const s = typeof e.script === 'string' ? e.script : '', at = /^(?:Run a|Use) workflow ?\((resume )?(?:name:)?([^]+)\)$/i.exec(t), c = s ? ends(code(X, s), s, 20000) : null, meta = metaOf(s), str = (x) => (typeof x === 'string' ? flat(x) : '');
    const named = (re) => [...s.matchAll(re)].map((x) => flat(x[2])), own = Array.isArray(meta.phases) ? meta.phases.map((p) => (p && typeof p === 'object' ? [str(p.title), str(p.detail)].filter(Boolean).join(': ') : str(p))).filter(Boolean) : [];
    const calls = own.length ? own : named(/\bphase\(\s*(["'`])((?:(?!\1)[^\\$])+)\1/g), steps = [...new Set(calls.length ? calls : named(/\blabel\s*:\s*(["'`])((?:(?!\1)[^\\$])+)\1/g))].slice(0, 30);
    return { ...w('Run this workflow?', [str(meta.description) || (k > 0 ? t.slice(k + 2) : ''), at && at[1] ? 'It goes on from where it stopped.' : '', why], steps.length ? list(X, steps.map((x, i) => (i + 1) + '. ' + x)) : at && !at[1] ? words(X, at[2]) : null, CMD), more: c };
  }
  function coder(e, X) {
    if (!is(e)) return own(e, X);
    const why = reason(e.agent ? flat(X.rel(e.why)).replace(/^Its agent “[^”]*”: /, '') : X.rel(e.why)), lines = strs(e.lines), shell = e.tool === 'bash' || e.tool === 'powershell', hosts = strs(e.hosts), helper = e.agent && !X.mate ? 'Asked by the helper “' + e.agent + '”' : '';
    const w = (q, l, box, ic) => ({ ic: ic || TOOL, q, l: [helper, ...l], box: box || null });
    if (e.sure && e.sure.kind === 'delete' && e.tool === 'connector' && !lines.length) { const c = goneIn(X, e, e.what || '', e.input || e.detail || '', flat(e.warn && typeof e.warn === 'object' ? e.warn.text : e.warn)); return { ic: c.ic, q: c.q, l: [helper, ...c.l], box: c.box, warn: c.warn }; }
    if (e.sure && typeof e.sure === 'object') { const c = sure(e, X, strs(e.sure.lines), hosts); return { ...c, l: [helper, ...c.l] }; }
    // (GitHub's own words first: a push or a pull request made by a command says where it goes, and what is posted.)
    const git = e.kind === 'push' ? (/^mcp__github__(push_branch|pull_request)$/.exec(String(e.hookTool || '')) || [])[1] : '';
    if (git || /^(?:push_branch|pull_request|pr_update|pr_comments|auto_fix|pr_read|reply_review|review)$/.test(e.tool || '')) {
      const t = flat(e.what), at = t.indexOf(': '), posts = X.posts(e), kind = git || e.tool, own = { push_branch: 'Push this branch?', pull_request: 'Open this pull request?' }[kind];
      const said = posts ? '' : shell && lines.length ? lines.join('\n') : own ? (at > 0 && !own ? t.slice(at + 2) : t) : at > 0 ? t.slice(at + 2) : '';
      return w(own || asks(at > 0 ? t.slice(0, at) : t) || 'Do this on GitHub?', [why], posts ? { cls: '', html: posts } : said ? code(X, said) : null, X.mark);
    }
    if (shell) {
      const out = e.outside === 'retry' || e.outside === 'excluded';
      return w(out ? 'Run this command outside the sandbox?' : e.tool === 'powershell' ? 'Run this PowerShell command?' : 'Run this command?', [flat(e.desc), ...(out ? [e.outside === 'retry' ? 'It failed inside the sandbox.' : 'Your settings list it to run outside.', 'Outside, it has your full access to this computer.'] : []), why], command(X, lines, e.more, hosts), CMD);
    }
    if (e.tool === 'write' || e.tool === 'edit' || e.tool === 'notebook_edit') {
      const path = String(e.path || ''), qm = /^Do you want to (create|make this edit to) (.+)\?$/.exec(flat(e.why)), name = base(path) || (qm ? base(qm[2]) : '') || 'this file', made = e.change ? e.tool === 'write' && e.change.kind !== 'update' : qm ? qm[1] === 'create' : e.tool === 'write', at = X.rel(path);
      const lands = typeof e.lands === 'string' && e.lands ? X.home(e.lands) : '';
      return w((made ? 'Create ' : 'Edit ') + name + '?', [e.out === true ? 'Outside this chat’s folder: ' + (lands || X.home(path)) : /[\\/]/.test(at) ? X.home(at) : '', e.change ? counts(e.change) : '', why], e.change ? diff(X, e.change) : null);
    }
    const inChat = e.forChat === true ? 'Allow is for this site in this chat.' : ''; // (a web page's and the browser's: container/coder-chatsites.mjs)
    if (e.tool === 'web_fetch') return w('Open ' + (host(e.url) || 'this page') + '?', [why, inChat], ends(code(X, String(e.url || '')), e.url, 500));
    if (e.tool === 'web_search') return w('Search the web?', [why], ends(words(X, String(e.what || '').replace(/^[^:]{0,60}: /, '')), e.what, 600));
    // (What it watches, and the address once: the line that says it in computer words, coder-perms.mjs wsAskText, is left out, but for what goes along with it.)
    if (e.tool === 'monitor') { const m = /^Monitor will open a WebSocket to \S+(?: \(subprotocols: (.+)\))?$/.exec(why); return w('Watch this address?', [flat(e.desc), m ? '' : why], { ...code(X, String(e.url || '')), after: m && m[1] ? '<p class="gf-askc-left">Sent along: ' + X.see(m[1]) + '</p>' : '' }); }
    if (e.tool === 'browser_site') return w((e.onPage ? 'Use ' : 'Open ') + (e.site || host(e.url)) + '?', ['In Coder’s own browser', (e.ownNet || e.financial) && why ? why : '', inChat], ends(code(X, String(e.url || 'https://' + (e.site || '') + '/')), e.url, 500));
    if (e.tool === 'browser_access') return w('Use ' + (e.site || 'this site') + ' in the browser?', [e.ownNet && e.site ? e.site + ' is on your own network, like a router, a printer or a camera' : '', e.financial && e.site ? e.site + ' looks like a financial site' : '', e.scope === 'once' ? 'Allow is for the next time it opens only.' : e.scope === 'site' && !e.ownNet && !e.financial ? 'Allow is for this site in this chat.' : ''], ends(code(X, String(e.url || 'https://' + (e.site || '') + '/')), e.url, 500));
    // (A file put on a page: as a Mate's, 2026-12-31. "mug.png (240 KB)" is its name and its size.)
    if (e.tool === 'browser_risk' && e.risk === 'upload') { const f = strs(e.files).map((t) => t.replace(/^(.*\S) \(([\d.]+ (?:[KM]B|bytes?))\)$/, '$1, $2')), n = Number((/ put (\d+) files /.exec(flat(e.why)) || [])[1]) || f.length; return w(n > 1 ? 'Upload these files?' : 'Upload this file?', ['To ' + (e.site || 'the page in Coder’s browser')], f.length ? files(X, f, n) : list(X, [String(e.what || '')])); }
    if (e.tool === 'browser_risk') return inBrowser(X, e, why, w);
    if (e.tool === 'browser_plan') return { ...w('Follow this plan in the browser?', [e.financial || / is on your own network/.test(why) ? why.replace(/ ?Approving lets Coder[’']s browser use these sites in this chat without asking again\.$/, '') : '', strs(e.sites).length ? 'Allow covers these sites in this chat: ' + strs(e.sites).join(', ') : ''], list(X, strs(e.steps).map((s, i) => (i + 1) + '. ' + s))), yes: 'always' };
    if (e.tool === 'connector_file') { const f = strs(e.files), app = flat(e.app) || 'the connector'; return w('Send ' + (f.length > 1 ? 'these files' : 'this file') + ' to ' + app + '?', ['From your computer'], f.length ? files(X, f, (Number((/ and (\d+) more to /.exec(flat(e.what)) || [])[1]) || -3) + 3) : list(X, [flat(e.what)]), X.badge(app, typeof e.logo === 'string' ? e.logo : '')); }
    if (e.tool === 'sandbox_host') { const port = Number(e.port) > 0 && ![80, 443].includes(Number(e.port)) ? ':' + Number(e.port) : ''; return w('Let this command reach ' + (e.host || 'this site') + port + '?', [e.asker ? 'Asked by the helper: ' + cut(flat(e.asker), 120) : '', 'It is not on your allowed sites. Allow is for this chat.', /not on your allowed sites/i.test(why) ? '' : why], e.what ? ends(code(X, String(e.what)), e.what, 300) : null, CMD); }
    if (/^(?:read|grep|glob|lsp)$/.test(e.tool || '')) return w(/^Send you /.test(e.what || '') ? 'Send you this file?' : { read: 'Read this file?', grep: 'Search in here?', glob: 'Look for files here?', lsp: 'Look up code in this file?' }[e.tool], [why], code(X, String(e.path || '')));
    if (e.tool === 'connector') { const c = connector(X, e, e.what, e.input); return w(c.q, [...c.l, lost(c), why], c.box, c.ic); }
    // (THE WHOLE TEXT OF WHAT A YES SENDS OR KEEPS, 2026-12-30: a task's instructions, a message, a reply to a comment. `what` has only its start.)
    const full = typeof e.full === 'string' ? e.full.trim() : '', whole = (html0, h0) => ({ cls: '', html: (html0 || '') + '<div class="gf-askc-full">' + X.see(full) + '</div>', hid: X.hidden((h0 || '') + full), after: e.fullCut === true ? '<p class="gf-askc-left">The rest is too long to show here.</p>' : '' });
    if (e.tool === 'create_scheduled_task') {
      const m = /^Create the scheduled task “([^”]*)”, ((?:[^:]|:(?! ))*?)(?:: ([\s\S]*?))?(?: · mode: (?:Manual|Plan|Auto))?$/.exec(String(e.what || '')), mode = { default: 'In Manual, it asks you first, as your Permissions say.', plan: 'In Plan, it looks and plans, and changes nothing.', auto: 'In Auto, it works on its own, and the safety check stops risky steps.' }[e.schedMode] || '';
      // (The question as a Mate's schedule has it: "Run “Morning news” every day at 8:00 AM?". A time that can't be said so has its own line. 2026-12-31)
      if (m) { const at = X.when(m[2]).replace(/^Weekdays at /, 'Every weekday at '), so = /^(?:Every |Once, |On the )/.test(at); return w('Run “' + m[1] + '” ' + (so ? low(at).replace(/^once, (Today|Tomorrow) /, (t, d) => 'once, ' + low(d) + ' at ') : 'on this schedule') + '?', [so ? '' : at, EACH(X.who()), mode, why], full ? whole() : m[3] ? words(X, m[3]) : null); }
    }
    if (e.tool === 'cron_create') { const m = /^Schedule a prompt \(([^)]*)\): ([\s\S]*)$/.exec(flat(e.what)); if (m) return w('Schedule this message?', [X.when('on ' + m[1]), why], full ? whole() : ends(words(X, m[2]), e.what, 300)); }
    const t = flat(e.what).replace(/^(?:Coder|Mate) wants to /, ''), k = colon(t), caps = X.caps(e), pg = e.tool === 'artifact' && !full ? page(X, e, t, why, w) : null; if (pg) return pg;
    if (full && t) return w(asks(k > 0 ? t.slice(0, k) : t), [why], whole());
    if (e.tool === 'workflow') return workflow(X, e, t, k, why, w);
    if (typeof e.script === 'string' && e.script) return w('Run this code?', [why], ends(code(X, e.script), e.script, 20000), CMD);
    const box = ends(k > 0 && k <= 90 ? words(X, e.tool === 'artifact' ? cap(t.slice(k + 2)) : t.slice(k + 2)) : t.length > 90 ? words(X, t) : null, e.what, 300);
    return w(k > 0 && k <= 90 ? asks(t.slice(0, k)) : t.length > 90 || !t ? 'Go ahead with this?' : asks(t), [why], caps ? { cls: '', html: (box ? '<div>' + box.html + '</div>' : '') + caps, hid: !!box && box.hid, after: box && box.after } : box);
  }

  /** A Mate's warning (container/gloopy-check.mjs WARNINGS) in the words of Coder's own browser: a button that lets an app in is not called a change of your settings. */
  const LETS = /^(?:Click|Press) .*\b(?:authori[sz]e|grant (?:access|permission)|allow access|approve (?:access|app|application)|install (?:app|application|integration))\b/i;
  const warned = (t, step) => (/^This changes your account[’']s settings\.$/.test(t) && LETS.test(step) ? MEANS.authorize[0] : t.replace(/(\w)'(\w)/g, '$1’$2'));
  // ── A MATE'S ── its card's own words where the app has them (container/mate-cards.mjs), else its step.
  const KEEP = ['password', 'codes', 'login', 'keys', 'handoff'];
  const oneLine = (t) => String(t || '').split('\n').map((x) => x.trim()).find(Boolean) || ''; // (`said`: what the row says once it is declined, the command itself as Coder's. 2027-01-01.)
  function mate(e, X) {
    if (!e || e.order || ['price', 'order'].includes(e.kind) || (!e.sure && ['login', 'security'].includes(e.cat))) return null;
    const rule = e.bySite ? 'Your setting for ' + e.bySite + ' says to ask first.' : e.byRule ? 'One of your rules says to ask first.' : '', why = reason(X.say(e.why)).replace(/\bEach run is a message for (.+?), so it uses Grok\./, (t, who) => EACH(who)).replace(/First run: .*$/, (t) => (e.kind === 'schedule' ? clocks(t) : t)).replace('(each run uses Grok)', '(each run counts as a message)'), step0 = flat(e.step || e.what), warn = warned(flat(e.warn && typeof e.warn === 'object' ? e.warn.text : e.warn), step0), on = e.site && e.kind !== 'connector' ? 'On ' + e.site : '';
    const same = (t) => flat(t).replace(/[’']/g, '’'), w = (q, l, box, ic) => ({ ic: ic || TOOL, q, l: [...l.filter((t) => !warn || same(t) !== same(warn)), rule], box: box || null, warn: X.say(warn) });
    if (e.sure && e.sure.kind === 'delete' && e.kind === 'connector' && !strs(e.lines).length) { const c = goneIn(X, e, e.step || e.what || '', e.detail || '', X.say(warn)); return { ic: c.ic, q: c.q, l: [...c.l, rule], box: c.box, warn: c.warn }; }
    if (e.sure && typeof e.sure === 'object' && !(e.card && typeof e.card === 'object')) {
      const all = strs(e.sure.lines).map((t) => t.replace(/^Click the (?:button|link) (?=“)/, 'Click ')), m = e.sure.kind === 'delete' && warn && !all.some((x) => /may not/.test(x)) ? all.filter((x) => !/^You can[’']t get (?:this|these|it|them) back\.$/.test(flat(x))) : all; // (Said once, 2026-12-30.)
      const c = sure(e, X, m); return { ...w(c.q, [on && ![e.sure.title, ...m].some((t) => String(t).includes(e.site)) ? on : '', ...c.l], c.box, c.ic), ...(c.warn ? { warn: c.warn } : {}), ...(c.picks ? { picks: c.picks } : {}) };
    }
    if (e.card && typeof e.card === 'object') {
      const c = e.card, l = strs(c.lines), at = flat(c.at); if (KEEP.includes(c.kind)) return null;
      const file = /^(Edit|Write) this file\?$/.exec(String(c.title || ''));
      // (A file it writes or edits: the same card as Coder's, with the lines that go in red and those that come in green. 2026-12-31. One that is there already is not called new.)
      if (file && at && c.change && typeof c.change === 'object') {
        const own = flat(c.own), deep = /[\\/]/.test(at), edit = c.kind === 'edit';
        return w((edit ? 'Edit ' : c.fresh === true ? 'Create ' : 'Write ') + (base(at) || at) + '?', [own ? 'In ' + own + '’s folder' + (deep ? ': ' + at : '') : deep ? at : '', ...(edit || c.fresh === true ? [counts(c.change)] : l)], diff(X, c.change));
      }
      if (file && at) return w(file[1] + ' ' + (base(at) || at) + '?', [/[\\/]/.test(at) ? at : '', ...(c.kind === 'edit' && !c.command ? l.slice(1) : l)], c.command ? code(X, String(c.command)) : c.kind === 'edit' && l[0] ? words(X, l[0].replace(/\.$/, '')) : null, c.command ? CMD : TOOL);
      if (c.command) return { ...w(asks(c.title), [at, ...l], code(X, String(c.command)), CMD), ...(/^Run this /.test(asks(c.title)) ? { said: oneLine(c.command) } : {}) };
      if (c.body) return w(asks(c.title), [at, ...l], words(X, String(c.body)));
      // (What goes, or what changes, in the box; what it means under the question.)
      const inBox = ['upload', 'download'].includes(c.kind) ? 1 : ['share', 'account'].includes(c.kind) ? l.filter((x) => !/^This changes how you/.test(x)).length : c.kind === 'delete' && l[0] && !/^This can’t/.test(l[0]) ? 1 : 0;
      return w(asks(c.title), [at, ...l.slice(inBox)], inBox ? list(X, l.slice(0, inBox)) : null);
    }
    // (A button or a link is said by its name alone, as in Coder's; a box to tick or a choice stays called that.)
    const step = flat(X.plain(e.kind === 'schedule' ? clocks(e.step || e.what) : e.step || e.what)).replace(/^Click the (?:button|link) (?=“)/, 'Click '), detail = e.detail ? String(e.detail) : '';
    if (e.kind === 'connector') { const c = connector(X, e, step, detail); return w(c.q, [...c.l, lost(c), why], c.box, c.ic); }
    const k = colon(step), head = k > 0 ? step.slice(0, k) : step, tail = k > 0 ? step.slice(k + 2) : '', run = /^Run a command(?: in the background)?$/i.exec(head);
    if (run) return { ...w(/background/i.test(head) ? 'Run this command in the background?' : 'Run this command?', [on, why], detail ? ends(code(X, detail), detail, 1500) : ends(code(X, tail), step, 300), CMD), said: oneLine(detail || tail) };
    const long = head.length > 100, box = detail ? ends((e.request || e.form ? code : words)(X, detail), detail, 1500) : ends(tail ? words(X, tail) : long ? words(X, step) : null, step, 300);
    // (Nothing of the step is left out: what neither the question nor the box says stands between them.)
    const both = e.kind === 'schedule' && detail && tail && !detail.includes(tail), left = !detail ? '' : long ? step : !both && tail && !flat(detail).includes(tail.replace(/…$/, '')) ? tail : '';
    return w(long ? (e.kind === 'schedule' && /^Change /.test(head) ? 'Change this schedule?' : 'Go ahead with this?') : asks(both ? step : head), [left, on, why], box);
  }
  /** One of a Mate's on this computer, where the card waits in its turn. */
  function here(e, X) {
    if (!e) return null;
    if (e.tool === 'gloopy') return e.kind === 'step' && !e.order ? mate({ ...e, kind: '', step: e.what }, X) : null;
    const w = is(e) ? coder(e, { ...X, mate: true }) : null; if (!w) return null;
    const dir = typeof e.allowFolder === 'string' && e.allowFolder ? X.home(e.allowFolder) : '', mine = (t) => String(t || '').replace(/\bCoder\b/g, X.who()).replace(/\bthis chat[’']s folders?\b/g, 'its own folder');
    const l = w.l.map((t) => (/outside the working director|Allowing runs the command/.test(t) || (dir && /outside/i.test(t)) ? '' : mine(t))), out = w.l.some((t) => /outside the working director|Allowing runs the command/.test(t));
    return { ...w, q: mine(w.q), l: [...l, dir ? 'In ' + dir + ', outside its own folder' : out ? 'This uses files outside its own folder.' : ''] };
  }

  // ── THE CARD ──
  const noteOf = (S, id) => (S.askNote && S.askNote[id]) || null;
  function card(id, w, X, { live = true, sent = '', err = '', foot = '', by = 'perm', btns = '', go = '' } = {}) { // (`btns`: a voice chat's own, mate-voice.js; `go`: one more button, first in the row: "Open in Coder", gloopy-coder.js)
    const { S, esc } = X, n = noteOf(S, id), open = live && !sent && !!(n && n.open), at = esc(id), who = X.who(), off = sent ? ' disabled' : '', b = w.box, key = 'ask:' + id, all = !!(b && (b.hid || (S.cardAll && S.cardAll[key])));
    const answer = (yes) => (by === 'gca' || by === 'rcv' ? ' data-' + (by === 'gca' ? by : 'rcv-ans') + '="' + (yes ? (yes === true ? 'yes' : yes) : 'no') + '"' : by === 'approve' ? ' data-approve="' + (yes === 'clean' ? yes : yes ? 'once' : 'deny') + '" data-card="' + at + '"' : ' data-perm-pid="' + at + '" data-perm-choice="' + (yes ? yes === true ? 'yes' : yes : 'no') + '"');
    // (Its own choices: the no on the left, as Decline is. `data-perm-n`, its place in the list: the number keys, coder.js.)
    // (Beside "Send without it", sending all of it is white: the safe one is the black one.)
    const white = (c) => c === 'no' || (c === 'yes' && w.picks.some((x) => x[0] === 'clean')), picks = w.picks ? w.picks.map(([c, label], k) => [c, label, k + 1]).sort((a, z) => (z[0] === 'no') - (a[0] === 'no')) : null;
    const mine = !!w.plan && live && by === 'perm', edit = mine && b && S.planEdits && typeof S.planEdits[id] === 'string' ? S.planEdits[id] : null;
    const l = w.l.map(flat).filter((t, i, a) => t && a.indexOf(t) === i);
    return '<div class="gf-askc' + (by === 'perm' && !X.mate ? ' cd-perm' + (w.plan ? '' : ' cd-pl') + (w.cls || '') : '') + (w.plan ? ' is-plan' : '') + (live ? ' is-live' : '') + (open ? ' is-note' : '') + '" id="gfAskCard-' + at + '" data-ask="' + at + '"' + (by === 'perm' ? ' data-perm="' + at + '"' : '') + ' data-who="' + esc(who) + '" role="group" tabindex="-1" aria-label="' + esc(w.q) + '">' +
      '<div class="gf-askc-h"><span class="gf-askc-ic" aria-hidden="true">' + w.ic + '</span><b class="gf-askc-q">' + X.see(w.q) + '</b></div>' +
      (w.warn ? '<p class="gf-askc-l gf-askc-w">' + X.see(w.warn) + '</p>' : '') + l.map((t) => '<p class="gf-askc-l">' + X.see(t) + '</p>').join('') +
      (edit !== null ? '<textarea class="gf-askc-ed" id="gfAskCardPlan-' + at + '" data-plan-text="' + at + '" rows="14" maxlength="200000" spellcheck="false" aria-label="Edit the plan">' + esc(edit) + '</textarea>' : b ? '<div class="gf-askc-in' + b.cls + (all ? ' is-all' : '') + '" data-ask-in' + (all ? ' tabindex="0"' : '') + '>' + b.html + '</div><button type="button" class="gf-askc-all" data-card-all="' + esc(key) + '" hidden>Show all</button>' + (mine ? '<button type="button" class="gf-askc-all" data-plan-edit="' + at + '">Edit plan</button>' : '') + (b.after || '') : '') + (w.more ? '<details class="cd-key-more" data-ask-more="' + at + '"' + ((S.askMore && id in S.askMore ? S.askMore[id] : w.more.hid) ? ' open' : '') + '><summary class="gf-askc-all">Details</summary><div class="gf-askc-in is-code is-all" tabindex="0">' + w.more.html + '</div>' + (w.more.after || '') + '</details>' : '') + foot +
      (live && err ? '<p class="gf-askc-err" role="alert">' + esc(err) + '</p>' : '') +
      (!live ? '' : btns ? '<div class="gf-askc-b">' + btns + '</div>' : open ? '<div class="gf-askc-f"><textarea id="gfAskCardNote-' + at + '" data-ask-note="' + at + '" rows="1" maxlength="' + NOTE_MAX + '" autocomplete="off" placeholder="Tell ' + esc(who) + ' what to do instead" aria-label="Tell ' + esc(who) + ' what to do instead">' + esc(n.text || '') + '</textarea>' + micHTML(id, X) + '</div>' + (rec && rec.id === id && rec.say ? '<p class="gf-askc-l gf-askc-mic" role="status">' + esc(rec.say) + '</p>' : '') +
          '<div class="gf-askc-b">' + go + '<button type="button" class="gf-askc-no" data-ask-back="' + at + '">Back</button><button type="button" class="gf-askc-yes" data-ask-send="' + at + '" data-by="' + by + '"' + (flat(n.text) ? '' : ' disabled') + '>Decline and send</button></div>'
        : picks ? (mine ? '<div class="gf-askc-f"><textarea id="gfAskCardNote-' + at + '" data-perm-note="' + at + '" rows="1" maxlength="' + NOTE_MAX + '" autocomplete="off" placeholder="Tell ' + esc(who) + ' what to change" aria-label="Tell ' + esc(who) + ' what to change">' + esc((S.permNotes && S.permNotes[id]) || '') + '</textarea></div>' : '') + '<div class="gf-askc-b' + (picks.length + !!go > 3 ? ' is-many' : '') + '">' + go + picks.map(([c, label, n]) => '<button type="button" class="gf-askc-' + (white(c) ? 'no' : 'yes') + '"' + answer(c !== 'no' && c) + ' data-perm-n="' + n + '"' + off + '>' + esc(label) + '</button>').join('') + '</div>' + (mine && w.plan.keys ? '<p class="gf-askc-l gf-askc-keys">' + esc(w.plan.keys) + '</p>' : '')
        : '<div class="gf-askc-b">' + go + '<button type="button" class="gf-askc-no"' + answer(false) + off + '>Decline</button><button type="button" class="gf-askc-yes"' + answer(w.yes || true) + off + '>Allow</button></div><button type="button" class="gf-askc-n" data-ask-add="' + at + '"' + off + '>Add a note instead</button>') + '</div>';
  }
  /** One quiet line where a card was: how it ended, and what it was about. */
  // (After "Allowed" or "Declined", a tool known only by its own name is just that name: “Confirm cost” in Supabase. 2026-12-30.)
  const line = (how, what, X) => '<p class="gf-askc-done"><b>' + X.esc(how) + '</b>' + (what ? ' ' + X.see(cut(flat(what).replace(/\?$/, '').replace(/^(?:Allowed|Always allowed|Declined)$/.test(how) ? /^Use (?=“)/ : /^$/, ''), 160)) : '') + '</p>';
  /** A message a card's button wrote: "Allowed: …", "Denied: …", and the person's own words under it. */
  function answered(text, step = '') {
    const m = /^(Allowed|Always allow|Denied): ([^]+)$/.exec(String(text || '')); if (!m) return null;
    // (`step`: the card's own words, so a step of several lines isn't taken for a step and a note.)
    const k = m[2].indexOf('\n\n'), whole = k < 0 || (!!step && flat(step).startsWith(flat(m[2]).replace(/…$/, '')));
    return { ok: m[1] !== 'Denied', how: m[1] === 'Denied' ? 'Declined' : m[1] === 'Allowed' ? 'Allowed' : 'Always allowed', what: flat(whole ? m[2] : m[2].slice(0, k)), note: whole ? '' : m[2].slice(k).trim() };
  }

  // ── THE NOTE'S MICROPHONE ── pressed once it listens, pressed again its words are put in at the cursor. One at a time, and never beside another recording.
  let rec = null; // { id, r, phase: 'rec' | 'busy' | 'said', say, S }
  const micHTML = (id, X) => { if (!X.voice) return ''; const on = rec && rec.id === id ? rec.phase : ''; return '<button type="button" class="gf-askc-m' + (on === 'rec' ? ' is-on' : '') + '" data-ask-mic="' + X.esc(id) + '" aria-pressed="' + (on === 'rec') + '" aria-label="' + (on === 'rec' ? 'Stop dictating' : on === 'busy' ? 'Transcribing' : 'Dictate') + '"' + (on === 'busy' ? ' disabled' : '') + '>' + (on === 'rec' ? STOP : MIC) + '</button>'; };
  function quiet() { const r = rec; rec = null; if (r && r.r) try { r.r.cancel(); } catch (e) { /* it had ended */ } }
  const field = (X, id) => (X.S.root ? X.S.root.querySelector('[data-ask-note="' + CSS.escape(id) + '"]') : null);
  async function mic(id, X) {
    const V = X.voice, say = (t) => { rec = { id, phase: 'said', say: t }; X.draw(); };
    if (rec && rec.id === id && rec.phase === 'rec') {
      const now = rec, r = now.r; now.phase = 'busy'; now.say = 'Transcribing…'; X.draw();
      const got = await r.stop().catch(() => null); if (rec !== now) return;
      if (!got || !got.heard) return say(got ? 'No audio detected from microphone' : 'The recording stopped unexpectedly. Try again.');
      const a = await X.call('/transcribe?s=' + got.seconds + '&lang=' + encodeURIComponent(X.lang()) + '&r=' + now.rid, { method: 'POST', raw: got.blob }).catch(() => null); if (rec !== now) return;
      const heard = a && a.status === 200 && a.data ? String(a.data.text || '').trim() : ''; if (!heard) return say(a && a.status === 200 ? 'No speech detected' : (a && a.data && a.data.error) || 'Voice connection failed');
      const n = noteOf(X.S, id), f = field(X, id); rec = null; if (!n || !n.open) return X.draw();
      const t = String(n.text || ''), put = V.insertAt(t, f ? f.selectionStart : t.length, f ? f.selectionEnd : t.length, heard); n.text = put.value.slice(0, NOTE_MAX); X.draw();
      const g = field(X, id); if (g) { g.value = n.text; g.focus({ preventScroll: true }); try { g.setSelectionRange(put.pos, put.pos); } catch (e) { /* no cursor */ } fit(g); } return;
    }
    if ((rec && rec.phase !== 'said') || X.busy()) return;
    const r = V.recorder(() => {}, { onError: () => { if (rec && rec.r === r) say('The recording stopped unexpectedly. Try again.'); }, onEnded: () => { if (rec && rec.r === r) mic(id, X); } });
    rec = { id, r, phase: 'rec', say: 'Listening…', rid: V.recId() }; X.draw();
    try { await r.start(); } catch (e) { if (rec && rec.r === r) say(String((e && e.message) || e)); return; }
    if (!rec || rec.r !== r) try { r.cancel(); } catch (e) { /* it had ended */ }
  }

  // ── WHAT IT DOES ──
  const fit = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
  /** The field and its two buttons, over the keyboard. */
  function see(c) { const log = c.closest('.cd-log'); if (!log) return; const a = c.getBoundingClientRect(), v = log.getBoundingClientRect(), vv = window.visualViewport, end = Math.min(v.bottom, vv ? vv.offsetTop + vv.height : v.bottom) - 10; if (a.bottom > end) log.scrollTop += a.bottom - end; }
  let last = null;
  function shut(X, id, focus = true) {
    const n = noteOf(X.S, id); if (!n || !n.open) return false; if (rec && rec.id === id) quiet();
    n.open = false; X.draw(); if (focus) { const b = X.S.root && X.S.root.querySelector('[data-ask-add="' + CSS.escape(id) + '"]'); if (b) b.focus({ preventScroll: true }); } return true;
  }
  function wire(root, X) {
    const { S, on } = X, live = [...root.querySelectorAll('.gf-askc.is-live[data-ask]')].map((c) => c.dataset.ask);
    if (rec && S.askNote && S.askNote[rec.id] && !live.includes(rec.id)) quiet(); // (answered, or another chat: nobody listens on)
    for (const b of root.querySelectorAll('.gf-askc [data-ask-in]:not(.is-all)')) { const a = b.nextElementSibling; if (a && a.matches('.gf-askc-all')) a.hidden = b.scrollHeight <= b.clientHeight + 2; b.classList.toggle('is-cut', !!a && !a.hidden); }
    for (const t of root.querySelectorAll('.gf-askc-f textarea')) fit(t);
    on('[data-ask-more]', 'toggle', (e) => { S.askMore = { ...(S.askMore || {}), [e.currentTarget.dataset.askMore]: e.currentTarget.open }; }); // (as it was left, when the chat is drawn again)
    on('[data-ask-add]', 'click', (e) => {
      const id = e.currentTarget.dataset.askAdd; S.askNote = { ...(S.askNote || {}), [id]: { text: '', ...(noteOf(S, id) || {}), open: true } }; last = X; X.draw();
      const f = field(X, id); if (f) { f.focus({ preventScroll: true }); try { f.setSelectionRange(f.value.length, f.value.length); } catch (er) { /* no cursor */ } see(f.closest('.gf-askc')); }
    });
    on('[data-ask-back]', 'click', (e) => shut(X, e.currentTarget.dataset.askBack));
    on('[data-ask-mic]', 'click', (e) => mic(e.currentTarget.dataset.askMic, X));
    const send = (id, by) => { const n = noteOf(S, id), t = n ? String(n.text || '').trim().slice(0, NOTE_MAX) : ''; if (!t) return; if (rec && rec.id === id) quiet(); X.answer(id, t, by); };
    on('[data-ask-send]', 'click', (e) => { if (e.detail < 2) send(e.currentTarget.dataset.askSend, e.currentTarget.dataset.by); });
    on('[data-ask-note]', 'input', (e) => {
      const t = e.currentTarget, n = noteOf(S, t.dataset.askNote); if (!n) return; n.text = t.value; fit(t);
      const b = t.closest('.gf-askc').querySelector('[data-ask-send]'); if (b) b.disabled = !t.value.trim(); if (rec && rec.id === t.dataset.askNote && rec.phase === 'said') { rec = null; const m = t.closest('.gf-askc').querySelector('.gf-askc-mic'); if (m) m.remove(); } see(t.closest('.gf-askc'));
    });
    on('.gf-askc.is-note', 'keydown', (e) => {
      if (e.isComposing) return; const id = e.currentTarget.dataset.ask, f = e.target.matches && e.target.matches('[data-ask-note]');
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(X, id); }
      else if (f && e.key === 'Enter') { e.stopPropagation(); if (e.shiftKey || (TOUCH && !e.metaKey && !e.ctrlKey)) return; e.preventDefault(); if (!e.repeat) { const b = e.currentTarget.querySelector('[data-ask-send]'); send(id, b && b.dataset.by); } }
    });
    on('.gf-askc [data-perm-note]', 'input', (e) => fit(e.currentTarget)); // (a plan's: what it says is kept by coder.js)
    on('[data-ask-note]', 'focus', (e) => { const c = e.currentTarget.closest('.gf-askc'); setTimeout(() => { if (c.isConnected && c.contains(D.activeElement)) see(c); }, 300); });
  }
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { const a = D.activeElement, c = a && a.matches && a.matches('[data-ask-note]') ? a.closest('.gf-askc') : null; if (c) see(c); });
  const back = () => { const c = D.querySelector('.gf-askc.is-note'); return !!c && !!last && c.getClientRects().length > 0 && shut(last, c.dataset.ask, false); };
  window.gfAskCard = { is, coder, mate, here, card, line, answered, wire, back, ofTool, clocks, icons: { command: CMD, tool: TOOL, lock: LOCK } };
})();
