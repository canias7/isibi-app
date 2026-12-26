// A TEAMMATE'S PLACE, READ ONLY (2026-12-26): for the team's admin, and for a Premium seat where the admin switched that on. The server
// decides who may (src/team-view.mjs) at every look, writes each opening in the team's activity, and answers a page in this view nothing
// but looks: every call from here carries `x-coder-seat`, and with it anything else is refused there.
//
//   gfSeat.open(uid)   the page shows that person's place in the team the page is in → '' or what went wrong
//   gfSeat.leave()     back to one's own
//   gfSeat.now()       whose place is shown: { uid, name }, or null
//
// `gf:seat` is sent on window when it opens and closes. Nothing is kept: a reload is home again.
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (d, n) => '<svg width="' + (n || 20) + '" height="' + (n || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>', BACK = svg('<path d="M19 12H5M12 19l-7-7 7-7"/>');
  const A = () => window.Auth || {}, T = () => window.gfTeam || {}, CHAT = /^[a-z0-9_-]{2,60}$/i;
  let S = null; // { uid, team, person, chats, talks, tab, list, people, at, open, items, more, err, box, n }

  /** Only looks are asked for: one address of the team's, with whose place it is. */
  async function get(what, q, raw) {
    const s = S; if (!s) return { status: 0 };
    try {
      const r = await fetch('/api/coder/team/' + s.team + '/' + what + '?' + new URLSearchParams({ uid: s.uid, ...q }), { cache: 'no-store', headers: { Authorization: 'Bearer ' + await A().accessToken(), 'x-coder-proof': A().proof(), 'x-coder-seat': s.uid } });
      return { status: r.status, data: raw && r.ok ? await r.blob() : await r.json().catch(() => null) };
    } catch (e) { return { status: 0, data: null }; }
  }
  const why = (r) => (r.data && typeof r.data.error === 'string' && r.data.error) || (r.status ? 'That didn’t work. Try again.' : 'Go Farther could not be reached. Check your connection.');
  const time = (t) => { const d = new Date(t), today = d.toDateString() === new Date().toDateString(); return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
  const who = (u) => (S.people && S.people.get(u)) || { uid: u, name: u === S.uid ? S.person.name || S.person.email : 'Somebody' };

  // ── WHAT IS DRAWN ──
  const TABS = [['mate', 'Mates'], ['coder', 'Coder'], ['talk', '#']];
  const rows = () => (S.tab === 'talk' ? S.list : S.chats.filter((c) => c.kind === S.tab).map((c) => ({ id: c.id, name: c.title, at: c.at, sub: c.running ? 'Working now' : '' })));
  function sideHTML() {
    const l = rows(), none = { mate: 'No Mates chats to show.', coder: 'No cloud chats with Coder to show.', talk: 'No messages to show.' }[S.tab];
    return '<div class="gs-tabs" role="tablist">' + TABS.filter(([k]) => k !== 'talk' || S.talks).map(([k, w]) => '<button type="button" role="tab" aria-selected="' + (S.tab === k) + '" data-gs="tab:' + k + '"' + (k === 'talk' ? ' aria-label="Messages"' : '') + '>' + w + '</button>').join('') + '</div><div class="gs-list">' +
      (!l ? '<p class="gs-dim">' + esc(S.err || 'Loading…') + '</p>' : l.length ? l.map((c) => '<button type="button" class="gs-row" aria-current="' + (S.open === c.id) + '" data-gs="chat:' + esc(c.id) + '"><b>' + esc(c.name) + '</b><time>' + (c.at ? esc(time(c.at)) : '') + '</time>' + (c.sub ? '<small>' + esc(c.sub) + '</small>' : '') + '</button>').join('') : '<p class="gs-dim">' + none + '</p>') + '</div>';
  }
  const words = (t) => '<p>' + esc(t).replace(/\n/g, '<br>') + '</p>';
  function lineHTML(x) {
    if (S.tab !== 'talk') return x.type === 'step' ? '<p class="gs-step">' + esc(x.text) + '</p>' : '<div class="gs-msg' + (x.type === 'user' ? ' is-me' : '') + '">' + (x.from ? '<small>' + esc(x.from) + '</small>' : '') + words(x.text) + '</div>';
    if (x.kind === 'note') return '<p class="gs-step">' + esc(x.text || 'The chat was changed.') + '</p>';
    const by = x.ai ? x.ai.name + ' · ' + who(x.uid).name + '’s Mate' : who(x.uid).name;
    return '<div class="gs-said"><p><b>' + esc(by) + '</b> <time>' + esc(new Date(x.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</time></p>' + (x.deleted ? '<p class="gs-dim">This message was deleted.</p>' : (x.text ? words(x.text) : '') + (x.files || []).map((f) => '<button type="button" class="gs-file" data-gs="file:' + esc(f.id) + '">' + esc(f.name) + '</button>').join('') + (x.share ? '<p class="gs-dim">Shared a chat: ' + esc(x.share.title) + '</p>' : '')) + '</div>';
  }
  function mainHTML() {
    if (!S.open) return '';
    const c = (rows() || []).find((x) => x.id === S.open);
    return '<h2>' + esc(c ? c.name : 'Chat') + '</h2>' + (S.more ? '<button type="button" class="gs-more" data-gs="more">Show earlier messages</button>' : '') + (S.err ? '<p class="gs-dim" role="alert">' + esc(S.err) + '</p>' : !S.items ? '<p class="gs-dim">Loading…</p>' : S.items.length ? S.items.map(lineHTML).join('') : '<p class="gs-dim">Nothing to show yet.</p>');
  }
  function draw(end) {
    if (!S) return; const b = S.box, m = b.querySelector('.gs-main'), had = m.scrollTop, f = b.contains(document.activeElement) ? document.activeElement.dataset.gs : '';
    b.classList.toggle('has-chat', !!S.open); b.querySelector('.gs-side').innerHTML = sideHTML(); m.innerHTML = '<div class="gs-in">' + mainHTML() + '</div>'; m.scrollTop = end ? m.scrollHeight : had;
    if (f) { const x = [...b.querySelectorAll('[data-gs]')].find((y) => y.dataset.gs === f); if (x) x.focus({ preventScroll: true }); }
  }

  // ── LOOKING ── (`n`: an answer that comes after something else was opened is for nobody.)
  async function person() { const s = S, r = await get('person', {}); if (S !== s) return ''; if (r.status !== 200 || !r.data || !r.data.ok) return why(r); Object.assign(s, { person: r.data.person, chats: r.data.chats || [], talks: r.data.talks === true }); return ''; }
  async function talks() { const s = S, r = await get('talks', {}); if (S !== s) return; if (r.status !== 200 || !r.data || !r.data.ok) { s.err = why(r); s.list = null; return shut(r); } s.people = new Map(r.data.people.map((p) => [p.uid, p])); s.list = r.data.chats.map((c) => ({ id: c.id, name: (c.kind === 'dm' ? '' : '# ') + (c.name || 'Chat'), at: c.last ? c.last.at : 0, sub: c.last ? String(c.last.text || '').slice(0, 80) : '' })); }
  /** Not allowed any more (either of them has left, the switch is off…): home. */
  const shut = (r) => { if (S && [401, 403, 404].includes(r.status) && !(r.data && (r.data.why === 'before' || r.data.why === 'local'))) { const w = why(r); leave(); if (T().window) T().window({ title: 'This can’t be opened any more', body: () => '<p>' + esc(w) + '</p>', buttons: () => [['OK', null, 'main']] }); } };
  async function chat(id, older) {
    if (!CHAT.test(id)) return; const s = S, n = ++s.n;
    if (!older) { s.open = id; s.items = null; s.more = false; s.err = ''; draw(); }
    const r = s.tab === 'talk' ? await get('talk', { chat: id, ...(older ? { before: older } : {}) }) : await get('read', { chat: id });
    if (S !== s || s.n !== n) return;
    if (r.status !== 200 || !r.data) { s.err = why(r); draw(); return shut(r); }
    if (s.tab === 'talk') { s.items = older ? r.data.msgs.concat(s.items) : r.data.msgs; s.more = r.data.more; } else s.items = r.data.events;
    draw(!older);
  }
  async function file(id) {
    const f = (S.items || []).flatMap((x) => x.files || []).find((x) => x.id === id); if (!f) return; const r = await get('talkfile', { file: id }, true); if (!S) return; if (r.status !== 200) { S.err = why(r); draw(); return; }
    const u = URL.createObjectURL(r.data), a = document.createElement('a'); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  const DO = {
    back: () => { if (S.open && matchMedia('(max-width: 760px)').matches) { S.open = ''; S.items = null; S.n++; draw(); } else leave(); },
    tab: async (k) => { const s = S; Object.assign(s, { tab: k, open: '', items: null, more: false, err: '' }); s.n++; draw(); if (k === 'talk' && !s.list) { await talks(); if (S === s) draw(); } },
    chat, file, more: () => chat(S.open, S.items[0].n),
  };
  const key = (e) => { if (S && e.key === 'Escape' && !document.querySelector('.tm-over')) { e.stopPropagation(); DO.back(); } };

  async function open(uid) {
    const team = T().here ? T().here() : ''; if (!uid || !/^[0-9a-f]{12}$/.test(team)) return 'That is not there any more.';
    leave(); const s = S = { uid: String(uid), team, chats: [], talks: false, tab: 'mate', list: null, people: null, open: '', items: null, more: false, err: '', n: 0 };
    const bad = await person(); if (S !== s) return ''; if (bad) { S = null; return bad; }
    const p = s.person, box = s.box = document.createElement('section'); box.id = 'gfSeat'; box.tabIndex = -1; box.setAttribute('aria-label', p.name || p.email); if (!s.chats.some((c) => c.kind === 'mate') && s.chats.length) s.tab = 'coder';
    box.innerHTML = '<header><button type="button" class="gs-back" data-gs="back" aria-label="Back">' + BACK + '</button>' + (T().face ? T().face(p) : '') + '<b>' + esc(p.name || p.email) + '</b></header><nav class="gs-side"></nav><div class="gs-main" tabindex="0" aria-label="Chat"></div>';
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-gs]'); if (!b || !S) return; const i = b.dataset.gs.indexOf(':'), k = i < 0 ? b.dataset.gs : b.dataset.gs.slice(0, i); if (Object.hasOwn(DO, k)) DO[k](i < 0 ? '' : b.dataset.gs.slice(i + 1)); });
    document.body.append(box); document.documentElement.classList.add('gf-seat'); document.addEventListener('keydown', key, true); if (T().faces) T().faces(box); draw(); box.focus({ preventScroll: true });
    // (Kept up to date while it is looked at; not when the window isn't.)
    s.timer = setInterval(async () => { if (S !== s || document.visibilityState !== 'visible') return; const bad2 = await get('person', {}); if (S !== s) return; if (bad2.status !== 200) return shut(bad2); s.chats = bad2.data.chats || []; draw(); }, 30000);
    window.dispatchEvent(new CustomEvent('gf:seat', { detail: now() })); return '';
  }
  function leave() { if (!S) return; const s = S; S = null; clearInterval(s.timer); document.removeEventListener('keydown', key, true); document.documentElement.classList.remove('gf-seat'); if (s.box) { s.box.remove(); window.dispatchEvent(new CustomEvent('gf:seat', { detail: null })); } }
  const now = () => (S && S.box ? { uid: S.uid, name: S.person.name || S.person.email } : null);
  window.gfSeat = { open, leave, now };
})();
