// MATE'S SHOPPING ON THE PAGE (2026-12-25): the results it shows (picture, name, price, Choose, side by side), a purchase's receipt, a
// payment account's approval, the list of purchases, the payment accounts and the spending limits. Everything floats: no cards. Drawn
// for Mate's chat by coder.js, for its settings by coder.js (Vault) and gloopys.js (Permissions). Prices and records come from the
// server; the page adds nothing to them.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const web = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? String(u) : ''), pic = (u) => (/^\/api\/coder\/gloopy-pic\/[\w-]+\/[\w-]+$/.test(String(u || '')) ? String(u) : '');
  const BAG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8"/></svg>';
  const TICK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const day = (t) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const read = (t) => (new Date(t).toDateString() === new Date().toDateString() ? 'at ' + clock(t) : 'on ' + day(t) + ', ' + clock(t));
  const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
  const gone = new Set(), side = new Set(), chosen = new Map(); // (Pictures that didn't load, lists shown side by side, and what was just chosen.)
  const picture = (x, big) => '<span class="msp-pic' + (big ? ' is-big' : '') + '">' + (pic(x.pic) && !gone.has(x.pic) ? '<img src="' + esc(x.pic) + '" alt="" loading="lazy" data-ms-pic>' : BAG) + '</span>';
  const stars = (x) => (Number(x.rating) > 0 ? '<span class="msp-rate" aria-label="Rated ' + esc(x.rating) + ' out of ' + esc(x.of || 5) + '">★ ' + esc(x.rating) + (x.of && x.of !== 5 ? '/' + esc(x.of) : '') + (x.reviews ? ' (' + esc(Number(x.reviews).toLocaleString('en-US')) + ')' : '') + '</span>' : '');
  const price = (x) => (x.priceText ? '<b class="msp-price">' + esc(x.priceText) + (x.per ? '<small> / ' + esc(x.per) + '</small>' : '') + '</b>' : '<b class="msp-price is-none">No price shown</b>');
  const name = (x) => (web(x.url) ? '<a class="msp-name" href="' + esc(web(x.url)) + '" target="_blank" rel="noopener noreferrer nofollow">' + esc(x.name) + '</a>' : '<span class="msp-name">' + esc(x.name) + '</span>');
  const pick = (e, x, said) => (x.gone ? '<span class="msp-out">Sold out</span>' : said === x.id ? '<span class="msp-chosen">' + TICK + 'Chosen</span>' : '<button type="button" class="gls-pill msp-pick" data-ms-pick="' + esc(e.id) + '" data-ms-id="' + esc(x.id) + '" aria-label="Choose ' + esc(x.name) + '">Choose</button>');
  /** Which one the person chose from a list: the last message that names one of its ids. */
  function said(S, i, e) { if (chosen.has(e.id)) return chosen.get(e.id); for (const x of S.events.slice(i + 1).reverse()) { const m = x.type === 'user' && /\(option (o[a-z0-9]{8})\)/.exec(String(x.text || '')); if (m && (e.items || []).some((y) => y.id === m[1])) return m[1]; } return ''; }
  function options(e, i, S) {
    const l = (Array.isArray(e.items) ? e.items : []).slice(0, 12), got = said(S, i, e), by = side.has(e.id); if (!l.length) return '';
    const head = '<div class="msp-head">' + (e.title ? '<b>' + esc(e.title) + '</b>' : '<b>Results</b>') + (l.length > 1 ? '<button type="button" class="msp-lnk" data-ms-side="' + esc(e.id) + '" aria-pressed="' + by + '">' + (by ? 'Show as a list' : 'Compare') + '</button>' : '') + '</div>';
    const foot = l.some((x) => x.priceText) ? e.told === 'all' ? '<p class="msp-foot">Prices as you gave them.</p>' : '<p class="msp-foot">' + (e.told ? 'Some prices as you gave them, the others read ' : 'Prices read ') + esc(read(e.at)) + '. The shop may have changed them since.</p>' : '';
    if (by) {
      const facts = [...new Set(l.flatMap((x) => (x.facts || []).map((f) => f.label)))].slice(0, 12), row = (t, f) => (l.some((x) => f(x)) ? '<tr><th scope="row">' + esc(t) + '</th>' + l.map((x) => '<td>' + (f(x) || '<span class="msp-dim">Not shown</span>') + '</td>').join('') + '</tr>' : '');
      return '<div class="msp msp-side" data-ms-list="' + esc(e.id) + '">' + head + '<div class="msp-scroll" tabindex="0" role="region" aria-label="Results side by side"><table><thead><tr><td></td>' + l.map((x) => '<th scope="col">' + picture(x, true) + name(x) + '</th>').join('') + '</tr></thead><tbody>' +
        row('Price', price) + row('Price note', (x) => esc(x.note)) + row('Rating', stars) + facts.map((k) => row(k, (x) => esc(((x.facts || []).find((f) => f.label === k) || {}).value))).join('') + row('Cancellation', (x) => esc(x.cancel)) + row('From', (x) => esc(x.from || x.site)) + '<tr><td></td>' + l.map((x) => '<td>' + pick(e, x, got) + '</td>').join('') + '</tr></tbody></table></div>' + foot + '</div>';
    }
    return '<div class="msp" data-ms-list="' + esc(e.id) + '">' + head + '<ul>' + l.map((x) => { const facts = (x.facts || []).slice(0, 3).map((f) => esc(f.label) + ' ' + esc(f.value)).join(' · ');
      return '<li' + (x.gone ? ' class="is-gone"' : '') + '>' + picture(x) + '<div class="msp-t">' + name(x) + '<p>' + [esc(x.from || x.site), stars(x)].filter(Boolean).join(' · ') + '</p>' + (facts ? '<p>' + facts + '</p>' : '') + (x.note || x.cancel ? '<p>' + [x.note, x.cancel].filter(Boolean).map(esc).join(' · ') + '</p>' : '') + '</div><div class="msp-end">' + price(x) + pick(e, x, got) + '</div></li>'; }).join('') + '</ul>' + foot + '</div>';
  }
  const receipt = (e) => { const book = e.kind === 'book', sent = e.kind === 'send'; return '<div class="msp msp-paid' + (e.ok ? '' : ' is-no') + '" role="status"><span class="msp-ic">' + (e.ok ? TICK : BAG) + '</span><div class="msp-t"><b>' + (e.ok ? (book ? 'Booked: ' : sent ? 'Sent: ' : 'Bought: ') : book ? 'Not booked: ' : sent ? 'Not sent: ' : 'Not bought: ') + esc(e.what) + (e.total ? ' … ' + esc(e.total) : '') + '</b><p>' + [e.site, e.ok && e.payWith, e.delivery, e.ok && e.cancel && !/^not shown$/i.test(e.cancel) && e.cancel, e.note].filter(Boolean).map(esc).join(' · ') + '</p></div></div>'; };
  function wallet(e, i, S) {
    const live = !S.running && !S.events.slice(i + 1).some((x) => x.type === 'user' || (x.type === 'wallet' && x.purchase === e.purchase));
    // (The order card, as every other question about buying. 2026-12-31.)
    return order({ items: [{ name: e.reason }], total: e.total, payWith: e.name }, { site: e.site, total: true, why: e.name + ' asks you on its own page, then gives a card for this order only. Nothing is paid before that.',
      btns: live && web(e.url) ? '<a class="gls-pill is-main" href="' + esc(web(e.url)) + '" target="_blank" rel="noopener noreferrer">Open ' + esc(e.name) + '</a><button type="button" data-ms-say="' + esc('I approved it in ' + e.name + '.') + '">I approved it</button><button type="button" class="msp-lnk" data-ms-say="' + esc('I won’t approve it. Don’t buy it.') + '">Don’t buy it</button>' : '' });
  }
  // ── THE ORDER CARD (2026-12-27): what is being bought as the shop shows it, waiting for the person's Pay. The photo and the shop's address
  // open that very thing in their own browser. The address shown is always the page the order is on (`site`), never words of Mate's.
  const OUT = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';
  const num = (t) => { const s = (/\d[\d.,'’\s]*/.exec(String(t || '')) || [''])[0].replace(/[\s'’]|[.,]+$/g, ''), m = /^(.*)[.,](\d{1,2})$/.exec(s); return !s ? NaN : Number(m ? m[1].replace(/\D/g, '') + '.' + m[2] : s.replace(/\D/g, '')); };
  const known = (t) => (/^(?:not shown|nothing to ship)\.?$/i.test(String(t || '').trim()) ? '' : t);
  const away = (u, cls, more, inner) => (u ? '<a class="' + cls + '" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer"' + more + '>' + inner + '</a>' : '');
  /**
   * `o`: the order. `site`: the page it is on. `why`: what the check said; `rule`: whose setting asks. `said`: what became of it, or when it
   * expires, and `btns`: its buttons (both already HTML; no buttons once it is answered). `total`: said on a row, when no button says it.
   */
  // (A row's own word isn't said twice: "Arrives" beside "Arrives in 2 to 4 days" reads "In 2 to 4 days".)
  const SAME = { Arrives: 'arrives|arriving|arrival|delivers|delivered|delivery|est(?:imated|\\.)? (?:arrival|delivery)', 'Ship to': 'ships? to|shipping to|deliver(?:s|y)? to|shipping address|delivery address', When: 'when|date(?: and time)?', 'Pay with': 'pay(?:ing)? with|paid with', Name: 'name|under', Price: 'price', Total: 'total', Cancellation: 'cancell?ation(?: policy| rule)?', 'Cancel free until': 'until|till', Was: 'was', Now: 'now' };
  const bare = (t, v) => { const s = String(v || '').trim(), m = SAME[t] && new RegExp('^(?:' + SAME[t] + ')(?:\\s*[:–—-]\\s*|\\s+(?=(?:in|on|by|within|between|from|today|tomorrow|before|around|about|approx|\\d+\\w*|(?:mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\\w*)\\b)' + (/^(?:Ship to|Pay with)$/.test(t) ? '|\\s+' : '') + ')(?=\\S)', 'i').exec(s), r = m ? s.slice(m[0].length) : s; return m ? r.charAt(0).toUpperCase() + r.slice(1) : s; };
  function order(o, { site = '', why = '', rule = '', said = '', btns = '', total = false }) {
    const l = (Array.isArray(o.items) ? o.items : []).filter((x) => x && x.name).slice(0, 20), one = l.length === 1 ? l[0] : null, many = l.length > 1;
    const host = String(site).replace(/^www\./i, ''), home = /^[a-z\d](?:[a-z\d.-]*[a-z\d])?(?::\d+)?$/i.test(site) && site.includes('.') ? 'https://' + site + '/' : '', at = (one && web(one.link)) || home;
    const n = (x) => (Number(x.quantity) > 1 ? Number(x.quantity) : 1), full = (x) => esc(x.name) + (n(x) > 1 && !(book && new RegExp('(?:^|\\D)' + n(x) + '(?:\\D|$)').test(x.name)) ? ' × ' + n(x) : ''), shows = (x) => pic(x.pic) && !gone.has(x.pic), img = (x) => '<img src="' + esc(x.pic) + '" alt="" data-ms-order-pic>';
    const row = (t, v, cls) => (v ? '<p class="mso-row' + (cls || '') + '"><span>' + t + '</span><b>' + esc(bare(t, v)) + '</b></p>' : '');
    // (One thing: its total is on the button. Said on a row too when delivery or tax is in it, and once the button is gone.)
    const p = one ? num(one.price) : NaN, sum = num(o.total), more = one && one.price && sum !== p && Math.abs(sum - p * n(one)) > 0.004;
    const photo = one && shows(one) ? (at ? away(at, 'mso-pic', ' aria-label="' + esc(one.name) + ', on ' + esc(host) + '"', img(one)) : '<span class="mso-pic">' + img(one) + '</span>') : '';
    const book = o.kind === 'book', until = book && /^(?:free (?:cancell?ation|cancell?ing|to cancel)|cancel(?:lation)?(?: is)?(?: for)? free)(?: until| till| up to| before)+ (.+?)\.?$/i.exec(String(o.cancel || '').trim());
    const thumbs = many && l.some(shows);
    return '<div class="cd-secret cd-order mso" role="group" aria-label="Your order' + (host ? ' from ' + esc(host) : '') + '">' + photo + '<div class="mso-in">' +
      '<b class="cd-secret-t">' + (one ? full(one) : esc(o.reason || 'Your order')) + '</b>' + (at ? away(at, 'mso-at', '', '<span>' + esc(host) + '</span>' + OUT) : host ? '<span class="mso-at">' + esc(host) + '</span>' : '') +
      (many ? '<ul class="mso-items">' + l.map((x) => '<li>' + (thumbs ? '<span class="mso-th">' + (shows(x) ? img(x) : BAG) + '</span>' : '') + '<span class="mso-n">' + (away(web(x.link), 'mso-l', '', full(x)) || full(x)) + '</span>' + (x.price ? '<b>' + esc(x.price) + '</b>' : '') + '</li>').join('') + '</ul>' : '') +
      row(book ? 'When' : 'Arrives', known(o.delivery)) + row('Name', o.under) + row('Ship to', known(o.shipTo)) + row('Pay with', o.payWith) + (until ? row('Cancel free until', until[1]) : row('Cancellation', known(o.cancel))) + row('Was', o.was) + row('Now', o.now) +
      (more ? row('Price', one.price) : '') + (o.coupon && o.coupon.code ? row('Coupon ' + esc(o.coupon.code), o.coupon.off ? '−' + o.coupon.off : 'Used', ' is-coupon') : '') + (many || more || o.now || total ? row('Total', o.total, ' is-total') : book ? row('Price', isFree(o) ? 'Free' : o.total) : !btns ? row('Total', o.total, ' is-total') : '') +
      (why ? '<p class="mso-why">' + esc(why) + '</p>' : '') + (rule ? '<p class="mso-why">' + esc(rule) + '</p>' : '') + said + (btns ? '<div class="cd-secret-btns">' + btns + '</div>' : '') + '</div></div>';
  }
  /** What its Pay button says: at a new price, going on is all that is asked. */
  const isFree = (o) => !o.total || num(o.total) === 0;
  const payWords = (o) => esc(o.now && !o.again ? 'Go on at ' + o.now : o.kind === 'book' ? (isFree(o) ? 'Book it' : 'Book for ' + o.total) : 'Pay ' + (o.total || ''));
  /** Whether a purchase's receipt is of this order: the card says how it was paid, too. */
  const isFor = (paid, o, site) => paid.type === 'paid' && (!paid.purchase || ((!o.now || o.again) && paid.site === String(site).replace(/^www\./i, '') && paid.what === o.reason));
  /** One of its events in the chat, or null when it isn't one. */
  function html(e, i, S) { return e.type === 'options' ? options(e, i, S) : e.type === 'wallet' ? wallet(e, i, S) : e.type === 'paid' && e.what ? receipt(e) : null; }
  /** What the person wrote, without the choice's own number. */
  const words = (t) => String(t || '').replace(/ \(option o[a-z0-9]{8}\)$/, '');
  function wire(root, { S, send, draw }) {
    root.querySelectorAll('[data-ms-pic]').forEach((n) => { n.onerror = () => { gone.add(n.getAttribute('src')); const b = n.parentNode; if (b) b.innerHTML = BAG; }; });
    // (An order's photo that didn't come is taken away: the card starts at the name; in a list, a plain sign.)
    root.querySelectorAll('[data-ms-order-pic]').forEach((n) => { n.onerror = () => { gone.add(n.getAttribute('src')); const b = n.parentNode; if (b && b.classList.contains('mso-pic')) b.remove(); else if (b) b.innerHTML = BAG; }; });
    root.querySelectorAll('[data-ms-side]').forEach((b) => { b.onclick = () => { const id = b.dataset.msSide; if (!side.delete(id)) side.add(id); draw(); const n = [...root.querySelectorAll('[data-ms-side]')].find((x) => x.dataset.msSide === id); if (n) n.focus(); }; });
    root.querySelectorAll('[data-ms-pick]').forEach((b) => { b.onclick = () => {
      const e = S.events.find((x) => x.type === 'options' && x.id === b.dataset.msPick), x = e && e.items.find((y) => y.id === b.dataset.msId); if (!x || chosen.get(e.id) === x.id) return;
      chosen.set(e.id, x.id); setTimeout(() => chosen.delete(e.id), 4000); // (Two quick taps are one choice; after that the chat itself says which.)
      send('I choose “' + x.name + '”' + (x.priceText ? ', ' + x.priceText : '') + (x.site ? ' at ' + x.site : '') + ' (option ' + x.id + ')');
    }; });
    root.querySelectorAll('[data-ms-say]').forEach((b) => { b.onclick = () => { root.querySelectorAll('[data-ms-say]').forEach((x) => { x.disabled = true; }); send(b.dataset.msSay); }; });
  }

  // ── THE VAULT: what was bought and booked; the payment accounts. `X`: { call, base, note }. ──
  const say = (r, t) => (r && r.data && r.data.error) || t, head = { 'x-zone': zone() };
  const STATE = { paid: '', placing: 'Being placed', unsure: 'Not sure it went through', failed: 'Didn’t go through' };
  let kept = null, open = ''; // (The list as it was last read, so a redraw of the settings doesn't empty it.)
  async function purchases(el, X) {
    const q = String(X.q || '').trim().toLowerCase();
    const paint = (err) => {
      if (!el.isConnected) return;
      const all = kept ? kept.purchases : [], l = all.filter((p) => !q || [p.what, p.site, p.total, p.note, ...p.items.map((x) => x.name)].some((t) => String(t || '').toLowerCase().includes(q)));
      el.innerHTML = (err ? '<p class="msp-err" role="alert">' + esc(err) + ' <button type="button" class="msp-lnk" data-ms-again>Try again</button></p>' : '') + (!kept ? (err ? '' : '<p class="msp-sub" role="status">Loading…</p>') :
        (all.length ? '<p class="msp-sub">This month: <b>' + esc(kept.month.total) + '</b>' + (kept.month.all ? '' : ', and some in other currencies that can’t be added up now') + (kept.month.left ? ' · ' + esc(kept.month.left) + ' left of your limit' : '') + '</p>' : '') +
        (!all.length ? '<p class="cd-gset-none cd-vault-empty">Nothing yet. What Mate buys or books for you is listed here.</p>' : !l.length ? '<p class="cd-gset-none cd-vault-empty">No purchase matches “' + esc(X.q.trim()) + '”.</p>' :
          '<ul class="msp-buys">' + l.map((p) => '<li><details data-ms-buy="' + esc(p.id) + '"' + (open === p.id ? ' open' : '') + '><summary><span class="msp-t"><b>' + esc(p.what) + '</b><small>' + esc(day(p.at)) + ' · ' + esc(p.site) + (STATE[p.status] ? ' · <em class="is-' + esc(p.status) + '">' + STATE[p.status] + '</em>' : '') + '</small></span><b class="msp-price">' + esc(p.total || (p.noPrice ? 'Price not known' : p.kind === 'book' ? 'Free' : '')) + '</b></summary><dl>' +
            (p.items.length ? '<dt>Items</dt><dd>' + p.items.map((x) => (x.quantity > 1 ? x.quantity + ' × ' : '') + esc(x.name) + (x.price ? ', ' + esc(x.price) : '')).join('<br>') + '</dd>' : '') + [['When', day(p.at) + ', ' + clock(p.at)], [p.kind === 'book' ? 'For' : 'Delivery', p.delivery], ['Coupon', p.coupon && p.coupon.code + (p.coupon.off ? ', −' + p.coupon.off : '')], ['Cancellation', p.cancel], ['Paid with', p.status === 'paid' && p.payWith], ['Note', p.note]].filter((x) => x[1]).map((x) => '<dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd>').join('') + '</dl></details>' +
            (p.status === 'unsure' ? '<div class="msp-ask"><p>Mate buys nothing more from ' + esc(p.site) + ' until this is settled. Look at your order history or your email there.</p><div class="msp-btns"><button type="button" class="gls-pill" data-ms-went="' + esc(p.id) + '" data-paid="1">It went through</button><button type="button" class="gls-pill" data-ms-went="' + esc(p.id) + '">It didn’t</button></div></div>' : '') + '</li>').join('') + '</ul>')) +
        '<p class="cd-vault-foot">What you bought yourself isn’t here. You can set spending limits for Mate on its Permissions page.</p>';
      el.querySelectorAll('details').forEach((d) => { d.ontoggle = () => { if (d.open) open = d.dataset.msBuy; else if (open === d.dataset.msBuy) open = ''; }; });
      { const b = el.querySelector('[data-ms-again]'); if (b) b.onclick = () => ask(); }
      el.querySelectorAll('[data-ms-went]').forEach((b) => { b.onclick = async () => { el.querySelectorAll('[data-ms-went]').forEach((x) => { x.disabled = true; }); const r = await X.call(X.base + '/purchases', { method: 'POST', headers: head, body: JSON.stringify({ went: { id: b.dataset.msWent, paid: b.dataset.paid === '1' } }) }); if (r.status === 200 && r.data) { kept = r.data; paint(); } else paint(say(r, 'That didn’t work.')); }; });
    };
    async function ask() { paint(); const r = await X.call(X.base + '/purchases', { headers: head }); if (r.status === 200 && r.data && r.data.purchases) { const n = document.activeElement, f = n && el.contains(n) ? [...el.querySelectorAll('summary, button')].indexOf(n) : -1; kept = r.data; paint(); if (f >= 0) { const m = el.querySelectorAll('summary, button')[f]; if (m) m.focus(); } } else paint(say(r, 'Your purchases couldn’t be loaded.')); }
    if (X.fresh === false && kept) paint(); else ask();
  }
  let accounts = null;
  async function wallets(el, X) {
    let busy = '', sure = '';
    const paint = (err) => {
      if (!el.isConnected) return;
      el.innerHTML = '<h3 class="cd-gset-sl">Payment accounts</h3><p class="msp-sub">Instead of a saved card. You approve each order on their page, and Mate gets a card for that order only.</p>' + (err ? '<p class="msp-err" role="alert">' + esc(err) + '</p>' : '') + (!accounts ? (err ? '' : '<p class="msp-sub" role="status">Loading…</p>') :
        '<ul class="msp-accts">' + accounts.map((w) => '<li><div class="msp-t"><b>' + esc(w.name) + ' <small>' + esc(w.by) + '</small></b><small>' + (!w.ready ? 'Not available yet' : w.connected ? 'Connected' + (w.at ? ' on ' + esc(day(w.at)) : '') : esc(w.where)) + '</small></div>' + (!w.ready ? '' : '<button type="button" class="gls-pill" data-ms-wal="' + esc(w.id) + '"' + (busy ? ' disabled' : '') + '>' + (busy === w.id ? 'Wait…' : !w.connected ? 'Connect' : sure === w.id ? 'Disconnect it?' : 'Disconnect') + '</button>') + '</li>').join('') + '</ul>');
      el.querySelectorAll('[data-ms-wal]').forEach((b) => { b.onclick = async () => {
        const w = accounts.find((x) => x.id === b.dataset.msWal); if (w.connected && sure !== w.id) { sure = w.id; paint(); const n = el.querySelector('[data-ms-wal="' + w.id + '"]'); if (n) n.focus(); return; }
        busy = w.id; paint(); const r = await X.call(X.base + '/wallets', { method: 'POST', body: JSON.stringify(w.connected ? { disconnect: w.id } : { connect: w.id }) }); busy = sure = '';
        if (r.status === 200 && r.data && web(r.data.url)) { window.gfPhone ? window.gfPhone.signIn(r.data.url) : (location.href = r.data.url); return paint(); }
        if (r.status === 200 && r.data && r.data.wallets) { accounts = r.data.wallets; return paint(); } paint(say(r, 'That didn’t work. Try again.'));
      }; });
    };
    paint(); if (accounts && X.fresh === false) return;
    const r = await X.call(X.base + '/wallets'); if (r.status === 200 && r.data && r.data.wallets) { accounts = r.data.wallets; paint(); } else paint(say(r, 'Your payment accounts couldn’t be loaded.'));
  }

  // ── SPENDING LIMITS, on the Permissions page. ──
  async function limits(el, X) {
    let d = null, on = {}, timer = null;
    const ROWS = [['each', 'For one purchase', 'Mate can’t place an order over this'], ['month', 'For one month', 'All it buys and books in a calendar month']];
    const paint = (err, focus) => {
      if (!el.isConnected) return;
      // (A row whose description was open stays open.)
      const P = window.gfPerm, open = [...el.querySelectorAll('[data-gfp-row][aria-expanded="true"]')].map((b) => b.dataset.gfpRow), row = (key, name, hint, note) => P.row({ key, name, hint, note, open: open.includes(key) });
      el.innerHTML = P.top('Spending limits') + '<p class="gls-sub">Checked when Mate pays, whatever it is told. An order over a limit isn’t placed.</p><p class="gls-err" role="alert"' + (err ? '' : ' hidden') + '>' + esc(err || '') + '</p>' + (!d ? (err ? '<button type="button" class="gls-pill" data-ms-again>Try again</button>' : '<p class="gls-sub" role="status">Loading…</p>') :
        '<ul class="gls-list msp-lims">' + ROWS.map(([k, t, h]) => { const is = k in on ? on[k] : d.limits[k].on; return '<li>' + row(k, t, h, k === 'month' && d.limits.month.on ? d.month.total + ' so far' : '') + (is ? '<label class="msp-amt"><span class="gls-sr-only">' + t + ', in ' + esc(d.limits.currency) + '</span><input type="text" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="50" data-ms-amt="' + k + '" value="' + esc(d.limits[k].amount) + '"></label>' : '') + '<input type="checkbox" class="cd-switch" role="switch" data-ms-lim="' + k + '" aria-label="' + t + '"' + (is ? ' checked' : '') + '></li>'; }).join('') +
        '<li>' + row('currency', 'Currency', 'Other currencies are counted at the day’s rate') + '<select class="gls-in msp-cur" data-ms-cur aria-label="Currency">' + d.currencies.map((c) => '<option' + (c === d.limits.currency ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></li></ul>');
      { const b = el.querySelector('[data-ms-again]'); if (b) b.onclick = ask; }
      el.querySelectorAll('[data-ms-lim]').forEach((b) => { b.onchange = () => { const k = b.dataset.msLim; on[k] = b.checked; if (b.checked && !d.limits[k].amount) return paint('', '[data-ms-amt="' + k + '"]'); keep('[data-ms-lim="' + k + '"]'); }; });
      el.querySelectorAll('[data-ms-amt]').forEach((n) => { n.onchange = () => keep(''); n.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); n.blur(); } }; });
      { const c = el.querySelector('[data-ms-cur]'); if (c) c.onchange = () => keep('[data-ms-cur]'); }
      if (focus) { const n = el.querySelector(focus); if (n) n.focus(); }
    };
    async function keep(focus) {
      const L = { currency: el.querySelector('[data-ms-cur]').value, tz: zone() };
      for (const [k] of ROWS) { const n = el.querySelector('[data-ms-amt="' + k + '"]'); L[k] = { on: k in on ? on[k] : d.limits[k].on, amount: n ? n.value.trim() : d.limits[k].amount }; }
      const mine = (timer = {}); el.querySelectorAll('[data-ms-lim]').forEach((n) => { n.disabled = true; });
      const r = await X.call(X.at, { method: 'POST', headers: head, body: JSON.stringify({ limits: L }) }); if (mine !== timer) return;
      if (r.status === 200 && r.data && r.data.limits) { d = r.data; on = {}; return paint('', focus); }
      // (Not kept: what was typed stays, the switches go back to what the server has.)
      const typed = [...el.querySelectorAll('[data-ms-amt]')].map((n) => [n.dataset.msAmt, n.value]); if (r.status !== 400) on = {}; paint(say(r, 'That did not work. Your limits are as they were.'), focus); for (const [k, v] of typed) { const n = el.querySelector('[data-ms-amt="' + k + '"]'); if (n) n.value = v; }
    }
    async function ask() { paint(); const r = await X.call(X.at, { headers: head }); if (r.status === 200 && r.data && r.data.limits) { d = r.data; paint(); } else paint(say(r, 'Your spending limits couldn’t be read.')); }
    ask();
  }

  // BACK FROM A PAYMENT ACCOUNT'S OWN PAGE: said once, over the page.
  function back() {
    let q; try { q = new URLSearchParams(location.search); } catch { return; } const k = q.get('pay'); if (!k || k === 'finish') return; // (finish: coder.js, signed in)
    q.delete('pay'); try { history.replaceState(history.state, '', location.pathname + (q.size ? '?' + q : '') + location.hash); } catch { /* it stays in the address */ }
    told(k);
  }
  function told(k) {
    const n = document.createElement('div'), nm = { link: 'Link', shop: 'Shop Pay' }[k]; n.className = 'msp-toast'; n.setAttribute('role', 'status'); n.textContent = nm ? nm + ' is connected. Mate can use it for your orders.' : 'The payment account wasn’t connected. Try again from the Vault, Cards.'; document.body.append(n); setTimeout(() => n.remove(), 8000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', back); else back();
  window.MateShop = { bare, html, order, payWords, isFor, isFree, words, wire, purchases, wallets, limits, told };
})();
