// CODER'S SCHEDULE PAGE (2026-12-27): Tasks, a week with each task on the days it runs, and Alerts, what
// starts Coder when something happens. The page's switch, week, rows, lists and boxes are the Mates' own (mate-schedule.js, gfSched);
// here are Coder's things: its times (cron), its two windows, and what it asks the server (all of it in ASK below). coder.js opens it
// while cloud chats are on, and always in the desktop app: there the tasks on this computer are on the same week, each with "Local" or
// "Cloud" under it (`L`, coder.js localTasks: what is asked of the app). Alerts are in the cloud only.
(function () {
  const DAY = 864e5, W = () => window.gfSched;

  // ── WHEN A TASK RUNS ──
  // The server keeps a cron (five fields, by the task's own clock) or one single time. What the page's own choices can say is read back
  // into them; anything else stays "Custom".
  const RANGE = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
  /** The five fields as sets, or null when it can't be read. */
  function cronSets(cron) {
    const f = String(cron || '').trim().split(/\s+/); if (f.length !== 5) return null; const out = [];
    for (let i = 0; i < 5; i++) {
      const set = new Set(), [lo, hi] = RANGE[i];
      for (const part of f[i].split(',')) { const m = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part); if (!m) return null; const a = m[1] === '*' ? lo : +m[2], b = m[1] === '*' ? (i === 4 ? 6 : hi) : m[3] ? +m[3] : m[4] ? hi : a, n = Number(m[4] || 1); if (a < lo || b > hi || a > b || !n) return null; for (let v = a; v <= b; v += n) set.add(i === 4 ? v % 7 : v); }
      out.push(set);
    }
    return { min: [...out[0]].sort((a, b) => a - b), hour: [...out[1]].sort((a, b) => a - b), dom: out[2], month: out[3], dow: out[4], domAll: out[2].size === 31, dowAll: out[4].size === 7 };
  }
  /** A cron time's start. One the clocks skip as they go forward starts at the first minute after, as the server and the desktop app start it (cronInstant). */
  function startOf(y, m, d, h, mi, tz) {
    const t = window.mateWeek.zoned(y, m, d, h, mi, tz), want = Date.UTC(y, m - 1, d, h, mi), wall = (ms) => window.mateWeek.wallOf(ms, tz); if (wall(t) === want) return t;
    let lo = Math.floor(t / 6e4) * 6e4 - 4 * 36e5, hi = lo + 8 * 36e5; if (wall(lo) > want || wall(hi) <= want) return t;
    while (hi - lo > 6e4) { const c = lo + Math.floor((hi - lo) / 12e4) * 6e4; if (wall(c) > want) hi = c; else lo = c; } return hi;
  }
  const okZone = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch (e) { return ''; } };
  /** Every start of a task from `from` to before `to`; at most `most` of them. */
  function runsOf(x, from, to, here, most) {
    if (x.run_once_at) { const t = Date.parse(x.run_once_at); return t >= from && t < to ? [t] : []; }
    const c = x.cron_expression ? cronSets(x.cron_expression) : null, out = []; if (!c) return [];
    const tz = (x.timezone && okZone(x.timezone)) || here;
    for (let ms = Date.UTC(new Date(from).getUTCFullYear(), new Date(from).getUTCMonth(), new Date(from).getUTCDate()) - DAY; ms < to + DAY; ms += DAY) {
      const k = new Date(ms), d = k.getUTCDate(), wd = k.getUTCDay(); if (!c.month.has(k.getUTCMonth() + 1)) continue;
      if (!(c.domAll && c.dowAll ? true : c.domAll ? c.dow.has(wd) : c.dowAll ? c.dom.has(d) : c.dom.has(d) || c.dow.has(wd))) continue;
      for (const h of c.hour) for (const mi of c.min) { const t = startOf(k.getUTCFullYear(), k.getUTCMonth() + 1, d, h, mi, tz); if (t >= from && t < to && out[out.length - 1] !== t) out.push(t); if (out.length >= most) return out; }
    }
    return out;
  }
  const two = (n) => String(n).padStart(2, '0');
  /** A cron in the form's words: { preset, times, days, day, minute, cron }. */
  function formOf(cron) {
    const f = String(cron || '').trim().split(/\s+/), base = { preset: 'custom', times: ['09:00'], days: [1], day: 1, minute: 0, cron: String(cron || '') };
    if (f.length !== 5 || !/^\d{1,2}$/.test(f[0]) || +f[0] > 59 || f[3] !== '*') return base;
    if (f[1] === '*' && f[2] === '*' && f[4] === '*') return { ...base, preset: 'hourly', minute: +f[0] };
    if (!/^\d{1,2}(,\d{1,2})*$/.test(f[1]) || f[1].split(',').some((h) => +h > 23)) return base;
    const times = f[1].split(',').map(Number).sort((a, b) => a - b).map((h) => two(h) + ':' + two(+f[0]));
    if (f[2] === '*') {
      if (f[4] === '*') return { ...base, preset: 'daily', times };
      if (f[4] === '1-5' || f[4] === '1,2,3,4,5') return { ...base, preset: 'weekdays', times };
      if (/^[0-7](,[0-7])*$/.test(f[4])) return { ...base, preset: 'weekly', times, days: [...new Set(f[4].split(',').map((d) => +d % 7))] };
      return base;
    }
    return /^\d{1,2}$/.test(f[2]) && +f[2] >= 1 && +f[2] <= 28 && f[4] === '*' ? { ...base, preset: 'monthly', times, day: +f[2] } : base;
  }
  /** The form's words as a cron; { error } when one cron can't say its times. */
  function cronOf(t) {
    if (t.preset === 'custom') return { cron: String(t.cron || '').trim() };
    if (t.preset === 'hourly') return { cron: t.minute + ' * * * *' };
    const at = [...new Set(t.times)].map((x) => x.split(':').map(Number)); if (!at.length || at.some((x) => !Number.isFinite(x[0]) || !Number.isFinite(x[1]))) return { error: 'Choose a time.' };
    if (at.some((x) => x[1] !== at[0][1])) return { error: 'The times must be at the same minutes, like 9:00 and 17:00.' };
    if (t.preset === 'weekly' && !t.days.length) return { error: 'Choose at least one day.' };
    const h = at.map((x) => x[0]).sort((a, b) => a - b).join(',');
    return { cron: at[0][1] + ' ' + h + ' ' + (t.preset === 'monthly' ? t.day + ' * *' : '* * ' + (t.preset === 'daily' ? '*' : t.preset === 'weekdays' ? '1-5' : [...t.days].sort((a, b) => a - b).join(','))) };
  }
  window.coderWeek = { cronSets, runsOf, formOf, cronOf };

  window.makeCoderSchedule = function (U) {
    const { S, call, openProject, askText, badge, ghMark, models, efforts, EVENTS, connectors, repos, LOOK, local: L } = U, cloud = () => !L || S.cloudOn === true;
    const { esc, hm, svg, zone, mid, plus, weekOf, text, dated, cut, copied, up, join, range, sw, press, choice, pickMany, grow, notify, notifyHTML, notifyWords, tooLong, asked, shell, wait, errHTML, arrows, weekHTML, daysHTML, round, fades, tall, offer, ICONS } = W(), { dialog, ask } = window.gfDialog, D = document;
    const I = { folder: '<path d="M3.500 6.500a1.500 1.500 0 0 1 1.500-1.500h4l2 2.500h8a1.500 1.500 0 0 1 1.500 1.500v8.500a1.500 1.500 0 0 1-1.500 1.500H5a1.500 1.500 0 0 1-1.500-1.500z"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.500l4 4"/>', copy: '<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>', bin: '<path d="M4 6.5h16M9.5 6.500V4h5v2.500M6.500 6.500l.8 13.500h9.400l.8-13.500M10 10.500v6M14 10.500v6"/>', play: '<path d="M7 5l11 7-11 7z"/>', find: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>' };
    const phone = () => !!(window.gfPhoneUI && window.gfPhoneUI.on()), GH = '<span class="mts-lg">' + ghMark(22) + '</span>', logo = (n) => '<span class="mts-lg">' + badge(n) + '</span>';
    const say = (r, f) => (r && r.status === 404 ? 'That is no longer there. It may have been deleted on another device.' : (r && r.data && r.data.error) || f), FAIL = 'That did not work. Try again.', failed = '<em class="mts-fail">Failed</em>', needs = '<em class="mts-fail is-wait">Needs your answer</em>';

    // ── WHAT IS ASKED OF THE SERVER: all of it ──
    const send = (b, q) => call('/schedules' + (q || ''), { method: 'POST', body: JSON.stringify(b) });
    const ASK = {
      all: () => call('/schedules'), inChats: () => call('/schedules/all'), runs: (id, next) => call('/schedules?trigger=' + encodeURIComponent(id) + '&runs=1' + (next ? '&cursor=' + encodeURIComponent(next) : '')), mine: () => call('/connectors'),
      create: (o) => send({ create: o }), update: (id, o) => send({ trigger: id, update: o }), onOff: (x, on) => send(x.al ? { alert: x.id, enabled: on } : { trigger: x.id, enabled: on }), remove: (x) => send(x.al ? { alert: x.id, remove: true } : { trigger: x.id, remove: true }), run: (id) => send({ trigger: id, run: true }), copy: (id) => send({ trigger: id, duplicate: true }),
      unhook: (id, hook) => send({ trigger: id, hook, remove: true }), token: (id, hook) => send({ trigger: id, hook, token: true }),
      createAlert: (o) => send({ createAlert: o }), updateAlert: (id, o) => send({ alert: id, update: o }), stopChat: (c) => send(c.kind === 'wake' ? { stopWake: true } : { cancel: c.id }, '?chat=' + encodeURIComponent(c.chat || '')),
    };

    // ── IN WORDS ──
    const NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'], clock = (t) => { const [h, m] = String(t).split(':').map(Number); return hm(new Date(2026, 0, 1, h, m)); }, elsewhere = (x) => (x.timezone && x.timezone !== zone() && okZone(x.timezone) ? ' (' + x.timezone.split('/').pop().replace(/_/g, ' ') + ' time)' : '');
    const dayWord = (ms) => { const n = Math.round((mid(ms) - mid(Date.now())) / DAY); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : text(ms, { ...(n > 1 && n < 7 ? { weekday: 'long' } : { month: 'long', day: 'numeric' }), ...(new Date(ms).getFullYear() !== new Date().getFullYear() ? { month: 'long', day: 'numeric', year: 'numeric' } : {}) }); }, atWord = (ms) => dayWord(ms) + ' at ' + hm(new Date(ms));
    function when(x) {
      if (x.run_once_at) return dated(Date.parse(x.run_once_at)) + ' at ' + hm(new Date(Date.parse(x.run_once_at)));
      if (!x.cron_expression) return x.has_schedule && x.schedule ? up(x.schedule) : 'Only when you press Run now';
      const t = formOf(x.cron_expression), at = ' at ' + join(t.times.map(clock)) + elsewhere(x);
      return t.preset === 'hourly' ? 'Every hour' + (t.minute ? ' at :' + two(t.minute) : '') : t.preset === 'daily' ? 'Every day' + at : t.preset === 'weekdays' ? 'Weekdays' + at : t.preset === 'weekly' ? (t.days.length === 7 ? 'Every day' : join([...t.days].sort((a, b) => a - b).map((d) => NAMES[d]))) + at : t.preset === 'monthly' ? 'Day ' + t.day + ' of every month' + at : up(x.schedule || x.cron_expression) + elsewhere(x);
    }
    const evName = (e) => ((EVENTS.find((y) => y[0] === e) || [e, String(e).replace(/[._]/g, ' ')])[1]).replace(/^./, (c) => c.toLowerCase());
    const hookWords = (h) => (h.source === 'github' ? 'When ' + (h.events || []).map(evName).join(' or ') + (h.repo ? ' in ' + h.repo : '') : 'When its web address is called');
    /** What starts an alert: the server's words, or, for one made before, its GitHub events and web address. */
    const starts = (x) => (x.al ? up(x.words || x.instructions) + (x.source_name && !String(x.words || '').toLowerCase().includes(x.source_name.toLowerCase()) ? ' · ' + x.source_name : '') : (x.hooks || []).map(hookWords).join('. ') || when(x));
    const words = (x) => (x.al ? x.instructions : x.prompt) || '', lastRun = (x) => (x.runs || [])[0], isFailed = (x) => { const r = lastRun(x); return x.al ? !!r && r.state === 'failed' : r ? r.result === 'failed' : !!x.last_run && x.last_run.status === 'FAILED'; };
    const isWaiting = (x) => { const r = lastRun(x); return !!r && (x.al ? r.state === 'waiting' : r.needs === true); }, stateOf = (x) => (isWaiting(x) ? needs : isFailed(x) ? failed : '');
    const modelName = (id) => { const m = models().find((y) => y.id === id); return m ? m.name : id ? 'Unavailable model' : models()[0].name; }, effortName = (x) => { const l = efforts(x.model); return ((l.find((e) => e[0] === (x.effort || models()[0].effort)) || l[0])[1]) + ' effort'; };
    const EVERY = [[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [180, '3 hours'], [1440, '1 day']], everyName = (m) => (EVERY.find((e) => e[0] === m) || [0, m + ' minutes'])[1];

    async function open() {
      window.dispatchEvent(new CustomEvent('gf:side', { detail: false }));
      let d = null, chats = [], cons = null, bad = '', q = '', only = '', week = weekOf(Date.now()), day = mid(Date.now()), today = +mid(Date.now()), wide = true, tab = 'tasks', H = null, ro = null, clockT = 0, look = 0, drawn = '', tops = {}, mine = [], live = null, old = 0; const busy = new Set();
      H = shell({ paint: () => { tab = H.tab(); bad = ''; paint(); }, closed: () => { if (L) L.watch(null); clearInterval(clockT); clearInterval(look); if (ro) ro.disconnect(); } }); const { wrap, body, tell, page } = H; tab = H.tab(); wrap.classList.add('cds');

      // ── WHAT THERE IS ──
      const isAlert = (x) => (x.view ? x.view === 'alert' : !x.has_schedule && (x.hooks || []).length > 0), tasks = () => [...mine, ...((d && d.triggers) || []).filter((x) => !isAlert(x))], alerts = () => [...((d && d.alerts) || []).map((x) => ({ ...x, al: true })), ...((d && d.triggers) || []).filter(isAlert)], used = () => (d.triggers || []).length + (d.alerts || []).length;
      const fits = (x) => (!only || (only === 'on' ? x.enabled : only === 'off' ? !x.enabled : isFailed(x))) && (!q.trim() || (x.name + ' ' + words(x) + ' ' + (x.repo || (x.t && x.t.folder) || '') + ' ' + (tab === 'alerts' ? starts(x) : '')).toLowerCase().includes(q.trim().toLowerCase())), find = (id) => tasks().find((x) => x.id === id) || alerts().find((x) => x.id === id);
      const take = (r) => { if (r.status !== 200 || !r.data) return false; if (!r.data.local) d = r.data; bad = ''; paint(); return true; };
      const load = async () => {
        const on = cloud(), [r, a, l] = await Promise.all([on ? ASK.all() : { status: 200, data: { triggers: [], alerts: [], alerts_ready: false } }, L ? null : ASK.inChats(), L ? locals() : '']); if (!wrap.isConnected) return;
        if (r.status === 200 && r.data) { d = r.data; bad = l; } else { bad = (r.data && r.data.error) || 'Your schedule could not be read. Try again.'; if (L && !d) d = { triggers: [], alerts: [], unread: true }; } // (those on this computer show whatever the server says)
        if (L) L.chats().then((l) => { if (l && wrap.isConnected) { chats = l; paint(true); } }); else if (a.status === 200 && a.data) chats = (a.data.items || []).filter((x) => x.kind !== 'trigger');
        page.querySelector('.mks-top').hidden = !on; if (!on) tab = 'tasks'; paint(true); if (live) live();
        if (L && !on && !old) L.old().then((n) => { if (n && wrap.isConnected) { old = n; paint(); } });
        if (d && !d.alert_connectors && !cons) { cons = []; const c = await ASK.mine(); if (c.status === 200 && c.data) cons = (c.data.connectors || []).filter((y) => !y.status || y.status === 'ok' || y.status === 'connected').map((y) => ({ id: y.id, name: y.name, ok: true })); }
      };
      // ── THE TASKS ON THIS COMPUTER, as the page's own kind of thing (`loc`; `t`: the app's record of it) ──
      const item = (t) => { const s = t.schedule || {}, timed = s.kind !== 'manual' && s.kind !== 'once' && s.kind !== 'github'; return { loc: true, t, id: 'loc:' + t.name, name: t.title || t.name, prompt: t.prompt, view: 'task', has_schedule: true, hooks: [], enabled: !!t.enabled, model: t.model || '', effort: L.effort(t), mode: t.mode || 'default', timezone: zone(), cron_expression: timed ? t.cron || s.cron || null : null, run_once_at: s.kind === 'once' ? new Date(s.at).toISOString() : null, schedule: s.kind === 'custom' || s.kind === 'github' ? L.when(s) : '', next_run_at: L.next(t) ? new Date(L.next(t)).toISOString() : null, created_at: t.createdAt ? new Date(t.createdAt).toISOString() : '', notifyOn: typeof t.notifyOn === 'boolean' ? t.notifyOn : undefined, notify: t.notify || '',
        runs: (t.history || []).map((h, k) => ({ at: h.scheduledFor || h.at, chat: h.chat, result: h.status === 'failed' ? 'failed' : h.status === 'skipped' ? 'skipped' : 'ok', needs: h.status === 'needs', why: h.why, now: k === 0 && !!t.running && /^start/.test(h.status), tag: h.via === 'run' ? 'Run now' : h.catchUp ? 'catch-up run' : '', asks: Array.isArray(h.skippedAsks) ? h.skippedAsks : [] })) }; };
      const locals = async () => { try { mine = (await L.list()).map(item); return ''; } catch (e) { return 'The desktop app did not answer.'; } };
      /** Something asked of the app, answered as the server answers; the tasks are read again either way. */
      const here = async (f) => { let r = null; try { r = await f(); } catch (e) { r = { error: L.why(e) }; } await locals(); const t = r && (r.error || (r.skipped ? 'Skipped: ' + r.skipped : '')); if (!r || t) { paint(); return { status: 400, data: { error: t || FAIL } }; } return { status: 200, data: { local: true, created: r.task ? 'loc:' + r.task.name : '' } }; };
      const DO = { onOff: (x, on) => (x.loc ? here(() => L.onOff(x.t.name, on)) : ASK.onOff(x, on)), remove: (x) => (x.loc ? here(() => L.remove(x.t)) : ASK.remove(x)), run: (x) => (x.loc ? here(() => L.run(x.t.name)) : ASK.run(x.id)) };
      const place = (x) => (!L || isAlert(x) || x.al ? '' : x.loc ? 'Local' : 'Cloud');
      /** GitHub first, then the person's connectors. */
      /** From A to Z, GitHub first, as every list of connectors. */
      const az = (l) => l.sort((m, n) => (n.id === 'github') - (m.id === 'github') || String(m.name).localeCompare(String(n.name), undefined, { sensitivity: 'base', numeric: true }));
      const reach = () => { const l = (d && d.alert_connectors) || cons || [], gh = l.find((c) => c.id === 'github') || { ok: !!(S.github && S.github.connected), why: 'Connect GitHub in Plugins first.' }; return [{ id: 'github', name: 'GitHub', ok: gh.ok !== false, why: gh.ok === false ? gh.why || 'Connect GitHub in Plugins first.' : '' }, ...l.filter((c) => c.id !== 'github')]; };

      // ── WHAT IS ON A DAY ──
      // To come: by each task's rule. Gone: only what is known to have run (each task's last runs come with the list).
      function onDay(i, l) {
        const a = +plus(week, i), b = +plus(week, i + 1), now = Date.now(), out = [];
        for (const x of l) {
          const did = (x.runs || []).filter((r) => r.at >= a && r.at < b), from = Math.max(a, now), all = b > now ? runsOf(x, a, b, zone(), 5) : [], next = b > from ? runsOf(x, from, b, zone(), 5) : [];
          if (all.length > 4) { out.push({ x, at: from, often: true, off: !x.enabled, how: a === today ? stateOf(x) : '' }); continue; }
          if (did.length) out.push({ x, at: did[0].at, how: did[0].needs ? needs : did[0].result === 'failed' ? failed : '', ran: true });
          // (An off one shows on today too, once its time is past, so it can be found and turned on.)
          for (const t of !x.enabled && !next.length && a === today && !did.length ? all.slice(0, 1) : next) out.push({ x, at: t, off: !x.enabled, how: x.enabled && !did.length && !runsOf(x, now, t, zone(), 1).length ? stateOf(x) : '' });
        }
        return out.sort((m, n) => !!m.often - !!n.often || m.at - n.at || String(m.x.name).localeCompare(String(n.x.name)));
      }
      const oftenWords = (x) => (formOf(x.cron_expression).preset === 'hourly' ? 'Every hour' : 'Many times'), timeOf = (o) => (o.often ? oftenWords(o.x) : hm(new Date(o.at)));
      const seen = (id) => { const x = find(id), t = x && !isAlert(x) && Date.parse(x.next_run_at || x.run_once_at || ''); if (t) { week = weekOf(t); day = mid(t); paint(); } };

      /** Whether it has a day to come, however far (February 29 can be four years away, eight around 2100). */
      const toCome = (x) => Date.parse(x.run_once_at || x.next_run_at || '') > Date.now() || runsOf(x, Date.now(), Date.now() + 2930 * DAY, zone(), 1).length > 0;

      // ── WHAT IS DRAWN ──
      /** `same`: read again, so it is drawn only when something on it changed (a press on its way, and the pointer, keep what they are on). */
      function paint(same) {
        if (!wrap.isConnected) return; const h = tab === 'tasks' ? tasksHTML() : alertsHTML(); if (same && h === drawn) return; drawn = h;
        const f = D.activeElement && wrap.contains(D.activeElement) ? D.activeElement : null, id = f && f.id, caret = f && f.id === 'cdsFind' ? f.selectionStart : -1; body.querySelectorAll('.mts-day').forEach((e) => { tops[e.dataset.day] = e.scrollTop; });
        body.innerHTML = h; wire();
        if (id) { const e = D.getElementById(id); if (e) { e.focus({ preventScroll: true }); if (caret >= 0) e.setSelectionRange(caret, caret); } }
      }
      const NEW = '<button type="button" class="gls-pill is-main" id="mtsNew">New</button>', none = (t, p) => '<div class="mts-none"><b>' + t + '</b><p>' + p + '</p></div>', usedHTML = () => (d && cloud() && !d.unread ? '<p class="cds-used">' + used() + ' of ' + (d.trigger_max || 50) + ' used' + (L ? ' in the cloud' : '') + '</p>' : '');
      const tools = () => '<div class="cds-tools"><label class="cds-find">' + svg(I.find, 15) + '<input id="cdsFind" type="search" placeholder="Search" aria-label="Search ' + tab + '" autocomplete="off" value="' + esc(q) + '"></label><div class="cds-only" role="group" aria-label="Show">' + [['', 'All'], ['on', 'On'], ['off', 'Off'], ['failed', 'Failed']].map(([k, n]) => '<button type="button" id="cdsF-' + k + '" data-only="' + k + '" aria-pressed="' + (only === k) + '">' + n + '</button>').join('') + '</div>' + (wide ? usedHTML() : '') + '</div>';
      const row = (x, sub, o) => { const off = !x.enabled, k = esc(x.id); return '<li data-id="' + k + '"' + (off ? ' class="is-off"' : '') + '><button type="button" class="mts-row" id="cds-' + k + '-' + (o.at || 0) + '" data-open><span class="mts-t"><b dir="auto">' + esc(x.name) + '</b><small dir="auto">' + esc(sub + (place(x) ? ' · ' + place(x) : '')) + (o.how ? ' · ' + o.how : '') + '</small>' + (o.note ? '<small class="mts-bad" dir="auto">' + esc(o.note) + '</small>' : '') + (off ? '<span class="gls-sr-only">, off</span>' : '') + '</span></button>' + sw(!off, x.name, ' id="cdsw-' + k + '-' + (o.at || 0) + '"') + '</li>'; };
      const ul = (l) => '<ul class="mts-list">' + l.join('') + '</ul>', noMatch = () => '<p class="gls-none">No ' + tab + ' match.</p>';
      function chatRows() {
        if (!chats.length || q.trim() || only) return '';
        return '<h3 class="cds-h">' + (L ? 'From your chats</h3><p class="cds-none">Timers and watched pages a chat set up while it worked. Stop one here or in its chat.</p>' : 'In your chats</h3>') + '<ul class="mts-list">' + chats.map((c, i) => '<li><button type="button" class="mts-row" data-goto="' + esc(c.chat || '') + '"' + (c.chat ? '' : ' disabled') + '><span class="mts-t"><b dir="auto">' + esc(cut(c.prompt || c.chatTitle || 'A loop', 200)) + '</b><small dir="auto">' + esc(up(c.when || '')) + (c.next ? ' · next ' + esc(atWord(c.next)) : '') + (c.chatTitle ? ' · ' + esc(c.chatTitle) : '') + '</small></span></button>' + (c.still ? '' : '<button type="button" class="gls-pill" data-stop="' + i + '">' + (L || c.kind === 'wake' ? 'Stop' : 'Delete') + '</button>') + '</li>').join('') + '</ul>';
      }
      function tasksHTML() {
        const head = '<div class="mts-h"><h2 aria-live="polite">' + esc(range(week, phone() ? 'short' : 'long')) + '</h2>' + arrows + NEW + '</div>' + errHTML(bad), all = tasks(), l = all.filter(fits), under = [], i = Math.round((day - week) / DAY), picking = !!(only || q.trim());
        if (!d) return head + tools() + (bad ? '' : wait);
        const empty = !all.length, days = Array.from({ length: 7 }, (_, n) => onDay(n, l)), here = new Set(days.flat().map((o) => o.x.id));
        // (Under the days: one with no day to come; and, while searching or choosing, what is on other weeks.)
        const over = all.filter((x) => x.loc && x.t.completed && !here.has(x.id)), ended = !!L && L.done(), more = over.length && !picking ? '<p class="cds-more"><button type="button" class="gls-link" id="cdsDone">' + (ended ? 'Hide completed' : 'Show completed (' + over.length + ')') + '</button></p>' : ''; // (a one-time task that ran)
        for (const x of l) if (!here.has(x.id) && (picking || ended || !over.includes(x)) && (picking || !toCome(x))) under.push(x);
        const list = under.length ? '<h3 class="cds-h">' + (under.every((x) => !x.cron_expression && !x.run_once_at) ? 'No set day' : picking ? 'Not this week' : 'Nothing to come') + '</h3>' + ul(under.map((x) => row(x, when(x), { how: stateOf(x) }))) : '', last = list + more + (picking && !l.length && all.length ? noMatch() : '') + chatRows() + (old ? '<p class="cds-more"><button type="button" class="gls-link" id="cdsOld">Old cloud tasks (' + old + '): they no longer run</button></p>' : '') + (wide ? '' : usedHTML()), say0 = none('No tasks yet', !L ? 'Coder can work for you at the time you choose, with this page closed.' : 'Coder can work for you at the time you choose. A task on this computer runs while the app is open' + (cloud() ? ', one in the cloud always.' : '.'));
        if (wide) return head + tools() + weekHTML(week, today, (n, k) => days[n].map((o, m) => '<button type="button" class="mts-it' + (o.off ? ' is-off' : '') + '" id="cds-' + k + '-' + m + '-' + esc(o.x.id) + '" data-id="' + esc(o.x.id) + '" aria-label="' + esc(o.x.name + ', ' + timeOf(o) + (place(o.x) ? ', ' + place(o.x) : '') + (o.off ? ', off' : '') + (o.how === failed ? ', failed' : o.how ? ', needs your answer' : '')) + '"><b dir="auto">' + esc(o.x.name) + '</b><span>' + (o.off ? 'Off' : esc(timeOf(o))) + '</span>' + (place(o.x) ? '<span>' + place(o.x) + '</span>' : '') + o.how + '</button>'), empty ? say0 : '', empty) + last;
        return head + tools() + daysHTML(week, today, i) + (empty ? '<div class="mts-line"></div>' + say0 : days[i].length ? ul(days[i].map((o) => row(o.x, timeOf(o), { how: o.how, at: o.at }))) : '<div class="mts-line"></div><p class="gls-none">Nothing on this day.</p>') + last;
      }
      function alertsHTML() {
        const all = d ? alerts() : [], l = all.filter(fits), n = all.length, may = !!d && d.alerts_ready !== false, head = '<div class="mts-h is-alerts"><h2>' + (n ? n + (n === 1 ? ' alert' : ' alerts') : '') + '</h2>' + (may ? NEW : '') + '</div>' + errHTML(bad) + (d && n && !may ? '<p class="cds-none">New alerts can’t be made for now. Try again later.</p>' : ''); if (!d) return head + tools() + (bad ? '' : wait);
        const note = (x) => (!x.enabled ? '' : x.trouble || (x.rest && x.rest.why) || '');
        return head + tools() + (!n && d.alerts_ready === false ? '<div class="mts-line"></div>' + none('Alerts are not ready yet', 'Coder can’t keep alerts here for now. Try again later.') : !n ? '<div class="mts-line"></div>' + none('No alerts yet', 'Coder can start by itself when something happens on GitHub or in one of your connectors.') : l.length ? ul(l.sort((a, b) => !!b.enabled - !!a.enabled || (Number(b.at) || Date.parse(b.created_at) || 0) - (Number(a.at) || Date.parse(a.created_at) || 0)).map((x) => row(x, starts(x), { how: stateOf(x), note: note(x) }))) : '<div class="mts-line"></div>' + noMatch()) + (wide ? '' : usedHTML());
      }
      async function flip(x, to) { if (busy.has(x.id)) return ''; busy.add(x.id); const r = await DO.onOff(x, to); busy.delete(x.id); if (take(r)) { tell.textContent = x.name + (to ? ' is on' : ' is off'); return ''; } if (r.status === 404) await load(); return say(r, FAIL); }
      const goChat = (id) => { [...D.querySelectorAll('.gls-veil .gls-x')].reverse().forEach((b) => b.click()); window.CoderPage.close(); openProject(id); };
      function wire() {
        const $ = (s) => body.querySelector(s), by = (s, f) => { const e = $(s); if (e) e.onclick = f; }, move = (n) => { week = plus(week, n); day = plus(day, n); paint(); };
        by('#cdsDone', () => { L.doneSet(!L.done()); paint(); }); by('#cdsOld', () => L.showOld()); by('#mtsNew', () => (tab === 'tasks' ? taskForm(null) : alertForm(null))); by('#mtsPrev', () => move(-7)); by('#mtsNext', () => move(7));
        const f = $('#cdsFind'); f.oninput = () => { q = f.value; paint(); }; body.querySelectorAll('[data-only]').forEach((b) => { b.onclick = () => { only = b.dataset.only; paint(); }; });
        body.querySelectorAll('.mts-days button').forEach((b) => { b.onclick = () => { day = plus(week, Number(b.dataset.n)); paint(); }; }); body.querySelectorAll('.mts-it').forEach((b) => { b.onclick = () => opened(b.dataset.id); });
        body.querySelectorAll('li[data-id]').forEach((li) => { li.querySelector('[data-open]').onclick = () => opened(li.dataset.id); const s = li.querySelector('.mts-sw'); s.onclick = async () => { s.setAttribute('aria-busy', 'true'); const t = await flip(find(li.dataset.id), s.getAttribute('aria-checked') !== 'true'); if (t) { bad = t; paint(); } }; });
        body.querySelectorAll('[data-goto]').forEach((b) => { b.onclick = () => goChat(b.dataset.goto); });
        body.querySelectorAll('[data-stop]').forEach((b) => { b.onclick = async () => { const c = chats[Number(b.dataset.stop)], w = c.kind === 'wake', at = c.chatTitle || 'its chat'; if (L) { if (!(await ask('Stop this?', '“' + cut(c.prompt, 80) + '” in “' + at + '” will not go on.', 'Stop'))) return; const t = await L.stop(c.key); await load(); if (t) { bad = t; paint(); } return; } if (!(await ask(w ? 'Stop this loop?' : 'Delete this scheduled prompt?', w ? 'The loop in “' + at + '” will not go on.' : 'It will not run again in “' + at + '”.', w ? 'Stop' : 'Delete'))) return; const r = await ASK.stopChat(c); if (r.status !== 200) { bad = say(r, FAIL); return paint(); } load(); }; });
        fades(body, tops);
      }

      // ── OPENED ──
      const STATE = { failed: 1, started: 'Started', waiting: 'Waiting for you', done: 'Done' };
      const runOf = (r, a) => (a ? { at: r.at, chat: r.chat, how: STATE[r.state] || 'Done', bad: r.state === 'failed', why: r.what } : { at: r.at || Date.parse(r.started_at), chat: r.chat || r.session_id, bad: /failed/i.test(r.result || r.status || ''), ok: !('tag' in r) && !r.needs && !/failed|skipped/i.test(r.result || r.status || ''), how: r.now ? 'Running now' : /cancel/i.test(r.status || '') ? 'Cancelled' : /skipped/i.test(r.result || r.status || '') ? 'Skipped' : r.needs ? ('tag' in r ? 'Needs your answer' : 'Waiting for you') : 'Done', why: r.why, tag: r.tag, asks: r.asks });
      const runRows = (l) => { const name = (t) => dated(t, true), many = (t) => l.filter((e) => name(e.at) === name(t)).length > 1; return l.map((e) => '<button type="button"' + (/^(Running now|Started)$/.test(e.how) ? ' data-going' : '') + (e.chat ? ' data-chat="' + esc(e.chat) + '"' : ' disabled') + '><span>' + esc(name(e.at)) + (many(e.at) ? ', ' + esc(hm(new Date(e.at))) : '') + (e.tag ? ' · ' + e.tag : '') + (e.why ? '<em dir="auto">' + esc(e.why) + '</em>' : '') + '</span>' + (e.bad ? failed : '<small>' + e.how + '</small>') + svg(ICONS.RIGHT, 14, 2) + '</button>' + (e.asks && e.asks.length ? '<div class="cds-asks"><b>' + esc(L.SKIPPED) + '</b><ul>' + e.asks.map((y) => '<li>' + esc(y) + '</li>').join('') + '</ul></div>' : '')).join(''); };
      function opened(id) {
        const x = find(id); if (!x) return; const a = isAlert(x) || !!x.al, box = (l, v) => '<h3 class="mts-l">' + l + '</h3><p class="mts-v" dir="auto">' + v + '</p>', who = !x.loc && S.github && S.github.login, made = Number(x.at) || Date.parse(x.created_at || ''), FEW = 3, t = x.loc ? x.t : null, gh = !!t && L.gh(t);
        let runs = (x.runs || []).map((r) => runOf(r, x.al)), next = '', full = false, most = 30; const total = () => (x.al ? runs.length : Math.max(runs.length, (x.run_counts || {}).total || 0));
        const w = dialog(x.name, tall('<div class="mts-who"><div><h2 dir="auto">' + esc(x.name) + '</h2><small class="cds-next"></small></div><span class="mts-sws"></span></div><p class="gls-err" role="alert" hidden></p><p class="mts-bad mts-note" hidden></p>' + (x.al ? '' : '<button type="button" class="gls-pill is-main is-wide cds-run" data-run>' + svg(I.play, 15) + 'Run now</button>') +
          box('Instructions', esc(words(x))) + box(a ? 'What starts it' : 'When', esc(a ? starts(x) : when(x)) + (gh ? '<small>GitHub events start alerts in the cloud now, not tasks on this computer. Run now still works, and Change can give it a time.</small>' : t && t.enabled && L.delay(t) ? '<small>It ' + esc(L.delay(t)) + ', so that tasks don’t all start at the same moment.</small>' : '')) + (gh && cloud() ? '<button type="button" class="gls-pill cds-toalert" data-toalert>Make it an alert</button>' : '') + (!a && (x.hooks || []).length ? box('Also starts', esc(x.hooks.map(hookWords).join('. '))) : '') + (x.al && !x.instant ? box('Check every', everyName(x.minutes)) : '') + (x.al || x.notifyOn === false || x.notify ? box('Notify me', esc(notifyWords(x))) : '') + (t && Array.isArray(t.connectors) ? box('Connectors', esc(t.connectors.map((n) => n.replace(/^(account|local):/, '').replace(/^plugin:[^:]*:/, '')).join(', ') || 'None')) : '') +
          box('Runs with', (repoOf(x) ? esc(repoOf(x)) + ' · ' : '') + esc((t ? L.modeName(t.mode) : ({ auto: 'Auto', plan: 'Plan' })[x.mode] || 'Manual') + ' · ' + modelName(x.model) + ' · ' + effortName(x) + (t && t.worktree ? ' · Worktree' : '') + (t && t.onAsk === 'skip' ? ' · Skips steps that need your OK' : ''))) + (t ? box('Folder', '<code dir="ltr">' + esc(t.folder) + '</code>' + (t.worktree ? '<small>Each run works in its own Git worktree of this folder.</small>' : '')) + '<div class="cds-allowed"></div>' : '') + '<div class="cds-recents"></div>' + (t && t.file ? box('Task file', '<code dir="ltr">' + esc(t.file) + '</code>') : '') + (made ? '<p class="cds-made">Created ' + (who ? 'by ' + esc(who) + ', ' : '') + dated(made) + '</p>' : '')), 'mts-open'), $ = (s) => w.box.querySelector(s), close = $('.gls-x');
        close.classList.add('mts-o'); $('.gls-dh b').remove(); close.insertAdjacentHTML('beforebegin', round('edit', 'Change', svg(I.pen, 17)) + round('copy', 'Duplicate', svg(I.copy, 17)) + round('del', 'Delete', svg(I.bin, 17)));
        const state = () => {
          const y = find(id); if (!y) return; const s = $('.mts-sws'), f = s.contains(D.activeElement), at = Date.parse(y.next_run_at || ''), n = !y.enabled ? '' : y.trouble || (y.rest && y.rest.why) || String(y.history_warning || '').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (m) => atWord(Date.parse(m)));
          if (run) { const now = !!t && !!y.t.running; run.disabled = now; run.lastChild.textContent = now ? 'Running…' : 'Run now'; } if (!gh) s.innerHTML = sw(y.enabled, y.name); if (!gh) s.firstChild.onclick = async () => { const b = s.firstChild; b.setAttribute('aria-busy', 'true'); w.err(await flip(y, b.getAttribute('aria-checked') !== 'true')); if (w.box.isConnected) state(); }; if (f && !gh) s.firstChild.focus();
          $('.cds-next').textContent = a ? (y.enabled && y.checked ? 'Looked ' + atWord(y.checked) : '') : !y.enabled ? (y.loc && y.t.ended ? 'Done: it ' + y.t.ended : y.ended_reason === 'run_once_fired' ? 'Done: it ran once' : '') : at ? 'Next: ' + atWord(at) : y.cron_expression || y.run_once_at ? 'Nothing to come' : ''; $('.mts-note').textContent = n; $('.mts-note').hidden = !n;
        };
        // WHAT BECAME OF A CLOUD TASK'S RUN (2026-12-30): the list says only that it started. Its chat, in the page's own list, says whether it is
        // running or broke off; the runs as the server lists them say which chats are archived or gone (Cancelled) and why one did not start.
        const said = new Map(), became = (r) => {
          if (t || x.al) return r; const m = said.get(r.at), c = r.chat && S.projects.find((y) => y.id === r.chat); if (!r.ok) return { ...r, why: r.why || (m && m.why) };
          if (c ? c.archived : m && /cancel/i.test(m.status || '')) return { ...r, how: 'Cancelled' }; return !c ? (m || Date.now() - r.at > 12e4 ? r : { ...r, how: 'Started' }) : c.status === 'running' ? { ...r, how: 'Running now' } : c.status === 'failed' ? { ...r, bad: true } : r;
        };
        const learn = async () => { if (t || x.al || !runs.length) return; const [r] = await Promise.all([ASK.runs(id), U.chats ? U.chats() : null]); if (!w.box.isConnected) return; if (r.status === 200 && r.data) for (const e of r.data.data || []) said.set(Date.parse(e.started_at), e); recents(); };
        const recents = () => {
          const l = (full ? (t ? runs.slice(0, most) : runs) : runs.slice(0, FEW)).map(became), more = full ? (t ? runs.length > most : !!next) : total() > l.length;
          $('.cds-recents').innerHTML = '<h3 class="mts-l">Recents</h3>' + (l.length ? '<div class="mts-rec">' + runRows(l) + (more ? '<button type="button" class="cds-all" data-all>' + (full ? 'Show more' : 'Show all ' + total() + ' runs') + '</button>' : '') + '</div>' : '<p class="cds-none">It has not run yet.</p>');
          w.box.querySelectorAll('[data-chat]').forEach((b) => { b.onclick = () => goChat(b.dataset.chat); });
          const b = $('[data-all]'); if (b) b.onclick = async () => {
            if (x.al || t) { if (full) most += 50; full = true; return recents(); } b.disabled = true; const r = await ASK.runs(id, full ? next : ''); if (r.status !== 200 || !r.data) { b.disabled = false; return w.err(say(r, 'The runs could not be read.')); }
            const n = full ? runs.length : 0; const got = r.data.data || [], had = new Set(full ? runs.map((e) => e.at) : []); for (const e of got) said.set(Date.parse(e.started_at), e); runs = (full ? runs : []).concat(got.map((e) => runOf(e, false)).filter((e) => !had.has(e.at))); full = true; next = r.data.has_more ? r.data.next_cursor : ''; recents(); const e = w.box.querySelectorAll('.mts-rec button')[n]; if (e) e.focus();
          };
        };
        /** What its runs may do without asking: kept for the folder, each with Remove. */
        const allowed = () => { const b = $('.cds-allowed'), y = find(id); if (!b || !y) return; const l = y.t.allowed || []; b.innerHTML = '<h3 class="mts-l">Always allowed in ' + esc(L.last(y.t.allowedFolder || y.t.folder)) + '</h3>' + (l.length ? '<ul class="cds-rules">' + l.map((r, i) => '<li><code dir="ltr">' + esc(r) + '</code><button type="button" class="gls-link" data-rule="' + i + '" aria-label="' + esc('Remove ' + r) + '">Remove</button></li>').join('') + '</ul>' : '<p class="cds-none">Nothing yet. What you choose Always allow for in a run of a task in this folder is kept here.</p>'); b.querySelectorAll('[data-rule]').forEach((e) => { e.onclick = async () => { const r = await here(() => L.revoke(y.t.name, l[Number(e.dataset.rule)])); w.err(r.status === 200 ? '' : say(r, FAIL)); allowed(); }; }); };
        const run = $('[data-run]'); state(); recents(); if (t) allowed(); learn();
        // (Kept up to date while it is open: its run starts, asks and ends, and another device turns it off, changes it or deletes it.)
        const all = (y) => JSON.stringify(y.t || y), shape = (y) => JSON.stringify([y.name, words(y), isAlert(y) || y.al ? starts(y) : when(y), y.hooks, y.minutes, notifyWords(y), repoOf(y), y.connectors, y.mode, y.model, y.effort, y.t && [y.t.folder, y.t.worktree, y.t.onAsk, y.t.connectors]]), shown = shape(x); let was = all(x);
        live = () => {
          if (!w.box.isConnected) { live = null; return; } const y = find(id); if (!y) { live = null; return w.close(); } if (shape(y) !== shown) { live = null; w.close(); return opened(id); }
          const going = !!w.box.querySelector('[data-going]'); if (all(y) !== was) { was = all(y); const n = (y.runs || []).map((e) => runOf(e, y.al)), end = n.length ? n[n.length - 1].at : Infinity; runs = full && !t && !y.al ? [...n, ...runs.filter((e) => e.at < end)] : n; x.run_counts = y.run_counts; state(); recents(); if (t) allowed(); learn(); } else if (going) learn();
        };
        const mk = $('[data-toalert]'); if (mk) mk.onclick = () => { w.close(); alertForm(null, { al: true, fresh: true, name: x.name, instructions: (hookWords({ source: 'github', events: t.schedule.events, repo: t.schedule.repo }) + ': ' + x.prompt).slice(0, MOST).replace(/[\uD800-\uDBFF]$/, ''), connectors: ['github'], repo: t.schedule.repo || '', model: x.model, effort: x.effort, mode: x.mode === 'acceptEdits' ? 'default' : x.mode, minutes: 15 }); };
        if (run) run.onclick = async () => { run.disabled = true; const r = await DO.run(x); run.disabled = false; if (!take(r)) return w.err(say(r, FAIL)); w.err(''); tell.textContent = x.name + ' has started'; const y = find(id); if (y) { runs = (y.runs || []).map((e) => runOf(e, false)); x.run_counts = y.run_counts; full = false; } state(); recents(); learn(); };
        $('[data-edit]').onclick = () => { const y = find(id) || x; w.close(); if (y.al) alertForm(y); else if (y.loc) localForm(y); else taskForm(y); };
        $('[data-copy]').onclick = async () => { if (x.al) { w.close(); return alertForm(null, x); } if (t) { w.close(); return localForm(null, { ...x, name: copied(x.name, 60), from: t }); } const b = $('[data-copy]'); if (b.disabled) return; b.disabled = true; const r = await ASK.copy(id); b.disabled = false; if (!take(r)) return w.err(say(r, FAIL)); w.close(); if (r.data.created) { seen(r.data.created); opened(r.data.created); } };
        $('[data-del]').onclick = async () => { if (!(await ask('Delete “' + x.name + '”?', a ? 'The alert is deleted and will not start again.' : t ? 'Its chats are archived, not deleted. Its folder stays on disk at ' + String(t.file || '').replace(/[\\/]SKILL\.md$/, '') + '; delete that yourself to remove it.' : 'The task is deleted and will not run again.', 'Delete'))) return; const r = await DO.remove(x); if (!take(r)) return w.err(say(r, FAIL)); w.close(); tell.textContent = x.name + ' was deleted'; const n = D.getElementById('mtsNew'); if (n) n.focus(); };
        close.focus();
      }

      // ── NEW, AND CHANGED ──
      const opt = (v, n, on) => '<option value="' + esc(v) + '"' + (on ? ' selected' : '') + '>' + esc(n) + '</option>', NAME = 80, MOST = 4000;
      const MODES = [['auto', 'Auto'], ['default', 'Manual'], ['plan', 'Plan']];
      /** The repository on GitHub's line: all of them, or one. The list comes after the window is there. */
      const repoOf = (x) => (x && (x.repo || (Array.isArray(x.repos) && x.repos.length === 1 ? x.repos[0] : ''))) || '', side = (now) => '<select id="cdsRepo" aria-label="Repository">' + opt('', 'All repositories', !now) + (now ? opt(now, now, true) : '') + '</select>';
      const fill = async (s) => { if (!s) return; const l = await repos().catch(() => []), was = s.value; if (!s.isConnected) return; s.insertAdjacentHTML('beforeend', l.filter((r) => ![...s.options].some((o) => o.value === r)).map((r) => opt(r, r)).join('')); s.value = was; };
      const plugins = () => '<p class="cds-none">No connectors yet. <button type="button" class="gls-link" data-plugins>Open Plugins</button></p>';
      /** The windows' common part: a name, the instructions with the model and effort in their box, the connectors, `more`, and Cancel and the button. */
      function form(title, x, o) {
        // (The first model is the default: what is saved without one goes on with it.)
        const ms = models(), m0 = x && x.model === ms[0].id ? x.model : '', list = [[m0, ms[0].name], ...ms.slice(1).map((m) => [m.id, m.name])]; if (x && x.model && !ms.some((m) => m.id === x.model)) list.push([x.model, 'Unavailable model']);
        const mode0 = x ? x.mode || 'default' : S.autoOff ? 'default' : 'auto'; // (one from before goes on in Manual)
        const w = dialog(title, tall((o.top || '') + '<label class="gls-l" for="cdsName">Name</label><input id="cdsName" class="gls-in" autocomplete="off" placeholder="' + o.name + '" value="' + esc(x ? x.name : '') + '"' + (o.fixed ? ' disabled' : '') + '>' + (o.after || '') + '<label class="gls-l" for="cdsWords">Instructions</label><div class="mts-ibox"><textarea id="cdsWords" rows="2" placeholder="' + esc(o.words) + '">' + esc(x ? words(x) : '') + '</textarea><div><select id="cdsMode" aria-label="Mode">' + [...MODES.filter((m) => m[0] !== 'auto' || !S.autoOff || mode0 === 'auto'), ...(o.modes || []).filter((m) => m[0] === mode0 && !MODES.some((y) => y[0] === m[0]))].map((m) => opt(m[0], m[1], m[0] === mode0)).join('') + '</select><select id="cdsModel" aria-label="Model">' + list.map((m) => opt(m[0], m[1], x && x.model === m[0])).join('') + '</select><select id="cdsEffort" aria-label="Effort"></select></div></div><div class="cds-cons"></div>' + o.more, '<p class="gls-err" role="alert" hidden></p><div class="cds-foot"><button type="button" class="gls-pill" data-no>Cancel</button><button type="submit" class="gls-pill is-main">' + (o.go || 'Create') + '</button></div>'), 'mts-form is-kept'), $ = (s) => w.box.querySelector(s);
        const effort = (v) => { const l = efforts($('#cdsModel').value), was = v || $('#cdsEffort').value, on = l.some((e) => e[0] === was) ? was : ms[0].effort; $('#cdsEffort').innerHTML = l.map((e) => opt(e[0], e[1] + ' effort', e[0] === on)).join(''); }; effort((x && x.effort) || ms[0].effort || 'low'); $('#cdsModel').onchange = () => effort();
        const con = o.items ? pickMany($('.cds-cons'), 'Connectors', o.items, o.value, plugins(), o.picked) : { value: () => 'all', shown: () => [], changed: () => false }, link = $('[data-plugins]'); if (link) link.onclick = () => { w.close(); connectors(); };
        grow($('#cdsWords')); $('[data-no]').onclick = w.close; w.box.addEventListener('input', () => { w.err(''); asked(w.box, null, ''); }); let going = false;
        const stop = (t, at) => { w.err(t); const e = at && $(at); if (e) e.focus(); return null; };
        w.box.onsubmit = async (e) => {
          e.preventDefault(); if (going) return; const v = { name: $('#cdsName').value.trim(), words: $('#cdsWords').value.trim(), model: $('#cdsModel').value, effort: $('#cdsEffort').value, mode: $('#cdsMode').value, repo: con.shown().includes('github') || (con.shown() === 'all' && $('#cdsRepo')) ? $('#cdsRepo').value : '', con };
          if (!v.words) return stop('Say what it should do.', '#cdsWords'); if (v.name.length > (o.nameMost || NAME)) return stop(tooLong(v.name, o.nameMost || NAME), '#cdsName'); if (o.most && v.words.length > o.most) return stop(tooLong(v.words, o.most), '#cdsWords');
          const b = o.read(v, stop, $); if (!b) return; const go = $('[type="submit"]'), was = go.textContent; going = true; w.err(''); go.disabled = true; if (o.reads) go.textContent = 'Checking…';
          const r = await b(); going = false; if (r.status === 200) return; go.disabled = false; go.textContent = was; const t = say(r, FAIL); if (o.reads && r.status === 400) asked(w.box, $('#cdsWords'), t); else w.err(t);
        };
        fill($('#cdsRepo')); $(o.fixed ? '#cdsWords' : '#cdsName').focus(); return { ...w, $, con };
      }

      const PRESETS = [['once', 'Once'], ['hourly', 'Hourly'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['custom', 'Custom'], ['none', 'Only with Run now']], TIMED = ['daily', 'weekdays', 'weekly', 'monthly'];
      const local = (ms) => { const t = new Date(ms); return t.getFullYear() + '-' + two(t.getMonth() + 1) + '-' + two(t.getDate()) + 'T' + two(t.getHours()) + ':' + two(t.getMinutes()); };
      const soon = () => local(new Date().setMinutes(0, 0, 0) + 36e5); // (the next full hour)
      const rnd = (at, l, i) => '<button type="button" class="cds-rnd" ' + at + ' aria-label="' + l + '">' + svg(i, 17, 1.9) + '</button>';
      /** How often and when, drawn in `.cds-when` from `t` (formOf) and kept in it: answers keep(), which reads the boxes. `x`: the one being changed. */
      function whenBox(w, t, x) {
        const $ = w.$, keep = () => { const b = $('.cds-when'), v = (s) => { const e = b.querySelector(s); return e && e.value; }; if (v('#cdsOften')) t.preset = v('#cdsOften'); const l = [...b.querySelectorAll('input[type="time"]')]; if (l.length) t.times = l.map((e) => e.value); if (v('#cdsAt') !== null) t.at = v('#cdsAt'); if (v('#cdsCron') !== null) t.cron = v('#cdsCron'); if (v('#cdsDay')) t.day = Number(v('#cdsDay')); const c = b.querySelectorAll('.gls-days input'); if (c.length) t.days = [...c].filter((e) => e.checked).map((e) => Number(e.value)); };
        const time = (v, k) => '<input type="time" class="gls-in" aria-label="' + (k ? 'Time ' + (k + 1) : 'Time') + '" value="' + esc(v) + '">';
        const times = () => {
          const b = $('.cds-when'), p = t.preset, on = TIMED.includes(p);
          b.innerHTML = '<div class="cds-line"><select id="cdsOften" class="gls-in">' + PRESETS.map((k) => opt(k[0], k[1], k[0] === p)).join('') + '</select>' + (on ? time(t.times[0], 0) + rnd('data-more', 'Add a time', I.plus) : p === 'once' ? '<input id="cdsAt" type="datetime-local" class="gls-in" max="9999-12-31T23:59" aria-label="Date and time" value="' + esc(t.at) + '">' : p === 'custom' ? '<input id="cdsCron" class="gls-in" aria-label="Cron expression" autocomplete="off" spellcheck="false" placeholder="0 9 * * 1-5" value="' + esc(t.cron) + '">' : '') + '</div>' +
            (on ? t.times.slice(1).map((v, k) => '<div class="cds-line is-more"><span></span>' + time(v, k + 1) + rnd('data-less="' + (k + 1) + '"', 'Remove this time', I.x) + '</div>').join('') : '') + (p === 'monthly' ? '<select id="cdsDay" class="gls-in cds-day" aria-label="Day of the month">' + Array.from({ length: 28 }, (_, k) => opt(k + 1, 'Day ' + (k + 1), t.day === k + 1)).join('') + '</select>' : '') +
            (p === 'weekly' ? '<fieldset class="gls-days"><legend class="gls-sr-only">Days</legend>' + [1, 2, 3, 4, 5, 6, 0].map((k) => '<label><input type="checkbox" value="' + k + '"' + (t.days.includes(k) ? ' checked' : '') + '><span>' + NAMES[k].slice(0, 3) + '</span></label>').join('') + '</fieldset>' : '') + (x && p !== 'once' && p !== 'none' && elsewhere(x) ? '<p class="cds-none">In ' + esc(elsewhere(x).slice(2, -1)) + '.</p>' : '');
          $('#cdsOften').onchange = () => { keep(); if (!(x && x.run_once_at) && !(new Date(t.at) > new Date())) t.at = soon(); times(); $('#cdsOften').focus(); }; const m = $('[data-more]'); if (m) m.onclick = () => { keep(); const [h, mi] = t.times[t.times.length - 1].split(':').map(Number); t.times.push(two(((h || 0) + 1) % 24) + ':' + two(mi || 0)); times(); const l = b.querySelectorAll('input[type="time"]'), e = l[l.length - 1]; e.focus(); e.scrollIntoView({ block: 'nearest' }); };
          b.querySelectorAll('[data-less]').forEach((e) => { e.onclick = () => { keep(); t.times.splice(Number(e.dataset.less), 1); times(); $('[data-more]').focus(); }; });
        };
        times(); return keep;
      }
      /** The two sides of a new task. In the desktop app both work: what was typed goes along to the other. */
      const seg = (at) => '<div class="cds-seg" role="radiogroup" aria-label="Where it runs"><label><input type="radio" name="cdsWhere" value="local"' + (at === 'local' ? ' checked' : '') + '><span>Local</span></label><label><input type="radio" name="cdsWhere" value="cloud"' + (at === 'cloud' ? ' checked' : '') + '><span>Cloud</span></label></div>';
      const otherSide = (w, keep, t, to) => w.box.querySelectorAll('[name="cdsWhere"]').forEach((e) => { e.onchange = () => { keep(); const g = (s) => { const y = w.$(s); return y ? y.value : ''; }, on = w.$('#mtsNotifyOn'), was = { name: g('#cdsName'), prompt: g('#cdsWords'), model: g('#cdsModel'), effort: g('#cdsEffort'), mode: g('#cdsMode'), notifyOn: on ? on.getAttribute('aria-checked') === 'true' : true, notify: g('#mtsNotify'), when: { ...t }, typed: !!w.box.querySelector('.is-typed') }; w.close(); const n = to(null, was); if (was.typed) n.$('#cdsName').classList.add('is-typed'); n.$('[name="cdsWhere"]:checked').focus(); }; });
      /** A task, or an alert made before with GitHub's events or a web address: those stay as they are, and can be taken off. `like`: what was typed on the other side. */
      function taskForm(x, like) {
        if (!x && L && !like) return localForm(null);
        const a = !!x && isAlert(x), hooks = x ? [...(x.hooks || [])] : [], dropped = [], t = like ? { ...like.when } : !x ? formOf('0 9 * * *') : x.cron_expression ? formOf(x.cron_expression) : { ...formOf('0 9 * * *'), preset: x.run_once_at ? 'once' : 'none' };
        const cron0 = x && x.cron_expression ? cronOf(t).cron : '', once0 = x && x.run_once_at ? local(Date.parse(x.run_once_at)) : '', onceAt = once0 || soon(), repo0 = repoOf(x), was0 = x && Array.isArray(x.connectors) ? x.connectors : 'all', was = was0 !== 'all' && (repo0 || (x && x.github === true)) && !was0.includes('github') ? ['github', ...was0] : was0; // (one with a repository works on GitHub)
        const items = reach().map((c) => ({ id: c.id === 'github' ? 'github' : c.name, name: c.name, pic: c.id === 'github' ? GH : logo(c.name), off: c.id === 'github' && c.ok === false && !repo0, why: c.id === 'github' ? c.why : '', side: c.id === 'github' && (c.ok !== false || repo0) ? side(repo0) : '' })); if (was !== 'all') for (const n of was) if (!items.some((c) => c.id.toLowerCase() === String(n).toLowerCase())) items.push({ id: n, name: n, pic: logo(n) }); az(items); // (turned off, or signed out of, since)
        const often = '<label class="gls-l" for="cdsOften">How often</label><div class="cds-when"></div>', envs = (d && d.environments) || [], env0 = (x && x.environment_id && x.environment_id !== 'default' && x.environment_id) || '', place = !a && (envs.length > 1 || env0) ? '<label class="gls-l" for="cdsEnv">Environment</label><select id="cdsEnv" class="gls-in">' + envs.map((e) => opt(e.isDefault ? '' : e.id, e.name, (e.isDefault ? '' : e.id) === env0)).join('') + (env0 && !envs.some((e) => e.id === env0) ? opt(env0, 'Unavailable environment', true) : '') + '</select>' : '', other = hooks.length ? '<h3 class="gls-l">' + (a ? 'What starts it' : 'What else starts it') + '</h3><div class="cds-hooks"></div>' : '', adv = a ? often : other + place;
        const w = form((x ? 'Change ' : 'New ') + (a ? 'alert' : 'task'), x || like, { top: x || phone() ? '' : L ? seg('cloud') : '<div class="cds-seg" role="radiogroup" aria-label="Where it runs"><label><input type="radio" name="cdsWhere" value="local" disabled aria-describedby="cdsNoLocal"><span>Local</span></label><label><input type="radio" name="cdsWhere" value="cloud" checked><span>Cloud</span></label></div><p class="cds-none cds-nolocal" id="cdsNoLocal">Local works only in the desktop app</p>', go: x ? 'Save' : 'Create', name: 'Daily briefing', words: 'Look at every open pull request and tell me which ones need me.', items, value: was === 'all' ? was : was.map((n) => (items.find((c) => c.id.toLowerCase() === String(n).toLowerCase()) || { id: n }).id),
          more: (a ? other : often) + notifyHTML(x || like) + (adv ? '<button type="button" class="mts-more" aria-expanded="false" aria-controls="cdsAdv">Advanced settings' + svg(ICONS.DOWN, 14, 2) + '</button><div id="cdsAdv" hidden>' + adv + '</div>' : ''),
          read: (v, stop, $) => {
            keep(); const n = told(); if (n.error) return stop(n.error, '#mtsNotify'); const c = TIMED.includes(t.preset) || t.preset === 'custom' || t.preset === 'hourly' ? cronOf(t) : { cron: null }, o = { name: v.name, prompt: v.words }; if (c.error) return stop(c.error, '.cds-when input'); if (t.preset === 'custom' && !c.cron) return stop('Give the times as a cron expression, like 0 9 * * 1-5.', '#cdsCron');
            const other = t.preset === 'once' && (!once0 || t.at !== once0), single = other ? new Date(t.at).getTime() : 0; if (other && !(single > Date.now())) return stop('Choose a time that is still to come.', '#cdsAt');
            const at = single ? { run_once_at: new Date(single).toISOString() } : t.preset === 'once' ? {} : c.cron !== (cron0 || null) || (once0 && !c.cron) ? { cron_expression: c.cron } : {};
            // (A new one: "all", or a list that may hold GitHub, with no `repo` for all of them. A change says only what was changed.)
            if (!x) Object.assign(o, { timezone: zone(), cron_expression: null, ...at, connectors: v.con.value(), mode: v.mode, effort: v.effort, ...n, ...(v.repo ? { repo: v.repo } : {}), ...(v.model ? { model: v.model } : {}) }); else { Object.assign(o, at, { model: v.model || null, effort: v.effort }); if (v.con.changed()) o.connectors = v.con.value(); if (v.repo !== repo0) o.repo = v.repo; if (v.mode !== (x.mode || 'default')) o.mode = v.mode; if (n.notifyOn !== (x.notifyOn !== false)) o.notifyOn = n.notifyOn; if (n.notify !== (x.notify || '')) o.notify = n.notify; }
            const env = place ? $('#cdsEnv').value : env0; if (env !== env0) o.environment_id = env || null;
            return async () => { let r = x ? await ASK.update(x.id, o) : await ASK.create(o); if (r.status !== 200) return r; for (const h of dropped) { const y = await ASK.unhook(x.id, h); if (y.status === 200) r = { ...y, data: { ...y.data, created: r.data.created } }; else { bad = say(y, 'One of the things that start it could not be taken off.'); } } const err = bad; take(r); w.close(); const id = x ? x.id : r.data.created; if (!a && id && (!x || at.cron_expression || at.run_once_at)) seen(id); if (err && dropped.length) { bad = err; paint(); } tell.textContent = x ? 'Saved' : 'Created'; return r; };
          } }), $ = w.$, told = notify(w.box); t.at = (like && t.at) || onceAt; const keep = whenBox(w, t, x); if (L && !x) otherSide(w, keep, t, localForm);
        const rows = () => {
          const b = $('.cds-hooks'); if (!b) return;
          b.innerHTML = hooks.map((h, i) => '<div class="cds-hook" data-i="' + i + '"><p>' + esc(hookWords(h)) + (h.source === 'github' ? '' : '<small dir="ltr">' + esc(h.url || '') + '</small>') + '</p>' + (h.source === 'github' ? '' : h.hasToken ? '<button type="button" class="gls-link" data-token>New token</button><button type="button" class="gls-link" data-untoken>Delete token</button>' : '<button type="button" class="gls-link" data-token>Make a token</button>') + (h.source !== 'github' && h.hasToken ? '' : rnd('data-off', 'Remove', I.x)) + '</div>').join('') || '<p class="cds-none">Nothing: it runs only with Run now.</p>';
          b.querySelectorAll('.cds-hook').forEach((e) => {
            const i = Number(e.dataset.i), h = hooks[i], $e = (s) => e.querySelector(s), on = (s, f) => { if ($e(s)) $e(s).onclick = f; }; on('[data-off]', () => { dropped.push(h.id); hooks.splice(i, 1); rows(); w.box.classList.add('is-typed'); });
            on('[data-token]', async () => { if (h.hasToken && !(await ask('Make a new token?', 'The one before stops working.', 'New token'))) return; const r = await ASK.token(x.id, h.id); if (!take(r)) return w.err(say(r, FAIL)); h.hasToken = true; rows(); if (r.data.token) await askText('Token made', 'Copy it now: it is shown once and cannot be read again. Send it as Authorization: Bearer <token>.', 'Done', r.data.token, { max: 200 }); });
            on('[data-untoken]', async () => { if (!(await ask('Delete the token?', 'The web address and its token stop working.', 'Delete token'))) return; const r = await ASK.unhook(x.id, h.id); if (!take(r)) return w.err(say(r, FAIL)); hooks.splice(i, 1); rows(); });
          });
        };
        rows(); const m = $('.mts-more'); if (m) m.onclick = () => { const y = $('#cdsAdv').hidden; $('#cdsAdv').hidden = !y; m.setAttribute('aria-expanded', y); if (y) $('#cdsAdv').scrollIntoView({ block: 'nearest' }); }; return w;
      }
      /** A task on this computer: a folder's, so there is no GitHub in its list. `like`: what was typed on the cloud side, or the one it is a copy of (`from`). */
      function localForm(x, like) {
        const t0 = x ? x.t : (like && like.from) || null, once0 = x && x.run_once_at ? local(x.t.schedule.at) : '', cronOld = (x || like || {}).cron_expression || '', cron0 = x && cronOld ? cronOf(formOf(cronOld)).cron : '';
        const t = like && like.when ? { ...like.when } : cronOld ? formOf(cronOld) : { ...formOf('0 9 * * *'), ...(t0 ? { preset: t0.schedule.kind === 'once' ? 'once' : 'none' } : {}) }; t.at = once0 || t.at || soon();
        let folder = t0 ? t0.folder : L.folder(), folders = [], git = false, acct = [], near = [], pick = t0 && Array.isArray(t0.connectors) ? t0.connectors : 'all', picked = false, con = null, turn = 0;
        const w = form(x ? 'Change task' : 'New task', x || like, { top: x || !cloud() ? '' : seg('local'), go: x ? 'Save' : 'Create', name: 'Nightly tests', nameMost: 60, fixed: !!x && !L.can('title'), words: 'Run the tests and tell me what broke.', modes: L.modes(x ? x.mode : ''), after: '<label class="gls-l" for="cdsDesc">Description (optional)</label><input id="cdsDesc" class="gls-in" autocomplete="off" maxlength="300" value="' + esc((t0 && t0.description) || '') + '">',
          more: '<div class="cds-fold"></div><div class="mts-nt cds-wt" hidden><span>Worktree</span>' + sw(!!(t0 && t0.worktree), 'Worktree', ' id="cdsWt" data-tip="Each run works in its own Git worktree, not in the folder as it is."') + '</div><label class="gls-l" for="cdsOk">When it needs my OK</label><select id="cdsOk" class="gls-in">' + L.ON_ASK.map((k) => opt(k[0], k[1], k[0] === (t0 && t0.onAsk === 'skip' ? 'skip' : 'stop'))).join('') + '</select><label class="gls-l" for="cdsOften">How often</label><div class="cds-when"></div>' + (L.can('notify') ? notifyHTML(x || like) : ''),
          read: (v, stop, $) => {
            keep(); if (!v.name) return stop('Give the task a name.', '#cdsName'); if (!folder) return stop('Choose a folder.', '.cds-fold .mts-cb'); const n = told ? told() : {}; if (n.error) return stop(n.error, '#mtsNotify');
            const p = t.preset, c = p === 'once' || p === 'none' ? {} : cronOf(t); if (c.error) return stop(c.error, '.cds-when input'); if (p === 'custom' && !c.cron) return stop('Give the times as a cron expression, like 0 9 * * 1-5.', '#cdsCron');
            const same = p === 'once' && !!once0 && t.at === once0, at = p === 'once' ? (same ? x.t.schedule.at : new Date(t.at).getTime()) : 0; if (p === 'once' && !same && !(at > Date.now())) return stop('Choose a time that is still to come.', '#cdsAt');
            // (One time, in the app's own words for it, as those saved before; several, or a day of the month, as a cron.)
            const one = t.times.length === 1, schedule = p === 'once' ? { kind: 'once', at } : p === 'none' ? { kind: 'manual' } : x && cron0 && c.cron === cron0 ? x.t.schedule : p === 'hourly' ? { kind: 'hourly', minute: t.minute } : one && (p === 'daily' || p === 'weekdays') ? { kind: p, time: t.times[0] } : one && p === 'weekly' && t.days.length === 1 ? { kind: 'weekly', day: t.days[0], time: t.times[0] } : { kind: 'custom', cron: c.cron };
            const o = { name: x ? x.t.name : v.name, description: $('#cdsDesc').value.trim() || L.desc(v.words), prompt: v.words, mode: v.mode, model: v.model, effort: v.effort, folder, schedule, worktree: git && $('#cdsWt').getAttribute('aria-checked') === 'true', onAsk: $('#cdsOk').value };
            if (L.can('title')) o.title = v.name; if (L.can('connectors') && (!x || picked)) o.connectors = pick === 'all' ? null : pick; if (told && (!x || n.notifyOn !== (x.notifyOn !== false) || n.notify !== x.notify)) Object.assign(o, n); // (a change says only what was changed)
            return async () => { const r = await here(() => L.save(x ? x.t.name : '', o, !!x && x.t.completed === true && p !== 'once')); if (r.status !== 200) return r; take(r); w.close(); seen(r.data.created); tell.textContent = x ? 'Saved' : 'Created'; return r; };
          } }), $ = w.$, told = L.can('notify') ? notify(w.box) : null, keep = whenBox(w, t, x); if (!x && cloud()) otherSide(w, keep, t, taskForm);
        const tips = () => { $('#cdsOk').dataset.tip = L.onAskHint($('#cdsOk').value); $('#cdsMode').dataset.tip = L.modeHint($('#cdsMode').value); }; $('#cdsOk').onchange = tips; $('#cdsMode').onchange = tips; tips();
        const wt = $('#cdsWt'); wt.onclick = () => { press(wt, wt.getAttribute('aria-checked') !== 'true'); wt.classList.add('is-typed'); };
        /** Its connectors: the account's, then those on this computer that a chat in the folder would have. */
        const cons = () => {
          if (!L.can('connectors')) return; const letter = (n) => '<span class="mts-lg"><span class="cx-badge cds-lt">' + esc(([...String(n)][0] || '?').toUpperCase()) + '</span></span>';
          const items = az([...acct.map((n) => ({ id: 'account:' + n, name: n, pic: logo(n) })), ...near.map((c) => ({ id: 'local:' + c.name, name: c.title || c.name, say: (c.title || c.name) + ', local', pic: letter(c.title || c.name), side: '<em class="cds-loc">Local</em>' }))]);
          const box = D.createElement('div'); box.className = 'cds-cons'; $('.cds-cons').replaceWith(box); con = pickMany(box, 'Connectors', items, pick, plugins(), () => { pick = con.shown(); picked = true; }); const b = $('[data-plugins]'); if (b) b.onclick = () => { w.close(); connectors(); };
        };
        const PIC = '<span class="cds-fi">' + svg(I.folder, 19, 1.7) + '</span>', fold = () => { const b = document.createElement('div'); b.className = 'cds-fold'; $('.cds-fold').replaceWith(b); return choice(b, 'Folder', [{ items: folders.map((f) => ({ id: f, name: L.last(f), sub: L.short(f), pic: PIC })) }, { items: [{ id: '+', name: 'Choose another folder…', pic: '<span class="cds-fi">' + svg(I.plus, 18, 1.9) + '</span>', act: another }] }], folder, (f) => { folder = f; about(); }, 'Choose a folder'); };
        const another = async () => { const r = await L.choose(); if (!w.box.isConnected || !r) return; if (r.error) return w.err(r.error); w.err(''); folders = await L.folders(); folder = r.path; w.box.querySelector('#cdsName').classList.add('is-typed'); fold().focus(); about(); };
        /** What goes with the folder: whether it is Git's, and its connectors. */
        const about = async () => { const n = ++turn, f = folder, [g, c] = await Promise.all([f ? L.isGit(f) : false, L.can('connectors') ? L.connectors(f) : []]); if (n !== turn || !w.box.isConnected) return; git = g; near = c; $('.cds-wt').hidden = !git; if (!git) press(wt, false); cons(); };
        cons(); fold(); (async () => { [folders, acct] = await Promise.all([L.folders(), L.can('connectors') ? L.mine() : []]); if (!w.box.isConnected) return; if (!folders.includes(folder)) folder = ''; fold(); await about(); w.box.dataset.ready = '1'; })();
        return w;
      }


      /** An alert in the person's own words. `like`: the one it is a copy of. */
      function alertForm(x, like) {
        const from = x || (like ? { ...like, name: like.fresh ? like.name : copied(like.name, NAME) } : null), was = from ? from.connectors || [] : 'all', now = from && !EVERY.some((e) => e[0] === from.minutes) && from.minutes ? [[from.minutes, from.minutes + ' minutes'], ...EVERY] : EVERY, first = !((d && d.alerts) || []).length, repo0 = repoOf(from);
        const items = reach().map((c) => ({ id: c.id, name: c.name, pic: c.id === 'github' ? GH : logo(c.name), off: c.ok === false, why: c.ok === false ? c.why : '', side: c.id === 'github' && (c.ok !== false || was.includes('github')) ? side(repo0) : '' })); if (was !== 'all') for (const n of was) { const c = items.find((y) => y.id === n); if (!c) items.push({ id: n, name: (from.source === n && from.source_name) || n, pic: logo(n) }); else c.off = false; } az(items);
        const w = form(x ? 'Change alert' : 'New alert', from, { go: x ? 'Save' : 'Create', name: 'Review new pull requests', words: 'When someone opens a pull request, read the changes and comment on anything that looks wrong.', items, value: was, most: MOST, reads: true, picked: () => said(),
          more: '<label class="gls-l" for="cdsEvery">Check every</label><select id="cdsEvery" class="gls-in">' + now.map((e) => opt(e[0], e[1], e[0] === (from ? from.minutes : 15))).join('') + '</select><p class="cds-none cds-once" hidden>GitHub tells Coder right away.</p>' + notifyHTML(from),
          read: (v, stop, $) => {
            const n = told(), c = v.con.value(); if (n.error) return stop(n.error, '#mtsNotify'); if (c !== 'all' && !c.length) { v.con.focus(); return stop('Choose at least one connector.'); }
            const o = { name: v.name, instructions: v.words, connectors: c, minutes: Number($('#cdsEvery').value), mode: v.mode, model: v.model || null, effort: v.effort, repo: v.repo, ...n };
            if (!x) { if (!o.name) delete o.name; if (!o.model) delete o.model; if (!o.repo) delete o.repo; } else for (const k of Object.keys(o)) if (k === 'connectors' ? !v.con.changed() : k === 'instructions' ? o[k] === words(x).trim() : k === 'notifyOn' ? o[k] === (x.notifyOn !== false) : k === 'repo' ? (o[k] || '') === repo0 : k === 'mode' ? o[k] === (x.mode || 'default') : k === 'effort' ? o[k] === (x.effort || models()[0].effort) : (o[k] || '') === (x[k] || '')) delete o[k]; // (only what was changed)
            return async () => { if (x && !Object.keys(o).length) { w.close(); return { status: 200 }; } const r = x ? await ASK.updateAlert(x.id, o) : await ASK.createAlert(o); if (r.status !== 200) return r; take(r); w.close(); tell.textContent = x ? 'Saved' : 'Created'; if (!x && first && n.notifyOn) offer(r.data.devices); return r; };
          } }), told = notify(w.box), said = () => { const c = w.con.shown(); w.$('.cds-once').hidden = !(c.length === 1 && c[0] === 'github'); }; said();
      }

      // ── THE WIDTH, THE DAY, AND WHAT IS READ AGAIN WHILE IT IS OPEN ──
      const isWide = () => !phone() && wrap.clientWidth >= 700; wide = isWide(); paint();
      if (window.ResizeObserver) { ro = new ResizeObserver(() => { const y = isWide(); if (y !== wide) { wide = y; paint(); } else if (wide) fades(body, tops); }); ro.observe(wrap); }
      clockT = setInterval(() => { const t = +mid(Date.now()); if (t === today) return; if (+week === +weekOf(today)) { week = weekOf(t); if (+day === today) day = mid(t); } today = t; paint(); }, 3e4);
      const again = () => { const n = D.querySelectorAll('.gls-veil').length; if ((!n || (live && n === 1)) && !busy.size) load(); }; look = setInterval(again, LOOK); if (L) L.watch(again);
      await load();
    }
    return { open };
  };
})();
