// A STAND-IN FOR STRIPE'S OWN SCRIPT (js.stripe.com) in the page tests: the few calls public/pay.js makes (docs.stripe.com/js/custom_checkout),
// answered from the pretend Stripe behind the test. It draws fields that look like the real form's, in the page: the real ones are in Stripe's frame.
(function () {
  const ask = async (what, body) => { const r = await fetch('https://api.stripe.com/pretend/' + what, { method: 'POST', body: JSON.stringify(body) }); return r.json(); };
  const T = window.stripeSeen = { keys: [], confirms: 0, updates: 0, looks: [] };
  window.Stripe = (key) => { T.keys.push(key); return { initCheckoutFormSdk(o) {
    const V = o.appearance.variables, on = {}, heard = []; let sess = null, form = null, pending = false; T.looks.push(o.appearance); T.fonts = o.fonts;
    const get = async () => { const s = await ask('session', { secret: o.clientSecret }); sess = s; heard.forEach((f) => f(s)); return s; };
    const actions = {
      getSession: () => sess,
      async runServerUpdate(fn) { T.updates++; pending = true; try { await fn(); await get(); return { type: 'success' }; } finally { pending = false; } },
      async confirm(x) { if (!x || !x.formConfirmEvent) throw new Error('no event'); if (pending) throw new Error('an update is pending'); T.confirms++; const r = await ask('confirm', { secret: o.clientSecret, card: form.querySelector('[data-card]').value }); if (T.cut) { T.cut = false; throw new Error('the network went'); } await get(); if (r.error) { form.querySelector('[data-said]').textContent = r.error; return { type: 'error', error: { message: r.error } }; } location.assign(r.to); return new Promise(() => {}); },
    };
    return {
      createForm(f) { T.form = f; return { on(k, h) { on[k] = h; }, destroy() { if (form) form.remove(); }, mount(sel) {
        form = document.createElement('div'); form.className = 'stand-in';
        const box = 'box-sizing:border-box;width:100%;height:46px;padding:0 13px;border:1px solid ' + V.inputColorBorder + ';background:' + V.colorBackground + ';color:' + V.colorText + ';font:16px ' + V.fontFamily.replace(/"/g, "'"), lab = 'display:block;margin:16px 0 6px;font-weight:600;font-size:' + V.labelFontSize, dk = f.expressCheckout.buttonTheme.applePay === 'white';
        form.innerHTML = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><button type="button" data-wallet style="height:48px;border:0;border-radius:10px;background:' + (dk ? '#fff;color:#000' : '#000;color:#fff') + ';font:500 18px DM Sans">Apple Pay</button><button type="button" data-wallet style="height:48px;border:0;border-radius:10px;background:' + (dk ? '#fff;color:#000' : '#000;color:#fff') + ';font:500 18px DM Sans">Google Pay</button></div><div style="display:flex;gap:14px;align-items:center;margin:16px 0;font-size:12.5px;color:' + V.colorTextPlaceholder + '"><i style="flex:1;height:1px;background:' + V.inputColorBorder + '"></i>OR<i style="flex:1;height:1px;background:' + V.inputColorBorder + '"></i></div>' +
          '<label style="' + lab + ';margin-top:0">Card</label><input data-card aria-label="Card number" placeholder="1234 1234 1234 1234" style="' + box + ';border-radius:8px 8px 0 0"><div style="display:grid;grid-template-columns:1fr 1fr"><input aria-label="Expiry" placeholder="MM / YY" style="' + box + ';border-top:0;border-radius:0 0 0 8px"><input aria-label="CVC" placeholder="CVC" style="' + box + ';border-top:0;border-left:0;border-radius:0 0 8px 0"></div>' +
          '<label style="' + lab + '">Name on card</label><input aria-label="Name" placeholder="Full name" style="' + box + ';border-radius:8px"><label style="' + lab + '">Billing address</label><input aria-label="Country" value="United States" style="' + box + ';border-radius:8px 8px 0 0"><input aria-label="ZIP" data-zip placeholder="ZIP" style="' + box + ';border-top:0;border-radius:0 0 8px 8px"><p data-said role="alert" style="margin:0;color:' + V.colorDanger + '"></p>' +
          '<button type="button" data-pay style="width:100%;height:50px;margin-top:22px;border:0;border-radius:' + V.buttonBorderRadius + ';background:' + V.buttonColorBackground + ';color:' + V.buttonColorText + ';font:600 16px DM Sans">Subscribe</button>';
        document.querySelector(sel).append(form);
        form.querySelector('[data-pay]').onclick = () => on.confirm({ billingDetails: {} });
        form.querySelector('[data-zip]').onchange = async (e) => { await ask('address', { secret: o.clientSecret, zip: e.target.value }); await get(); };
        T.press = () => on.confirm({ billingDetails: {} }); T.look = get;
        setTimeout(() => on.ready && on.ready({}), 30);
      } }; },
      on(k, h) { if (k === 'change') heard.push(h); },
      async loadActions() { await get(); return sess.error ? { type: 'error', error: sess } : { type: 'success', actions }; },
    };
  } }; };
})();
