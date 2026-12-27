// THE SKILLS PAGE AS THE PERSON USES THEM (2026-12-22; docs/features/plugins-skills.md): the real page in
// Chromium over Coder's real server code for plugins, marketplaces and skills, a stand-in GitHub, and a stand-in for the chat's
// runner (its list of skills). No network, no AI call. FP_SHOT=<dir> saves pictures; FP_PUB: another copy of the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { saveSkill } from "../src/coder-plugins.mjs";
import { chromium, skip, open, text, said, shot } from "./plugins-page-open.mjs";

const many = [...Array.from({ length: 300 }, (_, i) => ({ name: "step-" + String(i).padStart(3, "0"), description: "Does step " + i + " of the release", user: true, model: true, body: "BODY " + i, dir: "/w/calc/.coder/skills/step-" + i })),
  { name: "ship", description: "Ships it", argHint: "[tag]", user: true, model: false, body: "SHIP", dir: "/w/calc/.coder/skills/ship" }, { name: "odd", description: "<b>bold</b> & \"q\" 日本語 " + "w".repeat(400), user: true, model: true, body: "<script>window.bad=1</script>", dir: "/w/calc/.coder/skills/odd" }];

test("FPP1 the Skills page with 300 skills, on a computer and a phone, light and dark, in both looks: all listed, searched, opened, back where you were", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const [W, dark, newLook] of [[1300, false, false], [390, true, false], [1300, true, true]]) {
      const x = await open(b, { W, dark, newLook, H: W < 500 ? 800 : 900, skills: many }); const { p } = x;
      x.s.issues = ["Skill file did not load as written: .coder/skills/big/SKILL.md (it is over 256 KB)"];
      await saveSkill(x.bucket, "u1", { name: "mine", description: "Saved one", body: "MINE-BODY" });
      assert.equal(await p.locator("#gfPlaces").count(), newLook ? 1 : 0);
      await x.skillsPage();
      await p.waitForFunction(() => document.querySelectorAll('.sk-row').length >= 303 && [...document.querySelectorAll(".sk-row")].filter((r) => /step-|\/ship|\/odd|\/mine/.test(r.dataset.skOpen ? "/" + r.dataset.skOpen : "")).length === 303);
      assert.match(await text(p, ".sk-issue"), /over 256 KB/);
      await shot(p, "skills-" + W + (dark ? "-dark" : "") + (newLook ? "-new" : ""));
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "nothing wider than the screen");
      await p.fill("#skQ", "step 299"); assert.equal(await p.locator(".sk-row").count(), 1);
      assert.equal(await p.evaluate(() => document.activeElement.id), "skQ");
      await p.locator(".sk-row").click();
      assert.match(await text(p, ".sk-text"), /BODY 299/);
      assert.match(await text(p, ".sk-how"), /loads it by itself/);
      await p.click('[data-sk="back"]'); assert.equal(await p.inputValue("#skQ"), "step 299");
      await p.fill("#skQ", "no such thing"); assert.match(await text(p, ".sk-empty"), /No skill matches/);
      await p.fill("#skQ", "ship"); await p.locator(".sk-row").first().click();
      assert.match(await text(p, ".sk-how"), /\/ship \[tag\]\. It runs only when you type it\.$/, "a skill that only you may run says so");
      await p.click('[data-sk="back"]');
      await p.fill("#skQ", "bold"); await p.locator(".sk-row").first().click();
      assert.match(await text(p, ".sk-text"), /<script>/); assert.equal(await p.evaluate(() => window.bad), undefined);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "a long word breaks");
      await p.click('[data-sk="back"]'); await p.fill("#skQ", "mine"); await p.locator(".sk-row").first().click();
      await p.waitForFunction(() => /MINE-BODY/.test((document.querySelector(".sk-text") || {}).textContent || ""));
      await p.click('[data-sk="remove"]'); await p.click(".cd-sure-yes"); await p.waitForFunction(() => /\/mine is deleted/.test((document.querySelector(".cx-note") || {}).textContent || ""));
      assert.deepEqual(x.errors, []); await x.done();
    }
  } finally { await b.close(); }
});

test("FPP2 the Skills page when the server fails or can't be reached: it says so, claims nothing, and works again", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b, {}); const { p, s } = x;
    s.fail = "503"; await x.skillsPage(); await p.waitForSelector(".cpx-err");
    assert.match(await text(p, ".cpx-err"), /storage is having trouble/);
    await p.click('[data-tab="discover"]');
    assert.doesNotMatch(await text(p, ".pgx-pane"), /Every skill in Discover is in Yours/, "not known: not said");
    await shot(p, "skills-fail");
    s.fail = ""; await x.again(); await p.waitForSelector('[data-tab="discover"]'); await p.click('[data-tab="discover"]');
    await p.waitForSelector('[data-sk="add"]', { timeout: 5000 });
    const n = await p.locator('[data-sk="add"]').count(), name = await p.getAttribute('[data-sk="add"]', "data-sk-name");
    s.fail = "offline"; await p.locator('[data-sk="add"]').first().click();
    await p.waitForFunction(() => /could not be added|reach|offline|connection/i.test((document.querySelector(".cx-note") || {}).textContent || ""));
    s.fail = ""; await x.again(); await p.click('[data-tab="discover"]'); await p.waitForSelector('[data-sk="add"]');
    s.slow = 150; s.calls.length = 0;
    await p.evaluate(() => { const go = () => document.querySelector('[data-sk="add"]').click(); go(); go(); go(); });
    await p.waitForFunction((nm) => new RegExp("/" + nm + " is added").test((document.querySelector(".cx-note") || {}).textContent || ""), name);
    assert.equal(s.calls.length, 1, "pressed three times, added once");
    assert.equal(await p.locator('[data-sk="add"]').count(), n - 1);
    assert.deepEqual(x.errors, []); await x.done();
  } finally { await b.close(); }
});

// (FPP3 to FPP7, the old plugins panel: from-github-page-1227.test.mjs since 2026-12-27.)
