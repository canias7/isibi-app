// QUITTING WHILE CODER WORKS (2026-12-22; quit-ask.js, local.js working, updater.js mayRestart, scheduled.js runningNow). The real app
// is in desk-app-1222.test.mjs (DA13 to DA16); a real chat's runner in coder/test/quit-working-1222.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { makeQuitAsk, quitWords } = require("../quit-ask.js");
const { makeUpdater } = require("../updater.js");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

test("QA1 the words: how many chats, only when more than one; Keep working is the default and Escape", () => {
  assert.deepEqual(quitWords(1), { message: "Coder is still working. Quit anyway?", buttons: ["Keep working", "Quit"], defaultId: 0, cancelId: 0 });
  assert.equal(quitWords(3).message, "3 chats are still working. Quit anyway?");
});
test("QA2 asked again while it is open: one question, one answer; then it can ask again", async () => {
  let n = 0, say, front = 0; const q = makeQuitAsk({ may: () => true, working: async () => 1, show: () => { n++; return new Promise((ok) => { say = ok; }); }, front: () => front++, every: 5 });
  const a = q.ask(), b = q.ask(); await wait(5); const c = q.ask(); assert.deepEqual([n, front, q.isOpen()], [1, 1, true]);
  say({ response: 0 }); assert.deepEqual(await Promise.all([a, b, c]), [false, false, false]); assert.equal(q.isOpen(), false);
  const d = q.ask(); await wait(5); say({ response: 1 }); assert.equal(await d, true); assert.equal(n, 2);
});
test("QA3 it goes once the work ended, not between two turns; nothing working, or no question could be shown: quit", async () => {
  const seq = [1, 0, 1, 0, 0]; let gone = 0;
  const show = ({ signal }) => new Promise((ok) => signal.addEventListener("abort", () => { gone++; ok({ response: 0 }); }));
  const q = makeQuitAsk({ may: () => true, working: async () => seq.shift() ?? 0, show, every: 2 }); assert.equal(await q.ask(), true); assert.deepEqual([gone, seq.length], [1, 0]);
  const never = () => assert.fail("no question");
  assert.equal(await makeQuitAsk({ may: () => true, working: async () => 0, show: never }).ask(), true);
  assert.equal(await makeQuitAsk({ may: () => false, working: never, show: never }).ask(), true);
  assert.equal(await makeQuitAsk({ may: () => true, working: async () => { throw new Error("x"); }, show: never }).ask(), true);
  assert.equal(await makeQuitAsk({ may: () => true, working: async () => 1, show: async () => { throw new Error("no display"); } }).ask(), true);
  const e = makeQuitAsk({ may: () => true, working: async () => 1, show }); const p = e.ask(); await wait(5); e.end(); assert.equal(await p, true);
});
test("QA4 restarting to update asks before the installer starts; kept working, it stays ready and can be pressed again", async () => {
  const on = {}, did = []; let go = false, asks = 0;
  const au = { on: (k, f) => { on[k] = f; }, checkForUpdates: async () => on["update-available"]({ version: "9.9.9" }), downloadUpdate: async () => on["update-downloaded"]({ version: "9.9.9" }), quitAndInstall: () => did.push("install") };
  const up = makeUpdater({ autoUpdater: au, platform: "win32", openExternal: () => {}, onQuit: () => did.push("quitting"), mayRestart: async () => { asks++; await wait(5); return go; } });
  await up.check(); await up.install(); assert.deepEqual([did, up.status().state, asks], [[], "ready", 1], "downloaded, then kept working");
  await Promise.all([up.install(), up.install()]); assert.deepEqual([did, asks], [[], 2], "pressed twice: asked once");
  go = true; await up.install(); assert.deepEqual(did, ["quitting", "install"]);
  assert.match(readFileSync(new URL("../main.js", import.meta.url), "utf8"), /mayRestart: \(\) => quitAsk\(\)\.ask\(\)/, "main.js asks with the same question");
  assert.match(readFileSync(new URL("../package.json", import.meta.url), "utf8"), /"quit-ask\.js"/, "it is in the installed app");
});
test("QA5 a scheduled run counts from its start, with its chat once it has one, until it ends or waits for an answer", () => {
  const d = mkdtempSync(join(tmpdir(), "quit-sched-")), runs = [], s = require("../scheduled.js").makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), isTrusted: () => true, now: () => 1e12, deliver: (r) => { runs.push(r); return true; } });
  for (const name of ["a", "b"]) { assert.ok(s.create({ name, prompt: "p", folder: d, schedule: { kind: "manual" } }).task); assert.equal(s.runningNow().length, name === "a" ? 0 : 1); assert.equal(s.runNow(name).ok, true); }
  assert.deepEqual(s.runningNow(), [{ chat: "", at: 1e12 }, { chat: "", at: 1e12 }]);
  s.started(runs[0].id, "local-run1"); assert.equal(s.runningNow()[0].chat, "local-run1"); s.ended("local-run1"); s.needs(runs[1].id, "x"); assert.deepEqual(s.runningNow(), []);
});
