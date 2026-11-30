// SCHEDULE GAPS FROM THE AUDIT (2026-12-01), each from Claude Code's docs:
// - routines.md, API trigger: "Rotate the token: click Regenerate. The previous token stops working" and "Turn off API
//   access: click Delete token, the trash icon next to Regenerate. This removes the API trigger" (Schedule page, Edit form).
// - routines.md, step 1: "Create with Claude lets you describe the task in a chat and have Claude create it" (ours: Create
//   with Coder, beside Set up manually, on + New task).
// - commands.md, /loop: "Alias: `/proactive`".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import { cronState, cronResult, cronTool } from "../container/coder-schedule.mjs";
import { applyCronTurn, triggerHookCall, schedulesRoute } from "../src/coder-schedules.mjs";
import { slashTurn } from "../src/coder-routes.mjs";

const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const MIN = 60_000;
const rtOut = (s) => { const o = JSON.parse(s); return { ...o, body: JSON.parse(o.json) }; };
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
const deps = { coder: async (req) => { const proj = req.url.endsWith("/projects"); return new Response(JSON.stringify(proj ? { project: { id: "newchat1" } } : { ok: true })); } };

async function setup() {
  const bucket = fakeBucket();
  const env = { CODER_BUCKET: bucket };
  const st = cronState({ repo: "o/r" });
  const id = rtOut(cronTool(st, "remote_trigger", { action: "create", body: { name: "Alerts", cron_expression: "0 3 * * *", prompt: "triage" } }, T0)).body.id;
  const url = rtOut(cronTool(st, "remote_trigger", { action: "create_webhook_trigger", trigger_id: id, body: { source: "api" } }, T0)).body.url;
  await applyCronTurn(env, bucket, "u1", "e", "c4", cronResult(st), "o/r", T0);
  const hook = url.split("/").pop();
  const u = new URL("https://gofarther.dev/api/coder/schedules");
  const page = async (b) => (await schedulesRoute(new Request(u, b ? { method: "POST", body: JSON.stringify(b) } : {}), env, "u1", "e", u, T0)).json();
  const call = (token, now) => triggerHookCall(new Request(url, { method: "POST", headers: { authorization: "Bearer " + token }, body: "{}" }), env, deps, hook, now);
  return { id, hook, page, call };
}

test("Regenerate: the previous token stops working and the new one works", async () => {
  const { id, hook, page, call } = await setup();
  const first = (await page({ trigger: id, hook, token: true })).token;
  const second = (await page({ trigger: id, hook, token: true })).token;
  assert.notEqual(first, second);
  assert.equal((await call(first, T0)).status, 401);
  assert.equal((await call(second, T0 + MIN)).status, 200);
});

test("Delete token: the API trigger is removed and its token stops working", async () => {
  const { id, hook, page, call } = await setup();
  const tok = (await page({ trigger: id, hook, token: true })).token;
  const after = await page({ trigger: id, hook, remove: true });
  assert.equal(after.triggers[0].hooks.length, 0);
  assert.equal((await call(tok, T0)).status, 404);
});

test("/proactive is /loop: the same turn, fixed and self-paced", () => {
  const a = slashTurn("/proactive 5m check the deploy"), b = slashTurn("/loop 5m check the deploy");
  assert.deepEqual(a.loop, b.loop);
  assert.equal(a.text, b.text);
  assert.equal(a.label, "/proactive 5m check the deploy");
  assert.equal(slashTurn("/proactive").loop.mode, "dynamic");
  assert.equal(slashTurn("/proactively"), null);
});

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
test("the page: /proactive listed under /loop and known; Regenerate and Delete token in the Edit form; the New task menu", () => {
  assert.match(page, /\['\/loop', '[^']+', \['proactive'\]\]/);
  assert.match(page, /'\/loop', '\/proactive'/);
  assert.match(page, />Regenerate<\/button><button[^>]*data-sc-tokdel aria-label="Delete token"/);
  assert.match(page, />Generate token<\/button>/);
  assert.match(page, /'Token generated'/);
  assert.match(page, /data-sc-ask>Create with Coder<\/button><button[^>]*data-sc-manual>Set up manually<\/button>/);
  assert.doesNotMatch(page, />Create with Claude</);
  assert.match(page, /st\.askNext && !kept/);
});

// In the browser (screenshots when SCHEDULE_1201D_SHOTS=1): the New task menu; Create with Coder opens a new chat; the Edit
// form's webhook: Generate token, Token generated, Regenerate and Delete token.
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
test("browser: New task menu, Create with Coder, and the webhook's token controls", { skip: !chromium && "playwright not installed" }, async () => {
  const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;
  const shot = (n, page) => (process.env.SCHEDULE_1201D_SHOTS === "1" ? page.screenshot({ path: SHOTS + "schedule-1201d-" + n + ".png" }) : null);
  const H = 3600e3, now = Date.now();
  const hook = { id: "hk_aaaaaaaaaaaa", url: "https://gofarther.test/api/coder/trigger-hook/hk_aaaaaaaaaaaa", hasToken: false, calls: 0 };
  const tasks = [{ id: "trig_aaaaaaaaaaaa", name: "Alert triage", cron_expression: null, run_once_at: null, timezone: "UTC", schedule: "no schedule", has_schedule: false, prompt: "Investigate the alert.", repo: "ana/shop", enabled: true, ended_reason: null, effort: "low", environment_id: "default", connectors: null, next_run_at: null, last_run: null, history_warning: null, created_at: new Date(now - 24 * H).toISOString(), run_counts: { total: 0 }, runs: [], hooks: [hook] }];
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const API = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] }, "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }] } };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = [], posts = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const list = (extra = {}) => ({ ok: true, trigger_max: 50, environments: [{ id: "default", name: "Default", isDefault: true }], triggers: tasks, crons: [], wake: null, ...extra });
    let n = 0;
    await page.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/coder/schedules/all") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, items: [] }) });
        if (u.pathname === "/api/coder/schedules" && m === "POST") {
          const b = JSON.parse(route.request().postData() || "{}"); posts.push(b);
          let extra = {};
          if (b.hook && b.token) { hook.hasToken = true; extra = { token: "gfh_" + String(++n).repeat(64) }; }
          if (b.hook && b.remove) tasks[0].hooks = [];
          return route.fulfill({ contentType: "application/json", body: JSON.stringify(list(extra)) });
        }
        if (u.pathname === "/api/coder/schedules") return route.fulfill({ contentType: "application/json", body: JSON.stringify(list()) });
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(API[m + " " + u.pathname] || {}) });
      }
      const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/schedule", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cd-sc-card", { timeout: 15000 });
    // + New task: a menu, Create with Coder and Set up manually.
    await page.click("#cdScNew");
    assert.deepEqual(await page.$$eval("#cdScNewMenu [role=menuitem]", (l) => l.map((x) => x.textContent)), ["Create with Coder", "Set up manually"]);
    await shot("new-menu", page);
    await page.click("#cdScNewMenu [data-sc-manual]"); await page.waitForSelector("#cdScfName");
    assert.equal(await page.isHidden("#cdScNewMenu"), true);
    await page.click(".cd-sc-form [data-sc-fx]");
    // Edit: the webhook row has Generate token; then Regenerate and the trash icon (Delete token).
    await page.click("[data-sc-edit]"); await page.waitForSelector(".cd-sc-form");
    await page.click("[data-sc-tok]");
    await page.waitForSelector(".cd-sure-in");
    assert.equal(await page.textContent(".cd-sure-box.is-text .cd-sure-title"), "Token generated");
    assert.equal(await page.inputValue(".cd-sure-in"), "gfh_" + "1".repeat(64));
    await shot("token-generated", page);
    await page.click(".cd-sure-yes");
    await page.waitForSelector("[data-sc-tokdel]");
    assert.equal(await page.textContent("[data-sc-tok]"), "Regenerate");
    await shot("token-controls", page);
    await page.click("[data-sc-tok]"); await page.click(".cd-sure-yes"); // "Regenerate the token?" yes
    await page.waitForSelector(".cd-sure-in");
    assert.equal(await page.inputValue(".cd-sure-in"), "gfh_" + "2".repeat(64));
    await page.click(".cd-sure-yes");
    await page.click("[data-sc-tokdel]"); await page.click(".cd-sure-yes");
    await page.waitForFunction(() => !document.querySelector(".cd-sc-form [data-sc-tok]"));
    assert.deepEqual(posts.filter((p) => p.hook).map((p) => (p.token ? "token" : "remove")), ["token", "token", "remove"]);
    await page.click(".cd-sc-form [data-sc-fx]");
    // Create with Coder: the page closes for a new chat.
    await page.click("#cdScNew"); await page.click("#cdScNewMenu [data-sc-ask]");
    await page.waitForFunction(() => !document.querySelector("#cdScNewMenu"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
