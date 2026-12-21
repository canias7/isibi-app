// DESKTOP AUDIT FIXES (2026-12-18):
//   AD-pane    the Browser pane's session refuses every permission but copying and full screen (no microphone, camera,
//              location, notifications, MIDI, devices, and no "openExternal" for custom-scheme addresses); frames to a custom
//              scheme are stopped.
//   AD-voice   voice mode opened then closed quickly: the bubble stays closed, no line connects, a microphone that arrives
//              late is stopped; the app refuses a token or a tool while the bubble is closed.
//   AD-line    a paid line hangs up after ALWAYS_IDLE_MS with nothing said even with "Always connected", and after LINE_MAX_MS.
//   AD-stop    stops and pauses are per caller: one chat's stop is not lost when another is stopped; an old pause doesn't
//              turn off taking over for the next caller.
//   AD-esc     only the Escapes a step itself presses are ignored: the person's Esc twice during a paste stops it.
//   AD-allow   the voice's allow_app grants only the app last asked about, once, within ALLOW_WINDOW_MS.
//   AD-block   a blocked app named another way (its bundle id, without spaces) is still blocked; an app that opens and turns
//              out to be blocked is hidden and the step refused.
// No network, no paid call, no real mouse: the sessions, the helper, the WebSocket and the microphone are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const BP = require("../browser-pane.js");
const L = require("../voice-logic.js");
const R = require("../computer-run.js");
const C = require("../computer.js");
const TT = require("../computer-tools.js");
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

// ── THE BROWSER PANE'S SESSION ──
function fakeSession() {
  const s = { req: null, check: null, device: null, events: {}, webRequest: { onCompleted() {}, onErrorOccurred() {} } };
  s.setPermissionRequestHandler = (f) => { s.req = f; };
  s.setPermissionCheckHandler = (f) => { s.check = f; };
  s.setDevicePermissionHandler = (f) => { s.device = f; };
  s.on = (ev, f) => { s.events[ev] = f; };
  return s;
}
const ask = (s, permission) => new Promise((done) => s.req({}, permission, done, {}));

test("AD-pane1 the pane's session allows only copying and full screen; never openExternal or a device", async () => {
  const s = fakeSession();
  assert.equal(BP.guardSession(s), true);
  assert.equal(BP.guardSession(s), false, "once per session");
  for (const p of ["media", "geolocation", "notifications", "midi", "midiSysex", "openExternal", "pointerLock", "hid", "serial", "usb", "display-capture", "clipboard-read", "idle-detection", "window-management", "unknown"]) {
    assert.equal(await ask(s, p), false, p + " refused");
    assert.equal(s.check({}, p, "https://x.test", {}), false, p + " check refused");
  }
  for (const p of ["clipboard-sanitized-write", "fullscreen"]) { assert.equal(await ask(s, p), true, p); assert.equal(s.check({}, p), true, p); }
  assert.equal(s.device({ deviceType: "usb" }), false);
  let picked = "x", prevented = false;
  s.events["select-hid-device"]({ preventDefault: () => { prevented = true; } }, {}, (id) => { picked = id; });
  assert.equal(picked, ""); assert.ok(prevented);
  assert.equal(BP.guardSession(null), false, "no session: nothing");
});

test("AD-pane2 every tab's session is guarded, and a frame going to a custom scheme is stopped", async () => {
  const s = fakeSession();
  const handlers = [];
  class View {
    constructor() { const wc = this.webContents = { url: "https://a.test/", on(ev, f) { handlers.push([ev, f]); }, setWindowOpenHandler() {}, session: s, getURL: () => wc.url, getTitle: () => "", isLoading: () => false, loadURL: async (u) => { wc.url = u; },
      executeJavaScript: async () => "- heading \"Hi\" [ref=e1]", capturePage: async () => null, navigationHistory: { canGoBack: () => false, canGoForward: () => false } }; }
    setBounds() {} setVisible() {} getBounds() { return {}; }
  }
  const w = { getContentSize: () => [1200, 800], contentView: { addChildView() {} } };
  const pane = BP.makePane({ View, win: () => w, desk: { configFor: () => null }, send() {}, wait: async () => {} });
  await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "https://a.test/" } });
  assert.ok(s.req && s.check, "the pane's session got its handlers");
  assert.equal(await ask(s, "media"), false);
  const frame = handlers.find(([ev]) => ev === "will-frame-navigate")[1];
  const go = (url, isMainFrame = false) => { let stopped = false; frame({ url, isMainFrame, preventDefault: () => { stopped = true; } }); return stopped; };
  assert.equal(go("ms-officecmd:open"), true);
  assert.equal(go("vscode://file/etc/passwd"), true);
  assert.equal(go("https://b.test/"), false);
  assert.equal(go("about:blank"), false);
  // (No openExternal anywhere in the pane: a custom scheme can only reach the computer through Electron's own handler,
  //  which asks the session's "openExternal" permission, refused above.)
  assert.doesNotMatch(src("browser-pane.js"), /openExternal\s*\(/);
});

// ── VOICE MODE: OPENED, THEN CLOSED QUICKLY ──
function voiceFakes() {
  const log = { ws: 0, tokens: 0, stoppedTracks: 0, mic: null };
  window.__log = log;
  const noop = () => {};
  let stateDone;
  window.__stateGate = new Promise((r) => { stateDone = r; });
  window.__releaseState = () => stateDone();
  window.voiceApp = {
    state: async () => { await window.__stateGate; return { settings: { voice: "eve", speed: 1, volume: 80, alwaysConnected: true }, tools: [], pick: { model: "grok", effort: "medium", mode: "manual" }, target: { chat: "", title: "" } }; },
    set: async () => ({}), setPick: async () => ({}), interactive: noop, close: noop,
    token: async () => { log.tokens++; return { token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" }; },
    tool: async () => "{}", tts: async () => null, sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: (f) => { window.__close = f; }, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop,
    chats: async () => ({ chats: [] }), switchTo: async () => ({}), accessAnswer: async () => ({}),
  };
  class FakeWS { constructor() { log.ws++; this.readyState = 0; } send() {} close() { this.readyState = 3; } }
  window.WebSocket = FakeWS;
  // (The microphone answers only when the test says so.)
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => new Promise((r) => { window.__giveMic = () => { const track = { enabled: true, stop() { log.stoppedTracks++; } }; r({ getTracks: () => [track], getAudioTracks: () => [track] }); }; });
}

test("AD-voice1 open then close before the app answers: stays closed, no paid line; a late microphone is stopped", { skip: !pw && "playwright not installed" }, async () => {
  const { chromium } = require(pw);
  let b;
  try { b = await chromium.launch(); } catch (e) { return; } // (no browser on this machine)
  try {
    const p = await b.newPage();
    await p.clock.install();
    await p.addInitScript(voiceFakes);
    await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
    for (let i = 0; i < 100 && !(await p.evaluate(() => !!(window.VoiceOverlay && window.__open))); i++) await p.clock.runFor(10);
    // 1) Opened, then closed while the app's state is still coming.
    await p.evaluate(() => { window.__open(); window.__close(); window.__releaseState(); });
    await p.clock.runFor(3000);
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.open), false, "the bubble stays closed");
    assert.equal(await p.evaluate(() => document.body.classList.contains("on")), false);
    assert.equal(await p.evaluate(() => window.__log.ws + window.__log.tokens), 0, "no token asked, no line connected (Always connected is on)");
    // 2) Opened for real, then closed while the microphone is being asked for: the stream that comes after is stopped.
    await p.evaluate(() => { window.__open(); });
    for (let i = 0; i < 100 && !(await p.evaluate(() => typeof window.__giveMic === "function")); i++) await p.clock.runFor(10);
    await p.evaluate(() => { window.__close(); window.__giveMic(); });
    await p.clock.runFor(3000);
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.open), false);
    assert.equal(await p.evaluate(() => window.__log.stoppedTracks), 1, "the late microphone's track was stopped");
    // 3) Opened again afterwards: it opens normally (Always connected: a line is asked for).
    await p.evaluate(() => { window.__giveMic = null; window.__open(); });
    for (let i = 0; i < 100 && !(await p.evaluate(() => typeof window.__giveMic === "function")); i++) await p.clock.runFor(10);
    await p.evaluate(() => window.__giveMic());
    await p.clock.runFor(1000);
    assert.equal(await p.evaluate(() => window.VoiceOverlay.S.open), true);
    assert.ok((await p.evaluate(() => window.__log.tokens)) >= 1, "a reopened bubble works");
  } finally { await b.close(); }
});

test("AD-voice2 the app refuses a token or a tool while the bubble is closed", () => {
  const m = src("main.js");
  // (changed 2026-12-19: the voice view is the app; the token waits for Coder's page between the two checks.)
  assert.match(m, /ipcMain\.handle\("voice:token", voiceOnly\(async \(o\) => \{\n  if \(!voiceOpen\) return VOICE_CLOSED;\n[\s\S]{0,600}?  const t = await account\(\)\.call\("\/api\/coder\/voice\/session"[^\n]*\n  if \(!voiceOpen\) return VOICE_CLOSED;/); // (stage 2, 2026-12-19: the app's own sign-in, signin-1219.test.mjs)
  // (2026-12-19: the handler also keeps when the person last spoke, for allow_app and resume_computer.)
  assert.match(m, /ipcMain\.handle\("voice:tool", voiceOnly\(\(o\) => \{ voiceHeardAt = Number\(o && o\.heardAt\) \|\| 0; (?:voiceAppUsed\([^;]*; )?return voiceOpen \? voiceTools\.run\(/);
  const o = src("voice-overlay.js");
  assert.match(o, /const seq = \+\+openSeq;/);
  assert.match(o, /function closing\(\) \{\n    openSeq\+\+;/);
});

// ── THE PAID LINE'S LIMITS ──
test("AD-line1 Always connected hangs up after ALWAYS_IDLE_MS with nothing said; talking connects again", () => {
  assert.equal(L.ALWAYS_IDLE_MS, 5 * 60_000); assert.equal(L.LINE_MAX_MS, 30 * 60_000);
  const l = L.makeLine({ alwaysConnected: true });
  assert.equal(l.step({ now: 0 }), "connect");
  assert.equal(l.step({ now: 60_000, aiBusy: true }), null, "the voice speaking counts as something said");
  assert.equal(l.step({ now: 60_000 + L.ALWAYS_IDLE_MS - 1 }), null);
  assert.equal(l.step({ now: 60_000 + L.ALWAYS_IDLE_MS }), "disconnect");
  assert.equal(l.parked(), true);
  assert.equal(l.step({ now: 60_000 + L.ALWAYS_IDLE_MS + 200 }), null, "not reconnected by Always connected alone");
  l.setAlways(true);
  assert.equal(l.step({ now: 60_000 + L.ALWAYS_IDLE_MS + 400 }), null, "a setting saved again (same value) doesn't reconnect");
  assert.equal(l.step({ now: 400_000, talking: true }), "connect", "talking connects again");
  assert.equal(l.parked(), false);
  assert.equal(l.step({ now: 400_200 }), null, "Always connected holds it again");
  // A chat's news also connects; muted holds nothing either way.
  const m = L.makeLine({ alwaysConnected: true });
  m.step({ now: 0 }); m.step({ now: L.ALWAYS_IDLE_MS });
  assert.equal(m.step({ now: L.ALWAYS_IDLE_MS + 1000, report: true }), "connect");
});

test("AD-line2 one connection lasts LINE_MAX_MS at most, even while talking; the bubble stays and talking reconnects", () => {
  const l = L.makeLine({ alwaysConnected: true });
  assert.equal(l.step({ now: 0 }), "connect");
  let t = 0;
  for (; t < L.LINE_MAX_MS - 60_000; t += 60_000) assert.equal(l.step({ now: t, talking: true }), null);
  assert.equal(l.step({ now: L.LINE_MAX_MS, talking: true }), "disconnect");
  assert.equal(l.step({ now: L.LINE_MAX_MS + 200 }), null, "quiet: stays down");
  assert.equal(l.step({ now: L.LINE_MAX_MS + 400, talking: true }), "connect");
  // Not Always connected: the same hard limit.
  const n = L.makeLine({ maxMs: 1000 });
  n.step({ now: 0, talking: true });
  assert.equal(n.step({ now: 1000, talking: true }), "disconnect");
  // Closing the bubble still hangs up.
  const c = L.makeLine({ alwaysConnected: true }); c.step({ now: 0 });
  assert.equal(c.step({ now: 1, open: false }), "disconnect");
});

// ── COMPUTER CONTROL ──
function rig({ mode = "full", blocked, front = { name: "Notes" }, onKey = null, onType = null, onOpen = null } = {}) {
  let t = 100_000;
  const did = [];
  const native = {
    frontApp: async () => front, appAt: async () => front, windows: async () => [],
    click: async (...a) => { did.push(["click", ...a]); }, scroll: async () => {}, drag: async () => {},
    key: async (...a) => { did.push(["key", ...a]); if (onKey) onKey(...a); },
    type: async (x) => { did.push(["type", x]); if (onType) onType(x); return {}; },
    openApp: async (n) => { did.push(["open", n]); if (onOpen) onOpen(n); },
    hideApp: async (pid) => { did.push(["hide", pid]); },
    elements: async () => ({ elements: [] }),
  };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 100, height: 100, bounds: { x: 0, y: 0, width: 100, height: 100 } });
  const comp = R.makeComputer({ settings: () => ({ mode, ...(blocked ? { blocked } : {}) }), native, capture, now: () => t, idleMs: 1000, sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  return { comp, did, tick: (ms) => { t += ms; return t; }, now: () => t, setFront: (f) => { front = f; } };
}

test("AD-stop1 a stop is per caller: chat A's stop is kept when chat B is stopped after it", async () => {
  const { comp, tick } = rig();
  assert.equal((await comp.act("A", "look", {})).ok, true);
  assert.equal(comp.stop(), true, "A stopped");
  // (The rule changed 2026-12-19: after a stop no one gets the computer until the person says to go on; B's new message does.)
  assert.match((await comp.act("B", "look", {})).error, /until they say to go on/, "a stop holds B too");
  assert.equal(comp.resume("B"), true, "the person's new message in B");
  assert.equal((await comp.act("B", "look", {})).ok, true, "B takes the computer");
  assert.equal(comp.stop(), true, "B stopped");
  tick(10);
  assert.match((await comp.act("A", "look", {})).error, /stopped/, "A's stop is not lost");
  assert.match((await comp.act("B", "look", {})).error, /stopped/);
  assert.equal(comp.stopped("A"), true); assert.equal(comp.stopped("B"), true);
  comp.endTurn("B");
  assert.equal(comp.stopped("B"), false, "B's own turn's end clears B only");
  assert.equal(comp.stopped("A"), true);
  assert.match((await comp.act("A", "look", {})).error, /stopped/);
  comp.forget("A");
  assert.equal(comp.stopped("A"), false);
  assert.equal(comp.stopped(), null);
});

test("AD-stop2 a pause is per caller: an old pause doesn't turn off taking over for the next caller", async () => {
  const { comp, tick, now } = rig();
  assert.equal((await comp.act("A", "look", {})).ok, true);
  tick(400); // (within the line's idle time, 1 s here)
  assert.equal(comp.mouse(60, 60, tick(100)), false, "a move alone");
  assert.equal(comp.mouse(NaN, NaN, tick(100), true), true, "the person's click takes over from A");
  assert.ok(comp.paused("A"));
  assert.match((await comp.act("A", "look", {})).error, /Paused/);
  // A stays idle; B takes the computer: A loses its pause with it.
  tick(2000);
  assert.equal((await comp.act("B", "look", {})).ok, true, "B gets the computer after A went idle");
  assert.equal(comp.paused("A"), null, "A's pause went with the computer");
  tick(400);
  assert.equal(comp.mouse(80, 80, tick(100)), false, "a move alone");
  assert.equal(comp.mouse(NaN, NaN, tick(100), true), true, "taking over works for B");
  assert.ok(comp.paused("B")); assert.equal(comp.paused().who, "B");
  assert.match((await comp.act("B", "look", {})).error, /Paused/);
  assert.equal(comp.resume(), true, "Resume on the tag: the holder's pause");
  assert.equal(comp.paused("B"), null);
  assert.equal((await comp.act("B", "look", {})).ok, true);
});

test("AD-esc1 the person's Esc twice during a long paste stops it; a step's own Escapes still don't", async () => {
  let comp, now;
  const r = rig({ onType: () => { comp.escape(now()); r.tick(200); comp.escape(now()); }, onKey: (mods, key, n) => { for (let i = 0; i < n; i++) { comp.escape(now()); r.tick(50); } } });
  comp = r.comp; now = r.now;
  await comp.act("c", "look", {});
  assert.equal((await comp.act("c", "key", { keys: "Escape", repeat: 3 })).ok, true);
  assert.equal(comp.stopped(), null, "three of its own Escapes: not stopped");
  r.tick(2000);
  await comp.act("c", "key", { keys: "cmd+a" });
  r.tick(2000);
  await comp.act("c", "type", { text: "a long text" });
  assert.equal(comp.stopped(), "c", "the person's Esc twice while pasting stopped it");
  assert.match((await comp.act("c", "look", {})).error, /stopped/);
  assert.doesNotMatch(src("computer-run.js"), /ownKeysUntil = Infinity;\n\s*let r; try \{ r = await native\.type/);
});

test("AD-allow1 allow_app grants only the app asked about, once, within the window", async () => {
  let t = 0;
  const { comp, did } = rig({ mode: "limited", front: { name: "Microsoft Excel" } });
  const v0 = TT.makeVoiceComputer(comp, { now: () => t });
  // (2026-12-19: an answer counts only when the person spoke after the question; the overlay hands in when.)
  const v = (n, a) => v0(n, a, { personSpokeAt: t });
  // (2026-12-20: the voice has no screen steps; the question is the screen Model's, handed to the voice by expectAllow.)
  const ask = async () => { const r = await comp.act("voice", "type", { text: "hi" }); if (r.ask) v0.expectAllow(r.ask.app, { then: "continue_screen_task" }); return r; };
  assert.equal(TT.ALLOW_WINDOW_MS, 2 * 60_000);
  // Nothing asked: the model's word alone grants nothing.
  assert.match(JSON.parse(await v("allow_app", { app: "Microsoft Excel", answer: "always" })).error, /No app is waiting/);
  assert.ok((await ask()).ask, "still asks");
  // Another app than the one asked about: refused, and the question stays.
  assert.match(JSON.parse(await v("allow_app", { app: "Terminal", answer: "always" })).error, /about Microsoft Excel, not Terminal/);
  // Too late: refused.
  t += TT.ALLOW_WINDOW_MS + 1;
  assert.match(JSON.parse(await v("allow_app", { app: "Microsoft Excel", answer: "once" })).error, /too long ago/);
  // Asked again, answered in time (by its short name): allowed once; a second allow_app is refused.
  assert.ok((await ask()).ask);
  t += 1;
  assert.match(JSON.parse(await v("allow_app", { app: "Excel", answer: "once" })).note, /continue_screen_task/);
  assert.match(JSON.parse(await v("allow_app", { app: "Excel", answer: "always" })).error, /No app is waiting/);
  assert.equal((await comp.act("voice", "type", { text: "hi" })).ok, true);
  assert.deepEqual(did.at(-1), ["type", "hi"]);
  // A terminal keeps its own rule (computer-run.js grant): one typed text per answer.
  const T2 = rig({ mode: "full", front: { name: "Terminal" } });
  const vt0 = TT.makeVoiceComputer(T2.comp, { now: () => t });
  const vt = (n, a) => vt0(n, a, { personSpokeAt: t });
  const r1 = await T2.comp.act("voice", "type", { text: "ls" });
  assert.ok(r1.ask); vt0.expectAllow(r1.ask.app, { then: "continue_screen_task" });
  t += 1;
  assert.equal(JSON.parse(await vt("allow_app", { app: "Terminal", answer: "always" })).ok, true);
  assert.equal((await T2.comp.act("voice", "type", { text: "ls" })).ok, true);
  assert.ok((await T2.comp.act("voice", "type", { text: "rm x" })).ask, "asked again for the next text");
});

test("AD-block1 a blocked app named by its bundle id or without spaces is blocked; words never match inside a word", () => {
  const s = { mode: "full" };
  for (const n of ["com.apple.keychainaccess", "KeychainAccess", "keychain-access", "Keychain Access.app"]) assert.equal(C.decide({ settings: s, app: { name: n } }).verdict, "blocked", n);
  assert.equal(C.appMatches("Cash App", ["com.example.cashapp"]), true);
  assert.equal(C.appMatches("Access", ["com.apple.keychainaccess"]), false, "one word never matches inside another");
  assert.equal(C.appMatches("Keychain Access", ["Keychain"]), false);
  assert.equal(C.decide({ settings: s, app: { name: "Notes" } }).verdict, "allow");
});

test("AD-block2 an app that opens and turns out to be blocked is hidden and the step refused", async () => {
  const r = rig({ onOpen: () => r.setFront({ name: "Keychain Access", bundle: "com.apple.keychainaccess", pid: 4242 }) });
  await r.comp.act("c", "look", {});
  // (2026-12-19: a path is refused before anything opens, so another name stands in for one.)
  const out = await r.comp.act("c", "open_app", { name: "kc" });
  assert.equal(out.ok, false);
  assert.match(out.error, /Keychain Access is on the never-these list \(Screen control → App access\), so Go Farther never uses it\./);
  assert.deepEqual(r.did.filter((d) => d[0] === "open" || d[0] === "hide"), [["open", "kc"], ["hide", 4242]]);
  // By bundle id: refused before anything opens.
  const r2 = rig();
  await r2.comp.act("c", "look", {});
  assert.match((await r2.comp.act("c", "open_app", { name: "com.apple.keychainaccess" })).error, /never-these list/);
  assert.deepEqual(r2.did.filter((d) => d[0] === "open"), []);
  // An app that is fine opens as before.
  const r3 = rig({ onOpen: () => r3.setFront({ name: "Notes", pid: 7 }) });
  await r3.comp.act("c", "look", {});
  assert.equal((await r3.comp.act("c", "open_app", { name: "Notes" })).ok, true);
  // The helpers hide by pid on both systems.
  assert.match(src("computer-mac.jxa"), /hideApp: hideApp/);
  assert.match(src("computer-win.ps1"), /'hideApp' \{/);
  assert.match(src("computer-native.js"), /hideApp: \(pid\) => r\("hideApp"/);
});

test("AD-pause1 the person takes the mouse during a send/delete pause: the step is not done, even if the pause runs out", async () => {
  const R = require("../computer-run.js");
  const did = [];
  let comp, counted = false, took = false;
  const native = { frontApp: async () => ({ name: "Notes" }), appAt: async () => ({ name: "Notes" }), windows: async () => [], click: async (...a) => { did.push(["click", ...a]); }, type: async () => {}, key: async () => {}, scroll: async () => {}, drag: async () => {}, openApp: async () => {}, elements: async () => ({ elements: [{ name: "Delete", role: "button", x: 100, y: 100, width: 40, height: 20 }] }) };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 } });
  const overlay = { show() {}, hide() {}, cancelCountdown() {}, draw() {}, countdown: async () => { counted = true; took = comp.mouse(900, 40, Date.now() + 10_000, true); return true; } };
  comp = R.makeComputer({ settings: () => ({ mode: "full", apps: [] }), native, capture, overlay, isSelf: () => false, selfRects: () => [], sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  await comp.act("c", "look", {});
  await comp.act("c", "list_elements", {});
  const r = await comp.act("c", "click", { element: 1 });
  assert.equal(counted, true, "the step paused first (it deletes)"); assert.equal(took, true, "the person's click took over");
  assert.match(String(r.error || r.text), /took over the mouse during the pause/);
  assert.ok(!did.some((d) => d[0] === "click"), "Delete was never clicked");
});

test("AD-line3 the server's maxSeconds limits one connection: it closes at a quiet moment in its last 20 s, or at the limit", () => {
  const L = require("../voice-logic.js");
  const line = L.makeLine({});
  line.setMax(300_000);
  assert.equal(line.step({ now: 0, talking: true }), "connect");
  assert.equal(line.step({ now: 270_000, aiBusy: true }), null, "still inside its time");
  assert.equal(line.step({ now: 285_000, aiBusy: true }), null, "an answer in its last 20 s isn't cut");
  assert.equal(line.step({ now: 300_000, aiBusy: true }), "disconnect", "at the limit, whatever is happening");
  const l2 = L.makeLine({}); l2.setMax(300_000);
  l2.step({ now: 0, talking: true }); l2.step({ now: 200_000, aiBusy: true });
  assert.equal(l2.step({ now: 281_000 }), "disconnect", "the first quiet moment in its last 20 s");
  const l3 = L.makeLine({}); l3.setMax(0); l3.step({ now: 0, talking: true });
  assert.equal(l3.step({ now: 600_000, aiBusy: true }), null, "no server limit: the 30-minute cap");
  assert.match(src("voice-overlay.js"), /W\.line\.setMax\(Number\(t\.maxSeconds\) > 0 \? Number\(t\.maxSeconds\) \* 1000 : 0\);/);
});

test("AD-front1 Go Farther in front (the voice bubble or its window): a typed step brings back the app the steps were working in, then types there", async () => {
  const did = [];
  let front = { name: "TextEdit", pid: 31 };
  // (2026-12-19: brought back by its pid, never opened again by a name.)
  const native = { frontApp: async () => front, appAt: async () => front, windows: async () => [], click: async () => {}, type: async (t) => { did.push(["type", t, front.name]); }, key: async () => {}, scroll: async () => {}, drag: async () => {},
    openApp: async (n) => { did.push(["open", n]); front = { name: n, pid: 31 }; }, activate: async (pid) => { did.push(["activate", pid]); if (pid === 31) front = { name: "TextEdit", pid: 31 }; }, elements: async () => ({ elements: [] }) };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 } });
  let t = 100_000;
  const comp = R.makeComputer({ settings: () => ({ mode: "full" }), native, capture, isSelf: (a) => /go farther/i.test(a && a.name), now: () => t, idleMs: 1000, sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  assert.equal((await comp.act("voice", "open_app", { name: "TextEdit" })).ok, true);
  front = { name: "Go Farther" }; // (the person spoke to the bubble, or clicked Go Farther)
  const r = await comp.act("voice", "type", { text: "hello from voice" });
  assert.equal(r.ok, true, String(r.error || ""));
  assert.deepEqual(did.filter((d) => d[0] === "type"), [["type", "hello from voice", "TextEdit"]], "typed in TextEdit, not in Go Farther");
  assert.deepEqual(did.filter((d) => d[0] === "open" || d[0] === "activate"), [["open", "TextEdit"], ["activate", 31]], "activated by pid; opened only once, by open_app");
  // (No app worked in yet: still refused, never typed into Go Farther.)
  front = { name: "Go Farther" }; t += 5000; // (voice went idle: the next caller gets the computer)
  const r2 = await comp.act("other", "type", { text: "x" });
  assert.match(String(r2.error), /Go Farther's own window/);
});

test("AD-resume1 'go on' after the pause already ended (the voice's hold ran out while the person talked): an ok, never a failure", async () => {
  const { comp } = rig();
  const run = TT.makeVoiceComputer(comp);
  const r = JSON.parse(await run("resume_computer", {}));
  assert.equal(r.ok, true);
  assert.match(r.note, /Nothing is paused/);
});

test("AD-settings1 Open System Settings asks the Mac first, so Go Farther is on the list it opens", () => {
  const main = src("main.js");
  const h = main.slice(main.indexOf('ipcMain.handle("computer:openSettings"'), main.indexOf('app.on("will-quit"', main.indexOf('ipcMain.handle("computer:openSettings"')));
  assert.ok(h.indexOf("desktopCapturer.getSources") > 0 && h.indexOf("desktopCapturer.getSources") < h.indexOf("shell.openExternal"), "screen: tried to record before the pane opens");
  assert.ok(h.indexOf("isTrustedAccessibilityClient(true)") > 0 && h.indexOf("isTrustedAccessibilityClient(true)") < h.indexOf("shell.openExternal"), "accessibility: asked before the pane opens");
});
