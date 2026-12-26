// MATES ON THIS COMPUTER, TOGETHER (2026-12-25): their group chats, work handed from one to another, a routine one offers, replies and
// reactions. By the same rules as the server's (mate-core.js) and answering the same requests as its (mate-groups.js asks either), but
// run by the page, since these Mates work inside the desktop app, and kept only on this computer. gloopy-here.js runs their turns.
(function () {
  let M = null, H = null, last = ''; const ready = import('/mate-core.js').then((m) => { M = m; }).catch(() => {});
  const keyNow = () => { const A = window.Auth, u = A && A.userId ? A.userId() : ''; return u ? 'gf_mates_here_' + u : ''; };
  const blank = () => ({ groups: [], hands: {}, root: {}, open: null, no: [], did: {}, reacts: {}, told: {} });
  const read = () => { try { const d = JSON.parse(localStorage.getItem(keyNow()) || 'null'); return d && Array.isArray(d.groups) ? { ...blank(), ...d } : blank(); } catch (e) { return blank(); } };
  /** One change, on what is kept now. → whether it was kept. */
  const change = (f) => { const d = read(), k = keyNow(); if (!k) return false; f(d); try { localStorage.setItem(k, JSON.stringify(d)); return true; } catch (e) { last = 'This computer has no room left for the group’s messages.'; return false; } };
  const ok = (data) => ({ status: 200, data: { ok: true, ...data } }), bad = (status, error) => ({ status, data: { error } });
  const mates = () => (H ? H.rows() : []).map((p) => ({ id: p.id, name: p.gloopy.name, job: p.gloopy.job || '', look: p.gloopy.look }));
  const nameOf = (id) => (mates().find((m) => m.id === id) || { name: 'Mate' }).name;
  const group = (id) => read().groups.find((g) => g.id === id) || null;
  const setGroup = (id, f) => { let out = null; change((d) => { d.groups = d.groups.map((g) => (g.id === id ? (out = f(g) || g) : g)); }); return out; };
  /** What is on for a Mate's turn that begins now: the person's own message, a group's, or another Mate's. Forgotten when it ends. */
  const turns = new Map();

  function view(g) {
    const m = mates(), asks = g.now && H.asking(g.now.to), at = g.now ? g.now.at + 1 : 0;
    // (A card in its own chat waits for the person while its turn goes on: the group says so, and points there.)
    const events = asks ? [...g.events, { at: Math.max(at, ((g.events.at(-1) || {}).at || 0) + 1), type: 'need', by: g.now.to, kind: 'approval', text: M.needWords(nameOf(g.now.to), 'approval') }] : g.events;
    return { ...M.groupEntry({ ...g, waits: asks ? { [g.now.to]: 'approval' } : g.waits }, m), where: 'local', events, queue: g.queue.map((q) => q.to), now: g.now ? { to: g.now.to, by: g.now.by || '', at: g.now.at, on: true } : null, waits: asks ? { [g.now.to]: 'approval' } : g.waits, held: '' };
  }
  const going = new Set();
  /** The next member speaks, once it is free. */
  async function move(id) {
    if (going.has(id)) return; going.add(id);
    try {
      for (let i = 0; i < 20; i++) {
        let g = group(id); if (!g) return;
        if (g.now) {
          if (H.busy(g.now.to)) return;
          // (Its turn went with the app: closed, or this computer restarted.)
          if (Date.now() - g.now.at < 20_000) return;
          g = setGroup(id, (x) => (x.now && x.now.mid === g.now.mid ? M.passOver(x, x.now.to, nameOf(x.now.to) + ' was cut off: the app closed while it worked.') : x));
        }
        if (!g.queue.length) return; if (H.busy(g.queue[0].to) && g.used < M.TURNS_MAX) return void setTimeout(() => move(id), 3000);
        g = setGroup(id, (x) => M.takeNext(x, 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)) || x); if (!g.now) continue;
        const now = g.now, upTo = (g.events.at(-1) || {}).at || 0, files = M.unread(g, now.to).flatMap((e) => (e.type === 'user' && e.files ? e.files.map((f) => f.id) : []));
        turns.set(now.to, { group: id, mid: now.mid }); setGroup(id, (x) => M.begun(x, now.mid, now.at, upTo));
        const r = await H.message(now.to, { text: M.groupWords(g, mates().filter((m) => g.members.includes(m.id)), now.to), files, passed: true }).catch(() => null);
        if (r && r.status === 200) return;
        turns.delete(now.to); setGroup(id, (x) => (x.now && x.now.mid === now.mid ? M.passOver(x, now.to, (r && r.data && r.data.error) || 'It could not be reached on this computer.') : x));
      }
    } finally { going.delete(id); }
  }

  /** What a turn of `p` is told of the others (a part of its `self`), made as the turn begins. */
  function selfOf(p, perms) {
    if (!M || !H) return {};
    const d = read(), t = turns.get(p.id), all = mates().filter((m) => m.id !== p.id).map(({ id, name, job }) => ({ id, name, job })), g = t && t.group && d.groups.find((x) => x.id === t.group);
    if (g) return { group: { name: g.name }, mates: all.filter((m) => g.members.includes(m.id)), left: Math.max(0, M.TURNS_MAX - g.used) };
    const left = Math.max(0, M.HANDS_MAX - (d.hands[d.root[p.id]] || 0)), o = d.open && Date.now() - d.open.at < 7 * 864e5;
    return { mates: all, left, ...(t && t.own ? { routine: { open: !!o, no: d.no.slice(-30), off: !!(perms && perms.schedule === 'deny') } } : {}) };
  }
  /** The person's message to one of them, on its way: what goes with it (what it answers, their new reactions). `b.passed`: not theirs. */
  function going_(id, b, text) {
    if (!M || b.passed) return text;
    let extra = M.replyNote(M.cleanReply(b.reply));
    change((d) => {
      const r = 'r' + Date.now().toString(36); d.root[id] = r; d.hands = Object.fromEntries(Object.entries(d.hands).slice(-50)); d.hands[r] = 0;
      const l = Object.entries(d.reacts[id] || {}).filter(([at, x]) => x.at > (d.told[id] || 0)).slice(-5).map(([, x]) => x); if (l.length) extra += '\n\n' + M.reactNote(l); d.told[id] = Date.now();
    });
    if (!turns.has(id)) turns.set(id, { own: true });
    return text + extra;
  }
  /** A schedule or a watch of the person's starts a turn of one of them: its hand-overs are counted anew, as after a message of theirs. */
  const person = (id) => { if (M) change((d) => { const r = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); d.root[id] = r; d.hands = Object.fromEntries(Object.entries(d.hands).slice(-50)); d.hands[r] = 0; }); };
  /** A turn of one of them ended (coder.js, once its steps are saved). */
  async function ended(p, result, { events = [], stopped = false, why = '' } = {}) {
    await ready; if (!M || !H) return; const t = turns.get(p.id), r = result || {}, name = p.gloopy.name; turns.delete(p.id);
    if (t && t.group) {
      const said = [...events].reverse().find((e) => e && (e.type === 'done' || e.type === 'text')), text = r.summary || (said && said.text) || '';
      setGroup(t.group, (g) => (g.now && g.now.mid === t.mid ? M.memberDone(r.reacted ? M.reactIn(g, { by: p.id, emoji: r.reacted }) : g, { who: p.id, name, turn: g.now.turn || g.now.at, state: stopped ? 'stopped' : why || !result ? 'failed' : 'done', text: why || text, hands: r.handOvers || [] }) : g));
      setTimeout(() => move(t.group), 0); return;
    }
    for (const h of (stopped ? [] : r.handOvers || []).slice(0, 5)) {
      const to = mates().find((m) => m.id === h.to), root = read().root[p.id]; if (!to || to.id === p.id || !h.ask) continue;
      let room = false; change((d) => { if ((d.hands[root] || 0) < M.HANDS_MAX) { d.hands[root] = (d.hands[root] || 0) + 1; d.root[to.id] = root; room = true; } }); if (!room) break;
      setTimeout(() => H.message(to.id, { text: M.mateWords(name, String(h.ask).slice(0, M.TEXT_MAX)), passed: true }).catch(() => null), 0);
    }
    if (r.routine && t && t.own) change((d) => { if (!d.open || Date.now() - d.open.at > 7 * 864e5) d.open = { ...r.routine, chat: p.id, at: Date.now() }; });
  }
  /** Its steps as the chat shows them: what it was given by a group or another Mate as a line, a reply above its message, the reactions. One for one. */
  function dress(id, l) {
    if (!M) return l; const d = read(), re = d.reacts[id] || {}, NOTE = /\n\n\(Note from Mate's app, not the owner: (?:this message answers|since your last answer the owner reacted) [\s\S]*$/;
    return l.map((e) => {
      if (!e) return e;
      if (e.type === 'user' && typeof e.text === 'string') {
        const g = e.text.startsWith(M.GROUP_HEAD) && /“([^”]*)”/.exec(e.text), m = !g && M.isPassed(e.text) && /^\(From ([^\n]{1,40}?), another/.exec(e.text);
        if (g) return { at: e.at, type: 'note', text: 'In the group “' + g[1] + '”:' };
        if (m) return { at: e.at, type: 'note', text: 'Handed over by ' + m[1] + ': ' + M.oneLine((/<mate[^>]*>\n([\s\S]*?)\n<\/mate>/.exec(e.text) || [])[1] || '', 600) };
        if (!NOTE.test(e.text)) return e; const q = /this message answers (an earlier one of the owner's own|one of yours): “([\s\S]*?)”\)/.exec(e.text);
        return { ...e, text: e.text.replace(NOTE, ''), ...(q ? { reply: { who: /yours/.test(q[1]) ? nameOf(id) : 'You', text: q[2] } } : {}) };
      }
      if (e.type === 'routine') return d.did[e.id] ? { ...e, did: d.did[e.id] } : e;
      return re[e.at] && ['text', 'done'].includes(e.type) ? { ...e, react: re[e.at].emoji } : e;
    });
  }

  async function call(path, init) {
    await ready; if (!M || !H) return bad(503, 'Your Mates on this computer could not be read. Restart the app and try again.');
    const m = init && init.method ? init.method : 'GET', [, , what, id, act] = String(path).split('/'); let b = {}; try { b = init && typeof init.body === 'string' ? JSON.parse(init.body) || {} : {}; } catch (e) { b = {}; }
    if (String(path).startsWith('/projects/')) { const one = mates()[0]; return one ? H.api('/projects/' + one.id + '/files', init) : bad(404, 'No Mate is on this computer.'); }
    if (what === 'routines') return routine(b);
    const all = mates(), g = id ? group(id) : null, show = (x) => (x ? ok({ group: view(x) }) : bad(507, last || 'It could not be kept on this computer.'));
    if (!id) {
      if (m === 'GET') { for (const x of read().groups) move(x.id); return ok({ groups: read().groups.map((x) => { const { events: _e, ...rest } = view(x); return rest; }) }); }
      if (read().groups.length >= M.GROUPS_MAX) return bad(409, 'You have ' + M.GROUPS_MAX + ' groups already: delete one first.');
      const f = M.groupFields(b, all); if (f.error) return bad(400, f.error);
      const n = M.newGroup('group-' + [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join(''), f.set); return change((d) => { d.groups.push(n); }) ? show(n) : show(null);
    }
    if (!g) return bad(404, 'That group was deleted.');
    const halt = async () => { const to = g.now && g.now.to; if (to) { turns.delete(to); await H.stop(to).catch(() => null); } };
    if (m === 'DELETE') { change((d) => { d.groups = d.groups.filter((x) => x.id !== id); }); await halt(); return ok({}); }
    if (m === 'GET') { move(id); return show(group(id)); }
    if (act === 'stop') { const x = setGroup(id, (y) => M.stopGroup(y)); await halt(); return show(x); }
    if (act === 'react') { const e = M.oneEmoji(b.emoji); if (b.emoji && !e) return bad(400, 'One emoji.'); return show(setGroup(id, (y) => M.reactIn(y, { at: Number(b.at) || -1, emoji: e }))); }
    if (act === 'message') {
      const files = (Array.isArray(b.files) ? b.files : []).slice(0, 4).map((k) => ({ id: k, name: H.fileName(k) })).filter((f) => f.name), text = String(b.text || '').trim() || (files.length ? '(see the attached file' + (files.length > 1 ? 's' : '') + ')' : ''), here = all.filter((x) => g.members.includes(x.id));
      if (!text) return bad(400, 'Write something first.'); if (text.length > M.SAY_MAX) return bad(413, 'That message is over ' + M.SAY_MAX + ' characters.'); if (!here.length) return bad(409, 'Everyone left this group. Add a Mate first.');
      last = ''; const x = setGroup(id, (y) => M.personSays(y, { text, mid: String(b.mid || '').slice(0, 64), reply: M.cleanReply(b.reply), files }, here).group); if (last) return show(null); await move(id); return show(group(id));
    }
    if (act) return bad(404, 'not found');
    const f = M.groupFields(b, all, g); if (f.error) return bad(400, f.error);
    if (g.now && f.set.members && !f.set.members.includes(g.now.to)) await halt();
    const x = setGroup(id, (y) => M.changeGroup(y, f.set, nameOf)); move(id); return show(x);
  }
  let adding = '';
  async function routine(b) {
    const o = read().open; if (!o || o.id !== b.id || adding === o.id) return bad(404, 'That suggestion is not open any more.');
    adding = o.id; try { return await routineDone(o, b); } finally { adding = ''; }
  }
  async function routineDone(o, b) {
    if (b.do === 'add') { const r = await H.schedules('/projects/gloopy-main/schedules', { method: 'POST', body: JSON.stringify({ add: { chat: o.chat, name: o.name, task: o.task, every: o.every, time: o.time, days: o.days, day: o.day, time_zone: o.tz } }) }, async () => ok({ schedules: [] })); if (r.status !== 200) return r; } else if (b.do !== 'dismiss') return bad(400, 'Give do: add or dismiss.');
    change((d) => { d.open = null; d.did[o.id] = b.do; if (b.do === 'dismiss') d.no = [...d.no, o.name + ' ' + o.task].slice(-50); });
    return ok({ event: { at: Date.now(), type: 'routine_done', id: o.id, did: b.do } });
  }
  function react(id, b, text) {
    const e = b.emoji ? M && M.oneEmoji(b.emoji) : ''; if (b.emoji && !e) return bad(400, 'One emoji.'); if (!Number(b.at)) return bad(400, 'Which message?');
    return change((d) => { const l = { ...(d.reacts[id] || {}) }; if (e) l[b.at] = { emoji: e, text: String(text || '').slice(0, 200), at: Date.now() }; else delete l[b.at]; d.reacts[id] = Object.fromEntries(Object.entries(l).slice(-200)); }) ? ok({ at: b.at, emoji: e }) : bad(507, 'It could not be kept on this computer.');
  }
  /** One of them was removed. */
  function gone(id, name) { turns.delete(id); if (M) change((d) => { d.groups = d.groups.map((g) => (g.members.includes(id) ? M.changeGroup(g, { members: g.members.filter((x) => x !== id) }, () => name || 'A Mate') : g)); delete d.reacts[id]; delete d.root[id]; delete d.told[id]; if (d.open && d.open.chat === id) d.open = null; }); }
  window.gfLocalGroups = { call, selfOf, person, words: going_, ended, dress, react, gone, on: (h) => { H = h; }, get ready() { return ready; } };
})();
