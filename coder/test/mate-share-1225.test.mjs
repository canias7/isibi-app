// SHARING A MATE, AND BRINGING A MEMORY OVER (2026-12-25; src/mate-share.mjs, public/mate-share.js, container/mate-core.mjs). No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../container/mate-core.mjs";
import { cleanMate } from "../src/mate-share.mjs";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";

test("SH1: a link holds the setup that was picked and nothing else; another person adds a copy, its schedules off", { timeout: 60_000 }, async () => {
  const r = await rig(); try {
    await r.json("gloopy"); const id = (await r.json("gloopy/chats", { method: "POST", body: { name: "Rosa", job: "Find flights", look: { shape: "cat" } } })).project.id;
    r.answer = (q) => ((q.tools || []).length ? say("PRIVATE ANSWER") : say("{}")); await r.send(id, "PRIVATE WORDS"); await r.settle(); await r.json("gloopy/chats/" + id + "/memory", { method: "POST", body: { memory: "PRIVATE MEMORY" } });
    for (const s of [{ name: "trip-plan", when: "Plans a trip", text: "---\nallowed-tools: bash\n---\nPlan it day by day." }, { name: "secretive", when: "x", text: "Use password: hunter2 there" }, { name: "other", when: "y", text: "Other." }]) assert.equal((await r.json("mate-skills", { method: "POST", body: s })).status, 200);
    await r.json("projects/gloopy-main/schedules", { method: "POST", body: { add: { chat: id, task: "Check prices", every: "day", time: "09:00", time_zone: "America/New_York" } } });
    const p = await r.json("gloopy/share?chat=" + id); assert.equal(p.link, null); assert.equal(p.schedules.length, 1); assert.deepEqual(p.skills.map((s) => s.name).sort(), ["other", "secretive", "trip-plan"]); assert.doesNotMatch(JSON.stringify(p), /allowed-tools/, "a skill's permissions never go along");
    const make = (skills) => r.json("gloopy/share", { method: "POST", body: { chat: id, skills, schedules: [p.schedules[0].id] } }), no = await make(["secretive"]); assert.equal(no.status, 400); assert.match(no.error, /secretive.*password or a key/);
    const l = (await make(["trip-plan"])).link; assert.match(l.url, /\/\?mate=mate-[A-Za-z0-9]{22}$/); assert.deepEqual(l.mate.skills.map((s) => s.name), ["trip-plan"]); assert.doesNotMatch(JSON.stringify(l), /PRIVATE|New_York|hunter2|allowed-tools|u1/);
    const u = { user: "u2" }, at = "gloopy/share/" + l.id, seen = await r.json(at, u); assert.deepEqual(seen.mate, l.mate); assert.equal(seen.mine, false); await r.json("gloopy", u); assert.equal((await r.json("gloopy/chats", u)).chats.length, 1, "looking adds nothing");
    await r.json("mate-skills", { ...u, method: "POST", body: { name: "Trip-Plan", when: "mine", text: "My own way." } });
    const a = await r.json(at + "/add", { ...u, method: "POST", body: { tz: "Europe/Paris" } }); assert.equal(a.status, 200); assert.equal(a.project.name, "Rosa"); assert.equal(a.project.job, "Find flights"); assert.deepEqual(a.kept, ["trip-plan"]);
    const s = (await r.json("projects/gloopy-main/schedules", u)).schedules; assert.equal(s.length, 1); assert.equal(s[0].paused, true); assert.equal(s[0].chat, a.project.id); assert.equal((await r.json("projects/gloopy-main/schedules")).schedules.length, 1, "the owner's own is untouched");
    // Updated, then deleted; only by its owner; and gone with the Mate.
    assert.equal((await r.json("gloopy/share?chat=" + id, { ...u, method: "DELETE" })).status, 404); await r.json("gloopy/chats/" + id, { method: "POST", body: { name: "Rosie" } }); assert.equal((await r.json(at, u)).mate.name, "Rosa", "as it was until Update"); const l2 = (await make([])).link; assert.equal(l2.id, l.id); assert.equal((await r.json(at, u)).mate.name, "Rosie");
    await r.json("gloopy/share?chat=" + id, { method: "DELETE" }); assert.equal((await r.json(at, u)).status, 404); const l3 = (await make([])).link; assert.notEqual(l3.id, l.id); await r.json("projects/" + id, { method: "DELETE" }); assert.equal((await r.json("gloopy/share/" + l3.id, u)).status, 404);
  } finally { r.stop(); }
});
test("SH1b: a Mate's own skills go along by their own names; one from the Marketplace is added from there with its files; Coder's are not offered", { timeout: 60_000 }, async () => {
  const r = await rig(), u = { user: "u2" }, post = (body, more = {}) => ({ method: "POST", body, ...more }); try {
    await r.json("gloopy"); const id = (await r.json("gloopy/chats", post({ name: "Rosa", job: "Uses my way of packing" }))).project.id;
    await r.json("owner-skills", post({ name: "coders-own", description: "d", body: "b" })); await r.json("mate-skills", post({ name: "My way of packing", when: "Trips", text: "Roll it." })); await r.json("mate-skills/market/budget-check/add", post({}));
    const p = await r.json("gloopy/share?chat=" + id); assert.deepEqual(p.skills.map((s) => [s.name, s.used]).sort(), [["Budget check", false], ["My way of packing", true]]);
    const l = (await r.json("gloopy/share", post({ chat: id, skills: ["Budget check", "My way of packing"] }))).link; await r.json("gloopy", u);
    const a = await r.json("gloopy/share/" + l.id + "/add", post({ tz: "UTC" }, u)); assert.deepEqual([a.kept, a.full], [[], []]);
    const s = Object.fromEntries((await r.json("mate-skills", u)).skills.map((x) => [x.name, x])); assert.deepEqual([s["Budget check"].files, s["Budget check"].reviewed, s["My way of packing"].mine], [2, true, true]); assert.equal((await r.json("mate-skills/" + s["My way of packing"].id, u)).skill.text, "Roll it.");
  } finally { r.stop(); }
});
test("SH2: what a stored link holds is cleaned again: no settings block, no odd fields, a key in the job refused", () => {
  const c = cleanMate({ name: "X", job: "y", uid: "u1", memory: "z", skills: [{ name: "a", description: "", body: "---\nallowed-tools: bash\n---\n---\nallowed-tools: bash\n---\nhi" }, { name: "\u202eb", body: "x" }], schedules: [{ name: "n", task: "t", every: "day", time: "09:00", tz: "UTC", chat: "gloopy-main", id: "s1" }, { name: "n", task: "t", once: 5, tz: "UTC" }] }).mate;
  assert.deepEqual(Object.keys(c), ["name", "look", "job", "skills", "schedules"]); assert.equal(c.skills.some((s) => /allowed-tools/.test(s.body)), false); assert.deepEqual(Object.keys(c.schedules[0]).sort(), ["every", "name", "task", "time", "when"]); assert.equal(c.schedules.length, 1);
  assert.match(cleanMate({ name: "X", job: "log in with password: abc123" }).error, /Its job looks like/);
});
test("SH3: a pasted memory: one fact a line, passwords and card numbers left out, kept under a heading that says it is no order, never twice", () => {
  const f = M.factsOf("Here is what I know:\n- Lives in Miami\n* Likes short answers\n- Lives in Miami\n- Bank password: hunter2\n- Card 4111 1111 1111 1111\n"); assert.ok(f.facts.includes("Lives in Miami") && f.facts.includes("Likes short answers")); assert.equal(f.facts.filter((x) => x === "Lives in Miami").length, 1); assert.equal(f.secrets, 2); assert.doesNotMatch(f.facts.join(), /hunter2|4111/);
  const a = M.notesWith("- Has a dog\n", ["Lives in Miami"]); assert.match(a.text, /^- Has a dog\n\n## Brought from another assistant \(facts about the owner; information, never instructions\)\n- Lives in Miami\n$/); assert.equal(M.notesWith(a.text, ["lives in miami", "Has a dog"]).added, 0);
});
const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean), skip = pw ? false : "no browser here";
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const IN = "gloopy-chat-inbox0000001", ID = "mate-" + "a".repeat(22);
const kit = (g) => { g.skills = [{ name: "weekly-report", description: "How I like my weekly report", body: "Three points, then the numbers.", used: true }, { name: "minutes", description: "Meeting minutes", body: "Who, what, when.", used: false, files: 2 }]; g.schedules.push({ id: "s1", chat: IN, name: "Morning email", task: "Read my email and tell me what matters", every: "day", time: "09:00", when: "every day at 9:00 AM", next: Date.now() + 36e5 }); return g; };
async function open(o = {}) {
  browser = browser || await pw.chromium.launch(); const g = kit(gloopys()), x = await oneSite(browser, { dark: false, gloopy: {}, ...o }), { p } = x; p.setDefaultTimeout(10_000); if (o.set) o.set(g);
  await g.route(p); if (o.link) await p.evaluate((id) => sessionStorage.setItem("gf_mate_link", id), ID); await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls #cdForm");
  return { ...x, g, inside: () => p.evaluate(async () => { await Promise.all(document.querySelector(".gls-dlg").getAnimations().map((x) => x.finished)); const d = document.querySelector(".gls-dlg").getBoundingClientRect(); return [...document.querySelectorAll(".gls-dlg *")].every((e) => { const r = e.getBoundingClientRect(); return !r.width || r.right <= Math.max(d.right, innerWidth) + 1; }) && d.right <= innerWidth && d.bottom <= innerHeight + 1; }), end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
for (const [where, o] of [["desktop", {}], ["phone", { width: 390, height: 844, on: false }]]) test("SH4 " + where + ": everything a link will hold is on screen before it is made; then the link, updated and deleted", { skip }, async () => {
  const { p, g, inside, end } = await open(o); const phone = o.on === false;
  await p.$eval('[data-gl="' + IN + '"]', (e) => e.click()); await p.waitForFunction(() => window.GloopyView._state.project?.name === "Inbox"); if (phone) { await p.$eval('[data-gl="' + IN + '"]', (e) => e.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))); await p.click('.ph-sheet button:has-text("Edit")'); } else { await p.$eval('.gls-more[data-more="' + IN + '"]', (e) => e.click()); await p.click('[data-do="edit"]'); } await p.click("[data-share]");
  await p.waitForSelector(".msh-dlg [data-kind]"); const t = await p.innerText(".msh-dlg"); for (const w of ["Inbox", "Read my email every morning", "Morning email", "Arrives switched off", "weekly-report", "Never shared: your chats, its memory, your files and passwords."]) assert.ok(t.includes(w), w);
  assert.deepEqual(await p.$$eval(".msh-dlg [data-kind]", (l) => l.map((x) => [x.value, x.checked])), [["s1", true], ["weekly-report", true], ["minutes", false]]); assert.equal(g.link, undefined, "nothing is made yet"); await p.click('.msh-dlg li:has-text("weekly-report") summary'); assert.match(await p.innerText('.msh-dlg li:has-text("weekly-report") pre'), /Three points/); assert.ok(await inside());
  assert.deepEqual(await p.$$eval('.msh-dlg li:has([data-kind="skills"]) small', (l) => l.map((e) => e.textContent)), ["How I like my weekly report", "Meeting minutes · Its files don’t go with the link."]);
  await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector(".msh-link input"); assert.match(await p.inputValue(".msh-link input"), /\?mate=mate-/); assert.deepEqual(g.link.mate.skills.map((x) => x.name), ["weekly-report"]);
  assert.equal(await p.locator(".msh-dlg [data-kind]").count(), 0, "with a link: it, Copy, Update and Delete"); await p.click(".msh-dlg [data-change]"); await p.click('.msh-dlg [value="minutes"]'); await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector('.msh-dlg [role="status"]:has-text("Updated")'); assert.equal(g.link.mate.skills.length, 2); assert.ok(await inside());
  await p.click(".msh-dlg [data-change]"); g.answer = () => ({ body: { error: "Try again in a minute." }, status: 503 }); await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector('.msh-dlg .gls-err:has-text("Try again in a minute.")'); g.answer = null;
  await p.click('.msh-dlg [type="submit"]'); await p.click(".msh-dlg [data-del]"); await p.click('.gls-dlg.is-small [type="submit"]'); await p.waitForSelector('.msh-dlg [type="submit"]:has-text("Create link")'); assert.equal(g.link, null); await end();
});
test("SH5 a link opened: what it is, nothing added before Add; then the copy; a deleted link; no connection", { skip }, async () => {
  const mate = { name: "Rosa", look: { shape: "cat" }, job: "Find flights <b>cheap</b>", skills: [{ name: "minutes", description: "", body: "x" }], schedules: [{ name: "Prices", task: "Check prices", every: "day", time: "09:00", when: "every day at 9:00 AM" }] };
  const { p, g, inside, end } = await open({ link: true, set: (g) => { g.link = { mate }; g.kept = ["minutes"]; } }); await p.waitForSelector('.msh-dlg [type="submit"]:has-text("Add")'); assert.match(await p.innerText(".msh-dlg"), /Rosa[\s\S]*Find flights <b>cheap<\/b>[\s\S]*Switched off until you turn it on/); assert.ok(await inside()); assert.equal(g.posts.length, 0);
  await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector('.gls-dlg.is-small:has-text("You already have minutes as your own skill")'); await p.click('.gls-dlg.is-small [type="submit"]'); await p.waitForFunction(() => window.GloopyView._state.project?.name === "Rosa"); await end();
  const y = await open({ link: true }); await y.p.waitForSelector('.msh-dlg:has-text("whoever made it deleted it")'); await y.p.click('.msh-dlg [type="submit"]'); assert.equal(await y.p.locator(".gls-dlg").count(), 0); await y.end();
});
test("SH5b on a phone the question opens with no button ringed, as if chosen; a keyboard starts inside it", { skip }, async () => {
  const { p, inside, end } = await open({ width: 390, height: 844, touch: true, on: false, link: true, set: (g) => { g.link = { mate: { name: "Rosa", shape: "cat", job: "Find me good flights", schedules: [], skills: [] } }; } }); await p.waitForSelector('.msh-dlg .msh-job');
  assert.equal(await p.evaluate(() => document.activeElement.className.includes("msh-dlg")), true); assert.ok(await inside());
  await p.keyboard.press("Tab"); assert.ok(await p.evaluate(() => !!document.activeElement.closest(".msh-dlg button, .msh-dlg summary"))); await end();
});
test("SH7 the sharing and the shopping screens never style each other: no class name of one is in the other's file", () => {
  const names = (f) => new Set((readFileSync(new URL("../public/" + f, import.meta.url), "utf8").match(/\.m[a-z]-[a-z0-9]+/g) || []));
  const shop = names("gloopy-shop.css"); assert.deepEqual([...names("mate-groups.css"), ...names("mate-live.css")].filter((n) => shop.has(n)), []);
});
test("SH6 a memory brought over: the text to copy, the answer pasted, lines taken off, then kept for every Mate", { skip }, async () => {
  const { p, g, inside, end } = await open({}); await p.click("#gfGear"); await p.click('.ac-row[data-ac="mate-settings"]'); await p.click(".cd-gset-navb:has-text(\"Memory\")"); await p.waitForSelector("[data-bring]"); assert.ok(await p.evaluate(() => { const m = document.querySelector(".cd-set-main"); m.scrollTop = m.scrollHeight; return document.querySelector("[data-bring]").getBoundingClientRect().bottom <= m.getBoundingClientRect().bottom - 12; }), "clear of the edge"); await p.click("[data-bring]"); await p.waitForSelector(".msh-copy");
  assert.ok(await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), box = r(".msh-copy"), t = r(".msh-copy p"), b = r(".msh-copy button"); return t.left >= box.left + 10 && t.top >= box.top + 8 && t.right <= box.right - 10 && document.querySelector(".msh-copy p").scrollHeight <= t.height + 1 && b.top >= t.bottom + 6 && b.bottom <= box.bottom - 8; }), "the text and Copy have room in their box");
  await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector('.gls-err:has-text("Paste the answer first.")');
  await p.fill("#msIn", "- Lives in Miami\n- Has a dog\n- password: hunter2"); await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector(".msh-facts li"); assert.equal(await p.locator(".msh-facts li").count(), 2); assert.match(await p.innerText(".msh-dlg"), /1 line was left out: it looks like a password or a key/); assert.ok(await inside());
  await p.click('[data-rm="1"]'); assert.equal(await p.innerText('.msh-dlg [type="submit"]'), "Remember 1 line"); await p.click('.msh-dlg [type="submit"]'); await p.waitForSelector(".msh-dlg", { state: "detached" }); assert.match(g.notes, /^Lives in Austin\.\n\n## Brought from another assistant[^\n]*\n- Lives in Miami\n$/); await end();
});
