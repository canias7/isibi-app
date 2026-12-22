// THE PLUGIN AND SKILL TOOLS AT THEIR FULL PARAMETERS AND LIMITS, NO AI CALL (2026-12-22; tool group 9 of the test program: skill,
// search_plugins, suggest_plugin_install, list_plugins, list_skills, search_skills, suggest_skills, propose_skills,
// suggest_connectors and tool_search). The first test runs test/plugins-ai-live.mjs with its scripted model (PLUGINSAI_DRY=1);
// the second drives the suggestion cards on the real page in Chromium, answered by Coder's real plugin and skill routes on
// storage in memory (nothing is fetched from a marketplace).
// A check that fails is a finding in docs/tool-by-tool.md, section 16; each one is listed in KNOWN, so a change to any of them
// (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as W from "../src/coder-plugins.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = path.join(HERE, "..", "public");
const SHOTS = process.env.CODER_SHOTS || "";

// (scenario | check name) of the findings; PS… is the finding's number in docs/tool-by-tool.md.
const KNOWN = new Set([
  "rules-ask|ask ListPlugins, answered No: list_plugins does nothing", // PS3
  "rules-ask|ask ListSkills, answered No: list_skills does nothing", // PS3
  "rules-ask|ask SearchPlugins, answered No: search_plugins does nothing", // PS3
  "rules-ask|ask SearchSkills, answered No: search_skills does nothing", // PS3
  "rules-ask|ask SuggestConnectors, answered No: suggest_connectors does nothing", // PS3
  "rules-ask|ask SuggestPluginInstall, answered No: suggest_plugin_install does nothing", // PS3
  "rules-ask|ask SuggestSkills, answered No: suggest_skills does nothing", // PS3
  "rules-ask|ask propose_skills, answered No: propose_skills does nothing", // PS3
  "rules-ask|each asked once", // PS3
  "rules-deny|deny ListPlugins: list_plugins is refused", // PS3
  "rules-deny|deny ListSkills: list_skills is refused", // PS3
  "rules-deny|deny SearchPlugins: search_plugins is refused", // PS3
  "rules-deny|deny SearchSkills: search_skills is refused", // PS3
  "rules-deny|deny SuggestConnectors: suggest_connectors is refused", // PS3
  "rules-deny|deny SuggestPluginInstall: suggest_plugin_install is refused", // PS3
  "rules-deny|deny SuggestSkills: suggest_skills is refused", // PS3
  "rules-deny|deny list_plugins (Coder's own name): refused", // PS3
  "rules-deny|deny list_skills (Coder's own name): refused", // PS3
  "rules-deny|deny propose_skills (Coder's own name): refused", // PS3
  "rules-deny|deny propose_skills: propose_skills is refused", // PS3
  "rules-deny|deny search_plugins (Coder's own name): refused", // PS3
  "rules-deny|deny search_skills (Coder's own name): refused", // PS3
  "rules-deny|deny suggest_connectors (Coder's own name): refused", // PS3
  "rules-deny|deny suggest_plugin_install (Coder's own name): refused", // PS3
  "rules-deny|deny suggest_skills (Coder's own name): refused", // PS3
  "rules-deny|the denied tools are not offered", // PS3
  "search-param-rules|deny by Coder's own name, tool_search: refused", // PS3
  "skill-rules|deny skill, Coder's own name", // PS3
  "skill-rules|deny Skill(skill:…) names the skill by its other name: refused", // PS4
  "skill-rules|deny by the folder's name, called by that name: refused", // PS4
  "skill-listing|after one skill was added in the chat, the last of the others still loads", // PS5
  "skill-listing|after the change every name is still listed", // PS5
  "skill-home-settings|disableBundledSkills", // PS6
  "skill-home-settings|disableSkillShellExecution", // PS6
  "skill-home-settings|skillListingBudgetFraction", // PS6
  "skill-home-settings|skillOverrides name-only", // PS6
  "skill-home-settings|skillOverrides off", // PS6
  "skill-env|30 characters: every name, the descriptions dropped to fit", // PS7
  "skill-env|a bundled skill is gone", // PS7
  "skill-parents|a skill at the repository's top, the chat in a subfolder", // PS8
  "skill-parents|a skill of a folder added to the chat", // PS8
  "skill-plugin-files|a description over several lines is listed whole", // PS9
  "skill-plugin-files|a name that already has the plugin's prefix (Claude Code: not doubled)", // PS9
  "skill-plugin-files|its text starts after the frontmatter", // PS28
  "skill-plugin-files|a skill folder with a space in its name loads", // PS9
  "skill-plugin-files|no description: the first line of its text", // PS9
  "skill-args|$20 stays a price even with 22 arguments ($N is one digit)", // PS10
  "skill-args|ID$1 stays as written (Claude Code: $N after one or two capitals)", // PS10
  "skill-inputs|a number for the name: refused as mistyped", // PS11
  "skill-inputs|args an object: refused, never [object Object]", // PS11
  "skill-inputs|no skill named: refused as a missing parameter", // PS11
  "keywords-plugins|list_plugins: an unknown parameter refused, as Claude Code's own", // PS12
  "keywords-plugins|search_plugins: an unknown parameter refused, as Claude Code's own", // PS12
  "keywords-skills|list_skills: an unknown parameter refused, as Claude Code's own", // PS12
  "keywords-skills|search_skills: an unknown parameter refused, as Claude Code's own", // PS12
  "search-edges|an unknown parameter: refused, as its schema says", // PS12
  "suggest-connectors|a number: refused as mistyped", // PS12
  "suggest-connectors|an unknown parameter refused", // PS12
  "suggest-plugins|a text for the list: refused as mistyped", // PS12
  "suggest-plugins|an unknown parameter refused", // PS12
  "suggest-skills|an unknown parameter refused", // PS12
  "suggest-skills|no description (it is required): refused", // PS12
  "suggest-plugins|four plugins (3 at most): refused, or the one left out named", // PS13
  "suggest-plugins|the same plugin twice gives one row on the card", // PS13
  "suggest-skills|25,000 characters of instructions: refused, or told they were cut", // PS13
  "suggest-skills|five (4 at most): refused, or the one left out named", // PS13
  "suggest-skills|one unknown: named as left out (as for plugins)", // PS13
  "suggest-skills|two of one name: refused or said", // PS14
  "skills-lists|search: only skills Coder can load are under \"you can load now\"", // PS16
  "search-keywords|a search that names no connector and finds nothing shows no Suggested connectors card (Claude Code shows none)", // PS17
  "search-connector|a tool's own search hint is matched", // PS18
  "catalog-big|and can be suggested", // PS19
  "skill-places|the listing shows a skill's folder name too when its name differs", // PS20
  "skill-broken|YAML that does not parse sets no field: its description is not taken", // PS21
  "skill-broken|a name with an accent can be turned off in skillOverrides", // PS22
  "skill-long|300 KB: loaded whole (Claude Code's docs name no limit)", // PS23
  "skill-long|frontmatter over 64 KB: not loaded (Claude Code's changelog)", // PS23
  "server-down|search_skills finds the ones here, and says the ones to add could not be checked", // PS24
  "skills-lists|list: a bundled skill is not called the repository's", // PS25
  "suggest-modes|Manual: no permission card before the proposed skills' card", // PS26
  "suggest-modes|Manual: no permission card before the suggestion cards (Claude Code: \"Claude can make these suggestions without you asking\")", // PS26
  "suggest-modes|Plan: no permission card", // PS26
  "skill-live-change|a home skill written in the turn is found at once", // PS27
]);

test("PS1222: the plugin and skill tools at every parameter and limit, through the real runner (scripted model)", { timeout: 600_000, skip: process.platform === "win32" ? "the Windows button runs it (suite plugins-dry)" : false }, () => {
  const out = mkdtempSync(path.join(tmpdir(), "plugins-dry-"));
  try {
    const r = spawnSync(process.execPath, [path.join(HERE, "plugins-ai-live.mjs")], { cwd: path.join(HERE, ".."), env: { ...process.env, PLUGINSAI_DRY: "1", PLUGINSAI_QUIET: "1", PLUGINSAI_OUT: out }, encoding: "utf8", timeout: 580_000 });
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    const res = JSON.parse(readFileSync(path.join(out, "results-" + (process.platform === "darwin" ? "mac" : "linux") + "-dry.json"), "utf8"));
    assert.deepEqual(res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]), []);
    const failing = [], fixedNow = [];
    let n = 0;
    for (const s of res.results) for (const c of s.checks) {
      n++;
      const key = s.id + "|" + c.name;
      if (!c.pass && !KNOWN.has(key)) failing.push(key + " — " + c.detail.slice(0, 200));
      if (c.pass && KNOWN.has(key)) fixedNow.push(key);
    }
    assert.ok(n >= 350, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixedNow, [], "a finding now passes: take it off KNOWN and the docs' list");
  } finally { rmSync(out, { recursive: true, force: true }); }
});

// ── THE CARDS ON THE PAGE ───────────────────────────────────────────────────────────────────────────────────────────────
function bucketOf() { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); } }; }
async function openPage(browser, { events, width = 1000, bucket = bucketOf(), fail = {}, conns = [], suggest = null }) {
  const at = Date.now(), posts = [];
  const project = () => ({ id: "c1", title: "Cards", repo: "ana/shop", base: "main", branch: "coder/c1", status: "done", mode: "acceptEdits", turn: 1, at, marks: [] });
  const api = async (m, u, body) => {
    const p = u.pathname;
    if (m !== "GET") posts.push([m, p, body]);
    if (m === "POST" && fail[p]) return [fail[p][0], { error: fail[p][1] }];
    // (A marketplace plugin's download is played: this test fetches nothing.)
    if (m === "POST" && p === "/api/coder/plugins" && (JSON.parse(body) || {}).marketplace) { const b = JSON.parse(body); return b.accepted === true ? [200, { ok: true, plugin: { name: b.name }, added: [] }] : [400, { error: "accept the warning first" }]; }
    const parts = p.replace("/api/coder/", "").split("/").map(decodeURIComponent);
    if (parts[0] === "plugins" || parts[0] === "owner-skills") { const r = await W.handlePluginRoutes(new Request(u.href, { method: m, ...(body ? { body, headers: { "content-type": "application/json" } } : {}) }), bucket, "u1", parts, { fetchFn: async () => { throw new Error("no fetch in this test"); } }); if (r) return [r.status, await r.json()]; }
    if (p === "/api/coder/projects/c1/connectors") return [200, { connectors: conns, ...(u.searchParams.get("q") && suggest ? { suggest } : {}) }];
    return [200, { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project()] }, "GET /api/coder/projects/c1": { project: project(), events, queue: [] }, "GET /api/coder/projects/c1/state": { running: false, events: [], next: events.length, project: project() }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [], catalog: [] } }[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "light" });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, data] = await api(route.request().method(), u, route.request().postData()); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) }); }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#gfApp .cpx-card, #gfApp .cd-sg", { timeout: 15000 });
  return { page, ctx, errors, posts, bucket };
}
const cat = (n) => { const p = W.PLUGIN_CATALOG.find((x) => x.name === n); return { name: n, description: p.description, contents: W.contentsOf(p), installed: false }; };
const shot = async (loc, name) => { if (SHOTS) await loc.screenshot({ path: path.join(SHOTS, name) }); };

/** Every check of the page, as { name: [pass, detail] }. */
async function pageChecks() {
  const browser = await chromium.launch(), R = {};
  const add = (name, pass, detail = "") => { R[name] = [!!pass, String(detail).replace(/\s+/g, " ").slice(0, 300)]; };
  try {
    const at = Date.now(), bucket = bucketOf();
    await bucket.put("coder/u1/marketplaces.json", JSON.stringify([{ name: "test-market", owner: "Test", source: { kind: "url", url: "https://market.test/marketplace.json" }, plugins: [{ name: "extra", description: "An extra linter", category: "Quality", source: "./extra" }], at: 1 }]));
    await W.installPlugin(bucket, "u1", "testing");
    await W.saveSkill(bucket, "u1", { name: "mine", description: "My own words", instructions: "MY OLD TEXT" });
    const events = [
      { type: "user", text: "What would help here?", at: at - 9000 },
      { type: "plugins_suggest", id: "p1", reason: "They fit <b>this</b> task.", plugins: [cat("code-review"), cat("testing"), { name: "extra@test-market", description: "An extra linter", contents: "from the test-market marketplace", installed: false }], at: at - 8000 },
      { type: "skills_suggest", id: "s1", reason: "Clear messages.", skills: [{ name: "commit-messages", description: "Write clear commit messages.", saved: false }, { name: "explain-code", description: "Explain code.", saved: true }], at: at - 7000 },
      { type: "skills_propose", id: "o1", skills: [{ name: "release-notes", description: "When <img src=x onerror=window.__bad=1> releasing", body: "Step 1 <script>window.__bad=1</script>\n" + "long line ".repeat(200) }, { name: "mine", description: "New words", body: "NEW TEXT" }, { name: "same", description: "one", body: "ONE" }, { name: "same", description: "two", body: "TWO" }], at: at - 6000 },
      { type: "done", text: "Three cards.", at: at - 5000 },
    ];
    let g = await openPage(browser, { events, bucket });
    let { page, errors, posts } = g;
    const card = (k) => page.locator("#gfApp .cpx-card").nth(k);
    // Suggested plugins.
    await page.waitForFunction(() => document.querySelector('#gfApp [data-cpx="manage"][data-cpx-name="testing"]'));
    const small = await card(0).locator(".cpx-row small").allInnerTexts();
    add("plugins card: each plugin's line says what it holds", /1 skill|2 skills/.test(small[0]) && !/no skills or connectors/.test(small.join()), small.join(" | "));
    add("plugins card: the reason is shown as text", (await card(0).locator(".cpx-why").innerText()) === "They fit <b>this</b> task.");
    add("plugins card: a plugin already on shows Manage, the others Add", (await card(0).locator("button.cpx-btn").allInnerTexts()).join() === "Add,Manage,Add", (await card(0).locator("button.cpx-btn").allInnerTexts()).join());
    add("plugins card: it warns that plugins can run code", /can run code on your computer/.test(await card(0).innerText()));
    await shot(card(0), "plugins-1222-card-plugins.png");
    await card(0).locator('[data-cpx-name="code-review"]').click();
    await page.waitForFunction(() => /code-review is added for your account/.test(document.querySelector("#gfApp .cpx-card").textContent));
    add("plugins card: Add installs it for the account, and the button becomes Manage", (await W.readPlugins(bucket, "u1")).some((p) => p.name === "code-review") && (await card(0).locator('[data-cpx-name="code-review"]').innerText()) === "Manage");
    await card(0).locator('[data-cpx-name="extra@test-market"]').click();
    await page.waitForSelector(".cpx-panel");
    await page.waitForFunction(() => /extra/.test(document.querySelector(".cpx-panel").textContent));
    const before = posts.length, trust = await page.locator(".cpx-panel").innerText();
    add("plugins card: a marketplace plugin opens its details with the trust warning first, nothing installed yet", /trust/i.test(trust) && before === posts.length && !posts.some((x) => /extra/.test(x[2] || "")), trust.slice(0, 200));
    await shot(page.locator(".cpx-panel"), "plugins-1222-trust.png");
    await page.locator('.cpx-panel [data-pp="trust-yes"]').click();
    await page.waitForTimeout(400);
    const sent = posts.find((x) => /"extra"/.test(x[2] || ""));
    add("plugins card: Install there sends the yes with it", !!sent && JSON.parse(sent[2]).accepted === true && JSON.parse(sent[2]).marketplace === "test-market", sent ? sent[2] : "not sent");
    await page.keyboard.press("Escape"); await page.evaluate(() => document.querySelectorAll(".cpx-modal").forEach((x) => x.remove()));
    if (await page.locator(".cd-page-back").count()) await page.locator(".cd-page-back").first().click().catch(() => null);
    await page.waitForSelector("#gfApp .cpx-card");
    await card(0).locator('[data-cpx="close"]').click();
    add("plugins card: Not now takes its Add buttons away", (await card(0).locator('[data-cpx="install"], [data-cpx="close"]').count()) === 0);
    // Suggested skills.
    add("skills card: one already saved says Added", (await card(1).locator(".cpx-on").allInnerTexts()).join() === "Added");
    await card(1).locator('[data-cpx="add-skill"]').click();
    await page.waitForFunction(() => /commit-messages is added/.test(document.querySelectorAll("#gfApp .cpx-card")[1].textContent));
    add("skills card: Add saves it to the account's skills", (await W.readSavedSkills(bucket, "u1")).some((s) => s.name === "commit-messages"));
    // Proposed skills.
    add("proposed skills: the description is shown as text", /<img src=x/.test(await card(2).innerText()));
    await card(2).locator('[data-cpx="show"]').first().click();
    add("proposed skills: Review instructions shows the whole text, as text", /Step 1 <script>/.test(await card(2).locator(".cpx-body").innerText()) && !(await page.evaluate(() => window.__bad)));
    add("proposed skills: long lines stay inside the card", await card(2).evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await shot(card(2), "plugins-1222-card-proposed.png");
    const saveOf = (k) => card(2).locator('[data-cpx="save-skill"][data-cpx-k="' + k + '"]');
    await saveOf(1).click();
    await page.waitForFunction(() => /mine is saved/.test(document.querySelectorAll("#gfApp .cpx-card")[2].textContent));
    const mine = (await W.readSavedSkills(bucket, "u1")).find((s) => s.name === "mine");
    add("proposed skills: saving over a skill of the same name says it replaces it", /replac/i.test(await card(2).innerText()) || mine.body === "MY OLD TEXT", "the saved skill is now: " + mine.body);
    await saveOf(2).click();
    await page.waitForFunction(() => /same is saved/.test(document.querySelectorAll("#gfApp .cpx-card")[2].textContent));
    add("proposed skills: of two with one name, only the one saved says Saved", (await saveOf(3).count()) === 1, (await saveOf(3).count()) + " Save buttons left on the other");
    add("no error on the page", !errors.length, errors.join());
    const text = await page.locator("#gfApp").innerText();
    add("no other product's name on the cards", !/Claude|Anthropic/.test(text));
    // Opened again: what was answered stays answered.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#gfApp .cpx-card");
    await page.waitForTimeout(600);
    add("after opening the page again, a card closed with Not now stays closed", (await card(0).locator('[data-cpx="close"]').count()) === 0, (await card(0).locator("button").allInnerTexts()).join(" / "));
    add("after opening the page again, an added skill still says Added", (await card(1).locator('[data-cpx="add-skill"]').count()) === 0, (await card(1).locator("button, .cpx-on").allInnerTexts()).join(" / "));
    add("after opening the page again, a saved proposed skill still says Saved", (await saveOf(1).count()) === 0, (await card(2).locator(".cpx-btn, .cpx-on").allInnerTexts()).join(" / "));
    await g.ctx.close();
    // Failures, on a phone's width.
    g = await openPage(browser, { events, width: 375, fail: { "/api/coder/plugins": [500, "storage is not available"], "/api/coder/owner-skills": [400, "You have 50 saved skills, the most there can be. Remove one first."] } });
    ({ page, errors } = g);
    await card(0).locator('[data-cpx="install"]').first().click();
    await page.waitForFunction(() => /install: code-review/.test(document.querySelector("#gfApp .cpx-card").textContent));
    add("a plugin that could not be added: the reason, and Add again", /storage is not available/.test(await card(0).innerText()) && (await card(0).locator('[data-cpx="install"][data-cpx-name="code-review"]').count()) === 1);
    await card(1).locator('[data-cpx="add-skill"]').click();
    await page.waitForFunction(() => /50 saved skills/.test(document.querySelectorAll("#gfApp .cpx-card")[1].textContent));
    add("a skill that could not be added: the reason, and Add again", await card(1).locator('[data-cpx="add-skill"]').isEnabled());
    add("a phone's width: nothing wider than the screen", await page.evaluate(() => [...document.querySelectorAll("#gfApp .cpx-card")].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)));
    await shot(card(0), "plugins-1222-card-plugins-phone.png");
    add("no error on the page (failures)", !errors.length, errors.join());
    await g.ctx.close();
    // Suggested connectors: those that match, one from the catalog, no match.
    const conns = [{ id: "l", name: "Linear", status: "ok", on: true, tools: [] }, { id: "z", name: "Zapier", status: "ok", on: false, tools: [] }, { id: "s", name: "Sentry", status: "auth", on: true, tools: [] }];
    const sg = (q) => [{ type: "user", text: "connect it", at }, { type: "connectors_suggest", id: "k1", query: q, at }, { type: "done", text: "Here.", at }];
    g = await openPage(browser, { events: sg("sentry"), conns, suggest: { owned: ["s"], catalog: [{ name: "Notion", url: "https://mcp.notion.com/mcp" }] } });
    ({ page } = g);
    await page.waitForSelector("#gfApp .cd-sg-row");
    await page.waitForFunction(() => document.querySelectorAll("#gfApp .cd-sg-row").length === 2, null, { timeout: 5000 }).catch(() => null);
    const rows = await page.$$eval("#gfApp .cd-sg-row", (r) => r.map((e) => e.innerText.replace(/\s+/g, " ")));
    add("connectors card: only the ones that match, then the catalog's, each with Connect", rows.join("|") === "Sentry Connect|Notion Connect", rows.join(" | "));
    await shot(page.locator("#gfApp .cd-sg"), "plugins-1222-card-connectors.png");
    await g.ctx.close();
    g = await openPage(browser, { events: sg("zzqq"), conns, suggest: { owned: [], catalog: [] } });
    ({ page } = g);
    await page.waitForFunction(() => /No connector matches/.test(document.querySelector("#gfApp .cd-sg").textContent), null, { timeout: 5000 }).catch(() => null);
    add("connectors card: nothing matches: said so, with Browse more", /No connector matches “zzqq”/.test(await page.locator("#gfApp .cd-sg").innerText()) && (await page.locator('#gfApp [data-sg-act="browse"]').count()) === 1);
    await g.ctx.close();
  } finally { await browser.close(); }
  return R;
}
const PAGE_KNOWN = new Set([
  "plugins card: each plugin's line says what it holds", // PS1
  "proposed skills: saving over a skill of the same name says it replaces it", // PS2
  "proposed skills: of two with one name, only the one saved says Saved", // PS14
  "after opening the page again, a card closed with Not now stays closed", // PS15
  "after opening the page again, an added skill still says Added", // PS15
  "after opening the page again, a saved proposed skill still says Saved", // PS15
]);
test("PS1222 page in Chromium: the suggestion cards, every answer, failures, a phone's width, opened again", { skip: !chromium && "playwright not installed", timeout: 180_000 }, async () => {
  const R = await pageChecks();
  if (process.env.PS_SHOW) console.log(JSON.stringify(R, null, 1));
  assert.ok(Object.keys(R).length >= 26, Object.keys(R).length + " checks ran");
  assert.deepEqual(Object.entries(R).filter(([k, v]) => !v[0] && !PAGE_KNOWN.has(k)).map(([k, v]) => k + " — " + v[1]), [], "new failures");
  assert.deepEqual([...PAGE_KNOWN].filter((k) => !R[k] || R[k][0]), [], "a finding now passes: take it off PAGE_KNOWN and the docs' list");
});
