// THE BROWSER PANE AND THE FILES PANE AS A PERSON USES THEM (2026-12-22, docs/features/heavy-server-browser.md): a page that does not
// open or stops working is said, Clear browsing data clears with no tab open, an address of this computer is http, UTF-16 text is
// text, and a file cut at 4 MB says so. The same in the real app: tools-app-live.mjs, parts "pane" and "files".
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const P = require("../browser-pane.js"), { makeDeskFiles } = require("../desk-files.js");

function fakes() {
  const made = []; let n = 0;
  class View {
    constructor() { const on = {}; this.webContents = { id: ++n, url: "", on: (e, f) => { (on[e] = on[e] || []).push(f); }, fire: (e, ...a) => (on[e] || []).forEach((f) => f(...a)), setWindowOpenHandler() {}, getURL() { return this.url; }, getTitle: () => "", isLoading: () => false, loadURL: async function (u) { this.url = u; }, invalidate() {}, close() {}, session: { webRequest: { onCompleted() {}, onErrorOccurred() {} }, cleared: 0, async clearStorageData() { this.cleared++; } } }; made.push(this); }
    setBounds(b) { this.bounds = b; } setVisible() {}
  }
  return { View, made, w: { contentView: { addChildView() {}, removeChildView() {} } } };
}
const AT = { x: 700, y: 90, width: 500, height: 600 };

test("HP1 a page that does not open, or stops working: said in words with the view put aside; going somewhere brings it back", async () => {
  const { View, made, w } = fakes(), told = [];
  const pane = P.makePane({ View, win: () => w, desk: { configFor: () => null }, send: (_c, m) => told.push(m), wait: async () => {} });
  await pane.load("/w", "http://localhost:3000/", "c1"); pane.setBounds({ folder: "/w", chat: "c1", ...AT });
  const v = made[0], wc = v.webContents;
  assert.deepEqual(v.bounds, AT);
  wc.fire("did-fail-load", {}, -102, "ERR_CONNECTION_REFUSED", "http://localhost:3000/", true);
  assert.match(told.at(-1).broken.why, /didn’t open: nothing is answering at that address/);
  assert.notDeepEqual(v.bounds, AT, "the blank view is not over the words");
  wc.fire("did-start-navigation", { isMainFrame: true, isSameDocument: false });
  assert.equal(told.at(-1).broken, undefined); assert.deepEqual(v.bounds, AT);
  wc.fire("did-fail-load", {}, -200, "ERR_CERT_AUTHORITY_INVALID", "https://x.test/", true);
  assert.match(told.at(-1).broken.why, /certificate is not valid/);
  wc.fire("did-start-navigation", { isMainFrame: true, isSameDocument: false });
  wc.fire("render-process-gone", {}, { reason: "crashed" });
  assert.match(told.at(-1).broken.why, /stopped working/);
  // A frame inside the page, or a navigation given up for another, is not the page's failure.
  wc.fire("did-start-navigation", { isMainFrame: true, isSameDocument: false });
  wc.fire("did-fail-load", {}, -102, "ERR_CONNECTION_REFUSED", "http://ad.test/", false); wc.fire("did-fail-load", {}, -3, "ERR_ABORTED", "http://localhost:3000/", true);
  assert.equal(told.at(-1).broken, undefined);
});

test("HP2 Clear browsing data clears the kept cookies with no tab open too, and says when it can't", async () => {
  const { View, w } = fakes(), done = [];
  const ses = { clearStorageData: async () => done.push("data"), clearCache: async () => done.push("cache") };
  const mk = (sessionOf) => P.makePane({ View, win: () => w, desk: {}, sessionOf });
  assert.deepEqual(await mk((p) => (p === "persist:preview" ? ses : null)).clearData(), { ok: true });
  assert.deepEqual(done, ["data", "cache"]);
  await assert.rejects(mk(() => null).clearData(), /could not be cleared/);
});

test("HP3 the app hands the page why a page did not open; the address box makes this computer's addresses http", () => {
  assert.match(readFileSync(new URL("../preload.js", import.meta.url), "utf8"), /onBrowser:[^\n]*broken: \{ why: String\(m\.broken\.why\) \}/);
  const src = readFileSync(new URL("../../public/coder.js", import.meta.url), "utf8"), m = /function brAddress\(v\) \{[\s\S]*?\n  \}/.exec(src);
  const at = new Function("return " + m[0])();
  for (const [v, want] of [["localhost:3000", "http://localhost:3000"], ["localhost/admin", "http://localhost/admin"], ["127.0.0.1/x", "http://127.0.0.1/x"], ["[::1]:80", "http://[::1]:80"], ["app.localhost:80", "http://app.localhost:80"], [" example.com ", "https://example.com"], ["example.com:8443/a", "https://example.com:8443/a"], ["http://a.test", "http://a.test"], ["localhost.evil.test", "https://localhost.evil.test"], ["file:///etc/hosts", "file:///etc/hosts"], ["javascript:alert(1)", "javascript:alert(1)"]]) assert.equal(at(v), want);
});

test("HP4 UTF-16 text is shown and never saved over; a file cut at 4 MB does not claim a line count", () => {
  const dir = mkdtempSync(join(tmpdir(), "hp4-"));
  try {
    const F = makeDeskFiles({ trusted: (f) => f }), words = "café – 東京\nb\n";
    writeFileSync(join(dir, "le.txt"), Buffer.from("\ufeff" + words, "utf16le")); writeFileSync(join(dir, "be.txt"), Buffer.from("\ufeff" + words, "utf16le").swap16());
    for (const file of ["le.txt", "be.txt"]) { const r = F.fileRead({ folder: dir, file }); assert.deepEqual([r.binary, r.text, r.lines, r.other], [false, "café – 東京\nb", 2, true]); assert.throws(() => F.fileWrite({ folder: dir, file, text: "x", force: true }), /Only text|UTF-8/); }
    writeFileSync(join(dir, "raw.bin"), Buffer.from([0xff, 0xfe, 0, 0, 1, 0])); assert.equal(F.fileRead({ folder: dir, file: "raw.bin" }).binary, true);
    writeFileSync(join(dir, "wide.csv"), ("y".repeat(99999) + "\n").repeat(60));
    const r = F.fileRead({ folder: dir, file: "wide.csv" }); assert.deepEqual([r.cut, r.part], [true, true]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("HP5: a dev server's words reach it whole on Windows: spaces, marks, and a program in a folder with a space", async () => {
  const { makeDesk } = require("../desk.js");
  const start = async (conf, there) => {
    let got = null; const { EventEmitter } = await import("node:events");
    const child = Object.assign(new EventEmitter(), { pid: 0, stdout: new EventEmitter(), stderr: new EventEmitter() });
    const desk = makeDesk({ folders: { isTrusted: () => true }, platform: "win32", env: { PATH: "C:\\node;C:\\npm" }, exists: (f) => there.includes(f), busy: async () => false,
      spawn: (c, a, o) => { got = { c, a, shell: !!o.shell }; setTimeout(() => child.emit("exit", 1, null), 5); return child; }, read: () => JSON.stringify({ configurations: [{ name: "web", port: 4100, ...conf }] }) });
    await desk.previewStart({ folder: tmpdir(), name: "web", open: false }).catch(() => {});
    return got;
  };
  assert.deepEqual(await start({ runtimeExecutable: "node", runtimeArgs: ["-e", "say('a b') & c"] }, ["C:\\node\\node.exe"]), { c: "C:\\node\\node.exe", a: ["-e", "say('a b') & c"], shell: false }, "a program: no shell in between");
  const npm = await start({ runtimeExecutable: "npm", runtimeArgs: ["run", "dev", "--", "--port=4100", "a & b"] }, ["C:\\npm\\npm.cmd"]);
  assert.equal(npm.shell, true); assert.equal(npm.c, "npm");
  assert.deepEqual(npm.a.slice(0, 4), ["run", "dev", "--", "--port=4100"], "plain words as they were");
  // (What cmd.exe makes of it: one reading of the carets for the line, one more for the script's %*.)
  const read1 = (x) => x.replace(/\^(.)/g, "$1");
  assert.equal(read1(read1(npm.a[4])), '"a & b"');
  assert.equal((await start({ runtimeExecutable: "C:\\My Tools\\go.cmd" }, ["C:\\My Tools\\go.cmd"])).c, "C:\\My^ Tools\\go.cmd");
  assert.deepEqual((await start({ runtimeExecutable: "node", runtimeArgs: ["%APP%"] }, ["C:\\node\\node.exe"])).a, ["%APP%"], "a variable is still filled in by cmd.exe");
});
