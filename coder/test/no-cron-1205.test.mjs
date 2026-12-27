// THE EVERY-MINUTE TIMER IS THE ALERTS' ALONE (2026-12-27; src/alerts-clock.mjs). It was away from 2026-12-05, when everything it ran was cloud
// work that had stopped (test/stop-cloud-tasks-1205.test.mjs, test/stop-review-1205.test.mjs); that work is still not run by it. To
// stop it again the EMPTY list is needed: Cloudflare's Cron Triggers page says "If the crons property is an empty array then all
// the Cron Triggers are removed" and "If the triggers or crons property are undefined then the currently deploy Cron Triggers are left
// in-place".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { alertsMinute } from "../worker.js";
import { d1 } from "./fixtures/d1.mjs";
import { setMark } from "../src/alerts-db.mjs";
import { stripJsonc, testConfig, COPIES } from "../test-copy.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const RAW = read("../wrangler.jsonc");
const LIVE = JSON.parse(stripJsonc(RAW));
const FLOW = read("../../.github/workflows/deploy-coder.yml");

test("NC1 the settings have one timer, every minute, and the note says whose it is and how to stop it", () => {
  assert.deepEqual(LIVE.triggers, { crons: ["* * * * *"] }); assert.equal((stripJsonc(RAW).match(/"triggers"/g) || []).length, 1);
  const note = RAW.slice(RAW.indexOf("// THE ALERTS' TIMER"), RAW.indexOf("\"triggers\": {"));
  assert.match(note, /only to look at the alerts that are due/); assert.match(note, /To stop it: "crons": \[\], the empty list/); assert.match(note, /array then all the Cron Triggers are removed/);
});

test("NC2 both test copies have it too: their settings are made from the live ones", () => {
  for (const [which, copy] of Object.entries(COPIES)) assert.deepEqual(testConfig(LIVE, copy).triggers, LIVE.triggers, which);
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

test("NC4 without the alerts' database `scheduled` does nothing: no storage read or write, no call out, nothing left waiting, never throws", async () => {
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

test("NC5 the older every-minute work stays stopped and kept; the alerts' part is its own", () => {
  const src = read("../worker.js");
  assert.match(src, /export async function everyMinute\(env, ctx, \{ cloudPaused = false \} = \{\}\)/);
  assert.match(src, /async scheduled\(event, env, ctx\) \{\s+await everyMinute\(env, ctx, \{ cloudPaused: true \}\);\s+await alertsMinute\(env, ctx\)/);
  assert.match(src, /runReviewJobs\(/, "code review's run is still in the file, behind the pause");
  for (const f of ["../src/coder-review.mjs", "../src/coder-schedules.mjs", "../src/coder-mentions.mjs"]) assert.ok(read(f).length > 1000, f + " is kept");
  assert.match(read("../README.md"), /The timer is the alerts' alone/);
});

test("NC6 with the database: nothing while cloud chats are off; on, with nothing due, one question to it and nothing written", async () => {
  const db = d1(), lists = [], bucket = { get: async () => null, put: async () => { throw new Error("written"); }, list: async (o) => { lists.push(o.prefix); return { objects: [], truncated: false }; } }, env = { CODER_ON: "on", CODER_BUCKET: bucket, ALERTS_DB: db };
  await setMark(env, "moved"); db.log.length = 0;
  await worker.scheduled({}, env, { waitUntil() {} }); assert.equal(db.log.length, 0);
  Object.assign(env, { GLOOPY_ON: "on", GLOOPY_HOST_URL: "https://host.example.com", GLOOPY_HOST_SECRET: "test-only-secret-".repeat(3), GLOOPY_USERS: "everyone" });
  assert.ok(await alertsMinute(env, { waitUntil() {} })); assert.equal(db.log.length, 1); assert.deepEqual(lists, ["coder/alerts-kept/"]);
});
