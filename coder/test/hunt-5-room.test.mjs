// Team messages, the room: what was found in the check of 2026-12-26, through the real Worker (Mates scripted: no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { talk } from "./messages-fakes.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
async function shop(w) {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), al = await w.join(t, ana, leo); await w.join(t, ana, mia);
  await leo.post("/team/" + t.id + "/agree", { ver: (await leo.get("/team")).d.teams[0].askVer });
  return { t, al, ana, leo, mia, A: w.at(ana, t), L: w.at(leo, t), I: w.at(mia, t) };
}
const ROSA = "gloopy-chat-aaaaaaaaaaa1", ai = async (x, chat) => (await x.msgs(chat)).find((m) => m.kind === "ai");

run("two people open the same new chat before either writes: it stays open for both", async (w) => {
  const { A, L, I, ana, leo } = await shop(w), d = await A.dm(leo); assert.equal(await L.dm(ana), d);
  for (const x of [A, L]) assert.ok((await x.start()).chats.some((c) => c.id === d));
  assert.equal(await A.dm(leo), d); assert.ok((await L.start()).chats.some((c) => c.id === d)); assert.ok(!(await I.start()).chats.some((c) => c.id === d));
});
