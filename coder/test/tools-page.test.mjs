// THE TOOLS PAGE (the owner, 2026-11-24, from the approved mockup: "BUILD IT"): the sidebar's More holds Tools alone (Settings
// and Notifications stay in the gear's menu); the page has every group and row from the mockup, each "!" explains its tool
// on hover, on tap and on keyboard focus, and a choice is saved and still there after a reload. The API is the Worker's own
// code (container/coder-toolchoices.mjs) behind a stub; no model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { SHOWN_TOOL_ROWS as TOOL_ROWS, SHOWN_TOOL_GROUPS as TOOL_CHOICE_GROUPS, changeToolChoice } from "../container/coder-toolchoices.mjs";
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.CODER_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const GROUPS = ["Files", "Commands", "Web", "Helpers", "Scheduling", "Sharing", "Side copies", "Loading skills", "Plugins and connectors", "Connectors", "Other"];

async function open(browser, store, { width = 1200, height = 900, dark = false, touch = false, extra = {}, scale = 1 } = {}) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const api = (m, p, body) => {
    if (p === "/api/coder/tool-choices") {
      if (m === "POST") { const r = changeToolChoice(store.choices, body.id, body.value); if (r.error) return [400, { error: r.error }]; store.choices = r.choices; store.posts.push(body); }
      return [200, { ok: true, rows: TOOL_ROWS, groups: TOOL_CHOICE_GROUPS, choices: store.choices }];
    }
    if (extra[m + " " + p]) return [200, extra[m + " " + p]];
    return [200, ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects },
      "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "answer", text: "Done." }], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
      "GET /api/coder/connectors": { connectors: [] },
    })[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", colorScheme: dark ? "dark" : "light", hasTouch: touch, isMobile: touch, deviceScaleFactor: scale });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e) + (process.env.TP_DEBUG ? e.stack : "")));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { let b = {}; try { b = JSON.parse(route.request().postData() || "{}"); } catch { b = {}; } const [st, out] = api(m, u.pathname, b); return route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(out) }); }
    const file = path.join(PUB, u.pathname === "/" || /^\/(plugins|settings)(\/|$)/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const go = async () => { await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 }); };
  await go();
  return { page, errors, go, ctx };
}
const openTools = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
  await page.waitForSelector(".cd-tools .cd-tl-row");
};

// (THE SETTINGS SCREEN, 2026-12-11: More is gone; Tools and Permission rules are its sections, opened from the gear. Memory is a sidebar item again since 2026-12-13.)
test("tools page: More is closed at first (owner 2026-12-13); the gear opens settings, where Permissions and General (with Notifications) are", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, { choices: {}, posts: [] });
    for (const id of ["cdSideMore", "cdSideTools", "cdSideRules", "cdSideSettings", "cdSideNotify"]) assert.equal(await page.$("#" + id), null, id);
    await page.click("#gfGear");
    await page.click('.cd-set-item[data-set="permissions"]');
    await page.waitForSelector(".cd-set-page .cd-tools .cd-tl-row");
    await page.click('.cd-set-item[data-set="settings"]');
    await page.waitForSelector(".cd-set-page .cd-settings");
    // (Notifications are a section of General since 2026-12-13: no menu item of their own.)
    assert.equal(await page.$('.cd-set-item[data-set="notifications"]'), null);
    await page.waitForSelector(".cd-set-page .cd-settings #cdSetNotifyHead");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("tools page: every group and row, the !, a choice saved and still there after a reload", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const store = { choices: {}, posts: [] };
    const { page, errors, go } = await open(browser, store);
    await openTools(page);
    assert.equal(await page.textContent(".cd-tools .cd-sure-title"), "Tools");
    // (The Auto section, "Check edits to safety hook scripts in Auto", follows the tool groups since 2026-12-15.)
    assert.deepEqual((await page.$$eval(".cd-tools .cd-tl-sec", (x) => x.map((y) => y.textContent))).filter((x) => x !== "Auto"), GROUPS);
    const names = await page.$$eval(".cd-tools .cd-tl-row", (x) => x.map((y) => y.querySelector("b").firstChild.textContent));
    assert.equal(names.length, 51); // (The Schedule page's three task tools since 2026-12-15.) // (Agent left the page 2026-12-11.) // (Connector files shown since 2026-12-09; REPL since 2026-12-09.)
    for (const n of ["Read", "Bash", "PowerShell", "WebFetch", "Browser", "Pages", "EnterWorktree", "Skill", "Task list", "ReportFindings"]) assert.ok(names.includes(n), n);
    assert.ok(!names.includes("Agent"), "Agent is always allowed, no row (2026-12-11)");
    assert.ok(names.includes("Connector files"), "Connector files shown since 2026-12-09");
    for (const n of ["Connector tools", "Projects", "Install plugin", "Save skill", "EndConversation"]) assert.ok(!names.includes(n), "not a tool, hidden (2026-11-29): " + n);
    for (const n of ["Push", "Auto-fix", "Pull request", "Review comments"]) assert.ok(!names.includes(n), "GitHub rows moved to the Connectors page: " + n);
    assert.ok(!(await page.$$eval(".cd-tools .cd-tl-sec", (x) => x.map((y) => y.textContent))).includes("GitHub"), "no GitHub group");
    // Nothing chosen: each row shows plainly its starting value, with no "(default)" label and no Reset (the owner, 2026-11-28).
    assert.equal(await page.$$eval(".cd-tl-def", (x) => x.length), 0);
    assert.equal(await page.$eval('[data-tool="bash"] select', (s) => s.options[s.selectedIndex].text), "Ask");
    assert.equal(await page.$eval('[data-tool="write"] select', (s) => s.options[s.selectedIndex].text), "Ask");
    assert.equal(await page.$eval('[data-tool="croncreate"] select', (s) => s.options[s.selectedIndex].text), "Ask", "a local chat's again (local-cron-1207); each run is a Grok call");
    // (Glob and Grep: their switch is off on a Mac/Linux computer, so no picker: search-switch-1208.)
    // (Read: locked at Always allow, no picker, since 2026-12-09: notebook-1209.)
    for (const r of TOOL_ROWS.filter((x) => !x.switch && !x.fixed)) assert.equal(await page.$eval('[data-tool="' + r.id + '"] select', (s) => s.options[s.selectedIndex].text), r.defText, r.id);
    for (const r of TOOL_ROWS.filter((x) => !x.switch && !x.fixed)) assert.equal(await page.$$eval('[data-tool="' + r.id + '"] option', (o) => o.length), r.id === "agent" ? 2 : 3, r.id); // (Agent: Ask or Always allow only, 2026-12-07)
    assert.equal(await page.$('[data-tool="read"] select'), null);
    assert.match(await page.textContent('[data-tool="read"] .cd-tl-locked'), /Always allow/);
    assert.equal(await page.$('[data-tool="bash"] option[value="default"]'), null);
    assert.match(await page.textContent(".cd-tools .cd-sure-text:not(.cd-tl-lede)"), /This page decides what Coder asks about\..*Each tool does what this page says\. In Plan, Coder only looks and plans/);
    assert.doesNotMatch(await page.textContent(".cd-tools .cd-sure-text:not(.cd-tl-lede)"), /Auto mode/);
    // Off or not in every chat: still shown, with a note.
    assert.match(await page.textContent('[data-tool="powershell"]'), /Off unless/);
    assert.doesNotMatch(await page.textContent(".cd-tools"), /\p{Extended_Pictographic}/u);
    // The "!": hidden, then shown on hover.
    const tip = '[data-tool="bash"] .cd-ti-tip';
    assert.equal(await page.isVisible(tip), false);
    await page.hover('[data-tool="bash"] .cd-ti');
    assert.equal(await page.isVisible(tip), true);
    assert.match(await page.textContent(tip), /With Ask, every command asks first, even one that only reads\./);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "tools-desktop-tooltip.png") });
    await page.mouse.move(5, 5);
    // ... and on keyboard focus.
    // (The × is hidden in the settings screen, 2026-12-11: the first row's ! takes the focus.)
    await page.focus('[data-tool="read"] .cd-ti');
    assert.equal(await page.evaluate(() => document.activeElement.closest(".cd-tl-row").dataset.tool), "read");
    assert.equal(await page.isVisible('[data-tool="read"] .cd-ti-tip'), true);
    await page.evaluate(() => document.activeElement.blur());
    if (SHOTS) { await page.evaluate(() => { document.querySelector(".cd-tools").scrollTop = 0; }); await page.screenshot({ path: path.join(SHOTS, "tools-desktop.png") }); }
    // A choice: Bash to Never.
    await page.selectOption('[data-tool="bash"] select', "deny");
    await page.waitForFunction(() => { const s = document.querySelector('[data-tool="bash"] select'); return s && !s.disabled && s.value === "deny"; });
    assert.deepEqual(store.posts, [{ id: "bash", value: "deny" }]);
    assert.ok(await page.$('[data-tool="bash"] .cd-tl-pick.is-deny'));
    // A reload: still Never.
    await go();
    await openTools(page);
    assert.equal(await page.$eval('[data-tool="bash"] select', (s) => s.value), "deny");
    // Back to Ask: stored, shown as plain Ask.
    await page.selectOption('[data-tool="bash"] select', "ask");
    await page.waitForFunction(() => { const s = document.querySelector('[data-tool="bash"] select'); return s && !s.disabled && s.value === "ask"; });
    assert.deepEqual(store.choices, { bash: "ask" });
    await page.keyboard.press("Escape");
    assert.equal(await page.$(".cd-tools"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("mode switch: one switch under the message box with two named options, Auto and Plan; no Accept edits or Manual, no old Auto checker (2026-11-28)", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const store = { choices: {}, posts: [] }, modes = [];
    const { page, errors, ctx } = await open(browser, store, { scale: SHOTS || process.env.CODER_PERM_SHOT ? 2 : 1 });
    await page.route("https://gofarther.test/api/coder/projects/c1/mode", (r) => { const b = JSON.parse(r.request().postData() || "{}"); modes.push(b.mode); return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, project: { id: "c1", mode: b.mode, modeAt: Date.now() } }) }); });
    if (!(await page.$("#cdPlanSw"))) { await page.click("text=Fix the cart total"); }
    await page.waitForSelector("#cdPlanSw");
    assert.equal(await page.$("#cdMode"), null);
    assert.equal(await page.getAttribute("#cdPlanSw", "data-cur").then((v) => String(v === "plan")), "false");
    assert.deepEqual(await page.$$eval("#cdPlanSw .cd-seg", (x) => x.map((y) => [y.textContent, y.classList.contains("is-cur")])), [["Auto", true], ["Plan", false]]);
    assert.match(await page.getAttribute("#cdPlanSw", "title"), /Auto: each tool does what your Permissions page says.*Plan: Coder only looks and makes a plan/);
    assert.doesNotMatch(await page.textContent("#cdApp, body"), /Accept edits|Auto mode/);
    await page.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
    await page.waitForSelector('#cdPlanSw[aria-checked="true"]');
    assert.deepEqual(modes, ["plan"]);
    if (SHOTS || process.env.CODER_PERM_SHOT) {
      const out = process.env.CODER_PERM_SHOT;
      await page.mouse.move(5, 5); await page.evaluate(() => document.activeElement && document.activeElement.blur());
      const box = await page.$(".cd-mode-wrap");
      const b = await box.boundingBox();
      await page.screenshot({ path: out ? out + "/perm-1128-switch.jpg" : path.join(SHOTS, "perm-1128-switch.jpg"), type: "jpeg", quality: 80, clip: { x: Math.max(0, b.x - 320), y: Math.max(0, b.y - 160), width: 760, height: 240 } });
      await openTools(page);
      await page.screenshot({ path: out ? out + "/perm-1128-tools.jpg" : path.join(SHOTS, "perm-1128-tools.jpg"), type: "jpeg", quality: 75 });
    }
    await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+M" : "Control+Shift+M").catch(() => {});
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test("tools page: phone width, the ! opens on a tap; dark mode", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, { choices: { workflow: "allow", "endconversation": "ask" }, posts: [] }, { width: 390, height: 844, touch: true });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:side", { detail: true })));
    await page.waitForTimeout(200);
    await openTools(page);
    const box = await page.evaluate(([s_, a_]) => ((b) => { const r = b.getBoundingClientRect(); return { l: r.left, r: r.right, sw: b.scrollWidth, cw: b.clientWidth }; })(document.querySelector(s_), a_), [".cd-tools", null]);
    assert.ok(box.l >= 0 && box.r <= 390, JSON.stringify(box));
    assert.ok(box.sw <= box.cw + 1, "no sideways scroll");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "tools-phone.png") });
    await page.tap('[data-tool="workflow"] .cd-ti');
    assert.equal(await page.isVisible('[data-tool="workflow"] .cd-ti-tip'), true);
    const t = await page.evaluate(([s_, a_]) => ((x) => { const r = x.getBoundingClientRect(); return { l: r.left, r: r.right }; })(document.querySelector(s_), a_), ['[data-tool="workflow"] .cd-ti-tip', null]);
    assert.ok(t.l >= 0 && t.r <= 390, "the tip fits the phone: " + JSON.stringify(t));
    if (SHOTS) { await page.$eval('[data-tool="workflow"]', (x) => x.scrollIntoView({ block: "center" })); await page.screenshot({ path: path.join(SHOTS, "tools-phone-tooltip.png") }); }
    await page.tap('[data-tool="workflow"] .cd-ti');
    assert.equal(await page.isVisible('[data-tool="workflow"] .cd-ti-tip'), false);
    assert.equal(await page.$eval('[data-tool="workflow"] select', (s) => s.value), "allow");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  const b2 = await chromium.launch();
  try {
    const { page, errors } = await open(b2, { choices: { bash: "deny", read: "ask" }, posts: [] }, { dark: true });
    await openTools(page);
    // (A page since 2026-11-29: the Tools page is dark as a whole; its box has no colour of its own.)
    const bg = await page.evaluate(([s_, a_]) => ((b) => getComputedStyle(b).backgroundColor)(document.querySelector(s_), a_), [".cd-page", null]);
    assert.equal(bg, "rgb(43, 42, 39)");
    await page.hover('[data-tool="read"] .cd-ti');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "tools-dark.png") });
    assert.deepEqual(errors, []);
  } finally { await b2.close(); }
});

test("side menu: Plugins is one item that opens Skills (settings screen, 2026-12-11); /plugins opens Skills", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, { choices: {}, posts: [] }, { extra: { "GET /api/coder/plugins": { installed: [], catalog: [] } } });
    assert.equal(await page.$("#cdSidePlugins .gf-chev, #cdSidePlugins[aria-expanded]"), null, "no drop-down");
    for (const id of ["cdSideSkills", "cdSideConnectors", "cdSidePluginsList", "cdSideCommands", "cdSideHelpers", "cdSideHooks", "cdSideProjects"]) assert.equal(await page.$("#" + id), null, id);
    assert.equal(await page.$(".gf-sinfo"), null, "no i buttons");
    await page.click("#cdSidePlugins");
    await page.click('[data-hub-tab="skills"]');
    await page.waitForSelector(".cd-page .sk", { timeout: 15000 });
    for (const p of ["/plugins", "/plugins/commands", "/plugins/hooks"]) {
      await page.goto("https://gofarther.test" + p, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".cd-page .sk, .cd-page .gf-sidelist", { timeout: 15000 });
      assert.match(await page.textContent(".cd-page"), /Skills/, p);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("pages save on change, with no Done button; Tools shows a short Saved note (owner, 2026-11-29)", { skip: !chromium && "playwright not installed" }, async () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8") + readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  for (const id of ["cdSetDone", "cdNotifyDone", "cdSetHooksSave", 'data-pp="done"', 'data-sk="done"', "data-close>Done"]) assert.ok(!js.includes(id), id);
  assert.match(js, /\$\('cdSetHooks'\)\.onchange = \(\) => save\('hooks', hooksDraft\);/);
  const browser = await chromium.launch();
  try {
    const store = { choices: {}, posts: [] };
    const { page, errors } = await open(browser, store);
    await openTools(page);
    assert.equal(await page.$(".cd-tools .cd-sure-yes, .cd-tools .cd-notify-done"), null, "no Done");
    const row = TOOL_ROWS.find((t) => t.def === "allow" && !t.fixed && !t.switch);
    await page.selectOption('.cd-tl-row[data-tool="' + row.id + '"] select', "ask");
    await page.waitForFunction(() => /Saved: /.test(document.querySelector(".cd-tl-saved").textContent));
    assert.deepEqual(store.posts, [{ id: row.id, value: "ask" }], "saved at once, no button");
    assert.match(await page.textContent(".cd-tl-saved"), new RegExp("Saved: " + row.name + ", Ask"));
    await page.waitForFunction(() => document.querySelector(".cd-tl-saved").textContent === "", null, { timeout: 5000 });
    await page.click(".cd-set-back");
    assert.equal(await page.$(".cd-tools"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("the + opens the file picker straight away: no menu, no Connectors item; no Connectors chip under the box (owner, 2026-12-13)", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const conns = { connectors: [{ id: "notion", name: "Notion", on: true, tools: [] }] };
    const { page, errors } = await open(browser, { choices: {}, posts: [] }, { scale: 2, extra: { "GET /api/coder/projects/c1/connectors": conns } });
    await page.click('.gf-item[data-chat="c1"]');
    await page.waitForSelector("#cdAttach");
    assert.equal(await page.$("#cdConnChip"), null);
    const fc = page.waitForEvent("filechooser", { timeout: 5000 });
    await page.click("#cdAttach");
    const chooser = await fc;
    assert.equal(chooser.isMultiple(), true, "several files at once");
    await page.waitForTimeout(200);
    assert.equal(await page.$("#cdAttachMenu, #cdAttachFile, #cdAttachConn"), null, "no one-item menu, no Connectors");
    assert.equal(await page.$$eval("#cdForm button", (b) => b.filter((x) => /Connectors/.test(x.textContent)).length), 0);
    const shot = process.env.ATTACH_SHOT;
    if (shot) { const b = await (await page.$("#cdForm")).boundingBox(); await page.screenshot({ path: shot, clip: { x: Math.max(0, b.x - 10), y: Math.max(0, b.y - 110), width: Math.min(b.width + 20, 800), height: b.height + 130 } }); }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
