// WORK HANDED TO A MATE THAT CAN'T BEGIN YET (2026-12-29, src/mate-groups.mjs): it waits while that Mate waits for the person, and one that is let go is
// said in the chat. The real Worker with a pretend computer. No network, no AI call.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { movePerson, keepHands } from "../src/mate-groups.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { place, WHO } from "./fixtures/mate-apps.mjs";

const HOUR = 3600_000, ASK = "Send Bob the December invoice";
async function two() {
  const r = await place(), made = async (name) => (await r.json("gloopy/chats", { name, job: "" })).project.id, A = await made("Anna"), B = await made("Bill");
  const coder = async (req, who) => r.off && /\/message$/.test(new URL(req.url).pathname) ? Response.json(r.off, { status: r.off.status }) : handleCoder(req, r.env, {}, { ...r.deps, authUser: async () => who });
  r.move = async () => movePerson(r.b, coder, WHO, (await r.json("gloopy/chats")).chats);
  r.hands = () => (r.b.read("coder/u1/gloopy/hands.json") || { items: [] }).items.length;
  r.hand = async (ask = ASK) => { await r.send("Ask Bill", {}, A); await r.end({ handOvers: [{ to: B, name: "Bill", ask }] }, [], A); };
  let n = 0; r.keep = (ask = ASK) => keepHands(r.b, WHO, { id: A }, "Anna", "root" + n++, [{ to: B, ask }], [{ id: A, name: "Anna" }, { id: B, name: "Bill" }]);
  r.notes = (id) => r.events(id).filter((e) => e.type === "note").map((e) => e.text); r.got = () => r.jobs.some((j) => String(j.text).includes(ASK));
  return { r, A, B };
}
const later = (h) => mock.timers.setTime(Date.now() + h * HOUR);
const timed = (name, f) => test(name, async () => { mock.timers.enable({ apis: ["Date"], now: Date.now() }); try { await f(); } finally { mock.timers.reset(); } });

timed("HW1 it waits as long as that Mate's card does, and goes once the card is answered", async () => {
  const { r, A, B } = await two(); await r.send("mail Ana", {}, B); await r.card("b1", "Gmail: send_email", { to: "ana@x.y" }, B);
  await r.hand(); await r.move(); assert.equal(r.hands(), 1); for (let i = 0; i < 3; i++) { later(25); await r.move(); }
  assert.equal(r.hands(), 1, "three days later it is still there"); assert.equal(r.got(), false); assert.deepEqual([...r.notes(A), ...r.notes(B)], []);
  const p = await r.press("b1", "deny", {}, B); assert.equal(p.status, 200); await r.send(p.said, { card: true }, B); await r.end({}, [], B); await r.move();
  assert.equal(r.got(), true); assert.equal(r.hands(), 0);
});
timed("HW2 free but unable to begin for a day, or refused, or its Mate deleted: let go, and said in both chats", async () => {
  const { r, A, B } = await two(); await r.keep(); r.off = { status: 503, waiting: true, error: "The computer for Mates is off." };
  await r.move(); later(23); await r.move(); assert.equal(r.hands(), 1); later(2); await r.move(); assert.equal(r.hands(), 0);
  const said = "What Anna handed to Bill was not done: “" + ASK + "”. Bill could not begin for a day: The computer for Mates is off. Ask again if you still want it.";
  assert.deepEqual(r.notes(A), [said]); assert.deepEqual(r.notes(B), [said]); await r.move(); assert.equal(r.notes(A).length, 1, "once");
  r.off = null; await r.keep(); r.off = { status: 400, error: "That message is too long" }; await r.move(); assert.equal(r.hands(), 0); assert.match(r.notes(A).at(-1), /That message is too long\. Ask again/);
  r.off = { status: 503, waiting: true }; await r.keep(); await r.move(); r.off = null; assert.equal((await r.json("projects/" + B, null, "DELETE")).status, 200); assert.equal(r.hands(), 0); assert.match(r.notes(A).at(-1), /You deleted Bill\. Ask again/);
});
timed("HW3 it doesn't wait for ever, and what doesn't fit any more is said, never an older one dropped for it", async () => {
  const { r, A, B } = await two(); await r.send("mail Ana", {}, B); await r.card("b1", "Gmail: send_email", { to: "ana@x.y" }, B); await r.hand(); later(31 * 24); await r.move(); assert.equal(r.hands(), 0); assert.match(r.notes(A).at(-1), /It waited 30 days for Bill to be free/);
  for (let i = 0; i < 51; i++) await r.keep("job " + i);
  assert.equal(r.hands(), 50); assert.equal(r.b.read("coder/u1/gloopy/hands.json").items[0].ask, "job 0"); assert.match(r.notes(A).at(-1), /“job 50”\. Too much handed over is waiting already/);
});
