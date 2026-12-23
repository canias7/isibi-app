// THE EVERY-MINUTE TIMER IS REMOVED (owner, 2026-12-05: "that is what we had for cloud"). Everything it ran was cloud
// work, stopped on 2026-12-03 and 2026-12-05 (test/stop-cloud-tasks-1205.test.mjs, test/stop-review-1205.test.mjs), so each
// tick did nothing. The settings now say "triggers": { "crons": [] }: the EMPTY list is the form that takes the schedule
// off Cloudflare on the next deploy. Leaving "triggers" out would NOT: Cloudflare's Cron Triggers page says "If the crons
// property is an empty array then all the Cron Triggers are removed" and "If the triggers or crons property are undefined
// then the currently deploy Cron Triggers are left in-place"; Wrangler's configuration page says "To disable a Cron
// Trigger, set crons = []. Commenting out the crons key will not disable a Cron Trigger." (Wrangler 4.107.0, the version
// the deploy uses, sends the list to Cloudflare only when it is there: an empty list replaces the old schedule with none.)
// `scheduled` stays in worker.js, doing nothing, for a tick during a rollout or after a rollback.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";
import { stripJsonc, testConfig, COPIES } from "../test-copy.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const RAW = read("../wrangler.jsonc");
const LIVE = JSON.parse(stripJsonc(RAW));
const FLOW = read("../../.github/workflows/deploy-coder.yml");

test("NC1 the settings have no schedule, in the form that unschedules: \"triggers\": { \"crons\": [] }, not a missing key", () => {
  assert.ok(Object.hasOwn(LIVE, "triggers"), "\"triggers\" is there: without it a deploy leaves the old schedule running");
  assert.deepEqual(LIVE.triggers, { crons: [] });
  assert.ok(Array.isArray(LIVE.triggers.crons) && LIVE.triggers.crons.length === 0);
  // Once, as real settings (not only in a comment), and no schedule anywhere outside comments.
  assert.equal((stripJsonc(RAW).match(/"triggers"/g) || []).length, 1);
  assert.doesNotMatch(stripJsonc(RAW), /\* \* \* \* \*/);
  // The note beside it says why the empty list must stay and how to bring the timer back.
  const note = RAW.slice(RAW.indexOf("// NO TIMER"), RAW.indexOf("\"triggers\": {"));
  assert.match(note, /2026-12-05/);
  assert.match(note, /empty\s+(\/\/ )?array then all the Cron Triggers are removed/);
  assert.match(note, /To bring the timer back: "crons": \["\* \* \* \* \*"\]/);
});

test("NC2 both test copies get the same empty list (their settings are made from the live ones), so every deploy target ends up without a timer", () => {
  for (const [which, copy] of Object.entries(COPIES)) assert.deepEqual(testConfig(LIVE, copy).triggers, { crons: [] }, which);
  // A copy's settings are written as JSON: the empty list is still there, written out.
  assert.match(JSON.stringify(testConfig(LIVE, COPIES.test)), /"triggers":\{"crons":\[\]\}/);
});

test("NC3 the deploy does not put a schedule back: one Wrangler version (4.x), no --triggers or --schedule flag, the copies made by test-copy.mjs", () => {
  const versions = [...FLOW.matchAll(/wrangler@(\d+\.\d+\.\d+)/g)].map((m) => m[1]).concat([...FLOW.matchAll(/wranglerVersion: "(\d+\.\d+\.\d+)"/g)].map((m) => m[1]));
  assert.ok(versions.length >= 3, "the live deploy, the copy's deploy and its keys");
  assert.deepEqual([...new Set(versions)], ["4.107.0"]);
  assert.doesNotMatch(FLOW, /--triggers|--schedule|--cron/, "a flag on the command would win over the settings");
  assert.match(FLOW, /run: node test-copy\.mjs "\$COPY"/);
  assert.match(FLOW, /^\s+npx --yes wrangler@4\.107\.0 deploy\n/m);
  assert.doesNotMatch(read("../package.json"), /--triggers|--schedule/);
});

test("NC4 `scheduled` is still there and does nothing: no storage read or write, no call out, nothing left waiting, never throws", async () => {
  assert.equal(typeof worker.scheduled, "function");
  const touched = [];
  // Storage and the rest of the Worker's bindings that fail on ANY use: a tick must not reach for them.
  const tripwire = (name) => new Proxy({}, { get: (_, k) => { touched.push(name + "." + String(k)); throw new Error(name + " was used"); } });
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p), passThroughOnException: () => { touched.push("ctx.passThroughOnException"); } };
  const calls = [], real = globalThis.fetch;
  globalThis.fetch = async (u) => { calls.push(String(u && u.url ? u.url : u)); return new Response("{}"); };
  try {
    for (const env of [
      { CODER_ON: "on", CODER_BUCKET: tripwire("CODER_BUCKET"), AI: tripwire("AI"), ASSETS: tripwire("ASSETS") },
      { CODER_ON: "off", CODER_BUCKET: tripwire("CODER_BUCKET") },
      {},
    ]) {
      for (const event of [{ cron: "* * * * *", scheduledTime: Date.UTC(2026, 11, 5, 12, 0, 0) }, {}, undefined]) {
        assert.equal(await worker.scheduled(event, env, ctx), undefined);
      }
    }
  } finally { globalThis.fetch = real; }
  assert.deepEqual(touched, [], "no binding touched");
  assert.deepEqual(calls, [], "no call left the server");
  assert.deepEqual(waits, [], "nothing left running after the tick");
});

test("NC5 the stopped code is kept, and the notes say how to bring the timer back", () => {
  const src = read("../worker.js");
  assert.match(src, /export async function everyMinute\(env, ctx, \{ cloudPaused = false \} = \{\}\)/);
  assert.match(src, /async scheduled\(event, env, ctx\) \{\s+await everyMinute\(env, ctx, \{ cloudPaused: true \}\);\s+\}/);
  assert.match(src, /runReviewJobs\(/, "code review's run is still in the file, behind the pause");
  const note = src.slice(src.indexOf("WHAT THE EVERY-MINUTE TIMER DOES"), src.indexOf("export async function everyMinute("));
  assert.match(note, /THE TIMER ITSELF WAS REMOVED ON 2026-12-05/);
  assert.match(note, /"triggers": \{ "crons": \[\] \}/);
  assert.match(note, /To bring the timer back: put\s+\* "crons": \["\* \* \* \* \*"\] in wrangler\.jsonc and deploy/);
  for (const f of ["../src/coder-review.mjs", "../src/coder-schedules.mjs", "../src/coder-mentions.mjs"]) assert.ok(read(f).length > 1000, f + " is kept");
  assert.match(read("../README.md"), /the timer was removed the same day: `"triggers": \{ "crons": \[\] \}`/);
});
