// AN ALERT'S RUN THE PERSON STOPPED (2027-01-01; src/coder-alerts.mjs coderOver): its row said "Failed", and when its chat was stopped or deleted
// while it waited for an answer, "Started" for good. Now Cancelled, as a cloud task's. Nothing is told: they did it. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsRig, sleep } from "./fixtures/alerts-rig.mjs";
import { say } from "./fixtures/cloud-rig.mjs";

const ask = () => say("", [{ id: "q1", type: "function", function: { name: "ask_user", arguments: JSON.stringify({ questions: [{ question: "Which one?", header: "Pick", options: [{ label: "A", description: "a" }, { label: "B", description: "b" }] }] }) } }]);
const row = async (r) => (await r.alerts())[0].runs[0].state, until = async (r, f, m) => { for (let i = 0; i < 120; i++) { if (await f()) return; await sleep(60); await r.tick(); } assert.fail(m); };
async function begun(asks) {
  const r = await alertsRig({ app: { parkMs: 300 } }); r.answer = (q) => ((q.tools || []).length ? (asks ? ask() : say("Reviewed it.")) : say('{"decision":"allow","kind":"none","why":""}')); if (!asks) r.hold = () => true;
  assert.equal((await r.make()).status, 200); await r.g.hook("pull_request", r.opened(), { id: "d1" }); const chat = () => (r.chats()[0] || {}).id;
  await until(r, () => chat() && (asks ? (r.meta(chat()) || {}).parked : r.gates.length), "it runs"); return { r, id: chat() };
}
const calm = (r) => r.told().then((l) => assert.deepEqual(l.filter((n) => /finish|done|Reviewed/i.test(n.body)), []));

test("AST1 Stop while it works: cancelled, and nothing is told", async () => { const { r, id } = await begun(false); try { await r.json("projects/" + id + "/stop", { method: "POST", body: {} }); r.open(); await until(r, async () => (await row(r)) !== "started", "its row is settled"); assert.equal(await row(r), "cancelled"); await calm(r); } finally { r.stop(); } });
test("AST2 Stop while it waits for an answer: cancelled, not started for good", async () => { const { r, id } = await begun(true); try { assert.equal((await r.json("projects/" + id + "/stop", { method: "POST", body: {} })).status, 200); assert.equal(await row(r), "cancelled"); await calm(r); } finally { r.stop(); } });
test("AST3 its chat deleted while it waits: cancelled; deleted after it was done: done", async () => {
  { const { r, id } = await begun(true); try { assert.equal((await r.json("projects/" + id, { method: "DELETE" })).status, 200); assert.equal(await row(r), "cancelled"); await calm(r); } finally { r.stop(); } }
  const { r, id } = await begun(false); try { r.open(); await until(r, async () => (await row(r)) === "done", "done"); await r.json("projects/" + id, { method: "DELETE" }); assert.equal(await row(r), "done"); } finally { r.stop(); }
});
