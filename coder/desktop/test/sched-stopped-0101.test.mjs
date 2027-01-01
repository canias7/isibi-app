// A RUN THE PERSON STOPPED (2027-01-01; scheduled.js ended): kept as cancelled, not as one that was done; and the app passes it on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const S = createRequire(import.meta.url)("../scheduled.js"), read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("SST1 stopped: cancelled, with what it skipped; else as before; the next run starts", () => {
  const top = mkdtempSync(join(tmpdir(), "sst-")), runs = [], s = S.makeScheduled({ dataFile: join(top, "d.json"), home: top, isTrusted: () => true, notify: () => {}, deliver: (r) => { runs.push(r); return true; } });
  s.create({ name: "job", prompt: "Do", folder: top, mode: "auto", schedule: { kind: "daily", time: "09:00" } }); const go = (...a) => { s.runNow("job"); const r = runs.at(-1); s.started(r.id, "local-" + runs.length); s.ended("local-" + runs.length, ...a); return s.get("job").history[0]; };
  assert.equal(go([], true).status, "cancelled"); const h = go(["Bash: git push"], true); assert.deepEqual([h.status, h.skippedAsks], ["cancelled", ["Bash: git push"]]); assert.equal(go([]).status, "started"); assert.equal(go().status, "started"); assert.equal(runs.length, 4);
  assert.equal(JSON.parse(readFileSync(join(top, "d.json"), "utf8")).tasks[0].history.at(-1).status, "cancelled");
});
test("SST2 the app hands it from the page to the task", () => { assert.match(read("preload.js"), /"sched:ended", \{[^}]*stopped: !!o && o\.stopped === true \}/); assert.match(read("main.js"), /sc\(\)\.ended\([^\n]*!!o && o\.stopped === true\)/); });
