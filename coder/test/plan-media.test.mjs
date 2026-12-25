// MATE'S PICTURES AND VIDEOS ON THE PLAN (2026-12-25; src/plan-meter.mjs around src/gloopy-media.mjs): what one will cost is looked at before it is
// made, and counted once at its real cost. A stand-in for the AI's addresses; nothing is paid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeMedia, madeKey } from "../src/gloopy-media.mjs";
import { metered } from "../src/plan-meter.mjs";
import { account } from "../src/plan-ledger.mjs";
import { dollars, monthOf, PLAN } from "../src/plan-config.mjs";
import { mediaTools } from "../container/gloopy-media.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { planEnv, member } from "./plan-fakes.mjs";

const PIC = { do: "picture", prompt: "A fox" }, VID = { do: "video", prompt: "Waves", seconds: 6, size: "480p" }, WEEK = monthOf("pro") * PLAN.weekShare;
const J = (x, status = 200) => Response.json(x, { status });
async function on({ mode = "on", paid = true } = {}) {
  const env = planEnv(mode), bucket = bucketOf(), a = { asked: [], done: false };
  if (paid) await member(env);
  a.fetch = async (u, init = {}) => {
    a.asked.push(u);
    if (/\/images\//.test(u)) return J({ data: [{ b64_json: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==" }], usage: { cost_in_usd_ticks: dollars(0.04) } });
    if (/\/videos\/generations$/.test(u)) return J({ request_id: "req-1" });
    if (/\/videos\/req-1$/.test(u)) return J(a.fail ? { status: "failed" } : a.done ? { status: "done", video: { url: "https://vidgen.example/v.mp4", duration: 6, respect_moderation: true }, usage: { cost_in_usd_ticks: dollars(0.12) } } : { status: "pending" });
    return new Response(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42"), Buffer.alloc(100, 7)]));
  };
  const go = (b) => makeMedia(env, bucket, { uid: "u1", local: true }, b, { fetchFn: metered(env, "u1", { fetchFn: a.fetch, who: "media" }) });
  const burn = async (ticks) => { await account(env, "u1", "open", { id: "b", est: 1 }); await account(env, "u1", "close", { id: "b", ticks }); };
  const rec = () => env.PLAN_ACCOUNT.of("u1") || {}, used = () => (rec().month || {}).used || 0;
  return { env, bucket, a, go, burn, rec, used };
}

test("a picture is counted once at its real cost, under pictures and videos", async () => {
  const t = await on(); assert.equal((await t.go(PIC)).ok, true); assert.equal(t.used(), dollars(0.04)); assert.equal(Object.values(t.rec().days)[0].media, dollars(0.04)); assert.deepEqual(t.rec().open, {});
});
test("too little left: nothing is asked for, nothing counted, and Mate is told in plain words; many at once never go past", async () => {
  const t = await on(); await t.burn(WEEK - dollars(0.1)); const all = await Promise.all(Array.from({ length: 6 }, () => t.go(PIC))); assert.equal(all.filter((x) => x.ok).length, 2); assert.equal(t.a.asked.length, 2); assert.equal(all.find((x) => !x.ok).why, "plan");
  assert.equal(t.used(), WEEK - dollars(0.1) + dollars(0.08)); assert.equal(t.bucket.read(madeKey("u1")).picture, 2, "one not made is not one of the day's");
  const n = t.a.asked.length; assert.equal((await t.go(VID)).why, "plan"); assert.equal(t.a.asked.length, n);
  const kit = mediaTools({ ask: async () => ({ ok: false, why: "plan" }) }), out = await kit.run(kit.plan("create_image", { prompt: "x" }), { read: async () => ({}), sent: () => [], get: async () => null, save: async () => "", stopped: async () => false, wait: async () => {} });
  assert.match(JSON.stringify(out), /isn't enough of your plan left/);
});
test("a video holds its place until it is done, then counts what it cost, once; one that fails counts nothing", async () => {
  const t = await on(), v = await t.go(VID); assert.equal(v.waiting, true, JSON.stringify(v)); assert.equal(Object.keys(t.rec().open).length, 1); assert.equal(t.used(), 0); const look = { do: "video-look", id: v.id };
  assert.equal((await t.go(look)).waiting, true); assert.equal(Object.keys(t.rec().open).length, 1); t.a.done = true; await Promise.all([t.go(look), t.go(look)]); await t.go(look); assert.equal(t.used(), dollars(0.12)); assert.deepEqual(t.rec().open, {});
  const f = await on(), w = await f.go(VID); f.a.fail = true; assert.equal((await f.go({ do: "video-look", id: w.id })).ok, false); assert.equal(f.used(), 0); assert.deepEqual(f.rec().open, {});
});
test("no plan: none; switched off: as before, and nothing is counted", async () => {
  const t = await on({ paid: false }); assert.equal((await t.go(PIC)).why, "plan"); assert.equal(t.a.asked.length, 0);
  const o = await on({ mode: "off", paid: false }); assert.equal((await o.go(PIC)).ok, true); assert.equal(o.env.PLAN_ACCOUNT.calls, 0);
});
