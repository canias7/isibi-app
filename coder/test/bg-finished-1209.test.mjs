// LIVE 2026-12-09 (gofarther.dev desktop, local chat): a background command that ended in its first second (job1, exit 127)
// never showed in the Background tasks panel's Finished section: it was listed already ended, and only jobEnded added rows
// there. Both "ended at start" paths now go through jobEndedAtStart, which lists it as finished.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const S = await import("../container/server.mjs");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");

test("a background command that ended at start is listed under Finished, failed, with who started it", () => {
  const at = Date.now();
  S.jobEndedAtStart("ended:p-bgf:job1", { project: "p-bgf", id: "job1", pid: "ended:p-bgf:job1", command: "ping -c 3 x\nmore", desc: "Ping", by: "helper h1", at, end: { code: 127, why: "exit", at }, stopping: "" });
  try {
    const f = S.finishedOf("p-bgf");
    assert.equal(f.length, 1);
    assert.deepEqual([f[0].id, f[0].ended, f[0].command, f[0].by, f[0].monitor], ["job1", "failed", "ping -c 3 x", "helper h1", false]);
    assert.ok(S.JOBS.has("ended:p-bgf:job1"), "still kept so Coder is told it ended");
    // Not running any more.
    assert.equal(S.jobsOf("p-bgf").length, 0);
  } finally { S.JOBS.delete("ended:p-bgf:job1"); }
  // One that exited 0 is completed.
  S.jobEndedAtStart("ended:p-bgf:job2", { project: "p-bgf", id: "job2", command: "true", desc: "", at, end: { code: 0, why: "exit", at }, stopping: "" });
  S.JOBS.delete("ended:p-bgf:job2");
  assert.equal(S.finishedOf("p-bgf")[0].ended, "completed");
});

test("no job is set up as already ended without being listed as finished", () => {
  assert.deepEqual(server.split("\n").filter((l) => /JOBS\.set\(/.test(l) && /end: \{ code/.test(l)), []);
  assert.equal((server.match(/ jobEndedAtStart\(key2?, \{/g) || []).length, 2);
});
