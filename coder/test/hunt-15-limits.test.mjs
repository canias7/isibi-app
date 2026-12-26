// THE LIMITS OF MATES, GROUPS AND SHARED MATES, over the whole cloud with a stand-in for the AI (2026-12-26): what is over a limit is
// said, never cut or told as something else. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { memberDone, begun, newGroup, personSays, takeNext, TEXT_MAX, factsOf } from "../container/mate-core.mjs";
const P = (r, p, body, user) => r.json(p, { method: "POST", body, user });
async function pair(r) { await r.json("gloopy"); const ids = []; for (const name of ["Rosa", "Money"]) ids.push((await P(r, "gloopy/chats", { name })).project.id); return ids; }

test("HL1: a Mate's long answer is whole in its group, and one past the group's limit says where the rest is", { timeout: 60_000 }, async () => {
  const r = await rig(); try {
    const members = await pair(r), at = "gloopy/groups/" + (await P(r, "gloopy/groups", { name: "Trip", members })).group.id;
    const ask = async (n) => { r.answer = (q) => say((q.tools || []).length ? "z".repeat(n - 3) + "END" : "{}"); await P(r, at + "/message", { text: "go" }); await r.settle(); let g; for (let i = 0; i < 100; i++) { g = (await r.json(at)).group; if (!g.now && !g.queue.length) break; await new Promise((ok) => setTimeout(ok, 30)); } return g.events.filter((e) => e.type === "said").at(-1).text; };
    for (const n of [4000, 4001, TEXT_MAX]) { const t = await ask(n); assert.equal(t.length, n); assert.ok(t.endsWith("END")); }
    const over = await ask(TEXT_MAX + 1); assert.ok(over.length <= TEXT_MAX); assert.match(over, /The rest is in .+’s own chat\.$/);
  } finally { r.stop(); }
});
test("HL2: the same on this computer, by the shared rules", () => {
  const m = [{ id: "a", name: "Rosa", job: "" }, { id: "b", name: "Money", job: "" }], g = takeNext(personSays(newGroup("g", { name: "x", members: ["a", "b"] }), { text: "@Rosa go" }, m).group, "t1"), done = (text) => memberDone(begun(g, g.now.mid, 1), { who: "a", name: "Rosa", turn: 1, state: "done", text }).events.at(-1).text;
  assert.equal(done("y".repeat(TEXT_MAX)), "y".repeat(TEXT_MAX)); const t = done("😀".repeat(TEXT_MAX)); assert.ok(t.length <= TEXT_MAX && t.isWellFormed()); assert.match(t, /The rest is in Rosa’s own chat\.$/);
});
test("HL3: a shared Mate's skills with no room for them are told apart from those the person already has", { timeout: 60_000 }, async () => {
  const r = await rig(), u = "u2"; try {
    const [chat] = await pair(r); for (const n of ["one", "two"]) await P(r, "owner-skills", { name: n, description: "d", body: "From Rosa." });
    const link = (await P(r, "gloopy/share", { chat, skills: ["one", "two"] })).link; await r.json("gloopy", { user: u });
    await P(r, "owner-skills", { name: "one", description: "mine", body: "My own." }, u); for (let i = 0; i < 49; i++) assert.equal((await P(r, "owner-skills", { name: "s" + i, description: "d", body: "b" }, u)).status, 200);
    const a = await P(r, "gloopy/share/" + link.id + "/add", { tz: "UTC" }, u); assert.equal(a.status, 200); assert.deepEqual(a.kept, ["one"]); assert.deepEqual(a.full, ["two"]);
  } finally { r.stop(); }
});
test("HL4: names, jobs, memories, groups and links at their limits and one past them", { timeout: 60_000 }, async () => {
  const r = await rig(); try {
    const ids = await pair(r), st = async (...a) => (await P(r, ...a)).status;
    for (const [b, s] of [[{ name: "😀".repeat(40) }, 200], [{ name: "a".repeat(41) }, 400], [{ name: " " }, 400], [{ name: 5 }, 400], [{ name: "J", job: "j".repeat(2000) }, 200], [{ name: "J", job: "j".repeat(2001) }, 400], [{ name: "J", job: [] }, 400], [{ name: "J", look: {} }, 400]]) assert.equal(await st("gloopy/chats", b), s, JSON.stringify(b).slice(0, 60));
    for (const [t, s] of [["", 200], ["a".repeat(25000), 200], ["a".repeat(25001), 400], ["é".repeat(12500), 200], ["é".repeat(12501), 400], [5, 400], [undefined, 400]]) { assert.equal(await st("gloopy/notes", { notes: t }), s); assert.equal(await st("gloopy/chats/" + ids[0] + "/memory", { memory: t }), s); }
    const all = (await r.json("gloopy/chats")).chats.map((c) => c.id); while (all.length < 7) all.push((await P(r, "gloopy/chats", { name: "m" + all.length })).project.id);
    for (const [b, s] of [[{}, 400], [{ members: ids.slice(0, 1) }, 400], [{ members: [ids[0], ids[0]] }, 400], [{ members: all.slice(0, 6) }, 200], [{ members: all.slice(0, 7) }, 400], [{ members: "ab" }, 400], [{ members: ids, name: "n".repeat(41) }, 400], [{ members: ids, name: "n".repeat(40) }, 200]]) assert.equal(await st("gloopy/groups", { name: "x", ...b }), s, JSON.stringify(b).slice(0, 80));
    for (let n = 2; n < 20; n++) assert.equal(await st("gloopy/groups", { name: "g", members: ids }), 200); assert.equal(await st("gloopy/groups", { name: "g", members: ids }), 409);
    const at = "gloopy/groups/" + (await r.json("gloopy/groups")).groups[0].id; for (const [b, s] of [[{ text: "" }, 400], [{ text: 5 }, 400], [{ text: "a".repeat(20001) }, 413], [{ text: "x", files: ["no"] }, 400], [{ text: "x", files: ["1", "2", "3", "4", "5"] }, 400], [{ text: "a".repeat(20000) }, 200]]) assert.equal(await st(at + "/message", b), s);
    for (let n = (await r.json("gloopy/chats")).chats.length; n < 50; n++) assert.equal(await st("gloopy/chats", { name: "m" }), 200); assert.equal(await st("gloopy/chats", { name: "m" }), 409); await r.settle();
  } finally { r.stop(); }
});
test("HL5: a memory brought over: a line longer than one can be is counted, so the page can say it was shortened", () => {
  assert.equal(factsOf("- " + "a".repeat(400)).cut, 0); const f = factsOf("- " + "a".repeat(401) + "\n- Has a cat"); assert.equal(f.cut, 1); assert.deepEqual(f.facts, ["a".repeat(400), "Has a cat"]);
});
test("HL6: several Mates made at the same moment never come to more than 50, and one deleted makes room at once", { timeout: 60_000 }, async () => {
  const r = await rig(); try {
    await r.json("gloopy"); const count = async () => (await r.json("gloopy/chats")).chats.length, add = () => P(r, "gloopy/chats", { name: "m" });
    while ((await count()) < 47) assert.equal((await add()).status, 200);
    const l = await Promise.all(Array.from({ length: 8 }, add)); assert.deepEqual(l.map((x) => x.status).sort(), [200, 200, 200, 409, 409, 409, 409, 409]); assert.match(l.find((x) => x.status === 409).error, /50 Mates already/); assert.equal(await count(), 50);
    assert.equal((await r.json("projects/" + l.find((x) => x.status === 200).project.id, { method: "DELETE" })).status, 200); assert.equal((await add()).status, 200); assert.equal((await add()).status, 409); assert.equal(await count(), 50);
  } finally { r.stop(); }
});
