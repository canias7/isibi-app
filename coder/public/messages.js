// MESSAGES (2026-12-25): the people of a team write to each other, and can call their own Mates in by name. Its own place at the top,
// beside Mate and Coder (#): the chats in the sidebar, the open one at the right, in the look of the Mates' chats (2026-12-31). The rules (who may see
// what) are the server's, src/messages-room.mjs; this is its page. Its own switch (CODER_MESSAGES): off, or in no team, nothing of it
// shows and nothing is asked but the first line. Everything of it is in this file and messages.css; coder.js only gives it `call`.
(function () {
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const svg = (d, s, w) => '<svg width="' + (s || 18) + '" height="' + (s || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = {
    hash: '<path d="M9.500 4l-2 16M16.500 4l-2 16M4.500 9h16M3.500 15h16"/>', back: '<path d="M15 5l-7 7 7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', find: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4"/>', bars: '<path d="M4 7h16M4 12h16M4 17h16"/>', chev: '<path d="M8 10l4 4 4-4"/>',
    more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>', reply: '<path d="M9 7l-5 5 5 5M4 12h10a6 6 0 0 1 6 6v1"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2.500"/><path d="M5.500 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v.5"/>', pen: '<path d="M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19z"/>', bin: '<path d="M4.500 7h15M10 11v5.500M14 11v5.500M6.500 7l.8 12a1.500 1.500 0 0 0 1.500 1.400h6.400a1.500 1.500 0 0 0 1.500-1.400l.8-12M9 7V4.500h6V7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    send: '<path d="M12 19V5M5.500 11.500L12 5l6.500 6.500"/>', file: '<path d="M13.500 3.500H7.500a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8.500zM13.500 3.500v5h5"/>', chat: '<path d="M20.500 11.700a8 8 0 0 1-8.300 7.700 9 9 0 0 1-3.300-.6L4 20.300l1.500-4a7.300 7.300 0 0 1-1.500-4.600A8 8 0 0 1 12.200 4a8 8 0 0 1 8.300 7.700z"/>', lock: '<rect x="6" y="11" width="12" height="8.500" rx="2"/><path d="M8.500 11V8.500a3.500 3.500 0 0 1 7 0V11"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    people: '<circle cx="9" cy="8" r="3.400"/><path d="M2.800 19.500c.5-3.400 3-5.300 6.200-5.300s5.700 1.900 6.200 5.300M15.800 4.900a3.400 3.400 0 0 1 0 6.300M17.800 14.500c1.900.7 3.100 2.400 3.400 5"/>', person: '<circle cx="10" cy="8" r="3.600"/><path d="M3.500 19.500c.5-3.500 3.200-5.400 6.500-5.400 1.800 0 3.400.6 4.600 1.600M18.500 14.500v6M15.500 17.500h6"/>',
  };
  const EMOJI = ['👍', '❤️', '😂', '🎉', '😮', '🙏'], FORMER = 'Former member', HOLD_MS = 450, GAP_MS = 60 * 60 * 1000, RUN_MS = 10 * 60 * 1000, FILE_MAX = 25 * 1024 * 1024, FILES = 10;
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const store = { get(k, d) { try { const v = localStorage.getItem('gf_msg_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { if (window.gfLeft) return; /* (signed out here: what was written went with it, auth.js) */ try { if (v == null || v === '' || (Array.isArray(v) && !v.length)) localStorage.removeItem('gf_msg_' + k); else localStorage.setItem('gf_msg_' + k, JSON.stringify(v)); } catch (e) { /* full, or none */ } } };

  let call = null, hooks = {}, root = null, side = null, top = null, spot = null, pops = [], menu = null, bar = null, toastEl = null;
  const nil = () => ({ rev: 0, me: '', people: new Map(), chats: [], quiet: null, loaded: false, error: '', open: '', lists: new Map(), pend: [], typing: new Map(), reply: null, edit: null, files: [], find: null, archived: false, mates: [], matesAt: 0, picked: new Map(), said: new Map() });
  let A = { on: false, teams: [], team: '', ...nil() };
  // ── WHAT IS KNOWN ──
  const T = () => A.teams.find((t) => t.id === A.team) || null, P = (uid) => A.people.get(uid) || { uid, name: FORMER, in: false }, nameOf = (uid) => (uid === A.me ? 'You' : P(uid).name || 'Somebody'), chatOf = (id) => A.chats.find((c) => c.id === id) || null, other = (c) => c.people.find((u) => u !== A.me) || '';
  const titleOf = (c) => (c.kind === 'dm' ? P(other(c)).name : c.name), box = (id) => A.lists.get(id) || null, key = (k) => A.me + '_' + A.team + '_' + k;
  const url = (p) => '/messages/' + A.team + p, get = (p, o) => call(url(p), o), post = (p, b) => call(url(p), { method: 'POST', body: JSON.stringify(b || {}) });
  const why = (r) => (r && r.data && r.data.error) || 'That did not go through. Try again.';
  // IN FRONT OF THE PERSON (`seen`). The desktop app's page is never "hidden", not even with its window minimized or behind another program (it keeps
  // watching the chats): there it is the window that has the keyboard. Everything said was read, and nobody was told of anything. (2026-12-31)
  const APP = window.gofartherDesktop, seen = () => (APP ? document.hasFocus() : awake());
  const live = () => A.on && !!A.team, shown = () => !!root && !root.hidden, awake = () => document.visibilityState !== 'hidden', looking = (id) => shown() && seen() && A.open === id && !document.body.classList.contains('cd-set-open');
  const works = () => { const t = T(); return !t || t.works !== false; }, narrow = () => { const w = $('#gfSideWrap'); return !w || getComputedStyle(w).position === 'fixed'; };

  // ── PICTURES AND FILES, asked for with the sign-in and shown from what came ──
  const pics = new Map(); let picsBig = 0; const PICS_MAX = 80e6; // (in letters: the pictures kept for the next time they are shown, those asked for first go first)
  const keepPic = (path, s) => { const was = pics.get(path); picsBig += s.length - (typeof was === 'string' ? was.length : 0); pics.set(path, s); for (const [k, v] of pics) { if (picsBig < PICS_MAX && pics.size <= 1000) break; if (typeof v !== 'string' || k === path) continue; picsBig -= v.length; pics.delete(k); } };
  const dataOf = (b) => new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result || '')); f.onerror = () => ok(''); f.readAsDataURL(b); });
  function pic(path) {
    const had = pics.get(path); if (typeof had === 'string') return had;
    if (!had) pics.set(path, call(path, { file: 'picture' }).then(async (r) => { const s = r && r.blob && /^image\/(png|jpeg|webp|gif)$/.test(r.blob.type) ? await dataOf(r.blob) : '';
      // (No answer, or not now: asked again in a while. That it isn't there is an answer.)
      if (!s && (!r || !r.status || r.status === 429 || r.status >= 500)) return void setTimeout(() => { pics.delete(path); $$('[data-pic]').forEach((el) => { if (el.dataset.pic === path) pic(path); }); }, 5000);
      keepPic(path, s); const stick = atEnd(); $$('[data-pic]').forEach((el) => { if (el.dataset.pic === path) put(el, s); }); if (stick) toEnd(); }).catch(() => pics.delete(path)));
    return '';
  }
  const put = (el, s) => { if (!s) return el.classList.add('is-none'); const i = new Image(); i.alt = el.dataset.alt || ''; i.src = s; el.replaceChildren(i); el.removeAttribute('data-pic'); };
  /** What was just drawn gets its pictures: those that are here at once, the others when they come. */
  const filled = (el) => { for (const x of [...(el.matches('[data-pic]') ? [el] : []), ...el.querySelectorAll('[data-pic]')]) { const s = pic(x.dataset.pic); if (s || pics.get(x.dataset.pic) === '') put(x, s); } return el; };
  const tint = (id) => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 6; return h; };
  const face = (path, letter, id) => '<span class="ms-av' + (id ? ' ms-t' + tint(id) : '') + '"' + (path ? ' data-pic="' + esc(path) + '"' : '') + ' aria-hidden="true">' + esc(letter) + '</span>';
  const first = (n) => ([...String(n || '?').trim()][0] || '?').toUpperCase();
  /** (One's own is gray, where the others have a colour; `lit`: with its colour too.) */
  const avatar = (uid, lit) => { const p = P(uid); return face(p.pic ? '/team/' + A.team + '/photo?uid=' + encodeURIComponent(uid) + '&v=' + p.pic : '', first(p.name), uid === A.me && !lit ? '' : uid); };
  const withDot = (uid) => '<span class="ms-avw">' + avatar(uid) + (P(uid).here && uid !== A.me ? '<i class="ms-here" role="img" aria-label="Online"></i>' : '') + '</span>';
  const mateFace = (m) => '<span class="ms-av ms-mate" aria-hidden="true">' + (window.gloopyHTML ? window.gloopyHTML(24, (m ? m.shape : '') + ' ' + ((m && m.tint) || '')) : 'M') + '</span>', coderFace = () => '<span class="ms-av ms-coder" aria-hidden="true">&lt;/</span>';
  function chatFace(c) {
    if (c.kind === 'dm') return withDot(other(c));
    if (c.pic) return '<span class="ms-avw">' + face(url('/pic/' + c.id) + '?v=' + c.pic, first(c.name), c.id) + '</span>';
    const l = c.people.filter((u) => u !== A.me).slice(0, 2);
    return l.length < 2 ? '<span class="ms-avw">' + face('', first(c.name), c.id) + '</span>' : '<span class="ms-avw ms-two">' + avatar(l[1]) + avatar(l[0]) + '</span>';
  }

  // ── WORDS ──
  const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }, clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = (t) => Math.round((day(Date.now()) - day(t)) / 864e5);
  /** In the list, as in the Mates' (gloopys.js, `short`): now, 9:02, Yest., Mon, Dec 3. */
  const when = (t) => { const n = days(t); return Date.now() - t < 60e3 ? 'now' : n < 1 ? clock(t).replace(/\s?[AP]M$/i, '') : n === 1 ? 'Yest.' : new Date(t).toLocaleDateString([], n < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }); };
  const dated = (t) => { const n = days(t); return (n < 1 ? 'Today' : n === 1 ? 'Yesterday' : new Date(t).toLocaleDateString([], n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long', ...(n > 300 ? { year: 'numeric' } : {}) })) + ' ' + clock(t); };
  const size = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  const plain = (t) => String(t || '').replace(/```[\s\S]*?(```|$)/g, ' code ').replace(/[*`]+/g, '').replace(/\s+/g, ' ').trim(), cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
  const list = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1)), rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), of = (uid) => (uid === A.me ? 'your' : P(uid).name + '’s');
  const spoken = (c) => { const l = c && box(c.id); return l ? [...l.by.values()].filter((m) => m.ai).map((m) => m.ai.name) : []; };
  /** Who can be named in a chat, the longest name first. */
  const names = (c) => [...new Set(['everyone', 'channel', ...(c ? c.people.filter((u) => P(u).in).map((u) => P(u).name) : []), ...A.mates.map((m) => m.name), ...spoken(c)])].filter(Boolean).sort((a, b) => b.length - a.length);
  /** The names of a chat as one pattern, made anew only when they changed; one look for the whole of a drawing (`atNow`). */
  let atNow = null, atKey = '', atRx = null;
  const atOf = (c) => { const l = names(c), k = l.join('\n'); if (k !== atKey) { atKey = k; atRx = new RegExp('(^|[^\\p{L}\\p{N}@])@(' + l.map(rx).join('|') + ')(?![\\p{L}\\p{N}])', 'giu'); } return atRx; };
  /** A message's words: links, @names and code are marked; everything else is only ever text. */
  function words(t, c, ai) {
    const at = atNow || atOf(c);
    const bold = (s) => { let out = '', i = 0; for (const m of s.matchAll(at)) { out += esc(s.slice(i, m.index) + m[1]) + '<b class="ms-at">@' + esc(m[2]) + '</b>'; i = m.index + m[0].length; } out += esc(s.slice(i)); return ai ? out.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/^#{1,4} (.+)$/gm, '<b>$1</b>').replace(/^[-*] /gm, '• ') : out; };
    const links = (s) => s.split(/(https?:\/\/[^\s<>"'`]+)/g).map((x, i) => { if (!(i % 2)) return bold(x); const end = /[.,;:!?)\]]+$/.exec(x), u = end && !(end[0][0] === ')' && x.includes('(')) ? x.slice(0, -end[0].length) : x; return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer nofollow">' + esc(u) + '</a>' + esc(x.slice(u.length)); }).join('');
    return String(t || '').split(/(```[\s\S]*?(?:```|$))/g).map((x, i) => (i % 2 ? '<pre class="ms-code">' + esc(x.replace(/^```(?:[\w+-]{1,20}\n|\n)?/, '').replace(/\n?```$/, '')) + '</pre>' : x.split(/(`[^`\n]+`)/g).map((y, j) => (j % 2 ? '<code>' + esc(y.slice(1, -1)) + '</code>' : links(y))).join(''))).join('').replace(/<\/pre>\n/g, '</pre>').replace(/\n<pre/g, '<pre');
  }
  const onlyEmoji = (t) => /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\s){1,16}$/u.test(t) && /\p{Extended_Pictographic}/u.test(t);
  const what = (m) => (m.deleted ? 'Deleted' : m.text ? plain(m.text) : m.files && m.files.length ? (/^image\//.test(m.files[0].type) ? 'Picture' : m.files[0].name) : m.share ? 'Shared a chat: ' + m.share.title : m.ai ? aiLine(m) : m.note ? noteText(m) : '');
  function noteText(m) {
    const n = m.note, by = nameOf(m.uid), who = list((n.who || []).map((u) => (u === A.me ? 'you' : P(u).name)));
    return { made: by + ' made this group', named: by + ' named it ' + (n.name || ''), pic: by + ' changed the picture', added: by + ' added ' + who, removed: by + ' took ' + who + ' out', left: by + ' left' }[n.what] || '';
  }
  const aiLine = (m) => { const a = m.ai, me = m.uid === A.me; return { working: 'Working on it', wait: 'Busy with something else, then this', needs: 'Waits for you. Open it to answer.', failed: a.error || 'Stopped before it was done' }[a.state] || (a.elsewhere ? (me ? 'Its answer is in your own chat with it.' : 'It answered ' + P(m.uid).name + ' in their own chat.') : 'Done'); };
  /** Under an answer: files of it that did not come along, and how the work goes that the Mate gave to Coder. */
  const aiMore = (m) => { const a = m.ai, me = m.uid === A.me, who = P(m.uid).name; return !['done', 'failed'].includes(a.state) ? [] : [a.left, { working: 'Coder is still working on it.', waits: me ? 'The work waits for you. Open it to answer.' : 'The work waits for ' + who + '.', elsewhere: 'What came of the work is in ' + (me ? 'your' : who + '’s') + ' own chats.' }[a.coder]].filter(Boolean); };
  const from = (m) => (m.ai ? m.ai.name : nameOf(m.uid)), fromLong = (m) => (m.ai ? m.ai.name + ' · ' + (m.uid === A.me ? 'Your Mate' : P(m.uid).name + '’s Mate') : nameOf(m.uid));

  // ── WHAT COMES IN: kept by id, the newest `rev` wins, shown by `n` ──
  /** `n`: how many are unread in its chat, by the server's count (with a message that came by the line). */
  function take(m, n) {
    const l = box(m.chat), c = chatOf(m.chat);
    if (m.nonce && A.pend.some((p) => p.nonce === m.nonce)) done(m.nonce);
    if (l && l.loaded) { const had = l.by.get(m.id), max = l.cut ? Math.max(...[...l.by.values()].map((x) => x.n)) : Infinity; if (had ? m.rev >= had.rev : m.n <= max && (m.n >= l.low || !l.more)) l.by.set(m.id, m); else if (l.late && m.n > max) l.late.push(m); }
    // (Not loaded yet: kept till it is, load puts the two together.)
    else if (l) { const had = l.by.get(m.id); if (!had || m.rev >= had.rev) l.by.set(m.id, m); }
    if (c && (!c.last || m.n > c.last.n || (m.id === c.last.id && m.rev >= c.last.rev))) {
      if (m.kind !== 'note' && !m.deleted && (m.uid !== A.me || m.ai) && m.n > Math.max(c.last ? c.last.n : 0, c.seen[A.me] || 0)) c.unread++;
      c.last = m;
    }
    // (What was read here a moment ago, and is not known there yet, stays read.)
    if (c && n !== undefined && m.n > (c.seen[A.me] || 0)) c.unread = n;
    const t = A.typing.get(m.chat); if (t && !m.ai) t.delete(m.uid);
    // (The same message in the search's list, the line of a reply, an open menu and an open copy of a shared chat.)
    if (A.find) A.find.found = m.deleted ? A.find.found.filter((x) => x.id !== m.id) : A.find.found.map((x) => (x.id === m.id && m.rev >= x.rev ? m : x));
    if (A.reply && A.reply.id === m.id) A.reply = m.deleted ? null : m;
    if (m.deleted && A.edit && A.edit.id === m.id) { endEdit(true); toast('That message was deleted.'); }
    if (m.deleted && menu && menu.id === m.id) shutMenu();
    if (m.deleted || (m.share && m.share.off)) for (const p of pops) if (p.share === m.id) p.gone();
  }
  let leaving = ''; // (the group they are leaving themselves)
  function lists(d) {
    A.me = d.me; A.people = new Map(d.people.map((p) => [p.uid, p])); A.chats = d.chats; A.quiet = d.quiet; A.loaded = true; A.error = '';
    if (A.open && !chatOf(A.open)) { const was = A.open; store.set(key('d_' + was), null); A.lists.delete(A.open); A.open = ''; A.reply = A.edit = null; if (shown()) { if (leaving !== was) toast('You are not in that chat any more.'); address(true); } }
    for (const id of [...A.lists.keys()]) if (!chatOf(id)) { A.lists.delete(id); store.set(key('d_' + id), null); }
    for (const p of A.pend) if (!chatOf(p.chat)) done(p.nonce); // (it can't be sent any more, or shown)
    for (const p of pops.slice()) if (p.again) p.again();
  }
  /** Everything as it is now, with what changed since the last look. */
  function fresh(d) {
    lists(d); const n = new Map(d.chats.map((c) => [c.id, c.unread]));
    if (d.again) { A.lists.clear(); if (A.open) load(A.open); } else for (const m of d.msgs || []) take(m);
    for (const c of A.chats) c.unread = n.get(c.id); // (the lists had counted them already)
    const l = box(A.open); if (l && l.error && !l.loaded) load(A.open); // (it could not be loaded while there was no connection)
    A.rev = d.rev; read(); draw(); flush();
  }
  const sorted = () => [...A.chats].sort((a, b) => (b.last ? b.last.n : 1e15) - (a.last ? a.last.n : 1e15));
  const unread = () => A.chats.filter((c) => c.unread && !c.archived && c.notify !== 'off').reduce((n, c) => n + c.unread, 0);
  async function mates() { if (!live() || Date.now() - A.matesAt < 60000) return; A.matesAt = Date.now(); const team = A.team, r = await get('/mates').catch(() => null); if (team === A.team && r && r.status === 200) { A.mates = r.data.mates; draw(); } }

  // ── THE LINE: a WebSocket; while it is down, a look every few seconds. Both say the last change they have, and get the rest once ──
  const L = { ws: null, up: false, tries: 0, t: 0, poll: 0, pong: 0, beat: 0, old: 0, test: 0 };
  async function connect() {
    clearTimeout(L.t); if (!live() || L.ws || !awake()) return;
    const team = A.team; L.ws = 'asked';
    const r = await call('/messages/' + team + '/ticket', { method: 'POST', body: '{}' }).catch(() => null);
    if (team !== A.team || L.ws !== 'asked') return;
    if (r && r.status === 403) { L.ws = null; return left(why(r), r); }
    if (!r || r.status !== 200 || typeof WebSocket === 'undefined') { L.ws = null; return again(); }
    let ws; try { ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/coder/messages/' + team + '/live', ['gf-messages', r.data.ticket]); } catch (e) { L.ws = null; return again(); }
    L.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', since: A.rev, vis: seen(), chat: shown() ? A.open : '' }));
    ws.onmessage = (e) => { if (L.ws !== ws) return; if (e.data === 'pong') { L.pong = 0; return; } let d; try { d = JSON.parse(e.data); } catch (x) { return; } heard(d); };
    ws.onclose = (e) => { if (L.ws !== ws) return; down(); if (e.code === 4403) return left('You are not in this team any more.'); if (e.code === 4409) { L.tries = 0; return connect(); } again(e.code === 4408); };
  }
  function down() { L.ws = null; L.up = false; clearInterval(L.beat); clearTimeout(L.old); clearTimeout(L.test); L.test = L.pong = 0; drawState(); }
  function again(slow) { clearTimeout(L.t); L.tries++; L.t = setTimeout(connect, slow ? 60000 : Math.min(30000, 700 * 2 ** Math.min(L.tries, 6)) * (0.8 + Math.random() * 0.4)); if (!L.poll) L.poll = setInterval(look, 8000); drawState(); }
  function drop() { const ws = L.ws; L.ws = null; L.up = false; clearTimeout(L.t); clearInterval(L.poll); L.poll = 0; clearInterval(L.beat); clearTimeout(L.old); clearTimeout(L.test); L.test = L.pong = 0; if (ws && ws.close) { try { ws.close(1000); } catch (e) { /* closed */ } } }
  async function look() { if (L.up || !live() || !awake()) return; const team = A.team, r = await get('/changes?since=' + (A.rev || 0)).catch(() => null); if (team !== A.team || L.up || !r) return; if (r.status === 403) return left(why(r), r); if (r.status !== 200) { if (!A.loaded) { A.error = why(r); draw(); } return; } if (!r.data.same) fresh(r.data); }
  /** The chats read again by a pull on a phone (phone-pull.js), the line up or not: whether they came. */
  async function reread() {
    if (!live()) return false; if (!A.loaded) { await start(); return A.loaded ? true : null; }
    const team = A.team, r = await get('/changes?since=' + (A.rev || 0)).catch(() => null); if (team !== A.team) return null;
    if (r && r.status === 403) { left(why(r), r); return null; } if (!r || r.status !== 200) return false;
    if (!r.data.same) fresh(r.data); if (!L.up) { L.tries = 0; connect(); } return true;
  }
  /** Back from sleep, or on the network again: a line that died with nobody told is found out now, not by the next "ping". */
  function probe() { const ws = L.ws; if (!L.up || !ws || L.test) return; L.pong = 1; try { ws.send('ping'); } catch (e) { /* closing */ } L.test = setTimeout(() => { L.test = 0; if (L.ws !== ws || !L.pong) return; down(); try { ws.close(); } catch (e) { /* gone */ } connect(); }, 4000); }
  const tellLine = (o) => { if (L.up && L.ws && L.ws.readyState === 1) { try { L.ws.send(JSON.stringify(o)); return true; } catch (e) { /* closing */ } } return false; };
  const here = () => { tellLine({ t: 'at', vis: seen(), chat: shown() ? A.open : '' }); };
  function heard(d) {
    if (d.t === 'hello') {
      L.up = true; L.tries = 0; clearInterval(L.poll); L.poll = 0; clearInterval(L.beat); clearTimeout(L.old);
      // (The server says nothing more on a line after ten minutes: a new one is taken before that.)
      L.old = setTimeout(() => { const ws = L.ws; down(); try { ws.close(1000); } catch (e) { /* gone */ } connect(); }, 9 * 60000);
      L.beat = setInterval(() => { if (L.pong) { const ws = L.ws; down(); try { ws.close(); } catch (e) { /* gone */ } return connect(); } L.pong = 1; try { L.ws.send('ping'); } catch (e) { /* closing */ } }, 25000);
      return fresh(d);
    }
    if (d.t === 'lists') { lists(d); read(); return draw(); }
    if (d.t === 'msg') { take(d.m, d.unread); A.rev = Math.max(A.rev, d.rev); if (d.tell && !looking(d.m.chat)) ring(d.m); read(); return draw(); }
    if (d.t === 'read') { const c = chatOf(d.chat); A.rev = Math.max(A.rev, d.rev); if (c) { c.seen[d.uid] = Math.max(c.seen[d.uid] || 0, d.n); if (d.uid === A.me && (!c.last || d.n >= c.last.n)) c.unread = 0; draw(); } return; }
    if (d.t === 'here') { const p = A.people.get(d.uid); if (p) { p.here = d.on; if (shown()) { drawSide(); drawWho(); for (const x of pops.slice()) if (x.again) x.again(); } } return; }
    if (d.t === 'typing') { const m = A.typing.get(d.chat) || new Map(); m.set(d.uid, Date.now() + 5000); A.typing.set(d.chat, m); drawTyping(); setTimeout(() => drawTyping(), 5100); }
  }
  /** Out of the team, or it is gone. */
  function left(text, r) {
    // (Still in it, but not with this sign-in: the company's own, or two steps. Nothing stays on the page; team.js says what to do, and Try again asks anew.)
    const team = A.team, stays = r && r.data && r.data.place && !['gone', 'off'].includes(r.data.place);
    drop(); shutMenu(); pops.slice().forEach((p) => p.shut(true)); A = { on: A.on, teams: stays ? A.teams : A.teams.filter((t) => t.id !== team), team: stays ? team : '', ...nil(), error: text }; pics.clear(); picsBig = 0; if (window.gfTeam) window.gfTeam.load(); if (shown()) address(true); drawAll(); drawSpot(); }

  // ── OPENING A CHAT ──
  async function load(id, o = {}) {
    let l = box(id); if (!l || o.around || o.anew) { l = { by: new Map(), loaded: false, more: false, cut: false, low: 0, error: '' }; A.lists.set(id, l); }
    if (l.busy) return; l.busy = true; l.error = ''; l.late = o.after ? [] : null; const team = A.team; if (!l.loaded) draw();
    const r = await get('/chat?id=' + encodeURIComponent(id) + (o.before ? '&before=' + o.before : o.after ? '&after=' + o.after : o.around ? '&around=' + encodeURIComponent(o.around) : '')).catch(() => null);
    l.busy = false; if (team !== A.team || A.lists.get(id) !== l) return;
    if (!r || r.status !== 200) { l.error = r && r.data && r.data.error ? r.data.error : 'These messages could not be loaded.'; return draw(); }
    // (What came by the line while this was asked is newer: it stays.)
    for (const m of r.data.msgs) { const had = l.by.get(m.id); if (!had || had.rev <= m.rev) l.by.set(m.id, m); }
    // (Read on to the last one: what came by the line meanwhile is after it.)
    if (l.late && !r.data.cut) for (const m of l.late) { const had = l.by.get(m.id); if (!had || had.rev <= m.rev) l.by.set(m.id, m); } l.late = null;
    // (But not an older one that changed meanwhile: there would be a gap after it.)
    if (!l.loaded && r.data.msgs.length) { const ns = r.data.msgs.map((m) => m.n), lo = r.data.more ? Math.min(...ns) : 0, hi = r.data.cut ? Math.max(...ns) : Infinity; for (const m of [...l.by.values()]) if (m.n < lo || m.n > hi) l.by.delete(m.id); }
    l.loaded = true; if (!o.after) l.more = r.data.more; if (!o.before) l.cut = !!r.data.cut; l.low = l.by.size ? Math.min(...[...l.by.values()].map((m) => m.n)) : 0;
    const d = !A.reply && id === A.open && store.get(key('d_' + id), null); if (d && d.reply && l.by.get(d.reply)) A.reply = l.by.get(d.reply);
    const el = $('.ms-log'), was = el && o.before ? el.scrollHeight - el.scrollTop : 0, top = el && o.after ? el.scrollTop : 0;
    draw(); if (o.before && el) el.scrollTop = el.scrollHeight - was; else if (o.after) { if (el && A.open === id) el.scrollTop = top; } else if (o.around) flash(o.around); else if (A.open === id) toEnd();
    // (Something may have changed between this answer and the line: asked once more.)
    if (r.data.rev > A.rev && !L.up) look(); read();
  }
  function openChat(id, o = {}) {
    if (!chatOf(id)) return; saveDraft(); if (toastEl && toastEl._chat === id) toastEl.remove(); // (What it told of is open now: on a phone it lay over the way back and the chat's name.)
    if (A.open !== id || o.around) shutMenu(); // (The chat already open, asked for again as the page loads: a menu just opened stays. 2026-12-30.)
    if (A.open !== id) { A.open = id; A.reply = A.edit = null; A.files = held.get(id) || []; A.picked = new Map(); const d = store.get(key('d_' + id), null); drawAll(); const t = $('#msIn'), l = box(id); if (t) { t.value = (d && d.text) || ''; if (d && d.mates) A.picked = new Map(d.mates); if (d && d.reply && l && l.by.get(d.reply)) A.reply = l.by.get(d.reply); grow(); } }
    const l = box(id); if (!l || !l.loaded || o.around || l.cut) load(id, o); else { draw(); toEnd(); }
    address(o.replace); here(); read(); mates(); if (!touch()) focusBox();
  }
  const touch = () => matchMedia('(pointer: coarse)').matches, focusBox = () => { const t = $('#msIn'); if (t) t.focus({ preventScroll: true }); };
  function address(replace) { if (!shown()) return; const to = '/messages' + (A.team ? '?team=' + A.team + (A.open || want ? '&c=' + (A.open || want) : '') : ''); if (location.pathname + location.search !== to) history[replace ? 'replaceState' : 'pushState']({ gfMsg: 1 }, '', to); }
  const atEnd = () => { const el = $('.ms-log'); return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 60; }, toEnd = () => { const el = $('.ms-log'); if (el) el.scrollTop = el.scrollHeight; };
  function flash(id) { const el = $$('[data-m]').find((x) => x.dataset.m === id); if (!el) return; el.scrollIntoView({ block: 'center' }); el.classList.add('is-found'); setTimeout(() => el.classList.remove('is-found'), 2100); }
  let readT = 0; const toRead = new Map();
  /** What is on the screen is read, once it is the last of it. */
  function read() {
    const c = chatOf(A.open), l = c && box(c.id); if (!c || !l || !l.loaded || l.cut || !looking(c.id) || !atEnd()) return;
    const n = Math.max(0, ...[...l.by.values()].map((m) => m.n)); c.unread = 0; if (n <= (c.seen[A.me] || 0)) return;
    c.seen[A.me] = n; toRead.set(c.id, n); clearTimeout(readT); readT = setTimeout(() => { for (const [chat, k] of toRead) post('/read', { chat, n: k }).catch(() => {}); toRead.clear(); }, 250);
  }

  // ── WRITING: shown at once, sent one after the other, each with its own number, so one sent twice is there once ──
  /** What waits to be sent, kept in this browser. Another of its pages keeps its own in the same list: each takes out only what it knows to be over. Refused stays refused, for its writer to send again. */
  const over = new Set(), keepPend = () => { const mine = A.pend.map(({ off, ...p }) => p), has = new Set(mine.map((p) => p.nonce)); store.set(key('p'), [...store.get(key('p'), []).filter((p) => !has.has(p.nonce) && !over.has(p.nonce)), ...mine].sort((a, b) => a.at - b.at)); };
  const done = (n) => { over.add(n); A.pend = A.pend.filter((p) => p.nonce !== n); keepPend(); };
  const nonce = () => 'n' + Date.now().toString(36) + '-' + [...crypto.getRandomValues(new Uint8Array(9))].map((x) => (x % 36).toString(36)).join('');
  const held = new Map(); // (each chat's attached files, while the page is open)
  function saveDraft() { if (A.open) held.set(A.open, A.files); const t = $('#msIn'); if (!t || !A.open || A.edit) return; const k = key('d_' + A.open), l = A.lists.get(A.open), re = A.reply ? A.reply.id : l && l.loaded ? '' : (store.get(k, null) || {}).reply || ''; store.set(k, t.value.trim() || re ? { text: t.value, reply: re, ...(A.picked.size ? { mates: [...A.picked] } : {}) } : null); } // (its messages not here yet: what the draft answers is kept as it was)
  const bare = (t) => t.replace(/```[\s\S]*?(```|$)|`[^`\n]*`/g, ' '), hasAt = (t, n) => new RegExp('(^|[^\\p{L}\\p{N}@])@' + rx(n) + '(?![\\p{L}\\p{N}])', 'iu').test(bare(t));
  /** The Mates picked from the list that a text still names: of two with one name the one picked last, as many as the name stands there. */
  const chosen = (t) => { const out = []; for (const n of new Set(A.picked.values())) { const k = [...bare(t).matchAll(new RegExp('(^|[^\\p{L}\\p{N}@])@' + rx(n) + '(?![\\p{L}\\p{N}])', 'giu'))].length; if (k) out.push(...[...A.picked].filter(([, x]) => x === n).slice(-k).map(([id]) => id)); } return out; };
  /** Their Mates that a text calls (what the server will do: src/messages-ai.mjs `called`). */
  function calls(t) { const c = chatOf(A.open); if (!c || !t.includes('@')) return []; const ppl = new Set(c.people.map((u) => P(u).name.toLowerCase())), own = chosen(t); let left = bare(t); const out = []; for (const m of [...A.mates].sort((a, b) => b.name.length - a.name.length)) if (!m.local && hasAt(left, m.name) && (own.includes(m.id) || (!ppl.has(m.name.toLowerCase()) && A.mates.filter((x) => x.name === m.name).length === 1))) { out.push(m); left = left.replace(new RegExp('@' + rx(m.name), 'giu'), ' '); } return out.slice(0, 3); }
  const QUIET = { theirs: (q) => q.name + ' is ' + of(q.uid) + ' Mate. Only ' + P(q.uid).name + ' can ask it.', two: (q) => 'You have two Mates called ' + q.name + '. Type @ and pick one.', local: (q) => q.name + ' works on your computer, so it can’t be asked from here yet.', many: (q) => q.name + ' was not asked: one message goes to three Mates at most.' };
  async function submit() {
    const t = $('#msIn'), c = chatOf(A.open); if (!t || !c) return; const text = t.value.trim(); noPick();
    if (A.edit) {
      const m = A.edit; if (m.saving || (!text && !(m.files || []).length)) return; m.saving = true; const r = await post('/edit', { id: m.id, text, ver: m.ver }).catch(() => null); m.saving = false;
      if (r && r.data && r.data.m) take(r.data.m);
      // (Another chat was opened meanwhile: what is written there stays.)
      if (A.edit !== m) { if (!r || r.status !== 200) toast(why(r)); return draw(); }
      if (!r || r.status !== 200) { if (r && r.status === 409 && r.data.m) A.edit = r.data.m; /* (the line over the box shows how it is now; what was typed stays, and goes over it when sent again) */ toast(why(r)); return draw(); }
      return endEdit();
    }
    if (A.files.some((f) => f.busy)) return toast('Wait for the files to finish.');
    const files = A.files.filter((f) => f.id); if (!text && !files.length) return;
    if (text.length > 8000) return toast('That message is too long. Send it as a file, or in parts.');
    A.pend.push({ nonce: nonce(), chat: c.id, text, at: Date.now(), mates: chosen(text), reply: A.reply ? A.reply.id : '', quote: A.reply ? { id: A.reply.id, uid: A.reply.uid, ai: A.reply.ai && A.reply.ai.name, text: what(A.reply).slice(0, 200) } : null, files: files.map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, w: f.w, h: f.h })) });
    keepPend(); t.value = ''; A.files = []; A.reply = null; A.picked = new Map(); store.set(key('d_' + c.id), null); grow(); const l = box(c.id); if (l && l.cut) load(c.id, { anew: true }); draw(); toEnd(); flush();
  }
  let sending = false;
  async function flush() {
    if (sending || !live()) return; sending = true; const team = A.team;
    try {
      for (let p; team === A.team && (p = A.pend.find((x) => !x.err));) {
        const r = await post('/send', { chat: p.chat, text: p.text, nonce: p.nonce, ...((p.mates || []).length ? { mates: p.mates } : {}), ...(p.reply ? { reply: p.reply } : {}), ...(p.files.length ? { files: p.files.map((f) => f.id) } : {}) }).catch(() => null);
        if (team !== A.team) return;
        if (r && r.status === 200) { done(p.nonce); if (r.data.quiet) A.said.set(r.data.m.id, r.data.quiet.map((q) => QUIET[q.why](q)).join(' ')); take(r.data.m); (r.data.ais || []).forEach(take); }
        // (No answer: it stays, and goes again by itself once there is a connection. Refused: it says why, and waits for you.)
        // (Too many in one minute, as after a while offline: the rest wait their turn, in order, and go by themselves too.)
        else if (!r || !r.status || r.status >= 500 || (r.data && r.data.why === 'slow')) { p.off = true; keepPend(); draw(); clearTimeout(flushT); flushT = setTimeout(flush, 10000); return; } else p.err = why(r);
        const stick = atEnd(); keepPend(); draw(); if (stick) toEnd();
      }
    } finally { sending = false; }
  }
  let flushT = 0;
  function endEdit(still) { A.edit = null; const d = store.get(key('d_' + A.open), null), t = $('#msIn'); if (t) { t.value = (d && d.text) || ''; grow(); } if (still === true) return; draw(); focusBox(); }
  const grow = () => { const t = $('#msIn'); if (t) { t.style.height = ''; if (t.value) t.style.height = Math.min(180, t.scrollHeight) + 'px'; /* (empty: one line, however long the words shown in it are) */ } drawBox(); };
  let typed = 0;
  const typing = () => { if (!A.edit && Date.now() - typed > 3000 && tellLine({ t: 'typing', chat: A.open })) typed = Date.now(); };
  /** A file with its name before its bytes, as the server takes it: a name in an address or a header would stand in its logs. */
  const named = (f, name) => { const n = new TextEncoder().encode(name.slice(0, 1000)); return new Blob([new Uint8Array([n.length >> 8, n.length & 255]), n, f]); };
  async function attach(fl) {
    const c = chatOf(A.open), mine = A.files; if (!c || $('#msIn').disabled) return; if (A.edit) return toast('Finish or stop your edit first. Files go with a new message.');
    for (const f of [...fl]) {
      if (mine.length >= FILES) { toast('At most ' + FILES + ' files with one message.'); break; }
      if (f.size > FILE_MAX) { toast(f.name + ' is over 25 MB.'); continue; } if (!f.size) { toast(f.name + ' is empty.'); continue; }
      const x = { name: f.name || 'picture.png', size: f.size, type: '', busy: true }; mine.push(x); drawBox();
      (async () => {
        let wh = ''; if (/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { x.src = await dataOf(f); const im = new Image(); await new Promise((ok) => { im.onload = im.onerror = ok; im.src = x.src; }); if (im.naturalWidth) wh = '&w=' + im.naturalWidth + '&h=' + im.naturalHeight; }
        drawBox(); const r = await get('/files?chat=' + encodeURIComponent(c.id) + wh, { method: 'POST', raw: named(f, x.name) }).catch(() => null); x.busy = false;
        if (r && r.status === 200) { Object.assign(x, r.data.file); if (x.src) keepPic(url('/files/' + x.id), x.src); } else { if (mine.includes(x)) mine.splice(mine.indexOf(x), 1); toast(why(r)); }
        drawBox();
      })();
    }
  }
  /** Which messages an ask takes along: the ones it replies to, up the line. */
  const along = () => { const l = box(A.open); let n = 0; for (let m = A.reply; m && n < 20; m = m.reply && l && l.by.get(m.reply.id)) n++; return n; };

  // ── DRAWING ── (in the Mates' chats' look, 2026-12-31: gloopys.css and mate-groups.css have the pill, the windows, the tiles and the menus)
  const btn = (act, icon, label) => '<button type="button" class="gls-ib" data-a="' + act + '" aria-label="' + esc(label) + '" data-tip="' + esc(label) + '">' + svg(I[icon]) + '</button>';
  function shell() {
    const el = (tag, id, cls) => { const x = document.createElement(tag); x.id = id; x.className = 'ms ' + cls; return x; };
    root = el('section', 'gfMessages', 'gf-app'); root.hidden = true; root.setAttribute('aria-label', 'Messages'); root.innerHTML = '<div class="ms-main"></div>';
    side = el('div', 'gfMsgSide', 'ms-side'); side.innerHTML = '<div class="ms-h"><button type="button" class="ms-bars" data-a="bars" aria-label="Menu">' + svg(I.bars) + '</button><h1>Messages</h1></div><div class="ms-find"><label>' + svg(I.find, 17) + '<input id="msFind" type="search" placeholder="Search" aria-label="Search messages" maxlength="100" autocomplete="off"></label><button type="button" class="ms-fx" data-a="endfind" aria-label="End the search" hidden>' + svg(I.x, 14, 2.4) + '</button></div><div class="ms-list"></div>';
    top = el('div', 'gfMsgTop', 'ms-top0'); $('#gfShell').append(root); document.body.append(top); wire(); settle();
    addB = document.createElement('button'); addB.type = 'button'; addB.id = 'msNew'; addB.className = 'gf-rb'; addB.dataset.tip = 'New chat or group'; addB.setAttribute('aria-label', 'New chat or group'); addB.setAttribute('aria-haspopup', 'menu'); addB.setAttribute('aria-expanded', 'false'); addB.innerHTML = svg(I.plus, 22, 1.9); addB.onclick = () => { noPick(); plus(addB); };
    setInterval(() => { if (A.loaded && shown() && !document.hidden) drawSide(); }, 20000); // ("now" is a time after a minute, today is yesterday after midnight)
    if ($('#gfTopRight')) new MutationObserver(() => drawAdd()).observe($('#gfTopRight'), { childList: true }); // (Mates and Coder put theirs in place of what is there)
  }
  /** The phone layout (phone-view.js): the list is its left side, over the whole screen, with the places under it. That side is "open" while no chat is. */
  const phone = () => !!(window.gfPhoneUI && window.gfPhoneUI.on()), phoneSide = () => { if (shown() && phone()) document.body.classList.toggle('gf-side-open', !A.open); };
  /** The list is the sidebar's; where the sidebar slides in over the page (a phone), it is the first screen. */
  function settle() { if (!root) return; const n = narrow(), at = n && !phone() ? root : $('.gf-col'); phoneSide(); document.documentElement.classList.toggle('gf-msg-narrow', n); if (side.parentNode !== at) { if (at === root) root.prepend(side); else at.insertBefore(side, $('#gfUpd', at)); } if (shown()) draw(); }
  const row = (o) => '<button type="button" class="ms-row' + (o.on ? ' is-on' : '') + (o.cls || '') + '"' + o.attr + (o.on ? ' aria-current="true"' : '') + '>' + o.face + '<span class="ms-rt"><span class="ms-r1"><b>' + esc(o.name) + '</b>' + (o.at ? '<time>' + when(o.at) + '</time>' : '') + '</span><span class="ms-r2"><span>' + o.line + '</span>' + (o.n ? '<i class="ms-n" aria-label="' + o.n + ' unread">' + (o.n > 99 ? '99+' : o.n) + '</i>' : '') + '</span></span></button>';
  function rowHTML(c) {
    const m = c.last, p = A.pend.filter((x) => x.chat === c.id).at(-1), d = c.id !== A.open && store.get(key('d_' + c.id), null), t = typists(c.id);
    const line = t.length ? '<em>' + esc(c.kind === 'dm' ? 'typing…' : P(t[0]).name + ' is typing…') + '</em>' : d && d.text.trim() ? '<em>Draft:</em> ' + esc(cut(plain(d.text), 60)) : p ? 'You: ' + esc(cut(plain(p.text) || 'File', 60)) : !m ? 'Say hello' : esc(cut(whose(m, c) + what(m), 80));
    return row({ on: c.id === A.open && !(A.find && A.find.at), cls: c.unread ? ' is-new' : '', attr: ' data-c="' + esc(c.id) + '"', face: chatFace(c), name: titleOf(c), at: m && m.at, line, n: c.unread });
  }
  const whose = (m, c) => (m.kind === 'note' ? '' : m.ai ? m.ai.name + ': ' : m.uid === A.me ? 'You: ' : c.kind === 'dm' ? '' : nameOf(m.uid) + ': ');
  /** A message that was found: its chat, who said it and when, and the word, marked. (Found by a file's name: that name.) */
  function hitHTML(m, q) {
    const c = chatOf(m.chat), has = (t) => t.toLowerCase().includes(q.toLowerCase()), f = (m.files || []).find((x) => has(x.name)), t = plain(m.text), w = !has(t) && f ? f.name : t || what(m), by = whose(m, c), i = w.toLowerCase().indexOf(q.toLowerCase()), from = by.length + i + q.length > 26 ? w.lastIndexOf(' ', Math.max(0, i - 8)) + 1 : 0;
    const line = (from ? '…' : '') + cut(w.slice(from), 90);
    return row({ on: A.find.at === m.id, attr: ' data-c="' + esc(m.chat) + '" data-to="' + esc(m.id) + '"', face: chatFace(c), name: titleOf(c), at: m.at, line: esc(by) + line.split(new RegExp('(' + rx(q) + ')', 'gi')).map((x, k) => (k % 2 ? '<mark>' + esc(x) + '</mark>' : esc(x))).join('') });
  }
  const set = (el, h) => { if (el && el._h !== h) { el.innerHTML = h; el._h = h; filled(el); return true; } return false; };
  /**
   * DRAWN AGAIN PIECE BY PIECE (2026-12-31). `l`: [key, html] in order, each one element. Only a piece that changed is made anew: the rest keeps
   * the keyboard's place, words selected in it and the buttons under the pointer, a screen reader is not read the whole chat again, and a chat of
   * thousands of messages does not stand still at each new one. → whether anything changed.
   */
  function patch(el, l) {
    let changed = !el._l; if (!el._l) el.textContent = ''; const had = el._l || new Map(), now = new Map(), t = document.createElement('template'), on = document.activeElement, stops = (x) => [x, ...x.querySelectorAll('button:not(.ms-bar),a')];
    for (const [k, h] of l) {
      const was = had.get(k); if (was && was.h === h) { now.set(k, was); continue; }
      t.innerHTML = h; const x = filled(t.content.firstElementChild), at = was && was.el.contains(on) ? Math.max(0, stops(was.el).indexOf(on)) : -1; changed = true; now.set(k, { h, el: x });
      if (was) { was.el.replaceWith(x); if (at >= 0) (stops(x)[at] || x).focus({ preventScroll: true }); }
    }
    for (const [k, x] of had) if (!now.has(k)) { x.el.remove(); changed = true; }
    let at = el.firstChild; for (const { el: x } of now.values()) if (x === at) at = at.nextSibling; else { el.insertBefore(x, at); changed = true; }
    el._l = now; return changed;
  }
  /** Nobody else is in the team yet, and who looks is the one who can invite them. */
  const alone = () => P(A.me).role === 'owner' && !team().length;
  /** No chat was begun yet: said where the chats would be on a phone, in the middle of the page on a computer. */
  const noneYet = () => (alone() ? '<div class="ms-empty is-invite"><div class="ms-three" aria-hidden="true">' + avatar(A.me, true) + ('<span class="ms-av is-no">' + svg(I.plus, 20) + '</span>').repeat(2) + '</div><h2>Invite your team</h2><p>Once they join, you can message each other here and bring in your Mates with @.</p><button type="button" class="ms-go" data-a="invite">Invite people</button></div>' : '<div class="ms-empty"><h2>No chats yet</h2><p>Press + to start one</p></div>');
  function drawSide() {
    const el = $('.ms-list'); if (!el) return; const few = A.loaded && !A.chats.length;
    side.classList.toggle('is-none', !A.team || (few && (!phone() || alone()))); $('.ms-fx').hidden = !A.find; // (nothing to look in: no search)
    if (A.find && A.find.q.trim().length > 1) {
      const f = A.find, q = f.q.trim(), ppl = [...A.chats].filter((c) => titleOf(c).toLowerCase().includes(q.toLowerCase()));
      return patch(el, [...ppl.map((c) => [c.id, rowHTML(c)]), ...(f.busy ? [['busy', '<p class="ms-none">Searching…</p>']] : f.error ? [['err', '<p class="ms-none">' + esc(f.error) + '</p>']] : !f.found.length ? (ppl.length ? [] : [['none', '<p class="ms-none">Nothing with “' + esc(q) + '”.</p>']]) : f.found.filter((m) => chatOf(m.chat)).map((m) => ['hit ' + m.id, hitHTML(m, q)])), ...(f.more && !f.busy ? [['more', '<button type="button" class="ms-link" data-a="findmore">Show older</button>']] : [])]);
    }
    const l = sorted(), on = l.filter((c) => !c.archived), off = l.filter((c) => c.archived);
    const one = (c) => [c.id, rowHTML(c)];
    patch(el, !A.team ? [] : !A.loaded ? (A.error ? [['err', '<p class="ms-none">' + esc(A.error) + '</p>'], ['retry', '<button type="button" class="ms-link" data-a="retry">Try again</button>']] : [['sk', '<div class="ms-sk" role="status" aria-label="Loading">' + '<i></i>'.repeat(5) + '</div>']]) : few ? (narrow() ? [['none', noneYet()]] : []) : [...on.map(one), ...(off.length ? [['archived', '<button type="button" class="ms-link" data-a="archived" aria-expanded="' + A.archived + '">' + (A.archived ? 'Hide archived' : 'Archived (' + off.length + ')') + '</button>'], ...(A.archived ? off.map(one) : [])] : [])]);
  }
  const typists = (id) => [...(A.typing.get(id) || [])].filter(([u, t]) => t > Date.now() && u !== A.me).map(([u]) => u);
  // (The admin, and Premium seats where the admin says so, may look at a teammate's Messages: said wherever who reads this is said.)
  const others = (c) => { const m = T() || {}; return m.readBy === 'premium' ? ', your team’s admin and Premium seats' : c.people.some((u) => P(u).role === 'owner') ? '' : ' and your team’s admin'; };
  const privacy = (c) => (c.kind === 'dm' ? 'You two' : 'This group') + others(c) + ' can read this';
  /** Under the name: whether they are here, or what they do; who is in a group, or how many on a phone. */
  function headSub(c) {
    if (c.kind === 'dm') { const p = P(other(c)); return esc(!p.in ? 'Not in the team any more' : p.here ? 'Online' : p.does || ''); }
    const l = c.people.filter((u) => P(u).in), n = l.length; return '<span class="is-web">' + esc(['You', ...l.filter((u) => u !== A.me).slice(0, 6).map((u) => P(u).name)].join(', ') + (n > 7 ? ' and ' + (n - 7) + ' more' : '')) + '</span><span class="is-ph">' + many(n) + '</span>';
  }
  const many = (n) => (n === 1 ? '1 person' : n + ' people');
  const mainHTML = (c) => '<header class="ms-top"><button type="button" class="gf-rb ph-bk ms-tolist" data-a="list" aria-label="Back to Messages"></button><button type="button" class="gls-chip ms-who" data-a="details" aria-haspopup="dialog"></button></header><div class="ms-log" role="log" aria-label="' + esc(titleOf(c)) + '" tabindex="0"></div><div class="ms-foot"><div class="ms-state" role="status"></div><div class="ms-over"></div><div class="mg-at ms-names cd-mention" id="msNames" role="listbox" aria-label="People and your Mates" hidden></div><form class="ms-box"><button type="button" class="ms-rb" data-a="plus" aria-label="Add">' + svg(I.plus) + '</button><textarea id="msIn" rows="1" maxlength="16000" aria-label="Message" aria-autocomplete="list" aria-haspopup="listbox" aria-controls="msNames"></textarea><button type="submit" class="ms-send" aria-label="Send" disabled>' + svg(I.send, 17, 2.2) + '</button></form><input type="file" id="msFile" multiple hidden></div>';
  /** The whole of the right side, for another chat. */
  function drawAll() { if (!root) return; const c = chatOf(A.open), m = $('.ms-main'); document.documentElement.classList.toggle('gf-msg-chat', !!c); phoneSide(); hideBar(); pops.filter((p) => p.chat && p.chat !== A.open).forEach((p) => p.shut(true)); m._for = c ? c.id : ''; m._h = null; if (c) m.innerHTML = mainHTML(c); noPick(); draw(); }
  /** THE +, at the top right of the side menu, where Mates and Coder have theirs (each is there only in its own place); where that menu slides in, over the list. (A phone has its own there: phone-view.js.) */
  let addB = null;
  function drawAdd() {
    if (!addB) return; const at = !shown() || !A.team || !A.loaded || phone() ? null : narrow() ? $('.ms-h') : $('#gfTopRight');
    if (!at) addB.remove(); else if (addB.parentNode !== at) at.append(addB);
  }
  function draw() {
    drawSpot(); if (!shown()) return;
    const c = chatOf(A.open), m = $('.ms-main'); if ((c ? c.id : '') !== m._for) return drawAll();
    drawSide(); drawAdd();
    if (!c) return void set(m, A.loaded && A.team && !A.chats.length ? noneYet() : '<div class="ms-empty">' + (!A.team ? svg(I.people, 30) + '<h2>' + esc(A.error || 'Messages are for teams') + '</h2><p>' + (A.error ? 'What you wrote stays with the people you wrote to.' : 'When you are in a team, its people can write to each other here.') + '</p>' : !A.loaded ? '' : '<p>Pick a chat to read it.</p>') + '</div>');
    const o = c.kind === 'dm' ? P(other(c)) : null;
    drawWho();
    const stick = atEnd(); if (drawLog(c)) { if (stick) toEnd(); if (window.gfMotion) window.gfMotion.said(root, c.id, $('.ms-log')); } drawState(); drawBox(); drawTyping(true);
    const t = $('#msIn'), no = !works() || (o && !o.in); t.disabled = $('.ms-box [data-a="plus"]').disabled = no; $('.ms-box').classList.toggle('is-off', no); t.placeholder = !works() ? 'This team is read only until its admin pays' : o && !o.in ? o.name + ' is not in this team any more' : 'Message ' + titleOf(c) + (!o && A.mates.some((x) => !x.local) ? ', or @ a Mate' : '');
  }
  function drawWho() {
    const c = chatOf(A.open), b = $('.ms-who'), k = $('.ms-tolist'); if (!c || !b) return; const sub = headSub(c), n = A.chats.filter((x) => x.id !== c.id && x.unread && !x.archived && x.notify !== 'off').length;
    set(b, chatFace(c) + '<span><b>' + esc(titleOf(c)) + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '<span class="gls-sr-only">Chat settings</span></span>');
    set(k, phone() ? window.gfPhoneUI.pill(n) : svg(I.back, 22)); k.setAttribute('aria-label', 'Back to Messages' + (n ? ', ' + n + ' other chat' + (n === 1 ? ' has' : 's have') + ' something new' : ''));
  }
  function drawState() { const el = $('.ms-state'); if (el) set(el, !L.up && L.tries > 1 && A.loaded ? '<span class="ms-off">' + (navigator.onLine === false ? 'You are offline. What you write is sent when you are back.' : 'Connecting…') + '</span>' : ''); }
  const DOTS = (t) => '<div class="mg-dotsb" aria-hidden="true"><i></i><i></i><i></i></div><span class="gls-sr-only">' + esc(t) + '</span>';
  /** Somebody writes: their face and the dots, where what they write will stand; over them the names, in a group. */
  function drawTyping(only) {
    const el = $('.ms-typing'), u = typists(A.open), c = chatOf(A.open), t = u.map((x) => P(x).name), stick = atEnd();
    if (el && c) { set(el, !u.length ? '' : '<div class="ms-m is-top">' + (c.kind === 'dm' ? '' : '<span class="ms-name">' + esc(t.length > 2 ? 'Several people' : list(t)) + '</span>') + '<span class="ms-face">' + avatar(u[0]) + '</span><div class="ms-in"><div class="ms-bs"><div class="ms-b">' + DOTS(t.length > 2 ? 'Several people are typing' : list(t) + (t.length > 1 ? ' are' : ' is') + ' typing') + '</div></div></div></div>'); if (stick) toEnd(); }
    if (only !== true && shown()) drawSide();
  }
  function quoteHTML(q) { const who = q.ai || (q.uid ? nameOf(q.uid) : ''), t = q.gone === 'early' ? 'From before you were here' : q.gone ? 'A deleted message' : cut(plain(q.text), 140) || (q.ai ? '' : 'File'); return '<button type="button" class="ms-q"' + (q.id && !q.gone ? ' data-jump="' + esc(q.id) + '"' : ' disabled') + '>' + (who && !q.gone ? '<b>' + esc(who) + '</b>' : '') + '<span>' + esc(t) + '</span></button>'; }
  const cardHTML = (icon, name, small, attr) => '<' + (attr ? 'button type="button"' : 'div') + ' class="ms-card"' + (attr || '') + '><i>' + svg(I[icon], 20) + '</i><span><b>' + esc(name) + '</b><small>' + esc(small) + '</small></span></' + (attr ? 'button' : 'div') + '>';
  function filesHTML(l) {
    return (l || []).map((f) => {
      const p = url('/files/' + f.id); if (!/^image\//.test(f.type)) return cardHTML('file', f.name, size(f.size), ' data-save="' + esc(f.id) + '" data-name="' + esc(f.name) + '" title="' + esc(f.name) + '"');
      const w = Number(f.w) || 240, h = Number(f.h) || 180, k = Math.min(1, (phone() ? 250 : 280) / w, 320 / h); return '<button type="button" class="ms-pic" data-see="' + esc(f.id) + '" data-name="' + esc(f.name) + '" aria-label="Open ' + esc(f.name) + '" style="width:' + Math.max(48, Math.round(w * k)) + 'px;aspect-ratio:' + w + '/' + h + '" data-pic="' + esc(p) + '"></button>';
    }).join('');
  }
  /** What a Mate, or Coder, says in the chat: its answer, the dots while it works, or how it stands. */
  function aiSays(m, c) { const a = m.ai; return a.state === 'done' && m.text ? '<div class="ms-tx">' + words(m.text, c, true) + '</div>' : a.state === 'working' ? DOTS(aiLine(m)) : '<div class="ms-tx' + (a.state === 'failed' ? ' is-bad' : a.state === 'wait' || a.elsewhere ? ' is-dim' : '') + '">' + esc(aiLine(m)) + '</div>'; }
  /** Under it: what is only in its own chat, how its work goes on, its pages; and the way to that chat, for its owner. */
  function aiUnder(m) {
    const a = m.ai, me = m.uid === A.me; return [...(a.state === 'done' && m.text && a.more ? [me ? 'Open it for the rest.' : 'The rest is in ' + P(m.uid).name + '’s own chat with it.'] : []), ...aiMore(m)].map((t) => '<div class="ms-dim">' + esc(t) + '</div>').join('') + (a.pages || []).filter((p) => /^https?:\/\//.test(p.link)).map((p) => '<a class="ms-pg" href="' + esc(p.link) + '" target="_blank" rel="noopener noreferrer">' + svg(I.file, 16) + esc(p.title) + '</a>').join('') + (me && a.chat ? '<button type="button" class="ms-open" data-ai="' + esc(a.chat) + '">Open ' + esc(a.name) + '’s chat</button>' : '');
  }
  function bubble(m, c) {
    const time = '<time class="ms-time">' + clock(m.at) + '</time>'; if (m.deleted) return '<div class="ms-bs"><div class="ms-b is-gone">Deleted</div>' + time + '</div>';
    const s = m.share, q0 = !m.ai || m.ai.after ? m.quote || m.reply : null, q = q0 ? quoteHTML(q0) : '', big = !m.ai && !q && !(m.files || []).length && m.text && onlyEmoji(m.text);
    const says = m.ai ? aiSays(m, c) : m.text ? '<div class="ms-tx">' + words(m.text, c) + (m.edited ? ' <small class="ms-ed">edited</small>' : '') + '</div>' : '';
    const shared = !s ? '' : cardHTML('chat', s.title, s.off ? 'Not shared any more' : (s.kind === 'mate' ? 'A Mate’s chat' : 'A Coder chat') + ' · Open', s.off ? '' : ' data-shared="' + esc(s.id) + '"');
    const re = Object.entries(m.reacts || {}).map(([e, l]) => '<button type="button" class="ms-re' + (l.includes(A.me) ? ' is-mine' : '') + '" data-re="' + esc(e) + '" aria-pressed="' + l.includes(A.me) + '" data-tip="' + esc(list(l.map(nameOf))) + '" aria-label="' + esc(e + ' ' + list(l.map(nameOf))) + '">' + esc(e) + (l.length > 1 ? ' ' + l.length : '') + '</button>').join('');
    return '<div class="ms-bs">' + (says ? '' : q) + filesHTML(m.files) + (says ? '<div class="ms-b' + (big ? ' is-big' : '') + '">' + q + says + '</div>' : '') + shared + time + '</div>' + (re ? '<div class="ms-res">' + re + '</div>' : '') + (m.ai ? aiUnder(m) : '');
  }
  /** What a message was drawn as, for as long as it, its place among the others and the names are the same. */
  let kept = new WeakMap(), keptFor = null;
  /** The open chat's messages. → whether anything changed. */
  function drawLog(c) {
    const l = box(c.id), el = $('.ms-log');
    if (!l || (!l.loaded && !l.error)) return patch(el, [['sk', '<div class="ms-lsk" role="status" aria-label="Loading"><i></i><i></i><i></i><i></i></div>']]);
    if (l.error && !l.loaded) return patch(el, [['err', '<div class="ms-empty"><p>' + esc(l.error) + '</p><button type="button" class="gls-pill" data-a="reload">Try again</button></div>']]);
    const ms = [...l.by.values()].sort((a, b) => a.n - b.n), pend = A.pend.filter((p) => p.chat === c.id).map((p) => ({ ...p, reply: null, id: p.nonce, uid: A.me, kind: 'text', pend: true })), show = [...ms, ...(l.cut ? [] : pend)], out = [], mine = ms.filter((m) => m.uid === A.me && !m.ai && m.kind !== 'note').at(-1), whom = (m) => (m.ai ? 'ai ' + m.uid + m.ai.name : m.uid);
    let was = null; atNow = atOf(c); const ph = phone(); if (keptFor !== atNow || kept.people !== A.people || kept.ph !== ph) { kept = new WeakMap(); kept.people = A.people; kept.ph = ph; keptFor = atNow; }
    show.forEach((m, i) => {
      if (m.note && m.note.what === 'made') return; // (who made the group: its list line says it until somebody writes)
      const gap = !was || m.at - was.at > GAP_MS || day(m.at) !== day(was.at);
      if (gap) out.push(['day ' + m.id, '<div class="ms-day">' + esc(dated(m.at)) + '</div>']);
      if (m.kind === 'note') { out.push([m.id, '<div class="ms-note">' + esc(noteText(m)) + '</div>']); was = m; return; }
      const start = gap || was.kind === 'note' || whom(was) !== whom(m) || Math.abs(m.at - was.at) >= RUN_MS, me = m.uid === A.me && !m.ai, had = kept.get(m);
      // (A name stands over a group's others and over every Mate; on a phone over everybody.)
      const h = had && had.start === start ? had.h : '<div class="ms-m' + (me ? ' is-me' : '') + (start ? ' is-top' : '') + (m.pend ? ' is-pend' : '') + '"' + (m.pend ? '' : ' data-m="' + esc(m.id) + '" tabindex="-1"') + '>' + (start ? '<span class="ms-name' + (m.ai || (!me && c.kind !== 'dm') ? '' : ' is-ph') + '">' + esc(me ? P(A.me).name : fromLong(m)) + '</span>' : '') + '<span class="ms-face">' + (m.ai ? mateFace(m.ai) : avatar(m.uid)) + '</span><div class="ms-in">' + bubble(m, c) + '</div></div>'; if (!had || had.h !== h) kept.set(m, { start, h }); out.push([m.id, h]);
      if (A.said.has(m.id)) out.push(['said ' + m.id, '<div class="ms-quiet" role="status">' + esc(A.said.get(m.id)) + '</div>']);
      if (m.pend) { if (m.err) out.push(['fail ' + m.id, '<div class="ms-fail" role="alert">' + esc(m.err) + ' <button type="button" data-again="' + esc(m.nonce) + '">Try again</button> <button type="button" data-undo="' + esc(m.nonce) + '">Remove</button></div>']); else if (m.off) out.push(['off ' + m.id, '<div class="ms-seen">Not sent yet</div>']); }
      else if (m === mine && !pend.length) { const all = c.people.filter((u) => u !== A.me && P(u).in), by = all.filter((u) => (c.seen[u] || 0) >= m.n); if (by.length) out.push(['read', '<div class="ms-seen">' + esc(c.kind === 'dm' ? 'Read' : by.length === all.length && by.length > 1 ? 'Read by everyone' : 'Read by ' + (by.length < 4 ? list(by.map((u) => P(u).name)) : by.length)) + '</div>']); }
      was = m;
    });
    atNow = null;
    const begin = l.more ? ['older', '<button type="button" class="ms-link ms-older" data-a="older">Show earlier messages</button>'] : ['lock', '<p class="ms-lock">' + esc(privacy(c)) + '</p>'], none = show.some((m) => m.kind !== 'note') || l.more ? [] : [['hello', '<div class="mg-hi ms-hello">' + chatFace(c) + '<h2>' + esc(titleOf(c)) + '</h2><p>No messages yet. Write the first one.</p></div>']];
    const a = patch(el, [['in', '<div class="ms-log-in"></div>'], ...(l.cut ? [['last', '<button type="button" class="gls-pill ms-last" data-a="last">' + svg(I.down, 15, 2) + 'Go to the last message</button>']] : [])]), b = patch(el.firstChild, [begin, ...out, ...none, ['typing', '<div class="ms-typing" aria-live="polite"></div>']]);
    // (An open menu's message, made anew under it.)
    if (menu && menu.id && !menu.on.isConnected) { const on = el.firstChild._l.get(menu.id); if (on) { menu.on = on.el; on.el.classList.add('is-held'); } }
    return a || b;
  }
  /** Over the box: what is edited or replied to, the files that go with it, and what a Mate that is named will see. */
  function drawBox() {
    const el = $('.ms-over'), t = $('#msIn'); if (!el || !t) return; const w = calls(t.value).map((m) => m.name), r = A.reply, n = w.length ? along() : 0, stick = atEnd(), rep = (icon, name, text, act, label) => '<div class="mg-rep ms-rep"><span class="mg-rep-i">' + svg(I[icon]) + '</span><div><b>' + esc(name) + '</b><span>' + esc(cut(text, 100)) + '</span></div>' + btn(act, 'x', label) + '</div>';
    set(el, (A.edit ? rep('pen', 'Edit your message', what(A.edit), 'unedit', 'Stop editing') : r ? rep('reply', from(r), what(r), 'unreply', 'Do not reply to it') : '') +
      (A.files.length ? '<div class="ms-att">' + A.files.map((f, i) => '<span class="' + (f.src ? 'is-pic' : '') + (f.busy ? ' is-busy' : '') + '" title="' + esc(f.name) + '">' + (f.src ? '<img alt="' + esc(f.name) + '" data-own="' + i + '">' : svg(I.file, 20) + '<b>' + esc(f.name) + '</b>') + '<button type="button" data-unfile="' + i + '" aria-label="Remove ' + esc(f.name) + '">' + svg(I.x, 11, 3) + '</button></span>').join('') + '</div>' : '') +
      (w.length && !A.edit ? '<p class="ms-hint">' + esc(list(w) + (n ? ' will see your message and ' + (n === 1 ? 'the one you reply to.' : 'the ' + n + ' before it in this reply.') : ' will see only this message.') + ' ' + (w.length > 1 ? 'Their answers show' : 'The answer shows') + ' here.') + '</p>' : ''));
    for (const i of el.querySelectorAll('img[data-own]')) { const f = A.files[i.dataset.own]; if (f && i._of !== f) { i._of = f; i.src = f.src; } } // (never in the text compared at each letter: a picture may be 30 MB)
    $('.ms-send').disabled = !(t.value.trim() || A.files.some((f) => f.id)); if (stick) toEnd();
  }

  // ── ITS BUTTON AT THE TOP, beside Mate and Coder: there only in a team with Messages on ──
  function drawSpot() {
    const n = unread(), rail = $('#gfPlaces') || $('.gf-rail'), sq = !!$('#gfPlaces'); if (!rail) return;
    if (!A.on || (!placed() && !shown())) { if (spot) spot.remove(); spot = null; return; }
    if (!spot) {
      spot = document.createElement('button'); spot.type = 'button'; spot.id = 'gfPlaceMessages'; spot.className = sq ? 'gf-place ms-spot' : 'gf-tab ms-spot'; if (sq) spot.dataset.place = 'messages'; else { spot.dataset.agent = 'messages'; const g = $('[data-agent="gloopy"]', rail); if (g) rail.prepend(g); }
      spot.dataset.tip = 'Messages'; spot.onclick = (e) => { e.stopPropagation(); if (shown()) { if (document.body.classList.contains('cd-set-open') && window.CoderPage) window.CoderPage.back(); return; } show({ fromClick: true }); };
    }
    seat();
    set(spot, svg(I.hash, sq ? 18 : 22) + (n ? '<i class="ms-dot" aria-hidden="true">' + (n > 9 ? '9+' : n) + '</i>' : '')); spot.setAttribute('aria-label', 'Messages' + (n ? ', ' + n + ' unread' : '')); mark();
    if (A._n !== n) { A._n = n; window.dispatchEvent(new CustomEvent('gf:messages', { detail: { unread: n } })); }
  }
  /** Last on a computer; in the middle of a phone's three tabs. */
  function seat() { if (!spot) return; const rail = spot.parentNode || $('#gfPlaces') || $('.gf-rail'), c = phone() && $('.gf-tab[data-agent="coder"]', rail); if (c ? c.previousElementSibling !== spot : spot !== rail.lastElementChild) rail.insertBefore(spot, c || null); }
  /** Which place is lit: this one while it shows. */
  function mark() {
    if (!spot) return; const sq = spot.classList.contains('gf-place'), on = shown();
    if (sq) { if (on) spot.setAttribute('aria-current', 'page'); else spot.removeAttribute('aria-current'); $$('.gf-place', spot.parentNode).forEach((b) => { if (b === spot) return; if (on) b.removeAttribute('aria-current'); else if (b.dataset.place === (document.documentElement.dataset.place || 'coder')) b.setAttribute('aria-current', 'page'); }); }
    else $$('.gf-tab', spot.parentNode).forEach((b) => { const now = b === spot ? on : !on && b.dataset.agent === ($('#gfApp').hidden ? 'gloopy' : 'coder'); b.classList.toggle('on', now); if (now) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (phone()) window.gfPhoneUI.lit(); // (The profile stays lit while it, or a page of settings, shows.)
  }

  // ── NAMES WHILE WRITING @: the people of the chat, then your own Mates ──
  let pick = null;
  function offer() {
    const t = $('#msIn'), el = $('.ms-names'), c = chatOf(A.open), m = /(^|[\s(])@([^\s@]{0,30})$/.exec(t.value.slice(0, t.selectionStart)); pick = null;
    if (m && c) {
      const q = m[2].toLowerCase(), hit = (n) => n.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)), ppl = [...c.people.filter((u) => u !== A.me && P(u).in).map((u) => ({ n: P(u).name, f: avatar(u), d: P(u).does || '' })), ...(c.kind === 'dm' ? [] : [{ n: 'everyone', f: '<span class="ms-av ms-t1">' + svg(I.people, 16) + '</span>', d: 'All in this chat' }])].filter((x) => hit(x.n)).slice(0, 6), own = A.mates.filter((x) => !x.local && hit(x.name)).slice(0, 6).map((x) => ({ n: x.name, id: x.id, f: mateFace(x), d: 'Your Mate' })), l = [...ppl, ...own];
      if (l.length) pick = { l, i: 0, own: ppl.length, from: t.selectionStart - m[2].length }; mates();
    }
    if (!pick) return noPick(); el.hidden = false; if (pick) { el.innerHTML = pick.l.map((x, i) => (i === pick.own ? '<h3>Your Mates</h3>' : i === 0 ? '<h3>People</h3>' : '') + '<button type="button" role="option" id="msName' + i + '" tabindex="-1" class="' + (i === pick.i ? 'on' : '') + '" aria-selected="' + (i === pick.i) + '" data-name="' + i + '">' + x.f + '<b>' + esc(x.n) + '</b><span>' + esc(x.d) + '</span></button>').join(''); filled(el); t.setAttribute('aria-activedescendant', 'msName0'); }
  }
  /** The list goes: a name was picked, the message is sent, another chat is opened, or something else is pressed. */
  function noPick() { pick = null; const el = $('.ms-names'), t = $('#msIn'); if (el) { el.hidden = true; el.textContent = ''; } if (t) t.removeAttribute('aria-activedescendant'); }
  function choose(i) { const t = $('#msIn'), x = pick && pick.l[i]; if (!x) return; const named = hasAt(t.value.slice(0, pick.from - 1) + ' ' + t.value.slice(t.selectionStart), x.n); t.value = t.value.slice(0, pick.from) + x.n + ' ' + t.value.slice(t.selectionStart); const at = pick.from + x.n.length + 1; if (x.id) { A.picked.delete(x.id); A.picked.set(x.id, x.n); } else for (const [id, n] of [...A.picked]) if (n === x.n && !named) A.picked.delete(id); noPick(); t.focus(); t.setSelectionRange(at, at); grow(); saveDraft(); }

  // ── A MESSAGE'S OWN MENU: ··· beside it on a computer, press and hold on a phone (or swipe to reply) ──
  const msgOf = (el) => { const l = box(A.open), m = el && l && l.by.get(el.dataset.m); return m && !m.deleted ? m : null; };
  const hideBar = () => { if (bar) bar.remove(); bar = null; };
  /** The keyboard goes back to where it was before: the message, the button, or the box. (Not on a phone, whose keyboard would come up.) */
  function shutMenu(still) { if (!menu) return false; const { el, on, was, from } = menu, held = el.contains(document.activeElement); if (bar && from === bar && still !== true) hideBar(); const back = was && was.isConnected && was !== document.body ? was : on; menu = null; el.remove(); if (on) on.classList.remove('is-held'); if (from) from.setAttribute('aria-expanded', 'false'); if (held && (from || !touch())) { if (back && back.isConnected) back.focus({ preventScroll: true }); else focusBox(); } return true; }
  /** The answer of one's own Mate that this message replies to, somewhere up the line: a teammate's words could go on to it. */
  function toMine(m) { const l = box(m.chat); for (let q = m, i = 0; q && i < 20; i++) { q = q.reply && l.by.get(q.reply.id); if (q && q.ai && q.uid === A.me) return q.ai; } return null; }
  const item = (k, icon, name, o = {}) => '<button type="button" role="' + (o.on === undefined ? 'menuitem' : 'menuitemradio" aria-checked="' + o.on) + '" data-do="' + k + '"' + (o.bad ? ' class="is-bad"' : '') + '>' + (icon ? svg(I[icon]) : '') + '<span>' + esc(name) + '</span>' + (o.on ? svg(I.check, 17, 2.2) : '') + '</button>';
  /** A small menu under `at` (over it, where there is no room). `from`: the button it came from; pressed again, it closes. → null then. */
  function float(html, label, at, from) {
    const again = menu && from && menu.from === from; shutMenu(true); if (bar !== from) hideBar(); if (again) return null; const b = document.createElement('div'); b.className = 'ms-menu'; b.setAttribute('role', 'menu'); b.setAttribute('aria-label', label); b.innerHTML = html; top.append(b); menu = { el: b, was: from || document.activeElement, from }; if (from) from.setAttribute('aria-expanded', 'true');
    const h = b.offsetHeight, y = at.bottom + 8 + h > innerHeight - 8 ? (at.top - h - 8 > 0 ? at.top - h - 8 : innerHeight - h - 8) : at.bottom + 8; b.style.left = Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, at.right0 ? at.right - b.offsetWidth : at.left)) + 'px'; b.style.top = Math.max(8, y) + 'px'; const f = b.querySelector('button'); if (f) f.focus({ preventScroll: true }); return b;
  }
  function addAt(ai) { const t = $('#msIn'); A.picked.set(ai.chat, ai.name); if (!hasAt(t.value, ai.name)) t.value = '@' + ai.name + ' ' + t.value; }
  function openMenu(el, from) {
    const m0 = msgOf(el), m = m0; if (!m) return; const me = m.uid === A.me, w = !m.ai ? toMine(m) : null, r = $('.ms-bs', el).getBoundingClientRect();
    const b = float((works() ? '<div class="ms-emo">' + EMOJI.map((e) => '<button type="button" role="menuitem" data-emo="' + e + '" aria-label="React with ' + e + '"' + (((m.reacts || {})[e] || []).includes(A.me) ? ' class="is-mine"' : '') + '>' + e + '</button>').join('') + '</div>' : '') +
      '<p class="ms-mt">' + clock(m.at) + '</p>' + (works() ? item('reply', 'reply', 'Reply') : '') + (m.text ? item('copy', 'copy', 'Copy') : '') + (w && !me && works() ? item('tell', 'chat', 'Send this to ' + w.name) : '') + (me && m.ai && ['working', 'wait', 'needs'].includes(m.ai.state) ? item('halt', 'stop', 'Stop it') : '') + (me && !m.ai && works() ? item('edit', 'pen', 'Edit') : '') + (me && m.share && !m.share.off ? item('unshare', 'lock', 'Take the chat back') : '') + (me ? item('del', 'bin', 'Delete', { bad: true }) : ''), 'This message', { top: r.top, bottom: r.bottom, left: r.left, right: r.right, right0: el.classList.contains('is-me') }, from); if (!b) return;
    menu.on = el; menu.id = m.id; el.classList.add('is-held');
    b.onclick = async (e) => {
      const n = e.target.closest('button'), l = box(m0.chat), m = (l && l.by.get(m0.id)) || m0; if (!n) return; if (n.dataset.emo) { shutMenu(); return react(m, n.dataset.emo); } const k = n.dataset.do;
      if (k === 'del' && !n.dataset.sure) { n.dataset.sure = '1'; n.querySelector('span').textContent = 'Delete for everybody?'; return; }
      if (k === 'copy') { try { await navigator.clipboard.writeText(m.text); } catch (x2) { toast('It could not be copied.'); } return shutMenu(); }
      shutMenu();
      if (k === 'reply') return replyTo(m); if (k === 'edit') { saveDraft(); A.edit = m; A.reply = null; const t = $('#msIn'); t.value = m.text; grow(); return focusBox(); }
      if (k === 'tell') { replyTo(m); addAt(w); grow(); return focusBox(); }
      const r2 = await post({ del: '/delete', halt: '/halt', unshare: '/unshare' }[k], { id: m.id }).catch(() => null); if (!r2 || r2.status !== 200) toast(why(r2)); else if (!L.up) look();
    };
  }
  function replyTo(m) { if (!works()) return; if (A.edit) endEdit(); A.reply = m; if (m.ai && m.uid === A.me) addAt(m.ai); grow(); focusBox(); saveDraft(); }
  async function react(m, e) { const on = !((m.reacts || {})[e] || []).includes(A.me), r = await post('/react', { id: m.id, emoji: e, on }).catch(() => null); if (r && r.status === 200) { take(r.data.m); draw(); } else toast(why(r)); }
  /** THE +: a chat with one person, a group, and for the admin an invite. Under the button; on a phone over the faded page, as the Mates' own (mate-groups.js). */
  function plus(from) {
    const again = menu && menu.from === from; shutMenu(); if (again || !A.team || !A.loaded) return; const ph = phone(), m = document.createElement('div'), one = (k, icon, name, note) => '<button type="button" role="menuitem" data-k="' + k + '"><span class="mg-ni">' + svg(I[icon], 24) + '</span><span><b>' + name + '</b><small>' + note + '</small></span></button>';
    m.className = 'mg-new'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'New'); m.innerHTML = one('chat', 'chat', 'New chat', 'With one person') + one('group', 'people', 'New group', 'With a few people') + (P(A.me).role === 'owner' ? one('invite', 'person', 'Invite people', 'Add someone to your team') : '');
    let el = m; if (ph) { el = document.createElement('div'); el.className = 'mg-veil'; el.append(m); } top.append(el); menu = { el, was: from, from }; from.setAttribute('aria-expanded', 'true');
    const r = from.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, ph ? r.right - m.offsetWidth : r.left)) + 'px'; m.style.top = Math.min(r.bottom + 10, Math.max(8, innerHeight - m.offsetHeight - 8)) + 'px';
    if (ph) { const b = document.createElement('span'); b.className = 'mg-plus'; b.setAttribute('aria-hidden', 'true'); b.innerHTML = svg(I.plus, 20, 2); Object.assign(b.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); el.append(b); }
    el.onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b && m.contains(e.target)) return; shutMenu(); if (b) ({ chat: newChat, group: groupMaker, invite })[b.dataset.k](); };
    m.firstChild.focus({ preventScroll: true });
  }
  /** The Invite window of the team's own pages. */
  async function invite() { const bad = window.gfTeam && window.gfTeam.pages && window.gfTeam.pages.invite ? await window.gfTeam.pages.invite() : 'Invite people from the Team page.'; if (bad) toast(bad); }

  // ── NOTICES ──
  function toast(text, go, face2) {
    if (toastEl) toastEl.remove(); const el = document.createElement(go ? 'button' : 'div'); el.className = 'ms ms-toast' + (go ? ' is-msg' : ''); el.setAttribute('role', 'status'); el.innerHTML = (face2 || '') + '<span>' + text.split('\n').map((x, i, l) => (i === 0 && l.length > 1 ? '<b>' + esc(x) + '</b>' : esc(x))).join('<br>') + '</span>'; if (go) el.onclick = () => { el.remove(); go(); };
    document.body.append(filled(el)); toastEl = el; setTimeout(() => el.remove(), 6000);
  }
  function ring(m) {
    const c = chatOf(m.chat); if (!c) return; const title = c.kind === 'dm' ? from(m) : from(m) + ' in ' + titleOf(c), text = cut(what(m), 120), go = () => show({ team: A.team, chat: m.chat }), D = APP;
    // (Once: by the system while the window is not in front, on the page while it is. The app's own switch for its notifications counts here too: coder.js, localNotifyOn.)
    if (D && !seen() && typeof Notification !== 'undefined' && localStorage.getItem('gf_local_notify') !== '0') { try { const n = new Notification(title, { body: text, tag: 'messages-' + m.chat, icon: '/icons/icon-192.png' }); n.onclick = () => { n.close(); go(); /* (before its window comes to the front: the chat that was open is not read by it) */ try { window.focus(); if (D.desk && D.desk.focus) D.desk.focus(); } catch (e) { /* its own window */ } }; } catch (e) { /* not allowed */ } }
    if (seen()) { toast(title + '\n' + text, go, m.ai ? mateFace(m.ai) : avatar(m.uid)); toastEl._chat = m.chat; }
  }

  // ── WINDOWS: the Mates' own look (gloopys.css, .gls-dlg.is-mate) ──
  /**
   * `o.side`: about chats. On a computer it stands beside the chat, in the place of the one before it, and the chat goes on; elsewhere, and any
   * other window, it is over the page (a phone: the whole screen). `o.chat`: the chat it is about, gone with it. `p.back`: what its ✕ does instead.
   */
  function win(title, html, o = {}) {
    shutMenu(); const beside = !!o.side && !narrow(), old = beside && pops.find((p) => p.side), was = old ? old.was : document.activeElement; if (old) old.shut(true);
    const f = document.createElement('form'); f.className = 'gls-dlg is-mate mg-form ms-win' + (beside ? ' ms-panel' : '') + (o.wide ? ' is-wide' : ''); f.noValidate = true; f.setAttribute('role', 'dialog'); if (!beside) f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', title);
    f.innerHTML = '<div class="gls-dh"><b>' + esc(title) + '</b><button type="button" class="gls-x" data-shut aria-label="Close">' + svg(I.x, 20) + '</button></div><div class="ms-body">' + html + '</div>'; f.onsubmit = (e) => e.preventDefault();
    let el = f; if (!beside) { el = document.createElement('div'); el.className = 'gls-veil'; el.append(f); }
    const p = { el, was, side: beside, chat: o.chat, body: f.querySelector('.ms-body'), title: (t) => { f.setAttribute('aria-label', t); f.querySelector('.gls-dh b').textContent = t; },
      shut: (still) => { if (!pops.includes(p)) return; el.remove(); pops = pops.filter((x) => x !== p); if (still === true) return; if (was && was.isConnected && was !== document.body && was.getClientRects().length) was.focus({ preventScroll: true }); else if (!touch()) focusBox(); } };
    p.leave = () => (p.back ? p.back() : p.shut()); el.addEventListener('pointerdown', (e) => { if (e.target === el && !beside) p.shut(); }); f.querySelector('[data-shut]').onclick = p.leave;
    pops.push(p); (beside ? root : top).append(filled(el)); first1(p); return p;
  }
  const first1 = (p) => { const f = (!touch() && p.body.querySelector('[data-first]')) || p.el.querySelector('[data-shut]'); f.focus({ preventScroll: true }); };
  const err = (p, t) => { let e = p.body.querySelector('.gls-err'); if (!e) { e = document.createElement('p'); e.className = 'gls-err'; e.setAttribute('role', 'alert'); const b = p.body.querySelector('.is-wide'); if (b) b.before(e); else p.body.append(e); } e.textContent = t; };
  const team = () => [...A.people.values()].filter((p) => p.in && p.uid !== A.me).sort((a, b) => a.name.localeCompare(b.name));
  /** People as tiles, to press or to pick. (Two of one name: with what each does.) */
  const tiles = (l, picked) => {
    const two = (p) => (l.some((x) => x !== p && x.name === p.name) && p.does ? '<small>' + esc(p.does) + '</small>' : ''), in1 = (p) => avatar(p.uid) + '<b>' + esc(p.name) + '</b>' + two(p);
    return (l.length > 12 ? '<input class="gls-in" type="search" data-q placeholder="Search" aria-label="Search people" autocomplete="off">' : '') + '<div data-people>' + l.map((p, i) => (picked ? '<label data-n="' + esc(p.name.toLowerCase()) + '"><input type="checkbox" value="' + esc(p.uid) + '"' + (i ? '' : ' data-first') + (picked.has(p.uid) ? ' checked' : '') + '><span class="mg-c">' + in1(p) + '<i>' + svg(I.check, 13, 3.5) + '</i></span></label>' : '<button type="button" class="mg-c" data-n="' + esc(p.name.toLowerCase()) + '" data-u="' + esc(p.uid) + '"' + (i ? '' : ' data-first') + '>' + in1(p) + '</button>')).join('') + '</div><p class="ms-dim" data-nobody hidden>Nobody by that name.</p>';
  };
  /** The search over many tiles. */
  const sift = (p) => { const q = p.body.querySelector('[data-q]'); if (!q) return; const go = () => { const t = q.value.trim().toLowerCase(); let n = 0; for (const x of p.body.querySelectorAll('[data-n]')) if (!(x.hidden = !x.dataset.n.includes(t))) n++; p.body.querySelector('[data-nobody]').hidden = !!n; }; q.oninput = go; go(); };
  /** A window's inside made anew: the keyboard stays on what it was on, and a name or a search being typed stays typed. */
  function refill(p, h) {
    const on = document.activeElement, sig = (x) => x.tagName + x.type + (x.type === 'checkbox' ? x.value : '') + Object.entries(x.dataset).filter(([k]) => k !== 'sure').map(String), was = p.body.contains(on) ? sig(on) : '', typed = $$('input[data-name],input[data-q]', p.body).filter((x) => x === on || x.dataset.q !== undefined).map((x) => [sig(x), x.value]);
    p.body.innerHTML = p.h = h; filled(p.body); const all = $$('button,input', p.body); for (const [k, v] of typed) { const x = all.find((y) => sig(y) === k); if (x) x.value = v; }
    return () => { if (was) (all.find((y) => sig(y) === was) || p.el.querySelector('[data-shut]')).focus({ preventScroll: true }); };
  }
  const have = (c) => { if (c) A.chats = [...A.chats.filter((x) => x.id !== c.id), c]; };
  const ONLY = 'You are the only one in this team so far.';
  function newChat() {
    const l = team(), p = win('New chat', l.length ? '<div class="mg-pick"><p class="gls-l">Members</p>' + tiles(l) + '</div>' : '<p class="ms-dim">' + ONLY + '</p>', { side: true }); sift(p); let busy = false;
    p.body.onclick = async (e) => { const u = e.target.closest('[data-u]'); if (!u || busy) return; busy = true; const r = await post('/dm', { uid: u.dataset.u }).catch(() => null); busy = false; if (!pops.includes(p)) return; if (!r || r.status !== 200) return err(p, why(r)); p.shut(true); have(r.data.chat); openChat(r.data.id); };
  }
  /** A picture made small enough on this computer: a square of 320. */
  async function small(f) { const src = await dataOf(f), im = new Image(); await new Promise((ok) => { im.onload = im.onerror = ok; im.src = src; }); if (!im.naturalWidth) return null; const c = document.createElement('canvas'), s = Math.min(im.naturalWidth, im.naturalHeight); c.width = c.height = 320; c.getContext('2d').drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, 320, 320); const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86)); return b ? new File([b], 'picture.jpg', { type: 'image/jpeg' }) : null; }
  const setPic = async (c, f) => { const b = await small(f); if (!b) return { data: { error: 'Use a JPEG, PNG or WebP picture.' } }; return get('/pic?chat=' + c.id + '&ver=' + c.ver, { method: 'POST', raw: b }); };
  /** The faces of a group, big: up to five, and how many more. */
  const bigs = (l) => '<div class="mg-big' + (l.length > 4 ? ' is-many is-more' : l.length > 3 ? ' is-many' : '') + '" aria-hidden="true">' + l.slice(0, l.length > 5 ? 4 : 5).map((u) => avatar(u)).join('') + (l.length > 5 ? '<span class="ms-av">+' + (l.length - 4) + '</span>' : '') + '</div>';
  function groupMaker() {
    const l = team(), sel = new Set(), p = win('New group', l.length ? '<div data-big></div><label class="gls-l" for="msGroup">Name</label><input id="msGroup" class="gls-in" data-name data-first maxlength="60" autocomplete="off"><fieldset class="mg-pick"><legend class="gls-l"><span>Members</span><small role="status"></small></legend>' + tiles(l, sel) + '</fieldset><button type="submit" class="gls-pill is-main is-wide" data-make disabled>Create</button>' : '<p class="ms-dim">' + ONLY + '</p>', { side: true }); if (!l.length) return; sift(p);
    const n = p.body.querySelector('[data-name]'), go = p.body.querySelector('[data-make]'); let mark = '', asked = '', busy = false; // (`mark`: this group's own number. Its answer lost and pressed again, it is the same group; another name or other people make another.)
    const sync = () => { const who = l.filter((x) => sel.has(x.uid)); set(p.body.querySelector('[data-big]'), bigs(who.map((x) => x.uid))); n.placeholder = who.length ? cut(list(who.map((x) => x.name)), 60) : 'Their names'; p.body.querySelector('legend small').textContent = who.length ? many(who.length) : ''; go.disabled = busy || !who.length; }; sync();
    p.body.addEventListener('change', (e) => { if (e.target.type !== 'checkbox') return; if (e.target.checked) sel.add(e.target.value); else sel.delete(e.target.value); sync(); });
    p.body.parentNode.onsubmit = async (e) => {
      e.preventDefault(); if (busy || !sel.size) return; busy = true; sync(); const g = { name: n.value.trim(), people: [...sel].sort() }; if (asked !== JSON.stringify(g)) { asked = JSON.stringify(g); mark = nonce(); } const r = await post('/group', { ...g, nonce: mark }).catch(() => null); busy = false; if (!pops.includes(p)) return; if (!r || r.status !== 200) { sync(); return err(p, why(r)); }
      p.shut(true); have(r.data.chat); openChat(r.data.id);
    };
  }
  const NOTIFY = [['all', 'All'], ['me', 'Only @me'], ['off', 'Off']];
  /** CHAT SETTINGS: of a person, or of a group with its name, its picture and its members. */
  function details() {
    const c0 = chatOf(A.open); if (!c0) return; const open1 = pops.find((p) => p.side && p.chat === c0.id); if (open1) return open1.shut(); const id = c0.id, p = win('Chat settings', '', { side: true, chat: id }); let adding = null, naming = false, busy = false;
    const line = (attr, name, end) => '<button type="button" class="ms-line" ' + attr + '>' + esc(name) + (end || '') + '</button>', mayOut = (c) => c.by === A.me || P(A.me).role === 'owner';
    const d = (again) => {
      const c = chatOf(id); if (!c) return p.shut(); const o = c.kind === 'dm' ? P(other(c)) : null, ppl = c.people.filter((u) => P(u).in), rest = ppl.filter((u) => u !== A.me).sort((a, b) => P(a).name.localeCompare(P(b).name)); let h;
      if (adding) { const l = team().filter((x) => !c.people.includes(x.uid)); h = l.length ? '<fieldset class="mg-pick"><legend class="gls-l"><span>Members</span><small role="status"></small></legend>' + tiles(l, adding) + '</fieldset><p class="ms-dim">They see what is written from now on, not what was said before.</p><button type="button" class="gls-pill is-main is-wide" data-add' + (adding.size ? '' : ' disabled') + '>Add</button>' : '<p class="ms-dim">Everybody is in it already.</p>'; } else h =
        '<div class="ms-about">' + (o ? chatFace(c, true) + '<h3>' + esc(o.name) + '</h3>' : '<label class="ms-gpic" data-tip="Change the picture">' + (c.pic ? chatFace(c) : bigs(rest.length ? rest : ppl)) + '<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Change the picture"></label>' + (naming ? '<input class="gls-in" data-name maxlength="60" autocomplete="off" aria-label="Group name" placeholder="' + esc(c.unnamed ? c.name : '') + '" value="' + esc(c.unnamed ? '' : c.name) + '">' : '<h3><span>' + esc(c.name) + '</span><button type="button" data-rename aria-label="Change the name">' + svg(I.pen, 16) + '</button></h3>')) +
        (o ? [!o.in ? 'Not in the team any more' : o.here ? 'Online' : '', o.in && o.does].filter(Boolean).map((t) => '<p>' + esc(t) + '</p>').join('') : '<p>' + (ppl.length === 1 ? '1 member' : ppl.length + ' members') + '</p>') + '</div>' +
        '<div class="ms-lines">' + (o ? '<label class="ms-line"><span>Notifications</span><input type="checkbox" class="cd-switch" role="switch" data-tell' + (c.notify === 'off' ? '' : ' checked') + '></label>' : line('data-notify aria-haspopup="menu" aria-expanded="false"', 'Notifications', '<em>' + (NOTIFY.find((x) => x[0] === c.notify) || NOTIFY[0])[1] + svg(I.chev, 16, 2) + '</em>')) + line('data-arch', c.archived ? 'Take it out of Archived' : 'Archive this chat') + '</div>' +
        (o ? '' : '<h3 class="ms-lab">Members</h3><button type="button" class="ms-mem" data-adding><span class="ms-av">' + svg(I.plus) + '</span><span>Add members</span></button>' + [...ppl.filter((u) => u === A.me), ...rest].map((u) => '<div class="ms-mem">' + withDot(u) + '<span>' + esc(P(u).name) + (u === A.me ? ' <small>You</small>' : P(u).does ? ' <small>' + esc(P(u).does) + '</small>' : '') + '</span>' + (mayOut(c) && u !== A.me ? '<button type="button" data-out="' + esc(u) + '" aria-haspopup="menu" aria-expanded="false" aria-label="' + esc(P(u).name) + '">' + svg(I.more) + '</button>' : '') + '</div>').join('') + '<button type="button" class="ms-leave" data-leave>Leave group</button>');
      if (again === true && p.h === h) return; const back = refill(p, h); p.title(adding ? 'Add members' : 'Chat settings'); p.back = adding ? () => { adding = null; d(); const b = p.body.querySelector('[data-adding]'); if (b) b.focus({ preventScroll: true }); } : null; if (adding) sift(p); back();
    };
    p.again = () => { if (!busy) d(true); }; // (the group changed, or they are not in it any more)
    const save = async (path, b) => { if (busy) return null; busy = true; const r = await (typeof path === 'string' ? post(path, b) : path).catch(() => null); busy = false; if (r && r.data && r.data.chat) have(r.data.chat); if (r && r.data && r.data.chats) lists(r.data); const ok = r && r.status === 200; if (pops.includes(p)) { d(); if (!ok) err(p, why(r)); } draw(); return ok ? r : null; };
    const name = (t) => { const c = chatOf(id), v = t.value.trim(); if (!naming || !c) return; naming = false; if (v && (c.unnamed || v !== c.name)) save('/set', { chat: id, name: v, ver: c.ver }); else d(); }; // (a name can be changed, not taken away)
    d(); first1(p);
    p.body.addEventListener('change', (e) => { const c = chatOf(id), t = e.target; if (!c) return; if (t.dataset.tell !== undefined) return save('/own', { chat: id, notify: t.checked ? 'all' : 'off' }); if (t.type === 'file' && t.files[0]) return save(setPic(c, t.files[0])); if (t.type === 'checkbox' && adding) { if (t.checked) adding.add(t.value); else adding.delete(t.value); p.body.querySelector('legend small').textContent = adding.size ? many(adding.size) : ''; p.body.querySelector('[data-add]').disabled = !adding.size; } });
    p.body.addEventListener('focusout', (e) => { if (e.target.dataset.name !== undefined && e.target.isConnected) name(e.target); });
    p.body.addEventListener('keydown', (e) => { if (e.target.dataset.name === undefined) return; if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name(e.target); } else if (e.key === 'Escape') { e.stopPropagation(); naming = false; d(); } else return; const b = p.body.querySelector('[data-rename]'); if (b) b.focus({ preventScroll: true }); });
    p.body.addEventListener('click', async (e) => {
      const b = e.target.closest('button'), c = chatOf(id); if (!b || !c) return; const x = b.dataset, at = (r) => ({ top: r.top, bottom: r.bottom - 4, left: r.left, right: r.right, right0: true });
      if (x.rename !== undefined) { naming = true; d(); const i = p.body.querySelector('[data-name]'); i.focus(); return i.select(); }
      if (x.arch !== undefined) return save('/own', { chat: id, archived: !c.archived });
      if (x.notify !== undefined) { const m = float(NOTIFY.map(([k, n]) => item(k, '', n, { on: c.notify === k })).join(''), 'Notifications', at(b.getBoundingClientRect()), b); if (m) m.onclick = (y) => { const z = y.target.closest('[data-do]'); if (z) { shutMenu(); save('/own', { chat: id, notify: z.dataset.do }); } }; return; }
      if (x.adding !== undefined) { adding = new Set(); d(); return first1(p); }
      if (x.add !== undefined && adding) { const l = [...adding]; if (l.length) { adding = null; save('/add', { chat: id, people: l }); } return; }
      if (x.out) { const m = float(item('out', '', 'Take out of the group', { bad: true }), P(x.out).name, at(b.getBoundingClientRect()), b); if (m) m.onclick = async (y) => { const z = y.target.closest('[data-do]'); if (!z) return; if (!z.dataset.sure) { z.dataset.sure = '1'; z.querySelector('span').textContent = 'Take ' + P(x.out).name + ' out?'; return; } shutMenu(); if ((await save('/out', { chat: id, uid: x.out })) && !L.up) look(); }; return; }
      if (x.leave !== undefined) { if (!x.sure) { x.sure = '1'; b.textContent = 'Leave for good?'; return; } leaving = id; const r = await save('/out', { chat: id, uid: A.me }); leaving = ''; if (r) { p.shut(true); A.chats = A.chats.filter((c) => c.id !== id); A.open = ''; address(true); drawAll(); } }
    });
  }
  let off1 = false; // (the server said it: not on for this account)
  /** MESSAGES SETTINGS, a page of Settings (Settings > General; coder.js opens it). In a team without Messages, or in none: General. */
  async function settings(k) {
    const S = window.CoderPage, wrap = document.createElement('div'), b = document.createElement('div'); wrap.className = 'cd-sure'; b.className = 'cd-sure-box cd-settings'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-modal', 'true'); b.setAttribute('aria-label', 'Messages settings'); b.innerHTML = '<p class="cd-set-fact" role="status">Loading…</p>'; wrap.append(b);
    const shut = () => { document.removeEventListener('keydown', esk); wrap.remove(); }, esk = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !$('.cd-sure:not(.cd-in-page)')) shut(); }; document.addEventListener('keydown', esk); S.mount(wrap, k, shut);
    const no = () => off1 || (A.on && !placed()); while (wrap.isConnected && !no() && !A.loaded && !A.error) await new Promise((ok) => setTimeout(ok, 80)); if (!wrap.isConnected) return;
    if (no()) return S.open('general', 'replace'); if (!A.loaded) { b.innerHTML = '<p class="cd-set-fact" role="alert">' + esc(A.error) + '</p>'; return; }
    const tz = (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || 'UTC', of1 = () => ({ on: false, from: '20:00', to: '08:00', ...(A.quiet || {}) }), say = (t) => { let e = b.querySelector('[role="alert"]'); if (!e) { e = document.createElement('p'); e.className = 'cd-set-fact'; e.setAttribute('role', 'alert'); b.append(e); } e.textContent = t; };
    const hour = (x, n) => '<input type="time" class="ms-pill" data-' + x + ' aria-label="' + n + '" value="' + esc(of1()[x]) + '">', d = () => {
      const q = of1(), on = document.activeElement, at = b.contains(on) ? ['on', 'from', 'to', 'save'].find((x) => on.dataset[x] !== undefined) : '';
      b.innerHTML = '<div class="cd-set-card cd-set-gcard"><label class="cd-set-row cd-notify-row"><span><b>Do not disturb</b><br>No message notifications during these hours.</span><input type="checkbox" class="cd-switch" role="switch" data-on' + (q.on ? ' checked' : '') + '></label>' + (q.on ? '<div class="cd-set-row cd-notify-row"><span><b>Hours</b></span><span class="ms-hours">' + hour('from', 'From') + ' to ' + hour('to', 'To') + '</span></div>' : '') + '<div class="cd-set-row cd-notify-row"><span><b>Save a copy</b><br>Downloads the messages of all your chats here.</span><button type="button" class="ms-pill" data-save>Download</button></div></div>';
      const x = at && b.querySelector('[data-' + at + ']'); if (x) x.focus({ preventScroll: true });
    }; d();
    const save = async (q) => { const r = await post('/own', { quiet: { ...of1(), ...q, tz } }).catch(() => null), ok = r && r.status === 200; if (ok) A.quiet = r.data.quiet; if (!wrap.isConnected) return; if (q.on !== undefined) d(); if (!ok) say(why(r)); };
    b.addEventListener('change', (e) => { const x = e.target.dataset; if (x.on !== undefined) save({ on: e.target.checked }); else if (e.target.value && (x.from !== undefined || x.to !== undefined)) save({ [x.from !== undefined ? 'from' : 'to']: e.target.value }); }); // (an hour half typed is none)
    b.addEventListener('focusout', (e) => { const k2 = e.target.dataset.from !== undefined ? 'from' : e.target.dataset.to !== undefined ? 'to' : ''; if (k2 && !e.target.value) e.target.value = of1()[k2]; }); // (left empty: as it was)
    b.addEventListener('click', async (e) => {
      const t = e.target.closest('input[type="time"], [data-save]'); if (!t) return; if (t.dataset.save === undefined) { try { t.showPicker(); } catch (x) { /* typed, then */ } return; }
      t.disabled = true; t.textContent = 'Saving…'; let out = null, after = 0; do { const r = await get('/export?after=' + after).catch(() => null); if (!r || r.status !== 200) { out = null; say(why(r)); break; } if (!out) out = { team: (T() || {}).name, saved: new Date().toISOString(), chats: r.data.chats, messages: [] }; out.messages.push(...r.data.messages.map((m) => ({ ...m, at: new Date(m.at).toISOString() }))); after = r.data.next; } while (after); t.disabled = false; t.textContent = 'Download'; if (document.activeElement === document.body && t.isConnected) t.focus({ preventScroll: true }); if (out) saveAs(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), 'messages.json');
    });
  }
  async function saveAs(b, name) { const a = document.createElement('a'); a.href = await dataOf(b); a.download = name; document.body.append(a); a.click(); a.remove(); }
  /** What a shared copy shows of a chat's steps, and only that: what is kept on the computer (what a step printed) does not leave it. */
  const copyOf = (l) => l.filter((e) => e && typeof e === 'object').map((e) => { const o = {}; for (const k of ['type', 'kind', 'from', 'quiet', 'title', 'tool', 'name', 'verb', ...(/^(user|chatmsg|text|done|note)$/.test(e.type) ? ['text'] : [])]) if (e[k] !== undefined) o[k] = e[k]; if (e.command) o.command = String(e.command).split('\n')[0].slice(0, 200); return o; });
  async function shareMine() {
    const chat = A.open, p = win('Share a chat', '<p class="ms-dim">They see a copy of it as it is now, to read only. You can take it back.</p><input class="gls-in" data-q data-first type="search" placeholder="Search your chats" aria-label="Search your chats"><div class="ms-l" data-l><div class="ms-sk"><i></i><i></i><i></i></div></div>', { chat }), [r, own] = await Promise.all([get('/chats').catch(() => null), hooks.chats ? Promise.resolve(hooks.chats()).catch(() => null) : null]), q = p.el.querySelector('[data-q]'), marks = new Map(); if (!p.el.isConnected) return; // (`marks`: each chat's own number, the same when it is pressed again)
    // (A chat kept on a computer: its title is known there alone, and only the app there can send it. `own`: the chats this page lists: coder.js, onlyHere.)
    const mine = new Map((own || []).map((c) => [c.id, c])), all = (r && r.data && r.data.chats) || [], here = (c) => !c.local || !own || mine.has(c.id), l = all.filter(here).map((c) => (c.local && mine.has(c.id) && mine.get(c.id).title ? { ...c, title: mine.get(c.id).title } : c));
    const d = () => { const t = l.filter((c) => c.title.toLowerCase().includes(q.value.trim().toLowerCase())); p.el.querySelector('[data-l]').innerHTML = !r || r.status !== 200 ? '<p class="ms-none">' + esc(why(r)) + '</p>' : t.map((c) => row({ attr: ' data-s="' + esc(c.id) + '"', face: '<span class="ms-avw">' + (c.kind === 'mate' ? mateFace(A.mates.find((x) => x.id === c.id)) : coderFace()) + '</span>', name: c.title, line: (c.kind === 'mate' ? 'A Mate’s chat' : 'A Coder chat') + (c.local ? ' on your computer' : '') })).join('') || '<p class="ms-none">' + (l.length ? 'No chat by that name.' : 'You have no chats to share yet.') + '</p>'; if (l.length < all.length) p.el.querySelector('[data-l]').insertAdjacentHTML('beforeend', '<p class="ms-dim">A chat kept on your computer is shared from the desktop app there.</p>'); }; q.oninput = d; d();
    p.body.addEventListener('click', async (e) => { const b = e.target.closest('[data-s]'); if (!b || b.disabled) return; const c = l.find((x) => x.id === b.dataset.s); b.disabled = true; let events; if (c.local && hooks.events) { const x = await Promise.resolve(hooks.events(c.id)).catch(() => null); events = x && x.length ? copyOf(x) : undefined; } if (!marks.has(c.id)) marks.set(c.id, nonce()); const s = await post('/share', { chat, what: c.id, nonce: marks.get(c.id), ...(events ? { events, title: c.title } : {}) }).catch(() => null); if (!s || s.status !== 200) { b.disabled = false; return err(p, why(s)); } take(s.data.m); p.shut(); draw(); toEnd(); });
  }
  /** A shared chat, to read. `msg`: the message it was shared with. */
  async function shared(id, msg) {
    const p = win('Shared chat', '<div class="ms-sk"><i></i><i></i><i></i></div>', { wide: true }), none = (t) => { p.body.innerHTML = '<div class="ms-empty"><p>' + esc(t) + '</p></div>'; }; p.share = msg; p.gone = () => { p.off = true; none('This chat is not shared any more.'); }; // (taken back while it is read, too: take)
    const r = await get('/shared/' + encodeURIComponent(id)).catch(() => null); if (!p.el.isConnected || p.off) return; if (!r || r.status !== 200) { if (r && r.status === 404) return p.gone(); return none(why(r)); }
    const d = r.data; p.title(d.title); p.body.innerHTML = '<p class="ms-dim">Shared by ' + esc(d.by) + ', ' + esc(dated(d.at)) + '. To read only.' + (d.cut ? ' It is long: only its last part is here.' : '') + '</p><div class="ms-ro"><div class="ms-log-in">' + d.events.map((e) => (e.type === 'step' ? '<div class="ms-step">' + esc(e.text) + '</div>' : '<div class="ms-m is-top' + (e.type === 'user' ? ' is-me' : '') + '"><div class="ms-in"><div class="ms-bs"><div class="ms-b">' + (e.from ? '<p class="ms-dim">From ' + esc(e.from) + '</p>' : '') + '<div class="ms-tx">' + words(e.text, null, e.type !== 'user') + '</div></div></div></div></div>')).join('') + '</div></div>';
  }
  const see = (id, name) => { win(name, '<div class="ms-see" data-pic="' + esc(url('/files/' + id)) + '" data-alt="' + esc(name) + '"></div><div class="ms-acts"><button type="button" class="gls-pill" data-save="' + esc(id) + '" data-name="' + esc(name) + '">Save</button></div>', { wide: true }); };
  async function save(id, name) { const r = await get('/files/' + encodeURIComponent(id), { file: name }).catch(() => null); if (r && r.blob) saveAs(r.blob, name); else toast(why(r)); }
  /** The + in the box: the Mates' and Coder's own menu (plus-menu.js), with a chat to share under it. */
  function attachMenu(b) { shutMenu(); window.gfPlus.open(b, () => $('#msFile'), [['share', 'Share a chat', I.chat, shareMine]]); }
  let findT = 0;
  async function find(more) { const f = A.find; if (!f) return; const q = f.q.trim(); if (q.length < 2) return drawSide(); if (!more) { f.busy = true; f.error = ''; drawSide(); }
    // (A search goes through so many messages at a time: with nothing found in them, it goes on by itself.)
    let r, to = more ? f.next : 0; do { r = await post('/find', { q, ...(to ? { before: to } : {}) }).catch(() => null); if (A.find !== f || f.q.trim() !== q) return; to = r && r.status === 200 && r.data.more ? r.data.next : 0; } while (to && !r.data.found.length);
    f.busy = false; if (!r || r.status !== 200) f.error = why(r); else { f.found = more ? [...f.found, ...r.data.found] : r.data.found; f.more = !!r.data.more; f.next = to; } drawSide(); }
  const endFind = () => { A.find = null; const i = $('#msFind'); i.value = ''; drawSide(); if (!touch()) i.focus({ preventScroll: true }); };

  // ── WHAT IS PRESSED ──
  const ACT = {
    bars: () => window.dispatchEvent(new CustomEvent('gf:side')), list: () => { saveDraft(); A.open = ''; A.reply = A.edit = null; address(); here(); drawAll(); }, invite, details, endfind: endFind, retry: () => { A.error = ''; draw(); start(); }, reload: () => load(A.open, { anew: true }), older: () => { const l = box(A.open); if (l && !l.busy) load(A.open, { before: l.low }); }, last: () => load(A.open, { anew: true }), archived: () => { A.archived = !A.archived; drawSide(); }, findmore: () => find(true),
    unreply: () => { A.reply = null; drawBox(); saveDraft(); }, unedit: endEdit, plus: attachMenu,
  };
  function press(e) {
    const b = e.target.closest('button'); if (menu && !menu.el.contains(e.target) && !(b && b === menu.from)) shutMenu(); if (e.target.id === 'msIn') return offer(); if (pick && !e.target.closest('.ms-names')) noPick(); if (!b || b.disabled || b.closest('.ms-panel')) return; const d = b.dataset; // (a window beside the chat hears its own)
    if (d.a && ACT[d.a]) return ACT[d.a](b); if (d.c) { if (A.find) A.find.at = d.to || ''; return openChat(d.c, d.to ? { around: d.to } : {}); }
    if (d.jump) { const l = box(A.open); return l && l.by.has(d.jump) ? flash(d.jump) : load(A.open, { around: d.jump }); } if (d.see) return see(d.see, d.name); if (d.save && d.name) return save(d.save, d.name); if (d.shared) return shared(d.shared, b.closest('[data-m]').dataset.m);
    if (d.ai) { hide(true); if (hooks.open) hooks.open(d.ai, A.team); return; }
    if (d.re) { const m = msgOf(b.closest('[data-m]')); return m && works() && react(m, d.re); } if (d.again) { const p = A.pend.find((x) => x.nonce === d.again); if (p) { delete p.err; keepPend(); draw(); flush(); } return; } if (d.undo) { done(d.undo); return draw(); }
    if (d.unfile) { A.files.splice(Number(d.unfile), 1); drawBox(); return touch() ? undefined : focusBox(); } if (b.closest('.ms-names')) return choose(Number(d.name));
  }
  function keys(e) {
    // (What is pressed here is Messages' own: Coder's keys, in the page under it, hear nothing of it.)
    if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
    const over1 = pops.filter((p) => !p.side).at(-1), by = pops.find((p) => p.side); // (the window over the page, which holds the keyboard; the one beside the chat, which does not)
    if (e.key === 'Escape') { if (shutMenu()) return; if (over1) return over1.leave(); if (pick) return noPick(); if (by && (by.el.contains(e.target) || !(A.find || A.edit || A.reply))) return by.leave(); if (A.find) return endFind(); if (A.edit) return endEdit(); if (A.reply) return ACT.unreply(); return; }
    if (menu && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) { e.preventDefault(); const l = [...menu.el.querySelectorAll('button')], i = l.indexOf(document.activeElement); return l[(i + (/Down|Right/.test(e.key) ? 1 : -1) + l.length) % l.length].focus(); }
    if (menu && e.key === 'Tab') { e.preventDefault(); return shutMenu(); }
    if (e.key === 'Tab' && over1) { const l = [...over1.el.querySelectorAll('button:not([disabled]),input,textarea')].filter((x) => x.getClientRects().length), i = l.indexOf(document.activeElement); if ((e.shiftKey && i <= 0) || (!e.shiftKey && i === l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); } return; }
    if (e.target.id !== 'msIn') { const m = e.target.closest && e.target.closest('[data-m]'); if (m && e.target === m) { if (e.key === 'Enter') { e.preventDefault(); return openMenu(m); } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const l = $$('[data-m]'), n = l[l.indexOf(m) + (e.key === 'ArrowUp' ? -1 : 1)]; e.preventDefault(); if (n) n.focus(); else focusBox(); } } return; }
    if (pick) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pick.i = (pick.i + (e.key === 'ArrowDown' ? 1 : -1) + pick.l.length) % pick.l.length; $$('.ms-names [data-name]').forEach((x, i) => { x.classList.toggle('on', i === pick.i); x.setAttribute('aria-selected', i === pick.i); if (i === pick.i) x.scrollIntoView({ block: 'nearest' }); }); e.target.setAttribute('aria-activedescendant', 'msName' + pick.i); return; } if (/^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) return void setTimeout(() => { if (pick) offer(); }); if ((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) { e.preventDefault(); return choose(pick.i); } }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch()) { e.preventDefault(); return submit(); }
    if (e.key === 'ArrowUp' && !e.target.value) { const l = $$('[data-m]'); if (l.length) { e.preventDefault(); l.at(-1).focus(); } }
  }
  function wire() {
    for (const x of [root, side, top]) { if (x !== top) x.addEventListener('click', (e) => { if (x === side || !side.contains(e.target)) press(e); }); // (on a phone the list is in the page's own part)
       if (x === top) x.addEventListener('click', (e) => { const b = e.target.closest('[data-save][data-name]'); if (b) save(b.dataset.save, b.dataset.name); }); x.addEventListener('keydown', (e) => { if (x !== root || !side.contains(e.target)) keys(e); });
    }
    root.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('.ms-box')) submit(); });
    side.addEventListener('input', (e) => { if (e.target.id !== 'msFind') return; const q = e.target.value; if (!q.trim()) { A.find = null; return drawSide(); } if (!A.find) A.find = { q, found: [], busy: true }; A.find.q = q; clearTimeout(findT); findT = setTimeout(find, 250); drawSide(); });
    root.addEventListener('input', (e) => { if (e.target.id === 'msIn') { for (const [id, n] of [...A.picked]) if (!hasAt(e.target.value, n)) A.picked.delete(id); /* (a picked name that was erased is picked no more) */ grow(); typing(); saveDraft(); offer(); } });
    root.addEventListener('change', (e) => { if (e.target.id === 'msFile') { attach(e.target.files); e.target.value = ''; } });
    root.addEventListener('paste', (e) => { const f = e.target.id === 'msIn' && e.clipboardData ? [...e.clipboardData.files] : []; if (f.length) { e.preventDefault(); attach(f); } });
    root.addEventListener('dragover', (e) => { if (A.open && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); root.classList.add('is-drop'); } }); root.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !root.contains(e.relatedTarget)) root.classList.remove('is-drop'); }); root.addEventListener('drop', (e) => { root.classList.remove('is-drop'); if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); attach(e.dataTransfer.files); } });
    // (Beside a message under the pointer: ···. It stays while its menu is open.)
    root.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch' || menu) return; const el = e.target.closest('.ms-main [data-m]'), in1 = el && $('.ms-bs', el); if (!el || (bar && bar.parentNode === in1)) return; hideBar(); if (!msgOf(el)) return;
      bar = document.createElement('button'); bar.type = 'button'; bar.tabIndex = -1; bar.className = 'ms-bar'; bar.setAttribute('aria-label', 'More'); bar.setAttribute('aria-haspopup', 'menu'); bar.innerHTML = svg(I.more); in1.append(bar);
      bar.onclick = (x) => { x.stopPropagation(); noPick(); openMenu(el, bar); };
    });
    root.addEventListener('pointerleave', () => { if (!menu) hideBar(); });
    // (A phone: hold it for the menu, or pull it to the right to reply.)
    let hold = 0, at = null, held = false; const stop = () => { clearTimeout(hold); if (at) at.el.style.transform = ''; at = null; };
    root.addEventListener('pointerdown', (e) => { held = false; if (e.pointerType !== 'touch') return; const el = e.target.closest('.ms-main [data-m]'); if (!el || !msgOf(el)) return; at = { x: e.clientX, y: e.clientY, el, dx: 0 }; hold = setTimeout(() => { held = true; stop(); if (window.gfHaptic) window.gfHaptic('light'); openMenu(el); }, HOLD_MS); });
    root.addEventListener('pointermove', (e) => { if (!at) return; const dx = e.clientX - at.x, dy = e.clientY - at.y; if (Math.hypot(dx, dy) > 9) clearTimeout(hold); if (Math.abs(dy) > 24 && Math.abs(dy) > dx) return stop(); at.dx = dx; if (dx > 12 && works()) at.el.style.transform = 'translateX(' + Math.min(64, dx) + 'px)'; });
    root.addEventListener('pointerup', () => { const p = at; stop(); if (p && p.dx > 56) { const m = msgOf(p.el); if (m) replyTo(m); } }); root.addEventListener('pointercancel', stop);
    root.addEventListener('contextmenu', (e) => { if (touch() && e.target.closest('[data-m]')) e.preventDefault(); });
    root.addEventListener('click', (e) => { if (held && e.target.closest('[data-m]')) { e.preventDefault(); e.stopPropagation(); held = false; } }, true);
    root.addEventListener('scroll', (e) => { if (!e.target.classList || !e.target.classList.contains('ms-log')) return; hideBar(); if (menu && menu.on) shutMenu(); const l = box(A.open); if (e.target.scrollTop < 80 && l && l.loaded && l.more && !l.busy && e.target.scrollHeight > e.target.clientHeight) load(A.open, { before: l.low }); if (l && l.loaded && l.cut && !l.busy && e.target.scrollHeight - e.target.scrollTop - e.target.clientHeight < 200) load(A.open, { after: Math.max(...[...l.by.values()].map((m) => m.n)) }); if (atEnd()) { const c = chatOf(A.open); if (c && c.unread) { read(); draw(); } } }, true);
    document.addEventListener('pointerdown', (e) => { if (menu && !menu.el.contains(e.target) && !root.contains(e.target) && !side.contains(e.target) && !(menu.from && menu.from.contains(e.target))) shutMenu(); }, true);
    // (Another place at the top, or a chat or page of Coder's in the side menu on a phone, leaves this one.)
    document.addEventListener('click', (e) => { if (!shown() || !e.target.closest || side.contains(e.target) || e.target.closest('.gf-sidetop')) return; const p = e.target.closest('.gf-place, .gf-tab:not(#gfTabYou)'); if ((p && p !== spot) || (!p && e.target.closest('.gf-col button, .gf-col .gf-item') && !e.target.closest('.gf-me, .gf-updbox, .ac-card'))) hide(true); setTimeout(() => { const P = window.CoderPage; if (shown() && P && P.cur && !P.cur.set) hide(); }, 0); }, true); // (or a page opened from the person's line)
    addEventListener('keydown', (e) => { if (shown() && e.key === 'Escape' && e.target === document.body && !document.body.classList.contains('cd-set-open')) { e.stopImmediatePropagation(); keys(e); } }, true);
    addEventListener('resize', () => { settle(); });
  }

  // ── COMING AND GOING ──
  async function start() { if (!live()) return; const team = A.team, r = await get('/start').catch(() => null); if (team !== A.team) return; if (r && r.status === 403) return left(why(r), r); if (!r || r.status !== 200) { A.error = r && r.data && r.data.error ? r.data.error : 'Messages could not be loaded.'; return draw(); } A.me = r.data.me; A.pend = store.get(key('p'), []); lists(r.data); fresh({ ...r.data, msgs: [] }); if (shown()) goTo(); connect(); }
  let want = null, placeWas = '';
  /** The chat asked for, or on a wide screen the last one. */
  function goTo(on) { const w = want; want = null; if (w && chatOf(w)) return openChat(w, { replace: !(on && A.open && A.open !== w) }); if (w) toast('That chat is not there, or not for you.'); if (!A.open && !narrow()) { const x = chatOf(store.get(key('last'), '')) || sorted().find((y) => !y.archived); if (x) openChat(x.id, { replace: true }); } }
  /** The team the page is in (team.js: the switch at the bottom left; another team is another load of the page). */
  const inTeam = () => { try { return (window.Auth && window.Auth.team && window.Auth.team()) || ''; } catch (e) { return ''; } }, placed = () => !!A.team && A.team === inTeam();
  /** The Team list was read again: its name, and whether it is read only now. */
  function told() { const G = window.gfTeam; if (!G || !G.list) return; A.teams = G.list.on ? G.list.teams.filter((t) => t.stop !== 'gone' && t.stop !== 'off' && !t.noMessages) : []; if (!A.team && A.teams.length) { A.team = (T0(inTeam()) || A.teams[0]).id; A.error = ''; start(); } draw(); }
  const T0 = (id) => A.teams.find((t) => t.id === id);
  function show(o = {}) {
    if (!A.on) return false; const q = new URLSearchParams(location.pathname === '/messages' ? location.search : ''), t = o.team || q.get('team') || '', c = o.chat || q.get('c') || '', to = T0(t) || T0(A.team);
    // (A chat of a team the page is not in, from a notification: the page goes there first.)
    if (to && to.id !== inTeam()) { if (window.gfTeam) window.gfTeam.go(to, '/messages?team=' + to.id + (c ? '&c=' + c : '')).then((bad) => { if (bad) toast(bad); }); return true; }
    if (!root) shell();
    // (A phone's way back, to the address of the list: the list, not the chat that was open.)
    if (shown() && narrow() && A.open && !c && !want && location.pathname === '/messages') { saveDraft(); A.open = ''; A.reply = A.edit = null; }
    if (!shown()) {
      // (Coder's page is what stays under it: Settings is drawn there, and its keys and side are the app's own.)
      if (window.CoderPage && window.CoderPage.cur) { if (window.CoderPage.cur.set) window.CoderPage.back(); else window.CoderPage.close(true); }
      if (window.gfOne && window.gfOne.to) { placeWas = 'coder'; if (document.documentElement.dataset.place !== 'coder') window.gfOne.to('coder'); } else if ($('#gfApp').hidden) { const b = $('.gf-tab[data-agent="coder"]'); if (b) b.click(); }
      root.hidden = false; document.documentElement.classList.add('gf-msg'); store.set('place', 1); settle();
    }
    want = c || want; if (A.loaded) goTo(!!o.chat); // (Asked again before the list came: the chat asked for first still counts.)
    address(location.pathname === '/messages'); if ($('.ms-main')._for !== A.open) drawAll(); /* (never over what is being written) */ toEnd(); read(); draw(); mark(); here(); if (phone()) { phoneSide(); window.gfPhoneUI.place('messages'); } else window.dispatchEvent(new CustomEvent('gf:side', { detail: false })); return true;
  }
  function hide(leave) { if (!shown()) return; want = null; saveDraft(); noPick(); shutMenu(); hideBar(); pops.slice().forEach((p) => p.shut(true)); if (A.open) store.set(key('last'), A.open); if (narrow()) { A.open = ''; A.reply = A.edit = null; } root.hidden = true; document.documentElement.classList.remove('gf-msg', 'gf-msg-chat'); drawAdd(); if (leave) { store.set('place', null); if (location.pathname === '/messages') history[phone() ? 'replaceState' : 'pushState'](null, '', '/'); if (phone()) window.gfPhoneUI.left(); } if (phone()) window.gfPhoneUI.place($('#gfApp').hidden ? 'gloopy' : 'coder'); mark(); here(); }
  /** From coder.js: how to ask the server, and what else the page can do ({ open(chat), events(chat) }). */
  async function use(fn, h, n = 0) {
    // (No answer at all: the page's own words name Coder.)
    call = async (p, o) => { const x = await fn(p, o); if (x && x.status === 0 && x.data) x.data.error = 'Messages could not be reached. Check your connection.'; return x; }; hooks = h || {};
    const r = await call('/messages').catch(() => null);
    if (!r || !r.status || r.status >= 500) return void setTimeout(() => use(fn, h, n + 1), Math.min(60000, 2000 * 2 ** n)); // (no answer is not "off")
    if (!r || r.status !== 200 || !r.data.on) { off1 = true; if (location.pathname === '/messages') history.replaceState(null, '', '/'); return; }
    if (window.gfTeam) await window.gfTeam.load(); A.on = true; told(); addEventListener('gf:plan', told); drawSpot();
    const came = () => { clearTimeout(gone); here(); if (awake()) { L.tries = 0; if (!A.loaded) start(); else if (!L.up) { look(); connect(); } else probe(); read(); draw(); } }; let gone = 0;
    addEventListener('visibilitychange', came); addEventListener('online', () => { L.tries = 0; if (!A.loaded) return start(); /* (what was not sent is kept from before: start reads it) */ probe(); connect(); look(); flush(); }); addEventListener('offline', drawState);
    // (The desktop app's window comes to the front or leaves it. A look at another program for a moment is not told to everybody.)
    if (APP) { addEventListener('focus', came); addEventListener('blur', () => { clearTimeout(gone); gone = setTimeout(here, 5000); }); }
    addEventListener('popstate', () => { if (location.pathname !== '/messages') return hide(); if (!shown()) return show(); setTimeout(() => { mark(); phoneSide(); if (phone() && shown()) window.gfPhoneUI.place('messages'); }, 0); const c = new URLSearchParams(location.search).get('c') || ''; if (c === A.open) return; if (c && chatOf(c)) openChat(c, { replace: true }); else { saveDraft(); A.open = ''; A.reply = A.edit = null; here(); drawAll(); } });
    // (The phone's own Back in a chat leads to the list, as in the other places.)
    addEventListener('gf:list', (e) => { if (e.detail && shown() && phone() && A.open) { saveDraft(); A.open = ''; A.reply = A.edit = null; address(true); here(); drawAll(); } }); addEventListener('gf:ph', () => { settle(); seat(); });
    addEventListener('gf:route', (e) => { if (shown() && e.detail !== 'messages' && !(window.CoderPage && window.CoderPage.setKeys && window.CoderPage.setKeys[e.detail])) hide(); });
    const one = window.gofartherDesktop && window.gofartherDesktop.one; if (one && one.onPlace) { one.onPlace((id) => { if (id !== placeWas && id !== 'screen') hide(true); placeWas = id; }); }
    addEventListener('pagehide', saveDraft); if (location.pathname === '/messages' || (placed() && store.get('place', 0) && location.pathname === '/' && !location.search)) show();
  }
  window.gfMessages = { use, show, hide, on: live, placed, shown, unread, reread, plus, settings };
})();
