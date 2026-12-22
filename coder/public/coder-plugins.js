/*
 * PLUGINS AND SKILLS ON CODER'S PAGE (the owner, 2026-11-23: the reference app's plugin, skill and onboarding tools in Coder;
 * container/coder-plugins.mjs has the tools, src/coder-plugins.mjs the storage). What this file draws:
 *   - the cards in the chat: Suggested plugins (Install, Not now), Suggested skills (Add, Not now), Proposed skills (Save
 *     each, Not now), the shared guide's link, and the role picker (chips, Other, Skip; Coder waits for it);
 *   - the sidebar's Plugins panel (installed and catalog: Install, Remove) and its Skills list (the repository's, saved
 *     ones and plugins').
 * coder.js calls CoderPluginsUI.init once with what it needs, cardHTML/roleHTML while it draws a chat, and the panels from
 * the sidebar. Buttons are found by their data-cpx attribute, wherever they are.
 */
(function () {
  'use strict';
  let X = null; // { call, accountChanged(), esc, project(), draw(), running(), events(), showConnectors() }
  // (The desktop app's bridge, for this computer's switch per account plugin; none in a browser.)
  const HERE = typeof window !== 'undefined' && window.gofartherDesktop && window.gofartherDesktop.local && typeof window.gofartherDesktop.local.pluginSync === 'function' ? window.gofartherDesktop.local : null;
  const st = { installed: null, done: {}, said: {}, ask: {}, saved: null, savedAsked: false, skills: {}, roleSent: {}, roleOther: {}, guides: {}, loading: false };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = {
    plug: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/></svg>',
    skill: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/></svg>',
    link: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  };
  const redraw = () => { if (X && X.draw) X.draw(); };
  async function loadInstalled(force) {
    if (!X || st.loading || (st.installed && !force)) return;
    st.loading = true;
    const r = await X.call('/plugins');
    st.loading = false;
    st.installed = r && r.status === 200 && r.data && Array.isArray(r.data.installed) ? installedSet(r.data.installed) : new Set();
    redraw();
  }

  // (THE ACCOUNT'S SAVED SKILLS BY NAME, once: a suggested skill says Added while it is saved, however long ago it was added,
  // and Add again once it was removed. PS15, 2026-12-22.)
  async function loadSaved() {
    if (!X || st.saved || st.savedAsked) return;
    st.savedAsked = true;
    const r = await X.call('/owner-skills');
    if (r && r.status === 200 && r.data && Array.isArray(r.data.saved)) { takeSaved(r.data.saved); redraw(); }
  }
  const takeSaved = (list) => { st.saved = new Set((list || []).map((s) => String(s && s.name).toLowerCase())); };
  const isSaved = (name, else_) => (st.saved ? st.saved.has(String(name).toLowerCase()) : else_);
  // (What was answered on a chat's cards, kept with the chat: `suggestCards`, read with it; each answer is saved. PS15.)
  function take(cards) {
    for (const id of Object.keys(cards && typeof cards === 'object' ? cards : {})) {
      const c = cards[id] || {};
      if (c.closed) st.done[id] = 'closed';
      for (const n of Array.isArray(c.added) ? c.added : []) st.done[id + ':' + n] = 'ok';
      for (const k of Array.isArray(c.saved) ? c.saved : []) st.done[id + '#' + k] = 'ok';
    }
  }
  function keep(card, want) {
    const p = X && X.project && X.project();
    // (Not a private chat's: nothing of it is kept.)
    if (!p || !p.id || (X.privateChat && X.privateChat(p.id))) return;
    X.call('/suggest-cards', { method: 'POST', body: JSON.stringify({ project: p.id, card, ...want }) }).catch(() => {});
  }
  // (Both names of an installed plugin: name and name@marketplace, so a card's either name finds it.)
  const installedSet = (list) => new Set(list.flatMap((p) => [p.name, p.id].filter(Boolean)));
  // (THE SUGGESTION CARD'S WARNING, 2026-12-09: plugins run code with access to your files and shell, as the reference app's.)
  const CARD_WARN = 'Plugins can run code on your computer, with access to your files and shell. Add only plugins you trust.';
  // ── THE CARDS ─────────────────────────────────────────────────────────────
  function rowHTML(icon, name, desc, extra, btn) {
    return '<div class="cpx-row">' + '<span class="cpx-ic">' + icon + '</span><div class="cpx-name"><b>' + esc(name) + '</b><span>' + esc(desc) + '</span>' + (extra ? '<small>' + esc(extra) + '</small>' : '') + '</div>' + btn + '</div>';
  }
  function cardHTML(e) {
    const key = String(e.id || '');
    const closed = st.done[key] === 'closed';
    const said = st.said[key] ? '<div class="cpx-note" role="status">' + esc(st.said[key]) + (st.failed && st.failed[key] ? ' <button type="button" class="cpx-link" data-cpx="details" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(st.failed[key]) + '">See details</button>' : '') + '</div>' : '';
    const foot = closed ? '' : '<div class="cpx-foot"><button type="button" class="cpx-later" data-cpx="close" data-cpx-id="' + esc(key) + '">Not now</button></div>';
    if (e.type === 'plugins_suggest') {
      loadInstalled(false);
      const rows = (e.plugins || []).map((p) => {
        // (Add, then Manage, as the reference app's card: Manage opens the plugin on the Plugins page. 2026-12-09.)
        const on = p.installed || (st.installed && st.installed.has(p.name)) || st.done[key + ':' + p.name] === 'ok';
        const busy = st.done[key + ':' + p.name] === 'busy';
        const btn = on ? '<button type="button" class="cpx-btn" data-cpx="manage" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(p.name) + '">Manage</button>'
          : busy ? '<button type="button" class="cpx-btn" disabled>Adding…</button>'
          : closed ? '' : '<button type="button" class="cpx-btn" data-cpx="install" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(p.name) + '">Add</button>';
        return rowHTML(ICON.plug, p.name, p.description, p.name + ': ' + shownContents(p), btn);
      }).join('');
      return '<div class="cpx-card" data-cpx-card="' + esc(key) + '"><div class="cpx-head"><b>Suggested plugins</b><span class="cpx-sub">Adding one turns it on for your account, in every chat, and it stays on until you turn it off.</span></div>' + (e.reason ? '<p class="cpx-why">' + esc(e.reason) + '</p>' : '') + rows +
        '<p class="cpx-warn cpx-cardwarn">' + esc(CARD_WARN) + '</p>' + said + foot + '</div>';
    }
    if (e.type === 'skills_suggest') {
      loadSaved();
      const rows = (e.skills || []).map((s) => {
        const on = isSaved(s.name, s.saved || st.done[key + ':' + s.name] === 'ok');
        return rowHTML(ICON.skill, s.name, s.description, '', on ? '<span class="cpx-on">Added</span>' : closed ? '' : '<button type="button" class="cpx-btn" data-cpx="add-skill" data-cpx-id="' + esc(key) + '" data-cpx-name="' + esc(s.name) + '">Add</button>');
      }).join('');
      return '<div class="cpx-card" data-cpx-card="' + esc(key) + '"><div class="cpx-head"><b>Suggested skills</b></div>' + (e.reason ? '<p class="cpx-why">' + esc(e.reason) + '</p>' : '') + rows + said + foot + '</div>';
    }
    if (e.type === 'skills_propose') {
      loadSaved();
      const rows = (e.skills || []).map((s, k) => {
        // (By its place on the card, not its name: two of one name are two. PS14, 2026-12-22.)
        const on = st.done[key + '#' + k] === 'ok' && isSaved(s.name, true);
        const ask = !on && !closed && st.ask[key + '#' + k];
        const open = !!st.skills[key + ':' + k];
        return '<div class="cpx-prop">' + rowHTML(ICON.skill, s.name, s.description, '', on ? '<span class="cpx-on">Saved</span>' : closed || ask ? '' : '<button type="button" class="cpx-btn" data-cpx="save-skill" data-cpx-id="' + esc(key) + '" data-cpx-k="' + k + '">Save</button>') +
          '<button type="button" class="cpx-show" data-cpx="show" data-cpx-id="' + esc(key) + '" data-cpx-k="' + k + '" aria-expanded="' + open + '">' + (open ? 'Hide instructions' : 'Review instructions') + '</button>' +
          (open ? '<pre class="cpx-body">' + esc(s.body) + '</pre>' : '') +
          // (One of your skills has that name: nothing is replaced until you say so. PS2, 2026-12-22.)
          (ask ? '<div class="cpx-note cpx-replace" role="alert"><span>You already have a skill called <b>' + esc(ask.name) + '</b>' + (ask.description ? ' (' + esc(ask.description) + ')' : '') + '. Saving this one replaces it, and the old one can\u2019t be brought back.</span>' +
            '<span class="cpx-replace-row"><button type="button" class="cpx-btn" data-cpx="replace-skill" data-cpx-id="' + esc(key) + '" data-cpx-k="' + k + '">Replace it</button><button type="button" class="cpx-later" data-cpx="keep-skill" data-cpx-id="' + esc(key) + '" data-cpx-k="' + k + '">Keep mine</button></span></div>' : '') + '</div>';
      }).join('');
      return '<div class="cpx-card" data-cpx-card="' + esc(key) + '"><div class="cpx-head"><b>Proposed skills</b><span class="cpx-sub">Review them, and save the ones you want in all your chats.</span></div>' + rows + said + foot + '</div>';
    }
    // (THE GUIDE'S LINK, 2026-12-22: which project it is for, and Stop sharing, which takes it down. A guide taken down since,
    // here or on its page, is asked about once as the card is drawn, so the card never says a dead link opens.)
    if (e.type === 'guide_shared') {
      const id = guideId(e.url), gone = guideState(id) === 'gone';
      const what = String(e.name || 'ONBOARDING.md') + (e.project ? ' · ' + e.project : '');
      if (gone) return '<div class="cpx-card"><div class="cpx-head"><b>Onboarding guide no longer shared</b></div>' + rowHTML(ICON.link, what, 'Its link opens nothing now.', '', '') + '</div>';
      const stop = id ? '<button type="button" class="cpx-later" data-cpx="guide-stop" data-cpx-guide="' + esc(id) + '">Stop sharing</button>' : '';
      const hid = e.keysHidden ? '<div class="cpx-note">A key in the guide was hidden in the shared copy.</div>' : '';
      return '<div class="cpx-card"><div class="cpx-head"><b>' + (e.updated ? 'Onboarding guide updated' : 'Onboarding guide shared') + '</b></div>' + rowHTML(ICON.link, what, 'Anyone signed in to Coder can open this link.' + (e.updated ? ' It is the same link as before.' : ''), '', '<button type="button" class="cpx-btn" data-cpx="copy" data-cpx-url="' + esc(e.url) + '">Copy link</button>' + stop) +
        '<div class="cpx-url"><a href="' + esc(e.url) + '" target="_blank" rel="noopener noreferrer">' + esc(e.url) + '</a></div>' + hid + (st.said['guide:' + id] ? '<div class="cpx-note" role="status">' + esc(st.said['guide:' + id]) + '</div>' : '') + said + '</div>';
    }
    return '';
  }
  const guideId = (url) => (/[?&]share=(guide-[0-9a-f]{16})(?:&|$)/.exec(String(url || '')) || [])[1] || '';
  function guideState(id) {
    if (!id || !X || !X.call) return '';
    if (st.guides[id] === undefined) { st.guides[id] = ''; Promise.resolve(X.call('/shared/' + id)).then((r) => { if (r && r.status === 404 && st.guides[id] === '') { st.guides[id] = 'gone'; redraw(); } }, () => {}); }
    return st.guides[id];
  }
  async function guideStop(id, b) {
    if (X.sure && !(await X.sure('Stop sharing this guide?', 'Its link will open nothing, for everyone. Your ONBOARDING.md file stays as it is. Sharing it again makes a new link.', 'Stop sharing'))) return;
    b.disabled = true;
    const r = await X.call('/shared/' + encodeURIComponent(id), { method: 'DELETE' });
    if (r && (r.status === 200 || r.status === 404)) { st.guides[id] = 'gone'; delete st.said['guide:' + id]; if (X.guideStopped) X.guideStopped(); else redraw(); return; }
    b.disabled = false;
    // (On the guide's own page there is no card to say it on: the button says it.)
    if (b.closest('.cd-shared')) { b.textContent = 'Still shared. Try again'; return; }
    st.said['guide:' + id] = 'The guide is still shared: ' + ((r && r.data && r.data.error) || 'Coder\u2019s server could not be reached. Try again.');
    redraw();
  }
  /** What each role installs, said before it is picked: "Backend: the database plugin, and adds Neon and Supabase to Connectors". */
  function roleGives(options) {
    const l = (options || []).filter((o) => o && o.plugin);
    return l.length ? '<ul class="cpx-gives">' + l.map((o) => '<li><b>' + esc(o.label) + ':</b> the ' + esc(o.plugin) + ' plugin' + (Array.isArray(o.connectors) && o.connectors.length ? ', and adds ' + esc(o.connectors.join(' and ')) + ' to Connectors' : '') + '</li>').join('') + '</ul>' : '';
  }
  /** THE ROLE PICKER (the reference app's ShowOnboardingRolePicker): chips, a box for another role, Skip. Coder waits for it. */
  function roleHTML(e, live, ans) {
    const q = (e.questions && e.questions[0]) || { question: 'What kind of work do you do?', options: [] };
    const pid = String(e.pid || '');
    const sent = st.roleSent[pid];
    let done = '';
    if (ans) {
      const p = Array.isArray(ans.picks) && ans.picks[0];
      const label = p && Array.isArray(p.options) && p.options.length ? (q.options[p.options[0]] || {}).label : p && p.other ? p.other : '';
      done = '<div class="cpx-note">' + (ans.choice === 'answers' && label ? 'You picked: <b>' + esc(label) + '</b>' : 'Closed without a pick.') + '</div>';
    }
    const on = live && !sent;
    return '<div class="cpx-card cpx-roles" data-cpx-card="' + esc(pid) + '"><div class="cpx-head"><b>' + esc(q.question) + '</b><span class="cpx-sub">Pick one and Coder installs a plugin for it.</span></div>' +
      '<div class="cpx-chips" role="group" aria-label="Roles">' + (q.options || []).map((o, k) => '<button type="button" class="cpx-chip" data-cpx="role" data-cpx-pid="' + esc(pid) + '" data-cpx-k="' + k + '"' + (on ? '' : ' disabled') + ' data-tip="' + esc(o.description || '') + '">' + esc(o.label) + '</button>').join('') + '</div>' + (on ? roleGives(q.options) : '') +
      (on ? '<div class="cpx-other"><input type="text" class="cpx-in" data-cpx-other="' + esc(pid) + '" placeholder="Or type your role" aria-label="Your role" value="' + esc(st.roleOther[pid] || '') + '"><button type="button" class="cpx-btn" data-cpx="role-other" data-cpx-pid="' + esc(pid) + '">Pick</button><button type="button" class="cpx-later" data-cpx="role-skip" data-cpx-pid="' + esc(pid) + '">Skip</button></div>' : '') +
      (st.said[pid] ? '<div class="cpx-note" role="status">' + esc(st.said[pid]) + '</div>' : '') + done + '</div>' + (on ? '<div class="cd-ask-wait">Needs your input</div>' : '');
  }
  async function roleAnswer(pid, choice, answers) {
    if (!X || st.roleSent[pid]) return;
    const p = X.project();
    if (!p) return;
    st.roleSent[pid] = choice; redraw();
    const r = await X.call('/projects/' + encodeURIComponent(p.id) + '/answer', { method: 'POST', body: JSON.stringify({ pid, choice, ...(answers ? { answers } : {}) }) });
    if (!r || r.status !== 200) { delete st.roleSent[pid]; st.said[pid] = (r && r.data && r.data.error) || 'Your answer could not be sent. Try again.'; }
    redraw();
  }
  /** "Couldn't install: <plugin> (<reason>)", as the reference app's failed-install line. */
  function failText(name, r) { const why = String((r && r.data && r.data.error) || (r ? 'the server said ' + r.status : 'Coder\u2019s server could not be reached')).replace(/[.\s]+$/, ''); return 'Couldn\u2019t install: ' + name + ' (' + why + ')'; }
  function findEvent(id, type) { return (X && X.events ? X.events() : []).find((x) => x && String(x.id) === id && (!type || x.type === type)); }

  async function onClick(b) {
    const act = b.dataset.cpx, id = b.dataset.cpxId || '';
    if (act === 'close') { st.done[id] = 'closed'; keep(id, { closed: true }); return redraw(); }
    if (act === 'keep-skill') { delete st.ask[id + '#' + b.dataset.cpxK]; st.said[id] = 'Your own skill is kept as it was.'; return redraw(); }
    if (act === 'show') { const k = id + ':' + b.dataset.cpxK; st.skills[k] = !st.skills[k]; return redraw(); }
    if (act === 'copy') { try { await navigator.clipboard.writeText(b.dataset.cpxUrl); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Copy failed'; } return; }
    if (act === 'guide-stop') return guideStop(b.dataset.cpxGuide, b);
    if (act === 'manage') return pluginsPanel({ tab: 'installed', q: b.dataset.cpxName.split('@')[0] });
    if (act === 'details') return pluginsPanel(b.dataset.cpxName.includes('@') ? { confirm: b.dataset.cpxName } : { tab: 'catalog', q: b.dataset.cpxName });
    if (act === 'install') {
      const name = b.dataset.cpxName;
      // (A marketplace plugin: its details with the trust warning first, then Install sends the owner's yes. 2026-12-09.)
      if (name.includes('@')) return pluginsPanel({ confirm: name, onDone: (ok) => { if (ok) { st.done[id + ':' + name] = 'ok'; st.said[id] = name + ' is added for your account, in every chat.'; if (st.failed) delete st.failed[id]; } redraw(); } });
      st.done[id + ':' + name] = 'busy'; redraw();
      const r = await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name }) });
      if (r && r.status === 200) { st.done[id + ':' + name] = 'ok'; if (st.installed) st.installed.add(name); if (st.failed) delete st.failed[id]; st.said[id] = (r.data && r.data.note) || name + ' is added for your account, in every chat' + (r.data && r.data.added && r.data.added.length ? '. Sign in to ' + r.data.added.join(' and ') + ' in Connectors.' : '.'); }
      else { delete st.done[id + ':' + name]; st.said[id] = failText(name, r); st.failed = st.failed || {}; st.failed[id] = name; }
      return redraw();
    }
    if (act === 'add-skill') {
      const name = b.dataset.cpxName; b.disabled = true;
      const r = await X.call('/owner-skills', { method: 'POST', body: JSON.stringify({ name }) });
      if (r && r.status === 200) { st.done[id + ':' + name] = 'ok'; if (st.saved) st.saved.add(name.toLowerCase()); keep(id, { added: [name] }); st.said[id] = name + ' is added: Coder can use it from your next message.'; }
      else st.said[id] = (r && r.data && r.data.error) || name + ' could not be added.';
      return redraw();
    }
    if (act === 'save-skill' || act === 'replace-skill') {
      const e = findEvent(id, 'skills_propose'), s = e && e.skills && e.skills[Number(b.dataset.cpxK)];
      if (!s) return;
      b.disabled = true;
      const r = await X.call('/owner-skills', { method: 'POST', body: JSON.stringify({ name: s.name, description: s.description, body: s.body, ...(act === 'replace-skill' ? { replace: true } : {}) }) });
      const at = id + '#' + b.dataset.cpxK;
      if (r && r.status === 200) { delete st.ask[at]; st.done[at] = 'ok'; if (st.saved) st.saved.add(s.name.toLowerCase()); keep(id, { saved: [Number(b.dataset.cpxK)] }); st.said[id] = s.name + ' is saved' + (r.data && r.data.replaced ? ', in place of the one you had' : '') + ': Coder can use it from your next message.'; }
      else if (r && r.status === 409 && r.data && r.data.exists) { st.ask[at] = r.data.was || { name: s.name }; delete st.said[id]; }
      else st.said[id] = (r && r.data && r.data.error) || s.name + ' could not be saved.';
      return redraw();
    }
    const pid = b.dataset.cpxPid || '';
    if (act === 'role') return roleAnswer(pid, 'answers', [{ options: [Number(b.dataset.cpxK)], other: '' }]);
    if (act === 'role-other') { const t = String(st.roleOther[pid] || '').trim(); if (!t) return; return roleAnswer(pid, 'answers', [{ options: [], other: t.slice(0, 100) }]); }
    if (act === 'role-skip') return roleAnswer(pid, 'skip', null);
  }
  document.addEventListener('click', (ev) => { const b = ev.target && ev.target.closest && ev.target.closest('[data-cpx]'); if (b && !b.disabled) { ev.preventDefault(); onClick(b); } });
  document.addEventListener('input', (ev) => { const t = ev.target; if (t && t.dataset && t.dataset.cpxOther) st.roleOther[t.dataset.cpxOther] = t.value; });
  document.addEventListener('keydown', (ev) => { const t = ev.target; if (ev.key === 'Enter' && t && t.dataset && t.dataset.cpxOther) { ev.preventDefault(); const b = t.parentNode.querySelector('[data-cpx="role-other"]'); if (b) onClick(b); } });

  // ── THE PANELS ────────────────────────────────────────────────────────────
  function modal(label, cls) {
    const wrap = document.createElement('div'); wrap.className = 'cd-sure cpx-modal';
    const box = document.createElement('div'); box.className = 'cd-sure-box cpx-panel ' + (cls || ''); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', label);
    wrap.append(box);
    if (window.CoderPage) window.CoderPage.mount(wrap, String(label).toLowerCase(), () => close()); else document.body.append(wrap);
    const close = () => { document.removeEventListener('keydown', key); wrap.remove(); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    wrap.onclick = (e) => { if (e.target === wrap) close(); };
    return { box, close };
  }
  /** THE PLUGINS PANEL (the sidebar's Plugins ▸ Plugins): installed ones with Remove, the catalog with Install, a search. */
  // WHAT A PLUGIN CONTAINS, ON THE PAGE (owner, 2026-11-28): only skills (slash commands count as skills) and connectors,
  // "2 skills · 1 connector"; its helpers and hooks are not shown.
  function shownContents(p) {
    // (A chat's card carries the contents in words, "1 skill, 1 command, Neon and Supabase connectors", or "from the … marketplace":
    // they are read from those words. Before, every card said "no skills or connectors". PS1, 2026-12-22.)
    if (typeof p.contents === 'string' && !p.skills && !p.commands && !p.connectors) {
      const w = p.contents, num = (re) => Number((re.exec(w) || [])[1]) || 0, cn = /(?:^|, )([^,]+) connectors?$/.exec(w);
      if (/^from the .* marketplace$/.test(w)) return w;
      return shownContents({ skills: Array(num(/(\d+) skills?\b/) + num(/(\d+) commands?\b/)), connectors: cn ? cn[1].split(' and ') : [] });
    }
    const n = (p.skills || []).length + (p.commands || []).length, c = (p.connectors || []).length, l = (p.lspServers || []).length;
    // (Its language servers count too: an LSP-only plugin read "no skills or connectors". 2026-12-09.)
    return [n ? n + ' skill' + (n === 1 ? '' : 's') : '', c ? c + ' connector' + (c === 1 ? '' : 's') : '', l ? l + ' LSP server' + (l === 1 ? '' : 's') : ''].filter(Boolean).join(' · ') || 'no skills or connectors';
  }
  // ── THE PLUGINS PAGE's PIECES (2026-12-09, "match the reference app") ───────
  /** A plugin's shown name: its displayName, else its name. */
  const shownName = (p) => String((p && p.displayName) || (p && p.name) || '');
  /** What came with an install, or could not: the plugins it needs, and connectors there was no room for. */
  const cameWith = (d) => (d && d.dependencies && d.dependencies.length ? ' It needs ' + d.dependencies.join(', ') + ', installed with it.' : '') + (d && d.connectorsLeft && d.connectorsLeft.length ? ' No room for its ' + (d.connectorsLeft.length > 1 ? 'connectors ' : 'connector ') + d.connectorsLeft.join(', ') + ': you have the most connectors there can be. Remove one, then update the plugin.' : '');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
  /**
   * WILL INSTALL (the reference app's install view): the components the plugin is known to hold (a built-in or installed one),
   * else what its marketplace entry declares, else that they are found when it installs (a plugin inside the marketplace) or
   * that no summary is available (one from elsewhere).
   */
  function willInstall(p) {
    const part = (one, many, names) => names && names.length ? plural(names.length, one, many) + ': ' + names.join(', ') : '';
    if (p && p.contents !== undefined && !p.declared) {
      const out = [part('command', 'commands', p.commands), part('agent', 'agents', p.agents), part('skill', 'skills', p.skills), part('hook', 'hooks', p.hooks), part('MCP server', 'MCP servers', p.connectors), part('LSP server', 'LSP servers', p.lspServers)].filter(Boolean);
      if (out.length) return out;
    }
    const d = p && p.declared;
    if (d) {
      const out = [part('command', 'commands', d.commands), part('agent', 'agents', d.agents), part('skill', 'skills', d.skills), part('hook', 'hooks', d.hooks), part('MCP server', 'MCP servers', d.mcpServers), part('LSP server', 'LSP servers', d.lspServers)].filter(Boolean);
      if (out.length) return out;
    }
    return [p && p.inMarket ? 'Components will be discovered at installation' : 'Component summary not available for remote plugin'];
  }
  /** Its links: Open homepage, and View on GitHub (its repository, or the GitHub repository it comes from). */
  function linksHTML(p) {
    const gh = p.repository && /^https:\/\/github\.com\//.test(p.repository) ? p.repository : p.repo ? 'https://github.com/' + p.repo : '';
    const a = (href, label, k) => '<a class="cpx-btn cpx-linkbtn" data-pp-link="' + k + '" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    return (p.homepage ? a(p.homepage, 'Open homepage', 'home') : '') + (gh ? a(gh, 'View on GitHub', 'github') : p.repository ? a(p.repository, 'Open repository', 'repo') : '');
  }
  const dayOf = (t) => { const d = new Date(typeof t === 'number' ? t : Date.parse(t)); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); };
  const tokensLine = (n) => (typeof n === 'number' && n > 0 ? 'About ' + n.toLocaleString('en-US') + ' tokens of context in every chat' : '');
  const RECENT = 30 * 24 * 60 * 60 * 1000;
  /**
   * WHAT IS WRONG, PLUGIN BY PLUGIN (the reference app's Errors tab): each problem with a line on what to do about it.
   * → [{ id, what, help }].
   */
  function problemsOf(installed, markets) {
    const out = [];
    for (const p of installed || []) {
      const id = p.id || p.name;
      if (p.notLoaded) out.push({ id, what: 'Not loaded: ' + p.notLoaded + '.', help: 'Remove one of the two plugins, or turn the other one off, then send a new message.' });
      if (p.hooksLeftOut) out.push({ id, what: 'Its hooks were not run: ' + p.hooksLeftOut + ' has the same name, and its hooks run instead.', help: 'Turn ' + p.hooksLeftOut + ' off, or remove it, to run this plugin’s hooks.' });
      if (p.skipped && p.skipped.length) out.push({ id, what: 'Parts left out: ' + p.skipped.join(', ') + '.', help: 'Their paths point outside the plugin’s folder. Ask the plugin’s author to fix them, then choose Update.' });
      const need = Object.entries(p.userConfig || {}).filter(([, o]) => o && o.required && (o.sensitive ? !o.set : o.value === '' || o.value == null)).map(([k, o]) => o.title || k);
      if (need.length) out.push({ id, what: 'Needs settings: ' + need.join(', ') + '.', help: 'Open its Settings on the Installed tab and fill them in.' });
    }
    for (const mk of markets || []) if (mk.refreshError) out.push({ id: mk.name, what: 'The marketplace could not be refreshed: ' + mk.refreshError, help: 'Its last saved list is shown' + (mk.lastUpdated ? ' (from ' + dayOf(mk.lastUpdated) + ')' : '') + '. Check its address, then choose Update on the Marketplaces tab.' });
    // (What its list holds that could not be read, 2026-12-22: before, those plugins were missing without a word.)
    for (const mk of markets || []) if (mk.leftOut && mk.leftOut.count) out.push({ id: mk.name, what: plural(mk.leftOut.count, 'entry', 'entries') + ' of its list left out: ' + mk.leftOut.first.join('; ') + (mk.leftOut.count > mk.leftOut.first.length ? '; and ' + (mk.leftOut.count - mk.leftOut.first.length) + ' more' : '') + '.', help: 'Ask the marketplace’s owner to fix its list, then choose Update on the Marketplaces tab.' });
    return out;
  }
  // CODER'S OWN MARKETPLACE (owner, 2026-12-09): served by this copy's Worker; anyone who added another one keeps it.
  const OFFICIAL_SOURCE = (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? location.origin : 'https://gofarther.dev') + '/plugins/marketplace.json';
  async function pluginsPanel(opts) {
    const o = opts && typeof opts === 'object' && !(typeof Event !== 'undefined' && opts instanceof Event) ? opts : {};
    // (o.into, 2026-12-12: drawn in the Plugins page's Plugins tab, o.close closing that page, o.count(n) its number.)
    const hubbed = !!o.into;
    const { box, close } = hubbed ? { box: o.into, close: o.close || (() => {}) } : modal('Plugins');
    // (`o.suggested`: plugin ids the open folder's settings suggest, pinned on top of Discover.)
    const v = { tab: o.tab || 'installed', q: o.q || '', note: o.note || '', installed: [], catalog: [], markets: [], src: '', err: '', busy: '', trust: '', confirm: null, ask: null, cfg: '', showOff: false, suggested: (Array.isArray(o.suggested) ? o.suggested : []).map(String) };
    const load = async () => {
      // (THIS COMPUTER'S SWITCH PER PLUGIN, 2026-12-09, in the desktop app: whether chats here load it as name@synced.)
      if (HERE) { try { v.sync = await HERE.pluginSync(); } catch (e) { v.sync = null; } }
      const r = await X.call('/plugins');
      v.loaded = true;
      if (r && r.status === 200 && r.data) { v.installed = r.data.installed || []; v.catalog = r.data.catalog || []; v.markets = r.data.marketplaces || []; v.trust = r.data.trustWarning || ''; v.err = ''; st.installed = installedSet(v.installed); }
      else v.err = (r && r.data && r.data.error) || 'Plugins could not be loaded.';
    };
    const match = (p) => !v.q || (p.name + ' ' + (p.displayName || '') + ' ' + p.description + ' ' + (p.skills ? shownContents(p) : '') + ' ' + (p.category || '')).toLowerCase().includes(v.q.toLowerCase());
    // (Installed, 2026-11-28, as the reference app's Installed tab: each plugin's id and version, its on/off switch, Update for a
    // marketplace plugin, and its userConfig options under Settings. A sensitive option shows only whether it is set.)
    const cfgForm = (p) => '<form class="cpx-cfg" data-pp-cfg="' + esc(p.id) + '">' + Object.entries(p.userConfig).map(([k, o]) => '<label class="cpx-cfgrow"><span>' + esc(o.title || k) + (o.required ? ' *' : '') + (o.description ? '<small>' + esc(o.description) + '</small>' : '') + '</span>' +
      (o.type === 'boolean' ? '<input type="checkbox" class="cd-switch" role="switch" name="' + esc(k) + '"' + (o.value === true ? ' checked' : '') + '>'
        : o.options && o.options.length ? '<select class="cpx-in" name="' + esc(k) + '"><option value=""></option>' + o.options.map((x) => '<option' + (x === o.value ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>'
          : '<input class="cpx-in" name="' + esc(k) + '" type="' + (o.sensitive ? 'password' : o.type === 'number' ? 'number' : 'text') + '" autocomplete="off" value="' + (o.sensitive ? '' : esc(Array.isArray(o.value) ? o.value.join(',') : o.value == null ? '' : String(o.value))) + '" placeholder="' + (o.sensitive ? (o.set ? 'Set (type to replace)' : 'Not set') : '') + '">') + '</label>').join('') +
      '<div class="cpx-cfgfoot"><button type="submit" class="cpx-btn">Save</button></div></form>';
    // AN INSTALLED PLUGIN'S ROW: its shown name, id, what it holds, version, last update, context cost, links, and its buttons.
    const row = (p) => {
      const id = p.id || p.name;
      return '<li class="cpx-prow' + (p.enabled === false ? ' cpx-off' : '') + '" data-pp-row="' + esc(id) + '"><span class="cpx-ic">' + ICON.plug + '</span><div class="cpx-name"><b>' + esc(shownName(p)) + '</b>' + (p.category ? '<i class="cpx-cat">' + esc(p.category) + '</i>' : '') + '<span>' + esc(p.description) + '</span><small>' + esc(id + ': ' + shownContents(p)) + '</small>' +
      (p.skills.length || p.commands.length ? '<small>Skills: ' + esc([...p.skills, ...p.commands].map((s) => (p.ns || p.name) + ':' + s).join(', ')) + '</small>' : '') +
      (p.version || p.updatedAt || p.at ? '<small>' + esc([p.version ? 'Version ' + p.version : '', p.updatedAt || p.at ? 'Last updated ' + dayOf(p.updatedAt || p.at) : ''].filter(Boolean).join(' · ')) + '</small>' : '') +
      (tokensLine(p.tokens) ? '<small class="cpx-tok">' + esc(tokensLine(p.tokens)) + '</small>' : '') +
      (p.notLoaded ? '<small class="cpx-err">Not loaded: ' + esc(p.notLoaded) + '</small>' : '') +
      (p.hooksLeftOut ? '<small class="cpx-err">Hooks not run: ' + esc(p.hooksLeftOut) + ' has the same name</small>' : '') +
      (p.localServers ? '<small>Connectors that run on your computer: ' + esc(p.localServers.join(', ')) + '</small>' : '') +
      (linksHTML(p) ? '<span class="cpx-links">' + linksHTML(p) + '</span>' : '') +
      (p.userConfig ? '<button type="button" class="cpx-link" data-pp="cfg" data-pp-name="' + esc(p.id) + '">' + (v.cfg === p.id ? 'Hide settings' : 'Settings') + '</button>' + (v.cfg === p.id ? cfgForm(p) : '') : '') + '</div>' +
      (v.busy === id ? '<span class="cpx-on">…</span>' : '<span class="cpx-acts"><button type="button" class="cpx-star' + (p.favorite ? ' on' : '') + '" data-pp="fav" data-pp-name="' + esc(id) + '" aria-pressed="' + !!p.favorite + '" aria-label="' + esc((p.favorite ? 'Unpin ' : 'Pin ') + id) + '" data-tip="' + (p.favorite ? 'Favourite: pinned on top' : 'Pin on top') + '">' + (p.favorite ? '★' : '☆') + '</button>' + (HERE && v.sync && p.enabled !== false ? '<label class="cpx-here" data-tip="Load ' + esc(p.name) + '@synced in chats on this computer (saved in ~/.coder/settings.json)"><input type="checkbox" class="cd-switch" role="switch" data-pp-here="' + esc(p.name) + '"' + (v.sync.all !== false && !(v.sync.off || []).includes(String(p.name).toLowerCase()) ? ' checked' : '') + (v.sync.all === false ? ' disabled' : '') + '> This computer</label>' : '') + (p.marketplace ? '<button type="button" class="cpx-btn" data-pp="update" data-pp-name="' + esc(p.id) + '">Update</button>' : '') + '<label class="cx-switch" data-tip="' + (p.enabled === false ? 'Off: turn on' : 'On: turn off') + '"><input type="checkbox" role="switch" data-pp-on="' + esc(id) + '" aria-label="' + esc(id + ' on') + '"' + (p.enabled === false ? '' : ' checked') + '><span></span></label><button type="button" class="cpx-btn cpx-rm" data-pp="remove" data-pp-name="' + esc(id) + '">Remove</button></span>') + '</li>';
    };
    /** INSTALLED, GROUPED (the reference app's): favourites on top, then the rest, then "Not used recently", then the plugins switched off, folded. */
    const installedHTML = () => {
      const all = v.installed.filter(match);
      if (!v.loaded) return '<p class="gf-none cpx-empty">Loading…</p>';
      if (v.err && !v.installed.length) return ''; // (The line above says what went wrong: not "none installed".)
      if (!all.length) return '<p class="gf-none cpx-empty">' + (v.installed.length ? 'No installed plugin matches.' : 'No plugins installed yet. Find some in Discover.') + '</p>';
      const now = Date.now(), on = all.filter((p) => p.enabled !== false), off = all.filter((p) => p.enabled === false);
      const stale = (p) => !p.favorite && p.lastUsed && now - p.lastUsed > RECENT;
      const fav = on.filter((p) => p.favorite), rest = on.filter((p) => !p.favorite && !stale(p)), old = on.filter(stale);
      const group = (label, list, k) => list.length ? '<div class="cpx-grp" data-pp-grp="' + k + '">' + esc(label) + ' <i>' + list.length + '</i></div><ul class="cpx-list">' + list.map(row).join('') + '</ul>' : '';
      return (fav.length ? group('Favourites', fav, 'fav') : '') + (rest.length ? (fav.length || old.length ? group('Installed', rest, 'on') : '<ul class="cpx-list">' + rest.map(row).join('') + '</ul>') : '') + group('Not used recently', old, 'old') +
        (off.length ? '<button type="button" class="cpx-grp cpx-fold" data-pp="fold" aria-expanded="' + v.showOff + '">' + (v.showOff ? '▾' : '▸') + ' Disabled <i>' + off.length + '</i></button>' + (v.showOff ? '<ul class="cpx-list" data-pp-grp="off">' + off.map(row).join('') + '</ul>' : '') : '');
    };
    /** DISCOVER: Coder's plugins and every added marketplace's, the folder's suggestions pinned on top, installed ones marked. */
    const discoverItems = () => {
      const items = [];
      for (const p of v.catalog) items.push({ key: p.name, p, mk: null });
      for (const mk of v.markets) for (const p of mk.plugins) items.push({ key: p.name + '@' + mk.name, p, mk });
      const sug = (it) => v.suggested.includes(it.key) || v.suggested.includes(it.p.name);
      return [...items.filter(sug).map((it) => ({ ...it, suggested: true })), ...items.filter((it) => !sug(it))].filter((it) => match(it.p));
    };
    const discoverRow = (it) => {
      const p = it.p, key = it.key;
      return '<li class="cpx-prow" data-pp-row="' + esc(key) + '"><span class="cpx-ic">' + ICON.plug + '</span><div class="cpx-name"><b>' + esc(shownName(p)) + '</b>' + (it.suggested ? '<i class="cpx-cat cpx-sug">Suggested for this directory</i>' : '') + (p.category ? '<i class="cpx-cat">' + esc(p.category) + '</i>' : '') + '<span>' + esc(p.description) + '</span>' +
        '<small>' + esc(key + (it.mk ? ' · from ' + it.mk.name : ' · built in') + (p.version ? ' · version ' + p.version : '') + (p.lastUpdated ? ' · last updated ' + dayOf(p.lastUpdated) : '')) + '</small>' +
        '<small class="cpx-will">Will install: ' + esc(willInstall(p).join(' · ')) + '</small>' +
        (tokensLine(p.tokens) ? '<small class="cpx-tok">' + esc(tokensLine(p.tokens)) + '</small>' : '') +
        (linksHTML(p) ? '<span class="cpx-links">' + linksHTML(p) + '</span>' : '') + '</div>' +
        (v.busy === key ? '<span class="cpx-on">…</span>' : p.installed ? '<span class="cpx-on">Installed</span>' : it.mk ? '<button type="button" class="cpx-btn" data-pp="mk-install" data-pp-name="' + esc(p.name) + '" data-pp-mk="' + esc(it.mk.name) + '">Install</button>' : '<button type="button" class="cpx-btn" data-pp="install" data-pp-name="' + esc(p.name) + '">Install</button>') + '</li>';
    };
    const staleHTML = (mk) => mk.refreshError ? '<div class="cpx-warn cpx-stale" role="status">Couldn’t refresh ' + esc(mk.name) + ': ' + esc(mk.refreshError) + ' Showing its last saved list' + (mk.lastUpdated ? ', from ' + esc(dayOf(mk.lastUpdated)) : '') + '.</div>' : '';
    const discoverHTML = () => {
      if (!v.loaded) return '<p class="gf-none cpx-empty">Loading…</p>';
      if (v.err && !v.catalog.length) return '';
      const list = discoverItems();
      const warn = v.markets.filter((mk) => mk.refreshError).map(staleHTML).join('');
      if (!v.catalog.length && !v.markets.some((mk) => mk.plugins.length) && !v.q) return warn + '<div class="cpx-empty-box"><p class="gf-none cpx-empty">No plugins yet.</p><button type="button" class="cpx-btn cpx-go" data-pp="add-official">Add the Go Farther marketplace</button></div>';
      return warn + (list.length ? '<ul class="cpx-list">' + list.map(discoverRow).join('') + '</ul>' : '<p class="gf-none cpx-empty">No plugin matches.</p>');
    };
    const errorsHTML = () => {
      const list = problemsOf(v.installed, v.markets);
      return list.length ? '<ul class="cpx-list cpx-errs">' + list.map((e) => '<li class="cpx-prow"><div class="cpx-name"><b>' + esc(e.id) + '</b><span class="cpx-err">' + esc(e.what) + '</span><small>' + esc(e.help) + '</small></div></li>').join('') + '</ul>' : '<p class="gf-none cpx-empty">No problems: every plugin loaded.</p>';
    };
    // (THE TRUST WARNING, the reference app's word for word, with the plugin's details, before a marketplace install: plugins/security.md.)
    const confirmHTML = (c) => '<div class="cpx-trust"><div class="cpx-trust-h"><b>' + esc(shownName(c.p)) + '</b><span>' + esc(c.name) + '@' + esc(c.mk.name) + '</span>' + (c.p.version ? '<span>Version ' + esc(c.p.version) + '</span>' : '') + '</div>' +
      (c.p.description ? '<p>' + esc(c.p.description) + '</p>' : '') +
      '<dl><dt>Marketplace</dt><dd>' + esc(c.mk.name) + (c.mk.tier && c.mk.tier !== 'third-party' ? ' (' + esc(c.mk.tier) + ')' : ' (third-party)') + '</dd><dt>Source</dt><dd>' + esc(c.mk.source && c.mk.source.repo ? 'github.com/' + c.mk.source.repo + (c.mk.source.ref ? '#' + c.mk.source.ref : '') : c.mk.source && c.mk.source.url || '') + '</dd>' + (c.p.homepage ? '<dt>Homepage</dt><dd>' + esc(c.p.homepage) + '</dd>' : '') + '<dt>Will install</dt><dd class="cpx-will">' + willInstall(c.p).map(esc).join('<br>') + '</dd></dl>' +
      (linksHTML(c.p) ? '<div class="cpx-links">' + linksHTML(c.p) + '</div>' : '') +
      '<p class="cpx-warn">' + esc(v.trust) + '</p><div class="cpx-trust-row"><button type="button" class="cpx-btn" data-pp="trust-no">Cancel</button><button type="button" class="cpx-btn cpx-go" data-pp="trust-yes">Install</button></div></div>';
    /** THE QUESTIONS ASKED FIRST: adding a marketplace, removing one, and uninstalling a plugin that keeps data. */
    const askHTML = (a) => {
      const wrap = (title, body, btns) => '<div class="cpx-trust cpx-ask" data-pp-ask="' + a.kind + '"><div class="cpx-trust-h"><b>' + title + '</b></div>' + body + '<div class="cpx-trust-row">' + btns + '</div></div>';
      const cancel = '<button type="button" class="cpx-btn" data-pp="ask-no">Cancel</button>';
      if (a.kind === 'mk-add') return wrap('Add marketplace?', '<dl><dt>Source</dt><dd>' + esc(a.src) + '</dd></dl><p class="cpx-warn">Plugins can run code on your computer, with access to your files and shell. Only add marketplaces you trust: every plugin you install from it can do this.</p>', cancel + '<button type="button" class="cpx-btn cpx-go" data-pp="ask-yes">Trust marketplace and continue</button>');
      if (a.kind === 'mk-remove') return wrap('Remove the marketplace ' + esc(a.name) + '?', a.plugins.length ? '<p>This uninstalls ' + plural(a.plugins.length, 'plugin') + ' installed from it:</p><ul class="cpx-asklist">' + a.plugins.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul><p class="cpx-warn">Their data, options and secrets are deleted too.</p>' : '<p>No plugin is installed from it.</p>', cancel + '<button type="button" class="cpx-btn cpx-rm" data-pp="ask-yes">Remove marketplace</button>');
      if (a.kind === 'uninstall') return wrap('Uninstall ' + esc(a.id) + '?', '<p>Also delete its data folder? It holds what the plugin saved, and stays for a reinstall if you keep it.</p>', cancel + '<button type="button" class="cpx-btn" data-pp="ask-keep">Keep data</button><button type="button" class="cpx-btn cpx-rm" data-pp="ask-yes">Delete data</button>');
      return '';
    };
    // MARKETPLACES (the reference app's, 2026-11-23): added by Git URL (owner/repo or a GitHub address, #ref for a branch) or a
    // marketplace.json URL; each lists its plugins with Install. Downloads keep the reference app's limits (src/coder-marketplace.mjs).
    const marketsHTML = () => '<form class="cpx-mkadd" data-pp-mkform><input class="cpx-in" name="src" placeholder="Git URL: owner/repo, https://github.com/owner/repo or a marketplace.json URL" aria-label="Marketplace Git URL" value="' + esc(v.src) + '"><button type="submit" class="cpx-btn"' + (v.busy === ':add' ? ' disabled' : '') + '>' + (v.busy === ':add' ? 'Adding…' : 'Add marketplace') + '</button></form>' +
      (v.markets.length ? v.markets.map((mk) => '<div class="cpx-mk" data-pp-mkbox="' + esc(mk.name) + '"><div class="cpx-mk-h"><b>' + esc(mk.name) + '</b><span>' + esc(mk.source && mk.source.repo ? mk.source.repo + (mk.source.ref ? '#' + mk.source.ref : '') : mk.source && mk.source.url || '') + (mk.owner ? ' · ' + esc(mk.owner) : '') + (mk.lastUpdated ? ' · updated ' + esc(dayOf(mk.lastUpdated)) : '') + '</span><label class="cpx-auto" data-tip="Auto-update: refresh this marketplace and update its plugins in the background"><input type="checkbox" class="cd-switch" role="switch" data-pp-auto="' + esc(mk.name) + '"' + (mk.autoUpdate ? ' checked' : '') + '> Auto-update</label><button type="button" class="cpx-btn" data-pp="mk-refresh" data-pp-name="' + esc(mk.name) + '">' + (v.busy === mk.name ? 'Updating…' : 'Update') + '</button><button type="button" class="cpx-btn cpx-rm" data-pp="mk-remove" data-pp-name="' + esc(mk.name) + '">Remove</button></div>' + staleHTML(mk) + '<ul class="cpx-list">' +
        mk.plugins.filter(match).map((p) => '<li class="cpx-prow"><span class="cpx-ic">' + ICON.plug + '</span><div class="cpx-name"><b>' + esc(shownName(p)) + '</b>' + (p.category ? '<i class="cpx-cat">' + esc(p.category) + '</i>' : '') + '<span>' + esc(p.description) + '</span><small>' + esc(p.name + '@' + mk.name) + '</small></div>' + (v.busy === p.name + '@' + mk.name ? '<span class="cpx-on">…</span>' : p.installed ? '<span class="cpx-on">Installed</span>' : '<button type="button" class="cpx-btn" data-pp="mk-install" data-pp-name="' + esc(p.name) + '" data-pp-mk="' + esc(mk.name) + '">Install</button>') + '</li>').join('') + '</ul></div>').join('') : '<p class="gf-none cpx-empty">No marketplaces yet. Add one by its Git URL: Coder reads its marketplace file.</p>');
    // THE PLUGINS TAB'S ROWS (owner-approved mockup, 2026-12-12): name, description and what it holds, version, the on/off
    // switch and Manage, which opens the plugin's full row (settings, update, remove) under it.
    const hubSwitch = (p, id) => '<label class="pgx-sw" data-tip="' + (p.enabled === false ? 'Off' : 'On') + '"><input type="checkbox" role="switch" data-pp-on="' + esc(id) + '"' + (p.enabled === false ? '' : ' checked') + ' aria-label="' + esc(shownName(p) + (p.enabled === false ? ' is off' : ' is on')) + '"><span></span></label>';
    const hubRow = (p) => {
      const id = p.id || p.name, open = v.manage === id;
      return '<div class="cx-row pgx-prow' + (p.enabled === false ? ' cpx-off' : '') + '" data-pp-row="' + esc(id) + '"><div class="cx-name"><span class="cx-badge pgx-ic">' + ICON.plug + '</span><span><span class="pgx-n">' + esc(shownName(p)) + '</span><span class="cx-about">' + esc([p.description, shownContents(p)].filter(Boolean).join(' · ')) + '</span></span></div>' +
        '<div class="cx-tcol"><span class="cx-type">' + esc(p.version || '') + '</span></div><div class="cx-scol pgx-scol">' + (v.busy === id ? '<span class="cpx-on">…</span>' : hubSwitch(p, id)) +
        '<button type="button" class="cx-btn" data-pp="manage" data-pp-name="' + esc(id) + '" aria-expanded="' + open + '">' + (open ? 'Done' : 'Manage') + '</button></div></div>' +
        (open ? '<ul class="cpx-list pgx-manage">' + row(p) + '</ul>' : '');
    };
    const hubInstalledHTML = () => {
      const all = v.installed.filter(match);
      const head = '<div class="cx-row cx-head"><div class="cx-name">Plugin</div><div class="cx-tcol">Version</div><div class="cx-scol pgx-scol">On</div></div>';
      return '<div class="cx-table pgx-table">' + head + (all.length ? all.map(hubRow).join('') : '<div class="cx-empty">' + (v.installed.length ? 'No installed plugin matches.' : v.loaded ? 'No plugins installed yet. Find some in Discover.' : 'Loading…') + '</div>') + '</div>';
    };
    const tabBtn = (k, label, n) => '<button type="button" role="tab" data-pp-tab="' + k + '" aria-selected="' + (v.tab === k) + '"' + (v.tab === k ? ' class="on"' : '') + '>' + label + (n === null ? '' : ' <i>' + n + '</i>') + '</button>';
    const addMarket = async (src) => {
      v.busy = ':add'; v.note = ''; v.tab = 'markets'; paint();
      const r = await X.call('/plugins/marketplaces', { method: 'POST', body: JSON.stringify({ source: src }) });
      v.busy = '';
      if (r && r.status === 200 && r.data && r.data.marketplace) { v.note = 'Added the marketplace ' + r.data.marketplace.name + ' (' + r.data.marketplace.plugins.length + ' plugins).'; v.src = ''; }
      else v.note = (r && r.data && r.data.error) || 'The marketplace could not be added.';
      await load(); paint();
    };
    const paint = () => {
      const nErr = problemsOf(v.installed, v.markets).length;
      if (hubbed) {
        if (!box.isConnected) return;
        if (o.count && v.loaded) o.count(v.installed.length);
        const seg = (k, label) => '<button type="button" role="tab" data-pp-tab="' + k + '" aria-selected="' + (v.tab === k) + '"' + (v.tab === k ? ' class="on"' : '') + '>' + label + '</button>';
        const qFocus = document.activeElement && document.activeElement.classList.contains('cpx-q');
        box.innerHTML = '<div class="cx-bar"><div class="cx-seg" role="tablist">' + seg('installed', 'Installed') + seg('catalog', 'Discover') + seg('markets', 'Marketplaces') + (nErr ? seg('errors', 'Errors ' + nErr) : '') + '</div>' +
          '<label class="cx-search">' + SK_ICON.search + '<input class="cpx-q" placeholder="Search" aria-label="Search plugins" value="' + esc(v.q) + '" autocomplete="off"></label>' +
          '<button type="button" class="cx-btn cx-add" data-pp="hub-add">+ Add</button></div>' +
          (v.note ? '<div class="cx-note cpx-note" role="status">' + esc(v.note) + '</div>' : '') + (v.err ? '<div class="cx-note cpx-err">' + esc(v.err) + '</div>' : '') +
          '<div class="pgx-pbody">' + (v.ask ? askHTML(v.ask) : v.confirm ? confirmHTML(v.confirm) : v.tab === 'markets' ? marketsHTML() : v.tab === 'errors' ? errorsHTML() : v.tab === 'catalog' ? discoverHTML() : hubInstalledHTML()) + '</div>';
        if (qFocus) { const n = box.querySelector('.cpx-q'); n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch (e) {} }
      } else
      box.innerHTML = '<div class="cd-sure-title">Plugins</div><div class="cd-sure-text">A plugin bundles skills and connectors, and is installed or removed as one. Installed plugins work in all your chats; their skills are named plugin:skill.</div>' +
        '<div class="cpx-bar"><div class="cpx-seg" role="tablist">' + tabBtn('installed', 'Installed', v.installed.length) + tabBtn('catalog', 'Discover', null) + tabBtn('markets', 'Marketplaces', v.markets.length) + tabBtn('errors', 'Errors', nErr) + '</div>' +
        '<input type="search" class="cpx-in cpx-q" placeholder="' + (v.tab === 'installed' ? 'Filter by name or description' : 'Search plugins') + '" aria-label="Search plugins" value="' + esc(v.q) + '"></div>' +
        (v.note ? '<div class="cpx-note" role="status">' + esc(v.note) + '</div>' : '') + (v.err ? '<div class="cpx-note cpx-err">' + esc(v.err) + '</div>' : '') +
        (v.ask ? askHTML(v.ask) : v.confirm ? confirmHTML(v.confirm) : v.tab === 'markets' ? marketsHTML() : v.tab === 'errors' ? errorsHTML() : v.tab === 'catalog' ? discoverHTML() : installedHTML());
      box.querySelectorAll('[data-pp-tab]').forEach((b) => { b.onclick = () => { v.tab = b.dataset.ppTab; v.note = ''; v.ask = null; v.confirm = null; paint(); }; });
      const q = box.querySelector('.cpx-q'); q.oninput = () => { v.q = q.value; const at = q.selectionStart; paint(); if (hubbed) return; const n = box.querySelector('.cpx-q'); n.focus(); try { n.setSelectionRange(at, at); } catch (e) {} };
      const form = box.querySelector('[data-pp-mkform]');
      // (Adding asks first, with the trust warning: the reference app's "Trust marketplace and continue".)
      // (What is typed stays when the page is drawn again: a search, or an answer that arrives, emptied it. 2026-12-22.)
      if (form) form.elements.src.oninput = () => { v.src = form.elements.src.value; };
      if (form) form.onsubmit = (ev) => { ev.preventDefault(); v.src = form.elements.src.value.trim(); if (!v.src) return; v.ask = { kind: 'mk-add', src: v.src }; v.note = ''; paint(); };
      box.querySelectorAll('[data-pp-on]').forEach((b) => { b.onchange = async () => {
        const id = b.dataset.ppOn; v.busy = ''; b.disabled = true;
        const r = await X.call('/plugins/' + encodeURIComponent(id) + '/enabled', { method: 'POST', body: JSON.stringify({ enabled: b.checked }) });
        v.note = r && r.status === 200 ? id + (b.checked ? ' is on in your chats.' + (r.data && r.data.alsoOn && r.data.alsoOn.length ? ' Also on, because it needs ' + (r.data.alsoOn.length > 1 ? 'them' : 'it') + ': ' + r.data.alsoOn.join(', ') + '.' : '') : ' is off: its skills, agents, hooks and connectors are not used until you turn it on.') : (r && r.data && r.data.error) || 'That did not work. Try again.';
        await load(); paint(); redraw();
      }; });
      box.querySelectorAll('[data-pp-here]').forEach((b) => { b.onchange = async () => {
        const n = b.dataset.ppHere; b.disabled = true;
        try { v.sync = await HERE.setPluginSync({ name: n, on: b.checked }); v.note = n + '@synced is ' + (b.checked ? 'on' : 'off') + ' in chats on this computer.'; if (X.accountChanged) X.accountChanged(); }
        catch (e) { v.note = String((e && e.message) || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '') || 'That did not work. Try again.'; }
        paint();
      }; });
      box.querySelectorAll('[data-pp-auto]').forEach((b) => { b.onchange = async () => {
        const r = await X.call('/plugins/marketplaces/' + encodeURIComponent(b.dataset.ppAuto) + '/auto', { method: 'POST', body: JSON.stringify({ on: b.checked }) });
        v.note = r && r.status === 200 ? 'Auto-update is ' + (b.checked ? 'on' : 'off') + ' for ' + b.dataset.ppAuto + '.' : (r && r.data && r.data.error) || 'That did not work.';
        await load(); paint();
      }; });
      box.querySelectorAll('[data-pp-cfg]').forEach((f) => { f.onsubmit = async (ev) => {
        ev.preventDefault();
        const id = f.dataset.ppCfg, p = v.installed.find((x) => x.id === id), values = {};
        for (const [k, o] of Object.entries((p && p.userConfig) || {})) { const el = f.elements[k]; if (!el) continue; values[k] = o.type === 'boolean' ? el.checked : el.value; }
        const btn = f.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
        const r = await X.call('/plugins/' + encodeURIComponent(id) + '/config', { method: 'POST', body: JSON.stringify({ values }) });
        // (Not saved: the form keeps what was typed, a secret included, and says why. It was emptied. 2026-12-22.)
        if (!r || r.status !== 200) {
          v.note = '';
          let say = f.querySelector('.cpx-err'); if (!say) { say = document.createElement('p'); say.className = 'cpx-err'; say.setAttribute('role', 'alert'); f.append(say); }
          say.textContent = (r && r.data && r.data.error) || 'These settings could not be saved. Try again.';
          if (btn) btn.disabled = false;
          return;
        }
        v.note = r && r.status === 200 ? 'Saved the settings of ' + id + '.' + (r.data && r.data.missing && r.data.missing.length ? ' Still needed: ' + r.data.missing.join(', ') + '.' : '') : (r && r.data && r.data.error) || 'That did not work.';
        await load(); paint();
      }; });
      box.querySelectorAll('[data-pp]').forEach((b) => { b.onclick = async () => {
        const name = b.dataset.ppName, act = b.dataset.pp;
        if (act === 'done') return close();
        if (act === 'manage') { v.manage = v.manage === name ? '' : name; paint(); return; }
        if (act === 'hub-add') { v.tab = 'catalog'; v.note = ''; v.ask = null; v.confirm = null; paint(); return; }
        if (act === 'cfg') { v.cfg = v.cfg === name ? '' : name; paint(); return; }
        if (act === 'fold') { v.showOff = !v.showOff; paint(); return; }
        if (act === 'trust-no' || act === 'ask-no') { v.confirm = null; v.ask = null; paint(); return; }
        if (act === 'add-official') { v.ask = { kind: 'mk-add', src: OFFICIAL_SOURCE }; v.src = OFFICIAL_SOURCE; paint(); return; }
        if (act === 'fav') {
          const p = v.installed.find((x) => (x.id || x.name) === name);
          const r = await X.call('/plugins/' + encodeURIComponent(name) + '/favorite', { method: 'POST', body: JSON.stringify({ on: !(p && p.favorite) }) });
          v.note = r && r.status === 200 ? (r.data && r.data.favorite ? name + ' is pinned on top.' : name + ' is no longer pinned.') : (r && r.data && r.data.error) || 'That did not work. Try again.';
          await load(); paint(); return;
        }
        if (act === 'mk-install') { const mk = v.markets.find((m) => m.name === b.dataset.ppMk); const p = mk && mk.plugins.find((x) => x.name === name); if (mk && p) { v.confirm = { name, mk, p }; v.note = ''; paint(); } return; }
        if (act === 'mk-remove') { v.ask = { kind: 'mk-remove', name, plugins: v.installed.filter((p) => p.marketplace === name).map((p) => p.id || p.name) }; v.note = ''; paint(); return; }
        if (act === 'remove') {
          const p = v.installed.find((x) => (x.id || x.name) === name);
          // (A marketplace plugin has a data folder: the reference app asks whether to delete it. A built-in one has none.)
          if (p && p.marketplace) { v.ask = { kind: 'uninstall', id: name }; v.note = ''; paint(); return; }
        }
        if (act === 'ask-yes' || act === 'ask-keep') {
          const a = v.ask; v.ask = null;
          if (!a) return paint();
          if (a.kind === 'mk-add') return addMarket(a.src);
          if (a.kind === 'mk-remove') {
            v.busy = a.name; paint();
            const r = await X.call('/plugins/marketplaces/' + encodeURIComponent(a.name), { method: 'DELETE' });
            v.busy = '';
            v.note = r && r.status === 200 ? 'Removed the marketplace ' + a.name + (r.data && r.data.removed && r.data.removed.length ? ' and uninstalled ' + r.data.removed.join(', ') + ' (their data, options and secrets are deleted)' : '') + '.' : (r && r.data && r.data.error) || 'That did not work. Try again.';
            await load(); paint(); redraw(); return;
          }
          if (a.kind === 'uninstall') {
            const keep = act === 'ask-keep';
            v.busy = a.id; paint();
            const r = await X.call('/plugins/' + encodeURIComponent(a.id) + (keep ? '?data=keep' : ''), { method: 'DELETE' });
            v.busy = '';
            v.note = r && r.status === 200 ? a.id + ' is removed. ' + (keep ? 'Its data folder is kept.' : 'Its data folder is deleted.') : (r && r.data && r.data.error) || 'That did not work. Try again.';
            await load(); paint(); redraw(); return;
          }
          return paint();
        }
        if (act === 'trust-yes' || act === 'mk-refresh') {
          const c = v.confirm, mk = c ? c.mk.name : name, pn = c ? c.name : '';
          v.confirm = null; v.busy = c ? pn + '@' + mk : mk; paint();
          const r = c ? await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name: pn, marketplace: mk, accepted: true }) }) : await X.call('/plugins/marketplaces/' + encodeURIComponent(mk) + '/refresh', { method: 'POST' });
          v.busy = '';
          const d = (r && r.data) || {};
          // (Update on a marketplace updates its installed plugins too, and says which it left for you: the reference app's.)
          v.note = c ? (r && r.status === 200 ? d.note || pn + '@' + mk + ' is installed for all your chats.' + (d.added && d.added.length ? ' Sign in to ' + d.added.join(' and ') + ' in Connectors.' : '') + cameWith(d) : failText(pn + '@' + mk, r)) :
            r && r.status === 200 ? 'Updated the marketplace ' + mk + '.' + (d.updated && d.updated.length ? ' Updated ' + d.updated.join(', ') + '.' : '') + (d.same && d.same.length ? ' Already up to date: ' + d.same.join(', ') + '.' : '') + (d.left && d.left.length ? ' Left for you: ' + d.left.map((x) => x.id + ' (' + x.reason + ')').join(', ') + '.' : '') : d.error || 'That did not work. Try again.';
          if (c && typeof o.onDone === 'function') o.onDone(!!(r && r.status === 200));
          await load(); paint(); redraw();
          return;
        }
        if (act === 'update') {
          v.busy = name; paint();
          const r = await X.call('/plugins/' + encodeURIComponent(name) + '/update', { method: 'POST' });
          v.busy = '';
          v.note = r && r.status === 200 && r.data ? (r.data.note || (r.data.updated ? name + ' is updated.' : name + ' is up to date.')) + (r.data.updated ? ' It loads in your chats’ next message.' + cameWith(r.data) : '') : (r && r.data && r.data.error) || 'That did not work. Try again.';
          await load(); paint(); redraw();
          return;
        }
        v.busy = name; paint();
        const r = act === 'install' ? await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name }) }) : await X.call('/plugins/' + encodeURIComponent(name), { method: 'DELETE' });
        v.busy = '';
        if (r && r.status === 200) v.note = act === 'install' ? (r.data && r.data.note) || name + ' is installed.' + (r.data && r.data.added && r.data.added.length ? ' Sign in to ' + r.data.added.join(' and ') + ' in Connectors.' : '') : name + ' is removed.';
        else v.note = act === 'install' ? failText(name, r) : (r && r.data && r.data.error) || 'That did not work. Try again.';
        await load(); paint(); redraw();
      }; });
    };
    paint();
    await load();
    // (Opened on one marketplace plugin, from a chat's card or /plugin install name@marketplace: its details and the trust
    // warning. A plugin not listed yet: the marketplace is read again first, as the reference app does. 2026-12-09.)
    if (o.confirm) {
      const m = /^([^@]+)@(.+)$/.exec(String(o.confirm));
      const has = () => m && v.markets.some((x) => x.name === m[2].toLowerCase());
      const find = () => { const mk = m && v.markets.find((x) => x.name === m[2].toLowerCase()); const p = mk && mk.plugins.find((x) => x.name === m[1].toLowerCase()); return mk && p ? { name: p.name, mk, p } : null; };
      let c = find();
      if (!c && has()) { v.note = 'Reading the marketplace ' + m[2] + ' again…'; paint(); await X.call('/plugins/marketplaces/' + encodeURIComponent(m[2].toLowerCase()) + '/refresh', { method: 'POST' }); await load(); c = find(); }
      v.note = '';
      if (c && c.p.installed) { v.tab = 'installed'; v.q = c.name; v.note = c.name + '@' + c.mk.name + ' is already installed. To get a newer version, use Update.'; }
      else if (c) v.confirm = c;
      else { v.tab = 'markets'; v.note = 'Couldn\u2019t install: ' + o.confirm + ' (' + (has() ? 'the marketplace ' + m[2] + ' has no plugin called ' + m[1] : m ? 'no marketplace called ' + m[2] + ' has been added' : 'give it as name@marketplace') + ')'; }
    }
    paint();
  }
  /** THE SKILLS PAGE (the sidebar's Plugins ▸ Skills), redone like the Connectors page (owner, 2026-12-05: "similar to the
   * connectors"): the same title row, Yours and Discover, a search and the same rows. Yours: every skill this chat can use, each
   * with where it comes from (the folder's name, Yours, Plugin, Built in); a row opens the skill, read-only. Discover: the skills
   * that can be added (Add moves one to Yours). `chat` is { skills: [{ name, description, hint, source, file, text, cut, plugin }],
   * folder, builtin: [names] }, or null with no chat open. */
  const SK_ICON = {
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
    chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  };
  /** A skill's one line: its argument hint taken off the front, and a cut description ending in "…" at a word, never mid-word. */
  function skillLine(d, max) {
    let t = String(d || '').replace(/\s+/g, ' ').trim().replace(/^(?:<[^>]{1,80}>|\[[^\]]{1,80}\])(?:\s+(?:<[^>]{1,80}>|\[[^\]]{1,80}\]))*\s*·\s*/, '');
    const cap = max || 200;
    if (t.length >= cap - 1 && !/[.!?…]$/.test(t)) { t = t.slice(0, cap); const sp = t.lastIndexOf(' '); t = (sp > 40 ? t.slice(0, sp) : t).replace(/[\s,;:·-]+$/, '') + '…'; }
    return t;
  }
  // (Personal: the person's own skills in ~/.claude/skills on their computer. Yours: the ones saved in their Coder account with
  // Add. 2026-12-06.)
  const SK_TAG = { saved: 'Yours', personal: 'Personal', builtin: 'Built in', plugin: 'Plugin', connector: 'Connector' };
  const SK_SOURCES = ['folder', 'personal', 'saved', 'plugin', 'connector', 'builtin'];
  async function skillsPanel(chat, opts) {
    // (opts.into, 2026-12-12: drawn in the Plugins page's Skills tab; opts.close closes that page, opts.count(n) its number.)
    const hub = opts && opts.into ? opts : null;
    const page = hub ? hub.into : document.createElement('div');
    if (!hub) { page.className = 'cx sk'; page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-label', 'Skills'); }
    // (Leaving the page: the chat's / list is asked for again, as a skill may have been added or removed. 2026-12-06.)
    const close = () => { document.removeEventListener('keydown', key); if (hub) hub.close(); else page.remove(); if (chat && typeof chat.changed === 'function') chat.changed(); };
    const key = (e) => { if (hub && !page.isConnected) return document.removeEventListener('keydown', key); if (e.key === 'Escape' && !document.querySelector('.cd-sure')) { if (v.open) { v.open = ''; paint(); } else close(); } };
    if (hub) {} else if (window.CoderPage) window.CoderPage.mount(page, 'skills', () => close()); else document.body.append(page);
    const v = { saved: [], plugin: [], catalog: [], err: '', note: '', tab: 'yours', q: '', open: '', text: {}, busy: '', loaded: false, fresh: '' };
    document.addEventListener('keydown', key);
    const load = async () => {
      const r = await X.call('/owner-skills');
      if (r && r.status === 200 && r.data) { v.saved = r.data.saved || []; takeSaved(v.saved); v.plugin = r.data.plugin || []; v.catalog = r.data.catalog || []; v.failed = r.data.failed || []; v.err = ''; }
      else v.err = (r && r.data && r.data.error) || 'Your skills could not be loaded.';
      v.loaded = true;
    };
    const folder = chat && chat.folder ? String(chat.folder) : '';
    const low = (n) => String(n || '').replace(/^\//, '').toLowerCase();
    /** Every skill this chat can use, one per name: the chat's own list first, then your saved and plugin ones it hasn't named. */
    const yours = () => {
      const builtin = new Set(((chat && chat.builtin) || []).map(low));
      const savedSet = new Set(v.saved.map((s) => low(s.name)));
      const plugSet = new Set(v.plugin.map((s) => low(s.name)));
      const out = [], seen = new Map();
      v.dupes = [];
      // (Two skills of one name: the first one is used, and the page says so, as the reference app warns. 2026-12-09.)
      const put = (s, src) => { const k = low(s.name); if (!k) return; if (seen.has(k)) { const first = seen.get(k); if (first !== src && !v.dupes.some((d) => d.name === k)) v.dupes.push({ name: String(s.name).replace(/^\//, ''), used: first, other: src }); return; } seen.set(k, src); out.push({ ...s, name: String(s.name).replace(/^\//, ''), source: src }); };
      for (const s of (chat && chat.skills) || []) {
        const k = low(s.name);
        // (A source the list doesn't give is never guessed to be the folder's: a chat saved before the list named it showed a
        // personal skill as the folder's. Unknown: no tag. 2026-12-06.)
        put(s, SK_SOURCES.includes(s.source) ? s.source : savedSet.has(k) ? 'saved' : plugSet.has(k) || k.includes(':') ? 'plugin' : builtin.has(k) ? 'builtin' : '');
      }
      for (const s of v.saved) put(s, 'saved');
      for (const s of v.plugin) put({ ...s, plugin: String(s.source || '').replace(/^plugin\s*/, '') }, 'plugin');
      const rank = { folder: 0, personal: 1, saved: 2, plugin: 3, connector: 4, builtin: 5, '': 0 };
      return out.map((s, i) => [s, i]).sort((a, b) => ((rank[a[0].source] || 0) - (rank[b[0].source] || 0)) || a[1] - b[1]).map(([s]) => s);
    };
    const srcName = (src) => src === 'folder' ? (folder || 'this folder') : SK_TAG[src] || 'another place';
    const tagOf = (s) => s.source === 'folder' ? (folder || 'This folder') : SK_TAG[s.source] || '';
    const tagHTML = (s, attr) => tagOf(s) ? '<span class="sk-tag"' + (attr ? ' data-src="' + esc(s.source) + '"' : '') + '>' + esc(tagOf(s)) + '</span>' : '';
    const match = (s) => !v.q || (s.name + ' ' + (s.description || '')).toLowerCase().includes(v.q.toLowerCase());
    const badge = '<span class="cx-badge sk-ic">' + ICON.skill + '</span>';
    const nameCell = (s) => '<div class="cx-name">' + badge + '<span><span class="sk-n">/' + esc(s.name) + '</span><span class="cx-about sk-line">' + esc(skillLine(s.description) || 'No description.') + '</span></span></div>';
    const topRow = (title) => '<div class="cx-top"><div class="cx-h">' + title + '</div><button type="button" class="cx-x" data-sk="close" aria-label="Close">' + SK_ICON.close + '</button></div>';
    const listView = () => {
      const all = yours();
      const have = new Set(all.map((s) => low(s.name)));
      const rows = v.tab === 'yours'
        ? all.filter(match).map((s) => '<div class="cx-row cx-click sk-row" data-sk-open="' + esc(s.name) + '" tabindex="0" role="button" aria-label="/' + esc(s.name) + ', open">' + nameCell(s) + '<div class="cx-tcol">' + tagHTML(s, true) + '</div><div class="cx-scol sk-go">' + SK_ICON.chev + '</div></div>').join('')
        : v.catalog.filter((s) => !have.has(low(s.name)) && match(s)).map((s) => '<div class="cx-row sk-row" data-sk-row="' + esc(s.name) + '">' + nameCell(s) + '<div class="cx-tcol"><span class="sk-tag">Coder</span></div><div class="cx-scol"><button type="button" class="cx-btn cx-btn-dark" data-sk="add" data-sk-name="' + esc(s.name) + '"' + (v.busy ? ' disabled' : '') + '>' + (v.busy === s.name ? 'Adding…' : 'Add') + '</button></div></div>').join('');
      const none = v.tab === 'yours'
        ? (v.q && all.length ? 'No skill matches.' : 'No skills yet. Add one in Discover, or put a SKILL.md in your folder’s .coder/skills.')
        : (v.q ? 'No skill matches.' : 'Nothing more to add here. Every skill in Discover is in Yours.');
      if (hub && hub.count && v.loaded) hub.count(all.length);
      return (hub ? '' : topRow('Skills') +
        '<div class="cx-sub">Recipes Coder follows. Type / and a skill’s name to run one. Coder also loads one by itself when a task matches. Plugin skills come with the plugins you install from a chat’s Suggested plugins card, and with the plugins turned on for this computer.</div>') +
        '<div class="cx-bar"><div class="cx-seg" role="tablist"><button type="button" role="tab" aria-selected="' + (v.tab === 'yours') + '" data-tab="yours"' + (v.tab === 'yours' ? ' class="on"' : '') + '>Yours</button><button type="button" role="tab" aria-selected="' + (v.tab === 'discover') + '" data-tab="discover"' + (v.tab === 'discover' ? ' class="on"' : '') + '>Discover</button></div>' +
        '<label class="cx-search">' + SK_ICON.search + '<input id="skQ" placeholder="Search" aria-label="Search skills" value="' + esc(v.q) + '" autocomplete="off"></label>' +
        '<button type="button" class="cx-btn cx-add" data-sk="discover">+ Add</button></div>' +
        (v.note ? '<div class="cx-note" role="status">' + esc(v.note) + '</div>' : '') + (v.err ? '<div class="cx-note cpx-err">' + esc(v.err) + '</div>' : '') +
        (v.tab === 'yours' ? (v.dupes || []).map((d) => '<div class="cx-note sk-dupe" role="status">Two skills are named /' + esc(d.name) + ' (' + esc(srcName(d.used)) + ' and ' + esc(srcName(d.other)) + '). The one from ' + esc(srcName(d.used)) + ' is used; rename the other to use both.</div>').join('') +
          (chat && typeof chat.issues === 'function' ? chat.issues() || [] : []).map((t) => '<div class="cx-note cpx-err sk-issue" role="status">' + esc(t) + '</div>').join('') +
          (v.failed || []).map((f) => '<div class="cx-note cpx-err sk-failed" role="status">The plugin ' + esc(f.plugin) + ' failed to load (' + esc(f.reason) + '), so its skills are not available' + (f.skills.length ? ': ' + esc(f.skills.map((n) => '/' + n).join(', ')) : '') + '.</div>').join('') : '') +
        (v.tab === 'yours' && (!chat || chat.noChat) ? '<div class="cx-note">Open a chat to see its folder’s own skills too.</div>' : '') +
        '<div class="cx-table"><div class="cx-row cx-head"><div class="cx-name">Skill</div><div class="cx-tcol">From</div><div class="cx-scol"></div></div>' + (rows || (v.loaded && v.err && (v.tab === 'discover' || !all.length) ? '' : v.loaded ? '<div class="cx-empty sk-empty">' + esc(none) + '</div>' : '<div class="cx-empty">Loading…</div>')) + '</div>';
    };
    const detailView = (s) => {
      const t = v.text[low(s.name)];
      const where = s.source === 'folder' ? (s.file ? (folder ? folder + '/' : '') + s.file : 'In ' + (folder || 'this folder') + '’s .coder folder')
        : s.source === 'personal' ? (s.file ? s.file + ' · on this computer, for all your folders' : 'In your own ~/.coder/skills on this computer, for all your folders')
        : s.source === 'saved' ? 'Saved in your Coder account, for all your chats'
        : s.source === 'builtin' ? 'Built into Coder'
        : s.source === 'plugin' ? 'From the plugin ' + (s.plugin || String(s.name).split(':')[0]) + (s.file ? ' · ' + s.file : '')
        : s.source === 'connector' ? 'From a connector' : '';
      const body = typeof t === 'string' ? t : s.text || '';
      return '<div class="cx-top"><button type="button" class="cx-backb" data-sk="back">' + SK_ICON.back + 'All skills</button><button type="button" class="cx-x" data-sk="close" aria-label="Close">' + SK_ICON.close + '</button></div>' +
        '<div class="cx-dhead"><div class="cx-name cx-dname">' + badge + '<span class="sk-dn">/' + esc(s.name) + '</span>' + tagHTML(s) + '</div><div class="cx-dacts">' +
        (s.source === 'saved' ? '<button type="button" class="cx-btn" data-sk="remove" data-sk-name="' + esc(s.name) + '">Remove</button>' : '') + '</div></div>' +
        (v.note ? '<div class="cx-note" role="status">' + esc(v.note) + '</div>' : '') +
        '<p class="cx-desc sk-full">' + esc(String(s.description || 'No description.')) + '</p>' +
        '<div class="cx-ph">How to run it</div><p class="cx-desc sk-how">Type <code>/' + esc(s.name) + '</code> in the message box' + (s.hint ? ', then what it asks for: <code>/' + esc(s.name) + ' ' + esc(s.hint) + '</code>' : '') + (s.manual ? '. It runs only when you type it.</p>' : '. Coder also loads it by itself when a task matches.</p>') +
        (where ? '<div class="cx-ph">Where it lives</div><p class="cx-desc sk-where">' + esc(where) + '</p>' : '') +
        '<div class="cx-ph">Its instructions</div>' + (body ? '<pre class="sk-text" tabindex="0" aria-label="The skill’s instructions, read-only">' + esc(body) + (s.cut ? '\n…' : '') + '</pre>' + (s.cut ? '<p class="cx-desc">The first part is shown. The whole text is in its file.</p>' : '')
          : '<p class="cx-desc">' + (t === null || v.fresh === 'asking' ? 'Loading…' : s.source === 'builtin' ? 'One of Coder’s own skills: its text is part of Coder and isn’t shown here.'
            : s.source === 'connector' || s.source === 'saved' ? 'Its text isn’t shown here.'
            : v.fresh === 'yes' ? 'Its text could not be read from its file.' : 'Its text shows here once a chat in this folder has started.') + '</p>');
    };
    const paint = () => {
      const s = v.open && yours().find((x) => low(x.name) === low(v.open));
      if (v.open && !s) v.open = '';
      const qFocus = document.activeElement && document.activeElement.id === 'skQ';
      if (hub && !page.isConnected) return;
      page.innerHTML = '<div class="cx-in">' + (s ? detailView(s) : listView()) + '</div>';
      const q = page.querySelector('#skQ');
      if (q) { q.oninput = () => { v.q = q.value; paint(); }; if (qFocus) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
      page.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { v.tab = b.dataset.tab; v.note = ''; paint(); const t = page.querySelector('[data-tab="' + v.tab + '"]'); if (t) t.focus(); }; });
      page.querySelectorAll('[data-sk-open]').forEach((r) => { const go = () => openSkill(r.dataset.skOpen); r.onclick = go; r.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; });
      page.querySelectorAll('[data-sk]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); act(b); }; });
    };
    const toTop = () => { page.scrollTop = 0; const pg = page.closest('.cd-page'); if (pg) pg.scrollTop = 0; };
    const openSkill = async (name) => {
      v.open = name; v.note = ''; paint(); toTop();
      const back = page.querySelector('[data-sk="back"]'); if (back) back.focus();
      const s = yours().find((x) => low(x.name) === low(name));
      if (s && s.source === 'saved' && !s.text && v.text[low(name)] === undefined) {
        v.text[low(name)] = null; paint();
        const r = await X.call('/owner-skills/' + encodeURIComponent(s.name));
        v.text[low(name)] = r && r.status === 200 && r.data && r.data.skill ? String(r.data.skill.body || '') : '';
        if (v.open === name) paint();
      }
    };
    const act = async (b) => {
      const a = b.dataset.sk;
      if (a === 'close') return close();
      if (a === 'back') { const was = v.open; v.open = ''; v.note = ''; paint(); const r = Array.from(page.querySelectorAll('[data-sk-open]')).find((x) => x.dataset.skOpen === was); if (r) r.focus(); return; }
      if (a === 'discover') { v.tab = 'discover'; v.note = ''; paint(); const q = page.querySelector('#skQ'); if (q) q.focus(); return; }
      const name = b.dataset.skName;
      if (a === 'add') {
        v.busy = name; paint();
        const r = await X.call('/owner-skills', { method: 'POST', body: JSON.stringify({ name }) });
        v.busy = '';
        v.note = r && r.status === 200 ? '/' + name + ' is added: it is in Yours, and Coder can use it from your next message.' : (r && r.data && r.data.error) || '/' + name + ' could not be added.';
        await Promise.all([load(), refresh()]); return paint();
      }
      if (a === 'remove') {
        b.disabled = true;
        const r = await X.call('/owner-skills/' + encodeURIComponent(name), { method: 'DELETE' });
        if (r && r.status === 200) { v.open = ''; v.note = '/' + name + ' is removed.'; } else v.note = (r && r.data && r.data.error) || 'That did not work.';
        await Promise.all([load(), refresh()]); return paint();
      }
    };
    // (THE CHAT'S RUNNER ASKED AGAIN, 2026-12-06: when it is running, its list as it is now replaces the saved one's skills
    // by name; the saved one's others (built in, connectors) stay. Not running: the saved list as it is.)
    const refresh = async () => {
      if (!chat || typeof chat.refresh !== 'function') return;
      v.fresh = 'asking';
      let got = null; try { got = await chat.refresh(); } catch (er) { got = null; }
      if (Array.isArray(got)) {
        const names = new Set(got.map((s) => low(s.name)));
        chat.skills = [...got, ...((chat.skills || []).filter((s) => !names.has(low(s.name)) && (s.source === 'builtin' || s.source === 'connector')))];
        v.fresh = 'yes';
      } else v.fresh = 'no';
    };
    paint();
    await Promise.all([load(), refresh()]);
    paint();
  }

  /**
   * THE PLUGINS PAGE (owner-approved mockups, 2026-12-12: "everything in one place"): the sidebar's Plugins, with the title
   * "Plugins" and an underlined tab row, Plugins N · Skills N · Connectors N. Plugins: the installed plugins (Installed, Discover,
   * Marketplaces, Errors); Skills: the Skills page; Connectors: the Connectors page (still in Settings too). Each tab has its own
   * address: /plugins, /plugins/skills, /plugins/connectors. `tab` is 'plugins', 'skills' or 'connectors'; `popts` go to the
   * Plugins tab (a plugin to confirm, a note).
   */
  // (2026-12-13, owner: the page has only Skills and Connectors; the old Plugins tab and its address lead to Skills.)
  const HUB_TABS = [['skills', 'Skills', 'skills'], ['connectors', 'Connectors', 'pconnectors']];
  const HUB_SUB = {
    skills: 'Everything that extends Coder, in one place. Skills are recipes Coder follows: type / and a name, or Coder loads one when a task matches.',
    connectors: 'Connectors let Coder use your apps and services (MCP). Web connectors work in every chat; ones on this computer only in local chats.',
  };
  function hub(chat, tab, popts, cnote) {
    const t0 = HUB_TABS.some((x) => x[0] === tab) ? tab : 'skills';
    const page = document.createElement('div'); page.className = 'cx sk pgx'; page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-label', 'Plugins');
    const h = { tab: t0, n: { skills: null, connectors: null } };
    const P = window.CoderPage;
    const key = (k) => (HUB_TABS.find((x) => x[0] === k) || HUB_TABS[0])[2];
    const close = () => { if (P && P.cur && P.cur.wrap === page) P.close(); else page.remove(); };
    if (P) P.mount(page, key(t0), () => page.remove()); else document.body.append(page);
    page.innerHTML = '<div class="cx-in"><div class="cx-top"><div class="cx-h">Plugins</div><button type="button" class="cx-x" data-hub="close" aria-label="Close">' + SK_ICON.close + '</button></div>' +
      '<div class="cx-sub pgx-sub"></div><div class="pgx-tabs" role="tablist" aria-label="Skills and Connectors"></div><div class="pgx-body"></div></div>';
    const tabsEl = page.querySelector('.pgx-tabs'), body = page.querySelector('.pgx-body'), sub = page.querySelector('.pgx-sub');
    const drawTabs = () => {
      tabsEl.innerHTML = HUB_TABS.map(([k, label]) => '<button type="button" role="tab" class="pgx-tab' + (h.tab === k ? ' on' : '') + '" data-hub-tab="' + k + '" aria-selected="' + (h.tab === k) + '">' + label + (h.n[k] == null ? '' : '<i>' + h.n[k] + '</i>') + '</button>').join('');
      tabsEl.querySelectorAll('[data-hub-tab]').forEach((b) => { b.onclick = () => show(b.dataset.hubTab, true); });
    };
    const counter = (k) => (n) => { if (h.n[k] === n) return; h.n[k] = n; drawTabs(); };
    const show = (k, byClick) => {
      h.tab = k; sub.textContent = HUB_SUB[k];
      drawTabs();
      if (byClick) { if (P && P.cur && P.cur.wrap === page) { P.cur.hash = key(k); P.setHash(key(k)); } const b = tabsEl.querySelector('[data-hub-tab="' + k + '"]'); if (b) b.focus(); }
      const into = document.createElement('div'); into.className = 'pgx-pane cpx-modal'; into.dataset.hubPane = k;
      body.replaceChildren(into);
      const o = { into, close, count: counter(k), note: k === 'connectors' ? cnote || '' : '' };
      if (k === 'connectors') cnote = '';
      if (k === 'skills') skillsPanel(chat, o);
      else { if (X && X.connectors) X.connectors(o); else into.innerHTML = '<div class="cx-empty">Connectors are not available here.</div>'; }
    };
    page.querySelector('[data-hub="close"]').onclick = close;
    show(t0, false);
    // (The other tabs' numbers, read once: each tab sets its own exactly when it is drawn.)
    if (X && X.call) {
      if (t0 !== 'skills') X.call('/owner-skills').then((r) => {
        if (h.n.skills != null || !(r && r.status === 200 && r.data)) return;
        const names = new Set([...((chat && chat.skills) || []), ...(r.data.saved || []), ...(r.data.plugin || [])].map((s) => String(s.name || '').replace(/^\//, '').toLowerCase()).filter(Boolean));
        counter('skills')(names.size);
      }, () => {});
      if (t0 !== 'connectors') Promise.all([X.call('/connectors'), X.call('/github')]).then(([r, g]) => { if (h.n.connectors == null && r && r.status === 200 && r.data) counter('connectors')((r.data.connectors || []).length + (g && g.status === 200 && g.data && g.data.connected ? 1 : 0)); }, () => {});
    }
    return page;
  }

  /**
   * /plugin TYPED IN A CHAT (2026-12-09, as the reference app's): alone, the Plugins page; `install <name>@<marketplace>` opens
   * that plugin's details with the trust warning; `install <git address>` adds the marketplace there and opens its plugin (or
   * its list when it has several); `install <name>` adds a built-in plugin. `say` puts a line in the chat. No AI call.
   */
  async function command(arg, say) {
    const a = String(arg || '').trim();
    if (!a) return hub(X && X.chat ? X.chat() : null, 'plugins');
    const m = /^(?:install|i)\s+(\S+)\s*$/i.exec(a);
    if (!m) return say('Use /plugin to open the Plugins page, /plugin install <name>@<marketplace>, or /plugin install <git address>.');
    const t = m[1];
    if (/^[^@\s/]+@[^@\s/]+$/.test(t)) return pluginsPanel({ confirm: t });
    if (/[/:]/.test(t)) {
      say('Adding the marketplace ' + t + '…');
      const r = await X.call('/plugins/marketplaces', { method: 'POST', body: JSON.stringify({ source: t }) });
      if (!r || r.status !== 200 || !r.data || !r.data.marketplace) return say(failText(t, r));
      const mk = r.data.marketplace;
      if (mk.plugins.length === 1) return pluginsPanel({ confirm: mk.plugins[0].name + '@' + mk.name });
      return pluginsPanel({ tab: 'markets', note: 'Added the marketplace ' + mk.name + ' (' + mk.plugins.length + ' plugins). Pick one to install.' });
    }
    const r = await X.call('/plugins', { method: 'POST', body: JSON.stringify({ name: t }) });
    if (r && r.status === 200) { if (st.installed) st.installed.add(t); return say((r.data && r.data.note) || t + ' is added for your account, in every chat.'); }
    return say(failText(t, r));
  }

  window.CoderPluginsUI = {
    command,
    init(x) { X = x; },
    take,
    cardHTML,
    roleHTML,
    pluginsPanel,
    willInstall,
    problemsOf,
    skillsPanel,
    hub,
    skillLine,
    _state: st,
  };
})();
