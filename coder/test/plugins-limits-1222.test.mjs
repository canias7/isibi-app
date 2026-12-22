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

// (scenario | check name) of the findings; PS… is the finding's number in docs/tool-by-tool.md. All were fixed on 2026-12-22 but
// these, which wait for the owner's choice.
const KNOWN = new Set([
  "skill-long|300 KB: loaded whole (Claude Code's docs name no limit)", // PS23
  "skill-long|frontmatter over 64 KB: not loaded (Claude Code's changelog)", // PS23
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
    if (["plugins", "owner-skills", "suggest-cards"].includes(parts[0])) { const r = await W.handlePluginRoutes(new Request(u.href, { method: m, ...(body ? { body, headers: { "content-type": "application/json" } } : {}) }), bucket, "u1", parts, { fetchFn: async () => { throw new Error("no fetch in this test"); } }); if (r) return [r.status, await r.json()]; }
    if (p === "/api/coder/projects/c1/connectors") return [200, { connectors: conns, ...(u.searchParams.get("q") && suggest ? { suggest } : {}) }];
    return [200, { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project()] }, "GET /api/coder/projects/c1": { project: project(), events, queue: [], suggestCards: await W.readSuggestCards(bucket, "u1", "c1") }, "GET /api/coder/projects/c1/state": { running: false, events: [], next: events.length, project: project() }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [], catalog: [] } }[m + " " + p] || {}];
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
    await W.saveSkill(bucket, "u1", { name: "explain-code", description: "Explain code.", instructions: "E" });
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
    const mine = async () => (await W.readSavedSkills(bucket, "u1")).find((s) => s.name === "mine").body;
    await saveOf(1).click();
    await page.waitForSelector("#gfApp .cpx-replace");
    add("proposed skills: saving over a skill of the same name says it replaces it", /You already have a skill called mine \(My own words\)\. Saving this one replaces it/.test(await card(2).innerText()) && (await mine()) === "MY OLD TEXT", "the saved skill is now: " + (await mine()));
    add("proposed skills: the question floats, no white box", await card(2).locator(".cpx-replace").evaluate((e) => { const c = getComputedStyle(e); return c.backgroundColor === "rgba(0, 0, 0, 0)" && c.borderTopWidth === "0px"; }));
    await card(2).locator('[data-cpx="show"]').first().click();
    await shot(card(2), "plugins-1222-replace.png");
    await card(2).locator('[data-cpx="keep-skill"]').click();
    add("proposed skills: Keep mine keeps it, and Save is there again", (await mine()) === "MY OLD TEXT" && (await saveOf(1).count()) === 1 && /kept as it was/.test(await card(2).innerText()));
    await saveOf(1).click();
    await card(2).locator('[data-cpx="replace-skill"]').click();
    await page.waitForFunction(() => /mine is saved, in place of the one you had/.test(document.querySelectorAll("#gfApp .cpx-card")[2].textContent));
    add("proposed skills: Replace it replaces it", (await mine()) === "NEW TEXT");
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
    await shot(page.locator("#gfApp .cd-log, #gfApp .cd-chat").first(), "plugins-1222-reopened.png").catch(() => null);
    // A skill removed since then can be added again.
    await W.removeSkill(bucket, "u1", "commit-messages");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('#gfApp [data-cpx="add-skill"]', { timeout: 5000 }).catch(() => null);
    add("after it was removed from the account, a suggested skill shows Add again", (await page.locator('#gfApp [data-cpx="add-skill"][data-cpx-name="commit-messages"]').count()) === 1);
    await g.ctx.close();
    // Failures, on a phone's width.
    const other = bucketOf();
    await W.saveSkill(other, "u1", { name: "explain-code", description: "Explain code.", instructions: "E" });
    g = await openPage(browser, { events, width: 375, bucket: other, fail: { "/api/coder/plugins": [500, "storage is not available"], "/api/coder/owner-skills": [400, "You have 50 saved skills, the most there can be. Remove one first."] } });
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
    // (PS17, 2026-12-22: a search's own card lists what fits, in its order; the one Coder shows on purpose leaves out what is connected.)
    const rowsOf = (p) => p.$$eval("#gfApp .cd-sg-row", (r) => r.map((e) => e.innerText.replace(/\s+/g, " ")).join(" | "));
    const fit = (list) => [{ type: "user", text: "check my email and the errors", at }, { type: "connectors_suggest", id: "k2", query: "gmail", fit: list, at }, { type: "done", text: "Here.", at }];
    const three = [{ name: "Zapier", url: "https://mcp.zapier.com/api/mcp/mcp", logo: "zapier.svg", for: ["Gmail"] }, { name: "Sentry", url: "https://mcp.sentry.dev/mcp", id: "s", logo: "sentry.svg" }, { name: "Notion", url: "https://mcp.notion.com/mcp", logo: "notion.svg" }];
    for (const [width, file] of [[1000, "connectors-fit-1222-card.png"], [375, "connectors-fit-1222-card-phone.png"]]) {
      g = await openPage(browser, { events: fit(three), width, conns: conns.filter((c) => c.id !== "z") });
      ({ page, errors } = g);
      await page.waitForSelector("#gfApp .cd-sg-row");
      await page.waitForTimeout(300);
      const said = await rowsOf(page);
      add("the card of a search, " + width + " wide: only what fits, best first, and what Zapier reaches", said === "Zapier Works with Gmail Connect | Sentry Connect | Notion Connect", said);
      add("the card of a search, " + width + " wide: inside the screen, no error", !errors.length && await page.evaluate(() => document.querySelector("#gfApp .cd-sg").getBoundingClientRect().right <= innerWidth + 1), errors.join());
      await shot(page.locator("#gfApp .cd-sg"), file);
      await g.ctx.close();
    }
    g = await openPage(browser, { events: fit([three[0], { ...three[1], name: "Linear", id: "l" }]), conns });
    ({ page } = g);
    await page.waitForFunction(() => /On/.test((document.querySelector("#gfApp .cd-sg") || {}).innerText || ""), null, { timeout: 5000 }).catch(() => null);
    add("connected since the card was shown: On, or Use when it is off in this chat", (await rowsOf(page)) === "Z Zapier Works with Gmail Use | Linear On", await rowsOf(page));
    await g.ctx.close();
    const purpose = async (q, suggest, have, list = conns) => {
      const x = await openPage(browser, { events: [{ type: "user", text: "connect it", at }, { type: "connectors_suggest", id: "k3", query: q, ...(have ? { have } : {}), at }, { type: "done", text: "Here.", at }], conns: list, suggest });
      await x.page.waitForFunction(() => { const c = document.querySelector("#gfApp .cd-sg"); return c && !/Loading/.test(c.innerText); }, null, { timeout: 5000 }).catch(() => null);
      const out = (await x.page.locator("#gfApp .cd-sg").innerText()).replace(/\s+/g, " ");
      await x.ctx.close();
      return out;
    };
    let t = await purpose("linear", { owned: ["l"], catalog: [] });
    add("on purpose, for one already connected: said so, no row", t === "Suggested connectors Linear is already connected. Browse more connectors ↗", t);
    t = await purpose("", null);
    add("on purpose, with no word: the ones not connected or off here, not Linear", t === "Suggested connectors Z Zapier Use Sentry Connect Browse more connectors ↗", t);
    t = await purpose("", null, null, [conns[0]]);
    add("on purpose, all connected: said so", t === "Suggested connectors Your connectors are all connected. Browse more connectors ↗", t);
    t = await purpose("notion sentry", { owned: ["s"], catalog: [{ name: "Notion", url: "https://mcp.notion.com/mcp" }] }, ["notion"]);
    add("on purpose: one connected on this computer isn't offered from the directory", t === "Suggested connectors Sentry Connect Browse more connectors ↗", t);
  } finally { await browser.close(); }
  return R;
}
const PAGE_KNOWN = new Set([]);
test("PS1222 page in Chromium: the suggestion cards, every answer, failures, a phone's width, opened again", { skip: !chromium && "playwright not installed", timeout: 180_000 }, async () => {
  const R = await pageChecks();
  if (process.env.PS_SHOW) console.log(JSON.stringify(R, null, 1));
  assert.ok(Object.keys(R).length >= 39, Object.keys(R).length + " checks ran");
  assert.deepEqual(Object.entries(R).filter(([k, v]) => !v[0] && !PAGE_KNOWN.has(k)).map(([k, v]) => k + " — " + v[1]), [], "new failures");
  assert.deepEqual([...PAGE_KNOWN].filter((k) => !R[k] || R[k][0]), [], "a finding now passes: take it off PAGE_KNOWN and the docs' list");
});
