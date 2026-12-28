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
  // (A label's own words, never the choices of the list inside it.)
  const own = (l) => { if (!l.querySelector('select, input, textarea, button')) return l.innerText; const k = l.cloneNode(true); k.querySelectorAll('select, input, textarea, button, datalist, script, style').forEach((x) => x.remove()); return k.textContent; };
  const labels = c.labels ? [...c.labels].map(own).join(' ') : '';
  const w = (s) => (!s ? '' : s.nodeType === 3 ? s.textContent : s.nodeType === 1 && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(s.tagName) ? s.textContent : '');
  const beside = () => String(w(c.nextSibling) || w(c.previousSibling) || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
  const at = (k) => c.getAttribute(k) || '';
  const pick = () => /^(checkbox|radio)$/i.test(c.type) ? beside() : '';
  // (A calendar's arrow or a cross with no words: its class says what it is, so no card asks about "e8". 2026-12-28.)
  const classWords = (el) => (String(el.getAttribute('class') || '').split(/\\s+/).filter((x) => /^(?!css-|sc-)[a-z]{2,}(?:[-_]+[a-z]+)+$|^(?:close|next|prev|previous|menu|search)$/i.test(x)).pop() || '').replace(/[-_]+/g, ' ').slice(0, 60);
  const name = el !== c ? own(el) : field ? at('aria-label') || at('title') || labels || at('placeholder') || pick() || at('name') : at('aria-label') || at('title') || el.innerText || el.value || at('placeholder') || at('name') || at('alt') || classWords(el);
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
  const about = { name: String(name || '').replace(/\\s+/g, ' ').trim().slice(0, 120), tag: t.toLowerCase(), type: at('type').toLowerCase(), role: at('role'), password: t === 'INPUT' && c.type === 'password', card, ...(t === 'INPUT' && c.maxLength > 0 ? { most: c.maxLength } : {}), form: !!(c.form || c.closest('form')), formAction: String((c.form && c.form.action) || ''), href: String(el.href || ''), secure: window.isSecureContext === true };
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
/** A code's boxes: the field itself, or every one-character box beside it. All marked, so what they hold is never shown to Mate. */
const CODE_BOXES = "const c = el.tagName === 'LABEL' && el.control ? el.control : el, split = Number(c.maxLength) === 1, all = split ? [...(c.form || c.parentElement || document).querySelectorAll('input')].filter((i) => Number(i.maxLength) === 1) : [c];";
const CODE_BOXES_JS = CODE_BOXES + " all.forEach((i) => i.setAttribute('data-gloopy-secret', '')); return { n: all.length };";
const codeBoxJs = (k) => CODE_BOXES + " const b = all[" + Number(k) + "]; if (!b || b.disabled || b.readOnly) return {}; b.focus(); if (b.select) b.select(); return { ok: true };";
const HIDE_JS = "const c = el.tagName === 'LABEL' && el.control ? el.control : el; c.setAttribute('data-gloopy-secret', ''); return { ok: true };";
/** Puts text in a box that is still what it was said to be (`kind`: a card's part, or "user"), as typing would; a list gets the option. */
const putJs = (kind, tries, secret) => ABOUT + ` const kind = ${JSON.stringify(kind)}, tries = ${JSON.stringify(tries)};
  const ofCard = ['number', 'exp', 'month', 'year', 'cvc'].includes(kind);
  if (ofCard ? about.card !== kind : about.password || ['number', 'cvc', 'exp'].includes(about.card)) return { gone: true };
  if (c.matches(':disabled') || c.readOnly === true) return { no: true };
  if (${secret ? "true" : "false"}) c.setAttribute('data-gloopy-secret', '');
  if (t === 'SELECT') { const o = tries.map((x) => [...c.options].find((y) => y.value === x || y.text.trim() === x)).find(Boolean); if (!o) return { none: true }; c.value = o.value; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true }; }
  c.focus(); if (c.select) c.select();
  let ok = false; try { ok = document.execCommand('insertText', false, tries[0]); } catch { ok = false; }
  if (!ok || !c.value) { const P = t === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(c, tries[0]); c.dispatchEvent(new Event('input', { bubbles: true })); }
  c.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true };`;
// WHETHER A BOX THE PERSON WAS TO FILL IN HAS SOMETHING IN IT (2026-12-28), never what: "yes", "no", "part" (not enough for what it is),
// or "gone" (the page moved on). Mate's app asks it after Done, so an empty box is not taken for a filled one.
const FILLED_JS = (kind) => (kind === "code" ? CODE_BOXES : "const c = el.tagName === 'LABEL' && el.control ? el.control : el, all = [c];") + ` const kind = ${JSON.stringify(kind)};
  const r = c.getBoundingClientRect(); if (!c.isConnected || !r.width || !r.height) return { is: 'gone' };
  if (all.some((x) => !('value' in x))) return {};
  if (c.tagName === 'SELECT') { const o = c.selectedOptions[0]; return { is: o && !o.disabled && (/\\d/.test(o.value + o.text) || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(o.text.trim())) ? 'yes' : 'no' }; }
  const v = all.map((x) => String(x.value).trim()); if (v.every((x) => !x)) return { is: 'no' }; if (v.some((x) => !x)) return { is: 'part' };
  const n = v.join('').replace(/\\D/g, '').length, least = { number: 12, exp: 3, cvc: 3, month: 1, year: 2 }[kind] || 0;
  return { is: kind === 'code' ? (v.join('').length >= 3 ? 'yes' : 'part') : n >= least ? 'yes' : 'part' };`;
const SHOWS_JS = "const r = el.getBoundingClientRect(); return { password: el.tagName === 'INPUT' && el.type === 'password' && r.width > 0 && r.height > 0 };";

// MATE'S OWN STEPS ON A PAGE (2026-12-26), as its cloud browser does them (container/gloopy-browser.mjs). They were Coder's, which has
// other tools for the rest: Mate's Scroll moved nothing on a page that scrolls inside itself and still said "Scrolled", a date could not
// be typed, a switched-off button was "Clicked", a card number could be typed into a card field, and the button that sends an upload was
// never pressed. Each script runs in the page or in the frame the element is in.
const CARD_TOLD = "that is a payment card field: you never type card details. At a checkout the owner asked for, use pay: the card goes straight into the page, from their Vault or from them.";
const OFF_TOLD = "that is switched off on the page (disabled) for now: most often something else has to be filled in or chosen first.";
const Q = (x) => "\u201c" + String(x == null ? "" : x) + "\u201d";
/** Before a click: whether it is switched off, and what lies over its middle. */
const READY_JS = ABOUT + ` { const off = c.matches(':disabled') || el.getAttribute('aria-disabled') === 'true', r = el.getBoundingClientRect();
  let over = ''; const at = el.getRootNode().elementFromPoint ? el.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
  if (at && at !== el && !el.contains(at) && !at.contains(el) && !(c.labels && [...c.labels].some((l) => l.contains(at))) && !(at.shadowRoot)) over = String(at.getAttribute('aria-label') || at.innerText || at.tagName.toLowerCase()).replace(/\\s+/g, ' ').trim().slice(0, 80);
  return { name: about.name, tag: about.tag, type: about.type, role: about.role, card: about.card, off, over }; }`;
/** Text into a field: { set } when the page took it whole here, { type: true } when it is to be typed, or why not. */
const FIELD_JS = (text) => ABOUT + ` { const text = ${JSON.stringify(text)}, kind = t === 'INPUT' ? c.type : '';
  if (about.password) return { password: true }; if (['number', 'cvc', 'exp'].includes(about.card)) return { card: true };
  if (/^(checkbox|radio)$/.test(kind)) return { no: 'that is a box to tick, not one to type in: use click.' };
  if (kind === 'file') return { no: 'that is a field for a file: use upload.' };
  if (t === 'SELECT') return { no: 'that is a list: use select.' };
  if (!(t === 'INPUT' && !/^(submit|button|reset|image)$/.test(kind)) && t !== 'TEXTAREA' && !c.isContentEditable && !['textbox', 'searchbox', 'combobox', 'spinbutton'].includes(about.role)) return { no: "that is not a field to type in. Give the field's own number from the outline." };
  if (c.matches(':disabled')) return { off: true };
  if (c.readOnly === true || c.getAttribute('aria-readonly') === 'true') return { no: 'that field is read-only: nothing can be typed in it. If it opens a calendar or a list, click it and choose there.' };
  if (/^(date|time|month|week|datetime-local|color|range|number)$/.test(kind)) {
    const was = c.value, set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set, want = kind === 'color' ? text.trim().toLowerCase() : text.trim(); c.focus(); set.call(c, want);
    const same = kind === 'range' || kind === 'number' ? want === '' || (c.value !== '' && Number(c.value) === Number(want)) : want === '' ? true : c.value !== '' && c.value.slice(0, want.length) === want;
    if (!same) { const now = c.value; set.call(c, was); return { no: kind === 'number' ? 'that field takes only a number, in digits. Nothing was typed.' : kind === 'range' ? 'that slider takes only a number from ' + (c.min || 0) + ' to ' + (c.max || 100) + (c.step && c.step !== '1' ? ' in steps of ' + c.step : '') + '. Nothing was changed.' : 'that field takes only its own form of writing: a date as 2026-12-31, a time as 14:30, a month as 2026-12, a week as 2026-W53, a date and time as 2026-12-31T14:30, a colour as #2a2a2a. Nothing was typed.' }; }
    c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); return { set: true, name: about.name, tag: about.tag };
  }
  c.focus(); if ('value' in c && t !== 'BUTTON') { c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); } else { const g = getSelection(), k = document.createRange(); k.selectNodeContents(c); g.removeAllRanges(); g.addRange(k); }
  return { type: true, name: about.name, tag: about.tag }; }`;
const HOLDS_JS = "const c = el.tagName === 'LABEL' && el.control ? el.control : el; return { v: 'value' in c && c.tagName !== 'BUTTON' ? String(c.value) : null };";
/** A list's choice, by its words, however they are written, or its value; one of several is added. */
const SELECT_JS = (want) => ABOUT + ` { const want = ${JSON.stringify(want)}; if (t !== 'SELECT') return { no: "that is not a list of the page's own kind: click it to open it, then click the choice" };
  const one = (x) => String(x || '').replace(/\\s+/g, ' ').trim(), o = [...c.options], w = one(want), off = (x) => x.disabled || (x.parentElement.tagName === 'OPTGROUP' && x.parentElement.disabled), on = o.filter((x) => !off(x));
  if (c.matches(':disabled')) return { off: true };
  let hit = null; for (const f of [(x) => one(x.label) === w || one(x.text) === w, (x) => x.value === want, (x) => one(x.text).toLowerCase() === w.toLowerCase()]) { const m = o.filter(f); hit = m.find((x) => !off(x)) || m[0] || null; if (hit) break; }
  const there = ' It has: ' + on.slice(0, 25).map((x) => '\u201c' + one(x.text).slice(0, 40) + '\u201d').join(', ') + (on.length > 25 ? ' and ' + (on.length - 25) + ' more' : '');
  if (!hit || off(hit)) return { no: (hit ? 'that choice is switched off on the page now.' : 'there is no such choice in that list.') + there };
  if (c.multiple) hit.selected = true; else c.selectedIndex = hit.index;
  c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true }));
  return { ok: true, name: about.name, tag: about.tag, chosen: c.multiple ? [...c.selectedOptions].map((x) => one(x.text).slice(0, 60)).slice(0, 25) : null }; }`;
/** Most of a screen up or down, in whatever scrolls at the middle of the page; else the page; else the largest thing that can. */
const SCROLL_JS = (dy) => `(() => { const dy = ${dy}, page = document.scrollingElement || document.documentElement, H = innerHeight, W = innerWidth;
  const can = (e) => { if (e !== page && !/(auto|scroll|overlay)/.test(getComputedStyle(e).overflowY)) return false; return dy > 0 ? e.scrollTop + e.clientHeight < e.scrollHeight - 1 : e.scrollTop > 0; };
  const mid = document.elementFromPoint(W / 2, H / 2), list = []; for (let e = mid; e; e = e.parentElement || (e.getRootNode() && e.getRootNode().host)) list.push(e);
  list.push(page, ...[...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 100 && e.clientWidth > 100).sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth).slice(0, 20));
  for (const e of list) { if (!can(e)) continue; const was = e.scrollTop; e.scrollBy({ top: Math.sign(dy) * Math.min(Math.abs(dy), Math.max(100, (e === page ? H : e.clientHeight) - 60)), behavior: 'instant' }); if (e.scrollTop !== was) return { moved: true }; }
  return { moved: false, frame: !!(mid && /^I?FRAME$/.test(mid.tagName)) }; })()`;
/** The page's file field for a button that opens one: itself, its label's, one inside or beside it, or the page's only one. Its number. */
const FILE_JS = (prefix) => `const isFile = (x) => x && x.tagName === 'INPUT' && x.type === 'file'; let f = isFile(el) ? el : isFile(el.control) ? el.control : null;
  for (let n = el, i = 0; !f && n && i < 5; n = n.parentElement, i++) { const all = [...n.querySelectorAll('input[type=file]')]; if (all.length === 1) f = all[0]; else if (all.length) break; }
  if (!f) { const all = [...document.querySelectorAll('input[type=file]')]; if (all.length === 1) f = all[0]; }
  if (!f) return { none: true }; if (!f.dataset.cdref) f.dataset.cdref = ${JSON.stringify(prefix)} + 'e' + (window.__cdRefN = (window.__cdRefN || 0) + 1); return { ref: f.dataset.cdref };`;

/** `P`: the pane's own ways with a page, as makeGloopyPane's, and run(v, js), point(v, ref), mouse(v, x, y), hover, insert(v, text), wheel(v, dy), upload(v, ref, id), note(v, words), look(v, did), noPassword(v), wait(ms). */
function makeGloopySteps(P) {
  const gone = () => new Error("there is no element for that number on the page now: look again and use a number from the latest outline");
  const inRef = async (v, ref, js) => { const r = await P.inRef(v, ref, js); if (!r || r.missing) throw gone(); return r; };
  const words = (t) => { const s = String(t).replace(/\s+/g, " ").trim(); return Q(s.length > 60 ? s.slice(0, 60) + "\u2026" : s); };
  // (An element of no name is said by what it is, never by its number: gloopy-shop.mjs kindWords.)
  const called = (r) => {
    if (r.name) return Q(r.name);
    const t = r.tag || "", k = typeof r.type === "string" ? r.type : "", o = r.role || "";
    return o === "button" || t === "button" || /^(submit|button|reset|image)$/.test(k) ? "a button" : t === "a" || o === "link" ? "a link" : k === "checkbox" || /^(checkbox|switch)$/.test(o) ? "a checkbox" : k === "radio" || o === "radio" ? "a choice" : t === "select" || /^(combobox|listbox)$/.test(o) ? "a list" : /^(input|textarea)$/.test(t) || o === "textbox" ? "a field" : t === "img" || o === "img" ? "a picture" : "a part of the page";
  };
  async function click(v, ref) {
    const p = await P.point(v, ref), r = await inRef(v, ref, READY_JS);
    if (r.off) throw new Error(OFF_TOLD);
    if (r.over) P.note(v, "Something else (" + Q(r.over) + ") lies over that spot, so the click may have gone to it: look whether it did what you meant.");
    await P.mouse(v, p.x, p.y);
    return called(r);
  }
  return {
    click: async (v, a) => P.look(v, "Clicked " + (await click(v, a.ref))),
    hover: async (v, a) => { const p = await P.point(v, a.ref), r = await inRef(v, a.ref, ABOUT_JS); await P.hover(v, p.x, p.y); return P.look(v, "Hovered over " + called(r)); },
    async type(v, a) {
      if (typeof a.text !== "string") throw new Error("give text: what to type");
      const at = /^f\d+e/.test(a.ref) ? await P.point(v, a.ref) : null, r = await inRef(v, a.ref, FIELD_JS(a.text));
      if (r.password) await P.passwordTold();
      if (r.card) throw new Error(CARD_TOLD);
      if (r.off) throw new Error(OFF_TOLD);
      if (r.no) throw new Error(r.no);
      if (r.type) {
        // (A field in a frame is clicked first: a frame of another site can't take the focus by itself.)
        if (at) { await P.mouse(v, at.x, at.y); await inRef(v, a.ref, FIELD_JS(a.text)); }
        await P.noPassword(v);
        if (a.text) await P.insert(v, a.text); else await P.press(v, "Delete");
        const got = await P.inRef(v, a.ref, HOLDS_JS).catch(() => null), n = got && typeof got.v === "string" ? got.v.length : -1;
        if (n >= 0 && n < a.text.length && a.text.startsWith(got.v)) P.note(v, n ? "The field took only the first " + n + " of the " + a.text.length + " characters: that is the most it holds." : "The field kept nothing of what was typed.");
      }
      if (a.submit === true) await P.press(v, "Enter");
      return P.look(v, "Typed " + words(a.text) + " into " + called(r) + (a.submit === true ? " and pressed Enter" : ""));
    },
    async select(v, a) {
      const r = await inRef(v, a.ref, SELECT_JS(String(a.option == null ? "" : a.option)));
      if (r.off) throw new Error(OFF_TOLD);
      if (r.no) throw new Error(r.no);
      if (r.chosen) P.note(v, "This list takes several. Chosen now: " + r.chosen.map(Q).join(", ") + ". To have only one, click that one.");
      return P.look(v, "Chose " + Q(a.option) + " in " + called(r));
    },
    async scroll(v, a) {
      const up = a.direction === "up", r = await P.run(v, SCROLL_JS(up ? -700 : 700)).catch(() => null);
      if (r && r.moved) await P.wait(150);
      else if (r && r.frame) await P.wheel(v, up ? 1 : -1);
      else P.note(v, "Nothing scrolled: this is " + (up ? "the top" : "the end") + " of the page, or the page doesn't scroll.");
      return P.look(v, "Scrolled " + (up ? "up" : "down"));
    },
    async upload(v, a) {
      const r = await inRef(v, a.ref, FILE_JS((/^f\d+/.exec(String(a.ref)) || [""])[0]));
      if (r.none) throw new Error("that opens no field for a file on this page: give the number of the page's file field or its upload button (some pages show it only after a click)");
      const seen = await P.upload(v, r.ref, String(a.staged || ""), String(a.at || ""));
      if (!a.submit_ref) return seen;
      const name = await click(v, String(a.submit_ref));
      return P.look(v, "Uploaded " + String(a.name || "the file") + " and clicked " + name);
    },
  };
}

/** A page's own tools for AI agents, as the browser tells of them: container/gloopy-sitetools.mjs, word for word (it says how). */
function trackSiteTools({ send, on }) {
  const tools = new Map(), waiting = new Map(), early = new Map(), nonce = Math.random().toString(36).slice(2, 10);
  let main = "", visit = 0, ids = new Map();
  const take = (t) => {
    if (!t || t.frameId !== main || typeof t.name !== "string" || (tools.size >= 40 && !tools.has(t.name))) return;
    const a = t.annotations || {};
    if (a.debugging === true) return;
    let schema = null, big = false;
    try { const s = JSON.stringify(t.inputSchema || {}); if (s.length <= 20000) schema = JSON.parse(s); else big = true; } catch { big = true; }
    const def = { name: t.name, description: String(t.description || "").slice(0, 2000), schema, ...(big ? { big } : {}), ...(a.readOnly === true ? { readOnly: true } : {}), ...(a.consequential === true ? { consequential: true } : {}), ...(t.backendNodeId ? { form: true, sends: a.autosubmit === true } : {}) };
    const key = JSON.stringify(def);
    if (!ids.has(key)) ids.set(key, ids.size + 1);
    tools.set(t.name, { ...def, pin: nonce + "." + visit + "." + ids.get(key), id: t.toolId || "" });
  };
  on((method, p) => {
    if (method === "Page.frameNavigated" && p.frame && !p.frame.parentId) { main = p.frame.id; visit++; tools.clear(); ids = new Map(); for (const w of [...waiting.values()]) w({ moved: true }); }
    else if (method === "WebMCP.toolsAdded") for (const t of p.tools || []) take(t);
    else if (method === "WebMCP.toolsRemoved") for (const t of p.tools || []) { const was = tools.get(t.name); if (was && t.frameId === main && (!t.toolId || !was.id || t.toolId === was.id)) tools.delete(t.name); }
    else if (method === "WebMCP.toolResponded") { const w = waiting.get(p.invocationId); if (w) w(p); else { if (early.size > 20) early.clear(); early.set(p.invocationId, p); } }
  });
  const ready = (async () => {
    try {
      await send("Page.enable");
      const tree = await send("Page.getFrameTree");
      main = tree.frameTree.frame.id;
      await send("WebMCP.enable");
      return true;
    } catch { return false; }
  })();
  const running = new Set();
  return {
    ready,
    list: () => [...tools.values()].map(({ id: _id, ...t }) => t),
    // → { output } (as JSON) | { failed } | { moved } | { filled } (a form's fields are filled in, and it is the page's button that sends it) |
    //   { late } | { stopped } | { changed }
    async call(pin, input, ms) {
      const t = [...tools.values()].find((x) => x.pin === pin);
      if (!t) return { changed: true };
      const at = visit, fills = t.form === true && t.sends !== true;
      const { invocationId: id } = await send("WebMCP.invokeTool", { frameId: main, input, ...(t.id ? { toolId: t.id } : { toolName: t.name }) });
      const cancel = () => send("WebMCP.cancelInvocation", { invocationId: id }).catch(() => {});
      running.add(id);
      let timer = null;
      try {
        const now = tools.get(t.name);
        // (By its name alone, in a browser without tool ids: it may have been another one's by then.)
        if (!t.id && visit === at && (!now || now.pin !== pin)) { cancel(); return { changed: true, ran: true }; }
        const r = early.get(id) || (visit !== at ? { moved: true } : await new Promise((ok) => { waiting.set(id, ok); timer = setTimeout(() => ok({ late: true }), fills ? Math.min(ms, 1500) : ms); }));
        if (r.late && fills) return { filled: true };
        if (r.late) { cancel(); return { late: true }; }
        if (r.moved || r.stopped) return r;
        if (r.status === "Completed") return { output: (JSON.stringify(r.output) || "null").slice(0, 100000) };
        return { failed: String(r.errorText || (r.exception && (r.exception.description || r.exception.value)) || (r.status === "Canceled" ? "it was cancelled" : "")).split("\n")[0].slice(0, 300) || "no reason given" };
      } finally { clearTimeout(timer); waiting.delete(id); early.delete(id); running.delete(id); }
    },
    /** The owner's Stop: what is running is told to end. */
    stop() { for (const id of running) { send("WebMCP.cancelInvocation", { invocationId: id }).catch(() => {}); const w = waiting.get(id); if (w) w({ stopped: true }); } },
  };
}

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
  /** A code the site emailed, found by Mate's app (container/gloopy-codes.mjs): typed into its box, or one character in each when it is split, and sent. */
  async function code(v, a) {
    const site = String(a.site || ""), ref = String(a.codeRef || ""), submit = String(a.submitRef || ""), text = String(a.code || "").replace(/\s+/g, "");
    if (!/^[A-Za-z0-9-]{3,16}$/.test(text)) return no("no code was given");
    const bad = await boxOn(v, ref, site, (el) => ["input", "textarea"].includes(el.tag) && !el.card && !/^(checkbox|radio|file|hidden|submit|button|reset|image|range|color)$/.test(el.type)); if (bad) return no(bad);
    // (Hidden before it is typed, so no look at the page ever has it.)
    P.remember(v, [text]);
    const boxes = await P.inRef(v, ref, CODE_BOXES_JS); if (!boxes || !boxes.n) return no("the code field moved");
    for (const [k, t] of boxes.n > 1 ? [...text.replace(/-/g, "")].slice(0, boxes.n).entries() : [[0, text]]) {
      const at = await P.inRef(v, ref, codeBoxJs(k)); if (!at || !at.ok) return no("the code field moved");
      await P.insert(v, t);
    }
    if (submit) await P.click(v, submit); else await P.press(v, "Enter");
    await P.settle(v);
    return { ok: true, url: v.wc.getURL(), title: v.wc.getTitle() };
  }
  const one = async (f, v, a) => { try { return await f(v, a); } catch (e) { return no((e && e.message) || e); } };
  return {
    describe,
    hide: async (v, ref) => { const r = await P.inRef(v, ref, HIDE_JS); return { ok: !!(r && r.ok) }; },
    /** `refs`: { kind: ref } → { is: { kind: "yes" | "no" | "part" | "gone" | "unknown" } }: only whether something is in each, never what. */
    filled: async (v, refs) => {
      const is = {};
      for (const [k, ref] of Object.entries(refs && typeof refs === "object" ? refs : {}).slice(0, 8)) { const r = await P.inRef(v, String(ref), FILLED_JS(k)).catch(() => null); is[k] = !r ? "unknown" : r.missing ? "gone" : ["yes", "no", "part", "gone"].includes(r.is) ? r.is : "unknown"; }
      return { is };
    },
    /** `what`: signin, make, pay or code (the page's boxes), or edit (a nickname, hints or contact info: no page). */
    vault: async (v, a) => {
      const what = String((a && a.what) || "");
      if (what === "edit") { const { edit, contact, cardEdit } = a; const r = await vault(edit ? { edit } : contact ? { contact } : { cardEdit }).catch(() => null); return r && r.ok ? { ok: true, ...(r.login ? { login: r.login } : {}), ...(r.contact ? { contact: r.contact } : {}), ...(r.card ? { card: r.card } : {}) } : no((r && r.error) || "Coder's server did not answer"); }
      // (An order written down, or how it went: Coder's server's answer, which never holds a card or a password.)
      if (what === "purchase") { const r = await vault({ purchase: a.purchase }).catch(() => null); return r && typeof r === "object" ? r : { error: "Coder's server did not answer" }; }
      const f = { signin, make, pay, code }[what];
      return f ? one(f, v, a) : no("not something the app does");
    },
  };
}

module.exports = { FILLED_JS, makeGloopyPane, makeGloopySteps, trackSiteTools, CARD_TOLD, newPassword, ABOUT_JS, formJs, putJs, HIDE_JS };
