// THE MATES' SCHEDULE PAGE (2026-12-27): Tasks, a week with every Mate's tasks on the days they run, and Alerts, a list of what they
// watch; the switch between them stands in the page's bar, as on their Plugins page. gloopys.js makes one and hands it what it needs.
// On a phone, and in a window too narrow for seven columns, the week is a row of days with one day's tasks under it.
(function () {
  const HOUR = 36e5, DAY = 864e5, DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  // ── WHICH DAYS A TASK IS ON ──
  // A task's own time zone says when it runs; the page shows it on the day and at the time that is for the person. The same reckoning as the
  // server's (container/gloopy-schedule.mjs: nextRun, zoned), here for a whole week.
  const clocks = {};
  const parts = (ms, tz) => { const f = clocks[tz] || (clocks[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })), p = {}; for (const x of f.formatToParts(new Date(ms))) p[x.type] = Number(x.value); return { y: p.year, m: p.month, d: p.day, h: p.hour % 24, mi: p.minute }; };
  function zoned(y, m, d, h, mi, tz) {
    const wall = Date.UTC(y, m - 1, d, h, mi), off = (ms) => { const p = parts(ms, tz); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - Math.floor(ms / 6e4) * 6e4; };
    const before = wall - off(wall - DAY), after = wall - off(wall + DAY);
    return before + off(before) === wall || after + off(after) !== wall ? before : after;
  }
  const wallOf = (ms, tz) => { const p = parts(ms, tz); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi); };
  const two = (n) => String(n).padStart(2, '0'), okZone = (tz) => { try { parts(0, tz); return true; } catch (e) { return false; } };
  /** Every start of a task from `from` to before `to`, by its rule alone. An every-few-hours one: whether it has any, as its first. */
  function runsIn(x, from, to, here) {
    const tz = x.tz && okZone(x.tz) ? x.tz : here, out = [];
    const last = (t) => { if (!x.until) return true; const p = parts(t, tz); return p.y + '-' + two(p.m) + '-' + two(p.d) <= String(x.until).slice(0, 10); };
    if (x.once || !x.every) return x.next >= from && x.next < to ? [x.next] : [];
    if (x.every === 'hours') {
      const p = (Number(x.hours) || 1) * HOUR, a = Number(x.anchor) || Number(x.next) || 0; if (!a) return [];
      const t = a + Math.max(x.anchor ? 1 : 0, Math.ceil((from - a) / p)) * p; return t < to && last(t) ? [t] : [];
    }
    const [h, mi] = String(x.time || '').split(':').map(Number); if (!Number.isFinite(h) || !Number.isFinite(mi)) return x.next >= from && x.next < to ? [x.next] : [];
    for (let i = -1, s = parts(from, tz); i < 40; i++) {
      const c = new Date(Date.UTC(s.y, s.m - 1, s.d + i)), wd = c.getUTCDay(), d = c.getUTCDate();
      if (c.getTime() > to + 2 * DAY) break;
      if ((x.every === 'weekday' && (wd === 0 || wd === 6)) || (x.every === 'week' && !(x.days || []).includes(DOW[wd])) || (x.every === 'month' && d !== Number(x.day))) continue;
      const t = zoned(c.getUTCFullYear(), c.getUTCMonth() + 1, d, h, mi, tz); if (t >= from && t < to && last(t)) out.push(t);
    }
    return out;
  }
  /**
   * What is on one day: [{ x, at, hours, off }], in time order, the every-few-hours ones last. What is to come is by each task's rule; what
   * is gone by only what is known: what ran (`log`), and what the rule was since the task has been as it is (`since`).
   */
  function dayOf(start, end, tasks, log, o) {
    const now = o.now, out = [];
    for (const x of tasks) {
      const off = !!x.paused || (!!o.paused && !x.here), hours = x.every === 'hours' && !x.once, did = log.find((e) => e.id === x.id && e.result !== 'test' && e.at >= start && e.at < end);
      const from = Math.max(start, off ? now : x.since ? Math.min(now, x.since + 1) : now); let at = from < end ? runsIn(x, from, end, o.zone)[0] : undefined;
      // (An off one's day shows whole today, so it can be found and turned on.)
      if (at === undefined && off && now >= start && now < end) at = runsIn(x, start, end, o.zone)[0];
      if (at === undefined && did) at = did.at;
      if (at !== undefined) out.push({ x, at, hours, off: off && !(did && end <= now) });
    }
    // (One for a single time is gone from the list once it ran: its day still has it.)
    for (const e of log) if (e.once && e.result === 'ran' && e.at >= start && e.at < end && !tasks.some((x) => x.id === e.id) && !out.some((y) => y.x.id === e.id)) out.push({ x: { id: e.id, name: e.name, chat: e.chat, once: true, next: e.at, gone: true }, at: e.at, hours: false, off: false });
    return out.sort((a, b) => a.hours - b.hours || (a.hours ? 0 : a.at - b.at) || String(a.x.name).localeCompare(String(b.x.name)));
  }
  window.mateWeek = { runsIn, dayOf, zoned, wallOf };

  // ── WHAT THIS PAGE AND CODER'S OWN (coder-schedule.js) ARE BOTH MADE OF ──
  const D = document, esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), hm = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const svg = (d, s, w) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const LEFT = '<path d="M15 5l-7 7 7 7"/>', RIGHT = '<path d="M9 5l7 7-7 7"/>', DOWN = '<path d="M6 9l6 6 6-6"/>', GLOBE = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.600 2.500 3.900 5.500 3.900 9s-1.300 6.500-3.900 9c-2.600-2.500-3.900-5.500-3.900-9S9.400 5.500 12 3z"/>';
  const TICK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
  const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } };
  const mid = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; }, plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n), weekOf = (t) => { const d = mid(t); return plus(d, -d.getDay()); };
  const text = (t, o) => new Date(t).toLocaleDateString('en-US', o), up = (t) => String(t || '').replace(/^./, (c) => c.toUpperCase()), join = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);
  /** A date in words, "February 3"; one of another year with it: "February 3, 2028". `day`: with its day of the week. */
  const dated = (t, day) => text(t, { ...(day ? { weekday: 'long' } : {}), month: 'long', day: 'numeric', ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
  /** What became of a run, in a few words, is shown whole; an alert's own text may be cut. */
  const howClass = (t) => (String(t).length < 20 ? ' class="is-how"' : '');
  /** The days of these past times (newest first), each worked out once: "Monday, May 4", with its time where a day has several. → (row, its place) => words */
  const daysOf = (l) => { const k = l.map((e) => dated(e.at, true)), n = new Map(); for (const d of k) n.set(d, (n.get(d) || 0) + 1); return (e, i) => k[i] + (n.get(k[i]) > 1 ? ', ' + hm(new Date(e.at)) : ''); };
  /** The start of a longer text: never half of an emoji. */
  const cut = (t, n) => String(t).slice(0, n).replace(/[\uD800-\uDBFF]$/, ''), copied = (t, n) => cut(t, n - 5).trim() + ' copy';
  /** A week in words, "December 27 – January 2"; `m`: 'long' or 'short' months. */
  const range = (s, m) => { const e = plus(s, 6), now = new Date().getFullYear(); return text(s, { month: m, day: 'numeric' }) + ' – ' + (s.getMonth() === e.getMonth() ? e.getDate() : text(e, { month: m, day: 'numeric' })) + (s.getFullYear() !== now && e.getFullYear() !== now ? ', ' + e.getFullYear() : ''); };
  const sw = (on, name, more) => '<button type="button" class="mts-sw" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(name) + '"' + (more || '') + '><span aria-hidden="true">' + (on ? 'On' : 'Off') + '</span></button>';
  // ── A BOX TO CHOOSE IN, with a picture beside each choice ──
  let nth = 0;
  /** `box` becomes it. `groups`: [{ name?, items: [{ id, name, pic, sub?, act? }] }] (`sub`: a line under its name; `act`: what a row does instead of being chosen); `on(id)`: chosen; `none`: said while nothing is. Answers { value(), set(groups, id) }. */
  function choice(box, label, groups, value, on, none) {
    const id = 'mtsC' + ++nth; let open = false, at = 0; const all = () => groups.flatMap((x) => x.items), cur = () => all().find((x) => x.id === value) || (none ? { name: none, quiet: true, id: '' } : all()[0]) || { name: '' };
    box.classList.add('mts-ch');
    box.innerHTML = '<span class="gls-l" id="' + id + 'l">' + esc(label) + '</span><button type="button" class="mts-cb" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="' + id + 'm" aria-labelledby="' + id + 'l ' + id + 'v"></button><div class="mts-cm" role="listbox" id="' + id + 'm" aria-labelledby="' + id + 'l" hidden></div>';
    const b = box.querySelector('.mts-cb'), m = box.querySelector('.mts-cm'), opts = () => [...m.querySelectorAll('[role="option"]')];
    const draw = () => { const c = cur(); b.innerHTML = (c.quiet ? '' : c.pic || '') + '<span id="' + id + 'v" dir="auto">' + esc(c.name) + '</span>' + svg(DOWN, 16, 2); b.dataset.value = c.id || ''; };
    const lit = () => { opts().forEach((o, i) => o.classList.toggle('is-at', i === at)); const o = opts()[at]; if (o) { b.setAttribute('aria-activedescendant', o.id); o.scrollIntoView({ block: 'nearest' }); } };
    const show = (y) => {
      open = y; m.hidden = !y; b.setAttribute('aria-expanded', y); box.classList.toggle('is-open', y); 
      if (!y) { b.removeAttribute('aria-activedescendant'); m.innerHTML = ''; window.removeEventListener('keydown', key, true); D.removeEventListener('mousedown', out, true); return; }
      let k = 0; m.innerHTML = groups.filter((x) => x.items.length).map((x) => '<div role="group"' + (x.name ? ' aria-label="' + esc(x.name) + '"><div class="mts-cg" aria-hidden="true">' + esc(x.name) + '</div>' : '>') + x.items.map((o) => '<div role="option" id="' + id + 'o' + k++ + '" data-id="' + esc(o.id) + '" aria-selected="' + (o.id === cur().id) + '">' + (o.pic || '') + '<span dir="auto">' + esc(o.name) + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</span>' + (o.sub && o.id === cur().id ? '<i aria-hidden="true">' + svg(TICK, 18) + '</i>' : '') + '</div>').join('') + '</div>').join('');
      at = Math.max(0, all().indexOf(cur())); if (getComputedStyle(m).position === 'absolute') m.scrollIntoView({ block: 'nearest' }); lit(); window.addEventListener('keydown', key, true); D.addEventListener('mousedown', out, true);
    };
    const take = (v) => { const was = value, it = all().find((x) => x.id === v); if (it && it.act) { show(false); b.focus(); return it.act(); } value = v; show(false); draw(); if (v !== was) { b.classList.add('is-typed'); on(v); } b.focus(); };
    const out = (e) => { if (!box.contains(e.target)) show(false); };
    // (On the window, before the dialog's own: Escape closes the list, not the window it is in.)
    let typed = '', typedAt = 0;
    const key = (e) => {
      const l = all(), go = (n) => { e.preventDefault(); e.stopPropagation(); at = Math.max(0, Math.min(l.length - 1, n)); lit(); };
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); show(false); } else if (e.key === 'ArrowDown') go(at + 1); else if (e.key === 'ArrowUp') go(at - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(l.length - 1);
      else if (e.key === 'Enter' || (e.key === ' ' && !typed)) { e.preventDefault(); e.stopPropagation(); take(l[at].id); } else if (e.key === 'Tab') show(false);
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { typed = (Date.now() - typedAt < 700 ? typed : '') + e.key.toLowerCase(); typedAt = Date.now(); const n = l.findIndex((x) => x.name.toLowerCase().startsWith(typed)); if (n >= 0) go(n); setTimeout(() => { typed = ''; }, 700); }
    };
    b.onclick = () => show(!open); b.onkeydown = (e) => { if (!open && /^Arrow(Down|Up)$/.test(e.key)) { e.preventDefault(); show(true); } };
    m.onmousedown = (e) => e.preventDefault(); m.onclick = (e) => { const o = e.target.closest('[role="option"]'); if (o) take(o.dataset.id); };
    draw();
    return { value: () => cur().id, set: (l) => { groups = l; draw(); }, focus: () => b.focus() };
  }
  // ── A LIST TO PICK FROM, in the open: a picture, a name, and a check on the one picked, or a switch on each where it can be any of them ──
  const SW = '<i class="mts-sw" aria-hidden="true"><span></span></i>'; // (looks as every switch does; the box under it is what is pressed)
  const pickRow = (type, name, x, on) => '<label class="mts-p' + (x.off ? ' is-off' : '') + '"><input type="' + type + '" name="' + name + '" value="' + esc(x.id) + '"' + (on ? ' checked' : '') + (x.off ? ' disabled' : '') + (type === 'checkbox' ? ' role="switch"' : '') + (x.side ? ' aria-label="' + esc(x.say || x.name) + '"' : '') + '>' + (x.pic || '') + '<span dir="auto">' + esc(x.name) + (x.why ? '<small>' + esc(x.why) + '</small>' : '') + '</span>' + (x.side || '') + (type === 'checkbox' ? SW : '<i aria-hidden="true">' + svg(TICK, 18) + '</i>') + '</label>';
  // (`side`: something of its own before the end of its line, there while it is picked.)
  /** One of them. `items`: [{ id, name, pic }]; `on(id)`: picked. Answers { value(), focus() }. */
  function pickOne(box, label, items, value, on) {
    const n = 'mtsP' + ++nth, at = () => box.querySelector('input:checked') || box.querySelector('input');
    box.innerHTML = '<fieldset class="mts-ps"><legend class="gls-l">' + esc(label) + '</legend>' + items.map((x) => pickRow('radio', n, x, x.id === value)).join('') + '</fieldset>';
    box.addEventListener('change', () => on(at().value));
    return { value: () => at().value, focus: () => at().focus() };
  }
  /**
   * Any of them, each with a switch, and one above that turns them all on. `value`: 'all' or their ids; `none`: said when there is nothing to pick.
   * Answers { value() → 'all' or ids, changed() → whether the person pressed any, focus() }. What was not pressed is answered as it was.
   */
  function pickMany(box, label, items, value, none, on) {
    const all = value === 'all', can = items.filter((x) => !x.off); let touched = false;
    box.innerHTML = '<fieldset class="mts-ps is-many"><legend class="gls-l">' + esc(label) + '</legend>' + (can.length ? '<label class="mts-p is-all"><input type="checkbox" role="switch"' + (all ? ' checked' : '') + '><span>All connectors</span>' + SW + '</label>' : '') + items.map((x) => pickRow('checkbox', 'mtsP' + (nth + 1), x, !x.off && (all || value.includes(x.id)))).join('') + (items.length ? '' : none || '') + '</fieldset>'; nth++;
    const whole = box.querySelector('.is-all input'), each = [...box.querySelectorAll('.mts-p:not(.is-all) input:not(:disabled)')], same = () => { if (whole) whole.checked = each.every((e) => e.checked); }; same();
    box.addEventListener('change', (e) => { if (e.target.type !== 'checkbox') return; touched = true; if (e.target === whole) each.forEach((x) => { x.checked = whole.checked; }); else same(); if (on) on(); });
    const now = () => (whole && whole.checked ? 'all' : each.filter((e) => e.checked).map((e) => e.value));
    return { value: () => (touched ? now() : value), shown: now, changed: () => touched, focus: () => { const e = whole || each[0]; if (e) e.focus(); } };
  }
  /** A box that is as tall as its words. */
  function grow(t) { const f = () => { if (!t.clientWidth) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + t.offsetHeight - t.clientHeight + 'px'; }; t.addEventListener('input', f); f(); return f; }
  // ── NOTIFY ME: a switch, and under it, while it is on, when to; empty: when it is done ──
  const notifyHTML = (x) => { const on = !x || x.notifyOn !== false; return '<div class="mts-nt"><span id="mtsNtL">Notify me</span>' + sw(on, 'Notify me', ' id="mtsNotifyOn"') + '</div><textarea id="mtsNotify" class="gls-in mts-grow" rows="1" aria-label="When to notify you" placeholder="When it’s done"' + (on ? '' : ' hidden') + '>' + esc((x && x.notify) || '') + '</textarea>'; };
  const press = (b, on) => { b.setAttribute('aria-checked', on); b.firstChild.textContent = on ? 'On' : 'Off'; };
  /** Made to work in `root`; answers read() → { notifyOn, notify }, or { error } when its words are too long. */
  function notify(root) {
    const b = root.querySelector('#mtsNotifyOn'), t = root.querySelector('#mtsNotify'), fit = grow(t), on = () => b.getAttribute('aria-checked') === 'true';
    b.onclick = () => { press(b, !on()); b.classList.add('is-typed'); t.hidden = !on(); if (on()) fit(); };
    return () => { const w = t.value.trim(); return on() && w.length > 300 ? { error: tooLong(w, 300) } : { notifyOn: on(), notify: w.slice(0, 300) }; };
  }
  /** What is told, in words: for an opened one. */
  const notifyWords = (x) => (x.notifyOn === false ? 'Off' : x.notify || 'When it’s done');
  // (A long text pasted in is kept whole and said to be too long: a box that stops at its most would lose the end of it.)
  const tooLong = (t, n) => 'That is too long: it can be ' + n.toLocaleString('en-US') + ' characters, and it has ' + t.length.toLocaleString('en-US') + '.';
  /** What to answer under the box the words are in: a question of the server's, said plainly. */
  const asked = (root, box, t) => { let p = root.querySelector('.mts-ask'); if (!t) { if (p) p.remove(); return; } if (!p) { p = D.createElement('p'); p.className = 'mts-bad mts-ask'; p.setAttribute('role', 'alert'); (box.closest('.mts-ibox') || box).after(p); } p.textContent = t; box.focus(); p.scrollIntoView({ block: 'nearest' }); };

  // ── THE PAGE: its bar has the switch, Tasks or Alerts; Back and Forward go between them ──
  /** `o`: { paint(), closed() }. Answers { wrap, body, tell, page, tab() }; paint() draws what tab() says into body. */
  function shell(o) {
    const P = window.CoderPage, here = !!(P.cur && P.cur.page.classList.contains('mts-page')), stateTab = () => (history.state && history.state.mts === 'alerts' ? 'alerts' : 'tasks'); let tab = 'tasks';
    const wrap = D.createElement('div'); wrap.className = 'gls-page mts'; wrap.innerHTML = '<div class="mts-body"></div><p class="gls-sr-only" role="status"></p>';
    const body = wrap.firstChild, tell = wrap.lastChild;
    const popped = () => { if (P.hash() !== 'schedule') return; const t = stateTab(); if (t !== tab) { [...D.querySelectorAll('.gls-veil .gls-x')].reverse().forEach((b) => b.click()); show(t); } };
    P.mount(wrap, 'schedule', () => { window.removeEventListener('popstate', popped); o.closed(); wrap.remove(); });
    if (here && stateTab() === 'alerts') try { history.pushState(null, '', location.href); } catch (e) { /* none */ } // (pressed again in the sidebar: Tasks)
    window.addEventListener('popstate', popped);
    const page = P.cur.page, top = D.createElement('div'); page.classList.add('mks-page', 'mts-page');
    top.className = 'mks-top'; top.setAttribute('role', 'tablist'); top.setAttribute('aria-label', 'Tasks or Alerts'); page.querySelector('.cd-page-bar').append(top);
    body.setAttribute('role', 'tabpanel');
    const drawTop = () => { top.innerHTML = [['tasks', 'Tasks'], ['alerts', 'Alerts']].map(([k, n]) => '<button type="button" role="tab" data-mts-top="' + k + '" aria-selected="' + (tab === k) + '"' + (tab === k ? '' : ' tabindex="-1"') + '>' + n + '</button>').join(''); body.setAttribute('aria-label', tab === 'tasks' ? 'Tasks' : 'Alerts'); };
    const show = (t) => { tab = t; drawTop(); o.paint(); page.scrollTop = 0; };
    top.onclick = (e) => { const b = e.target.closest('[data-mts-top]'); if (!b || b.dataset.mtsTop === tab) return; try { history.pushState(b.dataset.mtsTop === 'alerts' ? { mts: 'alerts' } : null, '', location.href); } catch (er) { /* none */ } show(b.dataset.mtsTop); top.querySelector('[aria-selected="true"]').focus({ preventScroll: true }); };
    top.addEventListener('keydown', (e) => { if (!/^Arrow(Left|Right)$/.test(e.key)) return; const x = [...top.children].find((y) => y.getAttribute('aria-selected') === 'false'); if (x) { e.preventDefault(); x.click(); } });
    tab = stateTab(); drawTop();
    return { wrap, body, tell, page, tab: () => tab };
  }
  const wait = '<p class="gls-sub mts-wait" role="status">Loading…</p>', errHTML = (t) => (t ? '<p class="gls-err" role="alert">' + esc(t) + '</p>' : '');
  const arrows = '<button type="button" class="mts-ar" id="mtsPrev" aria-label="Week before">' + svg(LEFT, 16, 2) + '</button><button type="button" class="mts-ar" id="mtsNext" aria-label="Week after">' + svg(RIGHT, 16, 2) + '</button>';
  /** Seven columns. `day(i)`: a day's things, drawn; `over`: said across the week when nothing is in it. */
  const weekHTML = (week, today, day, over, empty) => '<div class="mts-week' + (empty ? ' is-empty' : '') + '">' + Array.from({ length: 7 }, (_, i) => { const t = plus(week, i), k = +t; return '<section class="mts-col" aria-label="' + esc(text(t, { weekday: 'long', month: 'long', day: 'numeric' })) + (k === today ? ', today' : '') + '"><h3' + (k === today ? ' class="is-now" aria-current="date"' : '') + '>' + text(t, { weekday: 'short' }) + '<b>' + t.getDate() + '</b></h3>' + (empty ? '' : '<div class="mts-dw"><div class="mts-day" data-day="' + k + '">' + day(i, k).join('') + '</div></div>') + '</section>'; }).join('') + (over || '') + '</div>';
  /** The row of days, for a narrow page. `at`: which is chosen. */
  const daysHTML = (week, today, at) => '<div class="mts-days" role="group" aria-label="Day">' + Array.from({ length: 7 }, (_, n) => { const t = plus(week, n); return '<button type="button" id="mtsD' + n + '" data-n="' + n + '" aria-pressed="' + (n === at) + '"' + (+t === today ? ' aria-current="date"' : '') + ' aria-label="' + esc(text(t, { weekday: 'long', month: 'long', day: 'numeric' })) + '"><span>' + text(t, { weekday: 'short' }) + '</span><b>' + t.getDate() + '</b></button>'; }).join('') + '</div>';
  /** A round button of an opened one's top. */
  const round = (k, l, i) => '<button type="button" class="mks-r' + (k === 'del' ? ' is-bin' : '') + '" data-' + k + ' aria-label="' + l + '" data-tip="' + l + '">' + i + '</button>';
  /** A day's own scrolling: back where it was (`tops`), with a fade at each edge where more is. */
  function fades(body, tops) { body.querySelectorAll('.mts-day').forEach((e) => { const f = () => { e.classList.toggle('is-up', e.scrollTop > 2); e.classList.toggle('is-down', e.scrollHeight - e.clientHeight - e.scrollTop > 2); }; if (tops[e.dataset.day]) e.scrollTop = tops[e.dataset.day]; e.onscroll = f; f(); }); }
  /** A window's middle, which scrolls: its title stays above, and `foot`, its buttons, below. (`err`: what went wrong, over them.) */
  const tall = (inner, foot, err) => '<div class="mks-form">' + inner + '</div>' + (err ? '<p class="gls-err" role="alert" hidden></p>' : '') + (foot ? '<div class="mks-end">' + foot + '</div>' : '');
  /**
   * After a first alert that notifies, when no device gets notifications (`devices`, from the server): asked once, whether to turn them on
   * here. It is this device's own switch in Settings (coder.js, gfNotifyOffer); where it can't be turned on, nothing is asked.
   */
  async function offer(devices) {
    const KEY = 'gf_alert_notify_asked'; if (!devices || devices.count !== 0 || !window.gfNotifyOffer) return; try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
    const on = await window.gfNotifyOffer().catch(() => null); if (!on || D.querySelector('.gls-veil')) return; try { localStorage.setItem(KEY, '1'); } catch (e) { /* asked again another time */ }
    const w = window.gfDialog.dialog('Turn on notifications?', '<p class="gls-p">None of your devices gets notifications yet. Turn them on here to hear from your alerts.</p><p class="gls-err" role="alert" hidden></p><div class="gls-row"><button type="button" class="gls-pill" data-no>Not now</button><button type="submit" class="gls-pill is-main">Turn on</button></div>', 'is-ask'), go = w.box.querySelector('[type="submit"]');
    w.box.querySelector('[data-no]').onclick = w.close; w.box.onsubmit = async (e) => { e.preventDefault(); go.disabled = true; const r = await on(); if (r.ok) return w.close(); go.disabled = false; w.err(r.note || 'That did not work. Try again.'); }; go.focus();
  }
  window.gfSched = { offer, esc, hm, svg, two, zone, mid, plus, weekOf, text, dated, daysOf, howClass, cut, copied, up, join, range, sw, press, choice, pickOne, pickMany, grow, notify, notifyHTML, notifyWords, tooLong, asked, shell, wait, errHTML, arrows, weekHTML, daysHTML, round, fades, tall, ICONS: { LEFT, RIGHT, DOWN, GLOBE, TICK } };

  window.makeMateSchedule = function (U) {
    const { S, X, MAIN, OFF, call, fig, faceOf, nameOf, list, mine, isLocal, LOCAL, MAY, ask, dialog, openOne, refresh, shutSide, PHU } = U;
    // (No connection is said of no one Mate: the page is for all of them, and the one whose chat was open last has no part in it.)
    const said = (r, t) => (r && r.status === 0 ? 'Mate could not be reached. Check your connection.' : U.say(r, t));
    const say = (r, t) => (r && r.status === 404 ? 'That is no longer there. It may have been deleted on another device.' : String(said(r, t)).replace(/^(?:at|days|hours|until): (.)/, (_, c) => c.toUpperCase())); // (the server's checks are the Mate's own tool's too, and name its fields)
    const base = () => '/projects/' + MAIN + '/schedules' + (LOCAL() ? '?here=1' : '');
    const g = (x) => list().find((y) => y.id === x.chat) || list().find((y) => y.id === MAIN) || { id: x.chat || MAIN, name: 'Mate' };
    const hoursWords = (x) => (Number(x.hours) > 1 ? 'Every ' + x.hours + ' hours' : 'Every hour');
    const placeOf = (tz) => String(tz).split('/').pop().replace(/_/g, ' ');
    /** A task's When, in a line, by its own clock: "Weekdays at 8:00 AM". */
    function when(x) {
      if (x.once) return x.next ? dated(x.next) + ' at ' + hm(new Date(x.next)) : up(x.when);
      const [h, m] = String(x.time || '').split(':').map(Number), at = Number.isFinite(h) && Number.isFinite(m) ? ' at ' + hm(new Date(2026, 0, 1, h, m)) + (x.tz && x.tz !== zone() ? ' (' + placeOf(x.tz) + ' time)' : '') : '';
      const names = { sun: 'Sundays', mon: 'Mondays', tue: 'Tuesdays', wed: 'Wednesdays', thu: 'Thursdays', fri: 'Fridays', sat: 'Saturdays' };
      const w = x.every === 'hours' ? hoursWords(x) : x.every === 'day' ? 'Every day' + at : x.every === 'weekday' ? 'Weekdays' + at : x.every === 'week' && Array.isArray(x.days) && x.days.length ? (DOW.every((d) => x.days.includes(d)) ? 'Every day' : join(DOW.filter((d) => x.days.includes(d)).map((d) => names[d]))) + at : x.every === 'month' ? 'Day ' + (x.day || 1) + ' of every month' + at : up(x.when);
      return w + (x.until && x.every ? ', until ' + dated(new Date(String(x.until).slice(0, 10) + 'T12:00')) : '');
    }

    /** Which Mate: the person's own ones, and the one it is for. */
    function whose(box, x, on) {
      const who = x ? x.chat || MAIN : S.project ? S.project.id : MAIN, those = list().filter((y) => (y.id === who && (x || MAY() || !isLocal(y))) || (mine().includes(y) && (MAY() || !isLocal(y))));
      return choice(box, 'Which Mate', [{ items: (those.length ? those : [{ id: MAIN, name: 'Mate' }]).map((y) => ({ id: y.id, name: nameOf(y), pic: '<span class="mts-f">' + fig(24, faceOf(y)) + '</span>' })) }], those.some((y) => y.id === who) ? who : those[0] ? those[0].id : MAIN, on || (() => {}));
    }
    // (One on this computer does its work only while the app is there: said where it is chosen, and where it is opened.)
    const HERE = 'It runs while this computer is on and Go Farther is running. You can close the window.';
    const hereNote = (y) => '<p class="gls-sub mts-here"' + (isLocal(y) && list().some((z) => !isLocal(z)) ? '' : ' hidden') + '>' + HERE + '</p>';

    async function open() {
      shutSide();
      const W = window.gfWatch, AT = W.AT;
      let d = null, ws = null, cs = [], apps = {}, devs = null, bad = '', wBad = '', tab = 'tasks', week = weekOf(Date.now()), day = mid(Date.now()), today = +mid(Date.now()), wide = true, busy = new Set(), clock = 0, look = 0, live = null, ro = null, tops = {}, H = null;
      H = shell({ paint: () => { tab = H.tab(); paint(); }, closed: () => { clearInterval(clock); clearInterval(look); if (ro) ro.disconnect(); } }); const { wrap, body, tell } = H; tab = H.tab();

      const set = (r) => { if (r.status === 200 && r.data) { d = r.data; bad = ''; } else bad = said(r, 'Your schedules could not be read. Try again.'); paint(); return r; };
      const post = async (b) => { const r = await call(base(), { method: 'POST', body: JSON.stringify(b) }); if (r.status === 200) set(r); return r; };
      const wset = (r) => { if (r.status === 200 && r.data) { wBad = ''; if (r.data.watches) { ws = r.data.watches; apps = r.data.apps || {}; cs = r.data.connectors || []; devs = r.data.devices; } } else if (ws === null) wBad = said(r, 'Your alerts could not be read. Try again.'); paint(); return r; };
      const wpost = async (b) => { const r = await call(AT, { method: 'POST', body: JSON.stringify(b) }); if (r.status === 200) { wset(await call(AT)); call(base()).then((s) => { if (s.status === 200 && s.data) { d = s.data; } }); } return r; };
      const tasks = () => (d && d.schedules) || [], log = () => (d && d.log) || [], isOff = (x, a) => (a ? !!(x.paused || x.ended) : !!x.paused) || (!!(d && d.paused) && !x.here);
      const oops = (a, t) => { if (a) wBad = t; else bad = t; paint(); };
      /** On or off, from a row or the opened window: one press at a time. '' or why not. */
      async function flip(x, a, to) {
        const k = x.id; if (busy.has(k)) return; busy.add(k);
        const r = a ? await wpost({ action: to ? 'resume' : 'pause', id: x.id }) : await post(to ? { resume: x.id } : { pause: x.id }); busy.delete(k);
        if (r.status !== 200) { const t = say(r, 'That did not work. Try again.'); if (r.status === 404) { if (a) wset(await call(AT)); else set(await call(base())); oops(a, t); } return t; } // (said where it was pressed: in the opened window, or on the page; on the page too when what is gone closes the window)
        tell.textContent = nameAt(x) + (to ? ' is on' : ' is off'); return '';
      }
      const nameAt = (x) => x.title || x.name || 'Mate';
      const logoOf = (id, name) => { const c = cs.find((y) => y.id === id || String(y.name).toLowerCase() === String(id).toLowerCase()); return '<span class="mts-lg">' + (X.badge ? X.badge((c && c.name) || name || id, c && c.logo, c && c.custom) : '') + '</span>'; };

      // ── WHAT IS DRAWN ──
      const err = errHTML, none = (f, t, p) => '<div class="mts-none">' + fig(38, f) + '<b>' + t + '</b><p>' + p + '</p></div>';
      const NEW = '<button type="button" class="gls-pill is-main" id="mtsNew">New</button>';
      const on1 = (s, i) => dayOf(+plus(s, i), +plus(s, i + 1), tasks(), log(), { now: Date.now(), zone: zone(), paused: d && d.paused });
      const time = (o) => (o.hours ? hoursWords(o.x) : hm(new Date(o.at)));
      /** One just made or changed is on the page: when nothing of it is in the days shown, the days with its next time are. */
      const seen = (x) => { if (!x || !x.next) return; const i = Math.round((day - week) / DAY); if ((wide ? [0, 1, 2, 3, 4, 5, 6] : [i]).some((n) => on1(week, n).some((o) => o.x.id === x.id))) return; week = weekOf(x.next); day = mid(x.next); paint(); };
      const keep = () => { const a = D.activeElement; return a && wrap.contains(a) ? a.id : ''; };
      function paint() {
        if (!wrap.isConnected) return;
        const f = keep(), was = {}; body.querySelectorAll('.mts-day').forEach((e) => { was[e.dataset.day] = e.scrollTop; }); Object.assign(tops, was);
        body.innerHTML = S.glOff ? '<div class="mts-h"><h2></h2>' + NEW + '</div><p class="gls-none">' + OFF + '. Its schedules will be listed here.</p>' : tab === 'tasks' ? tasksHTML() : alertsHTML();
        wire(); if (f) { const e = D.getElementById(f); if (e) e.focus({ preventScroll: true }); }
      }
      const allOff = () => (d && d.paused ? '<p class="gls-sub mts-all">All of them are off. <button type="button" class="gls-link" id="glsAllOn">Turn them on</button></p>' : '');
      const listHTML = (l) => '<ul class="mts-list">' + l.join('') + '</ul>';
      function row(x, sub, note, off, a) {
        return '<li data-id="' + esc(x.id) + '"' + (off ? ' class="is-off"' : '') + '><button type="button" class="mts-row" id="mts-' + esc(x.id) + '" data-open><span class="mts-f">' + fig(38, faceOf(g(x))) + '</span><span class="mts-t"><b dir="auto">' + esc(nameAt(x)) + '</b><small dir="auto">' + esc(sub) + '</small>' + (note ? '<small class="mts-bad' + (a ? '' : ' mts-fail') + '" dir="auto">' + esc(note) + '</small>' : '') + '<span class="gls-sr-only">, ' + esc(nameOf(g(x))) + (off ? ', off' : '') + '</span></span></button>' + (x.gone ? '' : sw(a ? !off : !x.paused && !off, nameAt(x), ' id="mtsw-' + esc(x.id) + '"' + (d && d.paused && !x.here ? ' disabled' : ''))) + '</li>';
      }
      function tasksHTML() {
        const head = '<div class="mts-h"><h2 aria-live="polite">' + esc(range(week, PHU() ? 'short' : 'long')) + '</h2>' + arrows + NEW + '</div>' + err(bad) + allOff();
        const empty = d && !tasks().length && !log().some((e) => e.once), say0 = none('owl black', 'No tasks yet', 'Your Mates can do things for you at the time you choose.'), waits = !d && !bad ? wait : '';
        if (wide) return head + weekHTML(week, today, (i, k) => (d ? on1(week, i) : []).map((o) => '<button type="button" class="mts-it' + (o.off ? ' is-off' : '') + (o.off && o.x.failed ? ' is-failed' : '') + '" id="mts-' + k + '-' + esc(o.x.id) + '" data-id="' + esc(o.x.id) + '"' + (o.x.gone ? ' data-gone="' + k + '"' : '') + ' aria-label="' + esc(nameAt(o.x) + ', ' + nameOf(g(o.x)) + ', ' + time(o) + (o.off ? ', off' : '') + (o.off && o.x.failed ? ', failed' : '')) + '"><span class="mts-f">' + fig(24, faceOf(g(o.x))) + '</span><b dir="auto">' + esc(nameAt(o.x)) + '</b><span>' + (o.off ? 'Off' : esc(time(o))) + '</span>' + (o.off && o.x.failed ? '<em class="mts-bad mts-fail">Failed</em>' : '') + '</button>'), empty ? say0 : waits, empty || !d);
        const i = Math.round((day - week) / DAY), l = d ? on1(week, i) : [];
        return head + daysHTML(week, today, i) +
          (empty ? '<div class="mts-line"></div>' + say0 : !d ? waits : l.length ? listHTML(l.map((o) => row(o.x, time(o), o.off && o.x.failed ? 'Failed' : '', o.off, false))) : '<div class="mts-line"></div><p class="gls-none">Nothing on this day.</p>');
      }
      function alertsHTML() {
        const n = ws ? ws.length : 0, head = '<div class="mts-h is-alerts"><h2>' + (n ? n + (n === 1 ? ' alert' : ' alerts') : '') + '</h2>' + NEW + '</div>' + err(wBad) + (n ? allOff() : '');
        if (!ws) return head + (wBad ? '' : wait);
        if (!n) return head + none('cat black', 'No alerts yet', 'Your Mates can watch a page or a connector, and tell you when something happens.');
        return head + listHTML([...ws].sort((a, b) => isOff(a, 1) - isOff(b, 1) || (Number(b.at) || 0) - (Number(a.at) || 0)).map((x) => row(x, up(x.words), W.status(x), isOff(x, 1), true)));
      }
      function wire() {
        const $ = (s) => body.querySelector(s), by = (s, f) => { const e = $(s); if (e) e.onclick = f; };
        by('#mtsNew', () => (tab === 'tasks' ? taskForm(null) : alertForm(null))); by('#glsAllOn', async () => { const r = await post({ paused: false }); if (r.status !== 200) { bad = wBad = say(r, 'That did not work. Try again.'); paint(); } });
        const move = (n) => { week = plus(week, n); day = plus(day, n); paint(); }; by('#mtsPrev', () => move(-7)); by('#mtsNext', () => move(7));
        body.querySelectorAll('.mts-days button').forEach((b) => { b.onclick = () => { day = plus(week, Number(b.dataset.n)); paint(); }; });
        body.querySelectorAll('.mts-it').forEach((b) => { b.onclick = () => opened(find(b.dataset.id), false); });
        body.querySelectorAll('.mts-list li').forEach((li) => { const x = find(li.dataset.id), a = tab === 'alerts'; li.querySelector('[data-open]').onclick = () => opened(x, a); const s = li.querySelector('.mts-sw'); if (s) s.onclick = () => { if (busy.has(x.id)) return; s.setAttribute('aria-busy', 'true'); flip(x, a, s.getAttribute('aria-checked') !== 'true').then((t) => { if (t) oops(a, t); }); }; });
        fades(body, tops);
      }
      const find = (id) => (tab === 'alerts' ? (ws || []).find((x) => x.id === id) : tasks().find((x) => x.id === id) || (() => { const e = log().find((y) => y.id === id && y.once); return e && { id, name: e.name, chat: e.chat, once: true, next: e.at, gone: true }; })());

      // ── OPENED ──
      // (In Coder's words for the same, and its red Failed: coder-schedule.js, runRows. 2027-01-01.)
      const cut = (e) => e.outcome === 'failed' && e.why === 'You stopped it.'; // (not a fault: Cancelled, as in Coder's)
      const HOW = (e) => (e.result === 'skipped' ? 'Skipped' : cut(e) ? 'Cancelled' : e.outcome === 'failed' ? 'Failed' : e.outcome === 'waiting' ? 'Needs your answer' : e.outcome === 'succeeded' ? 'Done' : 'Started');
      /** The last times: a task's runs, an alert's alerts. Pressed, that Mate's chat. */
      function recents(x, a) {
        const l = (a ? (x.alerts && x.alerts.length ? x.alerts : log().filter((e) => e.id === x.id && e.result === 'ran')).map((e) => ({ at: e.at, how: e.what || 'Alerted you' })) : log().filter((e) => e.id === x.id && e.result !== 'test').map((e) => ({ at: e.at, how: HOW(e), bad: e.outcome === 'failed' && e.result !== 'skipped' && !cut(e), why: e.why }))).slice(-20).reverse(); if (!l.length) return '';
        const day = daysOf(l);
        return '<h3 class="mts-l">Recents</h3><div class="mts-rec">' + l.map((e, i) => '<button type="button" data-chat><span>' + esc(day(e, i)) + (e.why ? '<em dir="auto">' + esc(e.why) + '</em>' : '') + '</span>' + (e.bad ? '<em class="mts-fail">Failed</em>' : '<small dir="auto"' + howClass(e.how) + '>' + esc(e.how) + '</small>') + svg(RIGHT, 14, 2) + '</button>').join('') + '</div>';
      }
      const what = (x) => (x.kind === 'page' ? String(x.url || '').replace(/^https:\/\//, '').replace(/\/$/, '') : x.kind === 'github' ? 'GitHub, ' + (x.repo || '') : x.app || { mail: 'Email', calendar: 'Calendar', linear: 'Linear', sentry: 'Sentry', pagerduty: 'PagerDuty' }[x.kind] || (cs.find((c) => c.id === x.connector) || {}).name || x.connector || 'A connector');
      function opened(x, a) {
        if (!x) return;
        const who = g(x), box = (l, v) => '<h3 class="mts-l">' + l + '</h3><p class="mts-v" dir="auto">' + esc(v) + '</p>', name = nameAt(x);
        const w = dialog(name, tall('<div class="mts-who"><span class="mts-f">' + fig(38, faceOf(who)) + '</span><small dir="auto">' + esc(nameOf(who)) + '</small>' + (x.gone ? '' : '<span class="mts-sws"></span>') + '</div><p class="gls-err" role="alert" hidden></p><p class="mts-bad mts-note" hidden></p>' +
          (a ? box('What to watch', what(x)) + (x.instructions ? box('What to do', x.instructions) : box('Alert me when', x.when || up(String(x.words || '').replace(/^When /, ''))) + (x.task ? box(x.when ? 'Also do' : 'What to do', x.task) : '')) + box('Notify me', notifyWords(x)) : (x.task ? box('What to do', x.task) : '') + box('When', when(x))) + (isLocal(who) && list().some((z) => !isLocal(z)) ? '<p class="gls-sub">' + HERE + '</p>' : '') + '<div class="mts-times"></div>', x.gone ? '' : round('del', 'Delete', U.ic('trash', 17)) + '<span class="mks-gap"></span>' + round('edit', 'Change', U.ic('pen', 17))), 'mts-open');
        const $ = (s) => w.box.querySelector(s), close = $('.gls-x');
        const state = () => { const y = find(x.id); if (!y) return; const s = $('.mts-sws'), off = isOff(y, a), f = D.activeElement && D.activeElement.closest('.mts-sws'), n = a ? W.status(y) : (off && y.failed) || ''; // (a task that paused by itself says why)
          if (s) { s.innerHTML = sw(a ? !off : !off, name, d && d.paused && !y.here ? ' disabled' : ''); s.firstChild.onclick = async () => { s.firstChild.setAttribute('aria-busy', 'true'); w.err(await flip(y, a, s.firstChild.getAttribute('aria-checked') !== 'true')); if (w.box.isConnected) state(); }; if (f) s.firstChild.focus(); } $('.mts-note').textContent = n; $('.mts-note').hidden = !n; };
        const times = () => { const y = find(x.id) || x, h = recents(y, a), e = $('.mts-times'); if (e.dataset.was === h) return; const at = e.querySelector('.mts-rec'), top = at ? at.scrollTop : 0, k = [...e.querySelectorAll('[data-chat]')].indexOf(D.activeElement); e.dataset.was = h; e.innerHTML = h; const b = [...e.querySelectorAll('[data-chat]')]; b.forEach((c) => { c.onclick = () => { w.close(); openOne(who.id); }; }); if (at && b.length) e.querySelector('.mts-rec').scrollTop = top; if (k >= 0 && b[k]) b[k].focus(); };
        state(); times();
        // (Kept as it is now while it is open: a run that ends, and what another device changes or deletes.)
        const same = (y) => JSON.stringify([nameAt(y), y.task, y.instructions, y.words, y.chat, y.gone, y.url, notifyWords(y), a ? y.when : when(y)]), was = same(x);
        live = () => { if (!w.box.isConnected) { live = null; return; } const y = find(x.id); if (!y || same(y) !== was) { live = null; w.close(); if (y) opened(y, a); return; } state(); times(); };
        if (!x.gone) {
          $('[data-edit]').onclick = () => { const y = find(x.id) || x; w.close(); if (a) alertForm(y); else taskForm(y); };
          $('[data-del]').onclick = async () => { if (!(await ask('Delete “' + name + '”?', nameOf(who) + (a ? ' will not watch it any more.' : ' will not do it again.'), 'Delete'))) return; const r = a ? await wpost({ action: 'remove', id: x.id }) : await post({ remove: x.id }); if (r.status !== 200) return w.err(say(r, 'That did not work. Try again.')); w.close(); tell.textContent = name + ' was deleted'; const n = D.getElementById('mtsNew'); if (n) n.focus(); };
        }
        close.focus();
      }

      // ── NEW, AND CHANGED ──
      const LONG = 2000, WORDS = 4000;
      const opt = (v, n, on) => '<option value="' + esc(v) + '"' + (on ? ' selected' : '') + '>' + esc(n) + '</option>', DAYS = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];
      const foot = (x) => '<button type="submit" class="mks-b is-k">' + (x ? 'Save' : 'Create') + '</button>';
      function form(title, x, inner, send) {
        const w = dialog(title, tall('<div class="mts-whose"></div>' + hereNote(g(x || { chat: S.project ? S.project.id : MAIN })) + inner, foot(x), true), 'mts-form is-kept'), $ = (s) => w.box.querySelector(s);
        const who = whose($('.mts-whose'), x, (id) => { const y = list().find((z) => z.id === id); $('.mts-here').outerHTML = hereNote(y); }); let going = false;
        w.box.addEventListener('input', () => { w.err(''); asked(w.box, null, ''); }); // (What was wrong is being put right.)
        w.box.onsubmit = async (e) => {
          e.preventDefault(); if (going) return; const stop = (t, at) => { w.err(t); const b = at && $(at); if (b) b.focus(); return null; }, b = send(who.value(), stop, $, w); if (!b) return;
          const go = $('[type="submit"]'), was = go.textContent, on = D.activeElement === go; going = true; w.err(''); go.disabled = true; if (b.look) go.textContent = 'Checking…';
          const had = tasks().map((y) => y.id), had0 = !(ws || []).length, r = b.look ? await wpost(b.look) : await post(b.task); going = false; if (r.status === 200) { if (b.look && !x && had0 && b.look.notifyOn) setTimeout(() => offer(devs), 0); if (b.task) seen(tasks().find((y) => (x ? y.id === x.id : !had.includes(y.id)))); tell.textContent = x ? 'Saved' : 'Created'; return w.close(); }
          go.disabled = false; go.textContent = was; if (on && !D.activeElement.matches('input, select, textarea')) go.focus(); if (r.data && r.data.question && $('#mtsWhen')) return asked(w.box, $('#mtsWhen'), say(r, '')); w.err(say(r, 'That did not work. Try again.'));
        };
        return { ...w, $ };
      }
      function taskForm(x) {
        const its = x && !x.once && x.time && x.tz && x.tz !== zone() && okZone(x.tz) ? x.tz : ''; // (another place's clock)
        const every = x ? (x.once ? 'once' : x.every || 'day') : 'day', days = x && Array.isArray(x.days) ? x.days : ['mon'], at = new Date(x && x.once && x.next ? x.next : Date.now() + HOUR), atStr = at.getFullYear() + '-' + two(at.getMonth() + 1) + '-' + two(at.getDate()) + 'T' + two(at.getHours()) + ':' + two(at.getMinutes());
        const w = form(x ? 'Change task' : 'New task', x, '<label class="gls-l" for="glsTask">What to do</label><textarea id="glsTask" class="gls-in" rows="3" placeholder="Read my email and tell me what matters.">' + esc(x ? x.task || '' : '') + '</textarea>' +
          '<label class="gls-l" for="glsEvery">How often</label><div class="gls-when"><select id="glsEvery" class="gls-in">' + [['day', 'Every day'], ['weekday', 'Every weekday'], ['week', 'Every week'], ['month', 'Every month'], ['hours', 'Every few hours'], ['once', 'Once']].map((o) => opt(o[0], o[1], o[0] === every)).join('') + '</select>' +
            '<input id="glsTime" class="gls-in" type="time" aria-label="Time" value="' + esc((x && x.time) || '08:00') + '" data-for="day weekday week month">' +
            '<select id="glsDay" class="gls-in" aria-label="Day of the month" data-for="month">' + Array.from({ length: 28 }, (_, k) => opt(k + 1, 'Day ' + (k + 1), Number((x && x.day) || 1) === k + 1)).join('') + '</select>' +
            '<select id="glsHours" class="gls-in" aria-label="How many hours" data-for="hours">' + Array.from({ length: 12 }, (_, k) => opt(k + 1, k ? k + 1 + ' hours' : '1 hour', Number((x && x.hours) || 3) === k + 1)).join('') + '</select>' +
            '<input id="glsAt" class="gls-in" type="datetime-local" max="9999-12-31T23:59" aria-label="Day and time" value="' + atStr + '" data-for="once"></div>' +
          '<fieldset class="gls-days" data-for="week"><legend class="gls-sr-only">Days</legend>' + DAYS.map((k) => '<label><input type="checkbox" value="' + k[0] + '"' + (days.includes(k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '</fieldset>' + (its ? '<p class="gls-sub mts-in" data-for="day weekday week month">In ' + esc(placeOf(its)) + '.</p>' : ''),
        (chat, stop, $, b) => {
          const ev = $('#glsEvery').value, task = $('#glsTask').value.trim(), picked = [...b.box.querySelectorAll('.gls-days input:checked')].map((c) => c.value);
          if (!task) return stop('Say what it should do.', '#glsTask'); if (task.length > LONG) return stop(tooLong(task, LONG), '#glsTask');
          if (ev === 'week' && !picked.length) return stop('Choose at least one day.', '.gls-days input');
          if (ev === 'once' ? !(new Date($('#glsAt').value) > Date.now() + 6e4) : ev !== 'hours' && !$('#glsTime').value) return stop(ev === 'once' ? 'Choose a time that is still to come.' : 'Choose a time.', ev === 'once' ? '#glsAt' : '#glsTime');
          const how = ev === 'once' ? { at: $('#glsAt').value.replace('T', ' ').slice(0, 16) } : { every: ev, ...(ev === 'hours' ? { hours: Number($('#glsHours').value) } : { time: $('#glsTime').value }), ...(ev === 'week' ? { days: picked } : {}), ...(ev === 'month' ? { day: Number($('#glsDay').value) } : {}) };
          // (A task's time stays by the clock it was made for, as its box says; one single time is by the clock here. Only what changed is sent.)
          const o = { chat, task, ...(x && !b.box.querySelector('.gls-when .is-typed, .gls-days .is-typed') ? {} : { ...how, time_zone: its && how.time ? its : zone() }) };
          return { task: x ? { edit: { id: x.id, ...o } } : { add: o } };
        });
        const shows = () => w.box.querySelectorAll('[data-for]').forEach((e) => { e.hidden = !e.dataset.for.split(' ').includes(w.$('#glsEvery').value); }); shows(); w.$('#glsEvery').addEventListener('change', shows); w.$('#glsTask').focus();
      }
      /** One with exact words to look for, or of a fixed kind, from before: it keeps its own fields. */
      const fixed = (x) => !x.when && (!['page', 'app'].includes(x.kind) || !x.instructions || !!x.text || /^(appears|gone|new)$/.test((x.on || [])[0] || ''));
      /** What it does, in the person's words; one from before told when and what in two boxes. */
      const saysOf = (x) => x.instructions || (x.when ? 'When ' + x.when + (x.task ? (/[.!?]$/.test(x.when) ? ' ' : ', ') + x.task : '') : '');
      function alertForm(x) {
        const title = x ? 'Change alert' : 'New alert';
        if (x && fixed(x)) {
          const w = form(title, x, '<label class="gls-l" for="glsTask">What to do</label><textarea id="glsTask" class="gls-in" rows="3" placeholder="Tell me what is new.">' + esc(x.task || '') + '</textarea><div class="glw-ev"></div>' + notifyHTML(x), (chat, stop, $) => {
            const task = $('#glsTask').value.trim(); if (!task) return stop('Say what it should do.', '#glsTask'); if (task.length > LONG) return stop(tooLong(task, LONG), '#glsTask');
            const b = W.read($('.glw-ev'), x.kind, x), n = told(); return b.error ? stop(b.error, b.at) : n.error ? stop(n.error, '#mtsNotify') : { look: { action: 'edit', id: x.id, chat, task, ...b, ...n } };
          }), told = notify(w.box);
          W.wire(w.$('.glw-ev'), x.kind, x, { esc }, apps[x.kind], () => { w.close(); X.plugins(); }); w.$('#glsTask').focus(); return;
        }
        const app = (id, name) => ({ id, name, pic: logoOf(id, name) }), was = x && x.kind === 'app' ? x.connector : '', those = [{ id: '', name: 'A web page', pic: '<span class="mts-lg">' + svg(GLOBE, 22, 1.8) + '</span>' }, ...cs.map((c) => ({ ...app(c.id, c.name), ...(c.why && c.id !== was ? { off: true, why: c.why } : {}) }))], said = x ? saysOf(x) : '';
        if (was && !those.some((c) => c.id === was)) those.push(app(was, x.app || was)); // (turned off, or signed out of, since)
        those.push(...those.splice(1).sort((m, n) => String(m.name).localeCompare(String(n.name), undefined, { sensitivity: 'base', numeric: true }))); // (A to Z, as every list of connectors)
        const w = form(title, x, '<div class="mts-what"></div><div class="mts-link"><label class="gls-l" for="glwUrl">Link</label><input id="glwUrl" class="gls-in" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="2000" placeholder="https://" value="' + esc(x && x.url ? x.url : '') + '"></div>' +
          '<label class="gls-l" for="mtsWhen">What to do</label><textarea id="mtsWhen" class="gls-in mts-grow" rows="1">' + esc(said) + '</textarea>' + W.often('', x, esc, true, 'every') + notifyHTML(x) +
          '<button type="button" class="mts-more" aria-expanded="false" aria-controls="mtsMore">More options' + svg(DOWN, 14, 2) + '</button><div id="mtsMore" hidden>' + W.often('', x, esc, x ? x.again !== false : true, 'rest') + '</div>', (chat, stop, $) => {
          const url = $('#glwUrl').value.trim(), con = pick.value(), words = $('#mtsWhen').value.trim(), n = told(), st = $('#glwStop');
          if (!con && !/^(https:\/\/)?[^\s/]+\.[^\s]+$/i.test(url)) return stop('Give the page’s whole address, starting with https://.', '#glwUrl');
          if (!words) return stop('Say what to do, and when.', '#mtsWhen'); if (words.length > WORDS) return stop(tooLong(words, WORDS), '#mtsWhen');
          if (n.error) return stop(n.error, '#mtsNotify');
          // (Words that were not touched are not sent: an older one stays as it was made.)
          return { look: { action: x ? 'edit' : 'add', ...(x ? { id: x.id } : {}), chat, kind: con ? 'app' : 'page', ...(con ? { connector: con } : { url }), ...(x && words === said.trim() ? {} : { instructions: words }), ...n, minutes: Number($('#glwEvery').value), ...(!x || st.value !== st.dataset.was ? { days: Number(st.value) } : {}), again: $('#glwAgain').checked } };
        }), $ = w.$, told = notify(w.box), words = $('#mtsWhen'), fit = grow(words);
        const kind = () => { const con = pick.value(); $('.mts-link').hidden = !!con; words.placeholder = con ? 'When something new is added, tell me what it is.' : 'When it’s back in stock, tell me.'; fit(); };
        const pick = pickOne($('.mts-what'), 'What to watch', those, was, () => { w.err(''); kind(); });
        kind(); $('.mts-more').onclick = () => { const b = $('.mts-more'), y = $('#mtsMore').hidden; $('#mtsMore').hidden = !y; b.setAttribute('aria-expanded', y); if (y) b.scrollIntoView({ block: 'nearest' }); }; $(was ? '#mtsWhen' : '#glwUrl').focus();
      }

      // ── THE WIDTH, THE DAY, AND WHAT IS READ ──
      const fits = () => !PHU() && wrap.clientWidth >= 700; wide = fits(); paint();
      if (window.ResizeObserver) { ro = new ResizeObserver(() => { const y = fits(); if (y !== wide) { wide = y; paint(); } else if (wide) fades(body, tops); }); ro.observe(wrap); }
      // (Past midnight, today is another day.)
      clock = setInterval(() => { const t = +mid(Date.now()); if (t === today) return; if (+week === +weekOf(today)) { week = weekOf(t); if (+day === today) day = mid(t); } today = t; paint(); }, 3e4);
      if (S.glOff) return;
      // (`gfAgain`: read again by a pull on a phone, phone-pull.js. What did not come is said over what is there.)
      const read = async () => { const [a, r] = await Promise.all([call(AT).then(wset), Promise.all([call(base()), refresh()]).then(([x]) => set(x))]); return (tab === 'tasks' ? r : a).status === 200 ? true : tab === 'tasks' || wBad ? null : false; };
      wrap.gfAgain = read; await read();
      // READ AGAIN WHILE IT IS OPEN (2026-12-30), as Coder's: another device's changes, and runs as they end. Not under a form or a question,
      // nor while a press is on its way; what could not be read leaves the page as it is.
      let reading = false;
      const again = async () => {
        const free = () => { const n = D.querySelectorAll('.gls-veil').length; return wrap.isConnected && !D.hidden && !busy.size && (!n || (n === 1 && !!D.querySelector('.gls-veil .mts-open'))); }; if (reading || !free()) return; reading = true;
        const [t, l] = await Promise.all([call(base()), call(AT)]).catch(() => []); reading = false; if (!t || !free()) return; const was = JSON.stringify([d, ws, bad, wBad]);
        if (t.status === 200 && t.data) { if (!d) bad = ''; d = t.data; } if (l.status === 200 && l.data && l.data.watches) { if (!ws) wBad = ''; ws = l.data.watches; apps = l.data.apps || {}; cs = l.data.connectors || []; devs = l.data.devices; }
        if (JSON.stringify([d, ws, bad, wBad]) !== was) paint(); if (live) live();
      };
      if (wrap.isConnected) look = setInterval(again, Number(window.__lscLookMs) > 0 ? Number(window.__lscLookMs) : 15000);
    }
    return { open };
  };
})();
