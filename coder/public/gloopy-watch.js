// WHAT MATE WATCHES, ON THE SCHEDULE PAGE (2026-12-25; src/gloopy-watches.mjs looks and starts it): the list with each one's switch,
// Change and Delete, when it was last looked at and what is wrong; the part of the New window that says what starts a job; and, in the
// desktop app, asking each minute what is new for the Mates on this computer. gloopys.js draws the page and the window around it.
(function () {
  const AT = '/projects/gloopy-main/watches', DAY = 864e5;
  // Words here are the page's own; the server checks everything again (container/gloopy-watch.mjs has the same kinds).
  const KINDS = [['page', 'A web page changes'], ['mail', 'New email'], ['calendar', 'Calendar event'], ['github', 'GitHub'], ['linear', 'Linear issue'], ['sentry', 'Sentry error'], ['pagerduty', 'PagerDuty incident']];
  const PAGE = [['appears', 'It says'], ['gone', 'It stops saying'], ['changed', 'Anything changes']];
  const GH = [['pr_opened', 'New pull request'], ['pr_updated', 'Pull request updated'], ['pr_merged', 'Merged'], ['pr_closed', 'Closed'], ['review', 'Review'], ['comment', 'Comment'], ['issue', 'New issue'], ['ci_failed', 'Checks fail'], ['ci_passed', 'Checks pass']];
  const NEWS = { calendar: ['New event', 'New or changed event'], linear: ['New issue', 'New or changed issue'], sentry: ['New error', 'New or changed error'], pagerduty: ['New incident', 'New or changed incident'], app: ['Something new', 'New or changed'] };
  const EVERY = [[10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, 'hour'], [180, '3 hours'], [1440, 'day']], STOP = [[1, '1 day'], [7, '1 week'], [30, '30 days'], [90, '90 days']];
  const opt = (esc, list, on) => list.map((o) => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(on) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
  const ago = (t) => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + (m === 1 ? ' minute ago' : ' minutes ago') : m < 1440 ? Math.round(m / 60) + (Math.round(m / 60) === 1 ? ' hour ago' : ' hours ago') : new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }); };
  const day = (t) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });

  /** How one is going, in a line: what is wrong first. */
  function status(x) {
    if (x.ended) return x.ended === 'found' ? 'Done. It happened ' + ago(x.found) : 'Ended. Its time was over';
    if (x.paused) return 'Off';
    if (x.trouble) return x.trouble;
    return (x.checked ? 'Last checked ' + ago(x.checked) : x.kind === 'github' ? 'Starts as soon as it happens' : 'Not checked yet') + ' · until ' + day(x.until);
  }
  /** The rows. `u`: { esc, fig(g), nameOf, g(x), ic } from gloopys.js. */
  function rows(list, u, off) {
    const { esc } = u;
    return '<ul class="gls-list">' + list.map((x) => { const w = u.g(x), on = !x.paused && !x.ended, words = String(x.words || '').replace(/^./, (c) => c.toUpperCase());
      return '<li data-watch="' + esc(x.id) + '"' + (on && !off ? '' : ' class="is-off"') + '>' + u.fig(w) + '<div><b>' + esc(x.name) + '</b><span>' + esc(u.nameOf(w)) + ' · ' + esc(words) + (x.every ? ', checked ' + esc(x.every) : '') + '</span><small' + (on && x.trouble ? ' class="glw-bad"' : '') + '>' + esc(off && on ? 'Off' : status(x)) + '</small></div>' +
        '<input type="checkbox" class="cd-switch" role="switch" aria-label="' + esc(x.name) + ' on"' + (on ? ' checked' : '') + '><button type="button" class="gls-ib" data-edit aria-label="Change ' + esc(x.name) + '" data-tip="Change">' + u.ic('pen', 16) + '</button><button type="button" class="gls-ib" data-del aria-label="Delete ' + esc(x.name) + '" data-tip="Delete">' + u.ic('bin', 16) + '</button></li>'; }).join('') + '</ul>';
  }

  // ── THE WINDOW'S PART ──
  /** "Start when", for a new one: at a time, or something that happens. */
  const pick = (esc) => '<label class="gls-l" for="glwKind">Start when</label><select id="glwKind" class="gls-in">' + opt(esc, [['time', 'At a time'], ...KINDS], 'time') + '</select>';
  /** What a kind needs, `x`: the one being changed. */
  function fields(kind, x, esc) {
    x = x || {}; const one = (id, label, ph, v, more) => '<label class="gls-l" for="' + id + '">' + label + '</label><input id="' + id + '" class="gls-in" autocomplete="off" placeholder="' + esc(ph) + '" value="' + esc(v || '') + '"' + (more || '') + '>';
    const on = x.on || [], news = NEWS[kind], left = x.until ? Math.max(1, Math.round((x.until - Date.now()) / DAY)) : 30, stop = STOP.some((s) => s[0] === left) ? STOP : [[left, left + ' days'], ...STOP].sort((a, b) => a[0] - b[0]);
    let h = '';
    if (kind === 'page') h = one('glwUrl', 'The page’s address', 'https://', x.url, ' type="url" inputmode="url" maxlength="2000"') + '<label class="gls-l" for="glwOn">When</label><div class="gls-when"><select id="glwOn" class="gls-in">' + opt(esc, PAGE, on[0] || 'appears') + '</select><input id="glwText" class="gls-in" aria-label="The words" autocomplete="off" maxlength="200" placeholder="In stock" value="' + esc(x.text || '') + '"></div>';
    if (kind === 'mail') h = one('glwFrom', 'From', 'Anyone', x.from, ' maxlength="120"') + one('glwSubject', 'About', 'Anything', x.subject, ' maxlength="200"');
    if (kind === 'github') h = one('glwRepo', 'Repository', 'name/project', x.repo, ' maxlength="200" spellcheck="false" autocapitalize="off"') + '<fieldset class="gls-days glw-on"><legend class="gls-l">What starts it</legend>' + GH.map((k) => '<label><input type="checkbox" value="' + k[0] + '"' + ((on.length ? on : ['pr_opened']).includes(k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '</fieldset>' + '<div class="gls-when"><div>' + one('glwBy', 'Only by', 'Anyone', x.by, ' maxlength="60" spellcheck="false" autocapitalize="off"') + '</div><div>' + one('glwBranch', 'Only on branch', 'Any', x.branch, ' maxlength="120" spellcheck="false" autocapitalize="off"') + '</div></div>';
    if (news) h = '<label class="gls-l" for="glwOn">What starts it</label><select id="glwOn" class="gls-in">' + opt(esc, [['new', news[0]], ['changed', news[1]]], on[0] || 'new') + '</select>' + one('glwText', 'Only with these words', 'Anything', x.text, ' maxlength="200"');
    const every = EVERY.filter((e) => kind !== 'page' || e[0] >= 15), least = every[0][0], m = x.minutes || least, list = every.some((e) => e[0] === m) ? every : [[m, m + ' minutes'], ...every];
    return '<p class="gls-sub glw-ready" hidden></p>' + h + '<div class="gls-when">' + (kind === 'github' ? '' : '<div><label class="gls-l" for="glwEvery">Check every</label><select id="glwEvery" class="gls-in">' + opt(esc, list, m) + '</select></div>') + '<div><label class="gls-l" for="glwStop">Stop after</label><select id="glwStop" class="gls-in" data-was="' + left + '">' + opt(esc, stop, left) + '</select></div></div>' +
      '<label class="glw-again"><span>Keep going after the first time</span><input type="checkbox" class="cd-switch" role="switch" id="glwAgain"' + ((x.again === undefined ? kind !== 'page' : x.again) ? ' checked' : '') + '></label>';
  }
  /** The fields drawn in `box`, and what depends on them. `ready`: the server's word on the kind's app. */
  function wire(box, kind, x, u, ready, plugins) {
    box.innerHTML = fields(kind, x, u.esc);
    const $ = (s) => box.querySelector(s), on = $('#glwOn'), text = $('#glwText'), again = $('#glwAgain'), note = $('.glw-ready');
    if (kind === 'page') { const f = (e) => { text.placeholder = on.value === 'changed' ? 'Anywhere on the page' : on.value === 'gone' ? 'Sold out' : 'In stock'; if (e && !x) again.checked = on.value === 'changed'; }; on.onchange = f; f(); }
    if (!x && ready && ready.ok === false) { note.innerHTML = u.esc(ready.why) + (/Plugins/.test(ready.why) ? ' <button type="button" class="gls-link">Open Plugins</button>' : ''); note.hidden = false; const b = note.querySelector('button'); if (b) b.onclick = plugins; }
  }
  /** What is asked for, from the window: { error, at } or the body. */
  function read(box, kind, x) {
    const v = (s) => { const e = box.querySelector(s); return e ? e.value.trim() : undefined; }, no = (error, at) => ({ error, at });
    const b = { again: box.querySelector('#glwAgain').checked, ...(x ? {} : { kind }) }, every = v('#glwEvery'), stop = box.querySelector('#glwStop'), on = box.querySelector('#glwOn');
    if (every) b.minutes = Number(every);
    if (!x || stop.value !== stop.dataset.was) b.days = Number(stop.value);
    if (on) b.on = [on.value];
    for (const [k, s] of [['url', '#glwUrl'], ['text', '#glwText'], ['from', '#glwFrom'], ['subject', '#glwSubject'], ['repo', '#glwRepo'], ['by', '#glwBy'], ['branch', '#glwBranch']]) if (v(s) !== undefined) b[k] = v(s);
    if (kind === 'page' && !/^(https:\/\/)?[^\s/]+\.[^\s]+$/i.test(b.url)) return no('Give the page’s whole address, starting with https://.', '#glwUrl');
    if (kind === 'page' && b.on[0] !== 'changed' && !b.text) return no('Say which words to look for.', '#glwText');
    if (kind === 'github') { b.on = [...box.querySelectorAll('.glw-on input:checked')].map((c) => c.value); if (!/^[\w.-]+\/[\w.-]+$/.test(b.repo.replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, ''))) return no('Give the repository, like name/project.', '#glwRepo'); if (!b.on.length) return no('Choose at least one thing that starts it.', '.glw-on input'); }
    return b;
  }
  /** The last times it ran, newest first (`log`: the Schedule page's own). */
  function runs(log, id, u) {
    const l = (log || []).filter((e) => e.id === id).slice(-20).reverse(); if (!l.length) return '';
    const how = (e) => (e.result === 'skipped' ? 'Skipped' : e.result === 'test' ? 'Tried' : e.outcome === 'failed' ? 'Failed' : e.outcome === 'waiting' ? 'Waiting for you' : e.outcome === 'succeeded' ? 'Done' : 'Started');
    return '<details class="glw-runs"><summary>Last runs</summary><ul>' + l.map((e) => '<li><span>' + u.esc(u.long(e.at)) + '</span><b>' + how(e) + '</b>' + (e.why ? '<small>' + u.esc(e.why) + '</small>' : '') + '</li>').join('') + '</ul></details>';
  }

  // ── FOR THE MATES ON THIS COMPUTER, while the app is open ──
  /** Asks each minute (every five while they watch nothing). `o`: { call, ids(), run({ chat, name, text }) → started }. */
  function here(o) {
    let took = [], quiet = 0, busy = false; const begun = new Set();
    const look = async () => {
      if (busy || (quiet > 0 && quiet-- > 0)) return; busy = true;
      try {
        const chats = o.ids(); if (!chats.length) return;
        const said = took, r = await o.call(AT, { method: 'POST', body: JSON.stringify({ look: true, chats, took: said }) });
        if (!r || r.status !== 200 || !r.data) return;
        took = took.filter((t) => !said.includes(t)); quiet = r.data.any === false ? 4 : 0;
        for (const e of r.data.events || []) { if (begun.has(e.id)) { took.push(e.id); continue; } begun.add(e.id); o.run(e).then((ok) => { if (ok) took.push(e.id); else begun.delete(e.id); }, () => begun.delete(e.id)); }
      } catch (e) { /* offline: asked again in a minute */ } finally { busy = false; }
    };
    const t = setInterval(look, 6e4); setTimeout(look, 4000);
    return { look, stop: () => clearInterval(t) };
  }
  window.gfWatch = { AT, KINDS, rows, status, pick, wire, read, runs, here };
})();
