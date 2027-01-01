// PLANS ON THE PAGE (2026-12-25): the Plans page (/plans), Settings > Usage (/settings/plan) and
// Settings > Billing (/settings/billing; its rows are drawn by billing.js), the notice above the message
// box, and what happens when something can't be started. The server's side is src/plan-routes.mjs; while plans are switched off it
// says so and nothing here shows. IN THE PHONE APPS the server sends no price and nothing to buy, and this draws the plan and its
// use only, with no button or word that points to buying one (the app stores' rules: README.md, "Memberships").
//
//   gfPlan.use(call, mount)   the page's own request function and the page's PAGE.mount
//   gfPlan.on()               plans are switched on (known once asked: seen())
//   gfPlan.sells()            ... and this app may show prices: there is a Billing page
//   gfPlan.show('plans'|'plan'|'billing', x)   opens that page; for Billing, `x` is the row to open
//   gfPlan.refused(data)      a request answered 402: an account with no plan sees the card to get one (plan-lock.js), another the notice
//   gfPlan.locked()           the account never had a plan, or it ended: it can look around only (plan-lock.js); fresh() asks again
//   gfPlan.offer()            what that card sells: { name, price } by the month; null in the phone apps. buy() begins paying for it
//   gfPlan.strip(error, last)  the notice above the box ('' when there is nothing to say); null: `error` is not about the plan
//   gfPlan.stopped()          { words } when nothing can be started now, else null (stoppedNow() asks first)
//   gfPlan.hold(name) / onFree(fn)   a schedule that could not start is remembered, and `fn(name)` runs once when it can
//   gfPlan.work(id, on)       that chat is being answered now, or isn't: when an answer ends, what is used is asked for again
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D = window.gofartherDesktop, IN = window.Auth && window.Auth.team && window.Auth.team() ? '.' + window.Auth.team() : '', LATER = 'gf_plan_seen' + IN, ON = 'gf_plan_on';
  let ask = null, mount = null, v = null, at = 0, loading = null, failed = '', page = null, touched = 0, free = null, wasRefused = false;
  const st = { busy: '', err: '', row: '', at: '', move: null, side: 'personal', every: '', want: '', form: null, sent: false, paid: '', until: 0, timer: 0 };
  for (const e of ['pointerdown', 'keydown']) document.addEventListener(e, () => { touched = Date.now(); }, true);
  const HELD = () => 'gf_plan_held' + IN + '_' + ((window.Auth && window.Auth.userId && window.Auth.userId()) || ''); // (each account's own, and each place's: two may use one computer)
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const put = (k, x) => { try { localStorage.setItem(k, JSON.stringify(x)); } catch (e) { /* for this page only */ } };
  const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(t - Date.now() > 300 * 86400000 ? { year: 'numeric' } : {}) });
  const when = (t) => new Date(t).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  const usd = (c) => '$' + (c % 100 ? (c / 100).toFixed(2) : c / 100);
  const why = (r) => (r.data && typeof r.data.error === 'string' && r.data.error) || (r.status ? 'That didn’t work. Try again.' : 'Go Farther could not be reached. Check your connection.');
  const tell = () => { window.dispatchEvent(new CustomEvent('gf:plan')); };
  // (Asking the Owner for more, from this page: its line with the day shows at once. 2026-12-25.)
  let toldAsk = ''; window.addEventListener('gf:plan', () => { const now = T() && T().asked ? T().answer(T().asked) : '', fresh = now !== toldAsk; toldAsk = now; if (fresh && page) draw(); });
  async function call(path, body) { if (!ask) return { status: 0, data: null }; try { return (await ask('/plan' + path, body ? { method: 'POST', body: JSON.stringify(body) } : undefined)) || { status: 0 }; } catch (e) { return { status: 0, data: null }; } }

  function take(r) {
    if (r.status === 200 && r.data && r.data.ok) {
      const had = JSON.stringify(v), was = v; v = r.data; at = Date.now(); failed = ''; put(ON, !!v.on); if (!v.stopped) wasRefused = false;
      if (JSON.stringify(v) !== had) { draw(); tell(); }
      // (What a schedule could not start is started once, now that it can.)
      if (v.on && !v.stopped && free) { const xs = get(HELD()) || []; if (xs.length) { put(HELD(), []); for (const n of xs) free(n); } }
      ready();
      return !was || was.state !== v.state;
    }
    failed = why(r); if (page) draw(); return false;
  }
  // (An answer asked for before the one shown was, and slower than it, is out of date.)
  let asked = 0, shown = 0;
  function load(fresh, anew) { if (loading && !fresh && !anew) return loading; const n = ++asked, p = call(fresh ? '?fresh=1' : '').then((r) => { if (n < shown) return; shown = n; return take(r); }).finally(() => { if (loading === p) loading = null; }); loading = p; return p; }
  /** Asked again now and then, while the page is looked at: every minute, or every ten while plans are off. (What runs elsewhere is used too, and a month starts again.) */
  function stale() { if (ask && Date.now() - at > (v && v.on === false ? 600000 : 60000) && !loading) { at = Date.now(); load(); } }
  setInterval(() => { const f = document.activeElement; if (v && document.visibilityState !== 'hidden' && !(f && f.matches('.pl-page select'))) stale(); }, 15000); // (a list that is open stays open)
  /** AN ANSWER IS OVER, in Coder's chat, a Mate's or a group: the bar moves with it. (A moment later: a chat's name is written just after, and counts too.) */
  const going = new Set(); let after = 0;
  function work(id, on) { if (on) going.add(id); else if (going.delete(id)) { clearTimeout(after); after = setTimeout(() => { if (!v || !v.on) return; if (document.visibilityState === 'hidden') at = 0; else load(false, true); }, 1200); } }
  let looked = 0;
  const seen = () => { if (document.visibilityState === 'hidden' || Date.now() - looked < 200) return; looked = Date.now(); if (st.until > Date.now()) check(); else if (v && v.on) { if (locked()) fresh(); else stale(); if (Date.now() - billsAt > 600000) bills(); } if (st.away) { st.away = false; if (!st.until) load(true); bills(true); } };
  // (A phone tells of the tab or the app coming back by the second only.)
  window.addEventListener('focus', seen); document.addEventListener('visibilitychange', seen);
  // (The desktop app is left alone for hours: what waits there for the plan, a task or a chat's loop, goes on without anybody looking.)
  if (D) setInterval(() => { if (v && v.on && v.stopped) stale(); }, 300000);

  // (Back from the payment page, a browser may show this page as it was left: its buttons work again.)
  window.addEventListener('pageshow', (e) => { if (e.persisted && st.busy) { st.busy = ''; draw(); load(true); bills(true); } });

  // ── BUYING ── On the website a plan is paid for on our own page (`pay`, pay.js) or, as packs are, on Stripe's; either takes this tab's place and comes back to /plans?paid=…; from the desktop app it opens
  // in the computer's browser, and this looks for the plan until it is there.
  async function act(what, path, body) {
    if (st.busy) return; st.busy = what; st.err = ''; st.at = st.row; st.from = what; draw();
    const r = await call(path, body);
    st.busy = '';
    // (Refused for how things stand: they changed since this page asked, in another tab or by themselves.)
    if (r.status !== 200) { st.err = why(r); draw(); if (r.status === 409) load(true); return; }
    if (r.data.url) {
      if (!/^https:\/\/([\w-]+\.)*stripe\.com\//.test(r.data.url)) { st.err = 'That page could not be opened.'; draw(); return; }
      if (D) { window.open(r.data.url, '_blank', 'noopener'); st.away = true; if (what === 'pack' || (body && body.plan)) wait(what, body.plan ? body.plan + '-' + body.every : ''); draw(); return; }
      st.busy = what; draw(); location.assign(r.data.url); return;
    }
    st.move = null; if (what === 'cancel') { st.sure = false; st.row = 'plan'; st.at = 'plan'; } if (r.data.sent) st.sent = true; else { shown = ++asked; take(r); } draw();
  }
  const packs = () => (v && v.packs && v.packs.count) || 0;
  function wait(kind, want) { st.paid = kind === 'pack' ? 'wait-pack' : 'wait-plan'; st.want = want || ''; st.had = packs(); st.until = Date.now() + 30 * 60000; clearTimeout(st.timer); st.timer = setTimeout(check, 4000); }
  async function check() {
    clearTimeout(st.timer); if (!/^(wait|back)-/.test(st.paid)) return;
    await load(true);
    const pack = /pack$/.test(st.paid), there = v && v.on && (pack ? st.paid === 'back-pack' ? packs() > 0 : packs() > st.had : (v.state === 'active' || v.state === 'ending') && !!v.plan && (!st.want || v.plan.id + '-' + v.plan.every === st.want));
    if (there) { st.paid = pack ? 'in-pack' : 'in-plan'; st.until = 0; draw(); tell(); heard(); return; }
    if (Date.now() < st.until) st.timer = setTimeout(check, /^wait/.test(st.paid) && Date.now() > st.until - 28 * 60000 ? 15000 : 4000); else st.paid = st.paid.replace(/^\w+-/, 'late-');
    draw(); if (/^late/.test(st.paid)) heard();
  }
  /** How the payment went, read out by a screen reader. */
  function heard() { const x = page && page.kind === 'plans' && page.box.querySelector('.pl-say'), f = document.activeElement; if (x && (!f || f === document.body || page.box.contains(f))) { x.tabIndex = -1; x.focus({ preventScroll: true }); } }

  // ── WHAT IS DRAWN ──
  // (The one that was pressed keeps the keyboard while it waits, so it is only said to be out of use; `act` takes no second press.)
  const btn = (a, words, o) => '<button type="button" class="pl-btn' + (o && o.main ? ' is-main' : '') + (o && o.bad ? ' is-bad' : '') + '" data-pl="' + a + '"' + (o && o.say ? ' aria-label="' + esc(o.say) + '"' : '') + (st.busy && st.busy === a ? ' aria-disabled="true"' : st.busy || (o && o.off) ? ' disabled' : '') + '>' + (st.busy && st.busy === a ? 'One moment…' : esc(words)) + '</button>';
  const err = () => (st.err ? '<p class="pl-err" role="alert">' + esc(st.err) + '</p>' : '');
  const way = () => (v.other ? 'payment method' : 'card'); // (Cash App, Klarna and the like)
  const name = () => (v.plan ? v.plan.name : 'plan'), per = (e) => (e === 'year' ? 'a year' : 'a month');
  const running = () => ['active', 'ending', 'past_due'].includes(v.state);
  const blank = (words) => '<div class="pl-say">' + words + '</div>';
  const waiting = () => blank(failed ? '<p>' + esc(failed) + '</p>' + btn('again', 'Try again') : '<p>Loading…</p>');

  // IN A TEAM'S PLACE (team.js) there is nothing to buy for oneself: the seat's use, and "Ask for more".
  const seat = () => (v && v.on && v.team && v.team.id ? v.team : null), T = () => window.gfTeam;
  const seatWords = (t) => t.replace(/\byour plan\b/g, 'your seat').replace(/^Your last payment/, 'Your team’s last payment').replace(/^Your plan (has ended|is paused)/, 'Your team’s plan $1').replace(/\byour plan has\b/, 'your seat has').replace('all of this month’s plan', 'all your seat has this month').replace('left of this month’s plan', 'left in your seat this month');
  // (An admin in a phone app has nothing to press: more is bought on a computer, and the app says nothing of that.)
  const askBtn = () => (T() && !(seat().role === 'owner' && inApp()) ? btn('askmore', seat().role === 'owner' ? 'Get more' : 'Ask for more', { main: 1 }) : '');
  /** The month's use, as the card at the bottom left and the bar under a phone's tabs have it (account.js); `split`: Mates' and Coder's own parts of it. */
  const split = () => { const x = v && v.split; return x && Number.isFinite(x.mates) && Number.isFinite(x.coder) ? { mates: x.mates, coder: x.coder } : null; };
  const month = () => (v && v.on && v.month ? { used: v.month.used, line: monthEnds(), split: split() } : null);
  /** The last month of a cancelled plan doesn't start again, and one not paid for yet starts again when it is paid. */
  const last = () => v.state === 'ending' && v.end && v.month.resetsAt >= v.end;
  const monthEnds = () => (last() ? 'Ends on ' + day(v.end) : v.state === 'past_due' && v.stopped && v.stopped.due ? 'Starts again when it’s paid' : v.state === 'past_due' && v.graceUntil ? 'Runs until ' + day(v.graceUntil) : 'Resets on ' + day(v.month.resetsAt));
  /** Why nothing can be started, as the server says it, and when it starts again: the day where this person is, which the server doesn't know. */
  const curl = (t) => String(t).replace(/(\w)'(\w)/g, '$1’$2'), stopSaid = (p) => curl(p.words) + (p.resetsAt ? ' It starts again on ' + day(p.resetsAt) + '.' : ''); // (the server's apostrophes as this page's own. 2026-12-31)
  const useHTML = (title, more) => (v.month ? '<section class="pl-box">' + window.gfAccount.meter(title) + (more || '') + '</section>' : '');
  const rows = (l) => window.gfAccount.group(l);
  // (`part`: "usage" or "billing", as Settings has them; the phone apps have the first only, with all of it.)
  const seatHTML = (part) => {
    const t = seat(), said = T() && T().asked ? T().answer(T().asked) : '', own = t.role === 'owner', tv = own ? window.gfAccount.team() : null, B = tv && tv.bill, buy = !inApp(), bill = part === 'billing';
    const have = tv && tv.seats && tv.seats.have, spare = tv && tv.seats ? Object.values(tv.seats.spare).reduce((a, n) => a + n, 0) : 0, count = (std) => (have ? (std ? have.standard : (have.premium || 0) + (have.premium_plus || 0)) : tv.people.filter((p) => (p.kind === 'standard') === std).length), some = (n, w) => (n ? n + ' ' + w + (n === 1 ? ' seat' : ' seats') : '');
    const info = v.state === 'free' ? 'This team is free to use, and has no limit.' : !own ? 'In ' + t.name + '. Your team pays for it.' : tv ? [some(count(false), 'Premium'), some(count(true), 'Standard'), spare ? spare + ' empty' : ''].filter(Boolean).join(', ') : '';
    // (What was declined, or is over, isn't paid until any day: said in the words of the team's own Billing.)
    const wrong = own && B && v.state !== 'free' ? { past_due: 'Your last payment didn’t go through.' + (B.graceUntil ? ' The team works until ' + day(B.graceUntil) + '.' : ''), unpaid: 'The team is read only, because the last payment didn’t go through.', stopped: 'The team is paused while a payment is being looked into with your bank.', ended: 'The team’s plan has ended.' }[tv.state] || '' : '';
    // (Fewer seats from the next bill on: the price beside it is for those, not for the seats there are now.)
    const fewer = tv && tv.state === 'active' && tv.seats && tv.seats.at && tv.seats.next ? Object.values(tv.seats.next).reduce((a, n) => a + n, 0) : 0, nx = tv && tv.state === 'active' && tv.seats && !tv.seats.at && tv.seats.next, big = (n) => (n.premium || 0) + (n.premium_plus || 0);
    // (As many seats, but another kind for somebody from then on: which, for the same reason.)
    const less = fewer ? ' with ' + fewer + (fewer === 1 ? ' seat' : ' seats') : nx && have && big(nx) !== big(have) ? ' with ' + [some(big(nx), 'Premium'), some(nx.standard || 0, 'Standard')].filter(Boolean).join(', ') : '';
    const words = wrong || (own && B && B.end && v.state !== 'free' ? (tv.state === 'active' ? 'Renews on ' : tv.state === 'ending' ? 'Cancelled. It runs until ' : 'Paid until ') + day(B.end) + less : '');
    const head = '<section class="pl-box pl-head"><div><h2>' + (v.state === 'free' ? 'Free' : own ? 'Team' : esc(t.seat) + ' seat') + '</h2>' + (info ? '<p>' + esc(info) + '</p>' : '') + (words ? '<p' + (wrong ? ' class="pl-warn" role="status"' : '') + '>' + esc(words) + '</p>' : '') + '</div>' + (own && buy && v.state !== 'free' ? '<div class="pl-hr">' + (B ? '<span><b>' + esc(B.nextPrice) + '</b> ' + per(B.every) + '</span>' : '') + btn('team-billing', 'Manage plan', { main: 1 }) + '</div>' : '') + '</section>';
    if (bill) return head + (own && v.state !== 'free' ? rows([['team-billing', 'card', 'Payment method', '', PL], ['team-billing', 'doc', 'Invoices', '', PL]]) : '');
    // (Whose bill it is stands on Billing for the admin; what seat somebody has, beside its use.)
    return (own && buy && v.state !== 'free' ? '' : head) + (v.stopped && v.stopped.words ? '<p class="pl-warn" role="status">' + esc(seatWords(stopSaid(v.stopped))) + '</p>' : '') + useHTML('Your usage this month', (v.state !== 'past_due' && (v.stopped || near()) ? '<div class="pl-row">' + askBtn() + '</div>' : '') + (said ? '<p class="pl-fine">' + esc(said) + '</p>' : '')) +
      (own ? rows([['team-usage', 'team', 'Usage by person', '', PL], buy && (v.state === 'active' || v.state === 'ending') && v.month ? ['askmore', 'plus', 'Buy more usage', '', PL] : null]) : '');
  };
  const PL = { attr: 'data-pl' };
  // (In the phone app nothing leads to paying: as the server says it, or the app itself for a seat's answer. 2026-12-26.)
  const inApp = () => !!(/GoFartherApp\//.test(navigator.userAgent || '') || (v && v.phone) || (T() && T().phone));

  function plansHTML() {
    if (!v) return waiting();
    if (!v.on) return blank('<p>Go Farther is free for now. There is nothing to buy.</p>');
    if (seat()) return blank('<h2>Your team pays here</h2><p>You’re in ' + esc(seat().name) + '. Plans of your own are in Personal.</p>' + btn('usage', 'Usage'));
    if (/^(wait|back)-/.test(st.paid)) return blank('<h2>' + (st.paid.startsWith('wait') ? 'Finish paying in your browser' : 'Checking your payment…') + '</h2><p>' + (st.paid.startsWith('wait') ? 'The payment page is open in your browser. This page changes by itself when the payment is in.' : 'This takes a few seconds.') + '</p>' + (st.paid.startsWith('wait') ? btn('unwait', 'Back to plans') : ''));
    if (/^late-/.test(st.paid)) return blank('<h2>No payment yet</h2><p>If you paid, it can take a few minutes to show here. If you closed the payment page, nothing was charged.</p>' + btn('late', 'Look again') + btn('unwait', 'Back to plans'));
    if (/^in-/.test(st.paid)) return blank('<h2>You’re in</h2><p>' + (st.paid === 'in-pack' ? 'Your pack is added. It’s used after your plan’s own amount, and doesn’t run out with the month.' : 'Your ' + esc(name()) + ' plan is on. It renews on ' + esc(day(v.end)) + '. Coder and your Mates are ready.') + '</p>' + btn('start', 'Start', { main: 1 }) + btn(st.paid === 'in-pack' ? 'buymore' : 'billing', 'Billing'));
    if (inApp()) {
      const w = planWords(), more = w.alarm ? '<p>' + esc(w.alarm) + '</p>' : '', held = v.state === 'unpaid' || v.state === 'disputed';
      if (v.state === 'free' || running() || held) return blank('<h2>' + (v.state === 'free' ? 'This account is free to use' : held ? 'Your plan is paused' : 'You have the ' + esc(name()) + ' plan') + '</h2>' + more + (held ? '<p>Your chats, files and settings are all here to read.</p>' : '') + btn('usage', 'Usage'));
      return blank('<h2>No plan on this account</h2><p>' + (v.stopped ? 'Nothing new can be started. Your chats, files and settings are all here to read.' : 'Your chats, files and settings are all here.') + '</p><p>Plans can’t be bought in this app.</p>');
    }
    if (st.form) return salesHTML();
    const S = v.state, mine = running(), every = st.every || (v.plan && v.plan.every) || 'month', team = st.side === 'business';
    const said = S === 'none' ? '' : S === 'free' ? 'This account is free to use. It doesn’t need a plan. ' + planWords().alarm : S === 'ending' ? 'Your ' + name() + ' plan is cancelled and runs until ' + day(v.end) + '. Keep it to change it.' : v.next ? 'You have ' + name() + ' until ' + day(v.next.at) + '. Then you go to ' + v.next.name + ', ' + v.next.price + ' ' + per(v.next.every) + '.' : S === 'past_due' || S === 'unpaid' || S === 'disputed' ? 'Your last payment needs a look first.' : mine ? '' : 'Your plan is not running. Your chats and files are all still here.';
    const fix = S === 'ending' ? btn('resume', 'Keep ' + name()) : v.next ? btn('stay', 'Keep ' + name()) : S === 'past_due' || S === 'unpaid' || S === 'disputed' || (S === 'free' && planWords().alarm) ? btn('billing', 'Billing') : '';
    // (What went wrong is said under the button that was pressed: on a phone the top of the page is far away.)
    const under = (a) => (st.from === a ? err() : '');
    const pick = (a, now, words) => '<button type="button" class="pl-pickone' + (now ? ' is-on' : '') + '" aria-pressed="' + now + '" data-pl="' + a + '">' + words + '</button>';
    const card = (p, body) => '<section class="pl-card' + (p.best ? ' is-best' : '') + '" data-plan="' + p.id + '"><div class="pl-name"><h2>' + esc(p.name) + '</h2>' + (p.tag ? '<span class="pl-tag">' + p.tag + '</span>' : '') + '</div><h3>' + esc(p.head) + '</h3><p class="pl-for">' + esc(p.about) + '</p><div class="pl-act">' + body + '</div><p class="pl-price">' + p.cost + '</p><ul>' + p.list.map((x) => '<li>' + x + '</li>').join('') + '</ul></section>';
    const cost = (x, from) => (from ? 'From ' : '') + '<b>' + esc(x[every]) + '</b> / ' + every;
    const act_ = (p) => {
      const m = p.move && p.move[every], held = S === 'ending' || !!v.next || S === 'past_due' || S === 'unpaid' || S === 'disputed';
      if (S === 'free') return '';
      if (m === 'same') return '<p class="pl-mine">Your plan</p>';
      if (v.next && v.next.id === p.id && v.next.every === every) return '<p class="pl-mine">From ' + esc(day(v.next.at)) + '</p>';
      if (!p.move) return btn('get:' + p.id, 'Get ' + p.name, { main: p.best, off: held }) + under('get:' + p.id);
      const same = p.id === v.plan.id;
      return btn((m === 'now' ? 'up:' : 'down:') + p.id, same ? 'Pay ' + (every === 'year' ? 'yearly' : 'monthly') : m === 'now' ? 'Get ' + p.name : 'Go to ' + p.name, { main: p.best, off: held }) + under('up:' + p.id);
    };
    const sure = () => { const p = v.plans.find((x) => x.id === st.move); return '<div class="pl-ask" role="alertdialog" aria-label="Change your plan"><h2>' + esc(p.id === v.plan.id ? 'Pay ' + (every === 'year' ? 'yearly' : 'monthly') : 'Go to ' + p.name) + '?</h2><p>You keep ' + esc(name()) + ' until ' + esc(day(v.end)) + ', which is paid. From then on it’s ' + esc(p.name) + ' for ' + esc(p.price[every]) + ' ' + per(every) + ' plus tax, renewed every ' + every + ' until you cancel. Nothing is charged now.</p>' + err() + '<div class="pl-row">' + btn('nomove', 'Not now') + btn('move', 'Change on ' + day(v.end), { main: 1 }) + '</div></div>'; };
    if (st.move) return sure();
    const cards = team ? '' : v.plans.map((p) => card({ ...p, tag: p.best ? 'Recommended' : '', cost: cost(p.price), list: v.gives.map((g) => '<b>' + esc(g[0]) + '</b> ' + esc(g[1])).concat('<b>' + esc(p.use) + '</b>') }, act_(p))).join('');
    return '<div class="pl-top"><h1>Choose your plan</h1><div class="pl-side">' + pick('side:personal', !team, 'Personal') + pick('side:business', team, 'Business') + '</div><div class="pl-every">' + pick('every:month', every === 'month', 'Monthly') + pick('every:year', every === 'year', 'Yearly <span class="pl-save">Save ' + v.save + '%</span>') + '</div></div>' +
      (said ? '<p class="pl-lead">' + esc(said) + '</p>' : '') + (fix ? '<div class="pl-fix">' + fix + '</div>' : '') + (cards.includes('class="pl-err"') ? '' : err()) +
      (team ? '<div class="pl-cards is-two">' +
        card({ id: 'team', name: 'Team', best: true, head: 'For your company', about: 'One bill for everybody. It starts with your Premium seat and one Standard seat.', cost: cost(v.team.price, true), list: v.team.kinds.map((x) => '<b>' + esc(x.name) + ' seat</b> ' + esc(x.price[every]) + (every === 'year' ? ' a year' : '') + ' each' + (x.use ? ', ' + esc(x.use) : '')).concat(v.team.open ? v.team.gives.map((x) => (x === v.team.strong ? '<b>' + esc(x) + '</b>' : esc(x))) : []) }, btn('team', v.team.open ? 'Create a team' : 'Coming soon', { main: 1, off: !v.team.open || !window.gfTeam })) +
        card({ id: 'custom', name: 'Custom', head: 'Made for you', about: 'Bigger teams and special needs.', cost: '<b>Let’s talk</b>', list: ['Everything in Team', 'More use for each person', 'Your own limits and rules', 'Help setting it up'] }, btn('sales', 'Contact sales')) + '</div>' + (v.team.note ? '<p class="pl-lead pl-note">' + esc(v.team.note) + '</p>' : '') + '<p class="pl-under">A team is up to ' + v.team.most + ' people. For more, contact sales.<br>Plus tax where it applies. Cancel any time.</p>'
        : '<div class="pl-cards">' + cards + '</div><p class="pl-under">Every plan has the same features. Only the usage changes.' + (S === 'none' ? ' Without one, your chats and files stay readable.' : '') + '<br>Plus tax where it applies. Renews every ' + every + ' until you cancel. Cancel any time. <a href="/terms" target="_blank" rel="noopener">Terms</a></p>');
  }
  function salesHTML() {
    const f = st.form, box = (k, label, extra) => '<label class="pl-l" for="pl_' + k + '">' + label + '</label><input class="pl-in" id="pl_' + k + '" data-plf="' + k + '" value="' + esc(f[k] || '') + '" ' + (extra || '') + '>';
    if (st.sent) return blank('<h2>Sent</h2><p>Thanks. We’ll answer by email.</p>' + btn('unsales', 'Back to plans'));
    return '<form class="pl-form" id="plSales"><h2>Contact sales</h2><p class="pl-for">Tell us what you need and we’ll answer by email.</p>' + box('name', 'Your name', 'maxlength="100" autocomplete="name"') + box('email', 'Email to answer to', 'type="email" maxlength="200" autocomplete="email" placeholder="' + esc((window.Auth && window.Auth.email && window.Auth.email()) || '') + '"') + box('company', 'Company <small>(optional)</small>', 'maxlength="120" autocomplete="organization"') + box('people', 'How many people? <small>(optional)</small>', 'maxlength="40"') +
      '<label class="pl-l" for="pl_message">What do you need?</label><textarea class="pl-in" id="pl_message" data-plf="message" rows="5">' + esc(f.message || '') + '</textarea>' + err() + '<div class="pl-row">' + btn('unsales', 'Cancel') + btn('send', 'Send', { main: 1 }) + '</div></form>';
  }
  // WHAT STANDS OF THE PLAN, IN WORDS: { title, words, value, warn, alarm, fix, more }. `value`: beside Billing's row; `alarm`: what must be seen
  // with every row closed, and `fix`, the button beside it; `more`: buttons under the words.
  function planWords() {
    // (`asks`: the renewal only waits for the bank's check, so that is what helps, not another card. The payment method's own row says it too.)
    const S = v.state, buy = !inApp(), asks = buy && st.row !== 'card' && window.gfBilling.asks(), bank = ' ' + window.gfBilling.how('ask'), cost = v.plan && v.plan.price ? v.plan.price + ' ' + per(v.plan.every) : '';
    if (S === 'free') return { title: 'Free account', value: 'Free', words: 'This account doesn’t need a plan, and has no limit.', alarm: v.pays && v.plan ? 'You still pay for ' + name() + '. It renews until you cancel it.' : '' };
    const words = {
      none: 'This account has no plan.', active: v.next ? 'You go to ' + v.next.name + (v.next.price ? ', ' + v.next.price + ' ' + per(v.next.every) + ',' : '') + ' on ' + day(v.next.at) + '.' : 'Renews on ' + day(v.end), ending: 'Cancelled. It runs until ' + day(v.end) + ' and won’t renew.',
      past_due: 'Your last payment didn’t go through.' + (v.stopped && v.stopped.due ? ' You’ve used all your plan has until it’s paid.' + (asks ? bank : buy && v.graceUntil ? ' Check your ' + way() + ' before ' + day(v.graceUntil) + '.' : '') : (v.graceUntil ? ' Your plan keeps running, with less use, until ' + day(v.graceUntil) + '.' : '') + (asks ? bank : buy ? ' Check your ' + way() + ' before then.' : '')),
      unpaid: 'Your last payment didn’t go through, so your plan is paused.' + (asks ? bank : ''), disputed: 'Your plan is paused while a payment is being looked into with your bank.' + (v.stops ? ' It’s cancelled and won’t renew.' : ''), refunded: 'Your plan was refunded and has ended.', ended: 'Your plan has ended.',
    }[S] || '', late = S === 'past_due' || S === 'unpaid', bad = late || S === 'disputed';
    return { title: S === 'none' ? 'No plan' : esc(name()) + (cost && running() ? ', ' + esc(cost) : ''), words, warn: bad, alarm: bad ? words : '', fix: late && asks ? '<a class="pl-btn is-main" href="' + esc(asks) + '" target="_blank" rel="noopener" data-pay>Check and pay</a>' : late && buy ? btn('card', 'Update your ' + way(), { main: 1 }) : '',
      value: S === 'none' ? 'No plan' : S === 'ending' ? esc(name() + ', until ' + day(v.end)) : S === 'past_due' ? 'Payment needed' : S === 'unpaid' || S === 'disputed' ? 'Paused' : running() ? esc(name() + ', ' + cost) : 'Ended',
      more: [S === 'ending' ? btn('resume', 'Keep my plan', { main: 1 }) : '', v.next && buy ? btn('stay', 'Keep ' + name()) : ''].join('') };
  }
  const stops = () => (v.state === 'free' ? !!(v.pays && v.plan) : ['active', 'past_due', 'unpaid'].includes(v.state) || (v.state === 'disputed' && !v.stops)), packable = () => !!(!inApp() && v.more && v.pack && v.state !== 'free' && (running() || packs()));
  const mainBtn = () => { const S = v.state; return S === 'active' ? btn('plans', 'Manage plan', { main: 1 }) : S === 'free' || running() || S === 'unpaid' || S === 'disputed' ? '' : btn('plans', 'See plans', { main: 1 }); };
  /** What cancelling does, and the button that does it. */
  const sureHTML = () => { const S = v.state, free_ = S === 'free'; return '<div class="pl-sure"><p>' + (free_ ? 'It won’t renew, and you won’t be charged for it again.' : S === 'past_due' || S === 'unpaid' ? 'Your plan ends now and your ' + way() + ' isn’t tried again.' : S === 'disputed' ? 'Your plan won’t renew, and you won’t be charged for it again.' : 'Your plan runs until ' + esc(day(v.end)) + ', then stops. You won’t be charged again.') + (free_ ? '' : ' Your chats, files and settings stay.') + '</p><div class="pl-row">' + btn('keep', free_ ? 'Keep paying' : 'Keep plan') + btn('cancel', 'Cancel plan', { bad: 1 }) + '</div></div>'; };
  /** (What went wrong is said in the row it was pressed in.) */
  const KIT = { v: () => v, st, esc, btn, day, usd, call, draw: () => draw(), words: planWords, main: mainBtn, sure: sureHTML, stops, packable, err: (row) => (st.err && st.at === row ? err() : '') };
  function billingHTML() {
    if (!v) return waiting();
    if (!v.on) return blank('<p>Go Farther is free for now. There is nothing to pay.</p>');
    if (seat()) return seatHTML('billing');
    return (st.err && !st.row ? err() : '') + window.gfBilling.html(KIT);
  }
  function usageHTML() {
    if (!v) return waiting();
    if (!v.on) return blank('<p>Go Farther is free for now, with no limit.</p>');
    if (seat()) return seatHTML('usage');
    const app = inApp(), w = planWords(), S = v.state, box = (more) => '<section class="pl-box"><h2>' + w.title + '</h2><p' + (w.warn ? ' class="pl-warn"' : '') + '>' + esc(w.words) + '</p>' + (more || '') + '</section>';
    const stopped = v.stopped && v.stopped.words && !v.stopped.due && running() ? '<p class="pl-warn" role="status">' + esc(stopSaid(v.stopped)) + '</p>' : '';
    // (THE PHONE APPS have no Billing: what stands of the plan is here, and it can be cancelled and kept here.)
    if (app) return box((S === 'free' && w.alarm ? '<p class="pl-warn">' + esc(w.alarm) + '</p>' : '') + err() + (st.sure ? sureHTML() : w.more ? '<div class="pl-row">' + w.more + '</div>' : '')) + stopped + useHTML('This month') + (stops() && !st.sure ? rows([['sure', 'x', 'Cancel plan', '', PL]]) : '');
    const pay = w.alarm || !running() ? box('<div class="pl-row">' + (S === 'free' && !w.alarm ? '' : w.alarm ? btn('billing', 'Billing') : mainBtn()) + '</div>') : '';
    return pay + stopped + useHTML('This month') + (packable() && (S === 'active' || S === 'ending') ? rows([['buymore', 'plus', 'Buy more usage', '', PL]]) : '');
  }

  // THE FOCUS STAYS WHERE IT WAS, for somebody without a mouse: on the same button or box; when it is gone, on what came in its place.
  const nameOf = (f) => (f.tabIndex < 0 && f.className ? '.' + f.className.split(' ')[0] : f.id ? '#' + f.id : f.dataset.pl ? '[data-pl="' + f.dataset.pl + '"]' : f.dataset.plsw ? '[data-plsw="' + f.dataset.plsw + '"]' : f.getAttribute('href') ? 'a[href="' + CSS.escape(f.getAttribute('href')) + '"]' : '');
  function refocus(name, a) {
    let x = name && page.box.querySelector(name); if (!name || (x && x.disabled)) return;
    if (!x) { x = page.box.querySelector((st.row ? '#bl_' + st.row + ', ' : '') + '.pl-ask') || page.box.querySelector('.pl-ask, .pl-sure, .pl-form input, .pl-say, .pl-fix button, .pl-top, .bl-h, .pl-box'); if (x && !x.matches('button, input')) x.tabIndex = -1; }
    if (!x) return;
    x.focus({ preventScroll: true }); try { if (a && a[0] !== null) x.setSelectionRange(a[0], a[1]); } catch (e) { /* an email box has none */ }
  }
  function draw() {
    if (!page || !page.box.isConnected) return;
    const f = document.activeElement, mine = !!f && page.box.contains(f), was = mine ? nameOf(f) : '', a = mine && f.id && 'selectionStart' in f ? [f.selectionStart, f.selectionEnd] : null;
    page.box.innerHTML = (page.title ? '<h1 class="pl-h1">' + page.title + '</h1>' : '') + (page.kind === 'plans' ? plansHTML() : page.kind === 'billing' ? billingHTML() : usageHTML());
    refocus(was, a);
  }
  let toRow = null; // (the row a press elsewhere asked for)
  const goTo = (k, row) => { toRow = row || null; if (window.CoderPage) window.CoderPage.open(k); else show(k); };
  const ev = () => st.every || (v && v.plan && v.plan.every) || 'month';
  const DO = {
    // (Straight to paying for it; its name and logo are asked for after. window.gfTeam.)
    team: () => { if (window.gfTeam) window.gfTeam.create({ every: ev(), go: true }); },
    again: () => { failed = ''; draw(); load(); }, get: (id) => (v && v.form && !D && window.gfPay ? window.gfPay.go('/plans/pay?plan=' + id + '&every=' + ev()) : act('get:' + id, '/checkout', { kind: 'plan', plan: id, every: ev(), app: !!D })), up: (id) => act('up:' + id, '/change', { plan: id, every: ev(), app: !!D }),
    down: (id) => { st.move = id; st.err = ''; st.every = ev(); draw(); }, nomove: () => { st.move = null; st.err = ''; draw(); }, move: () => act('move', '/change', { plan: st.move, every: ev(), app: !!D }), stay: () => act('stay', '/stay', {}),
    side: (x) => { st.side = x; st.err = ''; draw(); }, every: (x) => { st.every = x; st.err = ''; draw(); }, pack: () => act('pack', '/checkout', { kind: 'pack', app: !!D }), portal: () => act('portal', '/portal', {}), card: () => act('card', '/card', { app: !!D }), backup: () => act('backup', '/backup', { app: !!D }),
    unbackup: async () => { if (st.busy) return; st.busy = 'unbackup'; st.err = ''; st.at = st.row; draw(); const r = await call('/backup', { remove: true }); st.busy = ''; if (r.status === 200) window.gfBilling.take(r.data); else st.err = why(r); draw(); },
    row: (x) => { st.row = st.row === x ? '' : x; st.err = ''; draw(); }, 'billing-again': () => window.gfBilling.load(), 'bills-more': () => window.gfBilling.more(), buymore: () => goTo('billing', 'extra'), billing: () => goTo('billing', running() ? '' : 'plan'),
    cancel: () => act('cancel', '/cancel', {}), resume: () => act('resume', '/resume', {}), sure: () => { st.sure = true; st.err = ''; draw(); }, keep: () => { st.sure = false; st.row = ''; st.err = ''; draw(); },
    'team-usage': () => T().show('team-usage'), 'team-billing': () => T().show('team-billing'),
    askmore: () => { if (T()) T().more(); }, plans: () => show('plans'), usage: () => goTo('plan'), start: () => { st.paid = ''; if (window.CoderPage) { if (window.CoderPage.cur && window.CoderPage.cur.set) window.CoderPage.back(); else window.CoderPage.close(); } },
    late: () => { st.paid = st.paid.replace(/^\w+-/, 'back-'); st.until = Date.now() + 60000; draw(); check(); }, unwait: () => { st.paid = ''; st.until = 0; clearTimeout(st.timer); draw(); },
    sales: () => { st.form = {}; st.sent = false; st.err = ''; draw(); }, unsales: () => { st.form = null; st.sent = false; st.err = ''; draw(); }, send: () => act('send', '/contact', { ...st.form }),
    close: () => { const n = near(); if (n) put(LATER, n.key); tell(); },
  };
  document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('a[data-pay]')) st.away = true; /* (paid in another tab: asked again when this one is looked at) */ const b = e.target && e.target.closest && e.target.closest('[data-pl]'); const [a, x] = b ? b.dataset.pl.split(':') : []; if (b && !b.disabled && DO[a]) { e.preventDefault(); DO[a](x); } });
  document.addEventListener('submit', (e) => { if (e.target && e.target.id === 'plSales') { e.preventDefault(); DO.send(); } });
  document.addEventListener('input', (e) => { const k = e.target && e.target.dataset && e.target.dataset.plf; if (k && st.form) st.form[k] = e.target.value; });
  document.addEventListener('change', (e) => { const k = e.target && e.target.dataset && e.target.dataset.plsw; if (k && st.busy) draw(); else if (k) act('more', '/more', k === 'on' ? { on: e.target.checked } : { cap: Number(e.target.value) }); });

  /** The card and the invoices, for an account that has any. (Just back with another card, a declined payment may be paid by now.) */
  let billsAt = 0;
  const bills = (fresh) => { if (page && page.kind === 'billing' && v && v.on && v.bills && !seat() && (billsAt = Date.now())) window.gfBilling.load(fresh, KIT).then(() => { if (fresh && ['past_due', 'unpaid'].includes(v.state)) load(true); }); };
  /** The rest of Billing, once for each opening, as soon as there is any (also when the account came at the second try, or bought its first plan since). */
  function ready() { const p = page; if (!p || p.kind !== 'billing' || !v || !v.on || seat()) return; if (!p.ready) { p.ready = true; if (!st.row && !running()) { st.row = 'plan'; draw(); } } if (v.bills && !p.asked) { p.asked = true; bills(p.came); } }
  /** `side`: "business" opens the plans on Business (so does the address /plans?for=business). */
  function show(kind, side) {
    if (!mount) return;
    if (kind === 'plans' && new URLSearchParams(location.search).get('for') === 'business') { side = 'business'; try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* stays */ } }
    if (kind === 'plans') { const q = new URLSearchParams(location.search), p = q.get('paid'); if (p) { try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* stays */ } st.paid = 'back-' + (p === 'pack' ? 'pack' : 'plan'); st.want = /^[a-z]+-(month|year)$/.test(p) ? p : ''; st.until = Date.now() + 90000; st.timer = setTimeout(check, 50); } }
    // (A phone app has no Billing: the plan's use, which has all there is.)
    if (kind === 'billing' && inApp()) { if (window.CoderPage) window.CoderPage.open('plan', 'replace'); else show('plan'); return; }
    const q = kind === 'billing' ? new URLSearchParams(location.search) : null, came = !!q && q.has('card'), row = toRow || (q && q.get('open')) || (came ? 'card' : ''); toRow = null;
    if (q && (q.has('card') || q.has('open'))) { try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* stays */ } }
    st.row = row || (kind === 'billing' && v && v.on && !seat() && !running() ? 'plan' : ''); st.at = ''; st.from = ''; st.err = ''; st.sure = false; st.move = null; st.side = side === 'business' ? side : 'personal'; st.every = ''; if (!/^(wait|back)-/.test(st.paid)) st.paid = ''; st.form = null; st.busy = '';
    const wrap = document.createElement('div'), box = document.createElement('div'); wrap.className = 'cd-sure pl-wrap'; box.className = 'cd-sure-box pl-page pl-' + kind; wrap.append(box);
    const mine = { kind, box, title: '', came }, close = () => { document.removeEventListener('keydown', key); if (page === mine) page = null; wrap.remove(); }, key = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    mount(wrap, kind, close);
    // (Settings puts its own title over the page.)
    mine.title = box.closest('.cd-set-page') || kind === 'plans' ? '' : kind === 'billing' ? 'Billing' : 'Usage';
    page = mine; if (kind === 'billing') window.gfBilling.start(); draw(); load().then(() => { if (page === mine) ready(); });
  }

  /** OUR OWN PAYMENT PAGE for a plan: /plans/pay?plan=pro&every=month. Nothing to buy there (a plan already, a team's place, the apps): the Plans page. */
  async function pay() {
    if (!mount || !window.gfPay) return;
    const P = window.gfPay, q = new URLSearchParams(location.search), away = () => location.replace('/plans');
    if (D || inApp()) return away();
    const p = P.page(mount, 'plans-pay', '/plans'); p.say('Loading…'); await load(); if (!p.on()) return;
    if (!v) return p.say(failed || 'Go Farther could not be reached.', ['Try again', pay]);
    const x = v.on && v.form && !seat() && v.state !== 'free' && !running() && v.plans.find((y) => y.id === q.get('plan')); if (!x) return away();
    if (!P.fits('/plans/pay')) return P.go('/plans/pay' + location.search);
    P.fill(p, { title: 'Go Farther ' + x.name, gives: v.gives.map((g) => '<b>' + esc(g[0]) + '</b> ' + esc(g[1])).concat('<b>' + esc(x.use) + '</b>'), save: v.save, every: q.get('every'), plan: { name: x.name, cents: x.cents }, done: '/plans?paid=plan',
      start: (w, form) => call('/checkout', { kind: 'plan', plan: x.id, every: w.every, form }), change: (w, session) => call('/recheckout', { session, every: w.every }),
      refused: (d) => { if (d.why !== 'have') return false; location.assign('/plans'); return true; } }); // (paid in another tab)
  }

  // ── THE NOTICE ABOVE THE BOX ── At the notice's share (80%), once for each month; when it is used up, until it starts again.
  const near = () => { if (!v || !v.on || v.stopped || !v.month) return null; const x = v.month; return x.used >= v.notice && x.used < 100 && !(packs() > 0) ? { key: 'month' + x.resetsAt, words: 'You’ve used ' + x.used + '% of this month’s ' + (seat() ? 'seat' : 'plan') + '.' + (v.state === 'past_due' ? '' : (last() ? ' It ends on ' : ' It starts again on ') + day(x.resetsAt) + '.') } : null; }; // (All of it, and still going: on a pack, which the phone apps are not told of.)
  const line = (words, a, x) => '<div class="pl-strip" role="status"><span>' + esc(words) + '</span>' + a + (x ? '<button type="button" class="pl-x" data-pl="close" aria-label="Close">×</button>' : '') + '</div>';
  const small = (a, words) => '<button type="button" class="pl-link" data-pl="' + a + '">' + words + '</button>';
  /** (`last`: what the answer in the chat ended with, when it ended with an error.) A PAYMENT THAT DIDN'T GO THROUGH, or one the bank looks into, is a matter
   *  for Billing and never stands in a chat: only somebody who sent something and got no answer is told there, with Billing beside it (the owner, 2026-12-31). */
  function strip(error, last) {
    stale();
    const own = !!(v && v.on && v.stopped && v.stopped.words), about = own && [error, last].some((e) => e && curl(e).includes(curl(v.stopped.words)));
    if (error && !about) return null;
    if (!v || !v.on) return '';
    if (own) {
      const w = v.stopped.which;
      if (w === 'none' && !about && !wasRefused) return '';
      if (!about && (v.stopped.due || w === 'past_due' || w === 'stopped' || (seat() && (w === 'ended' || w === 'none')))) return '';
      if (seat()) { const said = T() && T().asked ? ' ' + T().answer(T().asked) : ''; return line(seatWords(stopSaid(v.stopped)) + said, v.stopped.due ? (seat().role === 'owner' && !inApp() ? small('team-billing', 'Billing') : '') : w === 'month' ? (seat().role !== 'owner' ? small('askmore', 'Ask for more') : inApp() ? small('usage', 'Usage') : small('askmore', 'Get more')) : ''); }
      const can = !inApp() && w === 'month' && (v.state === 'active' || v.state === 'ending');
      return line(stopSaid(v.stopped), inApp() ? small('usage', 'Usage') : w === 'none' || w === 'ended' ? small('plans', 'See plans') : can ? small('buymore', 'Buy more') : small('billing', 'Billing'));
    }
    const n = near(); return n && get(LATER) !== n.key ? line(n.words, small('usage', 'Usage'), true) : '';
  }

  // ── WITHOUT A PLAN ── (never one, or ended: with the others what is running, or paid late, goes on as it was. A team's place has its own rules.)
  const locked = () => !!(v && v.on && !IN && !seat() && v.stopped && /^(none|ended)$/.test(v.stopped.which)), card = () => { if (window.gfPlanLock) window.gfPlanLock.open(); };
  /** Paid in another tab, on the phone or by a team: asked as soon as it can matter, not once a minute. */
  const fresh = () => { if (Date.now() - at > 3000 && !loading) { at = Date.now(); load(); } };
  const offered = () => (v && v.plans && !inApp() ? v.plans.find((x) => x.id === 'pro') || v.plans[0] : null), offer = () => { const x = offered(); return x && x.price ? { name: x.name, price: x.price.month } : null; };
  /** As "Get Pro" on the Plans page, by the month. → { away } when this tab is leaving for it, { err }, or {} when it opened in the computer's browser. */
  async function buy() {
    const x = offered(); if (!x) return { err: 'That didn’t work. Try again.' };
    st.every = 'month'; st.err = ''; await DO.get(x.id);
    const err = st.err; st.err = ''; return err ? { err } : D ? {} : { away: true };
  }

  window.gfPlan = {
    work,
    use(c, m) { ask = c; mount = m; stale(); },
    // (Until the server has answered: as it was the last time, so Settings' list doesn't grow while it is looked at.)
    on: () => (v ? !!v.on : get(ON) === true), seen: () => !!v, sells: () => window.gfPlan.on() && !inApp(), show, pay, strip, month, look: () => draw(),
    /** The plan in use, in a word or two, for the Profile page; '' while plans are off. */
    name: () => (!v || !v.on ? '' : v.state === 'free' ? 'Free' : seat() ? seat().seat + ' seat' : v.plan && running() ? v.plan.name : v.state === 'unpaid' || v.state === 'disputed' ? 'Paused' : 'No plan'),
    refused(d) {
      const p = d && d.plan; if (!p) return;
      if (v && v.on) v = { ...v, stopped: { ...p, words: typeof d.error === 'string' ? d.error : (d.error && d.error.message) || '' } };
      wasRefused = true; load().then(tell);
      // (Only for something the person just did: a task on a timer never changes the screen.)
      if ((p.which === 'none' || p.which === 'ended') && Date.now() - touched < 20000 && !(page && page.box.isConnected)) { if (locked()) card(); else if (!v) load().then(card); }
    },
    locked, fresh, offer, buy,
    stopped: () => (v && v.on && v.stopped ? { words: stopSaid(v.stopped) } : null),
    async stoppedNow() { if (!v || v.on) await load(); return this.stopped(); },
    hold(name) { const xs = get(HELD()) || []; if (name && !xs.includes(name)) put(HELD(), [...xs, name].slice(-50)); },
    onFree(fn) { free = fn; },
  };
})();
