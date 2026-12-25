// A TEAM'S OWN PAGES (2026-12-25; the switch and everything around them: team.js): Overview, People, a person's chats, Usage, Shared,
// Billing and Settings for the Owner; Overview, People and the chats they may read for a Premium seat; "You and this team" for
// everybody. What somebody can't do isn't drawn, and the server refuses it whatever is drawn (src/team-routes.mjs).
//
// SECURITY, for signing in with the company's own account and two steps for everybody: `gfTeam.security = (box, view, api) => {}`
// draws that part of Settings, with api = { call, draw, window, sure }. Until something does, it says "Coming soon".
(function () {
  'use strict';
  const T = window.gfTeam, esc = T.esc, day = T.day, why = T.why, D = window.gofartherDesktop, $ = (id) => document.getElementById(id);
  const S = { key: '', page: null, v: null, u: null, s: null, b: null, p: null, r: null, x: '', err: '', at: 0, wait: '', until: 0, all: false, tools: false, reading: '' };
  const api = (path, body) => T.call('/' + T.here() + path, body);
  const boss = () => !!(S.v && S.v.me.role === 'owner'), sees = () => !!(S.v && S.v.me.sees);
  const NAV = [['team', 'Overview', 'over', 1], ['team-people', 'People', 'team', 1], ['team-usage', 'Usage', 'usage', 2], ['team-shared', 'Shared', 'shared', 2], ['team-billing', 'Billing', 'bill', 3], ['team-settings', 'Settings', 'set', 2], ['team-you', 'You', 'me', 0]];
  const KEY = { 'team-person': 'team-people' }, may = (k) => { const n = NAV.find(([x]) => x === (KEY[k] || k)); return !!n && (n[3] === 0 || (n[3] === 1 ? sees() : boss() && !(n[3] === 3 && T.phone))); };
  const nav = () => NAV.filter(([k, , , w]) => may(k) && (w > 0 || !boss()));
  const btn = (a, words, o = {}) => '<button type="button" class="' + (o.link ? 'tm-link' : 'tm-btn') + (o.main ? ' is-main' : '') + (o.bad ? ' is-bad' : '') + '" data-do="' + esc(a) + '"' + (o.off ? ' disabled' : '') + (o.label ? ' aria-label="' + esc(o.label) + '"' : '') + '>' + esc(words) + '</button>';
  const row = (left, right, o = {}) => '<div class="tm-row' + (o.cls ? ' ' + o.cls : '') + '">' + left + (right ? '<div class="tm-end">' + right + '</div>' : '') + '</div>';
  const two = (b, s) => '<span class="tm-two"><b>' + esc(b) + '</b>' + (s ? '<small>' + esc(s) + '</small>' : '') + '</span>', head = (h, sub, right) => '<div class="tm-head"><div><h1>' + esc(h) + '</h1><p class="tm-sub">' + sub + '</p></div>' + (right || '') + '</div>';
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000), d = new Date(t), y = new Date(Date.now() - 864e5); return m < 1 ? 'Just now' : m < 60 ? m + ' min ago' : d.toDateString() === new Date().toDateString() ? 'Today ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : d.toDateString() === y.toDateString() ? 'Yesterday' : day(t); };
  const say = (t, b) => '<div class="tm-say" role="status"><p>' + esc(t) + '</p>' + (b || '') + '</div>', per = (e) => (e === 'year' ? 'a year' : 'a month');
  const sw = (id, on, label, off) => '<input type="checkbox" class="cd-switch" role="switch" aria-label="' + esc(label) + '" data-sw="' + esc(id) + '"' + (on ? ' checked' : '') + (off ? ' disabled' : '') + '>';
  const pick = (id, now, list, label) => '<select class="tm-sel" aria-label="' + esc(label) + '" data-pick="' + esc(id) + '">' + list.map(([k, w]) => '<option value="' + esc(k) + '"' + (k === now ? ' selected' : '') + '>' + esc(w) + '</option>').join('') + '</select>';
  const every = () => (S.v.bill ? S.v.bill.every : 'month'), seats = () => (S.v.prices ? S.v.prices.seats : []), seatOf = (k) => seats().find((x) => x.id === k) || { name: k === 'standard' ? 'Standard' : 'Premium' };
  const seatWords = (k) => { const x = seatOf(k); return x.name + (x.price && S.v.state !== 'free' ? ' ' + x.price[every()] : x.times > 1 ? ' ' + timesWords(x) : ''); }, timesWords = (x) => (Number.isInteger(x.times) ? '' : 'about ') + Math.round(x.times) + 'x';
  const person = (uid) => S.v.people.find((p) => p.uid === uid) || (S.v.left || []).find((p) => p.uid === uid);
  const use = (uid) => (S.u && S.u.people.find((p) => p.uid === uid)) || {};
  const bar = (u, wide) => (u.used === undefined ? '' : '<span class="tm-bar' + (wide ? ' is-wide' : '') + '" role="progressbar" aria-label="Used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + u.used + '"><i style="width:' + Math.min(100, u.used) + '%"' + (u.used >= 80 ? ' class="is-near"' : '') + '></i></span><span class="tm-used">' + u.used + '% used</span>');

  // ── ASKING ── Each page asks for what it draws, when it opens and every half minute while it is looked at.
  async function load() {
    const k = S.key, team = T.here(); if (!team) return;
    const q = new URLSearchParams(location.search);
    const v = await api(S.wait || k === 'team-billing' ? '?fresh=1' : ''); if (team !== T.here() || k !== S.key) return;
    if (v.status !== 200) { S.err = why(v); return draw(); }
    S.v = v.data; S.err = ''; S.at = Date.now(); T.asked = S.v.me.ask || null;
    if (!may(k)) { const n = nav()[0]; if (n) return show(n[0]); }
    const more = [];
    if (boss() && ['team', 'team-people', 'team-usage'].includes(k)) more.push(api('/usage').then((r) => { if (r.status === 200) S.u = r.data; }));
    if (boss() && k === 'team-shared') more.push(api('/shared').then((r) => { if (r.status === 200) S.s = r.data; else S.err = why(r); }));
    if (boss() && k === 'team-billing') more.push(api('/bills').then((r) => { S.b = r.status === 200 ? r.data : { bills: [], err: why(r) }; }));
    if (k === 'team-person') { const uid = q.get('who') || ''; more.push(api('/person?uid=' + encodeURIComponent(uid)).then((r) => { S.p = r.status === 200 ? r.data : { err: why(r), person: { uid } }; })); if (S.reading) more.push(read(S.reading)); }
    draw(); await Promise.all(more); if (k === S.key) draw();
    if (S.wait) paid();
  }
  async function read(id) { const uid = new URLSearchParams(location.search).get('who') || '', r = await api('/read?uid=' + encodeURIComponent(uid) + '&chat=' + encodeURIComponent(id)); if (S.reading === id) S.r = r.status === 200 ? r.data : { err: why(r) }; }
  setInterval(() => { if (on() && document.visibilityState === 'visible' && Date.now() - S.at > (S.reading ? 5000 : 30000) && !document.querySelector('.tm-over') && !(document.activeElement && document.activeElement.matches('.tm-page select,.tm-page input'))) { S.at = Date.now(); load(); } }, 2500);
  const on = () => !!(S.page && S.page.isConnected);
  /** Back from paying, or paid in the computer's browser: looked for until it is there. */
  function paid() {
    const n = S.v.more ? S.v.more.spent : 0; if (S.had === undefined) S.had = S.wait === 'back' ? -1 : n;
    if (n > S.had && n > 0) { S.wait = ''; S.had = undefined; S.x = 'Paid. It’s added.'; return draw(); }
    if (Date.now() > S.until) { S.wait = ''; S.had = undefined; S.x = 'No payment yet. If you paid, it can take a few minutes to show here.'; return draw(); }
    setTimeout(() => { if (on() && S.wait) load(); }, 3000);
  }

  // ── THE PAGES ──
  const PAGES = {
    team() {
      const P = S.v.people, busy = P.filter((p) => p.now).length, done = P.reduce((a, p) => a + (p.done || 0), 0), asks = P.filter((p) => p.ask), num = (n, w) => '<div><b>' + n + '</b><small>' + w + '</small></div>', rest = P.filter((p) => p.uid !== S.v.me.uid);
      return head('Overview', 'What your team is working on.') + asks.map((p) => row(T.face(p) + two(p.name + ' ran out', 'Asked for more ' + ago(p.ask).toLowerCase()), btn('out:' + p.uid, 'Answer', { main: 1 }), { cls: 'is-ask' })).join('') +
        '<div class="tm-nums">' + num(P.length, P.length === 1 ? 'person' : 'people') + num(busy, 'working now') + num(done, 'jobs finished this week') + '</div>' +
        (rest.length ? P.filter((p) => p.last || p.uid !== S.v.me.uid).map((p) => row(T.face(p) + two(p.name, p.last ? (p.last.title ? p.last.title + ' · ' : 'A chat with ') + (p.last.kind === 'mate' ? 'Mate' : 'Coder') : 'Nothing yet'), p.last ? '<span class="tm-when' + (p.now ? ' is-now' : '') + '">' + (p.now ? 'Working now' : esc(ago(p.last.at))) + '</span>' : '')).join('') : say('Nobody else is here yet.', boss() ? btn('invite', 'Invite people', { main: 1 }) : ''));
    },
    'team-people'() {
      const v = S.v, P = v.people, c = (f) => P.filter((p) => p.role !== 'owner' && f(p)).length, prem = c((p) => p.kind !== 'standard'), std = c((p) => p.kind === 'standard');
      const sub = P.length + (P.length === 1 ? ' person' : ' people') + ' · Owner' + (prem ? ', ' + prem + ' Premium' : '') + (std ? ', ' + std + ' Standard' : '') + (v.bill && v.state !== 'free' ? ' · ' + v.bill.nextPrice + ' ' + per(v.bill.every) : '');
      const choices = seats().map((x) => [x.id, seatWords(x.id)]);
      const kind = (p) => (!boss() ? '<span class="tm-kind">' + T.kind(p) + '</span>' : '<span class="tm-kind">' + (p.role === 'owner' ? '<b>Owner</b>' : '') + (seats().length ? pick('seat:' + p.uid, p.kind, choices.filter(([k]) => p.role !== 'owner' || k !== 'standard'), 'Seat of ' + p.name) : p.role === 'owner' ? '' : esc(T.kind(p))) + (p.next ? '<small>' + esc(seatWords(p.next.kind)) + ' from ' + esc(day(p.next.at)) + '</small>' : '') + '</span>');
      return head('People', esc(sub), boss() ? btn('invite', 'Invite', { main: 1 }) : '') + P.map((p) => row('<button type="button" class="tm-who" data-do="person:' + p.uid + '">' + T.face(p) + two(p.name, [p.does, p.email].filter(Boolean).join(' · ')) + '</button>', kind(p) + (boss() ? '<span class="tm-use">' + bar(use(p.uid)) + '</span><button type="button" class="tm-dots" data-do="menu:' + p.uid + '" aria-label="More for ' + esc(p.name) + '" aria-haspopup="menu">' + T.icon.dots + '</button>' : ''), { cls: 'is-person' })).join('') +
        (v.invites || []).map((i) => row('<span class="tm-av is-wait" aria-hidden="true">' + esc(i.email[0].toUpperCase()) + '</span>' + two(i.email, seatOf(i.kind).name + ' · invited ' + ago(i.at).toLowerCase() + ', until ' + day(i.until)), btn('again:' + i.id, 'Send again', { link: 1 }) + btn('uninvite:' + i.id, 'Cancel', { link: 1 }))).join('') +
        (v.late || []).map((i) => row('<span class="tm-av is-wait" aria-hidden="true">' + esc(i.email[0].toUpperCase()) + '</span>' + two(i.email, 'This invite ran out ' + day(i.until)), btn('again:' + i.id, 'Send again', { link: 1 }) + btn('uninvite:' + i.id, 'Remove', { link: 1 }))).join('') +
        ((v.left || []).length ? '<h2>Not in the team any more</h2>' + v.left.map((p) => row('<button type="button" class="tm-who" data-do="person:' + p.uid + '">' + T.face(p) + two(p.name, p.email + ' · until ' + day(p.removed)) + '</button>', '<small>' + p.chats + (p.chats === 1 ? ' chat' : ' chats') + '</small>')).join('') : '');
    },
    'team-person'() {
      const d = S.p; if (!d) return say('Loading…'); if (d.err) return say(d.err, btn('go:team-people', 'Back to People'));
      const p = d.person, first = p.name.split(' ')[0], me = p.uid === S.v.me.uid, top = '<div class="tm-top">' + T.face(p, 'is-big') + '<div><h1>' + esc(p.name) + '</h1><p class="tm-sub">' + esc([p.does, p.removed ? 'not in the team since ' + day(p.removed) : T.kind(p)].filter(Boolean).join(' · ')) + '</p></div></div>';
      if (S.reading) {
        const r = S.r;
        return '<button type="button" class="tm-link" data-do="shut">‹ ' + esc(p.name) + '</button>' + (!r ? say('Opening…') : r.err ? say(r.err) : '<div class="tm-head"><div><h1>' + esc(r.chat.title) + '</h1><p class="tm-sub">' + (r.chat.kind === 'mate' ? 'Mate' : 'Coder') + ' · ' + (r.chat.running ? 'working now' : esc(ago(r.chat.at))) + '</p></div><span class="tm-eye">' + T.icon.eye + '<span>View only</span></span></div><div class="tm-chat" tabindex="0" aria-label="The chat">' + (r.events.map((e) => (e.type === 'user' ? '<div class="tm-ask">' + esc(e.text) + '</div>' : e.type === 'step' ? '<div class="tm-step">' + esc(e.text) + '</div>' : '<div class="tm-ans">' + esc(e.text) + '</div>')).join('') || '<p class="tm-dim">Nothing is written in it yet.</p>') + '</div><p class="tm-dim">' + esc(first) + ' sees that you opened this chat.</p>');
      }
      const list = d.chats || [];
      const no = me ? 'These are your own. Open them from your chats.' : p.role === 'owner' ? 'Nobody in the team can read the owner’s chats.' : !d.reads ? 'Only the owner can read what Premium seats ask the AI.' : !d.agreed ? first + ' hasn’t agreed yet that others can read their chats here, so there is nothing to read.' : '';
      return top + '<p class="tm-part">What ' + esc(first) + ' asked Coder and Mate</p>' + (list.length ? list.map((c) => row(two(c.title, c.local ? 'Its words stay on that computer' : c.kind === 'mate' ? 'Mate' : 'Coder'), '<span class="tm-when' + (c.running ? ' is-now' : '') + '">' + (c.running ? 'Working now' : esc(ago(c.at))) + '</span>' + (c.open ? btn('read:' + c.id, 'Read', { label: 'Read ' + c.title }) : ''))).join('') : no ? '' : say('Nothing yet.')) + (no ? '<p class="tm-dim">' + esc(no) + '</p>' : '') +
        (me || !d.reads ? '' : '<p class="tm-dim">' + esc(first) + ' can see each time a chat is opened. Chats on ' + esc(first) + '’s own computer and in Personal can’t be read here' + (boss() ? ', and neither can chats from before they agreed' : '') + '.</p>');
    },
    'team-usage'() {
      const v = S.v, u = S.u, m = v.more; if (!u) return head('Usage', 'This month.') + say('Loading…'); if (u.free) return head('Usage', 'This month.') + say('This team is free to use, and has no limit.');
      const at = Math.max(0, ...u.people.map((p) => p.resetsAt || 0));
      return head('Usage', 'This month.' + (at ? ' Starts again on ' + esc(day(at)) + '.' : '')) + (S.wait ? '<p class="tm-note" role="status">' + (S.wait === 'back' ? 'Checking your payment…' : 'The payment page is open in your browser. This page changes by itself when the payment is in.') + '</p>' : S.x ? '<p class="tm-note" role="status">' + esc(S.x) + '</p>' : '') +
        u.people.map((x) => { const p = person(x.uid) || x; return row(T.face(p) + two(p.name, seatOf(x.kind).name + (x.spent ? ' · ' + T.usd(x.spent) + ' more this month' : '')), x.down ? '<small>Can’t be reached just now</small>' : '<span class="tm-use is-wide">' + bar(x, true) + '</span><span class="tm-give">' + (x.ask ? btn('out:' + x.uid, 'Answer', { main: 1 }) : !T.phone && (x.used >= 80 || x.stopped) ? btn('out:' + x.uid, 'Give more', { link: 1 }) : '') + '</span>', { cls: 'is-usage' }); }).join('') +
        '<p class="tm-dim">Coder and Mate share one amount for each person. When somebody runs out, only they stop: they wait, or ask you for more.</p>' +
        (m && v.sold ? '<h2>Give more</h2>' + row(two('Give somebody more, once', 'Off until you turn it on. You see the price and pay each time; nothing is ever charged by itself.'), sw('more', m.on, 'Give somebody more, once')) + (m.on ? row(two('Most for the team in a month', T.usd(m.spent) + ' of ' + T.usd(m.cap) + ' spent this month, before tax'), caps('cap', m.cap)) + row(two('Most for one person in a month'), caps('each', m.each)) : '') : '');
    },
    'team-shared'() {
      const s = S.s; if (!s) return head('Shared', 'Everyone in the team gets these.') + say(S.err || 'Loading…');
      const M = [['allow', 'Everyone decides'], ['ask', 'Ask'], ['deny', 'Never']], perm = (p) => row(two(p.label, p.mode === 'deny' ? 'Nobody in the team can turn this on' : p.mode === 'ask' ? 'People can make it stricter, not looser' : p.hint || ''), pick('perm:' + p.key, p.mode, M, p.label)), tools = s.tools || [], set = tools.filter((p) => p.mode !== 'allow').length;
      return head('Shared', 'Everyone in the team gets these.', btn('add', 'Add', { main: 1 })) +
        '<p class="tm-part">Connectors</p>' + (s.connectors.map((c) => row(two(c.name, 'Each person signs in with their own account'), sw('connector:' + c.name, c.on, c.name) + btn('drop:connector:' + c.name, 'Remove', { link: 1 }))).join('') || '<p class="tm-dim">None yet. Add one, and everybody finds it under Plugins.</p>') +
        '<p class="tm-part">Skills</p>' + (s.skills.map((k) => row(two(k.name, (k.description || '') + (k.by ? ' · Added by ' + k.by : '')), sw('skill:' + k.name, k.on, k.name) + btn('editskill:' + k.name, 'Edit', { link: 1 }) + btn('drop:skill:' + k.name, 'Remove', { link: 1 }))).join('') || '<p class="tm-dim">None yet. A skill tells Coder and Mate how your team does something.</p>') +
        '<p class="tm-part">What Mate may do</p>' + s.perms.map(perm).join('') + (tools.length ? '<button type="button" class="tm-link tm-all" data-do="tools" aria-expanded="' + S.tools + '">' + (S.tools ? 'Show less' : 'Show all ' + tools.length + ' more' + (set ? ', ' + set + ' set' : '')) + '</button>' + (S.tools ? tools.map(perm).join('') : '') : '');
    },
    'team-billing'() {
      const v = S.v, B = v.bill, b = S.b || { bills: [] }, e = B && B.every, st = v.state; if (!B) return head('Billing', '') + say('Only the owner sees this.');
      if (st === 'free') return head('Billing', 'This team is free.') + say('There is nothing to pay.');
      if (!v.sold && !b.bills.length) return head('Billing', 'Team, paid ' + e + 'ly.') + say(b.err || 'Payments are switched off just now.');
      const lines = seats().slice().reverse().map((x) => { const p = v.people.filter((q) => (q.next ? q.next.kind : q.kind) === x.id && q.role !== 'owner'), n = p.length; return n ? row(two(n + ' ' + x.name + (n === 1 ? ' seat' : ' seats'), p.map((q) => q.name).join(', ')), T.usd(x.cents * n * (e === 'year' ? v.prices.yearPays : 1))) : ''; }).join('');
      const own = v.people.find((p) => p.role === 'owner'), warn = { past_due: 'Your last payment didn’t go through. The team works until ' + day(B.graceUntil) + '; then it turns read only until it’s paid. Change the card before then.', unpaid: 'The team is read only, because the last payment didn’t go through. Change the card, and it opens again as soon as it’s paid.', stopped: 'The team is paused while a payment is being looked into with your bank.', ending: 'Cancelled. Everybody can work until ' + day(B.end) + '. After that the team is read only, and everybody can save a copy of their chats.', ended: 'The team’s plan has ended. It is read only, and everybody can save a copy of their chats.' }[st], spare = B.cents > B.nextCents;
      return head('Billing', 'Team, paid ' + e + 'ly.') + (S.x ? '<p class="tm-note" role="status">' + esc(S.x) + '</p>' : '') + (warn ? '<p class="tm-warn" role="status">' + esc(warn) + '</p>' : '') +
        (st === 'ended' ? '<div class="tm-btns">' + btn('restart', 'Start the plan again', { main: 1 }) + '</div>' : st === 'ending' ? '<div class="tm-btns">' + btn('resume', 'Keep the plan', { main: 1 }) + '</div>' : '<div class="tm-nums"><div><b>' + esc(B.nextPrice) + '</b><small>next bill, ' + esc(day(B.end)) + ', plus tax</small></div></div>') +
        row(two('Your seat', seatOf(own.next ? own.next.kind : own.kind).name), esc(seatOf(own.next ? own.next.kind : own.kind).price[e])) + lines +
        (spare && st !== 'ended' ? '<p class="tm-dim">Seats for ' + esc(B.price) + ' ' + per(e) + ' are paid until ' + esc(day(B.end)) + '. A free one is used first when somebody joins.</p>' : '') +
        (e === 'month' && st === 'active' ? row(two('Pay yearly', 'Save ' + v.prices.save + '%, ' + B.yearly + ' a year'), btn('yearly', 'Switch')) : '') +
        (B.customer ? row(two('Card', b.card ? 'Ends in ' + b.card.last4 : b.err || 'Kept by our payment service'), btn('portal', 'Change')) : '') +
        b.bills.map((x) => row(two(day(x.at), x.price + ', ' + (x.paid === false ? 'not paid' : 'paid')), x.url ? '<a class="tm-link" href="' + esc(x.url) + '" target="_blank" rel="noopener">Receipt</a>' : '')).join('') +
        (st === 'active' || st === 'past_due' || st === 'unpaid' ? row(two('Cancel the plan', 'Everybody can work until ' + day(B.end) + '. No money back for days that are left.'), btn('cancel', 'Cancel plan', { link: 1, bad: 1 })) : '');
    },
    'team-settings'() {
      const v = S.v, o = v.opens || [], l = v.log || [];
      return head('Settings', 'Only you, the owner, see this.') + (S.x ? '<p class="tm-note" role="status">' + esc(S.x) + '</p>' : '') + '<p class="tm-part">Security</p><div data-tm-security>' + row(two('Company sign-in and two-step sign-in', 'Everybody signs in with your company’s account, or with two steps'), '<small>Coming soon</small>') + '</div>' +
        '<p class="tm-part">Privacy</p>' + row(two('Who can read AI chats', 'You read Premium and Standard seats’ chats; Premium seats read Standard seats’. Each person agrees first. Nobody reads yours.')) + row(two('Who opened which chat', 'Everyone can see their own'), btn('list:opens', S.all === 'opens' ? 'Hide' : 'See list', { link: 1 })) + (S.all === 'opens' ? list(o.map((x) => [x.by + ' opened a chat of ' + x.who, x.at]), 'No chat was opened yet.') : '') +
        '<p class="tm-part">Team</p>' + row(two('Name', v.name), btn('rename', 'Rename')) + row(two('List of changes', 'Who invited, removed or changed something'), btn('list:log', S.all === 'log' ? 'Hide' : 'See list', { link: 1 })) + (S.all === 'log' ? list(l.map((x) => [said(x), x.at]), 'Nothing yet.') : '') +
        row(two('Hand the team over', 'Somebody else with a Premium seat becomes the owner'), btn('hand', 'Hand over')) + row(two('Delete this team', 'Removes its chats and stops the bill'), btn('delete', 'Delete', { link: 1, bad: 1 }));
    },
    'team-you'() {
      const v = S.v, m = T.mine() || {}, own = v.me.role === 'owner', o = (v.opens || []).filter((x) => x.mine);
      return head('You and this team', esc(v.name) + ' · ' + T.kind(v.me)) + '<p class="tm-part">Who can read your AI chats here</p>' + (own ? '<p class="tm-dim">Nobody. You’re the owner.</p>' : '<div class="tm-row">' + two(T.names(v.readers || []) || 'Nobody', (v.me.agreed ? 'Chats you started since you agreed' : 'Nothing until you agree') + '. Never your Personal place, chats on your own computer, messages, passwords or saved logins.') + '</div>') +
        (own ? '' : '<p class="tm-part">Each time a chat was opened</p>' + list(o.map((x) => [x.by + ' opened “' + (x.title || 'a chat') + '”', x.at]), 'Nobody has opened a chat of yours.')) +
        '<p class="tm-part">Your work here</p>' + row(two('Save a copy of your chats', 'One file with the words of your chats in ' + v.name), btn('copy', S.copy || 'Save a copy', { off: !!S.copy })) + (own ? '' : row(two('Leave this team', 'Your chats stay with the team, and you can’t open them any more'), btn('leave', 'Leave', { link: 1, bad: 1 }))) + (S.x ? '<p class="tm-note" role="status">' + esc(S.x) + '</p>' : '');
    },
  };
  const caps = (k, now) => pick(k, String(now), [...new Set([1000, 2000, 5000, 10000, 20000, 50000, 100000, now])].filter((c) => c <= S.v.prices.pack.max).sort((a, b) => a - b).map((c) => [String(c), T.usd(c)]), k === 'cap' ? 'Most for the team in a month' : 'Most for one person in a month');
  const list = (rows, none) => (rows.length ? '<ul class="tm-list">' + rows.map(([w, t]) => '<li><span>' + esc(w) + '</span><small>' + esc(ago(t)) + '</small></li>').join('') + '</ul>' : '<p class="tm-dim">' + none + '</p>');
  const said = (x) => { const to = x.to || 'somebody', a = x.detail || '', W = { invited: 'invited ' + to, uninvited: 'cancelled the invite of ' + to, joined: 'joined', left: 'left', removed: 'removed ' + to, seat: 'gave ' + to + ' a ' + (S.v.prices ? seatWords(a) : a) + ' seat', 'seat later': 'moved ' + to + ' to ' + (S.v.prices ? seatWords(a) : a) + ' from the next bill', 'handed over': 'handed the team to ' + to, 'packs on': 'turned “Give more” on', 'packs off': 'turned “Give more” off', 'gave more': 'gave ' + to + ' ' + a + ' more', renamed: 'renamed the team to ' + a, deleted: 'deleted the team', 'brought back': 'brought the team back', permission: 'changed a permission: ' + a.replace(/ (\w+)$/, (y, w) => ', ' + ({ allow: 'everyone decides', ask: 'ask', deny: 'never' }[w] || w)), shared: 'shared ' + a, unshared: 'stopped sharing ' + a, 'shared on': 'turned ' + a + ' on', 'shared off': 'turned ' + a + ' off', 'photo cleared': 'cleared the picture of ' + to, 'name cleared': 'cleared the name of ' + to }; return x.by + ' ' + (W[x.what] || x.what); };

  // ── WHAT THE BUTTONS DO ──
  /** A change, then what the server says now. → '' or what went wrong */
  async function act(path, body, words) { const r = await api(path, body); if (r.status !== 200) { if (r.status === 404 || r.status === 409) load(); return why(r); } if (r.data.people) S.v = r.data; S.x = words || ''; T.load(); await load(); return ''; }
  const sure = (title, text, words, path, body, bad, after) => T.sure(title, text, words, () => act(path, body, after), bad);
  const pay = async (path, body, what) => { const r = await api(path, { ...body, app: !!D }); if (r.status !== 200) return why(r); const bad = T.leave(r.data.url); if (bad) return bad; if (D && what) { S.wait = 'browser'; S.until = Date.now() + 30 * 60000; show('team-usage'); } return D ? '' : false; };
  async function seat(uid, kind) {
    const p = person(uid), r = await api('/seat', { uid, kind, look: true }), x = r.data || {}, own = uid === S.v.me.uid;
    if (r.status !== 200) { draw(); return T.window({ title: 'That can’t be changed', body: () => '<p>' + esc(why(r)) + '</p>', buttons: () => [['OK', null, 'main']] }); }
    const less = kind === 'standard' && p.kind !== 'standard', up = p.kind === 'standard', reads = own ? '' : less ? ' From then on Premium seats can read the chats ' + esc(p.name) + ' starts, after ' + esc(p.name) + ' agrees.' : up ? ' ' + esc(p.name) + ' can then read what Standard seats ask the AI, and only you can read ' + esc(p.name) + '’s chats.' : '';
    T.sure(seatWords(kind) + (own ? ' for you?' : ' for ' + p.name + '?'), (x.pay ? 'You pay <b>' + esc(x.pay) + '</b> now, for the days left until ' + esc(day(x.until)) + '. From then on the team’s bill is <b>' + esc(x.next) + ' ' + per(x.every) + '</b>. Plus tax where it applies.' : x.later ? 'It changes on ' + esc(day(x.later)) + ', when the paid time is over. Nothing is paid back.' : 'Nothing to pay.') + reads, x.pay ? 'Pay ' + x.pay + ' now' : 'Change', () => act('/seat', { uid, kind, pay: true }));
    draw();
  }
  function invite(first) {
    const v = S.v, st = { emails: first || '', kind: 'standard' }, count = v.count || v.people.length;
    if (count >= v.max) return T.window({ title: 'This team is full', body: () => '<p>A team is up to ' + v.max + ' people, waiting invites among them. For a bigger one, talk to us about Custom.</p>', buttons: () => [...(window.gfPlan && !T.phone ? [['Contact sales', () => { T.business(); }, 'main']] : []), ['Close']] });
    const bill = () => { const l = T.emails(st.emails), n = Math.max(1, l.length), x = seatOf(st.kind); if (v.state === 'free' || !v.bill || !x.cents) return ''; const free = Math.min(n, (v.spare && v.spare[st.kind]) || 0), after = v.bill.nextCents + n * x.cents * (v.bill.every === 'year' ? v.prices.yearPays : 1); return 'Your bill goes from ' + esc(v.bill.nextPrice) + ' to <b>' + T.usd(after) + ' ' + per(v.bill.every) + '</b> when ' + (l.length === 1 ? esc(l[0].split('@')[0]) + ' joins' : 'they join') + '.' + (free ? ' ' + (free === n ? 'A seat for this is paid already until ' + esc(day(v.bill.end)) + '.' : free + ' of these seats are paid already until ' + esc(day(v.bill.end)) + '.') : ' The days left until ' + esc(day(v.bill.end)) + ' are paid then.'); };
    T.window({ title: 'Invite people',
      body: () => '<label class="tm-l" for="tmInv">Emails</label><input class="tm-in" id="tmInv" inputmode="email" autocomplete="off" placeholder="With commas between them" value="' + esc(st.emails) + '"><span class="tm-l">Seat</span>' + (seats().length ? seats() : [{ id: 'standard', name: 'Standard' }, { id: 'premium', name: 'Premium', premium: true }]).map((x, i, a) => '<button type="button" class="tm-pick" aria-pressed="' + (x.id === st.kind) + '" data-kind="' + x.id + '"><span><b>' + esc(x.name) + (i > 1 ? ', more usage' : '') + '</b><small>' + (x.premium ? (x.times ? timesWords(x)[0].toUpperCase() + timesWords(x).slice(1) + ' the usage, r' : 'R') + 'eads Standard people’s AI chats' : 'For everyday work') + '</small></span>' + (x.price && v.state !== 'free' ? '<span>' + esc(x.price[every()]) + ' ' + per(every()) + '</span>' : '') + '</button>').join('') + '<p class="tm-dim" id="tmBill">' + bill() + '</p><p class="tm-dim">An invite works once, for that email only, for 21 days.</p>',
      wire: (w) => { $('tmInv').oninput = (e) => { st.emails = e.target.value; $('tmBill').innerHTML = bill(); }; w.box.querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => { st.kind = b.dataset.kind; w.draw(); w.box.querySelector('[data-kind="' + st.kind + '"]').focus(); }; }); if (!st.emails) $('tmInv').focus(); },
      buttons: () => [[T.emails(st.emails).length > 1 ? 'Send invites' : 'Send invite', async () => { const l = T.emails(st.emails), no = l.find((x) => !window.Auth.cleanEmail(x)); if (!l.length) return 'Write an email address first.'; if (no) return 'Check this email: ' + no; const r = await api('/invite', { emails: l, kind: st.kind }); if (r.status !== 200) return why(r); S.v = r.data; draw(); load(); sent(r.data.sent || []); }, 'main'], ['Cancel']] });
  }
  /** Sent by email, or its link to copy: always shown once, as nothing keeps it. */
  function sent(l) {
    const by = l.filter((x) => x.emailed), no = l.filter((x) => !x.emailed);
    T.window({ title: no.length ? 'Copy the link and send it yourself' : l.length === 1 ? 'Invite sent' : 'Invites sent', body: () => (by.length ? '<p>We emailed ' + esc(T.names(by.map((x) => x.email))) + '.</p>' : '') + (no.length ? '<p>' + (by.length ? 'These could not be emailed.' : 'It could not be emailed from here.') + ' Each link works only for the person of that email, once.</p>' + no.map((x, i) => '<label class="tm-l" for="tmL' + i + '">' + esc(x.email) + '</label><div class="tm-copy"><input class="tm-in" id="tmL' + i + '" readonly value="' + esc(x.link) + '"><button type="button" class="tm-btn" data-copy="' + i + '">Copy</button></div>').join('') : ''),
      wire: (w) => w.box.querySelectorAll('[data-copy]').forEach((b) => { b.onclick = async () => { const i = $('tmL' + b.dataset.copy); i.select(); try { await navigator.clipboard.writeText(i.value); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Press Ctrl+C'; } }; }), buttons: () => [['Done', null, 'main']] });
  }
  /** SOMEBODY RAN OUT (or is about to): a bigger seat, more once, or waiting. Nothing is charged before the price was on the button. */
  async function ranOut(uid) {
    if (!S.v || S.v.id !== T.here()) { const r = await api(''); if (r.status !== 200) return; S.v = r.data; } if (!S.u) { const r = await api('/usage'); if (r.status === 200) S.u = r.data; }
    const v = S.v, p = person(uid); if (!p || !boss()) return;
    const u = use(uid), own = uid === v.me.uid, l = seats(), next = l[l.findIndex((x) => x.id === p.kind) + 1], can = !T.phone && v.sold && v.prices, q = next && can ? (await api('/seat', { uid, kind: next.id, look: true })).data : null, give = can ? v.prices.pack.give : [], till = u.stopped === 'week' ? u.weekResetsAt : u.resetsAt;
    const st = { pick: q && q.ok ? 'seat' : give.length ? 'more' : 'wait', cents: give[1] || give[0] || 0 }, one = (k, b, s, c) => '<div class="tm-pick" role="radio" tabindex="0" aria-checked="' + (st.pick === k) + '" data-pickone="' + k + '"><span><b>' + b + '</b><small>' + s + '</small></span>' + (c || '') + '</div>';
    T.window({ head: () => '<div class="tm-top">' + T.face(p) + '<div><h2 id="tmWinT">' + esc(own ? 'You' : p.name) + (u.used >= 100 || u.stopped ? ' ran out' : own ? ' have used ' + (u.used || 0) + '%' : ' has used ' + (u.used || 0) + '%') + '</h2><p class="tm-sub">' + esc(seatWords(p.kind)) + (till ? ' · fills up again on ' + esc(day(till)) : '') + '</p></div></div>',
      body: () => '<div role="radiogroup" aria-label="What to do">' + (q && q.ok ? one('seat', 'Bigger seat', esc(seatWords(next.id)) + '. ' + (q.pay ? 'Your bill goes from ' + esc(v.bill.nextPrice) + ' to ' + esc(q.next) + ' ' + per(q.every) + '. ' + esc(q.pay) + ' now, for the days left' : 'That seat is paid already.')) : '') + (give.length ? one('more', 'Give more once', 'Only this month. What isn’t used goes away when the month starts again', pick('give', String(st.cents), give.map((c) => [String(c), T.usd(c)]), 'How much')) : '') + one('wait', 'Wait', (own ? 'You' : esc(p.name)) + ' can work again' + (till ? ' on ' + esc(day(till)) : ' when it starts again')) + '</div>' + (st.pick === 'more' && !v.more.on ? '<p class="tm-dim">This also turns on “Give more”: at most ' + T.usd(v.more.cap) + ' a month for the team and ' + T.usd(v.more.each) + ' for one person. Nothing is ever charged by itself.</p>' : '') + (st.pick !== 'wait' ? '<p class="tm-dim">Plus tax where it applies.</p>' : ''),
      wire: (w) => { w.box.querySelectorAll('[data-pickone]').forEach((b) => { const f = (e) => { if (e.target.closest('select')) { if (st.pick !== 'more') { st.pick = 'more'; } else return; } st.pick = b.dataset.pickone; w.draw(); const n = w.box.querySelector('[data-pickone="' + st.pick + '"]'); if (n) n.focus(); }; b.onclick = f; b.onkeydown = (e) => { if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); f(e); } if (e.target === b && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const a = [...w.box.querySelectorAll('[data-pickone]')], n = a[(a.indexOf(b) + (e.key === 'ArrowDown' ? 1 : -1) + a.length) % a.length]; n.click(); } }; }); const s = w.box.querySelector('[data-pick="give"]'); if (s) s.onchange = () => { st.cents = Number(s.value); st.pick = 'more'; w.draw(); }; },
      buttons: () => [[st.pick === 'seat' ? (q.pay ? 'Pay ' + q.pay + ' now' : 'Give the seat') : st.pick === 'more' ? 'Continue to pay ' + T.usd(st.cents) : own ? 'OK' : 'Let ' + p.name + ' know', async () => {
        if (st.pick === 'seat') return act('/seat', { uid, kind: next.id, pay: true });
        if (st.pick === 'wait') return own || !p.ask ? '' : act('/wait', { uid, until: till || 0 });
        if (!v.more.on) { const r = await api('/set', { more: { on: true, cap: v.more.cap, each: v.more.each } }); if (r.status !== 200) return why(r); S.v = r.data; }
        return pay('/checkout', { kind: 'pack', uid, cents: st.cents }, true);
      }, 'main'], ['Not now']] });
  }
  function menu(uid, at) {
    const p = person(uid), own = uid === S.v.me.uid, l = [own ? null : ['See chats', () => DO.person(uid)], ['Usage', () => ranOut(uid)], !own && p.kind !== 'standard' ? ['Hand the team over', () => hand(uid)] : null, own || !p.pic ? null : ['Clear picture', () => clear(p, 'photo')], own ? null : ['Clear name', () => clear(p, 'name')], own ? null : ['Remove from the team', () => remove(p), 1]].filter(Boolean).filter(([w]) => w !== 'Usage' || (S.u && !S.u.free));
    document.querySelectorAll('.tm-pop').forEach((x) => x.remove());
    const box = document.createElement('div'); box.className = 'tm-menu tm-pop'; box.setAttribute('role', 'menu'); box.innerHTML = l.map(([w, , bad], i) => '<button type="button" role="menuitem" class="is-act' + (bad ? ' is-bad' : '') + '" data-i="' + i + '"><span>' + esc(w) + '</span></button>').join('');
    at.after(box); const b = [...box.children], off = (e) => { if (e && box.contains(e.target)) return; box.remove(); document.removeEventListener('mousedown', off); document.removeEventListener('keydown', key, true); };
    const key = (e) => { if (!box.isConnected) return document.removeEventListener('keydown', key, true); const i = b.indexOf(document.activeElement); if (e.key === 'Escape' || e.key === 'Tab') { e.stopPropagation(); off(); at.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); } };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', key, true); box.onclick = (e) => { const x = e.target.closest('[data-i]'); if (x) { off(); l[x.dataset.i][1](); } }; if (b[0]) b[0].focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' });
  }
  const clear = (p, what) => sure('Clear the ' + (what === 'photo' ? 'picture' : 'name') + ' of ' + p.name + '?', what === 'photo' ? 'The first letter of the name shows instead. They can put another one.' : 'The start of their email shows instead. They can write another one.', 'Clear', '/clear', { uid: p.uid, what }, true);
  const remove = (p) => sure('Remove ' + p.name + '?', esc(p.name) + ' loses this team at once, on every device, and what runs there stops. The chats stay with the team, and come back if you invite ' + esc(p.name) + ' again.' + (S.v.bill && S.v.state !== 'free' ? ' The seat stays paid until ' + esc(day(S.v.bill.end)) + ' and is free to give; after that the bill is smaller. Nothing is paid back.' : ''), 'Remove', '/remove', { uid: p.uid }, true);
  function hand(uid) {
    const l = S.v.people.filter((p) => p.uid !== S.v.me.uid && p.kind !== 'standard'); let to = uid || (l[0] && l[0].uid);
    if (!l.length) return T.window({ title: 'Hand the team over', body: () => '<p>Give somebody a Premium seat first. The owner always has one.</p>', buttons: () => [['OK', null, 'main']] });
    T.window({ title: 'Hand the team over?', body: () => '<label class="tm-l" for="tmHand">New owner</label><select class="tm-in" id="tmHand">' + l.map((p) => '<option value="' + p.uid + '"' + (p.uid === to ? ' selected' : '') + '>' + esc(p.name + ' (' + p.email + ')') + '</option>').join('') + '</select><p>They decide everything from then on: people, seats, settings and the bill. You stay, with a Premium seat. Only they can hand it back.</p><p>Everybody is asked to agree again, as somebody else can read the chats. The new owner reads only chats started after that. The card stays the same until they change it.</p>', wire: () => { $('tmHand').onchange = (e) => { to = e.target.value; }; }, buttons: () => [['Hand over', async () => { const r = await api('/hand', { uid: to }); if (r.status !== 200) return why(r); S.v = r.data; await T.load(); show('team'); }, 'bad'], ['Cancel']] });
  }
  const field = (title, text, label, value, words, fn, bad) => { let v = value; T.window({ title, body: () => (text ? '<p>' + text + '</p>' : '') + '<label class="tm-l" for="tmOne">' + esc(label) + '</label><input class="tm-in" id="tmOne" maxlength="60" autocomplete="off" value="' + esc(value) + '">', wire: () => { $('tmOne').oninput = (e) => { v = e.target.value; }; $('tmOne').focus(); }, buttons: () => [[words, () => fn(v.trim()), bad ? 'bad' : 'main'], ['Cancel']] }); };
  function add(k) {
    const st = { kind: k ? 'skill' : 'connector', name: k ? k.name : '', url: '', description: k ? k.description : '', body: k ? k.body || '' : '' }, f = (id, label, more) => '<label class="tm-l" for="tm_' + id + '">' + label + '</label><input class="tm-in" id="tm_' + id + '" data-f="' + id + '" autocomplete="off" value="' + esc(st[id]) + '" ' + (more || '') + '>', side = (x, w) => '<button type="button" class="tm-half" aria-pressed="' + (st.kind === x) + '" data-side="' + x + '">' + w + '</button>';
    T.window({ title: k ? 'Edit ' + k.name : 'Share with the team', body: () => (k ? '' : '<div class="tm-halves">' + side('connector', 'Connector') + side('skill', 'Skill') + '</div>') + f('name', 'Name', 'maxlength="60"' + (k ? ' readonly' : '')) + (st.kind === 'connector' ? f('url', 'Address', 'inputmode="url" placeholder="https://"') + '<p class="tm-dim">Everybody finds it under Plugins and signs in with their own account. Don’t put a password or key in the address.</p>' : f('description', 'When to use it', 'maxlength="300"') + '<label class="tm-l" for="tm_body">What to do</label><textarea class="tm-in" id="tm_body" data-f="body" rows="7">' + esc(st.body) + '</textarea><p class="tm-dim">Everybody in the team can read it.</p>'),
      wire: (w) => { w.box.querySelectorAll('[data-f]').forEach((x) => { x.oninput = () => { st[x.dataset.f] = x.value; }; }); w.box.querySelectorAll('[data-side]').forEach((x) => { x.onclick = () => { st.kind = x.dataset.side; w.draw(); }; }); },
      buttons: () => [[k ? 'Save' : 'Share', async () => { const r = await api('/' + st.kind, st.kind === 'connector' ? { name: st.name, url: st.url } : { name: st.name, description: st.description, body: st.body }); if (r.status !== 200) return why(r); S.s = r.data; draw(); }, 'main'], ['Cancel']] });
  }
  async function shared(path, body) { const r = await api(path, body); if (r.status === 200) { S.s = r.data; S.x = ''; } else { S.err = why(r); T.window({ title: 'That didn’t work', body: () => '<p>' + esc(S.err) + '</p>', buttons: () => [['OK', null, 'main']] }); } draw(); }
  /** The person's own chats here, one after the other, put in one file. */
  async function copy() {
    if (S.copy) return; const out = [], v = S.v; let at = '', n = 0; S.copy = 'Saving…'; S.x = ''; draw();
    for (;;) { const r = await api('/export' + (at ? '?at=' + encodeURIComponent(at) : '')); if (r.status !== 200) { S.copy = ''; S.x = why(r); return draw(); } const c = r.data.chat; if (c) { n++; out.push('# ' + (c.title || 'A chat') + (c.repo ? ' (' + c.repo + ')' : '') + (c.at ? ', ' + new Date(c.at).toLocaleString() : '') + '\n\n' + (c.local ? 'This chat’s words are on the computer it was made on.' : c.words.map((w) => w.who + ':\n' + w.text).join('\n\n') || 'Nothing in it.')); S.copy = 'Saving ' + n + ' of ' + r.data.count + '…'; draw(); } at = r.data.next; if (!at) break; }
    S.copy = ''; if (!n) S.x = 'There are no chats to save.'; else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out.join('\n\n\n')], { type: 'text/plain' })); a.download = (v.name.replace(/[^\p{L}\p{N} ._-]+/gu, '') || 'team') + ' chats.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); S.x = 'Saved ' + n + (n === 1 ? ' chat.' : ' chats.'); }
    draw();
  }
  const DO = {
    go: (k) => show(k), invite: () => invite(), out: (uid) => ranOut(uid), person: (uid) => { S.reading = ''; S.p = null; show('team-person', '?who=' + encodeURIComponent(uid)); }, menu: (uid, b) => menu(uid, b), read: (id) => { S.reading = id; S.r = null; draw(); read(id).then(draw); }, shut: () => { S.reading = ''; S.r = null; draw(); },
    again: async (id) => { const r = await api('/resend', { id }); if (r.status !== 200) { load(); return T.window({ title: 'That didn’t work', body: () => '<p>' + esc(why(r)) + '</p>', buttons: () => [['OK', null, 'main']] }); } S.v = r.data; draw(); sent(r.data.sent || []); }, uninvite: (id) => act('/uninvite', { id }),
    add: () => add(), tools: () => { S.tools = !S.tools; draw(); }, editskill: (n) => add(S.s.skills.find((x) => x.name === n)), drop: (x) => { const i = x.indexOf(':'), kind = x.slice(0, i), name = x.slice(i + 1); T.sure('Remove ' + name + '?', 'Nobody in the team gets it any more.', 'Remove', async () => { const r = await api('/' + kind, { name, remove: true }); if (r.status !== 200) return why(r); S.s = r.data; draw(); }, true); },
    yearly: () => sure('Pay yearly?', 'You pay <b>' + esc(S.v.bill.yearly) + '</b> for a year, less what is left of this month, now. Plus tax where it applies. It renews every year until you cancel. To go back to monthly, cancel and start again when the year ends.', 'Pay yearly', '/yearly', {}, false, 'You pay yearly now.'), resume: async () => { S.x = await act('/resume', {}, 'The plan goes on.') || S.x; draw(); },
    portal: async () => { const b = await pay('/portal', {}); if (b) { S.x = b; draw(); } }, restart: async () => { const b = await pay('/checkout', { kind: 'team', every: every() }); if (b) { S.x = b; draw(); } },
    cancel: () => sure('Cancel the plan?', 'Everybody can work until ' + esc(day(S.v.bill.end)) + '. Then the team is read only, and everybody can save a copy of their chats. You can change your mind until then. No money is paid back.', 'Cancel plan', '/cancel', {}, true, 'Cancelled.'),
    list: (k) => { S.all = S.all === k ? '' : k; draw(); }, rename: () => field('Rename the team', '', 'Name', S.v.name, 'Save', (n) => (n ? act('/set', { name: n }) : 'Write a name first.')), hand: () => hand(''),
    delete: () => field('Delete ' + S.v.name + '?', 'Everybody loses the team at once and it isn’t renewed. You can bring it back for 14 days, from the menu at the bottom left; after that all of its chats and files are gone for good. Nothing is paid back.', 'Type ' + S.v.name + ' to delete it', '', 'Delete team', async (n) => { const r = await api('/delete', { confirm: n }); return r.status === 200 ? (await T.go(null)) || false : why(r); }, true),
    copy, leave: () => T.sure('Leave ' + S.v.name + '?', 'You lose this team at once, on every device. Your chats there stay with it. Save a copy first if you want one. To come back you need a new invite.', 'Leave', async () => { const r = await api('/leave', {}); return r.status === 200 ? (await T.go(null)) || false : why(r); }, true), retry: () => { S.err = ''; draw(); load(); },
  };

  // ── DRAWN ── In the app's page, with the team's own list in the sidebar (a row of names at the top on a phone).
  const tabs = (cls) => '<nav class="' + cls + '" aria-label="' + esc(S.v ? S.v.name : 'Team') + '">' + nav().map(([k, w, i]) => '<button type="button" class="gf-nav' + ((KEY[S.key] || S.key) === k ? ' is-on" aria-current="page' : '') + '" data-do="go:' + k + '">' + T.icon[i] + '<span>' + w + '</span></button>').join('') + '</nav>';
  function draw() {
    let s = $('tmSide'); if (!on()) { if (s) s.remove(); document.body.classList.remove('tm-open'); return; }
    if (S.v && S.v.id !== T.here()) S.v = null;
    if (!s) { s = document.createElement('div'); s.id = 'tmSide'; $('gfColTools').before(s); s.addEventListener('click', click); }
    document.body.classList.add('tm-open');
    const m = T.mine(), html = '<button type="button" class="gf-nav" data-do="home">' + T.icon.back + '<span>Back to chats</span></button><p class="tm-part">' + esc((S.v && S.v.name) || (m && m.name) || '') + '</p>' + (S.v ? tabs('tm-nav') : '');
    if (s._h !== html) { const f = s.contains(document.activeElement) && document.activeElement.dataset.do; s.innerHTML = html; s._h = html; if (f) { const x = s.querySelector('[data-do="' + f + '"]'); if (x) x.focus(); } }
    const f = document.activeElement, k = f && S.page.contains(f) ? f.dataset.do || f.dataset.sw || f.dataset.pick : '', scroll = S.page.querySelector('.tm-chat'), down = scroll && scroll.scrollTop, end = scroll && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 40;
    const body = (S.v ? tabs('tm-tabs') : '') + (S.v ? (S.err && S.key !== 'team-shared' ? '<p class="tm-warn" role="status">' + esc(S.err) + '</p>' : '') + (S.v.works || S.key === 'team-billing' ? '' : '<p class="tm-warn" role="status">This team is read only until its plan is paid.</p>') + PAGES[S.key]() : S.err ? say(S.err, btn('retry', 'Try again', { main: 1 })) : say('Loading…'));
    if (S.page._h !== body) { S.page.innerHTML = body; S.page._h = body; if (k) { const x = [...S.page.querySelectorAll('[data-do],[data-sw],[data-pick]')].find((y) => (y.dataset.do || y.dataset.sw || y.dataset.pick) === k); if (x) x.focus({ preventScroll: true }); } const c = S.page.querySelector('.tm-chat'); if (c) c.scrollTop = down === null || down === undefined || end ? c.scrollHeight : down; }
    T.faces(S.page);
    const sec = S.page.querySelector('[data-tm-security]'); if (sec && T.security) T.security(sec, S.v, { call: api, draw, window: T.window, sure: T.sure });
  }
  function click(e) { const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; const i = b.dataset.do.indexOf(':'), a = i < 0 ? b.dataset.do : b.dataset.do.slice(0, i), x = i < 0 ? '' : b.dataset.do.slice(i + 1); if (a === 'home') return window.CoderPage.close(); if (DO[a]) Promise.resolve(DO[a](x, b)).then((bad) => { if (typeof bad === 'string' && bad) { S.err = bad; draw(); } }); }
  function change(e) {
    const t = e.target, k = t.dataset.sw || t.dataset.pick; if (!k) return; const i = k.indexOf(':'), a = i < 0 ? k : k.slice(0, i), x = k.slice(i + 1);
    if (a === 'seat') { const v = t.value; t.value = person(x).kind; seat(x, v); } else if (a === 'perm') shared('/perm', { key: x, mode: t.value }); else if (a === 'connector' || a === 'skill') shared('/' + a, { name: x, on: t.checked }); else if (a === 'more' || a === 'cap' || a === 'each') act('/set', { more: { ...{ on: S.v.more.on, cap: S.v.more.cap, each: S.v.more.each }, [a === 'more' ? 'on' : a]: a === 'more' ? t.checked : Number(t.value) } }).then((bad) => { if (bad) { S.err = bad; S.page._h = ''; draw(); } });
  }
  function show(key, query) {
    if (!PAGES[key] || !T.mount) return false; if (!T.here()) { if (window.CoderPage) window.CoderPage.close(); return true; }
    const q = query !== undefined ? query : key === 'team-person' ? location.search : new URLSearchParams(location.search).get('paid') === '1' && key === 'team-usage' ? '?paid=1' : '';
    if (q === '?paid=1') { S.wait = 'back'; S.until = Date.now() + 90000; S.had = undefined; }
    if (S.key !== key) { S.x = ''; S.err = ''; S.reading = ''; S.r = null; } S.key = key; if (key === 'team-person') S.p = null;
    const wrap = document.createElement('div'), box = document.createElement('div'); wrap.className = 'cd-sure tm-wrap'; box.className = 'cd-sure-box tm-page'; wrap.append(box);
    T.mount(wrap, key, () => { wrap.remove(); if (S.page === box) { S.page = null; setTimeout(draw, 0); } });
    // (The address keeps the open chat's own part, for going back to it.)
    try { const a = new URLSearchParams(location.search); a.delete('paid'); a.delete('who'); if (key === 'team-person') { const who = new URLSearchParams(q).get('who'); if (who) a.set('who', who); } const t = a.toString(); history.replaceState(history.state, '', location.pathname + (t ? '?' + t : '')); } catch (e) { /* stays */ }
    box.addEventListener('click', click); box.addEventListener('change', change); S.page = box; draw(); load(); return true;
  }
  T.pages = { show, draw, ranOut, fresh: () => { if (on()) load(); } };
})();
