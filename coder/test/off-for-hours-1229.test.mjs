// THE COMPUTER OFF FOR HOURS OR DAYS (2026-12-29): a job it had is ended in the chat when it is back, however long that took; a chat's
// repeating prompt runs once after it, one run waits for a machine and not one for each time, and a run sent twice runs once.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as coder from "./fixtures/cloud-rig.mjs";
import * as mate from "./fixtures/mate-rig.mjs";
import { GLOOPY_ID } from "../src/coder-routes.mjs";
import { WATCH_PREFIX, WATCH_MAX_MS, WATCH_LAST_MS, runWatchedJobs, watchJob } from "../src/coder-watch.mjs";
import { writeCrons } from "../src/coder-schedules.mjs";

// The clock of this file starts a minute after a five-minute mark, wherever the real one is: a time that comes during a test is a run of its own.
const RealDate = Date, FIVE = 5 * 60_000, ahead = (FIVE + 60_000 - (RealDate.now() % FIVE)) % FIVE;
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + ahead); } static now() { return RealDate.now() + ahead; } };

const { sleep } = coder, HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
const watched = (r) => [...r.bucket.m.keys()].filter((k) => k.startsWith(WATCH_PREFIX));
test("OH1 a power cut in the middle of a job, and three hours off: the job is ended and said at the first minute back", async () => {
  const r = await mate.rig();
  try {
    await r.go("gloopy"); r.hold = () => true; await r.send(GLOOPY_ID, "a long job"); await r.gate(); r.up = false;
    const back = async (k, f) => { const x = r.bucket.read(k); f(x); await r.bucket.put(k, JSON.stringify(x)); };
    await back("coder/u1/" + GLOOPY_ID + "/meta.json", (m) => { m.at -= 3 * HOUR; if (m.startAt) m.startAt -= 3 * HOUR; });
    for (const k of watched(r)) await back(k, (w) => { w.at -= 3 * HOUR; });
    await r.crash({ whole: true }); r.up = true; await r.tick();
    assert.equal(r.meta(GLOOPY_ID).status, "idle"); assert.match(r.events(GLOOPY_ID).at(-1).text, /so this job (ended here|was ended)\. What it did so far is kept/); assert.equal(watched(r).length, 0);
  } finally { r.stop(); }
});
test("OH2 a job past its time: asked once more; still working, it leaves the list; no answer, it stays, for a week at most", async () => {
  const bucket = coder.bucketOf(), now = Date.now(), job = { uid: "u1", email: "me@x.y", id: "chat-a", turn: 1 }; let says = null;
  const go = (at) => runWatchedJobs({ CODER_BUCKET: bucket }, { coder: async () => says }, at);
  await watchJob(bucket, job, now);
  await go(now + WATCH_MAX_MS + 1); assert.equal(bucket.m.size, 1);
  says = Response.json({ running: true, project: { status: "running", turn: 1 } }); await go(now + WATCH_MAX_MS + 1); assert.equal(bucket.m.size, 0);
  says = null; await watchJob(bucket, job, now); await go(now + WATCH_LAST_MS + 1); assert.equal(bucket.m.size, 0);
});
const five = (over = {}) => ({ id: "c1abcdef", cron: "*/5 * * * *", prompt: "check the news", recurring: true, at: Date.now() - 4 * DAY, next: Date.now() - 3 * DAY, expires: Date.now() + 20 * DAY, ...over });
test("OH3 a prompt for every five minutes, after three days off, runs once", async () => {
  const r = await coder.rig();
  try {
    const id = await r.scratch(); await writeCrons(r.bucket, "u1", "me@x.y", id, { items: [five()], wake: null });
    await Promise.all([r.tick(), r.tick()]); await r.settle(); await r.tick(); await r.settle();
    assert.equal(r.seen.length, 1); assert.ok(r.bucket.read("coder/u1/" + id + "/crons.json").items[0].next > Date.now());
  } finally { r.stop(); }
});
test("OH4 no machine free: one run of a prompt waits, not one for each of its times", async () => {
  const r = await coder.rig({ over: { totalMemoryMb: 16384 } });
  try {
    const a = await r.scratch(), b = await r.scratch("u2"); r.hold = (x) => x === a; await r.send(a, "a long one"); await r.gate();
    for (let i = 0; i < 3; i++) { await writeCrons(r.bucket, "u2", "two@x.y", b, { items: [five({ next: Date.now() - 1000 - i })], wake: null }); await r.tick(); await sleep(20); }
    assert.equal(r.queue(b, "u2").length, 1);
  } finally { r.stop(); }
});
test("OH5 a run started, and the tick cut off before it was noted: the next tick doesn't start it again", async () => {
  const r = await coder.rig();
  try {
    const id = await r.scratch(), c = five({ next: Date.now() - 1000 }); await writeCrons(r.bucket, "u1", "me@x.y", id, { items: [c], wake: null });
    await r.tick(); await r.settle(); assert.equal(r.seen.length, 1);
    await writeCrons(r.bucket, "u1", "me@x.y", id, { items: [c], wake: null }); await r.tick(); await r.settle();
    assert.equal(r.seen.length, 1); assert.ok(r.bucket.read("coder/u1/" + id + "/crons.json").items[0].next > Date.now());
  } finally { r.stop(); }
});
test("OH6 what is left in a chat's queue without the chat being in the line holds no schedule up", async () => {
  const r = await coder.rig();
  try {
    const id = await r.scratch(); await r.bucket.put("coder/u1/" + id + "/queue.json", JSON.stringify([{ qid: "q-left-over-1", text: "left over", at: Date.now() }]));
    await writeCrons(r.bucket, "u1", "me@x.y", id, { items: [five({ next: Date.now() - 1000 })], wake: null });
    await r.tick(); await r.settle(); assert.ok(r.seen.length >= 1);
  } finally { r.stop(); }
});
