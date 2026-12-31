// A TEAM'S SKILLS (2026-12-31): a new one never takes the place of one that is there. The real Worker, and the real page (team-page-kit.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { shop, open, skip, done } from "./team-page-kit.mjs";

test.after(done);
const OLD = { name: "house-style", description: "How we write", body: "The first words." };

test("a new skill by the name of one the team has is refused, and the first one's words stay; Edit still changes them", async () => {
  const w = world(); try {
    const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id + "/skill", words = async () => (await ana.get("/team/" + t.id + "/shared")).d.skills.map((s) => [s.name, s.body, s.on]);
    assert.equal((await ana.post(url, { ...OLD, add: true })).status, 200); await ana.post(url, { name: "house-style", on: false });
    const r = await ana.post(url, { name: "House style", description: "Other", body: "Other words.", add: true }); assert.equal(r.status, 409); assert.equal(r.d.error, "Your team already has a skill called house-style. Pick another name.");
    assert.deepEqual(await words(), [["house-style", "The first words.", false]]);
    assert.equal((await ana.post(url, { ...OLD, body: "New words." })).status, 200); assert.deepEqual(await words(), [["house-style", "New words.", false]]);
    // (Two at one moment: one of them is saved, the other is told.)
    const two = await Promise.all(["One.", "Two."].map((body) => ana.post(url, { name: "invoices", description: "d", body, add: true }))); assert.deepEqual(two.map((x) => x.status).sort(), [200, 409]);
    assert.equal((await words()).find((s) => s[0] === "invoices")[1], two[0].status === 200 ? "One." : "Two.");
  } finally { w.end(); }
});

test("on the page: the refusal is said in the window and what was typed stays", skip, async () => {
  const s = await shop(); let x = null; try {
    await s.ana.post("/team/" + s.t.id + "/skill", OLD);
    x = await open(s.w, s.ana, { team: s.t, at: "/team/shared" }); const { p, see } = x; await see("house-style", ".tm-page");
    await p.click('[data-do="add"]'); await p.click('[data-side="skill"]');
    await p.fill('[data-f="name"]', "House style"); await p.fill('[data-f="description"]', "When"); await p.fill('[data-f="body"]', "My own words."); await p.click('.tm-over button:text-is("Share")');
    await see("Your team already has a skill called house-style. Pick another name.", ".tm-over"); assert.equal(await p.inputValue('[data-f="body"]'), "My own words.");
    await p.fill('[data-f="name"]', "My way"); await p.click('.tm-over button:text-is("Share")'); await see("my-way", ".tm-page");
    await p.click('[data-do="editskill:house-style"]'); await p.fill('[data-f="body"]', "Changed."); await p.click('.tm-over button:text-is("Save")'); await p.waitForSelector(".tm-over", { state: "detached" });
    assert.deepEqual((await s.ana.get("/team/" + s.t.id + "/shared")).d.skills.map((k) => [k.name, k.body]).sort(), [["house-style", "Changed."], ["my-way", "My own words."]]); assert.deepEqual(x.errors, []);
  } finally { if (x) await x.ctx.close().catch(() => {}); s.w.end(); }
});
