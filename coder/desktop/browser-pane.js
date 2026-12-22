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

// THE PAGE AS AN OUTLINE, with refs (e5) the steps take, as the cloud browser's (Playwright's "ai" outline: `- button "Go"
// [ref=e5]`). Runs in the page; whatever is in a password field is never put in it, and a card field's value shows as
// •••••• (card numbers in the page's text are blanked after: redactCardText).
const OUTLINE_JS = `(() => {
  const MAX = 20000; let n = 0; const out = [];
  const secret = ${SECRET_JS}, secretName = ${SECRET_NAME_JS}, cardSpans = ${cardSpans.toString()};
  // (A card number split over several elements, "4111" "1111" …: one line of the element's words, blanked after.)
  const split = (el) => { if (!el.firstElementChild) return false; const t = el.textContent || ''; return t.length >= 13 && t.length <= 400 && cardSpans(t).length > 0 && ![...el.childNodes].some((x) => cardSpans(x.textContent || '').length); };
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const nm = (el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] ? el.labels[0].innerText : '') || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder') || el.innerText || el.value || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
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
  const ref = (el) => { if (!el.dataset.cdref) el.dataset.cdref = 'e' + (++window.__cdRefN || (window.__cdRefN = 1)); return el.dataset.cdref; };
  const walk = (el, depth) => {
    if (out.join('\\n').length > MAX) return;
    for (const c of el.children) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(c.tagName) || !vis(c)) continue;
      const r = role(c), pad = '  '.repeat(depth);
      if (r) {
        n++;
        const pw = c.tagName === 'INPUT' && (c.getAttribute('type') || '').toLowerCase() === 'password', sec = secret(c);
        let line = pad + '- ' + r + ' "' + (pw ? (c.getAttribute('aria-label') || c.getAttribute('placeholder') || 'password') : sec ? secretName(c) : nm(c)).replace(/"/g, "'") + '"';
        if (r === 'heading') line += ' [level=' + c.tagName[1] + ']';
        if (r === 'checkbox' || r === 'radio') line += c.checked ? ' [checked]' : '';
        line += ' [ref=' + ref(c) + ']';
        if (r === 'textbox' || r === 'searchbox') { const v = pw ? '' : String(c.value || ''); if (v) line += ': ' + (sec ? ${JSON.stringify(BLANKED)} : v.slice(0, 200)); }
        if (r === 'link') line += '\\n' + pad + '  - /url: ' + c.getAttribute('href');
        out.push(line);
        if (r === 'heading' || r === 'button' || r === 'link' || r === 'img') continue;
      } else if (split(c)) { out.push(pad + '- text: ' + c.textContent.replace(/\\s+/g, ' ').trim().slice(0, 300)); continue; } else {
        const own = [...c.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join(' ').replace(/\\s+/g, ' ').trim();
        if (own) out.push(pad + '- text: ' + own.slice(0, 300));
      }
      walk(c, r ? depth + 1 : depth);
    }
  };
  walk(document.body || document.documentElement, 0);
  const t = out.join('\\n');
  return t.length > MAX ? t.slice(0, MAX) + '\\n[the outline goes on]' : t || '(the page shows nothing)';
})()`;

const elJs = (ref, body) => `(() => { const el = document.querySelector('[data-cdref="${String(ref).replace(/[^a-z0-9]/gi, "")}"]'); if (!el) return { missing: true }; ${body} })()`;
const POINT_JS = (ref) => elJs(ref, "el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };");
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
  if (el.disabled) return { error: 'that field is disabled' };
  if (t === 'input' && ty === 'password') return { error: 'that is a password field: you never type passwords. Ask the owner to type it in the Browser pane.' };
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
    const norm = (x) => String(x).replace(/\s+/g, ' ').trim().toLowerCase();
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
// GIF FRAMES' CLICK POINTS: an element's middle (scrolled to it) and its name.
const GIFPOINT_JS = (ref) => elJs(ref, "el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), name: (" + SECRET_JS + "(el) ? " + SECRET_NAME_JS + "(el) : (el.getAttribute('aria-label') || el.innerText || el.value || '')).replace(/\\s+/g, ' ').trim().slice(0, 60) };");
// (Files made ready for an upload: kept in the app's temporary folder for a day at most, as the cloud browser's.)
const STAGED_RE = /^u[0-9a-f]{12}$/, STAGED_MS = 24 * 3600 * 1000, STAGE_MAX = 10 * 1024 * 1024;
const ZOOM_MAX = 4;
const KEYS = { Enter: "Enter", Escape: "Escape", Tab: "Tab", Backspace: "Backspace", Delete: "Delete", Space: "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", PageUp: "PageUp", PageDown: "PageDown", Home: "Home", End: "End" };
const PASSWORD_TOLD = "that is a password field: you never type passwords. Ask the owner to type it in the Browser pane.";
/** Keys that put nothing in a box: moving on, sending, giving up. Any other key, a shortcut such as ctrl+v too, changes what it holds. */
const PLAIN_KEYS = /^(?:Enter|Tab|Escape|Arrow(?:Up|Down|Left|Right)|PageUp|PageDown|Home|End|F(?:[1-9]|1[0-2]))$/;
const typesText = (combo) => !PLAIN_KEYS.test(String(combo || "").split("+").pop());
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

function makePane({ View, win, desk, send = () => {}, partition = "persist:preview", wait = (ms) => new Promise((r) => setTimeout(r, ms)), upDir = path.join(os.tmpdir(), "coder-pane-uploads") }) {
  // Each chat's tabs (by its chat id; a caller that names no chat, by its folder): key → { key, folder, chat, tabs: Map(id →
  // { id, view, wc, console, network, win }), sel }.
  const sets = new Map();
  const SEC = makeSecrets({ cardFields: CARD_FIELDS });
  let shown = "", bounds = null, size = null; // size: the pane's last width and height, kept while it is closed
  const contentOf = (w) => { try { const c = w.getContentSize(); if (Array.isArray(c) && c[0] > 0 && c[1] > 0) return c; } catch { /* a test's window */ } return [1280, 800]; };
  const keyOf = (chat, folder) => (chat ? "chat:" + String(chat) : String(folder || ""));
  function setOf(chat, folder) {
    const key = keyOf(chat, folder);
    let s = sets.get(key);
    if (!s) { s = { key, folder: String(folder || ""), chat: chat ? String(chat) : "", tabs: new Map(), sel: 0 }; sets.set(key, s); }
    return s;
  }
  /** A folder's address from the app itself (a dev server Started from the pane's menu): the chat on screen when it is that folder's. */
  function setForFolder(folder, chat) {
    if (chat) return setOf(chat, folder);
    const on = sets.get(shown);
    return on && on.folder === String(folder || "") ? on : setOf("", folder);
  }
  const selTab = (s) => s.tabs.get(s.sel) || null;
  const tabList = (s) => [...s.tabs.values()].map((t) => ({ id: t.id, url: t.wc.getURL(), title: t.wc.getTitle() }));
  const snap = (s) => { const t = selTab(s); return { folder: s.folder, ...(s.chat ? { chat: s.chat } : {}), url: t ? t.wc.getURL() : "", title: t ? t.wc.getTitle() : "", tabs: tabList(s), sel: t ? t.id : 0 }; };
  const tell = (s, extra = {}) => send("desk:browser", { ...snap(s), ...extra });
  /** A new tab in this chat's pane (the lowest free id), selected unless `select` is false. */
  function newTab(s, { select = true } = {}) {
    if (s.tabs.size >= TABS_MAX) throw new Error(tabsFull());
    let id = 1;
    while (s.tabs.has(id)) id++;
    // (backgroundThrottling off: a parked page's timers run as a shown one's, so a page Coder works in keeps up.)
    const view = new View({ webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, partition, backgroundThrottling: false } });
    const wc = view.webContents;
    const t = { id, view, wc, console: [], network: [], trail: [], went: 0, secrets: new Set() };
    s.tabs.set(id, t);
    if (select || !s.sel) s.sel = id;
    // (A page's own new window opens in this tab, as before.)
    // (A web page that sends the tab to a file: or custom-scheme address itself is stopped too. A local file the person opened in
    //  the pane themselves (Open in, a file's preview) may still link to its neighbours.)
    const mayGo = (url) => !nonWebScheme(url) || (/^file:/i.test(String(url)) && /^file:/i.test(String((() => { try { return wc.getURL(); } catch { return ""; } })())));
    wc.setWindowOpenHandler(({ url }) => { if (mayGo(url)) wc.loadURL(url); return { action: "deny" }; });
    try { wc.on("will-navigate", (e, url) => { if (!mayGo(url)) { try { e.preventDefault(); } catch { /* gone */ } } }); wc.on("will-redirect", (e, url) => { if (!mayGo(url)) { try { e.preventDefault(); } catch { /* gone */ } } }); } catch { /* a test's view */ }
    // (A frame inside the page going to a custom scheme is stopped too; and the session refuses "openExternal": see guardSession.)
    try { wc.on("will-frame-navigate", (e) => { const url = e && (e.url || (e.frame && e.frame.url)); if (url && !e.isMainFrame && nonWebScheme(url) && !/^(?:file|about|data|blob)$/i.test(nonWebScheme(url))) { try { e.preventDefault(); } catch { /* gone */ } } }); } catch { /* a test's view */ }
    try { guardSession(wc.session); } catch { /* a test's view */ }
    wc.on("console-message", (...a) => { const e = a[0] && typeof a[0] === "object" && "message" in a[0] ? a[0] : { level: a[1], message: a[2], lineNumber: a[3], sourceId: a[4] }; const lv = typeof e.level === "number" ? ["log", "info", "warning", "error"][e.level] || "log" : String(e.level || "log"); t.console.push({ type: lv === "warning" ? "warn" : lv, text: String(e.message || "").slice(0, 2000), url: String(e.sourceId || "").slice(0, 300), line: Number(e.lineNumber) || 0 }); if (t.console.length > 500) t.console.shift(); });
    const live = () => s.tabs.get(id) === t;
    // (`trail`: each page this tab went to, so a step's answer can say every site it may hold something of: sitesOf.)
    wc.on("did-navigate", (_e, url) => { note(t, String(url || "")); if (!live()) return; place(); tell(s); });
    // (A page that changes its address itself, as a search's results do, keeps the address bar right too.)
    wc.on("did-navigate-in-page", (_e, _url, main) => { if (main !== false && live()) tell(s); });
    wc.on("page-title-updated", () => { if (live()) tell(s); });
    try { wc.on("did-start-navigation", (e, _u, same, main) => { if (e && e.isMainFrame !== undefined ? e.isMainFrame && !e.isSameDocument : main && !same) t.startedAt = Date.now(); if (live()) place(); }); } catch { /* a test's view */ }
    // (Cmd/Ctrl+T and Cmd/Ctrl+W while the tab's own page has the keys: a new tab, or this one closed, as the strip's + and x.)
    try {
      wc.on("before-input-event", (e, input) => {
        if (!live() || !input || input.type !== "keyDown" || input.alt || input.shift) return;
        const mod = process.platform === "darwin" ? input.meta && !input.control : input.control && !input.meta;
        const k = String(input.key || "").toLowerCase();
        if (!mod || (k !== "t" && k !== "w")) return;
        e.preventDefault();
        if (k === "t") { if (s.tabs.size < TABS_MAX) newTab(s); } else closeTab(s, id);
        place();
        tell(s);
      });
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
  const hostOf = (u) => { try { return new URL(String(u)).hostname; } catch { return ""; } };
  function note(t, url) {
    const was = hostOf(t.trail[t.trail.length - 1] || "");
    t.went++; t.trail.push(url); if (t.trail.length > 50) t.trail.shift();
    if (was && hostOf(url) !== was) { t.console.length = 0; const from = t.startedAt || 0, kept = t.network.filter((q) => q.at && q.at >= from); t.dropped = new Set(t.network.filter((q) => !q.over && !kept.includes(q)).map((q) => q.id)); t.network.length = 0; t.network.push(...kept); }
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
    if (s.sel === id) s.sel = order[k + 1] || order[k - 1] || 0;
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
        const on = s.key === shown && t.id === s.sel && bounds && bounds.width > 0 && bounds.height > 0 && !!t.wc.getURL();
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
    await t.wc.loadURL(url).catch(() => {});
    place();
    tell(s, { open: true });
    return { ok: true, url: t.wc.getURL(), ...snap(s) };
  }
  async function nav({ folder, chat, action, url }) {
    const s = setOf(chat, String(folder || ""));
    if (action === "go") return load(folder, String(url || ""), chat);
    const t = selTab(s);
    if (!t) return { ok: true };
    if (action === "back" && t.wc.navigationHistory.canGoBack()) t.wc.navigationHistory.goBack();
    else if (action === "forward" && t.wc.navigationHistory.canGoForward()) t.wc.navigationHistory.goForward();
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
  async function clearData() { for (const s of sets.values()) for (const t of s.tabs.values()) { await t.wc.session.clearStorageData(); return { ok: true }; } return { ok: true }; }

  // FOR CODER: one folder's pane, answering what coder-chrome.mjs asks of a browser.
  async function settle(wc) { const end = Date.now() + 10000; while (wc.isLoading() && Date.now() < end) await wait(100); }
  async function look(v, did) {
    await settle(v.wc);
    const sites = sitesOf(v);
    const outline = redactCardText(await v.wc.executeJavaScript(OUTLINE_JS).catch((e) => "(the page could not be read: " + String(e.message || e) + ")"));
    let shot = "";
    // (Password and card fields covered with grey boxes: a picture that can't be covered is not sent.)
    try { const c = await secretCapture(v); const img = masked(cssPicture(v, c.img), c); shot = img && !(typeof img.isEmpty === "function" && img.isEmpty()) ? img.toJPEG(70).toString("base64") : ""; } catch { shot = ""; }
    // (No picture, said plainly, never a blank one: for example while the app's window is minimized. The outline still holds the page.)
    const none = shot ? "" : "\n\n(No screenshot this time: the Browser pane could not take a picture of the page, for example while the app's window is minimized. The outline above is current.)";
    return { text: "Did: " + did + "\nPage: " + (v.wc.getTitle() || "(no title)") + "\nAddress: " + v.wc.getURL() + "\n\n" + outline + none, shot, urls: sites() };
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
  async function secretBoxes(v) {
    const wc = v.wc;
    let r = null;
    try { r = await wc.executeJavaScript(MASK_JS); } catch { r = null; }
    if (!(r && typeof r === "object" && Array.isArray(r.boxes) && r.w > 0 && r.h > 0)) return null;
    const inFar = Array.isArray(r.far) && r.far.length ? farBoxes(r.far, await Promise.all(SEC.farFrames(wc).map((f) => SEC.soon(f.executeJavaScript(FRAME_MASK_JS), 1500)))) : [];
    return { ...r, boxes: [...r.boxes, ...inFar, ...(v.secrets && v.secrets.size ? await SEC.extraBoxes(v) : [])] };
  }
  async function secretCapture(v, region) {
    const before = await secretBoxes(v);
    const img = region ? await v.wc.capturePage(region) : await v.wc.capturePage();
    const after = await secretBoxes(v);
    const at = after || before;
    const boxes = [...(before ? before.boxes : []), ...(after ? after.boxes : [])];
    return { img, boxes, frame: region ? { x: region.x, y: region.y, w: region.width, h: region.height } : at ? { x: 0, y: 0, w: at.w, h: at.h } : null };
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
    const r = await cdp(wc, "Runtime.evaluate", { expression: "document.querySelector('[data-cdref=\"" + String(ref).replace(/[^a-z0-9]/gi, "") + "\"]')" });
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
  function stillAt(v, at) { if (at && hostOf(v.wc.getURL()).toLowerCase().replace(/\.$/, "") !== String(at)) throw new Error("the page moved to another site before the upload: nothing was uploaded. Look at the page again."); }
  async function upload(v, ref, ids, at = "") {
    stillAt(v, at);
    const info = await v.wc.executeJavaScript(elJs(ref, INFO_JS));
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
  async function point(v, ref) { const p = await v.wc.executeJavaScript(POINT_JS(ref)); if (!p || p.missing) throw new Error("there is no element " + ref + " on the page now: read_page again"); return p; }
  const mouse = async (wc, x, y, button = "left", clicks = 1, modifiers = []) => {
    wc.sendInputEvent({ type: "mouseMove", x, y, modifiers });
    for (let i = 1; i <= clicks; i++) { wc.sendInputEvent({ type: "mouseDown", x, y, button, clickCount: i, modifiers }); wc.sendInputEvent({ type: "mouseUp", x, y, button, clickCount: i, modifiers }); }
    await wait(150);
  };
  /** Refused when the keys would go into a password box, wherever it is, as form_input refuses one (2026-12-22, BR12). */
  async function noPassword(v) { if (await SEC.passwordFocused(v)) throw new Error(PASSWORD_TOLD); }
  const press = (wc, combo) => {
    const parts = String(combo).split("+"), k = parts.pop();
    const modifiers = parts.map((m) => ({ Control: "control", Shift: "shift", Alt: "alt", Meta: "meta" })[m]).filter(Boolean);
    const code = KEYS[k] || k;
    wc.sendInputEvent({ type: "keyDown", keyCode: code, modifiers });
    if (k.length === 1 && !modifiers.some((m) => m !== "shift")) wc.sendInputEvent({ type: "char", keyCode: k, modifiers });
    wc.sendInputEvent({ type: "keyUp", keyCode: code, modifiers });
  };
  // (An element's name, as the page told it: a card number in it blanked.)
  const clean = (r) => (r && typeof r === "object" && typeof r.name === "string" ? { ...r, name: redactCardText(r.name) } : r);
  // (Coder's tabId is lane + 1. Lane 0 with no tab 1, as an older runner asks: the selected tab, or the first one opened.)
  function hub(folder, chat = "") {
    const s = setOf(chat, folder);
    const tabFor = (lane) => { const id = (Number(lane) || 0) + 1; return id === 1 && !s.tabs.has(1) ? tabOf(s, 0) : tabOf(s, id); };
    const showMe = () => tell(s, { open: true });
    return {
      running: async () => [...s.tabs.values()].some((t) => !!t.wc.getURL()),
      tabs: async () => ({ tabs: tabList(s), sel: selTab(s) ? s.sel : 0, max: TABS_MAX }),
      newTab: async () => { const t = newTab(s); place(); showMe(); return { tabId: t.id, tabs: tabList(s), sel: s.sel, max: TABS_MAX }; },
      async act(a, lane = 0) {
        const v = tabFor(lane), wc = v.wc, act = String((a && a.action) || "");
        showMe();
        if (act === "look") { if (!wc.getURL()) await wc.loadURL("about:blank").catch(() => {}); return look(v, "Looked at the page"); }
        if (act === "open") {
          let url = String(a.url || "");
          { const sch = nonWebScheme(url); if (sch) throw new Error(nonWebTold(sch)); }
          if (!/^[a-z]+:/i.test(url)) url = "https://" + url;
          let did = "Opened " + url;
          // A LOCALHOST ADDRESS OF .claude/launch.json: its server is started first when it isn't running.
          const c = desk.configFor(folder, url);
          // (One already running is not started again, and is "Opened": the live test of 2026-12-17 read "Started testsite
          // (.coder/launch.json) and opened …" at every page of a server that was running all along.)
          if (c) {
            const r = await desk.previewStart({ folder, name: c.name, open: false });
            const u = new URL(url), asked = u.port || (u.protocol === "https:" ? "443" : "80");
            const moved = Number(r.port) > 0 && String(r.port) !== asked;
            if (moved) { u.port = String(r.port); url = u.href; }
            did = r.already ? "Opened " + url + (moved ? " (" + c.name + " is running on port " + r.port + ")" : "") : moved ? "Started " + c.name + " on port " + r.port + " (its port was in use) and opened " + url : "Started " + c.name + " (.coder/launch.json) and opened " + url;
          }
          await wc.loadURL(url).catch(() => {});
          place();
          tell(s);
          return look(v, did);
        }
        if (act === "back") { if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); await wait(300); return look(v, "Went back"); }
        if (act === "screenshot") return look(v, "Took a screenshot");
        const ref = String(a.ref || "");
        if (act === "click") { const p = await point(v, ref); await mouse(wc, p.x, p.y); return look(v, "Clicked " + ref); }
        if (act === "hover") { const p = await point(v, ref); wc.sendInputEvent({ type: "mouseMove", x: p.x, y: p.y }); await wait(150); return look(v, "Hovered over " + ref); }
        if (act === "type") {
          const r = await wc.executeJavaScript(elJs(ref, "if (el.type === 'password') return { password: true }; el.focus(); if ('value' in el) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); } return { ok: true };"));
          if (!r || r.missing) throw new Error("there is no element " + ref + " on the page now: read_page again");
          if (r.password) throw new Error(PASSWORD_TOLD);
          await noPassword(v);
          await wc.insertText(String(a.text || ""));
          if (a.submit) press(wc, "Enter");
          return look(v, "Typed into " + ref);
        }
        if (act === "press") { if (typesText(a.key)) await noPassword(v); press(wc, String(a.key || "")); await wait(150); return look(v, "Pressed " + a.key); }
        if (act === "select") {
          const r = await wc.executeJavaScript(elJs(ref, "const want = " + JSON.stringify(String(a.option || "")) + "; const o = [...(el.options || [])].find((x) => x.label === want || x.value === want); if (!o) return { none: true }; el.value = o.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true };"));
          if (!r || r.missing || r.none) throw new Error("there is no option " + JSON.stringify(String(a.option || "")) + " in " + ref);
          return look(v, "Chose " + a.option + " in " + ref);
        }
        if (act === "scroll") { await wc.executeJavaScript("window.scrollBy(0, " + (a.direction === "up" ? -600 : 600) + ")"); return look(v, "Scrolled"); }
        if (act === "upload") return upload(v, ref, Array.isArray(a.stagedAll) && a.stagedAll.length ? a.stagedAll.map(String) : [String(a.staged || "")], String(a.at || ""));
        throw new Error(NOT_HERE);
      },
      async cc(op, a = {}, lane = 0) {
        const v = tabFor(lane), wc = v.wc;
        if (op === "text") { await settle(wc); const t = await wc.executeJavaScript("(() => { const m = document.querySelector('main, article') || document.body; return m ? m.innerText : ''; })()"); return { text: redactCardText(String(t || "")), title: wc.getTitle(), url: wc.getURL() }; }
        if (op === "console") {
          let items = v.console.map((m) => ({ ...m, text: redactCardNumbers(m.text) }));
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
        if (op === "forward") { if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); await wait(300); return look(v, "Went forward"); }
        // preview_start (2026-12-09): the dev server of .coder/launch.json (by name, else the only or first one) started,
        // waited for and opened here; one already running is just opened.
        if (op === "previewStart") {
          const list = desk.previewList({ folder });
          if (list.errors && list.errors.length) throw new Error(list.errors[0]);
          const cs = list.configurations || [];
          if (!cs.length) throw new Error(list.found ? ".coder/launch.json has no configurations: add one for this project's dev command" : "this folder has no .coder/launch.json: create one for this project's dev command (look at package.json and the like), then call preview_start again");
          const want = String(a.name || "");
          const c = want ? cs.find((x) => x.name === want) : cs[0];
          if (!c) throw new Error("no configuration named " + JSON.stringify(want) + " in .coder/launch.json (there are: " + cs.map((x) => x.name).join(", ") + ")");
          const r = await desk.previewStart({ folder, name: c.name, open: false });
          showMe();
          await wc.loadURL(r.url).catch(() => {});
          place();
          const seen = await look(v, (c.running ? "Opened " : "Started and opened ") + r.url);
          return { name: c.name, url: r.url, port: r.port, moved: !!r.moved, already: !!c.running, text: seen.text, shot: seen.shot };
        }
        if (op === "hidden") return { hidden: [] };
        if (op === "closeAll") return { ok: true };
        if (op === "elInfo") {
          if (a.ref) { const r = await wc.executeJavaScript(elJs(a.ref, INFO_JS)); return r && !r.missing ? clean(r) : null; }
          if (Array.isArray(a.coordinate)) return clean(await wc.executeJavaScript("(() => { const el = document.elementFromPoint(" + Number(a.coordinate[0]) + ", " + Number(a.coordinate[1]) + "); if (!el) return null; " + INFO_JS + " })()"));
          return clean(await wc.executeJavaScript("(() => { const el = document.activeElement; if (!el) return null; " + INFO_JS + " })()"));
        }
        if (op === "mouse") {
          const p = a.ref ? await point(v, a.ref) : { x: Number(a.coordinate[0]), y: Number(a.coordinate[1]) };
          const mods = String(a.modifiers || "").split("+").map((m) => m.trim().toLowerCase()).filter(Boolean).map((m) => (m === "ctrl" ? "control" : m === "cmd" ? "meta" : m));
          await mouse(wc, p.x, p.y, a.button === "right" ? "right" : "left", Number(a.clicks) || 1, mods);
          return look(v, "Clicked at " + p.x + ", " + p.y);
        }
        if (op === "move") { wc.sendInputEvent({ type: "mouseMove", x: Number(a.coordinate[0]), y: Number(a.coordinate[1]) }); await wait(150); return look(v, "Moved the mouse"); }
        if (op === "typeHere") { await noPassword(v); await wc.insertText(String(a.text || "")); return look(v, "Typed"); }
        if (op === "scroll") {
          const n = (Number(a.amount) || 3) * 100, d = String(a.direction || "down");
          const [x, y] = Array.isArray(a.coordinate) ? a.coordinate.map(Number) : [200, 200];
          wc.sendInputEvent({ type: "mouseWheel", x, y, deltaX: d === "left" ? n : d === "right" ? -n : 0, deltaY: d === "up" ? n : d === "down" ? -n : 0 });
          await wait(200);
          return look(v, "Scrolled " + d);
        }
        if (op === "scrollTo") { await point(v, a.ref); return look(v, "Scrolled to " + a.ref); }
        if (op === "resize") throw new Error("the Browser pane's size follows the window and the pane: ask the owner to resize it");
        if (op === "formInput") {
          await settle(wc);
          const r = await wc.executeJavaScript(FORM_JS(String(a.ref || ""), a.value));
          if (!r || r.missing) throw new Error("there is no element " + a.ref + " on the page now: read_page again");
          if (r.error) throw new Error(r.error);
          await wait(100);
          return look(v, r.did);
        }
        if (op === "drag") {
          const at = (c, n) => { if (!Array.isArray(c) || c.length !== 2 || !c.every((x) => Number.isFinite(Number(x)))) throw new Error("give " + n + ": [x, y] in the screenshot's pixels"); return { x: Math.round(Number(c[0])), y: Math.round(Number(c[1])) }; };
          const from = at(a.start_coordinate, "start_coordinate"), to = at(a.coordinate, "coordinate");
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
          const cap = await secretCapture(v, { x: cx, y: cy, width: cw, height: ch });
          let img = cap.img;
          if (!img || (typeof img.isEmpty === "function" && img.isEmpty())) throw new Error("the Browser pane could not take a picture of the page (for example while the app's window is minimized)");
          const k = Math.max(1, Math.min(ZOOM_MAX, W / cw, H / ch)), s = img.getSize();
          const tw = Math.round(cw * k), th = Math.round(ch * k);
          if (s.width < tw) { try { const big = plainPicture(img).resize({ width: tw, height: th, quality: "best" }); if (big && !big.isEmpty()) img = big; } catch { /* the region at its own size */ } }
          try { img = masked(img, cap); } catch { throw new Error("the Browser pane could not cover the page's password and card fields in that picture, so it was not taken"); }
          return { picture: { type: "png", data: img.toPNG().toString("base64") }, region: [cx, cy, cx + cw, cy + ch] };
        }
        if (op === "upload") return upload(v, String(a.ref || ""), Array.isArray(a.stagedAll) && a.stagedAll.length ? a.stagedAll.map(String) : [String(a.staged || "")], String(a.at || ""));
        if (op === "drop") return dropFile(v, a);
        // GIF RECORDING (the recording is kept by the agent: coder-local.mjs makePaneHub): a frame, and a click's point.
        if (op === "gifShot") { const c = await secretCapture(v); let img = null; try { img = masked(cssPicture(v, c.img), c); } catch { img = null; } return { png: img && !(typeof img.isEmpty === "function" && img.isEmpty()) ? img.toPNG().toString("base64") : "" }; }
        if (op === "gifPoint") { const p = await wc.executeJavaScript(GIFPOINT_JS(String(a.ref || ""))).catch(() => null); return p && !p.missing ? clean(p) : {}; }
        throw new Error(NOT_HERE);
      },
      async describe(ref, lane = 0) {
        const v = tabFor(lane);
        const element = ref ? await v.wc.executeJavaScript(elJs(ref, INFO_JS)).catch(() => null) : null;
        return { url: v.wc.getURL(), title: v.wc.getTitle(), ...(element && !element.missing ? { element: clean(element) } : {}) };
      },
      async evaluate(code, lane = 0) { const v = tabFor(lane); const r = await SEC.guarded(v, () => v.wc.executeJavaScript(String(code))); return { result: redactCardNumbers(typeof r === "string" ? r : JSON.stringify(r) ?? String(r)) }; },
      async stage(x) { return stage(x || {}); },
    };
  }
  /** One of Coder's browser steps for a chat in `folder` (local.js onBrowser). */
  // (Every answer passes here: the sites it may hold something of go with it (sitesOf), and a password or card number that a box on the
  // page holds, or held, is taken out of its words: browser-secrets.js. 2026-12-22, BR1 and BR12.)
  async function forAgent({ chat, folder, op, args, lane }) {
    const h = hub(folder, chat), s = setOf(chat, folder);
    const tab = () => { const id = (Number(lane) || 0) + 1; return s.tabs.get(id) || (id === 1 ? selTab(s) : null); };
    const t0 = tab(), sites = t0 ? sitesOf(t0) : null;
    if (t0 && op !== "stage" && op !== "tabs" && op !== "newTab" && op !== "running") await SEC.learn(t0);
    const value = await run(h, op, args, lane);
    if (!value || typeof value !== "object") return value;
    if (op === "tabs" || op === "newTab") return { ...value, tabs: value.tabs.map((x) => { const t = s.tabs.get(x.id); return t ? { ...x, title: SEC.redact(t, x.title, BLANKED) } : x; }) };
    if (op === "stage" || op === "running") return value;
    const t = tab();
    if (!t) return value;
    await SEC.learn(t);
    return { ...SEC.clean(t, value, BLANKED), urls: Array.isArray(value.urls) ? value.urls : sites && t === t0 ? sites() : sitesOf(t)() };
  }
  async function run(h, op, args, lane) {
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

module.exports = { nonWebScheme, guardSession, PANE_ALLOWED, makePane, parkBounds, sideSize, TABS_MAX, OUTLINE_JS, PICK_JS, NOT_HERE, farBoxes, CARD_FIELDS, MASK_FIELDS, MASK_JS, BLANKED, cardSpans, redactCardText, paintBoxes, pictureBoxes, maskPicture };
