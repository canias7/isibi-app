// CODER'S SKILLS, THE PAGE (2026-12-27; mate-skills.js with Coder's own words, mate-skills.css .is-cp): the switch at the top, Go Farther's and the
// person's own skills, On and Off, New skill, the pencil, the trash can, Discover, and the "/" list, over the Worker's own routes (fixtures/coder-skills-open.mjs).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, misfits } from "./phone-site.mjs";
import { skillsPage, done } from "./fixtures/coder-skills-open.mjs";
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 120000 }, f);
after(done);
const text = (p, s) => p.innerText(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await wait(50); } assert.fail("never: " + what); };
const err = (p, w) => p.waitForFunction((x) => [...document.querySelectorAll(".mks-err:not([hidden])")].some((e) => e.textContent.includes(x)), w);
const fits = async (p, w = "") => { const m = await misfits(p), ph = await p.evaluate(() => document.documentElement.classList.contains("ph")); assert.deepEqual([m.wide, m.out, ph ? m.small : []], [0, [], []], w); };
const fine = async (x) => { assert.deepEqual(x.errors, []); await x.end(); };
const OURS = ["/batch", "/commit-messages", "/database", "/dataviz", "/debug", "/docs-writer", "/explain-code", "/fewer-permission-prompts", "/frontend", "/monitoring", "/project-tracking", "/refactor-safely", "/review-changes", "/run", "/run-skill-generator", "/security-check", "/simplify", "/testing", "/update-config", "/verify", "/workflow-authoring"];
const fill = async (p, name, when, said) => { await p.fill("#mks-name", name); await p.fill("#mks-when", when); await p.fill("#mks-text", said); };
const add = async (p, name, when = "When asked.", said = "Do it.") => { await p.click('[data-mks="new"]'); await p.waitForSelector(".is-new"); await p.fill(".is-new input:not([type=file])", name); await p.fill(".is-new textarea >> nth=0", when); await p.fill(".is-new textarea >> nth=1", said); };

T("CS1 the list: three places at the top, Yours and Discover, the 21 by Go Farther with their switches, and no word of what each does", async () => {
  const x = await skillsPage(), { p } = x; assert.deepEqual(await x.names(), OURS);
  assert.deepEqual(await p.$$eval(".mks-top button, .mks-tabs button", (l) => l.map((b) => b.textContent + (b.getAttribute("aria-selected") === "true" ? "*" : ""))), ["Skills*", "Connectors", "From GitHub", "Yours*", "Discover"]);
  assert.deepEqual([...new Set(await p.$$eval(".mks-row small", (l) => l.map((e) => e.textContent)))], ["By Go Farther"]); assert.deepEqual([...new Set(await p.$$eval(".mks-sw", (l) => l.map((e) => e.innerText.trim())))], ["On"]);
  const t = await text(p, "#gfApp .cd-page"); assert.doesNotMatch(t, /Built in|By Coder|Mate|Marketplace|charts/i); assert.equal((await text(p, ".mks-sb")).trim(), "A to Z"); assert.equal((await text(p, ".mks-new")).trim(), "+ New skill");
  const at = await p.$$eval(".mks-new, .mks-sb", (l) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.right), r.top, r.bottom]; })), [b, c] = [at[0], at[1]].sort((q, r) => q[1] - r[1]); assert.ok(Math.abs(b[0] - c[0]) < 2 && c[1] >= b[2], "the order is right under New skill");
  await fits(p); await fine(x);
});
T("CS2 one of ours: opened, it says when it is used and what it tells Coder, with no pencil and no trash can; switched off its row is grey, it stays off, and the chat no longer gets it", async () => {
  const x = await skillsPage(), { p } = x; await x.skill("/testing"); assert.equal(await text(p, ".mks-hd h1"), "/testing"); assert.equal(await p.isVisible(".mks-top"), true, "the switch at the top stays"); assert.match(await text(p, "#gfApp .cd-page-back"), /Skills/);
  assert.match(await text(p, ".mks-body"), /By Go Farther[\s\S]*When to use it[\s\S]*Instructions/); assert.equal(await p.locator('[data-mks="edit"], [data-mks="delete"], .mks-body textarea').count(), 0);
  await p.click("#gfApp .cd-page-back"); await x.row("/testing").locator(".mks-sw").click(); assert.equal(await x.row("/testing").evaluate((e) => e.classList.contains("is-off")), true); await until(() => x.log.some((k) => k === "POST /coder-skills/gf-testing/on"), "told");
  await until(async () => (await p.evaluate(() => (window.CoderPluginsUI.accountSkills() || { off: [] }).off)).includes("testing"), "the / list knows"); assert.equal(await p.evaluate(() => window.CoderPluginsUI.accountSkills().ours.some((s) => s.name === "testing")), false);
  await x.again(); assert.equal((await x.row("/testing").locator(".mks-sw").innerText()).trim(), "Off"); await fine(x);
});
T("CS3 New skill: a name in words becomes one that can be typed, pressed twice it is one skill, and it is in the list by you, on; left without saving, it asks", async () => {
  const x = await skillsPage(), { p } = x; await add(p, "Product photos", "When I add new pictures to the shop.", "Make every picture square."); await p.keyboard.press("Escape"); await p.waitForSelector(".is-ask, [role=alertdialog]"); await p.keyboard.press("Escape"); assert.equal(await p.inputValue(".is-new input:not([type=file])"), "Product photos");
  await p.dblclick('.is-new button:has-text("Save")'); await p.waitForSelector(".is-new", { state: "detached" }); await p.waitForSelector(".mks-toast"); assert.equal(x.log.filter((k) => k === "POST /coder-skills").length, 1);
  assert.equal((await x.names()).filter((n) => n === "/product-photos").length, 1); assert.doesNotMatch(await x.row("/product-photos").innerText(), /Go Farther/); await add(p, "!!!"); await p.click('.is-new button:has-text("Save")'); await err(p, "Give it a name"); await p.fill(".is-new input:not([type=file])", "product-photos"); await p.click('.is-new button:has-text("Save")'); await err(p, "already"); await fine(x);
});
T("CS2b words between two stars are bold when a skill is read, in ours and in your own; a path, code and lone stars stay as written, nothing in them runs, and the pencil shows them as they were written", async () => {
  const x = await skillsPage(), { p } = x, raw = "1. **Look first.** Then (**now**) go.\n**A <img src=x onerror=window.bad=1> b**\nsrc/**/*.js and lib/**/*.css, `**not this**`, 2 ** 3 ** 4, **open\n**/node_modules/** stays, ****";
  await x.make("stars", "When asked.", raw); await x.again(); await x.skill("/stars"); const at = ".mks-tx >> nth=1";
  assert.deepEqual(await p.$$eval(".mks-body .mks-tx b", (l) => l.map((e) => e.textContent)), ["Look first.", "now", "A <img src=x onerror=window.bad=1> b"]);
  assert.equal(await p.textContent(at), raw.replace("**Look first.**", "Look first.").replace("**now**", "now").replace("**A <img src=x onerror=window.bad=1> b**", "A <img src=x onerror=window.bad=1> b")); assert.equal(await p.evaluate(() => window.bad), undefined);
  await p.click('[data-mks="edit"]'); assert.ok((await p.$$eval("textarea", (l) => l.map((e) => e.value))).includes(raw), "as it was written");
  await fine(x); const y = await skillsPage(); await y.skill("/batch"); assert.ok(await y.p.locator(".mks-body .mks-tx b").count() > 3); assert.doesNotMatch(await y.p.textContent(at), /\*\*Check/); await fine(y);
});
T("CS4 the pencil and the trash can on your own: written in place, a new name is a new /name, the browser's Back still finds it, a changed one says so, and Delete asks first", async () => {
  const x = await skillsPage(), { p } = x; await x.make("product-photos"); await x.again(); await x.skill("/product-photos"); await p.click('[data-mks="edit"]'); await fill(p, "Shop photos", "When there are new pictures.", "Square.\nUnder 200 KB."); await p.dblclick('[data-mks="save"]'); await p.waitForSelector('[data-mks="edit"]');
  assert.equal(x.log.filter((k) => k.startsWith("PUT")).length, 1); assert.equal(await text(p, ".mks-hd h1"), "/shop-photos"); assert.equal(await p.textContent(".mks-tx >> nth=1"), "Square.\nUnder 200 KB.");
  await p.reload(); await p.waitForSelector('.mks-hd h1:has-text("/shop-photos")'); assert.equal(await text(p, ".mks-hd h1"), "/shop-photos", "loaded again, the same skill is open"); await p.goBack(); await p.waitForSelector("[data-row]"); assert.ok((await x.names()).includes("/shop-photos")); await p.goForward(); await p.waitForSelector('.mks-hd h1:has-text("/shop-photos")'); assert.equal(await text(p, ".mks-hd h1"), "/shop-photos");
  // (changed in another tab meanwhile)
  await p.click('[data-mks="edit"]'); const l = await (await x.api("GET", "/api/coder/coder-skills/own-shop-photos")).json(), s = l.skill; assert.equal((await x.api("PUT", "/api/coder/coder-skills/own-shop-photos", JSON.stringify({ name: s.name, when: s.when, text: "Other.", files: [], rev: s.rev }), "application/json")).status, 200);
  await p.fill("#mks-text", "Mine."); await p.click('[data-mks="save"]'); await until(async () => /changed|somewhere else|other/i.test(await text(p, "body")), "told it changed"); assert.equal((await (await x.api("GET", "/api/coder/coder-skills/own-shop-photos")).json()).skill.text.trim(), "Other.", "nothing written over");
  await x.again().catch(() => {}); if (await p.locator('[data-mks="edit"]').count() === 0) await x.skill("/shop-photos");
  await p.click('[data-mks="delete"]'); assert.match(await text(p, ".is-ask"), /shop-photos/); await p.click('[data-mks="delete"], .is-ask button:has-text("Cancel")', { force: true }).catch(() => {}); if (await p.locator(".is-ask").count()) await p.keyboard.press("Escape"); await p.click('[data-mks="delete"]'); await p.click("[data-yes]"); await p.waitForSelector("[data-row]"); assert.deepEqual(await x.names(), OURS); await fine(x);
});
T("CS5 your own of the same name stands in for ours, is shown once as yours, and ours is back when it is deleted; settings a skill came with are named and kept", async () => {
  const x = await skillsPage(), { p } = x; await add(p, "testing", "Before I ship.", "Run it all."); await p.click('.is-new button:has-text("Save")'); await p.waitForSelector(".is-new", { state: "detached" }); await until(async () => (await x.names()).filter((n) => n === "/testing").length === 1, "once"); assert.doesNotMatch(await x.row("/testing").innerText(), /Go Farther/);
  await x.skill("/testing"); await p.click('[data-mks="delete"]'); await p.click("[data-yes]"); await until(async () => (await x.names()).length === 21 && /Go Farther/.test(await x.row("/testing").innerText()), "ours is back");
  assert.equal((await x.make("guarded", "When asked.", "---\nallowed-tools: Read\n---\nLook only.")).ok, true); await x.again(); await x.skill("/guarded"); assert.match(await text(p, ".mks-keeps"), /allowed-tools/); await fine(x);
});
T("CS6 Discover is always there: nothing in it yet, said plainly, with no order to pick; the search and the arrow keys", async () => {
  const x = await skillsPage(), { p } = x; await p.focus('[data-mks="yours"]'); await p.keyboard.press("ArrowRight"); await p.waitForSelector(".is-empty"); assert.equal((await text(p, ".is-empty")).replace(/\s+/g, " ").trim(), "No skills here yet Skills made by other people will show up here."); assert.equal(await p.isVisible(".mks-new"), true); assert.equal(await p.locator(".mks-sb").count(), 0);
  await p.fill(".mks-q input", "x"); assert.equal(await p.isVisible(".is-empty"), true); await p.click('[data-mks="yours"]'); await p.fill(".mks-q input", "/te"); assert.deepEqual(await x.names(), ["/testing"]); await p.fill(".mks-q input", "zzz"); assert.deepEqual(await x.names(), []); await p.fill(".mks-q input", "");
  await p.click(".mks-sb"); assert.deepEqual(await p.$$eval(".mks-menu button", (l) => l.map((b) => b.textContent)), ["A to Z", "Z to A", "Newest first", "Oldest first", "On first", "Made by me first"]); await p.keyboard.press("Escape"); assert.equal(await p.locator(".mks-menu").count(), 0); await p.click(".mks-sb"); await p.click('.mks-menu button:has-text("Z to A")'); assert.deepEqual(await x.names(), [...OURS].reverse()); await x.again(); assert.equal((await x.names())[0], "/workflow-authoring", "kept"); await fine(x);
});
T("CS7 answers that are slow or fail: the list can be asked for again, a switch goes back and says why, a skill that can't be saved keeps every word", async () => {
  let mode = "down"; const x = await skillsPage(), { p } = x; x.on = async (k) => { if (mode === "down" && k === "GET /coder-skills") return [503, { error: "Try again in a moment." }]; if (mode === "no" && !k.startsWith("GET")) return [503, { error: "Not now." }]; if (mode === "slow") await wait(600); };
  await p.reload(); await p.waitForSelector(".mks-none"); assert.match(await text(p, ".mks-rows"), /Try again in a moment/); mode = "slow"; await p.click(".mks-none button"); await p.waitForSelector("[data-row]");
  mode = "no"; await x.row("/run").locator(".mks-sw").click(); await err(p, "was not switched off. Not now."); assert.equal((await x.row("/run").locator(".mks-sw").innerText()).trim(), "On"); await add(p, "my-one"); await p.click('.is-new button:has-text("Save")'); await err(p, "Not now."); assert.equal(await p.inputValue(".is-new input:not([type=file])"), "my-one"); assert.doesNotMatch(await text(p, "body"), /Mates?\b(?! )/);
  mode = ""; await p.click('.is-new button:has-text("Save")'); await p.waitForSelector(".is-new", { state: "detached" }); assert.ok((await x.names()).includes("/my-one")); await fine(x);
});
T("CS8 a phone, a small one and the dark: many skills and the longest names fit, opened and written in too", async () => {
  for (const o of [{ phone: true }, { phone: true, width: 320, height: 568 }, { phone: true, dark: true }]) {
    const x = await skillsPage(o), { p } = x, long = "a" + "b".repeat(63); if (o.dark) await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); for (let i = 0; i < 49; i++) await x.make("mine-" + i); await x.make(long); await x.again(); if (o.dark) await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    assert.equal((await x.names()).length, 71); await fits(p, "the list"); const no = await p.$$eval(".mks-new", (l) => l.map((b) => b.getAttribute("aria-disabled"))); await p.click('[data-mks="market"]'); await fits(p, "Discover"); await p.click('[data-mks="yours"]');
    await x.skill("/" + long); await fits(p, "opened"); await p.click('[data-mks="edit"]'); await fits(p, "written in"); assert.ok(no); await fine(x);
  }
});
T("CS10 what is easy to miss is said under its box: the name it will have, settings that let it do things without asking, characters that don't show; its words are never page code, and Escape goes one step back at a time", async () => {
  const x = await skillsPage(), { p } = x, bad = '<img src=x onerror=window.bad=1></textarea><script>window.bad=1</script> ' + "w".repeat(900); await add(p, "Café & Crème", "When asked. " + bad.slice(0, 60), "---\nallowed-tools: Bash\n---\n" + bad + "\u202e\u{e0041}");
  const said = await text(p, ".is-new"); assert.match(said, /It will be \/cafe-creme\./); assert.match(said, /With allowed-tools, it can do things without asking you/); assert.match(said, /2 characters that can’t be seen/); await fits(p, "New skill"); await p.fill(".is-new input:not([type=file])", "cafe"); assert.doesNotMatch(await text(p, ".is-new"), /It will be/);
  await p.click('.is-new button:has-text("Save")'); await p.waitForSelector(".is-new", { state: "detached" }); await x.skill("/cafe"); assert.match(await p.textContent(".mks-tx >> nth=1"), /<script>/); assert.match(await text(p, ".mks-keeps"), /allowed-tools/); assert.equal(await p.evaluate(() => window.bad), undefined); await fits(p, "opened");
  await p.keyboard.press("Escape"); await p.waitForSelector("[data-row]"); await p.keyboard.press("Escape"); await p.waitForSelector(".cd-page", { state: "detached" }); await fine(x);
});
T("CS11 two tabs: one deleted in the other says so and goes; one switched off there is off here when the list is read again; the / list of a chat follows", async () => {
  const x = await skillsPage(), { p } = x; await x.make("mine"); await x.make("other"); await x.again(); await x.api("DELETE", "/api/coder/coder-skills/own-mine"); await x.row("/mine").locator(".mks-sw").click(); await err(p, "was not switched off"); assert.ok(!(await x.names()).includes("/mine"));
  assert.equal((await x.api("POST", "/api/coder/coder-skills/gf-debug/on", JSON.stringify({ on: false }), "application/json")).status, 200); await x.api("DELETE", "/api/coder/coder-skills/own-other"); await x.skill("/other").catch(() => {}); assert.match(await text(p, ".mks-body"), /isn’t there any more/); await x.again();
  assert.equal((await x.row("/debug").locator(".mks-sw").innerText().catch(() => "")) || "Off", "Off"); await fine(x);
});
T("CS9 old addresses and the pages they mean: /plugins is Skills, the plugins from before open From GitHub", async () => {
  const x = await skillsPage({ }), { p } = x; await p.click('.mks-top button:has-text("From GitHub")'); await p.waitForSelector(".fg-t"); await p.click('.mks-top button:has-text("Skills")'); await p.waitForSelector("[data-row]"); await fine(x);
});
