// MESSAGES (2026-12-25): the people of a team write to each other, and can call their own Mates in by name. Its own place at the top,
// beside Mate and Coder (#): the chats in the sidebar, the open one at the right, like the ones on a phone. The rules (who may see
// what) are the server's, src/messages-room.mjs; this is its page. Its own switch (CODER_MESSAGES): off, or in no team, nothing of it
// shows and nothing is asked but the first line. Everything of it is in this file and messages.css; coder.js only gives it `call`.
(function () {
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const svg = (d, s) => '<svg width="' + (s || 18) + '" height="' + (s || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = {
    hash: '<path d="M9.500 4l-2 16M16.500 4l-2 16M4.500 9h16M3.500 15h16"/>', back: '<path d="M15 5l-7 7 7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', find: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4"/>', bars: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>', smile: '<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500c1.800 2 5.200 2 7 0M9 9.500v.01M15 9.500v.01"/>', reply: '<path d="M10 8L5 13l5 5M5 13h9a5 5 0 0 1 5 5v1"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>', pen: '<path d="M5 19l1-4L16 5l3 3L9 18l-4 1z"/>', bin: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    send: '<path d="M12 19V5M6 11l6-6 6 6"/>', file: '<path d="M7 3.500h7l4 4V20.500H7zM14 3.500v4h4"/>', chat: '<path d="M8 9l-3 3 3 3M16 9l3 3-3 3M13.500 7l-3 10"/>', lock: '<rect x="6" y="11" width="12" height="8.500" rx="2"/><path d="M8.500 11V8.500a3.500 3.500 0 0 1 7 0V11"/>', people: '<circle cx="9" cy="9" r="3"/><path d="M3.500 19a5.500 5.500 0 0 1 11 0M16 6.500a3 3 0 0 1 0 5.500M17.500 14.500a5.500 5.500 0 0 1 3 4.500"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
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
  const face = (path, letter, id) => '<span class="ms-av ms-t' + tint(id) + '"' + (path ? ' data-pic="' + esc(path) + '"' : '') + ' aria-hidden="true">' + esc(letter) + '</span>';
  const first = (n) => ([...String(n || '?').trim()][0] || '?').toUpperCase();
  const avatar = (uid) => { const p = P(uid); return face(p.pic ? '/team/' + A.team + '/photo?uid=' + encodeURIComponent(uid) + '&v=' + p.pic : '', first(p.name), uid); };
  const withDot = (uid) => '<span class="ms-avw">' + avatar(uid) + (P(uid).here && uid !== A.me ? '<i class="ms-here" role="img" aria-label="Here now"></i>' : '') + '</span>';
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
  const when = (t) => { const n = days(t); return n < 1 ? clock(t) : n === 1 ? 'Yest.' : n < 7 ? new Date(t).toLocaleDateString([], { weekday: 'short' }) : new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' }); };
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
    if (d.t === 'here') { const p = A.people.get(d.uid); if (p) { p.here = d.on; if (shown()) { drawSide(); drawWho(); } } return; }
    if (d.t === 'typing') { const m = A.typing.get(d.chat) || new Map(); m.set(d.uid, Date.now() + 5000); A.typing.set(d.chat, m); drawTyping(); setTimeout(() => drawTyping(), 5100); }
  }
  /** Out of the team, or it is gone. */
  function left(text, r) {
    // (Still in it, but not with this sign-in: the company's own, or two steps. Nothing stays on the page; team.js says what to do, and Try again asks anew.)
    const team = A.team, stays = r && r.data && r.data.place && !['gone', 'off'].includes(r.data.place);
    drop(); shutMenu(); pops.slice().forEach((p) => p.shut()); A = { on: A.on, teams: stays ? A.teams : A.teams.filter((t) => t.id !== team), team: stays ? team : '', ...nil(), error: text }; pics.clear(); picsBig = 0; if (window.gfTeam) window.gfTeam.load(); if (shown()) address(true); drawAll(); drawSpot(); }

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
    if (!chatOf(id)) return; saveDraft(); if (A.open !== id || o.around) shutMenu(); // (The chat already open, asked for again as the page loads: a menu just opened stays. 2026-12-30.)
    if (A.open !== id) { A.open = id; A.reply = A.edit = null; A.files = held.get(id) || []; A.picked = new Map(); const d = store.get(key('d_' + id), null); drawAll(); const t = $('#msIn'), l = box(id); if (t) { t.value = (d && d.text) || ''; if (d && d.mates) A.picked = new Map(d.mates); if (d && d.reply && l && l.by.get(d.reply)) A.reply = l.by.get(d.reply); grow(); } }
    const l = box(id); if (!l || !l.loaded || o.around || l.cut) load(id, o); else { draw(); toEnd(); }
    address(o.replace); here(); read(); mates(); if (!touch()) focusBox();
  }
  const touch = () => matchMedia('(pointer: coarse)').matches, focusBox = () => { const t = $('#msIn'); if (t) t.focus({ preventScroll: true }); };
  function address(replace) { if (!shown()) return; const to = '/messages' + (A.team ? '?team=' + A.team + (A.open || want ? '&c=' + (A.open || want) : '') : ''); if (location.pathname + location.search !== to) history[replace ? 'replaceState' : 'pushState']({ gfMsg: 1 }, '', to); }
  const atEnd = () => { const el = $('.ms-log'); return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 60; }, toEnd = () => { const el = $('.ms-log'); if (el) el.scrollTop = el.scrollHeight; };
  function flash(id) { const el = $$('[data-m]').find((x) => x.dataset.m === id); if (!el) return; el.scrollIntoView({ block: 'center' }); el.classList.add('is-found'); setTimeout(() => el.classList.remove('is-found'), 1800); }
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

  // ── DRAWING ──
  const btn = (act, icon, label) => '<button type="button" class="ms-ib" data-a="' + act + '" aria-label="' + esc(label) + '" data-tip="' + esc(label) + '">' + svg(I[icon]) + '</button>';
  function shell() {
    const el = (tag, id, cls) => { const x = document.createElement(tag); x.id = id; x.className = 'ms ' + cls; return x; };
    root = el('section', 'gfMessages', 'gf-app'); root.hidden = true; root.setAttribute('aria-label', 'Messages'); root.innerHTML = '<div class="ms-main"></div>';
    side = el('div', 'gfMsgSide', 'ms-side'); side.innerHTML = '<div class="ms-h"><button type="button" class="ms-ib ms-bars" data-a="bars" aria-label="Menu">' + svg(I.bars) + '</button><h1>Messages</h1></div><div class="ms-find"><label>' + svg(I.find, 16) + '<input id="msFind" type="search" placeholder="Search" aria-label="Search messages" maxlength="100" autocomplete="off"></label>' + btn('new', 'plus', 'New chat') + '</div><div class="ms-list"></div>';
    top = el('div', 'gfMsgTop', 'ms-top0'); $('#gfShell').append(root); document.body.append(top); wire(); settle();
  }
  /** The list is the sidebar's; where the sidebar slides in over the page (a phone), it is the first screen. */
  /** The phone layout (phone-view.js): the list is its left side, over the whole screen, with the places under it. That side is "open" while no chat is. */
  const phone = () => !!(window.gfPhoneUI && window.gfPhoneUI.on()), phoneSide = () => { if (shown() && phone()) document.body.classList.toggle('gf-side-open', !A.open); };
  function settle() { if (!root) return; const n = narrow(), at = n && !phone() ? root : $('.gf-col'); phoneSide(); document.documentElement.classList.toggle('gf-msg-narrow', n); if (side.parentNode !== at) { if (at === root) root.prepend(side); else at.insertBefore(side, $('#gfUpd', at)); } }
  function rowHTML(c) {
    const m = c.last, p = A.pend.filter((x) => x.chat === c.id).at(-1), d = c.id !== A.open && store.get(key('d_' + c.id), null), t = typists(c.id);
    const line = t.length ? '<em>' + esc(c.kind === 'dm' ? 'typing…' : t[0] + ' is typing…') + '</em>' : d && d.text.trim() ? '<em>Draft:</em> ' + esc(cut(plain(d.text), 60)) : p ? 'You: ' + esc(cut(plain(p.text) || 'File', 60)) : !m ? 'Say hello' : esc(cut((m.kind === 'note' ? '' : m.ai ? m.ai.name + ': ' : m.uid === A.me ? 'You: ' : c.kind === 'dm' ? '' : nameOf(m.uid) + ': ') + what(m), 80));
    return '<button type="button" class="ms-row' + (c.id === A.open ? ' is-on' : '') + (c.unread ? ' is-new' : '') + '" data-c="' + esc(c.id) + '"' + (c.id === A.open ? ' aria-current="true"' : '') + '>' + chatFace(c) + '<span class="ms-rt"><b>' + esc(titleOf(c)) + '</b><span>' + line + '</span></span><span class="ms-rm"><time>' + (m ? when(m.at) : '') + '</time>' + (c.unread ? '<i class="ms-n" aria-label="' + c.unread + ' unread">' + (c.unread > 99 ? '99+' : c.unread) + '</i>' : '') + '</span></button>';
  }
  const set = (el, h) => { if (el && el._h !== h) { el.innerHTML = h; el._h = h; filled(el); return true; } return false; };
  /**
   * DRAWN AGAIN PIECE BY PIECE (2026-12-31). `l`: [key, html] in order, each one element. Only a piece that changed is made anew: the rest keeps
   * the keyboard's place, words selected in it and the buttons under the pointer, a screen reader is not read the whole chat again, and a chat of
   * thousands of messages does not stand still at each new one. → whether anything changed.
   */
  function patch(el, l) {
    let changed = !el._l; if (!el._l) el.textContent = ''; const had = el._l || new Map(), now = new Map(), t = document.createElement('template'), on = document.activeElement, stops = (x) => [x, ...x.querySelectorAll('button,a')];
    for (const [k, h] of l) {
      const was = had.get(k); if (was && was.h === h) { now.set(k, was); continue; }
      t.innerHTML = h; const x = filled(t.content.firstElementChild), at = was && was.el.contains(on) ? Math.max(0, stops(was.el).indexOf(on)) : -1; changed = true; now.set(k, { h, el: x });
      if (was) { was.el.replaceWith(x); if (at >= 0) (stops(x)[at] || x).focus({ preventScroll: true }); }
    }
    for (const [k, x] of had) if (!now.has(k)) { x.el.remove(); changed = true; }
    let at = el.firstChild; for (const { el: x } of now.values()) if (x === at) at = at.nextSibling; else { el.insertBefore(x, at); changed = true; }
    el._l = now; return changed;
  }
  function drawSide() {
    const el = $('.ms-list'); if (!el) return; side.classList.toggle('is-none', !A.team); // (no team to look in or write to: no search and no plus)
    if (A.find && A.find.q.trim().length > 1) {
      const f = A.find, q = f.q.trim(), ppl = [...A.chats].filter((c) => titleOf(c).toLowerCase().includes(q.toLowerCase()));
      return patch(el, [...ppl.map((c) => [c.id, rowHTML(c)]), ...(f.busy ? [['busy', '<p class="ms-none">Searching…</p>']] : f.error ? [['err', '<p class="ms-none">' + esc(f.error) + '</p>']] : !f.found.length ? (ppl.length ? [] : [['none', '<p class="ms-none">Nothing with “' + esc(q) + '”.</p>']]) : f.found.filter((m) => chatOf(m.chat)).map((m) => { const c = chatOf(m.chat); const w = plain(m.text), at = Math.max(0, w.toLowerCase().indexOf(q.toLowerCase()) - 20); return ['hit ' + m.id, '<button type="button" class="ms-row" data-c="' + esc(m.chat) + '" data-to="' + esc(m.id) + '"><span class="ms-avw">' + (m.ai ? mateFace(m.ai) : avatar(m.uid)) + '</span><span class="ms-rt"><b>' + esc(from(m)) + (c.kind === 'dm' && m.uid !== A.me && !m.ai ? '' : ' <small>' + esc(titleOf(c)) + '</small>') + '</b><span>' + esc((at ? '…' : '') + cut(w.slice(at), 90)) + '</span></span><span class="ms-rm"><time>' + when(m.at) + '</time></span></button>']; })), ...(f.more && !f.busy ? [['more', '<button type="button" class="ms-link" data-a="findmore">Show older</button>']] : [])]);
    }
    const l = sorted(), on = l.filter((c) => !c.archived), off = l.filter((c) => c.archived);
    const row = (c) => [c.id, rowHTML(c)];
    patch(el, !A.team ? [] : !A.loaded ? (A.error ? [['err', '<p class="ms-none">' + esc(A.error) + '</p>'], ['retry', '<button type="button" class="ms-btn" data-a="retry">Try again</button>']] : [['sk', '<div class="ms-sk" role="status" aria-label="Loading">' + '<i></i>'.repeat(5) + '</div>']]) : [...on.map(row), ...(off.length ? [['archived', '<button type="button" class="ms-link" data-a="archived" aria-expanded="' + A.archived + '">' + (A.archived ? 'Hide archived' : 'Archived (' + off.length + ')') + '</button>'], ...(A.archived ? off.map(row) : [])] : [])]);
  }
  const typists = (id) => [...(A.typing.get(id) || [])].filter(([u, t]) => t > Date.now() && u !== A.me).map(([u]) => P(u).name);
  // (The admin, and Premium seats where the admin says so, may look at a teammate's Messages: said wherever who reads this is said.)
  const others = (c) => { const m = T() || {}; return m.readBy === 'premium' ? ', your team’s admin and Premium seats' : c.people.some((u) => P(u).role === 'owner') ? '' : ' and your team’s admin'; };
  const privacy = (c) => (c.kind === 'all' ? 'Everyone in ' + ((T() || {}).name || 'the team') : (c.kind === 'dm' ? 'You two' : 'This group') + others(c)) + ' can read this';
  function headSub(c) {
    if (c.kind === 'dm') { const p = P(other(c)); return !p.in ? 'Not in the team any more' : [p.here ? 'Here now' : '', p.does].filter(Boolean).join(' · '); }
    const l = c.people.filter((u) => P(u).in), n = l.length; return c.kind === 'all' && n > 7 ? n + ' people' : ['You', ...l.filter((u) => u !== A.me).slice(0, 6).map((u) => P(u).name)].join(', ') + (n > 7 ? ' and ' + (n - 7) + ' more' : '');
  }
  const mainHTML = (c) => '<header class="ms-top"><button type="button" class="ms-ib ms-tolist" data-a="list" aria-label="Back to Messages">' + svg(I.back, 25) + '</button><button type="button" class="ms-who" data-a="details" aria-label="About this chat"></button></header><div class="ms-log" role="log" aria-label="' + esc(titleOf(c)) + '" tabindex="0"></div><div class="ms-foot"><div class="ms-state" role="status"></div><div class="ms-over"></div><div class="ms-names cd-mention" id="msNames" role="listbox" aria-label="People and your Mates" hidden></div><form class="ms-box"><button type="button" class="ms-ib" data-a="plus" aria-label="Add">' + svg(I.plus, 20) + '</button><textarea id="msIn" rows="1" maxlength="16000" aria-label="Message" aria-autocomplete="list" aria-haspopup="listbox" aria-controls="msNames"></textarea><button type="submit" class="ms-send" aria-label="Send" hidden>' + svg(I.send) + '</button></form><input type="file" id="msFile" multiple hidden></div>';
  /** The whole of the right side, for another chat. */
  function drawAll() { if (!root) return; const c = chatOf(A.open), m = $('.ms-main'); document.documentElement.classList.toggle('gf-msg-chat', !!c); phoneSide(); hideBar(); m._for = c ? c.id : ''; m._h = null; if (c) m.innerHTML = mainHTML(c); noPick(); draw(); }
  function draw() {
    drawSpot(); if (!shown()) return;
    const c = chatOf(A.open), m = $('.ms-main'); if ((c ? c.id : '') !== m._for) return drawAll();
    drawSide();
    if (!c) return void set(m, '<div class="ms-empty">' + svg(A.team ? I.hash : I.people, 30) + (!A.team ? '<h2>' + esc(A.error || 'Messages are for teams') + '</h2><p>' + (A.error ? 'What you wrote stays with the people you wrote to.' : 'When you are in a team, its people can write to each other here.') + '</p>' : !A.loaded ? '' : '<p>Pick a chat to read it.</p>') + '</div>');
    const o = c.kind === 'dm' ? P(other(c)) : null;
    drawWho();
    const stick = atEnd(); if (drawLog(c)) { if (stick) toEnd(); if (window.gfMotion) window.gfMotion.said(root, c.id, $('.ms-log')); } drawState(); drawBox(); drawTyping(true);
    const t = $('#msIn'), no = !works() || (o && !o.in); t.disabled = $('.ms-box [data-a="plus"]').disabled = no; $('.ms-box').classList.toggle('is-off', no); t.placeholder = !works() ? 'This team is read only until its admin pays' : o && !o.in ? o.name + ' is not in this team any more' : 'Message, or @ one of your Mates';
  }
  function drawWho() { const c = chatOf(A.open); if (c) set($('.ms-who'), chatFace(c) + '<span class="ms-rt"><b>' + esc(titleOf(c)) + '</b><span>' + esc(headSub(c)) + '</span></span>'); }
  function drawState() { const el = $('.ms-state'); if (el) set(el, !L.up && L.tries > 1 && A.loaded ? '<span class="ms-off">' + (navigator.onLine === false ? 'You are offline. What you write is sent when you are back.' : 'Connecting…') + '</span>' : ''); }
  function drawTyping(only) { const el = $('.ms-typing'), t = typists(A.open), stick = atEnd(); if (el) { set(el, t.length ? '<span class="ms-dots" aria-hidden="true"><i></i><i></i><i></i></span>' + esc(t.length > 2 ? 'Several people are typing' : list(t) + (t.length > 1 ? ' are' : ' is') + ' typing') : ''); if (stick) toEnd(); } if (only !== true && shown()) drawSide(); }
  function quoteHTML(q) { const who = q.ai || (q.uid ? nameOf(q.uid) : ''), t = q.gone === 'early' ? 'From before you were here' : q.gone ? 'A deleted message' : cut(plain(q.text), 140) || (q.ai ? '' : 'File'); return '<button type="button" class="ms-q"' + (q.id && !q.gone ? ' data-jump="' + esc(q.id) + '"' : ' disabled') + '>' + (who && !q.gone ? '<b>' + esc(who) + '</b>' : '') + '<span>' + esc(t) + '</span></button>'; }
  function filesHTML(l) {
    return (l || []).map((f) => {
      const p = url('/files/' + f.id); if (!/^image\//.test(f.type)) return '<button type="button" class="ms-file" data-save="' + esc(f.id) + '" data-name="' + esc(f.name) + '">' + svg(I.file, 20) + '<span><b>' + esc(f.name) + '</b><small>' + size(f.size) + '</small></span></button>';
      const w = Number(f.w) || 240, h = Number(f.h) || 180, k = Math.min(1, 280 / w, 320 / h); return '<button type="button" class="ms-pic" data-see="' + esc(f.id) + '" data-name="' + esc(f.name) + '" aria-label="Open ' + esc(f.name) + '" style="width:' + Math.max(48, Math.round(w * k)) + 'px;aspect-ratio:' + w + '/' + h + '" data-pic="' + esc(p) + '"></button>';
    }).join('');
  }
  function aiHTML(m, c) {
    const a = m.ai, me = m.uid === A.me, busy = ['working', 'wait'].includes(a.state);
    const says = a.state === 'done' && m.text ? '<div class="ms-tx">' + words(m.text, c, true) + '</div>' + (a.more ? '<div class="ms-dim">' + (me ? 'Open it for the rest.' : 'The rest is in ' + esc(P(m.uid).name) + '’s own chat with it.') + '</div>' : '') : '<div class="ms-tx' + (busy ? ' is-busy' : a.state === 'failed' ? ' is-bad' : a.elsewhere ? ' ms-dim' : '') + '">' + (busy ? '<span class="ms-dots" aria-hidden="true"><i></i><i></i><i></i></span>' : '') + esc(aiLine(m)) + '</div>';
    return says + aiMore(m).map((t) => '<div class="ms-dim">' + esc(t) + '</div>').join('') + (a.pages || []).filter((p) => /^https?:\/\//.test(p.link)).map((p) => '<a class="ms-pg" href="' + esc(p.link) + '" target="_blank" rel="noopener noreferrer">' + svg(I.file, 16) + esc(p.title) + '</a>').join('') + (me && a.chat ? '<div class="ms-work"><span></span><button type="button" class="ms-open" data-ai="' + esc(a.chat) + '">Open</button></div>' : '');
  }
  function bubble(m, c) {
    const big = !m.reply && !m.ai && !(m.files || []).length && m.text && onlyEmoji(m.text), s = m.share, q = m.quote || m.reply; if (m.deleted) return '<div class="ms-b is-gone">Deleted</div>';
    const body = (q && (!m.ai || m.ai.after) ? quoteHTML(q) : '') + filesHTML(m.files) + (m.ai ? aiHTML(m, c) : m.text ? '<div class="ms-tx">' + words(m.text, c) + (m.edited ? ' <small class="ms-ed">edited</small>' : '') + '</div>' : '') +
      (s ? '<div class="ms-share"><b>' + esc(s.title) + '</b><small>' + (s.kind === 'mate' ? 'Mate chat' : 'Coder chat') + '</small></div><div class="ms-work">' + (s.off ? '<span class="ms-dim">Not shared any more</span>' : '<span></span><button type="button" class="ms-open" data-shared="' + esc(s.id) + '">Open</button>') + '</div>' : '');
    const re = Object.entries(m.reacts || {}).map(([e, l]) => '<button type="button" class="ms-re' + (l.includes(A.me) ? ' is-mine' : '') + '" data-re="' + esc(e) + '" aria-pressed="' + l.includes(A.me) + '" data-tip="' + esc(list(l.map(nameOf))) + '" aria-label="' + esc(e + ' ' + list(l.map(nameOf))) + '">' + esc(e) + (l.length > 1 ? ' ' + l.length : '') + '</button>').join('');
    return '<div class="ms-b' + (big ? ' is-big' : '') + (s || m.ai ? ' is-wide' : '') + '">' + body + '</div>' + (re ? '<div class="ms-res">' + re + '</div>' : '');
  }
  /** What a message was drawn as, for as long as it, its place among the others and the names are the same. */
  let kept = new WeakMap(), keptFor = null;
  /** The open chat's messages. → whether anything changed. */
  function drawLog(c) {
    const l = box(c.id), el = $('.ms-log');
    if (!l || (!l.loaded && !l.error)) return patch(el, [['sk', '<div class="ms-lsk" role="status" aria-label="Loading"><i></i><i></i><i></i><i></i></div>']]);
    if (l.error && !l.loaded) return patch(el, [['err', '<div class="ms-empty"><p>' + esc(l.error) + '</p><button type="button" class="ms-btn" data-a="reload">Try again</button></div>']]);
    const ms = [...l.by.values()].sort((a, b) => a.n - b.n), pend = A.pend.filter((p) => p.chat === c.id).map((p) => ({ ...p, reply: null, id: p.nonce, uid: A.me, kind: 'text', pend: true })), show = [...ms, ...(l.cut ? [] : pend)], out = [], mine = ms.filter((m) => m.uid === A.me && !m.ai && m.kind !== 'note').at(-1), whom = (m) => (m.ai ? 'ai ' + m.uid + m.ai.name : m.uid);
    let was = null; atNow = atOf(c); if (keptFor !== atNow || kept.people !== A.people) { kept = new WeakMap(); kept.people = A.people; keptFor = atNow; }
    show.forEach((m, i) => {
      const next = show[i + 1], gap = !was || m.at - was.at > GAP_MS || day(m.at) !== day(was.at);
      if (gap) out.push(['day ' + m.id, '<div class="ms-day">' + esc(dated(m.at)) + '</div>']);
      if (m.kind === 'note') { out.push([m.id, '<div class="ms-note">' + esc(noteText(m)) + '</div>']); was = m; return; }
      const run = (a, b) => a && b && a.kind !== 'note' && b.kind !== 'note' && whom(a) === whom(b) && Math.abs(b.at - a.at) < RUN_MS && day(a.at) === day(b.at);
      const start = gap || !run(was, m), end = !run(m, next), me = m.uid === A.me && !m.ai, had = kept.get(m), as = start + ' ' + end;
      const h = had && had.as === as ? had.h : '<div class="ms-m' + (me ? ' is-me' : '') + (start ? ' is-top' : '') + (end ? ' is-end' : '') + (m.pend ? ' is-pend' : '') + '"' + (m.pend ? '' : ' data-m="' + esc(m.id) + '" tabindex="-1"') + '>' + (me ? '' : '<span class="ms-face">' + (end ? (m.ai ? mateFace(m.ai) : avatar(m.uid)) : '') + '</span>') + '<div class="ms-in">' + (start && !me && (c.kind !== 'dm' || m.ai) ? '<span class="ms-name">' + esc(fromLong(m)) + '</span>' : '') + bubble(m, c) + '<time class="ms-time">' + clock(m.at) + '</time></div></div>'; if (!had || had.h !== h) kept.set(m, { as, h }); out.push([m.id, h]);
      if (A.said.has(m.id)) out.push(['said ' + m.id, '<div class="ms-quiet" role="status">' + esc(A.said.get(m.id)) + '</div>']);
      if (m.pend) { if (m.err) out.push(['fail ' + m.id, '<div class="ms-fail" role="alert">' + esc(m.err) + ' <button type="button" data-again="' + esc(m.nonce) + '">Try again</button> <button type="button" data-undo="' + esc(m.nonce) + '">Remove</button></div>']); else if (m.off) out.push(['off ' + m.id, '<div class="ms-seen">Not sent yet</div>']); }
      else if (m === mine && !pend.length) { const all = c.people.filter((u) => u !== A.me && P(u).in), by = all.filter((u) => (c.seen[u] || 0) >= m.n); if (by.length) out.push(['read', '<div class="ms-seen">' + esc(c.kind === 'dm' ? 'Read' : by.length === all.length && by.length > 1 ? 'Read by everyone' : 'Read by ' + (by.length < 4 ? list(by.map((u) => P(u).name)) : by.length)) + '</div>']); }
      was = m;
    });
    atNow = null;
    const begin = l.more ? ['older', '<button type="button" class="ms-link ms-older" data-a="older">Show earlier messages</button>'] : ['lock', '<p class="ms-lock">' + svg(I.lock, 14) + esc(privacy(c)) + '</p>'], none = show.some((m) => m.kind !== 'note') || l.more ? [] : [['hello', '<div class="ms-hello">' + chatFace(c) + '<b>' + esc(titleOf(c)) + '</b><span>No messages yet. Write the first one.</span></div>']];
    const a = patch(el, [['in', '<div class="ms-log-in"></div>'], ...(l.cut ? [['last', '<button type="button" class="ms-btn ms-last" data-a="last">' + svg(I.down, 15) + 'Go to the last message</button>']] : [])]), b = patch(el.firstChild, [begin, ...out, ...none, ['typing', '<div class="ms-typing" aria-live="polite"></div>']]);
    // (An open menu's message, made anew under it.)
    if (menu && menu.id && !menu.on.isConnected) { const on = el.firstChild._l.get(menu.id); if (on) { menu.on = on.el; on.el.classList.add('is-held'); } }
    return a || b;
  }
  function drawBox() {
    const el = $('.ms-over'), t = $('#msIn'); if (!el || !t) return; const w = calls(t.value).map((m) => m.name), r = A.reply, n = w.length ? along() : 0, stick = atEnd();
    set(el, (A.edit ? '<div class="ms-rep">' + svg(I.pen, 16) + '<div><b>Edit your message</b><span>' + esc(cut(what(A.edit), 100)) + '</span></div>' + btn('unedit', 'x', 'Stop editing') + '</div>' : r ? '<div class="ms-rep">' + svg(I.reply, 16) + '<div><b>' + esc(from(r)) + '</b><span>' + esc(cut(what(r), 100)) + '</span></div>' + btn('unreply', 'x', 'Do not reply to it') + '</div>' : '') +
      (A.files.length ? '<div class="ms-att">' + A.files.map((f, i) => '<span class="' + (f.busy ? 'is-busy' : '') + '">' + (f.src ? '<img alt="" data-own="' + i + '">' : svg(I.file, 18)) + '<b>' + esc(f.name) + '</b><button type="button" data-unfile="' + i + '" aria-label="Remove ' + esc(f.name) + '">' + svg(I.x, 13) + '</button></span>').join('') + '</div>' : '') +
      (w.length && !A.edit ? '<p class="ms-hint">' + esc(list(w) + (n ? ' will see your message and ' + (n === 1 ? 'the one you reply to.' : 'the ' + n + ' before it in this reply.') : ' will see only this message.') + ' ' + (w.length > 1 ? 'Their answers show' : 'The answer shows') + ' here.') + '</p>' : ''));
    for (const i of el.querySelectorAll('img[data-own]')) { const f = A.files[i.dataset.own]; if (f && i._of !== f) { i._of = f; i.src = f.src; } } // (never in the text compared at each letter: a picture may be 30 MB)
    $('.ms-send').hidden = !(t.value.trim() || A.files.some((f) => f.id)); if (stick) toEnd();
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

  // ── A MESSAGE'S OWN MENU: buttons beside it on a computer, press and hold on a phone (or swipe to reply) ──
  const msgOf = (el) => { const l = box(A.open), m = el && l && l.by.get(el.dataset.m); return m && !m.deleted ? m : null; };
  const hideBar = () => { if (bar) bar.remove(); bar = null; };
  /** The keyboard goes back to where it was before: the message, or the box. (Not on a phone, whose keyboard would come up.) */
  function shutMenu() { if (!menu) return false; const { el, on, was } = menu, held = el.contains(document.activeElement), back = was && was.isConnected && was !== document.body ? was : on; menu = null; el.remove(); if (on) on.classList.remove('is-held'); if (held && !touch()) { if (back && back.isConnected) back.focus({ preventScroll: true }); else focusBox(); } return true; }
  /** The answer of one's own Mate that this message replies to, somewhere up the line: a teammate's words could go on to it. */
  function toMine(m) { const l = box(m.chat); for (let q = m, i = 0; q && i < 20; i++) { q = q.reply && l.by.get(q.reply.id); if (q && q.ai && q.uid === A.me) return q.ai; } return null; }
  function float(html, label, at, up) {
    shutMenu(); hideBar(); const b = document.createElement('div'); b.className = 'ms-menu'; b.setAttribute('role', 'menu'); b.setAttribute('aria-label', label); b.innerHTML = html; top.append(b); menu = { el: b, was: document.activeElement };
    const h = b.offsetHeight, y = up || at.bottom + 6 + h > innerHeight - 8 ? at.top - h - 6 : at.bottom + 6; b.style.left = Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, at.right0 ? at.right - b.offsetWidth : at.left)) + 'px'; b.style.top = Math.max(8, y) + 'px'; const f = b.querySelector('button'); if (f) f.focus({ preventScroll: true }); return b;
  }
  function addAt(ai) { const t = $('#msIn'); A.picked.set(ai.chat, ai.name); if (!hasAt(t.value, ai.name)) t.value = '@' + ai.name + ' ' + t.value; }
  function openMenu(el, small) {
    const m0 = msgOf(el), m = m0; if (!m) return; const me = m.uid === A.me, w = !m.ai ? toMine(m) : null, it = (k, ic, n, bad) => '<button type="button" role="menuitem" data-do="' + k + '"' + (bad ? ' class="is-bad"' : '') + '>' + svg(I[ic]) + '<span>' + esc(n) + '</span></button>', r = $('.ms-b', el).getBoundingClientRect();
    const b = float((works() ? '<div class="ms-emo">' + EMOJI.map((e) => '<button type="button" role="menuitem" data-emo="' + e + '" aria-label="React with ' + e + '"' + (((m.reacts || {})[e] || []).includes(A.me) ? ' class="is-mine"' : '') + '>' + e + '</button>').join('') + '</div>' : '') +
      (small ? '' : '<p class="ms-mt">' + clock(m.at) + '</p>' + (works() ? it('reply', 'reply', 'Reply') : '') + (m.text ? it('copy', 'copy', 'Copy') : '') + (w && !me && works() ? it('tell', 'chat', 'Send this to ' + w.name) : '') + (me && m.ai && ['working', 'wait', 'needs'].includes(m.ai.state) ? it('halt', 'stop', 'Stop it') : '') + (me && !m.ai && works() ? it('edit', 'pen', 'Edit') : '') + (me && m.share && !m.share.off ? it('unshare', 'lock', 'Take the chat back') : '') + (me ? it('del', 'bin', 'Delete', true) : '')), 'This message', { top: r.top, bottom: r.bottom, left: r.left, right: r.right, right0: el.classList.contains('is-me') });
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

  // ── NOTICES ──
  function toast(text, go, face2) {
    if (toastEl) toastEl.remove(); const el = document.createElement(go ? 'button' : 'div'); el.className = 'ms ms-toast' + (go ? ' is-msg' : ''); el.setAttribute('role', 'status'); el.innerHTML = (face2 || '') + '<span>' + text.split('\n').map((x, i, l) => (i === 0 && l.length > 1 ? '<b>' + esc(x) + '</b>' : esc(x))).join('<br>') + '</span>'; if (go) el.onclick = () => { el.remove(); go(); };
    document.body.append(filled(el)); toastEl = el; setTimeout(() => el.remove(), 6000);
  }
  function ring(m) {
    const c = chatOf(m.chat); if (!c) return; const title = c.kind === 'dm' ? from(m) : from(m) + ' in ' + titleOf(c), text = cut(what(m), 120), go = () => show({ team: A.team, chat: m.chat }), D = APP;
    // (Once: by the system while the window is not in front, on the page while it is. The app's own switch for its notifications counts here too: coder.js, localNotifyOn.)
    if (D && !seen() && typeof Notification !== 'undefined' && localStorage.getItem('gf_local_notify') !== '0') { try { const n = new Notification(title, { body: text, tag: 'messages-' + m.chat, icon: '/icons/icon-192.png' }); n.onclick = () => { n.close(); go(); /* (before its window comes to the front: the chat that was open is not read by it) */ try { window.focus(); if (D.desk && D.desk.focus) D.desk.focus(); } catch (e) { /* its own window */ } }; } catch (e) { /* not allowed */ } }
    if (seen()) toast(title + '\n' + text, go, m.ai ? mateFace(m.ai) : avatar(m.uid));
  }

  // ── SMALL WINDOWS ──
  function pop(title, html, o = {}) {
    shutMenu(); const el = document.createElement('div'); el.className = 'ms-pop' + (o.wide ? ' is-wide' : ''); el.innerHTML = '<div class="ms-win" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><header><h2>' + esc(title) + '</h2><button type="button" class="ms-ib" data-shut aria-label="Close">' + svg(I.x) + '</button></header><div class="ms-body">' + html + '</div></div>';
    const was = document.activeElement, p = { el, body: el.querySelector('.ms-body'), shut: () => { el.remove(); pops = pops.filter((x) => x !== p); if (was && was.isConnected) was.focus({ preventScroll: true }); } };
    el.addEventListener('pointerdown', (e) => { if (e.target === el) p.shut(); }); el.querySelector('[data-shut]').onclick = p.shut; top.append(filled(el)); pops.push(p); const f = (!touch() && el.querySelector('[data-first]')) || el.querySelector('[data-shut]'); f.focus({ preventScroll: true }); return p;
  }
  const err = (p, t) => { let e = p.el.querySelector('.ms-err'); if (!e) { e = document.createElement('p'); e.className = 'ms-err'; e.setAttribute('role', 'alert'); p.body.append(e); } e.textContent = t; };
  const team = () => [...A.people.values()].filter((p) => p.in && p.uid !== A.me).sort((a, b) => a.name.localeCompare(b.name));
  const personRow = (p, x) => '<button type="button" class="ms-row ms-p" data-u="' + esc(p.uid) + '"' + (x === undefined ? '' : ' aria-pressed="' + x + '"') + '>' + withDot(p.uid) + '<span class="ms-rt"><b>' + esc(p.name) + '</b><span>' + esc(p.does || '') + '</span></span>' + (x ? '<span class="ms-tick">' + svg(I.check, 16) + '</span>' : '') + '</button>';
  function chooser(p, sel, keep) { const inp = p.el.querySelector('[data-q]'), l = p.el.querySelector('[data-people]'), d = () => { const q = inp.value.trim().toLowerCase(), t = team().filter((x) => keep(x) && x.name.toLowerCase().includes(q)); l.innerHTML = t.map((x) => personRow(x, sel ? sel.has(x.uid) : undefined)).join('') || '<p class="ms-none">' + (q ? 'Nobody by that name.' : team().length ? 'Everybody is in it already.' : 'You are the only one in this team so far.') + '</p>'; filled(l); }; inp.oninput = d; d(); return d; }
  /** A window's inside made anew: the keyboard stays on what it was on (or goes to the search box that came), and a name or a search being typed stays typed. */
  function refill(p, h) {
    const on = document.activeElement, sig = (x) => x.tagName + x.type + Object.entries(x.dataset).filter(([k]) => k !== 'sure').map(String), was = p.body.contains(on) ? sig(on) : '', typed = $$('input[data-name],input[data-q]', p.body).filter((x) => x === on || x.dataset.q !== undefined).map((x) => [sig(x), x.value]);
    p.body.innerHTML = p.h = h; filled(p.body); const all = $$('button,input', p.body); for (const [k, v] of typed) { const x = all.find((y) => sig(y) === k); if (x) x.value = v; }
    return () => { if (was) (all.find((y) => sig(y) === was) || $('[data-q]', p.body) || p.el.querySelector('[data-shut]')).focus({ preventScroll: true }); };
  }
  const have = (c) => { if (c) A.chats = [...A.chats.filter((x) => x.id !== c.id), c]; };
  function newChat() {
    const p = pop('New chat', '<input class="ms-inp" data-q data-first type="search" placeholder="Search people" aria-label="Search people"><button type="button" class="ms-row ms-p" data-group><span class="ms-avw"><span class="ms-av ms-t1">' + svg(I.people, 18) + '</span></span><span class="ms-rt"><b>New group</b><span>For a few of you</span></span></button><div data-people></div>'); chooser(p, null, () => true);
    p.body.onclick = async (e) => { if (e.target.closest('[data-group]')) { p.shut(); return groupMaker(); } const u = e.target.closest('[data-u]'); if (!u) return; const r = await post('/dm', { uid: u.dataset.u }).catch(() => null); if (!r || r.status !== 200) return err(p, why(r)); p.shut(); have(r.data.chat); openChat(r.data.id); };
  }
  /** A picture made small enough on this computer: a square of 320. */
  async function small(f) { const src = await dataOf(f), im = new Image(); await new Promise((ok) => { im.onload = im.onerror = ok; im.src = src; }); if (!im.naturalWidth) return null; const c = document.createElement('canvas'), s = Math.min(im.naturalWidth, im.naturalHeight); c.width = c.height = 320; c.getContext('2d').drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, 320, 320); const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86)); return b ? new File([b], 'picture.jpg', { type: 'image/jpeg' }) : null; }
  const setPic = async (c, f) => { const b = await small(f); if (!b) return { data: { error: 'Use a JPEG, PNG or WebP picture.' } }; return get('/pic?chat=' + c.id + '&ver=' + c.ver, { method: 'POST', raw: b }); };
  function groupMaker() {
    const sel = new Set(); let f = null; const p = pop('New group', '<div class="ms-gtop"><label class="ms-gpic" data-tip="Add a picture"><span class="ms-av ms-t1" data-face>' + svg(I.people, 24) + '</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="The group’s picture"></label><input class="ms-inp" data-name data-first maxlength="60" placeholder="Group name (optional)" aria-label="Group name (optional)"></div><input class="ms-inp" data-q type="search" placeholder="Add people" aria-label="Add people"><div data-people></div><p class="ms-dim">' + svg(I.lock, 14) + 'Private to the people in it.</p><div class="ms-acts"><button type="button" class="ms-btn is-main" data-make disabled>Make group</button></div>');
    const d = chooser(p, sel, () => true), n = p.el.querySelector('[data-name]'), go = p.el.querySelector('[data-make]'), ok = () => { go.disabled = !sel.size; }; let mark = '', asked = ''; // (`mark`: this group's own number. Its answer lost and pressed again, it is the same group; another name or other people make another.)
    p.el.querySelector('.ms-gpic input').onchange = async (e) => { f = e.target.files[0] || null; const b = f && (await small(f)); if (!b) { f = null; return err(p, 'Use a JPEG, PNG or WebP picture.'); } p.el.querySelector('[data-face]').innerHTML = '<img alt="" src="' + (await dataOf(b)) + '">'; };
    p.body.addEventListener('click', async (e) => {
      const u = e.target.closest('[data-u]'); if (u) { const x = u.dataset.u; if (sel.has(x)) sel.delete(x); else sel.add(x); d(); return ok(); }
      if (!e.target.closest('[data-make]')) return; go.disabled = true; const g = { name: n.value.trim(), people: [...sel].sort() }; if (asked !== JSON.stringify(g)) { asked = JSON.stringify(g); mark = nonce(); } const r = await post('/group', { ...g, nonce: mark }).catch(() => null); if (!r || r.status !== 200) { ok(); return err(p, why(r)); }
      have(r.data.chat); if (f) { const q = await setPic(r.data.chat, f).catch(() => null); if (q && q.status === 200) have(q.data.chat); else toast('The group is made, but its picture did not go up.'); } p.shut(); openChat(r.data.id);
    });
  }
  function details() {
    const c0 = chatOf(A.open); if (!c0) return; const id = c0.id, p = pop('About this chat', ''); let adding = null, busy = false;
    const seg = (c) => '<div class="ms-seg" role="radiogroup" aria-label="Notifications">' + [['all', 'All'], ['me', 'Only @me'], ['off', 'Off']].map(([k, n]) => '<button type="button" role="radio" aria-checked="' + (c.notify === k) + '" data-notify="' + k + '">' + n + '</button>').join('') + '</div>';
    const d = (again) => {
      const c = chatOf(id); if (!c) return p.shut(); const o = c.kind === 'dm' ? P(other(c)) : null, g = c.kind === 'group', ppl = c.people.filter((u) => P(u).in), mayOut = c.by === A.me || P(A.me).role === 'owner';
      const h = '<div class="ms-about">' + (g ? '<label class="ms-gpic" data-tip="Change the picture">' + chatFace(c) + '<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Change the picture"></label><input class="ms-inp" data-name maxlength="60" aria-label="Group name"' + (c.unnamed ? ' placeholder="' + esc(c.name) + '" value=""' : ' value="' + esc(c.name) + '"') + '>' : chatFace(c) + '<b>' + esc(titleOf(c)) + '</b>') + (o && o.does ? '<span>' + esc(o.does) + '</span>' : '') + '</div><p class="ms-dim">' + svg(I.lock, 14) + '<span>' + esc(privacy(c)) + '.</span></p>' +
        '<h3>Notifications</h3>' + seg(c) + '<label class="ms-line"><span>Archived</span><input type="checkbox" class="cd-switch" role="switch" data-arch' + (c.archived ? ' checked' : '') + '></label><button type="button" class="ms-line" data-all><span>Do not disturb, and a copy of your messages</span></button>' +
        (o ? '' : '<h3>' + (ppl.length === 1 ? '1 person' : ppl.length + ' people') + '</h3><div>' + ppl.map((u) => '<div class="ms-row ms-p">' + withDot(u) + '<span class="ms-rt"><b>' + esc(P(u).name + (u === A.me ? ' (you)' : '')) + '</b><span>' + esc(P(u).does || '') + '</span></span>' + (g && mayOut && u !== A.me ? '<button type="button" class="ms-link" data-out="' + esc(u) + '">Take out</button>' : '') + '</div>').join('') + '</div>' +
          (!g ? '' : adding ? '<input class="ms-inp" data-q type="search" placeholder="Add people" aria-label="Add people"><div data-people></div><p class="ms-dim">They see what is written from now on, not what was said before.</p><div class="ms-acts"><button type="button" class="ms-btn is-main" data-add>Add</button></div>' : '<div class="ms-acts"><button type="button" class="ms-btn" data-adding>Add people</button><button type="button" class="ms-btn is-bad" data-leave>Leave group</button></div>'));
      if (again === true && p.h === h) return; const back = refill(p, h);
      if (adding) adding.d = chooser(p, adding.sel, (x) => !chatOf(id).people.includes(x.uid)); back();
    };
    p.again = () => { if (!busy) d(true); }; // (the group changed, or they are not in it any more)
    const save = async (path, b) => { if (busy) return null; busy = true; const r = await (typeof path === 'string' ? post(path, b) : path).catch(() => null); busy = false; if (r && r.data && r.data.chat) have(r.data.chat); if (r && r.data && r.data.chats) lists(r.data); const ok = r && r.status === 200; if (p.el.isConnected) d(); if (!ok) err(p, why(r)); draw(); return ok ? r : null; };
    d();
    p.body.addEventListener('change', async (e) => { const c = chatOf(id), t = e.target; if (!c) return; if (t.dataset.arch !== undefined) return save('/own', { chat: id, archived: t.checked }); if (t.dataset.name !== undefined && !t.value.trim()) { t.value = c.unnamed ? '' : c.name; return; } /* (a name can be changed, not taken away) */ if (t.dataset.name !== undefined && (c.unnamed || t.value.trim() !== c.name)) return save('/set', { chat: id, name: t.value.trim(), ver: c.ver }); if (t.type === 'file' && t.files[0]) return save(setPic(c, t.files[0])); });
    p.body.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
      if (x.notify) return save('/own', { chat: id, notify: x.notify }); if (x.all !== undefined) { p.shut(); return settings(); }
      if (x.adding !== undefined) { adding = { sel: new Set() }; return d(); } if (x.u && adding) { if (adding.sel.has(x.u)) adding.sel.delete(x.u); else adding.sel.add(x.u); return adding.d(); }
      if (x.add !== undefined && adding) { const l = [...adding.sel]; if (l.length) { adding = null; save('/add', { chat: id, people: l }); } return; }
      if (x.out || x.leave !== undefined) { if (!x.sure) { x.sure = '1'; b.textContent = x.out ? 'Take out?' : 'Leave for good?'; return; } if (!x.out) leaving = id; const r = await save('/out', { chat: id, uid: x.out || A.me }); leaving = ''; if (r && !x.out) { p.shut(); A.chats = A.chats.filter((c) => c.id !== id); A.open = ''; address(true); drawAll(); } else if (r && !L.up) look(); }
    });
  }
  function settings() {
    const q = A.quiet || {}, tz = (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || 'UTC', p = pop('Messages settings', '<label class="ms-line"><span>Do not disturb<small>No notifications in these hours</small></span><input type="checkbox" class="cd-switch" role="switch" data-on' + (q.on ? ' checked' : '') + '></label><div class="ms-hours"><label>From <input type="time" class="ms-inp" data-from value="' + esc(q.from || '20:00') + '"></label><label>to <input type="time" class="ms-inp" data-to value="' + esc(q.to || '08:00') + '"></label></div><p class="ms-dim">You are told of person-to-person messages, your @name and replies to you. Each chat has its own choice.</p><h3>Your messages</h3><div class="ms-acts"><button type="button" class="ms-btn" data-save-all>Save a copy</button></div><p class="ms-dim">Your team’s admin can view your messages in this team. What you ask a Mate here is also in your own chat with it.</p>');
    const f = (s) => p.el.querySelector(s), save = async () => { if (!f('[data-from]').value || !f('[data-to]').value) return; /* (an hour half typed) */ const r = await post('/own', { quiet: { on: f('[data-on]').checked, from: f('[data-from]').value, to: f('[data-to]').value, tz } }).catch(() => null); if (!r || r.status !== 200) err(p, why(r)); else A.quiet = r.data.quiet; };
    p.body.addEventListener('change', save); p.body.addEventListener('focusout', (e) => { const k = e.target.dataset.from !== undefined ? 'from' : e.target.dataset.to !== undefined ? 'to' : ''; if (k && !e.target.value) { e.target.value = (A.quiet || {})[k] || (k === 'from' ? '20:00' : '08:00'); save(); } }); // (left empty: as it was)
    f('[data-save-all]').onclick = async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Saving…'; let out = null, after = 0; do { const r = await get('/export?after=' + after).catch(() => null); if (!r || r.status !== 200) { out = null; err(p, why(r)); break; } if (!out) out = { team: (T() || {}).name, saved: new Date().toISOString(), chats: r.data.chats, messages: [] }; out.messages.push(...r.data.messages.map((m) => ({ ...m, at: new Date(m.at).toISOString() }))); after = r.data.next; } while (after); b.disabled = false; b.textContent = 'Save a copy'; if (document.activeElement === document.body) b.focus({ preventScroll: true }); if (out) saveAs(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), 'messages.json'); };
  }
  async function saveAs(b, name) { const a = document.createElement('a'); a.href = await dataOf(b); a.download = name; document.body.append(a); a.click(); a.remove(); }
  /** What a shared copy shows of a chat's steps, and only that: what is kept on the computer (what a step printed) does not leave it. */
  const copyOf = (l) => l.filter((e) => e && typeof e === 'object').map((e) => { const o = {}; for (const k of ['type', 'kind', 'from', 'quiet', 'title', 'tool', 'name', 'verb', ...(/^(user|chatmsg|text|done|note)$/.test(e.type) ? ['text'] : [])]) if (e[k] !== undefined) o[k] = e[k]; if (e.command) o.command = String(e.command).split('\n')[0].slice(0, 200); return o; });
  async function shareMine() {
    const chat = A.open, p = pop('Share a chat', '<p class="ms-dim">They see a copy of it as it is now, to read only. You can take it back.</p><input class="ms-inp" data-q data-first type="search" placeholder="Search your chats" aria-label="Search your chats"><div data-l><div class="ms-sk"><i></i><i></i><i></i></div></div>'), [r, own] = await Promise.all([get('/chats').catch(() => null), hooks.chats ? Promise.resolve(hooks.chats()).catch(() => null) : null]), q = p.el.querySelector('[data-q]'), marks = new Map(); if (!p.el.isConnected) return; // (`marks`: each chat's own number, the same when it is pressed again)
    // (A chat kept on a computer: its title is known there alone, and only the app there can send it. `own`: the chats this page lists: coder.js, onlyHere.)
    const mine = new Map((own || []).map((c) => [c.id, c])), all = (r && r.data && r.data.chats) || [], here = (c) => !c.local || !own || mine.has(c.id), l = all.filter(here).map((c) => (c.local && mine.has(c.id) && mine.get(c.id).title ? { ...c, title: mine.get(c.id).title } : c));
    const d = () => { const t = l.filter((c) => c.title.toLowerCase().includes(q.value.trim().toLowerCase())); p.el.querySelector('[data-l]').innerHTML = !r || r.status !== 200 ? '<p class="ms-none">' + esc(why(r)) + '</p>' : t.map((c) => '<button type="button" class="ms-row ms-p" data-s="' + esc(c.id) + '"><span class="ms-avw">' + (c.kind === 'mate' ? mateFace(A.mates.find((x) => x.id === c.id)) : coderFace()) + '</span><span class="ms-rt"><b>' + esc(c.title) + '</b><span>' + (c.kind === 'mate' ? 'Mate chat' : 'Coder chat') + (c.local ? ' on your computer' : '') + '</span></span></button>').join('') || '<p class="ms-none">' + (l.length ? 'No chat by that name.' : 'You have no chats to share yet.') + '</p>'; if (l.length < all.length) p.el.querySelector('[data-l]').insertAdjacentHTML('beforeend', '<p class="ms-dim">A chat kept on your computer is shared from the desktop app there.</p>'); }; q.oninput = d; d();
    p.body.addEventListener('click', async (e) => { const b = e.target.closest('[data-s]'); if (!b || b.disabled) return; const c = l.find((x) => x.id === b.dataset.s); b.disabled = true; let events; if (c.local && hooks.events) { const x = await Promise.resolve(hooks.events(c.id)).catch(() => null); events = x && x.length ? copyOf(x) : undefined; } if (!marks.has(c.id)) marks.set(c.id, nonce()); const s = await post('/share', { chat, what: c.id, nonce: marks.get(c.id), ...(events ? { events, title: c.title } : {}) }).catch(() => null); if (!s || s.status !== 200) { b.disabled = false; return err(p, why(s)); } take(s.data.m); p.shut(); draw(); toEnd(); });
  }
  /** A shared chat, to read. `msg`: the message it was shared with. */
  async function shared(id, msg) {
    const p = pop('Shared chat', '<div class="ms-sk"><i></i><i></i><i></i></div>', { wide: true }); p.share = msg; p.gone = () => { p.off = true; p.body.innerHTML = '<div class="ms-empty"><p>This chat is not shared any more.</p></div>'; }; // (taken back while it is read, too: take)
    const r = await get('/shared/' + encodeURIComponent(id)).catch(() => null); if (!p.el.isConnected || p.off) return; if (!r || r.status !== 200) { if (r && r.status === 404) return p.gone(); p.body.innerHTML = '<div class="ms-empty"><p>' + esc(why(r)) + '</p></div>'; return; }
    const d = r.data; p.el.querySelector('h2').textContent = d.title; p.body.innerHTML = '<p class="ms-dim">Shared by ' + esc(d.by) + ', ' + esc(dated(d.at)) + '. To read only.' + (d.cut ? ' It is long: only its last part is here.' : '') + '</p><div class="ms-ro">' + d.events.map((e) => (e.type === 'step' ? '<div class="ms-step">' + esc(e.text) + '</div>' : '<div class="ms-m is-top' + (e.type === 'user' ? ' is-me' : '') + '"><div class="ms-in"><div class="ms-b">' + (e.from ? '<p class="ms-dim">From ' + esc(e.from) + '</p>' : '') + '<div class="ms-tx">' + words(e.text, null, e.type !== 'user') + '</div></div></div></div>')).join('') + '</div>';
  }
  const see = (id, name) => { pop(name, '<div class="ms-see" data-pic="' + esc(url('/files/' + id)) + '" data-alt="' + esc(name) + '"></div><div class="ms-acts"><button type="button" class="ms-btn" data-save="' + esc(id) + '" data-name="' + esc(name) + '">Save</button></div>', { wide: true }); };
  async function save(id, name) { const r = await get('/files/' + encodeURIComponent(id), { file: name }).catch(() => null); if (r && r.blob) saveAs(r.blob, name); else toast(why(r)); }
  function plusMenu(b) { if (shutMenu()) return; float('<button type="button" role="menuitem" data-k="file">' + svg(I.file) + '<span>Picture or file</span></button><button type="button" role="menuitem" data-k="share">' + svg(I.chat) + '<span>A Coder or Mate chat</span></button>', 'Add', b.getBoundingClientRect(), true).onclick = (e) => { const x = e.target.closest('button'); if (!x) return; shutMenu(); if (x.dataset.k === 'file') $('#msFile').click(); else shareMine(); }; }
  let findT = 0;
  async function find(more) { const f = A.find; if (!f) return; const q = f.q.trim(); if (q.length < 2) return drawSide(); if (!more) { f.busy = true; f.error = ''; drawSide(); }
    // (A search goes through so many messages at a time: with nothing found in them, it goes on by itself.)
    let r, to = more ? f.next : 0; do { r = await post('/find', { q, ...(to ? { before: to } : {}) }).catch(() => null); if (A.find !== f || f.q.trim() !== q) return; to = r && r.status === 200 && r.data.more ? r.data.next : 0; } while (to && !r.data.found.length);
    f.busy = false; if (!r || r.status !== 200) f.error = why(r); else { f.found = more ? [...f.found, ...r.data.found] : r.data.found; f.more = !!r.data.more; f.next = to; } drawSide(); }
  const endFind = () => { A.find = null; $('#msFind').value = ''; drawSide(); };

  // ── WHAT IS PRESSED ──
  const ACT = {
    bars: () => window.dispatchEvent(new CustomEvent('gf:side')), list: () => { saveDraft(); A.open = ''; A.reply = A.edit = null; address(); here(); drawAll(); }, new: newChat, details, retry: () => { A.error = ''; draw(); start(); }, reload: () => load(A.open, { anew: true }), older: () => { const l = box(A.open); if (l && !l.busy) load(A.open, { before: l.low }); }, last: () => load(A.open, { anew: true }), archived: () => { A.archived = !A.archived; drawSide(); }, findmore: () => find(true),
    unreply: () => { A.reply = null; drawBox(); saveDraft(); }, unedit: endEdit, plus: plusMenu,
  };
  function press(e) {
    const b = e.target.closest('button'); if (menu && !menu.el.contains(e.target) && !(b && b.dataset.a === 'plus') && !(b && b.closest('.ms-bar'))) shutMenu(); if (e.target.id === 'msIn') return offer(); if (pick && !e.target.closest('.ms-names')) noPick(); if (!b || b.disabled) return; const d = b.dataset;
    if (d.a && ACT[d.a]) return ACT[d.a](b); if (d.c) return openChat(d.c, d.to ? { around: d.to } : {});
    if (d.jump) { const l = box(A.open); return l && l.by.has(d.jump) ? flash(d.jump) : load(A.open, { around: d.jump }); } if (d.see) return see(d.see, d.name); if (d.save && d.name) return save(d.save, d.name); if (d.shared) return shared(d.shared, b.closest('[data-m]').dataset.m);
    if (d.ai) { hide(true); if (hooks.open) hooks.open(d.ai, A.team); return; }
    if (d.re) { const m = msgOf(b.closest('[data-m]')); return m && works() && react(m, d.re); } if (d.again) { const p = A.pend.find((x) => x.nonce === d.again); if (p) { delete p.err; keepPend(); draw(); flush(); } return; } if (d.undo) { done(d.undo); return draw(); }
    if (d.unfile) { A.files.splice(Number(d.unfile), 1); drawBox(); return touch() ? undefined : focusBox(); } if (b.closest('.ms-names')) return choose(Number(d.name));
  }
  function keys(e) {
    // (What is pressed here is Messages' own: Coder's keys, in the page under it, hear nothing of it.)
    if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
    if (e.key === 'Escape') { if (shutMenu()) return; if (pops.length) return pops.at(-1).shut(); if (pick) return noPick(); if (A.find) return endFind(); if (A.edit) return endEdit(); if (A.reply) return ACT.unreply(); return; }
    if (menu && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) { e.preventDefault(); const l = [...menu.el.querySelectorAll('button')], i = l.indexOf(document.activeElement); return l[(i + (/Down|Right/.test(e.key) ? 1 : -1) + l.length) % l.length].focus(); }
    if (e.key === 'Tab' && pops.length) { const l = [...pops.at(-1).el.querySelectorAll('button:not([disabled]),input,textarea')], i = l.indexOf(document.activeElement); if ((e.shiftKey && i <= 0) || (!e.shiftKey && i === l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); } return; }
    if (e.target.id !== 'msIn') { const m = e.target.closest && e.target.closest('[data-m]'); if (m && e.target === m) { if (e.key === 'Enter') { e.preventDefault(); return openMenu(m); } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const l = $$('[data-m]'), n = l[l.indexOf(m) + (e.key === 'ArrowUp' ? -1 : 1)]; e.preventDefault(); if (n) n.focus(); else focusBox(); } } return; }
    if (pick) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pick.i = (pick.i + (e.key === 'ArrowDown' ? 1 : -1) + pick.l.length) % pick.l.length; $$('.ms-names [data-name]').forEach((x, i) => { x.classList.toggle('on', i === pick.i); x.setAttribute('aria-selected', i === pick.i); if (i === pick.i) x.scrollIntoView({ block: 'nearest' }); }); e.target.setAttribute('aria-activedescendant', 'msName' + pick.i); return; } if (/^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) return void setTimeout(() => { if (pick) offer(); }); if ((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) { e.preventDefault(); return choose(pick.i); } }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch()) { e.preventDefault(); return submit(); }
    if (e.key === 'ArrowUp' && !e.target.value) { const l = $$('[data-m]'); if (l.length) { e.preventDefault(); l.at(-1).focus(); } }
  }
  function wire() {
    for (const x of [root, side, top]) { if (x !== top) x.addEventListener('click', (e) => { if (x === side || !side.contains(e.target)) press(e); }); // (on a phone the list is in the page's own part)
       if (x === top) x.addEventListener('click', (e) => { const b = e.target.closest('[data-save][data-name]'); if (b) save(b.dataset.save, b.dataset.name); }); x.addEventListener('keydown', (e) => { if (x !== root || !side.contains(e.target)) keys(e); });
    }
    root.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    side.addEventListener('input', (e) => { if (e.target.id !== 'msFind') return; const q = e.target.value; if (!q.trim()) { A.find = null; return drawSide(); } if (!A.find) A.find = { q, found: [], busy: true }; A.find.q = q; clearTimeout(findT); findT = setTimeout(find, 250); drawSide(); });
    root.addEventListener('input', (e) => { if (e.target.id === 'msIn') { for (const [id, n] of [...A.picked]) if (!hasAt(e.target.value, n)) A.picked.delete(id); /* (a picked name that was erased is picked no more) */ grow(); typing(); saveDraft(); offer(); } });
    root.addEventListener('change', (e) => { if (e.target.id === 'msFile') { attach(e.target.files); e.target.value = ''; } });
    root.addEventListener('paste', (e) => { const f = e.target.id === 'msIn' && e.clipboardData ? [...e.clipboardData.files] : []; if (f.length) { e.preventDefault(); attach(f); } });
    root.addEventListener('dragover', (e) => { if (A.open && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); root.classList.add('is-drop'); } }); root.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !root.contains(e.relatedTarget)) root.classList.remove('is-drop'); }); root.addEventListener('drop', (e) => { root.classList.remove('is-drop'); if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); attach(e.dataTransfer.files); } });
    // (Beside a message under the pointer.)
    root.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch' || menu) return; const el = e.target.closest('.ms-main [data-m]'); if (!el || (bar && bar.parentNode === el.querySelector('.ms-in'))) return; hideBar(); if (!msgOf(el)) return;
      bar = document.createElement('div'); bar.className = 'ms-bar'; bar.innerHTML = (works() ? '<button type="button" aria-label="React" data-b="react">' + svg(I.smile, 17) + '</button><button type="button" aria-label="Reply" data-b="reply">' + svg(I.reply, 17) + '</button>' : '') + '<button type="button" aria-label="More" data-b="more">' + svg(I.more, 17) + '</button>'; el.querySelector('.ms-in').append(bar);
      bar.onclick = (x) => { const b = x.target.closest('button'); if (!b) return; x.stopPropagation(); if (b.dataset.b === 'reply') { const m = msgOf(el); hideBar(); return m && replyTo(m); } openMenu(el, b.dataset.b === 'react'); };
    });
    root.addEventListener('pointerleave', hideBar);
    // (A phone: hold it for the menu, or pull it to the right to reply.)
    let hold = 0, at = null, held = false; const stop = () => { clearTimeout(hold); if (at) at.el.style.transform = ''; at = null; };
    root.addEventListener('pointerdown', (e) => { held = false; if (e.pointerType !== 'touch') return; const el = e.target.closest('.ms-main [data-m]'); if (!el || !msgOf(el)) return; at = { x: e.clientX, y: e.clientY, el, dx: 0 }; hold = setTimeout(() => { held = true; stop(); if (window.gfHaptic) window.gfHaptic('light'); openMenu(el); }, HOLD_MS); });
    root.addEventListener('pointermove', (e) => { if (!at) return; const dx = e.clientX - at.x, dy = e.clientY - at.y; if (Math.hypot(dx, dy) > 9) clearTimeout(hold); if (Math.abs(dy) > 24 && Math.abs(dy) > dx) return stop(); at.dx = dx; if (dx > 12 && works()) at.el.style.transform = 'translateX(' + Math.min(64, dx) + 'px)'; });
    root.addEventListener('pointerup', () => { const p = at; stop(); if (p && p.dx > 56) { const m = msgOf(p.el); if (m) replyTo(m); } }); root.addEventListener('pointercancel', stop);
    root.addEventListener('contextmenu', (e) => { if (touch() && e.target.closest('[data-m]')) e.preventDefault(); });
    root.addEventListener('click', (e) => { if (held && e.target.closest('[data-m]')) { e.preventDefault(); e.stopPropagation(); held = false; } }, true);
    root.addEventListener('scroll', (e) => { if (!e.target.classList || !e.target.classList.contains('ms-log')) return; hideBar(); if (menu && menu.on) shutMenu(); const l = box(A.open); if (e.target.scrollTop < 80 && l && l.loaded && l.more && !l.busy && e.target.scrollHeight > e.target.clientHeight) load(A.open, { before: l.low }); if (l && l.loaded && l.cut && !l.busy && e.target.scrollHeight - e.target.scrollTop - e.target.clientHeight < 200) load(A.open, { after: Math.max(...[...l.by.values()].map((m) => m.n)) }); if (atEnd()) { const c = chatOf(A.open); if (c && c.unread) { read(); draw(); } } }, true);
    document.addEventListener('pointerdown', (e) => { if (menu && !menu.el.contains(e.target) && !root.contains(e.target) && !side.contains(e.target)) shutMenu(); }, true);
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
  function hide(leave) { if (!shown()) return; want = null; saveDraft(); noPick(); shutMenu(); hideBar(); pops.slice().forEach((p) => p.shut()); if (A.open) store.set(key('last'), A.open); if (narrow()) { A.open = ''; A.reply = A.edit = null; } root.hidden = true; document.documentElement.classList.remove('gf-msg', 'gf-msg-chat'); if (leave) { store.set('place', null); if (location.pathname === '/messages') history[phone() ? 'replaceState' : 'pushState'](null, '', '/'); if (phone()) window.gfPhoneUI.left(); } if (phone()) window.gfPhoneUI.place($('#gfApp').hidden ? 'gloopy' : 'coder'); mark(); here(); }
  /** From coder.js: how to ask the server, and what else the page can do ({ open(chat), events(chat) }). */
  async function use(fn, h, n = 0) {
    call = fn; hooks = h || {};
    const r = await call('/messages').catch(() => null);
    if (!r || !r.status || r.status >= 500) return void setTimeout(() => use(fn, h, n + 1), Math.min(60000, 2000 * 2 ** n)); // (no answer is not "off")
    if (!r || r.status !== 200 || !r.data.on) { if (location.pathname === '/messages') history.replaceState(null, '', '/'); return; }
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
  window.gfMessages = { use, show, hide, on: live, shown, unread, reread };
})();
