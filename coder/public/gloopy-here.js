// GLOOPYS ON THIS COMPUTER, IN GLOOPY'S OWN PAGE (2026-12-24). A Local Gloopy is a contact like any other: its conversation opens in
// Gloopy's page, in the same look. What runs it is what runs every chat on this computer, Coder's part of the page (coder.js); this
// file stands between the two. Gloopy's page asks the same things it asks Coder's server about a cloud Gloopy (its chat, what is
// new, a message, an answer, stop), and for one whose id starts with "local-" the answers come from here. So its chat is
// followed in one place, whichever page shows, and a Local Gloopy never opens in Coder's.
// Made once, by coder.js, and there (window.gfLocalGloopys) only while the desktop app's switch for it is on.
(function () {
  const MAIN = 'gloopy-main', HERE = 'here:';
  const pad = (n) => String(n).padStart(2, '0');
  const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], DAYNAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // ── A JOB'S TIMES: the Schedule page's words ↔ the desktop app's ──
  /** The page's `every`, `time`, `days`, `day`, `hours` or `at` → the app's schedule, or null when it names no time. */
  function schedOf(o) {
    if (o.at) { const t = new Date(String(o.at).replace(' ', 'T')).getTime(); return Number.isFinite(t) ? { kind: 'once', at: t } : null; }
    const [h, m] = String(o.time || '08:00').split(':').map(Number), time = pad(h) + ':' + pad(m);
    if (o.every === 'day') return { kind: 'daily', time };
    if (o.every === 'weekday') return { kind: 'weekdays', time };
    if (o.every === 'week') { const d = (o.days || []).map((x) => DOW.indexOf(x)).filter((x) => x >= 0).sort(); return d.length === 1 ? { kind: 'weekly', time, day: d[0] } : d.length ? { kind: 'custom', cron: m + ' ' + h + ' * * ' + d.join(',') } : null; }
    if (o.every === 'month') return { kind: 'custom', cron: m + ' ' + h + ' ' + (Number(o.day) || 1) + ' * *' };
    if (o.every === 'hours') return Number(o.hours) > 1 ? { kind: 'custom', cron: '0 */' + Number(o.hours) + ' * * *' } : { kind: 'hourly', minute: 0 };
    return null;
  }
  const clock = (time) => { const [h, m] = String(time).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  /** The app's schedule → the page's fields and its words. */
  function wordsOf(s) {
    if (s.kind === 'once') return { once: true, when: 'once' };
    if (s.kind === 'daily') return { every: 'day', time: s.time, when: 'every day at ' + clock(s.time) };
    if (s.kind === 'weekdays') return { every: 'weekday', time: s.time, when: 'every weekday at ' + clock(s.time) };
    if (s.kind === 'weekly') return { every: 'week', time: s.time, days: [DOW[s.day]], when: 'every ' + DAYNAME[s.day] + ' at ' + clock(s.time) };
    if (s.kind === 'hourly') return { every: 'hours', hours: 1, when: 'every hour' };
    if (s.kind === 'custom') {
      const f = String(s.cron).split(/\s+/), n = (x) => /^\d+$/.test(x), time = n(f[0]) && n(f[1]) ? pad(f[1]) + ':' + pad(f[0]) : '';
      if (time && f[2] === '*' && f[3] === '*' && f[4] === '*') return { every: 'day', time, when: 'every day at ' + clock(time) };
      if (time && f[2] === '*' && f[3] === '*' && f[4] === '1-5') return { every: 'weekday', time, when: 'every weekday at ' + clock(time) };
      if (time && f[2] === '*' && f[3] === '*' && /^[0-6](,[0-6])*$/.test(f[4])) { const d = f[4].split(',').map(Number); return { every: 'week', time, days: d.map((x) => DOW[x]), when: 'every ' + d.map((x) => DAYNAME[x]).join(', ') + ' at ' + clock(time) }; }
      if (time && n(f[2]) && f[3] === '*' && f[4] === '*') return { every: 'month', time, day: Number(f[2]), when: 'every month on day ' + f[2] + ' at ' + clock(time) };
      const h = /^\*\/(\d+)$/.exec(f[1]); if (n(f[0]) && h && f.slice(2).every((x) => x === '*')) return { every: 'hours', hours: Number(h[1]), when: 'every ' + h[1] + ' hours' };
      return { when: 'at its own times' };
    }
    return { when: 'only when asked' };
  }

  // ── ITS OK, ON THIS COMPUTER: the soft bubble with its buttons ──
  const HAND = ['signin', 'code', 'card', 'handoff'];
  /**
   * A question of a Local Gloopy's as a bubble. `line`: what it asks, as coder.js words it (permLine); `live`: whether it can still be
   * answered; `ans`: the answer it got; `short(folder)`; `err`: why the last answer did not go through.
   */
  function askHTML(e, { esc, line, live, ans, short, err, see = esc, end = () => '' }) {
    if (e.sure && typeof e.sure === 'object') return sureCard(e, { esc, see, live, err, end: !live && ans ? (ans.choice === 'no' ? 'You said no' : ans.choice === 'yes' ? 'You said yes' : ans.choice === 'clean' ? 'Sent without it' : 'No longer waiting') : live ? '' : 'No longer waiting', press: (c, label, cls) => '<button type="button" class="' + cls + '" data-perm-pid="' + esc(e.pid) + '" data-perm-choice="' + c + '">' + label + '</button>' });
    // (An order: the same card a Mate in the cloud shows, gloopy-shop.js. `end`: what became of it.)
    if (e.tool === 'gloopy' && e.kind === 'step' && e.order && typeof e.order === 'object' && window.MateShop) {
      const o = e.order, b = (c, label, cls) => '<button type="button" class="' + cls + '" data-perm-pid="' + esc(e.pid) + '" data-perm-choice="' + c + '">' + label + '</button>', c = ans ? ans.choice : '';
      return window.MateShop.order(o, { site: e.site, why: e.why, rule: e.bySite ? 'Your setting for ' + e.bySite + ' says to ask first.' : e.byRule ? 'One of your rules says to ask first.' : '',
        said: (live ? '' : end(o, c === 'no') || (c === 'yes' || c === 'always' ? '' : '<p class="cd-card-until">No longer waiting</p>')) + (live && err ? '<p role="alert">' + esc(err) + '</p>' : ''), btns: live ? b('yes', window.MateShop.payWords(o), 'cd-card-yes') + b('no', 'Cancel', 'cd-card-no') : '' });
    }
    const hand = e.tool === 'gloopy' && HAND.includes(e.kind), dir = typeof e.allowFolder === 'string' ? e.allowFolder : '';
    const forIt = (t) => String(t || '').replace(/\bCoder\b/g, 'Mate').replace(/\bthis chat’s folders?\b|\bthis chat's folders?\b/g, 'its own folder');
    const obj = String(line.obj || ''), cmd = e.tool === 'bash' || e.tool === 'powershell', file = String(e.path || '').split(/[\\/]/).filter(Boolean).pop() || '';
    const cut = (t) => (t.length > 160 ? t.slice(0, 159) + '…' : t), what = cmd ? 'Run this command' : (forIt(line.verb) + (obj ? ' ' + cut(obj) : '')).trim();
    const head = dir ? 'Open ' + short(dir) + '?' : line.file && line.ask ? line.ask.replace(/`/g, '') : /[?.!]$/.test(what) ? what : what + (hand ? '' : '?');
    // (A folder's question says in a few words what it is for; a command is shown whole, and a file's change line by line.)
    const forWhat = !dir ? '' : cmd ? 'To run this:' : (/write|edit/.test(String(e.tool)) ? 'To save ' : 'To read ') + (file || obj || 'what is in it') + '.';
    const more = [...(dir ? [forWhat] : (line.detail || []).map((t) => (cmd && /outside the working director|Allowing runs the command/.test(String(t)) ? 'This uses files outside its own folder.' : forIt(t))))].filter((x, i, l) => x && x !== head && l.indexOf(x) === i);
    const rows = cmd ? (e.lines || []) : e.change && Array.isArray(e.change.lines) ? e.change.lines : [], text = rows.filter((l) => typeof l === 'string'), rest = Number(e.more) || 0;
    const pre = text.length ? '<pre tabindex="0">' + text.map((l) => see(l)).join('\n') + (rest > 0 ? '\n<i>and ' + rest + ' more line' + (rest === 1 ? '' : 's') + '</i>' : '') + '</pre>' : '';
    if (!live) {
      const c = ans ? ans.choice : '';
      return '<div class="cd-secret cd-approve gls-ok is-done"><b class="cd-secret-t">' + esc(head) + '</b><small>' + (c === 'allowFolder' || c === 'always' ? 'Always allowed' : c === 'no' ? 'You said no' : c === 'stop' || c === 'gone' || !c ? 'No longer waiting' : hand ? 'Done' : 'Allowed') + '</small></div>';
    }
    const b = (c, label, cls) => '<button type="button" class="' + (cls || '') + '" data-perm-pid="' + esc(e.pid) + '" data-perm-choice="' + c + '">' + label + '</button>';
    return '<div class="cd-secret cd-approve gls-ok" role="group" aria-label="Needs your OK"><small>' + (hand ? 'Needs you' : 'Needs your OK') + '</small><b class="cd-secret-t">' + esc(head) + '</b>' + more.map((t) => '<p>' + esc(t) + '</p>').join('') + pre +
      (err ? '<p role="alert">' + esc(err) + '</p>' : '') + '<div class="cd-secret-btns">' + (hand ? '<button type="button" class="cd-card-yes" data-here-browser>Open its browser</button>' + b('yes', 'Done') : b('yes', 'Allow', 'cd-card-yes')) + (dir ? b('allowFolder', 'Always allow ' + esc(short(dir))) : typeof e.perm === 'string' && e.perm ? b('always', 'Always allow') : '') + b('no', e.kind === 'handoff' ? 'I can’t' : 'Not now', 'cd-card-no') + '</div></div>';
  }
  /**
   * WHAT ASKS WHATEVER THE PERMISSIONS PAGE SAYS (2026-12-27, container/mate-sure.mjs): the card's own words, and two buttons (three where a copy without what is secret can go), for this one
   * step: never "Always allow". The same for a Mate in the cloud (coder.js) and here. `press(yes|no, label, class)`; `foot`: HTML; `end`: how it ended.
   */
  function sureCard(e, { esc, see = esc, live, foot = '', err = '', end = '', press }) {
    const s = e.sure, lines = (Array.isArray(s.lines) ? s.lines : []).slice(0, 8), rows = Array.isArray(e.lines) ? e.lines.filter((l) => typeof l === 'string') : [], rest = Number(e.more) || 0;
    const body = rows.length ? rows.map((l) => see(l)).join('\n') + (rest > 0 ? '\n<i>and ' + rest + ' more line' + (rest === 1 ? '' : 's') + '</i>' : '') : e.detail ? see(String(e.detail)) : '';
    if (!live && end) return '<div class="cd-secret cd-approve gls-ok is-done"><b class="cd-secret-t">' + esc(s.title) + '</b><small>' + esc(end) + '</small></div>';
    return '<div class="cd-secret cd-approve gls-ok gls-sure" role="group" aria-label="Needs your OK"><small>Needs your OK</small><b class="cd-secret-t">' + esc(s.title) + '</b>' + lines.map((t) => '<p>' + esc(t) + '</p>').join('') + (body ? '<pre tabindex="0">' + body + '</pre>' : '') + foot +
      (live ? (err ? '<p role="alert">' + esc(err) + '</p>' : '') + '<div class="cd-secret-btns">' + press('no', esc(s.no || 'Not now'), 'cd-card-no') + (s.clean ? press('yes', esc(s.yes), 'cd-card-no') + press('clean', esc(s.clean), 'cd-card-yes') : press('yes', esc(s.yes || 'Allow'), 'cd-card-yes')) + '</div>' : '') + '</div>';
  }
  window.mateSureCard = sureCard;
  const cmdOpen = new Set();
  /**
   * A CARD WITH THE APP'S OWN WORDS FOR ONE STEP (2026-12-28, container/mate-cards.mjs: `card`): what it asks, where, what it does. Everything in it is
   * drawn as plain text and cut short. `btns`: the buttons' HTML while it waits; `small`: the line over the title.
   */
  window.mateAskCard = function (c, { esc, live, foot = '', err = '', warn = '', small = 'Needs your OK', btns = '', cls = '', html = '' }) {
    const cut = (t, n) => { const s = String(t == null ? '' : t); return s.length > n ? s.slice(0, n - 1) + '…' : s; }, lines = (Array.isArray(c.lines) ? c.lines : []).filter((l) => typeof l === 'string' && l).slice(0, 6);
    return '<div class="cd-secret cd-approve gls-ok gls-ask' + (c.kind === 'post' ? ' is-post' : '') + (cls ? ' ' + cls : '') + '" role="group" aria-label="' + esc(small) + '"><small>' + esc(small) + '</small><b class="cd-secret-t">' + esc(cut(c.title, 160)) + '</b>' +
      (c.at ? '<p class="gls-at">' + esc(cut(c.at, 200)) + '</p>' : '') + lines.map((t) => '<p class="gls-ln">' + esc(cut(t, 300)) + '</p>').join('') + (c.body ? '<p class="gls-said" tabindex="0">' + esc(cut(c.body, 5010)) + '</p>' : '') +
      (c.command ? '<details class="gls-cmd"' + (cmdOpen.has(String(c.command)) ? ' open' : '') + '><summary>Show the command</summary><pre tabindex="0">' + esc(cut(c.command, 1600)) + '</pre></details>' : '') + html + warn + foot +
      (live && err ? '<p class="cd-secret-err" role="alert">' + esc(err) + '</p>' : '') + (btns ? '<div class="cd-secret-btns">' + btns + '</div>' : '') + '</div>';
  };
  // (The command of a card that writes a file, opened: it stays open while the chat is drawn again.)
  document.addEventListener('toggle', (e) => { const d = e.target; if (!d || !d.matches || !d.matches('.gls-cmd') || !d.isConnected) return; const t = d.querySelector('pre').textContent; if (d.open) cmdOpen.add(t); else cmdOpen.delete(t); }, true);
  window.gloopyHereAsk = askHTML;
  // (Its browser shows only when the person presses for it: signing in, a code, a card, something only they can do.)
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-here-browser]'), H = window.gfLocalGloopys, p = b && H && window.GloopyView && window.GloopyView._state.project; if (p) H.browser(p.id, p.name || 'Mate'); });
  window.gloopyHereTimes = { schedOf, wordsOf };

  /** `X`: what this needs of coder.js's Coder view (coder.js, where it is made). */
  window.makeGloopyHere = function (X) {
    const { S, LT, ENDING, GH, call } = X;
    // (NO NEW WORK while the app's switch for Mates here is off, 2026-12-28: what was made before is read and deleted.)
    const ENDED = 'Mates run in the cloud now, so this one can’t take new work on this computer.', OFFLINE = 'Stopped: Mates run in the cloud now. Make it again for a Mate in the cloud.';
    const uri = encodeURIComponent, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const files = new Map(), shown = new Map();
    const ok = (data) => ({ status: 200, data: { ok: true, ...data } }), bad = (status, error) => ({ status, data: { error } });
    const running = (id) => LT.has(id), busy = (id) => LT.has(id) || ENDING.has(id) || !!(S.ltBusy && S.ltBusy.has(id));
    const rows = () => (S.projects || []).filter((p) => p && p.gloopy && !p.archived);
    const entry = (p) => ({ id: p.id, name: p.gloopy.name, title: p.gloopy.name, job: p.gloopy.job || '', look: p.gloopy.look, sound: p.gloopy.sound, last: p.last || '', at: Number(p.at) || 0, made: Number(p.gloopy.made) || 0, status: running(p.id) ? 'running' : 'idle', asking: running(p.id) && X.asking(LT.get(p.id).evs), where: 'local' });
    // (Not `where: "local"` in the open chat: Gloopy's page treats it as it does a cloud one, and only its line under the box differs.)
    const project = (p) => { const { where: _w, ...rest } = entry(p); return { ...rest, here: true, ...(GH.may ? {} : { ended: true }), turn: Number(p.turn) || 0, saved: Number(p.turn) || 0 }; };
    const keyOf = (q) => q.qid || q.qidNow || q.lid, readIn = (id, k) => { const run = LT.get(id); return !!run && run.evs.some((e) => e && e.type === 'user' && e.qid === k); };
    const queueOf = (id) => (S.localQ || []).filter((q) => q.id === id && !readIn(id, keyOf(q))).map((q) => ({ qid: keyOf(q), text: (worded([{ type: 'user', text: q.text }], id)[0] || q).text }));

    async function list() {
      await X.load(); if (!GH.on) return [];
      const r = await X.ask({ op: 'list' });
      if (!r || !r.ok) return rows().map(entry);
      const l = (r.chats || []).filter((x) => x.gloopy && !x.archived); X.known(...l);
      return l.map(entry);
    }
    /** The one that stands for the main Gloopy here: the oldest. */
    const first = () => rows().sort((a, b) => (Number(a.gloopy.made) || 0) - (Number(b.gloopy.made) || 0))[0] || null;

    // ── MADE, CHANGED, REMOVED ──
    /** `quiet`: with none of its first words, so it starts on the empty screen (picked there: gloopys.js). */
    async function create({ name = '', job = '', look = null, person = '', quiet = false } = {}) {
      await X.load(); if (!GH.may) return { error: 'Mates run in the cloud now. Make this one there.' };
      await X.load(true); // (its folder is made with the first one)
      if (!GH.on || !GH.folder) return { error: GH.on ? 'Mate’s folder could not be made on this computer.' : 'Mate is turned off on this computer.' };
      const info = await X.info(), si = info ? await X.signin() : null;
      if (!info) return { error: 'The desktop app did not answer.' };
      if (!si || !si.ok) return { error: 'The desktop app could not be signed in. Sign in again and retry.' };
      const r = await call('/projects', { method: 'POST', body: JSON.stringify({ where: 'local', folder: GH.folder, gloopy: { name: String(name || 'Mate').slice(0, 40), job: String(job || '').slice(0, 2000), ...(look && typeof look === 'object' ? { look } : {}) }, person: String(person || '').slice(0, 40), ...(quiet ? { quiet: true } : {}), computer: info.computer || '', computerId: si.computerId || info.computerId || '', kind: 'folder' }) });
      const p = r.status === 200 && r.data ? r.data.project : null;
      if (!p) return { error: (r.data && r.data.error) || 'It could not be made.' };
      X.known(p);
      return { id: p.id };
    }
    /** The ones a Gloopy was asked to make in its turn (its `new_gloopy` tool): each made and greeted, none opened. */
    async function adds(xs) {
      for (const x of (Array.isArray(xs) ? xs : []).slice(0, 5)) if (x && x.name && !rows().some((p) => p.gloopy.name.toLowerCase() === String(x.name).toLowerCase())) await create({ name: x.name, job: x.job, look: { shape: x.shape || (window.gloopyCritters || ['cat'])[1 + (rows().length % 29)] || 'cat' } });
      told();
    }
    async function edit(id, o) {
      const r = await X.ask({ op: 'gloopy', id, set: o || {} });
      if (!r.ok) return { error: r.error || 'That could not be saved.' };
      X.known(r.project); return { ok: true };
    }
    async function remove(id) {
      // (Its runner ends first: still going, it would write the chat's files again after they are removed.)
      await X.end(id);
      const r = await call('/projects/' + uri(id), { method: 'DELETE' });
      if (r.status !== 200) return { error: (r.data && r.data.error) || 'It could not be removed.' };
      for (const t of await tasks()) if (t.gloopy === id) await Promise.resolve().then(() => X.SCHED.remove(t.name)).catch(() => null);
      if (T()) T().gone(id, (rows().find((x) => x.id === id) || { gloopy: {} }).gloopy.name);
      if (window.gfMateLines) window.gfMateLines.drop(id);
      // (What it watched and the link that shared it are the account's: they go too. Not there while cloud Mates are off.)
      const W = window.gfWatch, l = W ? await call(W.AT).catch(() => null) : null;
      for (const w of (l && l.status === 200 && l.data && l.data.watches) || []) if (w.chat === id) await call(W.AT, { method: 'POST', body: JSON.stringify({ action: 'remove', id: w.id }) }).catch(() => null);
      await Promise.resolve(call('/gloopy/share?chat=' + uri(id), { method: 'DELETE' })).catch(() => null);
      X.gone(id); S.localQ = (S.localQ || []).filter((q) => q.id !== id); shut(id);
      return { ok: true };
    }
    /** Gloopy's page is told its list changed. */
    const told = (id) => { const V = window.GloopyView; if (V && V.heard) V.heard(id); };

    /** What went wrong, in Mate's name: the part of the page that runs every chat here is Coder's, and says so. (Not what Coder itself did for it.) */
    const mateWords = (t) => String(t).replace(/\bCoder(’|')s server/g, 'Go Farther$1s server').replace(/\bCoder\b/g, 'Mate');
    const T = () => window.gfLocalGroups || null; // (what they do together, and with the person's messages: mate-here.js)
    const worded = (l, id) => (T() && id ? T().dress(id, plainer(l)) : plainer(l)), plainer = (l) => l.map((e) => (e && (e.type === 'error' || e.type === 'note') && typeof e.text === 'string' && /\bCoder\b/.test(e.text) && !/^Coder (finished|stopped on|could not start) “/.test(e.text) ? { ...e, text: mateWords(e.text) } : e));

    // ── ITS CHAT, as the server gives a cloud one's ──
    async function read(id) {
      if (ENDING.has(id)) await ENDING.get(id).catch(() => {});
      const info = await X.info();
      if (info && info.computerId) await X.reattach(id, info.computerId).catch(() => {});
      const r = await call('/projects/' + uri(id));
      if (r.status !== 200 || !r.data || !r.data.project) return r;
      const p = r.data.project;
      if (!p.gloopy) return bad(404, 'That Mate is not on this computer.');
      let events = r.data.events || [];
      if (p.turnOpen && !busy(id) && !X.saving(id)) events = await X.cutOff(id, events, r.data.messages || []);
      shown.set(id, LT.get(id) || null);
      if (GH.may && queueOf(id).length && !busy(id) && !X.goingOut(id)) X.goOn(id);
      // (What it left running, asked of its own program when that is there: as `leftOn` in the cloud. 2026-12-30.)
      const bg = await X.ltCall(id, 'GET', '/bgstate?project=' + uri(id)).catch(() => null), left = bg && bg.status === 200 && bg.body && Array.isArray(bg.body.background) ? bg.body.background : [];
      return ok({ project: { ...project(p), ...(left.length ? { leftOn: left } : {}) }, events: worded(events, id), queue: queueOf(id) });
    }
    /** What is new since `since`. A turn that ended, or another one begun meanwhile, has the page read the chat again. */
    async function state(id, since) {
      const run = LT.get(id), p = rows().find((x) => x.id === id);
      if (run && p && (since === 0 || shown.get(id) === run)) {
        shown.set(id, run);
        return ok({ project: project(p), events: worded(run.evs.slice(since), id), next: run.evs.length, running: true, quick: true, ending: !!run.answered, drafting: run.draft || null, ...(run.background ? { background: run.background } : {}), queue: queueOf(id) });
      }
      // (A message that waited goes out as the turn ends: its own turn is waited for, so the chat does not look idle between them.)
      if (queueOf(id).length && !busy(id)) await sleep(60);
      for (let i = 0; i < 300 && !running(id) && (busy(id) || X.goingOut(id)); i++) await sleep(50);
      return p ? ok({ project: project(p), running: false, reload: true }) : bad(404, 'That Mate was deleted.');
    }
    async function message(id, b) {
      const p = rows().find((x) => x.id === id); if (!p) return bad(404, 'That Mate was deleted.'); if (!GH.may) return bad(409, ENDED);
      const pics = (Array.isArray(b.images) ? b.images : []).slice(0, 4), att = (Array.isArray(b.files) ? b.files : []).map((k) => files.get(k)).filter(Boolean);
      const text0 = String(b.text || '').trim() || (att.length ? '(see the attached file' + (att.length > 1 ? 's' : '') + ')' : pics.length ? '(see the picture' + (pics.length > 1 ? 's' : '') + ')' : '');
      if (!text0) return bad(400, 'Write a message first.');
      if (X.person && !b.passed) X.person(id);
      if (T()) await T().ready; const text = T() ? T().words(id, b, text0) : text0;
      // (What was said aloud just before is remembered first.)
      { const h = heard.get(id); for (let i = 0; h && !busy(id) && (h.on || h.wait.length) && i < 40; i++) { remembered(id); await sleep(50); } }
      if (busy(id) || queueOf(id).length) {
        const qid = 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), it = { id, qid: '', qidNow: qid, lid: X.lid(), text, ...(pics.length || att.length ? { pics, att } : {}) };
        S.localQ = [...(S.localQ || []), it];
        if (running(id) && !it.pics) { const r = await X.ltCall(id, 'POST', '/queue', { qid, text }).catch(() => null); if (r && r.body && r.body.ok) it.qid = qid; }
        if (!busy(id)) X.goOn(id);
        return ok({ queued: true, queue: queueOf(id) });
      }
      const o = { text, items: [{ text, ...(pics.length || att.length ? { pics, att } : {}) }] };
      if (!(await X.turn(id, o))) return bad(503, mateWords(o.why || 'Your message could not be sent to Mate on this computer. Try again.'));
      if (!b.passed) for (const k of Array.isArray(b.files) ? b.files : []) files.delete(k); // (a group's file goes to each of its Mates)
      shown.set(id, LT.get(id) || null);
      return ok({ project: { ...project(p), status: 'running' } });
    }
    async function queue(id, b) {
      const k = b.remove || b.now, it = (S.localQ || []).find((q) => q.id === id && keyOf(q) === k);
      if (it && b.remove) { S.localQ = S.localQ.filter((q) => q !== it); if (it.qid) await X.ltCall(id, 'POST', '/unqueue', { qid: it.qid }).catch(() => null); }
      return ok({ queue: queueOf(id) });
    }
    async function stop(id) {
      for (let i = 0; i < 100 && !running(id) && S.ltBusy && S.ltBusy.has(id); i++) await sleep(100);
      if (running(id)) await X.stop(id);
      const p = rows().find((x) => x.id === id);
      return ok({ reload: true, ...(p ? { project: project(p) } : {}) });
    }
    /** The files its last answer changed, put back as they were before the person's message. */
    async function undo(id, since) {
      const p = rows().find((x) => x.id === id); if (!p) return bad(404, 'That Mate was deleted.');
      if (!GH.may) return bad(409, ENDED);
      if (busy(id) || X.goingOut(id)) return bad(409, 'Mate is still working. Undo once it is done.');
      const r = await Promise.resolve().then(() => X.undo(p, Number(since) || 0)).catch(() => null);
      return r ? ok(r) : bad(503, 'The files could not be put back. Try again.');
    }
    /** What it runs in the background, from its own program: as a chat of Coder's on this computer (localBackground), in a Mate's words. */
    async function background(id, init, q) {
      const p = rows().find((x) => x.id === id); if (!p) return bad(404, 'That Mate was deleted.');
      const r = await X.background(init, q, { id }), d = r.data || {};
      return { status: r.status, data: { ...d, ...(d.project ? { project: project(p) } : {}), ...(d.error ? { error: mateWords(d.error) } : {}) } };
    }
    async function put(raw) {
      if (!raw || raw.size > 25 * 1048576) return bad(413, 'That file is over 25 MB.');
      const data = await X.readB64(raw); if (data === null) return bad(400, 'That file could not be read.');
      const id = 'here' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), f = { name: raw.name || 'file', size: raw.size, data };
      if (files.size > 40) files.delete(files.keys().next().value);
      files.set(id, f);
      return ok({ file: { id, name: f.name, size: f.size } });
    }
    /** The Permissions page's answer, a change kept: the ones that work here now go by it from their next step. */
    async function perms(asked) {
      const r = await asked;
      if (r.status === 200 && r.data && r.data.permissions) for (const p of rows()) if (running(p.id)) await X.ltCall(p.id, 'POST', '/permissions', { permissions: r.data.permissions }).catch(() => null);
      return r;
    }
    /** What Gloopy's page asks about one of them. `srv`: its own way to the server, for what belongs to the account (the Vault, its rules). */
    async function api(path, init, srv) {
      const m = /^\/projects\/([^/?]+)(?:\/([^?]*))?(?:\?(.*))?$/.exec(String(path)), id = decodeURIComponent(m[1]), act = m[2] || '', q = new URLSearchParams(m[3] || ''), post = !!(init && init.method === 'POST');
      let b = {}; try { b = init && typeof init.body === 'string' ? JSON.parse(init.body) || {} : {}; } catch (e) { b = {}; }
      if (!act) return init && init.method === 'DELETE' ? remove(id).then((r) => (r.ok ? ok({}) : bad(500, r.error))) : read(id);
      if (act === 'voice') return spoken(id, b, post);
      if (act === 'state') return state(id, Number(q.get('since')) || 0);
      if (act === 'message' && post) return message(id, { ...b, passed: false });
      if (act === 'react' && post && T()) { const run = LT.get(id), S1 = window.GloopyView && window.GloopyView._state, e = ((run && run.evs) || []).concat((S1 && S1.project && S1.project.id === id && S1.events) || []).find((x) => x && x.at === b.at && typeof x.text === 'string'); return T().react(id, b, e && e.text); }
      if (act === 'queue') return queue(id, b);
      if (act === 'background') return background(id, init, q);
      if (act === 'stop') return stop(id);
      if (act === 'undo' && post) return undo(id, b.since);
      if (act === 'files' && init && init.method === 'PUT') return put(init.raw);
      // (Always allow on its card: the Permissions page's choice becomes that, for all the person's Mates, and then this step goes on.)
      if (act === 'answer' && b.choice === 'always') {
        const run = LT.get(id), card = run && run.evs.find((e) => e && e.type === 'permission' && e.pid === b.pid);
        if (card && card.perm) { const r = await perms(srv('/projects/' + MAIN + '/permissions', { method: 'POST', body: JSON.stringify(/^plugin:/.test(card.perm) ? { plugin: card.perm.split(':')[1], tool: card.perm.split(':').slice(2).join(':'), mode: 'allow' } : { set: { [card.perm]: 'allow' } }) })).catch(() => null); if (!r || r.status !== 200) return bad(503, 'Your choice could not be saved, so nothing was done. Try again, or choose Allow.'); }
      }
      if (act === 'answer') { const r = await X.ltCall(id, 'POST', '/' + act, b).catch(() => null); return r ? { status: r.status, data: r.body || {} } : bad(503, 'The desktop app did not answer.'); }
      if (act === 'permissions' && post) return perms(srv('/projects/' + MAIN + '/permissions', init));
      if (/^(permissions|rules|sites|options|signins|logins|cards|contacts|purchases|wallets|vault)(\/|$)/.test(act)) return srv('/projects/' + MAIN + '/' + act + (m[3] ? '?' + m[3] : ''), init);
      return post ? bad(409, 'That is not for a Mate on this computer.') : ok({});
    }

    // WHAT WAS SAID IN A VOICE CHAT (mate-voice.js), kept as ordinary messages: in the chat at once, and in what it remembers of the talk once it
    // is idle (a turn's end writes that whole). `op: 'look'`: how it is, without moving what the page has read.
    const heard = new Map();
    async function spoken(id, b, post) {
      const run = LT.get(id), p = rows().find((x) => x.id === id); if (!p) return bad(404, 'That Mate was deleted.');
      if (!post) return ok({ project: project(p), running: !!run || busy(id) || X.goingOut(id), events: run ? run.evs.slice() : [], queue: queueOf(id) });
      if (!GH.may) return bad(409, ENDED);
      const have = heard.get(id) || { seen: new Set(), wait: [] }; heard.set(id, have);
      const l = (Array.isArray(b.lines) ? b.lines : []).slice(0, 40).filter((x) => x && typeof x.text === 'string' && x.text.trim() && /^[a-z0-9]{6,40}$/.test(String(x.lid)) && !have.seen.has(x.lid)).map((x) => ({ lid: x.lid, mate: x.who === 'mate', text: x.text.trim().slice(0, 4000), at: Number(x.at) || Date.now() }));
      for (let i = 0; i < l.length; i += 20) {
        const part = l.slice(i, i + 20), r = await X.save(id, { after: true, events: part.map((x) => ({ at: x.at, type: x.mate ? 'text' : 'user', text: x.text, voice: true, lid: x.lid })) });
        if (!r || r.status !== 200) return r || bad(503, 'What was said could not be saved.');
        for (const x of part) { have.seen.add(x.lid); have.wait.push({ role: x.mate ? 'assistant' : 'user', content: x.text }); }
      }
      remembered(id); return ok({});
    }
    async function remembered(id) {
      const have = heard.get(id); if (!have || have.on || !have.wait.length) return; have.on = true;
      try { for (let i = 0; i < 7200 && (busy(id) || X.goingOut(id)); i++) await sleep(500); const part = have.wait.splice(0); const r = await X.save(id, { after: true, events: [], said: part }).catch(() => null); if (!r || r.status !== 200) have.wait.unshift(...part); } finally { have.on = false; }
    }

    // ── ITS JOBS: messages it gets at their time, in the same conversation ──
    const tasks = async () => { const l = X.SCHED ? await Promise.resolve().then(() => X.SCHED.list()).catch(() => []) : []; return (Array.isArray(l) ? l : []).filter((t) => t && (t.gloopy || X.isHere(t.folder))); };
    // (A task in letters the app's names can't hold, Arabic say, is called by its first words.)
    const named = (t) => { if (/^job(-\d+)?$/.test(t.name) && t.prompt) return [...String(t.prompt).split('\n')[0]].slice(0, 60).join(''); const s = String(t.name).replace(/-/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };
    // ── A REPEATING JOB THAT FAILED FIVE TIMES IN A ROW IS SWITCHED OFF, AND THE PERSON TOLD ONCE (2026-12-27), as the server does for a Mate in
    // the cloud: by the same rules and words (mate-core.js). The count is kept on this computer, by the job's name; `its`: what the job was
    // then, so one changed anywhere starts anew. `going`: the job a chat's turn is a run of.
    const FAILS = 'coder.mateFails', going = new Map(), its = (t) => JSON.stringify([t.prompt, t.schedule, t.gloopy || '']);
    const failsAll = () => { try { const v = JSON.parse(X.keep.get(FAILS) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
    const failsSet = (name, v) => { if (!X.keep) return; const all = failsAll(); if (v) all[name] = v; else delete all[name]; X.keep.set(FAILS, Object.keys(all).length ? JSON.stringify(all) : ''); };
    const failsOf = (t) => { const e = failsAll()[t.name]; return e && e.its === its(t) && !(e.line && t.enabled) ? e : null; };
    /** Counted from now on: turned on again, or changed. */
    const afresh = (name) => failsSet(name, { at: Date.now() });
    /** A chat's turn is a run of this job (`run`: the app's, or one going when the page was loaded again); null: it didn't start. */
    async function began(chat, run) {
      going.delete(chat); if (!run) return;
      const t = (await tasks()).find((x) => x.name === run.name);
      if (t && t.schedule && t.schedule.kind !== 'once') going.set(chat, { name: t.name, test: run.via === 'run', at: Number(run.at) || Date.now() });
    }
    /** Nobody answered its card in time, so its run is being ended. */
    const unanswered = (chat, card) => { const g = going.get(chat); if (g && card) g.card = { kind: card.kind === 'code' ? 'signin' : card.kind, site: card.site || '', task: card.what || '' }; };
    /** The turn is over → the line to say, for the run that switched its job off; '' for any other. `stopped`: not by itself. */
    async function over(chat, result, stopped) {
      const g = going.get(chat); going.delete(chat); if (!g || !X.core || !X.keep) return '';
      const M = await X.core().catch(() => null), t = M && (await tasks()).find((x) => x.name === g.name);
      if (!t || !t.enabled || !t.schedule || t.schedule.kind === 'once') return '';
      const v = g.card ? M.cardVerdict(g.card) : stopped ? null : M.runVerdict(result), kept = failsAll()[t.name] || {}, had = failsOf(t) || {};
      if (g.at < (Number(kept.at) || 0) || had.line) return '';
      const n = M.countFail({ fails: had.n }, v, { test: g.test }); if (!n) return '';
      const line = n.pause ? M.pausedLine(named(t), v) : '';
      failsSet(t.name, { at: Number(kept.at) || 0, its: its(t), n: n.fails, ...(line ? { line } : {}) });
      if (!line) return '';
      const r = await Promise.resolve().then(() => X.SCHED.setEnabled({ name: t.name, on: false })).catch(() => ({ error: 'no answer' }));
      if (r && r.error) { failsSet(t.name, { at: Number(kept.at) || 0, its: its(t), n: n.fails - 1 }); return ''; }
      return line;
    }
    const jobs = async () => { const f = first(); return (await tasks()).filter((t) => !t.completed).map((t) => ({ id: HERE + t.name, here: true, name: named(t), chat: t.gloopy || (f && f.id) || '', task: t.prompt, next: t.nextRunAt || (!GH.may && t.schedule && t.schedule.kind === 'once' ? t.schedule.at : 0), paused: !t.enabled || !GH.may, ...(!GH.may ? { failed: OFFLINE } : !t.enabled && (failsOf(t) || {}).line ? { failed: failsOf(t).line } : {}), ...wordsOf(t.schedule) })); };
    // (What they did, as the cloud's history says it: for Recents, and the days gone by.)
    const did = async () => (await tasks()).flatMap((t) => (t.history || []).slice(0, 20).map((h) => ({ at: h.at, id: HERE + t.name, name: named(t), kind: 'schedule', result: h.status === 'skipped' ? 'skipped' : 'ran', ...(h.status === 'failed' ? { outcome: 'failed' } : h.status === 'needs' ? { outcome: 'waiting' } : h.open ? {} : { outcome: 'succeeded' }), ...(h.why ? { why: h.why } : {}), ...(t.completed ? { once: true, chat: t.gloopy || '' } : {}) })));
    async function change(b) {
      const S2 = X.SCHED, name = (x) => String(x).slice(HERE.length), run = (f) => Promise.resolve().then(f).then((r) => (r && r.error ? { error: r.error } : { ok: true }), () => ({ error: 'The desktop app did not answer.' }));
      if (!S2) return { error: 'The desktop app did not answer.' };
      if (!GH.may && !b.remove) return { error: OFFLINE };
      if (b.pause) return run(() => S2.setEnabled({ name: name(b.pause), on: false }));
      if (b.resume) { const r = await run(() => S2.setEnabled({ name: name(b.resume), on: true })); if (!r.error) afresh(name(b.resume)); return r; }
      if (b.remove) { const r = await run(() => S2.remove(name(b.remove))); if (!r.error) failsSet(name(b.remove), null); return r; }
      const o = b.add || b.edit, task = String(o.task || '').trim();
      if (b.add) {
        const words = String(o.name || task).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 6).join('-').slice(0, 40) || 'job', have = new Set(((await Promise.resolve().then(() => S2.list()).catch(() => [])) || []).map((t) => t.name));
        let n = words; for (let i = 2; have.has(n); i++) n = words + '-' + i;
        return run(() => S2.create({ name: n, description: task.slice(0, 300), prompt: task, folder: GH.folder, schedule: schedOf(o), mode: 'auto', gloopy: o.chat }));
      }
      const t = (await tasks()).find((x) => x.name === name(o.id)); if (!t) return { error: 'That schedule is gone.' };
      const r = await run(() => S2.edit({ name: t.name, description: task.slice(0, 300), prompt: task, folder: GH.folder || t.folder, schedule: schedOf(o) || t.schedule, mode: 'auto', model: t.model, effort: t.effort, gloopy: o.chat }));
      if (!r.error) afresh(t.name); return r;
    }
    /** Gloopy's Schedule page: the cloud's jobs (`srv`, its own way to the server) and the ones on this computer, in one list. */
    async function schedules(path, init, srv) {
      let b = null; try { b = init && init.method === 'POST' ? JSON.parse(init.body) || {} : null; } catch (e) { b = {}; }
      const id = b ? b.pause || b.resume || b.remove || (b.edit && b.edit.id) || '' : '', to = b && (b.add || b.edit) ? (b.add || b.edit).chat : '';
      const mine = b && (String(id).startsWith(HERE) || (b.add && /^local-/.test(to)));
      if (b && b.edit && String(id).startsWith(HERE) !== /^local-/.test(to)) return bad(400, 'A job stays where it was made, in the cloud or on this computer. Make a new one for this Mate.');
      if (mine) { const r = await change(b); if (r.error) return bad(400, r.error); }
      const r = await srv(path, mine ? undefined : init);
      if (b && !mine && r.status !== 200) return r;
      const d = r.status === 200 && r.data ? r.data : { ok: true, schedules: [] };
      return { status: 200, data: { ...d, schedules: [...(d.schedules || []), ...(await jobs())], log: [...(d.log || []), ...(await did())].sort((a, b) => a.at - b.at) } };
    }

    // ── ITS BROWSER, shown only when the person presses for it ──
    let pane = null;
    function browser(id, name) {
      const p = rows().find((x) => x.id === id), D = X.DESK; if (!p || !D || pane) return;
      const at0 = GH.folder || p.folder, el = document.createElement('aside'); el.className = 'gls-brw'; el.setAttribute('aria-label', name + '’s browser');
      el.innerHTML = '<div class="gls-brw-h"><button type="button" class="gls-ib" data-back aria-label="Back" data-tip="Back"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><span role="status"></span><button type="button" class="gls-ib" data-x aria-label="Close its browser" data-tip="Close"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="gls-brw-v"></div>';
      const from = document.activeElement, view = el.querySelector('.gls-brw-v'), root = document.getElementById('gfGloopyApp');
      let was = '', off = null;
      const words = (m) => { el.querySelector('[role="status"]').textContent = (m && (m.title || m.url)) || name + '’s browser'; };
      // (The page inside is the app's own view, drawn over this one: it hides while a window or another place covers it.)
      const place = () => {
        const V = window.GloopyView, cur = V && V._state.project;
        if (!cur || cur.id !== id) return pane && pane.close();
        const r = view.getBoundingClientRect(), covered = root.hidden || !el.isConnected || !!document.querySelector('.gls-veil, .cd-sure') || document.body.classList.contains('cd-set-open') || document.documentElement.classList.contains('gf-one-away');
        const at = covered ? { folder: '' } : { folder: at0, chat: id, x: r.left, y: r.top, width: r.width, height: r.height }, key = JSON.stringify(at);
        el.hidden = root.hidden || document.documentElement.classList.contains('gf-one-away');
        if (key !== was) { was = key; Promise.resolve(D.paneBounds(at)).then((x) => { if (x && x.url) words(x); }).catch(() => null); }
      };
      const timer = setInterval(place, 150);
      const close = () => { if (!pane) return; pane = null; clearInterval(timer); removeEventListener('resize', place); if (off) off(); el.remove(); root.classList.remove('has-brw'); Promise.resolve(D.paneBounds({ folder: '' })).catch(() => null); const b = root.querySelector('[data-here-browser]') || (from && from.isConnected ? from : null); if (b) b.focus(); };
      pane = { id, close };
      el.querySelector('[data-x]').onclick = close;
      el.querySelector('[data-back]').onclick = () => { Promise.resolve(D.paneNav({ folder: at0, chat: id, action: 'back' })).catch(() => null); };
      off = D.onBrowser((m) => { if (m.chat === id && m.folder === at0) words(m); });
      document.body.append(el); root.classList.add('has-brw'); addEventListener('resize', place); words(null); place(); el.querySelector('[data-x]').focus();
      const last = [...root.querySelectorAll('.gls-ok')].pop(); if (last) requestAnimationFrame(() => last.scrollIntoView({ block: 'center' }));
    }
    const shut = (id) => { if (pane && (!id || pane.id === id)) pane.close(); };

    // ── MATE'S SETTINGS, "This computer": its folder, the ones it always may use, and going on with the window closed ──
    function settings(box) {
      const esc = X.esc, row = (b, small, end) => '<div class="cd-gset-row"><span class="cd-gset-what"><b>' + esc(b) + '</b><small>' + esc(small) + '</small></span>' + end + '</div>';
      const sw = (k, on, label) => '<input type="checkbox" class="cd-gset-tog" role="switch" data-bg="' + k + '" aria-label="' + esc(label) + '"' + (on ? ' checked' : '') + '>';
      let B = null, bad = '', L = null, said = '', site = '', out = false;
      const HOW = { form: 'You signed in', saved: 'With your saved login', code: 'With a code' }, when = (t) => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      const signOut = async (at) => {
        if (!at || out) return; if (rows().some((p) => running(p.id))) { said = 'Mate is working. Stop it first, or try again when it is done.'; return paint(); }
        out = true; paint(); const r = await Promise.resolve(X.LOCAL.gloopySignOut(at)).catch(() => null); out = false;
        if (r && r.ok) { L = r.sites || []; site = ''; } said = r && r.ok ? 'Signed Mate out of ' + at + '.' : (r && r.error) || 'It could not be signed out. Try again.'; if (box.isConnected) paint();
      };
      const paint = () => {
        const at = box.contains(document.activeElement) ? document.activeElement.dataset.bg || '' : '';
        const none = !rows().length && !GH.may;
        box.innerHTML = (GH.may || none ? '' : '<p class="cd-gset-foot">Mates run in the cloud now. The ones made on this computer before can be read and deleted, but take no new work.</p>') + (none ? '' : '<section><h3 class="cd-gset-sl">Its folders</h3><div class="cd-gset-card">' + (GH.folder ? row(GH.label || GH.folder, GH.may ? 'Its own folder. It works and saves here freely.' : 'What they made on this computer is here.', '<button type="button" class="cd-gset-pill" id="glsOwn">Open</button>') : '<p class="cd-gset-none">It gets a folder of its own, called Mate, when you make your first Mate on this computer.</p>') +
          (!GH.may ? '</div></section>' : GH.allowed.map((f) => row(f.label || f.path, f.missing ? 'This folder is not there now.' : 'Always allowed. It reads and changes files here without asking.', '<button type="button" class="cd-gset-pill" data-off="' + esc(f.path) + '" aria-label="Remove ' + esc(f.label || f.path) + '">Remove</button>')).join('') +
          (GH.allowed.length ? '' : '<p class="cd-gset-none">No other folder yet. Choose “Always allow” when it asks for one.</p>') + '</div><p class="cd-gset-foot">It asks each time it needs a file anywhere else. Saved passwords and keys, and erasing a disk or your home folder, are always off limits.</p></section>')) +
          (L && (GH.may || L.length) ? '<section><h3 class="cd-gset-sl">Its browser</h3><div class="cd-gset-card"><div class="cd-gset-row"><span class="cd-gset-what"><b>Where it is signed in</b><small>Mate’s own browser on this computer, apart from yours. Signing out of a site removes its cookies there.</small></span></div>' +
            (L.length ? '<ul class="cd-gset-list">' + L.map((x) => '<li class="cd-gset-item"><span class="cd-gset-text"><b class="cd-gset-host">' + esc(x.site) + '</b><small>' + esc(HOW[x.how] || 'Signed in') + (x.at ? ' · ' + esc(when(x.at)) : '') + '</small></span><span class="cd-gset-btns"><button type="button" data-here-out="' + esc(x.site) + '" aria-label="Sign out of ' + esc(x.site) + '"' + (out ? ' disabled' : '') + '>Sign out</button></span></li>').join('') + '</ul>' : '<p class="cd-gset-none">It hasn’t signed in anywhere on this computer yet.</p>') +
            '<form class="cd-gset-add cd-gset-siteadd" id="glsOutForm"><input class="cd-gset-in" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Another site, like shop.example" value="' + esc(site) + '" aria-label="Sign out of another site"><button type="submit" class="cd-gset-pill"' + (out ? ' disabled' : '') + '>Sign out</button></form></div><p class="cd-gset-foot" role="status">' + esc(said) + '</p></section>' : '') +
          (B ? '<section><h3 class="cd-gset-sl">In the background</h3><div class="cd-gset-card">' + (B.canKeep ? row('Keep running when I close the window', (GH.may ? 'Your Mates finish their jobs and run their schedules.' : 'Scheduled tasks on this computer go on running.') + ' To quit, use the Go Farther icon by the clock.', sw('keep', B.keep, 'Keep running when I close the window')) : '') +
            row('Start when I log in', B.canKeep ? 'It starts quietly by the clock, with no window, so schedules run without you opening it.' : 'It starts quietly in the menu bar, with no window, so schedules run without you opening it.', sw('login', B.login, 'Start when I log in')) + '</div>' + (B.canKeep ? '' : '<p class="cd-gset-foot">With the window closed ' + (GH.may ? 'your Mates go on working' : 'scheduled tasks on this computer go on running') + '. To quit, use the Go Farther icon in the menu bar.</p>') + '</section>' : '') +
          '<p class="gls-err" role="alert"' + (bad ? '' : ' hidden') + '>' + esc(bad) + '</p>';
        const f = box.querySelector('#glsOutForm'); if (f) { f.oninput = () => { site = f.querySelector('input').value; }; f.onsubmit = (e) => { e.preventDefault(); e.stopPropagation(); void signOut(site.trim()); }; }
        box.querySelectorAll('[data-here-out]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); void signOut(b.dataset.hereOut); }; });
        const own = box.querySelector('#glsOwn'); if (own) own.onclick = async () => { const r = await Promise.resolve(X.LOCAL.gloopyOpen()).catch(() => null); bad = r && r.ok ? '' : 'Its folder could not be opened.'; if (box.isConnected) { paint(); const b = box.querySelector('#glsOwn'); if (b) b.focus(); } };
        box.querySelectorAll('[data-off]').forEach((b) => { b.onclick = async () => { b.disabled = true; await Promise.resolve(X.LOCAL.gloopyRemove(b.dataset.off)).catch(() => null); await X.load(); if (box.isConnected) paint(); }; });
        box.querySelectorAll('[data-bg]').forEach((b) => { b.onchange = async () => { const r = await Promise.resolve(X.LOCAL.setBackground({ [b.dataset.bg]: b.checked })).catch(() => null); if (r) B = r; bad = r ? '' : 'That could not be saved. Try again.'; if (box.isConnected) { paint(); const n = box.querySelector('[data-bg="' + b.dataset.bg + '"]'); if (n) n.focus(); } }; });
        if (at) { const n = box.querySelector('[data-bg="' + at + '"]'); if (n) n.focus(); }
      };
      paint(); X.load().then(() => { if (box.isConnected) paint(); });
      if (typeof X.LOCAL.gloopySignins === 'function') Promise.resolve(X.LOCAL.gloopySignins()).then((v) => { L = v && v.ok ? v.sites || [] : null; if (box.isConnected) paint(); }, () => null);
      if (typeof X.LOCAL.background === 'function') Promise.resolve(X.LOCAL.background()).then((v) => { B = v && typeof v === 'object' ? v : null; if (box.isConnected) paint(); }, () => null);
    }

    // ── SETTINGS, FILES and MEMORY of the one here: both are on this computer, and only there ──
    const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'), day = (t) => { const d = new Date(t), today = d.toDateString() === new Date().toDateString(); return today ? 'Today ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
    async function filesOf(into, { find = null } = {}) {
      const esc = X.esc, say = (t) => { const p = into.querySelector('.gls-err'); if (p) { p.textContent = t || ''; p.hidden = !t; } };
      into.innerHTML = '<p class="gls-sub" role="status">Loading…</p>';
      const r = typeof X.LOCAL.gloopyFiles === 'function' ? await Promise.resolve(X.LOCAL.gloopyFiles()).catch(() => null) : null; if (!into.isConnected) return;
      const l = (r && r.files) || [];
      into.innerHTML = '<div class="gls-ph"><p class="gls-sub">What your Mates on this computer made, in ' + esc(GH.label || 'their folder') + '. The newest first.</p><button type="button" class="gls-pill" data-top>Open folder</button></div>' +
        (!l.length ? '<p class="gls-none">' + (r ? 'No files yet.' : 'The files could not be read. Open the folder to see them.') + '</p>' : '<ul class="gls-list">' + l.map((f, i) => { const parts = f.file.split('/'), name = parts.pop(); return '<li><div><b>' + esc(name) + '</b><small>' + esc([parts.join('/'), day(f.at), kb(f.size)].filter(Boolean).join(' · ')) + '</small></div>' + (f.opens ? '<button type="button" class="gls-pill" data-o="' + i + '" aria-label="Open ' + esc(name) + '">Open</button>' : '') + '<button type="button" class="gls-pill" data-s="' + i + '" aria-label="Show ' + esc(name) + ' in its folder">Show in folder</button></li>'; }).join('') + '</ul>' + (r.more ? '<p class="gls-sub">And ' + r.more + ' older, in the folder.</p>' : '')) + '<p class="gls-err" role="alert" hidden></p>';
      // (Storage's own search is for these too, 2026-12-28: the names, as typed.)
      if (find) find((t) => {
        const w = String(t || '').toLowerCase().split(/\s+/).filter(Boolean); let n = 0; into.querySelectorAll('.gls-list > li').forEach((li, i) => { li.hidden = !w.every((x) => l[i].file.toLowerCase().includes(x)); if (!li.hidden) n++; });
        let p = into.querySelector('[data-nofind]'); if (!p) { p = document.createElement('p'); p.className = 'gls-none'; p.dataset.nofind = ''; p.setAttribute('role', 'status'); into.querySelector('.gls-err').before(p); } p.hidden = !l.length || n > 0; p.textContent = p.hidden ? '' : 'Nothing found on this computer.';
      });
      into.querySelector('[data-top]').onclick = async () => { const x = await Promise.resolve(X.LOCAL.gloopyOpen()).catch(() => null); say(x && x.ok ? '' : 'Its folder could not be opened.'); };
      into.querySelectorAll('[data-o],[data-s]').forEach((b) => { b.onclick = async () => { const show = 's' in b.dataset, x = await Promise.resolve(X.LOCAL.gloopyFile({ file: l[Number(show ? b.dataset.s : b.dataset.o)].file, show })).catch(() => null); say(x && x.ok ? '' : (x && x.error) || 'That file could not be opened.'); }; });
    }
    async function memoryOf(into) {
      const esc = X.esc, cur = window.GloopyView && window.GloopyView._state.project, id = cur && cur.id, name = (cur && cur.name) || 'Mate';
      into.innerHTML = '<p class="gls-sub" role="status">Loading…</p>';
      const r = await Promise.resolve(X.LOCAL.memory({ folder: GH.folder })).catch(() => null); if (!into.isConnected) return;
      if (!r || !r.ok || !id) { into.innerHTML = '<p class="gls-err" role="alert">It could not be read. Try again.</p>'; return; }
      const kinds = [['mine-' + id + '.md', 'What ' + name + ' remembers'], ['MEMORY.md', 'What all your Mates on this computer know about you']], was = {};
      into.innerHTML = kinds.map(([f, label], i) => '<form data-i="' + i + '"><label class="gls-l" for="gls-m' + i + '">' + esc(label) + '</label><textarea class="gls-in" id="gls-m' + i + '" rows="5" placeholder="Nothing yet.">' + esc((r.files || {})[f] || '') + '</textarea><div class="gls-row"><span role="status"></span><button type="submit" class="gls-pill is-main">Save</button></div></form>').join('') + '<p class="gls-sub">Kept on this computer only.</p>';
      kinds.forEach(([f]) => { was[f] = String((r.files || {})[f] || ''); });
      into.querySelectorAll('form').forEach((el) => { el.onsubmit = async (e) => {
        e.preventDefault(); e.stopPropagation(); const f = kinds[Number(el.dataset.i)][0], b = el.querySelector('button'), out = el.querySelector('[role="status"]'), t = el.querySelector('textarea'); if (new TextEncoder().encode(t.value).length > 25000) { out.textContent = 'That is more than Mate can remember. Take some lines off.'; return; } b.disabled = true; out.textContent = '';
        // (It may have written to it since: then what it wrote is shown, and nothing of either is lost without a word.)
        const now = await Promise.resolve(X.LOCAL.memory({ folder: GH.folder })).catch(() => null), have = String((now && now.files && now.files[f]) || '');
        if (now && now.ok && have !== was[f] && have !== t.value) { was[f] = have; b.disabled = false; out.textContent = 'It changed this meanwhile. Press Save again to keep yours.'; return; }
        const no = await numbersIn(t.value, was[f]); if (no) { b.disabled = false; out.textContent = no; return; }
        const x = await Promise.resolve(X.LOCAL.memorySave({ folder: GH.folder, name: f, text: t.value })).catch(() => null); b.disabled = false; if (x && x.ok) was[f] = t.value; out.textContent = x && x.ok ? 'Saved' : (x && x.why) || 'It could not be saved. Try again.';
      }; });
    }

    const H = { rows, message, stop, api, schedules, busy: (id) => busy(id) || X.goingOut(id) || queueOf(id).length > 0, asking: (id) => running(id) && X.asking(LT.get(id).evs), fileName: (k) => (files.get(k) || {}).name || '' };
    if (T()) T().on(H);
    /** A card or bank number, a security code or a PIN is never kept in memory (mate-core.js). → its words, or ''. */
    async function numbersIn(text, was) { const M = await import('/mate-core.js'); return M.keptNotes(text, was).out ? M.NOT_IN_NOTES : ''; }
    const notes = async () => { const r = await Promise.resolve(X.LOCAL.memory({ folder: GH.folder })).catch(() => null); return r && r.ok ? String((r.files || {})['MEMORY.md'] || '') : null; };
    const notesSave = async (text) => { if (new TextEncoder().encode(text).length > 25000) return { error: 'That is more than your Mates can remember. Take some lines off.' }; const no = await numbersIn(text, ''); if (no) return { error: no }; const r = await Promise.resolve(X.LOCAL.memorySave({ folder: GH.folder, name: 'MEMORY.md', text })).catch(() => null); return r && r.ok ? { ok: true } : { error: (r && r.why) || 'It could not be saved. Try again.' }; };
    return { notes, notesSave, list, open: X.open, first, create, adds, edit, remove, api, perms, schedules, jobs, began, unanswered, over, runs: (chat) => going.has(chat), settings, files: filesOf, memory: memoryOf, browser, shut, told, may: () => GH.may, info: X.info, short: (d) => X.short(d) };
  };
})();
