// THE BROWSER PANE'S FIXES OF 2026-12-22 (docs/tool-by-tool.md section 20), the parts that need no real browser: keys as a Mac's and a
// Windows keyboard send them, a dev server on ::1 or one that crashes, and a page that did not load. The rest is checked in a real
// Electron: browser-ai-live.mjs (suite browser-dry).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";

const require = createRequire(import.meta.url);
const P = require("../browser-pane.js");
const D = require("../desk.js");

test("BX1 keys carry the text a keyboard types: Enter, Space, capitals and signs (BR3, BR4)", () => {
  assert.deepEqual(P.keyOfName("Enter"), { key: "Enter", code: "Enter", vk: 13, text: "\r" });
  assert.deepEqual(P.keyOfName("Space"), { key: " ", code: "Space", vk: 32, text: " " });
  assert.deepEqual(P.keyOfName("d", true), { key: "D", code: "KeyD", vk: 68, text: "D" });
  assert.deepEqual(P.keyOfName("1", true), { key: "!", code: "Digit1", vk: 49, text: "!" });
  assert.deepEqual(P.keyOfName("?"), { key: "?", code: "Slash", vk: 191, text: "?" });
  assert.equal(P.keyOfName("\u00e9").text, "\u00e9");
  assert.equal(P.keyOfName("Tab").text, "");
  assert.equal(P.keyOfName("banana"), null);
  assert.deepEqual(P.comboOf("Control+Shift+a"), { mods: ["Control", "Shift"], key: "a" });
  assert.deepEqual(P.comboOf("Control++"), { mods: ["Control"], key: "+" });
  assert.deepEqual(P.comboOf("+"), { mods: [], key: "+" });
});

/** A pane on a pretend page that keeps what its debugger was sent. */
function onPage({ isMac, load, exec = null, answer = null, ses = null, more = {} } = {}) {
  const sent = [], ev = new EventEmitter();
  class View {
    constructor() {
      this.webContents = Object.assign(new EventEmitter(), { id: 1, url: "", setWindowOpenHandler() {}, getURL() { return this.url; }, getTitle: () => "T", isLoading: () => false, close() {}, session: ses || { webRequest: { onCompleted() {}, onErrorOccurred() {} } }, navigationHistory: { canGoBack: () => false, canGoForward: () => false },
        loadURL(u) { this.url = u; return load ? load(u) : Promise.resolve(); }, executeJavaScript: exec || (async () => "- button \"Go\" [ref=e1]"), capturePage: async () => ({ isEmpty: () => true }),
        debugger: Object.assign(ev, { isAttached: () => true, attach() {}, sendCommand: async (m, p) => { sent.push([m, p]); return (answer && answer(m, p)) || {}; } }) });
    }
    setBounds(b) { this.b = b; } getBounds() { return this.b; } setVisible() {}
  }
  const w = { contentView: { addChildView() {}, removeChildView() {} } };
  const pane = P.makePane({ View, win: () => w, desk: { configFor: () => null }, wait: async () => {}, isMac, ...more });
  return { ask: (op, args = {}) => pane.forAgent({ chat: "c", folder: "/a", op, args, lane: 0 }), sent, ev, keys: () => sent.filter(([m]) => m === "Input.dispatchKeyEvent").map(([, p]) => p) };
}
test("BX2 on a Mac cmd+a carries the editing step the Edit menu would do; on Windows ctrl+a needs none and types nothing (BR30)", async () => {
  const mac = onPage({ isMac: true });
  await mac.ask("act", { action: "press", key: "Meta+a" });
  assert.deepEqual(mac.keys().map((k) => [k.type, k.key, k.modifiers, k.commands || null, k.text || ""]), [["rawKeyDown", "Meta", 4, null, ""], ["rawKeyDown", "a", 4, ["selectAll"], ""], ["keyUp", "a", 4, null, ""], ["keyUp", "Meta", 0, null, ""]]);
  const win = onPage({ isMac: false });
  await win.ask("act", { action: "press", key: "Control+a" });
  assert.deepEqual(win.keys().map((k) => [k.type, k.key, k.modifiers, k.commands || null, k.text || ""]), [["rawKeyDown", "Control", 2, null, ""], ["rawKeyDown", "a", 2, null, ""], ["keyUp", "a", 2, null, ""], ["keyUp", "Control", 0, null, ""]]);
  assert.equal(P.macCommand(["Shift", "Meta"], "z"), "redo");
  assert.equal(P.macCommand(["Alt", "Shift"], "ArrowLeft"), "moveWordLeftAndModifySelection");
  assert.equal(P.macCommand([], "x"), "");
});

test("BX3 a page that did not load is an error in plain words, never \"Opened\"; its code is kept (BR5)", async () => {
  const bad = onPage({ load: () => Promise.reject(Object.assign(new Error("ERR_CONNECTION_REFUSED (-102)"), { code: "ERR_CONNECTION_REFUSED", errno: -102 })) });
  await assert.rejects(bad.ask("act", { action: "open", url: "localhost:3000" }), /^Error: the page did not load: nothing is answering at that address \(ERR_CONNECTION_REFUSED\)\. Address: http:\/\/localhost:3000$/);
  await assert.rejects(bad.ask("act", { action: "back" }), /there is no page to go back to/);
  assert.match(P.loadWords("ERR_CERT_AUTHORITY_INVALID"), /certificate is not valid/);
});

test("BX4 a page's question during Coder's step is answered Cancel and an alert closed, both told; one the person brought up waits for them (BR7)", async () => {
  const p = onPage();
  await p.ask("act", { action: "open", url: "https://a.test/" });
  p.ev.emit("message", {}, "Page.javascriptDialogOpening", { type: "alert", message: "hello" });
  let r = await p.ask("act", { action: "look" });
  assert.match(r.text, /The page showed an alert: "hello"\. It was closed\./);
  assert.deepEqual(p.sent.filter(([m]) => m === "Page.handleJavaScriptDialog").map(([, x]) => x), [{ accept: true }]);
  p.ev.emit("message", {}, "Page.javascriptDialogOpening", { type: "confirm", message: "Delete it?" });
  r = await p.ask("act", { action: "look" });
  assert.match(r.text, /asked a question \(confirm\): "Delete it\?"\. It was answered Cancel/);
  assert.deepEqual(p.sent.filter(([m]) => m === "Page.handleJavaScriptDialog").at(-1)[1], { accept: false });
  assert.doesNotMatch((await p.ask("act", { action: "look" })).text, /Delete it/, "told once");
});

test("BX5 a server on ::1 only is found; nothing on either address is free (BR32)", async () => {
  const connect = (up) => ({ host }) => { const s = Object.assign(new EventEmitter(), { setTimeout() {}, destroy() {} }); setImmediate(() => s.emit(up.includes(host) ? "connect" : "error", new Error("refused"))); return s; };
  assert.equal(await D.portBusy(1, undefined, 400, connect(["::1"])), true);
  assert.equal(await D.portBusy(1, undefined, 400, connect(["127.0.0.1"])), true);
  assert.equal(await D.portBusy(1, undefined, 400, connect([])), false);
});

/** A desk whose one server is a pretend child. */
function deskWith({ busy, conf = {} }) {
  const child = Object.assign(new EventEmitter(), { pid: 0, kill() {}, stdout: new EventEmitter(), stderr: new EventEmitter() });
  let spawned = 0;
  const desk = D.makeDesk({ folders: { isTrusted: () => true }, spawn: () => { spawned++; return child; }, busy, read: () => JSON.stringify({ configurations: [{ name: "web", program: "s.js", port: 4100, ...conf }] }) });
  return { desk, child, spawned: () => spawned };
}
test("BX6 a server that crashes is told at once with its error; the address of one the person runs is opened, none started (BR26)", async () => {
  const a = deskWith({ busy: async () => false });
  const t0 = Date.now(), p = a.desk.previewStart({ folder: "/f", name: "web", open: false });
  setTimeout(() => { a.child.stderr.emit("data", "Error: Cannot find module 'left-pad'\n    at x.js:1\n\nNode.js v22\n"); a.child.emit("exit", 1, null); }, 20);
  await assert.rejects(p, /web stopped before it answered on port 4100 \(exit code 1\): Error: Cannot find module 'left-pad'/);
  assert.ok(Date.now() - t0 < 3000);
  assert.deepEqual(a.desk.running().servers, []);
  const b = deskWith({ busy: async () => true, conf: { autoPort: false } });
  assert.deepEqual(await b.desk.previewStart({ folder: "/f", name: "web", open: false, attach: true }), { ok: true, url: "http://localhost:4100", port: 4100, already: true });
  assert.equal(b.spawned(), 0);
  await assert.rejects(b.desk.previewStart({ folder: "/f", name: "web", open: false }), /is in use/, "preview_start by name still says so");
});

test("BX-R1 a step that fails gives no password or card number either: a script that throws the page's own text (review, 2026-12-22)", async () => {
  const thrown = (value) => (m) => (m === "Runtime.evaluate" ? { exceptionDetails: { text: "Uncaught", exception: { type: "string", value } } } : null);
  const exec = async (code) => (/secretValues/.test(code) ? { secretValues: ["hunter2-secret"], held: false, at: [], filled: 0 } : "- button \"Go\" [ref=e1]");
  const fails = async (value) => { const p = onPage({ exec, answer: thrown(value) }); await p.ask("act", { action: "open", url: "https://a.test/" }); return p.ask("evaluate", { code: "throw x" }).then(() => "", (e) => e.message); };
  assert.equal(await fails("You typed hunter2-secret"), "the script threw: You typed " + P.BLANKED);
  assert.equal(await fails("Card 4242 4242 4242 4242"), "the script threw: Card " + P.BLANKED);
  assert.equal(await fails("x is not defined"), "the script threw: x is not defined");
});

test("BX-R2 an offered file that was saved is told as saved, though its held copy can't be removed yet (Windows: open in a virus scanner; review, 2026-12-22)", async () => {
  const fs = require("node:fs"), path = require("node:path"), dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "bxr2-")), down = path.join(dir, "Downloads");
  const ses = Object.assign(new EventEmitter(), { webRequest: { onCompleted() {}, onErrorOccurred() {} } });
  let to = "";
  const item = Object.assign(new EventEmitter(), { getFilename: () => "a.zip", getURL: () => "https://a.test/a.zip", getTotalBytes: () => 2, setSavePath(p) { to = p; }, pause() {}, cancel() {}, resume() { fs.writeFileSync(to, "hi"); this.emit("done", {}, "completed"); } });
  let offered = false;
  const p = onPage({ ses, more: { upDir: path.join(dir, "up"), downloadsDir: () => down }, answer: (m) => { if (m === "Runtime.evaluate" && !offered) { offered = true; ses.emit("will-download", { preventDefault() {} }, item, { id: 1 }); } return { result: { value: "1" } }; } });
  await p.ask("act", { action: "open", url: "https://a.test/" });
  const r = await p.ask("evaluate", { code: "1" });
  assert.equal(r.downloads && r.downloads.length, 1);
  const rm = fs.rmSync;
  try {
    fs.rmSync = (f, o) => { if (String(f).startsWith(path.join(dir, "up"))) throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }); return rm(f, o); };
    const got = await p.ask("cc", { op: "download", id: r.downloads[0].id });
    assert.deepEqual([got.path, got.size, fs.readFileSync(got.path, "utf8")], [path.join(down, "a.zip"), 2, "hi"]);
  } finally { fs.rmSync = rm; rm(dir, { recursive: true, force: true }); }
});
