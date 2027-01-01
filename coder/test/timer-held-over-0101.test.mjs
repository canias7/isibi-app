// A CLOUD CHAT'S TIMED PROMPT THAT WAITED FOR THE PLAN'S LIMIT, THEN WAS STOPPED (2027-01-01; src/coder-schedules.mjs runCronDue): that wait is over. It was
// kept with the chat, so the next one that waited was never said, and one that could not start was tried every minute without an end. No AI call, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/cloud-rig.mjs";
import { cronState, cronTool, cronResult } from "../container/coder-schedule.mjs";
import { applyCronTurn, readCrons, runCoderCrons } from "../src/coder-schedules.mjs";

const NOW = Date.UTC(2027, 0, 1, 8), MIN = 60_000, HOUR = 60 * MIN;
async function chat(answer) {
  const b = bucketOf(), x = { b, env: { CODER_BUCKET: b }, answer, asked: 0 };
  await b.put("coder/u1/chat-1/meta.json", JSON.stringify({ id: "chat-1", status: "idle" }));
  x.ask = async (args, at) => { const st = cronState({ zone: "UTC" }); assert.match(cronTool(st, "cron_create", args, at), /^Scheduled /); await applyCronTurn(x.env, b, "u1", "u1@x.y", "chat-1", cronResult(st), "", at); return (await readCrons(b, "u1", "chat-1")).items.at(-1); };
  x.stop = async (id, at) => applyCronTurn(x.env, b, "u1", "u1@x.y", "chat-1", { cronRemovals: [id] }, "", at);
  x.go = async (from, min) => { for (let i = 0; i <= min; i++) await runCoderCrons(x.env, { coder: async (q) => { x.asked += q.method === "POST"; return x.answer(); } }, from + i * MIN); };
  x.said = async (re) => JSON.parse(await (await b.get("coder/u1/chat-1/events.json")).text()).filter((e) => re.test(e.text || "")).length;
  return x;
}
const full = () => Response.json({ error: "You used all of your plan." }, { status: 402 });

test("TH1 the next one that waits for the plan is said again; one that goes on waiting is said once", async () => {
  const x = await chat(full), a = await x.ask({ cron: "3 9 1 1 *", prompt: "look", recurring: false }, NOW); await x.go(NOW + HOUR, 120); assert.equal(await x.said(/^Paused scheduled task/), 1);
  await x.stop(a.id, NOW + 4 * HOUR); const c = await x.ask({ cron: "3 15 1 1 *", prompt: "look again", recurring: false }, NOW + 5 * HOUR); await x.go(NOW + 7 * HOUR, 90);
  assert.equal(await x.said(new RegExp("^Paused scheduled task " + c.id)), 1); assert.equal(await x.said(/^Paused scheduled task/), 2);
  x.answer = () => Response.json({ ok: true }); const was = x.asked; await x.go(NOW + 9 * HOUR, 5); assert.equal(x.asked, was + 1, "it runs once, when it can");
});
test("TH2 after such a wait, one that can't start is given up with a word, as any other", async () => {
  const x = await chat(full), a = await x.ask({ cron: "3 9 1 1 *", prompt: "look", recurring: false }, NOW); await x.go(NOW + HOUR, 10); await x.stop(a.id, NOW + 2 * HOUR);
  x.answer = () => Response.json({ error: "no" }, { status: 503 }); await x.ask({ cron: "3 15 1 1 *", prompt: "look again", recurring: false }, NOW + 5 * HOUR); await x.go(NOW + 7 * HOUR, 120);
  assert.equal(await x.said(/^Skipped scheduled task .*could not start/), 1); assert.equal((await readCrons(x.b, "u1", "chat-1")).items.length, 0);
});
