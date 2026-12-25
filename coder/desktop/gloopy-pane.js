// GLOOPY'S BROWSER IN THE BROWSER PANE (2026-12-24): what a chat with Gloopy on this computer asks of the pane that Coder's doesn't.
//  - what an element is, as Gloopy's own checks need it (aboutJs, formJs): a sign-in, a card field, what a form holds. The same answers
//    its cloud browser gives (container/gloopy-browser.mjs);
//  - THE VAULT, TYPED IN BY THE APP: a saved login, a saved card, or a new account's password. The app asks Coder's server for it itself
//    (`vault`, local.js) and types it into the box itself, on the site it is for and nowhere else. The chat's program and the AI get
//    back only whether it worked;
//  - a box the person is about to type a code or a card into, marked so what it holds is never shown to Gloopy (hide).
// Nothing here is reached by a chat that isn't Gloopy's (browser-pane.js forAgent).
"use strict";

const crypto = require("node:crypto");

/** What an element is ({ name, tag, type, role, password, card, form, formAction, href, secure }). Runs in the page, `el` the element. */
const ABOUT = `const c = el.tagName === 'LABEL' && el.control ? el.control : el, t = c.tagName;
  const field = (t === 'INPUT' && !/^(submit|button|reset|image)$/i.test(c.type)) || t === 'TEXTAREA' || t === 'SELECT';
  const labels = c.labels ? [...c.labels].map((l) => l.innerText).join(' ') : '';
  const w = (s) => (!s ? '' : s.nodeType === 3 ? s.textContent : s.nodeType === 1 && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(s.tagName) ? s.textContent : '');
  const beside = () => String(w(c.nextSibling) || w(c.previousSibling) || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
  const at = (k) => c.getAttribute(k) || '';
  const pick = () => /^(checkbox|radio)$/i.test(c.type) ? beside() : '';
  const name = el !== c ? el.innerText : field ? at('aria-label') || at('title') || labels || at('placeholder') || pick() || at('name') : at('aria-label') || at('title') || el.innerText || el.value || at('placeholder') || at('name') || at('alt') || '';
  const ac = at('autocomplete').toLowerCase().split(/\\s+/);
  const attrs = [at('name'), c.id, at('data-fieldtype'), at('data-elements-stable-field-name')].join(' ').toLowerCase();
  const words = [at('aria-label'), at('placeholder'), labels].join(' ').toLowerCase(), all = attrs + ' ' + words;
  const card = !field ? ''
    : ac.includes('cc-csc') || /cvc|cvv|\\bcsc\\b|securitycode|security_code|security-code|verification_value|encryptedsecuritycode/.test(attrs) || /\\bcvc\\b|\\bcvv\\b|\\bcsc\\b|card.?security|card.?verification/.test(words) ? 'cvc'
    : ac.includes('cc-exp-month') || /exp\\w*.?month|month.?exp/.test(all) ? 'month'
    : ac.includes('cc-exp-year') || /exp\\w*.?year|year.?exp/.test(all) ? 'year'
    : ac.includes('cc-exp') || /exp-?date|expiry|expiration|encryptedexpiry/.test(attrs) || /expir|mm\\s*\\/\\s*yy/.test(words) ? 'exp'
    : ac.includes('cc-name') || /cardholder|card.?holder|name.?on.?card|nameoncard/.test(all) ? 'name'
    : ac.includes('cc-number') || /cardnumber|card.?number|ccnumber|cc-number|creditcard|encryptedcardnumber/.test(attrs) || /card number|credit or debit card|\\b\\d{4} \\d{4} \\d{4} \\d{4}\\b/.test(words) ? 'number' : '';
  const about = { name: String(name || '').replace(/\\s+/g, ' ').trim().slice(0, 120), tag: t.toLowerCase(), type: at('type').toLowerCase(), role: at('role'), password: t === 'INPUT' && c.type === 'password', card, form: !!(c.form || c.closest('form')), formAction: String((c.form && c.form.action) || ''), href: String(el.href || ''), secure: window.isSecureContext === true };
  {
    // (For the plain look when the check does not answer, as gloopy-browser.mjs has it.)
    const f = c.form || c.closest('form, [role=dialog], [aria-modal=true], dialog'), box = c.closest('[role=dialog], [aria-modal=true], dialog') || f, one = (x) => String(x || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    const passwords = f ? [...f.querySelectorAll('input[type=password]')].slice(0, 5).map((p) => one(p.getAttribute('aria-label') || (p.labels && p.labels[0] && p.labels[0].textContent) || p.getAttribute('placeholder') || p.getAttribute('name') || p.id)) : [];
    const h = box ? one(box.getAttribute('aria-label') || (box.querySelector('h1, h2, h3, legend, [role=heading]') || {}).textContent) : '';
    if (passwords.length) about.passwords = passwords; if (h) about.heading = h;
  }`;
const ABOUT_JS = ABOUT + " return about;";
/** What the element's form holds: [{ label, value }], never a password, a card field or one marked secret. */
const formJs = (secret) => `const all = (b) => [...b.querySelectorAll('input, textarea, select, [contenteditable]')];
  const isField = (n) => (n.tagName === 'INPUT' && !/^(hidden|submit|button|reset|image|password)$/i.test(n.type)) || /^(TEXTAREA|SELECT)$/.test(n.tagName) || (n.isContentEditable && !(n.parentElement && n.parentElement.isContentEditable));
  const c = el.tagName === 'LABEL' && el.control ? el.control : el;
  let box = c.form || c.closest('form') || c.closest('[role=dialog], [aria-modal=true], dialog');
  for (let n = c.parentElement, i = 0; !box && n && n !== document.body && i < 8; n = n.parentElement, i++) { const f = all(n); if (f.some(isField) && f.length <= 40) box = n; }
  const out = []; let total = 0;
  for (const f of box ? all(box).filter(isField) : []) {
    if (out.length >= 15 || total > 1500) break;
    try { if (f.matches(${JSON.stringify(secret)})) continue; } catch { continue; }
    let v = '';
    if (f.tagName === 'INPUT' && /^(checkbox|radio)$/.test(f.type)) { if (!f.checked) continue; v = 'chosen'; }
    else if (f.tagName === 'INPUT' && f.type === 'file') v = [...(f.files || [])].map((x) => x.name).join(', ');
    else if (f.tagName === 'SELECT') v = [...f.selectedOptions].map((o) => o.text).join(', ');
    else v = 'value' in f ? f.value : f.innerText;
    v = String(v || '').replace(/\\s+/g, ' ').trim().slice(0, 300); if (!v) continue;
    const l = f.labels && f.labels[0] ? (() => { const k = f.labels[0].cloneNode(true); k.querySelectorAll('select, input, textarea, button').forEach((x) => x.remove()); return k.textContent; })() : '';
    const label = String(f.getAttribute('aria-label') || l || f.getAttribute('placeholder') || f.getAttribute('name') || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
    out.push({ label, value: v }); total += v.length + label.length;
  }
  return { fields: out };`;
const HIDE_JS = "const c = el.tagName === 'LABEL' && el.control ? el.control : el; c.setAttribute('data-gloopy-secret', ''); return { ok: true };";
/** Puts text in a box that is still what it was said to be (`kind`: a card's part, or "user"), as typing would; a list gets the option. */
const putJs = (kind, tries, secret) => ABOUT + ` const kind = ${JSON.stringify(kind)}, tries = ${JSON.stringify(tries)};
  const own = ['number', 'exp', 'month', 'year', 'cvc'].includes(kind);
  if (own ? about.card !== kind : about.password || ['number', 'cvc', 'exp'].includes(about.card)) return { gone: true };
  if (c.matches(':disabled') || c.readOnly === true) return { no: true };
  if (${secret ? "true" : "false"}) c.setAttribute('data-gloopy-secret', '');
  if (t === 'SELECT') { const o = tries.map((x) => [...c.options].find((y) => y.value === x || y.text.trim() === x)).find(Boolean); if (!o) return { none: true }; c.value = o.value; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true }; }
  c.focus(); if (c.select) c.select();
  let ok = false; try { ok = document.execCommand('insertText', false, tries[0]); } catch { ok = false; }
  if (!ok || !c.value) { const P = t === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(c, tries[0]); c.dispatchEvent(new Event('input', { bubbles: true })); }
  c.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true };`;
const SHOWS_JS = "const r = el.getBoundingClientRect(); return { password: el.tagName === 'INPUT' && el.type === 'password' && r.width > 0 && r.height > 0 };";

/** A strong password: at least one of each kind, from the system's own random source. */
function newPassword(length = 20, symbols = true) {
  const kinds = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", ...(symbols ? ["!#$%&*+-=?@_"] : [])], n = Math.max(12, Math.min(64, Math.round(Number(length)) || 20));
  const one = (s) => s[crypto.randomInt(s.length)], out = kinds.map(one), all = kinds.join("");
  while (out.length < n) out.push(one(all));
  for (let i = out.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join("");
}

const PARTS = ["number", "exp", "month", "year", "cvc", "name", "postal"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * `P`: the pane's own ways with a page (browser-pane.js): inRef(v, ref, js), frameOfRef(v, ref), hostOf(url), passwordBox(v, a),
 * passwordType(v, a), remember(v, texts), press(v, key), click(v, ref), settle(v). `vault(body)`: Coder's server's answer, asked by the
 * app itself → { ok, … } | { error }.
 */
function makeGloopyPane(P, { vault, secretFields }) {
  const hostAt = async (v, ref) => { const rec = await P.frameOfRef(v, ref); return rec ? rec.host : P.hostOf(v.wc.getURL()); };
  async function describe(v, ref) {
    const url = v.wc.getURL(), host = P.hostOf(url), page = { url, title: v.wc.getTitle(), host };
    if (!ref) return { ...page, frameHost: host, element: null, fields: [] };
    const element = await P.inRef(v, ref, ABOUT_JS);
    if (!element || element.missing) throw new Error("no element for that number: " + ref);
    const f = await P.inRef(v, ref, formJs(secretFields)).catch(() => null);
    return { ...page, frameHost: await hostAt(v, ref), element, fields: f && Array.isArray(f.fields) ? f.fields : [] };
  }
  const no = (why) => ({ ok: false, why: String(why || "it did not work").slice(0, 300) });
  /** The page's own state before anything is asked of the Vault: the box is on that site, on a secure page. */
  async function boxOn(v, ref, site, check) {
    const el = await P.inRef(v, ref, ABOUT_JS);
    if (!el || el.missing) return "the page moved on: look again";
    if ((await hostAt(v, ref)) !== site) return "that field is not on " + site;
    if (el.secure !== true || !/^https:/i.test(v.wc.getURL())) return "the page is not secure (https)";
    return check(el) ? "" : "that is not the right field";
  }
  const ask = async (body) => { const r = await vault(body).catch(() => null); return r && r.ok === true ? r : { error: String((r && r.error) || "Coder's server did not answer") }; };
  async function typePassword(v, ref, site, text) {
    const b = await P.passwordBox(v, { ref, ask: true });
    if (!b || b.password !== true || !b.key || P.hostOf(b.site) !== site) return false;
    await P.passwordType(v, { key: b.key, text, how: "form" });
    return true;
  }
  async function signin(v, a) {
    const site = String(a.site || ""), pass = String(a.passRef || ""), user = String(a.userRef || ""), submit = String(a.submitRef || "");
    let bad = await boxOn(v, pass, site, (el) => el.password); if (bad) return no(bad);
    if (user) { bad = await boxOn(v, user, site, (el) => !el.password); if (bad) return no(bad); }
    const got = await ask({ site, ...(a.id ? { id: String(a.id) } : {}), ...(a.asked === true ? { asked: true } : {}) });
    if (got.error) return no(got.error);
    P.remember(v, [got.password, got.before].filter(Boolean).map(String));
    // (Asked of the page again: it may have gone elsewhere while the server answered.)
    if (user) { bad = await boxOn(v, user, site, (el) => !el.password); if (bad) return no(bad); const r = await P.inRef(v, user, putJs("user", [String(got.username || "")], false)); if (!r || !r.ok) return no("the username could not be typed"); }
    const go = async (password) => {
      if (!(await typePassword(v, pass, site, String(password)))) return null;
      const before = v.wc.getURL();
      if (submit) await P.click(v, submit); else await P.press(v, "Enter");
      await P.settle(v);
      const left = v.wc.getURL() === before ? await P.inRef(v, pass, SHOWS_JS).catch(() => null) : null;
      return { still: !!(left && left.password) };
    };
    let r = await go(got.password);
    if (!r) return no("the password field moved");
    // (Mate had made a new password for it: the one from before, once, when the change never went through. Then that one is kept again.)
    if (r.still && got.before) { r = (await go(got.before).catch(() => null)) || r; if (!r.still) await ask({ restore: String(got.id || ""), password: String(got.before) }); }
    return { ok: true, still: r.still, url: v.wc.getURL(), title: v.wc.getTitle() };
  }
  async function make(v, a) {
    const site = String(a.site || ""), refs = [String(a.passRef || ""), String(a.confirmRef || "")].filter(Boolean), username = String(a.username || "").slice(0, 500);
    if (!refs.length || !username) return no("no field was given");
    for (const ref of refs) { const bad = await boxOn(v, ref, site, (el) => el.password); if (bad) return no(bad); }
    const password = newPassword(a.length, a.symbols !== false);
    P.remember(v, [password]);
    // (Changing a password: the one they have now too, from the Vault.)
    const cur = String(a.currentRef || "");
    if (cur) { const bad = refs.includes(cur) ? "that is not the right field" : await boxOn(v, cur, site, (el) => el.password); if (bad) return no(bad); }
    // (Kept first, then typed: a password that went into the form is never lost.)
    const got = await ask({ save: true, ...(cur ? { change: true } : {}), site, username, password });
    if (got.error) return no(got.error);
    if (cur) { P.remember(v, [String(got.current)]); let ok = false; try { ok = await typePassword(v, cur, site, String(got.current)); } catch { ok = false; } if (!ok) return { ...no("the field for the current password moved"), kept: true }; }
    for (const ref of refs) { let ok = false; try { ok = await typePassword(v, ref, site, password); } catch { ok = false; } if (!ok) return { ...no("the password field moved"), kept: true }; }
    return { ok: true };
  }
  async function pay(v, a) {
    const site = String(a.site || ""), refs = Object.fromEntries(PARTS.filter((k) => a.refs && typeof a.refs[k] === "string" && a.refs[k]).map((k) => [k, a.refs[k]]));
    if (!refs.number || P.hostOf(v.wc.getURL()) !== site) return no("the browser is not on " + (site || "the shop") + " any more");
    const via = await hostAt(v, refs.number), els = {};
    for (const [k, ref] of Object.entries(refs)) {
      const own = ["number", "exp", "month", "year", "cvc"].includes(k), bad = await boxOn(v, ref, own ? via : await hostAt(v, ref), (el) => { els[k] = el; return own ? el.card === k : !el.password && !["number", "cvc", "exp"].includes(el.card); });
      if (bad) return no(bad);
    }
    const c = await ask({ card: { ...(a.id ? { id: String(a.id) } : {}), site, order: String(a.order || ""), ...(a.account ? { account: String(a.account) } : {}) } });
    if (c.error) return no(c.error);
    const digits = String(c.number || "").replace(/\D/g, ""), month = Math.max(1, Math.min(12, Number(c.month) || 0)), year = String(c.year || ""), mm = String(month).padStart(2, "0"), yy = year.slice(-2);
    if (digits.length < 12) return no("the saved card could not be read");
    P.remember(v, [digits]);
    const of = { number: [digits], exp: [mm + "/" + yy], month: [mm, String(month), MONTHS[month - 1], MONTHS[month - 1].slice(0, 3), mm + " - " + MONTHS[month - 1]], year: els.year && els.year.tag === "select" ? [year, yy] : [year], cvc: [String(c.cvc || "").replace(/\D/g, "")], name: [String(c.name || "").slice(0, 100)], postal: [String(c.postal || "").slice(0, 12)] };
    for (const [k, ref] of Object.entries(refs)) {
      if (!of[k][0]) continue;
      const own = !["name", "postal"].includes(k);
      if ((own && (await hostAt(v, ref)) !== via) || P.hostOf(v.wc.getURL()) !== site) return no("the page moved on");
      const r = await P.inRef(v, ref, putJs(k, of[k], own));
      if (!r || !r.ok) return no("the card's " + k + " could not be filled in");
    }
    await P.settle(v);
    return { ok: true, label: String(c.label || "") };
  }
  const one = async (f, v, a) => { try { return await f(v, a); } catch (e) { return no((e && e.message) || e); } };
  return {
    describe,
    hide: async (v, ref) => { const r = await P.inRef(v, ref, HIDE_JS); return { ok: !!(r && r.ok) }; },
    /** `what`: signin, make or pay (the page's boxes), or edit (a nickname, hints or contact info: no page). */
    vault: async (v, a) => {
      const what = String((a && a.what) || "");
      if (what === "edit") { const { edit, contact, cardEdit } = a; const r = await vault(edit ? { edit } : contact ? { contact } : { cardEdit }).catch(() => null); return r && r.ok ? { ok: true, ...(r.login ? { login: r.login } : {}), ...(r.contact ? { contact: r.contact } : {}), ...(r.card ? { card: r.card } : {}) } : no((r && r.error) || "Coder's server did not answer"); }
      // (An order written down, or how it went: Coder's server's answer, which never holds a card or a password.)
      if (what === "purchase") { const r = await vault({ purchase: a.purchase }).catch(() => null); return r && typeof r === "object" ? r : { error: "Coder's server did not answer" }; }
      const f = { signin, make, pay }[what];
      return f ? one(f, v, a) : no("not something the app does");
    },
  };
}

module.exports = { makeGloopyPane, newPassword, ABOUT_JS, formJs, putJs, HIDE_JS };
