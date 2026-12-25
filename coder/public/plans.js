// PLANS ON THE PAGE (2026-12-25): the Plans page (/plans), Settings > Plan and usage (/settings/plan), the notice above the message
// box, and what happens when something can't be started. The server's side is src/plan-routes.mjs; while plans are switched off it
// says so and nothing here shows. IN THE PHONE APPS the server sends no price and nothing to buy, and this draws the plan and its
// use only, with no button or word that points to buying one (the app stores' rules: README.md, "Memberships").
//
//   gfPlan.use(call, mount)   the page's own request function and the page's PAGE.mount
//   gfPlan.on()               plans are switched on (known once asked)
//   gfPlan.show('plans'|'plan')   opens that page
//   gfPlan.refused(data)      a request answered 402: an account with no plan goes to Plans, another sees the notice
//   gfPlan.strip(error)       the notice above the box ('' when there is nothing to say); null: `error` is not about the plan
//   gfPlan.stopped()          { words } when nothing can be started now, else null (stoppedNow() asks first)
//   gfPlan.hold(name) / onFree(fn)   a schedule that could not start is remembered, and `fn(name)` runs once when it can
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D = window.gofartherDesktop, LATER = 'gf_plan_seen', HELD = 'gf_plan_held';
  let ask = null, mount = null, v = null, at = 0, loading = null, failed = '', page = null, touched = 0, free = null, wasRefused = false;
  const st = { busy: '', err: '', sure: false, form: null, sent: false, paid: '', until: 0, timer: 0 };
  for (const e of ['pointerdown', 'keydown']) document.addEventListener(e, () => { touched = Date.now(); }, true);
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const put = (k, x) => { try { localStorage.setItem(k, JSON.stringify(x)); } catch (e) { /* for this page only */ } };
  const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const when = (t) => new Date(t).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  const usd = (c) => '$' + (c % 100 ? (c / 100).toFixed(2) : c / 100);
  const why = (r) => (r.data && typeof r.data.error === 'string' && r.data.error) || (r.status ? 'That didn’t work. Try again.' : 'Go Farther could not be reached. Check your connection.');
  const tell = () => { window.dispatchEvent(new CustomEvent('gf:plan')); };
  async function call(path, body) { if (!ask) return { status: 0, data: null }; try { return (await ask('/plan' + path, body ? { method: 'POST', body: JSON.stringify(body) } : undefined)) || { status: 0 }; } catch (e) { return { status: 0, data: null }; } }

  function take(r) {
    if (r.status === 200 && r.data && r.data.ok) {
      const had = JSON.stringify(v), was = v; v = r.data; at = Date.now(); failed = ''; if (!v.stopped) wasRefused = false;
      if (JSON.stringify(v) !== had) { draw(); tell(); }
      // (What a schedule could not start is started once, now that it can.)
      if (v.on && !v.stopped && free) { const xs = get(HELD) || []; if (xs.length) { put(HELD, []); for (const n of xs) free(n); } }
      return !was || was.state !== v.state;
    }
    failed = why(r); if (page) draw(); return false;
  }
  function load(fresh) { if (loading && !fresh) return loading; const p = call(fresh ? '?fresh=1' : '').then(take).finally(() => { if (loading === p) loading = null; }); loading = p; return p; }
  /** Asked again now and then, while the page is used: every minute, or every ten while plans are off. */
  function stale() { if (ask && Date.now() - at > (v && v.on === false ? 600000 : 60000) && !loading) { at = Date.now(); load(); } }
  window.addEventListener('focus', () => { if (st.until > Date.now()) check(); else if (v && v.on) stale(); });

  // ── BUYING ── On the website the payment page takes this tab's place and comes back to /plans?paid=…; from the desktop app it opens
  // in the computer's browser, and this looks for the plan until it is there.
  async function act(what, path, body) {
    if (st.busy) return; st.busy = what; st.err = ''; draw();
    const r = await call(path, body);
    st.busy = '';
    if (r.status !== 200) { st.err = why(r); draw(); return; }
    if (r.data.url) {
      if (!/^https:\/\/([\w-]+\.)*stripe\.com\//.test(r.data.url)) { st.err = 'That page could not be opened.'; draw(); return; }
      if (D) { window.open(r.data.url, '_blank', 'noopener'); if (what === 'individual' || what === 'pack') wait(what); draw(); return; }
      st.busy = what; draw(); location.assign(r.data.url); return;
    }
    st.sure = false; if (r.data.sent) st.sent = true; else take(r); draw();
  }
  const packs = () => (v && v.packs && v.packs.count) || 0;
  function wait(kind) { st.paid = kind === 'pack' ? 'wait-pack' : 'wait-plan'; st.had = packs(); st.until = Date.now() + 30 * 60000; clearTimeout(st.timer); st.timer = setTimeout(check, 4000); }
  async function check() {
    clearTimeout(st.timer); if (!/^(wait|back)-/.test(st.paid)) return;
    await load(true);
    const pack = /pack$/.test(st.paid), there = v && v.on && (pack ? st.paid === 'back-pack' ? packs() > 0 : packs() > st.had : v.state === 'active' || v.state === 'ending');
    if (there) { st.paid = pack ? 'in-pack' : 'in-plan'; st.until = 0; draw(); tell(); return; }
    if (Date.now() < st.until) st.timer = setTimeout(check, Date.now() > st.until - 28 * 60000 ? 15000 : 4000); else st.paid = st.paid.replace(/^\w+-/, 'late-');
    draw();
  }

  // ── WHAT IS DRAWN ──
  const btn = (a, words, o) => '<button type="button" class="pl-btn' + (o && o.main ? ' is-main' : '') + (o && o.bad ? ' is-bad' : '') + '" data-pl="' + a + '"' + (st.busy || (o && o.off) ? ' disabled' : '') + '>' + (st.busy && st.busy === (o && o.as || a) ? 'One moment…' : esc(words)) + '</button>';
  const err = () => (st.err ? '<p class="pl-err" role="alert">' + esc(st.err) + '</p>' : '');
  const IN = ['Coder and Mate, together in one plan', 'On the website, the desktop app and the phone app', 'Chats, schedules, code review, voice and pictures', 'A set amount of use every month, with a part for each week', 'Going over is never charged: work waits, or you buy more if you choose to'];
  const running = () => ['active', 'ending', 'past_due'].includes(v.state);
  const blank = (words) => '<div class="pl-say">' + words + '</div>';
  const waiting = () => blank(failed ? '<p>' + esc(failed) + '</p>' + btn('again', 'Try again') : '<p>Loading…</p>');

  function plansHTML() {
    if (!v) return waiting();
    if (!v.on) return blank('<p>Go Farther is free for now. There is nothing to buy.</p>');
    if (/^(wait|back)-/.test(st.paid)) return blank('<h2>' + (st.paid.startsWith('wait') ? 'Finish paying in your browser' : 'Checking your payment…') + '</h2><p>' + (st.paid.startsWith('wait') ? 'The payment page is open in your browser. This page changes by itself when the payment is in.' : 'This takes a few seconds.') + '</p>' + (st.paid.startsWith('wait') ? btn('unwait', 'Back to plans') : ''));
    if (/^late-/.test(st.paid)) return blank('<h2>No payment yet</h2><p>If you paid, it can take a few minutes to show here. If you closed the payment page, nothing was charged.</p>' + btn('late', 'Look again') + btn('unwait', 'Back to plans'));
    if (/^in-/.test(st.paid)) return blank('<h2>You’re in</h2><p>' + (st.paid === 'in-pack' ? 'Your pack is added. It’s used after your plan’s own amount, and doesn’t run out with the month.' : 'Your ' + esc(v.name) + ' plan is on. It renews on ' + esc(day(v.end)) + '. Coder and Mate are ready.') + '</p>' + btn('start', 'Start', { main: 1 }) + btn('usage', 'Plan and usage'));
    if (v.phone) return v.state === 'free' || running() ? blank('<h2>' + (v.state === 'free' ? 'This account is free to use' : 'You have the ' + esc(v.name) + ' plan') + '</h2>' + btn('usage', 'Plan and usage')) : blank('<h2>No plan on this account</h2><p>Nothing new can be started. Your chats, files and settings are all here to read.</p><p>Plans can’t be bought in this app.</p>');
    if (st.form) return salesHTML();
    const mine = running(), fr = v.state === 'free';
    const side = v.state === 'none' ? 'Pick a plan to start. You can look around without one: your chats, files and settings stay readable.' : fr ? 'This account is free to use. It doesn’t need a plan.' : mine ? '' : 'Your plan is not running. Your chats and files are all still here.';
    return (side ? '<p class="pl-lead">' + side + '</p>' : '') + err() + '<div class="pl-cards">' +
      '<section class="pl-card"><h2>' + esc(v.name) + '</h2><p class="pl-price"><b>' + esc(v.price) + '</b> a month, plus tax</p><p class="pl-for">For one person.</p>' +
        (mine ? '<p class="pl-mine">Your plan</p>' + btn('usage', 'Plan and usage') : fr ? '' : v.state === 'unpaid' || v.state === 'disputed' ? btn('usage', 'Sort out your payment', { main: 1 }) : btn('individual', 'Get ' + v.name, { main: 1 }) + '<p class="pl-fine">Renews every month at ' + esc(v.price) + ' plus tax until you cancel. Cancel any time in Settings, under Plan and usage. <a href="/terms" target="_blank" rel="noopener">Terms</a></p>') +
        '<ul>' + IN.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></section>' +
      '<section class="pl-card"><h2>Team</h2><p class="pl-price">Coming soon</p><p class="pl-for">For people who work together, with one bill.</p></section>' +
      '<section class="pl-card"><h2>Custom</h2><p class="pl-price">Let’s talk</p><p class="pl-for">For a company that needs more use, or something of its own.</p>' + btn('sales', 'Contact sales') + '</section></div>';
  }
  function salesHTML() {
    const f = st.form, box = (k, label, extra) => '<label class="pl-l" for="pl_' + k + '">' + label + '</label><input class="pl-in" id="pl_' + k + '" data-plf="' + k + '" value="' + esc(f[k] || '') + '" ' + (extra || '') + '>';
    if (st.sent) return blank('<h2>Sent</h2><p>Thanks. We’ll answer by email.</p>' + btn('unsales', 'Back to plans'));
    return '<form class="pl-form" id="plSales"><h2>Contact sales</h2><p class="pl-for">Tell us what you need and we’ll answer by email.</p>' + box('name', 'Your name', 'maxlength="100" autocomplete="name"') + box('email', 'Email to answer to', 'type="email" maxlength="200" autocomplete="email" placeholder="' + esc((window.Auth && window.Auth.email && window.Auth.email()) || '') + '"') + box('company', 'Company <small>(optional)</small>', 'maxlength="120" autocomplete="organization"') + box('people', 'How many people? <small>(optional)</small>', 'maxlength="40"') +
      '<label class="pl-l" for="pl_message">What do you need?</label><textarea class="pl-in" id="pl_message" data-plf="message" rows="5" maxlength="4000">' + esc(f.message || '') + '</textarea>' + err() + '<div class="pl-row">' + btn('unsales', 'Cancel') + btn('send', 'Send', { main: 1 }) + '</div></form>';
  }
  const bar = (name, x) => '<div class="pl-use"><div class="pl-uset"><b>' + name + '</b><span>' + x.used + '% used</span></div><div class="pl-bar" role="progressbar" aria-label="' + name + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + x.used + '"><i style="width:' + Math.min(100, x.used) + '%"' + (x.used >= 100 ? ' class="is-full"' : x.used >= v.notice ? ' class="is-near"' : '') + '></i></div><small>Starts again ' + esc(when(x.resetsAt)) + '</small></div>';
  const PART = { coder: 'Coder', mate: 'Mate', voice: 'Voice', media: 'Pictures and videos', lines: 'Calls and meetings' };
  function usageHTML() {
    if (!v) return waiting();
    if (!v.on) return blank('<p>Go Farther is free for now, with no limit.</p>');
    if (v.state === 'free') return '<section class="pl-box"><h2>Free account</h2><p>This account doesn’t need a plan, and has no limit.</p></section>';
    const S = v.state, buy = !v.phone;
    const words = {
      none: 'This account has no plan.', active: 'Renews on ' + day(v.end) + '.', ending: 'Cancelled. It runs until ' + day(v.end) + ' and won’t renew.',
      past_due: 'Your last payment didn’t go through. ' + (v.graceUntil ? 'Your plan keeps running until ' + day(v.graceUntil) + '. ' : '') + (buy ? 'Check your card before then.' : ''),
      unpaid: 'Your last payment didn’t go through, so your plan is paused.', disputed: 'Your plan is paused while a payment is being looked into with your bank.', refunded: 'Your plan was refunded and has ended.', ended: 'Your plan has ended.',
    }[S] || '';
    let h = '<section class="pl-box"><div class="pl-uset"><h2>' + (S === 'none' ? 'No plan' : esc(v.name)) + '</h2>' + (buy && v.price && running() ? '<span>' + esc(v.price) + ' a month, plus tax</span>' : '') + '</div><p' + (S === 'past_due' || S === 'unpaid' ? ' class="pl-warn"' : '') + '>' + esc(words) + '</p>' + err();
    if (st.sure) h += '<div class="pl-sure"><p>' + (S === 'past_due' || S === 'unpaid' ? 'Your plan ends now and your card isn’t tried again.' : 'Your plan runs until ' + esc(day(v.end)) + ', then stops. You won’t be charged again.') + ' Your chats, files and settings stay.</p><div class="pl-row">' + btn('keep', 'Keep plan') + btn('cancel', 'Cancel plan', { bad: 1 }) + '</div></div>';
    else {
      const b = [buy && !running() && S !== 'unpaid' && S !== 'disputed' ? btn('plans', 'See plans', { main: 1 }) : '', buy && (S === 'past_due' || S === 'unpaid') ? btn('portal', 'Update your card', { main: 1 }) : '', S === 'ending' ? btn('resume', 'Keep my plan') : '', buy && v.bills && S !== 'past_due' && S !== 'unpaid' ? btn('portal', 'Card and receipts') : '', S === 'active' || S === 'past_due' || S === 'unpaid' ? btn('sure', 'Cancel plan') : ''].join('');
      if (b) h += '<div class="pl-row">' + b + '</div>';
    }
    h += '</section>';
    if (v.stopped && v.stopped.words && running()) h += '<p class="pl-warn" role="status">' + esc(v.stopped.words) + '</p>';
    if (v.month) {
      h += '<section class="pl-box"><h2>Use</h2>' + bar('This week', v.week) + bar('This month', v.month) + '<p class="pl-fine">Coder and Mate share one amount. Bigger jobs, pictures, videos, voice, phone calls and meetings use more of it.</p>';
      const ps = Object.entries(v.parts || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
      if (ps.length) h += '<ul class="pl-parts">' + ps.map(([k, n]) => '<li><span>' + esc(PART[k] || 'Other') + '</span><span>' + n + '%</span></li>').join('') + '</ul>';
      h += '</section>';
    }
    if (buy && v.more && (running() || packs())) {
      const m = v.more, can = S === 'active' || S === 'ending';
      h += '<section class="pl-box"><label class="pl-sw"><span><b>Buy more</b><small>When your plan’s amount is used up, you can buy packs. Nothing is ever bought by itself.</small></span><input type="checkbox" class="cd-switch" role="switch" data-plsw="on"' + (m.on ? ' checked' : '') + (st.busy ? ' disabled' : '') + '></label>';
      if (packs()) h += '<p>' + v.packs.left + '% of your packs is left. It’s used after your plan’s own amount, and doesn’t run out with the month.</p>';
      if (m.on) {
        const caps = [...new Set([v.pack.cents, 2000, 5000, 10000, v.pack.max, m.cap])].filter((c) => c <= v.pack.max).sort((a, b) => a - b);
        h += '<label class="pl-sw"><span><b>Most to spend on packs a month</b><small>' + usd(m.spent) + ' of ' + usd(m.cap) + ' spent this month, before tax.</small></span><select class="pl-pick" data-plsw="cap"' + (st.busy ? ' disabled' : '') + '>' + caps.map((c) => '<option value="' + c + '"' + (c === m.cap ? ' selected' : '') + '>' + usd(c) + '</option>').join('') + '</select></label>';
        const full = m.spent + v.pack.cents > m.cap;
        if (can) h += '<div class="pl-row">' + btn('pack', 'Buy a pack for ' + v.pack.price + ' plus tax', { off: full }) + '</div><p class="pl-fine">' + (full ? 'You’ve reached the limit you set for this month.' : 'One pack is ' + v.pack.share + '% of a month’s amount. Paid once; it doesn’t renew.') + '</p>';
      }
      h += '</section>';
    }
    return h;
  }

  function draw() {
    if (!page || !page.box.isConnected) return;
    const f = document.activeElement, k = f && page.box.contains(f) ? f.id : '', a = k && 'selectionStart' in f ? [f.selectionStart, f.selectionEnd] : null;
    page.box.innerHTML = (page.title ? '<h1 class="pl-h1">' + page.title + '</h1>' : '') + (page.kind === 'plans' ? plansHTML() : usageHTML());
    if (k) { const x = document.getElementById(k); if (x) { x.focus(); try { if (a && a[0] !== null) x.setSelectionRange(a[0], a[1]); } catch (e) { /* an email box has none */ } } }
  }
  const DO = {
    again: () => load(), individual: () => act('individual', '/checkout', { kind: 'individual', app: !!D }), pack: () => act('pack', '/checkout', { kind: 'pack', app: !!D }), portal: () => act('portal', '/portal', {}),
    cancel: () => act('cancel', '/cancel', {}), resume: () => act('resume', '/resume', {}), sure: () => { st.sure = true; st.err = ''; draw(); }, keep: () => { st.sure = false; draw(); },
    plans: () => show('plans'), usage: () => show('plan'), start: () => { st.paid = ''; if (window.CoderPage) { if (window.CoderPage.cur && window.CoderPage.cur.set) window.CoderPage.back(); else window.CoderPage.close(); } },
    late: () => { st.paid = st.paid.replace(/^\w+-/, 'back-'); st.until = Date.now() + 60000; draw(); check(); }, unwait: () => { st.paid = ''; st.until = 0; clearTimeout(st.timer); draw(); },
    sales: () => { st.form = {}; st.sent = false; st.err = ''; draw(); }, unsales: () => { st.form = null; st.sent = false; st.err = ''; draw(); }, send: () => act('send', '/contact', { ...st.form }),
    close: () => { const n = near(); if (n) put(LATER, n.key); tell(); },
  };
  document.addEventListener('click', (e) => { const b = e.target && e.target.closest && e.target.closest('[data-pl]'); if (b && !b.disabled && DO[b.dataset.pl]) { e.preventDefault(); DO[b.dataset.pl](); } });
  document.addEventListener('submit', (e) => { if (e.target && e.target.id === 'plSales') { e.preventDefault(); DO.send(); } });
  document.addEventListener('input', (e) => { const k = e.target && e.target.dataset && e.target.dataset.plf; if (k && st.form) st.form[k] = e.target.value; });
  document.addEventListener('change', (e) => { const k = e.target && e.target.dataset && e.target.dataset.plsw; if (k) act('more', '/more', k === 'on' ? { on: e.target.checked } : { cap: Number(e.target.value) }); });

  function show(kind) {
    if (!mount) return;
    if (kind === 'plans') { const q = new URLSearchParams(location.search), p = q.get('paid'); if (p) { try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* stays */ } st.paid = 'back-' + (p === 'pack' ? 'pack' : 'plan'); st.until = Date.now() + 90000; st.timer = setTimeout(check, 50); } }
    st.err = ''; st.sure = false; if (!/^(wait|back)-/.test(st.paid)) st.paid = ''; st.form = null; st.busy = '';
    const wrap = document.createElement('div'), box = document.createElement('div'); wrap.className = 'cd-sure pl-wrap'; box.className = 'cd-sure-box pl-page pl-' + kind; wrap.append(box);
    const mine = { kind, box, title: '' }, close = () => { document.removeEventListener('keydown', key); if (page === mine) page = null; wrap.remove(); }, key = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    mount(wrap, kind, close);
    // (Settings puts its own title over the page.)
    mine.title = box.closest('.cd-set-page') ? '' : kind === 'plans' ? 'Plans' : 'Plan and usage';
    page = mine; draw(); load();
  }

  // ── THE NOTICE ABOVE THE BOX ── At the notice's share (80%), once for each week or month; when it is used up, until it starts again.
  const near = () => { if (!v || !v.on || v.stopped || !v.month) return null; const w = v.week.used >= v.notice ? ['week', v.week] : null, m = v.month.used >= v.notice ? ['month', v.month] : null, x = m || w; return x && !(packs() > 0) ? { key: x[0] + x[1].resetsAt, words: 'You’ve used ' + x[1].used + '% of this ' + x[0] + '’s part of your plan. It starts again on ' + day(x[1].resetsAt) + '.' } : null; };
  const line = (words, a, x) => '<div class="pl-strip" role="status"><span>' + esc(words) + '</span>' + a + (x ? '<button type="button" class="pl-x" data-pl="close" aria-label="Close">×</button>' : '') + '</div>';
  const small = (a, words) => '<button type="button" class="pl-link" data-pl="' + a + '">' + words + '</button>';
  function strip(error) {
    stale();
    const own = !!(v && v.on && v.stopped && v.stopped.words), about = own && error && error.includes(v.stopped.words);
    if (error && !about) return null;
    if (!v || !v.on) return '';
    if (own) {
      const w = v.stopped.which;
      if (w === 'none' && !about && !wasRefused) return '';
      const can = !v.phone && (w === 'week' || w === 'month') && (v.state === 'active' || v.state === 'ending');
      return line(v.stopped.words, v.phone ? small('usage', 'Plan and usage') : w === 'none' || w === 'ended' ? small('plans', 'See plans') : can ? small('usage', 'Buy more') : small('usage', 'Plan and usage'));
    }
    const n = near(); return n && get(LATER) !== n.key ? line(n.words, small('usage', 'Plan and usage'), true) : '';
  }

  window.gfPlan = {
    use(c, m) { ask = c; mount = m; stale(); },
    on: () => !!(v && v.on), show, strip,
    refused(d) {
      const p = d && d.plan; if (!p) return;
      if (v && v.on) v = { ...v, stopped: { ...p, words: typeof d.error === 'string' ? d.error : (d.error && d.error.message) || '' } };
      wasRefused = true; load().then(tell);
      // (Only for something the person just did: a task on a timer never changes the screen.)
      if ((p.which === 'none' || p.which === 'ended') && Date.now() - touched < 20000 && !(page && page.box.isConnected)) setTimeout(() => show('plans'), 0);
    },
    stopped: () => (v && v.on && v.stopped ? { words: v.stopped.words } : null),
    async stoppedNow() { if (!v || v.on) await load(); return this.stopped(); },
    hold(name) { const xs = get(HELD) || []; if (name && !xs.includes(name)) put(HELD, [...xs, name].slice(-50)); },
    onFree(fn) { free = fn; },
  };
})();
