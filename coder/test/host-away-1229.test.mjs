// THE CLOUD'S COMPUTER GONE QUIET (2026-12-29, src/host-away.mjs): one email to Coder's makers, one when it is back, and nothing at all, not one
// read, where that email isn't set up.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { hostAwayMinute, AWAY_KEY, AWAY_MS, MAILS_A_DAY } from "../src/host-away.mjs";
import { TICK_KEY } from "../src/gloopy-cloud.mjs";
import { bucketOf, SECRET } from "./fixtures/cloud-rig.mjs";

const T = Date.UTC(2026, 11, 29, 10), MIN = 60_000;
function rig({ fail = null } = {}) {
  const r = { mails: [], fail, bucket: bucketOf() };
  r.env = { CODER_ON: "on", CODER_BUCKET: r.bucket, CODER_CLOUD_ON: "on", GLOOPY_HOST_URL: "https://host.example.com", GLOOPY_HOST_SECRET: SECRET, CODER_CLOUD_USERS: "everyone", FEEDBACK_EMAIL_TO: "me@example.com", FEEDBACK_EMAIL_FROM: "coder@alerts.example.com",
    FEEDBACK_EMAIL: { send: async (m) => { if (r.fail) throw Object.assign(new Error("x"), { code: r.fail }); r.mails.push(m); } } };
  r.tick = (at) => r.bucket.put(TICK_KEY, JSON.stringify({ at, back: at }));
  r.look = (now) => hostAwayMinute(r.env, { now });
  return r;
}
test("HA1 off for over 15 minutes: one email however many looks and at the same moment; back: one more; then off again counts anew", async () => {
  const r = rig(); assert.equal(await r.look(T), "", "never there yet"); await r.tick(T);
  assert.equal(await r.look(T + AWAY_MS - 1), "");
  const both = await Promise.all([r.look(T + AWAY_MS + 1), r.look(T + AWAY_MS + 1)]); assert.deepEqual(both.sort(), ["", "away"]);
  assert.equal(await r.look(T + 60 * MIN), ""); assert.equal(r.mails.length, 1);
  assert.match(r.mails[0].subject, /The cloud is off/); assert.match(r.mails[0].text, /last heard 15 minutes ago \(2026-12-29 10:00 UTC\)/); assert.match(r.mails[0].text, /sudo gloopy-host health/);
  await r.tick(T + 120 * MIN); assert.equal(await r.look(T + 121 * MIN), "back"); assert.equal(await r.look(T + 122 * MIN), ""); assert.match(r.mails[1].text, /away for about 2 hours/);
  assert.equal(await r.look(T + 140 * MIN), "away"); assert.equal(r.mails.length, 3);
});
test("HA2 an email that did not go is tried again a minute later; at most six a day", async () => {
  const r = rig({ fail: "E_DOWN" }); await r.tick(T); assert.equal(await r.look(T + 20 * MIN), ""); r.fail = null; assert.equal(await r.look(T + 21 * MIN), "away");
  for (let i = 1; i < 10; i++) { await r.tick(T + i * 40 * MIN); await r.look(T + i * 40 * MIN + MIN); await r.look(T + i * 40 * MIN + 20 * MIN); }
  assert.equal(r.mails.length, MAILS_A_DAY);
});
test("HA3 without the email, or with the cloud off, not one read; the Worker's timer asks it", async () => {
  const no = new Proxy({}, { get: (_, k) => { throw new Error("used: " + String(k)); } }), r = rig();
  for (const off of [{ FEEDBACK_EMAIL: undefined }, { FEEDBACK_EMAIL_TO: "" }, { CODER_CLOUD_ON: "" }, { CODER_ON: "off" }]) assert.equal(await hostAwayMinute({ ...r.env, CODER_BUCKET: no, ...off }, { now: T }), "");
  await r.tick(Date.now() - 60 * MIN); await worker.scheduled({}, r.env, { waitUntil() {} }); assert.equal(r.mails.length, 1); assert.ok(r.bucket.read(AWAY_KEY).told);
});
