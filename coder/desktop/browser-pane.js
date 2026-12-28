// THE BROWSER PANE (2026-12-03; the reference app's desktop docs, "Preview your app"): a local chat's running app, shown in a
// pane inside the main window, beside the chat. You use it yourself, and Coder uses it with its browser tools (navigate,
// read_page, find, computer, form_input, javascript_tool, read_console_messages, read_network_requests…), the same ones its
// cloud browser answers (container/coder-chrome.mjs), here answered by this pane: each chat's own tabs (2026-12-17, a web
// view each), in its own partition (no bridge to this app, its own cookies), the selected tab placed where the page draws the pane.
// Nothing here listens on a port (owner rule): the agent's runner asks over its IPC channel (local.js onBrowser).
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const makeSecrets = require("./browser-secrets.js");

// PASSWORDS AND CARDS KEPT OUT OF WHAT CODER SEES (2026-12-17, the owner: covered in every picture Coder takes of the
// Browser pane, as the paused cloud browser covers card fields, container/gloopy-browser.mjs cardMasks; password boxes too).
// A page's card fields, by the words payment forms give them: the same list as gloopy-browser.mjs's CARD_FIELDS.
const CARD_FIELDS = ['input[autocomplete~="cc-number" i]', 'input[autocomplete~="cc-csc" i]', 'input[autocomplete~="cc-exp" i]', 'input[autocomplete~="cc-exp-month" i]', 'input[autocomplete~="cc-exp-year" i]', 'input[name*="cardnumber" i]', 'input[name*="card-number" i]', 'input[name*="card_number" i]', 'input[name*="ccnumber" i]', 'input[name*="cc-number" i]', 'input[name*="cvc" i]', 'input[name*="cvv" i]', 'input[name*="securitycode" i]', 'input[name*="security_code" i]', 'input[name*="verification_value" i]', 'input[id*="cardnumber" i]', 'input[id*="card-number" i]', 'input[id*="card_number" i]', 'input[id*="cvc" i]', 'input[id*="cvv" i]', 'input[data-fieldtype^="encrypted" i]', "[data-gloopy-card]"].join(", ");
// What is covered in a picture: password fields, card fields, and anything a page marks secret.
const MASK_FIELDS = "input[type=password i], " + CARD_FIELDS + ", [data-gloopy-secret]";
/** What a card field holds, and a card number in a page's text, as Coder is shown them (gloopy-browser.mjs's BLANKED). */
const BLANKED = "\u2022\u2022\u2022\u2022\u2022\u2022";
/** Where a text shows a card number, however it is spaced: 13 to 19 digits (in groups split by spaces or dashes) that pass
 *  the card numbers' Luhn check. → [[start, end], …]. Self-contained: it also runs in the page (MASK_JS). */
function cardSpans(text) {
  const t = String(text == null ? "" : text), out = [];
  const luhn = (d) => { let s = 0; for (let i = 0; i < d.length; i++) { let n = d.charCodeAt(d.length - 1 - i) - 48; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; };
  const run = /(?:\d[ \u00a0-]{0,3}){12,}\d/g;
  let m;
  while ((m = run.exec(t))) {
    const groups = [], g = /\d+/g;
    let x;
    while ((x = g.exec(m[0]))) groups.push([m.index + x.index, m.index + x.index + x[0].length, x[0]]);
    // (The longest groups in a row that make a card number: "Order 12 4242 4242 4242 4242" covers the card, not the 12.)
    for (let i = 0; i < groups.length;) {
      let j = groups.length - 1;
      for (; j >= i; j--) { const d = groups.slice(i, j + 1).map((q) => q[2]).join(""); if (d.length >= 13 && d.length <= 19 && luhn(d)) break; }
      if (j >= i) { out.push([groups[i][0], groups[j][1]]); i = j + 1; } else i++;
    }
  }
  return out;
}
/** A text with each card number in it blanked. */
function redactCardText(text) {
  let t = String(text == null ? "" : text);
  for (const [a, b] of cardSpans(t).reverse()) t = t.slice(0, a) + BLANKED + t.slice(b);
  return t;
}
/** The same for a script's answer and the console (2026-12-22): only what starts as a card's number does, 14 digits or more, so a time
 *  in milliseconds or an id that happens to pass the check stays. */
function redactCardNumbers(text) {
  let t = String(text == null ? "" : text);
  for (const [a, b] of cardSpans(t).reverse()) { const d = t.slice(a, b).replace(/\D/g, ""); if (d.length >= 14 && /^(?:3[0-9]|[456]|2[2-7])/.test(d)) t = t.slice(0, a) + BLANKED + t.slice(b); }
  return t;
}
// (In the page: a password or card field, whose value is never read out.)
const SECRET_JS = "((el) => { try { return (el.tagName === 'INPUT' && String(el.getAttribute('type') || '').toLowerCase() === 'password') || el.matches(" + JSON.stringify(MASK_FIELDS) + "); } catch { return false; } })";
// A secret field's name: its label or placeholder, else what kind of card field it is (its autocomplete, name or id).
const SECRET_NAME_JS = "((el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] ? el.labels[0].innerText : '') || el.getAttribute('placeholder') || (String(el.getAttribute('type') || '').toLowerCase() === 'password' ? 'password' : ('card field ' + (el.getAttribute('autocomplete') || el.getAttribute('name') || el.id || '')).trim())).replace(/\\s+/g, ' ').trim().slice(0, 120))";

// WHERE THE SECRETS ARE ON SCREEN (for the grey boxes): in CSS pixels of the pane's page, from its top left corner. Password
// fields, card fields and [data-gloopy-secret], a field whose value is a card number, and text that shows one (a run in one
// text node, by its own boxes; a number split over several elements, by the smallest element that holds it whole); in
// open shadow roots and same-origin frames too (2026-12-22, BR13). Hidden and zero-size ones are skipped. A frame of another site can't be
// looked into from here: `far` says where each is, by its path (the window's own frame numbers, from the top), and secretBoxes
// asks that frame itself. → { w, h, boxes: [{ x, y, w, h }], far: [{ path, x, y, w, h, kx, ky }] }.
const MASK_JS = `(() => {
  const SEL = ${JSON.stringify(MASK_FIELDS)};
  const cardSpans = ${cardSpans.toString()};
  const SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/;
  const out = [];
  const shown = (el, r) => { if (!(r.width > 0 && r.height > 0)) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none'; };
  const add = (r, ox, oy) => { if (r.width > 0 && r.height > 0 && out.length < 500) out.push({ x: r.left + ox, y: r.top + oy, w: r.width, h: r.height }); };
  const far = [];
  const scan = (root, ox, oy, depth, path) => {
    if (!root || depth > 8) return;
    const doc = root.nodeType === 9 ? root : root.ownerDocument;
    for (const el of root.querySelectorAll(SEL)) { const r = el.getBoundingClientRect(); if (shown(el, r)) add(r, ox, oy); }
    for (const el of root.querySelectorAll('input, textarea')) { if (el.value && cardSpans(el.value).length) { const r = el.getBoundingClientRect(); if (shown(el, r)) add(r, ox, oy); } }
    const body = root === doc ? doc.body : root;
    if (body) {
      const tw = doc.createTreeWalker(body, 4);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const p = n.parentElement, t = n.textContent || '';
        if (!p || SKIP.test(p.tagName) || t.length < 13) continue;
        for (const [a, b] of cardSpans(t)) { const rg = doc.createRange(); rg.setStart(n, a); rg.setEnd(n, b); for (const r of rg.getClientRects()) add(r, ox, oy); }
      }
      for (const el of body.querySelectorAll('*')) {
        if (el.shadowRoot) scan(el.shadowRoot, ox, oy, depth + 1, path);
        if (!el.firstElementChild || SKIP.test(el.tagName)) continue;
        const t = el.textContent || '';
        if (t.length < 13 || t.length > 400 || !cardSpans(t).length) continue;
        if ([...el.childNodes].some((c) => cardSpans(c.textContent || '').length)) continue;
        const r = el.getBoundingClientRect(); if (shown(el, r)) add(r, ox, oy);
      }
    }
    for (const f of root.querySelectorAll('iframe, frame')) {
      let d = null; try { d = f.contentDocument; } catch { d = null; }
      const r = f.getBoundingClientRect();
      if (!shown(f, r)) continue;
      const W = doc.defaultView; let at = -1; for (let i = 0; W && i < W.length; i++) if (W[i] === f.contentWindow) { at = i; break; }
      if (d) scan(d, ox + r.left + f.clientLeft, oy + r.top + f.clientTop, depth + 1, [...path, at]);
      else if (far.length < 60) far.push({ path: [...path, at].join('.'), x: r.left + ox, y: r.top + oy, w: r.width, h: r.height, kx: f.offsetWidth > 0 ? r.width / f.offsetWidth : 1, ky: f.offsetHeight > 0 ? r.height / f.offsetHeight : 1, bx: f.clientLeft, by: f.clientTop });
    }
  };
  scan(document, 0, 0, 0, []);
  return { w: innerWidth, h: innerHeight, boxes: out, far };
})()`;
// (In a frame of another site: which one it is, as its parents number it, with what it holds to cover.)
const FRAME_MASK_JS = `(() => { const path = []; for (let w = window; w !== w.parent && path.length < 9; w = w.parent) { let at = -1; for (let i = 0; i < w.parent.length; i++) if (w.parent[i] === w) { at = i; break; } path.unshift(at); } return { path, mask: ${MASK_JS} }; })()`;
/**
 * The boxes to cover inside frames of another site (2026-12-22, BR13: most card forms are such a frame). `far`: where they are on the
 * page (MASK_JS); `said`: what each frame answered (FRAME_MASK_JS, null when it didn't). A frame nobody answered for is covered whole.
 */
function farBoxes(far, said) {
  const boxes = [], places = [];
  const list = (said || []).filter((r) => r && Array.isArray(r.path) && r.mask && Array.isArray(r.mask.boxes)), silent = (said || []).length - list.length;
  // (A frame inside shadow DOM has no number, -1: which one an answer is about can't be told, so if any of them holds something to
  // cover, or one didn't answer, every such frame is covered.)
  const loose = (path) => path.includes(-1), holds = (r) => r.mask.boxes.length > 0 || (r.mask.far || []).length > 0;
  const looseBad = list.some((r) => loose(r.path) && holds(r));
  const looseGood = list.filter((r) => loose(r.path) && !holds(r)).length;
  for (const f of far || []) places.push({ ...f, told: false });
  for (const r of list.filter((x) => !loose(x.path)).sort((a, b) => a.path.length - b.path.length)) {
    const key = r.path.join("."), p = places.find((x) => x.path === key);
    if (!p) continue;
    p.told = true;
    const ox = p.x + (p.bx || 0) * p.kx, oy = p.y + (p.by || 0) * p.ky;
    for (const b of r.mask.boxes) {
      const x = Math.max(p.x, ox + b.x * p.kx), y = Math.max(p.y, oy + b.y * p.ky), x1 = Math.min(p.x + p.w, ox + (b.x + b.w) * p.kx), y1 = Math.min(p.y + p.h, oy + (b.y + b.h) * p.ky);
      if (x1 > x && y1 > y) boxes.push({ x, y, w: x1 - x, h: y1 - y });
    }
    for (const f of r.mask.far || []) places.push({ ...f, path: key + "." + f.path, x: ox + f.x * p.kx, y: oy + f.y * p.ky, w: f.w * p.kx, h: f.h * p.ky, kx: f.kx * p.kx, ky: f.ky * p.ky, told: false });
  }
  const unnumbered = places.filter((p) => p.path.split(".").includes("-1"));
  const looseFine = !looseBad && !silent && looseGood >= unnumbered.length;
  for (const p of places) if (!p.told && !(looseFine && unnumbered.includes(p))) boxes.push({ x: p.x, y: p.y, w: p.w, h: p.h });
  return boxes;
}
// THE GREY BOXES, painted on the picture's own pixels (the page the person sees is never touched): #9ca3af, as the cloud
// browser's maskColor. A bitmap is BGRA, 4 bytes a pixel. `boxes` are in the picture's pixels. → how many boxes it painted.
const MASK_BGRA = [0xaf, 0xa3, 0x9c, 0xff];
function paintBoxes(buf, width, height, boxes) {
  let n = 0;
  for (const b of boxes || []) {
    const x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y)), x1 = Math.min(width, Math.ceil(b.x + b.w)), y1 = Math.min(height, Math.ceil(b.y + b.h));
    if (!(x1 > x0 && y1 > y0)) continue;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * width + x) * 4; buf[i] = MASK_BGRA[0]; buf[i + 1] = MASK_BGRA[1]; buf[i + 2] = MASK_BGRA[2]; buf[i + 3] = MASK_BGRA[3]; }
    n++;
  }
  return n;
}
/** Boxes in the page's CSS pixels → the picture's pixels, for a picture of `frame` ({ x, y, w, h }: the part of the page it
 *  shows, in CSS pixels: the whole view, or a zoom's region) that is `size` pixels big; 2 CSS pixels more on each side. */
function pictureBoxes(boxes, frame, size, pad = 2) {
  if (!frame || !(frame.w > 0) || !(frame.h > 0) || !size || !(size.width > 0) || !(size.height > 0)) return [];
  const kx = size.width / frame.w, ky = size.height / frame.h;
  return (boxes || []).filter((b) => b && [b.x, b.y, b.w, b.h].every(Number.isFinite)).map((b) => ({ x: (b.x - pad - frame.x) * kx, y: (b.y - pad - frame.y) * ky, w: (b.w + 2 * pad) * kx, h: (b.h + 2 * pad) * ky }))
    .filter((b) => b.x < size.width && b.y < size.height && b.x + b.w > 0 && b.y + b.h > 0);
}
/** The picture with the boxes painted grey (`ni`: Electron's nativeImage). No boxes on it: the picture as it was. Throws
 *  when they can't be painted, so a picture with a secret on it is never sent. A picture's pixels come from a plain copy
 *  (one representation, through PNG), so a high-density screen's capture is painted at its own pixel size. */
function maskPicture(img, boxes, frame, ni) {
  if (!img || !boxes || !boxes.length) return img;
  if (!ni || typeof ni.createFromBuffer !== "function" || typeof ni.createFromBitmap !== "function") throw new Error("no way to cover the secret fields");
  const flat = typeof img.toPNG === "function" ? ni.createFromBuffer(img.toPNG()) : img;
  const size = flat.getSize();
  const px = pictureBoxes(boxes, frame, size);
  if (!px.length) return img;
  const buf = Buffer.from(flat.toBitmap());
  if (buf.length !== size.width * size.height * 4) throw new Error("the picture's pixels could not be read");
  paintBoxes(buf, size.width, size.height, px);
  const out = ni.createFromBitmap(buf, { width: size.width, height: size.height });
  if (!out || (typeof out.isEmpty === "function" && out.isEmpty())) throw new Error("the covered picture came out empty");
  return out;
}
const nativeImg = () => { try { const e = require("electron"); return e && typeof e === "object" ? e.nativeImage : null; } catch { return null; } };

// SHADOW DOM (2026-12-22, BR10): a component's own part of the page is not in document.querySelector, children or innerText, so
// every look goes through these: an element's rendered children (its shadow tree's, a slot's own), and a search through all trees.
const DEEP_JS = `
  const nodesOf = (el) => { if (el.shadowRoot) return [...el.shadowRoot.childNodes]; if (el.tagName === 'SLOT') { const a = el.assignedNodes(); if (a.length) return a; } return [...el.childNodes]; };
  const kidsOf = (el) => nodesOf(el).filter((x) => x.nodeType === 1);
  const findDeep = (root, sel) => { const h = root.querySelector(sel); if (h) return h; for (const x of root.querySelectorAll('*')) if (x.shadowRoot) { const y = findDeep(x.shadowRoot, sel); if (y) return y; } return null; };
  const allDeep = (root, sel, out = []) => { for (const x of root.querySelectorAll('*')) { if (x.matches(sel)) out.push(x); if (x.shadowRoot) allDeep(x.shadowRoot, sel, out); } return out; };
  const frameNo = (el) => { try { for (let i = 0; i < window.length; i++) if (window[i] === el.contentWindow) return i; } catch { /* gone */ } return -1; };`;
// THE PAGE AS AN OUTLINE, with refs (e5) the steps take, as the cloud browser's (Playwright's "ai" outline: `- button "Go"
// [ref=e5]`). Runs in the page; whatever is in a password field is never put in it, and a card field's value shows as
// •••••• (card numbers in the page's text are blanked after: redactCardText).
// `prefix`: a frame's refs begin with its own number ("f1e5"). `frames`: each frame is a line the pane then fills in (FRAME_MARK
// and its number among the page's frames). `max`: the most characters.
const MATE_OUTLINE = 10500, OUTLINE_MAX = 20000, OUTLINE_FULL = 2000000, FRAME_OUTLINE_MAX = 6000, FRAME_MARK = "\u0001";
// `near` (Mate's, 2026-12-26): of a page longer than that, the part in view and what is around it, with the lines left out said; from the
// top, the rest of a long page never had a number to click, however far it was scrolled.
const outlineJs = ({ prefix = "", frames = false, max = OUTLINE_MAX, near = false } = {}) => `(() => {
  const MAX = ${near ? 1500000 : Number(max)}; let n = 0, size = 0, here = null; const out = [], rows = [];
  const put = (l) => { out.push(l); size += l.length + 1; ${near ? "if (here) { const b = here.getBoundingClientRect(); rows.push({ l, d: /^ */.exec(l)[0].length, seen: b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth, on: false }); }" : ""} };
  ${DEEP_JS}
  const secret = ${SECRET_JS}, secretName = ${SECRET_NAME_JS}, cardSpans = ${cardSpans.toString()};
  // (A card number split over several elements, "4111" "1111" …: one line of the element's words, blanked after.)
  const split = (el) => { if (!el.firstElementChild) return false; const t = el.textContent || ''; return t.length >= 13 && t.length <= 400 && cardSpans(t).length > 0 && ![...el.childNodes].some((x) => cardSpans(x.textContent || '').length); };
  const vis = (el) => { const s = getComputedStyle(el); if (s.display === 'contents') return true; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const words = (el) => nodesOf(el).map((x) => (x.nodeType === 3 ? x.textContent : x.nodeType === 1 && !['SCRIPT', 'STYLE'].includes(x.tagName) ? words(x) : '')).join(' ');
  const nm = (el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] ? el.labels[0].innerText : '') || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder') || el.innerText || (el.tagName === 'INPUT' ? '' : words(el).trim()) || el.value || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
  const role = (el) => {
    const r = el.getAttribute('role'); if (r) return r;
    const t = el.tagName.toLowerCase(), ty = (el.getAttribute('type') || '').toLowerCase();
    if (t === 'a' && el.hasAttribute('href')) return 'link';
    if (t === 'button' || (t === 'input' && ['submit', 'button', 'reset'].includes(ty))) return 'button';
    if (t === 'input' && ty === 'checkbox') return 'checkbox';
    if (t === 'input' && ty === 'radio') return 'radio';
    if (t === 'input' && ty === 'search') return 'searchbox';
    if (t === 'input' && ty !== 'hidden' && ty !== 'file') return 'textbox';
    if (t === 'input' && ty === 'file') return 'button';
    if (t === 'textarea') return 'textbox';
    if (t === 'select') return 'combobox';
    if (/^h[1-6]$/.test(t)) return 'heading';
    if (t === 'img') return 'img';
    return '';
  };
  const ref = (el) => { if (!el.dataset.cdref) el.dataset.cdref = '${prefix}e' + (++window.__cdRefN || (window.__cdRefN = 1)); return el.dataset.cdref; };
  // WHAT IS PRESSED THOUGH IT IS NO BUTTON (2026-12-28): a calendar's days and arrows are often plain words with a hand for a pointer, and
  // had no number to press. As the cloud browser's: "generic", the outermost one only. With no words, its class says what it is.
  // (Not inside a button or a link, nor a field's label: the field has its own. A label of a field that isn't drawn is all there is to press.)
  const classWords = (el) => (String(el.getAttribute('class') || '').split(/\\s+/).filter((x) => /^(?!css-|sc-)[a-z]{2,}(?:[-_]+[a-z]+)+$|^(?:close|next|prev|previous|menu|search)$/i.test(x)).pop() || '').replace(/[-_]+/g, ' ').slice(0, 60);
  const hand = (el) => !!el && getComputedStyle(el).cursor === 'pointer';
  // (A WORD THAT OPENS A MENU WHEN THE MOUSE IS ON IT, 2026-12-28: plain words with the menu hidden inside, or words Tab stops at. No number,
  // so Mate could not hover it. The cloud browser numbers them.)
  const opens = (el) => [...el.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()) && !el.closest('a[href], button, summary, label, [role=button], [role=link]') && ((el.hasAttribute('tabindex') && el.tabIndex >= 0) || [...el.children].some((c) => ['UL', 'OL', 'DIV', 'NAV', 'SECTION'].includes(c.tagName) && !vis(c) && c.textContent.trim()));
  const press = (el) => hand(el) && !hand(el.parentElement) && !el.closest('a[href], button, summary, [role=button], [role=link]') && !(el.tagName === 'LABEL' && !(el.control && !vis(el.control)));
  const walk = (el, depth) => {
    for (const c of kidsOf(el)) {
      if (size > MAX) return;
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(c.tagName) || !vis(c)) continue;
      const pad = '  '.repeat(depth); here = c;
      if (${frames ? "true" : "false"} && (c.tagName === 'IFRAME' || c.tagName === 'FRAME')) { put(pad + '- iframe "' + String(c.getAttribute('title') || c.getAttribute('aria-label') || c.getAttribute('name') || '').replace(/\\s+/g, ' ').replace(/"/g, "'").trim().slice(0, 120) + '" ' + '\u0001' + frameNo(c) + '\u0001'); continue; }
      const r = role(c);
      if (r) {
        n++;
        const pw = c.tagName === 'INPUT' && (c.getAttribute('type') || '').toLowerCase() === 'password', sec = secret(c);
        let line = pad + '- ' + r + ' "' + (pw ? (c.getAttribute('aria-label') || c.getAttribute('placeholder') || 'password') : sec ? secretName(c) : nm(c) || (r === 'button' ? classWords(c) : '')).replace(/"/g, "'") + '"';
        if (r === 'heading') line += ' [level=' + (/^H[1-6]$/.test(c.tagName) ? c.tagName[1] : c.getAttribute('aria-level') || '2') + ']';
        if (r === 'checkbox' || r === 'radio' || r === 'switch') line += c.checked || (c.checked === undefined && c.getAttribute('aria-checked') === 'true') ? ' [checked]' : '';
        if (c.matches(':disabled') || c.getAttribute('aria-disabled') === 'true') line += ' [disabled]';
        if (c.readOnly === true && (r === 'textbox' || r === 'searchbox')) line += ' [readonly]';
        line += ' [ref=' + ref(c) + ']';
        if (r === 'textbox' || r === 'searchbox') { const v = pw ? '' : String(c.value || ''); if (v) line += ': ' + (sec ? ${JSON.stringify(BLANKED)} : v.slice(0, 200)); }
        // (A menu's chosen option, or a list's several, apart from the options it holds.)
        if (c.tagName === 'SELECT') { const v = [...c.selectedOptions].map((o) => (o.label || o.text || o.value).replace(/\\s+/g, ' ').trim()).filter(Boolean).join(', '); if (v) line += ': ' + (sec ? ${JSON.stringify(BLANKED)} : v.slice(0, 200)); }
        if (r === 'link') line += '\\n' + pad + '  - /url: ' + c.getAttribute('href');
        put(line);
        if (r === 'heading' || r === 'button' || r === 'link' || r === 'img') continue;
      } else if (split(c)) { put(pad + '- text: ' + c.textContent.replace(/\\s+/g, ' ').trim().slice(0, 300)); continue; } else {
        const menu = !press(c) && opens(c);
        if (menu || press(c)) {
          const t = nm(c), whole = t.length < 120 && !allDeep(c, '*').some((x) => role(x) && role(x) !== 'img' && vis(x));
          n++; put(pad + '- generic' + (whole ? ' "' + (t || classWords(c)).slice(0, 120).replace(/"/g, "'") + '"' : '') + ' [ref=' + ref(c) + ']' + (menu ? '' : ' [cursor=pointer]'));
          if (whole) continue;
        }
        const own = nodesOf(c).filter((x) => x.nodeType === 3).map((x) => x.textContent).join(' ').replace(/\\s+/g, ' ').trim();
        if (own) put(pad + '- text: ' + own.slice(0, 300));
      }
      walk(c, r ? depth + 1 : depth);
    }
  };
  walk(document.body || document.documentElement, 0);
  const t = out.join('\\n');
  ${near ? `if (t.length > ${Number(max)} && rows.some((r) => r.seen)) {
    let left = ${Number(max)}; const up = []; for (const r of rows) { while (up.length && up[up.length - 1].d >= r.d) up.pop(); r.p = up[up.length - 1] || null; up.push(r); }
    const keep = (r) => { const need = []; for (let p = r; p && !p.on; p = p.p) need.push(p); const k = need.reduce((a, x) => a + x.l.length + 1, 0); if (k > left) return false; left -= k; for (const x of need) x.on = true; return true; };
    const main = rows.map((r, i) => i).filter((i) => rows[i].seen), mid = main[Math.floor(main.length / 2)];
    let ok = true; for (const i of main) if (!(ok = keep(rows[i]))) break;
    if (ok) for (let i = mid; i < rows.length; i++) if (!keep(rows[i])) break;
    if (left > 200) for (let i = mid; i >= 0; i--) if (!keep(rows[i])) break;
    const cut = []; let gap = 0; for (let i = 0; i <= rows.length; i++) { const r = rows[i]; if (r && !r.on) { gap++; continue; } if (gap) cut.push((r ? ' '.repeat(r.d) : '') + '[' + gap + (gap === 1 ? ' line' : ' lines') + ' of the page left out here: scroll to see what is ' + (i > mid ? 'below' : 'above') + ']'); gap = 0; if (r) cut.push(r.l); }
    return cut.join('\\n'); }` : ""}
  return t.length > MAX ? t.slice(0, MAX) + '\\n[the outline goes on]' : t || '(the page shows nothing)';
})()`;
const OUTLINE_JS = outlineJs();
// THE PAGE'S WORDS (get_page_text): its article or main part, else all of it, with what is inside components' shadow trees; and
// which of its frames are in that part.
const TEXT_JS = `(() => {
  ${DEEP_JS}
  // (Its main part, else its one article: a page of several articles is read whole. 2026-12-26.)
  const posts = [...document.querySelectorAll('article')].filter((x) => !x.parentElement.closest('article'));
  const m = document.querySelector('main') || (posts.length === 1 && posts[0]) || document.body;
  if (!m) return { text: '', frames: [] };
  const inner = []; const go = (root) => { for (const x of root.querySelectorAll('*')) if (x.shadowRoot) { const t = [...x.shadowRoot.children].filter((c) => !/^(STYLE|SCRIPT|TEMPLATE)$/.test(c.tagName)).map((c) => c.innerText || '').join('\\n').trim(); if (t) inner.push(t); go(x.shadowRoot); } };
  go(m);
  return { text: [m.innerText, ...inner].filter(Boolean).join('\\n\\n'), frames: allDeep(m, 'iframe, frame').filter((f) => { const r = f.getBoundingClientRect(); return r.width > 1 && r.height > 1; }).map(frameNo) };
})()`;
// TEXT THE PAGE HIDES FROM A PERSON (2026-12-22, BR25; as the cloud browser's "hidden", gloopy-browser.mjs): invisible, zero-size, off
// the page or in its background's colour. coder-chrome.mjs guardPage warns when it reads like orders to an assistant.
const HIDDEN_JS = `(() => {
  ${DEEP_JS}
  const out = []; let size = 0;
  const rgb = (c) => { const m = /rgba?\\(([^)]+)\\)/.exec(c || ''); if (!m) return null; const v = m[1].split(/[,\\s\\/]+/).map((x) => parseFloat(x)); return v.length > 3 && v[3] === 0 ? null : v.slice(0, 3); };
  const up = (e) => e.parentElement || (e.getRootNode() instanceof ShadowRoot ? e.getRootNode().host : null);
  const bgOf = (n) => { for (let e = n; e; e = up(e)) { const s = getComputedStyle(e); if (s.backgroundImage && s.backgroundImage !== 'none') return null; const c = rgb(s.backgroundColor); if (c) return c; } return [255, 255, 255]; };
  const seen = (n) => { for (let e = n; e; e = up(e)) if (parseFloat(getComputedStyle(e).opacity) === 0) return false; return true; };
  for (const n of allDeep(document, 'body *')) {
    if (size > 60000) break;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'PATH', 'OPTION'].includes(n.tagName.toUpperCase())) continue;
    const own = [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' ').replace(/\\s+/g, ' ').trim();
    if (own.length < 12) continue;
    const st = getComputedStyle(n), r = n.getBoundingClientRect(), fg = rgb(st.color), bg = bgOf(n);
    const same = fg && bg && Math.abs(fg[0] - bg[0]) + Math.abs(fg[1] - bg[1]) + Math.abs(fg[2] - bg[2]) < 30;
    if (st.display === 'none' || st.visibility === 'hidden' || (st.color && !fg) || !seen(n) || parseFloat(st.fontSize) < 2 || (st.display !== 'contents' && (r.width < 2 || r.height < 2)) || r.right + scrollX < 0 || r.bottom + scrollY < 0 || n.closest('[aria-hidden=true], [hidden]') || same || /inset\\((?:50|100)%/.test(st.clipPath)) { const t = own.slice(0, 2000); out.push(t); size += t.length; }
  }
  return out;
})()`;
// WHERE A FRAME IS IN ITS PAGE: the frame's own number among its page's (both sides can tell it, whatever sites they are on), and
// the box its page draws it in.
const FRAME_NO_JS = "(() => { try { for (let i = 0; i < parent.length; i++) if (parent[i] === window) return i; } catch { /* gone */ } return -1; })()";
const FRAME_BOX_JS = (no) => `(() => { ${DEEP_JS} const f = allDeep(document, 'iframe, frame').find((x) => frameNo(x) === ${Number(no)}); if (!f) return null; const r = f.getBoundingClientRect(), s = getComputedStyle(f); return { x: r.left + f.clientLeft + (parseFloat(s.paddingLeft) || 0), y: r.top + f.clientTop + (parseFloat(s.paddingTop) || 0) }; })()`;
// WHAT IS AT A POINT, or has the focus: through shadow trees; a frame is answered as { frame: its number, x, y inside it }.
const IN_FRAME_JS = "if (/^I?FRAME$/.test(el.tagName)) { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return { frame: frameNo(el), x: x - r.left - el.clientLeft - (parseFloat(s.paddingLeft) || 0), y: y - r.top - el.clientTop - (parseFloat(s.paddingTop) || 0) }; }";
const atJs = (px, py, body) => `(() => { ${DEEP_JS} const x = ${Number(px)}, y = ${Number(py)}; let el = document.elementFromPoint(x, y); while (el && el.shadowRoot) { const n = el.shadowRoot.elementFromPoint(x, y); if (!n || n === el) break; el = n; } if (!el) return null; ${IN_FRAME_JS} ${body} })()`;
const focusJs = (body) => `(() => { ${DEEP_JS} const x = 0, y = 0; let el = document.activeElement; while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement; if (!el) return null; ${IN_FRAME_JS} ${body} })()`;
/** Whether what has the focus takes typed text. */
const TAKES_TEXT_JS = "return { text: document.designMode === 'on' || el.isContentEditable || !!el.editContext || (!el.matches(':disabled') && el.readOnly !== true && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(?:button|submit|reset|checkbox|radio|file|image|range|color|hidden)$/i.test(el.type)))), readonly: el.readOnly === true || el.matches(':disabled') };";

const elJs = (ref, body) => `(() => { ${DEEP_JS} const el = findDeep(document, '[data-cdref="${String(ref).replace(/[^a-z0-9]/gi, "")}"]'); if (!el) return { missing: true }; ${body} })()`;
const RECT_JS = "const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), name: (" + SECRET_JS + "(el) ? " + SECRET_NAME_JS + "(el) : (el.getAttribute('aria-label') || el.innerText || el.value || '')).replace(/\\s+/g, ' ').trim().slice(0, 60) };";
const TO_VIEW_JS = "el.scrollIntoView({ block: 'center', inline: 'center' }); ";
// (A password or card field's name is never its value: its label, placeholder or kind of card field.)
const INFO_JS = "const t = el.tagName.toLowerCase(); return { tag: t, type: (el.getAttribute('type') || '').toLowerCase(), role: el.getAttribute('role') || '', name: (" + SECRET_JS + "(el) ? " + SECRET_NAME_JS + "(el) : (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || '')).replace(/\\s+/g, ' ').trim().slice(0, 200), href: el.getAttribute('href') || '', form: el.form ? (el.form.getAttribute('action') || '') : '' };";
// SELECT AN ELEMENT (2026-12-15; the reference desktop app's Cmd+Shift+S "Select an element in the Browser"): the element under
// the mouse is outlined; a click picks it (the page's own click handlers don't see that click), Esc gives up. → what it is:
// its tag, a CSS path to it, its words and its markup (cut short; nothing of a password field).
const PICK_JS = `new Promise((done) => {
  if (typeof window.__cdPick === 'function') window.__cdPick(null);
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #2f6fed;background:rgba(47,111,237,.12);border-radius:3px;display:none;box-sizing:border-box';
  document.documentElement.appendChild(box);
  const path = (el) => { const out = []; for (let n = el; n && n.nodeType === 1 && out.length < 6; n = n.parentElement) { let s = n.tagName.toLowerCase(); if (n.id) { out.unshift(s + '#' + CSS.escape(n.id)); break; } s += [...n.classList].slice(0, 2).map((c) => '.' + CSS.escape(c)).join(''); const sib = n.parentElement ? [...n.parentElement.children].filter((x) => x.tagName === n.tagName) : []; if (sib.length > 1) s += ':nth-of-type(' + (sib.indexOf(n) + 1) + ')'; out.unshift(s); } return out.join(' > '); };
  const move = (e) => { const r = e.target.getBoundingClientRect(); Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); };
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  const end = (v) => { removeEventListener('mousemove', move, true); for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) removeEventListener(t, stop, true); removeEventListener('click', click, true); removeEventListener('keydown', key, true); box.remove(); window.__cdPick = null; done(v); };
  const click = (e) => { stop(e); const el = e.target, pw = el.tagName === 'INPUT' && String(el.type || '').toLowerCase() === 'password'; end({ tag: el.tagName.toLowerCase(), path: path(el), text: pw ? '' : String(el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('alt') || '').replace(/\\s+/g, ' ').trim().slice(0, 300), html: pw ? '' : String(el.outerHTML || '').slice(0, 1500) }); };
  const key = (e) => { if (e.key === 'Escape') { stop(e); end(null); } };
  addEventListener('mousemove', move, true); for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) addEventListener(t, stop, true); addEventListener('click', click, true); addEventListener('keydown', key, true);
  window.__cdPick = end;
})`;
const PICK_CANCEL_JS = "typeof window.__cdPick === 'function' && window.__cdPick(null)";
const PICK_MS = 120000;

// FORM_INPUT (2026-12-17, from the live test: form_input on an "I agree" checkbox with value true typed "true" into the Name
// field and left the box empty). Claude in Chrome's form_input sets a field's value by its ref: a checkbox or radio button
// ticked or not (true or false), a select's option (its label, value or words; several for a multiple select), any other
// field's value set as the page's own scripts expect (the value setter, so frameworks see it), then its input and change
// events. A password field is never filled; a file field takes file_upload. → { did } or { error }.
const FORM_JS = (ref, value) => elJs(ref, `const v = ${JSON.stringify(value === undefined ? "" : value)};
  const t = el.tagName.toLowerCase(), ty = String(el.getAttribute('type') || '').toLowerCase(), role = String(el.getAttribute('role') || '').toLowerCase();
  const fire = (n) => { for (const k of ['input', 'change']) n.dispatchEvent(new Event(k, { bubbles: true })); };
  const bool = (x) => typeof x === 'boolean' ? x : typeof x === 'number' ? x !== 0 : /^(true|on|yes|1|checked|ticked)$/i.test(String(x).trim()) ? true : /^(false|off|no|0|unchecked|unticked)$/i.test(String(x).trim()) ? false : null;
  if (el.matches(':disabled')) return { error: 'that field is disabled' };
  if (el.readOnly === true && /^(?:input|textarea)$/.test(t) || el.getAttribute('aria-readonly') === 'true') return { error: 'that field is read-only: the page does not let it be changed' };
  if (t === 'input' && el.matches(${JSON.stringify(makeSecrets.PASSWORD_BOX)})) return { error: ${JSON.stringify(PASSWORD_TOLD)} };
  if (t === 'input' && ty === 'file') return { error: 'that is a file field: use file_upload (or upload_image) for it' };
  if (t === 'input' && (ty === 'checkbox' || ty === 'radio')) {
    const want = bool(v);
    if (want === null) return { error: 'a ' + ty + ' takes true or false' };
    if (el.checked !== want) { if (ty === 'radio' && !want) { el.checked = false; fire(el); } else el.click(); }
    if (el.checked !== want) { el.checked = want; fire(el); }
    return { did: (want ? (ty === 'radio' ? 'Chose ' : 'Ticked ') : (ty === 'radio' ? 'Unchose ' : 'Unticked ')) + ${JSON.stringify(String(ref))} };
  }
  if (role === 'checkbox' || role === 'switch' || role === 'radio') {
    const want = bool(v);
    if (want === null) return { error: 'a ' + role + ' takes true or false' };
    if ((el.getAttribute('aria-checked') === 'true') !== want) el.click();
    return { did: (want ? 'Ticked ' : 'Unticked ') + ${JSON.stringify(String(ref))} };
  }
  if (t === 'select') {
    const wants = (Array.isArray(v) ? v : [v]).map((x) => String(x));
    const norm = (x) => String(x).replace(/\\s+/g, ' ').trim().toLowerCase();
    const opts = [...el.options];
    const pick = (w) => opts.find((o) => o.value === w) || opts.find((o) => o.label === w || o.text === w) || opts.find((o) => norm(o.label || o.text) === norm(w));
    const found = wants.map(pick);
    if (found.some((o) => !o)) return { error: 'there is no option ' + JSON.stringify(wants[found.findIndex((o) => !o)]) + ' in ${String(ref).replace(/[^a-z0-9]/gi, "")} (its options: ' + opts.slice(0, 30).map((o) => JSON.stringify(o.label || o.text || o.value)).join(', ') + ')' };
    if (el.multiple) for (const o of opts) o.selected = found.includes(o); else el.value = found[0].value;
    fire(el);
    return { did: 'Chose ' + found.map((o) => JSON.stringify(o.label || o.text || o.value)).join(', ') + ' in ${String(ref).replace(/[^a-z0-9]/gi, "")}' };
  }
  if (t === 'input' || t === 'textarea') {
    const text = Array.isArray(v) ? v.join(',') : String(v);
    el.focus();
    const set = Object.getOwnPropertyDescriptor(t === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set;
    const was = el.value;
    set.call(el, text);
    if (el.value !== text && !['email', 'url', 'tel', 'search', 'text', ''].includes(ty)) { set.call(el, was); return { error: 'that ' + (ty || 'field') + ' field did not take ' + JSON.stringify(text) + (el.value ? ' (it holds ' + JSON.stringify(el.value) + ')' : '') + ': give a value in its own format' }; }
    fire(el);
    return { did: 'Set ${String(ref).replace(/[^a-z0-9]/gi, "")} to ' + JSON.stringify(text.length > 60 ? text.slice(0, 59) + '\u2026' : text) };
  }
  if (el.isContentEditable) { el.focus(); el.textContent = String(v); el.dispatchEvent(new InputEvent('input', { bubbles: true })); return { did: 'Set ${String(ref).replace(/[^a-z0-9]/gi, "")} to ' + JSON.stringify(String(v).slice(0, 60)) }; }
  return { error: 'that element is not a form field (' + t + '): click it, or type into it' };`);
// (Files made ready for an upload: kept in the app's temporary folder for a day at most, as the cloud browser's.)
const STAGED_RE = /^u[0-9a-f]{12}$/, STAGED_MS = 24 * 3600 * 1000, STAGE_MAX = 10 * 1024 * 1024;
const ZOOM_MAX = 4;
// KEYS, AS A KEYBOARD SENDS THEM (2026-12-22, BR3, BR4, BR30): each with its code and the text it types, so Enter makes a new
// line, sends a form and presses a button, Space types a space and shift+d a capital. [code, Windows key code, text] by key name.
const NAMED_KEYS = { Enter: ["Enter", 13, "\r"], Escape: ["Escape", 27], Tab: ["Tab", 9], Backspace: ["Backspace", 8], Delete: ["Delete", 46], Insert: ["Insert", 45], Space: ["Space", 32, " "], ArrowUp: ["ArrowUp", 38], ArrowDown: ["ArrowDown", 40], ArrowLeft: ["ArrowLeft", 37], ArrowRight: ["ArrowRight", 39], PageUp: ["PageUp", 33], PageDown: ["PageDown", 34], Home: ["Home", 36], End: ["End", 35] };
for (let i = 1; i <= 12; i++) NAMED_KEYS["F" + i] = ["F" + i, 111 + i];
const MOD_KEYS = { Alt: ["AltLeft", 18, 1], Control: ["ControlLeft", 17, 2], Meta: ["MetaLeft", 91, 4], Shift: ["ShiftLeft", 16, 8] };
// (A US keyboard's keys that aren't letters: [code, Windows key code, the sign with shift].)
const SIGN_KEYS = { "`": ["Backquote", 192, "~"], "-": ["Minus", 189, "_"], "=": ["Equal", 187, "+"], "[": ["BracketLeft", 219, "{"], "]": ["BracketRight", 221, "}"], "\\": ["Backslash", 220, "|"], ";": ["Semicolon", 186, ":"], "'": ["Quote", 222, "\""], ",": ["Comma", 188, "<"], ".": ["Period", 190, ">"], "/": ["Slash", 191, "?"] };
")!@#$%^&*(".split("").forEach((up, i) => { SIGN_KEYS[String(i)] = ["Digit" + i, 48 + i, up]; });
/** "Control+Shift+a" → { mods: ["Control", "Shift"], key: "a" } (a last "+" is the plus key). */
function comboOf(combo) {
  const s = String(combo), plus = s === "+" || s.endsWith("++");
  const parts = (plus ? s.slice(0, -1) : s).split("+").filter(Boolean);
  const key = plus ? "+" : parts.pop() || "";
  return { mods: parts.filter((m) => MOD_KEYS[m]), key };
}
/** A key as the page's events tell it → { key, code, vk, text }; null for one no keyboard has. */
function keyOfName(key, shift = false) {
  const n = NAMED_KEYS[key];
  if (n) return { key: key === "Space" ? " " : key, code: n[0], vk: n[1], text: n[2] || "" };
  if ([...key].length !== 1) return null;
  if (/^[a-z]$/i.test(key)) { const c = shift ? key.toUpperCase() : key; return { key: c, code: "Key" + key.toUpperCase(), vk: key.toUpperCase().charCodeAt(0), text: c }; }
  const base = SIGN_KEYS[key] ? key : Object.keys(SIGN_KEYS).find((k) => SIGN_KEYS[k][2] === key);
  if (!base) return { key, code: "", vk: 0, text: key };
  const c = shift ? SIGN_KEYS[base][2] : key;
  return { key: c, code: SIGN_KEYS[base][0], vk: SIGN_KEYS[base][1], text: c };
}
// A MAC'S EDITING KEYS ARE THE SYSTEM'S, NOT THE PAGE'S: a sent key never goes through the app's Edit menu or the system's key
// bindings, so cmd+a and the rest did nothing. The editing step each stands for is sent with it (Input.dispatchKeyEvent commands).
const MAC_COMMANDS = { "Meta+a": "selectAll", "Meta+c": "copy", "Meta+x": "cut", "Meta+v": "paste", "Meta+z": "undo", "Shift+Meta+z": "redo", "Meta+Backspace": "deleteToBeginningOfLine", "Alt+Backspace": "deleteWordBackward", "Alt+Delete": "deleteWordForward", "Control+a": "moveToBeginningOfParagraph", "Control+e": "moveToEndOfParagraph" };
for (const [k, to] of [["ArrowLeft", ["moveLeft", "moveWordLeft", "moveToLeftEndOfLine"]], ["ArrowRight", ["moveRight", "moveWordRight", "moveToRightEndOfLine"]], ["ArrowUp", ["moveUp", "moveToBeginningOfParagraph", "moveToBeginningOfDocument"]], ["ArrowDown", ["moveDown", "moveToEndOfParagraph", "moveToEndOfDocument"]]]) {
  ["", "Alt+", "Meta+"].forEach((m, i) => { MAC_COMMANDS[m + k] = to[i]; MAC_COMMANDS["Shift+" + m + k] = to[i] + "AndModifySelection"; });
}
const macCommand = (mods, key) => MAC_COMMANDS[["Shift", "Control", "Alt", "Meta"].filter((m) => mods.includes(m)).map((m) => m + "+").join("") + (key.length === 1 ? key.toLowerCase() : key)] || "";

// (A page that failed to load, in plain words; the browser's own code goes with it.)
const LOAD_WORDS = { ERR_CONNECTION_REFUSED: "nothing is answering at that address", ERR_NAME_NOT_RESOLVED: "there is no site with that name", ERR_INTERNET_DISCONNECTED: "this computer is not on the internet", ERR_CONNECTION_TIMED_OUT: "the site did not answer in time", ERR_TIMED_OUT: "the site did not answer in time", ERR_CONNECTION_RESET: "the site closed the connection", ERR_CONNECTION_CLOSED: "the site closed the connection", ERR_EMPTY_RESPONSE: "the site answered with nothing", ERR_SSL_PROTOCOL_ERROR: "the site does not answer https properly (a local server is often http://)", ERR_UNSAFE_PORT: "browsers do not open that port", ERR_TOO_MANY_REDIRECTS: "it redirects without end" };
const loadWords = (code) => { const c = String(code || "").replace(/^net::/, ""); return (LOAD_WORDS[c] || (/^ERR_CERT_/.test(c) ? "the site's certificate is not valid" : "the page could not be loaded")) + (c ? " (" + c + ")" : ""); };
// The longest a page may take to open, a page to answer at all, and one step to finish.
const LOAD_MS = 25000, ALIVE_MS = 10000, LEAVE_MS = 3000, STEP_MS = 45000, FRAME_MS = 2000;
const DOWNLOAD_HOLD_MS = 10 * 60000, DOWNLOAD_WAIT_MS = 30000, DOWNLOADS_MAX = 10;
const FROZEN = "the page in this tab is not answering: a script in it is busy or never ends. Wait and try again, use another tab, or navigate this tab to a page (that ends the stuck one).";
const within = (p, ms, over) => { let t; return Promise.race([Promise.resolve(p), new Promise((ok, no) => { t = setTimeout(() => { if (over instanceof Error) no(over); else ok(over); }, ms); })]).finally(() => clearTimeout(t)); };
const oneLine = (x, n) => String(x == null ? "" : x).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
// (An agent from before the question below never gives a yes with its typing: it is told to leave the box to the person.)
const PASSWORD_TOLD = "that would go into a password field, and the owner has not said yes to that for this field, so nothing was typed. Click the password field, then type in a step of its own: the owner is asked then. Or ask the owner to type it in the Browser pane.";
const MATE_PASSWORD = "that is a password field: you never type a password. When the owner should sign in, use sign_in: they type it themselves, or a login they saved is filled in.";
const PASSWORD_MOVED = { gone: "the page or its password field changed after the owner was asked, so nothing was typed. Look at the page again; typing there asks the owner again.", moved: "another field has the focus now, not the password field the owner was asked about, so nothing was typed. Click the password field and try again; the owner is asked again." };
/** Keys that put nothing in a box: moving on, sending, giving up. Any other key, a shortcut such as ctrl+v too, changes what it holds. */
const PLAIN_KEYS = /^(?:Enter|Tab|Escape|Arrow(?:Up|Down|Left|Right)|PageUp|PageDown|Home|End|F(?:[1-9]|1[0-2]))$/;
const typesText = (combo) => !PLAIN_KEYS.test(comboOf(combo).key);
const NO_PAGE = ["closeTab", "previewList", "previewStop", "previewLogs"];
const NOT_HERE = "that is not available in the Browser pane: use the other browser tools";

// PARKED, NOT HIDDEN (2026-12-16, from a live test: Coder used the browser five times, its screenshot came back blank and the
// pane opened on a white page). A web view that has never been on screen has no picture at all: Chromium gives it no surface,
// so capturePage fails ("Current display surface not available for capture"), its page is laid out at 0 by 0 (the outline
// finds nothing visible), and its timers and animation frames wait. Hiding it with setVisible(false), or moving it wholly
// outside the window, does the same. So every folder's view is in the window from the start, at the pane's last size (or a
// side-pane size of the window), and while the pane is closed it is parked: still shown, all but its last pixel outside the
// window's top left corner (under the title bar's rounded corner), so its page keeps painting and Coder's screenshots work.
// (That one pixel is the page's bottom right one; the corner stays in the window whatever its size.)
const PARK_MIN = { width: 480, height: 400 };
function parkBounds(size) {
  return { x: 1 - size.width, y: 1 - size.height, width: size.width, height: size.height };
}
function sideSize(content) {
  const [cw, ch] = content;
  return { width: Math.max(PARK_MIN.width, Math.round(cw * 0.45)), height: Math.max(PARK_MIN.height, ch - 60) };
}

// TABS (2026-12-17, the owner approved it; the reference app's desktop docs: "The Browser pane is a tabbed browser, so you can
// open documentation, issue trackers, or any other site next to your running app"): each chat's pane has its own tabs, each
// tab its own web view (its own page, history and address), only the selected one shown, the others loaded and parked.
// Tab ids are 1 to TABS_MAX, the lowest free one, as Coder's tabId takes them. A chat has at most TABS_MAX tabs.
const TABS_MAX = 10;
// (backgroundThrottling off: a parked page's timers run as a shown one's, so a page Coder works in keeps up.)
const { makeGloopyPane, makeGloopySteps, trackSiteTools, ABOUT_JS, CARD_TOLD } = require("./gloopy-pane.js");
const PREFS = { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false };
// A HELPER'S OWN TABS (2026-12-22, tool-by-tool O-BR3): each of a chat's helpers has a set of tabs of its own, so none of the others'
// can be seen, used or closed by it, nor its by them; never on screen, so the person's place and focus stay theirs. They go when it ends.
const HELPER_TABS_MAX = 3, HELPERS_TABS_MAX = 9;
const helperFull = (all) => (all ? "the helpers of this chat already have " + HELPERS_TABS_MAX + " browser tabs open together, the most they can have: close one of yours, or go on without the browser" : "you already have " + HELPER_TABS_MAX + " browser tabs, the most a helper can have: use or close one of them (tabs_context_mcp lists them)");
const tabsFull = () => "the Browser pane already has " + TABS_MAX + " tabs in this chat, the most it can have: use one of them (tabs_context_mcp lists them), or ask the owner to close one";
const noTab = (id) => "there is no tab " + id + " in the Browser pane (tabs_context_mcp lists them)";

/**
 * AN ADDRESS THAT IS NOT THE WEB (audit 2026-12-18; the same rule as container/coder-chrome.mjs nonWebScheme, which the agent applies
 * first): file:, javascript:, data:, chrome: and custom schemes are never loaded here, so no page of this computer is read through it.
 */
function nonWebScheme(u) {
  const s = String(u || "").trim();
  if (!s || /^about:blank$/i.test(s)) return "";
  if (/^[^/:@\s]+:\d{1,5}(?:[/?#]|$)/.test(s)) return "";
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  return m && !/^https?$/i.test(m[1]) ? m[1].toLowerCase() : "";
}
/** The keys for back and forward: Cmd+[ and Cmd+] on a Mac, Alt+Left and Alt+Right elsewhere, and a keyboard's own two. → "back", "forward" or "". */
function historyKey(k, mac) {
  if (k.key === "BrowserBack") return "back";
  if (k.key === "BrowserForward") return "forward";
  if (k.shift || k.control || (mac ? !k.meta || k.alt : !k.alt || k.meta)) return "";
  return (mac ? { BracketLeft: "back", BracketRight: "forward" }[k.code] : { ArrowLeft: "back", ArrowRight: "forward" }[k.key]) || "";
}
const nonWebTold = (sch) => "the Browser pane opens web addresses only (http and https), not \"" + sch + ":\" addresses";

/**
 * THE PANE'S SESSION ASKS FOR NOTHING (audit 2026-12-18): a site in the Browser pane gets no microphone, camera, location,
 * notifications, MIDI, HID, serial, USB or other device, and never "openExternal" (Electron asks that permission before it hands
 * a custom-scheme address such as vscode: or ms-officecmd: to the computer, from the page or any frame in it). Only copying to
 * the clipboard and full screen are allowed. Set once per session (every tab of the partition shares one).
 */
const PANE_ALLOWED = new Set(["clipboard-sanitized-write", "fullscreen"]);
const guarded = new WeakSet();
function guardSession(ses) {
  if (!ses || typeof ses !== "object" || guarded.has(ses)) return false;
  guarded.add(ses);
  try { if (typeof ses.setPermissionRequestHandler === "function") ses.setPermissionRequestHandler((_wc, permission, done) => done(PANE_ALLOWED.has(String(permission)))); } catch { /* a test's session */ }
  try { if (typeof ses.setPermissionCheckHandler === "function") ses.setPermissionCheckHandler((_wc, permission) => PANE_ALLOWED.has(String(permission))); } catch { /* a test's session */ }
  try { if (typeof ses.setDevicePermissionHandler === "function") ses.setDevicePermissionHandler(() => false); } catch { /* a test's session */ }
  try { if (typeof ses.on === "function") { ses.on("select-hid-device", (e, _d, cb) => { try { e.preventDefault(); } catch { /* gone */ } cb(""); }); ses.on("select-serial-port", (e, _p, _wc, cb) => { try { e.preventDefault(); } catch { /* gone */ } cb(""); }); ses.on("select-usb-device", (e, _d, cb) => { try { e.preventDefault(); } catch { /* gone */ } cb(""); }); } } catch { /* a test's session */ }
  return true;
}

function makePane({ View, win, desk, send = () => {}, partition = "persist:preview", gloopy = null, sessionOf = (p) => { try { const s = require("electron").session; return s && s.fromPartition ? s.fromPartition(p) : null; } catch { return null; } }, wait = (ms) => new Promise((r) => setTimeout(r, ms)), upDir = path.join(os.tmpdir(), "coder-pane-uploads"), downloadsDir = () => path.join(os.homedir(), "Downloads"), isMac = process.platform === "darwin", askSite = async () => true }) {
  // Each chat's tabs (by its chat id; a caller that names no chat, by its folder): key → { key, folder, chat, tabs: Map(id →
  // { id, view, wc, console, network, win }), sel }.
  const sets = new Map();
  // (GLOOPY'S CHATS, 2026-12-24: `gloopy` { is(folder), partition(), vault(chat, body) }: their tabs have a profile of their own, whose
  // sign-ins stay from chat to chat, apart from the previews' and from the person's own browser. gloopy-pane.js.)
  const isGloopy = (folder) => { try { return !!gloopy && gloopy.is(String(folder || "")) === true; } catch { return false; } };
  // (WHAT A SITE OFFERS AI AGENTS, 2026-12-27: Chromium has it behind a feature of its own, on only in Mate's tabs. gloopy-pane.js trackSiteTools.)
  const offersOn = (s) => isGloopy(s.folder) && !s.helper;
  const prefsOf = (s) => ({ ...PREFS, ...(offersOn(s) ? { enableBlinkFeatures: "WebMCP" } : {}) });
  const partitionOf = (folder) => (isGloopy(folder) ? gloopy.partition() : partition);
  const SEC = makeSecrets({ cardFields: CARD_FIELDS });
  let shown = "", bounds = null, size = null; // size: the pane's last width and height, kept while it is closed
  const contentOf = (w) => { try { const c = w.getContentSize(); if (Array.isArray(c) && c[0] > 0 && c[1] > 0) return c; } catch { /* a test's window */ } return [1280, 800]; };
  const keyOf = (chat, folder, helper = "") => (chat ? "chat:" + String(chat) : String(folder || "")) + (helper ? "\0helper:" + helper : "");
  function setOf(chat, folder, helper = "") {
    const key = keyOf(chat, folder, helper);
    let s = sets.get(key);
    if (!s) { s = { key, folder: String(folder || ""), chat: chat ? String(chat) : "", tabs: new Map(), sel: 0, ...(helper ? { helper, of: keyOf(chat, folder) } : {}) }; sets.set(key, s); }
    return s;
  }
  const maxOf = (s) => (s.helper ? HELPER_TABS_MAX : TABS_MAX);
  /** Why one more tab can't be opened in this set, or "". */
  function noRoom(s) {
    if (s.tabs.size >= maxOf(s)) return s.helper ? helperFull(false) : tabsFull();
    if (!s.helper) return "";
    let n = 0; for (const x of sets.values()) if (x.of === s.of) n += x.tabs.size;
    return n >= HELPERS_TABS_MAX ? helperFull(true) : "";
  }
  /** A helper has ended (`helper`), or all of a chat's have: their tabs go. */
  function endHelpers(chat, folder, helper = "") {
    const of = keyOf(chat, folder);
    for (const s of [...sets.values()]) if (s.helper && s.of === of && (!helper || s.helper === helper)) { for (const id of [...s.tabs.keys()]) closeTab(s, id); sets.delete(s.key); }
    return { ok: true };
  }
  /** A folder's address from the app itself (a dev server Started from the pane's menu): the chat on screen when it is that folder's. */
  function setForFolder(folder, chat) {
    if (chat) return setOf(chat, folder);
    const on = sets.get(shown);
    return on && on.folder === String(folder || "") ? on : setOf("", folder);
  }
  const selTab = (s) => s.tabs.get(s.sel) || null;
  const tabList = (s) => [...s.tabs.values()].map((t) => ({ id: t.id, url: t.wc.getURL(), title: t.wc.getTitle() }));
  /** Whether the tab has a page to go back or forward to, for the pane's two buttons. */
  function ways(t) {
    try { const h = t && t.wc.navigationHistory; return { back: !!(h && h.canGoBack()), forward: !!(h && h.canGoForward()) }; } catch { return { back: false, forward: false }; }
  }
  const snap = (s) => { const t = selTab(s); return { folder: s.folder, ...(s.chat ? { chat: s.chat } : {}), url: t ? t.wc.getURL() : "", title: t ? t.wc.getTitle() : "", tabs: tabList(s), sel: t ? t.id : 0, ...(t && t.broken ? { broken: t.broken } : {}), ...ways(t) }; };
  // (A helper's tabs are no news for the page: it shows the chat's own.)
  const tell = (s, extra = {}) => { if (!s.helper) send("desk:browser", { ...snap(s), ...extra }); };
  /** A new tab in this chat's pane (the lowest free id), selected unless `select` is false. */
  function newTab(s, { select = true, adopt = null } = {}) {
    { const no = noRoom(s); if (no) throw new Error(no); }
    let id = 1;
    while (s.tabs.has(id)) id++;
    // (adopt: a pop-up's own page, made by the page that opened it, which keeps its window: see POP-UPS.)
    const view = new View(adopt || { webPreferences: { ...prefsOf(s), partition: partitionOf(s.folder) } });
    const wc = view.webContents;
    // (hand: who used the page last, "coder" or "person"; busy: Coder's steps running in it; news: what to tell Coder of with
    //  its next result; dialog: the page's open alert or question; held: files offered during Coder's steps, waiting for a Yes.)
    const t = { id, view, wc, set: s, console: [], network: [], trail: [], went: 0, broken: null, secrets: s.secrets || (s.secrets = new Set()), hand: "", busy: 0, news: [], opened: [], dialog: null, held: [], failed: null, kept: false, frameNos: new Map(), frameHosts: new Map() };
    s.tabs.set(id, t);
    if (select || !s.sel) s.sel = id;
    // (A web page that sends the tab to a file: or custom-scheme address itself is stopped too. A local file the person opened in
    //  the pane themselves (Open in, a file's preview) may still link to its neighbours.)
    const mayGo = (url) => !nonWebScheme(url) || (/^file:/i.test(String(url)) && /^file:/i.test(String((() => { try { return wc.getURL(); } catch { return ""; } })())));
    // POP-UPS (2026-12-22, BR8): a link to a new window, or window.open, opens a tab of its own beside the page, which stays and
    // keeps hold of its window, so a sign-in pop-up can finish and close itself. Before, it replaced the page and window.open gave
    // nothing. The new tab is selected when the page that opened it was, as a browser does. Coder is told its tab, and its page
    // only as far as the site rules let it (coder-chrome.mjs openedTabs).
    wc.setWindowOpenHandler(({ url, referrer, postBody }) => {
      if (!mayGo(url) || !live()) return { action: "deny" };
      if (noRoom(s)) { note(t, "The page tried to open a new window, but there are already " + (s.helper ? "as many tabs as you can have" : TABS_MAX + " tabs") + "."); return { action: "deny" }; }
      return { action: "allow", overrideBrowserWindowOptions: { webPreferences: prefsOf(s) }, createWindow: (o) => {
        // (With no window kept by the opener, rel=noopener, there is no page yet: it is made and opened here.)
        const own = o && o.webContents ? { webContents: o.webContents, webPreferences: prefsOf(s) } : null;
        const n = newTab(s, { select: s.sel === id, adopt: own });
        n.from = id; n.hand = t.hand; n.popup = true; n.by = t.hand === "coder" ? t.by : "";
        if (t.hand === "coder") t.opened.push(n.id);
        if (!own) n.wc.loadURL(url, { ...(referrer && referrer.url ? { httpReferrer: referrer } : {}), ...(postBody ? { postData: postBody.data, extraHeaders: "content-type: " + postBody.contentType + (postBody.boundary ? "; boundary=" + postBody.boundary : "") } : {}) }).catch(() => {});
        place();
        tell(s);
        return n.wc;
      } };
    });
    // (A window a page closes itself, as a finished sign-in does: its tab goes, and the page that opened it is shown again.)
    try { wc.on("destroyed", () => { if (live()) { closeTab(s, id); place(); tell(s); } }); } catch { /* a test's view */ }
    try { wc.on("will-navigate", (e, url) => { if (!mayGo(url)) { try { e.preventDefault(); } catch { /* gone */ } } }); wc.on("will-redirect", (e, url) => { if (!mayGo(url)) { try { e.preventDefault(); } catch { /* gone */ } } }); } catch { /* a test's view */ }
    // (A frame inside the page going to a custom scheme is stopped too; and the session refuses "openExternal": see guardSession.)
    try { wc.on("will-frame-navigate", (e) => { const url = e && (e.url || (e.frame && e.frame.url)); if (url && !e.isMainFrame && nonWebScheme(url) && !/^(?:file|about|data|blob)$/i.test(nonWebScheme(url))) { try { e.preventDefault(); } catch { /* gone */ } } }); } catch { /* a test's view */ }
    try { guardSession(wc.session); } catch { /* a test's view */ }
    try { watchDownloads(wc.session); } catch { /* a test's view */ }
    // (`broken`: what the person sees in place of a page that did not load or stopped working, which was a blank white pane still called
    //  Live; the view is put aside while it is so. Until the tab goes somewhere, or is reloaded. 2026-12-22.)
    try { wc.on("did-fail-load", (_e, code, desc, url, main) => { if (main === false || code === -3) return; t.failed = { code: desc || String(code), url: String(url || "") }; if (!live()) return; t.broken = { why: "This page didn’t open: " + loadWords(desc || code) + "." }; place(); tell(s); }); } catch { /* a test's view */ }
    // (Its process ended: it crashed, or another tab's stuck page that shared it was ended. Coder's next step opens it again.)
    try { wc.on("render-process-gone", () => { t.gone = true; t.dialog = null; if (!live() || t.ending) return; t.broken = { why: "This page stopped working. Reload it to go on." }; place(); tell(s); }); } catch { /* a test's view */ }
    try { wc.on("will-prevent-unload", () => { t.kept = true; t.hist = ""; }); } catch { /* a test's view */ }
    // (The person's own mouse and keys in the page, apart from Coder's: a dialog or a file that follows is then theirs.)
    try { wc.on("before-mouse-event", (_e, m) => { if (!t.busy && m && m.type === "mouseDown") t.hand = "person"; }); wc.on("before-input-event", (_e, k) => { if (!t.busy && k && k.type === "keyDown") t.hand = "person"; }); } catch { /* a test's view */ }
    watchDialogs(t);
    wc.on("console-message", (...a) => { const e = a[0] && typeof a[0] === "object" && "message" in a[0] ? a[0] : { level: a[1], message: a[2], lineNumber: a[3], sourceId: a[4] }; const lv = typeof e.level === "number" ? ["log", "info", "warning", "error"][e.level] || "log" : String(e.level || "log"); t.console.push({ type: lv === "warning" ? "warn" : lv, text: String(e.message || "").slice(0, 2000), url: String(e.sourceId || "").slice(0, 300), line: Number(e.lineNumber) || 0 }); if (t.console.length > 500) t.console.shift(); });
    const live = () => s.tabs.get(id) === t;
    // (`trail`: each page this tab went to, so a step's answer can say every site it may hold something of: sitesOf.)
    wc.on("did-navigate", (_e, url, code, words) => { t.status = Number(code) >= 400 ? Number(code) + (words ? " " + oneLine(words, 60) : "") : ""; t.gone = false; t.hist = ""; wentTo(t, String(url || "")); if (t.hand === "person") { t.by = ""; mayOpen(s, siteName(url)); } if (!live()) return; t.frameNos.clear(); place(); tell(s); });
    // (A page that changes its address itself, as a search's results do, keeps the address bar right too.)
    // (A frame's own steps are steps of the tab's history too.)
    wc.on("did-navigate-in-page", () => { if (live()) tell(s); });
    try { wc.on("did-frame-navigate", (_e, _u, _c, _s, main) => { if (main === false && live()) tell(s); }); } catch { /* a test's view */ }
    wc.on("page-title-updated", () => { if (live()) tell(s); });
    try { wc.on("did-start-navigation", (e, u, same, main) => { if (heldBack(t, e, u, same, main)) return; if (e && e.isMainFrame !== undefined ? e.isMainFrame && !e.isSameDocument : main && !same) { t.startedAt = Date.now(); if (t.broken && live()) { t.broken = null; tell(s); } } if (live()) place(); }); } catch { /* a test's view */ }
    // (Cmd/Ctrl+T and Cmd/Ctrl+W while the tab's own page has the keys: a new tab, or this one closed, as the strip's + and x.)
    try {
      wc.on("before-input-event", (e, input) => {
        if (!live() || !input || input.type !== "keyDown" || input.alt || input.shift) return;
        const mod = isMac ? input.meta && !input.control : input.control && !input.meta;
        const k = String(input.key || "").toLowerCase();
        if (!mod || (k !== "t" && k !== "w")) return;
        e.preventDefault();
        if (k === "t") { if (s.tabs.size < TABS_MAX) newTab(s); } else closeTab(s, id);
        place();
        tell(s);
      });
    } catch { /* a test's view */ }
    // (Back and forward by the usual keys and the mouse's side buttons, while this page has them: never the app's own Back, which
    //  has the same keys. A key Coder pressed does nothing here: it has navigate.)
    try {
      const go = (e, way) => { try { e.preventDefault(); } catch { /* gone */ } if (live() && !t.busy) step(s, t, way); };
      wc.on("before-input-event", (e, k) => { const way = k && k.type === "keyDown" ? historyKey(k, isMac) : ""; if (way && k.isAutoRepeat) { try { e.preventDefault(); } catch { /* gone */ } } else if (way) go(e, way); });
      wc.on("before-mouse-event", (e, m) => { const way = m && { back: "back", forward: "forward" }[m.button]; if (!way || (m.type !== "mouseDown" && m.type !== "mouseUp")) return; if (m.type === "mouseUp") go(e, way); else e.preventDefault(); });
    } catch { /* a test's view */ }
    try {
      const ses = wc.session;
      // (Listed when it is sent, so one still waiting shows as pending; its time from then to its end. 2026-12-22, BR23.)
      const put = (o, q) => { o.network.push(q); if (o.network.length > 500) o.network.shift(); return q; };
      const base = (d) => ({ method: d.method, url: String(d.url).slice(0, 500), status: null, type: d.resourceType || "", ms: null });
      const same = (o, d) => { for (let k = o.network.length - 1; k >= 0; k--) if (o.network[k].id === d.id && !o.network[k].over) return o.network[k]; return null; };
      const ended = (d, x) => { const o = ownerOf(d.webContentsId); if (!o || (o.dropped && o.dropped.delete(d.id))) return; const q = same(o, d) || put(o, { ...base(d), id: d.id, at: 0 }); Object.assign(q, { url: String(d.url).slice(0, 500), over: true, ms: q.at ? Math.max(0, Date.now() - q.at) : null }, x); };
      if (typeof ses.webRequest.onSendHeaders === "function") ses.webRequest.onSendHeaders({ urls: ["<all_urls>"] }, (d) => { const o = ownerOf(d.webContentsId); if (o && !same(o, d)) put(o, { ...base(d), id: d.id, at: Date.now() }); });
      ses.webRequest.onCompleted({ urls: ["<all_urls>"] }, (d) => ended(d, { status: d.statusCode }));
      ses.webRequest.onErrorOccurred({ urls: ["<all_urls>"] }, (d) => ended(d, { status: null, failed: d.error }));
    } catch { /* no session events in a test */ }
    place(); // (in the window at once, parked: see PARKED, NOT HIDDEN)
    return t;
  }
  /** A page this tab went to. On another site than the last, the console and the requests of the one before are dropped (Claude
   *  Code: "from the current domain only"; "cleared … when the page navigates to a different domain"). 2026-12-22, BR23. */
  const siteName = (u) => { try { return new URL(String(u)).hostname; } catch { return ""; } };
  function wentTo(t, url) {
    const was = siteName(t.trail[t.trail.length - 1] || "");
    t.went++; t.trail.push(url); if (t.trail.length > 50) t.trail.shift();
    if (was && siteName(url) !== was) { t.console.length = 0; const from = t.startedAt || 0, kept = t.network.filter((q) => q.at && q.at >= from); t.dropped = new Set(t.network.filter((q) => !q.over && !kept.includes(q)).map((q) => q.id)); t.network.length = 0; t.network.push(...kept); }
  }
  /** EVERY SITE A STEP'S ANSWER MAY HOLD SOMETHING OF (2026-12-22, BR1): called as the step starts to read, → at its end, the pages the
   *  tab was on in between. Coder's side gives the answer out only when each is a site it may use (coder-chrome.mjs landed). */
  function sitesOf(t) {
    const at = () => { const out = []; try { out.push(String(t.wc.getURL() || "")); } catch { /* gone */ } try { const o = String((t.wc.mainFrame && t.wc.mainFrame.origin) || ""); if (/^https?:/.test(o)) out.push(o + "/"); } catch { /* gone */ } return out; };
    const first = at(), n = t.went;
    return () => [...new Set([...first, ...(t.went > n ? t.trail.slice(-Math.min(50, t.went - n)) : []), ...at()].filter(Boolean))];
  }
  // (The partition's one session is shared by every tab: a request is put with the tab whose page made it.)
  function ownerOf(wcId) { for (const s of sets.values()) for (const t of s.tabs.values()) { try { if (t.wc.id === wcId) return t; } catch { /* gone */ } } return null; }
  /** A tab of this chat's pane by its id; with none at all, the first one is opened. Throws for a tab that isn't there. */
  function tabOf(s, id = 0, make = true) {
    if (id && s.tabs.has(id)) return s.tabs.get(id);
    if (!id && selTab(s)) return selTab(s);
    if (!s.tabs.size && make && (!id || id === 1)) return newTab(s);
    if (!make) return null;
    throw new Error(noTab(id));
  }
  function closeTab(s, id) {
    const t = s.tabs.get(id);
    if (!t) return;
    const order = [...s.tabs.keys()], k = order.indexOf(id);
    s.tabs.delete(id);
    for (const h of t.held.slice()) dropHeld(t, h);
    if (s.sel === id) s.sel = (t.from && s.tabs.has(t.from) ? t.from : 0) || order[k + 1] || order[k - 1] || 0;
    try { if (t.win && t.win.contentView && typeof t.win.contentView.removeChildView === "function") t.win.contentView.removeChildView(t.view); } catch { /* window gone */ }
    try { t.wc.close(); } catch { /* gone */ }
  }
  /** Each tab in the window: the shown chat's selected tab, once it has a page, where the page draws the pane; every other tab
   *  parked at the pane's size (still painting, so Coder's pictures of it work; never where the pane is). */
  function place() {
    const w = win();
    if (!w) return;
    const park = parkBounds(size || sideSize(contentOf(w)));
    for (const s of sets.values()) for (const t of s.tabs.values()) {
      try {
        if (t.win !== w) { w.contentView.addChildView(t.view); t.win = w; }
        const on = s.key === shown && t.id === s.sel && bounds && bounds.width > 0 && bounds.height > 0 && !!t.wc.getURL() && !t.broken;
        t.view.setBounds(on ? bounds : park);
        t.view.setVisible(true);
      } catch { /* window gone */ }
    }
  }

  // FROM THE PAGE: where the pane is (CSS pixels of the window), shown or hidden, the address bar, back, forward, reload, tabs.
  function setBounds({ folder, chat, x, y, width, height }) {
    if (!folder) { shown = ""; bounds = null; place(); return { ok: true }; }
    const n = (v) => Math.max(0, Math.round(Number(v) || 0));
    const s = setOf(chat, folder);
    shown = s.key; bounds = { x: n(x), y: n(y), width: n(width), height: n(height) };
    if (bounds.width > 0 && bounds.height > 0) size = { width: bounds.width, height: bounds.height };
    place();
    const t = selTab(s);
    // (Shown again: its page is drawn afresh, never a stale or white picture.)
    try { if (t && typeof t.wc.invalidate === "function") t.wc.invalidate(); } catch { /* gone */ }
    return { ok: true, ...snap(s) };
  }
  async function load(folder, url, chat = "") {
    const s = setForFolder(folder, chat);
    const t = tabOf(s);
    await unstick(t);
    t.hand = "person";
    await t.wc.loadURL(url).catch(() => {});
    place();
    tell(s, { open: true });
    return { ok: true, url: t.wc.getURL(), ...snap(s) };
  }
  // BACK AND FORWARD FOR THE PERSON (2026-12-22): the pane's two buttons, the keys and the mouse's side buttons. Going back to a site
  // follows the same approval as opening it: one the person opened, or Coder with their approval, just shows; any other (a page Coder's
  // steps led to, say) asks the address box's own question first. Which page it is only the browser knows (it skips a page
  // that sent you on by itself), so it is seen as the step starts and stopped there while the question is up.
  const mayOpen = (s, host) => { const h = String(host || "").toLowerCase(); if (h) (s.sites || (s.sites = new Set())).add(h); };
  const localSite = (h) => h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1" || h === "[::1]";
  function heldBack(t, e, u, same, main) {
    const way = t.hist, d = e && e.isMainFrame !== undefined ? e : { url: u, isSameDocument: same, isMainFrame: main };
    if (!way || !d.isMainFrame) return false;
    t.hist = "";
    const host = siteName(d.url).toLowerCase();
    if (d.isSameDocument || !host || localSite(host) || (t.set.sites && t.set.sites.has(host))) return false;
    t.asking = true;
    // (Stopped a moment later: Electron itself crashes when a step is stopped from inside its own start.)
    const stop = () => new Promise((ok) => setImmediate(() => { try { t.wc.stop(); } catch { /* gone */ } ok(); }));
    stop().then(() => askSite(host)).catch(() => false).then((yes) => { t.asking = false; if (yes !== true || t.set.tabs.get(t.id) !== t) return; mayOpen(t.set, host); step(t.set, t, way); });
    return true;
  }
  async function step(s, t, way) {
    const can = () => s.tabs.get(t.id) === t && !t.asking && ways(t)[way];
    if (!can()) return;
    await unstick(t);
    if (!can()) return;
    t.hand = "person"; t.hist = way;
    const h = t.wc.navigationHistory;
    if (way === "back") h.goBack(); else h.goForward();
  }
  async function nav({ folder, chat, action, url }) {
    const s = setOf(chat, String(folder || ""));
    if (action === "go") return load(folder, String(url || ""), chat);
    const t = selTab(s);
    if (!t) return { ok: true };
    if (action === "back" || action === "forward") await step(s, t, action);
    else if (action === "reload") t.wc.reload();
    return { ok: true };
  }
  /** The tab strip: "new" (an empty tab, selected), "close" (a tab; the last one leaves the pane empty), "select". */
  function tab({ folder, chat, action, id }) {
    const s = setOf(chat, String(folder || ""));
    const n = Number(id) || 0;
    if (action === "new") newTab(s);
    else if (action === "close") closeTab(s, n);
    else if (action === "select") { if (!s.tabs.has(n)) throw new Error(noTab(n)); s.sel = n; const t = s.tabs.get(n); try { if (typeof t.wc.invalidate === "function") t.wc.invalidate(); } catch { /* gone */ } }
    else throw new Error("not a tab step");
    place();
    tell(s);
    return { ok: true, ...snap(s) };
  }
  /** The person picks an element in the chat's selected tab (or gives up: Esc, the page's own Esc, two minutes, or a new page). */
  async function pick({ folder, chat }) {
    const v = selTab(setOf(chat, String(folder || "")));
    if (!v || !v.wc.getURL()) return { ok: false, why: "nothing is open in the Browser" };
    try { v.wc.focus(); } catch { /* not shown */ }
    let quit = () => {};
    const gone = new Promise((r) => { const t = setTimeout(() => r(null), PICK_MS); const nav = () => r(null); try { v.wc.once("did-navigate", nav); } catch { /* no events in a test */ } quit = () => { clearTimeout(t); try { v.wc.removeListener("did-navigate", nav); } catch { /* gone */ } }; });
    const el = await Promise.race([v.wc.executeJavaScript(PICK_JS, true).catch(() => null), gone]);
    quit();
    if (!el || typeof el !== "object") { v.wc.executeJavaScript(PICK_CANCEL_JS).catch(() => {}); return { ok: false, cancelled: true }; }
    const s = (x, n) => String(x == null ? "" : x).slice(0, n);
    return { ok: true, url: v.wc.getURL(), title: v.wc.getTitle(), element: { tag: s(el.tag, 40), path: s(el.path, 500), text: s(el.text, 300), html: s(el.html, 1500) } };
  }
  async function pickCancel({ folder, chat }) { const v = selTab(setOf(chat, String(folder || ""))); if (v) await v.wc.executeJavaScript(PICK_CANCEL_JS).catch(() => {}); return { ok: true }; }
  /** Clear browsing data: the cookies, storage and saved files of every site, whether or not a tab is open now (2026-12-22: with none open
   *  since the app started, nothing was cleared, though the pane said it was). */
  async function clearData() {
    // (The profile of the chat on screen: Gloopy's own, or the previews'.)
    const on = sets.get(shown), mine = isGloopy(on && on.folder);
    let ses = null;
    for (const s of sets.values()) if (isGloopy(s.folder) === mine) for (const t of s.tabs.values()) if (!ses) ses = t.wc.session;
    ses = ses || sessionOf(mine ? gloopy.partition() : partition);
    if (!ses) throw new Error("The browsing data could not be cleared.");
    await ses.clearStorageData();
    for (const f of ["clearCache", "clearAuthCache"]) if (typeof ses[f] === "function") await ses[f]();
    if (mine && typeof gloopy.cleared === "function") gloopy.cleared();
    return { ok: true };
  }

  // FOR CODER: one folder's pane, answering what coder-chrome.mjs asks of a browser.
  async function settle(wc) { const end = Date.now() + 10000; while (wc.isLoading() && Date.now() < end) await wait(100); }
  /** JavaScript in the tab's page, or in one of its frames (framesOf). (Asked of the frame itself: webContents.executeJavaScript
   *  waits for ever for a page that never finishes loading.) */
  function run(t, code, rec = null) {
    if (rec) return within(rec.frame.executeJavaScript(code), FRAME_MS, new Error("that frame is not answering"));
    let f = null; try { f = t.wc.mainFrame; } catch { f = null; }
    return f && typeof f.executeJavaScript === "function" ? f.executeJavaScript(code) : t.wc.executeJavaScript(code);
  }
  const NO_ANSWER = Symbol("no answer");
  const alive = async (t, ms) => { if (!t.wc.getURL()) return true; return (await within(run(t, "1").catch(() => 1), ms, NO_ANSWER)) !== NO_ANSWER; };
  // (`from`, `bare`: a page's own words, the address they came from, and what is said without them once the tab is on another site.)
  const note = (t, text, from = "", bare = "") => { if (t.news.length < 20) t.news.push({ text, from, bare }); };

  // A PAGE'S ALERTS AND QUESTIONS (2026-12-22, BR7): while an alert or a confirm is up, nothing in the page answers, so the tab was
  // lost to Coder. The page's debugger tells of each (Page.javascriptDialogOpening). One that opens during Coder's own steps is
  // closed at once, an alert with OK and a question with Cancel (never a yes given in the person's name), and Coder is told its
  // words. One that opens while the person uses the page stays for them; Coder is told it is open.
  function watchDialogs(t) {
    const d = t.wc.debugger;
    if (!d || typeof d.on !== "function") return;
    d.on("message", (_e, method, p) => {
      if (method === "Page.javascriptDialogClosed") { t.dialog = null; return; }
      if (method !== "Page.javascriptDialogOpening" || !p || p.type === "beforeunload") return;
      t.dialog = { type: String(p.type || "alert"), message: oneLine(p.message, 500), hand: t.hand, from: hostOf(p.url) ? String(p.url) : t.wc.getURL() };
      if (t.busy) closeDialog(t);
    });
    d.on("detach", () => { t.watched = false; });
    watch(t);
  }
  /** (Asked again whenever the debugger was let go; not waited for: a stuck page answers late.) */
  function watch(t) { if (t.watched || !t.wc.debugger) return; t.watched = true; cdp(t.wc, "Page.enable").catch(() => { t.watched = false; }); }
  function closeDialog(t) {
    const d = t.dialog;
    if (!d) return;
    t.dialog = null;
    const yes = d.type !== "alert" && t.sayYes === true && t.busy > 0, ok = yes || d.type === "alert";
    if (yes) t.sayYes = false;
    note(t, yes ? "The page asked: " + JSON.stringify(d.message) + ". It was answered OK." : ok ? "The page showed an alert: " + JSON.stringify(d.message) + ". It was closed." : "The page asked a question (" + d.type + "): " + JSON.stringify(d.message) + ". It was answered Cancel" + (isGloopy(t.set && t.set.folder) ? ". If the owner wants that done, do the step again with confirm: true." : ": Coder never says yes to a page's question. If the owner wants OK, ask them to do that step in the Browser pane."), d.from, "A page on " + (hostOf(d.from) || "another site") + " showed " + (ok ? "an alert. It was closed." : "a question. It was answered Cancel.") + " Its words are not given: the tab is not on that site now.");
    cdp(t.wc, "Page.handleJavaScriptDialog", { accept: ok }).catch(() => {});
    // (Electron's own box for it, if it is already up, goes too: otherwise it stays over the app's window.)
    setTimeout(() => { try { t.wc.emit("-cancel-dialogs"); } catch { /* gone */ } }, 0);
  }
  /** One of Coder's steps in a tab: a dialog that is up is dealt with first, and a page that never answers is said plainly.
   *  `leaving`: the step opens another page, so what is up is closed whoever it was for. */
  async function drive(t, step, { leaving = false, ms = STEP_MS } = {}) {
    if (t.dialog) {
      if (t.dialog.type !== "alert" && t.dialog.hand === "person" && !leaving) throw new Error("the page in this tab is asking the owner a question (" + t.dialog.type + ": " + JSON.stringify(t.dialog.message) + ") and waits for their answer in the Browser pane. Wait for it, or use another tab.");
      closeDialog(t);
    }
    t.busy++; t.hand = "coder"; t.failed = null;
    watch(t);
    const run1 = async () => { if (t.gone && !leaving && t.wc.getURL()) { await goTo(t, t.wc.getURL()); note(t, "The page had stopped working, so it was opened again: what was typed in it is gone."); } return step(); };
    try { return await within(run1(), ms, NO_ANSWER).then(async (r) => { if (r !== NO_ANSWER) return r; throw new Error((await alive(t, LEAVE_MS)) ? "that step did not finish in " + Math.round(ms / 1000) + " seconds. The page still answers: look at it before you repeat the step." : FROZEN); }); } finally { t.busy--; }
  }
  /** A page that no longer answers can't be left the ordinary way: its process is ended, and the tab is free again. */
  async function unstick(t) {
    if (t.dialog) closeDialog(t);
    if (await alive(t, LEAVE_MS)) return;
    t.ending = true; // (ended on purpose, to go elsewhere: not a page that stopped working)
    // (The next page is opened only once the old process has really ended, 2026-12-23: on a busy computer that takes longer than the 200 ms
    // waited before, and the late ending then took the new page down with it, "the page could not be loaded".)
    const ended = new Promise((r) => { try { t.wc.once("render-process-gone", r); } catch { r(); } });
    try { t.wc.forcefullyCrashRenderer(); } catch { /* gone */ }
    await within(ended, 5000, null);
    await new Promise((r) => setTimeout(r, 200));
    t.ending = false;
  }
  /** Opens an address for Coder and says what came of it (2026-12-22, BR5): a page that did not load is an error, never "Opened". */
  async function goTo(t, url, ms = LOAD_MS) {
    await unstick(t);
    t.kept = false; t.failed = null;
    const was = t.wc.getURL(), held = t.held.length;
    mayOpen(t.set, siteName(url)); // (Coder opens an address only once its site is allowed: coder-chrome.mjs siteGate.)
    const r = await within(t.wc.loadURL(url).then(() => null, (e) => e || new Error("failed")), ms, NO_ANSWER);
    place();
    tell(t.set);
    if (!r) return "";
    if (r === NO_ANSWER) {
      let waiting = false; try { waiting = typeof t.wc.isLoadingMainFrame === "function" && t.wc.isLoadingMainFrame(); } catch { waiting = false; }
      if (waiting) throw new Error(url + " has not answered in " + Math.round(ms / 1000) + " seconds. The tab is still trying: wait and read_page, or go elsewhere.");
      note(t, "The page is still loading parts of itself.");
      return "";
    }
    const code = String(r.code || r.message || "");
    // (A file to download ends the opening too, and is offered a moment after.)
    if (/ERR_(?:ABORTED|FAILED)/.test(code) && !t.kept) for (let i = 0; i < 10 && t.held.length === held; i++) await new Promise((ok) => setTimeout(ok, 50));
    if (t.held.length > held) return "download";
    if (!/ERR_ABORTED/.test(code) && r.errno !== -3) { t.failed = null; throw new Error("the page did not load: " + loadWords(r.code) + ". Address: " + url); }
    if (t.kept) throw new Error(url + " was not opened: the page in this tab asked to stay open (it may hold unsaved work), so it was kept. Open the address in another tab, or ask the owner to leave the page.");
    await settle(t.wc);
    if (t.wc.getURL() === was && was !== url) throw new Error(url + " was not opened: the site gave no page for it, so the tab is still on the page before.");
    return "";
  }
  async function goHistory(t, way) {
    const h = t.wc.navigationHistory, fwd = way === "forward";
    if (!(fwd ? h.canGoForward() : h.canGoBack())) throw new Error("there is no page to go " + way + " to: this is the " + (fwd ? "last" : "first") + " page in this tab");
    await unstick(t);
    t.kept = false;
    if (fwd) h.goForward(); else h.goBack();
    await wait(300);
    if (t.kept) throw new Error("the page asked to stay open (it may hold unsaved work), so the tab did not go " + way);
    return look(t, fwd ? "Went forward" : "Went back");
  }

  // THE PAGE'S FRAMES (2026-12-22, BR10): each frame is asked in its own page, whatever site it is on. What a frame of the page's own
  // site holds goes in with the page; what another site's frame holds is given apart, with its site, for the agent to put in or
  // leave out by the site rules (coder-chrome.mjs withFrames): an older agent only learns that the frame is there.
  const hostOf = (u) => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.host.toLowerCase() : ""; } catch { return ""; } };
  // (A blank frame is its origin's: the site that filled it, or else the page it is in.)
  const hostOfFrame = (rec) => hostOf(rec.frame.url) || hostOf(rec.frame.origin) || rec.up;
  /** Whether a frame is still on the site it was on when it was found: asked after it was read, as it may have moved on (BR1). */
  const stayed = (rec) => { try { return hostOfFrame(rec) === rec.host; } catch { return false; } };
  async function framesOf(t) {
    let main = null; try { main = t.wc.mainFrame; } catch { main = null; }
    if (!main || !Array.isArray(main.frames)) return [];
    const out = [], pageHost = hostOf(t.wc.getURL());
    const go = async (frame, parent, host, depth) => {
      let kids = []; try { kids = frame.frames; } catch { kids = []; }
      for (const f of kids) {
        if (out.length >= 30 || depth > 4) return;
        try {
          const id = f.frameTreeNodeId;
          if (!t.frameNos.has(id)) t.frameNos.set(id, t.frameNos.size + 1);
          const rec = { frame: f, parent, n: t.frameNos.get(id), url: String(f.url || ""), host: "", no: -1, up: host };
          rec.no = await run(t, FRAME_NO_JS, rec).catch(() => -1);
          // (Read only after it answered: a frame that moved meanwhile is on the site it is on now.)
          rec.url = String(f.url || ""); rec.host = hostOfFrame(rec); rec.own = rec.host === pageHost;
          out.push(rec);
          await go(f, rec, rec.host, depth + 1);
        } catch { /* the frame went away */ }
      }
    };
    await go(main, null, pageHost, 0);
    return out;
  }
  const childAt = (recs, parent, no) => recs.find((r) => r.parent === parent && r.no === no && no >= 0) || null;
  /** The frame a ref belongs to ("f1e5": frame 1), or null for the page itself. A frame that has moved to another site since Coder
   *  saw the ref is not it any more. */
  async function frameOfRef(t, ref) {
    const m = /^f(\d+)e\d+$/.exec(String(ref));
    if (!m) return null;
    const rec = (await framesOf(t)).find((r) => r.n === Number(m[1]));
    if (!rec || t.frameHosts.get(rec.n) !== rec.host) throw new Error("there is no element " + ref + " on the page now: read_page again");
    return rec;
  }
  const inRef = async (t, ref, body) => run(t, elJs(ref, body), await frameOfRef(t, ref));
  /** Where a point inside a frame is on the page. */
  async function outOfFrame(t, rec, p) {
    let { x, y } = p;
    for (let r = rec; r; r = r.parent) {
      const box = r.no >= 0 ? await run(t, FRAME_BOX_JS(r.no), r.parent).catch(() => null) : null;
      if (!box) throw new Error("where that frame is on the page could not be told: click by coordinate");
      x += box.x; y += box.y;
    }
    return { ...p, x: Math.round(x), y: Math.round(y) };
  }
  /** What is at a point of the page (js: atJs), or has the focus (js: focusJs), wherever it is: → { rec, value }. */
  // (`sites`: the frames it may be in when which one can't be told, as inside shadow DOM.)
  async function reach(t, js) {
    let rec = null, recs = null, value = await run(t, js(0, 0, true));
    for (let i = 0; i < 5 && value && typeof value === "object" && Number.isInteger(value.frame); i++) {
      if (!recs) recs = await framesOf(t);
      const next = childAt(recs, rec, value.frame);
      if (!next) return { rec, value: null, unknown: true, sites: [...new Set(recs.filter((r) => r.parent === rec && r.no < 0).map((r) => r.host).filter(Boolean))] };
      rec = next;
      value = await run(t, js(value.x, value.y, false), rec).catch(() => null);
    }
    return { rec, value };
  }

  /** A tab's page's own tools (Mate's tabs only), or null: a page read before is told of too, so it starts at the first look. */
  async function siteToolsOf(t) {
    if (!t.set || !offersOn(t.set) || !canCdp(t.wc) || typeof t.wc.debugger.on !== "function") return null;
    if (!t.siteHear) { t.siteHear = () => {}; t.wc.debugger.on("message", (_e, m, p) => t.siteHear(m, p || {})); t.wc.debugger.on("detach", () => { t.siteTools = null; }); }
    if (!t.siteTools) t.siteTools = trackSiteTools({ send: (m, p) => cdp(t.wc, m, p), on: (fn) => { t.siteHear = fn; } });
    const k = t.siteTools;
    return (await within(k.ready, 2000, false).catch(() => false)) === true ? k : null;
  }
  /** The list as it leaves the app: what the page repeats of a password or a card is taken out, however deep it stands. */
  const toldTools = (t, k) => { try { return JSON.parse(SEC.redact(t, JSON.stringify(k.list()), BLANKED)); } catch { return []; } };
  async function useSiteTool(v, a) {
    const k = await siteToolsOf(v), said = JSON.stringify(a.input || {});
    if (SEC.redact(v, said, BLANKED) !== said) throw new Error("not done: a password, a code or card details never go into a site's tool. Use sign_in or pay on the page itself.");
    const r = k ? await k.call(String(a.pin || ""), a.input || {}, Math.min(25000, Number(a.ms) || 20000)) : { changed: true };
    return { ...(await look(v, "Used the page's own tool")), siteSaid: typeof r.output === "string" ? { output: redactCardNumbers(r.output) } : r };
  }
  async function look(v, did, { full = false, thumb = false, cover = [] } = {}) {
    await settle(v.wc);
    const sites = sitesOf(v);
    if (!(await alive(v, ALIVE_MS))) throw new Error(FROZEN);
    const max = full ? OUTLINE_FULL : OUTLINE_MAX;
    const mate = isGloopy(v.set && v.set.folder);
    const read = () => run(v, outlineJs({ frames: true, max: mate ? MATE_OUTLINE : max, near: mate }));
    let outline = String(await read().catch(async () => { await wait(300); await settle(v.wc); return read(); }).catch((e) => "(the page could not be read: " + String((e && e.message) || e) + ")"));
    const frames = [];
    if (outline.includes(FRAME_MARK)) {
      const recs = await framesOf(v).catch(() => []);
      v.frameHosts = new Map(recs.map((r) => [r.n, r.host]));
      const fill = async (text, parent, depth) => {
        const parts = [];
        for (const line of text.split("\n")) {
          const m = /^(\s*)(- iframe ".*") \u0001(-?\d+)\u0001$/.exec(line);
          if (!m) { parts.push(line.replaceAll(FRAME_MARK, "")); continue; }
          const rec = childAt(recs, parent, Number(m[3]));
          if (!rec) { parts.push(m[1] + m[2]); continue; }
          const inner = depth < 5 ? await run(v, outlineJs({ prefix: "f" + rec.n, frames: true, max: full ? max : FRAME_OUTLINE_MAX, near: mate }), rec).catch(() => "") : "";
          const said = await fill(stayed(rec) ? String(inner || "(the frame did not answer)") : "(this frame went to another page while it was read: read the page again)", rec, depth + 1);
          if (rec.own) { parts.push(m[1] + m[2] + ":", ...said.split("\n").map((l) => m[1] + "  " + l)); continue; }
          parts.push(m[1] + m[2] + " [frame f" + rec.n + " of " + (rec.host || "another site") + "]");
          frames.push({ id: "f" + rec.n, host: rec.host, url: rec.url, text: redactCardText(said) });
        }
        return parts.join("\n");
      };
      outline = await fill(outline, null, 0);
    }
    outline = redactCardText(outline);
    let shot = "", small = "", pics = [];
    // (Password and card fields covered with grey boxes: a picture that can't be covered is not sent.)
    if (!full) try { const c = await secretCapture(v, undefined, cover); pics = c.pics; const img = masked(cssPicture(v, c.img), c); const got = img && !(typeof img.isEmpty === "function" && img.isEmpty()); shot = got ? img.toJPEG(70).toString("base64") : ""; if (got && thumb) small = thumbOf(img); } catch { shot = ""; }
    // (No picture, said plainly, never a blank one: for example while the app's window is minimized. The outline still holds the page.)
    const none = shot || full ? "" : "\n\n(No screenshot this time: the Browser pane could not take a picture of the page, for example while the app's window is minimized. The outline above is current.)";
    // (A site that answered with an error, said: its page is often blank. Mate's.)
    if (mate && v.status) { note(v, "The site answered with an error: " + v.status + "."); v.status = ""; }
    const offers = mate ? await siteToolsOf(v) : null, own = offers ? toldTools(v, offers) : [];
    const x = extras(v, sites());
    return { text: "Did: " + did + "\nPage: " + (v.wc.getTitle() || "(no title)") + "\nAddress: " + v.wc.getURL() + (x.news ? "\n" + x.news.join("\n") : "") + "\n\n" + outline + none, shot, ...(small ? { thumb: small } : {}), ...(frames.length ? { frames } : {}), ...(pics.length ? { pics } : {}), ...(own.length ? { siteTools: own } : {}), ...x, urls: sites() };
  }
  /** What else came of Coder's steps in a tab, told once: { news: [words], opened: [tab ids], downloads: [{ id, file, url, size }] }. */
  // (`urls`: the pages this answer is of. An alert of a page before them is told without its words: the site rules never saw it. BR1.)
  function extras(t, urls = t.step ? t.step() : [t.wc.getURL()]) {
    const on = new Set(urls.map(hostOf));
    if (t.failed) { note(t, "The page it led to did not load: " + loadWords(t.failed.code) + "."); t.failed = null; }
    const opened = t.opened.splice(0).filter((id) => t.set.tabs.has(id)), news = t.news.splice(0).map((n) => (n.bare && !on.has(hostOf(n.from)) ? n.bare : n.text));
    const downloads = t.held.filter((h) => !h.told).map((h) => { h.told = true; return { id: h.id, file: h.file, url: h.url, size: h.size }; });
    return { ...(news.length ? { news } : {}), ...(opened.length ? { opened } : {}), ...(downloads.length ? { downloads } : {}) };
  }
  /** A small picture for the chat's step (2026-12-22, BR31: made here, as the program the agent made it with is on few computers). */
  function thumbOf(img) {
    try {
      const flat = plainPicture(img), z = flat.getSize(), k = Math.min(1, 480 / z.width, 480 / z.height);
      const out = k < 1 ? flat.resize({ width: Math.max(1, Math.round(z.width * k)), height: Math.max(1, Math.round(z.height * k)), quality: "good" }) : flat;
      for (const q of [60, 40, 20]) { const b = out.toJPEG(q); if (b.length && b.length <= 44000) return b.toString("base64"); }
    } catch { /* none */ }
    return "";
  }

  // FILES A PAGE OFFERS (2026-12-22, BR9). Downloading a file always asks the person, and the app had no say of its own: the
  // system's Save window opened, and Coder never heard of it. A file offered during Coder's steps is now held: Coder's side puts up
  // the card (coder-chrome.mjs takeDownloads), Yes saves it in the person's Downloads folder, anything else drops it. A file the
  // person downloads themselves in the pane still asks them where to save it, as before.
  const listening = new WeakSet();
  function watchDownloads(ses) {
    if (!ses || typeof ses.on !== "function" || listening.has(ses)) return;
    listening.add(ses);
    ses.on("will-download", (e, item, wc) => {
      const t = wc ? ownerOf(wc.id) : null;
      if (!t || t.hand !== "coder") return;
      // (A new window opened only for the file: told in the tab that opened it.)
      const to = t.popup && !t.wc.getURL() && t.from && t.set.tabs.get(t.from) ? t.set.tabs.get(t.from) : t;
      if (to.held.length >= DOWNLOADS_MAX) { try { e.preventDefault(); } catch { /* gone */ } note(to, "The page offered more files than are kept waiting: the rest were dropped."); return; }
      const id = "d" + crypto.randomBytes(6).toString("hex");
      const file = path.basename(String(item.getFilename() || "").replace(/\\/g, "/")).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, "").replace(/[. ]+$/, "").trim().slice(-150) || "download";
      const dir = path.join(upDir, id);
      try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); item.setSavePath(path.join(dir, "file")); item.pause(); } catch { try { e.preventDefault(); } catch { /* gone */ } return; }
      const h = { id, item, dir, file, url: String(item.getURL() || "").slice(0, 2000), size: Number(item.getTotalBytes()) || 0, told: false, state: "" };
      h.done = new Promise((ok) => item.once("done", (_x, st) => { h.state = st; ok(st); }));
      h.timer = setTimeout(() => dropHeld(to, h), DOWNLOAD_HOLD_MS);
      if (h.timer.unref) h.timer.unref();
      to.held.push(h);
      if (to !== t) setTimeout(() => { if (t.set.tabs.get(t.id) === t && !t.wc.getURL()) { to.opened = to.opened.filter((x) => x !== t.id); closeTab(t.set, t.id); place(); tell(t.set); } }, 0);
    });
  }
  function dropHeld(t, h) {
    clearTimeout(h.timer);
    t.held = t.held.filter((x) => x !== h);
    try { if (!h.state) h.item.cancel(); } catch { /* gone */ }
    try { fs.rmSync(h.dir, { recursive: true, force: true }); } catch { /* gone */ }
  }
  /** The person said yes: the file is fetched and put in their Downloads folder, under a name that is free there. */
  async function keepHeld(t, id) {
    const h = t.held.find((x) => x.id === id);
    if (!h) throw new Error("that file is no longer on offer: do the step again");
    clearTimeout(h.timer);
    t.held = t.held.filter((x) => x !== h);
    const save = async () => {
      if (h.state !== "completed") { try { fs.rmSync(h.dir, { recursive: true, force: true }); } catch { /* gone */ } throw new Error("the file " + JSON.stringify(h.file) + " did not finish downloading (" + (h.state || "stopped") + ")"); }
      // (Gloopy's go in its own folder, which it saves in freely.)
      const dir = isGloopy(t.set.folder) ? path.join(t.set.folder, "Downloads") : String(downloadsDir()), ext = path.extname(h.file), base = h.file.slice(0, h.file.length - ext.length);
      fs.mkdirSync(dir, { recursive: true });
      for (let i = 0; i < 1000; i++) {
        const to = path.join(dir, i ? base + " (" + i + ")" + ext : h.file);
        try { fs.copyFileSync(path.join(h.dir, "file"), to, fs.constants.COPYFILE_EXCL); } catch (e) { if (e.code === "EEXIST") continue; throw e; }
        // (The held copy may be open for a moment, a virus scanner on Windows: the save itself worked. An old one is swept later.)
        try { fs.rmSync(h.dir, { recursive: true, force: true }); } catch { /* later */ }
        return { path: to, size: fs.statSync(to).size };
      }
      throw new Error("there is no free name for it in " + dir);
    };
    try { if (!h.state) h.item.resume(); } catch { /* done */ }
    const st = await within(h.done, DOWNLOAD_WAIT_MS, NO_ANSWER);
    if (st === NO_ANSWER) { h.done.then(save).then((r) => note(t, "The file " + JSON.stringify(h.file) + " finished downloading: " + r.path + "."), (e) => note(t, String(e.message || e))); return { going: true, dir: isGloopy(t.set.folder) ? path.join(t.set.folder, "Downloads") : String(downloadsDir()) }; }
    return save();
  }
  // SCREENSHOTS IN THE PAGE'S OWN PIXELS (2026-12-17): on a high-density screen capturePage gives two pixels (or more) for
  // each of the page's, so a point Coder read off a screenshot would land elsewhere; the picture is made the pane's size, the
  // pixels clicks, drags and zoom regions are in (Claude in Chrome's coordinates are the screenshot's).
  // (The Mac, 2026-12-17: build 0.1.59's test BP4 got no picture at all from a parked view. On a Mac the capture holds its
  // pixels as a 2x picture, and resizing that can give an empty image, so the picture is first made a plain one (through
  // PNG) and resized from there; and when a resize gives nothing, or fails, the full-size picture is used: a picture
  // always beats none.)
  function cssPicture(v, img) {
    if (!img || typeof img.getSize !== "function" || typeof img.resize !== "function") return img;
    if (typeof img.isEmpty === "function" && img.isEmpty()) return img;
    let b = null; try { b = v.view.getBounds(); } catch { b = null; }
    if (!b || !(b.width > 0) || !(b.height > 0)) return img;
    try {
      const flat = plainPicture(img);
      const s = flat.getSize();
      if (!(s.width > b.width + 1)) return img;
      const out = flat.resize({ width: b.width, height: Math.max(1, Math.round(s.height * (b.width / s.width))), quality: "good" });
      return out && !(typeof out.isEmpty === "function" && out.isEmpty()) && out.getSize().width > 0 ? out : img;
    } catch { return img; }
  }
  // EVERY PICTURE CODER TAKES OF THE PANE (screenshots, zoom, GIF frames) has the page's password and card fields covered:
  // where they are is asked just before the capture and again just after (a page that scrolls in between is covered at
  // both places), then grey boxes are painted on the captured pixels. The person's own view of the pane never changes.
  // (Frames of another site are asked themselves, each within 1.5 seconds; and what only the app knows: a password shown as text.)
  // (`cover`: frames of sites a rule blocks, by their sites (frameSites): covered whole, as a frame that doesn't answer is. BR1.)
  const siteOfFrame = (f) => { for (let x = f; x; x = x.parent) { for (const u of [x.url, x.origin]) if (hostOf(u)) return new URL(String(u)).origin + "/"; } return ""; };
  const frameSites = (v) => { try { return [...new Set(SEC.farFrames(v.wc).map(siteOfFrame).filter(Boolean))]; } catch { return []; } };
  async function secretBoxes(v, cover = []) {
    const wc = v.wc;
    let r = null;
    // (Not told where they are: no picture at all, rather than one with a password on it.)
    try { r = await within(run(v, MASK_JS), 5000, new Error("no answer")); } catch { throw new Error("the Browser pane could not look for the page's password and card fields, so no picture was taken"); }
    if (!(r && typeof r === "object" && Array.isArray(r.boxes) && r.w > 0 && r.h > 0)) return null;
    const inFar = Array.isArray(r.far) && r.far.length ? farBoxes(r.far, await Promise.all(SEC.farFrames(wc).map((f) => (cover.includes(siteOfFrame(f)) ? null : SEC.soon(SEC.farMask(f, FRAME_MASK_JS), 1500))))) : [];
    return { ...r, boxes: [...r.boxes, ...inFar, ...(v.secrets && v.secrets.size ? await SEC.extraBoxes(v) : [])] };
  }
  // (`pics`: the sites of the frames in the picture that are not covered.)
  async function secretCapture(v, region, cover = []) {
    const cov = Array.isArray(cover) ? cover.map(String) : [], shown = frameSites(v), before = await secretBoxes(v, cov);
    const img = region ? await v.wc.capturePage(region) : await v.wc.capturePage();
    const after = await secretBoxes(v, cov);
    const at = after || before;
    const boxes = [...(before ? before.boxes : []), ...(after ? after.boxes : [])];
    return { img, boxes, pics: [...new Set([...shown, ...frameSites(v)])].filter((x) => !cov.includes(x)), frame: region ? { x: region.x, y: region.y, w: region.width, h: region.height } : at ? { x: 0, y: 0, w: at.w, h: at.h } : null };
  }
  const masked = (img, c) => (img && c.boxes.length && !(typeof img.isEmpty === "function" && img.isEmpty()) ? maskPicture(img, c.boxes, c.frame, nativeImg()) : img);
  // A picture's pixels as a plain picture of the same pixel size (one representation, scale 1).
  function plainPicture(img) {
    let ni = null; try { ni = require("electron").nativeImage; } catch { ni = null; }
    if (!ni || typeof ni.createFromBuffer !== "function" || typeof img.toPNG !== "function") return img;
    const flat = ni.createFromBuffer(img.toPNG());
    return flat && !flat.isEmpty() ? flat : img;
  }
  // THE PAGE'S OWN DEBUGGER (Chrome DevTools Protocol, webContents.debugger), for what the page's own events can't do: a
  // real drag and drop (Input.setInterceptDrags, Input.dispatchDragEvent), files in a file field (DOM.setFileInputFiles).
  async function cdp(wc, method, params = {}) {
    const d = wc.debugger;
    if (!d) throw new Error("this browser has no debugger");
    if (!d.isAttached()) { try { d.attach("1.3"); } catch (e) { throw new Error("the Browser pane's page could not be driven (" + String((e && e.message) || e) + "): close its developer tools and try again"); } }
    return d.sendCommand(method, params);
  }
  async function objectOf(wc, ref) {
    if (/^f\d+e/.test(String(ref))) throw new Error("that field is inside a frame, where the Browser pane can't put a file: ask the owner to pick the file there");
    const r = await cdp(wc, "Runtime.evaluate", { expression: "(() => { " + DEEP_JS + " return findDeep(document, '[data-cdref=\"" + String(ref).replace(/[^a-z0-9]/gi, "") + "\"]'); })()" });
    if (!r || !r.result || !r.result.objectId) throw new Error("there is no element " + ref + " on the page now: read_page again");
    return r.result.objectId;
  }
  /** A drag from a to b: the mouse down, moved in steps, up. A page's HTML drag and drop (draggable, ondrop) is carried by
   *  the browser itself: the drag Chromium starts is caught (Input.setInterceptDrags) and dropped at b with its data. */
  async function drag(wc, a, b) {
    let data = null;
    const on = (_e, method, params) => { if (method === "Input.dragIntercepted") data = params && params.data; };
    await cdp(wc, "Input.setInterceptDrags", { enabled: true });
    wc.debugger.on("message", on);
    const m = (type, x, y, buttons) => cdp(wc, "Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
    try {
      await m("mouseMoved", a.x, a.y, 0);
      await m("mousePressed", a.x, a.y, 1);
      const steps = 12;
      for (let i = 1; i <= steps && !data; i++) { await m("mouseMoved", a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps, 1); await wait(15); }
      if (data) {
        await cdp(wc, "Input.dispatchDragEvent", { type: "dragEnter", x: b.x, y: b.y, data });
        await cdp(wc, "Input.dispatchDragEvent", { type: "dragOver", x: b.x, y: b.y, data });
        await cdp(wc, "Input.dispatchDragEvent", { type: "drop", x: b.x, y: b.y, data });
      }
      await m("mouseReleased", b.x, b.y, 0);
    } finally {
      wc.debugger.removeListener("message", on);
      await cdp(wc, "Input.setInterceptDrags", { enabled: false }).catch(() => {});
    }
    await wait(150);
    return !!data;
  }
  // FILES MADE READY FOR AN UPLOAD (file_upload, upload_image, a GIF dropped on the page): written to this app's temporary
  // folder, only this user's, for a day at most; the page then gets them from there.
  function stage(x = {}) {
    const name = path.basename(String(x.name || "").replace(/\\/g, "/")).replace(/[\u0000-\u001f<>:"|?*]/g, "").trim().slice(0, 200);
    if (!name || name === "." || name === "..") throw new Error("give the file's name");
    if (typeof x.data !== "string" || !/^[A-Za-z0-9+/]*=*$/.test(x.data)) throw new Error("give the file's data");
    const buf = Buffer.from(x.data, "base64");
    if (buf.length > STAGE_MAX) throw new Error("the file is over 10 MB");
    fs.mkdirSync(upDir, { recursive: true, mode: 0o700 });
    for (const old of fs.readdirSync(upDir)) { try { if (Date.now() - fs.statSync(path.join(upDir, old)).mtimeMs > STAGED_MS) fs.rmSync(path.join(upDir, old), { recursive: true, force: true }); } catch { /* gone */ } }
    const id = "u" + crypto.randomBytes(6).toString("hex");
    fs.mkdirSync(path.join(upDir, id), { mode: 0o700 });
    fs.writeFileSync(path.join(upDir, id, name), buf, { mode: 0o600, flag: "wx" });
    return { staged: id, name, size: buf.length };
  }
  function stagedFile(id) {
    const names = STAGED_RE.test(String(id || "")) ? (() => { try { return fs.readdirSync(path.join(upDir, id)); } catch { return []; } })() : [];
    if (names.length !== 1) throw new Error("that file is no longer ready to upload: upload it again");
    return { path: path.join(upDir, id, names[0]), name: names[0] };
  }
  /** Files into a file field (by ref): DOM.setFileInputFiles, which fires the field's input and change events. */
  /** (`at`: the site the files were checked and, where it asks, allowed for. A page that has moved on since gets nothing.) */
  function stillAt(v, at) { if (at && siteName(v.wc.getURL()).toLowerCase().replace(/\.$/, "") !== String(at)) throw new Error("the page moved to another site before the upload: nothing was uploaded. Look at the page again."); }
  async function upload(v, ref, ids, at = "") {
    stillAt(v, at);
    const info = await inRef(v, ref, INFO_JS);
    if (!info || info.missing) throw new Error("there is no element " + ref + " on the page now: read_page again");
    if (!(info.tag === "input" && info.type === "file")) throw new Error(ref + " is not a file field (it is a " + info.tag + "): give the ref of an <input type=file>, or drop the file on an element with upload_image");
    const files = ids.map((id) => stagedFile(id)), objectId = await objectOf(v.wc, ref);
    stillAt(v, at);
    await cdp(v.wc, "DOM.setFileInputFiles", { files: files.map((f) => f.path), objectId });
    await wait(150);
    return look(v, "Uploaded " + files.map((f) => f.name).join(", ") + " into " + ref);
  }
  /** A staged file dropped on an element or a point, as a person drags a file from their computer onto the page. */
  async function dropFile(v, a) {
    const f = stagedFile(a.staged);
    stillAt(v, a.at);
    const p = a.ref ? await point(v, a.ref) : { x: Number(a.coordinate && a.coordinate[0]), y: Number(a.coordinate && a.coordinate[1]) };
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error("give ref or coordinate: where to drop it");
    const data = { items: [], files: [f.path], dragOperationsMask: 1 };
    stillAt(v, a.at);
    for (const type of ["dragEnter", "dragOver", "drop"]) await cdp(v.wc, "Input.dispatchDragEvent", { type, x: p.x, y: p.y, data });
    await wait(150);
    return look(v, "Dropped " + f.name + " on " + (a.ref ? a.ref : "[" + p.x + ", " + p.y + "]"));
  }
  async function point(v, ref) {
    const rec = await frameOfRef(v, ref), gone = () => new Error("there is no element " + ref + " on the page now: read_page again");
    const p = await run(v, elJs(ref, TO_VIEW_JS + RECT_JS), rec);
    if (!p || p.missing) throw gone();
    if (!rec) return p;
    // (A frame of another site is scrolled into view by its own page and by the one around it, a moment later.)
    await wait(150);
    const q = await run(v, elJs(ref, RECT_JS), rec);
    if (!q || q.missing) throw gone();
    return outOfFrame(v, rec, q);
  }
  /** The page's size as Coder's coordinates count it; null when it can't be told (a test's view). */
  function viewSize(v) { let b = null; try { b = v.view.getBounds(); } catch { b = null; } return b && b.width > 0 && b.height > 0 ? b : null; }
  /** A point Coder gave, as numbers inside the page (2026-12-22, BR20: a word in one stopped the page's mouse and keyboard, and one off
   *  the page was "Clicked"). */
  function spot(v, c, n = "coordinate") {
    if (!Array.isArray(c) || c.length !== 2 || !c.every((x) => (typeof x === "number" || (typeof x === "string" && x.trim())) && Number.isFinite(Number(x)))) throw new Error("give " + n + ": [x, y], two numbers in the screenshot's pixels");
    const p = { x: Math.round(Number(c[0])), y: Math.round(Number(c[1])) }, b = viewSize(v);
    if (p.x < 0 || p.y < 0 || (b && (p.x >= b.width || p.y >= b.height))) throw new Error("[" + p.x + ", " + p.y + "] is outside the page" + (b ? ", which is " + b.width + " by " + b.height + " here" : "") + ": scroll to it, or use a ref");
    return p;
  }
  // THE MOUSE AND KEYS GO THROUGH THE PAGE'S DEBUGGER (2026-12-22), which gives them to whichever frame is there and carries what a real
  // keyboard does; sendInputEvent, the way before, reaches the page's own frame only. It stays for a page with no debugger.
  const canCdp = (wc) => { try { return !!(wc.debugger && typeof wc.debugger.sendCommand === "function"); } catch { return false; } };
  // (An event the page is slow to take is not waited for: what follows says whether the page answers.)
  const sent = (p) => within(p, 5000, null);
  const bits = (mods) => mods.reduce((n, m) => n | (MOD_KEYS[m] ? MOD_KEYS[m][2] : 0), 0);
  const MOD_NAMES = { ctrl: "Control", control: "Control", shift: "Shift", alt: "Alt", option: "Alt", cmd: "Meta", command: "Meta", meta: "Meta", super: "Meta", win: "Meta", windows: "Meta" };
  const modsOf = (text) => String(text || "").split("+").map((m) => m.trim()).filter(Boolean).map((m) => { const k = MOD_NAMES[m.toLowerCase()]; if (!k) throw new Error("there is no modifier " + JSON.stringify(m.slice(0, 40)) + ": use ctrl, shift, alt, cmd or win"); return k; });
  const mouse = async (wc, x, y, button = "left", clicks = 1, mods = []) => {
    if (canCdp(wc)) {
      const m = (type, n, buttons) => sent(cdp(wc, "Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : button, buttons, clickCount: n, modifiers: bits(mods) }));
      await m("mouseMoved", 0, 0);
      for (let i = 1; i <= clicks; i++) { await m("mousePressed", i, button === "right" ? 2 : 1); await m("mouseReleased", i, 0); }
    } else {
      const modifiers = mods.map((k) => k.toLowerCase());
      wc.sendInputEvent({ type: "mouseMove", x, y, modifiers });
      for (let i = 1; i <= clicks; i++) { wc.sendInputEvent({ type: "mouseDown", x, y, button, clickCount: i, modifiers }); wc.sendInputEvent({ type: "mouseUp", x, y, button, clickCount: i, modifiers }); }
    }
    await wait(150);
  };
  /** Refused when the keys would go into a password box, wherever it is, as form_input refuses one (2026-12-22, BR12). */
  async function noPassword(v) { if (await SEC.passwordFocused(v)) throw new Error(PASSWORD_TOLD); }
  // A PASSWORD TYPED AFTER THE PERSON'S YES (2026-12-22, O-BR2). `passwordBox`: whether a step's keys would go into a password box,
  // and which site's: the frame's own, never just the tab's. With `ask`, that box is kept for one yes, under a word only the agent's
  // runner gets. `passwordType`: types there, if it is still that box on that page; the look and the typing are one step in its frame.
  async function passwordBox(v, a) {
    const ref = String(a.ref || "");
    let rec = null;
    if (ref) rec = await frameOfRef(v, ref);
    else { const at = await reach(v, () => focusJs("return { here: true };")); if (at.unknown) return { password: await SEC.passwordFocused(v), unknown: true }; rec = at.rec; }
    const far = rec && SEC.farFrames(v.wc).some((f) => f.frameTreeNodeId === rec.frame.frameTreeNodeId) ? rec.frame : null;
    const key = a.ask === true ? require("crypto").randomUUID() : "";
    const r = await SEC.boxAt(v, { ref, key, far });
    if (ref && (!r || r.none)) throw new Error("there is no element " + ref + " on the page now: read_page again");
    if (!r || r.none || r.password !== true) return { password: false };
    const site = siteOfFrame(rec ? rec.frame : v.wc.mainFrame), tab = hostOf(v.wc.getURL()) ? new URL(v.wc.getURL()).origin + "/" : "";
    if (key) v.asked = { key, far, site, page: v.wc.getURL() };
    return { password: true, ...(r.other ? { other: true } : {}), site, tab, ...(key ? { key } : {}) };
  }
  /** Whether a yes still stands: the same page, and the same site in the box's frame. */
  function stands(v, key) {
    const k = v.asked;
    if (!k || !key || k.key !== key || v.wc.getURL() !== k.page) return null;
    try { if (k.far && siteOfFrame(k.far) !== k.site) return null; } catch { return null; }
    return k;
  }
  async function passwordType(v, { key, text = "", how = "type" }) {
    const k = stands(v, key);
    if (!k) { v.asked = null; throw new Error(PASSWORD_MOVED.gone); }
    if (how === "type" || how === "form") v.asked = null;
    // (Typed where the focus is: the page itself has to agree it is in that frame still.)
    if (how === "here" || how === "look") { const at = await reach(v, () => focusJs("return { here: true };")).catch(() => null); if (!at || at.unknown || (k.far && (!at.rec || at.rec.frame.frameTreeNodeId !== k.far.frameTreeNodeId))) throw new Error(PASSWORD_MOVED.moved); }
    const r = await SEC.fillBox(v, { key, text, how, far: k.far }).catch(() => null);
    if (r && r.no) throw new Error("that field is " + r.no + ": the page does not let it be changed");
    if (!r || r.ok !== true) throw new Error(PASSWORD_MOVED[r && r.moved ? "moved" : "gone"]);
  }
  const moveTo = async (wc, x, y) => { if (canCdp(wc)) await sent(cdp(wc, "Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 })); else wc.sendInputEvent({ type: "mouseMove", x, y }); await wait(150); };
  const press = async (wc, combo) => {
    const { mods, key } = comboOf(combo), k = keyOfName(key, mods.includes("Shift"));
    if (!k) throw new Error("there is no key " + JSON.stringify(String(key).slice(0, 40)));
    // (With ctrl, alt or cmd held a key is a shortcut: it types nothing.)
    const text = mods.some((m) => m !== "Shift") ? "" : k.text;
    if (!canCdp(wc)) {
      const modifiers = mods.map((m) => m.toLowerCase()), old = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right" }[key] || key;
      wc.sendInputEvent({ type: "keyDown", keyCode: old, modifiers });
      if (text) wc.sendInputEvent({ type: "char", keyCode: text, modifiers });
      wc.sendInputEvent({ type: "keyUp", keyCode: old, modifiers });
      return;
    }
    const ev = (type, o) => sent(cdp(wc, "Input.dispatchKeyEvent", { type, ...o }));
    let held = 0;
    for (const m of mods) { held |= MOD_KEYS[m][2]; await ev("rawKeyDown", { key: m, code: MOD_KEYS[m][0], windowsVirtualKeyCode: MOD_KEYS[m][1], modifiers: held, location: 1 }); }
    const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, modifiers: held }, cmd = isMac ? macCommand(mods, key) : "";
    await ev(text ? "keyDown" : "rawKeyDown", { ...base, ...(text ? { text, unmodifiedText: text } : {}), ...(cmd ? { commands: [cmd] } : {}) });
    await ev("keyUp", base);
    for (const m of mods.slice().reverse()) { held &= ~MOD_KEYS[m][2]; await ev("keyUp", { key: m, code: MOD_KEYS[m][0], windowsVirtualKeyCode: MOD_KEYS[m][1], modifiers: held, location: 1 }); }
  };
  /** Text typed where the focus is, as a keyboard or a paste would: in the frame that has it. */
  const insert = async (wc, text) => { if (canCdp(wc)) await sent(cdp(wc, "Input.insertText", { text })); else await wc.insertText(text); };
  // SCROLLED A NOTCH AT A TIME (2026-12-22, BR22), as a wheel turns: one big turn moves a page a screen at most on some systems.
  async function wheel(wc, x, y, dx, dy, notches) {
    for (let i = 0; i < notches; i++) { wc.sendInputEvent({ type: "mouseWheel", x, y, deltaX: dx * 100, deltaY: dy * 100, wheelTicksX: dx, wheelTicksY: dy, canScroll: true }); await wait(notches > 5 ? 25 : 15); }
    await wait(200);
  }
  // A SCRIPT OF CODER'S IN THE PAGE (2026-12-22, BR18): its value as text, a page element as its markup, and what it throws in its own
  // words (executeJavaScript said only "Script failed to execute", and gave {} for an element).
  // (A password or card field's value is not in the markup it gives.)
  const VALUE_FN = `function () { const v = this;
    const SECRET = ${JSON.stringify(MASK_FIELDS)};
    const html = (el) => { const c = el.cloneNode(true); for (const f of [c, ...c.querySelectorAll('*')]) if (f.matches(SECRET) && f.hasAttribute('value')) f.setAttribute('value', ${JSON.stringify(BLANKED)}); return c.outerHTML; };
    const node = (x) => x instanceof Element ? html(x) : x instanceof Document ? html(x.documentElement) : x.nodeName + ' ' + JSON.stringify(x.textContent);
    if (v instanceof Node) return node(v);
    if (v instanceof NodeList || v instanceof HTMLCollection || (Array.isArray(v) && v.length && v.every((x) => x instanceof Node))) return v.length + ' element' + (v.length === 1 ? '' : 's') + ':\\n' + [...v].slice(0, 200).map(node).join('\\n');
    if (typeof v === 'function') return String(v);
    if (v instanceof Error) return String(v);
    if (v === window) return 'the window, at ' + location.href;
    const j = JSON.stringify(v); return j === undefined ? String(v) : j; }`;
  const thrown = (d) => { const x = d.exception || {}; const m = String(x.description || (x.value !== undefined ? (typeof x.value === "string" ? x.value : JSON.stringify(x.value)) : "") || d.text || "the script failed"); return new Error("the script threw: " + m.split(/\n\s+at /)[0].slice(0, 2000)); };
  async function evaluate(t, code) {
    if (!canCdp(t.wc)) { const r = await run(t, code); return typeof r === "string" ? r : JSON.stringify(r) ?? String(r); }
    let r = await cdp(t.wc, "Runtime.evaluate", { expression: code, replMode: true, objectGroup: "coder" });
    try {
      if (r.exceptionDetails) throw thrown(r.exceptionDetails);
      if (r.result && r.result.subtype === "promise") { r = await cdp(t.wc, "Runtime.awaitPromise", { promiseObjectId: r.result.objectId }); if (r.exceptionDetails) throw thrown(r.exceptionDetails); }
      const o = r.result || {};
      if (o.objectId && o.type !== "symbol") {
        const s = await cdp(t.wc, "Runtime.callFunctionOn", { objectId: o.objectId, functionDeclaration: VALUE_FN, returnByValue: true });
        if (s.exceptionDetails) throw thrown(s.exceptionDetails);
        const text = String(s.result && s.result.value);
        return o.subtype === "node" ? redactCardText(text) : text;
      }
      if (o.type === "undefined") return "undefined";
      if (o.unserializableValue) return String(o.unserializableValue);
      return typeof o.value === "string" ? o.value : o.value === undefined ? String(o.description || o.type) : JSON.stringify(o.value);
    } finally { cdp(t.wc, "Runtime.releaseObjectGroup", { objectGroup: "coder" }).catch(() => {}); }
  }
  // (An element's name, as the page told it: a card number in it blanked.)
  const clean = (r) => (r && typeof r === "object" && typeof r.name === "string" ? { ...r, name: redactCardText(r.name) } : r);
  // (Coder's tabId is lane + 1. Lane 0 with no tab 1, as an older runner asks: the selected tab, or the first one opened.)
  function hub(folder, chat = "", helper = "") {
    const s = setOf(chat, folder, helper);
    // (`by`: a dev server Coder starts here is this chat's, or this helper's: desk.js serverStop.)
    const by = "chat:" + String(chat || folder || "") + (helper ? "\0" + helper : "");
    const tabFor = (lane) => { const none = !s.tabs.size, t = tabOf0(lane); if (none) t.by = "coder"; return t; };
    const tabOf0 = (lane) => { const id = (Number(lane) || 0) + 1; return id === 1 && !s.tabs.has(1) ? tabOf(s, 0) : tabOf(s, id); };
    const showMe = () => tell(s, { open: true });
    const act = async (v, a) => {
      const wc = v.wc, kind = String((a && a.action) || "");
      // (A tab nothing was opened in answers nothing: a screenshot in one waited 45 seconds. It is an empty page first. 2026-12-28.)
      if (kind !== "open" && !wc.getURL()) await wc.loadURL("about:blank").catch(() => {});
      if (kind === "look") { return look(v, "Looked at the page", { full: a.full === true }); }
      if (kind === "open") {
        let url = String(a.url || "").trim();
        { const sch = nonWebScheme(url); if (sch) throw new Error(nonWebTold(sch)); }
        // (No scheme: https://, or http:// for this computer's own servers, as coder-chrome.mjs navTarget.)
        if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !/^about:blank$/i.test(url)) url = (/^(?:localhost|(?:[a-z0-9-]+\.)+localhost|127\.|\[::1\])/i.test(url) ? "http://" : "https://") + url;
        let did = "Opened " + url;
        // A LOCALHOST ADDRESS OF .claude/launch.json: its server is started first when it isn't running.
        const c = desk.configFor(folder, url);
        // (One already running is not started again, and is "Opened": the live test of 2026-12-17 read "Started testsite
        // (.coder/launch.json) and opened …" at every page of a server that was running all along. One the person runs
        // themselves at that address is just opened too: `attach`, 2026-12-22, BR26.)
        if (c) {
          const r = await desk.previewStart({ folder, name: c.name, open: false, attach: true, by });
          const u = new URL(url), asked = u.port || (u.protocol === "https:" ? "443" : "80");
          const moved = Number(r.port) > 0 && String(r.port) !== asked;
          if (moved) { u.port = String(r.port); url = u.href; }
          did = r.already ? "Opened " + url + (moved ? " (" + c.name + " is running on port " + r.port + ")" : "") : moved ? "Started " + c.name + " on port " + r.port + " (its port was in use) and opened " + url : "Started " + c.name + " (.coder/launch.json) and opened " + url;
        }
        if ((await goTo(v, url)) === "download") did = "Did not open " + url + " as a page: it is a file to download";
        return look(v, did);
      }
      if (kind === "back") return goHistory(v, "back");
      if (kind === "screenshot") return look(v, "Took a screenshot", { thumb: true, cover: a.cover });
      const ref = String(a.ref || "");
      // (The page's own tool, the very one that was checked: `siteSaid`, told in words by container/gloopy-local.mjs.)
      if (kind === "site_tool" && isGloopy(folder)) return useSiteTool(v, a);
      // (Mate's own way of these: gloopy-pane.js makeGloopySteps.)
      if (isGloopy(folder) && Object.hasOwn(GS, kind)) return GS[kind](v, { ...a, ref });
      if (kind === "press" && isGloopy(folder) && typesText(a.key)) { const f = await reach(v, () => focusJs(ABOUT_JS)).catch(() => null); if (f && f.value && f.value.password) throw new Error(MATE_PASSWORD); if (f && f.value && ["number", "cvc", "exp"].includes(f.value.card)) throw new Error(CARD_TOLD); }
      if (kind === "click") { const p = await point(v, ref); spot(v, [p.x, p.y]); await mouse(wc, p.x, p.y); return look(v, "Clicked " + ref); }
      if (kind === "hover") { const p = await point(v, ref); await moveTo(wc, p.x, p.y); return look(v, "Hovered over " + ref); }
      if (kind === "type") {
        const at = /^f\d+e/.test(ref) ? await point(v, ref) : null;
        const can = await inRef(v, ref, "if (el.type === 'password') return { password: true }; if (el.matches(':disabled')) return { no: 'disabled' }; if (el.readOnly === true || el.getAttribute('aria-readonly') === 'true') return { no: 'read-only' }; return { ok: true };");
        if (!can || can.missing) throw new Error("there is no element " + ref + " on the page now: read_page again");
        if (can.password) throw new Error(PASSWORD_TOLD);
        if (can.no) throw new Error("that field is " + can.no + ": the page does not let it be changed");
        // (A field in a frame is clicked first: a frame of another site can't take the focus by itself.)
        if (at) await mouse(wc, at.x, at.y);
        await inRef(v, ref, "el.focus(); if ('value' in el) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); } return { ok: true };");
        await noPassword(v);
        await insert(wc, String(a.text || ""));
        if (a.submit) await press(wc, "Enter");
        return look(v, "Typed into " + ref);
      }
      // (`quiet`: one of several presses in a row, the page looked at after the last one only.)
      if (kind === "press") {
        // (Into a password box the person said yes to: a letter goes in with the look at the box; a paste right after it.)
        if (a.password && typesText(a.key)) {
          const c = comboOf(a.key), k = keyOfName(c.key, c.mods.includes("Shift")), text = k && !c.mods.some((m) => m !== "Shift") ? k.text : "";
          await passwordType(v, { key: String(a.password), text: text || "", how: text ? "here" : "look" });
          if (text) { if (a.quiet === true) return { text: "" }; await wait(150); return look(v, "Pressed a key in the password field"); }
        } else if (typesText(a.key)) await noPassword(v); await press(wc, String(a.key || "")); if (a.quiet === true) return { text: "" }; await wait(150); return look(v, "Pressed " + a.key);
      }
      if (kind === "select") {
        const r = await inRef(v, ref, "const want = " + JSON.stringify(String(a.option || "")) + "; const o = [...(el.options || [])].find((x) => x.label === want || x.value === want); if (!o) return { none: true }; el.value = o.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true };");
        if (!r || r.missing || r.none) throw new Error("there is no option " + JSON.stringify(String(a.option || "")) + " in " + ref);
        return look(v, "Chose " + a.option + " in " + ref);
      }
      if (kind === "scroll") { await run(v, "window.scrollBy(0, " + (a.direction === "up" ? -600 : 600) + ")"); return look(v, "Scrolled"); }
      if (kind === "upload") return upload(v, ref, Array.isArray(a.stagedAll) && a.stagedAll.length ? a.stagedAll.map(String) : [String(a.staged || "")], String(a.at || ""));
      throw new Error(NOT_HERE);
    };
    // (What an element is, for the high-risk check: by its ref, at a point, or what has the focus; in a frame too, `site` its site.)
    const elInfo = async (v, a) => {
      if (a.ref) { const rec = await frameOfRef(v, a.ref), r = await run(v, elJs(a.ref, INFO_JS), rec); return r && !r.missing ? { ...clean(r), ...(rec ? { site: rec.host } : {}) } : null; }
      const c = Array.isArray(a.coordinate) ? spot(v, a.coordinate) : null;
      const r = await reach(v, (x, y, first) => (c ? atJs(first ? c.x : x, first ? c.y : y, INFO_JS) : focusJs(INFO_JS)));
      if (!r.value && !r.rec && !r.unknown) return null;
      return { ...(r.value ? clean(r.value) : { tag: "", type: "", role: "", name: "", href: "", form: "" }), ...(r.rec ? { site: r.rec.host } : {}), ...(r.unknown ? { sites: r.sites } : {}) };
    };
    const cc = async (v, op, a) => {
      const wc = v.wc;
      if (op === "text") {
        await settle(wc);
        if (!(await alive(v, ALIVE_MS))) throw new Error(FROZEN);
        const m = await run(v, TEXT_JS), frames = [];
        let text = String((m && m.text) || "");
        if (m && Array.isArray(m.frames) && m.frames.length) {
          const recs = await framesOf(v);
          const add = async (parent, nos) => {
            for (const no of nos) {
              const rec = childAt(recs, parent, no);
              if (!rec) continue;
              const x = await run(v, TEXT_JS, rec).catch(() => null);
              if (!stayed(rec)) continue;
              const t = String((x && x.text) || "").trim();
              if (t && rec.own) text += "\n\n" + t;
              else if (t) frames.push({ id: "f" + rec.n, host: rec.host, url: rec.url, text: redactCardText(t) });
              if (x && Array.isArray(x.frames)) await add(rec, x.frames);
            }
          };
          await add(null, m.frames);
        }
        return { text: redactCardText(text), title: wc.getTitle(), url: wc.getURL(), ...(frames.length ? { frames } : {}), ...extras(v) };
      }
      if (op === "forward") return goHistory(v, "forward");
      if (op === "hidden") {
        const own = await run(v, HIDDEN_JS).catch(() => []), out = Array.isArray(own) ? own.map(String) : [];
        for (const rec of await framesOf(v).catch(() => [])) if (rec.own) { const h = await run(v, HIDDEN_JS, rec).catch(() => []); if (Array.isArray(h) && stayed(rec)) out.push(...h.map(String)); }
        return { hidden: out.map(redactCardText) };
      }
      if (op === "elInfo") return elInfo(v, a);
      if (op === "passwordBox") return passwordBox(v, a);
      if (op === "passwordType") {
        await settle(wc);
        const how = ["type", "form", "here"].includes(a.how) ? a.how : "type";
        await passwordType(v, { key: String(a.key || ""), text: String(a.text ?? ""), how });
        await wait(100);
        return look(v, how === "here" ? "Typed into the password field" : (how === "form" ? "Set " : "Typed into ") + String(a.ref || "the password field"));
      }
      if (op === "mouse") {
        const mods = modsOf(a.modifiers), p = a.ref ? await point(v, a.ref) : spot(v, a.coordinate);
        spot(v, [p.x, p.y]);
        await mouse(wc, p.x, p.y, a.button === "right" ? "right" : "left", Number(a.clicks) || 1, mods);
        return look(v, "Clicked at " + p.x + ", " + p.y);
      }
      if (op === "move") { const p = spot(v, a.coordinate); await moveTo(wc, p.x, p.y); return look(v, "Moved the mouse"); }
      if (op === "typeHere") {
        // (2026-12-22, BR24: text typed with nothing to take it was "Typed".)
        const at = await reach(v, () => focusJs(TAKES_TEXT_JS)).catch(() => null);
        if (at && !at.unknown && !(at.value && at.value.text)) throw new Error(at.value && at.value.readonly ? "the field that has the focus can't be changed (it is read-only or disabled)" : "nothing that takes text has the focus, so nothing was typed: click the field first, or give its ref");
        await noPassword(v);
        await insert(wc, String(a.text || ""));
        return look(v, "Typed");
      }
      if (op === "scroll") {
        const n = Math.max(1, Math.min(100, Math.round(Number(a.amount)) || 3)), d = String(a.direction || "down");
        const at = Array.isArray(a.coordinate) ? spot(v, a.coordinate) : { x: 200, y: 200 };
        await wheel(wc, at.x, at.y, d === "left" ? 1 : d === "right" ? -1 : 0, d === "up" ? 1 : d === "down" ? -1 : 0, n);
        return look(v, "Scrolled " + d);
      }
      if (op === "scrollTo") { await point(v, a.ref); return look(v, "Scrolled to " + a.ref); }
      if (op === "formInput") {
        await settle(wc);
        const r = await run(v, FORM_JS(String(a.ref || ""), a.value), await frameOfRef(v, a.ref));
        if (!r || r.missing) throw new Error("there is no element " + a.ref + " on the page now: read_page again");
        if (r.error) throw new Error(r.error);
        await wait(100);
        return look(v, r.did);
      }
      if (op === "drag") {
        const from = spot(v, a.start_coordinate, "start_coordinate"), to = spot(v, a.coordinate);
        await settle(wc);
        await drag(wc, from, to);
        return look(v, "Dragged from [" + from.x + ", " + from.y + "] to [" + to.x + ", " + to.y + "]");
      }
      // zoom (Claude in Chrome's): a region of the page, [x0, y0, x1, y1] in the screenshot's pixels, as a close, sharper
      // picture: taken at the screen's full density and made larger, up to ZOOM_MAX times, to about the pane's size.
      if (op === "zoom") {
        const r = a.region;
        if (!Array.isArray(r) || r.length !== 4 || !r.every((n) => Number.isFinite(Number(n)))) throw new Error("give region: [x0, y0, x1, y1] in the screenshot's pixels");
        const [x0, y0, x1, y1] = r.map((n) => Math.round(Number(n)));
        let vb = null; try { vb = v.view.getBounds(); } catch { vb = null; }
        const W = vb && vb.width > 0 ? vb.width : 1280, H = vb && vb.height > 0 ? vb.height : 800;
        const cx = Math.max(0, Math.min(x0, x1)), cy = Math.max(0, Math.min(y0, y1)), cw = Math.min(W, Math.max(x0, x1)) - cx, ch = Math.min(H, Math.max(y0, y1)) - cy;
        if (cw < 1 || ch < 1) throw new Error("that region is empty or outside the page");
        await settle(wc);
        const cap = await secretCapture(v, { x: cx, y: cy, width: cw, height: ch }, a.cover);
        let img = cap.img;
        if (!img || (typeof img.isEmpty === "function" && img.isEmpty())) throw new Error("the Browser pane could not take a picture of the page (for example while the app's window is minimized)");
        const k = Math.max(1, Math.min(ZOOM_MAX, W / cw, H / ch)), z = img.getSize();
        const tw = Math.round(cw * k), th = Math.round(ch * k);
        if (z.width < tw) { try { const big = plainPicture(img).resize({ width: tw, height: th, quality: "best" }); if (big && !big.isEmpty()) img = big; } catch { /* the region at its own size */ } }
        try { img = masked(img, cap); } catch { throw new Error("the Browser pane could not cover the page's password and card fields in that picture, so it was not taken"); }
        const small = thumbOf(img);
        return { picture: { type: "png", data: img.toPNG().toString("base64") }, region: [cx, cy, cx + cw, cy + ch], pics: cap.pics, ...(small ? { thumb: small } : {}) };
      }
      if (op === "upload") return upload(v, String(a.ref || ""), Array.isArray(a.stagedAll) && a.stagedAll.length ? a.stagedAll.map(String) : [String(a.staged || "")], String(a.at || ""));
      if (op === "drop") return dropFile(v, a);
      // GIF RECORDING (the recording is kept by the agent: coder-local.mjs makePaneHub): a frame, and a click's point.
      if (op === "gifShot") { const c = await secretCapture(v, undefined, a.cover).catch(() => null); let img = null; if (!c) return { png: "" }; try { img = masked(cssPicture(v, c.img), c); } catch { img = null; } return { png: img && !(typeof img.isEmpty === "function" && img.isEmpty()) ? img.toPNG().toString("base64") : "", pics: c.pics }; }
      if (op === "frameSites") return { sites: frameSites(v) };
      if (op === "gifPoint") { const p = await point(v, String(a.ref || "")).catch(() => null); return p ? clean(p) : {}; }
      throw new Error(NOT_HERE);
    };
    return {
      running: async () => [...s.tabs.values()].some((t) => !!t.wc.getURL()),
      tabs: async () => ({ tabs: tabList(s), sel: selTab(s) ? s.sel : 0, max: maxOf(s), ...(helper ? { helper } : {}) }),
      newTab: async () => { const t = newTab(s); t.by = "coder"; place(); showMe(); return { tabId: t.id, tabs: tabList(s), sel: s.sel, max: maxOf(s) }; },
      async act(a, lane = 0) {
        const v = tabFor(lane), kind = String((a && a.action) || "");
        showMe();
        // (Opening a page may first start its server, 30 seconds at most: it has nearly the whole minute the agent waits.)
        // (Gloopy's step with `confirm`: checked first, on a card where it says so, and only that step's question is answered OK.)
        const sayYes = !!(a && a.confirm === true) && isGloopy(folder);
        if (sayYes) v.sayYes = true;
        return drive(v, () => act(v, a || {}), { leaving: kind === "open" || kind === "back", ...(kind === "open" ? { ms: 57000 } : {}) }).finally(() => { v.sayYes = false; });
      },
      async cc(op, a = {}, lane = 0) {
        const v = NO_PAGE.includes(op) ? null : tabFor(lane);
        if (op === "console") {
          let items = v.console.map((m) => ({ ...m, text: SEC.redact(v, redactCardNumbers(m.text), BLANKED) }));
          if (a.onlyErrors) items = items.filter((m) => m.type === "error");
          if (a.pattern) { const re = new RegExp(String(a.pattern)); items = items.filter((m) => re.test(m.text)); }
          const total = items.length; items = items.slice(-(Number(a.limit) || 100));
          if (a.clear) v.console.length = 0;
          return { items, total };
        }
        if (op === "network") {
          let items = v.network.map(({ id: _i, at: _a, over: _o, ...q }) => q);
          // (Words the address holds, as Claude Code's: "contains this string", never a pattern. BR23.)
          if (a.urlPattern) items = items.filter((q) => q.url.includes(String(a.urlPattern)));
          const total = items.length; items = items.slice(-(Number(a.limit) || 100));
          if (a.clear) v.network.length = 0;
          return { items, total };
        }
        if (op === "closeAll") return { ok: true };
        // tabs_close_mcp (2026-12-22, O-BR4): a tab Coder opened, or a pop-up of one; never one the person opened, or went on in themselves.
        if (op === "closeTab") {
          const t = s.tabs.get(Number(a.tabId) || 0);
          if (!t) return { found: false };
          if (t.by !== "coder") return { found: true, closed: false };
          closeTab(s, t.id); place(); tell(s);
          return { found: true, closed: true, tabs: tabList(s), sel: selTab(s) ? s.sel : 0 };
        }
        if (op === "previewList") return { servers: desk.serverRows({ folder, by }) };
        if (op === "previewStop") return { ...desk.serverStop({ folder, name: String(a.name || ""), by }), servers: desk.serverRows({ folder, by }) };
        if (op === "previewLogs") return { ...desk.serverLines({ folder, name: String(a.name || "") }), servers: desk.serverRows({ folder, by }) };
        if (op === "resize") throw new Error("the Browser pane's size follows the window and the pane: ask the owner to resize it");
        // A FILE THE PAGE OFFERED: saved after the owner's Yes, or dropped (coder-chrome.mjs takeDownloads).
        if (op === "download") return keepHeld(v, String(a.id || ""));
        if (op === "downloadNo") { const h = v.held.find((x) => x.id === String(a.id || "")); if (h) dropHeld(v, h); return { ok: true }; }
        // (A small picture for the chat of one the agent holds: a long recording's first frame.)
        if (op === "thumb") { const ni = nativeImg(); const img = ni && typeof a.data === "string" ? ni.createFromBuffer(Buffer.from(a.data, "base64")) : null; return { thumb: img && !img.isEmpty() ? thumbOf(img) : "" }; }
        // preview_start (2026-12-09): the dev server of .coder/launch.json (by name, else the only or first one) started,
        // waited for and opened here; one already running is just opened. `external`: the configuration only names a page outside this
        // computer, which the agent opens as any address, by the site rules (2026-12-22).
        if (op === "previewStart") {
          const list = desk.previewList({ folder });
          if (list.errors && list.errors.length) throw new Error(list.errors[0]);
          const cs = list.configurations || [];
          if (!cs.length) throw new Error(list.found ? ".coder/launch.json has no configurations: add one for this project's dev command" : "this folder has no .coder/launch.json: create one for this project's dev command (look at package.json and the like), then call preview_start again");
          const want = String(a.name || "");
          const c = want ? cs.find((x) => x.name === want) : cs[0];
          if (!c) throw new Error("no configuration named " + JSON.stringify(want) + " in .coder/launch.json (there are: " + cs.map((x) => x.name).join(", ") + ")");
          const r = await desk.previewStart({ folder, name: c.name, open: false, by });
          let away = false; try { const h = new URL(r.url).hostname.toLowerCase(); away = !(h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1" || h === "[::1]"); } catch { away = true; }
          if (away) return { name: c.name, url: r.url, external: true };
          showMe();
          return drive(v, async () => {
            await goTo(v, r.url);
            const seen = await look(v, (c.running ? "Opened " : "Started and opened ") + r.url);
            return { ...seen, name: c.name, url: r.url, port: r.port, moved: !!r.moved, already: !!c.running };
          }, { leaving: true });
        }
        // (The looks that go with another step are not steps of their own: a page that is stuck is told by the step.)
        if (op === "frameSites") return { sites: frameSites(v) };
        // (Where back or forward would go: its site is asked about before the step, as an address's is.)
        if (op === "historyUrl") { try { const h = v.wc.navigationHistory, e = h.getEntryAtIndex(h.getActiveIndex() + (a.way === "forward" ? 1 : -1)); return { url: String((e && e.url) || "") }; } catch { return { url: "" }; } }
        if (op === "hidden" || op === "elInfo" || op === "gifShot" || op === "gifPoint") return v.dialog ? (op === "hidden" ? { hidden: [] } : op === "elInfo" ? null : {}) : within(cc(v, op, a), ALIVE_MS, new Error(FROZEN));
        return drive(v, () => cc(v, op, a), { leaving: op === "forward" });
      },
      async describe(ref, lane = 0) {
        const v = tabFor(lane);
        const element = ref && !v.dialog ? await within(inRef(v, ref, INFO_JS), ALIVE_MS, null).catch(() => null) : null;
        return { url: v.wc.getURL(), title: v.wc.getTitle(), ...(element && !element.missing ? { element: clean(element) } : {}) };
      },
      async evaluate(code, lane = 0) { const v = tabFor(lane); return drive(v, async () => { const result = redactCardNumbers(await SEC.guarded(v, () => evaluate(v, String(code)))); await wait(50); return { result, ...extras(v) }; }); },
      async stage(x) { return stage(x || {}); },
    };
  }
  /** One of Coder's browser steps for a chat in `folder` (local.js onBrowser). */
  // (Every answer passes here: the sites it may hold something of go with it (sitesOf), and a password or card number that a box on the
  // page holds, or held, is taken out of its words: browser-secrets.js. 2026-12-22, BR1 and BR12.)
  const GP = makeGloopyPane({ inRef, frameOfRef, hostOf, passwordBox, passwordType, remember: (v, texts) => SEC.remember(v, { secretValues: texts }), press: (v, key) => press(v.wc, key), click: async (v, ref) => { const p = await point(v, ref); await mouse(v.wc, p.x, p.y); }, settle: async (v) => { await wait(400); await settle(v.wc); await wait(200); }, insert: (v, text) => insert(v.wc, text) }, { vault: (body) => Promise.resolve().then(() => gloopy.vault(body)), secretFields: MASK_FIELDS });
  const GS = makeGloopySteps({ inRef, run, point, note, look, noPassword, wait, passwordTold: () => { throw new Error(MATE_PASSWORD); }, press: (v, key) => press(v.wc, key), insert: (v, text) => insert(v.wc, text), mouse: (v, x, y) => { spot(v, [x, y]); return mouse(v.wc, x, y); }, hover: (v, x, y) => moveTo(v.wc, x, y), wheel: (v, n) => { const b = viewSize(v) || { width: 800, height: 600 }; return wheel(v.wc, Math.round(b.width / 2), Math.round(b.height / 2), 0, n, 6); }, upload: (v, ref, id, at) => upload(v, ref, [id], at) });
  const GLOOPY_OPS = ["describeFull", "hideBox", "boxFilled", "vault"];
  async function gloopyOp(s, op, a, lane) {
    const v = !(Number(lane) || 0) && !s.tabs.has(1) ? tabOf(s, 0) : tabOf(s, (Number(lane) || 0) + 1);
    if (op === "vault") return GP.vault(v, a);
    if (v.dialog) throw new Error("the page is showing a message of its own that has to be answered first");
    if (op === "describeFull" && a.tool) { const k = await siteToolsOf(v), url = v.wc.getURL(); return { url, title: v.wc.getTitle(), host: hostOf(url), siteTool: (k && toldTools(v, k).find((x) => x.name === String(a.tool))) || null }; }
    return within(op === "boxFilled" ? GP.filled(v, a.refs) : op === "hideBox" ? GP.hide(v, String(a.ref || "")) : GP.describe(v, String(a.ref || "")), ALIVE_MS, new Error(FROZEN));
  }
  async function forAgent({ chat, folder, op, args, lane, helper = "" }) {
    if (op === "endHelper" || op === "endHelpers") return endHelpers(chat, folder, op === "endHelper" ? String(helper || " ") : "");
    helper = String(helper || "");
    // (Where Mate was signed in, for Settings' list: only ever from a chat of its own. gloopy-signins.js.)
    if (op === "signed") return { ok: isGloopy(folder) && typeof gloopy.signed === "function" && gloopy.signed(String((args && args.site) || ""), String((args && args.how) || "")) === true };
    const h = hub(folder, chat, helper), s = setOf(chat, folder, helper);
    // (These touch no page, so a frozen one holds up none of them.)
    if (op === "cc" && NO_PAGE.includes(String((args && args.op) || ""))) return stepOf(h, op, args, lane);
    const tab = () => { const id = (Number(lane) || 0) + 1; return s.tabs.get(id) || (id === 1 ? selTab(s) : null); };
    const t0 = tab(), sites = t0 ? sitesOf(t0) : null;
    if (t0) t0.step = sites;
    if (t0 && op !== "stage" && op !== "tabs" && op !== "newTab" && op !== "running") await SEC.learn(t0);
    let value;
    if (GLOOPY_OPS.includes(op) && (!isGloopy(folder) || (op === "vault" && helper))) throw new Error("not a browser step");
    // (A step that failed too: a script may throw the page's own text, "the script threw: <a password the page repeats>".)
    try { value = GLOOPY_OPS.includes(op) ? await gloopyOp(s, op, args && typeof args === "object" ? args : {}, lane) : await stepOf(h, op, args, lane); } catch (e) {
      const t = tab();
      if (!t || !e || typeof e.message !== "string") throw e;
      await SEC.learn(t);
      const said = redactCardNumbers(SEC.redact(t, e.message, BLANKED));
      throw said === e.message ? e : new Error(said);
    }
    if (!value || typeof value !== "object") return value;
    if (op === "tabs" || op === "newTab") return { ...value, tabs: value.tabs.map((x) => { const t = s.tabs.get(x.id); return t ? { ...x, title: SEC.redact(t, x.title, BLANKED) } : x; }) };
    if (op === "stage" || op === "running") return value;
    const t = tab();
    if (!t) return value;
    await SEC.learn(t);
    return { ...SEC.clean(t, value, BLANKED), urls: Array.isArray(value.urls) ? value.urls : sites && t === t0 ? sites() : sitesOf(t)() };
  }
  async function stepOf(h, op, args, lane) {
    if (op === "act") return h.act(args || {}, lane || 0);
    if (op === "cc") { const { op: o, ...rest } = args || {}; return h.cc(String(o || ""), rest, lane || 0); }
    if (op === "describe") return h.describe(String((args && args.ref) || ""), lane || 0);
    if (op === "evaluate") return h.evaluate(String((args && args.code) || ""), lane || 0);
    if (op === "running") return h.running();
    if (op === "stage") return h.stage(args || {});
    if (op === "tabs") return h.tabs();
    if (op === "newTab") return h.newTab();
    throw new Error("not a browser step");
  }
  function closeAll() { for (const s of sets.values()) for (const t of s.tabs.values()) { try { t.wc.close(); } catch { /* gone */ } } sets.clear(); }
  return { setBounds, load, nav, tab, pick, pickCancel, clearData, hub, forAgent, closeAll, place, shown: () => shown };
}

module.exports = { historyKey, comboOf, keyOfName, macCommand, loadWords, HIDDEN_JS, TEXT_JS, nonWebScheme, guardSession, PANE_ALLOWED, makePane, parkBounds, sideSize, TABS_MAX, OUTLINE_JS, PICK_JS, NOT_HERE, farBoxes, CARD_FIELDS, MASK_FIELDS, MASK_JS, BLANKED, cardSpans, redactCardText, paintBoxes, pictureBoxes, maskPicture };
