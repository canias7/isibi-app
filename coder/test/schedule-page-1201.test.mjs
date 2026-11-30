// THE SCHEDULE PAGE, LAYOUT C+2 (owner-approved, 2026-12-01): the tasks on the left (search, All/On/Off/Failed, cards with
// the last 5 runs as dots and the next run, "N of <max> tasks"), the chosen task on the right (Run now, ⋯, on/off, the
// history warning, Next run / Last run / Runs, Repository, When, Connectors, Prompt, Past runs, Duplicate, Delete), and
// "+ New task". The backend's small additions: run_counts, trigger_max, ?failed=true and { duplicate: true }.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import { schedulesRoute, readTriggers, runCounts } from "../src/coder-schedules.mjs";

const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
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
const trig = (id, name, runs, extra = {}) => ({ id, name, cron: "0 9 * * 1-5", prompt: "do " + name, repo: "ana/shop", at: T0 - 86400e3, enabled: true, next: T0 + 3600e3, runs, ...extra });
async function setup(items, env0 = {}) {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket, ...env0 };
  await bucket.put("coder/u1/triggers.json", JSON.stringify({ items }));
  const go = (method, qs, body) => schedulesRoute(new Request("https://x/api/coder/schedules" + qs, method === "POST" ? { method, body: JSON.stringify(body) } : { method }), env, "u1", "a@b.c", new URL("https://x/api/coder/schedules" + qs), T0);
  return { bucket, env, go };
}

test("runCounts: the runs kept, how many started and how many failed (rearms left out)", () => {
  assert.deepEqual(runCounts({ runs: [{ result: "started" }, { result: "failed" }, { result: "skipped" }, { result: "rearmed", via: "rearm" }] }), { total: 3, succeeded: 1, failed: 1 });
  assert.deepEqual(runCounts({}), { total: 0, succeeded: 0, failed: 0 });
});

test("the list gives each task's run_counts and the most tasks allowed", async () => {
  const { go } = await setup([trig("trig_aaaaaaaaaaaa", "PR review", [{ at: T0 - 9e6, result: "started", via: "schedule", chat: "c1" }, { at: T0 - 5e6, result: "failed", via: "schedule", chat: "c2", why: "tests did not pass" }])], { CODER_TRIGGER_MAX: "50" });
  const v = await (await go("GET", "")).json();
  assert.equal(v.trigger_max, 50);
  assert.deepEqual(v.triggers[0].run_counts, { total: 2, succeeded: 1, failed: 1 });
  assert.match(v.triggers[0].history_warning, /The last run failed\. tests did not pass/);
  assert.equal((await (await setup([])).go("GET", "")).status, 200);
  assert.equal((await (await (await setup([])).go("GET", "")).json()).trigger_max, 10);
});

test("?failed=true keeps the tasks whose last run failed", async () => {
  const { go } = await setup([
    trig("trig_aaaaaaaaaaaa", "Good", [{ at: T0 - 9e6, result: "failed", via: "schedule" }, { at: T0 - 5e6, result: "started", via: "schedule" }]),
    trig("trig_bbbbbbbbbbbb", "Bad", [{ at: T0 - 5e6, result: "failed", via: "schedule" }]),
    trig("trig_cccccccccccc", "Never", []),
  ]);
  assert.deepEqual((await (await go("GET", "?failed=true")).json()).triggers.map((x) => x.name), ["Bad"]);
  assert.deepEqual((await (await go("GET", "")).json()).triggers.map((x) => x.name), ["Good", "Bad", "Never"]);
});

test("duplicate: a copy named “<name> (copy)”, no runs or event sources, counted against the most allowed", async () => {
  const src = trig("trig_aaaaaaaaaaaa", "PR review", [{ at: T0 - 5e6, result: "failed", via: "schedule" }], { connectors: ["Linear"], tz: "America/New_York" });
  const { go, bucket } = await setup([src], { CODER_TRIGGER_MAX: "2" });
  const r = await go("POST", "", { trigger: "trig_aaaaaaaaaaaa", duplicate: true });
  assert.equal(r.status, 200);
  const v = await r.json();
  const copy = v.triggers.find((x) => x.id === v.created);
  assert.ok(copy && copy.id !== "trig_aaaaaaaaaaaa");
  assert.equal(copy.name, "PR review (copy)");
  assert.deepEqual([copy.prompt, copy.repo, copy.cron_expression, copy.timezone, copy.connectors, copy.enabled], ["do PR review", "ana/shop", "0 9 * * 1-5", "America/New_York", ["Linear"], true]);
  assert.deepEqual(copy.runs, []);
  assert.deepEqual(copy.hooks, []);
  assert.ok(copy.next_run_at);
  assert.equal((await readTriggers(bucket, "u1")).items.length, 2);
  // At the most allowed: refused.
  const full = await go("POST", "", { trigger: "trig_aaaaaaaaaaaa", duplicate: true });
  assert.equal(full.status, 409);
  assert.match((await full.json()).error, /already have 2/);
  // A long name stays within 80 characters.
  const long = await setup([trig("trig_dddddddddddd", "x".repeat(80), [])]);
  const lv = await (await long.go("POST", "", { trigger: "trig_dddddddddddd", duplicate: true })).json();
  const ln = lv.triggers.find((x) => x.id === lv.created).name;
  assert.equal(ln.length, 80); assert.ok(ln.endsWith(" (copy)"));
  assert.equal((await go("POST", "", { trigger: "trig_nonexistent0", duplicate: true })).status, 404);
});

test("the page's code: no Claude or Anthropic names, and the CSS is scoped under #gfApp", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const part = js.slice(js.indexOf("// THE SCHEDULE PAGE, LAYOUT C+2"), js.indexOf("// CODER'S BROWSER, A FLOATING WINDOW"));
  assert.ok(part.length > 1000);
  assert.ok(!/Claude|Anthropic/.test(part));
  const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  const rules = css.split("\n").filter((l) => /\.cd-sc-/.test(l) && /\{/.test(l) && !/^@media/.test(l));
  assert.ok(rules.length > 30);
  for (const l of rules) assert.match(l, /^#gfApp /, l);
  const dark = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
  assert.ok(dark.includes(".cd-sc-card"));
});

// ── IN THE BROWSER (Playwright, stubbed API; no model calls) ──────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.SCHEDULE_SHOT || "";

const H = 3600e3, now = Date.now();
const view = (x) => ({ id: x.id, name: x.name, cron_expression: x.cron || null, run_once_at: null, timezone: "America/New_York", schedule: x.schedule, has_schedule: !!x.cron, prompt: x.prompt, repo: x.repo, enabled: x.enabled, ended_reason: null, effort: "low", connectors: x.connectors === undefined ? [] : x.connectors, next_run_at: x.enabled && x.next ? new Date(x.next).toISOString() : null, last_run: x.runs.length ? { status: x.runs[0].result === "failed" ? "FAILED" : "SUCCEEDED", fired_at: new Date(x.runs[0].at).toISOString() } : null, history_warning: x.warn || null, created_at: new Date(now - 24 * H).toISOString(), run_counts: x.counts, runs: x.runs, hooks: x.hooks || [] });
const sample = () => ({
  max: 50,
  tasks: [
    view({ id: "trig_aaaaaaaaaaaa", name: "Review open PRs", connectors: ["Supabase"], cron: "0 9 * * 1-5", schedule: "every weekday at 09:00", prompt: "Review every open pull request, leave comments on problems, and summarise what needs my attention.", repo: "canias7/isibi-app", enabled: true, next: now + 14 * H, counts: { total: 23, succeeded: 22, failed: 1 }, runs: [0, 1, 2, 3, 4].map((i) => ({ at: now - (i * 24 + 1) * H, result: "started", via: "schedule", chat: "c" + i })) }),
    view({ id: "trig_bbbbbbbbbbbb", name: "Label-gated backport", schedule: "no schedule (runs on its events, its web address and Run now)", prompt: "Backport the labeled pull request.", repo: "canias7/isibi-app", enabled: true, counts: { total: 2, succeeded: 2, failed: 0 }, runs: [{ at: now - 30 * H, result: "started", via: "github", chat: "c5" }, { at: now - 50 * H, result: "started", via: "github", chat: "c6" }], hooks: [{ id: "hook_aaaaaaaaaaaaaaaa", source: "github", repo: "canias7/isibi-app", events: ["pull_request.labeled"], calls: 2 }] }),
    view({ id: "trig_cccccccccccc", name: "Weekly cleanup", cron: "0 8 * * 1", schedule: "every Monday at 08:00", prompt: "Delete merged branches and stale build files.", repo: "", enabled: true, next: now + 96 * H, counts: { total: 5, succeeded: 4, failed: 1 }, warn: "The last run failed. Tests did not pass.", runs: [{ at: now - 2 * H, result: "failed", via: "schedule", chat: "c7" }, ...[1, 2, 3, 4].map((i) => ({ at: now - i * 168 * H, result: "started", via: "schedule", chat: "c" + (7 + i) }))] }),
    view({ id: "trig_dddddddddddd", name: "Monthly report", cron: "0 10 1 * *", schedule: "on day 1 of the month at 10:00", prompt: "Write the monthly report.", repo: "canias7/isibi-app", enabled: false, counts: { total: 0, succeeded: 0, failed: 0 }, runs: [], warn: "GitHub was disconnected for 72 hours, so this task turned off. Reconnect GitHub, then turn it back on." }),
    view({ id: "trig_eeeeeeeeeeee", name: "Nightly check", cron: "0 23 * * *", schedule: "every day at 23:00", prompt: "Run the test suite and tell me what broke.", repo: "canias7/isibi-app", connectors: "all", enabled: true, next: now + 9 * H, counts: { total: 0, succeeded: 0, failed: 0 }, runs: [] }),
  ],
  items: [{ kind: "cron", id: "abcd1234", chat: "c1", chatTitle: "Fix the cart total", prompt: "Run the tests and tell me if anything broke", when: "every day at 09:00", next: now + 3 * H, enabled: true }],
});

async function openApp(browser, data) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", at: now }];
  const API = {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }], queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/connectors": { connectors: [] },
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const list = () => JSON.stringify({ ok: true, trigger_max: data.max, triggers: data.tasks, crons: [], wake: null });
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      if (u.pathname === "/api/coder/schedules/all") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, items: data.items }) });
      if (u.pathname === "/api/coder/schedules" && m === "GET" && u.searchParams.get("runs")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, data: [{ started_at: new Date(now - H).toISOString(), status: "SUCCEEDED", trigger: "schedule", session_id: "c0" }, { started_at: new Date(now - 49 * H).toISOString(), status: "FAILED", trigger: "run", why: "tests did not pass" }], has_more: false }) });
      if (u.pathname === "/api/coder/schedules" && m === "POST") {
        const body = JSON.parse(route.request().postData() || "{}");
        posts.push({ path: u.pathname + u.search, body });
        const t = data.tasks.find((x) => x.id === body.trigger);
        let extra = {};
        if (body.duplicate && t) { const c = { ...t, id: "trig_copycopycopy", name: t.name + " (copy)", runs: [], hooks: [], run_counts: { total: 0, succeeded: 0, failed: 0 }, last_run: null, history_warning: null }; data.tasks.push(c); extra = { created: c.id }; }
        else if (body.remove && !body.hook && t) data.tasks = data.tasks.filter((x) => x !== t);
        else if (typeof body.enabled === "boolean" && t) t.enabled = body.enabled;
        else if (body.update && t) Object.assign(t, { prompt: body.update.prompt, cron_expression: body.update.cron_expression || t.cron_expression, hooks: [] });
        else if (body.create) { const c = view({ id: "trig_newnewnewnew", name: body.create.name, cron: body.create.cron_expression, schedule: "every weekday at 09:00", prompt: body.create.prompt, repo: body.create.repo || "", enabled: true, next: now + H, counts: { total: 0, succeeded: 0, failed: 0 }, runs: [] }); data.tasks.push(c); extra = { created: c.id }; }
        return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ...JSON.parse(list()), ...extra }) });
      }
      if (u.pathname === "/api/coder/schedules") return route.fulfill({ contentType: "application/json", body: list() });
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/schedule", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".cd-sc-card", { timeout: 15000 });
  return { page, errors, posts };
}

test("browser: the Schedule page draws the approved design from the backend's data, and its buttons send the backend's own POSTs", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const data = sample();
    const { page, errors, posts } = await openApp(browser, data);
    const txt = (s) => page.innerText(s).then((x) => x.replace(/\s+/g, " ").trim());
    const SHOTS = path.dirname(SHOT || "/x/y");
    // Header.
    assert.equal(await txt(".cd-sc-head .cd-sure-title"), "Schedule");
    assert.match(await txt(".cd-sc-sub"), /Tasks that start a new Coder chat/);
    assert.equal(await txt("#cdScNew"), "+ New task");
    // Left list.
    const cards = await page.$$eval(".cd-sc-card", (l) => l.map((x) => x.textContent.replace(/\s+/g, " ")));
    assert.equal(cards.length, 5);
    assert.match(cards[0], /Review open PRs.*every weekday at 09:00.*in 14 h/);
    assert.match(cards[1], /Label-gated backport.*On GitHub: pull_request\.labeled in canias7\/isibi-app.*on event/);
    assert.match(cards[3], /Monthly report.*off/);
    assert.deepEqual(await page.$$eval(".cd-sc-card", (l) => l.map((x) => x.classList.contains("is-off"))), [false, false, false, true, false]);
    assert.equal(await page.$$eval(".cd-sc-card", (l) => l[2].querySelectorAll(".cd-sc-dots i.is-bad").length), 1);
    assert.equal(await page.$$eval(".cd-sc-card", (l) => l[0].querySelectorAll(".cd-sc-dots i").length), 5);
    assert.equal(await txt(".cd-sc-count"), "5 of 50 tasks");
    // The right panel: heading row, next run, History beside Instructions, Repeats, Runs with, Details.
    assert.equal(await txt(".cd-sc-right .cd-sc-h2"), "Review open PRs");
    assert.deepEqual(await page.$$eval(".cd-sc-dh > *", (l) => l.map((x) => x.textContent.trim().split(/\s+/)[0] || x.getAttribute("aria-label"))), ["Review", "Edit", "⋯DuplicateDelete", "▷", "Active", "Active"]);
    assert.equal(await page.getAttribute(".cd-sc-tog", "aria-checked"), "true");
    assert.match(await txt(".cd-sc-dsub"), /^Next run (today|tomorrow) at /);
    assert.equal(await page.$(".cd-sc-warn"), null);
    assert.equal(await page.$$eval(".cd-sc-hist .cd-sc-run", (l) => l.length), 3);
    assert.equal(await txt(".cd-sc-all"), "Show all 23 runs");
    const side = await page.$$eval(".cd-sc-side .cd-sc-sec", (l) => l.map((x) => x.innerText.replace(/\s+/g, " ").trim()));
    assert.match(side[0], /^Instructions Review every open pull request/);
    assert.equal(side[1], "Repeats Runs every weekday at 09:00 (America/New_York)");
    assert.equal(side[2], "Runs with canias7/isibi-app Supabase Default · Grok 4.7 · low effort");
    assert.match(side[3], /^Details Created by ana · /);
    for (const gone of [".cd-sc-stats", "#cdSceName", "#cdScRepo", "#cdScPrompt", "[data-sc-save]"]) assert.equal(await page.$(gone), null, gone);
    if (SHOT) await page.screenshot({ path: SHOT });
    // Show all runs: the history route, with how each started and why it failed.
    await page.click("[data-sc-all]");
    await page.waitForFunction(() => document.querySelectorAll(".cd-sc-run").length === 2 && /Run now.*tests did not pass/.test(document.querySelector(".cd-sc-hist").textContent));
    // A failed task with no repository: the warning, with Open chat; "No repository".
    await page.click(".cd-sc-card:nth-of-type(3)");
    assert.match(await txt(".cd-sc-warn"), /The last run failed\. Tests did not pass\. Open chat/);
    assert.match(await txt(".cd-sc-side"), /Runs with No repository/);
    // The GitHub-event task: its trigger in Repeats; the GitHub-disconnected one: the backend's words; off says Off.
    await page.click(".cd-sc-card:nth-of-type(2)");
    assert.match(await txt(".cd-sc-side"), /Repeats Runs on GitHub: pull_request\.labeled in canias7\/isibi-app/);
    assert.equal(await txt(".cd-sc-dsub"), "Runs on event");
    await page.click(".cd-sc-card:nth-of-type(4)");
    assert.match(await txt(".cd-sc-warn"), /GitHub was disconnected for 72 hours/);
    assert.equal(await txt(".cd-sc-dsub"), "Off");
    // A task with no runs yet: the empty History.
    await page.click(".cd-sc-card:nth-of-type(5)");
    assert.equal(await txt(".cd-sc-norun"), "No runs yet Run it once to check the instructions and connectors work before the first scheduled run.");
    assert.match(await txt(".cd-sc-side"), /All your connectors/);
    if (SHOT) await page.screenshot({ path: path.join(SHOTS, "schedule-page-empty.png") });
    // Filters and search.
    await page.click("[data-sc-filter='failed']");
    assert.deepEqual(await page.$$eval(".cd-sc-card b", (l) => l.map((x) => x.textContent)), ["Weekly cleanup"]);
    await page.click("[data-sc-filter='off']");
    assert.deepEqual(await page.$$eval(".cd-sc-card b", (l) => l.map((x) => x.textContent)), ["Monthly report"]);
    await page.click("[data-sc-filter='on']");
    assert.equal(await page.$$eval(".cd-sc-card", (l) => l.length), 4);
    await page.click("[data-sc-filter='']");
    await page.fill("#cdScSearch", "backport");
    assert.deepEqual(await page.$$eval(".cd-sc-card b", (l) => l.map((x) => x.textContent)), ["Label-gated backport"]);
    await page.fill("#cdScSearch", "");
    // Active switch.
    await page.click(".cd-sc-card:nth-of-type(1)");
    await page.click("[data-sc-tog]");
    await page.waitForFunction(() => document.querySelector(".cd-sc-tog").getAttribute("aria-checked") === "false");
    assert.deepEqual(posts.at(-1).body, { trigger: "trig_aaaaaaaaaaaa", enabled: false });
    // Edit: the same form, filled in, titled "Edit scheduled task", with Save.
    await page.click("[data-sc-edit]");
    await page.waitForSelector(".cd-sc-form");
    assert.equal(await txt(".cd-sc-form .cd-sc-name"), "Edit scheduled task");
    assert.equal(await txt("[data-sc-fgo]"), "Save");
    assert.equal(await page.inputValue("#cdScfName"), "Review open PRs");
    assert.match(await page.inputValue("#cdScfPrompt"), /Review every open pull request/);
    assert.equal(await page.inputValue("#cdScfEffort"), "low");
    assert.equal(await page.inputValue(".cd-sc-form [data-sc-tpre]"), "weekdays");
    assert.equal(await page.inputValue(".cd-sc-form [data-sc-ttime]"), "09:00");
    assert.equal(await page.inputValue("#cdScfRepo"), "canias7/isibi-app");
    await page.click(".cd-sc-form [data-sc-adv]");
    assert.equal(await page.inputValue("#cdScfConn"), "Supabase");
    await page.fill("#cdScfPrompt", "Review the PRs.");
    await page.selectOption(".cd-sc-form [data-sc-tpre]", "daily");
    await page.fill(".cd-sc-form [data-sc-ttime]", "08:30");
    await page.click("[data-sc-fgo]");
    await page.waitForFunction(() => !document.querySelector(".cd-sc-form") && /Review the PRs\./.test(document.querySelector(".cd-sc-side").textContent));
    assert.deepEqual(posts.at(-1).body, { trigger: "trig_aaaaaaaaaaaa", update: { name: "Review open PRs", prompt: "Review the PRs.", repo: "canias7/isibi-app", model: null, effort: "low", connectors: ["Supabase"], environment_id: null, cron_expression: "30 8 * * *" } });
    // Edit the GitHub task: drop its kept GitHub trigger, add a webhook, Save: the hook is removed and a web address added.
    await page.click(".cd-sc-card:nth-of-type(2)");
    await page.click("[data-sc-edit]");
    assert.match(await txt(".cd-sc-form .cd-sc-trig.is-kept"), /GitHub: pull_request\.labeled in canias7\/isibi-app/);
    await page.click(".cd-sc-form .cd-sc-trig.is-kept [data-sc-tdel]");
    await page.click(".cd-sc-form [data-sc-tadd]");
    assert.equal(await page.inputValue(".cd-sc-form [data-sc-ttype]"), "schedule");
    await page.selectOption(".cd-sc-form [data-sc-ttype]", "webhook");
    const before = posts.length;
    await page.click("[data-sc-fgo]");
    for (let i = 0; i < 60 && posts.length < before + 3; i++) await page.waitForTimeout(50);
    assert.equal(posts[before].body.update.cron_expression, undefined);
    assert.deepEqual(posts[before + 1].body, { trigger: "trig_bbbbbbbbbbbb", hook: "hook_aaaaaaaaaaaaaaaa", remove: true });
    assert.deepEqual(posts[before + 2].body, { trigger: "trig_bbbbbbbbbbbb", addHook: true });
    // ⋯: Duplicate and Delete.
    await page.click(".cd-sc-card:nth-of-type(1)");
    await page.click("[data-sc-more]");
    assert.equal(await page.isVisible(".cd-sc-right .cd-sc-menu"), true);
    await page.click(".cd-sc-right .cd-sc-menu [data-sc-dup]");
    await page.waitForFunction(() => document.querySelector(".cd-sc-right .cd-sc-h2").textContent === "Review open PRs (copy)");
    assert.deepEqual(posts.at(-1).body, { trigger: "trig_aaaaaaaaaaaa", duplicate: true });
    assert.equal(await txt(".cd-sc-count"), "6 of 50 tasks");
    await page.click("[data-sc-more]");
    await page.click(".cd-sc-right .cd-sc-menu [data-sc-remove]");
    await page.click("body > .cd-sure .cd-sure-yes");
    await page.waitForFunction(() => document.querySelectorAll(".cd-sc-card").length === 5);
    assert.deepEqual(posts.at(-1).body, { trigger: "trig_copycopycopy", remove: true });
    // Chat schedules are still listed under the tasks.
    assert.match(await txt(".cd-sc-left .cd-list-row"), /Run the tests.*Fix the cart total/);
    // + New task: the owner's reference form.
    await page.click("#cdScNew"); await page.click("#cdScNewMenu [data-sc-manual]");
    await page.waitForSelector(".cd-sc-form");
    assert.equal(await txt(".cd-sc-form .cd-sc-name"), "New scheduled task");
    assert.equal(await txt("[data-sc-fgo]"), "Create");
    assert.equal(await page.getAttribute("#cdScfName", "placeholder"), "Daily briefing");
    assert.equal(await page.getAttribute("#cdScfPrompt", "placeholder"), "Give instructions for how you want this task to go");
    assert.match(await txt(".cd-sc-ifoot"), /Default · low effort/);
    assert.match(await txt(".cd-sc-form"), /Trigger.*Repository.*None.*Cloud environment ?Permissions and network are set here.*Default.*Advanced settings/);
    assert.equal(await page.$("#cdScfConn"), null);
    await page.fill("#cdScfName", "Daily briefing");
    await page.fill("#cdScfPrompt", "Summarise yesterday.");
    await page.fill(".cd-sc-form [data-sc-ttime]", "14:59");
    if (process.env.SCHEDULE_FORM_SHOT) await page.screenshot({ path: process.env.SCHEDULE_FORM_SHOT });
    await page.selectOption(".cd-sc-form [data-sc-tpre]", "weekdays");
    await page.selectOption("#cdScfRepo", "canias7/isibi-app");
    await page.selectOption("#cdScfEffort", "medium");
    await page.click(".cd-sc-form [data-sc-adv]");
    await page.fill("#cdScfConn", "Linear");
    await page.click("[data-sc-fgo]");
    await page.waitForFunction(() => !document.querySelector(".cd-sc-form") && document.querySelector(".cd-sc-right .cd-sc-h2").textContent === "Daily briefing");
    const c = posts.at(-1).body.create;
    assert.deepEqual([c.name, c.repo, c.cron_expression, c.prompt, c.effort, c.connectors], ["Daily briefing", "canias7/isibi-app", "59 14 * * 1-5", "Summarise yesterday.", "medium", ["Linear"]]);
    // A GitHub event and a webhook (+ adds a trigger): made with no schedule, then each trigger added.
    await page.click("#cdScNew"); await page.click("#cdScNewMenu [data-sc-manual]");
    await page.selectOption(".cd-sc-form [data-sc-ttype]", "github");
    await page.click(".cd-sc-form [data-sc-tadd]");
    await page.selectOption(".cd-sc-form [data-sc-ti='1'] [data-sc-ttype]", "webhook");
    await page.fill("#cdScfName", "On PR");
    await page.selectOption("#cdScfRepo", "canias7/isibi-app");
    await page.selectOption(".cd-sc-form [data-sc-tev]", "push");
    await page.fill("#cdScfPrompt", "Look.");
    await page.click("[data-sc-fgo]");
    await page.waitForFunction(() => !document.querySelector(".cd-sc-form"));
    for (let i = 0; i < 60 && !posts.at(-1).body.addHook; i++) await page.waitForTimeout(50);
    assert.equal(posts.at(-3).body.create.cron_expression, null);
    assert.deepEqual(posts.at(-2).body.addGithub, { repo: "canias7/isibi-app", events: ["push"] });
    assert.equal(posts.at(-1).body.addHook, true);
    // A GitHub event with no repository is refused in the form.
    await page.click("#cdScNew"); await page.click("#cdScNewMenu [data-sc-manual]");
    await page.selectOption(".cd-sc-form [data-sc-ttype]", "github");
    await page.click("[data-sc-fgo]");
    assert.match(await txt(".cd-sc-form .cd-list-err"), /needs a repository/);
    await page.click(".cd-sc-form .cd-sc-end [data-sc-fx]");
    // Run now asks first.
    await page.click("[data-sc-run]");
    await page.click("body > .cd-sure .cd-sure-yes");
    for (let i = 0; i < 60 && !posts.some((p) => p.body.run === true); i++) await page.waitForTimeout(50);
    assert.ok(posts.some((p) => p.body.run === true));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
