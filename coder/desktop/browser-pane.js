// THE BROWSER PANE (2026-12-03; the reference app's desktop docs, "Preview your app"): a local chat's running app, shown in a
// pane inside the main window, beside the chat. You use it yourself, and Coder uses it with its browser tools (navigate,
// read_page, find, computer, form_input, javascript_tool, read_console_messages, read_network_requests…), the same ones its
// cloud browser answers (container/coder-chrome.mjs), here answered by this pane: one web view per folder, in its own
// partition (no bridge to this app, its own cookies), placed where the page draws the pane.
// Nothing here listens on a port (owner rule): the agent's runner asks over its IPC channel (local.js onBrowser).
"use strict";

// THE PAGE AS AN OUTLINE, with refs (e5) the steps take, as the cloud browser's (Playwright's "ai" outline: `- button "Go"
// [ref=e5]`). Runs in the page; whatever is in a password field is never put in it.
const OUTLINE_JS = `(() => {
  const MAX = 20000; let n = 0; const out = [];
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const nm = (el) => (el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder') || el.innerText || el.value || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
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
        const pw = c.tagName === 'INPUT' && (c.getAttribute('type') || '').toLowerCase() === 'password';
        let line = pad + '- ' + r + ' "' + (pw ? (c.getAttribute('aria-label') || c.getAttribute('placeholder') || 'password') : nm(c)).replace(/"/g, "'") + '"';
        if (r === 'heading') line += ' [level=' + c.tagName[1] + ']';
        if (r === 'checkbox' || r === 'radio') line += c.checked ? ' [checked]' : '';
        line += ' [ref=' + ref(c) + ']';
        if (r === 'textbox' || r === 'searchbox') { const v = pw ? '' : String(c.value || ''); if (v) line += ': ' + v.slice(0, 200); }
        if (r === 'link') line += '\\n' + pad + '  - /url: ' + c.getAttribute('href');
        out.push(line);
        if (r === 'heading' || r === 'button' || r === 'link' || r === 'img') continue;
      } else {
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
const INFO_JS = "const t = el.tagName.toLowerCase(); return { tag: t, type: (el.getAttribute('type') || '').toLowerCase(), role: el.getAttribute('role') || '', name: (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || '').replace(/\\s+/g, ' ').trim().slice(0, 200), href: el.getAttribute('href') || '', form: el.form ? (el.form.getAttribute('action') || '') : '' };";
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
const KEYS = { Enter: "Enter", Escape: "Escape", Tab: "Tab", Backspace: "Backspace", Delete: "Delete", Space: "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", PageUp: "PageUp", PageDown: "PageDown", Home: "Home", End: "End" };
const NOT_HERE = "that is not available in the Browser pane: use the other browser tools";
const LANE_NOTE = "the Browser pane has one tab: leave tabId out";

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

function makePane({ View, win, desk, send = () => {}, partition = "persist:preview", wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const views = new Map(); // folder → { view, wc, console: [], network: [], win }
  let shown = "", bounds = null, size = null; // size: the pane's last width and height, kept while it is closed
  const contentOf = (w) => { try { const c = w.getContentSize(); if (Array.isArray(c) && c[0] > 0 && c[1] > 0) return c; } catch { /* a test's window */ } return [1280, 800]; };
  function viewOf(folder, make = true) {
    let v = views.get(folder);
    if (v || !make) return v || null;
    // (backgroundThrottling off: a parked page's timers run as a shown one's, so a page Coder works in keeps up.)
    const view = new View({ webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, partition, backgroundThrottling: false } });
    const wc = view.webContents;
    v = { view, wc, console: [], network: [] };
    views.set(folder, v);
    wc.setWindowOpenHandler(({ url }) => { wc.loadURL(url); return { action: "deny" }; });
    wc.on("console-message", (...a) => { const e = a[0] && typeof a[0] === "object" && "message" in a[0] ? a[0] : { level: a[1], message: a[2], lineNumber: a[3], sourceId: a[4] }; const lv = typeof e.level === "number" ? ["log", "info", "warning", "error"][e.level] || "log" : String(e.level || "log"); v.console.push({ type: lv === "warning" ? "warn" : lv, text: String(e.message || "").slice(0, 2000), url: String(e.sourceId || "").slice(0, 300), line: Number(e.lineNumber) || 0 }); if (v.console.length > 500) v.console.shift(); });
    wc.on("did-navigate", (_e, url) => send("desk:browser", { folder, url, title: wc.getTitle() }));
    // (A page that changes its address itself, as a search's results do, keeps the address bar right too.)
    wc.on("did-navigate-in-page", (_e, url, main) => { if (main !== false) send("desk:browser", { folder, url, title: wc.getTitle() }); });
    wc.on("page-title-updated", () => send("desk:browser", { folder, url: wc.getURL(), title: wc.getTitle() }));
    try {
      const ses = wc.session;
      ses.webRequest.onCompleted({ urls: ["<all_urls>"] }, (d) => { if (d.webContentsId !== wc.id) return; v.network.push({ method: d.method, url: String(d.url).slice(0, 500), status: d.statusCode, type: d.resourceType || "", ms: null }); if (v.network.length > 500) v.network.shift(); });
      ses.webRequest.onErrorOccurred({ urls: ["<all_urls>"] }, (d) => { if (d.webContentsId !== wc.id) return; v.network.push({ method: d.method, url: String(d.url).slice(0, 500), status: null, failed: d.error, type: d.resourceType || "" }); });
    } catch { /* no session events in a test */ }
    place(); // (in the window at once, parked: see PARKED, NOT HIDDEN)
    return v;
  }
  /** Each folder's view in the window: the shown one where the page draws the pane, the others parked at the pane's size. */
  function place() {
    const w = win();
    if (!w) return;
    const park = parkBounds(size || sideSize(contentOf(w)));
    for (const [f, v] of views) {
      try {
        if (v.win !== w) { w.contentView.addChildView(v.view); v.win = w; }
        v.view.setBounds(f === shown && bounds && bounds.width > 0 && bounds.height > 0 ? bounds : park);
        v.view.setVisible(true);
      } catch { /* window gone */ }
    }
  }

  // FROM THE PAGE: where the pane is (CSS pixels of the window), shown or hidden, the address bar, back, forward, reload.
  function setBounds({ folder, x, y, width, height }) {
    if (!folder) { shown = ""; bounds = null; place(); return { ok: true }; }
    const n = (v) => Math.max(0, Math.round(Number(v) || 0));
    shown = String(folder); bounds = { x: n(x), y: n(y), width: n(width), height: n(height) };
    if (bounds.width > 0 && bounds.height > 0) size = { width: bounds.width, height: bounds.height };
    viewOf(shown);
    place();
    const v = views.get(shown);
    // (Shown again: its page is drawn afresh, never a stale or white picture.)
    try { if (typeof v.wc.invalidate === "function") v.wc.invalidate(); } catch { /* gone */ }
    return { ok: true, url: v.wc.getURL(), title: v.wc.getTitle() };
  }
  async function load(folder, url) {
    const v = viewOf(folder);
    await v.wc.loadURL(url).catch(() => {});
    send("desk:browser", { folder, url: v.wc.getURL(), title: v.wc.getTitle(), open: true });
    return { ok: true, url: v.wc.getURL() };
  }
  async function nav({ folder, action, url }) {
    const v = viewOf(String(folder || ""));
    if (action === "back" && v.wc.navigationHistory.canGoBack()) v.wc.navigationHistory.goBack();
    else if (action === "forward" && v.wc.navigationHistory.canGoForward()) v.wc.navigationHistory.goForward();
    else if (action === "reload") v.wc.reload();
    else if (action === "go") return load(folder, String(url || ""));
    return { ok: true };
  }
  /** The person picks an element in the folder's pane (or gives up: Esc, the page's own Esc, two minutes, or a new page). */
  async function pick({ folder }) {
    const v = views.get(String(folder || ""));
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
  async function pickCancel({ folder }) { const v = views.get(String(folder || "")); if (v) await v.wc.executeJavaScript(PICK_CANCEL_JS).catch(() => {}); return { ok: true }; }
  async function clearData() { const v = [...views.values()][0]; if (v) await v.wc.session.clearStorageData(); return { ok: true }; }

  // FOR CODER: one folder's pane, answering what coder-chrome.mjs asks of a browser.
  async function settle(wc) { const end = Date.now() + 10000; while (wc.isLoading() && Date.now() < end) await wait(100); }
  async function look(v, did) {
    await settle(v.wc);
    const outline = await v.wc.executeJavaScript(OUTLINE_JS).catch((e) => "(the page could not be read: " + String(e.message || e) + ")");
    let shot = "";
    try { const img = await v.wc.capturePage(); shot = img && !(typeof img.isEmpty === "function" && img.isEmpty()) ? img.toJPEG(70).toString("base64") : ""; } catch { shot = ""; }
    // (No picture, said plainly, never a blank one: for example while the app's window is minimized. The outline still holds the page.)
    const none = shot ? "" : "\n\n(No screenshot this time: the Browser pane could not take a picture of the page, for example while the app's window is minimized. The outline above is current.)";
    return { text: "Did: " + did + "\nPage: " + (v.wc.getTitle() || "(no title)") + "\nAddress: " + v.wc.getURL() + "\n\n" + outline + none, shot };
  }
  async function point(v, ref) { const p = await v.wc.executeJavaScript(POINT_JS(ref)); if (!p || p.missing) throw new Error("there is no element " + ref + " on the page now: read_page again"); return p; }
  const mouse = async (wc, x, y, button = "left", clicks = 1, modifiers = []) => {
    wc.sendInputEvent({ type: "mouseMove", x, y, modifiers });
    for (let i = 1; i <= clicks; i++) { wc.sendInputEvent({ type: "mouseDown", x, y, button, clickCount: i, modifiers }); wc.sendInputEvent({ type: "mouseUp", x, y, button, clickCount: i, modifiers }); }
    await wait(150);
  };
  const press = (wc, combo) => {
    const parts = String(combo).split("+"), k = parts.pop();
    const modifiers = parts.map((m) => ({ Control: "control", Shift: "shift", Alt: "alt", Meta: "meta" })[m]).filter(Boolean);
    const code = KEYS[k] || k;
    wc.sendInputEvent({ type: "keyDown", keyCode: code, modifiers });
    if (k.length === 1 && !modifiers.some((m) => m !== "shift")) wc.sendInputEvent({ type: "char", keyCode: k, modifiers });
    wc.sendInputEvent({ type: "keyUp", keyCode: code, modifiers });
  };
  function hub(folder) {
    const V = () => viewOf(folder);
    const one = (lane) => { if (lane) throw new Error(LANE_NOTE); };
    const showMe = () => send("desk:browser", { folder, url: V().wc.getURL(), title: V().wc.getTitle(), open: true });
    return {
      running: async () => { const v = viewOf(folder, false); return !!(v && v.wc.getURL()); },
      async act(a, lane = 0) {
        one(lane);
        const v = V(), wc = v.wc, act = String((a && a.action) || "");
        showMe();
        if (act === "look") { if (!wc.getURL()) await wc.loadURL("about:blank").catch(() => {}); return look(v, "Looked at the page"); }
        if (act === "open") {
          let url = String(a.url || "");
          if (!/^[a-z]+:/i.test(url)) url = "https://" + url;
          let did = "Opened " + url;
          // A LOCALHOST ADDRESS OF .claude/launch.json: its server is started first when it isn't running.
          const c = desk.configFor(folder, url);
          if (c) {
            const r = await desk.previewStart({ folder, name: c.name, open: false });
            if (r.moved) { const u = new URL(url); u.port = String(r.port); url = u.href; did = "Started " + c.name + " on port " + r.port + " (its port was in use) and opened " + url; }
            else did = "Started " + c.name + " (.coder/launch.json) and opened " + url;
          }
          await wc.loadURL(url).catch(() => {});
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
          if (r.password) throw new Error("that is a password field: you never type passwords. Ask the owner to type it in the Browser pane.");
          await wc.insertText(String(a.text || ""));
          if (a.submit) press(wc, "Enter");
          return look(v, "Typed into " + ref);
        }
        if (act === "press") { press(wc, String(a.key || "")); await wait(150); return look(v, "Pressed " + a.key); }
        if (act === "select") {
          const r = await wc.executeJavaScript(elJs(ref, "const want = " + JSON.stringify(String(a.option || "")) + "; const o = [...(el.options || [])].find((x) => x.label === want || x.value === want); if (!o) return { none: true }; el.value = o.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true };"));
          if (!r || r.missing || r.none) throw new Error("there is no option " + JSON.stringify(String(a.option || "")) + " in " + ref);
          return look(v, "Chose " + a.option + " in " + ref);
        }
        if (act === "scroll") { await wc.executeJavaScript("window.scrollBy(0, " + (a.direction === "up" ? -600 : 600) + ")"); return look(v, "Scrolled"); }
        throw new Error(NOT_HERE);
      },
      async cc(op, a = {}, lane = 0) {
        one(lane);
        const v = V(), wc = v.wc;
        if (op === "text") { await settle(wc); const t = await wc.executeJavaScript("(() => { const m = document.querySelector('main, article') || document.body; return m ? m.innerText : ''; })()"); return { text: String(t || ""), title: wc.getTitle(), url: wc.getURL() }; }
        if (op === "console") {
          let items = v.console.slice();
          if (a.onlyErrors) items = items.filter((m) => m.type === "error");
          if (a.pattern) { const re = new RegExp(String(a.pattern)); items = items.filter((m) => re.test(m.text)); }
          const total = items.length; items = items.slice(-(Number(a.limit) || 100));
          if (a.clear) v.console.length = 0;
          return { items, total };
        }
        if (op === "network") {
          let items = v.network.slice();
          if (a.urlPattern) { const re = new RegExp(String(a.urlPattern)); items = items.filter((q) => re.test(q.url)); }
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
          const seen = await look(v, (c.running ? "Opened " : "Started and opened ") + r.url);
          return { name: c.name, url: r.url, port: r.port, moved: !!r.moved, already: !!c.running, text: seen.text, shot: seen.shot };
        }
        if (op === "hidden") return { hidden: [] };
        if (op === "closeAll") return { ok: true };
        if (op === "elInfo") {
          if (a.ref) { const r = await wc.executeJavaScript(elJs(a.ref, INFO_JS)); return r && !r.missing ? r : null; }
          if (Array.isArray(a.coordinate)) return wc.executeJavaScript("(() => { const el = document.elementFromPoint(" + Number(a.coordinate[0]) + ", " + Number(a.coordinate[1]) + "); if (!el) return null; " + INFO_JS + " })()");
          return wc.executeJavaScript("(() => { const el = document.activeElement; if (!el) return null; " + INFO_JS + " })()");
        }
        if (op === "mouse") {
          const p = a.ref ? await point(v, a.ref) : { x: Number(a.coordinate[0]), y: Number(a.coordinate[1]) };
          const mods = String(a.modifiers || "").split("+").map((m) => m.trim().toLowerCase()).filter(Boolean).map((m) => (m === "ctrl" ? "control" : m === "cmd" ? "meta" : m));
          await mouse(wc, p.x, p.y, a.button === "right" ? "right" : "left", Number(a.clicks) || 1, mods);
          return look(v, "Clicked at " + p.x + ", " + p.y);
        }
        if (op === "move") { wc.sendInputEvent({ type: "mouseMove", x: Number(a.coordinate[0]), y: Number(a.coordinate[1]) }); await wait(150); return look(v, "Moved the mouse"); }
        if (op === "typeHere") { await wc.insertText(String(a.text || "")); return look(v, "Typed"); }
        if (op === "scroll") {
          const n = (Number(a.amount) || 3) * 100, d = String(a.direction || "down");
          const [x, y] = Array.isArray(a.coordinate) ? a.coordinate.map(Number) : [200, 200];
          wc.sendInputEvent({ type: "mouseWheel", x, y, deltaX: d === "left" ? n : d === "right" ? -n : 0, deltaY: d === "up" ? n : d === "down" ? -n : 0 });
          await wait(200);
          return look(v, "Scrolled " + d);
        }
        if (op === "scrollTo") { await point(v, a.ref); return look(v, "Scrolled to " + a.ref); }
        if (op === "resize") throw new Error("the Browser pane's size follows the window and the pane: ask the owner to resize it");
        throw new Error(NOT_HERE);
      },
      async describe(ref, lane = 0) {
        one(lane);
        const v = V();
        const element = ref ? await v.wc.executeJavaScript(elJs(ref, INFO_JS)).catch(() => null) : null;
        return { url: v.wc.getURL(), title: v.wc.getTitle(), ...(element && !element.missing ? { element } : {}) };
      },
      async evaluate(code, lane = 0) { one(lane); const r = await V().wc.executeJavaScript(String(code)); return { result: typeof r === "string" ? r : JSON.stringify(r) ?? String(r) }; },
      async stage() { throw new Error(NOT_HERE); },
    };
  }
  /** One of Coder's browser steps for a chat in `folder` (local.js onBrowser). */
  async function forAgent({ folder, op, args, lane }) {
    const h = hub(folder);
    if (op === "act") return h.act(args || {}, lane || 0);
    if (op === "cc") { const { op: o, ...rest } = args || {}; return h.cc(String(o || ""), rest, lane || 0); }
    if (op === "describe") return h.describe(String((args && args.ref) || ""), lane || 0);
    if (op === "evaluate") return h.evaluate(String((args && args.code) || ""), lane || 0);
    if (op === "running") return h.running();
    if (op === "stage") return h.stage();
    throw new Error("not a browser step");
  }
  function closeAll() { for (const v of views.values()) { try { v.wc.close(); } catch { /* gone */ } } views.clear(); }
  return { setBounds, load, nav, pick, pickCancel, clearData, hub, forAgent, closeAll, place, shown: () => shown };
}

module.exports = { makePane, parkBounds, sideSize, OUTLINE_JS, PICK_JS, NOT_HERE, LANE_NOTE };
