// MATES' MORE (2026-12-28): the two pages under More in the Mates' sidebar. This file has the Vault, which was in Mate settings before, and what
// both pages are made of; Storage is mate-storage.js. They look as the Mates' Skills page does (mate-skills.css, mate-more.css).
//
//   MateMore.vault(X)   opens the Vault. X is what the page gives (coder.js, gloopys.js): call(path, init), base() (whose settings: a Mate's
//                       '/projects/<id>'), here() (that Mate is on this computer), vault: { secret(id), PM_OFF, MASKS, csv(text, saved), shrink(file), github(size) (its mark), saved(cards), closed() }
//
// A saved password, card number or security code never comes to this page: the server answers names, the last 4 digits and whether a code is kept.
// One that is typed stays in its own box, is sent once, and is gone with the box.
(function () {
  'use strict';
  const D = document, esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const svg = (d, n, w) => '<svg width="' + (n || 19) + '" height="' + (n || 19) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = {
    find: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', plus: '<path d="M12 5v14M5 12h14"/>', pen: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4"/>', bin: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    key: '<circle cx="8" cy="15.5" r="4"/><path d="M11 12.5L20 3.5M16.5 7l3 3"/>', card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M6.5 14.8h4"/>', home: '<path d="M12 21s7-6.2 7-11.3A7 7 0 0 0 5 9.7C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.4"/>', code: '<path d="M8.5 8L4.5 12l4 4M15.5 8l4 4-4 4M13.3 6l-2.6 12"/>', lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>',
  };
  const UI = () => window.MateSkills.ui, quoted = (t) => '“\u2068' + t + '\u2069”', one = (b) => (b === 1 ? '' : 's');
  const why = (r, t) => (r && r.data && r.data.error) || (r && r.error) || t;

  // ── A PAGE OF MORE'S ── its title, a button of its own, one switch of words, a search, and the lines.
  // `o`: { key, title, tabs: [[key, word]], tab, find (the search's word), action (HTML at the title's right), top (HTML under the title), pick(tab), search(words), gone() }
  function shell(o) {
    const page = D.createElement('div'); page.className = 'cx sk pgx mks mm mm-' + o.key; page.setAttribute('role', 'dialog'); page.setAttribute('aria-label', o.title);
    page.innerHTML = '<div class="cx-in"><div class="mks-body"><div class="mm-hd"><h1 tabindex="-1">' + esc(o.title) + '</h1>' + (o.action || '') + '</div>' + (o.top || '') +
      '<div class="mm-bar"><div class="mm-sw" role="tablist" aria-label="' + esc(o.title) + '"></div><label class="mks-q">' + svg(I.find, 17) + '<input type="search" placeholder="' + esc(o.find) + '" aria-label="' + esc(o.find) + '" autocomplete="off" enterkeyhint="search"></label></div>' +
      '<p class="mks-err" role="alert" hidden></p><div class="mks-rows"></div></div></div>';
    const $ = (s) => page.querySelector(s), sw = $('.mm-sw'), q = $('.mks-q input'), M = { page, $, rows: $('.mks-rows'), tab: o.tab, alive: () => page.isConnected };
    const draw = () => { sw.innerHTML = o.tabs().map(([k, n]) => '<button type="button" role="tab" data-tab="' + k + '" aria-selected="' + (M.tab === k) + '"' + (M.tab === k ? '' : ' tabindex="-1"') + '>' + esc(n) + '</button>').join(''); const b = sw.querySelector('[aria-selected="true"]'); if (b) sw.scrollLeft = Math.max(0, b.offsetLeft - (sw.clientWidth - b.offsetWidth) / 2); };
    M.tabs = draw;
    M.pick = (k) => { if (M.tab === k) return; M.tab = k; q.value = ''; M.err(''); draw(); o.pick(k); };
    M.err = (t) => { const e = $('.mks-err'); e.textContent = t || ''; e.hidden = !t; };
    M.none = (t, again) => { M.rows.innerHTML = '<div class="mks-none"' + (again === undefined ? '' : ' role="status"') + '><p>' + esc(t) + '</p>' + (again ? '<button type="button" class="mks-b" data-again>Try again</button>' : '') + '</div>'; const b = M.rows.querySelector('[data-again]'); if (b) b.onclick = again; };
    sw.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { M.pick(b.dataset.tab); sw.querySelector('[aria-selected="true"]').focus({ preventScroll: true }); } };
    sw.onkeydown = (e) => { if (!/^Arrow(Left|Right)$/.test(e.key)) return; const l = [...sw.children], n = l[(l.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]; if (n) { e.preventDefault(); n.click(); } };
    let wait = 0; q.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { if (M.alive()) o.search(q.value.trim()); }, o.wait || 0); };
    q.onkeydown = (e) => { if (e.key === 'Escape' && q.value) { e.preventDefault(); e.stopPropagation(); q.value = ''; o.search(''); } };
    draw();
    window.CoderPage.mount(page, o.key, () => { if (o.gone) o.gone(); page.remove(); });
    window.CoderPage.cur.page.classList.add('mks-page');
    return M;
  }
  // ── A WINDOW OVER IT ── the one New skill has. The browser's and the phone's Back close it first, and what was typed is asked about before it goes.
  // `o`: { cls, label, html, typed(), gone() } → { box, close(quiet) }: close asks nothing; ask() does.
  function over(o) {
    let asking = false, over1 = false;
    const at = location.pathname + location.search; try { history.pushState({ mm: 1 }, '', at); } catch (e) { /* none */ }
    // (In an app from before this page it has no address of its own, coder.js `unknown`: the step back out of a window read as one out of the page, and closed it.)
    const G = window.CoderPage, stay = G.stay = { at }, left = () => { if (G.stay === stay) G.stay = null; };
    const back = () => { if (over1) return; if (o.typed && o.typed()) { try { history.pushState({ mm: 1 }, '', at); } catch (e) { /* none */ } return W.ask(); } end(true); };
    const end = (went) => { if (over1) return; over1 = true; window.removeEventListener('popstate', pop, true); L.close(); if (!went && history.state && history.state.mm) { window.addEventListener('popstate', left, { once: true }); history.back(); } else left(); if (o.gone) o.gone(); };
    const pop = () => { if (location.pathname + location.search !== at) return end(true); back(); };
    const W = { close: () => end(), ask: async () => { if (asking) return; if (!o.typed || !o.typed()) return end(); asking = true; const y = await UI().ask('Leave without saving?', 'What you typed will be lost.', 'Leave', 'Keep editing', true); asking = false; if (y) end(); } };
    const L = UI().layer(o.cls || 'is-new', o.label, o.html, { esc: () => W.ask() }); W.box = L.box;
    window.addEventListener('popstate', pop, true);
    const c = window.CoderPage.cur; if (c) c.unsaved = () => (!over1 && o.typed && o.typed() ? { ask: () => UI().ask('Leave without saving?', 'What you typed will be lost.', 'Leave', 'Keep editing', true), drop: () => end(true), hush: () => {} } : null);
    return W;
  }

  // ── A SITE'S LOGO, by its address: one of our own copies in /logos (nothing is asked of the site), or '' ──
  const SVG = 'airtable algolia atlassian basecamp better-stack braintrust buildkite cal-com calendly chromatic clerk clickhouse-cloud clickup cloudflare cloudinary cockroachdb-cloud contentful convex datadog deepl digitalocean egnyte elastic elevenlabs evernote excel expo fly-io framer gitbook gitlab glide grafana-cloud greenhouse hashnode help-scout hootsuite hugging-face linear lucid mailchimp make mapbox microsoft-to-do mintlify miro mixpanel mongodb neon netlify ngrok notion onedrive onenote opslevel outlook paddle paypal planetscale porkbun posthog postman prisma-postgres railway redis render replicate resend retool robinhood sanity sauce-labs sentry shortcut similarweb socket stripe sumo-logic supabase todoist trello turkish-airlines typeform upstash veed vercel vultr webflow wise wix zapier'.split(' '), PNG = 'adspirer ahrefs amplitude apify apollo assemblyai atlan attio audioscrape axiom beehiiv bright-data bubble carbon-voice circleback clay close common-room consensus context7 craft customer-io daloopa descope devin dialer drata ean-search exa fathom financial-datasets fireflies-ai folk globalping gorgias granola growthbook guru heroku hex heygen hive-intelligence honeycomb hyperbrowser incident-io instantdb invideo jam jotform justcall kapwing klaviyo lambdatest launchdarkly listenetic logrocket mem mercury monday-com monte-carlo morningstar motherduck mux navan northflank notte otter-ai outreach pandadoc parallel pendo pipeboard plaid polar-signals port productboard ramp recurly rootly sandp-global scholar-gateway scite searchapi secureframe semgrep sevalla short-io simplescraper softr statsig steel stytch supermetrics swarmia synapse tally tavily telnyx thoughtspot tl-dv twilio typefully typesense-cloud uptimerobot userpilot val-town vanta wave whimsical withings workos you-com zenable zine'.split(' ');
  function logoFor(at) {
    const p = String(at || '').toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[/:?#]/)[0].split('.').filter(Boolean).slice(-2); if (p.length < 2 || !/^(com|io|so|app|dev|ai|co|net|org|sh|me)$/.test(p[1])) return '';
    if (p[0] === 'github') return p[1] === 'com' ? 'github' : ''; for (const n of [p.join('-'), p[0]]) { if (SVG.includes(n)) return n + '.svg'; if (PNG.includes(n)) return n + '.png'; } return '';
  }

  // ── THE VAULT ──
  const KIND = { logins: ['Logins', 'login', 'key'], cards: ['Cards', 'card', 'card'], contacts: ['Addresses', 'address', 'home'], keys: ['Keys', 'key', 'code'], purchases: ['Purchases', 'purchase', ''] };
  const FOOT = { logins: 'Your Mates never see your passwords.', cards: 'Your Mates never see a card’s number or security code.', contacts: 'Your Mates can see your addresses, to fill them in for you.', keys: 'Your Mates never see a key. Each one goes only to its own site.' };
  const EMPTY = { logins: 'No logins yet.', cards: 'No cards yet.', contacts: 'No addresses yet.', keys: 'No keys yet. A Mate asks for one when a job needs it.' };
  const PARTS = [['name', 'Full name'], ['line1', 'Street address'], ['line2', 'Flat, suite or floor', 1], ['city', 'City'], ['region', 'State or region'], ['postal', 'Postal code'], ['country', 'Country'], ['phone', 'Phone', 0, 'tel'], ['email', 'Email', 0, 'email']];
  const SHOWN = 100;
  let last = 'logins';
  function vault(X) {
    const V = X.vault, base = X.base(), here = X.here(), d = { logins: null, cards: null, contacts: null, keys: null }, bad = {}; let q = '', max = SHOWN, ready = false, shopAt = '';
    const tabs = () => Object.keys(KIND).filter((k) => (k === 'keys' ? !here && !(ready && d.keys === null && !bad.keys) : k === 'purchases' ? !!window.MateShop : true)).map((k) => [k, KIND[k][0]]);
    if (!tabs().some(([k]) => k === last)) last = 'logins';
    const M = shell({ key: 'vault', title: 'Vault', tabs, tab: last, find: 'Search', action: '<button type="button" class="mks-b is-k mks-new" data-new aria-label="New item">' + svg(I.plus, 19, 2.2) + '<span>New</span></button>', pick: (k) => { last = k; q = ''; max = SHOWN; draw(); }, search: (t) => { q = t; max = SHOWN; draw(); } });
    const { $, rows } = M; $('[data-new]').onclick = () => form(M.tab === 'cards' || M.tab === 'contacts' ? M.tab : 'logins', null);

    const placeOf = (x) => [x.line1, x.line2, x.city, [x.region, x.postal].filter(Boolean).join(' '), x.country].filter(Boolean).join(', '), ends = (c) => c.brand + ' ending ' + c.last4, exp = (c) => String(c.month).padStart(2, '0') + '/' + String(c.year).slice(-2);
    const nameOf = (k, x) => (k === 'logins' ? x.nickname || x.site : k === 'cards' ? x.nickname || ends(x) : k === 'keys' ? x.name || x.host || (x.hosts || [])[0] : x.nickname || x.name || x.email || x.phone || 'Address');
    /** The small second line: what tells two apart. */
    const lineOf = (k, x) => (k === 'logins' ? [x.nickname && x.site, x.username || 'No username', x.made && 'Password made by a Mate', x.hint]
      : k === 'cards' ? [x.default && 'Default', x.nickname && ends(x), 'Expires ' + exp(x), !x.code && 'Asks for its security code', x.hint]
        : k === 'keys' ? [(x.hosts || [x.host]).join(', ')] : [x.nickname && x.name, placeOf(x), x.phone, x.email, x.hint]).filter(Boolean).join(' · ');
    const logoOf = (k, x) => { const at = k === 'logins' ? x.site : k === 'keys' ? (x.hosts || [x.host])[0] : '', l = at ? logoFor(at) : ''; return l === 'github' ? V.github(20) : l ? '<img src="/logos/' + esc(l) + '" alt="" width="20" height="20" loading="lazy">' : svg(I[KIND[k][2]], 19); };
    function draw() {
      if (!M.alive()) return; const k = M.tab; $('[data-new]').hidden = false;
      if (k === 'purchases') {
        // (Drawn by gloopy-shop.js, asked again when the tab opens and not at each letter of a search.)
        let el = rows.querySelector('.msp-purchases'); if (!el) { rows.innerHTML = '<div class="msp-purchases"></div>'; el = rows.firstChild; }
        window.MateShop.purchases(el, { call: X.call, base, q, fresh: shopAt !== k }); shopAt = k; return;
      }
      if (bad[k]) return M.none(bad[k], () => { bad[k] = ''; draw(); load(k); });
      const all = d[k]; if (!all) return M.none('Loading…');
      const w = q.toLowerCase(), l = [...all].reverse().filter((x) => !w || [nameOf(k, x), lineOf(k, x)].some((t) => String(t || '').toLowerCase().includes(w)));
      rows.innerHTML = (!all.length ? '<div class="mks-none"><p>' + esc(EMPTY[k]) + '</p></div>' : !l.length ? '<div class="mks-none"><p>' + esc('Nothing found for ' + quoted(q) + '.') + '</p></div>' : l.slice(0, max).map((x) => {
        const n = nameOf(k, x), mid = '<span class="mks-ic">' + logoOf(k, x) + '</span><span class="mks-t"><b dir="auto">' + esc(n) + '</b><small dir="auto">' + esc(lineOf(k, x)) + '</small></span>';
        return '<div class="mks-row" data-row="' + esc(x.id) + '">' + (k === 'keys' ? '<span class="mks-n">' + mid + '</span>' : '<button type="button" class="mks-n" data-do="edit">' + mid + '</button><button type="button" class="mks-r" data-do="edit" aria-label="Edit ' + esc(n) + '">' + svg(I.pen, 17) + '</button>') + '<button type="button" class="mks-r is-bin" data-do="bin" aria-label="Delete ' + esc(n) + '">' + svg(I.bin, 17) + '</button></div>';
      }).join('') + (l.length > max ? '<div class="mm-end"><button type="button" class="mks-b" data-more>Show more</button></div>' : '')) +
        (all.length ? '<p class="mm-foot">' + esc(FOOT[k]) + '</p>' : '') + (k === 'cards' && window.MateShop ? '<div class="msp-accounts"></div>' : '');
      const a = rows.querySelector('.msp-accounts'); if (a) window.MateShop.wallets(a, { call: X.call, base, q, fresh: shopAt !== k }); shopAt = k;
    }
    rows.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do], [data-more]'); if (!b) return; if (b.hasAttribute('data-more')) { max += SHOWN; return draw(); }
      const k = M.tab, x = (d[k] || []).find((y) => y.id === b.closest('[data-row]').dataset.row); if (!x) return; if (b.dataset.do === 'edit') form(k, x); else drop(k, x);
    });
    // ── WHAT IS SAVED ── each answer is the whole list as it is now.
    const take = { logins: (r) => r.logins || r.saved, cards: (r) => r.cards, contacts: (r) => r.contacts, keys: (r) => r.secrets };
    const got = (k, r) => { const l = r.status === 200 && r.data && !r.data.error ? take[k](r.data) : null; if (!Array.isArray(l)) return false; d[k] = l; bad[k] = ''; if (k === 'cards') V.saved(l); if (r.data.closed) V.closed(); return true; };
    /** One that was set to Never before its row left the Permissions page: said here, with the way back. */
    async function never() {
      const r = await X.call(base + '/permissions'), p = (r.status === 200 && r.data) || {}; if (!M.alive() || !p.permissions || p.permissions.t_vault !== 'deny') return;
      const el = document.createElement('p'), by = p.team && p.team.t_vault === 'deny'; el.className = 'mm-foot mm-never'; el.innerHTML = esc(by ? 'Your team does not let Mates save or change what is here.' : 'Mates may not save or change what is here.') + (by ? '' : ' <button type="button" class="mks-b">Let them</button>'); rows.after(el);
      const b = el.querySelector('button'); if (b) b.onclick = async () => { b.disabled = true; const a = await X.call(base + '/permissions', { method: 'POST', body: JSON.stringify({ set: { t_vault: 'allow' } }) }); if (!M.alive()) return; if (a.status === 200 && a.data && a.data.permissions && a.data.permissions.t_vault !== 'deny') { el.remove(); UI().toast('Your Mates can save here again'); if (a.data.closed) V.closed(); } else { b.disabled = false; M.err(why(a, 'That was not saved. Try again.')); } };
    }
    async function load(k) {
      const r = await X.call(base + { logins: '/signins', cards: '/cards', contacts: '/contacts', keys: '/secret' }[k]);
      if (!got(k, r) && !(k === 'keys' && [400, 404].includes(r.status))) bad[k] = why(r, 'Your ' + KIND[k][0].toLowerCase() + ' could not be loaded.'); // (keys have no place for an account without a cloud Mate)
      if (M.alive() && (M.tab === k || k === 'keys')) { if (M.tab === k) draw(); if (k === 'keys') { ready = true; M.tabs(); } }
    }
    async function drop(k, x) {
      const n = nameOf(k, x); if (!(await UI().ask('Delete ' + quoted(n) + '?', k === 'logins' ? 'Its password goes away for good.' : k === 'cards' ? 'Your Mates can no longer pay with it.' : k === 'keys' ? 'Jobs that need it will ask you for it again.' : 'It goes away for good.', 'Delete', '', true)) || !M.alive()) return;
      const r = await (k === 'keys' ? X.call(base + '/secret?id=' + encodeURIComponent(x.id), { method: 'DELETE' }) : X.call(base + '/' + k, { method: 'POST', body: JSON.stringify({ remove: x.id }) })), ok = got(k, r); if (!M.alive()) return;
      M.err(ok ? '' : quoted(n) + ' was not deleted. ' + why(r, 'Try again.')); draw(); if (ok) { UI().toast('Deleted'); $('h1').focus({ preventScroll: true }); }
    }

    // ── NEW, AND EDIT ── one window; for a new one, a switch picks what it is, and each kind keeps what was typed in it.
    const fd = (id, label, v, o = {}) => '<div class="mks-fd' + (o.half ? ' is-half' : '') + '"><label for="' + id + '">' + esc(label) + (o.free ? ' <i>optional</i>' : '') + '</label>' + (o.html || '<input id="' + id + '" type="' + (o.type || 'text') + '" value="' + esc(v || '') + '" maxlength="' + (o.max || 200) + '" placeholder="' + esc(o.eg || '') + '"' + (o.at || '') + V.PM_OFF + '>') + '</div>';
    const more = (p, x, eg) => fd(p + 'nick', 'Nickname', x.nickname, { free: 1, max: 60, eg: eg[0] }) + fd(p + 'hint', 'When to use it', x.hint, { free: 1, eg: eg[1] });
    const slide = (id, label, on) => '<label class="mm-slide"><span>' + esc(label) + '</span><input type="checkbox" class="cd-switch" role="switch" id="' + id + '"' + (on ? ' checked' : '') + '></label>';
    const FORM = {
      logins: (x, old) => fd('mv-site', 'Website', x.site, { eg: 'github.com', at: ' inputmode="url"' }) + fd('mv-user', 'Username or email', x.username, { max: 500 }) + fd('mv-pass', 'Password', '', { html: V.secret('mv-pass') + (old ? '<small class="mm-hint">Leave it empty to keep the saved one.</small>' : '') }) + more('mv-l', x, ['Work GitHub', 'For work']),
      cards: (x, old) => (old ? '' : fd('mv-num', 'Card number', '', { eg: '1234 1234 1234 1234', max: 23, at: ' inputmode="numeric"' })) + '<div class="mm-two">' + fd('mv-exp', 'Expiry date', old ? exp(x).replace('/', ' / ') : '', { eg: 'MM / YY', max: 7, at: ' inputmode="numeric"' }) + fd('mv-cvc', 'Security code', '', { eg: old && x.code ? 'Saved' : '', max: 4, type: 'password', at: ' inputmode="numeric"' }) + '</div>' +
        '<div class="mm-two">' + fd('mv-cname', 'Name on card', x.name, { free: 1, max: 100 }) + fd('mv-post', 'Postal code', '', { free: 1, max: 12, eg: old && x.postal ? 'Saved' : '' }) + '</div>' + more('mv-c', x, ['Work card', 'For work purchases']) + slide('mv-def', 'Pay with this card first', old ? x.default : !(d.cards || []).length) + (old && x.code ? slide('mv-forget', 'Forget its security code', false) : '') + (old ? '<small class="mm-hint">To change its number, delete it and add it again.</small>' : '<small class="mm-hint">A photo is read once to fill this in, and is not kept.</small>'),
      contacts: (x) => PARTS.map(([k, n, free, type]) => fd('mv-a-' + k, n, x[k], { free, type })).join('') + more('mv-a', x, ['Home', 'Ship gifts here']),
    };
    function form(kind, x) {
      const kinds = x ? [kind] : ['logins', 'cards', 'contacts'], name = (k) => (x ? 'Edit ' : 'New ') + KIND[k][1]; let busy = false, was = '', done = false;
      const W = over({
        label: x ? name(kind) : 'New item', typed: () => !done && now() !== was,
        html: '<div class="mks-dh"><h2></h2><button type="button" class="mks-r" data-x aria-label="Close">' + svg(I.x, 17) + '</button></div>' + (x ? '' : '<div class="mm-sw is-in" role="tablist" aria-label="What to add">' + [['logins', 'Login'], ['cards', 'Card'], ['contacts', 'Address']].map(([k, n]) => '<button type="button" role="tab" data-kind="' + k + '">' + n + '</button>').join('') + '</div>') +
          '<div class="mks-form">' + kinds.map((k) => '<form data-form="' + k + '" novalidate autocomplete="off">' + FORM[k](x || {}, x) + '<button type="submit" hidden></button></form>').join('') + '</div><p class="mks-err" role="alert" hidden></p>' +
          '<div class="mks-end">' + (x ? '' : '<button type="button" class="mks-b mm-side" data-csv>Import</button><label class="mks-b mm-side" data-photo tabindex="0" role="button">Use a photo<input type="file" accept="image/*" tabindex="-1"></label>') + '<span class="mks-gap"></span><button type="button" class="mks-b" data-x>Cancel</button><button type="button" class="mks-b is-k" data-save>Save</button></div>',
      });
      const box = W.box, B = (s) => box.querySelector(s), val = (id) => { const n = B('#' + id); return n ? (n.type === 'checkbox' ? n.checked : n.value) : ''; };
      const now = () => [...box.querySelectorAll('.mks-form input')].map((n) => (n.type === 'checkbox' ? n.checked : n.value)).join('\n');
      const err = (t, id) => { const e = B('.mks-err'); e.textContent = t || ''; e.hidden = !t; box.querySelectorAll('[aria-invalid]').forEach((n) => n.removeAttribute('aria-invalid')); const n = id && B('#' + id); if (n) { n.setAttribute('aria-invalid', 'true'); n.focus(); } };
      const show = (k) => { kind = k; B('h2').textContent = name(k); box.querySelectorAll('[data-form]').forEach((f) => { f.hidden = f.dataset.form !== k; }); box.querySelectorAll('[data-kind]').forEach((b) => { b.setAttribute('aria-selected', b.dataset.kind === k); b.tabIndex = b.dataset.kind === k ? 0 : -1; }); const c = B('[data-csv]'), p = B('[data-photo]'); if (c) c.hidden = k !== 'logins'; if (p) p.hidden = k !== 'cards'; err(''); };
      was = now(); show(kind); { const n = B('[data-form]:not([hidden]) input'); if (n && !(window.gfPhoneUI && window.gfPhoneUI.on())) n.focus(); }
      const wait = (on, t) => { busy = on; const b = B('[data-save]'); b.setAttribute('aria-disabled', on); b.textContent = on ? t || 'Saving…' : 'Save'; };
      async function save() {
        if (busy) return; err(''); const id = x && x.id, lone = (p) => ({ nickname: val(p + 'nick'), hint: val(p + 'hint') }); let b;
        if (kind === 'logins') {
          const site = val('mv-site').trim(), password = val('mv-pass'); if (!site) return err('Type the website, such as github.com.', 'mv-site'); if (!x && !password) return err('Type the password.', 'mv-pass');
          b = { site, username: val('mv-user').trim(), ...(password ? { password } : {}), ...lone('mv-l') };
        } else if (kind === 'cards') {
          if (!x && !val('mv-num').trim()) return err('Type the card number.', 'mv-num'); if (!val('mv-exp').trim()) return err('Type the expiry date.', 'mv-exp'); const cvc = val('mv-cvc'), postal = val('mv-post');
          b = { ...(x ? {} : { number: val('mv-num') }), expiry: val('mv-exp'), ...(x && !cvc ? {} : { cvc }), name: val('mv-cname'), ...(x && !postal.trim() ? {} : { postal }), ...lone('mv-c'), default: val('mv-def'), ...(x && val('mv-forget') ? { forgetCode: true } : {}) };
        } else { b = { ...Object.fromEntries(PARTS.map(([k]) => [k, val('mv-a-' + k)])), ...lone('mv-a') }; if (!Object.entries(b).some(([k, v]) => v.trim() && k !== 'nickname' && k !== 'hint')) return err('Type a name or an address.', 'mv-a-name'); }
        wait(true); const k = kind, r = await X.call(base + '/' + k, { method: 'POST', body: JSON.stringify(x ? { edit: { id, ...b } } : { add: b }) }), ok = got(k, r); b = null; if (!box.isConnected) return;
        wait(false); if (!ok) return err(why(r, 'It could not be saved. Try again.')); done = true; W.close(); if (!M.alive()) return;
        M.err(''); if (M.tab !== k) M.pick(k); else draw(); UI().toast(r.data.closed ? 'Saved. The card that was waiting closed.' : 'Saved');
      }
      box.addEventListener('submit', (e) => { e.preventDefault(); save(); });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-x')) W.ask(); else if (b.hasAttribute('data-save')) save(); else if (b.dataset.kind) show(b.dataset.kind);
        else if (b.hasAttribute('data-csv')) { if (!busy) csv(W, () => { done = true; }); }
        else if (b.dataset.eye) { const f = B('#' + b.dataset.eye), on = b.getAttribute('aria-pressed') !== 'true'; if (V.MASKS) f.classList.toggle('is-masked', !on); else f.type = on ? 'text' : 'password'; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Hide what you typed' : 'Show what you typed'); f.focus(); }
      });
      const kn = B('.mm-sw'); if (kn) kn.onkeydown = (e) => { if (!/^Arrow(Left|Right)$/.test(e.key)) return; const l = [...kn.children], n = l[(l.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]; if (n) { e.preventDefault(); n.click(); n.focus(); } };
      const ph = B('[data-photo]'); if (ph) {
        ph.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ph.firstElementChild.click(); } };
        ph.firstElementChild.onchange = async (e) => {
          const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f || busy) return; err(''); wait(true, 'Reading…');
          const pic = await V.shrink(f), r = pic ? await X.call(base + '/cards', { method: 'POST', body: JSON.stringify({ scan: { type: pic.type, data: pic.data } }) }) : null; if (!box.isConnected) return; wait(false);
          if (!r || r.status !== 200 || !r.data) return err(why(r, 'That photo could not be read. Try another, or type the card.'));
          for (const [i, v] of [['mv-num', r.data.number], ['mv-exp', r.data.expiry], ['mv-cname', r.data.name]]) if (v) B('#' + i).value = v; UI().toast('Filled in. Check it.'); B('#mv-cvc').focus();
        };
      }
    }
    // ── LOGINS FROM ANOTHER APP ── the file is read on this device; only the logins in it go to the Vault, once Import is pressed.
    function csv(W, let1) {
      const box = W.box; let rows1 = null, busy = false; let1();
      box.setAttribute('aria-label', 'Import logins');
      box.innerHTML = '<div class="mks-dh"><h2>Import logins</h2><button type="button" class="mks-r" data-x2 aria-label="Close">' + svg(I.x, 17) + '</button></div><p class="mm-p">Choose the CSV file your browser or password app exported. It is read on this device, and the file itself is not uploaded.</p><div class="mks-form"></div><p class="mks-err" role="alert" hidden></p><div class="mks-end"><button type="button" class="mks-b" data-x2>Cancel</button><label class="mks-b is-k" data-file tabindex="0" role="button">Choose file<input type="file" accept=".csv,text/csv" tabindex="-1"></label><button type="button" class="mks-b is-k" data-go hidden></button></div>';
      const B = (s) => box.querySelector(s), err = (t) => { const e = B('.mks-err'); e.textContent = t || ''; e.hidden = !t; };
      box.querySelectorAll('[data-x2]').forEach((b) => { b.onclick = () => { rows1 = null; W.close(); }; }); const pick = B('[data-file]'); pick.focus(); pick.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.firstElementChild.click(); } };
      pick.firstElementChild.onchange = async (e) => {
        const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; err(''); if (f.size > 5 * 1048576) return err('That file is over 5 MB.'); let t = ''; try { t = await f.text(); } catch (x) { return err('That file could not be read.'); }
        const r = V.csv(t, d.logins || []); t = ''; if (r.error) return err(r.error); rows1 = r.rows; const ok = rows1.filter((x) => x.status === 'Ready').length;
        B('.mks-form').innerHTML = '<ul class="mm-csv">' + rows1.slice(0, 300).map((x) => '<li' + (x.status === 'Ready' ? '' : ' class="is-no"') + '><span class="mks-t"><b>' + esc(x.site) + '</b><small>' + esc(x.username) + '</small></span><small>' + (x.status === 'Ready' ? '' : esc(x.status)) + '</small></li>').join('') + (rows1.length > 300 ? '<li class="is-no">And ' + (rows1.length - 300) + ' more</li>' : '') + '</ul>';
        const g = B('[data-go]'); g.hidden = !ok; g.textContent = 'Import ' + ok + ' login' + one(ok); pick.hidden = !!ok; if (!ok) err('There is nothing new to import in that file.'); else g.focus();
      };
      B('[data-go]').onclick = async () => {
        if (busy || !rows1) return; busy = true; err(''); B('[data-go]').setAttribute('aria-disabled', 'true'); const send = rows1.filter((x) => x.status === 'Ready').map((x) => ({ site: x.site, username: x.username, password: x.password }));
        const r = await X.call(base + '/logins', { method: 'POST', body: JSON.stringify({ import: send }) }), ok = got('logins', r); busy = false; if (!box.isConnected) return; if (!ok) { B('[data-go]').removeAttribute('aria-disabled'); return err(why(r, 'They could not be imported. Try again.')); }
        rows1 = null; W.close(); const g = (r.data && r.data.imported) || { added: send.length }; if (!M.alive()) return; if (M.tab !== 'logins') M.pick('logins'); else draw();
        UI().toast('Imported ' + g.added + ' login' + one(g.added) + '. Delete the exported file now: anyone can read it.', true); if (g.over) M.err(g.over + ' login' + (g.over === 1 ? '' : 's') + ' did not fit: the Vault holds 1,000.');
      };
    }
    draw(); ['logins', 'cards', 'contacts', ...(here ? [] : ['keys'])].forEach(load); never();
  }
  /** An app's logo by its name ("Notion", "Google Drive"), or ''. */
  const logoNamed = (name) => { const n = String(name || '').trim().toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return SVG.includes(n) ? n + '.svg' : PNG.includes(n) ? n + '.png' : ''; };
  window.MateMore = { logoNamed, vault, shell, over, svg, I, esc, quoted, why };
})();
