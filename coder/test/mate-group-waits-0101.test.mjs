// A GROUP SAYS WHO STILL WAITS FOR THE PERSON (2027-01-01; src/mate-groups.mjs): a member's card that closed in its own chat without an answer
// (another message there, a changed permission) went on as "needs your OK" in the group and in the list, for good. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, say } from "./fixtures/mate-rig.mjs";

const bash = (id) => ({ id, type: "function", function: { name: "bash", arguments: JSON.stringify({ command: "echo hi" }) } });
const quiet = async (r, at) => { for (let i = 0; i < 200; i++) { const x = await r.json(at); if (!x.group.now && !x.group.queue.length) return x.group; await new Promise((ok) => setTimeout(ok, 25)); } throw new Error("never quiet"); };

for (const [how, close] of [
  ["another message in its chat", (r, id) => r.send(id, "Forget it. What's the weather?")],
  ["a changed permission", (r) => r.perms({ t_bash: "allow" })],
]) test("a card that closed with " + how + " no longer waits in the group", { timeout: 60_000 }, async () => {
  const r = await rig(); try {
    await r.json("gloopy"); const ids = []; for (const [name, job] of [["Rosa", "Flights"], ["Money", "Spending"]]) ids.push((await r.json("gloopy/chats", { method: "POST", body: { name, job } })).project.id);
    const at = "gloopy/groups/" + (await r.json("gloopy/groups", { method: "POST", body: { name: "Trip", members: ids } })).group.id, needs = async () => (await r.json("gloopy/groups")).groups[0].needs; let n = 0;
    await r.perms({ t_bash: "ask" });
    r.answer = (q) => (!(q.tools || []).length ? say('{"decision":"allow","kind":"none","why":""}') : ++n === 1 ? say("", [bash("b1")]) : say("Something else."));
    await r.json(at + "/message", { method: "POST", body: { text: "@Rosa book the flight" } });
    // (Said at the very answer that says it is quiet: the page asks no more after it.)
    let g = await quiet(r, at); assert.equal(g.waits[ids[0]], "approval"); assert.equal(await needs(), "Rosa"); assert.ok(r.meta(ids[0]).pending);
    await close(r, ids[0]); await r.settle();
    assert.equal(r.meta(ids[0]).pending, null); g = await quiet(r, at); assert.deepEqual(g.waits, {}); assert.equal(await needs(), "");
  } finally { r.stop(); }
});
