// GITHUB AND SCHEDULED TASKS ON THE PAGE, FOR CLOUD CHATS (2026-12-24): the Schedule page's cloud tasks in the desktop app, on the
// website and on the phone, where a new task runs, a task on this computer that used to start on a GitHub event, the pull request's
// line in a cloud chat, and a chat on this computer that began on a repository. The real page in a real browser; Coder's server and
// the desktop app are stand-ins; no AI, no network.
//
//   GHC_SHOTS=<folder> node --test test/gh-cloud-page-1224.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/home/user/isibi-app/coder/desktop/package.json")("playwright").chromium; } catch { chromium = null; } }
const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = process.env.GHC_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {} };";
const CID = "0123456789abcdef0123456789abcdef";
const WT = "/Users/ana/.coder/worktrees/ana__shop/2026-12-20-ab12cd34";
const LOCAL_TASKS = [
  { name: "tidy", description: "Tidy the shop", prompt: "Tidy the shop", folder: "/Users/ana/projects/shop", mode: "default", model: "", effort: "", enabled: true, schedule: { kind: "daily", time: "09:00" }, history: [], nextRunAt: Date.now() + 3600000, file: "/x/SKILL.md", allowed: [] },
  { name: "new-pull-requests", description: "Look at new pull requests", prompt: "Look at the new pull request and say what it changes", folder: "/Users/ana/projects/shop", mode: "default", model: "", effort: "", enabled: true, schedule: { kind: "github", repo: "ana/shop", events: ["pull_request.opened"] }, history: [], nextRunAt: null, file: "/y/SKILL.md", allowed: [] },
];
const bridge = `(() => { const F = [{ path: '/Users/ana/projects/shop', label: '~/projects/shop', name: 'shop', trusted: true }, { path: '/Users/ana/projects/menu', label: '~/projects/menu', name: 'menu', trusted: true }, { path: ${JSON.stringify(WT)}, label: 'ana/shop', name: 'shop', trusted: true, repo: 'ana/shop', worktree: true }];
  window.__calls = []; const T = ${JSON.stringify(LOCAL_TASKS)};
  window.gofartherDesktop = {
    remote: { settings: async () => ({ never: false }), list: async () => [], sync: async (o) => { window.__calls.push(['sync', o]); return { ok: true, poll: 1000, commands: [] }; }, save: async () => ({}), connect: async () => ({}), disconnect: async () => ({}) },
    scheduled: { list: async () => JSON.parse(JSON.stringify(T)), ready: async () => true, onRun: () => {}, onChanged: () => {}, run: async (n) => { window.__calls.push(['run', n]); return { ok: true }; }, runNow: async (n) => { window.__calls.push(['run', n]); return { ok: true }; }, create: async (o) => { window.__calls.push(['create', o]); return { ok: true }; }, edit: async (o) => { window.__calls.push(['edit', o]); return { ok: true }; }, isGit: async () => true, started: async () => {}, failed: async () => {}, ended: async () => {}, needs: async () => {} },
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => F.map((x) => ({ ...x })),
      choose: async () => null, trust: async () => true, forget: async () => true, scratch: async () => ({ path: '/Users/ana/.coder/chats/x1', trusted: true }),
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; }, stop: async () => ({ ok: true }), onWake: () => {},
      call: async (o) => { window.__calls.push([o.method, o.path, o.body]); const p = o.path.split('?')[0]; return { status: 200, body: p === '/state' ? { running: false, events: [], next: 0 } : p === '/git/changes' ? { ok: true, repo: true, branch: 'coder/local-repo1', files: [{ path: 'cart.js', add: 3, del: 1 }], add: 3, del: 1 } : { ok: true } }; } } }; })();`;

const TASK = { id: "trig_1", name: "Morning check", prompt: "Look at the open issues and sort them", repo: "ana/shop", model: "", effort: "low", enabled: true, has_schedule: true, cron_expression: "0 9 * * 1-5", schedule: "at 09:00 on weekdays", timezone: "Europe/Madrid", next_run_at: new Date(Date.now() + 7200000).toISOString(), created_at: new Date().toISOString(), connectors: null, hooks: [{ id: "h1", source: "github", repo: "ana/shop", events: ["pull_request.opened"], calls: 2 }], runs: [{ at: Date.now() - 86400000, result: "ok", via: "schedule", chat: "shop-aaaa1" }], run_counts: { total: 1 } };

/** The page on `where` ("desktop", "web" or "phone"), with cloud chats on or off. `pr`: what GitHub says of the chat's pull request. */
async function open(b, { where = "web", cloud = true, dark = false, chats: more = [], pr = null, fail = null, at = "/" } = {}) {
  const phone = where === "phone";
  const ctx = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block", hasTouch: phone, isMobile: phone, colorScheme: dark ? "dark" : "light", userAgent: "Mozilla/5.0 " + (phone ? "(iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 GoFartherMobile/1.0" : "(Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140 Safari/537.36") });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark"));
  if (where === "desktop") await ctx.addInitScript(bridge);
  const errors = [], asked = [], tasks = [JSON.parse(JSON.stringify(TASK))], state = { pr, fail }, chats = new Map();
  const add = (id, m, events) => chats.set(id, { meta: { id, title: "", base: "main", branch: "", turn: 1, at: Date.now(), status: "idle", mode: "default", ...m }, events: events || [{ at: Date.now(), type: "user", text: m.title }, { at: Date.now(), type: "done", text: "Done." }] });
  add("shop-aaaa1", { name: "ana/shop", repo: "ana/shop", title: "Add a gift card page", branch: "coder/shop-aaaa1", pushed: true, commits: [{ sha: "a1b2c3d", message: "Add a gift card page" }] });
  for (const x of more) add(x.id, x);
  const view = () => ({ ok: true, cloud, triggers: tasks, trigger_max: 10, environments: [], crons: [], wake: null });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method(), p = u.pathname.replace(/^\/api\/coder/, "");
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      let body = null; try { body = JSON.parse(req.postData() || "null"); } catch { body = null; }
      asked.push([m, p + u.search, body]);
      const f = state.fail && state.fail(m, p); if (f) return j(f.body, f.status);
      if (p === "/projects") return j({ ok: true, projects: [...chats.values()].map((x) => ({ ...x.meta })), ...(cloud ? { cloud: true } : { cloudPaused: true }) });
      if (p === "/schedules" && m === "GET") return j(view());
      if (p === "/schedules") {
        const t = tasks.find((x) => x.id === body.trigger);
        if (body.create) { const id = "trig_" + (tasks.length + 1); tasks.push({ ...TASK, id, runs: [], hooks: [], run_counts: { total: 0 }, name: body.create.name, prompt: body.create.prompt, repo: body.create.repo || "" }); return j({ ...view(), created: id }); }
        if (t && typeof body.enabled === "boolean") t.enabled = body.enabled;
        if (t && body.remove) tasks.splice(tasks.indexOf(t), 1);
        return j(view());
      }
      const pm = /^\/projects\/([^/]+)(?:\/(.*))?$/.exec(p);
      if (pm && !chats.has(pm[1])) return j({ error: "No such chat." }, 404);
      if (pm) {
        const x = chats.get(pm[1]);
        if (pm[2] === "pr" && m === "GET") return j({ ok: true, pr: state.pr });
        if (pm[2] === "pr") { state.pr = { number: 12, url: "https://github.com/ana/shop/pull/12", state: body.draft ? "draft" : "open", conflict: false, checks: { passed: 0, failed: 0, running: 2, total: 2 } }; x.meta.pr = { number: 12, url: state.pr.url }; return j({ ok: true, number: 12, url: state.pr.url, project: x.meta }); }
        if (pm[2] === "autofix") { x.meta.autofix = body.on; return j({ ok: true, project: x.meta }); }
        if ((pm[2] || "").startsWith("state")) return j({ ok: true, project: x.meta, running: false, events: x.events, next: x.events.length });
        return j({ ok: true, project: x.meta, events: x.events, messages: [], queue: [], rules: { allow: [] } });
      }
      if (p === "/gloopy/chats") return j({ ok: true, chats: [] });
      if (p === "/github") return j({ ok: true, connected: true, login: "ana", install: "https://github.com/apps/x/installations/new" });
      if (p === "/github/repos") return j({ ok: true, repos: ["ana/shop", "ana/blog"].map((repo) => ({ repo })) });
      if (p === "/github/branches") return j({ ok: true, base: "main", branches: ["main"] });
      if (p === "/gloopy") return j({ ok: true, paused: true, gloopy: null });
      if (p.startsWith("/gh-auto")) return j({ ok: true, state: { review: { "ana/shop": { on: true } }, autofix: {} } });
      return j({ "/settings": { prefs: {} }, "/connectors": { connectors: [] }, "/pages": { ok: true, pages: [], shared: [], types: [] } }[p] || {});
    }
    const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test|data:|blob:).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await p.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#gfShell:not([hidden])", { state: "attached" });
  await p.waitForSelector(".gf-item[data-chat]", { state: "attached" });
  const openChat = async (id) => { await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]').click(), id); await p.waitForSelector("#cdLog"); };
  const schedule = async () => { await p.evaluate(() => document.querySelector("#cdSideSchedule").click()); await p.waitForSelector(".cd-sc-split, .cds .mts-h"); };
  return { ctx, p, errors, asked, chats, state, tasks, openChat, schedule, posts: (u) => asked.filter(([m, x]) => m === "POST" && x === u).map((x) => x[2]) };
}
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(SHOTS, name + ".png") }); } };
const inside = (p, s) => p.evaluate((q) => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll(q)].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && (r.right > W + 1 || r.left < -1); }).map((e) => e.className || e.tagName).slice(0, 5); }, s);
let B = null;
const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

test("GP1 the website and the phone: Schedule is the cloud's, with its tasks, Run now, and a new task's window with a repository", skip, async () => {
  for (const [where, dark] of [["web", false], ["web", true], ["phone", false]]) {
    const o = await open(await browser(), { where, dark }), { p } = o, tag = where + (dark ? "-dark" : "");
    await o.schedule(); await p.click("#mtsNext"); if (where === "phone" && [0, 6].includes(new Date().getDay())) await p.click("#mtsD1"); await p.waitForFunction(() => /Morning check/.test(document.querySelector(".cds").textContent));
    assert.doesNotMatch(await p.innerText(".cds"), /No longer runs/); assert.deepEqual(await inside(p, ".cds .mts-body *"), []);
    await shot(p, "schedule-list-" + tag);
    const open1 = () => p.locator('.cds [data-id="trig_1"]').first().evaluate((e) => (e.querySelector("[data-open]") || e).click());
    await open1(); await p.click("[data-run]"); await p.waitForFunction(() => !document.querySelector("[data-run]").disabled);
    assert.deepEqual(o.posts("/schedules")[0], { trigger: "trig_1", run: true });
    assert.equal(await p.getAttribute(".mts-open .mts-sw", "aria-checked"), "true");
    await p.click(".mts-open .mts-sw"); await p.waitForSelector('.mts-open .mts-sw[aria-checked="false"]'); await p.click(".mts-open .gls-x");
    await p.click("#mtsNew"); await p.waitForSelector("#cdsName");
    assert.equal(await p.locator('.cds-seg input[value="local"]:not([disabled])').count(), 0, "Cloud only here");
    await p.fill("#cdsName", "New pull requests"); await p.fill("#cdsWords", "Say what the new pull request changes");
    await p.waitForSelector('#cdsRepo option[value="ana/blog"]', { state: "attached" }); await p.selectOption("#cdsRepo", "ana/blog");
    assert.deepEqual(await inside(p, ".gls-dlg .mts-mid *"), []);
    await shot(p, "schedule-form-" + tag);
    await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => !document.querySelector(".gls-dlg"));
    const made = o.posts("/schedules").find((x) => x.create);
    assert.equal(made.create.name, "New pull requests"); assert.equal(made.create.repo, "ana/blog");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});

test("GP2 the desktop app: the tasks on this computer, the cloud's beside them, and a new task's form asks where it runs", skip, async () => {
  for (const dark of [false, true]) {
    const o = await open(await browser(), { where: "desktop", dark }), { p } = o, tag = dark ? "-dark" : "";
    await o.schedule();
    await p.waitForFunction(() => /Cloud tasks \(1\)/.test((document.querySelector("#cdLscOld") || {}).textContent || ""));
    await shot(p, "schedule-desktop" + tag);
    await p.click("#cdLscNew"); await p.waitForSelector("[data-sc-where]");
    assert.deepEqual(await p.$$eval("[data-sc-where] option", (x) => x.map((y) => y.textContent)), ["This computer", "Cloud"]);
    assert.equal(await p.inputValue("[data-sc-where]"), "local");
    assert.equal(await p.$("#cdScfRepo"), null, "a task on this computer has a folder, not a repository");
    await shot(p, "schedule-desktop-form-here" + tag);
    await p.selectOption("[data-sc-where]", "cloud"); await p.waitForSelector("#cdScfRepo");
    assert.equal(await p.inputValue("[data-sc-where]"), "cloud");
    await shot(p, "schedule-desktop-form-cloud" + tag);
    await p.fill("#cdScfPrompt", "Read the news"); await p.selectOption("[data-sc-where]", "local"); await p.waitForFunction(() => !document.querySelector("#cdScfRepo") && document.querySelector("[data-sc-where]"));
    assert.match(await p.evaluate(() => [...document.querySelectorAll(".cd-sc-form textarea")].map((x) => x.value).join("|")), /Read the news/, "what was typed goes along");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});

test("GP3 a task on this computer that started on a GitHub event says it no longer runs here and is offered in the cloud; nothing is deleted", skip, async () => {
  const o = await open(await browser(), { where: "desktop" }), { p } = o;
  await o.schedule(); await p.click('[data-lsc-pick="new-pull-requests"]');
  assert.match(await p.innerText(".cd-sc-right"), /No longer runs here/);
  await shot(p, "schedule-desktop-old-github");
  await p.click("[data-lsc-cloud]"); await p.waitForSelector("#cdScfRepo");
  assert.equal(await p.inputValue("#cdScfName"), "new-pull-requests");
  assert.equal(await p.inputValue("#cdScfRepo"), "ana/shop"); assert.equal(await p.inputValue("[data-sc-tev]"), "pull_request.opened");
  await shot(p, "schedule-desktop-old-to-cloud");
  assert.deepEqual(o.errors, []); await o.ctx.close();
  // Without cloud chats: said the same, with nothing offered that can't be done.
  const n = await open(await browser(), { where: "desktop", cloud: false });
  await n.schedule(); await n.p.click('[data-lsc-pick="new-pull-requests"]');
  assert.match(await n.p.innerText(".cd-sc-right"), /No longer runs here/); assert.equal(await n.p.$("[data-lsc-cloud]"), null);
  await n.p.click("#cdLscNew"); await n.p.waitForSelector(".cd-sc-form"); assert.equal(await n.p.$("[data-sc-where]"), null);
  assert.deepEqual(n.errors, []); await n.ctx.close();
});

test("GP4 a cloud chat's pull request: Create PR with Draft, then its state, its checks and Auto-fix, one floating line", skip, async () => {
  for (const [where, dark] of [["web", false], ["web", true], ["phone", false]]) {
    const o = await open(await browser(), { where, dark }), { p } = o, tag = where + (dark ? "-dark" : "");
    await o.openChat("shop-aaaa1"); await p.waitForSelector("#cdCprMake");
    await shot(p, "pr-none-" + tag);
    const look = await p.$eval("#cdCpr", (e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.borderTopWidth, s.boxShadow]; });
    assert.deepEqual(look, ["rgba(0, 0, 0, 0)", "0px", "none"], "it floats: no card");
    await p.click("label:has(#cdCprDraft)"); await p.click("#cdCprMake"); await p.waitForSelector("#cdCprFix", { state: "attached" });
    assert.deepEqual(o.posts("/projects/shop-aaaa1/pr"), [{ draft: true }]);
    await p.waitForFunction(() => /0 of 2 checks done/.test(document.querySelector("#cdCpr").innerText));
    assert.match(await p.innerText("#cdCpr"), /Pull request #12\s*Draft/);
    await p.click("label:has(#cdCprFix)"); await p.waitForFunction(() => document.querySelector("#cdCprFix").checked);
    assert.deepEqual(o.posts("/projects/shop-aaaa1/autofix"), [{ on: true }]);
    assert.deepEqual(await inside(p, "#cdCpr *"), []);
    assert.deepEqual(o.errors, []); await o.ctx.close();
    const f = await open(await browser(), { where, dark, pr: { number: 12, url: "https://github.com/ana/shop/pull/12", state: "open", conflict: true, checks: { passed: 2, failed: 1, running: 0, total: 3 } } });
    await f.openChat("shop-aaaa1"); await f.p.waitForFunction(() => /1 of 3 checks failed/.test((document.querySelector("#cdCpr") || {}).innerText || ""));
    assert.match(await f.p.innerText("#cdCpr"), /Conflicts with main/);
    assert.deepEqual(await inside(f.p, "#cdCpr *"), []);
    await shot(f.p, "pr-failed-" + tag);
    assert.deepEqual(f.errors, []); await f.ctx.close();
  }
  // Refused: the reason, under the line, and Create PR is there to press again.
  const o = await open(await browser(), { fail: (m, u) => (m === "POST" && u.endsWith("/pr") ? { status: 403, body: { error: "You can read ana/shop but not push to it." } } : null) });
  await o.openChat("shop-aaaa1"); await o.p.click("#cdCprMake"); await o.p.waitForSelector(".cd-cpr-err");
  assert.match(await o.p.innerText(".cd-cpr-err"), /not push to it/); assert.equal(await o.p.isDisabled("#cdCprMake"), false);
  await o.ctx.close();
});

test("GP5 a chat on this computer that began on a repository opens as a folder chat: its changes, no pull request's line, another folder can be added", skip, async () => {
  const o = await open(await browser(), { where: "desktop", chats: [{ id: "local-repo1", name: "ana/shop", repo: "", title: "Fix the cart", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: WT, branch: "coder/local-repo1", pr: { number: 9, url: "https://github.com/ana/shop/pull/9" } }] }), { p } = o;
  await o.openChat("local-repo1"); await p.waitForTimeout(800);
  assert.match(await p.innerText("#cdLog"), /Fix the cart/);
  assert.equal(await p.$("#cdCpr"), null);
  assert.doesNotMatch(await p.innerText("#gfApp"), /Create PR|Auto-fix/);
  await shot(p, "old-local-repo-chat");
  const calls = await p.evaluate(() => window.__calls.map((c) => c[1]).filter((x) => typeof x === "string" && x.startsWith("/git/")));
  assert.deepEqual([...new Set(calls.map((x) => x.split("?")[0]))].filter((x) => !["/git/changes", "/git/diff"].includes(x)), [], "nothing of GitHub's is asked");
  assert.ok(!(await p.evaluate(() => window.__calls.some((c) => c[0] === "sync" && ("gh" in c[1] || "ghDone" in c[1])))));
  assert.deepEqual(o.errors, []); await o.ctx.close();
});
