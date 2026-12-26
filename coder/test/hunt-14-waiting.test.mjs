// WHAT WAITS FOR ROOM: work handed to another Mate is kept while no more can be done now, and Add on a full Schedule says one clean sentence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { keepHands, movePerson } from "../src/mate-groups.mjs";
import { keepRoutine, answerRoutine } from "../src/mate-routines.mjs";
import { changeSchedules, addSchedule } from "../src/gloopy-schedules.mjs";

const who = { id: "u1", email: "me@x.y" }, now = Date.now();

test("a hand-over refused for want of room goes out when there is some; one refused for good is let go", async () => {
  for (const [first, sent] of [[402, 2], [400, 1]]) {
    const b = bucketOf(), mates = [{ id: "gloopy-main", name: "Ana" }, { id: "gloopy-bbbbbbbbbbbb", name: "Bea" }]; let status = first, asked = 0;
    await b.put("coder/u1/gloopy-bbbbbbbbbbbb/meta.json", JSON.stringify({ id: "gloopy-bbbbbbbbbbbb", status: "idle" }));
    const coder = async () => { asked++; return new Response(JSON.stringify({ project: { turn: 1 } }), { status }); };
    assert.equal(await keepHands(b, who, { id: "gloopy-main" }, "Ana", "root", [{ to: "gloopy-bbbbbbbbbbbb", ask: "Book the room." }], mates, now), 1);
    assert.equal(await movePerson(b, coder, who, mates), first === 402); status = 200; await movePerson(b, coder, who, mates); assert.equal(asked, sent, String(first));
  }
});

test("Add on a Mate that has 50 schedules: one sentence, and the card can still be used", async () => {
  const b = bucketOf(), spec = (i) => ({ name: "N" + i, task: "Look at " + i, tz: "UTC", every: "day", time: "09:00" });
  await changeSchedules(b, "u1", who.email, (d) => { for (let i = 0; i < 50; i++) addSchedule(d, spec(i), now); });
  assert.equal(await keepRoutine(b, "u1", "gloopy-main", { id: "rabcdefghij", ...spec("sales") }, now), true);
  for (let i = 0; i < 2; i++) { const r = await answerRoutine(b, who, { id: "rabcdefghij", do: "add" }, now); assert.deepEqual([r.status, r.body.error], [409, "Mate has 50 schedules already. Delete one first."]); }
});
