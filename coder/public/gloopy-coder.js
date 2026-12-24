// GLOOPY HANDS CODING TO CODER (2026-12-24), on the page. Two parts:
// - makeHandedBubbles: in Gloopy's chat, a bubble for each Coder chat it started (title, how it goes, "Open in Coder"), for a cloud
//   Gloopy from Coder's server (src/gloopy-coder.mjs) and for a Local one from the second part;
// - makeGloopyCoder: on this computer, what the server does for the cloud: Gloopy's `coder` tool (container/gloopy-coder.mjs) asks here
//   through its running turn, and a Local Coder chat is started, written to and looked at as the person's own. A folder the person has not
//   trusted waits for Coder's own question: nothing here trusts one. What was handed over is kept on this computer.
(function () {
  const WORD = { waiting: 'Waiting', working: 'Working', needs: 'Needs you', done: 'Done', stopped: 'Stopped', deleted: 'Deleted' };
  const OPEN = (s) => s === 'waiting' || s === 'working' || s === 'needs';

  /** `S`: the Gloopy view's state; `call`: its way to the server; `redraw`. */
  window.makeHandedBubbles = function ({ S, call, esc, redraw }) {
    const seen = new Map(); let timer = null, asking = false;
    const ids = () => [...new Set((S.events || []).filter((e) => e && e.type === 'coder' && e.chat).map((e) => e.chat))];
    async function look() {
      clearTimeout(timer); timer = null;
      const p = S.project, want = ids(); if (!p || !want.length || asking) return;
      asking = true;
      let got = null;
      try { got = p.here ? (window.gfHanded ? await window.gfHanded.states(want) : null) : await call('/gloopy/coder?chats=' + want.map(encodeURIComponent).join(',')).then((r) => (r.status === 200 && r.data ? r.data.chats : null)); } catch (e) { got = null; }
      asking = false;
      if (S.project !== p && !(S.project && S.project.id === p.id)) return look();
      let changed = false;
      if (got) for (const id of want) { const x = got[id] || { state: 'deleted' }, was = seen.get(id); if (!was || was.state !== x.state || was.title !== x.title) { seen.set(id, x); changed = true; } }
      if (changed) redraw();
      plan();
    }
    // (Asked again while the page is looked at: often while one is open, now and then once all are done, as the person may go on in one
    // or delete it.)
    function plan() { const l = ids(); if (timer || !l.length) return; timer = setTimeout(() => { timer = null; if (document.visibilityState === 'hidden' || !S.root || S.root.hidden) return plan(); look(); }, l.some((id) => !seen.has(id) || OPEN(seen.get(id).state)) ? 4000 : 20000); }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ids().length) look(); });
    /** The bubble, once for each chat: at the last time Gloopy wrote to it. */
    function html(e, i) {
      if ((S.events || []).slice(i + 1).some((x) => x && x.type === 'coder' && x.chat === e.chat)) return '';
      const x = seen.get(e.chat); if (!x) queueMicrotask(() => { if (!asking && !timer) look(); }); else plan();
      const st = x ? x.state : '', title = (x && x.title) || e.title || 'Coder chat';
      return '<div class="cd-secret gls-coder" role="group" aria-label="' + esc('Coder: ' + title) + '"><small>Coder</small><b class="cd-secret-t">' + esc(title) + '</b><p class="gls-coder-st' + (st ? ' is-' + st : '') + '" role="status"><i aria-hidden="true"></i>' + (WORD[st] || '…') + '</p>' +
        (st === 'needs' ? '<p>' + (x.kind === 'trust' ? 'Coder asks if you trust the folder first.' : 'Coder waits for your answer.') + '</p>' : '') +
        (st === 'deleted' ? '' : '<div class="cd-secret-btns"><button type="button" class="' + (st === 'needs' ? 'cd-card-yes' : 'cd-card-no') + '" data-coder-open="' + esc(e.chat) + '">Open in Coder</button></div>') + '</div>';
    }
    return { html, look };
  };
  /** Coder's page with that chat open (its question is in it). */
  function open(id) {
    const V = window.CoderView, there = V && V._state.root;
    // (Coder's page not shown yet: it opens the chat its address names, as from a notification.)
    if (!there && !/^wait-/.test(id)) { try { history.replaceState(history.state, '', location.pathname + '?chat=' + encodeURIComponent(id)); } catch (e) { /* the list opens */ } }
    if (window.gfOne && window.gfOne.to) window.gfOne.to('coder'); if (window.gfPick) window.gfPick('coder');
    if (/^wait-/.test(id)) { if (window.gfHanded) window.gfHanded.trust(id); } else if (there) V.split.open(id);
  }
  window.gfOpenCoderChat = open;
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-coder-open]'); if (b) open(b.dataset.coderOpen); });

  // ── ON THIS COMPUTER ──
  const KEY = 'coder.handed.v1', HANDED_MAX = 3, CHAIN_MAX = 5, KEEP = 60, TICK_MS = 3000, TELL_MAX_MS = 7 * 864e5; // (the two caps as in container/gloopy-coder.mjs)
  /** `X`: what this needs of coder.js's Coder view (coder.js, where it is made). */
  window.makeGloopyCoder = function (X) {
    const { S, LT, ENDING, call } = X;
    const read = () => { try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); return { items: Array.isArray(d.items) ? d.items : [], chain: d.chain && typeof d.chain === 'object' ? d.chain : {} }; } catch (e) { return { items: [], chain: {} }; } };
    const write = (d) => { try { localStorage.setItem(KEY, JSON.stringify({ items: d.items.slice(-KEEP), chain: d.chain })); } catch (e) { /* this computer can't keep it */ } };
    const patch = (id, set) => { const d = read(); d.items = d.items.map((x) => (x.chat === id ? { ...x, ...set } : x)); write(d); };
    const gloopy = (id) => (S.projects || []).find((p) => p && p.id === id && p.gloopy && !p.archived) || null;
    // (Only of the Gloopys there are here now: another account's, on the same computer, are never touched.)
    const mine = () => read().items.filter((x) => gloopy(x.gloopy));
    const find = (id) => mine().find((x) => x.chat === id || x.was === id) || null;
    const busy = (id) => LT.has(id) || ENDING.has(id) || !!(S.ltBusy && S.ltBusy.has(id));

    /** How one of them is doing: { state, title, kind?, text? }. */
    async function stateOf(x) {
      if (x.folder && x.wait) return { state: 'needs', kind: 'trust', title: x.title };
      if (x.no) return { state: 'stopped', title: x.title, text: 'The owner did not trust the folder, so Coder did not start.' };
      if (!busy(x.chat)) await X.reattach(x.chat).catch(() => {});
      const waits = () => X.waiting(x.chat);
      if (busy(x.chat)) return { state: waits() ? 'needs' : 'working', title: x.title };
      const r = (await X.gone(x.chat)) ? { status: 404 } : await call('/projects/' + encodeURIComponent(x.chat)).catch(() => null);
      if (r && r.status === 404) return { state: 'deleted', title: x.title };
      if (!r || r.status !== 200 || !r.data || !r.data.project) return { state: x.hold ? 'waiting' : 'working', title: x.title };
      const title = X.title(r.data.project) || x.title;
      if (busy(x.chat)) return { state: waits() ? 'needs' : 'working', title };
      if (x.hold) return { state: 'waiting', title };
      const evs = r.data.events || []; let from = evs.length - 1;
      while (from > 0 && !(evs[from] && ['user', 'chatmsg'].includes(evs[from].type))) from--;
      const turn = evs.slice(from), last = (f) => [...turn].reverse().find((e) => e && !e.agent && f(e)), bad = last((e) => e.type === 'stopped' || e.type === 'error'), done = last((e) => e.type === 'done' && e.text);
      return { state: bad || !done || r.data.project.turnOpen ? 'stopped' : 'done', title, text: String((done && done.text) || (bad && bad.text) || '').slice(0, 6000) };
    }
    async function states(ids) {
      const out = {};
      for (const id of ids) { const x = find(id); if (x) { const s = await stateOf(x); out[id] = { title: s.title, state: s.state, ...(s.kind ? { kind: s.kind } : {}) }; } }
      return out;
    }
    /** A Coder chat made in this folder, named, in Coder's list. → its id, or { error }. */
    async function make(folder, title) {
      const r = await X.create(folder); if (r.error) return r;
      X.named(r.project, title); return r.project.id;
    }
    const nameOf = (x) => { const g = gloopy(x.gloopy); return (g && g.gloopy.name) || 'Gloopy'; };
    /** What is held goes to its chat, when that is free and waits for nobody. */
    async function deliver(x) {
      if (busy(x.chat) || !x.hold) return false;
      const o = { text: x.hold.text, fromGloopy: nameOf(x) };
      if (!(await X.turn(x.chat, o))) return false;
      patch(x.chat, { hold: null, sent: true }); return true;
    }

    /** Gloopy's tool, from its running turn (`gid`): the ask as container/gloopy-coder.mjs coderAsk checked it. */
    async function ask(gid, a) {
      if (!gloopy(gid)) return { error: 'only a Gloopy can ask this' };
      const own = mine().filter((x) => x.gloopy === gid), x = a.chat ? own.find((y) => y.chat === a.chat || y.was === a.chat) : null;
      if (a.chat && !x) return { error: 'you started no chat with that id' };
      if (a.op === 'state') { const chats = []; for (const y of x ? [x] : own.slice(-10)) { const s = await stateOf(y); chats.push({ chat: y.chat, title: s.title, state: s.state, ...(s.text ? { text: s.text } : {}) }); } return { ok: true, chats }; }
      if ((read().chain[gid] || 0) >= CHAIN_MAX) return { error: 'you have asked Coder ' + CHAIN_MAX + ' times since the owner last wrote: say where things stand and wait for them' };
      const s = x ? await stateOf(x) : null;
      if (s && s.state === 'deleted') return { error: 'the owner deleted that chat: start a new one if it is still wanted' };
      if (x && x.no) return { error: 'the owner did not trust that folder, so Coder never started there. Only they can change that: Open in Coder asks them again' };
      if (s && s.state === 'needs') return { error: 'Coder waits for the owner’s own answer in that chat, and only they can give it. Tell them to open it in Coder' };
      if (!s || !OPEN(s.state)) { const on = []; for (const y of mine().filter((z) => z.open && z !== x)) if (OPEN((await stateOf(y)).state)) on.push(y.title); if (on.length >= HANDED_MAX) return { error: 'Coder has ' + HANDED_MAX + ' of these open already (' + on.map((t) => '“' + t + '”').join(', ') + '): wait until one is done, or tell the owner' }; }
      let it;
      if (x) it = { ...x, title: s.title, at: Date.now(), open: true, hold: { text: x.hold ? x.hold.text + '\n\n' + a.message : a.message, at: Date.now() } };
      else {
        const f = a.folder ? await X.folder(a.folder) : await X.scratch();
        if (!f) return { error: a.folder ? 'Coder knows no folder called ' + a.folder.slice(0, 80) + ' on this computer. The owner can add it in Coder: New chat, Open folder. Or leave folder out for a new one' : 'a new folder could not be made on this computer' };
        it = { gloopy: gid, title: a.title, at: Date.now(), open: true, hold: { text: a.task, at: Date.now() }, folder: f.path };
        if (f.trusted) { const id = await make(f.path, a.title); if (id.error) return id; it.chat = id; }
        else { it.wait = true; it.chat = it.was = 'wait-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
      }
      { const d = read(); d.items = [...d.items.filter((y) => y.chat !== it.chat), it]; d.chain[gid] = (d.chain[gid] || 0) + 1; write(d); }
      const sent = it.wait ? false : await deliver(it);
      wake();
      return { ok: true, chat: it.chat, title: it.title, state: it.wait ? 'needs' : sent ? 'working' : 'waiting' };
    }
    /** The person wrote to that Gloopy, or a job they set ran: what it asked for counts from here. */
    function person(gid) { const d = read(); if (d.chain[gid]) { delete d.chain[gid]; write(d); } }

    // THE FOLDER'S QUESTION: Coder's own "Trust this folder?", answered by the person. Yes starts the chat. No ends it, and
    // Gloopy is told; "Open in Coder" asks again.
    let trusting = false;
    async function trust(id) {
      const x = find(id); if (!x) return;
      if (!x.wait && !x.no) return open(x.chat);
      if (trusting) return; trusting = true;
      try {
        const f = await X.folder(x.folder); if (!f) return;
        const yes = f.trusted || (await X.askTrust(f)); if (!find(id)) return;
        if (!yes) { if (x.wait) patch(id, { wait: false, no: true }); wake(); return; }
        const made = await make(f.path, x.title); if (made.error) return;
        patch(id, { chat: made, wait: false, no: false, open: true }); const now = find(made); await deliver(now); open(made); wake();
      } finally { trusting = false; }
    }

    // EVERY FEW SECONDS WHILE SOMETHING IS OPEN: what is held is tried again, an outcome is told to the Gloopy that asked.
    let timer = null, going = false;
    async function tick() {
      timer = null; if (going) return; going = true;
      try {
        for (const x of mine().filter((y) => y.open)) {
          const s = await stateOf(x);
          if (s.state === 'waiting') { await deliver(x); continue; }
          // (Trusted meanwhile, on Coder's own page: it starts.)
          if (x.wait && Date.now() - x.at > TELL_MAX_MS) { patch(x.chat, { open: false }); continue; }
          if (x.wait) { const f = trusting ? null : await X.folder(x.folder); if (f && f.trusted) await begin(x, f); continue; }
          if (OPEN(s.state)) continue;
          if (s.state === 'deleted' || Date.now() - x.at > TELL_MAX_MS) { patch(x.chat, { open: false, hold: null }); continue; }
          if (busy(x.gloopy) || !X.free(x.gloopy)) continue;
          const shown = (s.state === 'done' ? 'Coder finished “' : 'Coder stopped on “') + s.title + '”';
          if (await X.turn(x.gloopy, { text: '(From Coder)', shown, nobody: true, byCoder: { chat: x.chat, title: s.title, state: s.state, text: s.text } })) { patch(x.chat, { open: false }); X.told(x.gloopy); }
        }
      } catch (e) { /* next time */ } finally { going = false; }
      wake();
    }
    async function begin(x, f) { const id = await make(f.path, x.title); if (!id.error) { patch(x.chat, { chat: id, wait: false }); await deliver(find(id)); } }
    function wake() { if (!timer && mine().some((x) => x.open)) timer = setTimeout(tick, TICK_MS); }
    return { ask, states, trust, person, wake, _tick: tick };
  };
})();
