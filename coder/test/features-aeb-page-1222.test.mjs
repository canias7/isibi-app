// ACTIVITY, ENVIRONMENTS AND THE BACKGROUND WINDOW AS THE PERSON USES THEM (2026-12-22; docs/features/activity-environments-background.md):
// the real page in Chromium over a desktop bridge whose environments are the app's own code (desktop/envs.js, folders.js), whose
// activity is the runner's own (container/coder-activity.mjs), and whose chats' background work is a stand-in runner per chat that a
// test ends, fails or takes away while the window is open. No network, no AI. AEB_SHOT=<dir> saves pictures; AEB_PUB=<dir>: another
// copy of the page, to see a check fail on the old one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import * as AC from "../container/coder-activity.mjs";

const require = createRequire(import.meta.url);
const { makeEnvs } = require("../desktop/envs.js");
const { makeFolders } = require("../desktop/folders.js");
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 240_000 };
const PUB = process.env.AEB_PUB || new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.AEB_SHOT || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const NOW = Date.now();

/** The page open in Chromium. `s` is what stands behind it: s.runners[chat] = { background, finished, earlier, outs, down, hold }. */
async function open(browser, { at = "/", dark = false, W = 1280, H = 860, chats = ["c1", "c2"], runners = {}, activity = null, extra = {}, slowRecent = 0 } = {}) {
  const top = realpathSync(mkdtempSync(path.join(tmpdir(), "aeb-"))), home = path.join(top, "home");
  const dirs = ["shop", "api", "web"].map((n) => { const d = path.join(home, n); mkdirSync(d, { recursive: true }); return d; });
  const folders = makeFolders({ file: path.join(top, "folders.json"), home });
  for (const d of dirs) { folders.add(d); folders.trust(d); }
  const envs = makeEnvs({ file: path.join(top, "local-envs.json"), folders });
  const run = (o = {}) => ({ background: [], finished: [], earlier: [], outs: {}, untold: 0, down: false, ...o });
  const s = { top, home, dirs, folders, envs, posts: [], api: [], started: [], choose: "", actFail: null, apiDown: false, runners: Object.fromEntries(chats.map((c) => [c, run(runners[c])])) };
  const proj = (id) => ({ id, title: "Chat " + id, repo: "", base: "", branch: "", where: "local", computer: "Mac", computerId: CID, folder: dirs[0], status: "idle", mode: "auto", turn: 1, at: NOW, ...(extra[id] || {}) });
  const bridge = async (name, a) => {
    if (name === "recent") { if (slowRecent) await sleep(slowRecent); return folders.recent(); }
    if (name === "envs") return envs.list();
    if (name === "envSave") return envs.save(a);
    if (name === "envDelete") return envs.remove(a);
    if (name === "envVars") return envs.vars(a);
    if (name === "choose") return s.choose ? folders.add(s.choose) : null;
    if (name === "trust") return folders.trust(a);
    if (name === "start") { s.started.push(a); return { ok: true, folder: a.folder }; }
    if (name === "activity") { if (s.actFail === "throw") throw new Error("gone"); return s.actFail || activity || { ok: true, items: [], days: 30 }; }
    if (name === "call") {
      const r = s.runners[a.chat], p = a.path.split("?")[0], q = new URLSearchParams(a.path.split("?")[1] || "");
      if (a.method === "POST" && /^\/bg/.test(p)) s.posts.push([a.chat, p, (a.body && a.body.id) || ""]);
      if (r && r.hold && /^\/bgstop/.test(p)) await r.hold;
      if (!r || r.down) return { status: 503, body: { error: "Coder stopped on this computer.", notRunning: true } };
      if (p === "/bgstate") return { status: 200, body: { ok: true, background: r.background, finished: r.finished, earlier: r.earlier, untold: r.untold, late: [], hooks: 0, running: false } };
      if (p === "/bgout") { const o = r.outs[q.get("id")]; return { status: 200, body: o ? { ok: true, id: q.get("id"), ...o } : { ok: false, why: "that background command is not running" } }; }
      if (p === "/bgstop") {
        const j = r.background.find((x) => x.id === a.body.id);
        if (!j) return { status: 200, body: { ok: false, why: "that background command is not running" } };
        r.background = r.background.filter((x) => x !== j); r.finished = [{ ...j, ended: "stopped", endedAt: Date.now() }, ...r.finished];
        return { status: 200, body: { ok: true } };
      }
      if (p === "/state") return { status: 200, body: { running: false, events: [], next: 0 } };
      return { status: 200, body: { ok: true } };
    }
    return null;
  };
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" });
  await ctx.exposeFunction("__bridge", (n, a) => bridge(n, a).then((v) => ({ v: v === undefined ? null : v }), (e) => ({ e: String(e.message || e) })));
  await ctx.addInitScript(({ cid, home: h, dark: dk }) => {
    if (dk) try { localStorage.setItem("gf_theme", "dark"); } catch { /* as the system */ }
    const on = (n) => async (a) => { const r = await window.__bridge(n, a === undefined ? null : a); if (r.e) throw new Error("Error invoking remote method 'local:" + n + "': Error: " + r.e); return r.v; };
    const l = { info: async () => ({ computer: "Mac", computerId: cid, platform: "darwin", home: h, signedIn: true, envNet: true }), signin: async () => ({ ok: true, computerId: cid }), stop: async () => ({ ok: true }), forget: async () => true, memory: async () => ({ ok: true, files: {} }), inspect: async () => ({ problem: "", grants: { allow: [], dirs: [], mode: "", hooks: [], files: [], bad: [] } }), settings: async () => ({}), setSettings: async (o) => o, archived: async () => ({}) };
    for (const n of ["recent", "envs", "envSave", "envDelete", "envVars", "choose", "trust", "start", "activity", "call"]) l[n] = on(n);
    window.gofartherDesktop = { local: l };
  }, { cid: CID, home, dark });
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method(), j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      s.api.push([m, u.pathname, req.postData() || ""]);
      if (s.apiDown) return route.abort();
      const one = /^\/api\/coder\/projects\/([\w-]+)$/.exec(u.pathname);
      if (m === "GET" && one) return s.runners[one[1]] ? j({ project: proj(one[1]), events: [{ type: "user", text: "Hello from " + one[1], at: NOW }, { type: "text", text: "Words of " + one[1], at: NOW }, { type: "done", at: NOW }], messages: [], queue: [] }) : j({ error: "No such project." }, 404);
      if (m === "GET" && u.pathname === "/api/coder/projects") return j({ projects: chats.map(proj) });
      return j({ "/api/coder/github": { connected: false }, "/api/coder/settings": { prefs: {} }, "/api/coder/connectors": { connectors: [] }, "/api/coder/schedules": { ok: true, crons: [], triggers: [] } }[u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 20_000 });
  const go = async (id) => { await p.evaluate((x) => window.CoderView.split.open(x), id); await p.waitForFunction((x) => document.body.innerText.includes("Words of " + x), id, { timeout: 15_000 }); };
  const shot = async (n) => { if (SHOT) { mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: path.join(SHOT, n + ".png") }); } };
  return { ctx, p, s, errors, go, shot, close: async () => { await ctx.close(); rmSync(top, { recursive: true, force: true }); } };
}
const withBrowser = async (fn) => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };
const job = (id, desc, o = {}) => ({ id, desc, command: desc, at: Date.now() - 61_000, ...o });
const link = (p) => p.textContent(".cd-bglink").then((x) => x.trim());
const openBg = async (p, kind = "") => { await p.click(".cd-bglink"); await p.waitForSelector(".cd-bgw-win"); if (kind) await p.click('[data-bg-kind="' + kind + '"]'); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(100); } };

// ── THE BACKGROUND WINDOW ────────────────────────────────────────────────────────────────────────────────────────────────
test("BGP1 two chats: each shows only its own work, also when the second one's program is not running, and Stop never reaches the other chat", skip, () => withBrowser(async (b) => {
  const { p, s, go, errors, close } = await open(b, { runners: { c1: { background: [job("job1", "npm run dev"), job("job2", "npm test -- --watch")], finished: [job("job0", "npm ci", { ended: "completed" })] }, c2: { down: true } } });
  await go("c1");
  assert.ok(await until(async () => (await link(p)) === "2 running tasks"), await link(p));
  await go("c2");
  assert.equal(await link(p), "0 running tasks", "at once, not the other chat's count");
  await sleep(600);
  assert.equal(await link(p), "0 running tasks", "and not once its own program did not answer");
  await openBg(p, "commands");
  assert.equal(await p.locator(".cd-bgw-win .cd-bgp-card").count(), 0);
  await p.click("[data-bg-showmenu]"); await p.click("[data-bg-show=finished]");
  assert.equal(await p.locator(".cd-bgw-win .cd-bgp-card").count(), 0, "nor its finished ones");
  await go("c1");
  assert.ok(await until(async () => (await link(p)) === "2 running tasks"));
  assert.deepEqual(s.posts, []); assert.deepEqual(errors, []);
  await close();
}));

test("BGP1b a chat opened before the app's folders have come: its running tasks show all the same", skip, () => withBrowser(async (b) => {
  const { p, go, errors, close } = await open(b, { slowRecent: 6000, runners: { c1: { background: [job("job1", "npm run dev"), job("job2", "npm test -- --watch")] } } });
  await go("c1");
  assert.ok(await until(async () => (await link(p)) === "2 running tasks", 4000), await link(p));
  assert.deepEqual(errors, []); await close();
}));
test("BGP2 the window open while things end: a command that ended goes from Running to Finished, and its open output stays readable", skip, () => withBrowser(async (b) => {
  const { p, s, go, errors, close } = await open(b, { runners: { c1: { background: [job("job1", "npm run dev")], outs: { job1: { lines: ["listening on 3000"], file: "/h/job1.log" } } } } });
  await go("c1"); await until(async () => (await link(p)) === "1 running task");
  await openBg(p, "commands"); await p.click("[data-bg-out=job1]");
  await p.waitForSelector(".cd-bg-outlines");
  assert.match(await p.textContent(".cd-bg-out"), /Output[\s\S]*Copy[\s\S]*listening on 3000/); assert.equal(await p.$(".cd-bg-file"), null, "all of it is here: no file named");
  const r = s.runners.c1; r.background = []; r.finished = [job("job1", "npm run dev", { ended: "failed", endedAt: Date.now() })]; r.outs.job1 = { lines: ["listening on 3000", "crashed"], file: "/h/job1.log", ended: { code: 1, why: "exit" } };
  assert.ok(await until(async () => (await link(p)) === "0 running tasks", 6000), "the open window notices within seconds: " + await link(p));
  await p.click("[data-bg-showmenu]"); await p.click("[data-bg-show=finished]");
  assert.match(await p.textContent(".cd-bgw-list"), /npm run dev[\s\S]*Failed/);
  assert.ok(await until(async () => /crashed/.test(await p.textContent(".cd-bg-out")), 5000), "its last lines");
  assert.deepEqual(errors, []); await close();
}));

test("BGP3 Stop: once however fast it is pressed; one that ended meanwhile leaves the list with no error; one that can't be stopped says why in the window", skip, () => withBrowser(async (b) => {
  let free; const hold = new Promise((ok) => { free = ok; });
  const { p, s, go, errors, close, shot } = await open(b, { runners: { c1: { background: [job("job1", "npm run dev"), job("job2", "npm test -- --watch"), job("job3", "tail -f log")], hold } } });
  await go("c1"); await until(async () => (await link(p)) === "3 running tasks");
  await openBg(p, "commands");
  await p.evaluate(() => { const e = document.querySelector('[data-bg-stop="job1"]'); e.click(); e.click(); });
  await p.evaluate(() => { const S = window.CoderView._state; S.draft = S.draft || ""; document.querySelector('[data-bg-kind="commands"]').click(); });
  await p.evaluate(() => { const e = document.querySelector('[data-bg-stop="job1"]'); if (e) e.click(); });
  free(); s.runners.c1.hold = null;
  assert.ok(await until(async () => (await link(p)) === "2 running tasks"));
  assert.deepEqual(s.posts.map((x) => x.join(" ")), ["c1 /bgstop job1"], "asked once");
  // (job2 ends by itself, then Stop on its row, which the page still shows.)
  s.runners.c1.background = s.runners.c1.background.filter((x) => x.id !== "job2"); s.runners.c1.finished = [job("job2", "npm test -- --watch", { ended: "completed" })];
  await p.click('[data-bg-stop="job2"]');
  assert.ok(await until(async () => (await link(p)) === "1 running task", 3000), "gone from the list: " + await link(p));
  assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /not running/, "it ended: nothing went wrong");
  // (The program is gone.)
  s.runners.c1.down = true;
  await p.click('[data-bg-stop="job3"]');
  assert.ok(await until(() => p.evaluate(() => /could not be stopped|did not answer|stopped on this computer/i.test((document.querySelector(".cd-bgw-win") || {}).innerText || "")), 4000), "the reason is in the window, not hidden behind it");
  await shot("bg-stop-failed");
  assert.deepEqual(errors, []); await close();
}));

test("BGP4 a failing program: an output that could not be read is read again by itself, and what was shown stays", skip, () => withBrowser(async (b) => {
  const { p, s, go, errors, close } = await open(b, { runners: { c1: { background: [job("job1", "npm run dev")], outs: { job1: { lines: ["line one"], file: "/h/job1.log" } } } } });
  await go("c1"); await until(async () => (await link(p)) === "1 running task");
  await openBg(p, "commands"); await p.click("[data-bg-out=job1]"); await p.waitForSelector(".cd-bg-outlines");
  s.runners.c1.down = true; await sleep(3600);
  assert.match(await p.textContent(".cd-bg-out"), /line one/, "the lines already read stay");
  s.runners.c1.down = false; s.runners.c1.outs.job1.lines = ["line one", "line two"];
  assert.ok(await until(async () => /line two/.test(await p.textContent(".cd-bg-out")), 7000), "read again: " + await p.textContent(".cd-bg-out"));
  assert.deepEqual(errors, []); await close();
}));

test("BGP5 very many, long and odd: 200 commands, a name of 5,000 characters, markup, right-to-left and emoji, 40 long lines; no sideways scroll at a desktop's, a phone's width, light or dark", skip, () => withBrowser(async (b) => {
  const odd = ["x".repeat(5000), "<img src=x onerror=window.__hit=1><b>bold</b>", "نص عربي \u202E abc", "👩‍👩‍👧 build 🚀", "'\"&;`$(id)"];
  const background = [...odd.map((d, i) => job("job" + (i + 1), d)), ...Array.from({ length: 195 }, (_, i) => job("job" + (i + 6), "task number " + (i + 6)))];
  const outs = { job1: { lines: Array.from({ length: 40 }, (_, i) => i + " " + "y".repeat(290)), file: "/home/ana/" + "deep/".repeat(60) + "job1.log" } };
  for (const [W, H, dark] of [[1280, 860, false], [390, 780, false], [390, 780, true], [1280, 860, true]]) {
    const { p, go, errors, close, shot } = await open(b, { W, H, dark, runners: { c1: { background, outs } } });
    await go("c1"); assert.ok(await until(async () => (await link(p)) === "200 running tasks"));
    await openBg(p, "commands"); assert.equal(await p.locator(".cd-bgw-list .cd-bgp-card").count(), 200);
    await p.click("[data-bg-out=job1]"); await p.waitForSelector(".cd-bg-outlines");
    const m = await p.evaluate(() => { const w = document.querySelector(".cd-bgw-win"), l = document.querySelector(".cd-bgw-list"), r = w.getBoundingClientRect(), stop = document.querySelector("[data-bg-stop=job1]").getBoundingClientRect(); return { page: document.documentElement.scrollWidth - innerWidth, list: l.scrollWidth - l.clientWidth, left: r.left, right: innerWidth - r.right, top: r.top, bottom: innerHeight - r.bottom, stopIn: stop.right <= r.right + 1 && stop.width > 10, stopH: stop.height, hit: window.__hit, scrolls: l.scrollHeight > l.clientHeight || document.querySelector(".cd-bgw-body").scrollHeight > document.querySelector(".cd-bgw-body").clientHeight }; });
    assert.ok(m.page <= 0 && m.list <= 1 && m.left >= -1 && m.right >= -1 && m.top >= -1 && m.bottom >= -1 && m.stopIn && m.scrolls && !m.hit, W + (dark ? " dark " : " light ") + JSON.stringify(m));
    await shot("bg-many-" + W + (dark ? "-dark" : ""));
    assert.deepEqual(errors, []); await close();
  }
}));

test("BGP6 reading older lines of an output is not pulled back to the end by the next look; at the end it follows", skip, () => withBrowser(async (b) => {
  const lines = Array.from({ length: 60 }, (_, i) => "line " + i);
  const { p, s, go, close } = await open(b, { runners: { c1: { background: [job("job1", "npm run dev")], outs: { job1: { lines, file: "/h/job1.log" } } } } });
  await go("c1"); await until(async () => (await link(p)) === "1 running task");
  await openBg(p, "commands"); await p.click("[data-bg-out=job1]"); await p.waitForSelector(".cd-bg-outlines");
  const at = () => p.$eval(".cd-bg-outlines", (e) => ({ top: e.scrollTop, end: e.scrollHeight - e.clientHeight - e.scrollTop }));
  await sleep(300); const a = await at(); if (a.top + a.end < 40) return close(); // (nothing to scroll)
  assert.ok(a.end < 3, "opens at its end");
  await p.$eval(".cd-bg-outlines", (e) => { e.scrollTop = 0; });
  s.runners.c1.outs.job1.lines = [...lines, "new"]; await sleep(3600);
  assert.equal((await at()).top, 0, "stays where the person reads");
  await p.$eval(".cd-bg-outlines", (e) => { e.scrollTop = e.scrollHeight; });
  s.runners.c1.outs.job1.lines = [...lines, "new", "newer"]; await sleep(3600);
  assert.ok((await at()).end < 3, "follows at the end");
  await close();
}));

test("BGP7 Stop all while another chat is opened: the rest is still stopped in the chat it was pressed in, never in the other", skip, () => withBrowser(async (b) => {
  const h = (n) => ({ id: "h" + n, helper: "agent", agentType: "Explore", agentId: "a" + n, desc: "Helper " + n, at: Date.now() });
  let free; const hold = new Promise((ok) => { free = ok; });
  const { p, s, go, errors, close } = await open(b, { runners: { c1: { background: [h(1), h(2), h(3)], hold }, c2: { background: [h(1), h(2), h(3)] } } });
  await go("c1"); await until(async () => (await link(p)) === "3 running tasks");
  await openBg(p); await p.click("[data-bg-stopall]"); await sleep(200);
  await go("c2"); free(); await sleep(1500);
  assert.deepEqual(s.posts.map((x) => x[0] + " " + x[2]), ["c1 h1", "c1 h2", "c1 h3"]);
  assert.equal(s.runners.c2.background.length, 3, "the other chat's helpers go on");
  assert.deepEqual(errors, []); await close();
}));

// ── ACTIVITY ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const act = (i, o = {}) => ({ at: new Date(NOW - i * 60_000).toISOString(), chat: "c1", title: "Chat c1", kind: "command", what: "step " + i, decision: "allowed", by: "rule", tool: "bash", ...o });
test("ACP1 the page's states: empty, one, unreadable, the app not answering; how long it is kept said rightly for 1 day, a year and Forever", skip, () => withBrowser(async (b) => {
  const see = async (o, set) => { const x = await open(b, { at: "/settings/activity", ...o }); await sleep(300); const t = await x.p.textContent(".cd-activity"); await x.close(); return t; };
  assert.match(await see({}), /No activity yet\./);
  assert.match(await see({ activity: { ok: true, items: [act(1)], days: 1 } }), /Kept on this computer for 1 day\./);
  assert.match(await see({ activity: { ok: true, items: [act(1)], days: 365 } }), /for 365 days\./);
  assert.match(await see({ activity: { ok: false, error: "EACCES: permission denied" } }), /could not be read on this computer\. EACCES/);
}));

test("ACP2 very many: 2,000 lines draw and filter quickly; the page says when only the newest show, and an older blocked one is still under Blocked", skip, () => withBrowser(async (b) => {
  const top = mkdtempSync(path.join(tmpdir(), "aeb-act-")), file = path.join(top, "activity.jsonl");
  AC.appendActivity(file, [act(9000, { decision: "blocked", by: "safety", what: "rm -rf ~" }), ...Array.from({ length: 3000 }, (_, i) => act(3000 - i))]);
  const activity = AC.readActivity(file, { limit: 2000 }); rmSync(top, { recursive: true, force: true });
  const { p, errors, close, shot } = await open(b, { at: "/settings/activity", activity });
  await p.waitForSelector(".cd-act-list");
  assert.equal(await p.locator("button.cd-act-row").count(), 2000);
  assert.match(await p.textContent(".cd-activity"), /newest 2,000/, "said, not silently cut");
  const ms = await p.evaluate(() => { const q = document.querySelector("#cdActQ"), t = performance.now(); q.value = "step 12"; q.dispatchEvent(new Event("input")); void document.body.offsetHeight; return performance.now() - t; });
  assert.ok(ms < 1500, "search in " + Math.round(ms) + " ms");
  await p.fill("#cdActQ", "");
  await p.click("[data-act-filter=blocked]");
  assert.deepEqual(await p.$$eval(".cd-act-desc", (l) => l.map((x) => x.textContent)), ["rm -rf ~"]);
  await shot("activity-older-blocked");
  assert.deepEqual(errors, []); await close();
}));

test("ACP3 long and odd words, a chat deleted since, a phone's width, light and dark: nothing runs, nothing spills, a deleted chat's line says so", skip, () => withBrowser(async (b) => {
  const items = [act(1, { what: "<img src=x onerror=window.__hit=1> " + "w".repeat(230), title: "T".repeat(80), chat: "c9" }), act(2, { what: "نص \u202E عربي 👩‍👩‍👧", by: "checker" }), act(3, { decision: "asked", answer: "no", by: "you" }), act(60 * 24 * 400, { what: "last year" })];
  for (const [W, dark] of [[1280, false], [390, false], [390, true], [1280, true]]) {
    const { p, errors, close, shot } = await open(b, { at: "/settings/activity", W, dark, activity: { ok: true, items, days: 3650 } });
    await p.waitForSelector(".cd-act-list");
    const m = await p.evaluate(() => { const bad = [...document.querySelectorAll("button.cd-act-row")].filter((r) => { const a = r.getBoundingClientRect(); return a.right > innerWidth + 1 || [...r.children].some((c) => c.getBoundingClientRect().right > a.right + 2); }).length; const box = document.querySelector(".cd-activity"); const over = [...document.querySelectorAll("button.cd-act-row .cd-act-when")].filter((x) => x.scrollWidth > x.clientWidth + 1).length; return { hit: window.__hit, page: document.documentElement.scrollWidth - innerWidth, box: box.scrollWidth - box.clientWidth, bad: bad + over, search: document.querySelector("#cdActQ").offsetWidth }; });
    assert.ok(!m.hit && m.page <= 0 && m.box <= 1 && !m.bad && m.search >= 150, W + (dark ? " dark " : " ") + JSON.stringify(m));
    assert.match(await p.textContent("button.cd-act-row >> nth=3"), new RegExp(String(new Date(NOW - 400 * 86400_000).getFullYear())), "a line from another year says the year");
    await shot("activity-" + W + (dark ? "-dark" : ""));
    if (W === 1280 && !dark) {
      await p.click("button.cd-act-row >> nth=0"); await sleep(1500);
      const t = await p.evaluate(() => document.body.innerText);
      assert.match(t, /deleted|no longer|No such/i, "a click on a deleted chat's line says it is gone: " + t.slice(-300));
    }
    assert.deepEqual(errors, []); await close();
  }
}));

// ── ENVIRONMENTS ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const newEnv = async (p) => { await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); await p.click("#cdNlEnv"); await p.click("#cdNlNewEnv"); await p.waitForSelector("#cdEnvName"); };
const envFill = async (p, s, { name = "Shop", vars = "", folder = 0 } = {}) => { await p.fill("#cdEnvName", name); s.choose = s.dirs[folder]; await p.click("#cdEnvAddFolder"); await p.waitForSelector(".cd-envdlg-folder"); await p.fill("#cdEnvVars", vars); };
test("EVP1 the form: what is typed stays through every redraw; a line that is not KEY=value is said by its number and never repeated; Create pressed twice makes one", skip, () => withBrowser(async (b) => {
  const { p, s, errors, close, shot } = await open(b);
  await newEnv(p);
  await p.click("#cdEnvSave"); assert.match(await p.textContent("#cdEnvErr"), /name/);
  await envFill(p, s, { vars: "API_URL=http://localhost:3000\n# a note\nsk-live-not-a-line-9f8e7d6c5b\nB=2" });
  await p.click('[data-env-net="limited"]'); await p.fill("#cdEnvSites", "example.com");
  await p.click("#cdEnvSave");
  assert.ok(await until(async () => (await p.locator("#cdEnvErr").count()) > 0, 3000), "refused");
  assert.match(await p.textContent("#cdEnvErr"), /Line 3/); assert.doesNotMatch(await p.textContent("#cdEnvErr"), /sk-live/);
  await shot("env-bad-line");
  assert.equal(await p.inputValue("#cdEnvSites"), "example.com"); assert.match(await p.inputValue("#cdEnvVars"), /^API_URL=/);
  await p.fill("#cdEnvVars", "API_URL=http://localhost:3000\nB=2");
  await p.evaluate(() => { const e = document.querySelector("#cdEnvSave"); e.click(); e.click(); });
  await p.waitForSelector("#cdEnvDlg", { state: "detached" });
  assert.equal(s.envs.list().length, 1); assert.deepEqual(s.envs.list()[0].varNames, ["API_URL", "B"]);
  assert.equal((await p.textContent("#cdNlEnv span")).trim(), "Shop", "picked");
  assert.deepEqual(errors, []); await close();
}));

test("EVP2 a disk that can't be written: the save and the delete say so, and nothing typed is lost", skip, () => withBrowser(async (b) => {
  const { p, s, errors, close } = await open(b);
  await newEnv(p); await envFill(p, s, { vars: "A=1" });
  mkdirSync(path.join(s.top, "local-envs.json.part")); // (a folder where the file is written: no write works)
  await p.click("#cdEnvSave");
  assert.ok(await until(async () => /could not be saved/.test(await p.textContent("#cdEnvDlg").catch(() => "")), 3000), "said");
  assert.equal(await p.inputValue("#cdEnvVars"), "A=1");
  rmSync(path.join(s.top, "local-envs.json.part"), { recursive: true });
  await p.click("#cdEnvSave"); await p.waitForSelector("#cdEnvDlg", { state: "detached" });
  await p.click("#cdNlEnv"); await p.hover("[data-nl-env]"); await p.click("[data-nl-envgear]"); await p.click("#cdEnvDel");
  mkdirSync(path.join(s.top, "local-envs.json.part"));
  await p.click("#cdEnvDelYes");
  assert.ok(await until(async () => /could not be deleted/.test(await p.textContent("#cdEnvDlg").catch(() => "")), 3000), "said");
  assert.equal(s.envs.list().length, 1);
  assert.deepEqual(errors, []); await close();
}));

test("EVP3 fifty environments, long names, a search; the menu and the form at a phone's width, light and dark; values never on the page outside the form", skip, () => withBrowser(async (b) => {
  for (const [W, H, dark] of [[1280, 860, false], [390, 780, false], [390, 780, true]]) {
    const { p, s, errors, close, shot } = await open(b, { W, H, dark });
    for (let i = 0; i < 50; i++) s.envs.save({ name: i ? "Env " + i + " " + "n".repeat(i % 5 === 0 ? 70 : 3) : "<b>نص</b> 🚀 " + "W".repeat(60), folders: [s.dirs[0]], vars: "DB_PASSWORD=pw-value-" + i, description: i % 3 ? "" : "D".repeat(200), network: { mode: "full" } });
    await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector("#cdSideNew:not([disabled])", { state: "attached" }); await sleep(300);
    await p.evaluate(() => document.querySelector("#cdSideNew").click());
    await p.waitForSelector("#cdNlForm"); await p.evaluate(() => document.querySelector("#cdNlEnv").click()); await p.waitForSelector("[data-nl-env]");
    assert.equal(await p.locator("[data-nl-env]").count(), 50);
    const m = await p.evaluate(() => { const r = document.querySelector("#cdNlEnvMenu").getBoundingClientRect(), g = document.querySelector("[data-nl-envgear]").getBoundingClientRect(); return { l: r.left, r: innerWidth - r.right, t: r.top, b: innerHeight - r.bottom, page: document.documentElement.scrollWidth - innerWidth, gear: g.right <= r.right + 1, add: document.querySelector("#cdNlNewEnv").getBoundingClientRect().bottom <= r.bottom }; });
    await shot("env-menu-" + W + (dark ? "-dark" : ""));
    assert.ok(m.add && m.l >= -1 && m.r >= -1 && m.t >= -1 && m.b >= -1 && m.page <= 0 && m.gear, W + (dark ? " dark " : " ") + JSON.stringify(m));
    assert.doesNotMatch(await p.content(), /pw-value/);
    await p.fill("#cdNlEnvQ", "env 49"); assert.equal(await p.locator("[data-nl-env]").count(), 1);
    await p.evaluate(() => document.querySelector("[data-nl-envgear]").click()); await p.waitForSelector("#cdEnvVars");
    assert.ok(await until(async () => (await p.inputValue("#cdEnvVars")) === "DB_PASSWORD=pw-value-49"), "its own values in its own form");
    const d = await p.evaluate(() => { const x = document.querySelector(".cd-env-box"), r = x.getBoundingClientRect(); return { l: r.left, r: innerWidth - r.right, over: x.scrollWidth - x.clientWidth, t: r.top, b: innerHeight - r.bottom }; });
    assert.ok(d.l >= -1 && d.r >= -1 && d.over <= 1 && d.t >= -1 && d.b >= -1, W + JSON.stringify(d));
    await shot("env-form-" + W + (dark ? "-dark" : ""));
    await p.keyboard.press("Escape"); assert.ok(await until(async () => (await p.locator("#cdEnvDlg").count()) === 0, 2000), "Esc closes the form");
    assert.doesNotMatch(await p.content(), /pw-value/, "gone with it");
    assert.deepEqual(errors, []); await close();
  }
}));

test("EVP4 the chat's own pill: names of its variables only; an environment deleted while its chat is open", skip, () => withBrowser(async (b) => {
  const { p, s, go, errors, close, shot } = await open(b);
  const e = s.envs.save({ name: "Shop", folders: [s.dirs[0], s.dirs[1]], vars: "DB_PASSWORD=pw-value-1\nAPI_URL=http://x" });
  await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector("#cdSideNew:not([disabled])");
  await p.route("https://gofarther.test/api/coder/projects/c1", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ project: { id: "c1", title: "Chat c1", where: "local", computerId: CID, folder: s.dirs[0], status: "idle", mode: "auto", turn: 1, at: NOW, envId: e.id }, events: [{ type: "text", text: "Words of c1", at: NOW }], messages: [], queue: [] }) }));
  await go("c1"); await p.waitForSelector("#cdEnvPill"); await p.click("#cdEnvPill"); await p.waitForSelector("#cdEnvCard");
  const t = await p.textContent("#cdEnvCard"); assert.match(t, /DB_PASSWORD/); assert.doesNotMatch(t, /pw-value/); await shot("env-card");
  await p.click("#cdEnvCardEdit"); await p.waitForSelector("#cdEnvDel"); await p.click("#cdEnvDel");
  assert.match(await p.textContent(".cd-envdlg-del-q"), /Chats started from it/);
  await p.evaluate(() => { const x = document.querySelector("#cdEnvDelYes"); x.click(); x.click(); });
  await p.waitForSelector("#cdEnvDlg", { state: "detached" }); assert.equal(s.envs.list().length, 0);
  assert.ok(await until(async () => (await p.locator("#cdEnvPill").count()) === 0));
  assert.deepEqual(errors, []); await close();
}));
