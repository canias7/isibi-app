// OUR OWN PAYMENT PAGE (2026-12-29): a plan at /plans/pay (plans.js), a team at /team/new (team.js). What is bought is chosen on the left and
// added up on the right; between them is Stripe's own form, a frame of Stripe's: the card is typed there and never touches this page.
// The server's side, and when Stripe's hosted page is used instead, is src/pay-form.mjs.
//
// THE PAGE ONLY SENDS WHAT WAS CHOSEN. The server checks it, looks up the prices and changes what Stripe has; what is due is what Stripe then
// says. While the two are not the same the form is held still, so nobody pays for seats they no longer see.
//
//   gfPay.fits(path)     this page was loaded at that address: only there do the page's safety headers let Stripe's form in
//   gfPay.go(url)        there, as a real page load
//   gfPay.page(mount, key)   an empty payment page → { box, on(), say(words, button) }
//   gfPay.fill(page, o)      what is sold on it; see `fill`
(function () {
  'use strict';
  const AT = location.pathname.replace(/\/+$/, ''), JS = 'https://js.stripe.com/dahlia/stripe.js', STRIPE = /^https:\/\/([\w-]+\.)*stripe\.com\//;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (c) => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
  const why = (r) => (r.data && typeof r.data.error === 'string' && r.data.error) || (r.status ? 'That didn’t work. Nothing was charged. Try again.' : 'Go Farther could not be reached. Nothing was charged. Check your connection.');
  const ICON = (d) => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
  const LESS = ICON('M4 12h16'), MORE = ICON('M4 12h16M12 4v16'), BACK = ICON('M19 12H5M11 6l-6 6 6 6');
  // (Back from the bank or from Stripe, a browser may show this page as it was left, with a form that is spent.)
  window.addEventListener('pageshow', (e) => { if (e.persisted && document.body.classList.contains('pay-open')) location.reload(); });

  let script = null;
  /** Stripe's own script, from Stripe's own address (as it asks), and only once somebody is here to pay. */
  const stripeJs = () => (script = script || new Promise((ok, no) => {
    const s = document.createElement('script'), bad = () => { clearTimeout(t); script = null; s.remove(); no(new Error('no script')); }, t = setTimeout(bad, 20000);
    s.src = JS; s.onerror = bad; s.onload = () => { clearTimeout(t); if (typeof window.Stripe === 'function') ok(window.Stripe); else bad(); }; document.head.append(s);
  }));

  function page(mount, key, back) {
    const wrap = document.createElement('div'), box = document.createElement('div'); wrap.className = 'cd-sure pay-wrap'; box.className = 'cd-sure-box pay-page'; wrap.append(box);
    const p = { box, live: true, gone: [], on: () => p.live && box.isConnected, say(words, button) { box.innerHTML = p.top + '<div class="pay-say" role="status"><p>' + esc(words) + '</p>' + (button ? '<button type="button" class="pay-btn">' + esc(button[0]) + '</button>' : '') + '</div>'; if (button) box.querySelector('.pay-btn').onclick = button[1]; } };
    p.top = '<a class="pay-back" href="' + esc(back) + '">' + BACK + 'Plans</a>';
    mount(wrap, key, () => { p.live = false; p.gone.forEach((f) => f()); document.body.classList.remove('pay-open'); wrap.remove(); });
    document.body.classList.add('pay-open');
    return p;
  }

  /**
   * `o`: { title, gives: [html], save, every, plan: { name, cents: { month, year } } or seats: [{ id, name, cents, year, use, least }] with `most`,
   *        first: words of the line under the form, done: the address after paying,
   *        start(what, form) → the answer with { form } or { url }, change(what, session) → an answer, refused(data): true when it is dealt with }
   * `what`: { every, seats? }.
   */
  function fill(p, o) {
    const st = { every: o.every === 'year' ? 'year' : 'month', n: Object.fromEntries((o.seats || []).map((s) => [s.id, s.least])) };
    let has = '', F = null, checkout = null, act = null, form = null, sess = null, gen = 0, wait = 0, busy = null, paying = false, over = 0, taxed = false;
    const what = () => ({ every: st.every, ...(o.seats ? { seats: { ...st.n } } : {}) }), key = () => JSON.stringify(what()), all = () => Object.values(st.n).reduce((a, b) => a + b, 0);
    const each = (s) => (st.every === 'year' ? s.year : s.cents), short = (c) => usd(c).replace(/\.00$/, '');
    const lines = () => (o.seats ? o.seats.map((s) => [st.n[s.id] + ' ' + s.name + (st.n[s.id] === 1 ? ' seat' : ' seats'), st.n[s.id] * each(s)]) : [[o.plan.name + ', ' + (st.every === 'year' ? 'yearly' : 'monthly'), o.plan.cents[st.every]]]);
    const sum = () => lines().reduce((a, l) => a + l[1], 0);

    p.box.innerHTML = p.top + '<div class="pay-grid"><div class="pay-pick"><div class="pay-ways" role="radiogroup" aria-label="How often you pay">' +
      [['year', 'Yearly', '<em>Save ' + esc(o.save) + '%</em>'], ['month', 'Monthly', '']].map(([v, h, x]) => '<label class="pay-way"><input type="radio" name="payEvery" value="' + v + '"' + (st.every === v ? ' checked' : '') + '><b>' + h + '</b>' + x + '</label>').join('') + '</div>' +
      (o.seats ? '<div class="pay-seats">' + o.seats.map((s) => '<div class="pay-kind" role="group" aria-label="' + esc(s.name) + ' seats"><div class="pay-kh"><b>' + esc(s.name) + ' seats</b><span data-price="' + esc(s.id) + '"></span></div><p id="payUse_' + esc(s.id) + '">' + esc(s.use) + '</p><div class="pay-step"><input inputmode="numeric" maxlength="3" autocomplete="off" aria-label="' + esc(s.name) + ' seats" aria-describedby="payUse_' + esc(s.id) + '" data-n="' + esc(s.id) + '"><button type="button" data-less="' + esc(s.id) + '" aria-label="One ' + esc(s.name) + ' seat fewer">' + LESS + '</button><button type="button" data-more="' + esc(s.id) + '" aria-label="One ' + esc(s.name) + ' seat more">' + MORE + '</button></div></div>').join('') + '</div>' : '') + '</div>' +
      '<aside class="pay-sum" aria-label="What you pay"><div class="pay-card"><h1>' + esc(o.title) + '</h1><ul>' + o.gives.map((g) => '<li>' + g + '</li>').join('') + '</ul><dl class="pay-lines"></dl><div class="pay-due"><span>Due today</span><b role="status"></b></div></div></aside>' +
      '<section class="pay-form" aria-labelledby="payWith"><h2 id="payWith">Pay with</h2><div class="pay-note" hidden></div><div class="pay-wait" role="status">Loading the payment form…</div><div id="payStripe"></div><p class="pay-fine"></p></section></div>';
    const $ = (q) => p.box.querySelector(q), $$ = (q) => p.box.querySelectorAll(q), put = (el, t) => { if (el.textContent !== t) el.textContent = t; };

    function paint() {
      const same = !!sess && !busy && key() === has, T = same && sess.total, ready = T && sess.tax && sess.tax.status === 'ready' && T.taxExclusive;
      if (same) taxed = !!ready;
      const rows = lines().map(([w, c]) => [w, usd(c)]).concat([['Tax', ready ? T.taxExclusive.amount : taxed ? '…' : 'From your address']]), html = rows.map(([a, b]) => '<div><dt>' + esc(a) + '</dt><dd>' + esc(b) + '</dd></div>').join('');
      const L = $('.pay-lines'); if (L.innerHTML !== html) L.innerHTML = html;
      put($('.pay-due b'), T ? T.total.amount : usd(sum()));
      for (const s of o.seats || []) { put($('[data-price="' + s.id + '"]'), short(each(s)) + ' / ' + st.every); const i = $('[data-n="' + s.id + '"]'); if (document.activeElement !== i) i.value = st.n[s.id]; i.disabled = paying; $('[data-less="' + s.id + '"]').disabled = paying || st.n[s.id] <= s.least; $('[data-more="' + s.id + '"]').disabled = paying || all() >= o.most; }
      $$('[name="payEvery"]').forEach((r) => { r.checked = r.value === st.every; r.disabled = paying; });
      const fine = esc((o.first ? o.first + ' ' : '') + 'Renews every ' + st.every + ' until you cancel.') + '<br>Payments by Stripe. By paying, you agree to the <a href="/terms" target="_blank" rel="noopener">Terms</a>.', E = $('.pay-fine'); if (E.dataset.is !== st.every) { E.dataset.is = st.every; E.innerHTML = fine; }
      const hold = !act || busy || key() !== has, f = $('#payStripe'); f.inert = !!hold; f.classList.toggle('is-held', !!(act && hold));
    }
    /** Something is wrong: said over the form, which goes away; `again` loads a new one with what is chosen now. */
    function stop(words, buttons) {
      gen++; clearTimeout(wait); clearTimeout(over); try { if (form && form.destroy) form.destroy(); } catch (e) { /* gone */ }
      form = checkout = act = sess = F = null; has = ''; paying = false; busy = null; taxed = false;
      const n = $('.pay-note'); $('#payStripe').innerHTML = ''; $('.pay-wait').hidden = true; n.hidden = false; n.innerHTML = '<p role="alert">' + esc(words) + '</p><div class="pay-btns">' + buttons.map((b, i) => '<button type="button" class="pay-btn" data-b="' + i + '">' + esc(b[0]) + '</button>').join('') + '</div>';
      buttons.forEach((b, i) => { n.querySelector('[data-b="' + i + '"]').onclick = b[1]; }); paint();
    }
    const AGAIN = ['Load the form again', () => load()], old = (late) => stop(late ? 'This page was open for a long time, so its payment form can’t be used any more. Nothing was charged on it.' : 'Another payment page was opened, so this form can’t be used any more. Pay there, or load the form again here.', [AGAIN]);
    const refused = (r) => { if (r.data && o.refused && o.refused(r.data)) return; stop(why(r), [[r.data && r.data.why === 'old' ? AGAIN[0] : 'Try again', () => load()]]); };
    const THERE = ['Pay on Stripe’s page', async () => { const r = await o.start(what(), false); if (!p.on()) return; if (r.status === 200 && r.data && STRIPE.test(r.data.url || '')) location.assign(r.data.url); else refused(r); }];

    const css = (v) => getComputedStyle(p.box).getPropertyValue(v).trim();
    const look = () => ({
      theme: document.documentElement.dataset.theme === 'dark' ? 'night' : 'stripe', inputs: 'condensed', labels: 'above',
      variables: { fontFamily: '"DM Sans", system-ui, sans-serif', fontSizeBase: '16px', borderRadius: '8px', colorPrimary: css('--pay-tx'), colorBackground: css('--pay-bg'), colorText: css('--pay-tx'), colorTextSecondary: css('--pay-dm'), colorTextPlaceholder: css('--pay-ph'), colorDanger: css('--pay-bad'), inputColorBorder: css('--pay-in'), inputBoxShadow: 'none', labelFontSize: '13.5px', labelFontWeight: '600', labelColorText: css('--pay-tx'), buttonColorBackground: css('--pay-dk'), buttonColorText: css('--pay-dkt'), buttonFontWeight: '600', buttonFontSize: '16px', buttonBorderRadius: '8px', buttonExpressCheckoutBorderRadius: '10px' },
    });
    async function load() {
      const g = ++gen, mine = () => g === gen && p.on(); clearTimeout(over);
      $('.pay-note').hidden = true; $('.pay-wait').hidden = false; paint();
      const asked = key(), r = await o.start(JSON.parse(asked), true);
      if (!mine()) return;
      if (r.status !== 200) return refused(r);
      if (r.data.url) return STRIPE.test(r.data.url) ? location.assign(r.data.url) : refused({ status: 500 });
      if (!r.data.form) return refused({ status: 500 });
      // (`lasts`: how long it can be paid on, counted from here: this computer's clock may be wrong.)
      F = r.data.form; F.ends = F.lasts > 0 ? Date.now() + F.lasts : F.until; has = asked;
      try {
        const Stripe = await stripeJs(); if (!mine()) return;
        checkout = Stripe(F.key).initCheckoutFormSdk({ clientSecret: F.secret, appearance: look(), fonts: [{ family: 'DM Sans', src: 'url(' + location.origin + '/landing/dm-sans.woff2)', weight: '100 1000' }] });
        form = checkout.createForm({ layout: 'expanded', expressCheckout: { buttonHeight: 48, buttonTheme: document.documentElement.dataset.theme === 'dark' ? { applePay: 'white', googlePay: 'white' } : { applePay: 'black', googlePay: 'black' } } });
        form.on('confirm', pay); form.on('loaderror', () => { if (mine()) stop('The payment form could not be loaded. Nothing was charged.', [['Try again', () => load()], THERE]); });
        form.on('ready', () => { if (mine()) $('.pay-wait').hidden = true; });
        form.mount('#payStripe');
        const a = await checkout.loadActions(); if (!mine()) return;
        if (a.type !== 'success') throw new Error('no actions');
        act = a.actions; sess = act.getSession();
        checkout.on('change', (s) => { if (mine()) { sess = s; ended() || paint(); } });
      } catch (e) { if (mine()) stop('The payment form could not be loaded. Nothing was charged.', [['Try again', () => load()], THERE]); return; }
      $('.pay-wait').hidden = true;
      over = setTimeout(() => { if (mine() && !paying) old(true); }, Math.max(0, F.ends - Date.now() - 20000));
      if (!ended()) { paint(); if (key() !== has) sync(); }
    }
    /** Paid (the page after paying), or closed by another one or by time. */
    const ended = () => { const t = sess && sess.status && sess.status.type; if (t === 'complete') { location.assign(o.done); return true; } if (t === 'expired') { old(F && Date.now() > F.ends - 30000); return true; } return false; };

    // ── WHAT IS CHOSEN CHANGES ── A few presses are one change; one at a time; the last one wins.
    function touch() { clearTimeout(wait); paint(); if (act && !busy && key() !== has) wait = setTimeout(sync, 400); }
    function sync() {
      clearTimeout(wait); if (busy || !act) return busy || Promise.resolve();
      const g = gen, mine = () => g === gen && p.on();
      const run = async () => {
        while (mine() && key() !== has) {
          const k = key(); let r = null;
          try {
            const by = typeof act.runServerUpdate === 'function' ? act : checkout, u = await by.runServerUpdate(async () => { r = await o.change(JSON.parse(k), F.id); if (r.status !== 200) throw new Error('refused'); });
            if (!mine()) return; if (u && u.type === 'error') throw new Error('not updated');
          } catch (e) { if (mine()) { if (r && r.status !== 200) refused(r); else stop('The price could not be changed. Nothing was charged.', [['Try again', () => load()]]); } return; }
          has = k; sess = act.getSession();
        }
      };
      busy = run().finally(() => { if (mine()) { busy = null; if (!ended()) paint(); } }); paint(); return busy;
    }
    async function pay(e) {
      if (paying || !act) return; const g = gen, mine = () => g === gen && p.on(); paying = true; paint();
      try {
        if (busy || key() !== has) await sync();
        if (!mine()) return;
        // (What Stripe would take must be what is shown here.)
        if (key() !== has || sess.total.subtotal.minorUnitsAmount !== sum()) return stop('The price changed. Nothing was charged. Look at it again, then pay.', [AGAIN]);
        await act.confirm({ formConfirmEvent: e }); // (a refused card is said by the form itself; paid, Stripe goes on to the next page)
      } catch (x) { if (mine()) { const n = $('.pay-note'); n.hidden = false; n.innerHTML = '<p role="alert">That didn’t work, or its answer didn’t arrive. Try again: nothing is paid twice.</p>'; } }
      finally { if (mine()) { paying = false; if (act) { sess = act.getSession(); if (!ended()) paint(); } } }
    }

    p.box.addEventListener('change', (e) => { if (e.target.name === 'payEvery') { st.every = e.target.value; touch(); } else if (e.target.dataset.n) e.target.value = st.n[e.target.dataset.n]; });
    p.box.addEventListener('focusout', (e) => { if (e.target.dataset.n) e.target.value = st.n[e.target.dataset.n]; });
    p.box.addEventListener('input', (e) => { const k = e.target.dataset.n; if (!k) return; const v = e.target.value.replace(/\D/g, ''), s = o.seats.find((x) => x.id === k), rest = all() - st.n[k]; if (e.target.value !== v) e.target.value = v; if (!v || Number(v) < s.least) return; const n = Math.min(Number(v), o.most - rest); if (n !== Number(v)) e.target.value = n; st.n[k] = n; touch(); });
    p.box.addEventListener('click', (e) => { const b = e.target.closest('[data-less], [data-more]'); if (!b || b.disabled) return; const k = b.dataset.less || b.dataset.more; st.n[k] += b.dataset.less ? -1 : 1; touch(); });
    // (Light to dark, or back, while it is open: the form in Stripe's frame follows if it can.)
    const eye = new MutationObserver(() => { try { if (checkout && checkout.changeAppearance) checkout.changeAppearance(look()); } catch (x) { /* stays */ } }); eye.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    p.gone.push(() => { gen++; clearTimeout(wait); clearTimeout(over); eye.disconnect(); });
    load();
  }
  window.gfPay = { fits: (path) => AT === path, go: (url) => location.assign(url), page, fill };
})();
