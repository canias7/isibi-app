// PERMISSIONS IN THE SIDEBAR, BY SUBJECT, FOLDED (the owner, 2026-12-17: "lets put it in the left bar of the chat instead of
// setting, there will be a more ... thing there like a dropdown thing, and put it there"; "make sure the stuff inside of it
// go where they correspond, tools on tools, commands on commands"; "fold each group yes").
//   PS1      the code: Permissions left Settings' menu, has its own address, sits in the sidebar's More menu; the words that
//            said "Settings, then Permissions" say the new place
//   PS2      the rows' groups (container/coder-toolchoices.mjs): the page's order, no row's id, choices or default changed
//   PS3-PS9  the page in a real browser: the More menu, old addresses and /permissions, the sections and which rows are in
//            each, folds with counts (folded at first, remembered), Bash and PowerShell as Everyday and Risky, chips and
//            links that open a group, the phone's drawer, dark mode
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import path from "node:path";
import { TOOL_ROWS, TOOL_CHOICE_GROUPS, SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, CMD_ROWS, FOLDER_ROWS, SPECIAL_ROWS, LISTS, changeToolChoice, rowChoices, rowDefault } from "../container/coder-toolchoices.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const ROOT = new URL("../", import.meta.url).pathname;
const SHOTS = process.env.CODER_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

// ── THE CODE ──────────────────────────────────────────────────────────────────────────────
test("PS1 Permissions is out of Settings' menu, has /permissions, is in the sidebar's More menu; no text says Settings, then Permissions", () => {
  const menu = /const SET_MENU = \[([\s\S]*?)\n    \];/.exec(JS)[1];
  // (The app's new layout has no More: only there Permissions is in Settings; one-view-1222.)
  assert.doesNotMatch(menu.replace(/\/\/.*$/gm, "").replace(/\.\.\.\(typeof window[^\n]*?window\.gfOne \? [^:]* : \[\]\)/, ""), /'permissions'/, "Settings keeps Profile and General only");
  assert.match(menu, /\['profile', 'Profile', 'profile'\]/);
  assert.match(menu, /\['settings', 'General', 'general'\]/);
  assert.match(JS, /permissions: '\/permissions', 'mate-permissions': '\/permissions' \}/, "its own address");
  assert.match(JS, /'\/settings\/permissions': 'permissions'/, "the old Settings address opens it");
  for (const old of ["/tools", "/permission-rules", "/settings/tools"]) assert.ok(JS.includes("'" + old + "': 'permissions'"), old);
  assert.match(JS, /const SIDE_MORE = \[\['permissions', 'Permissions', 'shield', \(\) => showSetTools\(\)\]\];/);
  // (Both kinds of chat's /permissions open the page.)
  assert.match(JS, /if \(!GLOOPY && \/\^\\\/\(permissions\|allowed-tools\)\$\/i\.test\(text\)\) \{ boxEmpty\(\); showSetTools\(\); return; \}/);
  assert.match(JS, /if \(\/\^\\\/\(permissions\|allowed-tools\)\$\/i\.test\(t\)\) \{ boxEmpty\(\); showSetTools\(\); return; \}/);
  // (The words the person reads.)
  const files = ["public/coder.js", "public/docs.html", "container/coder-docs.txt", ...readdirSync(join(ROOT, "container")).filter((f) => /\.mjs$/.test(f)).map((f) => "container/" + f),
    ...["desktop", "mobile"].flatMap((d) => (existsSync(join(ROOT, d)) ? readdirSync(join(ROOT, d)).filter((f) => /\.(c?js|mjs|html)$/.test(f)).map((f) => d + "/" + f) : []))];
  for (const f of files) {
    const t = readFileSync(join(ROOT, f), "utf8");
    assert.ok(!/Settings, then Permissions|Settings, Permissions|Settings<\/b>, <b>Permissions|Settings > Permissions/.test(t), f);
  }
  assert.match(JS, /files outside your folders: Permissions \((?:' \+ \(window\.gfOne \? 'in this menu' : 'in the sidebar, under More'\) \+ '|in the sidebar, under More)\)\./);
  // (The Help screen's link and the chat's own links still land on the page.)
  assert.match(JS, /if \(w === 'tools'\) showSetTools\(\);/);
  assert.match(JS, /tools: showSetTools, permissions: showSetTools,/);
  assert.match(readFileSync(join(PUB, "docs.html"), "utf8"), /<b>Permissions<\/b> \(in Settings, or type <code>\/permissions<\/code>; on the website, in the sidebar under <b>More<\/b>\)/);
});

test("PS2 the groups in the page's order; only the layout moved: every row keeps its id, choices and defaults", () => {
  assert.deepEqual([...TOOL_CHOICE_GROUPS], ["Files", "Running and stopping", "Web", "Browser", "Helpers", "Scheduling", "Sharing", "Side copies", "Loading skills", "Plugins and connectors", "Connector files", "Plugins and skills", "Other"]);
  for (const r of TOOL_ROWS) assert.ok(TOOL_CHOICE_GROUPS.includes(r.group), r.id + " " + r.group);
  const g = (id) => TOOL_ROWS.find((r) => r.id === id).group;
  for (const id of ["read", "write", "edit", "notebookedit", "lsp"]) assert.equal(g(id), "Files", id);
  for (const id of ["monitor", "repl", "taskstop"]) assert.equal(g(id), "Running and stopping", id);
  for (const id of ["webfetch", "websearch"]) assert.equal(g(id), "Web", id);
  for (const id of ["browser", "browser-read", "browser-plan", "browser-gif"]) assert.equal(g(id), "Browser", id);
  assert.equal(g("connector-files"), "Connector files");
  assert.equal(g("enterworktree"), "Side copies");
  // (Defaults as before the move.)
  const was = { write: "ask", edit: "ask", lsp: "allow", monitor: undefined, taskstop: "allow", webfetch: undefined, "browser-gif": "ask", workflow: "ask", artifact: "ask", "task-list": "allow" };
  for (const [id, d] of Object.entries(was)) if (d) assert.equal(TOOL_ROWS.find((r) => r.id === id).def, d, id);
  assert.equal(TOOL_ROWS.find((r) => r.id === "read").fixed, "allow");
  // (The notes that point at another part of the page say where it is now.)
  assert.equal(TOOL_ROWS.find((r) => r.id === "read").note, "A file outside your folders follows Folders, just below.");
  assert.equal(TOOL_ROWS.find((r) => r.id === "monitor").note, "Its commands follow the Bash commands above too.");
  for (const r of CMD_ROWS.filter((x) => x.other)) assert.equal(r.line, "Every command no other row names");
});

// ── THE PAGE ──────────────────────────────────────────────────────────────────────────────
const forLists = (r) => ({ ...r, offer: Object.fromEntries(LISTS.map((l) => [l, rowChoices(r, l)])), start: Object.fromEntries(LISTS.map((l) => [l, rowDefault(r, l)])) });
const newStore = () => ({ choices: {}, posts: [], prefs: {}, conns: [{ id: "k1", name: "Broker", status: "ok", tools: [{ name: "get_quote", title: "Get a quote", description: "Look up a price", readOnly: true, perm: "allow" }, { name: "place_trade", title: "Place a trade", description: "Buy or sell", perm: "ask", always: true }] }] });
async function open(browser, store, { width = 1280, height = 900, at = "/", dark = false, ctx: ctx0 = null } = {}) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }];
  const api = (m, p, body) => {
    if (p === "/api/coder/tool-choices") {
      if (m === "POST") { const r = changeToolChoice(store.choices, body.id, body.value, body.list || "manual"); if (r.error) return [400, { error: r.error }]; store.choices = r.choices; store.posts.push(body); }
      return [200, { ok: true, rows: SHOWN_TOOL_ROWS.map(forLists), groups: SHOWN_TOOL_GROUPS, commands: CMD_ROWS.map(forLists), folders: FOLDER_ROWS.map(forLists), special: SPECIAL_ROWS.map(forLists), lists: LISTS, choices: store.choices }];
    }
    if (p === "/api/coder/connectors") return [200, { connectors: store.conns }];
    if (p === "/api/coder/settings") { if (m === "POST") store.prefs = { ...store.prefs, ...(body.prefs || {}) }; return [200, { prefs: store.prefs }]; }
    return [200, ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects },
      ["GET /api/coder/projects/" + projects[0].id]: { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "answer", text: "Done." }], queue: [] },
      "GET /api/coder/permissions": { rules: { allow: [], ask: [], deny: [], dirs: [] } },
    })[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = ctx0 || await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: 1 });
  if (dark && !ctx0) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { let b = {}; try { b = JSON.parse(route.request().postData() || "{}"); } catch { b = {}; } const [st, out] = api(m, u.pathname, b); return route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(out) }); }
    const file = path.join(PUB, u.pathname === "/" || /^\/(plugins|settings|permissions|tools|permission-rules)(\/|$)/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  return { page, errors, ctx };
}
const PM = '.cd-page[data-page="permissions"]';
const ready = (page) => page.waitForSelector(PM + " .cd-pm .cd-pm-sec", { timeout: 15000 });
const shot = async (page, name, sel) => { if (!SHOTS) return; if (sel) await page.evaluate((s) => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: "start" }); }, sel); await page.waitForTimeout(200); await page.screenshot({ path: join(SHOTS, name) }); };
const foldOf = (page, k) => page.locator('.cd-pm-fold[data-pm-fold="' + k + '"]');

test("PS3 the sidebar's More menu holds Permissions; it opens as a page of its own with the sidebar still there; Settings no longer lists it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, newStore());
    const more = page.locator("#cdSideMore");
    assert.equal(await more.getAttribute("aria-expanded"), "false");
    assert.equal(await more.locator(".gf-more-chev svg").count(), 1, "a chevron");
    // (After the other items.)
    assert.deepEqual(await page.$$eval("#gfColTools > .gf-nav, #gfColTools > .gf-more-wrap > .gf-nav", (x) => x.map((b) => b.textContent.trim())).then((x) => x.slice(-5)), ["Pages", "Schedule", "Plugins", "Memory", "More"]);
    await more.click();
    assert.equal(await more.getAttribute("aria-expanded"), "true");
    assert.deepEqual(await page.$$eval(".gf-moremenu [role=menuitem]", (x) => x.map((b) => b.textContent.trim())), ["Permissions"]);
    await shot(page, "1-sidebar-more-open.png");
    // (Esc closes it; a click outside too.)
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".gf-moremenu").count(), 0);
    await more.click(); await page.mouse.click(900, 400); await page.waitForTimeout(50);
    assert.equal(await page.locator(".gf-moremenu").count(), 0);
    await more.click();
    await page.click('.gf-moremenu [data-side-more="permissions"]');
    await ready(page);
    assert.equal(new URL(page.url()).pathname, "/permissions");
    assert.equal(await page.locator(".cd-set-page").count(), 0, "not the Settings screen");
    assert.equal(await page.locator(".gf-moremenu").count(), 0, "the menu closed");
    assert.ok(await page.locator("#gfSideWrap").isVisible(), "the sidebar stays");
    assert.equal(await page.textContent(PM + " .cd-pm > .cd-sure-title"), "Permissions");
    assert.equal(await page.getAttribute('[data-pm-list="manual"]', "aria-checked"), "true", "the Manual | Auto switch at the top");
    // (The Rules stay at the bottom of the page.)
    assert.equal(await page.textContent(PM + " > .cd-pm-rules-h"), "Rules");
    assert.equal(await page.locator(PM + " .cd-rules").count(), 1);
    // (The Browser pane gives way to any page over the chat.)
    assert.match(JS, /function deskBrowserCovered\(pane, r\) \{\n    if \(PAGE\.cur \|\| S\.phase !== 'chat'\) return true;/);
    // (Back to chat, then Settings: Profile and General only.)
    await page.click(PM + " .cd-page-back");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await page.waitForSelector(".cd-set-page");
    assert.deepEqual(await page.$$eval(".cd-set-item", (x) => x.map((b) => b.textContent.trim())), ["Profile", "General", "Activity"]); // (Activity 2026-12-19)
    assert.match(await page.textContent("#cdSetPermsMoved"), /Permissions \(in the sidebar, under More\)/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PS4 the old addresses and /permissions open the page at /permissions", skip, async () => {
  const browser = await chromium.launch();
  try {
    for (const at of ["/permissions", "/settings/permissions", "/tools", "/permission-rules", "/settings/tools"]) {
      const { page, errors, ctx } = await open(browser, newStore(), { at });
      await ready(page);
      assert.equal(new URL(page.url()).pathname, "/permissions", at);
      assert.equal(await page.locator(".cd-set-page").count(), 0, at);
      assert.deepEqual(errors, [], at);
      await ctx.close();
    }
    const { page, errors } = await open(browser, newStore());
    await page.click('.gf-item[data-chat="c1"]');
    await page.waitForSelector("#cdIn");
    await page.fill("#cdIn", "/permissions");
    await page.keyboard.press("Enter");
    await ready(page);
    assert.equal(new URL(page.url()).pathname, "/permissions");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PS5 the sections in order with their chips; each row in its section; everything folded at first, with counts", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, newStore(), { at: "/permissions" });
    await ready(page);
    await page.waitForSelector('.cd-pm-fold[data-pm-fold="conn:k1"]');
    const SECS = ["Files", "Commands", "Web and browser", "Helpers and other chats", "Scheduling", "Pages and sharing", "Side copies", "Skills, plugins and connectors", "Other", "Special permissions"];
    assert.deepEqual(await page.$$eval(".cd-pm-sec > .cd-pm-h", (h) => h.map((x) => x.textContent.trim())), SECS);
    assert.deepEqual(await page.$$eval(".cd-pm-chip", (h) => h.map((x) => x.textContent.trim())), SECS);
    const inSec = (sec) => page.$$eval('.cd-pm-sec[data-pm-sec="' + sec + '"] [data-tool]', (x) => x.map((r) => r.dataset.tool));
    assert.deepEqual(await inSec("files"), ["read", "write", "edit", "notebookedit", "lsp", "folder:outsideRead"]);
    assert.equal(await page.locator('#cdPm-files [data-pm-row="netReads"]').count(), 1, "network drives sit with Folders");
    const cmds = await inSec("commands");
    assert.deepEqual(cmds.filter((x) => !/^cmd:/.test(x)), ["monitor", "repl", "taskstop"]);
    assert.ok(cmds.indexOf("cmd:bash:other") < cmds.indexOf("cmd:powershell:look"), "Bash before PowerShell on the web");
    assert.ok(cmds.indexOf("cmd:powershell:other") < cmds.indexOf("monitor"), "then Running and stopping");
    assert.equal(await page.locator('#cdPm-commands [data-pm-row="sbxInside"]').count(), 1, "then the sandbox");
    assert.deepEqual(await page.$$eval('#cdPm-commands > .cd-pm-fold, #cdPm-commands .cd-pm-shell > .cd-pm-fold', (x) => x.map((f) => f.dataset.pmFold)), ["bash:everyday", "bash:risky", "ps:everyday", "ps:risky", "g:Running and stopping", "sbx"]);
    assert.deepEqual(await inSec("web"), ["webfetch", "websearch", "browser", "browser-read", "browser-plan", "browser-gif"]);
    assert.ok((await inSec("helpers")).includes("sendmessage"));
    assert.ok((await inSec("sched")).includes("croncreate"));
    assert.ok((await inSec("sharing")).includes("artifact"));
    assert.deepEqual(await inSec("side"), ["enterworktree", "exitworktree"]);
    const sk = await inSec("skills");
    for (const id of ["skill", "listplugins", "connector-files"]) assert.ok(sk.includes(id), id);
    assert.equal(await page.locator('#cdPm-skills .cd-pm-fold[data-pm-conn="k1"] .cd-pm-ctool').count(), 2, "one group per connector");
    assert.ok((await inSec("other")).includes("task-list"));
    assert.deepEqual(await inSec("special"), SPECIAL_ROWS.map((r) => r.id));
    assert.equal(await page.$eval(".cd-pm-sec:last-of-type", (s) => s.dataset.pmSec), "special", "Special permissions last");
    // (Folded: one line each, the rows hidden, the header a button that says it is closed.)
    const heads = await page.$$eval(".cd-pm-fh", (x) => x.map((h) => [h.tagName, h.getAttribute("aria-expanded"), !!h.querySelector(".cd-pm-chev")]));
    assert.ok(heads.length >= 20, String(heads.length));
    for (const h of heads) assert.deepEqual(h, ["BUTTON", "false", true]);
    assert.equal(await page.locator('.cd-tl-row[data-tool="write"]').isVisible(), false);
    // (Counts: Files has 5 rows, Write, Edit and NotebookEdit on Ask.)
    assert.equal(await foldOf(page, "g:Files").locator(".cd-pm-fc").textContent(), "5 items · 3 Ask");
    assert.equal(await foldOf(page, "g:Files").locator(".cd-pm-fc .is-ask").evaluate((x) => getComputedStyle(x).color), "rgb(180, 83, 9)", "the Ask picker's orange");
    assert.equal(await foldOf(page, "bash:risky").locator(".cd-pm-fc").textContent(), "9 items · 9 Ask");
    await shot(page, "2-permissions-folded-top.png");
    await shot(page, "6-permissions-bottom.png", "#cdPm-skills");
    // (In Auto the risky rows start on Never.)
    await page.click('[data-pm-list="auto"]');
    assert.equal(await foldOf(page, "bash:risky").locator(".cd-pm-fc").textContent(), "9 items · 9 Never");
    await page.click('[data-pm-list="manual"]');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PS6 a group opens in place and closes again; its count follows a change; the opened groups are remembered for each list", skip, async () => {
  const browser = await chromium.launch();
  try {
    const store = newStore();
    const { page, errors } = await open(browser, store, { at: "/permissions" });
    await ready(page);
    const web = foldOf(page, "g:Web");
    await web.locator(".cd-pm-fh").click();
    assert.equal(await web.locator(".cd-pm-fh").getAttribute("aria-expanded"), "true");
    assert.ok(await page.locator('.cd-tl-row[data-tool="webfetch"]').isVisible());
    // (One card: the rows inside, below a thin line, no second border.)
    assert.equal(await web.locator(".cd-pm-fb").evaluate((x) => [getComputedStyle(x).borderTopWidth, getComputedStyle(x).borderLeftWidth].join(" ")), "1px 0px");
    assert.equal(await web.locator(".cd-pm-fb .cd-tl-card").count(), 0);
    assert.equal(await web.locator(".cd-pm-fc").textContent(), "2 items · 2 Ask");
    await page.selectOption('.cd-tl-row[data-tool="webfetch"] select', "deny");
    await page.waitForFunction(() => /WebFetch, Never/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(await web.locator(".cd-pm-fc").textContent(), "2 items · 1 Ask · 1 Never");
    assert.equal(await web.locator(".cd-pm-fh").getAttribute("aria-expanded"), "true", "still open after the save");
    await page.evaluate(() => document.querySelector('#cdPm-web').scrollIntoView({ block: "start" }));
    await shot(page, "3-permissions-web-open.png");
    // (The keyboard: Enter on the header closes it.)
    await web.locator(".cd-pm-fh").focus();
    await page.keyboard.press("Enter");
    assert.equal(await web.locator(".cd-pm-fh").getAttribute("aria-expanded"), "false");
    await page.keyboard.press("Enter");
    // (Remembered: open again after a reload; the Auto list keeps its own.)
    await page.reload();
    await ready(page);
    assert.equal(await foldOf(page, "g:Web").locator(".cd-pm-fh").getAttribute("aria-expanded"), "true");
    assert.equal(await foldOf(page, "g:Files").locator(".cd-pm-fh").getAttribute("aria-expanded"), "false");
    await page.click('[data-pm-list="auto"]');
    assert.equal(await foldOf(page, "g:Web").locator(".cd-pm-fh").getAttribute("aria-expanded"), "false", "each list its own");
    assert.match(JS, /const pmOpenRead = \(list\) => \{ try \{/);
    assert.match(JS, /const pmOpenSave = \(list, set\) => \{ try \{/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PS7 Bash and PowerShell fold as Everyday and Risky commands; the risky line stays; a chip opens its section's first group; a link opens a row's group", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, newStore());
    await page.click('.gf-item[data-chat="c1"]');
    await page.waitForSelector("#cdIn");
    // (A link to one row, data-pm-go, anywhere in the chat: the page opens with that row's group open.)
    await page.evaluate(() => { const a = document.createElement("button"); a.type = "button"; a.dataset.pmGo = "webfetch"; a.id = "pmGoTest"; a.textContent = "change this on the Permissions page"; a.style.cssText = "position:fixed;top:4px;left:50%;z-index:99999"; document.body.append(a); });
    await page.click("#pmGoTest");
    await ready(page);
    await page.evaluate(() => document.getElementById("pmGoTest").remove());
    assert.equal(await foldOf(page, "g:Web").locator(".cd-pm-fh").getAttribute("aria-expanded"), "true");
    assert.ok(await page.locator('.cd-tl-row[data-tool="webfetch"]').isVisible());
    for (const k of ["bash", "ps"]) {
      const every = await page.$$eval('.cd-pm-fold[data-pm-fold="' + k + ':everyday"] [data-tool]', (x) => x.map((r) => r.dataset.tool));
      const risky = await page.$$eval('.cd-pm-fold[data-pm-fold="' + k + ':risky"] [data-tool]', (x) => x.map((r) => r.dataset.tool));
      const sh = k === "bash" ? "Bash" : "PowerShell";
      assert.deepEqual(every, [...CMD_ROWS.filter((r) => r.shell === sh && !r.risky && !r.other), ...CMD_ROWS.filter((r) => r.shell === sh && r.other)].map((r) => r.id));
      assert.ok(every.includes("cmd:" + k.replace("ps", "powershell") + ":look") && every.includes("cmd:" + k.replace("ps", "powershell") + ":git-read"), "Just looking and git's reads are everyday");
      assert.deepEqual(risky, CMD_ROWS.filter((r) => r.shell === sh && r.risky).map((r) => r.id));
      assert.equal(await page.locator('.cd-pm-fold[data-pm-fold="' + k + ':risky"] .cd-pm-fnote').textContent(), "Ask or Never only. Ask waits for you, in Auto too.");
      assert.equal(await foldOf(page, k + ":everyday").locator(".cd-pm-fh b").textContent(), "Everyday commands");
      assert.equal(await foldOf(page, k + ":risky").locator(".cd-pm-fh b").textContent(), "Risky commands");
    }
    // (The chip: Commands opens Bash's Everyday commands and goes there.)
    await page.click('.cd-pm-chip[data-pm-jump="commands"]');
    assert.equal(await foldOf(page, "bash:everyday").locator(".cd-pm-fh").getAttribute("aria-expanded"), "true");
    assert.equal(await foldOf(page, "bash:risky").locator(".cd-pm-fh").getAttribute("aria-expanded"), "false");
    await foldOf(page, "bash:risky").locator(".cd-pm-fh").click();
    await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector('#cdPm-commands').scrollIntoView({ block: "start" }));
    await shot(page, "4-permissions-commands.png");
    // (Windows puts PowerShell first: the desktop app's word on the computer.)
    assert.match(JS, /const shells = pmWinFirst\(\) \? \['PowerShell', 'Bash'\] : \['Bash', 'PowerShell'\];/);
    assert.match(JS, /const pmWinFirst = \(\) => \{ if \(!DESKTOP_LOCAL\) return false; const p = sbxPlatform\(\); return p \? p === 'win32'/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PS8 the phone: More and Permissions work from the drawer, which closes", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, newStore(), { width: 390, height: 844 });
    await page.click("#cdMenu");
    await page.waitForFunction(() => document.body.classList.contains("gf-side-open"));
    await page.click("#cdSideMore");
    await page.click('.gf-moremenu [data-side-more="permissions"]');
    await ready(page);
    assert.equal(await page.evaluate(() => document.body.classList.contains("gf-side-open")), false);
    assert.equal(new URL(page.url()).pathname, "/permissions");
    await foldOf(page, "g:Files").locator(".cd-pm-fh").click();
    assert.ok(await page.locator('.cd-tl-row[data-tool="write"]').isVisible());
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 0, "no sideways scroll: " + over);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PS9 dark mode: the folds take the dark card colours", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser, newStore(), { at: "/permissions", dark: true });
    await ready(page);
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    const bg = await foldOf(page, "g:Files").evaluate((x) => getComputedStyle(x).backgroundColor);
    assert.equal(bg, "rgb(47, 46, 43)");
    assert.equal(await foldOf(page, "g:Files").locator(".cd-pm-fc .is-ask").evaluate((x) => getComputedStyle(x).color), "rgb(240, 176, 97)");
    await shot(page, "5-permissions-dark.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
