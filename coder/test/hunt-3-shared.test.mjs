// What a team shares, what is saved of it, and coming in: the small things that went wrong. The real Worker (team-fakes.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { shutKey } from "../src/team-shared.mjs";

const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });

run("a shared skill that is switched off stays off when its words are changed", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, k = { name: "brand-voice", description: "How we write", body: "Short." };
  await ana.post(url + "/skill", k); await ana.post(url + "/skill", { name: "brand-voice", on: false });
  const r = await ana.post(url + "/skill", { ...k, body: "Short and warm." });
  assert.deepEqual(r.d.skills.map((x) => [x.name, x.body, x.on]), [["brand-voice", "Short and warm.", false]]);
});
run("a copy of one's chats goes on when one of them is deleted meanwhile", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), at = "coder/" + t.place + "/", put = (id) => w.bucket.put(at + id + "/meta.json", JSON.stringify({ id, title: id }));
  for (const id of ["chat-aa1", "chat-bb2", "chat-cc3"]) await put(id);
  const one = (await ana.get("/team/" + t.id + "/export")).d; assert.equal(one.next, "chat-bb2");
  await w.bucket.delete(at + "chat-bb2/meta.json");
  const two = (await ana.get("/team/" + t.id + "/export?at=chat-bb2")).d; assert.equal(two.chat && two.chat.id, "chat-cc3"); assert.equal(two.next, "");
});
run("brought back: pages kept open for somebody who left are open again", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), url = "/team/" + t.id, a = await w.join(t, ana, leo), b = await w.join(t, ana, mia);
  await ana.post(url + "/remove", { uid: leo.id, pages: true }); await ana.post(url + "/remove", { uid: mia.id }); assert.ok(!w.bucket.m.has(shutKey(a.place)));
  await ana.post(url + "/delete", { confirm: "Sunny Shop" }); assert.ok(w.bucket.m.has(shutKey(a.place))); await ana.post(url + "/undo");
  assert.ok(!w.bucket.m.has(shutKey(a.place))); assert.ok(w.bucket.m.has(shutKey(b.place)));
});
