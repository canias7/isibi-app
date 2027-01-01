// WHAT MATE WATCHES (2026-12-25; src/gloopy-watches.mjs looks and starts it): the words and fields of an alert's window that
// mate-schedule.js draws (how often it looks, when it stops; and all of an older alert's own, by its kind); and, in the desktop app,
// asking each minute what is new for the Mates on this computer.
(function () {
  const AT = '/projects/gloopy-main/watches', DAY = 864e5;
  // Words here are the page's own; the server checks everything again (container/gloopy-watch.mjs has the same kinds).
  const KINDS = [['page', 'A web page changes'], ['mail', 'New email'], ['calendar', 'Calendar event'], ['github', 'GitHub'], ['linear', 'Linear issue'], ['sentry', 'Sentry error'], ['pagerduty', 'PagerDuty incident']];
  const PAGE = [['appears', 'It says'], ['gone', 'It stops saying'], ['changed', 'Anything changes']];
  const GH = [['pr_opened', 'New pull request'], ['pr_updated', 'Pull request updated'], ['pr_merged', 'Merged'], ['pr_closed', 'Closed'], ['review', 'Review'], ['comment', 'Comment'], ['issue', 'New issue'], ['ci_failed', 'Checks fail'], ['ci_passed', 'Checks pass']];
  const NEWS = { calendar: ['New event', 'New or changed event'], linear: ['New issue', 'New or changed issue'], sentry: ['New error', 'New or changed error'], pagerduty: ['New incident', 'New or changed incident'], app: ['Something new', 'New or changed'] };
  const EVERY = [[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [180, '3 hours'], [1440, '1 day']], STOP = [[1, '1 day'], [7, '1 week'], [30, '30 days'], [90, '90 days']];
  const opt = (esc, list, on) => list.map((o) => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(on) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
  const day = (t) => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });

  /** What there is to say of one, in plain words, '' when all is well: what is wrong first. */
  function status(x) {
    if (x.ended) return x.ended === 'found' ? 'It happened on ' + day(x.found) + ', so it stopped.' : 'Its time was over on ' + day(x.until) + ', so it stopped.';
    if (x.paused) return '';
    if (x.trouble) return x.trouble;
    return x.rest > Date.now() ? 'It was read as often as it can be today. It goes on tomorrow.' : '';
  }
  // ── THE WINDOW'S PART ──
  /** How often it looks, when it stops, and whether it goes on after the first time. `part`: 'every' or 'rest' of them alone. */
  function often(kind, x, esc, again, part) {
    x = x || {}; const left = x.until ? Math.max(1, Math.round((x.until - Date.now()) / DAY)) : 30, stop = STOP.some((s) => s[0] === left) ? STOP : [[left, left + ' days'], ...STOP].sort((a, b) => a[0] - b[0]);
    // (One from before that looks every 10 minutes keeps that, and shows it, until it is changed.)
    const m = x.minutes || EVERY[0][0], list = EVERY.some((e) => e[0] === m) ? EVERY : [[m, m + ' minutes'], ...EVERY].sort((a, b) => a[0] - b[0]);
    const often = '<label class="gls-l" for="glwEvery">Check every</label><select id="glwEvery" class="gls-in">' + opt(esc, list, m) + '</select>';
    if (part === 'every') return often;
    return '<div class="gls-when">' + (kind === 'github' || part === 'rest' ? '' : '<div>' + often + '</div>') + '<div><label class="gls-l" for="glwStop">Stop after</label><select id="glwStop" class="gls-in" data-was="' + left + '">' + opt(esc, stop, left) + '</select></div></div>' +
      '<label class="glw-again"><span>Keep going after the first time</span><input type="checkbox" class="cd-switch" role="switch" id="glwAgain"' + (again ? ' checked' : '') + '></label>';
  }
  /** What a kind needs, `x`: the one being changed. */
  function fields(kind, x, esc) {
    x = x || {}; const one = (id, label, ph, v, more) => '<label class="gls-l" for="' + id + '">' + label + '</label><input id="' + id + '" class="gls-in" autocomplete="off" placeholder="' + esc(ph) + '" value="' + esc(v || '') + '"' + (more || '') + '>';
    const on = x.on || [], news = NEWS[kind];
    let h = '';
    if (kind === 'page') h = one('glwUrl', 'The page’s address', 'https://', x.url, ' type="url" inputmode="url" maxlength="2000"') + '<label class="gls-l" for="glwOn">When</label><div class="gls-when"><select id="glwOn" class="gls-in">' + opt(esc, PAGE, on[0] || 'appears') + '</select><input id="glwText" class="gls-in" aria-label="The words" autocomplete="off" maxlength="200" placeholder="In stock" value="' + esc(x.text || '') + '"></div>';
    if (kind === 'mail') h = one('glwFrom', 'From', 'Anyone', x.from, ' maxlength="120"') + one('glwSubject', 'About', 'Anything', x.subject, ' maxlength="200"');
    if (kind === 'github') h = one('glwRepo', 'Repository', 'name/project', x.repo, ' maxlength="200" spellcheck="false" autocapitalize="off"') + '<fieldset class="gls-days glw-on"><legend class="gls-l">What starts it</legend>' + GH.map((k) => '<label><input type="checkbox" value="' + k[0] + '"' + ((on.length ? on : ['pr_opened']).includes(k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '</fieldset>' + '<div class="gls-when"><div>' + one('glwBy', 'Only by', 'Anyone', x.by, ' maxlength="60" spellcheck="false" autocapitalize="off"') + '</div><div>' + one('glwBranch', 'Only on branch', 'Any', x.branch, ' maxlength="120" spellcheck="false" autocapitalize="off"') + '</div></div>';
    if (news) h = '<label class="gls-l" for="glwOn">What starts it</label><select id="glwOn" class="gls-in">' + opt(esc, [['new', news[0]], ['changed', news[1]]], on[0] || 'new') + '</select>' + one('glwText', 'Only with these words', 'Anything', x.text, ' maxlength="200"');
    return '<p class="gls-sub glw-ready" hidden></p>' + h + often(kind, x, esc, x.again === undefined ? kind !== 'page' : x.again);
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
  window.gfWatch = { AT, KINDS, status, often, wire, read, here };
})();
