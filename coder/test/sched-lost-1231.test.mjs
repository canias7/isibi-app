// NOTHING IS LOST WHEN A CHAT'S TIMER AND SOMEBODY ELSE WRITE AT THE SAME MOMENT (2026-12-31; src/coder-schedules.mjs note, writeCrons). No AI call, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { runCoderCrons, readCrons, writeCrons } from "../src/coder-schedules.mjs";
import { checkCron } from "../container/coder-schedule.mjs";

const NOW = Date.UTC(2026, 11, 31, 8), U = "u1", ME = "me@x.y", CHAT = "c1", at = "coder/u1/c1/";
const cron = (s, recurring, now = NOW) => checkCron({ prompt: s, cron: "7 9 * * *", recurring }, now);
/** `f` once, right after the first `how` of `key`. */
const after = (b, how, key, f) => { const real = b[how].bind(b); let done = false; b[how] = async (k, ...a) => { const x = await real(k, ...a); if (k === key && !done) { done = true; await f(); } return x; }; return () => done; };

test("SL1 the chat is told of a skipped timer while a message is being written there: both are in it", async () => {
  const b = bucketOf(), one = cron("remind me", false), due = one.fire ?? one.next;
  await b.put(at + "meta.json", JSON.stringify({ id: CHAT, status: "idle", archived: true })); await b.put(at + "events.json", JSON.stringify([{ at: 1, type: "user", text: "hello" }]));
  await writeCrons(b, U, ME, CHAT, Object.assign(await readCrons(b, U, CHAT), { items: [one] }));
  const done = after(b, "get", at + "events.json", async () => { const ev = b.read(at + "events.json"); await b.put(at + "events.json", JSON.stringify([...ev, { at: 2, type: "user", text: "and this" }])); });
  await runCoderCrons({ CODER_BUCKET: b }, { coder: async () => { throw new Error("nothing runs"); } }, due + 1000); assert.ok(done());
  assert.deepEqual(b.read(at + "events.json").map((e) => e.type), ["user", "user", "note"]); assert.equal((await readCrons(b, U, CHAT)).items.length, 0);
});

test("SL2 a chat's last timer goes while a new one is set: the new one is there, with its time", async () => {
  const b = bucketOf(), old = cron("old", true); await writeCrons(b, U, ME, CHAT, Object.assign(await readCrons(b, U, CHAT), { items: [old] }));
  const d = await readCrons(b, U, CHAT); d.items = []; let made;
  const done = after(b, "put", at + "crons.json", async () => { const x = await readCrons(b, U, CHAT); made = cron("new", true); x.items.push(made); await writeCrons(b, U, ME, CHAT, x); });
  await writeCrons(b, U, ME, CHAT, d); assert.ok(done());
  assert.deepEqual((await readCrons(b, U, CHAT)).items.map((x) => x.prompt), ["new"]); assert.equal((b.read("coder/cron-due/u1/c1.json") || {}).next, made.fire ?? made.next);
});
