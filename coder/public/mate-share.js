// SHARE A MATE, ADD ONE FROM A LINK, AND BRING A MEMORY OVER (2026-12-25; src/mate-share.mjs, container/mate-core.mjs). The windows for
// each, in gloopys.js's own look. A link is gofarther.dev/?mate=<id>: it is kept through signing in, then shown in Mate's place, and
// nothing is added before Add is pressed.
(function () {
  const KEY = 'gf_mate_link', LINK = /^mate-[A-Za-z0-9]{22}$/;
  try {
    const q = new URLSearchParams(location.search), id = q.get('mate') || '';
    if (LINK.test(id)) sessionStorage.setItem(KEY, id);
    if (q.has('mate')) { q.delete('mate'); history.replaceState(history.state, '', location.pathname + (q.size ? '?' + q : '')); }
  } catch (e) { /* no storage: the link is not followed */ }
  const waiting = () => { try { return sessionStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  // (Mate's place opens by itself for a link; its page then shows what the link holds.)
  if (waiting()) { let n = 0; const t = setInterval(() => { const shell = document.getElementById('gfShell'); if (++n > 1200) return clearInterval(t); if (!shell || shell.hidden || !window.gfPick) return; clearInterval(t); const b = document.querySelector('.gf-place[data-place="assistant"]'); if (b && b.getClientRects().length) b.click(); else window.gfPick('gloopy'); }, 500); }

  window.makeMateShare = function (G) {
    const { S, call, esc, dialog, ask, say, fig, shapeOf, nameOf, isLocal, openOne, refresh, LOCAL, MAY } = G;
    const post = (b) => ({ method: 'POST', body: JSON.stringify(b) }), zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } };
    const cap = (t) => String(t || '').replace(/^./, (c) => c.toUpperCase());
    const NEVER = '<p class="gls-sub msh-never">Never shared: your chats, its memory, your files and passwords.</p>';
    /** One part, with all of its words under it. `sw`: its switch, or "". */
    const part = (kind, id, name, sub, text, sw) => '<li><div><b>' + esc(name) + '</b><small>' + esc(sub) + '</small>' + (text ? '<details><summary>Show all of it</summary><pre>' + esc(text) + '</pre></details>' : '') + '</div>' + (sw === null ? '' : '<input type="checkbox" class="cd-switch" role="switch" data-kind="' + kind + '" value="' + esc(id) + '" aria-label="Share ' + esc(name) + '"' + (sw ? ' checked' : '') + '>') + '</li>';
    const top = (m, line) => '<div class="msh-face">' + fig(window.gfPhoneUI && window.gfPhoneUI.on() ? 92 : 88, shapeOf(m)) + '<b>' + esc(m.name) + '</b>' + (line ? '<p>' + line + '</p>' : '') + '</div>';
    const face = (m) => top(m) + '<p class="msh-job">' + (m.job ? esc(m.job).replace(/\n/g, '<br>') : 'It has no job yet.') + '</p>';

    // ── SHARE ONE ──
    async function share(g) {
      const local = isLocal(g), m = { name: nameOf(g), job: g.job || '', look: g.look }, d = dialog('Share ' + m.name, '<div class="msh-body"><div class="mks-form">' + top(m) + '<p class="gls-sub" role="status">Loading…</p></div></div>', 'msh-dlg'), body = d.box.querySelector('.msh-body');
      let o = null, busy = false; d.box.onsubmit = (e) => { e.preventDefault(); if (o && body.querySelector('[type="submit"]')) save(); };
      const at = '/gloopy/share?chat=' + encodeURIComponent(g.id), r = await call(at); if (!d.box.isConnected) return;
      if (r.status !== 200 || !r.data) { body.innerHTML = '<div class="mks-form">' + top(m) + '<p class="gls-err" role="alert">' + esc(say(r, 'It could not be read. Check your connection and try again.')) + '</p></div>'; return; }
      o = r.data; if (local && LOCAL() && LOCAL().jobs) o.schedules = (await Promise.resolve(LOCAL().jobs()).catch(() => []) || []).filter((x) => x.chat === g.id && x.every && !x.once);
      if (!d.box.isConnected) return; paint();
      // (Before there is a link, and to change what an old one holds: what goes along, each with its switch. With a link: it, Copy and Delete.)
      function paint(said, change) {
        const L = o.link, has = (l, n) => !!(l || []).some((x) => x.name === n), err = '<p class="gls-err" role="alert" hidden></p>', it = esc(m.name);
        if (L && !change) body.innerHTML = '<div class="mks-form">' + top(m, 'Anyone with this link can add a copy of ' + it + '.') + '<div class="mks-fd msh-link"><input readonly aria-label="The link" value="' + esc(L.url) + '"></div><p class="gls-sub" role="status">' + esc(said || '') + '</p></div>' + err +
          '<div class="mks-end"><button type="button" class="mks-b is-bin" data-del>Delete link</button><span class="mks-gap"></span><button type="button" class="mks-b" data-change>Update link</button><button type="button" class="mks-b is-k" data-copy>Copy</button></div>';
        else body.innerHTML = '<div class="mks-form">' + top(m, 'Whoever has the link gets a copy of ' + it + '. What they do with it doesn’t change yours.') +
          (m.job ? '<ul class="msh-l"><li><div><b>Its job</b><small class="msh-jb">' + esc(m.job) + '</small></div></li></ul>' : '') + // (all a link holds is on screen before it is made)
          (o.schedules.length ? '<h3 class="gls-l">Schedules</h3><ul class="msh-l">' + o.schedules.map((x, i) => part('schedules', x.id, x.name, cap(x.when) + '. Arrives switched off.', x.task, L ? has(L.mate.schedules, x.name) : i < 10)).join('') + '</ul>' : '') +
          (o.skills.length ? '<h3 class="gls-l">Skills</h3><ul class="msh-l">' + o.skills.map((x) => part('skills', x.name, x.name, [x.description, x.files ? 'Its files don’t go with the link.' : ''].filter(Boolean).join(' · '), x.body, L ? has(L.mate.skills, x.name) : x.used)).join('') + '</ul>' : '') + NEVER + '</div>' + err +
          '<div class="mks-end"><button type="submit" class="mks-b is-k">' + (L ? 'Update link' : 'Create link') + '</button></div>';
        const u = body.querySelector('[data-change]'); if (u) u.onclick = () => { paint('', true); (body.querySelector('.cd-switch') || body.querySelector('[type="submit"]')).focus({ preventScroll: true }); };
        const c = body.querySelector('[data-copy]'), i = body.querySelector('.msh-link input');
        if (c) { i.onfocus = () => i.select(); c.onclick = async () => { try { await navigator.clipboard.writeText(L.url); c.textContent = 'Copied'; } catch (e) { i.focus(); i.select(); c.textContent = 'Copy it yourself'; } setTimeout(() => { if (c.isConnected) c.textContent = 'Copy'; }, 1800); }; }
        const x = body.querySelector('[data-del]'); if (x) x.onclick = async () => { if (busy || !(await ask('Delete the link?', 'Nobody can add ' + m.name + ' from it any more. Copies already added stay.', 'Delete'))) return; busy = true; const q = await call(at, { method: 'DELETE' }); busy = false; if (q.status !== 200) return d.err(say(q, 'It could not be deleted. Try again.')); o.link = null; paint(); const go = body.querySelector('[type="submit"]'); if (go) go.focus({ preventScroll: true }); };
      }
      async function save() {
        if (busy) return; busy = true; d.err(''); const go = d.box.querySelector('[type="submit"]'); go.disabled = true;
        const on = (k) => [...body.querySelectorAll('[data-kind="' + k + '"]:checked')].map((x) => x.value), had = !!o.link, plans = on('schedules');
        const q = await call('/gloopy/share', post({ chat: g.id, skills: on('skills'), schedules: plans, ...(local ? { mate: { ...m, schedules: o.schedules.filter((x) => plans.includes(x.id)) } } : {}) }));
        busy = false; if (!d.box.isConnected) return; go.disabled = false;
        if (q.status !== 200 || !q.data || !q.data.link) return d.err(say(q, 'The link could not be made. Check your connection and try again.'));
        o.link = q.data.link; paint(had ? 'Updated' : ''); const c = body.querySelector('[data-copy]'); if (c) c.focus();
      }
    }

    // ── ADD ONE FROM A LINK ──
    async function arrived() {
      const id = waiting(); if (!id) return; const drop = () => { try { sessionStorage.removeItem(KEY); } catch (e) { /* none */ } };
      const d = dialog('Add this Mate?', '<div class="msh-body"><div class="mks-form"><p class="gls-sub" role="status">Loading…</p></div></div>', 'msh-dlg'), body = d.box.querySelector('.msh-body'); let mate = null, busy = false; drop();
      const off = S.glOff || S.glCloud === false && !MAY(), bad = (t) => { body.innerHTML = '<div class="mks-form"><p class="gls-p" role="alert">' + esc(t) + '</p></div><div class="mks-end"><button type="submit" class="mks-b is-k">OK</button></div>'; }; d.box.onsubmit = (e) => { e.preventDefault(); if (!mate) d.close(); };
      if (off) return bad('Mate isn’t switched on for your account yet. Open the link again once it is.');
      const r = await call('/gloopy/share/' + id); if (!d.box.isConnected) return;
      if (r.status !== 200 || !r.data) return bad(say(r, 'The link could not be read. Check your connection and open it again.'));
      mate = r.data.mate;
      body.innerHTML = '<div class="mks-form">' + face(mate) + (r.data.mine ? '<p class="gls-sub">This is your own link. Adding it makes a second copy.</p>' : '<p class="gls-sub">Someone shared how this Mate is set up. Read it before you add it: it will work for you, in your account.</p>') +
        (mate.schedules.length ? '<h3 class="gls-l">Schedules</h3><ul class="msh-l">' + mate.schedules.map((x) => part('', '', x.name, cap(x.when) + '. Switched off until you turn it on.', x.task, null)).join('') + '</ul>' : '') +
        (mate.skills.length ? '<h3 class="gls-l">Skills</h3><ul class="msh-l">' + mate.skills.map((x) => part('', '', x.name, x.description, x.body, null)).join('') + '</ul>' : '') +
        '</div><p class="gls-err" role="alert" hidden></p><div class="mks-end"><button type="button" class="mks-b" data-no>Cancel</button><button type="submit" class="mks-b is-k">Add</button></div>';
      body.querySelector('[data-no]').onclick = d.close; const go = body.querySelector('[type="submit"]'); (matchMedia('(hover: hover)').matches ? go : Object.assign(d.box, { tabIndex: -1 })).focus({ preventScroll: true });
      d.box.onsubmit = async (e) => {
        e.preventDefault(); if (busy) return; busy = true; go.disabled = true; d.err('');
        const P = window.gfProfile, who = P && P.get ? String(P.get().name || '').split(' ')[0] : '', person = who ? who[0].toUpperCase() + who.slice(1) : '', R = window.gfRunsOn, here = !!MAY() && (S.glCloud === false || (R && R.now('gloopy') === 'local'));
        let nid = '', x = null, late = 0;
        if (here) {
          const m = await Promise.resolve().then(() => MAY().create({ name: mate.name, job: mate.job, look: mate.look, person })).catch(() => null); nid = (m && m.id) || '';
          if (nid) { x = await call('/gloopy/share/' + id + '/add', post({ extras: true })); for (const s of mate.schedules) { const q = await call('/projects/gloopy-main/schedules?here=1', post({ add: { chat: nid, name: s.name, task: s.task, every: s.every, time: s.time, days: s.days, day: s.day, hours: s.hours, time_zone: zone() } })), it = q.status === 200 && q.data ? (q.data.schedules || []).find((y) => y.chat === nid && !y.paused) : null; if (it) await call('/projects/gloopy-main/schedules?here=1', post({ pause: it.id })); else late++; } } else x = m;
        } else { x = await call('/gloopy/share/' + id + '/add', post({ tz: zone(), person })); nid = x.status === 200 && x.data && x.data.project ? x.data.project.id : ''; late = nid ? x.data.late : 0; }
        busy = false; go.disabled = false; if (!nid) return d.err(say(x, 'It could not be added. Check your connection and try again.'));
        const kept = (x && x.data && x.data.kept) || [], full = (x && x.data && x.data.full) || (x && x.status === 200 ? [] : mate.skills.map((s) => s.name)); d.close(); await refresh(); openOne(nid);
        if (kept.length || full.length || late) { const t = dialog(mate.name + ' is added', '<p class="gls-p">' + esc([kept.length ? 'You already have ' + kept.join(', ') + ' as your own ' + (kept.length > 1 ? 'skills' : 'skill') + ', so ' + (kept.length > 1 ? 'they stay' : 'it stays') + ' as you have it.' : '', full.length ? full.join(', ') + ' could not be added' + (x.status === 200 ? ': you may have the most skills there can be.' : '. You can make them yourself in Plugins.') : '', late ? late + (late > 1 ? ' schedules' : ' schedule') + ' did not fit: you have the most there can be.' : ''].filter(Boolean).join(' ')) + '</p><div class="gls-row"><button type="submit" class="gls-pill is-main">OK</button></div>', 'is-ask'); t.box.onsubmit = (y) => { y.preventDefault(); t.close(); }; t.box.querySelector('[type="submit"]').focus(); }
      };
    }

    // ── BRING A MEMORY OVER: a text to give another assistant, its answer pasted, each line looked at before it is kept ──
    /** `read()` → the notes all Mates have; `save(text)` → { ok } or { error }; `done()`. */
    async function bring({ read, save, done }) {
      const M = await import('/mate-core.js'), d = dialog('Bring memory over', '<div class="msh-body"></div>', 'msh-dlg'), body = d.box.querySelector('.msh-body'); let facts = null, text = '', left = '', busy = false;
      const first = () => {
        body.innerHTML = '<div class="mks-form"><p class="gls-p"><b>1.</b> Copy this and send it to the assistant you use now.</p><div class="msh-copy"><p>' + esc(M.IMPORT_ASK) + '</p><button type="button" class="mks-b is-s" data-copy>Copy</button></div><p class="gls-p"><label for="msIn"><b>2.</b> Paste its answer here, or any text about you.</label></p><textarea id="msIn" class="gls-in" rows="7" placeholder="- I live in Miami&#10;- I like short answers"></textarea></div><p class="gls-err" role="alert" hidden></p><div class="mks-end"><button type="submit" class="mks-b is-k">Review</button></div>';
        const i = body.querySelector('#msIn'), c = body.querySelector('[data-copy]'); i.value = text; c.onclick = async () => { try { await navigator.clipboard.writeText(M.IMPORT_ASK); c.textContent = 'Copied'; } catch (e) { c.textContent = 'Could not copy'; } setTimeout(() => { if (c.isConnected) c.textContent = 'Copy'; }, 1800); };
        if (text) i.focus(); else c.focus();
      };
      const second = () => {
        body.innerHTML = '<div class="mks-form"><p class="gls-p">All your Mates will remember this. Take off what you don’t want.</p>' + (left ? '<p class="gls-sub">' + esc(left) + '</p>' : '') + (facts.length ? '<ul class="gls-list msh-facts">' + facts.map((f, i) => '<li><div>' + esc(f) + '</div><button type="button" class="mks-r" data-rm="' + i + '" aria-label="Take off: ' + esc(f.slice(0, 60)) + '" data-tip="Take off"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>').join('') + '</ul>' : '<p class="gls-none">Nothing is left.</p>') +
          '</div><p class="gls-err" role="alert" hidden></p><div class="mks-end"><button type="button" class="mks-b" data-back>Back</button><button type="submit" class="mks-b is-k"' + (facts.length ? '' : ' disabled') + '>Remember ' + facts.length + (facts.length === 1 ? ' line' : ' lines') + '</button></div>';
        body.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.rm), top = body.querySelector('.msh-facts').scrollTop; facts.splice(i, 1); second(); const l = body.querySelector('.msh-facts'); if (l) l.scrollTop = top; const n = body.querySelectorAll('[data-rm]'); (n[Math.min(i, n.length - 1)] || body.querySelector('[data-back]')).focus({ preventScroll: true }); }; });
        body.querySelector('[data-back]').onclick = () => { facts = null; first(); };
      };
      d.box.onsubmit = async (e) => {
        e.preventDefault(); if (busy) return;
        if (!facts) {
          text = body.querySelector('#msIn').value; const f = M.factsOf(text); if (!f.facts.length) return d.err(f.secrets ? 'Every line looks like it holds a password or a key, so nothing is kept.' : 'Paste the answer first.');
          facts = f.facts; left = [f.secrets ? f.secrets + (f.secrets > 1 ? ' lines were' : ' line was') + ' left out: they look like passwords or keys.'.replace('they look like passwords or keys', f.secrets > 1 ? 'they look like passwords or keys' : 'it looks like a password or a key') : '', f.more ? 'Only the first ' + facts.length + ' lines are taken.' : '', f.cut ? (f.cut > 1 ? f.cut + ' lines were' : '1 line was') + ' shortened: each can be ' + M.FACT_MAX + ' characters.' : ''].filter(Boolean).join(' '); second(); body.querySelector('[type="submit"]').focus({ preventScroll: true }); return;
        }
        busy = true; const go = body.querySelector('[type="submit"]'); go.disabled = true; d.err('');
        const was = await read(), n = typeof was === 'string' ? M.notesWith(was, facts) : null, r = n && n.text.length > 25000 ? { error: 'That is more than your Mates can remember. Take some lines off.' } : n ? (n.added ? await save(n.text) : { ok: true }) : null;
        busy = false; if (!d.box.isConnected) return; go.disabled = false;
        if (!r || r.error || !r.ok) return d.err((r && r.error) || 'It could not be saved. Check your connection and try again.');
        d.close(); done(n.added);
      };
      first();
    }
    return { share, arrived, bring };
  };
})();
