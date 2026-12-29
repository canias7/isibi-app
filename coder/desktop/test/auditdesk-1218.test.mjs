// DESKTOP AUDIT FIXES (2026-12-18):
//   AD-pane    the Browser pane's session refuses every permission but copying and full screen (no microphone, camera,
//              location, notifications, MIDI, devices, and no "openExternal" for custom-scheme addresses); frames to a custom
//              scheme are stopped.
//   AD-voice   voice mode opened then closed quickly: it stays closed, no line connects, a microphone that arrives
//              late is stopped; the app refuses a token or a tool while it is closed.
//   AD-line    a paid line hangs up after ALWAYS_IDLE_MS with nothing said even with "Always connected", and after LINE_MAX_MS.
// No network, no paid call: the sessions, the WebSocket and the microphone are stand-ins.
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
    live: noop, onMute: noop, onRetitle: noop, onPlaySample: noop,
    token: async () => { log.tokens++; return { token: "fake-secret", url: "wss://api.x.ai/v1/realtime?model=grok-voice-3.0", context: "x" }; },
    tool: async () => "{}", sample: async () => null,
    history: async () => [], saveHistory: async () => true, reports: async () => [],
    onOpen: (f) => { window.__open = f; }, onClosing: (f) => { window.__close = f; }, onPick: noop, onReport: noop, onSettings: noop, onTarget: noop, onAlert: noop,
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

test("AD-voice2 the app refuses a token or a tool while the voice is closed", () => {
  const m = src("main.js");
  assert.match(m, /ipcMain\.handle\("voice:token", voiceOnly\(async \(o\) => \{\n  if \(!voiceOpen\) return VOICE_CLOSED;\n[\s\S]{0,600}?  const t = await account\(\)\.call\("\/api\/coder\/voice\/session"[^\n]*\n  if \(!voiceOpen\) return VOICE_CLOSED;/); // (stage 2, 2026-12-19: the app's own sign-in, signin-1219.test.mjs)
  assert.match(m, /ipcMain\.handle\("voice:tool", voiceOnly\(\(o\) => \(voiceOpen \? voiceTools\.run\([^\n]* : JSON\.stringify\(VOICE_CLOSED\)\)\)\);/);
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
