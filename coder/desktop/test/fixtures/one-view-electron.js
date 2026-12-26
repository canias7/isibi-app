// ONE APP, THREE PLACES, IN A REAL ELECTRON (2026-12-22; one-view-1222.test). Run by the test as Electron's main script: the
// app's own main.js, whole, with a made-up signed-in account, the page served from coder/public and nothing on the network
// (every request that is not the page is refused). Prints one JSON line of what it saw.
"use strict";
const path = require("path"), fs = require("fs");
// (desk-app-cases.js: the rest of the desktop app at its limits; what leaves the app, links, boxes, the tray, is noted, not done.)
const CASE = process.env.DESK_APP_CASE || "", seen = CASE ? require("./desk-app-cases.js").standIns() : null;
const { app, protocol, session, BrowserWindow, BaseWindow, webContents, screen } = require("electron");
const D = path.join(__dirname, "..", ".."), PUB = path.join(D, "..", "public");
const SHOTS = process.env.ONE_VIEW_SHOTS || "";
// (The voices' chats are made in this computer's own store: a home of its own, never the person's. 2026-12-24.)
if (process.env.ONE_VIEW_VOICE) process.env.HOME = fs.mkdtempSync(path.join(require("os").tmpdir(), "one-home-"));
if (CASE === "chats") require("./made-home.js")(app, process.env.HOME);
const SLOW = Number(process.env.ONE_VIEW_SLOW) || 1; // (a test machine of GitHub's)
let said = false;
const done = (x) => { if (said) return; said = true; process.stdout.write("ONE-RESULT " + JSON.stringify(x) + "\n"); app.exit(0); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.on("uncaughtException", (e) => done({ error: "uncaught: " + (e && e.stack || e) }));
process.on("unhandledRejection", () => { /* a refused request */ });

// No network from this process either.
global.fetch = async () => new Response("{}", { status: 503, headers: { "content-type": "application/json" } });
// (The case "signin": the app's real account.js, signed out, and the page's real auth.js, over a made-up sign-in server.)
const OUT = /^signin/.test(CASE || ""); if (OUT) global.fetch = require("./desk-app-cases.js").signinServer;
const USER = { id: "u1", email: "sam@example.com", name: "Sam" };
const acct = { in: process.env.DESK_APP_OUT !== "1" }; // (signed in, or not)
const account = new Proxy({
  signedIn: () => acct.in, view: () => ({ signedIn: acct.in, email: USER.email, name: USER.name }), oauthWaiting: () => false,
  pageSession: () => ({ access_token: "t", expires_at: 4e9, user: USER, proof: "p" }), accessToken: async () => "t", loadName: async () => { if (acct.slow) await wait(acct.slow); return null; },
  verify: async () => { acct.in = true; USER.id = acct.next || USER.id; acct.changed("in"); return { ok: true }; },
  // (A made-up voice token: the line itself is the stand-in FAKE_LINE below. No real voice call.)
  call: async (p) => (String(p).endsWith("/voice/session") ? { token: "made-up", url: "wss://api.x.ai/v1/realtime?model=none", model: "none" } : { ok: false }),
}, { get: (o, k) => (k in o ? o[k] : k === "then" ? undefined : async () => ({ ok: false })) });
const real = require(path.join(D, "account.js"));
require.cache[require.resolve(path.join(D, "account.js"))].exports = { ...real, makeAccount: (o) => { acct.changed = o.onChange; return OUT ? real.makeAccount(o) : account; } };

const AUTH = "window.Auth = { inApp: true, ready: Promise.resolve(), isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'sam@example.com', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {} };";
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const chats = [{ id: "c1", title: "Fix login page", repo: "sam/my-shop", at: Date.now(), status: "idle" }, { id: "c2", title: "Update the packages", repo: "sam/my-shop", at: Date.now() - 6e4, status: "idle" }];
const LOCAL = ["Booking app", "Weekly report"].map((title, i) => ({ id: "local-" + "ab"[i], title, repo: "", where: "local", kind: "folder", folder: "/tmp/one-" + "ab"[i], computer: "Studio", computerId: "0123456789abcdef0123456789abcdef", at: Date.now() - 1e6 * (i + 1), status: "idle" }));
chats.push(...LOCAL);
const server = { mode: process.env.DESK_APP_SERVER || "" }; // ("off": no internet; "500": it fails)
const answer = (req) => {
  if (server.mode === "off") return Response.error();
  if (server.mode === "500") return new Response("<h1>Internal error</h1>", { status: 500, headers: { "content-type": "text/html" } });
  const u = new URL(req.url), json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (u.hostname !== "gofarther.dev") return json({}, 503);
  // (The case "signin-old": the page of a site not updated yet, which has no sign-in card in this app.)
  // (An account's first opening is on Mates, 2026-12-25; the cases use Coder's chats, so they start where they were last: there.)
  const COD = CASE ? "try { if (!localStorage.getItem('gf_last_place')) localStorage.setItem('gf_last_place', 'coder'); } catch (e) { /* none */ }\n" : "", js1 = (s) => new Response(COD + s, { headers: { "content-type": "text/javascript; charset=utf-8" } }), auth = () => fs.readFileSync(path.join(PUB, "auth.js"), "utf8");
  if (u.pathname === "/auth.js" && CASE === "signin-old") return js1(auth().replace("typeof ONE.signin === 'function'", "false"));
  if (u.pathname === "/auth.js") return js1(OUT ? auth() : AUTH);
  if (u.pathname.startsWith("/api/")) {
    if (server.mode === "api-off") return Response.error(); // (the page is there, Coder's server is not)
    if (seen && seen.asked) seen.asked.push(req.method + " " + u.pathname);
    if (u.pathname === "/api/coder/gloopy") return json({ ok: true, paused: true, gloopy: null }); // (not switched on)
    if (u.pathname === "/api/coder/projects") return json({ projects: chats });
    if (u.pathname === "/api/coder/projects/c1") return json({ project: { ...chats[0], branch: "coder/fix", mode: "default" }, events: [{ type: "user", text: "Fix the login page" }, { type: "text", text: "Fixed." }, { type: "done", text: "Done." }], messages: [], queue: [], running: false });
    const l = LOCAL.find((x) => u.pathname === "/api/coder/projects/" + x.id);
    if (l) return json({ project: { ...l, branch: "", mode: "default" }, events: [{ type: "user", text: "Hello " + l.title }, { type: "done", text: "Hi." }], messages: [], queue: [], running: false });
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
const js = (wc, s) => Promise.race([wc.executeJavaScript(s), new Promise((_, no) => setTimeout(() => no(new Error("no answer")), 15000 * SLOW))]); // (a page that crashed never answers)
const until = async (f, what, ms = 25000 * SLOW) => { const t = Date.now(); for (;;) { let v = null; try { v = await f(); } catch { /* not yet */ } if (v) return v; if (Date.now() - t > ms) throw new Error("waited for " + what); await wait(100); } };
const click = async (wc, s) => { const r = await js(wc, "(() => { const b = document.querySelector(" + JSON.stringify(s) + ").getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()"); const z = wc.getZoomFactor(), at = { x: Math.round(r.x * z), y: Math.round(r.y * z) }; wc.sendInputEvent({ type: "mouseMove", ...at }); wc.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, ...at }); wc.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, ...at }); await wait(300); };
const shot = async (n, wc) => { if (SHOTS) { await wait(500); fs.writeFileSync(path.join(SHOTS, n + ".png"), (await wc.capturePage()).toPNG()); } };
/** An account's first opening is on Mates (2026-12-25): from there to Coder, whose chats the tests use. Gives the place it opened on. */
const toCoder = async (p) => { await until(() => js(p, "document.documentElement.dataset.place === 'assistant' && !!document.querySelector('#gfGloopyApp :is(#cdForm, .gls-start)')"), "the first place"); await until(() => win() && win().isVisible(), "the window"); await click(p, "#gfPlaces [data-place=coder]"); await until(() => js(p, "!!document.querySelector('.gf-item[data-chat=c1]')"), "the chats"); return "assistant"; };
const TITLE = "Go Farther", win = () => BaseWindow.getAllWindows().find((x) => x.getTitle() === TITLE && !x.isDestroyed() && !(x instanceof BrowserWindow));
const rect = (wc, s) => js(wc, "(() => { const b = document.querySelector(" + JSON.stringify(s) + ").getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); })()");

/** The voice server's stand-in, in the voice view's page before it opens a line: it keeps what is sent and says what the test scripts. */
const FAKE_LINE = `(() => {
  if (window.__lines) return; const G = window.__lines = { all: [], mics: 0 };
  window.WebSocket = class { constructor(url) { this.url = url; this.sent = []; this.readyState = 0; G.all.push(this); setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 10); } send(s) { const m = JSON.parse(s); if (m.type !== "input_audio_buffer.append") this.sent.push(m); } close() { this.readyState = 3; } };
  // (The microphone: a tone the test turns on and off.)
  navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); G.tone = c.createGain(); G.tone.gain.value = 0; o.connect(G.tone); G.tone.connect(d); o.start(); G.mics++; d.stream.getTracks().forEach((t) => { const stop = t.stop.bind(t); t.stop = () => { G.mics--; stop(); }; }); return d.stream; };
  G.say = (m) => { const w = G.all[G.all.length - 1]; w.onmessage && w.onmessage({ data: JSON.stringify(m) }); };
  G.talk = () => { G.tone.gain.value = 0.5; setTimeout(() => { G.tone.gain.value = 0; }, 900); };
  G.now = () => { const w = G.all[G.all.length - 1] || { sent: [], readyState: 0 }; const u = w.sent.filter((m) => m.type === "session.update" && m.session.instructions), first = u.find((m) => m.session.tools); return { lines: G.all.length, open: G.all.filter((x) => x.readyState === 1).length, mics: G.mics, tools: first ? first.session.tools.map((t) => t.name || t.type) : [], instructions: u.length ? u[u.length - 1].session.instructions : "", asked: w.sent.filter((m) => m.type === "response.create" || m.type === "force_message").length, out: w.sent.filter((m) => m.type === "conversation.item.create" && m.item && m.item.type === "function_call_output").map((m) => m.item.output) }; };
})()`;
if (process.env.ONE_VIEW_VOICE || CASE) app.on("browser-window-created", (_e, w) => w.webContents.on("dom-ready", () => { if (w.webContents.getURL().endsWith("voice.html")) js(w.webContents, FAKE_LINE).catch(() => {}); }));
/** Coder's voice and Screen control's, one after the other, with the stand-in line. */
async function voices(o) {
  const p = await until(page, "the page"); if (process.env.ONE_VIEW_THEME) await until(() => js(p, "window.gfTheme.set('" + process.env.ONE_VIEW_THEME + "'), true"), "the theme"); await toCoder(p); await until(() => win() && win().isVisible(), "the window");
  const now = () => js(over().webContents, "window.__lines.now()"), text = (s) => js(p, "(document.querySelector(" + JSON.stringify(s) + ") || {}).innerText || ''");
  { const i = await js(p, "window.gofartherDesktop.local.info()"); LOCAL.forEach((c) => { c.computerId = i.computerId; });
    // (This computer's chats are in its own files, chat-store.js, since 2026-12-24.)
    for (const c of LOCAL) for (const x of [{ op: "create", id: c.id, project: { ...c, kept: "computer", name: c.title } }, { op: "save", id: c.id, body: { events: [{ type: "user", text: "Hello " + c.title }, { type: "done", text: "Hi." }], messages: [], title: c.title } }]) { const r = await js(p, "window.gofartherDesktop.local.chats(" + JSON.stringify(x) + ")"); if (!r.ok) throw new Error("the store: " + JSON.stringify(r)); }
    p.reload(); await wait(1500); await until(() => js(p, "!!document.querySelector('.gf-item[data-chat=local-a]')"), "this computer's chats"); await wait(500); }
  await click(p, ".gf-item[data-chat=local-a]"); await until(() => js(p, "!!document.querySelector('#cdVoiceMode')"), "the voice button"); await wait(2500);
  // (The box's one line of buttons: the middle of each, empty and with words of several lines.)
  const middles = () => js(p, "[...document.querySelectorAll('.cd-compose > .cd-attach, .cd-compose > .cd-mic, .cd-compose > .cd-vmode, .cd-compose > .cd-send')].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => Math.round(r.top + r.height / 2))"), put = (t) => js(p, "(() => { cdIn.value = " + JSON.stringify(t) + "; cdIn.dispatchEvent(new Event('input', { bubbles: true })); return 0; })()");
  o.lineEmpty = await middles(); await put("one\ntwo\nthree\nfour"); await wait(200); o.lineWords = await middles(); o.under = await js(p, "cdIn.getBoundingClientRect().bottom <= document.querySelector('#cdMic').getBoundingClientRect().top"); await put(""); await wait(200);
  await click(p, "#cdVoiceMode"); await until(() => js(p, "!!document.querySelector('.is-cvoice')"), "the voice in the box");
  const v = await until(over, "the engine"); await until(async () => (await now()).mics === 1, "the microphone"); await wait(700);
  o.quiet = { ...(await now()), shown: v.isVisible(), window: win().isVisible() };
  await js(v.webContents, "window.__lines.talk()"); await until(async () => (await now()).tools.length > 0, "Coder's line", 6000).catch(async (e) => { throw new Error(e.message + " " + JSON.stringify(await js(v.webContents, "({ open: window.VoiceOverlay.S.open, muted: window.VoiceOverlay.S.muted, note: window.VoiceOverlay.S.note, level: window.VoiceOverlay.S.level, online: navigator.onLine, lines: window.__lines.all.map((x) => [x.url, x.readyState, x.sent.map((m) => m.type)]) })"))); });
  o.coder = await now();
  await js(v.webContents, "window.__lines.say({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'What is it doing?' })"); await until(async () => /What is it doing/.test(await text("#gfCvLine")), "the words"); o.words = await text("#gfCvLine");
  p.sendInputEvent({ type: "mouseMove", x: 700, y: 200 }); await shot("voice-on", p);
  o.label = await js(p, "(() => { const e = document.querySelector('.gf-item-voice'), t = e.parentElement, r = document.createRange(); r.selectNodeContents(e); const b = e.getBoundingClientRect(), w = r.getBoundingClientRect(); r.selectNode(t.firstChild); return { under: b.top >= r.getBoundingClientRect().bottom - 2, whole: w.right <= t.getBoundingClientRect().right + 1, size: getComputedStyle(e).fontSize }; })()");
  // The person opens another chat: the voice follows. Then the voice switches back: the page follows.
  await click(p, ".gf-item[data-chat=local-b]"); await until(async () => /Weekly report/.test((await now()).instructions), "the voice following"); o.followed = true;
  await js(v.webContents, "window.__lines.say({ type: 'response.created', response: { id: 'r1' } }); window.__lines.say({ type: 'response.function_call_arguments.done', call_id: 'k1', name: 'switch_chat', arguments: JSON.stringify({ chat: 'Booking app' }) })");
  await until(() => js(p, "/Booking app/.test((document.querySelector('.cd-title-bar, .cd-head') || {}).innerText || '')"), "the page following the voice"); o.switched = await text(".cd-head"); o.stillOn = await js(p, "!!document.querySelector('.is-cvoice')");
  await js(v.webContents, "window.__lines.say({ type: 'response.function_call_arguments.done', call_id: 'k2', name: 'do_on_screen', arguments: JSON.stringify({ task: 'open Notes' }) })"); await until(async () => (await now()).out.length >= 2, "the refusal"); o.refused = (await now()).out[1];
  // The options, live.
  await click(p, "#gfCvOpt"); await until(() => js(p, "!!document.querySelector('[data-cv-sub=voice]')"), "the options"); await click(p, "[data-cv-sub=voice]"); await js(p, "document.querySelector('[data-cv-set=voice][data-v=rex]').click()");
  await until(() => js(v.webContents, "window.__lines.all.at(-1).sent.some((m) => m.type === 'session.update' && m.session.voice === 'rex' && !m.session.tools)"), "the voice changing"); o.live = true;
  await shot("voice-options", p); await js(p, "document.querySelector('#cdIn').click()");
  // Screen control: Coder's voice ends, its own starts.
  await click(p, "#gfPlaces [data-place=screen]"); await until(async () => v.isVisible() && (await now()).mics === 1, "Screen control's voice"); await wait(500);
  o.between = await now(); o.pageOff = await js(p, "!document.querySelector('.is-cvoice')");
  await js(v.webContents, "window.__lines.talk()"); await until(async () => (await now()).lines > o.between.lines && (await now()).tools.length > 0, "Screen control's line", 6000).catch(async (e) => { throw new Error(e.message + " " + JSON.stringify(o.between) + JSON.stringify(await js(v.webContents, "({ open: window.VoiceOverlay.S.open, place: window.VoiceOverlay.S.place, muted: window.VoiceOverlay.S.muted, tools: window.VoiceOverlay.S.tools.length, note: window.VoiceOverlay.S.note, lines: window.__lines.all.map((x) => [x.url, x.readyState, x.sent.map((m) => m.type)]) })"))); });
  o.screen = await now(); o.screenVoice = await js(v.webContents, "window.VoiceOverlay.S.settings.voice"); o.screenHistory = await js(v.webContents, "window.VoiceOverlay.S.history.length");
  await click(v.webContents, "[data-quit]"); await until(() => win().isVisible() && !v.isVisible(), "Coder again"); await until(async () => (await now()).mics === 0, "the microphone off"); o.after = await now();
  // Closing the page's voice with its own button.
  await click(p, "#cdVoiceMode"); await until(async () => (await now()).mics === 1, "the voice again"); await click(p, "#gfCvEnd"); await until(async () => (await now()).mics === 0, "it ending"); o.ended = await js(p, "!!document.querySelector('#cdVoiceMode')");
}

/** WHERE THE ICONS ARE, IN EVERY STATE OF THE WINDOW: as it starts, moved, small, on a second screen, filling the screen; and the
 *  window dragged by its own title bar with a real mouse. In each state: Coder, Assistant, Screen control, Coder again. */
const { execFile } = require("child_process");
const sh = (c, a) => new Promise((ok) => execFile(c, a, { timeout: 20000 }, (e, out, err) => ok({ ok: !e, out: String(out || "").trim(), err: String(err || (e && e.message) || "").trim() })));
const jxa = (s) => sh("osascript", ["-l", "JavaScript", "-e", s]);
const MAC = process.platform === "darwin", WIN = process.platform === "win32" ? require("./win-desk.js") : null;
async function drag(x1, y1, x2, y2) {
  if (WIN) return WIN.drag(screen.dipToScreenPoint({ x: x1, y: y1 }), screen.dipToScreenPoint({ x: x2, y: y2 }));
  if (MAC) return jxa('ObjC.import("CoreGraphics"); function ev(t, x, y) { $.CGEventPost(0, $.CGEventCreateMouseEvent(null, t, $.CGPointMake(x, y), 0)); delay(0.05); } ev(5, ' + x1 + ", " + y1 + "); ev(1, " + x1 + ", " + y1 + "); for (var i = 1; i <= 12; i++) ev(6, " + x1 + " + (" + (x2 - x1) + ") * i / 12, " + y1 + " + (" + (y2 - y1) + ") * i / 12); ev(6, " + x2 + ", " + y2 + "); delay(0.4); ev(2, " + x2 + ", " + y2 + '); "done"');
  await sh("xdotool", ["mousemove", x1, y1, "mousedown", "1"].map(String)); for (let i = 1; i <= 12; i++) { await sh("xdotool", ["mousemove", Math.round(x1 + (x2 - x1) * i / 12), Math.round(y1 + (y2 - y1) * i / 12)].map(String)); await wait(30); }
  return sh("xdotool", ["mouseup", "1"]);
}
async function moves(o) {
  const kept = [screen.getAllDisplays, screen.getPrimaryDisplay, screen.getDisplayMatching];
  if (process.env.ONE_VIEW_TWO) { // (a made-up second screen: the real one is twice as wide, and Electron is told it is two)
    const real = screen.getPrimaryDisplay(), half = Math.floor(real.bounds.width / 2), H = real.bounds.height, mk = (id, x) => ({ ...real, id, bounds: { x, y: 0, width: half, height: H }, workArea: { x, y: 0, width: half, height: H }, size: { width: half, height: H }, workAreaSize: { width: half, height: H } });
    const two = [mk(1, 0), mk(2, half)]; screen.getAllDisplays = () => two; screen.getPrimaryDisplay = () => two[0]; screen.getDisplayMatching = (r) => (r.x + r.width / 2 >= half ? two[1] : two[0]);
  }
  const p = await until(page, "the page"); await toCoder(p); await until(() => win() && win().isVisible(), "the window");
  const w = win(), pic = async (n) => { if (SHOTS && MAC) await wait(3000); if (SHOTS && MAC) await sh("screencapture", ["-x", path.join(SHOTS, n + ".png")]); if (SHOTS && WIN) { await wait(700); const r = await WIN.picture(path.join(SHOTS, n + ".png")); if (!r.ok) o.picSaid = r.err; } };
  const here = async () => { const c = w.getContentBounds(), z = p.getZoomFactor(), r = await rect(p, "#gfPlaces [data-place=assistant]"); return [c.x + r[0] * z, c.y + r[1] * z].map(Math.round); };
  o.states = [];
  const round = async (name) => {
    await wait(700); const s = { name, full: w.isFullScreen(), bounds: w.getBounds(), content: w.getContentBounds(), coder: await here() }; o.at = name; await pic(name + "-coder");
    await click(p, "#gfPlaces [data-place=assistant]"); await wait(300); s.assistant = await here(); await pic(name + "-assistant");
    await click(p, "#gfPlaces [data-place=screen]"); const v = await until(over, "the voice view"); await until(() => v.isVisible() && !w.isVisible(), "Screen control, " + name); await until(() => js(v.webContents, "!document.getElementById('places').hidden && document.body.classList.contains('on')"), "its icons"); await wait(1200);
    const r = await rect(v.webContents, "#places [data-place=assistant]"), b = v.getBounds(); s.screen = [b.x + r[0], b.y + r[1]]; s.voice = b; await pic(name + "-screen");
    await click(v.webContents, "#places [data-place=coder]"); await until(() => w.isVisible() && !v.isVisible(), "Coder again, " + name); if (s.full) await until(() => w.isFullScreen(), "full screen again"); await wait(MAC && s.full ? 2500 : 700); s.back = await here(); s.after = w.getContentBounds(); o.states.push(s);
  };
  if (process.env.ONE_VIEW_THEME) await js(p, "window.gfTheme.set('" + process.env.ONE_VIEW_THEME + "'); 0");
  const area = screen.getPrimaryDisplay().workArea; o.area = area;
  w.setBounds({ x: area.x + 40, y: area.y + 30, width: Math.min(1100, area.width - 80), height: Math.min(700, area.height - 60) }); o.scale = screen.getPrimaryDisplay().scaleFactor; await wait(500); o.ring = await js(p, "document.querySelectorAll('#gfPlaces :focus-visible').length"); await round("normal"); if (process.env.ONE_VIEW_MOVES === "quick") return;
  // By its title bar, with the mouse.
  { const b = w.getBounds(), c = w.getContentBounds(), y = c.y - 12; o.title = c.y - b.y; w.focus(); const r = await drag(c.x + 500, y, c.x + 580, y + 40); await wait(900); const n = w.getContentBounds(); o.dragged = [n.x - c.x, n.y - c.y]; o.dragSaid = r.err;
    if (MAC) { const t = await jxa('var p = Application("System Events").processes.whose({ unixId: ' + process.pid + ' })[0]; var w = p.windows.whose({ name: "Go Farther" })[0]; JSON.stringify(w.buttons().map(function (b) { return [b.subrole(), b.position(), b.size()]; }))'); try { o.buttons = JSON.parse(t.out); } catch { o.buttonsSaid = t.err || t.out; } o.icons = await here(); } }
  await round("dragged");
  // ON WINDOWS: snapped to a half with the Windows key, and maximized by a double click on its title bar; its button in the taskbar.
  if (WIN) {
    const front = async () => { w.focus(); const c = w.getContentBounds(); await WIN.click(screen.dipToScreenPoint({ x: c.x + 420, y: c.y - 12 })); await wait(600); };
    o.taskbar = await WIN.taskbar();
    await front(); o.keySaid = (await WIN.keys("win+left")).err; await wait(1200); await WIN.keys("esc"); await wait(500); o.snapped = w.getBounds(); await round("snapped");
    // (Windows' own rule: a double click puts a snapped window back as it was; the next one maximizes it.)
    const twice = async () => { const c = w.getContentBounds(); w.focus(); await WIN.click(screen.dipToScreenPoint({ x: c.x + 420, y: c.y - 12 }), true); await wait(1200); };
    await twice(); o.unsnapped = w.getBounds(); await wait(600); await twice(); o.maximized = w.isMaximized(); if (!o.maximized) w.maximize(); await wait(500); await round("maximized"); o.stillMax = w.isMaximized(); w.unmaximize(); await wait(500);
    w.minimize(); await wait(700); o.minimized = w.isMinimized(); app.emit("second-instance", {}, ["app"]); await wait(900); o.backUp = w.isVisible() && !w.isMinimized();
  }
  w.setBounds({ x: area.x + 120, y: area.y + 60, width: 640, height: 520 }); await round("small");
  if (process.env.ONE_VIEW_TWO) { const d = screen.getAllDisplays()[1].bounds; w.setBounds({ x: d.x + 90, y: d.y + 50, width: 1000, height: 700 }); await round("second screen"); [screen.getAllDisplays, screen.getPrimaryDisplay, screen.getDisplayMatching] = kept; } // (one again: filling the screen fills the real one)
  w.setBounds({ x: area.x + 60, y: area.y + 40, width: Math.min(1100, area.width - 80), height: Math.min(700, area.height - 60) }); await wait(500); w.setFullScreen(true); await until(() => w.isFullScreen(), "full screen"); await wait(MAC ? 2500 : 500); await round("full screen");
  // (And closed by its own ✕, or Alt+F4: Windows quits the app.)
  if (WIN) { w.setFullScreen(false); await wait(1200); w.focus(); app.once("before-quit", () => { o.closed = true; done(o); }); o.closed = false; await WIN.keys("alt+f4"); await wait(4000); }
}

(async () => {
  try {
    await app.whenReady();
    const o = {};
    if (CASE) { await require("./desk-app-cases.js").run(CASE, o, { app, page, over, js, until, click, wait, done, rect, shot, sh, server, acct, seen, win: () => BaseWindow.getAllWindows().find((x) => !x.isDestroyed() && !(x instanceof BrowserWindow)) }); return done(o); }
    if (process.env.ONE_VIEW_MOVES) { o.all = 1; await moves(o); return done(o); }
    if (process.env.ONE_VIEW_VOICE) { await voices(o); return done(o); }
    if (process.env.GOFARTHER_ONE_VIEW !== "1") {
      const v = await until(over, "the voice view"); await until(() => js(v.webContents, "!!window.VoiceOverlay"), "its page"); await wait(1500);
      const c = BaseWindow.getAllWindows().find((x) => x.getTitle() === "Coder");
      o.width = c && c.getBounds().width; o.area = screen.getPrimaryDisplay().workArea.width; o.voice = v.isVisible();
      o.places = await js(v.webContents, "document.getElementById('places').hidden"); o.rail = await js(v.webContents, "[...document.querySelectorAll('#left [data-pill], #right [data-pill]')].map((b) => b.dataset.pill)");
      o.pageOne = await js(await until(page, "Coder's page"), "!!(window.gofartherDesktop && window.gofartherDesktop.one)");
      await shot("off", v.webContents); return done(o);
    }
    const p = await until(page, "the page");
    o.first = await toCoder(p);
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
    o.pills = await js(v.webContents, "[...document.querySelectorAll('#left [data-pill], #right [data-pill]')].map((b) => b.dataset.pill + ': ' + b.textContent.trim())");
    o.logo = await js(v.webContents, "[...document.querySelectorAll('#coder, [data-coder]')].filter((e) => e.getClientRects().length).length");
    o.tools = await js(v.webContents, "window.voiceApp.state().then((s) => [s.place, s.tools.map((t) => t.name || t.type)])");
    await shot("screen", v.webContents);
    await click(v.webContents, "#rail [data-rail=screen]"); await wait(400);
    o.rail = await js(v.webContents, "[...document.querySelectorAll('#rail [data-rail]')].map((b) => b.dataset.rail)");
    o.tabs = await js(v.webContents, "[...document.querySelectorAll('#rail [data-panel=screen] [data-sub]')].map((b) => b.textContent.trim().split('\\n')[0])");
    await shot("screen-open", v.webContents);
    // Back with the ✕ (the voice hangs up), then the Assistant.
    await click(v.webContents, "[data-quit]"); await until(() => of().window && !of().voice, "back to Coder"); await wait(600);
    o.back = { ...of(), typed: await js(p, "document.querySelector('#cdIn').value"), open: await js(v.webContents, "document.body.classList.contains('on')") };
    await click(p, "#gfPlaces [data-place=assistant]"); await until(() => js(p, "!!document.querySelector('#gfGloopyApp :is(#cdForm, .gls-start)')"), "Mate's screens"); o.soon = await js(p, "document.getElementById('gfGloopyApp').innerText"); o.assistant = of(); await shot("assistant", p);
    // From the Assistant to Screen control and, with Coder's square there, to Coder.
    await click(p, "#gfPlaces [data-place=screen]"); await until(() => of().voice && !of().window, "Screen control again"); await until(() => js(v.webContents, "document.body.classList.contains('on')"), "it drawn"); await wait(300);
    await click(v.webContents, "#places [data-place=coder]"); await until(() => of().window && !of().voice, "Coder again"); await wait(300);
    o.coder = { ...of(), shown: await js(p, "document.documentElement.dataset.place") };
    // A window moved and sized is remembered; the close button quits as a normal window does (here as on Windows).
    w.setBounds({ x: 60, y: 40, width: 1100, height: 700 }); await wait(700);
    app.once("before-quit", () => { o.closed = true; done(o); });
    o.closed = false; w.close(); await wait(3000);
    // (A Mac: the window goes away and the app stays, as Mac apps do.)
    if (process.platform === "darwin") o.closed = !w.isDestroyed() && !w.isVisible();
    done(o);
  } catch (e) { let at = ""; try { at = await js(page(), "document.documentElement.className + ' ' + document.body.innerText.slice(0, 300)"); } catch { /* none */ } done({ error: String(e && e.stack || e), at }); }
})();
setTimeout(() => done({ error: "too long" }), 140000);
