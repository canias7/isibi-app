// A MATE'S TURN WHOSE SKILLS CAN'T BE READ (2026-12-26; src/mate-skills.mjs skillsForTurn, container/gloopy-agent.mjs): asked again for a
// moment, then the turn goes on and the Mate is told, so it can say so. The same on the person's own computer (container/coder-local.mjs). No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { shaky, person } from "./fixtures/mate-skill-kit.mjs";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { computer, worker, skill, mate, call } from "./fixtures/mate-skill-rig.mjs";
import { skillsForTurn } from "../src/mate-skills.mjs";
import { accountMateSkills } from "../container/mate-skills.mjs";
import { gloopySkillsLine, gloopyContext, gloopyContextPieces } from "../container/gloopy-agent.mjs";

const LIST = /\/mate-skills\.json$/;
test("asked again twice, a moment apart; then said; a damaged list is not asked for again", async () => {
  const { b, s } = shaky(), p = person(b), k = (await p.make({ name: "Mine" })).skill, waits = [1, 1]; let asked = 0, times = 0;
  s.fail = (w, key) => w === "get" && LIST.test(key) && ++asked <= times;
  for (times of [0, 1, 2]) { asked = 0; assert.deepEqual((await skillsForTurn(b, "u1", { waits })).mateSkills.map((x) => x.id), [k.id], String(times)); assert.equal(asked, times + 1); }
  times = 3; asked = 0; assert.deepEqual(await skillsForTurn(b, "u1", { waits }), { mateSkillsDown: true }); assert.equal(asked, 3);
  times = 0; assert.deepEqual(await skillsForTurn(b, "nobody"), { mateSkills: [] }, "none is none, not trouble");
  await b.put("coder/u1/mate-skills.json", "{oops"); asked = 0; assert.deepEqual(await skillsForTurn(b, "u1", { waits }), { mateSkillsDown: true }); assert.equal(asked, 1);
});
test("what the Mate is told, and only then", () => {
  assert.equal(gloopySkillsLine([]), ""); assert.match(gloopySkillsLine([], true), /could not be loaded[^]*never say they have none/);
  const piece = (o) => gloopyContextPieces(o).find((x) => x.key === "s:THE OWNER'S SKILLS"); assert.match(piece({ skills: [], skillsDown: true }).text, /could not be loaded/); assert.equal(piece({ skills: [] }), undefined); assert.match(gloopyContext({ skillsDown: true }), /couldn't be loaded just now/); assert.doesNotMatch(gloopyContext({}), /couldn't be loaded/);
});
test("the whole way: one failed read is made up for; storage that stays down is told to the Mate, the turn is done, and the next has its skills", { timeout: 90_000 }, async () => {
  const r = await rig(), get = r.bucket.get; let fail = 0; r.bucket.get = async (k, ...a) => { if (LIST.test(k) && fail > 0) { fail--; throw new Error("storage is down"); } return get.call(r.bucket, k, ...a); };
  try {
    await r.json("gloopy"); await r.json("mate-skills", { method: "POST", body: { name: "My Way", when: "Trips", text: "Mine." } });
    const turn = async (text, n) => { const from = r.seen.length; fail = n; await r.send("gloopy-main", text); const s = await r.until("gloopy-main"); fail = 0; const q = r.seen.slice(from).find((x) => (x.tools || []).length); assert.ok(q, JSON.stringify(s).slice(0, 300)); assert.ok(!s.events.some((e) => e.type === "error")); const m = q.messages; return { tools: q.tools.map((x) => x.function.name), said: JSON.stringify(m.slice(m.findLastIndex((x) => x.role === "assistant") + 1)) }; };
    r.answer = (q) => ((q.tools || []).length ? say("Hello.") : say("{}"));
    let x = await turn("one", 1); assert.match(x.said, /- My Way: Trips/); assert.ok(x.tools.includes("skill")); assert.doesNotMatch(x.said, /could not be loaded/);
    x = await turn("two", 99); assert.match(x.said, /THE OWNER'S SKILLS could not be loaded/); assert.ok(!x.tools.includes("skill"));
    x = await turn("three", 0); assert.match(x.said, /- My Way: Trips/); assert.ok(x.tools.includes("skill"));
  } finally { r.stop(); }
});
const DOWN = /THE OWNER'S SKILLS could not be loaded/;
// (What this turn added: an earlier turn's note stays in the chat.)
const added = (x) => { const m = JSON.parse(x.said).messages; return JSON.stringify(m.slice(m.findLastIndex((y) => y.role === "assistant") + 1)); };
test("on the person's computer: never loaded since the start and the server out of reach: the Mate is told; once it answers, they are there; later trouble uses the ones it has", { timeout: 90_000 }, async () => {
  for (const f of [() => { throw new Error("offline"); }, () => Response.json({ error: "trouble" }, { status: 503 })]) {
    const c = computer(), w = worker([skill("sk1", "One", {})]), m = await mate(c, w);
    try {
      w.fail = (b) => (b.mateSkills ? f() : null);
      for (const n of [1, 2]) { const x = await m.turn([say("Hello.")]); assert.equal(x.st.result.status, "done"); assert.match(x.said, DOWN, "turn " + n); if (n === 1) assert.match(added(x), DOWN); assert.ok(!x.names.includes("skill")); assert.ok(!x.events.some((e) => e.type === "error")); }
      w.fail = null; let x = await m.turn([call("skill", { skill: "One" }), say("ok")]); assert.match(added(x), /- One: When asked about One/); assert.doesNotMatch(added(x), DOWN); assert.match(x.tools[0], /Instructions of One/);
      w.fail = (b) => (b.mateSkills ? f() : null); x = await m.turn([say("ok")]); assert.ok(x.names.includes("skill")); assert.doesNotMatch(added(x), DOWN);
    } finally { await m.close(); c.done(); }
  }
});
test("on the person's computer, not told: no skills, an older server, or because the page says so", { timeout: 90_000 }, async () => {
  for (const f of [null, () => Response.json({ error: "no such call" }, { status: 400 }), () => Response.json({ ok: true })]) {
    const c = computer(), w = worker([]), m = await mate(c, w); w.fail = f && ((b) => (b.mateSkills ? f() : null));
    try { const x = await m.turn([say("Hello.")], { body: { mateSkillsDown: true } }); assert.equal(x.st.result.status, "done"); assert.doesNotMatch(x.said, DOWN); } finally { await m.close(); c.done(); }
  }
});
test("on the person's computer: no answer yet is not taken for none", async () => {
  const via = { url: "https://gofarther.dev/api/coder/model", headers: {} }; let go; const a = accountMateSkills(via, () => new Promise((r) => { go = r; })), l = a.look(); await new Promise((r) => setTimeout(r, 5));
  assert.equal(a.down, true); go(Response.json({ ok: true, mateSkills: [] })); assert.equal((await l).fresh, true); assert.equal(a.down, false);
});
