// PAGES AND SCHEDULE IN THE SIDEBAR (owner, 2026-11-30): "Pages" right under Repositories, "Schedule" right under Pages, each a
// page of its own (/pages, /schedule) like Repositories. Pages lists the owner's published pages (Open, Delete); Schedule lists
// every chat's crons and /loop wake-ups and the cloud scheduled tasks (Stop, Delete), each with its chat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import { allSchedules, applyCronTurn, schedulesRoute, readCrons } from "../src/coder-schedules.mjs";
import { artifactPages, artifactNow } from "../src/coder-artifacts.mjs";
import { cronState, cronTool, cronResult } from "../container/coder-schedule.mjs";

const T0 = Date.UTC(2026, 10, 30, 10, 0, 0);
function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}

test("the addresses /pages and /schedule serve the app's page", () => {
  assert.ok(isAppPath("/pages"));
  assert.ok(isAppPath("/schedule"));
  assert.ok(isAppPath("/pages/"));
  assert.equal(isAppPath("/pagesx"), false);
});

test("allSchedules: every chat's crons and wake-up and the cloud tasks, each with its chat; Stop and Delete work", async () => {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket };
  const st = cronState({});
  cronTool(st, "cron_create", { cron: "0 9 * * *", prompt: "check the build" }, T0);
  await applyCronTurn(env, bucket, "u1", "a@b.c", "chat1", cronResult(st), "ana/shop", T0);
  const st2 = cronState({});
  cronTool(st2, "schedule_wakeup", { delaySeconds: 1200, prompt: "/loop check", reason: "build is long", noop: false }, T0);
  await applyCronTurn(env, bucket, "u1", "a@b.c", "chat2", cronResult(st2), "ana/blog", T0);
  await bucket.put("coder/u1/triggers.json", JSON.stringify({ items: [{ id: "trig_aaaaaaaaaaaa", name: "PR review", cron: "0 9 * * 1-5", prompt: "review PRs", repo: "ana/shop", at: T0, enabled: true, next: T0 + 3600_000, runs: [{ at: T0 - 1000, result: "started", via: "schedule", chat: "chat1" }] }] }));
  const chats = [{ id: "chat1", title: "Fix the cart", repo: "ana/shop" }, { id: "chat2", title: "", repo: "ana/blog" }];
  const v = await allSchedules(bucket, "u1", chats, T0);
  assert.equal(v.items.length, 3);
  const [cron, wake, trig] = v.items;
  assert.deepEqual([cron.kind, cron.chat, cron.chatTitle, cron.prompt], ["cron", "chat1", "Fix the cart", "check the build"]);
  assert.ok(cron.when && cron.next >= T0);
  assert.deepEqual([wake.kind, wake.chat, wake.chatTitle], ["wake", "chat2", "New chat · blog"]);
  assert.deepEqual([trig.kind, trig.name, trig.chat, trig.repo, trig.enabled], ["trigger", "PR review", "chat1", "ana/shop", true]);
  // Its Stop and Delete are the /scheduled view's own POSTs.
  const post = (chat, body) => schedulesRoute(new Request("https://x/api/coder/schedules?chat=" + chat, { method: "POST", body: JSON.stringify(body) }), env, "u1", "a@b.c", new URL("https://x/api/coder/schedules?chat=" + chat), T0);
  assert.equal((await post("chat1", { cancel: cron.id })).status, 200);
  assert.equal((await readCrons(bucket, "u1", "chat1")).items.length, 0);
  await post("chat2", { stopWake: true });
  await post("", { trigger: trig.id, enabled: false });
  const after = await allSchedules(bucket, "u1", chats, T0);
  assert.deepEqual(after.items.map((x) => [x.kind, x.enabled]), [["trigger", false]]);
  await post("", { trigger: trig.id, remove: true });
  assert.deepEqual((await allSchedules(bucket, "u1", chats, T0)).items, []);
});

test("the owner's pages route: list, open, remove", async () => {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket };
  const made = await artifactNow(env, bucket, "u1", {}, { html: "<p>hi</p>", title: "Weekly numbers" }, { now: T0, chat: "chat1" });
  assert.ok(made.ok);
  const list = await (await artifactPages(new Request("https://x/api/coder/pages"), env, bucket, "u1")).json();
  assert.deepEqual(list.pages.map((p) => p.title), ["Weekly numbers"]);
  const gone = await (await artifactPages(new Request("https://x/api/coder/pages", { method: "POST", body: JSON.stringify({ remove: made.id }) }), env, bucket, "u1")).json();
  assert.deepEqual(gone.pages, []);
});

test("the routes are signed-in only and come after the sign-in check", () => {
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  const signIn = src.indexOf('if (!user || typeof user.id !== "string") return json({ error: "sign in first" }, 401);');
  assert.ok(signIn > 0);
  assert.ok(src.indexOf('parts[0] === "schedules" && parts[1] === "all"') > signIn);
  assert.ok(src.indexOf('parts[0] === "pages" && parts.length === 1') > signIn);
});

// ── IN THE BROWSER (Playwright, stubbed API; no model calls) ──────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PAGES_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "pages-schedule-1130-" + name + ".jpg"), type: "jpeg", quality: 80 }); };

async function openApp(browser, start, data) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() }, { id: "c2", title: "Blog posts", repo: "ana/blog", at: Date.now() - 1000 }];
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "answer", text: "Done." }], queue: [] },
    "GET /api/coder/projects/c2": { project: projects[1], events: [{ type: "user", text: "Blog posts" }], queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
    "GET /api/coder/pages": { ok: true, pages: data.pages },
    "GET /api/coder/schedules/all": { ok: true, items: data.items },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on("pageerror", (e) => { if (!/sandboxed/.test(String(e))) errors.push(String(e)); });
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      if (m === "POST") {
        const body = JSON.parse(route.request().postData() || "{}");
        posts.push({ path: u.pathname + u.search, body });
        if (u.pathname === "/api/coder/pages" && body.remove) { data.pages = data.pages.filter((p) => p.id !== body.remove); return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, pages: data.pages }) }); }
        if (u.pathname === "/api/coder/pages" && body.open) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, page: data.pages.find((p) => p.id === body.open), url: "https://gofarther.test/blank.html" }) });
        if (u.pathname === "/api/coder/schedules") { data.items = data.items.filter((x) => !(body.cancel && x.id === body.cancel) && !(body.remove && x.id === body.trigger) && !(body.stopWake && x.kind === "wake")); data.items.forEach((x) => { if (x.id === body.trigger && typeof body.enabled === "boolean") x.enabled = body.enabled; }); return route.fulfill({ contentType: "application/json", body: "{}" }); }
      }
      if (u.pathname === "/api/coder/pages") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, pages: data.pages }) });
      if (u.pathname === "/api/coder/schedules/all") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, items: data.items }) });
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    }
    if (u.pathname === "/blank.html") return route.fulfill({ contentType: "text/html", body: "<h1>Weekly numbers</h1>" });
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + start, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePages:not([disabled])", { timeout: 15000 });
  return { page, errors, posts };
}
const at = (page) => new URL(page.url()).pathname;
const sample = () => ({
  pages: [
    { id: "pweekly000001", title: "Weekly numbers", version: 3, at: Date.now() - 5 * 86400e3, updated: Date.now() - 2 * 3600e3, public: true },
    { id: "pcartflow0001", title: "Cart checkout flow", version: 1, at: Date.now() - 86400e3, updated: Date.now() - 86400e3 },
  ],
  items: [
    { kind: "cron", id: "abcd1234", chat: "c1", chatTitle: "Fix the cart total", prompt: "Run the tests and tell me if anything broke", when: "every day at 09:00", next: Date.now() + 3 * 3600e3, enabled: true },
    { kind: "wake", id: "wake", chat: "c2", chatTitle: "Blog posts", prompt: "Check whether the deploy finished", when: "Loop wake-up (once)", next: Date.now() + 20 * 60e3, enabled: true },
    { kind: "trigger", id: "trig_aaaaaaaaaaaa", name: "PR review", chat: "c1", chatTitle: "Fix the cart total", repo: "ana/shop", prompt: "Review the open pull requests", when: "every weekday at 09:00", next: Date.now() + 20 * 3600e3, enabled: true },
  ],
});

test("browser: the sidebar has Pages right under New chat and Schedule right under Pages (no Repositories, 2026-12-04)", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser, "/", sample());
    const ids = await page.$$eval("#gfColTools .gf-nav:not(.gf-subnav)", (l) => l.map((b) => b.id));
    assert.deepEqual(ids.slice(0, 3), ["cdSideNew", "cdSidePages", "cdSideSchedule"]);
    assert.ok(!ids.includes("cdSideRepos"));
    assert.equal(await page.$$eval("#cdSidePages svg, #cdSideSchedule svg", (l) => l.length), 2);
    await shot(page, "sidebar");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: /pages lists the pages; Open shows one; Delete asks first; the empty state", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const data = sample();
    const { page, errors, posts } = await openApp(browser, "/", data);
    await page.click("#cdSidePages");
    await page.waitForSelector(".cd-page .cd-pages-box .cd-pgc");
    assert.equal(at(page), "/pages");
    assert.equal((await page.textContent(".cd-page .cd-sure-title")).trim(), "Pages");
    const rows = await page.$$eval(".cd-pages-box .cd-pgc", (l) => l.map((x) => x.textContent));
    assert.match(rows[0], /Weekly numbers.*Public.*Updated 2 h ago/);
    assert.match(rows[1], /Cart checkout flow.*Private/);
    assert.equal(await page.$(".cd-page .cd-done, .cd-page #cdShareDone"), null, "no Done button");
    await shot(page, "pages");
    await page.click("[data-pg-open='pweekly000001']");
    await page.waitForSelector("#cdPageView iframe");
    assert.equal((await page.textContent("#cdPageView .cd-pageview-t")).trim(), "Weekly numbers");
    await page.click("#cdPageView .cd-pageview-x");
    await page.click("[data-pg-more='pcartflow0001']");
    await page.click("[data-pg-del='pcartflow0001']");
    await page.waitForSelector("body > .cd-sure .cd-sure-yes");
    await page.click("body > .cd-sure .cd-sure-no");
    assert.equal(posts.filter((p) => p.body.remove).length, 0, "Cancel deletes nothing");
    await page.click("[data-pg-more='pcartflow0001']");
    await page.click("[data-pg-del='pcartflow0001']");
    await page.click("body > .cd-sure .cd-sure-yes");
    await page.waitForFunction(() => document.querySelectorAll(".cd-pages-box .cd-pgc").length === 1);
    assert.deepEqual(posts.find((p) => p.body.remove).body, { remove: "pcartflow0001" });
    await page.click("[data-pg-more='pweekly000001']");
    await page.click("[data-pg-del='pweekly000001']");
    await page.click("body > .cd-sure .cd-sure-yes");
    await page.waitForSelector(".cd-pages-box .cd-list-none:not(.cd-list-wait)");
    assert.match(await page.textContent(".cd-pages-box .cd-list-none"), /No pages yet/);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cd-page .cd-pages-box .cd-list-none:not(.cd-list-wait)", { timeout: 15000 });
    assert.equal(at(page), "/pages");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("browser: /schedule lists every chat's tasks; the chat link opens it; Stop and Delete", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const data = sample();
    const { page, errors, posts } = await openApp(browser, "/schedule", data);
    // (Layout C+2, 2026-12-01: the cloud tasks are cards, test/schedule-page-1201.test.mjs; each chat's prompts and wake-ups
    // are rows under them.)
    await page.waitForSelector(".cd-page .cd-schedule-box .cd-list-row", { timeout: 15000 });
    assert.equal((await page.textContent(".cd-page .cd-sure-title")).trim(), "Schedule");
    const rows = await page.$$eval(".cd-schedule-box .cd-list-row", (l) => l.map((x) => x.textContent));
    assert.match(rows[0], /Run the tests.*every day at 09:00 · next .*Fix the cart total/);
    assert.match(rows[1], /Check whether the deploy finished.*Blog posts/);
    assert.equal(rows.length, 2);
    await shot(page, "schedule");
    // Delete a cron: asks first.
    await page.click(".cd-list-row:first-child [data-sc-del]");
    await page.click("body > .cd-sure .cd-sure-yes");
    await page.waitForFunction(() => document.querySelectorAll(".cd-schedule-box .cd-list-row").length === 1);
    assert.deepEqual(posts.at(-1), { path: "/api/coder/schedules?chat=c1", body: { cancel: "abcd1234" } });
    // The chat link opens that chat and leaves the page.
    await page.click("[data-sc-chat='c2']");
    await page.waitForFunction(() => !document.querySelector(".cd-page") && location.pathname === "/");
    // Empty.
    data.items = [];
    await page.click("#cdSideSchedule");
    // (2026-12-04, Coder is local only: in a browser the page lists only what is left of the cloud tasks.)
    await page.waitForSelector(".cd-schedule-box .cd-list-none");
    // (Past "Loading…": the deploy's runner read it too early, 2026-12-04.)
    await page.waitForFunction(() => !/Loading/.test(document.querySelector(".cd-schedule-box .cd-list-none").textContent), null, { timeout: 15000 }).catch(() => {});
    assert.match(await page.textContent(".cd-schedule-box .cd-list-none"), /No old cloud tasks\./);
    assert.equal(at(page), "/schedule");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
