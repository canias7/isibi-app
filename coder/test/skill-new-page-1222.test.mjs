// A CHAT'S PROPOSED SKILLS, AS THE PERSON USES THEM (2026-12-22; the page's own New skill, Edit and Delete: coder-skills-page-1227.test.mjs;
// docs/features/plugins-skills.md "Making a skill"): the real page in Chromium over Coder's real server code. No AI call.
// FP_SHOT=<dir> saves pictures; FP_PUB: another copy of the page (the old one has none of this: every test here fails on it).
import { test } from "node:test";
import assert from "node:assert/strict";
import { saveSkill, readSavedSkills, removeSkill } from "../src/coder-plugins.mjs";
import { chromium, skip, open, text, shot, ID } from "./plugins-page-open.mjs";

const val = (p, k) => p.inputValue('.skf [data-skf="' + k + '"]');
const fill = (p, k, v) => p.fill('.skf [data-skf="' + k + '"]', v);
const save = (p) => p.click('.skf [data-skf-act="save"]');
const till = (p, sel, re) => p.waitForFunction(([s, r]) => new RegExp(r).test([...document.querySelectorAll(s)].map((x) => x.textContent).join(" ")), [sel, re.source], { timeout: 10_000 }).catch(async () => assert.fail("waited for " + re + " in " + sel + ", it says: " + await text(p, sel)));
const wide = async (p) => { const w = await p.evaluate(() => [document.documentElement, ...document.querySelectorAll(".pgx-pane, .cd-page, .skf, .cpx-card")].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.className + " " + x.scrollWidth + " > " + x.clientWidth + ": " + [...x.querySelectorAll("*")].filter((y) => y.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((y) => y.tagName + "." + y.className).join())); assert.deepEqual(w, []); return true; };
const mine = async (x) => (await readSavedSkills(x.bucket, "u1")).map((s) => s.name).sort();
const one = async (x, n) => (await readSavedSkills(x.bucket, "u1")).find((s) => s.name === n);
const inBrowser = async (go) => { const b = await chromium.launch(); try { await go(b); } finally { await b.close(); } };

const EV = { type: "skills_propose", id: "p1", at: Date.now() - 1000 };
const act = (k, a) => '.cpx-card [data-cpx="' + a + '"][data-cpx-k="' + k + '"]';
test("SNP6 a chat's proposed skill: the whole text is shown, it can be changed first, and exactly what is shown is saved; nothing without a press", skip, () => inBrowser(async (b) => {
  for (const [W, dark, newLook] of [[1300, false, false], [1300, true, true], [360, false, false]]) {
    const body = "Read the commits.\n" + "A longer line of the instructions. ".repeat(6) + "\nEND <b>x</b>", x = await open(b, { W, dark, newLook, events: [{ ...EV, skills: [{ name: "weekly-report", description: "When asked for the week's report", body }, { name: "second", description: "Two", body: "TWO" }] }] }), { p, s } = x;
    await p.waitForSelector(".cpx-card"); assert.equal(await text(p, ".cpx-card .gf-askc-q"), "Save these skills?"); assert.equal(await p.evaluate(() => document.querySelector(".cpx-body").textContent), body, "all of it, without a press");
    assert.match((await p.locator(".cpx-prop").first().innerText()).replace(/\n+/g, "\n"), /^Save Weekly report as a skill\?\nWhen asked[^\n]*\n\/weekly-report\n/); assert.ok(await wide(p)); await shot(p, "card-new-" + W + (dark ? "-dark" : "") + (newLook ? "-new" : ""));
    assert.deepEqual(await mine(x), []); assert.deepEqual(s.calls, []);
    await p.click(act(0, "edit-skill")); await p.waitForSelector(".skf-card"); assert.equal(await p.evaluate(() => document.activeElement.dataset.skf), "name"); assert.equal(await val(p, "text"), body);
    await fill(p, "text", "CHANGED"); await shot(p, "card-edit-" + W + (dark ? "-dark" : ""));
    // The chat draws itself again while it is being typed: the text and the cursor stay.
    await p.focus('.skf-card [data-skf="text"]'); await p.keyboard.press("Home"); await p.keyboard.type("IS "); await p.evaluate(() => window.CoderPluginsUI && window.dispatchEvent(new Event("focus"))); await p.click(act(1, "show")); await p.focus('.skf-card [data-skf="text"]');
    assert.equal(await val(p, "text"), "IS CHANGED"); assert.deepEqual(await mine(x), []);
    s.fail = "offline"; await save(p); await till(p, ".skf-card", /isn’t saved yet/); s.fail = ""; assert.equal(await val(p, "text"), "IS CHANGED");
    await save(p); await till(p, ".cpx-card", /weekly-report is saved/); assert.equal((await one(x, "weekly-report")).body, "IS CHANGED"); assert.deepEqual(await mine(x), ["weekly-report"], "the other one waits for its own press");
    await p.click(act(1, "save-skill")); await till(p, ".cpx-card", /second is saved/); assert.equal((await one(x, "second")).body, "TWO");
    await p.waitForTimeout(200); await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector(".cpx-card"); await till(p, ".cpx-card", /Saved.*Saved/); assert.equal(await p.locator('[data-cpx="save-skill"]').count(), 0, "said after a reload too");
    await p.click(act(0, "open-skill")); await till(p, ".mks-tx", /IS CHANGED/);
    assert.deepEqual(x.errors, []); await x.done();
  }
}));

test("SNP7 a proposal for one they have: it says it replaces or renames it and marks what changes; changed meanwhile it is shown again; Delete is one press", skip, () => inBrowser(async (b) => {
  for (const [W, dark] of [[1300, false], [360, true]]) {
    const x = await open(b, { W, dark, events: [
      { ...EV, skills: [{ name: "weekly-report", description: "New when", body: "one\nTWO new\nthree" }] },
      { ...EV, id: "p2", skills: [{ name: "fresh", description: "d", body: "SAME", replaces: "stale" }] },
      { ...EV, id: "p3", skills: [], remove: [{ name: "goner", description: "<i>x</i>" }] }] });
    const { p, s } = x; const put = (name, body, description = "Old when") => saveSkill(x.bucket, "u1", { name, description, body, replace: true });
    await put("weekly-report", "one\ntwo old\nthree"); await put("stale", "SAME", "d"); await put("goner", "G");
    await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector(".cpx-diff");
    const c = (i) => p.locator(".cpx-card").nth(i);
    assert.match(await c(0).innerText(), /^Change your skill Weekly report\?[\s\S]*Replaces your skill \/weekly-report/); assert.match(await c(0).innerText(), /until now: Old when/);
    assert.deepEqual(await c(0).locator(".cpx-diff > .is-out, .cpx-diff > .is-in").evaluateAll((n) => n.map((q) => q.textContent.trim())), ["Taken out: two old", "Put in: TWO new"]);
    assert.match(await c(1).innerText(), /Renames your skill \/stale to \/fresh/); assert.match(await c(2).innerText(), /^Delete your skill Goner\?[\s\S]*<i>x<\/i>[\s\S]*can’t be brought back/);
    assert.ok(await wide(p)); await shot(p, "card-change-" + W + (dark ? "-dark" : "")); assert.deepEqual(s.calls, []);
    // Changed somewhere else after the card was drawn: not replaced, what would change is shown anew.
    await put("weekly-report", "one\nsomeone's\nthree"); await c(0).locator('[data-cpx="save-skill"]').click(); await till(p, ".cpx-card", /changed somewhere else meanwhile/);
    assert.match((await one(x, "weekly-report")).body, /someone's/); await till(p, ".cpx-diff", /Taken out: someone's/);
    await c(0).locator('[data-cpx="save-skill"]').click(); await till(p, ".cpx-card", /weekly-report is saved, in place of/); assert.equal((await one(x, "weekly-report")).body, "one\nTWO new\nthree");
    await c(1).locator('[data-cpx="save-skill"]').click(); await till(p, ".cpx-card", /fresh is saved, in place of \/stale/); assert.deepEqual(await mine(x), ["fresh", "goner", "weekly-report"]);
    await c(2).locator('[data-cpx="remove-skill"]').click(); await till(p, ".cpx-card", /goner is deleted/); assert.deepEqual(await mine(x), ["fresh", "weekly-report"]);
    await p.waitForTimeout(200); await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector(".cpx-card"); await p.waitForTimeout(500);
    assert.equal(await p.locator('[data-cpx="save-skill"], [data-cpx="remove-skill"]').count(), 0); assert.match(await c(2).innerText(), /Deleted/);
    assert.deepEqual(x.errors, []); await x.done();
  }
}));
