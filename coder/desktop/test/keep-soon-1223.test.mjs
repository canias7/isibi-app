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
  const code = PAGE.slice(PAGE.indexOf("  let lqFile = '';"), PAGE.indexOf("  const lqBare = "));
  const store = new Map([["K", "old"]]), told = []; let kept = '[{"text":"a","at":5}]';
  const f = new Function("GLOOPY", "DESKTOP_LOCAL", "localStorage", "LQ_LEFT", code + "\nreturn { lqLeftSet, lqFromFile };")(false, { waitingSet: async (t) => { told.push(t); }, waitingGet: async () => kept }, { setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, "K");
  await f.lqFromFile(); assert.equal(store.get("K"), '[{"text":"a","at":0}]');
  f.lqLeftSet('[{"text":"b","at":1}]'); f.lqLeftSet('[{"text":"b","at":2}]'); assert.equal(told.length, 1); assert.equal(store.get("K"), '[{"text":"b","at":2}]');
  f.lqLeftSet(""); assert.deepEqual(told.slice(1), ["[]"]); assert.equal(store.has("K"), false);
  store.set("K", "mine"); kept = null; await f.lqFromFile(); assert.equal(store.get("K"), "mine"); kept = "[]"; await f.lqFromFile(); assert.equal(store.has("K"), false);
});
