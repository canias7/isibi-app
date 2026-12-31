// SETTINGS > BILLING (2026-12-29): one grey box of rows that open and close in place, one at a time: Plan, Payment method, Extra usage, Invoices,
// Cancel plan. Drawn into plans.js's page (gfPlan.show('billing')), which owns what is known, the buttons and what they do; the card and the
// invoices are asked for here, when the page opens (src/plan-billing.mjs). Never in the phone apps: no price and nothing to buy there.
//
//   gfBilling.html(K)        the page, from what plans.js hands over (`K`)
//   gfBilling.load(fresh)    the card and the invoices asked for again; `fresh`: just back from the payment service's page
//   gfBilling.take(data)     they came with another answer
(function () {
  'use strict';
  const FEW = 4;
  let K = null, d = null, asked = 0, loading = false, shown = FEW;
  const icon = (n, s, w) => window.gfAccount.icon(n, s, w), esc = (s) => K.esc(s);
  const NAMES = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', diners: 'Diners Club', jcb: 'JCB', unionpay: 'UnionPay', eftpos_au: 'Eftpos', cartes_bancaires: 'Cartes Bancaires', link: 'Link', card: 'Card', unknown: 'Card', cashapp: 'Cash App', 'amazon pay': 'Amazon Pay', klarna: 'Klarna', paypal: 'PayPal', affirm: 'Affirm', 'afterpay clearpay': 'Afterpay', 'revolut pay': 'Revolut Pay', 'us bank account': 'Bank account', 'sepa debit': 'Bank account', 'bacs debit': 'Bank account', 'acss debit': 'Bank account' };
  const brand = (c) => NAMES[c.brand] || c.brand.charAt(0).toUpperCase() + c.brand.slice(1), short = (c) => (c.last4 ? '<span class="bl-br">' + esc(brand(c)) + ' </span><span class="bl-no">•••• ' + c.last4 + '</span>' : esc(brand(c))), said = (c) => esc(brand(c)) + (c.last4 ? ' <span aria-hidden="true">••••</span><span class="gf-sr">ending in</span> ' + c.last4 : '');
  const MARKS = { visa: '<i class="is-visa">VISA</i>', mastercard: '<svg width="24" height="15" viewBox="0 0 24 15"><circle cx="8.5" cy="7.5" r="7" fill="#e0301e"/><circle cx="15.5" cy="7.5" r="7" fill="#f3a01c" fill-opacity=".88"/></svg>', amex: '<i class="is-amex">AMEX</i>' };
  /** How the payment of a declined renewal went with another way to pay. (`other`: not a card.) */
  const HOW = (owed, other) => ({ paid: 'Paid. The payment that was declined went through with ' + (other ? 'it.' : 'this card.'), no: other ? 'This payment method was declined too. Try another one.' : 'This card was declined too. Try another card.', ask: 'Your bank wants to check that it’s you before it pays.' })[owed] || '';
  const mark = (c) => '<span class="bl-mark" aria-hidden="true">' + (MARKS[c.brand] || icon('card', 18)) + '</span>';
  const money = (c) => (c < 0 ? '−' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const date = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

  async function load(fresh) {
    const n = ++asked; loading = true; if (d && (d.card === false || d.invoices === false)) K.draw(); const r = await K.call('/billing' + (fresh ? '?fresh=1' : '')); if (n !== asked) return; loading = false;
    if (r.status === 200 && r.data && r.data.ok) d = r.data; else if (!d) d = { card: false, backup: null, canBackup: false, invoices: false };
    K.draw();
  }
  const take = (x) => { asked++; loading = false; d = x; };

  // ── THE ROWS' INSIDES ──
  const line = (title, sub, end, pic) => '<div class="bl-r">' + (pic || '') + '<div><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>' + (end || '') + '</div>';
  const lost = (what) => '<p class="bl-say">' + what + ' couldn’t be loaded just now.</p><div class="pl-row">' + K.btn('billing-again', 'Try again') + '</div>', wait = '<p class="bl-say">Loading…</p>';
  function planIn(v, st) {
    const w = K.words(), end = K.main();
    return line(w.title, w.warn ? '<span class="pl-warn">' + esc(w.words) + '</span>' : esc(w.words), end) + K.err('plan') + (w.more ? '<div class="pl-row">' + w.more + '</div>' : '');
  }
  function cardIn(v) {
    if (!d || (d.card === false && loading)) return wait; if (d.card === false) return lost('Your card'); const c = d.card, late = v.state === 'past_due' || v.state === 'unpaid', due = v.state === 'past_due';
    // (A card works to the end of its last month.)
    const over = (x) => !!x.year && Date.now() >= new Date(x.year, x.month, 1).getTime(), ends = (x) => (x.year ? (over(x) ? 'Expired ' : 'Expires ') + String(x.month).padStart(2, '0') + '/' + x.year : ''), b = d.backup, way = c && c.other ? 'payment method' : 'card';
    let h = c ? line(said(c), ends(c), K.btn('card', 'Update', { say: 'Update your ' + way, main: late || over(c) }), mark(c)) : line('No card', 'It’s added when you pay for something.', K.btn('card', 'Add', { say: 'Add a card' }));
    if (d.canBackup) {
      const use = 'Used only if your main ' + way + ' is declined.' + (due && !d.tried ? ' It’s tried once now for the payment that was declined.' : '');
      h += b ? line('Backup card', said(b) + (ends(b) ? '. ' + ends(b) : '') + '<br>' + use, K.btn('unbackup', 'Remove', { say: 'Remove the backup card' })) : line('Backup card', use, K.btn('backup', 'Add', { say: 'Add a backup card' }));
      if (d.tried) h += '<p class="bl-say bl-note">' + (d.tried.paid ? 'Your main ' + way + ' was declined on ' + esc(K.day(d.tried.at)) + ', so your backup card was used.' : 'Your backup card was tried on ' + esc(K.day(d.tried.at)) + ' and declined too.') + '</p>';
    }
    // (Just back with another card, and the declined renewal was asked for with it at once: how that went.)
    const how = HOW(d.owed, c && c.other);
    if (how) h += '<p class="' + (d.owed === 'paid' ? 'bl-say bl-note" role="status">' : 'pl-err" role="alert">') + how + (d.owed === 'ask' && d.url ? ' <a href="' + esc(d.url) + '" target="_blank" rel="noopener" data-pay>Check and pay</a>' : '') + '</p>';
    return h + K.err('card');
  }
  function extraIn(v, st) {
    const m = v.more, can = v.state === 'active' || v.state === 'ending', spent = m.spent - (m.open || 0), full = spent + v.pack.cents > m.cap, off = st.busy === 'more' ? ' aria-disabled="true"' : st.busy ? ' disabled' : '';
    const caps = [...new Set([v.pack.cents, 2000, 5000, 10000, v.pack.max, m.cap])].filter((c) => c <= v.pack.max).sort((a, b) => a - b);
    const buy = m.on && can ? K.btn('pack', 'Buy for ' + v.pack.price, { off: full, main: 1 }) : '';
    return line(v.packs.count ? v.packs.left + '% of your extra usage left' : 'No extra usage left', 'Used after your plan’s own amount. It doesn’t run out with the month.', buy) +
      '<label class="bl-r"><div><b>Buy more</b><small>When your plan’s amount is used up, you can buy more. Nothing is ever bought by itself.</small></div><input type="checkbox" class="cd-switch" role="switch" data-plsw="on"' + (m.on ? ' checked' : '') + off + '></label>' +
      (m.on ? '<label class="bl-r"><div><b>Most to spend a month</b><small>' + K.usd(spent) + ' of ' + K.usd(m.cap) + ' spent this month, before tax.</small></div><select class="pl-pick" data-plsw="cap"' + off + '>' + caps.map((c) => '<option value="' + c + '"' + (c === m.cap ? ' selected' : '') + '>' + K.usd(c) + '</option>').join('') + '</select></label>' : '') +
      (m.on && can ? '<p class="bl-say bl-note">' + (full ? 'You’ve reached the limit you set for this month.' : v.pack.price + ' plus tax adds ' + v.pack.share + '% of a month’s amount. Paid once; it doesn’t renew.') + '</p>' : '') + (v.state === 'past_due' ? '<p class="bl-say bl-note">You can buy more once your last payment is in.</p>' : '') + K.err('extra');
  }
  function billsIn() {
    if (!d || (!d.invoices && loading)) return wait; const l = d.invoices; if (!l) return lost('Your invoices');
    const one = (x) => '<li class="bl-i"><span class="bl-d">' + esc(date(x.at)) + '</span><span class="bl-w">' + esc(x.what) + (x.status ? ' <em>' + esc(x.status) + '</em>' : '') + '</span><span class="bl-m">' + money(x.cents) + '</span>' + (x.url ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener"' + (x.file === 'Pay' ? ' data-pay' : '') + ' aria-label="' + esc(x.file + ', ' + x.what + ', ' + date(x.at)) + '">' + esc(x.file) + '</a>' : '<span class="bl-a"></span>') + '</li>';
    return (l.length ? '<ul class="bl-l">' + l.slice(0, shown).map(one).join('') + '</ul>' : '<p class="bl-say">No invoices yet.</p>') + '<div class="pl-row">' + (l.length > shown ? K.btn('bills-more', 'Show more') : '') + (l.length && l.length <= shown && d.moreInvoices ? K.btn('portal', 'Older invoices') : '') + K.btn('portal', 'Billing details', { say: 'Billing details: address, tax number and every invoice' }) + '</div>' + K.err('bills');
  }

  function html(k) {
    K = k; const v = K.v(), st = K.st, w = K.words(), I = d && d.invoices;
    const rows = [['plan', 'star', 'Plan', w.value, planIn],
      v.bills ? ['card', 'card', 'Payment method', d && d.card ? short(d.card) : d && d.card === null ? 'None' : '', cardIn] : null,
      K.packable() ? ['extra', 'plus', 'Extra usage', v.packs.count ? v.packs.left + '% left' : v.more.on ? 'None left' : 'Off', extraIn] : null,
      v.bills ? ['bills', 'doc', 'Invoices', I && I.length ? 'Last: ' + money(I[0].cents) : I ? 'None yet' : '', billsIn] : null,
      K.stops() ? ['cancel', 'x', 'Cancel plan', '', () => K.sure() + K.err('cancel')] : null].filter(Boolean);
    const at = rows.some((r) => r[0] === st.row) ? st.row : '';
    return (w.alarm ? '<section class="pl-box bl-alarm" role="status"><p class="pl-warn">' + esc(w.alarm) + '</p>' + (w.fix && at !== 'card' ? w.fix : '') + '</section>' : '') +
      '<section class="bl-box">' + rows.map(([key, i, name, value, inside]) => { const on = at === key; return '<div class="bl-row"><h2><button type="button" class="bl-h" id="bl_' + key + '" data-pl="row:' + key + '" aria-expanded="' + on + '"' + (on ? ' aria-controls="blp_' + key + '"' : '') + '><span class="bl-ic">' + icon(i, 20) + '</span><span class="bl-n">' + name + '</span><span class="bl-v">' + value + '</span><span class="bl-c">' + icon(on ? 'up' : 'down', 16, 2) + '</span></button></h2>' + (on ? '<div class="bl-in" id="blp_' + key + '" role="region" aria-labelledby="bl_' + key + '">' + inside(v, st) + '</div>' : '') + '</div>'; }).join('') + '</section>';
  }

  window.gfBilling = { html, way: brand, how: HOW, asks: () => (d && d.owed === 'ask' && d.url) || '', load: (fresh, k) => { if (k) K = k; return load(fresh); }, take, more: () => { shown += 10; K.draw(); }, start: () => { shown = FEW; }, wants: () => !loading };
})();
