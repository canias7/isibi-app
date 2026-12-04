// SCHEDULE: GITHUB-EVENT TASKS REMOVED (owner, 2026-12-04: "remove the github event stuff"). Coder is local only and GitHub is
// optional, so a scheduled task runs on a time (or its web address). The page offers no GitHub-event trigger, its subtitle
// says "on a time", and an old GitHub-event task still lists, plainly, as "GitHub event (no longer runs)" so it can be
// deleted. The Worker refuses a new GitHub event source (addGithub, or one inside a create or update).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isAppPath } from "../src/coder-page.mjs";
import { schedulesRoute, GH_EVENT_GONE } from "../src/coder-schedules.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const T0 = Date.UTC(2026, 11, 4, 10, 0, 0);

test("NG1 the page: subtitle says time only; no GitHub-event picker, event list, event sending or repository rule", () => {
  assert.match(page, /Tasks that start a new Coder chat on a time\./);
  assert.doesNotMatch(page, /on a time or a GitHub event/);
  assert.doesNotMatch(page, /SC_EVENTS/);
  assert.doesNotMatch(page, /data-sc-tev/);
  assert.doesNotMatch(page, /addGithub/);
  assert.doesNotMatch(page, /\['github', 'GitHub event'\]/);
  assert.doesNotMatch(page, /A GitHub event needs a repository/);
  assert.doesNotMatch(page, /'On GitHub: '/);
  assert.match(page, /GitHub event \(no longer runs\)/);
});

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

test("NG2 the Worker refuses a new GitHub event source, from addGithub or inside create/update; time tasks still made", async () => {
  const bucket = fakeBucket(), env = { CODER_BUCKET: bucket };
  await bucket.put("coder/u1/triggers.json", JSON.stringify({ items: [] }));
  const go = async (body) => { const r = await schedulesRoute(new Request("https://x/api/coder/schedules", { method: "POST", body: JSON.stringify(body) }), env, "u1", "a@b.c", new URL("https://x/api/coder/schedules"), T0); return { status: r.status, data: await r.json() }; };
  const ok = await go({ create: { name: "Nightly", prompt: "p", cron_expression: "7 2 * * *" } });
  assert.equal(ok.status, 200);
  const id = ok.data.created;
  for (const body of [{ trigger: id, addGithub: { repo: "o/r", events: ["push"] } }, { create: { name: "x", prompt: "p", source: "github", events: ["push"] } }, { trigger: id, update: { events: ["push"] } }]) {
    const r = await go(body);
    assert.equal(r.status, 400); assert.equal(r.data.error, GH_EVENT_GONE);
  }
  assert.equal((await go({ trigger: id, addHook: true })).status, 200);
  assert.equal((await go({ trigger: id, update: { name: "Nightly 2" } })).status, 200);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const H = 3600e3, now = Date.now();
const view = (x) => ({ id: x.id, name: x.name, cron_expression: x.cron || null, run_once_at: null, timezone: "America/New_York", schedule: x.schedule, has_schedule: !!x.cron, prompt: x.prompt, repo: x.repo || "", enabled: true, ended_reason: null, effort: "low", connectors: [], next_run_at: x.cron ? new Date(now + 5 * H).toISOString() : null, last_run: null, history_warning: null, created_at: new Date(now - 24 * H).toISOString(), run_counts: { total: 0, succeeded: 0, failed: 0 }, runs: [], hooks: x.hooks || [] });

test("NG3 browser: the Schedule page and the New task form show no GitHub-event option; an old event task lists plainly and can be deleted", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    let tasks = [
      view({ id: "trig_aaaaaaaaaaaa", name: "Nightly check", cron: "0 23 * * *", schedule: "every day at 23:00", prompt: "Run the tests." }),
      view({ id: "trig_bbbbbbbbbbbb", name: "Old PR hook", schedule: "no schedule", prompt: "Review the PR.", repo: "ana/shop", hooks: [{ id: "hook_aaaaaaaaaaaaaaaa", source: "github", repo: "ana/shop", events: ["pull_request.opened"], calls: 1 }] }),
    ];
    const items = [{ kind: "wake", id: "w1", chat: "c1", chatTitle: "Loop chat", prompt: "Check the build", when: "loop wake-up", next: now + H, enabled: true }];
    const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
    const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const pg = await ctx.newPage();
    const errors = [], posts = [];
    pg.on("pageerror", (e) => errors.push(String(e)));
    const list = () => JSON.stringify({ ok: true, trigger_max: 50, triggers: tasks, crons: [], wake: null });
    await pg.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/coder/schedules/all") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, items }) });
        if (u.pathname === "/api/coder/schedules" && m === "POST") {
          const body = JSON.parse(route.request().postData() || "{}"); posts.push(body);
          if (body.remove && !body.hook) tasks = tasks.filter((x) => x.id !== body.trigger);
          return route.fulfill({ contentType: "application/json", body: list() });
        }
        if (u.pathname === "/api/coder/schedules") return route.fulfill({ contentType: "application/json", body: list() });
        if (u.pathname === "/api/coder/github") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ connected: false }) });
        if (u.pathname === "/api/coder/projects") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ projects: [] }) });
        return route.fulfill({ contentType: "application/json", body: "{}" });
      }
      const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto("https://gofarther.test/schedule", { waitUntil: "domcontentloaded" });
    await pg.waitForSelector(".cd-sc-card", { timeout: 15000 });
    const txt = (s) => pg.innerText(s).then((x) => x.replace(/\s+/g, " ").trim());
    assert.equal(await txt(".cd-sc-sub"), "Tasks that start a new Coder chat on a time.");
    const cards = await pg.$$eval(".cd-sc-card", (l) => l.map((x) => x.textContent.replace(/\s+/g, " ")));
    assert.match(cards[0], /Nightly check.*every day at 23:00/);
    assert.match(cards[1], /Old PR hook.*GitHub event \(no longer runs\)/);
    assert.doesNotMatch(cards.join(" "), /pull_request|On GitHub/);
    assert.match(await txt(".cd-sc-lab"), /In your chats/);
    assert.match(await txt(".cd-list"), /Check the build/);
    // The old event task: shown plainly, and Delete works.
    await pg.click("[data-sc-pick='trig_bbbbbbbbbbbb']");
    assert.match(await txt(".cd-sc-right"), /GitHub event \(no longer runs\)/);
    if (process.env.NG_SHOT1) await pg.screenshot({ path: process.env.NG_SHOT1 });
    // The New task form: Schedule and Webhook only, also after +.
    await pg.click("#cdScNew"); await pg.click("#cdScNewMenu [data-sc-manual]");
    await pg.waitForSelector(".cd-sc-form");
    assert.deepEqual(await pg.$$eval(".cd-sc-form [data-sc-ttype] option", (l) => l.map((o) => o.textContent)), ["Schedule", "Webhook"]);
    await pg.click(".cd-sc-form [data-sc-tadd]");
    const opts = await pg.$$eval(".cd-sc-form [data-sc-ttype] option", (l) => l.map((o) => o.value));
    assert.ok(!opts.includes("github"));
    assert.doesNotMatch(await txt(".cd-sc-form"), /GitHub event|pull request/i);
    assert.equal(await pg.$$eval(".cd-sc-form [data-sc-tev]", (l) => l.length), 0);
    await pg.click(".cd-sc-form [data-sc-ti='1'] [data-sc-tdel]");
    if (process.env.NG_SHOT2) await pg.screenshot({ path: process.env.NG_SHOT2 });
    await pg.click(".cd-sc-form .cd-sc-end [data-sc-fx]");
    await pg.click("[data-sc-pick='trig_bbbbbbbbbbbb']");
    await pg.click("[data-sc-more]"); await pg.click("[data-sc-remove]");
    await pg.click("body > .cd-sure .cd-sure-yes");
    await pg.waitForFunction(() => document.querySelectorAll(".cd-sc-card").length === 1);
    assert.ok(posts.some((p) => p.trigger === "trig_bbbbbbbbbbbb" && p.remove === true));
    assert.ok(!posts.some((p) => p.addGithub));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
