// THE SKILLS PAGE AND THE PLUGINS PANEL AS THE PERSON USES THEM (2026-12-22; docs/features/plugins-skills.md): the real page in
// Chromium over Coder's real server code for plugins, marketplaces and skills, a stand-in GitHub, and a stand-in for the chat's
// runner (its list of skills). No network, no AI call. FP_SHOT=<dir> saves pictures; FP_PUB: another copy of the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { saveSkill, addMarketplace, installFromMarketplace, installPlugin, setPluginEnabled, refreshMarketplace } from "../src/coder-plugins.mjs";
import { marketFiles } from "./features-plugins-scenarios.mjs";
import { chromium, skip, open, text, said, shot, ENV, ID, memBucket } from "./plugins-page-open.mjs";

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

test("FPP3 a marketplace and a plugin through their whole life on the page: wrong address, trust, install with what it needs, settings, off and on, update, uninstall, removed", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const [W, dark] of [[1300, false], [390, true]]) {
      const x = await open(b, { W, dark }); const { p, g, s } = x;
      const kit = (v) => ({ base: { files: { "skills/b/SKILL.md": "B" } }, kit: { manifest: { version: v, dependencies: ["base"], userConfig: { TOKEN: { type: "string", title: "Token", sensitive: true }, REGION: { type: "string", title: "Region" }, N: { type: "number", title: "Number", min: 1, max: 5 } } }, files: { "skills/hi/SKILL.md": "---\ndescription: Hi\n---\nHI" } } });
      const files = (v) => { const f = marketFiles("tools", kit(v)); const j = JSON.parse(f[".claude-plugin/marketplace.json"]); j.plugins.push({ name: "bad" }); f[".claude-plugin/marketplace.json"] = JSON.stringify(j); return f; };
      g.repo("acme/tools", { files: files("1.0.0") }); g.repo("other/tools", { files: files("1.0.0") });
      await x.panel(); await p.click('[data-pp-tab="markets"]');
      const add = async (src) => { await p.fill(".cpx-mkadd .cpx-in", src); await p.click(".cpx-mkadd button"); await p.waitForSelector('[data-pp-ask="mk-add"]'); assert.match(await text(p, '[data-pp-ask="mk-add"]'), new RegExp(src)); await p.click('[data-pp="ask-yes"]'); };
      await add("acme/nowhere"); await said(p, /No marketplace was found at acme\/nowhere/);
      await add("acme/tools"); await p.waitForSelector('[data-pp-mkbox="tools"]');
      await add("other/tools"); await said(p, /already have a marketplace called tools, from acme\/tools/);
      assert.equal(await p.locator('[data-pp-mkbox]').count(), 1);
      // A typed address stays when the page draws itself again.
      await p.fill(".cpx-mkadd .cpx-in", "acme/next"); await p.fill(".cpx-panel .cpx-q", "k"); await p.fill(".cpx-panel .cpx-q", "");
      assert.equal(await p.inputValue(".cpx-mkadd .cpx-in"), "acme/next");
      await p.click('[data-pp-tab="errors"]'); assert.match(await text(p, ".cpx-errs"), /tools.*1 entry of its list left out: bad: it has no source/);
      await p.click('[data-pp-tab="catalog"]'); await p.click('[data-pp="mk-install"][data-pp-name="kit"]');
      await p.waitForSelector('[data-pp="trust-yes"]'); assert.match(await text(p, ".cpx-trust"), /github\.com\/acme\/tools/);
      await shot(p, "plugin-trust-" + W); assert.equal(s.calls.filter((c) => c === "POST plugins").length, 0, "nothing before the answer");
      await p.click('[data-pp="trust-yes"]'); await said(p, /kit@tools is installed.*It needs base@tools, installed with it/);
      await shot(p, "plugin-installed-" + W);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await p.click('[data-pp-tab="installed"]');
      // Settings: what was typed stays when saving fails.
      await p.click('[data-pp="cfg"][data-pp-name="kit@tools"]'); await p.fill('[name="TOKEN"]', "typed-secret"); await p.fill('[name="REGION"]', "eu");
      s.fail = "503"; await p.click('.cpx-cfg button[type="submit"]'); await p.waitForSelector(".cpx-cfg .cpx-err");
      assert.equal(await p.inputValue('[name="TOKEN"]'), "typed-secret"); assert.equal(await p.inputValue('[name="REGION"]'), "eu");
      await shot(p, "plugin-settings-failed-" + W);
      assert.ok(await p.evaluate(() => document.querySelector(".cpx-cfg").clientWidth) >= 240, "the settings can be read on a phone");
      s.fail = ""; await p.click('.cpx-cfg button[type="submit"]'); await p.waitForFunction(() => !document.querySelector(".cpx-cfg .cpx-err"), null, { timeout: 8000 }).catch(async () => assert.fail("still: " + await text(p, ".cpx-cfg .cpx-err")));
      await p.waitForFunction(() => /saved/i.test((document.querySelector(".cpx-panel .cpx-note") || {}).textContent || ""));
      // The one it needs can't be turned off alone; both off, then on together.
      await p.evaluate(() => document.querySelector('[data-pp-on="base@tools"]').click()); await said(p, /kit@tools needs base@tools\. Turn it off first/);
      assert.equal(await p.isChecked('[data-pp-on="base@tools"]'), true);
      for (const id of ["kit@tools", "base@tools"]) { await p.evaluate((i) => document.querySelector('[data-pp-on="' + i + '"]').click(), id); await said(p, new RegExp((id === "base@tools" ? "base" : "kit") + ".* is off")); }
      await p.click('[data-pp="fold"]'); await p.evaluate(() => document.querySelector('[data-pp-on="kit@tools"]').click()); await said(p, /is on in your chats\. Also on, because it needs it: base@tools/);
      // Updated, uninstalled, and its marketplace removed with what is left of it.
      g.repo("acme/tools", { files: files("2.0.0") });
      await p.click('[data-pp="update"][data-pp-name="kit@tools"]'); await said(p, /2\.0\.0/);
      await p.click('[data-pp-tab="markets"]'); await p.click('[data-pp="mk-remove"][data-pp-name="tools"]'); await p.waitForSelector('[data-pp-ask="mk-remove"]');
      assert.match(await text(p, '[data-pp-ask="mk-remove"]'), /2 plugins/); await p.click('[data-pp="ask-yes"]');
      await p.waitForFunction(() => !document.querySelector("[data-pp-mkbox]"));
      assert.deepEqual(JSON.parse(x.bucket.m.get("coder/u1/plugins.json")), []);
      assert.deepEqual(x.errors, []); await x.done();
    }
  } finally { await b.close(); }
});

test("FPP4 a marketplace of 1,000 plugins is searched at once; the panel when the server fails says so and not that nothing is installed", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b, {}); const { p, g, s } = x, list = {};
    for (let i = 0; i < 1000; i++) list["p" + i] = {};
    const f = marketFiles("huge", list); g.repo("acme/huge", { files: { ".claude-plugin/marketplace.json": f[".claude-plugin/marketplace.json"] } });
    await x.panel(); await p.click('[data-pp-tab="markets"]'); await p.fill(".cpx-mkadd .cpx-in", "acme/huge"); await p.click(".cpx-mkadd button"); await p.click('[data-pp="ask-yes"]'); await p.waitForSelector('[data-pp-mkbox="huge"]');
    await p.click('[data-pp-tab="catalog"]'); assert.ok(await p.locator(".cpx-panel .cpx-prow").count() >= 1000);
    const t = Date.now(); await p.fill(".cpx-panel .cpx-q", "p999"); assert.equal(await p.locator(".cpx-panel .cpx-prow").count(), 1); assert.ok(Date.now() - t < 5000);
    await x.done();
    const y = await open(b, {}); y.s.fail = "offline"; await y.panel(); await y.p.waitForSelector(".cpx-panel .cpx-err");
    assert.doesNotMatch(await text(y.p, ".cpx-panel"), /No plugins installed yet/);
    assert.deepEqual([...x.errors, ...y.errors], []); await y.done();
  } finally { await b.close(); }
});

// ── INSTALLED, NEXT TO SKILLS AND CONNECTORS (2026-12-22) ──────────────────────────────────────────────────────────────────
/** Believable sample plugins: a team's marketplace, a public one, one of Coder's own; one off, one with settings, one with an update. */
async function sample(x) {
  const team = (v) => marketFiles("acme-team", {
    "release-notes": { entry: { version: v, description: "Writes the release notes from what was merged since the last tag, in your team's voice.", category: "writing" }, manifest: { version: v }, files: { "skills/draft-notes/SKILL.md": "---\ndescription: Drafts the notes\n---\nDraft.", "skills/tag-release/SKILL.md": "---\ndescription: Tags it\n---\nTag." } },
    "ticket-sync": { entry: { version: "2.1.0", description: "Reads the ticket a branch is for and keeps its status up to date.", category: "project management" }, manifest: { version: "2.1.0", userConfig: { TOKEN: { type: "string", title: "API token", description: "Made on your tracker's settings page", sensitive: true }, PROJECT: { type: "string", title: "Project key" }, COMMENT: { type: "boolean", title: "Comment on the ticket when done" } } }, files: { "skills/ticket/SKILL.md": "---\ndescription: Reads a ticket\n---\nRead." } },
    "db-review": { entry: { version: "0.9.2", description: "Checks database migrations for locks and lost data before they run.", category: "database" }, manifest: { version: "0.9.2" }, files: { "skills/review-migration/SKILL.md": "---\ndescription: Reviews one\n---\nReview." } },
  });
  x.g.repo("acme/coder-plugins", { files: team("1.3.0") });
  const f = { fetchFn: x.g.fetchFn };
  assert.ok((await addMarketplace(x.bucket, "u1", "acme/coder-plugins", f)).ok);
  for (const n of ["release-notes", "ticket-sync", "db-review"]) { const r = await installFromMarketplace(x.bucket, "u1", n, "acme-team", f); assert.ok(r.ok, r.error); }
  assert.ok((await installPlugin(x.bucket, "u1", "code-review")).ok);
  await setPluginEnabled(x.bucket, "u1", "db-review@acme-team", false);
  x.g.repo("acme/coder-plugins", { files: team("1.4.0") });
  assert.ok((await refreshMarketplace(x.bucket, "u1", "acme-team", f)).ok);
}
const path_ = (p) => new URL(p.url()).pathname;
const PANE = '.pgx-pane[data-hub-pane="installed"]';
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector(".cd-page").scrollWidth <= document.querySelector(".cd-page").clientWidth + 1);

test("FPP5 Installed next to Skills and Connectors, both looks, light and dark, computer and phone: the panel, its address, reload, back, the switch, Update only when there is one, settings, Remove", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const [W, dark, newLook] of [[1300, false, false], [390, true, false], [1300, true, true], [390, false, true]]) {
      const x = await open(b, { W, dark, newLook, H: W < 500 ? 800 : 900, scale: process.env.FP_SHOT ? 2 : 1 }); const { p } = x; await sample(x);
      const tag = (W < 500 ? "phone" : "computer") + (dark ? "-dark" : "-light") + (newLook ? "-new-layout" : "");
      await p.evaluate(() => document.querySelector("#cdSidePlugins").click()); await p.waitForSelector('.pgx-pane[data-hub-pane="skills"] .cx-table');
      assert.equal(path_(p), "/plugins/skills", "the sidebar still opens Skills");
      await p.waitForFunction(() => document.querySelectorAll(".pgx-tab i").length === 3);
      assert.deepEqual(await p.$$eval(".pgx-tab", (l) => l.map((t) => t.textContent.replace(/\d+$/, ""))), ["Skills", "Connectors", "Installed"]);
      await p.click('[data-hub-tab="installed"]'); await p.waitForSelector(PANE + ' [data-pp-row="ticket-sync@acme-team"]');
      assert.equal(path_(p), "/plugins"); assert.equal(await text(p, '[data-hub-tab="installed"] i'), "4");
      assert.equal(await p.getAttribute('[data-hub-tab="installed"]', "aria-selected"), "true");
      assert.equal(await p.locator('.cd-sure').count(), 0, "part of the page, not a window");
      assert.ok(await wide(p)); await shot(p, "plugins-installed-" + tag);
      assert.deepEqual(await p.$$eval(PANE + ' [data-pp="update"]', (l) => l.map((e) => e.dataset.ppName)), ["release-notes@acme-team"], "Update only where the list has a newer version");
      assert.equal(await p.locator(PANE + ' input[type="checkbox"]:not([role="switch"])').count(), 0);
      // Reload, back and forward keep the place, as for the other two.
      await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector(PANE + ' [data-pp-row="ticket-sync@acme-team"]', { timeout: 20_000 });
      await p.click('[data-hub-tab="connectors"]'); await p.waitForSelector('.pgx-pane[data-hub-pane="connectors"]'); assert.equal(path_(p), "/plugins/connectors");
      await p.goBack(); await p.waitForSelector(PANE + ' [data-pp-row="ticket-sync@acme-team"]'); await p.goForward(); await p.waitForSelector('.pgx-pane[data-hub-pane="connectors"]'); await p.goBack(); await p.waitForSelector(PANE + ' [data-pp-row="ticket-sync@acme-team"]');
      // Update: done, and its button is gone.
      await p.click('[data-pp="update"]'); await said(p, /1\.3\.0 → 1\.4\.0/); assert.equal(await p.locator(PANE + ' [data-pp="update"]').count(), 0);
      // Settings.
      await p.click('[data-pp="cfg"][data-pp-name="ticket-sync@acme-team"]'); await p.fill('[name="PROJECT"]', "SHOP"); assert.ok(await wide(p));
      if (W > 500) await p.fill('[name="TOKEN"]', "sample"); await p.locator(".cpx-cfg").scrollIntoViewIfNeeded(); await shot(p, "plugins-installed-settings-" + tag);
      await p.click('.cpx-cfg button[type="submit"]'); await said(p, /Saved the settings of ticket-sync@acme-team/);
      // Off and on; the ones off are folded, as in the panel.
      await p.evaluate(() => document.querySelector('[data-pp-on="code-review"]').click()); await said(p, /code-review is off/);
      await p.click('[data-pp="fold"]'); await p.evaluate(() => document.querySelector('[data-pp-on="code-review"]').click()); await said(p, /code-review is on/);
      // Discover and Marketplaces are the panel's own.
      await p.click('[data-pp-tab="markets"]'); await p.waitForSelector('[data-pp-mkbox="acme-team"]'); assert.ok(await wide(p)); assert.ok(await p.evaluate(() => { const m = document.querySelector("[data-pp-mkbox]").getBoundingClientRect(); return [...document.querySelectorAll(".cpx-mk-h > *")].every((x) => x.getBoundingClientRect().right <= m.right); }), "a marketplace's buttons stay in its box"); await shot(p, "plugins-installed-marketplaces-" + tag);
      await p.click('[data-pp="hub-add"]'); assert.equal(await p.getAttribute('[data-pp-tab="catalog"]', "aria-selected"), "true"); assert.ok(await wide(p)); await shot(p, "plugins-installed-discover-" + tag);
      await p.click('[data-pp-tab="installed"]');
      // Remove asks; the number follows.
      await p.click('[data-pp="remove"][data-pp-name="release-notes@acme-team"]'); await p.waitForSelector('[data-pp-ask="uninstall"]'); await shot(p, "plugins-installed-remove-" + tag);
      await p.click('[data-pp="ask-keep"]'); await said(p, /release-notes@acme-team is removed/); await p.waitForFunction(() => document.querySelector('[data-hub-tab="installed"] i').textContent === "3");
      await p.click(".cd-page-back"); await p.waitForFunction(() => !document.querySelector(".cd-page")); assert.equal(path_(p), "/");
      assert.deepEqual(x.errors, []); await x.done();
    }
  } finally { await b.close(); }
});

test("FPP6 Installed with the keyboard alone: it keeps its place through every change, a question takes it and gives it back, Escape leaves the question, then the page", skip, async () => {
  const b = await chromium.launch();
  try {
    const x = await open(b, {}); const { p } = x; await sample(x);
    const at = () => p.evaluate(() => { const a = document.activeElement; return a.dataset.hubTab || a.dataset.ppTab || (a.dataset.ppOn && "switch " + a.dataset.ppOn) || (a.dataset.pp && [a.dataset.pp, a.dataset.ppName].filter(Boolean).join(" ")) || a.className || a.tagName; });
    const tabTo = async (want) => { for (let i = 0; i < 60; i++) { if (await at() === want) return; await p.keyboard.press("Tab"); } assert.fail("Tab never reached " + want + ", it is at " + await at()); };
    await x.skillsPage(); await p.focus('[data-hub-tab="skills"]'); await tabTo("installed"); await p.keyboard.press("Enter");
    await p.waitForSelector(PANE + ' [data-pp-row="ticket-sync@acme-team"]'); assert.equal(await at(), "installed");
    await tabTo("catalog"); await p.keyboard.press("Enter"); assert.equal(await at(), "catalog");
    await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Enter"); assert.equal(await at(), "installed");
    await tabTo("switch code-review"); await p.keyboard.press("Space"); await said(p, /code-review is off/); assert.notEqual(await at(), "BODY");
    await p.focus('[data-pp="fold"]'); await p.keyboard.press("Enter"); assert.equal(await at(), "fold");
    await tabTo("switch code-review"); await p.keyboard.press("Space"); await said(p, /code-review is on/); await p.waitForFunction(() => document.activeElement.dataset.ppOn === "code-review");
    await p.focus('[data-pp="remove"][data-pp-name="ticket-sync@acme-team"]'); await p.keyboard.press("Enter"); assert.equal(await at(), "ask-no");
    await p.keyboard.press("Escape"); assert.equal(await p.locator("[data-pp-ask]").count(), 0); assert.equal(await at(), "remove ticket-sync@acme-team");
    await p.focus(".cpx-q"); await p.keyboard.type("migra"); assert.equal(await p.inputValue(".cpx-q"), "migra"); assert.equal(await p.evaluate(() => document.activeElement.className), "cpx-q");
    await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".cd-page")); assert.equal(path_(p), "/");
    assert.deepEqual(x.errors, []); await x.done();
  } finally { await b.close(); }
});

test("FPP7 no plugins yet: one line and a button to browse; /plugin and a chat card's Manage and Add end on the same Installed page, and reload stays there", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const [W, dark] of [[1300, false], [390, true]]) {
      const x = await open(b, { W, dark, scale: process.env.FP_SHOT ? 2 : 1, events: [{ type: "plugins_suggest", id: "sg1", reason: "You asked for reviews.", plugins: [{ name: "code-review", description: "Reviews", contents: "1 skill", installed: true }, { name: "db-review@acme-team", description: "Migrations", contents: "from the acme-team marketplace" }] }] }); const { p } = x;
      const typed = async (t) => { await p.fill("#cdIn", t); if (!t.includes(" ")) await p.keyboard.press("Escape"); /* (closes the / menu) */ await p.focus("#cdIn"); await p.keyboard.press("Enter"); };
      await typed("/plugin"); await p.waitForSelector(PANE + " .cpx-empty-box"); assert.equal(path_(p), "/plugins");
      assert.equal(await text(p, ".pgx-pbody"), "No plugins installed yet.Browse plugins"); assert.equal(await text(p, '[data-hub-tab="installed"] i'), "0");
      await shot(p, "plugins-installed-none-" + (W < 500 ? "phone-dark" : "computer-light"));
      await p.click('.pgx-pbody [data-pp="hub-add"]'); await p.waitForSelector(PANE + ' [data-pp="install"][data-pp-name="code-review"]');
      await p.click(".cd-page-back"); await sample(x);
      await p.click('[data-cpx="manage"]'); await p.waitForSelector(PANE + ' [data-pp-row="code-review"]'); assert.equal(await p.inputValue(".cpx-q"), "code-review"); assert.equal(await p.locator(PANE + " .cpx-prow").count(), 1);
      await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector(PANE + ' [data-pp-row="ticket-sync@acme-team"]', { timeout: 20_000 });
      await p.click(".cd-page-back"); await p.waitForSelector('.gf-item[data-chat="' + ID + '"]', { state: "attached", timeout: 15000 }); await p.evaluate((id) => document.querySelector('.gf-item[data-chat="' + id + '"]').click(), ID); await p.waitForSelector("#cdIn");
      await typed("/plugin install release-notes@acme-team"); await said(p, /already installed\. To get a newer version, use Update/); assert.equal(path_(p), "/plugins"); assert.equal(await p.locator(PANE + ' [data-pp="update"]').count(), 1);
      await p.click(".cd-page-back"); await typed("/plugin install code-review-x@acme-team"); await said(p, /has no plugin called code-review-x/);
      assert.deepEqual(x.errors, []); await x.done();
    }
  } finally { await b.close(); }
});
