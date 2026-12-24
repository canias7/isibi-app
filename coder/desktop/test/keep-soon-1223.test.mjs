// THE MESSAGES THAT WAIT, KEPT BY THE APP (2026-12-23): a file of its own, read once in a run. (With a real app killed by force:
// tools-app-live.mjs, part q-reload.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
const need = createRequire(import.meta.url), MAIN = readFileSync(new URL("../main.js", import.meta.url), "utf8"), PAGE = readFileSync(new URL("../../public/coder.js", import.meta.url), "utf8");

function app(dir) {
  const code = MAIN.slice(MAIN.indexOf("const waitingFile = "), MAIN.indexOf("\n", MAIN.indexOf('ipcMain.handle("local:waitingSet"'))), on = {}, { writeWhole, readKept } = need("../keep-file.js");
  new Function("app", "path", "ipcMain", "allowed", "readKept", "writeWhole", code)({ getPath: () => dir }, need("node:path"), { handle: (n, f) => { on[n] = f; } }, (f) => f, readKept, writeWhole);
  return { get: on["local:waitingGet"], set: on["local:waitingSet"] };
}
test("KS1 kept on the disk at once; the next run reads it, once; what isn't a list is refused; a damaged file is nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "waits-"));
  try {
    const one = app(dir); assert.equal(one.get(), null); assert.equal(one.set('[{"text":"hi"}]'), true); assert.equal(one.set("{}"), false); assert.equal(one.set("no"), false); assert.equal(one.get(), null, "a page loaded again has its own");
    const two = app(dir); assert.equal(two.get(), '[{"text":"hi"}]'); assert.equal(two.get(), null); two.set("[]"); assert.equal(app(dir).get(), "[]");
    writeFileSync(join(dir, "waiting-messages.json"), "[{"); assert.equal(app(dir).get(), null); assert.ok(existsSync(join(dir, "waiting-messages.json.damaged")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("KS2 the page: told when something waits or no longer does, not for the time alone; what the file kept replaces its own", async () => {
  const code = PAGE.slice(PAGE.indexOf("  const lqLeftGet = "), PAGE.indexOf("  const lqBare = "));
  const store = new Map([["K", "old"]]), told = []; let kept = '[{"text":"a","at":5}]';
  const f = new Function("GLOOPY", "DESKTOP_LOCAL", "localStorage", "LQ_LEFT", code + "\nreturn { lqKeep, lqFromFile };")(false, { waitingSet: async (t) => { told.push(t); }, waitingGet: async () => kept }, { setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, "K");
  await f.lqFromFile(); assert.equal(store.get("K"), '[{"text":"a","at":0}]');
  f.lqKeep('[{"text":"b","at":1}]'); f.lqKeep('[{"text":"b","at":2}]'); assert.equal(told.length, 1); assert.equal(store.get("K"), '[{"text":"b","at":2}]');
  f.lqKeep(""); assert.deepEqual(told.slice(1), ["[]"]); assert.equal(store.has("K"), false);
  store.set("K", "mine"); kept = null; await f.lqFromFile(); assert.equal(store.get("K"), "mine"); kept = "[]"; await f.lqFromFile(); assert.equal(store.has("K"), false);
});
/** main.js's own lines for the modes, over a folder. */
function modes(dir) {
  const code = MAIN.slice(MAIN.indexOf("const modesFile = "), MAIN.indexOf("\n", MAIN.indexOf('ipcMain.handle("local:modesSet"'))), on = {}, { writeWhole, readKept } = need("../keep-file.js");
  new Function("app", "path", "ipcMain", "allowed", "readKept", "writeWhole", code)({ getPath: () => dir }, need("node:path"), { handle: (n, f) => { on[n] = f; } }, (f) => f, readKept, writeWhole);
  return { get: on["local:modesGet"], set: on["local:modesSet"] };
}
test("KS3 a change of mode is on the disk at once: after the app was killed the page makes again what its storage lost, and nothing older", async () => {
  const dir = mkdtempSync(join(tmpdir(), "modes-")), P = "coder.chatMode.local-aaaa1111", F = "coder.localMode3:/w/shop", SEQ = "coder.modesSeq";
  try {
    const run = (store) => { const m = modes(dir), code = PAGE.slice(PAGE.indexOf("  const MODES_SEQ = "), PAGE.indexOf("  // PLAN STAYS ON FOR ITS CHAT")), set = PAGE.slice(PAGE.indexOf("  function devGet("), PAGE.indexOf("  function devAll("));
      return new Function("DESKTOP_LOCAL", "localStorage", "DEV_PRIV", "devPriv", code + set + "\nreturn { devSet, modesFromFile };")({ modesSet: async (k, v, n) => m.set(k, v, n), modesGet: async () => m.get() }, { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, new Map(), (k) => /priv-/.test(k)); };
    const st = new Map(), one = run(st); one.devSet(F, "default"); const early = new Map(st); // (what had reached the disk)
    one.devSet(P, "plan"); one.devSet("coder.chatBefore.local-aaaa1111", "auto"); one.devSet(F, "auto"); one.devSet("coder.chatMode.local-priv-1", "plan"); one.devSet("cd.tview", "verbose");
    assert.doesNotMatch(readFileSync(join(dir, "kept-modes.json"), "utf8"), /priv-|tview/);
    // Killed: the storage is as it was early on. The changes since are made again, the last word each time.
    await run(early).modesFromFile(); assert.deepEqual([early.get(P), early.get(F), early.get("coder.chatBefore.local-aaaa1111"), early.get(SEQ)], ["plan", "auto", "auto", "4"]);
    // Nothing lost: what an older app changed meanwhile (it knows neither the file nor the number) stays.
    early.set(F, "default"); early.delete(P); await run(early).modesFromFile(); assert.deepEqual([early.has(P), early.get(F)], [false, "default"]);
    // Plan turned off, then killed: off.
    const on = new Map([[P, "plan"], [SEQ, "4"]]), two = run(new Map(on)); two.devSet(P, ""); await run(on).modesFromFile(); assert.equal(on.has(P), false);
    const m = modes(dir); for (const bad of [["coder.other", "plan", 9], ["coder.chatMode.x", "bypass", 9], ["coder.chatMode.", "plan", 9], ["coder.chatMode.x", "plan", "9"]]) assert.equal(m.set(...bad), false); m.get(); assert.equal(m.get(), null, "once in a run");
    writeFileSync(join(dir, "kept-modes.json"), '{"coder'); assert.equal(modes(dir).get(), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
