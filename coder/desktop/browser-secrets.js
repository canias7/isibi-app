// PASSWORDS AND CARDS IN THE BROWSER PANE NEVER REACH CODER, WHICHEVER WAY IT ASKS (2026-12-22, tool-by-tool BR12 and BR13).
// form_input always refused a password box. Typing where the focus was, key presses and scripts did not. Here:
//  - what the boxes hold now is known to the app alone (`values`), and is taken out of every text a browser step gives Coder: as it
//    is, and as a script could dress it up (base64, hex, reversed, letter by letter, character codes);
//  - a script that reads a password or card box gets no answer at all, so one letter at a time is no way round, and one that
//    fills such a box is undone and told so;
//  - which box has the focus is asked of the frame that has it, inside shadow DOM and another site's frame too (`focused`);
//  - typing into one takes the person's yes, each time (`boxAt`, `fillBox`): the yes is for that one box, as it was, on that one
//    page. The look at the box and the typing are one piece of work in its own frame, so nothing can come between them.
// The page's own scripts are never stopped from reading their own boxes: signing in works as before.
// Out of reach, said plainly: a closed shadow root, and a script written to defeat this check. The safety checker judges those.
"use strict";

/** The world the app's own look at the page runs in: a page's script, or Coder's, can neither see nor change it. */
const WORLD = 4177;
/** A password box: by its type, or by what the page says it is for (a "show password" button makes its type text). */
const PASSWORD_BOX = 'input[type=password i], input[autocomplete~="current-password" i], input[autocomplete~="new-password" i]';

// (In the page: every document and open shadow root this page's scripts can reach, and the inputs in them, in one fixed order.)
const DEEP = `const deepRoots = () => { const out = []; const visit = (root, depth) => { if (!root || depth > 8 || out.length > 200) return; out.push(root);
  const d = root.nodeType === 9 ? root : root.ownerDocument, w = d.createTreeWalker(root, 1);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.shadowRoot) visit(n.shadowRoot, depth + 1); if (n.tagName === 'IFRAME' || n.tagName === 'FRAME') { let c = null; try { c = n.contentDocument; } catch { c = null; } if (c) visit(c, depth + 1); } } };
  visit(document, 0); return out; };
const deepInputs = () => deepRoots().flatMap((r) => [...r.querySelectorAll('input')]);`;

module.exports = function makeSecrets({ cardFields }) {
  const SEL = JSON.stringify(PASSWORD_BOX + ", " + cardFields);
  // (`told`: what is remembered of a box, a password or a whole card number. A security code or "12/30" is not: taken out of every
  // text it would blank dates and prices. Those boxes are still never read out, nor their script's answer given.)
  const isSecret = `const matches = (el) => { try { return el.matches(${SEL}); } catch { return false; } };
    const told = (els) => els.filter((el) => { try { return !el.matches(${JSON.stringify(cardFields)}) || el.matches('input[type=password i]') || el.value.replace(/\\D/g, '').length >= 12; } catch { return true; } }).map((el) => el.value).filter(Boolean);`;
  // (`seen`: a box that was a password's once stays one, whatever its type is now. Kept in the app's own world.)
  const STATE = "const S = globalThis.__coderSecrets || (globalThis.__coderSecrets = { seen: new WeakSet(), base: [] }); " + isSecret + DEEP + " const all = deepInputs(), mine = all.filter((el) => { if (S.seen.has(el) || matches(el)) { S.seen.add(el); return true; } return false; });";
  const LOOK_JS = `(() => { ${STATE} return { secretValues: told(mine) }; })()`;
  const BEFORE_JS = `(() => { ${STATE} S.base = mine.map((el) => [el, el.value]); S.armed = true; S.typed = new WeakSet();
    if (!S.keys) { S.keys = (e) => { if (e.isTrusted && S.typed) S.typed.add(e.composedPath()[0]); }; }
    for (const root of deepRoots()) for (const k of ['keydown', 'paste']) root.addEventListener(k, S.keys, true);
    return { secretValues: told(mine), held: mine.some((el) => el.value), at: mine.map((el) => all.indexOf(el)) }; })()`;
  // (After Coder's script: a box it filled is put back as it was. Emptied is fine: a page clears its form after sending it; so is
  // one the person typed in meanwhile. On a page opened since, nothing was noted before, so nothing is put back.)
  const AFTER_JS = `(() => { ${STATE} let filled = 0; const values = told(mine);
    const put = (el, v) => { const w = el.ownerDocument.defaultView || window; Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new w.Event('input', { bubbles: true })); };
    const base = new Map(S.base); if (S.armed) for (const el of mine) { if (S.typed.has(el)) continue; const was = base.has(el) ? base.get(el) : ''; if (el.value && el.value !== was) { filled++; put(el, was); } }
    S.base = []; S.armed = false; return { secretValues: values, filled }; })()`;
  // THE WATCH ON A SCRIPT OF CODER'S (in the page's own world, only while it runs, only when such a box holds something): each way
  // a script reads a box's text is counted. Nothing is blocked or changed, so what the script sets off in the page works.
  const watchJs = (key, at) => `(() => { ${isSecret}${DEEP} const all = deepInputs(), set = new WeakSet(${JSON.stringify(at)}.map((i) => all[i]).filter(Boolean)), hit = { n: 0 }, undo = [];
    const sec = (el) => { try { return !!el && (set.has(el) || matches(el)); } catch { return false; } };
    const seen = (el) => { if (sec(el)) hit.n++; };
    const swap = (o, k, make) => { const d = Object.getOwnPropertyDescriptor(o, k); if (!d || !d.configurable) return; const n = make(d); if (!n) return; Object.defineProperty(o, k, n); undo.push(() => Object.defineProperty(o, k, d)); };
    const wins = [...new Set(deepRoots().map((r) => (r.nodeType === 9 ? r : r.ownerDocument).defaultView).filter(Boolean))];
    for (const w of wins) {
      const I = w.HTMLInputElement.prototype, E = w.Element.prototype;
      for (const k of ['value', 'defaultValue', 'valueAsNumber']) swap(I, k, (d) => d.get && { ...d, get() { seen(this); return d.get.call(this); } });
      swap(I, 'type', (d) => d.set && { ...d, set(v) { if (sec(this)) set.add(this); return d.set.call(this, v); } });
      for (const k of ['setAttribute', 'removeAttribute', 'toggleAttribute']) swap(E, k, (d) => ({ ...d, value(...a) { if (sec(this)) set.add(this); return d.value.apply(this, a); } }));
      for (const k of ['getAttribute', 'getAttributeNode']) swap(E, k, (d) => ({ ...d, value(...a) { if (String(a[0]).toLowerCase() === 'value') seen(this); return d.value.apply(this, a); } }));
      swap(w.Node.prototype, 'cloneNode', (d) => ({ ...d, value(...a) { const c = d.value.apply(this, a); if (sec(this) && c) set.add(c); return c; } }));
      if (w.FormData) swap(w, 'FormData', (d) => d.value && { ...d, value: new w.Proxy(d.value, { construct(t, a, nt) { try { if (a[0]) for (const el of a[0].elements) if (sec(el)) { hit.n++; break; } } catch { /* not a form */ } return Reflect.construct(t, a, nt === undefined ? t : nt); } }) });
    }
    const end = () => { while (undo.length) { try { undo.pop()(); } catch { /* the page's own */ } } return hit.n; };
    const t = setTimeout(end, 60000);
    Object.defineProperty(window, ${JSON.stringify(key)}, { configurable: true, enumerable: false, value: () => { clearTimeout(t); delete window[${JSON.stringify(key)}]; return { reads: end() }; } });
    return true; })()`;
  const unwatchJs = (key) => `typeof window[${JSON.stringify(key)}] === 'function' ? window[${JSON.stringify(key)}]() : { gone: true }`;
  // THE BOX THE KEYS GO TO: the focused element, through shadow roots and same-site frames.
  const focusJs = `(() => { ${STATE} let el = document.activeElement; for (let i = 0; el && i < 20; i++) { if (el.shadowRoot && el.shadowRoot.activeElement) { el = el.shadowRoot.activeElement; continue; } if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') { let d = null; try { d = el.contentDocument; } catch { d = null; } if (d && d.activeElement) { el = d.activeElement; continue; } } break; }
    if (!el) return { password: false }; const pw = (() => { try { return el.matches(${JSON.stringify(PASSWORD_BOX)}); } catch { return false; } })(); return { away: el.tagName === 'IFRAME' || el.tagName === 'FRAME', password: pw || (S.seen.has(el) && !(() => { try { return el.matches(${JSON.stringify(cardFields)}); } catch { return false; } })()) }; })()`;

  // ONE BOX A YES IS ASKED FOR: by its ref, or the one with the focus. It is kept in its own frame under a word of the app's (`key`),
  // with what it was: another box, another page, or the same box made into something else is not it any more.
  const BOX = `const focusedOf = () => { let el = document.activeElement; for (let i = 0; el && i < 20; i++) { if (el.shadowRoot && el.shadowRoot.activeElement) { el = el.shadowRoot.activeElement; continue; } if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') { let d = null; try { d = el.contentDocument; } catch { d = null; } if (d && d.activeElement) { el = d.activeElement; continue; } } break; } return el; };
    const cardOf = (el) => { try { return el.matches(${JSON.stringify(cardFields)}) || el.matches('[autocomplete~="one-time-code" i]'); } catch { return false; } };
    const isPassword = (el) => { try { return el.matches(${JSON.stringify(PASSWORD_BOX)}) || (S.seen.has(el) && !cardOf(el)); } catch { return false; } };
    const signOf = (el) => JSON.stringify([el.ownerDocument.location ? el.ownerDocument.location.href : '', el.type, el.name, el.id, el.autocomplete, el.form ? [el.form.action, el.form.method] : '']);`;
  const boxJs = (ref, key) => `(() => { ${STATE} ${BOX} const el = ${ref ? `deepRoots().map((r) => r.querySelector('[data-cdref=${JSON.stringify(String(ref).replace(/[^a-z0-9]/gi, ""))}]')).find(Boolean)` : "focusedOf()"};
    if (!el) return { none: true }; if (!isPassword(el)) return { password: false }; ${key ? `S.asked = { key: ${JSON.stringify(key)}, el, sign: signOf(el) };` : ""} return { password: true, other: cardOf(el) }; })()`;
  // (`how`: "type" and "form" put the focus there and replace what it holds, as those steps do elsewhere; "here" types where the
  // caret is, and only while the box still has the focus; "look" types nothing. The text goes in as a keyboard's or a paste's would.)
  const fillJs = (key, text, how) => `(() => { ${STATE} ${BOX} const A = S.asked, how = ${JSON.stringify(how)}; if (!A || A.key !== ${JSON.stringify(key)}) return { gone: true };
    if (how !== 'here' && how !== 'look') S.asked = null; const el = A.el, d = el.ownerDocument, text = ${JSON.stringify(text)};
    if (!el.isConnected || !d.defaultView || signOf(el) !== A.sign || !isPassword(el)) return { gone: true };
    if (el.matches(':disabled')) return { no: 'disabled' }; if (el.readOnly === true || el.getAttribute('aria-readonly') === 'true') return { no: 'read-only' };
    if (how === 'type' || how === 'form') el.focus();
    if (focusedOf() !== el || !el.isConnected || signOf(el) !== A.sign) return { moved: true };
    if (how === 'look') return { ok: true };
    if (how !== 'here') el.select();
    const was = el.value; let ok = false; try { ok = text ? d.execCommand('insertText', false, text) : !was || d.execCommand('delete'); } catch { ok = false; }
    if (!ok && focusedOf() === el && el.value === was) { const w = d.defaultView; Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(el, how === 'here' ? was + text : text); el.dispatchEvent(new w.Event('input', { bubbles: true })); }
    if (how === 'form') el.dispatchEvent(new (d.defaultView || window).Event('change', { bubbles: true }));
    return { ok: true }; })()`;

  // (Asked of the page's frame itself: webContents.executeJavaScript, and the app's own world with it, waits for as long as a page is
  // loading. A page that never finishes is looked at in its own world, where its scripts could see the look; its boxes are still seen.)
  const page = (wc, code) => { let f = null; try { f = wc.mainFrame; } catch { f = null; } return f && typeof f.executeJavaScript === "function" ? f.executeJavaScript(code) : wc.executeJavaScript(code); };
  const loaded = (wc) => { try { return !!wc.getURL() && !(typeof wc.isLoadingMainFrame === "function" && wc.isLoadingMainFrame()); } catch { return false; } };
  const own = async (wc, code) => (typeof wc.executeJavaScriptInIsolatedWorld === "function" && loaded(wc) ? wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]) : page(wc, code));
  const soon = (p, ms, none = null) => new Promise((ok) => { const t = setTimeout(() => ok(none), ms); Promise.resolve(p).then((v) => { clearTimeout(t); ok(v); }, () => { clearTimeout(t); ok(none); }); });
  /** The page's frames of another site than the page's own (their boxes are out of its scripts' reach). */
  const farFrames = (wc) => { try { const m = wc.mainFrame; return m && Array.isArray(m.framesInSubtree) ? m.framesInSubtree.filter((f) => { for (let x = f; x && x !== m; x = x.parent) if (x.origin !== m.origin) return true; return false; }).slice(0, 30) : []; } catch { return []; } };

  /** What is remembered of a tab's boxes, in this app's memory only, for as long as the tab lives: the newest 40 texts. */
  function remember(t, r) {
    const list = r && Array.isArray(r.secretValues) ? r.secretValues : [];
    const set = t.secrets || (t.secrets = new Set());
    for (const v of list) if (typeof v === "string" && v && v.length <= 500) { set.delete(v); set.add(v); }
    while (set.size > 40) set.delete(set.values().next().value);
    return set;
  }
  /** Looked at before and after each step: what the boxes hold now. A page that doesn't answer in a second is left. */
  async function learn(t) {
    // (With its alert up nothing in the page answers; an empty tab holds nothing.)
    let url = ""; try { url = t.wc.getURL(); } catch { url = ""; }
    if (!url || t.dialog) return;
    remember(t, await soon(own(t.wc, LOOK_JS), 1000));
    const far = farFrames(t.wc);
    if (far.length) for (const r of await Promise.all(far.map((f) => soon(f.executeJavaScript(LOOK_JS), 700)))) remember(t, r);
  }

  /** Whether the keys would go into a password box now. */
  async function passwordFocused(t) {
    const r = await own(t.wc, focusJs).catch(() => null);
    // (The focus is in a frame of another site: which one can't be told from here, so each is asked, and one that doesn't answer
    // counts as a password box.)
    if (r && r.away) return (await Promise.all(farFrames(t.wc).map((f) => soon(f.executeJavaScript(focusJs), 1000, { password: true })))).some((x) => !!(x && x.password === true));
    return !!(r && r.password === true);
  }

  /** In the page's own frames (the app's own world), or in `far`, a frame of another site. */
  const inBox = (t, code, far) => (far ? far.executeJavaScript(code) : own(t.wc, code));
  /** The box `ref` names, or the one with the focus, kept for a yes under `key` ("": only looked at) → { password, other } | { none }. */
  const boxAt = (t, { ref = "", key = "", far = null }) => inBox(t, boxJs(ref, key), far);
  /** Types into the box kept under `key`, while it is still that box → { ok } | { gone } | { moved } | { no }. */
  const fillBox = (t, { key, text = "", how = "type", far = null }) => { if (how !== "look" && text.length > 3) remember(t, { secretValues: [text] }); return inBox(t, fillJs(key, text, how), far); };

  /** Runs a script of Coder's (`run`) under the watch → its answer. Throws when it read or filled a password or card box. */
  async function guarded(t, run) {
    const wc = t.wc, before = await own(wc, BEFORE_JS).catch(() => null);
    remember(t, before);
    const held = !!(before && before.held === true);
    const key = "__c" + Math.random().toString(36).slice(2, 12);
    if (held) await page(wc, watchJs(key, before.at || [])).catch(() => {});
    let value, failed = null;
    try { value = await run(); } catch (e) { failed = e || new Error("the script failed"); }
    const w = held ? await page(wc, unwatchJs(key)).catch(() => ({ gone: true })) : null;
    const after = await own(wc, AFTER_JS).catch(() => null);
    remember(t, after);
    if (after && after.filled > 0) throw new Error("the script put text into a password or card field: you never type into those, so what it put there was taken out again. Ask the owner to type it in the Browser pane.");
    if (w && w.reads > 0) throw new Error("the script ran, but it read a password or card field on the page, so its result isn't given to you. Leave those fields out of the script; if one is needed, ask the owner.");
    if (w && w.gone) throw new Error("the script ran and the page moved on while it did. The page held a password or card field, so the script's result isn't given to you. Read the page as it is now.");
    if (failed) throw failed;
    return value;
  }

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
  /** One text in every shape it is looked for in. */
  function shapesOf(s) {
    const out = [esc(s)], chars = [...s], bytes = Buffer.from(s, "utf8");
    const add = (x) => { if (x && x.length >= 4) out.push(esc(x)); };
    add(chars.slice().reverse().join(""));
    add(JSON.stringify(s).slice(1, -1));
    try { add(encodeURIComponent(s)); } catch { /* half a letter */ }
    add(s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"));
    add(bytes.toString("hex"));
    if (chars.length >= 4) {
      // (base64 at each of its three places in a longer text: the letters that do not depend on what is beside it.)
      for (let k = 0; k < 3; k++) { const b = Buffer.concat([Buffer.alloc(k), bytes]).toString("base64").replace(/=+$/, ""); const from = k === 0 ? 0 : k + 1, whole = Math.floor((bytes.length + k) / 3) * 4; add(b.slice(from, Math.max(whole, from))); }
      const between = "[\\s,;|_.'\"\\[\\]()+-]{1,6}";
      out.push(chars.map(esc).join(between), chars.map((c) => c.codePointAt(0)).join("[\\s,;|_\\[\\]-]{1,4}"), [...bytes].map((b) => "(?:0x|\\\\x|%)?" + b.toString(16).padStart(2, "0")).join("[\\s,;|_-]{0,4}"));
    }
    return out;
  }
  /** A text with every remembered secret taken out. One of under 4 letters (a security code) goes only when it is the whole text:
   *  taken out everywhere, "123" would blank half of every page. */
  function redact(t, text, blank) {
    const set = t.secrets;
    if (!set || !set.size || typeof text !== "string" || !text) return text;
    const key = [...set].join("\u0000");
    if (t.secretKey !== key) { t.secretKey = key; const long = [...set].filter((s) => [...s].length >= 4).sort((a, b) => b.length - a.length); t.secretRe = long.length ? new RegExp(long.flatMap(shapesOf).join("|"), "gi") : null; }
    const bare = text.trim().replace(/^"(.*)"$/s, "$1");
    if (set.has(bare)) return blank;
    return t.secretRe ? text.replace(t.secretRe, blank) : text;
  }
  /** Every text in a step's answer (never its pictures or the names of files made ready). */
  function clean(t, v, blank, depth = 0) {
    if (!t.secrets || !t.secrets.size || depth > 6) return v;
    if (typeof v === "string") return redact(t, v, blank);
    if (Array.isArray(v)) return v.map((x) => clean(t, x, blank, depth + 1));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "shot" || k === "thumb" || k === "png" || k === "picture" || k === "staged" ? x : clean(t, x, blank, depth + 1)]));
    return v;
  }
  /** Boxes to cover for what the plain look misses: a password now shown as text, and a page's text that repeats one. */
  const extraBoxes = (t) => {
    const texts = [...(t.secrets || [])].filter((s) => s.length >= 4);
    return soon(own(t.wc, `(() => { ${STATE} const out = [], T = ${JSON.stringify(texts)};
      const off = (el) => { let x = 0, y = 0, w = el.ownerDocument.defaultView; while (w && w !== window) { const f = w.frameElement; if (!f) break; const r = f.getBoundingClientRect(); x += r.left + f.clientLeft; y += r.top + f.clientTop; w = w.parent; } return [x, y]; };
      const add = (r, o) => { if (r.width > 0 && r.height > 0 && out.length < 300) out.push({ x: r.left + o[0], y: r.top + o[1], w: r.width, h: r.height }); };
      for (const el of mine) add(el.getBoundingClientRect(), off(el));
      if (T.length) for (const root of deepRoots()) { const d = root.nodeType === 9 ? root : root.ownerDocument, tw = d.createTreeWalker(root, 4); for (let n = tw.nextNode(); n; n = tw.nextNode()) { const s = n.textContent || ''; if (s.length < 4 || !n.parentElement) continue; for (const x of T) for (let i = s.indexOf(x); i >= 0; i = s.indexOf(x, i + x.length)) { const g = d.createRange(); g.setStart(n, i); g.setEnd(n, i + x.length); for (const r of g.getClientRects()) add(r, off(n.parentElement)); } } for (const el of root.querySelectorAll('input, textarea')) if (T.some((x) => String(el.value || '').includes(x))) add(el.getBoundingClientRect(), off(el)); }
      return { extra: out }; })()`), 1500).then((r) => (r && Array.isArray(r.extra) ? r.extra : []));
  };
  /** What to cover in a frame of another site: `code`'s own answer (FRAME_MASK_JS), and each box there that was a password's once
   *  (a "show password" button made its type text). Its own frames of other sites are asked themselves. */
  const farMask = (f, code) => f.executeJavaScript(`(() => { const r = ${code}; ${STATE} const off = (el) => { let x = 0, y = 0, w = el.ownerDocument.defaultView; while (w && w !== window) { const e = w.frameElement; if (!e) break; const b = e.getBoundingClientRect(); x += b.left + e.clientLeft; y += b.top + e.clientTop; w = w.parent; } return [x, y]; };
    for (const el of mine) { const b = el.getBoundingClientRect(), o = off(el); if (b.width > 0 && b.height > 0 && r.mask.boxes.length < 500) r.mask.boxes.push({ x: b.left + o[0], y: b.top + o[1], w: b.width, h: b.height }); } return r; })()`);
  return { learn, farMask, passwordFocused, boxAt, fillBox, guarded, redact, clean, extraBoxes, farFrames, soon, remember };
};
module.exports.PASSWORD_BOX = PASSWORD_BOX;
