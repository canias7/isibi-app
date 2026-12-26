// THE NEW SKILL SCREEN, EDIT AND DELETE, AND A CHAT'S PROPOSED SKILLS, AS THE PERSON USES THEM (2026-12-22;
// docs/features/plugins-skills.md "Making a skill"): the real page in Chromium over Coder's real server code. No AI call.
// FP_SHOT=<dir> saves pictures; FP_PUB: another copy of the page (the old one has none of this: every test here fails on it).
import { test } from "node:test";
import assert from "node:assert/strict";
import { saveSkill, readSavedSkills, removeSkill } from "../src/coder-plugins.mjs";
import { chromium, skip, open, text, shot, ID } from "./plugins-page-open.mjs";

const val = (p, k) => p.inputValue('.skf [data-skf="' + k + '"]');
const fill = (p, k, v) => p.fill('.skf [data-skf="' + k + '"]', v);
const err = (p, k) => text(p, '.skf [data-skf-live="err-' + k + '"]');
const save = (p) => p.click('.skf [data-skf-act="save"]');
const newOne = async (p) => { await p.click('[data-sk="new"]'); await p.waitForSelector(".skf"); };
const till = (p, sel, re) => p.waitForFunction(([s, r]) => new RegExp(r).test([...document.querySelectorAll(s)].map((x) => x.textContent).join(" ")), [sel, re.source], { timeout: 10_000 }).catch(async () => assert.fail("waited for " + re + " in " + sel + ", it says: " + await text(p, sel)));
const wide = async (p) => { const w = await p.evaluate(() => [document.documentElement, ...document.querySelectorAll(".pgx-pane, .cd-page, .skf, .cpx-card")].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.className + " " + x.scrollWidth + " > " + x.clientWidth + ": " + [...x.querySelectorAll("*")].filter((y) => y.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((y) => y.tagName + "." + y.className).join())); assert.deepEqual(w, []); return true; };
const mine = async (x) => (await readSavedSkills(x.bucket, "u1")).map((s) => s.name).sort();
const one = async (x, n) => (await readSavedSkills(x.bucket, "u1")).find((s) => s.name === n);
const inBrowser = async (go) => { const b = await chromium.launch(); try { await go(b); } finally { await b.close(); } };
const openSkill = async (p, n) => { await p.locator('.sk-row [data-sk-open="' + n + '"], .sk-row[data-sk-open="' + n + '"]').first().click(); await p.waitForSelector('[data-sk="edit"]'); };

test("SNP1 New skill: the form in both looks, light and dark, from 360 px and with big text; it saves, is first in Yours, and / knows it at once", skip, () => inBrowser(async (b) => {
  for (const [W, dark, newLook, zoom] of [[1300, false, false, 1], [1300, true, true, 1], [360, true, false, 1], [360, false, true, 1], [1300, false, false, 2]]) {
    const at = W + (dark ? " dark" : "") + (newLook ? " new look" : "") + (zoom > 1 ? " big text" : ""), x = await open(b, { W, dark, newLook }), { p, s } = x;
    await x.skillsPage();
    assert.equal(await text(p, ".cx-add"), "+ New skill"); assert.equal(await p.locator('[data-tab="discover"]').count(), 1, "Discover stays");
    if (zoom > 1) await p.evaluate((z) => { document.body.style.zoom = z; }, zoom);
    await newOne(p);
    assert.equal(await p.evaluate(() => document.activeElement.dataset.skf), "name", at + ": the name has the focus");
    for (const n of ["Name", "When should Coder use it?", "What should it do?"]) assert.equal(await p.getByLabel(n, { exact: true }).count(), 1, n + " is its box's name");
    assert.equal(await p.getByRole("form", { name: "New skill" }).count(), 1);
    assert.match(await text(p, ".skf-hint"), /^You’ll type this to use it: \/name$/);
    await p.keyboard.type("weekly-report");
    assert.match(await text(p, ".skf-hint"), /: \/weekly-report$/, "the line follows what is typed");
    await p.keyboard.press("Tab"); await p.keyboard.type("Writes the week's report");
    await p.keyboard.press("Tab"); const h0 = await p.evaluate(() => document.activeElement.offsetHeight);
    await p.keyboard.insertText("Read the week's commits.\nGroup them.\n\nWrite a short report.\n".repeat(4));
    assert.ok(await p.evaluate((h) => document.activeElement.offsetHeight > h, h0), at + ": the box grows with the text");
    assert.ok(await wide(p), at + ": nothing wider than the screen");
    await shot(p, "form-" + at.replace(/ /g, "-"));
    await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => document.activeElement.textContent), "Cancel");
    await p.keyboard.press("Tab"); s.calls.length = 0; await p.keyboard.press("Enter");
    await till(p, ".cx-note", /weekly-report is saved/);
    assert.deepEqual(s.calls.filter((c) => /owner-skills/.test(c)), ["POST owner-skills"]);
    await p.waitForFunction(() => window.__asked.some((q) => /reload=1/.test(q)), null, { timeout: 5000 }); // (The open chats are told: the next message has it.)
    assert.equal(await p.locator(".skf").count(), 0); assert.match(await text(p, ".sk-row"), /weekly-report.*Yours/, "first in Yours");
    assert.equal(await p.evaluate(() => sessionStorage.getItem("gf_skill_drafts")), null, "no draft left behind");
    assert.equal((await one(x, "weekly-report")).body, "Read the week's commits.\nGroup them.\n\nWrite a short report.\n".repeat(4).trim());
    // The chat that is open has no runner yet: "/" offers it all the same.
    await p.evaluate(() => { history.pushState(null, "", "/"); }); await p.waitForSelector('.gf-item[data-chat="' + ID + '"]', { state: "attached", timeout: 15000 }); await p.evaluate((id) => document.querySelector('.gf-item[data-chat="' + id + '"]').click(), ID);
    await p.waitForSelector("#cdIn", { state: "visible" }); if (zoom === 1) { await p.fill("#cdIn", "/weekly"); await till(p, ".cd-slash", /weekly-report/); }
    assert.deepEqual(x.errors, []); await x.done();
  }
}));

test("SNP2 plain words beside the field: empty, a name with other characters (the tidied one is offered), taken, built in, a command, too long, full", skip, () => inBrowser(async (b) => {
  const x = await open(b), { p } = x;
  await saveSkill(x.bucket, "u1", { name: "mine", description: "My own", body: "MINE" });
  await x.skillsPage(); await newOne(p); await save(p);
  assert.deepEqual([await err(p, "name"), await err(p, "when"), await err(p, "text")], ["Give the skill a name.", "Say when Coder should use it.", "Say what the skill should do."]);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.skf), "name", "the first wrong field has the focus");
  assert.equal(await p.locator('.skf [aria-invalid="true"]').count(), 3);
  assert.ok(await p.evaluate(() => { const i = document.activeElement; return i.getAttribute("aria-describedby").split(" ").every((id) => document.getElementById(id)); }), "the error is read with its field");
  await fill(p, "when", "At the end of the week"); await fill(p, "text", "Do it."); assert.equal(await err(p, "when"), "", "gone once it is typed");
  for (const [typed, tidy] of [["Weekly report", "weekly-report"], ["  Café & Crème!! ", "cafe-creme"], ["_x_", "x"], ["日本語", ""], ["a/b", "a-b"]]) {
    await fill(p, "name", typed); await save(p);
    assert.match(await err(p, "name"), /^A name can only have letters a to z, digits, - and _/, typed);
    assert.equal(await p.locator('[data-skf-act="offer"]').count() ? await text(p, '[data-skf-act="offer"]') : "", tidy ? "Use " + tidy : "", typed);
  }
  await fill(p, "name", "Weekly report"); await save(p); await shot(p, "form-errors"); await p.click('[data-skf-act="offer"]');
  assert.equal(await val(p, "name"), "weekly-report"); assert.equal(await err(p, "name"), "");
  await fill(p, "name", "mine"); await save(p); await till(p, '[data-skf-live="err-name"]', /You already have a skill called mine/);
  assert.equal((await one(x, "mine")).body, "MINE", "never overwritten");
  await fill(p, "name", "MINE"); await save(p); await till(p, '[data-skf-live="err-name"]', /already have a skill/); assert.equal((await one(x, "mine")).body, "MINE");
  for (const n of ["batch", "clear", "deep-research"]) { await fill(p, "name", n); await save(p); await till(p, '[data-skf-live="err-name"]', /command|built|comes with/i); }
  await fill(p, "name", "a".repeat(65)); await save(p); assert.match(await err(p, "name"), /at most 64 characters. This one has 65/);
  await fill(p, "name", "ok"); await fill(p, "when", "w".repeat(251)); assert.match(await err(p, "when"), /at most 250 characters. It has 251/, "said as it is typed");
  await fill(p, "when", "w".repeat(250)); await fill(p, "text", "t".repeat(20_001)); assert.match(await err(p, "text"), /at most 20,000 characters. It has 20,001/);
  await save(p); assert.deepEqual(await mine(x), ["mine"]);
  await fill(p, "text", "t".repeat(20_000));
  for (let i = 0; i < 49; i++) await saveSkill(x.bucket, "u1", { name: "s" + i, description: "d", body: "b" });
  const full = (await mine(x)).length; await save(p); await till(p, ".skf .skf-err", /50 saved skills, the most there can be.*still here/);
  assert.equal((await mine(x)).length, full); assert.equal((await val(p, "text")).length, 20_000, "what was typed stays");
  assert.deepEqual(x.errors, []); await x.done();
}));

test("SNP3 what is typed is never lost: a failed save, no connection, All skills and back, another page, a reload; Cancel asks first; not shown to another account", skip, () => inBrowser(async (b) => {
  const x = await open(b), { p, s } = x, has = async (why) => assert.deepEqual([await val(p, "name"), await val(p, "when"), await val(p, "text")], ["weekly-report", "Fridays", "Line 1\n\n  Line 3"], why);
  await x.skillsPage(); await newOne(p); await fill(p, "name", "weekly-report"); await fill(p, "when", "Fridays"); await fill(p, "text", "Line 1\n\n  Line 3");
  s.fail = "503"; await save(p); await till(p, ".skf", /storage is having trouble.*isn’t saved yet/); await has("a server that fails");
  s.fail = "offline"; await save(p); await till(p, ".skf", /(could not|can’t) be reached.*isn’t saved yet/); await has("no connection");
  assert.equal(await p.locator('.skf [data-skf-act="save"]:not([disabled])').count(), 1, "and can be tried again"); await shot(p, "form-offline");
  s.fail = ""; await p.click('[data-sk="form-back"]'); await p.waitForSelector(".cx-table"); assert.match(await text(p, ".sk-unsaved"), /haven’t saved yet: \/weekly-report/); await shot(p, "list-unsaved");
  await p.click('.sk-unsaved [data-sk="new"]'); await has("All skills and back");
  await p.waitForSelector('.gf-item[data-chat="' + ID + '"]', { state: "attached", timeout: 15000 }); await p.evaluate((id) => document.querySelector('.gf-item[data-chat="' + id + '"]').click(), ID); await p.waitForSelector(".skf", { state: "detached" });
  const back = async () => { await p.evaluate(() => { history.pushState(null, "", "/plugins/skills"); dispatchEvent(new PopStateEvent("popstate")); }); await p.waitForSelector(".skf"); };
  await back(); await has("another page and back");
  await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector(".skf", { timeout: 20_000 }).catch(back); await has("a reload"); assert.match(await text(p, ".skf-back"), /still here/);
  // Cancel asks; Cancel there, by keyboard too, keeps it.
  await p.click('.skf [data-skf-act="cancel"]'); await p.waitForSelector(".cd-sure-ask"); await p.focus(".cd-sure-no"); await p.keyboard.press("Enter"); await p.waitForSelector(".cd-sure-ask", { state: "detached" }); await has("Enter on Cancel is Cancel");
  // A slow save, pressed three times, and left meanwhile: saved once, and no draft comes back.
  s.slow = 400; s.calls.length = 0; await p.evaluate(() => { const q = document.querySelector('.skf [data-skf-act="save"]'); q.click(); q.click(); q.click(); });
  assert.equal(await text(p, '.skf [data-skf-act="save"]'), "Saving…"); assert.ok(await p.evaluate(() => document.querySelector(".skf textarea").readOnly));
  await p.waitForSelector('.gf-item[data-chat="' + ID + '"]', { state: "attached", timeout: 15000 }); await p.evaluate((id) => document.querySelector('.gf-item[data-chat="' + id + '"]').click(), ID); await p.waitForTimeout(1500); s.slow = 0;
  assert.equal(s.calls.filter((c) => c === "POST owner-skills").length, 1); assert.deepEqual(await mine(x), ["weekly-report"]);
  await x.skillsPage(); assert.equal(await p.locator(".sk-unsaved, .skf").count(), 0);
  // Cancel with nothing typed goes straight back; with something typed, Discard throws it away.
  await newOne(p); await p.click('.skf [data-skf-act="cancel"]'); await p.waitForSelector(".cx-table"); assert.equal(await p.locator(".cd-sure-ask").count(), 0);
  await newOne(p); await fill(p, "name", "gone"); await p.click('.skf [data-skf-act="cancel"]'); await p.click(".cd-sure-yes"); await p.waitForSelector(".cx-table"); assert.equal(await p.locator(".sk-unsaved").count(), 0);
  // Someone else signed in to this tab.
  await newOne(p); await fill(p, "text", "PRIVATE"); await p.keyboard.press("Escape"); await p.waitForSelector(".sk-unsaved");
  await p.evaluate(() => { window.Auth.email = () => "ben@test.dev"; }); await x.again(); assert.equal(await p.locator(".sk-unsaved").count(), 0); await newOne(p); assert.equal(await val(p, "text"), "");
  assert.deepEqual(x.errors, []); await x.done();
}));

test("SNP4 Edit and Delete: filled, renamed with no copy left, hidden settings kept, two windows, gone meanwhile; folder and built-in skills have neither", skip, () => inBrowser(async (b) => {
  const x = await open(b, { skills: [{ name: "of-folder", description: "In the folder", user: true, model: true, body: "F", dir: "/w/calc/.coder/skills/of-folder" }] }), { p, s } = x;
  await saveSkill(x.bucket, "u1", { name: "report", description: "Old when", body: "---\nallowed-tools: Read, Grep\n---\nOLD TEXT" });
  const head = (await one(x, "report")).body.split("OLD TEXT")[0];
  await x.skillsPage(); await openSkill(p, "report"); await shot(p, "skill-page");
  await p.click('[data-sk="edit"]'); await p.waitForSelector(".skf"); assert.equal(await text(p, ".skf-title"), "Edit /report");
  assert.deepEqual([await val(p, "name"), await val(p, "when"), await val(p, "text")], ["report", "Old when", "OLD TEXT"]);
  assert.match(await text(p, ".skf-notes"), /settings this text doesn’t show: allowed-tools/); await shot(p, "form-edit");
  await fill(p, "text", "NEW TEXT"); await fill(p, "name", "weekly"); await save(p); await till(p, ".cx-note", /\/weekly is saved/);
  assert.deepEqual(await mine(x), ["weekly"], "moved, no copy left"); assert.equal((await one(x, "weekly")).body, head + "NEW TEXT", "its settings are kept as they were");
  await till(p, ".sk-text", /NEW TEXT/);
  // Settings typed into the text of a skill that has hidden ones: refused with the reason, nothing widened.
  await p.click('[data-sk="edit"]'); await p.waitForSelector(".skf"); await fill(p, "text", "---\nallowed-tools: Bash\n---\nX"); assert.match(await text(p, ".skf-notes"), /can do things without asking you/); await save(p);
  await till(p, '[data-skf-live="err-text"]', /settings/); assert.equal((await one(x, "weekly")).body, head + "NEW TEXT");
  await fill(p, "text", "MINE");
  // Another window changed it: neither is lost.
  const now = async (body) => { const q = await one(x, "weekly"); await saveSkill(x.bucket, "u1", { ...q, body: head + body, replace: true }); };
  await now("THEIRS <img src=x onerror=window.bad=1>"); await save(p); await p.waitForSelector(".skf-clash"); await shot(p, "form-clash");
  assert.match((await one(x, "weekly")).body, /THEIRS/); assert.equal(await val(p, "text"), "MINE"); await p.click(".skf-clash summary"); assert.match(await text(p, ".skf-other"), /THEIRS <img/); assert.equal(await p.evaluate(() => window.bad), undefined);
  await p.click('[data-skf-act="mine"]'); await till(p, ".cx-note", /is saved/); assert.equal((await one(x, "weekly")).body, head + "MINE");
  await p.click('[data-sk="edit"]'); await p.waitForSelector(".skf"); await fill(p, "text", "MINE 2"); await now("THEIRS 2"); await save(p); await p.waitForSelector(".skf-clash"); await p.click('[data-skf-act="theirs"]'); assert.equal(await val(p, "text"), "THEIRS 2");
  await fill(p, "text", "KEEP ME"); await removeSkill(x.bucket, "u1", "weekly"); await save(p); await till(p, ".skf-clash", /isn’t there any more/); await p.click('[data-skf-act="asnew"]'); await till(p, ".cx-note", /is saved/); assert.equal((await one(x, "weekly")).body, "KEEP ME");
  // Renaming onto another one of theirs never replaces it.
  await saveSkill(x.bucket, "u1", { name: "other", description: "d", body: "OTHER" });
  await p.click('[data-sk="edit"]'); await p.waitForSelector(".skf"); await fill(p, "name", "other"); await save(p); await till(p, '[data-skf-live="err-name"]', /already have a skill called other/); assert.equal((await one(x, "other")).body, "OTHER");
  await p.click('.skf [data-skf-act="cancel"]'); await p.click(".cd-sure-yes"); await p.waitForSelector('[data-sk="remove"]');
  // Delete asks first.
  await p.click('[data-sk="remove"]'); await p.waitForSelector(".cd-sure-ask"); await shot(p, "delete-asks"); await p.click(".cd-sure-no"); assert.deepEqual(await mine(x), ["other", "weekly"]);
  s.fail = "offline"; await p.click('[data-sk="remove"]'); await p.click(".cd-sure-yes"); await till(p, ".cx-note", /could not be deleted/); s.fail = "";
  await p.click('[data-sk="remove"]'); await p.click(".cd-sure-yes"); await till(p, ".cx-note", /\/weekly is deleted/); assert.deepEqual(await mine(x), ["other"]); assert.equal(await p.locator('[data-sk-open="weekly"]').count(), 0);
  for (const n of ["of-folder", "simplify"]) { const r = p.locator('[data-sk-open="' + n + '"]'); if (!(await r.count())) { assert.equal(n, "simplify"); continue; } await r.first().click(); await p.waitForSelector('[data-sk="back"]'); assert.equal(await p.locator('[data-sk="edit"], [data-sk="remove"]').count(), 0, n + " is read-only"); await p.click('[data-sk="back"]'); }
  assert.deepEqual(x.errors, []); await x.done();
}));

test("SNP5 a skill's text is only text: HTML, odd characters, emoji, right to left, a very long word; characters that don't show are said", skip, () => inBrowser(async (b) => {
  const x = await open(b, { W: 360 }), { p } = x, bad = '<img src=x onerror=window.bad=1></textarea><script>window.bad=1</script> "\' & 👩‍🚀 שלום مرحبا \t' + "w".repeat(900);
  await x.skillsPage(); await newOne(p); await fill(p, "name", "odd"); await fill(p, "when", bad.slice(0, 240)); await fill(p, "text", "\n" + bad + "\u202e\u{e0041}");
  assert.match(await text(p, ".skf-notes"), /2 characters that can’t be seen/); assert.ok(await wide(p));
  await p.click('[data-sk="form-back"]'); await p.waitForSelector(".sk-unsaved"); await p.click('.sk-unsaved [data-sk="new"]'); assert.equal(await val(p, "text"), "\n" + bad + "\u202e\u{e0041}", "a first empty line stays");
  await save(p); await till(p, ".cx-note", /is saved/); assert.equal((await one(x, "odd")).body, (bad + "\u202e\u{e0041}").trim());
  await openSkill(p, "odd"); await till(p, ".sk-text", /<script>/); assert.ok(await wide(p)); await p.click('[data-sk="edit"]'); await p.waitForSelector(".skf"); assert.ok(await wide(p)); await shot(p, "form-odd-360");
  assert.equal(await p.evaluate(() => window.bad), undefined); assert.deepEqual(x.errors, []); await x.done();
}));

const EV = { type: "skills_propose", id: "p1", at: Date.now() - 1000 };
const act = (k, a) => '.cpx-card [data-cpx="' + a + '"][data-cpx-k="' + k + '"]';
test("SNP6 a chat's proposed skill: the whole text is shown, it can be changed first, and exactly what is shown is saved; nothing without a press", skip, () => inBrowser(async (b) => {
  for (const [W, dark, newLook] of [[1300, false, false], [1300, true, true], [360, false, false]]) {
    const body = "Read the commits.\n" + "A longer line of the instructions. ".repeat(6) + "\nEND <b>x</b>", x = await open(b, { W, dark, newLook, events: [{ ...EV, skills: [{ name: "weekly-report", description: "When asked for the week's report", body }, { name: "second", description: "Two", body: "TWO" }] }] }), { p, s } = x;
    await p.waitForSelector(".cpx-card"); assert.match(await text(p, ".cpx-head"), /^Proposed skills/); assert.equal(await p.evaluate(() => document.querySelector(".cpx-body").textContent), body, "all of it, without a press");
    assert.match(await text(p, ".cpx-row"), /\/weekly-report.*When asked/); assert.ok(await wide(p)); await shot(p, "card-new-" + W + (dark ? "-dark" : "") + (newLook ? "-new" : ""));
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
    await p.click(act(0, "open-skill")); await till(p, ".sk-text", /IS CHANGED/);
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
    assert.match(await c(0).innerText(), /Change a skill[\s\S]*Replaces your skill \/weekly-report/); assert.match(await c(0).innerText(), /until now: Old when/);
    assert.deepEqual(await c(0).locator(".cpx-diff > .is-out, .cpx-diff > .is-in").evaluateAll((n) => n.map((q) => q.textContent.trim())), ["Taken out: two old", "Put in: TWO new"]);
    assert.match(await c(1).innerText(), /Renames your skill \/stale to \/fresh/); assert.match(await c(2).innerText(), /Delete a skill[\s\S]*<i>x<\/i>[\s\S]*can’t be brought back/);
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
