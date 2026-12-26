// THE DESKTOP APP AT ITS LIMITS, IN A REAL ELECTRON (2026-12-22; desk-app-1222.test and, on real Windows and Macs, desk-app-live).
// Loaded by one-view-electron.js: the app's own main.js, whole, with a made-up account and nothing on the network. Each case
// writes what it saw on `o`; the tests judge it. What would leave the app (links, message boxes) is noted, never done.
"use strict";
const { BrowserWindow } = require("electron");
const path = require("path"), fs = require("fs");

/** Electron with its tray, links and message boxes noted. Before main.js reads it. */
function standIns() {
  const E = require("electron"), seen = { out: [], boxes: [], answer: () => 0, tray: null, popped: [] };
  E.shell.openExternal = async (u) => { seen.out.push(String(u)); };
  const box = E.dialog.showMessageBox; E.dialog.showMessageBox = async (...a) => { if (seen.real) { seen.boxes.push(a[a.length - 1]); return box.apply(E.dialog, a); } const o = a[a.length - 1]; seen.boxes.push(o); seen.on = a.length > 1 ? a[0] : null; const r = seen.answer(o); return { response: r instanceof Promise ? await r : r }; };
  seen.popup = E.Menu.prototype.popup;
  // (The question before quitting: chats whose runners are fixtures/quit-runner.js, started by the app's own local.js.)
  if (/^(quit|signin-place)/.test(process.env.DESK_APP_CASE || "")) {
    const at = require.resolve("../../local.js"), real = require(at);
    require.cache[at].exports = { ...real, makeLocal: (o) => (seen.local = real.makeLocal({ ...o, script: path.join(__dirname, "quit-runner.js"), holdScript: null, envs: null, folders: { isTrusted: () => true, recent: () => [] }, fetchFn: async () => new Response(JSON.stringify({ credential: "made-up" })) })) };
  }
  const menuOf = E.Tray.prototype.setContextMenu; E.Tray.prototype.setContextMenu = function (m) { seen.tray = { menu: m }; return menuOf.call(this, m); };
  E.Menu.prototype.popup = function (o) { seen.popped.push({ items: this.items.map((i) => ({ label: i.label || i.role, enabled: i.enabled, type: i.type })), menu: this, at: o && [o.x, o.y] }); };
  return seen;
}

/** A MADE-UP SIGN-IN SERVER for the case "signin": any code but 000000 is right; `flags` change what it answers. */
async function signinServer(url, o = {}) {
  const F = signinServer.flags, u = new URL(String(url)), b = o.body ? JSON.parse(o.body) : {}, say = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
  const inn = () => { F.n++; F.token = "t" + F.n; return { session: { access_token: F.token, refresh_token: "r" + F.n, expires_at: Date.now() + 36e5, user: { id: "u1", email: "sam@example.com", name: "Sam" } }, proof: "p" + F.n }; };
  switch (u.pathname) {
    case "/api/auth/signin": return say({ ticket: "k", type: "email" });
    case "/api/auth/verify": return b.code === "000000" ? say({ error: "That code isn't right. Check it, or send a new one." }, 400) : say(inn());
    case "/api/auth/mfa/status": return say({ needed: F.mfa === true });
    case "/api/auth/mfa/verify": return b.code === "000000" ? say({ error: "That code didn't work. Enter the newest code from your authenticator app." }, 400) : say(inn());
    case "/api/auth/oauth/claim": return /^f+$/.test(b.id) ? say({ error: "Sign-in didn't finish. Try again." }, 400) : say(inn());
    case "/api/auth/refresh": return F.ended ? say({ error: "Sign in again.", ended: true }, 401) : say(inn());
    case "/api/auth/logout": return say({ revoked: !F.unconfirmed });
    case "/api/coder/account/delete": return say({ ok: true });
    case "/api/coder/profile": return say({ name: "Sam" });
    case "/api/coder/team": return say({ ok: true, teams: [{ id: PLACE.id, place: PLACE.uid }] });
    default: return say({}, 503);
  }
}
signinServer.flags = { n: 0, token: "" };
const PLACE = { id: "a1b2c3d4e5f6", uid: "a1b2c3d4-e5f6-8aaa-8aaa-aaaaaaaaaaaa" };

const CASES = {
  /** This computer's chats (chat-store-app-1224.test): the first start makes one through the page's own bridge; the second only opens it. */
  async chats(o, h) {
    const { js, until, wait, click } = h, p = await until(h.page, "the page"), seen = h.seen; seen.asked = [];
    await until(() => js(p, "!!(window.gofartherDesktop && window.gofartherDesktop.local && window.gofartherDesktop.local.chats)"), "the store");
    const ask = (x) => js(p, "window.gofartherDesktop.local.chats(" + JSON.stringify(x) + ")"), id = "local-abcd1234";
    if (process.env.CHATS_FIRST === "1") {
      const i = await js(p, "window.gofartherDesktop.local.info()");
      o.empty = await ask({ op: "list" });
      o.made = await ask({ op: "create", id, project: { id, where: "local", kept: "computer", kind: "folder", folder: process.env.CHATS_FOLDER, name: "shop", computer: i.computer, computerId: i.computerId } });
      o.saved = await ask({ op: "save", id, body: { events: [{ at: Date.now(), type: "user", text: "Count the ZEBRA files" }, { at: Date.now(), type: "done", text: "There are three." }], messages: [{ role: "user", content: "Count the ZEBRA files" }, { role: "assistant", content: "There are three." }], title: "ZEBRA files", turnAt: Date.now() } });
      o.bad = [await ask({ op: "read", id: "../../etc/passwd" }), await ask({ op: "save", id: "local-zzzz9999", body: { events: [] } }), await ask({ op: "nothing" })];
      p.reload(); await wait(1500);
    }
    await until(() => js(p, "!!document.querySelector('.gf-item[data-chat=" + id + "]')"), "the chat in the list");
    await click(p, ".gf-item[data-chat=" + id + "]"); await until(() => js(p, "/There are three/.test((document.querySelector('#cdLog') || {}).innerText || '')"), "the chat's words"); await wait(500);
    o.text = await js(p, "document.querySelector('#cdLog').innerText"); o.box = await js(p, "!!document.querySelector('#cdIn')"); o.asked = seen.asked;
    // Keep chats for: too young to go; asked with the page's own words.
    o.retention = await js(p, "window.gofartherDesktop.local.retention({ keep: 1, asked: true, known: [], deleted: [" + JSON.stringify(id) + "], pinned: [], store: true, inUse: [] })");
    o.after = (await ask({ op: "list" })).chats.map((c) => c.id);
  },
  /** The menu: every item, and the ones that act, clicked. */
  async menu(o, h) {
    const { page, js, until, wait, click, win } = h, { Menu } = require("electron");
    const p = await ready(h);
    const items = (m, at = []) => m.items.flatMap((i) => (i.submenu ? items(i.submenu, [...at, i.label]) : [{ at, i }]));
    const find = (l) => items(Menu.getApplicationMenu()).find((x) => x.i.label === l || x.i.role === l).i, pick = async (l) => { find(l).click(undefined, undefined, undefined); await wait(500); };
    o.items = items(Menu.getApplicationMenu()).filter((x) => x.i.type !== "separator").map((x) => [x.at[0], x.i.label, x.i.accelerator || ""]);
    // New chat, with something running in the page: the page is not loaded again.
    await click(p, ".gf-item[data-chat=c1]"); await until(() => js(p, "!!document.querySelector('#cdForm')"), "the chat"); await js(p, "window.__same = 1");
    await pick("New chat"); await pick("New chat"); await until(() => js(p, "!!document.querySelector('#cdNlForm')"), "the new chat"); o.same = await js(p, "window.__same === 1");
    await js(p, "window.CoderPage.setHash('settings'); window.dispatchEvent(new CustomEvent('gf:route', { detail: 'settings' }))"); await until(() => js(p, "document.body.classList.contains('cd-set-open')"), "Settings"); await pick("New chat"); await wait(500);
    o.fromSettings = await js(p, "[document.body.classList.contains('cd-set-open'), !!document.querySelector('#cdNlForm')]");
    // Reload, then zoom to both ends and back (as the keys do, in the page).
    await pick("Reload"); await until(async () => (await js(p, "window.__same")) === undefined && (await js(p, "!!document.querySelector('.gf-item[data-chat=c1]')")), "the page again"); o.reloaded = true;
    const key = async (k, n = 1) => { for (let i = 0; i < n; i++) { p.sendInputEvent({ type: "keyDown", keyCode: k, modifiers: [process.platform === "darwin" ? "meta" : "control"] }); await wait(20); } await wait(200); return p.getZoomFactor(); };
    o.zoom = [p.getZoomFactor(), await key("=", 25), await key("-", 40), await key("0")].map((x) => Math.round(x * 100) / 100);
    const w = win();
    await pick("Toggle Full Screen"); await wait(900); o.full = w.isFullScreen(); await pick("Toggle Full Screen"); await wait(900); o.unfull = !w.isFullScreen();
    // The window put away: the menu brings back only what is asked for.
    if (process.env.GOFARTHER_ONE_VIEW === "1") { await click(p, "#gfPlaces [data-place=screen]"); await until(() => !w.isVisible(), "the window hidden"); } else { await pick("Minimize Coder").catch(() => js(p, "0")); if (w.isVisible()) w.hide(); }
    await wait(400); await pick("Toggle Full Screen"); await wait(900); o.awayFull = [w.isVisible(), w.isFullScreen()]; if (w.isFullScreen()) { w.setFullScreen(false); await wait(500); }
    await pick("New chat"); await wait(700); o.awayNew = [w.isVisible(), !!(await js(p, "!!document.querySelector('#cdNlForm')")), !!(h.over() && h.over().isVisible())];
    // The tray.
    o.tray = h.seen.tray.menu.items.filter((i) => i.type !== "separator").map((i) => i.label);
    w.minimize(); await wait(500); h.seen.tray.menu.items.find((i) => i.label === "Open Coder").click(); await wait(700); o.trayOpen = [w.isVisible(), w.isMinimized()];
  },

  /** The shortcuts, pressed on a real keyboard's way in: the system's keys, to the window in front. */
  async keys(o, h) {
    const { js, until, wait, win, sh, click } = h, p = await ready(h), w = win(), W = process.platform === "win32" ? require("./win-desk.js") : null;
    const X = { "ctrl++": "ctrl+equal", "ctrl+-": "ctrl+minus", f11: "F11", "alt+f4": "alt+F4" };
    const press = async (k) => { const r = W ? await W.keys(k) : await sh("xdotool", ["key", X[k] || k]); if (r.err) o.said = r.err; await wait(900); };
    w.focus(); p.focus(); await wait(500); await click(p, ".gf-item[data-chat=c1]"); await until(() => js(p, "!!document.querySelector('#cdIn')"), "the chat"); await click(p, "#cdIn");
    await press("ctrl+n"); o.newChat = await js(p, "!!document.querySelector('#cdNlForm')");
    const z = p.getZoomFactor(); await press("ctrl++"); const up = p.getZoomFactor(); await press("ctrl+0"); const zero = p.getZoomFactor(); await press("ctrl+-"); o.zoom = [up > z, zero === z, z === 0.5 || p.getZoomFactor() < z]; await press("ctrl+0");
    await press("f11"); o.full = w.isFullScreen(); await press("f11"); o.unfull = !w.isFullScreen();
    await js(p, "window.__same = 1"); await press("ctrl+r"); o.reloaded = !!(await until(async () => (await js(p, "window.__same")) === undefined, "the reload"));
    await until(() => js(p, "!!document.querySelector('.gf-item[data-chat=c1]')"), "the page again"); w.focus(); p.focus(); await wait(1200); o.front = w.isFocused();
    h.app.once("before-quit", () => { o.quit = true; h.done(o); }); o.quit = false; await press("ctrl+q"); await wait(2500);
  },

  /** Opened again while it is open: a real second process, with the window away, and with a link. */
  async second(o, h) {
    const { wait, win, app, over } = h, one = process.env.GOFARTHER_ONE_VIEW === "1"; const p = await ready(h), w = win(), ud = app.getPath("userData");
    const again = (...more) => new Promise((ok) => { const t = Date.now(), c = require("child_process").spawn(process.execPath, [...process.argv.slice(1).filter((a) => !a.startsWith("gofarther:")), ...more], { env: { ...process.env, DESK_APP_CASE: "nothing" }, stdio: ["ignore", "pipe", "ignore"] }); let out = ""; c.stdout.on("data", (d) => { out += d; }); const k = setTimeout(() => c.kill(), 20000); c.on("exit", (code) => { clearTimeout(k); ok({ code, ms: Date.now() - t, out: out.slice(0, 200) }); }); });
    const files = () => fs.readdirSync(ud).filter((f) => /\.json$/.test(f)).map((f) => [f, fs.statSync(path.join(ud, f)).mtimeMs]).join();
    await wait(1500); const before = files();
    w.minimize(); await wait(500); o.first = await again(); await wait(500); o.up = [w.isVisible(), w.isMinimized()]; o.untouched = files() === before;
    w.hide(); await wait(300); await again(); await wait(500); o.shown = one ? w.isVisible() : over().isVisible();
    const at = []; p.on("did-start-navigation", (e) => at.push(e.url)); await again("gofarther://signin?id=" + "b".repeat(43)); await wait(500); o.link = at.filter((u) => /#gf_oauth=b{43}$/.test(u)).length; o.windows = require("electron").BaseWindow.getAllWindows().length;
    const three = await Promise.all([again(), again(), again()]); o.three = three.map((x) => x.code);
  },
  async nothing() { await new Promise((r) => setTimeout(r, 15000)); }, // (a second start that was let in)

  /** Links: what opens in the person's browser, and what opens nowhere. */
  async links(o, h) {
    const { js, wait, seen } = h, p = await ready(h);
    const open = async (u) => { const n = seen.out.length; await js(p, "window.open(" + JSON.stringify(u) + ", '_blank'); 0"); await wait(120); return seen.out.slice(n); };
    o.out = {}; for (const u of ["https://example.com/a?b=c#d", "http://localhost:3000/", "mailto:ana@example.com", "https://gofarther.dev/api/coder/artifact-page/x", "https://gofarther.dev/page/abcdefghijklmnopqrstuv", "https://ünïcode.example/päth", "javascript:alert(1)", "file:///etc/passwd", "ms-settings:privacy", "smb://host/share", "gofarther://signin?id=x", "data:text/html,hi", "about:blank", "https://user:pw@example.com/"]) o.out[u] = await open(u);
    { const n = seen.out.length; await js(p, "for (let i = 0; i < 3; i++) { const a = document.createElement('a'); a.href = 'https://example.com/' + i; if (i) a.target = '_blank'; document.body.append(a); a.click(); } 0"); await wait(500); o.clicked = seen.out.slice(n); }
    o.stayed = /^https:\/\/gofarther\.dev\/$/.test(p.getURL()); o.windows = require("electron").BaseWindow.getAllWindows().length;
    { const n = seen.out.length; const long = "https://example.com/?q=" + "a".repeat(100000); await js(p, "window.open(" + JSON.stringify(long) + "); 0"); await wait(200); o.long = seen.out.length - n; }
    // A link back into the app: only the exact sign-in one is read.
    const bad = ["gofarther://", "gofarther://evil", "gofarther://signin", "gofarther://signin?id=short", "gofarther://signin?id=" + "a".repeat(44), "gofarther://open?url=https://example.com", "GOFARTHER://signin?id=" + "a".repeat(43)];
    o.badLinks = []; for (const l of bad) { h.app.emit("second-instance", {}, ["app", l]); await wait(100); o.badLinks.push(p.getURL()); }
    await js(p, "0"); const at = []; p.on("did-start-navigation", (e) => at.push(e.url)); h.app.emit("second-instance", {}, ["app", "gofarther://signin?id=" + "a".repeat(43)]); await wait(600); o.goodLink = at;
    // A download: the system's own save box is the app's default; here the file is kept without it.
    const got = []; p.session.on("will-download", (_e, it) => { const f = path.join(h.app.getPath("userData"), "dl-" + got.length); got.push([it.getFilename(), f, it]); it.setSavePath(f); });
    await wait(900); for (const n of ["report.csv", "na/me:with*odd?.txt", "日本語 😀.md", "x".repeat(300) + ".txt"]) await js(p, "(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['hello'])); a.download = " + JSON.stringify(n) + "; document.body.append(a); a.click(); })()"), await wait(300);
    await wait(500); o.downloads = got.map(([n, f, it]) => [n.length > 60 ? n.length : n, it.getState(), fs.existsSync(f) && fs.readFileSync(f, "utf8")]);
  },

  /** The page: no internet, a failing server, a crash, crashing again and again, not answering. */
  async page(o, h) {
    const { js, until, wait, server, seen, win } = h, any = () => win() && win().webContents, url = () => any().getURL(), text = () => js(any(), "document.body.innerText");
    if (server.mode) {
      await until(() => /offline\.html/.test(url()) && win().isVisible(), "the page that says it", 15000); o.said = await text(); o.dark = await js(any(), "getComputedStyle(document.body).backgroundColor");
      await js(any(), "document.getElementById('again').click()"); await wait(1500); o.still = [/offline\.html/.test(url()), await text()];
      server.mode = ""; await js(any(), "document.getElementById('again').click()"); await until(() => js(any(), "!!document.querySelector('.gf-item[data-chat=c1]')"), "the page once it answers"); o.back = true;
    }
    const p = await ready(h);
    p.forcefullyCrashRenderer(); await wait(300); await until(async () => !p.isCrashed() && (await js(p, "!!document.querySelector('.gf-item[data-chat=c1]')")), "the page after a crash", 12000); o.crashed = "came back";
    // Not answering: a question, once; Wait leaves it, Reload loads it again.
    seen.boxes.length = 0; let say; seen.answer = () => new Promise((r) => { say = r; }); p.emit("unresponsive"); p.emit("unresponsive"); await wait(100); o.hung = seen.boxes.map((b) => [b.message, b.buttons.join()]);
    say(0); await wait(300); await js(p, "window.__same = 1"); p.executeJavaScript("for (;;) {}").catch(() => {}); p.emit("unresponsive"); await wait(200); say(1); await wait(500);
    await until(async () => !p.isCrashed() && (await js(p, "!!document.querySelector('.gf-item[data-chat=c1]') && !window.__same")), "the page after Reload", 15000); o.reloaded = true; seen.answer = () => 0;
    for (let i = 0; i < 4 && !/offline\.html/.test(url()); i++) { p.forcefullyCrashRenderer(); await wait(1500); }
    o.often = /offline\.html/.test(url()) ? await text() : url();
    if (/offline\.html/.test(url())) { await js(any(), "document.getElementById('again').click()"); await until(() => js(any(), "!!document.querySelector('.gf-item[data-chat=c1]')"), "the page from there"); o.again = true; }
  },

  /** Reload in the menu on the app's own "can't reach" page (hunt-19-reload.test.mjs): Go Farther is tried again. */
  async reload(o, h) {
    const { js, until, wait, server, win } = h, any = () => win() && win().webContents, url = () => any().getURL(), { Menu } = require("electron");
    const pick = () => { for (const m of Menu.getApplicationMenu().items) for (const i of (m.submenu ? m.submenu.items : [])) if (i.label === "Reload") i.click(); };
    await until(() => /offline\.html/.test(url()) && win().isVisible(), "the page that says it", 15000);
    pick(); await wait(1500); o.still = /offline\.html/.test(url());
    server.mode = ""; pick(); o.back = !!(await until(() => js(any(), "!!document.querySelector('.gf-item[data-chat=c1]')"), "Coder", 12000).catch(() => null));
  },

  /** The voice view crashes: nothing is left over the screen, and what it was doing stops. */
  async voicecrash(o, h) {
    const { js, until, wait, click, win, over } = h, one = process.env.GOFARTHER_ONE_VIEW === "1", p = await ready(h);
    const on = () => until(() => over() && over().isVisible() && js(over().webContents, "document.body.classList.contains('on')"), "the voice view").catch(async (e) => { const v = over(); throw new Error(e.message + " " + JSON.stringify([o, !!v, v && v.isVisible(), v && v.webContents.isCrashed(), v && v.webContents.isLoading(), BrowserWindow.getAllWindows().map((x) => [x.webContents.getURL().slice(-12), x.isVisible()]), v && await js(v.webContents, "document.body.className").catch(String), await js(p, "document.documentElement.dataset.place + ' ' + document.activeElement.outerHTML.slice(0, 80)")])); });
    if (one) {
      await click(p, ".gf-item[data-chat=c1]"); await until(() => js(p, "!!document.querySelector('#cdVoiceMode')"), "the button"); await wait(2500);
      await click(p, "#cdVoiceMode"); await until(() => js(p, "!!document.querySelector('.is-cvoice')"), "Coder's voice");
      await until(() => js(over().webContents, "window.__lines.now().mics === 1"), "the microphone"); over().webContents.forcefullyCrashRenderer(); await wait(1500); o.coderVoice = await js(p, "!!document.querySelector('.is-cvoice')");
      await click(p, "#gfPlaces [data-place=screen]");
    }
    await on(); const v = over(); v.webContents.forcefullyCrashRenderer(); await wait(3000);
    o.crashed = v.isDestroyed() ? "gone" : v.webContents.isCrashed(); o.after = { window: win().isVisible(), voice: !!(over() && over().isVisible()) };
    if (one) await click(p, "#gfPlaces [data-place=screen]");
    await on(); o.again = true;
  },

  /** The computer sleeps, or is locked, in the new layout: Screen control and a voice are off when it wakes. */
  async sleep(o, h) {
    const { js, until, wait, click, win, over } = h, { powerMonitor } = require("electron"), p = await ready(h), mics = () => js(over().webContents, "window.__lines.now().mics");
    for (const [ev, back] of [["suspend", "resume"], ["lock-screen", "unlock-screen"]]) {
      await click(p, "#gfPlaces [data-place=screen]");
      // (On GitHub's Windows machines the made-up click in the window's first half second can be lost, 2026-12-23: pressed once more, and said.)
      if (!(await until(async () => over() && over().isVisible(), "the voice view", 6000).catch(() => null))) { console.log("the first press of Screen control was lost, before " + ev); await click(p, "#gfPlaces [data-place=screen]"); }
      await until(async () => over() && over().isVisible() && (await mics()) === 1, "Screen control's microphone").catch(async (e) => { throw new Error(e.message + " before " + ev + " " + JSON.stringify([o, !!over(), over() && over().isVisible(), over() ? await mics().catch(String) : "", await js(p, "document.documentElement.dataset.place"), over() && await js(over().webContents, "document.body.className + ' | ' + document.body.innerText.slice(0, 300)").catch(String)])); });
      powerMonitor.emit(ev); await wait(600); const s = o[ev] = { mics: await mics(), voice: over().isVisible(), window: win().isVisible(), place: await js(p, "document.documentElement.dataset.place") };
      powerMonitor.emit(back); await wait(400); s.woke = [await mics(), over().isVisible()]; if (s.voice) { await click(over().webContents, "#places [data-place=coder]"); await wait(600); }
    }
    await click(p, ".gf-item[data-chat=c1]"); await until(() => js(p, "!!document.querySelector('#cdVoiceMode')"), "the button"); await wait(2500); await click(p, "#cdVoiceMode"); await until(async () => (await mics()) === 1, "Coder's voice");
    powerMonitor.emit("suspend"); await wait(600); o.coderVoice = [await mics(), await js(p, "!!document.querySelector('.is-cvoice')")];
  },

  /** Another account signs in, in the new layout: Coder opens, and Screen control doesn't (its name read at once, or slowly). */
  async account(o, h) {
    const { until, wait, win, over, acct, js } = h; await ready(h); o.after = [];
    for (const [next, slow] of [["u2", 0], ["u3", 700]]) {
      acct.in = false; acct.changed("out"); await wait(700); o.out = [!!(win() && win().isVisible()), !!(over() && over().isVisible())];
      Object.assign(acct, { next, slow }); js(h.page(), "window.gofartherDesktop.one.signin('verify', { code: '123456' }); 0").catch(() => {}); await wait(3500);
      o.after.push({ window: !!(win() && win().isVisible()), voice: !!(over() && over().isVisible()), mics: over() ? await js(over().webContents, "window.__lines ? window.__lines.now().mics : 0") : 0 });
    }
  },

  /** SIGNING IN AND OUT IN THE NEW LAYOUT (2026-12-23): the white card in the window, never the voice view; every way in and out. */
  async signin(o, h) {
    const { until, wait, win, over, js, click, seen, app, shot } = h, F = signinServer.flags;
    const p = await until(h.page, "the page"); await until(() => win() && win().isVisible(), "the window");
    if (process.env.ONE_VIEW_THEME) await until(() => js(p, "window.gfTheme.set('" + process.env.ONE_VIEW_THEME + "'), true"), "the theme");
    const see = () => js(p, "(() => { const v = (s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }; return { card: v('#gfForm'), title: v('#gfForm') ? document.getElementById('gfTitle').textContent : '', msg: v('#gfMsg') ? document.getElementById('gfMsg').textContent : '', coder: v('#cdNlForm, #cdForm'), icons: v('#gfPlaces'), place: document.documentElement.dataset.place, path: location.pathname }; })()");
    const now = async () => ({ ...(await see()), window: win().isVisible(), voice: !!(over() && over().isVisible()) });
    const card = (title) => until(async () => { const s = await see(); return s.card && s.title === title; }, "the card: " + title), coder = () => until(async () => { const s = await see(); return !s.card && s.coder; }, "Coder");
    const type = async (s, t) => { await click(p, s); await js(p, "document.querySelector(" + JSON.stringify(s) + ").value = ''"); await p.insertText(t); }, go = () => click(p, "#gfGo");
    const said = (re) => until(async () => re.test((await see()).msg), "the words " + re);
    const email = async (code = "123456") => { await type("#gfMail", "sam@example.com"); await go(); await card("Check your email"); await type("#gfCode", code); };
    // It opens on the card.
    await card("Sign in to meet your Mates"); await wait(300); o.first = await now(); o.providers = await js(p, "[...document.querySelectorAll('#gfProviders .gf-prov')].map((b) => b.innerText.trim())"); await shot("signin", p);
    // The Dock, the tray, the menu's New chat and a place asked for: still the card.
    app.emit("activate"); seen.tray.menu.items.find((i) => i.label === "Open Coder").click(); await js(p, "window.gofartherDesktop.one.go('screen')"); await wait(500); o.pushed = await now();
    // A wrong address, a wrong code, the right one: Coder.
    await type("#gfMail", "a@b..com"); await go(); await said(/valid email/);
    await type("#gfMail", "sam@example.com"); await go(); await card("Check your email"); await shot("signin-code", p); await type("#gfCode", "000000"); await said(/isn't right/); await type("#gfCode", "123456"); await coder(); await wait(1500); o.in = await now(); await shot("coder-first", p);
    o.skip = await js(p, "(() => { const b = document.querySelector('.gf-skip').getBoundingClientRect(); return [document.activeElement.className, Math.round(b.width)]; })()");
    // The message box: the voice button in Send's place while it is empty, beside Send once there are words.
    if (!(await js(p, "!!document.querySelector('#cdNlForm')"))) { await click(p, "#cdSideNew"); await until(() => js(p, "!!document.querySelector('#cdNlForm')"), "the new chat"); }
    const row = () => js(p, "[...document.querySelectorAll('#cdNlForm > .cd-mic, #cdNlForm > .cd-vmode, #cdNlForm > .cd-send')].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(), f = b.closest('form').getBoundingClientRect(); return [b.id || 'send', Math.round(f.right - r.right), Math.round(f.bottom - r.bottom)]; })");
    o.boxEmpty = await row(); await click(p, "#cdNlIn"); await p.insertText("hello"); await wait(200); o.boxWords = await row(); await js(p, "(() => { const b = document.querySelector('#cdNlIn'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); return 0; })()");
    // Out from Settings: the card again, at the page's start. (The server didn't confirm it: said once.)
    F.unconfirmed = true; await click(p, "#gfGear"); await until(() => js(p, "!!document.querySelector('#cdSetOut')"), "Settings"); o.settingsAt = (await see()).path; await js(p, "document.querySelector('#cdSetOut').click()"); await card("Sign in to meet your Mates"); await said(/other devices could not/); F.unconfirmed = false; o.out = await now();
    // Two-factor: its code on the same card; and "Cancel and sign out".
    F.mfa = true; await email(); await card("Two-factor authentication"); o.mfa = await now(); await shot("signin-mfa", p); await js(p, "document.querySelector('#gfMfaOut').click()"); await card("Sign in to meet your Mates");
    await email(); await card("Two-factor authentication"); await click(p, ".gf-cb"); for (const c of "000000") p.sendInputEvent({ type: "char", keyCode: c }); await said(/didn't work/);
    for (const c of "654321") p.sendInputEvent({ type: "char", keyCode: c }); await coder(); o.mfaIn = await now();
    // Out from Screen control's own Profile (the voice view): it closes, the window shows the card.
    F.mfa = false; await click(p, "#gfPlaces [data-place=screen]"); await until(() => over() && over().isVisible(), "Screen control"); await wait(800); js(over().webContents, "window.voiceApp.account.signOut(); 0").catch(() => {}); await card("Sign in to meet your Mates"); await until(() => win().isVisible(), "the window"); await wait(300); o.outScreen = await now();
    // Google: the computer's browser, then back through the app's link; one that didn't finish says so; one with two-factor asks.
    const google = async (id) => { const n = seen.out.length; await click(p, ".gf-prov[data-provider=google]"); await until(() => seen.out.length > n, "the browser"); await said(/Finish signing in in your browser/); win().hide(); app.emit("second-instance", {}, ["app", "gofarther://signin?id=" + id.repeat(43)]); };
    await google("f"); await said(/didn't finish/); o.badBack = await now(); o.browser = seen.out.at(-1).replace(/h=[^&]+/, "h=");
    F.mfa = true; await google("a"); await card("Two-factor authentication"); o.googleMfa = await now(); await js(p, "document.querySelector('#gfMfaOut').click()"); await card("Sign in to meet your Mates"); F.mfa = false;
    await google("a"); await coder(); o.google = await now();
    // The session ends elsewhere; the account is deleted.
    F.ended = true; js(p, "window.gofartherDesktop.account.refresh('" + F.token + "'); 0"); await card("Sign in to meet your Mates"); F.ended = false; o.ended = await now();
    await email(); await coder(); js(p, "window.gofartherDesktop.one.deleteAccount('DELETE'); 0").catch(() => {}); await card("Sign in to meet your Mates"); await said(/was deleted/); o.deleted = await now();
  },

  /** The same app with a page from before that card: the voice view's card comes, signs in, and Coder opens; again after signing out. */
  async "signin-old"(o, h) {
    const { until, wait, win, over, js } = h, p = await until(h.page, "the page"); o.rounds = [];
    for (let i = 0; i < 2; i++) {
      const v = await until(() => over() && over().isVisible() && over(), "the card, round " + i); await until(() => js(v.webContents, "!!document.getElementById('siMail')"), "its email box");
      js(v.webContents, "voiceApp.account.sendCode('sam@example.com').then(() => voiceApp.account.verify('123456')); 0").catch(() => {});
      await until(() => js(p, "!!document.querySelector('#cdNlForm, #cdForm, .gls-start')").catch(() => false), "Coder, round " + i); await wait(3500);
      o.rounds.push([win().isVisible(), !!(over() && over().isVisible())]); js(p, "window.Auth.signOut(); 0").catch(() => {});
    }
  },

  /** What the window's place and size are when it opens (the files are written before the start). */
  async state(o, h) {
    const { until, wait, win, over } = h; await until(win, "the window"); await until(() => /gofarther/.test(win().webContents.getURL()), "the page"); await wait(2500);
    const w = win(), st = () => ({ shown: w.isVisible(), max: w.isMaximized(), b: w.getBounds() });
    o.start = st(); o.voice = !!(over() && over().isVisible()); o.area = require("electron").screen.getPrimaryDisplay().workArea;
    h.seen.tray.menu.items.find((i) => i.label === "Open Coder").click(); await wait(1200); o.opened = st();
  },

  /** Right-click menus. */
  async context(o, h) {
    const { js, wait, click, until, seen, win } = h, p = await ready(h), { clipboard } = require("electron");
    await click(p, ".gf-item[data-chat=c1]"); await until(() => js(p, "!!document.querySelector('#cdIn')"), "the box");
    const right = async (s) => { const n = seen.popped.length, r = await h.rect(p, s), z = p.getZoomFactor(), at = { x: Math.round((r[0] + Math.min(20, r[2] / 2)) * z), y: Math.round((r[1] + r[3] / 2) * z) }; p.sendInputEvent({ type: "mouseDown", button: "right", clickCount: 1, ...at }); p.sendInputEvent({ type: "mouseUp", button: "right", clickCount: 1, ...at }); await wait(400); return seen.popped.slice(n).map((x) => x.items.filter((i) => i.type !== "separator").map((i) => (i.enabled ? "" : "-") + i.label)); };
    o.emptyBox = await right("#cdIn"); await js(p, "document.querySelector('#cdIn').focus(); document.querySelector('#cdIn').value = 'hello there'; document.querySelector('#cdIn').select(); 0");
    o.box = await right("#cdIn");
    await js(p, "(() => { const d = document.createElement('p'); d.id = 'zz'; d.style.cssText = 'position:fixed;left:400px;top:120px;z-index:9999;background:#fff'; d.innerHTML = '<span id=zt>plain words</span> <a id=za href=\"https://example.com/x\">a link</a>'; document.body.append(d); })(); 0");
    o.link = await right("#za"); { const m = seen.popped[seen.popped.length - 1]; const i = m && m.menu.items.find((x) => /copy link/i.test(x.label)); if (i) { i.click(); await wait(100); o.copied = await clipboard.readText(); } }
    await js(p, "getSelection().removeAllRanges(); 0"); o.nothing = await right(".gf-colbrand, .gf-places"); await js(p, "getSelection().selectAllChildren(document.getElementById('zt')); 0"); o.words = await right("#zt");
    await js(p, "document.getElementById('zz').addEventListener('contextmenu', (e) => e.preventDefault()); 0"); o.own = await right("#zt"); // (the page's own menu: ours stays away)
    // (DESK_APP_SHOTS=<folder>, on Linux: the menu itself, open on a misspelled word, and the page the app shows instead of Coder.)
    if (process.env.DESK_APP_SHOTS) {
      const pic = async (n) => { const r = await h.sh("scrot", ["-o", path.join(process.env.DESK_APP_SHOTS, "desk-" + n + ".png")]); if (r.err) o.picSaid = r.err; }, w = win(); w.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
      await js(p, "document.getElementById('zz').remove(); document.querySelector('#cdIn').value = 'Make the buton green'; 0"); await wait(700);
      const r = await h.rect(p, "#cdIn"), { contextItems } = require("../../context-menu.js"), f = { canCut: true, canCopy: true, canPaste: true, canSelectAll: true };
      seen.popup.call(require("electron").Menu.buildFromTemplate(contextItems({ isEditable: true, editFlags: f, misspelledWord: "buton", dictionarySuggestions: ["button", "butane", "baton"] })), { window: w, x: r[0] + 60, y: r[1] - 170 }); await wait(1200); await pic("menu"); await h.sh("xdotool", ["key", "Escape"]);
      for (const why of ["server", "crash"]) { await p.loadFile(path.join(__dirname, "..", "..", "offline.html"), { query: { why } }); await wait(700); await pic(why); }
    }
  },

  /** PERSONAL AND A TEAM (2026-12-25): jobs on this computer are asked about before a switch ends them; the page that is left is refused. */
  async "signin-place"(o, h) {
    const { until, js, wait, over, seen, shot, win } = h, one = process.env.GOFARTHER_ONE_VIEW === "1", F = signinServer.flags, T = JSON.stringify({ id: PLACE.id, name: "Sunny Shop" }); let p = null;
    if (one) js(await until(h.page, "the page"), "gofartherDesktop.one.signin('sendCode', { email: 'sam@example.com' }).then(() => gofartherDesktop.one.signin('verify', { code: '123456' })); 0").catch(() => {});
    else { const v = await until(() => over() && over().isVisible() && over(), "the card"); await until(() => js(v.webContents, "!!document.getElementById('siMail')"), "its box"); js(v.webContents, "voiceApp.account.sendCode('sam@example.com').then(() => voiceApp.account.verify('123456')); 0").catch(() => {}); }
    const up = () => until(async () => { p = h.page(); return js(p, "!!(window.gfTeam && window.Auth && window.Auth.isSignedIn() && document.querySelector('#cdNlForm, #cdForm, .gls-start') && (window.__up = 1))"); }, "Coder"), at = () => js(p, "gofartherDesktop.account.get().then((s) => s.user.id)"), runs = () => seen.local.running().sort();
    await up(); if (process.env.ONE_VIEW_THEME) await js(p, "window.gfTheme.set('" + process.env.ONE_VIEW_THEME + "'), true"); await wait(1500); const Q = await quitChats(h), ask = () => js(p, "window.__said = null; window.gfTeam.go(" + T + ").then((x) => { window.__said = x; }); 0"), win1 = () => js(p, "(document.querySelector('.tm-win') || { innerText: '' }).innerText.replace(/\\s+/g, ' ')"), press = (w) => js(p, "[...document.querySelectorAll('.tm-win button')].find((b) => b.textContent === '" + w + "').click(); 0");
    const left = () => until(() => js(h.page(), "!window.__old").then((x) => x === true), "the page again");
    // Two at work, one of them only waiting for an answer, and one idle: asked; Stay changes nothing.
    await Q.chat("local-aa", { working: true }); await Q.chat("local-bb", { running: true }); await Q.chat("local-cc", {}); await ask(); await until(win1, "the question"); o.asked = await win1(); win().show(); await shot("switch-jobs" + (one ? "" : "-today"), p);
    await press("Stay"); await until(() => js(p, "window.__said !== null"), "the answer"); o.stay = [await js(p, "window.__said"), await at(), runs()];
    // Switch: the runners end, the app is in the team, the page is loaded again.
    await js(p, "window.__old = 1"); await ask(); await until(win1, "the question again"); await press("Switch").catch(() => {}); await left(); await up(); o.went = [await at(), runs()];
    // Back with only an idle chat: at once, no question; the idle one ends too. The page that is left gets nothing more.
    await seen.local.signin({ token: "t", proof: "p" }); await Q.chat("local-dd", {}); o.idle = await js(p, "gofartherDesktop.account.setPlace('')");
    o.leftPage = await js(p, "Promise.all([gofartherDesktop.account.get(), gofartherDesktop.local.chats({ op: 'list' })].map((x) => x.then(() => 'let in', () => 'refused')))"); p.reload(); await wait(1500); await up(); o.back = [await at(), runs()];
  },
  /** Quitting while a chat works: every way asks, once, and Keep working changes nothing; then Quit. */
  async quit(o, h) {
    const { seen, wait, until, win, app, over, js } = h, one = process.env.GOFARTHER_ONE_VIEW === "1", Q = await quitChats(h); await ready(h);
    const { Menu } = require("electron"), items = (m) => m.items.flatMap((i) => (i.submenu ? items(i.submenu) : [i])), pick = (m, l) => items(m).find((i) => i.label === l).click();
    let answer = 0; seen.answer = async () => { await wait(300); return answer; };
    await Q.chat("local-aa", { working: true });
    const ways = { menu: () => (process.platform === "darwin" ? app.quit() : pick(Menu.getApplicationMenu(), "Quit")), tray: () => pick(seen.tray.menu, "Quit Go Farther"), system: () => app.quit(), twice: () => { app.quit(); app.quit(); setTimeout(() => app.quit(), 150); },
      ...(one && process.platform === "darwin" ? {} : { close: () => win().close() }), ...(one ? {} : { menuClose: () => pick(Menu.getApplicationMenu(), "Close Coder"), voice: () => js(over().webContents, "window.voiceApp.quit()") }) };
    o.ways = {};
    for (const [k, go] of Object.entries(ways)) { seen.boxes.length = 0; await go(); await until(() => seen.boxes.length, "the question, " + k, 5000); await wait(900); o.ways[k] = [seen.boxes.length, seen.boxes[0].message, seen.boxes[0].buttons.join(), seen.boxes[0].defaultId, seen.boxes[0].cancelId, !!win() && win().isVisible(), seen.local.running().length, seen.on === win()]; }
    await Q.chat("local-bb", { working: true }); await Q.chat("local-cc", { working: false }); seen.boxes.length = 0; app.quit(); await until(() => seen.boxes.length, "the question for two"); o.two = seen.boxes[0].message; await wait(500);
    win().hide(); await wait(300); seen.boxes.length = 0; app.quit(); await until(() => seen.boxes.length, "the question, hidden"); await wait(500); o.hidden = [seen.boxes.length, seen.on ? (seen.on === over() ? "voice view" : "window") : "alone", win().isVisible()];
    win().show(); win().minimize(); await wait(600); seen.boxes.length = 0; app.quit(); await until(() => seen.boxes.length, "the question, minimized"); await wait(500); o.min = [seen.boxes.length, seen.on === win()];
    seen.boxes.length = 0; answer = 1; o.quit = false; app.once("will-quit", () => { o.quit = true; o.boxes = seen.boxes.length; h.done(o); }); app.quit(); await wait(8000);
  },
  /** Nothing working (an idle chat, one that stopped answering while idle): no question. QUIT_HOW: the way. */
  async quitidle(o, h) {
    const { seen, wait, app, win } = h, Q = await quitChats(h); await ready(h); if (process.env.QUIT_HOW !== "none") { await Q.chat("local-aa", {}); await Q.chat("local-bb", { hang: true }); }
    const t = Date.now(); o.quit = false; app.once("will-quit", () => { o.quit = true; o.boxes = seen.boxes.length; o.ms = Date.now() - t; h.done(o); }); if (process.env.QUIT_HOW === "close") win().close(); else app.quit(); await wait(10000); o.boxes = seen.boxes.length;
  },
  /** The question open, and then: "ends" the work ends; "shutdown" and "end" the system ends the app; "hang" the chat and the page
   *  answer nobody (it is asked all the same, and Quit quits); "none" shut down with no question open yet. */
  async quitopen(o, h) {
    const { seen, wait, until, app } = h, how = process.env.QUIT_HOW, Q = await quitChats(h), p = await ready(h);
    await Q.chat("local-aa", { working: true }); await seen.local.call({ chat: "local-aa", method: "GET", path: "/bgstate?project=local-aa" });
    let say = null; seen.answer = (b) => new Promise((ok) => { say = ok; if (b.signal) b.signal.addEventListener("abort", () => { o.taken = true; ok(0); }); });
    if (how === "hang") { Q.set("local-aa", { hang: true }); p.executeJavaScript("for (;;) {}").catch(() => {}); await wait(300); }
    let t = Date.now(); const start = () => { t = Date.now(); o.quit = false; app.once("will-quit", () => { o.quit = true; o.ms = Date.now() - t; o.boxes = seen.boxes.length; h.done(o); }); };
    const system = () => (how === "end" ? process.kill(process.pid, "SIGTERM") : (require("electron").powerMonitor.emit("shutdown", { preventDefault() {} }), app.quit()));
    if (how === "none") { start(); system(); await wait(8000); return; }
    app.quit(); await until(() => seen.boxes.length, "the question", 6000); o.asked = Date.now() - t; await wait(1500); o.still = !o.taken;
    start(); if (how === "ends") Q.set("local-aa", {}); else if (how === "hang") say(1); else system(); await wait(9000);
  },
  /** The system's own question, with real keys and a picture (QUIT_SHOT): Escape and Enter keep working, the work's end takes it away. */
  async quitreal(o, h) {
    const { seen, wait, until, app, win, sh } = h, W = process.platform === "win32" ? require("./win-desk.js") : null, Q = await quitChats(h), p = await ready(h), shot = process.env.QUIT_SHOT;
    const pic = async (n) => { if (!shot) return; const f = path.join(shot, n + (process.env.GOFARTHER_ONE_VIEW === "1" ? "" : "-today") + ".png"); if (W) await W.picture(f); else if (process.platform === "linux") await sh("import", ["-window", "root", f]); };
    const press = async (k) => { if (W) await W.keys(k); else await sh("xdotool", ["key", { esc: "Escape", enter: "Return", "ctrl+q": "ctrl+q", "alt+f4": "alt+F4" }[k]]); };
    seen.real = true; const box = async (n) => { seen.boxes.length = 0; await until(() => seen.boxes.length, "the question " + n, 9000); await wait(1500); };
    await js2(p, process.env.QUIT_DARK ? "window.gfTheme && window.gfTheme.set('dark'); 0" : "0"); await Q.chat("local-aa", { working: true }); await Q.chat("local-bb", { working: true }); await wait(500);
    win().focus(); p.focus(); await wait(500); let b = box("by the keys"); await press("ctrl+q"); await b; await pic("quit-question-two"); await press("esc"); await wait(1200); o.esc = [win().isVisible(), seen.local.running().length];
    Q.set("local-bb", {}); win().focus(); p.focus(); await wait(500); b = box("by the keys again"); await press("alt+f4"); await b; await pic("quit-question"); await press("enter"); await wait(1200); o.enter = [win().isVisible(), seen.local.running().length];
    win().hide(); await wait(500); b = box("with the window away"); app.quit(); await b; await pic("quit-question-away"); o.away = win().isVisible();
    if (W) { // (Windows asks every window whether the computer may shut down: each says yes, with the question open.)
      const r = await W.ps(`Add-Type @'
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public class E { public delegate bool F(IntPtr h, IntPtr l); [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l); [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
 public static string All(uint pid) { int yes = 0, no = 0; EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid) { IntPtr r; var k = SendMessageTimeoutW(h, 0x11, IntPtr.Zero, IntPtr.Zero, 2, 5000, out r); if (k != IntPtr.Zero && r != IntPtr.Zero) yes++; else no++; } return true; }, IntPtr.Zero); return yes + " " + no; } }
'@
[E]::All(${process.pid})`); o.end = r.out || r.err; }
    o.quit = false; app.once("will-quit", () => { o.quit = true; h.done(o); }); Q.set("local-aa", {}); await wait(9000);
  },
};
const js2 = (wc, s) => wc.executeJavaScript(s).catch(() => null);
/** Chats at work, or not, started as the page starts them. */
async function quitChats({ seen, app, until }) {
  const root = path.join(app.getPath("userData"), "quit-chats"), set = (id, s) => fs.writeFileSync(path.join(root, id, "state.json"), JSON.stringify(s));
  await until(() => seen.local, "the app's chats"); await seen.local.signin({ token: "t", proof: "p" });
  return { set, async chat(id, s) { fs.mkdirSync(path.join(root, id), { recursive: true }); set(id, s); await seen.local.start({ chat: id, folder: path.join(root, id), token: "t", proof: "p" }); } };
}
/** The page and the window, up. */
async function ready({ page, js, until, win, server }) {
  if (!server.mode) await until(page, "the page");
  const p = await until(page, "the page"); await until(() => js(p, "!!document.querySelector('.gf-item[data-chat=c1]')"), "the chats"); await until(() => win() && win().isVisible(), "the window"); await new Promise((r) => setTimeout(r, 400)); return p;
}
module.exports = { standIns, run: (name, o, h) => CASES[name](o, h), signinServer };
