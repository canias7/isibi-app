// A TASK ON THIS COMPUTER THAT THE PAGE COULD NOT START SAYS SO (2027-01-01; scheduled.js failed): no chat was there to tell it, so it was found
// only on the Schedule page, while a cloud task's, and one whose folder is gone, are told. One notification, until the reason is another.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const S = createRequire(import.meta.url)("../scheduled.js"), DAY = 86_400_000;

function rig() {
  const top = mkdtempSync(join(tmpdir(), "snr-")), x = { runs: [], said: [], at: new Date(2027, 0, 5, 8, 0).getTime() };
  x.s = S.makeScheduled({ dataFile: join(top, "d.json"), home: top, isTrusted: () => true, now: () => x.at, notify: (a, b) => x.said.push(a + ": " + b), deliver: (r) => { x.runs.push(r); return true; } });
  x.s.create({ name: "job", title: "Morning news", prompt: "Do", folder: top, mode: "auto", schedule: { kind: "daily", time: "09:00" } });
  // (A day later, as the minutes go by: its run was handed to the page.)
  x.due = () => { const n = x.runs.length; for (let i = 0; i < 1441 && x.runs.length === n; i++) { x.at += 60_000; x.s.tick(); } assert.equal(x.runs.length, n + 1); return x.runs.at(-1); };
  return x;
}

test("SNR1 it could not be started: told with why, once; told again for another reason, and after it ran", () => {
  const x = rig(); x.s.failed(x.due().id, "Coder could not be reached."); assert.deepEqual(x.said, ["A scheduled task could not run: “Morning news”: Coder could not be reached."]);
  x.s.failed(x.due().id, "Coder could not be reached."); assert.equal(x.said.length, 1); x.s.failed(x.due().id, "Sign in again."); assert.equal(x.said.length, 2);
  const r = x.due(); x.s.started(r.id, "local-1"); x.s.ended("local-1"); x.s.failed(x.due().id, "Sign in again."); assert.equal(x.said.length, 3); assert.equal(x.s.get("job").history[0].status, "failed"); assert.ok(x.at > DAY);
});
test("SNR2 one that broke off in its chat is told there, and Run now by the page: nothing here", () => {
  const x = rig(), r = x.due(); x.s.started(r.id, "local-1"); assert.equal(x.s.failed("local-1", "The AI could not be reached."), true); assert.deepEqual(x.said, []);
  x.s.runNow("job"); x.s.failed(x.runs.at(-1).id, "Coder could not be reached."); assert.deepEqual(x.said, []); assert.equal(x.s.failed("nobody", "x"), false);
});
