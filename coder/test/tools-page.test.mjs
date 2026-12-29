// THE TOOLS PAGE (the owner, 2026-11-24, from the approved mockup: "BUILD IT"): the sidebar's More holds Tools alone (Settings
// and Notifications stay in the gear's menu); the page has every group and row from the mockup, each "!" explains its tool
// on hover, on tap and on keyboard focus, and a choice is saved and still there after a reload. The API is the Worker's own
// code (container/coder-toolchoices.mjs) behind a stub; no model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, statSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { settled } from "./phone-site.mjs";
import { openAllFolds, pmPick } from "./pm-open-all.mjs";
import { SHOWN_TOOL_ROWS as TOOL_ROWS, SHOWN_TOOL_GROUPS as TOOL_CHOICE_GROUPS, CMD_ROWS, FOLDER_ROWS, SPECIAL_ROWS, LISTS, changeToolChoice, rowChoices, rowDefault } from "../container/coder-toolchoices.mjs";
const forLists = (r) => ({ ...r, offer: Object.fromEntries(LISTS.map((l) => [l, rowChoices(r, l)])), start: Object.fromEntries(LISTS.map((l) => [l, rowDefault(r, l)])) });
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.CODER_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });


async function open(browser, store, { width = 1200, height = 900, dark = false, touch = false, extra = {}, scale = 1 } = {}) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const api = (m, p, body) => {
    if (p === "/api/coder/tool-choices") {
      if (m === "POST") { const r = changeToolChoice(store.choices, body.id, body.value, body.list || "manual"); if (r.error) return [400, { error: r.error }]; store.choices = r.choices; store.posts.push(body); }
      return [200, { ok: true, rows: TOOL_ROWS.map(forLists), groups: TOOL_CHOICE_GROUPS, commands: CMD_ROWS.map(forLists), folders: FOLDER_ROWS.map(forLists), special: SPECIAL_ROWS.map(forLists), lists: LISTS, choices: store.choices }];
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
  const go = async () => { await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000, state: "attached" }); };
  await go();
  return { page, errors, go, ctx };
}
const openTools = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
  // (Since 2026-12-17 the page is sorted by subject and each group starts folded: perm-sidebar-1217. The tool rows are the
  // groups of the server's rows, "g:<group>"; every group is opened here, as a person who opened them all sees it.)
  await page.waitForSelector(".cd-pm .cd-pm-sec");
  await openAllFolds(page);
  await page.waitForSelector(".cd-pm " + T + " .cd-tl-row");
};
const T = '.cd-pm-fold[data-pm-fold^="g:"]';

// (THE SETTINGS SCREEN, 2026-12-11: the old More is gone; Tools and Permission rules were its sections, opened from the gear.
// Memory is a sidebar item again since 2026-12-13. Since 2026-12-17 Permissions is in the sidebar's new More menu, closed at
// first, and the gear's settings hold Profile and General.)
test("tools page: More is closed at first and holds Permissions (owner 2026-12-17); the gear opens settings, where General (with Notifications) is", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, { choices: {}, posts: [] });
    for (const id of ["cdSideTools", "cdSideRules", "cdSideSettings", "cdSideNotify"]) assert.equal(await page.$("#" + id), null, id);
    assert.equal(await page.getAttribute("#cdSideMore", "aria-expanded"), "false");
    assert.equal(await page.$(".gf-moremenu"), null);
    await page.click("#cdSideMore");
    await page.click('.gf-moremenu [data-side-more="permissions"]');
    await page.waitForSelector('.cd-page[data-page="permissions"] .cd-tools .cd-pm-sec');
    await page.click("#gfGear");
    assert.equal(await page.$('.cd-set-item[data-set="permissions"]'), null);
    await page.click('.ac-row[data-ac="settings"]');
    await page.waitForSelector(".cd-set-page .cd-settings");
    // (Notifications are a page under General since 2026-12-26: no item of their own in the list.)
    assert.equal(await page.$('.cd-set-item[data-set="notifications"]'), null);
    await page.click(".cd-set-up"); await page.click('.ac-row[data-ac="notifications"]'); await page.waitForSelector(".cd-set-page .cd-settings #cdSetNotifyHead", { state: "attached" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// (THE PERMISSIONS PAGE, 2026-12-15: the Tools page is its Tools section now, with a Manual | Auto switch for the list being
// edited; Bash and PowerShell are their own sections of command rows. permissions-1215.test.mjs has the rest.)
test("tools page: every group and row, the !, a choice saved and still there after a reload", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const store = { choices: {}, posts: [] };
    const { page, errors, go } = await open(browser, store);
    await openTools(page);
    assert.equal(await page.getAttribute(".cd-pm", "aria-label"), "Permissions");
    assert.deepEqual(await page.$$eval(T + " > .cd-pm-h", (x) => x.map((y) => y.textContent)), [...TOOL_CHOICE_GROUPS]);
    const names = await page.$$eval(T + " .cd-tl-row", (x) => x.map((y) => y.querySelector("b").firstChild.textContent));
    assert.equal(names.length, TOOL_ROWS.length);
    for (const n of ["Read", "WebFetch", "Browser", "Pages", "EnterWorktree", "Skill", "Task list", "ReportFindings"]) assert.ok(names.includes(n), n);
    for (const n of ["Bash", "PowerShell", "Glob", "Grep", "AskUserQuestion", "ExitPlanMode"]) assert.ok(!names.includes(n), "not a Tools row since 2026-12-15: " + n);
    assert.ok(!names.includes("Agent"), "Agent is always allowed, no row (2026-12-11)");
    assert.ok(names.includes("Connector files"), "Connector files shown since 2026-12-09");
    for (const n of ["Connector tools", "Projects", "Install plugin", "Save skill", "EndConversation"]) assert.ok(!names.includes(n), "not a tool, hidden (2026-11-29): " + n);
    for (const n of ["Push", "Auto-fix", "Pull request", "Review comments"]) assert.ok(!names.includes(n), "GitHub rows moved to the Connectors page: " + n);
    // Nothing chosen: each row shows plainly its Manual starting value, with no "(default)" label and no Reset.
    assert.equal(await page.$$eval(".cd-tl-def", (x) => x.length), 0);
    assert.equal(await page.$eval('[data-tool="write"] input:checked', (s) => s.getAttribute("aria-label")), "Ask");
    assert.equal(await page.$eval('[data-tool="croncreate"] input:checked', (s) => s.getAttribute("aria-label")), "Ask", "a local chat's again (local-cron-1207); each run is a Grok call");
    for (const r of TOOL_ROWS.filter((x) => !x.fixed)) {
      assert.equal(await page.$eval(T + ' [data-tool="' + r.id + '"] input:checked', (s) => s.value), rowDefault(r, "manual"), r.id);
      assert.deepEqual((await page.$$eval(T + ' [data-tool="' + r.id + '"] input[type=radio]', (o) => o.map((x) => x.value))).sort(), rowChoices(r, "manual").sort(), r.id);
    }
    assert.equal(await page.$('[data-tool="read"] input'), null);
    assert.match(await page.textContent('[data-tool="read"] .gfp-sw.is-locked'), /Allow/);
    assert.equal(await page.$('[data-tool="write"] input[value="default"]'), null);
    assert.match(await page.textContent(".cd-pm-hint"), /What Coder may do on its own in chats on Manual\./);
    assert.doesNotMatch(await page.textContent(".cd-pm"), /\p{Extended_Pictographic}/u);
    // The "!": hidden, then shown on hover.
    const tip = '[data-tool="write"] .cd-ti-tip';
    assert.equal(await page.isVisible(tip), false);
    await page.hover('[data-tool="write"] .cd-ti');
    assert.equal(await page.isVisible(tip), true);
    assert.match(await page.textContent(tip), /Lets Coder create a new file/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "tools-desktop-tooltip.png") });
    await page.mouse.move(5, 5);
    // ... and on keyboard focus.
    await page.focus('[data-tool="read"] .cd-ti');
    assert.equal(await page.evaluate(() => document.activeElement.closest(".cd-tl-row").dataset.tool), "read");
    assert.equal(await page.isVisible('[data-tool="read"] .cd-ti-tip'), true);
    await page.evaluate(() => document.activeElement.blur());
    // A choice: Write to Never, in the Manual list.
    await pmPick(page, '[data-tool="write"]', "deny");
    await page.waitForFunction(() => { const s = document.querySelector('[data-tool="write"] input:checked'); return s && !s.matches(":disabled") && s.value === "deny"; });
    assert.deepEqual(store.posts, [{ id: "write", value: "deny", list: "manual" }]);
    assert.ok(await page.$('[data-tool="write"] .cd-tl-pick.is-deny'));
    // A reload: still Never.
    await go();
    await openTools(page);
    assert.equal(await page.$eval('[data-tool="write"] input:checked', (s) => s.value), "deny");
    // Back to Ask: stored.
    await pmPick(page, '[data-tool="write"]', "ask");
    await page.waitForFunction(() => { const s = document.querySelector('[data-tool="write"] input:checked'); return s && !s.matches(":disabled") && s.value === "ask"; });
    assert.equal(store.choices.write, "ask");
    await page.keyboard.press("Escape");
    assert.equal(await page.$(".cd-pm"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// (MANUAL IS BACK, the owner 2026-12-15: the chat box's menu is Manual, Plan and Auto. The real menu, its keyboard shortcut
// and the phone width: permissions-1215.test.mjs PM14 and auto-local-1207.test.mjs AU8 and AU9.)
test("mode switch: Manual, Plan and Auto, each with its line; no Accept edits in the menu (2026-12-15)", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /LOCAL_MODE_ITEMS = \[\['default', 'Manual', 'Asks before each action your Permissions page sets to Ask'\], \['plan', 'Plan', 'Looks and plans first, changes nothing until you say go'\], \['auto', 'Auto', 'Works on its own; the safety checker stops risky actions'\]\]/);
});

test("tools page: phone width, the ! opens on a tap; dark mode", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, { choices: { workflow: "allow", "endconversation": "ask" }, posts: [] }, { width: 390, height: 844, touch: true });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:side", { detail: true })));
    await page.waitForTimeout(200);
    await openTools(page);
    await page.waitForFunction(() => { const b = document.querySelector(".cd-tools").getBoundingClientRect(); return !document.body.classList.contains("ph-slide") && b.left < 40; }); // (the page slides back from the menu)
    await settled(page);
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
    assert.equal(await page.$eval('[data-tool="workflow"] input:checked', (s) => s.value), "allow");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  const b2 = await chromium.launch();
  try {
    const { page, errors } = await open(b2, { choices: { bash: "deny", read: "ask" }, posts: [] }, { dark: true });
    await openTools(page);
    // (A page since 2026-11-29: the Tools page is dark as a whole; its box has no colour of its own.)
    const bg = await page.evaluate(([s_, a_]) => ((b) => getComputedStyle(b).backgroundColor)(document.querySelector(s_), a_), [".cd-page", null]);
    assert.equal(bg, "rgb(27, 27, 27)");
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
    await page.click('[data-mks-top="skills"]');
    await page.waitForSelector(".cd-page .mks-tabs", { timeout: 15000 });
    for (const p of ["/plugins", "/plugins/commands", "/plugins/hooks"]) {
      await page.goto("https://gofarther.test" + p, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".cd-page .mks-top, .cd-page .gf-sidelist", { timeout: 15000 });
      assert.match(await page.textContent(".cd-page"), /Skills/, p);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("pages save on change, with no Done button; Tools shows a short Saved note (owner, 2026-11-29)", { skip: !chromium && "playwright not installed" }, async () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8") + readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  for (const id of ["cdSetDone", "cdNotifyDone", "cdSetHooksSave", 'data-pp="done"', 'data-sk="done"', "data-close>Done"]) assert.ok(!js.includes(id), id);
  assert.match(js, /on\('cdSetHooks'\)\.onchange = \(\) => save\('hooks', hooksDraft\);/);
  const browser = await chromium.launch();
  try {
    const store = { choices: {}, posts: [] };
    const { page, errors } = await open(browser, store);
    await openTools(page);
    assert.equal(await page.$(".cd-pm .cd-sure-yes, .cd-pm .cd-notify-done"), null, "no Done");
    const row = TOOL_ROWS.find((t) => rowDefault(t, "manual") === "allow" && !t.fixed);
    await pmPick(page, '.cd-tl-row[data-tool="' + row.id + '"]', "ask");
    await page.waitForFunction(() => /Saved: /.test(document.querySelector(".cd-tl-saved").textContent));
    assert.deepEqual(store.posts, [{ id: row.id, value: "ask", list: "manual" }], "saved at once, no button");
    assert.match(await page.textContent(".cd-tl-saved"), new RegExp("Saved: " + row.name + ", Ask \\(Manual\\)"));
    await page.waitForFunction(() => document.querySelector(".cd-tl-saved").textContent === "", null, { timeout: 5000 });
    await page.click(".cd-page-back");
    assert.equal(await page.$(".cd-tools"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("the + opens Photos and Files, no Connectors item; what is picked shows as square tiles; no Connectors chip under the box (owner, 2026-12-13)", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const conns = { connectors: [{ id: "notion", name: "Notion", on: true, tools: [] }] };
    const { page, errors } = await open(browser, { choices: {}, posts: [] }, { scale: 2, extra: { "GET /api/coder/projects/c1/connectors": conns, "PUT /api/coder/projects/c1/files": { ok: true, file: { id: "f1", name: "index.ts", size: 1 } } } });
    await page.click('.gf-item[data-chat="c1"]');
    await page.waitForSelector("#cdAttach");
    assert.equal(await page.$("#cdConnChip"), null);
    // (The + opens Photos and Files, 2026-12-26: plus-menu.js.)
    await page.click("#cdAttach"); assert.deepEqual((await page.$$eval(".plus-menu button", (b) => b.map((x) => x.textContent.trim()))), ["Photos", "Files"]);
    const fc = page.waitForEvent("filechooser", { timeout: 5000 });
    await page.click('.plus-menu [data-k="files"]');
    const chooser = await fc;
    assert.equal(chooser.isMultiple(), true, "several files at once");
    // (What is picked: square tiles in one row, the ending kept: index.ts and index.css are two files. 2026-12-26.)
    await chooser.setFiles([{ name: "index.ts", mimeType: "text/plain", buffer: Buffer.from("1") }, { name: "index.css", mimeType: "text/css", buffer: Buffer.from("a{}") }]);
    await page.waitForFunction(() => document.querySelectorAll("#cdForm .cd-file-chip").length === 2);
    const tiles = await page.$$eval("#cdForm .cd-file-chip", (l) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.top)]; }));
    assert.deepEqual(tiles.map((t) => t.slice(0, 2)), [[84, 84], [84, 84]]); assert.equal(tiles[0][2], tiles[1][2], "one row");
    // (The menu opens above the box, not over its words.)
    await page.click("#cdAttach"); assert.ok(await page.evaluate(() => document.querySelector(".plus-menu").getBoundingClientRect().bottom <= document.querySelector("#cdForm").getBoundingClientRect().top)); await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    assert.equal(await page.$("#cdAttachMenu, #cdAttachFile, #cdAttachConn"), null, "no one-item menu, no Connectors");
    assert.equal(await page.$$eval("#cdForm button", (b) => b.filter((x) => /Connectors/.test(x.textContent)).length), 0);
    const shot = process.env.ATTACH_SHOT;
    if (shot) { const b = await (await page.$("#cdForm")).boundingBox(); await page.screenshot({ path: shot, clip: { x: Math.max(0, b.x - 10), y: Math.max(0, b.y - 110), width: Math.min(b.width + 20, 800), height: b.height + 130 } }); }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
