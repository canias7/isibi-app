// CONTINUE IN CLOUD (2026-12-25): a local chat's work and words go on in a new cloud chat. In the desktop app, from the chat's ⋯ menu.
// First a screen says exactly what would be sent and what stays; only its button sends. The local chat is not touched: it gets a line
// with a link to the cloud one. Which files, and never a key's: desktop/cloud-handoff.js. The server's part: src/coder-handoff.mjs.
//
//   gfCloudContinue.use({ call, desk, open, known, can })    desk: the desktop app's bridge; open(id): shows a chat; known(p): puts it in the
//                                                             list; can(p): whether p may go
//   gfCloudContinue.menuItem(p)                        "Continue in cloud" for a local chat's ⋯ menu
//   gfCloudContinue.lineHTML(e)                        the line in the local chat, with its link
(function () {
  'use strict';
  let H = null, box = null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const size = (n) => (n < 1024 ? n + ' bytes' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  const many = (n, w) => n.toLocaleString('en-US') + ' ' + w + (n === 1 ? '' : 's');
  const has = () => !!(H && H.desk && typeof H.desk.handoffLook === 'function');
  const menuItem = (p) => (has() && p && p.where === 'local' && p.folder && H.can(p) ? '<button type="button" role="menuitem" data-cc="' + esc(p.id) + '">' + (window.gfIcon ? window.gfIcon('cloud', 16) : '') + 'Continue in cloud</button>' : '');
  const lineHTML = (e) => '<div class="cd-localnote cc-line">Continued in the cloud. <button type="button" class="cc-link" data-cc-open="' + esc(e.cloudChat) + '">Open the cloud chat</button></div>';
  const said = (evs) => (Array.isArray(evs) ? evs : []).filter((e) => e && ['user', 'done', 'text', 'answer'].includes(e.type) && e.quiet !== true && !e.agent && typeof e.text === 'string' && e.text.trim()).map((e) => ({ who: e.type === 'user' ? 'you' : 'coder', at: e.at, text: window.CoderKeys ? window.CoderKeys.hide(e.text).text : e.text }));

  async function start(id) {
    if (box) return;
    const st = { id, p: null, words: [], look: null, github: false, err: '', busy: 'Looking at the folder…', pct: 0, made: '' };
    const wrap = document.createElement('div'); wrap.className = 'cd-sure mks-veil is-new cc-wrap'; box = wrap;
    wrap.innerHTML = '<div class="cd-sure-box mks-box cc-box" role="dialog" aria-modal="true" aria-label="Continue in cloud"></div>'; document.body.append(wrap);
    const B = wrap.firstChild, live = () => box === wrap;
    const end = () => { if (st.sending) return; if (st.look && st.look.token) H.desk.handoffDone({ token: st.look.token }).catch(() => {}); document.removeEventListener('keydown', key, true); wrap.remove(); if (box === wrap) box = null; };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(); } };
    document.addEventListener('keydown', key, true); wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) end(); });
    const rows = (l, n, f) => '<ul class="cc-list">' + l.map(f).join('') + (n > l.length ? '<li class="cc-more">and ' + many(n - l.length, 'more file') + '</li>' : '') + '</ul>';
    const paint = () => {
      const L = st.look, ok = L && !L.big && !st.busy;
      B.innerHTML = window.MateSkills.ui.head('Continue in cloud') + '<div class="mks-form">' + (st.err ? '<p class="mks-err" role="alert">' + esc(st.err) + '</p>' : '') + (st.busy ? '<p class="cc-p" role="status"><span class="cd-spin" aria-hidden="true"></span> ' + esc(st.busy) + '</p>' + (st.sending ? '<div class="cc-bar"><i style="width:' + st.pct + '%"></i></div>' : '') : !L ? '' :
        '<p class="cc-p">' + (st.github ? 'A new cloud chat opens with ' + esc(L.repo) + ' from GitHub' + (L.base ? ' (' + esc(L.base) + ')' : '') + ', and these changes from your computer.' : 'A new cloud chat opens with a copy of this folder.' + (L.repo ? ' ' + esc(L.repo) + ' isn’t among your repositories in Coder, so it starts without GitHub.' : '')) + '</p>' +
        '<h2>Sent</h2>' + (L.big ? '<p class="cc-p">' + many(L.count, 'file') + ', ' + size(L.size) + '. That is more than can be sent: at most ' + size(L.max) + ' and ' + many(L.maxFiles, 'file') + '.' + (L.repo ? ' Push your work to GitHub and start a cloud chat there.' : '') + '</p>' :
          '<details class="cc-d"><summary>' + (L.count ? many(L.count, 'file') + ', ' + size(L.size) : 'No files') + (L.gone ? ', and ' + many(L.gone, 'file') + ' you deleted' : '') + '</summary>' + rows(L.files, L.count, (f) => '<li><span>' + esc(f.p) + '</span><em>' + size(f.n) + '</em></li>') + '</details>' +
          '<p class="cc-p cc-words">' + (st.words.length ? 'This chat’s words: ' + many(st.words.length, 'message') + ', yours and Coder’s. Not what commands printed.' : 'No words: this chat has none yet.') + '</p>') +
        '<h2>Stays on this computer</h2>' + (L.leftCount ? '<details class="cc-d"' + (L.leftCount < 6 ? ' open' : '') + '><summary>' + many(L.leftCount, 'file') + ' left out</summary>' + rows(L.left, L.leftCount, (f) => '<li><span>' + esc(f.p) + '</span><em>' + esc(f.why) + '</em></li>') + '</details>' : '') +
        '<p class="cc-p">Installed packages, built files' + (st.github ? '' : ', the history of changes') + ' and what the project tells Git to leave out. This chat stays here too, as it is.</p>' +
        '<p class="cc-p cc-note">A local chat’s history is kept only on this computer. What is sent here goes to your account and your cloud computer.' + (window.gfTeam && window.gfTeam.reads ? window.gfTeam.reads() : '') + '</p>') +
        '</div><div class="mks-end"><button type="button" class="mks-b" data-c="no"' + (st.sending ? ' disabled' : '') + '>Cancel</button>' + (st.err && !ok ? '<button type="button" class="mks-b is-k" data-c="look">Try again</button>' : '<button type="button" class="mks-b is-k" data-c="yes"' + (ok ? '' : ' disabled') + '>Send and continue</button>') + '</div>';
      B.querySelector('[data-c="no"]').onclick = B.querySelector('[data-x]').onclick = end; B.querySelector('[data-x]').disabled = !!st.sending;
      const y = B.querySelector('[data-c="yes"]'), l = B.querySelector('[data-c="look"]'); if (y) y.onclick = send; if (l) l.onclick = look;
    };
    async function look() {
      st.err = ''; st.look = null; st.busy = 'Looking at the folder…'; paint();
      const g = await H.call('/projects/' + encodeURIComponent(id)).catch(() => null); if (!live()) return;
      st.p = g && g.status === 200 && g.data && g.data.project; if (!st.p || !st.p.folder) { st.busy = ''; st.err = (g && g.data && g.data.error) || 'This chat couldn’t be read.'; return paint(); }
      st.words = said(g.data.events);
      const ask = (github) => H.desk.handoffLook({ folder: st.p.folder, github }).catch((e) => ({ ok: false, error: String((e && e.message) || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '') }));
      let L = await ask(false); st.github = false;
      if (L && L.ok && L.repo && L.base) {
        const r = await H.call('/github/repos').catch(() => null), mine = r && r.status === 200 && r.data && Array.isArray(r.data.repos) ? r.data.repos : [];
        const x = mine.find((y) => String((y && (y.name || y.full_name || y.repo)) || y).toLowerCase() === L.repo.toLowerCase());
        if (x) { const K = await ask(true); if (K && K.ok) { L = K; st.github = true; } }
      }
      if (!live()) return; st.busy = ''; if (!L || !L.ok) st.err = (L && L.error) || 'The folder couldn’t be read.'; else st.look = L; paint();
    }
    async function send() {
      if (st.sending) return; const L = st.look; st.sending = true; st.err = ''; st.pct = 2; st.busy = 'Packing the files…'; paint();
      const fail = async (t, again) => { if (st.made) await H.call('/projects/' + st.made, { method: 'DELETE' }).catch(() => {}); st.made = ''; st.sending = false; st.busy = ''; if (again) await look(); st.err = t; paint(); };
      const files = L.count + L.gone > 0, k = files ? await H.desk.handoffPack({ token: L.token }).catch(() => null) : { ok: true, parts: 0 };
      if (!k || !k.ok) return fail(k && k.again ? 'The folder changed while you were looking. This is how it is now.' : 'The files couldn’t be packed.', true);
      st.busy = 'Making the cloud chat…'; paint();
      const c = await H.call('/projects', { method: 'POST', body: JSON.stringify(st.github ? { repo: L.repo, base: L.base } : { scratch: true }) }).catch(() => null), made = c && c.status === 200 && c.data && c.data.project;
      if (!made) return fail((c && c.data && c.data.error) || 'The cloud chat couldn’t be made. Check your connection.');
      st.made = made.id;
      for (let n = 0; n < k.parts; n++) {
        st.busy = 'Sending the files…'; st.pct = Math.round(5 + (90 * n) / k.parts); paint();
        const d = await H.desk.handoffPart({ token: L.token, n }).catch(() => null); if (!d || !d.ok) return fail('The files couldn’t be read. Try again.', true);
        let r = null; for (let i = 0; i < 3 && !(r && r.status === 200); i++) { if (i) await new Promise((ok) => setTimeout(ok, 1500 * i)); r = await H.call('/projects/' + made.id + '/continue', { method: 'POST', body: JSON.stringify({ part: { id: L.token, n, of: k.parts, data: d.data } }) }).catch(() => null); if (r && r.status >= 400 && r.status < 500) break; }
        if (!r || r.status !== 200) return fail((r && r.data && r.data.error) || 'The files didn’t reach your cloud computer. Check your connection.');
      }
      st.busy = 'Opening the cloud chat…'; st.pct = 97; paint();
      const w = await H.call('/projects/' + made.id + '/continue', { method: 'POST', body: JSON.stringify({ words: st.words, title: st.p.title || '', pack: k.parts ? L.token : '', files: L.count }) }).catch(() => null);
      if (!w || w.status !== 200) return fail((w && w.data && w.data.error) || 'The cloud chat couldn’t be made. Check your connection.');
      await H.call('/projects/' + encodeURIComponent(id) + '/local-save', { method: 'POST', body: JSON.stringify({ after: true, events: [{ at: Date.now(), type: 'note', text: 'Continued in the cloud.', cloudChat: made.id }] }) }).catch(() => {});
      st.sending = false; end(); H.known({ ...made, title: st.p.title || made.title || '', at: new Date().toISOString() }); H.open(made.id);
    }
    look();
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-cc], [data-cc-open]'); if (!t || !H) return; e.stopPropagation();
    if (t.dataset.ccOpen) H.open(t.dataset.ccOpen); else { if (H.shutMenu) H.shutMenu(); start(t.dataset.cc); }
  }, true);
  window.gfCloudContinue = { use(h) { H = h; }, menuItem, lineHTML };
})();
