// SETTINGS → PERMISSION RULES, DESIGN 1 (owner, 2026-12-13): an Add a rule card (tool, what, Allow/Ask/Block), one card per
// tool in the Tools page's row style with an Allow/Ask/Block choice and a × on each rule, Other for any other rule, Working
// folders and the trust switch as their own cards. The same API calls as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import { SHOWN_TOOL_ROWS as TOOL_ROWS, SHOWN_TOOL_GROUPS as TOOL_CHOICE_GROUPS } from "../container/coder-toolchoices.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.PERM_SHOT || "";

test("PR1 the page's words: the intro, the four tools, Block, no old Deny heading", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /Exceptions to your tool choices: allow, ask or block one specific command, file or website\./);
  assert.match(js, /\['bash', 'Run commands', 'Bash', 'npm test \*'\], \['read', 'Read files', 'Read', '\.\/\.env'\], \['edit', 'Edit files', 'Edit', 'src\/\*\*'\], \['web', 'Websites', 'WebFetch', 'docs\.python\.org'\]/);
  assert.match(js, /const DEC = \[\['allow', 'Allow'\], \['ask', 'Ask'\], \['deny', 'Block'\]\];/);
  assert.doesNotMatch(js, /\['deny', 'Deny', 'never runs'\]/);
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  for (const c of [".cd-rules-addcard", ".cd-rules-x", ".cd-rules-empty", ".cd-rules-dirform"]) assert.ok(css.includes(c), c);
});

test("PR2 browser: add, move and delete a rule; Other; working folders; trust", skip, async () => {
  const browser = await chromium.launch();
  try {
    const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
    const rules = { allow: [], ask: [], deny: [], dirs: [], trust: false };
    const posts = [];
    const API = {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects },
      "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Hi" }, { type: "answer", text: "Done." }], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
      "GET /api/coder/connectors": { connectors: [] },
      "GET /api/coder/push": { configured: true, subs: [] },
      "GET /api/coder/tool-choices": { ok: true, rows: TOOL_ROWS, groups: TOOL_CHOICE_GROUPS, choices: {} },
    };
    const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, verifyCode: async () => ({}) };";
    const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 }, serviceWorkers: "block", deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname === "/api/coder/permissions") {
        if (m === "POST") {
          const b = JSON.parse(route.request().postData() || "{}"); posts.push(b);
          if (b.kind === "trust") rules.trust = !!b.on;
          else if (b.add) { if (/^Bash\(bad/.test(b.add)) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Malformed rule" }) }); if (!rules[b.kind].includes(b.add)) rules[b.kind].push(b.add); }
          else if (b.remove) rules[b.kind] = rules[b.kind].filter((x) => x !== b.remove);
        }
        return route.fulfill({ contentType: "application/json", body: JSON.stringify({ rules: JSON.parse(JSON.stringify(rules)), notices: {} }) });
      }
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
      const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
    await page.click("#gfRecents .gf-item");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "permissions" })));
    await page.waitForSelector(".cd-rules .cd-rules-add");
    const R = ".cd-rules";
    assert.match(await page.textContent(R), /Exceptions to your tool choices: allow, ask or block one specific command, file or website\./);
    assert.match(await page.textContent(R), /No rules yet/, "a calm empty state");
    assert.equal(await page.$$eval(R + " [data-rules-card]", (x) => x.length), 0);
    assert.deepEqual(await page.$$eval(R + " [data-add-tool] option", (x) => x.map((o) => o.textContent)), ["Run commands", "Read files", "Edit files", "Websites"]);
    assert.deepEqual(await page.$$eval(R + " [data-add-kind] option", (x) => x.map((o) => o.textContent)), ["Allow", "Ask", "Block"]);
    const add = async (tool, what, kind) => {
      await page.selectOption(R + " [data-add-tool]", tool);
      await page.selectOption(R + " [data-add-kind]", kind);
      await page.fill(R + " .cd-rules-add input", what);
      const n = posts.length;
      await page.click(R + " .cd-rules-add button[type=submit]");
      for (let i = 0; i < 50 && posts.length === n; i++) await page.waitForTimeout(50);
      await page.waitForTimeout(100);
    };
    // Adding: each tool builds the same rule strings as before.
    await add("bash", "npm test *", "allow");
    await add("read", "./.env", "deny");
    await add("edit", "src/**", "ask");
    await add("web", "https://docs.python.org/3/", "allow");
    await add("bash", "WebSearch(x)", "ask");
    assert.deepEqual(posts.map((b) => [b.kind, b.add]), [["allow", "Bash(npm test *)"], ["deny", "Read(./.env)"], ["ask", "Edit(src/**)"], ["allow", "WebFetch(domain:docs.python.org)"], ["ask", "WebSearch(x)"]]);
    assert.ok(posts.every((b) => b.repo === "ana/shop"), "saved for this chat's repository, as before");
    assert.deepEqual(await page.$$eval(R + " [data-rules-card]", (x) => x.map((c) => c.dataset.rulesCard)), ["bash", "read", "edit", "web", "other"]);
    assert.deepEqual(await page.$$eval(R + " .cd-tl-sec", (x) => x.map((c) => c.textContent)), ["Add a rule", "Run commands Bash · 1", "Read files Read · 1", "Edit files Edit · 1", "Websites WebFetch · 1", "Other 1", "Working folders", "This repository’s own settings"]);
    assert.equal(await page.textContent(R + " [data-rules-card=web] b code"), "docs.python.org");
    assert.equal(await page.inputValue(R + " [data-rules-card=read] select"), "deny");
    assert.equal(await page.textContent(R + " [data-rules-card=read] select option:checked"), "Block");
    assert.equal(await page.$eval(R + " .cd-rules-add [data-add-kind]", (s) => s.value), "ask", "the last choice is kept");
    // A refused rule keeps what was typed.
    await add("bash", "bad (", "deny");
    assert.match(await page.textContent(R), /Malformed rule/);
    assert.equal(await page.inputValue(R + " .cd-rules-add input"), "bad (");
    // Changing: Allow → Block moves it (added to deny, then taken off allow).
    posts.length = 0;
    await page.selectOption(R + " [data-rules-card=bash] select", "deny");
    await page.waitForSelector(R + " [data-rules-card=bash] .cd-tl-pick.is-deny select:not([disabled])");
    assert.deepEqual(posts.map((b) => [b.kind, b.add || b.remove]), [["deny", "Bash(npm test *)"], ["allow", "Bash(npm test *)"]]);
    assert.deepEqual([rules.allow, rules.deny], [["WebFetch(domain:docs.python.org)"], ["Read(./.env)", "Bash(npm test *)"]]);
    assert.ok(await page.$(R + " [data-rules-card=bash] .cd-tl-pick.is-deny"));
    // Deleting.
    await page.click(R + " [data-rules-card=other] [data-rule-del]");
    await page.waitForFunction(() => !document.querySelector(".cd-rules [data-rules-card=other]"));
    assert.deepEqual(rules.ask, ["Edit(src/**)"]);
    // Working folders.
    await page.fill(R + " .cd-rules-dirform input", "~/shared");
    await page.click(R + " .cd-rules-dirform button");
    await page.waitForFunction(() => /~\/shared/.test(document.querySelector(".cd-rules .cd-rules-dirs").textContent));
    assert.deepEqual(rules.dirs, ["~/shared"]);
    // Trust.
    await page.click(R + " .cd-rules-trust .cx-switch span");
    for (let i = 0; i < 40 && !rules.trust; i++) await page.waitForTimeout(50);
    assert.equal(rules.trust, true);
    await page.waitForFunction(() => document.querySelector(".cd-rules [data-rules-trust]").checked);
    if (SHOT) {
      await page.locator(".cd-rules").screenshot({ path: SHOT });
      await page.evaluate(() => { const m = document.querySelector(".cd-set-main"); if (m) m.scrollTop = 0; });
      await page.screenshot({ path: SHOT.replace(/\.png$/, "-top.png") });
    }
    // (Since 2026-12-17 Permissions is its own page, from the sidebar's More menu, at /permissions.)
    assert.equal(new URL(page.url()).pathname, "/permissions");
    assert.equal(await page.locator(".cd-set-page").count(), 0);
    assert.equal(await page.textContent(".cd-set-sub"), "Rules");
    assert.ok(await page.$('.cd-page[data-page="permissions"] .cd-tools .cd-tl-row'), "the lists above the rules");
    await page.click(R + " .cd-rules-dirs [data-rule-del]");
    await page.waitForFunction(() => !/~\/shared/.test(document.querySelector(".cd-rules .cd-rules-dirs").textContent));
    assert.deepEqual(rules.dirs, []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// SETTINGS → PERMISSIONS (owner, 2026-12-13): Tools and the rules are one item; the sidebar's old More (which held only
// Tools) is gone, with its state and styles. Since 2026-12-17 (owner) the item is the Permissions page, in a new More menu
// in the sidebar (SIDE_MORE), and Settings no longer lists it.
test("PR3 the old More is gone; Permissions is one page, in the sidebar's new More menu; every old address and caller opens it", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  assert.doesNotMatch(js, /gf-sidemore|gf-more-sub|gf-more-item|moreOpen|setMoreOpen|gf_side_more/);
  assert.doesNotMatch(css, /gf-more-item/);
  assert.match(js, /\['App', \[\['settings', 'General', 'general'\](?:, \.\.\.\(typeof window[^\n]*?window\.gfOne \? \[\['permissions', 'Permissions', 'permissions'\]\] : \[\]\))?(?:, \['activity', 'Activity', 'activity'\])?(?:, \['plan', 'Plan and usage', 'plan'\])?\]\],/); // (Plan and usage, 2026-12-25) // (Activity joined App, 2026-12-19) // (Memory left Settings for the sidebar, 2026-12-13; Permissions 2026-12-17)
  assert.match(js, /const SIDE_MORE = \[\['permissions', 'Permissions', 'shield', \(\) => showSetTools\(\)\]\];/);
  assert.doesNotMatch(js, /'Tools & permissions'/);
  assert.match(js, /const OLD = \{ '\/tools': 'permissions', '\/permission-rules': 'permissions', '\/settings\/tools': 'permissions', '\/settings\/permissions': 'permissions',/);
  assert.match(js, /tools: showSetTools, permissions: showSetTools,/);
  assert.match(js, /test\(text\)\) \{ boxEmpty\(\); showSetTools\(\); return; \}/);
  assert.match(js, /addEventListener\('gf:rules', [^\n]*showSetTools\(/);
  assert.match(js, /head\.textContent = 'Rules';/);
});
