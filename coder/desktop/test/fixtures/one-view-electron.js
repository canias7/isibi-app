// ONE APP, THREE PLACES, IN A REAL ELECTRON (2026-12-22; one-view-1222.test). Run by the test as Electron's main script: the
// app's own main.js, whole, with a made-up signed-in account, the page served from coder/public and nothing on the network
// (every request that is not the page is refused). Prints one JSON line of what it saw.
"use strict";
const path = require("path"), fs = require("fs");
const { app, protocol, session, BrowserWindow, BaseWindow, webContents, screen } = require("electron");
const D = path.join(__dirname, "..", ".."), PUB = path.join(D, "..", "public");
const SHOTS = process.env.ONE_VIEW_SHOTS || "";
let said = false;
const done = (x) => { if (said) return; said = true; process.stdout.write("ONE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.on("uncaughtException", (e) => done({ error: "uncaught: " + (e && e.stack || e) }));
process.on("unhandledRejection", () => { /* a refused request */ });

// No network from this process either.
global.fetch = async () => new Response("{}", { status: 503, headers: { "content-type": "application/json" } });
const USER = { id: "u1", email: "sam@example.com", name: "Sam" };
const account = new Proxy({
  signedIn: () => true, view: () => ({ signedIn: true, email: USER.email, name: USER.name }), oauthWaiting: () => false,
  pageSession: () => ({ access_token: "t", expires_at: 4e9, user: USER, proof: "p" }), accessToken: async () => "t", loadName: async () => null,
}, { get: (o, k) => (k in o ? o[k] : k === "then" ? undefined : async () => ({ ok: false })) });
const real = require(path.join(D, "account.js"));
require.cache[require.resolve(path.join(D, "account.js"))].exports = { ...real, makeAccount: () => account };

const AUTH = "window.Auth = { inApp: true, ready: Promise.resolve(), isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'sam@example.com', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {} };";
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const chats = [{ id: "c1", title: "Fix login page", repo: "sam/my-shop", at: Date.now(), status: "idle" }, { id: "c2", title: "Update the packages", repo: "sam/my-shop", at: Date.now() - 6e4, status: "idle" }];
const answer = (req) => {
  const u = new URL(req.url), json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (u.hostname !== "gofarther.dev") return json({}, 503);
  if (u.pathname === "/auth.js") return new Response(AUTH, { headers: { "content-type": "text/javascript" } });
  if (u.pathname.startsWith("/api/")) {
    if (u.pathname === "/api/coder/projects") return json({ projects: chats });
    if (u.pathname === "/api/coder/projects/c1") return json({ project: { ...chats[0], branch: "coder/fix", mode: "default" }, events: [{ type: "user", text: "Fix the login page" }, { type: "text", text: "Fixed." }, { type: "done", text: "Done." }], messages: [], queue: [], running: false });
    return json({ "/api/coder/github": { connected: true, login: "sam" }, "/api/coder/github/repos": { repos: [{ repo: "sam/my-shop" }] }, "/api/coder/settings": { prefs: {} } }[u.pathname] || {});
  }
  const f = path.join(PUB, path.extname(u.pathname) ? u.pathname : "index.html");
  if (!f.startsWith(PUB) || !fs.existsSync(f)) return new Response("", { status: 404 });
  return new Response(fs.readFileSync(f), { headers: { "content-type": T[path.extname(f)] || "application/octet-stream" } });
};
app.whenReady().then(() => session.defaultSession.protocol.handle("https", answer));
require(path.join(D, "main.js"));

const page = () => webContents.getAllWebContents().find((w) => w.getURL().startsWith("https://gofarther.dev"));
const over = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().endsWith("voice.html"));
const js = (wc, s) => wc.executeJavaScript(s);
const until = async (f, what, ms = 25000) => { const t = Date.now(); for (;;) { let v = null; try { v = await f(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t > ms) throw new Error("waited for " + what); await wait(100); } };
const click = async (wc, s) => { const r = await js(wc, "(() => { const b = document.querySelector(" + JSON.stringify(s) + ").getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()"); const z = wc.getZoomFactor(), at = { x: Math.round(r.x * z), y: Math.round(r.y * z) }; wc.sendInputEvent({ type: "mouseMove", ...at }); wc.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, ...at }); wc.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, ...at }); await wait(300); };
const shot = async (n, wc) => { if (SHOTS) { await wait(500); fs.writeFileSync(path.join(SHOTS, n + ".png"), (await wc.capturePage()).toPNG()); } };
const TITLE = "Go Farther", win = () => BaseWindow.getAllWindows().find((x) => x.getTitle() === TITLE && !x.isDestroyed() && !(x instanceof BrowserWindow));
const rect = (wc, s) => js(wc, "(() => { const b = document.querySelector(" + JSON.stringify(s) + ").getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); })()");

(async () => {
  try {
    await app.whenReady();
    const o = {};
    if (process.env.GOFARTHER_ONE_VIEW !== "1") {
      const v = await until(over, "the voice view"); await until(() => js(v.webContents, "!!window.VoiceOverlay"), "its page"); await wait(1500);
      const c = BaseWindow.getAllWindows().find((x) => x.getTitle() === "Coder");
      o.width = c && c.getBounds().width; o.area = screen.getPrimaryDisplay().workArea.width; o.voice = v.isVisible();
      o.places = await js(v.webContents, "document.getElementById('places').hidden"); o.rail = await js(v.webContents, "[...document.querySelectorAll('#left [data-menu], #right [data-menu]')].map((b) => b.dataset.menu)");
      o.pageOne = await js(await until(page, "Coder's page"), "!!(window.gofartherDesktop && window.gofartherDesktop.one)");
      return done(o);
    }
    const p = await until(page, "the page");
    await until(() => js(p, "!!document.querySelector('.gf-item[data-chat=c1]')"), "the chats");
    const theme = process.env.ONE_VIEW_THEME; if (theme) await js(p, "window.gfTheme.set('" + theme + "'); 0");
    await until(() => win() && win().isVisible(), "the window");
    const w = win(), of = () => ({ window: w.isVisible(), voice: !!(over() && over().isVisible()) });
    o.start = { ...of(), full: w.isFullScreen(), resizable: w.isResizable(), minimizable: w.isMinimizable(), closable: w.isClosable(), bounds: w.getBounds(), area: screen.getPrimaryDisplay().workArea, zoom: p.getZoomFactor() };
    // The mouse and the keys, in the page.
    await click(p, ".gf-item[data-chat=c1]"); await until(() => js(p, "!!document.querySelector('#cdForm')"), "the chat");
    await click(p, "#cdIn"); for (const k of "hello") p.sendInputEvent({ type: "char", keyCode: k }); await wait(300);
    o.typed = await js(p, "document.querySelector('#cdIn').value");
    await shot("coder", p);
    // Where the squares are, on the screen.
    const c = w.getContentBounds(), z = p.getZoomFactor(), at = async (wc, sel, from, k) => { const r = await rect(wc, sel); return [from.x + r[0] * k, from.y + r[1] * k].map(Math.round); };
    o.at = { page: await at(p, "#gfPlaces [data-place=screen]", c, z) };
    // Screen control.
    await click(p, "#gfPlaces [data-place=screen]"); const v = await until(over, "the voice view");
    await until(() => js(v.webContents, "!!document.querySelector('#places [data-place=screen][aria-current]') && document.body.classList.contains('on')"), "Screen control");
    await until(() => of().voice && !of().window, "the places changing"); await wait(800);
    o.screen = of();
    o.at.voice = await at(v.webContents, "#places [data-place=screen]", v.getBounds(), 1);
    o.pills = await js(v.webContents, "[...document.querySelectorAll('#left [data-menu], #right [data-menu]')].map((b) => b.dataset.menu + ': ' + b.textContent.trim())");
    o.logo = await js(v.webContents, "[...document.querySelectorAll('#coder, [data-coder]')].filter((e) => e.getClientRects().length).length");
    o.tools = await js(v.webContents, "window.voiceApp.state().then((s) => [s.place, s.tools.map((t) => t.name || t.type)])");
    await shot("screen", v.webContents);
    await click(v.webContents, "#rail [data-rail=screen]"); await wait(400);
    o.tabs = await js(v.webContents, "[...document.querySelectorAll('#rail [data-panel=screen] [data-sub]')].map((b) => b.textContent.trim().split('\\n')[0])");
    await shot("screen-open", v.webContents);
    // Back with the ✕ (the voice hangs up), then the Assistant.
    await click(v.webContents, "[data-quit]"); await until(() => of().window && !of().voice, "back to Coder"); await wait(600);
    o.back = { ...of(), typed: await js(p, "document.querySelector('#cdIn').value"), open: await js(v.webContents, "document.body.classList.contains('on')") };
    await click(p, "#gfPlaces [data-place=assistant]"); o.soon = await js(p, "document.getElementById('gfSoon').innerText"); o.assistant = of(); await shot("assistant", p);
    // From the Assistant to Screen control and, with Coder's square there, to Coder.
    await click(p, "#gfPlaces [data-place=screen]"); await until(() => of().voice && !of().window, "Screen control again"); await until(() => js(v.webContents, "document.body.classList.contains('on')"), "it drawn"); await wait(300);
    await click(v.webContents, "#places [data-place=coder]"); await until(() => of().window && !of().voice, "Coder again"); await wait(300);
    o.coder = { ...of(), shown: await js(p, "document.documentElement.dataset.place") };
    // A window moved and sized is remembered; the close button quits as a normal window does (here as on Windows).
    w.setBounds({ x: 60, y: 40, width: 1100, height: 700 }); await wait(700);
    let quit = false; app.once("before-quit", (e) => { quit = true; });
    w.close(); await wait(100); o.closed = quit; process.exitCode = 0;
    done(o);
  } catch (e) { let at = ""; try { at = await js(page(), "document.documentElement.className + ' ' + document.body.innerText.slice(0, 300)"); } catch { /* none */ } done({ error: String(e && e.stack || e), at }); }
})();
setTimeout(() => done({ error: "too long" }), 80000);
