// GROUP CHATS ON THE PAGE (2026-12-25): the person and 2 to 6 of their own Mates in one conversation. Made once by gloopys.js, which
// gives it the list of Mates and its windows; the rows in the sidebar, the group's own screen over the chat, and the windows that make
// and change one are here. A cloud group is kept by the server (src/mate-groups.mjs); one of Mates on this computer by mate-here.js,
// which answers the same requests (window.gfLocalGroups).
(function () {
  const svg = (d, s, w) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = { menu: '<path d="M4 9h16M4 15h10"/>', cloud: '<path d="M7 18.500h10a4.200 4.200 0 0 0 .4-8.400A6 6 0 0 0 6 9.500a4.500 4.500 0 0 0 1 9z"/>', pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 5l-7 7 7 7"/>', dots: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>', send: '<path d="M12 19V6M6 11l6-6 6 6"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', doc: '<path d="M7 3h7l5 5v13H7zM14 3v5h5"/>', asks: '<path d="M12 4c4.700 0 8.500 3.300 8.500 7.500S16.700 19 12 19c-1 0-2-.15-2.900-.45L4.500 20l1.300-3.500A7 7 0 0 1 3.500 11.500C3.500 7.300 7.300 4 12 4z"/><path d="M10.200 9.800c.2-1 .9-1.500 1.800-1.500 1.100 0 1.900.7 1.900 1.650 0 1.250-1.900 1.450-1.900 2.700M12 15.100h.01"/>' };
  const STOP = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/></svg>';
  const isGroup = (id) => /^group-[0-9a-f]{12}$/.test(String(id || ''));
  const HELD = { busy: 'Waiting: another chat is using the computer.', offline: 'Its computer is off right now. Your message is kept and goes out by itself.', full: 'All computers are in use. Your message is kept and goes out by itself.' };
  const FILES_MAX = 4;

  window.makeMateGroups = function (G) {
    const { S, call, esc, list, nameOf, shapeOf, fig, dialog, ask, say, isLocal, MAY, short, long } = G, Q = window.mateMarks;
    const HERE = () => window.gfLocalGroups || null;
    const api = (path, init, local) => (local && HERE() ? HERE().call(path, init) : call(path, init));
    const post = (b) => ({ method: 'POST', body: JSON.stringify(b || {}) });
    S.mgroups = S.mgroups || [];
    const rowOf = (id) => S.mgroups.find((g) => g.id === id) || null;
    /** The first two figures, one over the other; a third and more as "+2". */
    const stack = (g, big) => { const m = g.members || [], h = big || 25; return '<span class="mg-stack' + (big ? ' is-big' : '') + '" aria-hidden="true">' + (m.length ? m.slice(0, 2).map((x) => fig(h, shapeOf(x))).join('') : fig(h, 'drip')) + '</span>'; };

    // ── THE ROWS ──
    async function load() {
      const L = HERE(), [a, b] = await Promise.all([S.glCloud === false || S.glOff ? null : call('/gloopy/groups'), L ? L.call('/gloopy/groups') : null]);
      const got = (r) => (r && r.status === 200 && r.data && Array.isArray(r.data.groups) ? r.data.groups : null);
      const cloud = got(a) || S.mgroups.filter((g) => g.where !== 'local'), here = got(b) || [];
      S.mgroups = [...cloud, ...here.map((g) => ({ ...g, where: 'local' }))];
      window.dispatchEvent(new CustomEvent('gf:mate-groups'));
    }
    const lineOf = (g) => (g.needs ? g.needs + ' needs you' : g.working ? g.working + ' is working on it…' : g.last || g.members.map(nameOf).join(', '));
    const fits = (g, q) => !q || [g.name, g.last, ...g.members.map(nameOf)].some((t) => String(t || '').toLowerCase().includes(q));
    const row = (g) => '<button type="button" class="gls-bot mg-rowb" data-gl="' + esc(g.id) + '"' + (V && V.id === g.id && !(window.CoderPage && window.CoderPage.row()) ? ' aria-current="true"' : '') + '>' + stack(g) + '<span class="gls-who"><span><b>' + esc(g.name) + '</b><small>' + esc(short(g.at)) + '</small></span><em' + (g.needs ? ' class="is-ok"' : '') + '>' + esc(lineOf(g)) + '</em></span></button>';

    // ── THE + : a new Mate, or a new group ──
    // (2026-12-26: a small panel under the + it came from; on a phone at the right, with the page behind it faded. Pressed again, it closes.)
    function plus(newMate, from) {
      const was = G.menu(); if (was) { was(); if (was.id === 'plus') return; }
      const ph = !!(window.gfPhoneUI && window.gfPhoneUI.on()), btn = () => { const l = from && from.isConnected ? [from] : [...document.querySelectorAll('#glsNew, #phAdd, [data-gl-plus]')]; return l.find((x) => x.getClientRects().length) || null; }, at = btn();
      const m = document.createElement('div'); m.className = 'mg-new'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'New');
      m.innerHTML = '<button type="button" role="menuitem" data-new="mate"><span class="mg-ni">' + fig(32, 'cat') + '</span><span><b>New Mate</b><small>Its own name and job</small></span></button><button type="button" role="menuitem" data-new="group"><span class="mg-ni is-two">' + fig(23, 'bunny') + fig(23, 'robot') + '</span><span><b>New group</b><small>2 to 6 Mates in one chat</small></span></button>';
      let veil = null; if (ph) { veil = document.createElement('div'); veil.className = 'mg-veil'; veil.append(m); }
      document.body.append(veil || m); if (at) at.setAttribute('aria-expanded', 'true');
      const r = at ? at.getBoundingClientRect() : { left: 16, right: innerWidth - 16, top: 16, bottom: 58, width: 42, height: 42 }, x = ph ? r.right - m.offsetWidth : r.left;
      m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, x)) + 'px'; m.style.top = Math.min(r.bottom + 10, Math.max(8, innerHeight - m.offsetHeight - 8)) + 'px';
      const close = G.held(m, 'plus', btn, veil);
      // (On a phone the + stays over the faded page: pressing it, or beside the panel, closes the panel and nothing under it.)
      if (veil) { const b = document.createElement('span'); b.className = 'mg-plus'; b.setAttribute('aria-hidden', 'true'); b.innerHTML = svg(I.plus, 22, 2); Object.assign(b.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); veil.append(b); veil.onclick = (e) => { if (!m.contains(e.target)) close(true); }; }
      m.querySelector('[data-new="mate"]').onclick = () => { close(true); newMate(); };
      m.querySelector('[data-new="group"]').onclick = () => { close(true); form(null, newMate); };
      m.querySelector('[data-new]').focus({ preventScroll: true });
    }
    /** A new group, or `g` to change: who is in it, big on top in their own colours, its name, and the Mates to pick from (2026-12-26). */
    function form(g, newMate) {
      const ph = !!(window.gfPhoneUI && window.gfPhoneUI.on()), mates = g ? list().filter((m) => G.mine().includes(m) || g.members.some((x) => x.id === m.id)) : G.mine().filter((m) => MAY() || !isLocal(m)), both = !g && mates.some(isLocal) && mates.some((m) => !isLocal(m)), pool = g ? mates.filter((m) => isLocal(m) === (g.where === 'local')) : mates;
      const picked = new Set(g ? g.members.map((m) => m.id) : []);
      if (!g && pool.length < 2) {
        const d = dialog('New group', '<div class="mks-form"><div class="mg-few"><div class="gls-trio">' + ['bunny', 'robot'].map((k) => fig(ph ? 66 : 74, k)).join('') + '</div><p>A group needs at least 2 Mates</p></div></div><div class="mks-end"><button type="submit" class="mks-b is-k">' + svg(I.plus, 16) + 'New Mate</button></div>');
        d.box.onsubmit = (e) => { e.preventDefault(); d.close(); if (newMate) newMate(); }; d.box.querySelector('[type="submit"]').focus(); return;
      }
      const d = dialog(g ? 'Change ' + g.name : 'New group', '<div class="mks-form"><div class="mg-big"></div><label class="gls-l" for="mgName">Name</label><input id="mgName" class="gls-in" type="text" maxlength="40" autocomplete="off" placeholder="Miami trip" value="' + esc(g ? g.name : '') + '">' +
        '<fieldset class="mg-pick"><legend class="gls-l"><span>Who’s in it</span><small id="mgCount" role="status"></small></legend><div>' + pool.map((m) => '<label><input type="checkbox" value="' + esc(m.id) + '"' + (picked.has(m.id) ? ' checked' : '') + '><span class="mg-c">' + fig(ph ? 42 : 40, shapeOf(m)) + '<b>' + esc(nameOf(m)) + '</b>' + (both ? '<small>' + (isLocal(m) ? 'Local' : 'Cloud') + '</small>' : '') + '<i>' + svg(I.check, 13, 3.5) + '</i></span></label>').join('') + '</div></fieldset>' +
        (both ? '<p class="gls-sub">A group is all Cloud or all Local.</p>' : '') +
        '</div><p class="gls-err" role="alert" hidden></p><div class="mks-end">' + (g ? '<button type="button" class="mks-b is-bin">Delete this group</button><span class="mks-gap"></span>' : '') + '<button type="submit" class="mks-b is-k">' + (g ? 'Save' : 'Create') + '</button></div>', 'mg-form');
      const $ = (s) => d.box.querySelector(s), go = $('[type="submit"]'), name = $('#mgName'), of = (id) => pool.find((m) => m.id === id);
      const sync = () => {
        const l = [...picked].map(of).filter(Boolean), kind = l.length ? isLocal(l[0]) : null, most = ph ? 84 : 80;
        $('.mg-big').innerHTML = l.map((m) => fig(l.length < 4 ? most : l.length === 4 ? 68 : l.length === 5 ? 54 : 45, shapeOf(m))).join(''); $('.mg-big').classList.toggle('is-many', l.length > 3); $('#mgCount').textContent = l.length + ' of 6';
        d.box.querySelectorAll('.mg-pick input').forEach((i) => { i.disabled = !i.checked && (l.length >= 6 || (kind !== null && isLocal(of(i.value)) !== kind)); });
        go.disabled = busy || l.length < 2;
        if (!g) name.placeholder = l.length ? first40(names(l.map(nameOf))) : 'Miami trip';
      };
      let busy = false;
      d.box.querySelectorAll('.mg-pick input').forEach((i) => { i.onchange = () => { if (i.checked) picked.add(i.value); else picked.delete(i.value); d.err(''); sync(); }; });
      sync(); if (ph) d.box.querySelector('.gls-x').focus({ preventScroll: true }); else { if (g) name.select(); name.focus(); }
      d.box.onsubmit = async (e) => {
        e.preventDefault(); if (busy) return;
        const members = [...picked].filter(of), title = name.value.trim() || first40(names(members.map((id) => nameOf(of(id))))), local = g ? g.where === 'local' : isLocal(of(members[0]));
        if (members.length < 2) return d.err('Choose 2 to 6 Mates.');
        busy = true; sync(); d.err('');
        const r = await api('/gloopy/groups' + (g ? '/' + g.id : ''), post({ name: title, members }), local);
        busy = false; sync();
        if (r.status !== 200 || !r.data || !r.data.group) return d.err(say(r, 'That did not work. Check your connection and try again.'));
        d.close(); const x = { ...r.data.group, ...(local ? { where: 'local' } : {}) };
        S.mgroups = [x, ...S.mgroups.filter((y) => y.id !== x.id)]; G.drawSide(); open(x.id, x);
      };
      if (g) $('.is-bin').onclick = async () => {
        if (!(await ask('Delete ' + g.name + '?', 'Its messages go away for good. The Mates stay, with everything they remember.', 'Delete'))) return;
        const r = await api('/gloopy/groups/' + g.id, { method: 'DELETE' }, g.where === 'local');
        if (r.status !== 200 && r.status !== 404) return d.err(say(r, 'It could not be deleted. Try again.'));
        d.close(); gone(g.id);
      };
    }
    const first40 = (t) => [...t].slice(0, 40).join(''); // (whole letters: never half an emoji)
    const names = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);
    function gone(id) { S.mgroups = S.mgroups.filter((x) => x.id !== id); drafts.delete(id); lines.delete(id); if (V && V.id === id) { close(); G.shutSide(); G.land(); } G.drawSide(); }

    // ── THE GROUP'S OWN SCREEN ──
    let V = null; // { id, el, g, timer, reply, files, sending, err, first, tries }
    // WHAT WAS SENT AND IS NOT THERE YET, by group (2026-12-30): each message is in its place at the press and goes when the one before it has
    // arrived, in order, once each, the group open or not. (One typed while another was on its way stayed in the box, and the next went as one with it.)
    const lines = new Map(), wayOf = (id) => { if (!lines.has(id)) lines.set(id, { items: [], on: false, back: null }); return lines.get(id); }, onWay = () => (V ? wayOf(V.id).items : []);
    const PRESS_TWICE_MS = 500;
    // (Words in a group's box, and what was on its way there, over a page loaded again; in the apps over a closed app. As the Mates' own boxes: placeKeep in coder.js.)
    const KEPT = 'gf_mg_box', APP = /GoFarther(?:Desktop|App)\//.test(navigator.userAgent); let kept = '', read = false;
    function keep() {
      if (!read || !S.who || window.gfLeft) return;
      const o = {}, put = (id, t) => { const l = lines.get(id), w = l ? l.items.filter((q) => !q.files.length).map((q) => ({ text: q.text, mid: q.mid })) : [], said = l && l.back ? l.back.said : '', tx = String(t || ''), under = !said ? null : tx.trim() === said ? '' : tx.startsWith(said + '\n') ? tx.slice(said.length + 1) : null, back = under !== null && !l.back.items.some((q) => q.files.length || q.reply) ? l.back.items.map((q) => ({ text: q.text, mid: q.mid })) : []; if (tx.trim() || w.length) o[id] = { text: back.length ? under : tx, out: [...w, ...back] }; };
      for (const [id, d] of drafts) if (!V || V.id !== id) put(id, d.text); if (V) put(V.id, $('#mgIn').value); for (const id of lines.keys()) if (!o[id] && !(V && V.id === id)) put(id, (drafts.get(id) || {}).text);
      const t = Object.keys(o).length ? JSON.stringify({ ...S.keptBy(), o }) : ''; if (t === kept || t.length > 500000) return; kept = t;
      try { for (const s of APP ? [sessionStorage, localStorage] : [sessionStorage]) if (t) s.setItem(KEPT, t); else s.removeItem(KEPT); } catch (e) { /* not kept */ }
    }
    function keptBack() {
      if (read || !S.who) return; read = true; let k = null;
      try { const got = S.keptOf(sessionStorage, KEPT), dev = APP ? S.keptOf(localStorage, KEPT) : null; k = (got || dev || {}).k; } catch (e) { k = null; }
      if (!k || !k.o) return;
      for (const [id, x] of Object.entries(k.o)) {
        if (!isGroup(id) || drafts.has(id)) continue;
        const its = (Array.isArray(x.out) ? x.out : []).filter((q) => q && typeof q.text === 'string' && q.text && q.mid).map((q) => ({ text: q.text, mid: String(q.mid), files: [], reply: null })), said = its.map((q) => q.text).join('\n'), t = String(x.text || '');
        if (its.length) wayOf(id).back = { key: JSON.stringify([said, [], null]), items: its, said, left: true };
        drafts.set(id, { text: [said, t].filter((y) => y.trim()).join('\n') });
      }
    }
    window.addEventListener('pagehide', keep); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); }); setInterval(keep, 1000);
    const drafts = new Map(), newMid = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const $ = (s) => V.el.querySelector(s), member = (id) => [...(V.g.members || []), ...(V.g.left || [])].find((m) => m.id === id) || { id, name: 'A Mate that left', look: {} };
    const active = () => !!(V && V.g && (V.g.now || (V.g.queue || []).length));
    function close() {
      if (!V) return; const v = V; clearTimeout(v.timer); if (v.touch) v.touch.off(); talkOff(true);
      const b = v.el.querySelector('#mgIn'); drafts.set(v.id, { text: b ? b.value : '', files: v.files, reply: v.reply, err: b && b.value.trim() && !v.gone ? v.err : '' });
      V = null; v.el.remove(); if (S.root) S.root.classList.remove('has-mg'); G.drawSide();
    }
    function open(id, known) {
      if (window.CoderPage && window.CoderPage.cur) window.CoderPage.close();
      G.shutSide(); if (V && V.id === id) { if (known) take(known); return look(); }
      close(); keptBack();
      try { sessionStorage.setItem('gf_gloopy_last', id); } catch (e) { /* none */ }
      const g = known || rowOf(id) || { id, name: 'Group', members: [] }, d = drafts.get(id) || {}, el = document.createElement('section');
      el.className = 'mg'; el.setAttribute('aria-label', g.name);
      V = { id, el, g: { events: null, queue: [], ...g }, under: S.project && S.project.id, local: g.where === 'local', files: d.files || [], reply: d.reply || null, sending: false, err: d.err || '', stick: true };
      el.innerHTML = '<header class="mg-head"><button type="button" class="gf-rb mg-back ph-bk"' + (G.back() || ' aria-label="Menu">' + svg(I.menu, 22, 1.8)) + '</button><button type="button" class="mg-t gls-chip" data-tip="Name and members"></button>' + (window.gfUse ? window.gfUse.html('head') : '') + '<button type="button" class="gf-rb mg-dots" aria-label="Name and members" data-tip="Name and members">' + svg(I.dots, 22, 3.6) + '</button></header>' +
        '<div class="mg-log cd-log" role="log" aria-live="polite" tabindex="-1"><div class="mg-thread cd-thread"></div></div>' +
        '<div class="mg-foot"><div class="mg-at" role="listbox" aria-label="Mates in this group" hidden></div><div class="mg-above"></div><form class="mg-box" novalidate><div class="mg-files"></div><button type="button" class="mg-b" data-b="file" aria-label="Attach a file" data-tip="Attach a file or a picture">' + svg(I.plus, 21) + '</button><input type="file" multiple hidden><textarea id="mgIn" rows="1" placeholder="Message the group" aria-label="Message the group"></textarea><button type="button" class="mg-b" data-b="mic" aria-label="Dictate" aria-pressed="false" data-tip="Dictate">' + svg(I.mic, 21) + '</button><button type="submit" class="mg-go" aria-label="Send"></button></form><div class="gls-wh">' + svg(V.local ? I.pc : I.cloud, 15) + (V.local ? 'Local' : 'Cloud') + '</div></div>';
      S.root.append(el); S.root.classList.add('has-mg');
      const box = $('#mgIn'); box.value = d.text || '';
      $('.mg-back').onclick = () => window.dispatchEvent(new CustomEvent('gf:side', { detail: true }));
      const change = () => { if (V && V.g.events) form({ ...V.g, where: V.local ? 'local' : 'cloud' }); }; $('.mg-t').onclick = change; $('.mg-dots').onclick = change;
      const log = $('.mg-log'); log.addEventListener('scroll', () => { if (V) V.stick = log.scrollHeight - log.scrollTop - log.clientHeight < 60; });
      // (It stays at its end as the letters and the box under it take their height: a card at the end was half under the box. 2026-12-26.)
      if (window.ResizeObserver) { const end = new ResizeObserver(() => { if (V && V.stick && log.isConnected) log.scrollTop = log.scrollHeight; }); end.observe(log); end.observe($('.mg-thread')); }
      V.touch = window.mateTouch(log, { esc, msg, reply: (m) => { V.reply = { at: m.at, who: m.who, text: Q.cut(Q.plain(m.text), 300), mine: m.mine }; foot(); box.focus(); }, react });
      log.onclick = (e) => { const b = e.target.closest('[data-go],[data-again]'); if (!b) return; if (b.dataset.go) G.openOne(b.dataset.go); else { V.err = ''; look(); } };
      el.addEventListener('keydown', key); box.addEventListener('input', (e) => {
        // (The last one came back while the next was being typed: a line of its own.)
        const k = V.backJust; V.backJust = null; if (k && !e.isComposing && e.data && Date.now() - k.at < 2500 && box.value === k.v + e.data) box.value = k.v + '\n' + e.data;
        grow(); atList(); go();
      });
      box.addEventListener('blur', () => setTimeout(() => { if (V && document.activeElement !== box) $('.mg-at').hidden = true; }, 150));
      // (The second half of a double press on Send is no Stop: it stands in the same place the moment the box is empty.)
      $('.mg-box').onsubmit = (e) => { e.preventDefault(); if (V.sentAt && (V.pressAt || e.timeStamp) - V.sentAt < PRESS_TWICE_MS && !box.value.trim() && !V.files.length) return; if (active() && !box.value.trim() && !V.files.length) stop(); else { V.sentAt = V.pressAt || e.timeStamp; send(); } };
      $('.mg-box').addEventListener('click', (e) => { V.pressAt = e.timeStamp; }, true);
      const pick = $('input[type="file"]'); $('[data-b="file"]').onclick = (e) => (window.gfPlus ? window.gfPlus.open(e.currentTarget, () => pick) : pick.click()); pick.onchange = () => { addFiles([...pick.files]); pick.value = ''; };
      box.addEventListener('paste', (e) => { const f = [...((e.clipboardData && e.clipboardData.files) || [])]; if (f.length) { e.preventDefault(); addFiles(f); } });
      el.addEventListener('dragover', (e) => e.preventDefault()); el.addEventListener('drop', (e) => { e.preventDefault(); addFiles([...((e.dataTransfer && e.dataTransfer.files) || [])]); });
      const mic = $('[data-b="mic"]'); if (!window.CoderVoice || !window.CoderVoice.supported()) mic.remove(); else mic.onclick = talk;
      paint(); grow(); G.drawSide(); look();
      if (matchMedia('(hover: hover)').matches) box.focus();
    }
    /** What the server (or this computer) answered. */
    function take(g) { if (!V || g.id !== V.id) return; const had = V.g.events && V.g.events.length; V.g = { ...V.g, ...g }; if (window.gfPlan && window.gfPlan.work) { if (typeof had === 'number' && had < V.g.events.length) window.gfPlan.work(g.id, true); window.gfPlan.work(g.id, active()); } const i = S.mgroups.findIndex((x) => x.id === g.id), { events: _e, ...r } = g; if (i >= 0) S.mgroups[i] = { ...S.mgroups[i], ...r }; paint(); G.drawSide(); }
    async function look() {
      if (!V) return; const v = V; clearTimeout(v.timer);
      const r = await api('/gloopy/groups/' + v.id, undefined, v.local);
      if (V !== v) return;
      if (r.status === 404) { v.g = { ...v.g, events: v.g.events || [], queue: [], now: null }; v.gone = true; v.err = 'That group was deleted.'; paint(); S.mgroups = S.mgroups.filter((x) => x.id !== v.id); return G.drawSide(); }
      if (r.status === 200 && r.data && r.data.group) { v.lost = false; if (v.cutAt && Date.now() - v.cutAt > 5000) { v.cutAt = 0; if (/^Connection lost/.test(v.err)) { v.err = ''; paint(); } } if (!v.sending && !onWay().length) { take(r.data.group); arrived(v); } } else { v.lost = true; paint(); }
      next();
    }
    /** Looked at again: often while one of them speaks, now and then otherwise. */
    function next() { if (!V) return; clearTimeout(V.timer); V.timer = setTimeout(() => { if (document.hidden) return next(); look(); }, V.lost ? 6000 : active() ? (V.g.held ? 5000 : 1500) : 8000); }

    // ── THE MESSAGES ──
    const msg = (el) => { const e = (V.g.events || []).find((x) => x.at === Number(el.dataset.mm) && ['user', 'said'].includes(x.type)); return e ? { at: e.at, mine: e.type === 'user', who: e.type === 'user' ? 'You' : member(e.by).name, text: e.text, emoji: (e.react && e.react.you) || '' } : null; };
    async function react(m, emoji) {
      const v = V, r = await api('/gloopy/groups/' + v.id + '/react', post({ at: m.at, emoji }), v.local);
      if (V !== v) return; if (r.status === 200 && r.data && r.data.group) take(r.data.group); else { v.err = say(r, 'Your reaction could not be saved. Check your connection.'); foot(); }
    }
    const reacts = (e, mine) => { const l = Object.entries(e.react || {}).filter(([, x]) => x); return l.length ? Q.emo(esc, [...new Set(l.map(([, x]) => x))].join(''), mine, l.map(([w]) => (w === 'you' ? 'You' : member(w).name)).join(' and ')) : ''; };
    const PHONE = () => !!(window.gfPhoneUI && window.gfPhoneUI.on()), pic = () => (window.gfProfile && window.gfProfile.avatarHTML ? window.gfProfile.avatarHTML('cd-uav') : '');
    function html() {
      const g = V.g, ev = g.events, out = []; let who = '', last = 0;
      if (!ev) return V.lost ? '<p class="gls-time" role="alert">This group could not be read. Check your connection. <button type="button" class="gls-link" data-again>Try again</button></p>' : '<p class="gls-time" role="status">Loading…</p>';
      if (!ev.length && !onWay().length) out.push('<div class="mg-hi">' + (g.members || []).map((m) => fig(52, shapeOf(m))).join('') + '<h2>' + esc(g.name) + '</h2><p>Write to them all. The one that fits answers; type @ to choose.</p></div>');
      const its = (by, inner, extra) => { const m = member(by), first = who !== by; who = by; out.push('<div class="mg-row' + (first ? ' is-first' : '') + (extra || '') + '"><span class="mg-face">' + fig(28, shapeOf(m)) + '</span><div class="mg-col">' + (first ? '<small class="mg-name">' + esc(m.name) + '</small>' : '') + inner + '</div></div>'); };
      const mine = (h) => { if (PHONE() && who !== 'you') out.push('<p class="gls-nm is-you">' + esc((window.gfHello && window.gfHello.first()) || 'You') + '</p>'); who = 'you'; out.push(h); };
      const line = (t) => { who = ''; out.push('<p class="gls-time mg-line">' + t + '</p>'); };
      // (What happened to it is a quiet gray line where the words begin, and what went wrong is red without a bubble, as in a Mate's own chat. 2027-01-01.)
      const note = (t) => { who = ''; out.push('<p class="cd-localnote mg-note">' + t + '</p>'); };
      const lastNeed = (e) => !ev.some((x) => x !== e && x.at > e.at && x.by === e.by && ['need', 'said'].includes(x.type));
      for (const e of [...ev, ...onWay().filter((q) => !ev.some((e) => e.type === 'user' && e.mid === q.mid)).map((q) => q.show)]) {
        if (e.type === 'user' && Number(e.at) - last > 36e5) line('<time datetime="' + new Date(e.at).toISOString() + '">' + esc(long(e.at)) + '</time>');
        last = Number(e.at) || last;
        if (e.type === 'user') {
          mine((e.reply ? Q.quote(esc, e.reply, true) : '') + '<div class="cd-user' + (e.local ? ' is-going' : '') + '">' + ((e.files || []).length ? '<div class="mg-sent">' + e.files.map((f) => '<span>' + svg(I.doc, 14) + esc(f.name) + '</span>').join('') + '</div>' : '') + pic() + '<div class="cd-bubble"' + (e.local ? '' : Q.attr(e.at)) + '>' + esc(e.text).replace(/\n/g, '<br>') + '</div></div>' + reacts(e, true));
        } else if (e.type === 'said') its(e.by, '<div class="cd-ai"' + Q.attr(e.at) + '>' + G.prose(e.text) + '</div>' + reacts(e, false));
        else if (e.type === 'need') its(e.by, need(e, (g.waits || {})[e.by] && lastNeed(e)));
        else if (e.type === 'error') its(e.by, '<div class="cd-err">' + esc(e.text) + '</div>'); // (as in its own chat. 2027-01-01)
        else if (e.type === 'hand') line(esc(member(e.by).name) + ' handed this to ' + esc(member(e.to).name));
        else if (e.type === 'note') note(esc(e.text));
      }
      const to = g.now ? g.now.to : (g.queue || [])[0];
      if (!to || g.held) V.clock = null;
      if (to && g.held) { const [b, more] = (HELD[g.held] || HELD.offline).split(/\. ?(.*)/); who = ''; out.push('<div class="mg-row is-wl"><span class="mg-face"></span><div class="mg-col"><div class="wl" role="status"><i aria-hidden="true"></i><span><b>' + esc(b) + '</b>' + (more ? '<small>' + esc(more) + '</small>' : '') + '</span></div></div></div>'); } // (the gray card of a Mate's own chat, wait-line.css. 2027-01-01)
      else if (to) its(to, G.think(since(to, ev), member(to).name + ' is working'), ' is-typing');
      return out.join('');
    }
    /** One of them waits for the person: the gray card of a chat, with where it is answered. (What was kept before 2026-12-31 says it in older words.) */
    function need(e, waits) {
      const t = String(e.text || '').replace(/ needs your OK\.?$/, ' asks you something').replace(/\.$/, '');
      return '<div class="gf-askc mg-need" role="group" aria-label="' + esc(t) + '"><div class="gf-askc-h"><span class="gf-askc-ic" aria-hidden="true">' + svg(I.asks, 20, 1.8) + '</span><b class="gf-askc-q">' + esc(t) + '</b></div>' +
        (waits ? '<div class="gf-askc-b"><button type="button" class="gf-askc-yes" data-go="' + esc(e.by) + '">Answer in ' + esc(member(e.by).name) + '’s chat</button></div>' : '<p class="gf-askc-l">Answered</p>') + '</div>';
    }
    /** When the one that works began: its clock goes on from there, also between two looks, and starts again with its next answer. */
    function since(to, ev) {
      const last = ev.findLast((x) => ['said', 'need', 'error', 'hand'].includes(x.type)), k = to + ':' + (last ? last.at : 0), now = Date.now(), at = Number((V.g.now || ev.at(-1) || {}).at) || now;
      if (!V.clock || V.clock.k !== k) V.clock = { k, at: Math.min(at, now) };
      return V.clock.at;
    }
    /** @name in bold, in the words only. */
    function bold(el) {
      const l = [...(V.g.members || []).map((m) => m.name), 'all', 'everyone'].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), re = new RegExp('(^|[^\\p{L}\\p{N}])(@(?:' + l.join('|') + '))(?![\\p{L}\\p{N}])', 'giu');
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t = []; while (w.nextNode()) if (w.currentNode.data.includes('@') && !w.currentNode.parentElement.closest('pre,code,a')) t.push(w.currentNode);
      for (const n of t) { const f = document.createDocumentFragment(); let at = 0; for (const m of n.data.matchAll(re)) { const i = m.index + m[1].length; f.append(n.data.slice(at, i)); const b = document.createElement('b'); b.textContent = m[2]; f.append(b); at = i + m[2].length; } if (at) { f.append(n.data.slice(at)); n.replaceWith(f); } }
    }
    function paint() {
      const g = V.g, m = g.members || [], sub = names([...m.map((x) => x.name), 'you']);
      V.el.setAttribute('aria-label', g.name);
      const h = stack(g) + '<span><b>' + esc(g.name) + '</b><small>' + esc(sub) + '</small></span>', t = $('.mg-t'); if (t._h !== h) { t.innerHTML = h; t._h = h; t.setAttribute('aria-label', g.name + ': ' + sub + '. Name and members'); }
      const th = $('.mg-thread'), now = html(), x = now.replace(/(data-work-from="\d+">)[^<]*/, '$1'); // (its clock ticks by itself: no reason to draw the group again)
      if (th._h !== x) { const had = document.activeElement && th.contains(document.activeElement) ? document.activeElement.dataset.mm : ''; if (V.touch) V.touch.off(); th.innerHTML = now; th._h = x; th.querySelectorAll('.cd-ai,.cd-bubble').forEach(bold); if (had) { const b = th.querySelector('[data-mm="' + had + '"]'); if (b) b.focus({ preventScroll: true }); } const log = $('.mg-log'); if (V.stick) log.scrollTop = log.scrollHeight; if (window.gfMotion) window.gfMotion.said(V.el, V.id, th); }
      foot();
    }

    // ── THE BOX ──
    const grow = () => { const b = $('#mgIn'); b.style.height = 'auto'; b.style.height = Math.min(160, b.scrollHeight) + 'px'; };
    function go() {
      const b = $('.mg-go'), stopIt = active() && !$('#mgIn').value.trim() && !V.files.length, k = stopIt ? 'stop' : 'send'; if (b._k !== k) { b._k = k; b.innerHTML = stopIt ? STOP : svg(I.send, 21, 2); b.setAttribute('aria-label', stopIt ? 'Stop' : 'Send'); b.dataset.tip = stopIt ? 'Stop them all' : 'Send'; }
      b.disabled = !!V.gone || V.sending || V.files.some((f) => f.up) || (!stopIt && !$('#mgIn').value.trim() && !V.files.length);
    }
    function foot() {
      const up = $('.mg-above'), h = Q.replying(esc, V.reply) + (V.err ? '<p class="gls-err" role="alert">' + esc(V.err) + '</p>' : V.lost && V.g.events ? '<p class="gls-sub" role="status">No connection. Trying again…</p>' : V.talk ? '<p class="gls-sub" role="status">' + esc(V.talk) + '</p>' : '');
      if (up._h !== h) { up.innerHTML = h; up._h = h; const u = up.querySelector('[data-mg-unreply]'); if (u) u.onclick = () => { V.reply = null; foot(); $('#mgIn').focus(); }; }
      const f = $('.mg-files'), fh = V.files.map((x, i) => '<span class="' + (x.up ? 'is-up' : '') + (x.pic ? ' is-pic' : '') + '" title="' + esc(x.name) + '">' + (x.pic ? '<img src="' + x.pic + '" alt="">' : svg(I.doc, 16) + '<em>' + esc(x.name.replace(/(.)\.[A-Za-z0-9]{1,8}$/, '$1')) + '</em>') + '<button type="button" data-i="' + i + '" aria-label="Remove ' + esc(x.name) + '">' + svg(I.x, 12, 2.200) + '</button></span>').join('');
      if (f._h !== fh) { const more = V.files.length > (f._n || 0); f.innerHTML = fh; f._h = fh; f._n = V.files.length; if (more) f.scrollLeft = f.scrollWidth; f.querySelectorAll('button').forEach((b) => { b.onclick = () => { V.files.splice(Number(b.dataset.i), 1); foot(); }; }); }
      go();
    }
    // (A picture's tile shows the picture: a small copy, made here.)
    const tiny = (f) => new Promise((done) => {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) return done('');
      const fr = new FileReader(), img = new Image(), no = () => done(''); fr.onerror = img.onerror = no; fr.onload = () => { img.src = String(fr.result || ''); };
      img.onload = () => { const k = Math.min(1, 176 / Math.min(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.max(1, img.width * k); c.height = Math.max(1, img.height * k); try { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); done(c.toDataURL('image/png')); } catch (e) { no(); } };
      fr.readAsDataURL(f);
    });
    async function addFiles(l) {
      const v = V; v.err = '';
      for (const f of l) {
        if (v.files.length >= FILES_MAX) { v.err = 'At most ' + FILES_MAX + ' files with one message.'; break; }
        if (f.size > 25 * 1048576) { v.err = f.name + ' is over 25 MB.'; continue; }
        const chip = { name: f.name, up: true, pic: await tiny(f) }; v.files.push(chip); if (V === v) foot();
        const r = await api('/projects/gloopy-main/files', { method: 'PUT', raw: f }, v.local), at = v.files.indexOf(chip);
        if (at >= 0) { if (r.status === 200 && r.data && r.data.file) v.files.splice(at, 1, { id: r.data.file.id, name: r.data.file.name, ...(chip.pic ? { pic: chip.pic } : {}) }); else { v.files.splice(at, 1); v.err = say(r, f.name + ' could not be attached.'); } }
        // (The rest go on when another chat is looked at: the list of files is the same one when the group is open again. 2026-12-26.)
        if (V && V.id === v.id) { V.err = v.err; foot(); } else if (v.err && drafts.has(v.id)) drafts.get(v.id).err = v.err;
      }
      if (V === v) foot();
    }
    async function send() {
      const v = V, box = $('#mgIn'), text = box.value.trim(), files = v.files.slice(), reply = v.reply, l = wayOf(v.id);
      if (v.sending || v.gone || files.some((f) => f.up) || (!text && !files.length)) return;
      // (The same words sent again after a failure keep their id, and are a message each as they were: never taken twice.)
      const same = l.back && l.back.key === JSON.stringify([text, files.map((f) => f.id), reply && reply.at]) ? l.back.items : null; l.back = null;
      const now = Date.now(), items = same || [{ text, files, reply, mid: newMid() }];
      items.forEach((q, i) => { q.show = { type: 'user', local: true, at: now + i, text: q.text || '(see the attached file' + (q.files.length > 1 ? 's' : '') + ')', files: q.files, ...(q.reply ? { reply: q.reply } : {}) }; });
      l.items.push(...items); v.err = ''; v.files = []; v.reply = null; v.stick = true; $('.mg-at').hidden = true; box.value = ''; grow(); paint();
      if (!l.on) { l.on = true; try { await sendLine(v.id, v.local, l); } finally { l.on = false; } }
    }
    async function sendLine(id, local, l) {
      for (let q; (q = l.items[0]);) {
        const { text, files, reply, mid } = q, r = await api('/gloopy/groups/' + id + '/message', post({ text, mid, ...(files.length ? { files: files.map((f) => f.id) } : {}), ...(reply ? { reply: { who: reply.who, text: reply.text } } : {}) }), local);
        if (r.status === 200 && r.data && r.data.group) { l.items.shift(); if (V && V.id === id) { take(r.data.group); next(); } continue; }
        const why = r.status ? say(r, 'It could not be sent. Try again.') : 'Connection lost: check your internet, then send ' + (l.items.length > 1 ? 'them again. Your messages are' : 'your message again. Your message is') + ' back in the box.';
        // (The words go back before what was written meanwhile, wherever the group is now: open, open again, or closed. 2026-12-26.)
        const all = l.items.splice(0), said = all.map((x) => x.text).filter(Boolean).join('\n'), its = all.flatMap((x) => x.files), rep = (all.find((x) => x.reply) || {}).reply || null, both = (t) => [said, t].filter((x) => x && x.trim()).join('\n');
        l.back = { key: JSON.stringify([said, its.map((f) => f.id), rep && rep.at]), items: all, said };
        if (!V || V.id !== id) { const d = drafts.get(id) || {}; if (d.files) d.files.unshift(...its); return void drafts.set(id, { text: both(d.text), files: d.files || its, reply: d.reply || rep, err: why }); }
        const w = V, b = $('#mgIn');
        const had = b.value; b.value = both(had); if (!had) w.backJust = { v: b.value, at: Date.now() }; w.files.unshift(...its); w.reply = w.reply || rep; w.err = why; if (!r.status) w.cutAt = Date.now(); grow(); paint(); return next();
      }
    }
    /** The answer was lost but the message had arrived: it leaves the box again, unless something was changed there. */
    function arrived(v) {
      const l = wayOf(v.id), k = l.back, b = $('#mgIn'); if (!k || k.items.some((q) => q.files.length || q.reply)) return;
      const rest = b.value.trim() === k.said ? '' : b.value.startsWith(k.said + '\n') ? b.value.slice(k.said.length + 1) : null; if (rest === null) return;
      const left = k.items.filter((q) => !(v.g.events || []).some((e) => e.type === 'user' && e.mid === q.mid)), was = k.left; k.left = false;
      if (left.length && was) { v.err = 'This page was closed before your message was sent. It is back in the box.'; foot(); }
      if (left.length === k.items.length) return;
      const said = left.map((q) => q.text).join('\n'); l.back = left.length ? { key: JSON.stringify([said, [], null]), items: left, said } : null; b.value = [said, rest].filter(Boolean).join('\n'); if (!left.length) v.err = ''; grow(); paint();
    }
    async function stop() {
      const v = V; v.sending = true; go(); const r = await api('/gloopy/groups/' + v.id + '/stop', post(), v.local); v.sending = false; if (V !== v) return;
      if (r.status === 200 && r.data && r.data.group) take(r.data.group); else { v.err = say(r, 'It could not be stopped. Try again.'); paint(); } next();
    }
    // @ : the members, to pick from.
    const atNow = () => { const b = $('#mgIn'), m = /(^|\s)@([^\s@]*)$/.exec(b.value.slice(0, b.selectionStart)); return m ? { from: b.selectionStart - m[2].length - 1, q: m[2].toLowerCase() } : null; };
    function atList() {
      const a = atNow(), el = $('.mg-at'), l = a ? [...(V.g.members || []).map((m) => ({ name: m.name, m })), { name: 'all', all: true }].filter((x) => x.name.toLowerCase().startsWith(a.q)) : [];
      el.hidden = !l.length; if (!l.length) return;
      el.innerHTML = l.map((x, i) => '<button type="button" role="option" aria-selected="' + (i === 0) + '" data-n="' + esc(x.name) + '">' + (x.all ? stack(V.g) : fig(24, shapeOf(x.m))) + '<b>' + esc(x.all ? 'Everyone' : x.name) + '</b></button>').join('');
      el.querySelectorAll('button').forEach((b) => { b.onpointerdown = (e) => e.preventDefault(); b.onclick = () => put(b.dataset.n); });
    }
    function put(n) { const a = atNow(), b = $('#mgIn'); if (!a) return; const end = b.selectionStart; b.setRangeText('@' + n + ' ', a.from, end, 'end'); $('.mg-at').hidden = true; b.focus(); grow(); go(); }
    function key(e) {
      e.stopPropagation(); // (the Mate's own chat, under this screen, has keys of its own)
      const el = $('.mg-at'), on = !el.hidden, box = $('#mgIn'); if (e.target !== box) return;
      if (on && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); const l = [...el.children], i = l.findIndex((x) => x.getAttribute('aria-selected') === 'true'), n = l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]; l.forEach((x) => x.setAttribute('aria-selected', String(x === n))); n.scrollIntoView({ block: 'nearest' }); return; }
      if (on && (e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) { e.preventDefault(); return put(el.querySelector('[aria-selected="true"]').dataset.n); }
      if (e.key === 'Escape') { if (on) el.hidden = true; else if (V.rec) talkOff(true); else if (V.reply) { V.reply = null; foot(); } return; }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover: hover)').matches) { e.preventDefault(); send(); }
    }
    // Dictation: pressed to start, pressed again to stop; the words land in the box.
    async function talk() {
      const v = V, A = window.CoderVoice; if (v.rec) return talkOff(false); if (v.busy) return;
      const rec = A.recorder(() => {}, { onError: () => { if (v.rec === rec) { v.rec = null; mic(false); v.talk = ''; v.err = 'The recording stopped unexpectedly. Try again.'; if (V === v) foot(); } } });
      v.rec = rec; v.err = ''; mic(true);
      try { await rec.start(); } catch (e) { v.rec = null; mic(false); v.err = String(e.message || e); if (V === v) foot(); return; }
      if (v.rec !== rec) return rec.cancel();
      v.talk = 'Listening. Press the microphone again when you are done.'; foot(); v.recT = setTimeout(() => { if (v.rec === rec) talkOff(false); }, A.MAX_MS);
    }
    const mic = (on) => { const b = V && V.el.querySelector('[data-b="mic"]'); if (b) { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? 'Stop dictating' : 'Dictate'); } };
    async function talkOff(drop) {
      const v = V, A = window.CoderVoice, rec = v && v.rec; if (!rec) return; v.rec = null; clearTimeout(v.recT); mic(false); v.talk = '';
      if (drop) { rec.cancel(); return foot(); }
      v.busy = true; v.talk = 'Writing it down…'; foot();
      const got = await rec.stop(), r = got && got.heard ? await call('/transcribe?s=' + got.seconds + '&lang=' + encodeURIComponent(A.langCode ? A.settings().language : '') + '&r=' + A.recId(), { method: 'POST', raw: got.blob }) : null;
      v.busy = false; v.talk = ''; const t = r && r.status === 200 && r.data ? String(r.data.text || '').trim() : '';
      if (!t) v.err = !got || !got.heard ? 'No audio detected from microphone' : r.status === 200 ? 'No speech detected' : say(r, 'Voice connection failed');
      if (V !== v) return; if (t) { const b = $('#mgIn'); b.value = (b.value.trim() ? b.value.trimEnd() + ' ' : '') + t; grow(); b.focus(); } foot();
    }

    document.addEventListener('visibilitychange', () => { if (!document.hidden && V) look(); });
    // (The phone's own list and + panel, phone-view.js.)
    window.gfMateGroups = { list: () => S.mgroups.map((g) => ({ ...g, group: true })), open: (id) => open(id), create: () => form(null, G.newMate), plus: (b) => plus(G.newMate, b) };
    return { is: isGroup, load, row, rows: (q) => S.mgroups.filter((g) => fits(g, q)), cur: () => (V ? V.id : ''), open, close, plus, form, stack, count: () => S.mgroups.length,
      /** The Mate's own chat was drawn: another one opened by some other way shows in place of the group. */
      drawn: () => { if (V && (S.opening || (S.project && S.project.id)) !== V.under) { if (!V.under && S.project) V.under = S.project.id; else close(); } if (V && !V.el.isConnected) { S.root.append(V.el); S.root.classList.add('has-mg'); } } };
  };
})();
