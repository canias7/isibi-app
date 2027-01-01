// BACKGROUND TASKS 1201d. Claude Code's changelog: "Added this session's scheduled tasks, /loop wakeups, the goal and this
// conversation's forks to /tasks; x stops one after asking" (Coder has no forks of a chat), "Changed the /tasks header and
// the footer's background count to one number covering shells, monitors, MCP calls, agents, workflows and scheduled tasks",
// and "Added an 'Earlier in this session' row to /tasks that lists finished subagents, so you can reopen one and message it
// even after it leaves the list or you restart".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, statSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import { earlierOf, seedEarlier, earlierView, EARLIER_MAX } from "../container/coder-agents.mjs";
import { earlierListOf } from "../src/coder-routes.mjs";
import { readEarlier, saveEarlier, earlierFileOf } from "../container/server.mjs";
import { screensDir } from "./shots.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/** The page's bgHTML, run on its own (`st`: the page's state). */
function bgHTMLWith(list, st = {}) {
  const start = page.indexOf("  const bgList = () =>");
  const end = page.indexOf("  // ONE'S OUTPUT, OPENED FROM ITS ROW");
  // eslint-disable-next-line no-new-func
  return new Function("S", "esc", "bgOutHTML", "call", "draw", "BG_OUT_POLL_MS", "GLOOPY", "note", "const UI_X = '<svg></svg>', GLS = () => false, wfLatest = () => ({ view: new Map() });\n" + page.match(/^  const sinceClock = .*$/m)[0] + "\n" + page.slice(start, end) + "\nreturn bgHTML();")({ background: list, ...st }, esc, () => "", async () => ({}), () => {}, 3000, false, () => {});
}
const P = { id: "p1" };
const SCHED = { chat: "p1", crons: [{ id: "c1", prompt: "check the deploy", humanSchedule: "Every 5 minutes", nextFireAt: Date.now() + 60000 }], wake: { at: Date.now() + 120000, reason: "keep checking CI" } };

// (OWNER, 2026-12-15, "Only one to six": the chat's scheduled prompts, loop wake-up and goal are parked: not in the
// Background window or its count. Their row builder and Stop are kept. bgwin-1215. Since 2026-12-15 every chat's are on
// the Schedule page, "From your chats": schedchats-1215.)
test("BG1201d-a the count no longer covers the chat's scheduled prompts, its loop wake-up and its goal (parked)", () => {
  assert.match(bgHTMLWith([], { project: P, chatSched: SCHED }), />0 running tasks</);
  assert.match(bgHTMLWith([{ id: "job1", desc: "dev", at: 1 }], { project: { ...P, goal: { condition: "tests pass", at: 1 } }, chatSched: SCHED }), />1 running task</);
  assert.match(bgHTMLWith([], { project: P, chatSched: { ...SCHED, chat: "other" } }), />0 running tasks</, "another chat's schedules are not counted");
});

test("BG1201d-b they are not in the Background window (parked)", () => {
  const html = bgHTMLWith([], { project: { ...P, goal: { condition: "tests pass", at: 1 } }, chatSched: SCHED, bgPanel: {}, bgShow: "all" });
  for (const w of ["Loop wake-up", "check the deploy", "keep checking CI", "tests pass", "Every 5 minutes", 'data-bg-kind="scheduled"']) assert.ok(!html.includes(w), w);
  assert.equal((html.match(/data-bg-x="/g) || []).length, 0);
  assert.ok(!html.includes("data-bg-stopall"), "Stop all stays for helpers and workflows only");
});

test("BG1201d-c their Stop that asks first is kept in the page, parked", () => {
  assert.match(page, /'<div class="cd-bgp-note">Stop this\? <button type="button" class="cd-bgp-link" data-bg-xyes="' \+ esc\(b\.id\) \+ '">Yes<\/button> <button type="button" class="cd-bgp-link" data-bg-xno="1">No<\/button><\/div>'/);
  assert.match(page, /async function stopSched\(rowId\)/);
  assert.match(page, /JSON\.stringify\(row\.sched === 'wake' \? \{ stopWake: true \} : \{ cancel: row\.cronId \}\)/);
  assert.match(page, /row\.sched === 'goal'\) \{ r = await goalAsk\(id, \{ clear: true \}\); if \(r && r\.status === 200/);
});

test("BG1201d-d Earlier in this session: listed in the panel with View transcript and Message, and a link when nothing runs", () => {
  const earlier = [{ id: "earlier-1", name: "", desc: "Find the bug", prompt: "look", status: "done" }, { id: "earlier-2", name: "rev", desc: "Review", status: "done" }];
  // (Since 2026-12-15: under Finished of Helpers in the Background window. bgwin-1215.)
  const html = bgHTMLWith([], { project: P, bgEarlier: earlier, bgEarlierFor: "p1", bgPanel: {}, bgShow: "finished" });
  assert.match(html, /data-bg-kind="helpers"[^>]*>[\s\S]*?<span class="cd-bgw-kname">Helpers<\/span><span class="cd-bgw-n some">2</);
  assert.ok(html.indexOf("earlier-2") < html.indexOf("earlier-1"), "newest first");
  assert.match(html, /data-bg-etr="earlier-1">View transcript/);
  assert.match(html, /data-bg-emsg="earlier-1">Message/);
  assert.ok(!html.includes("No finished helpers"));
  assert.match(bgHTMLWith([], { project: P, bgEarlier: earlier, bgEarlierFor: "p1" }), />0 running tasks</);
  assert.ok(!bgHTMLWith([], { project: P, bgEarlier: earlier, bgEarlierFor: "p9", bgPanel: {}, bgShow: "all" }).includes("earlier-1"), "another chat's are not shown");
  assert.match(page, /S\.draft = 'Send a message to helper ' \+ id \+ ': '/);
});

const agent = (id, extra = {}) => ({ id, name: "", type: "general-purpose", description: "task " + id, prompt: "do " + id, status: "done", messages: [{ role: "user", content: "do " + id }], sends: 0, model: "m", effort: "", toolNames: ["read"], def: null, depth: 1, mode: "auto", promise: Promise.resolve(), ...extra });

test("BG1201d-e earlierOf keeps the job's finished top-level agents as earlier-N, not running, stopped or nested ones", () => {
  const m = new Map([["agent-1", agent("agent-1")], ["agent-2", agent("agent-2", { status: "running" })], ["agent-3", agent("agent-3", { ownerStopped: true })], ["agent-4", agent("agent-4", { depth: 2 })], ["agent-5", agent("agent-5", { status: "error" })]]);
  const out = earlierOf(m, [], 100);
  assert.deepEqual(out.map((x) => x.id), ["earlier-1", "earlier-2"]);
  assert.equal(out[1].description, "task agent-5");
  assert.equal(out[0].promise, undefined, "plain data");
  assert.doesNotThrow(() => JSON.stringify(out));
  const again = earlierOf(new Map([["agent-1", agent("agent-1")]]), out, 200);
  assert.deepEqual(again.map((x) => x.id), ["earlier-1", "earlier-2", "earlier-3"], "numbered after the highest kept");
});

test("BG1201d-f the next job's map is seeded with them, so send_message finds one by id or name; a resumed one keeps its id", () => {
  const kept = earlierOf(new Map([["agent-1", agent("agent-1", { name: "finder" })]]), []);
  const m = new Map();
  assert.equal(seedEarlier(m, kept), 1);
  const a = m.get("earlier-1");
  assert.equal(a.status, "done");
  assert.equal([...m.values()].find((x) => x.name === "finder"), a);
  a.messages = [...a.messages, { role: "user", content: "more" }];
  a.sends = 1;
  const after = earlierOf(m, kept);
  assert.equal(after.length, 1);
  assert.equal(after[0].messages.length, 2);
  // (A new agent in that job numbers after the seeded ones: no clash with earlier-N.)
  assert.equal("agent-" + (m.size + 1), "agent-2");
  const agentSrc = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(agentSrc, /if \(earlier && typeof earlier === "object"\) \{ seedEarlier\(agentsStarted, earlier\.list\); earlier\.agents = agentsStarted; \}/);
});

test("BG1201d-g at most EARLIER_MAX kept; the page's view has no messages", () => {
  const m = new Map(Array.from({ length: 25 }, (_, i) => ["agent-" + (i + 1), agent("agent-" + (i + 1))]));
  const out = earlierOf(m, []);
  assert.equal(out.length, EARLIER_MAX);
  assert.equal(out[0].id, "earlier-6");
  const v = earlierView(out);
  assert.equal(v[0].messages, undefined);
  assert.deepEqual(Object.keys(v[0]).sort(), ["agentId", "desc", "endedAt", "id", "name", "prompt", "status", "type"]);
  assert.deepEqual(earlierListOf([...v, { id: "agent-1" }, null, { id: "earlier-x" }]).length, 20, "the Worker keeps only earlier-N rows");
});

test("BG1201d-h kept on disk with the chat: saved at a turn's end, read after a restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bg1201d-"));
  try {
    const file = earlierFileOf(dir, "proj1");
    assert.deepEqual(readEarlier(file, "proj1"), []);
    const box = { list: [], agents: new Map([["agent-1", agent("agent-1")]]) };
    const saved = await saveEarlier(file, "proj1", box);
    assert.equal(saved[0].id, "earlier-1");
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).map((x) => x.id), ["earlier-1"]);
    assert.deepEqual(readEarlier(file, "proj1").map((x) => x.id), ["earlier-1"]);
    assert.deepEqual(readEarlier(earlierFileOf(dir, "proj2"), "proj2"), [], "only the file, for a chat this machine has no map of");
    const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
    assert.match(server, /runCoder\(turnDeps, \{ (?:\.\.\.\(ownFiles \? \{ skillsRoot: ownFiles\.store\.root \} : \{\}\), )?(?:cloudModes: [^,]+, )?(?:parts: LOCAL \? body\.parts : null, )?earlier: earlierBox,/);
    assert.match(server, /if \(earlierBox\) await saveEarlier\(earlierFileOf\(memRoot, project\), project, earlierBox\)/);
    assert.match(server, /earlier: earlierView\(readEarlier\(earlierFileOf\(memRoot, project\), project\)\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── THE PAGE IN A BROWSER (screenshots: docs/screens/background-1201d-*.png) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = screensDir(); // (docs/screens only with UPDATE_SCREENS=1: test/shots.mjs)

test("BG1201d-i the page: the count without the parked scheduled rows, earlier helpers under Finished, View transcript and Message", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, goal: { condition: "all tests pass", at: at - 300000 } };
  const posts = [];
  const earlier = [{ id: "earlier-1", name: "", type: "Explore", desc: "Find the payment bug", prompt: "Look through src/pay for the rounding bug", status: "done", endedAt: at - 600000 }, { id: "earlier-2", name: "rev", type: "general-purpose", desc: "Review the TODOs", prompt: "Find the TODOs", status: "done", endedAt: at - 60000 }];
  const sched = { ok: true, crons: [{ id: "c-7", prompt: "check the deploy and tell me if it failed", humanSchedule: "Every 10 minutes", nextFireAt: at + 300000 }], wake: { at: at + 240000, reason: "keep checking the CI run" }, triggers: [] };
  let cancelled = false;
  const api = (m, p) => ({
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project] },
    "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "Fix the payment bug", at }, { type: "text", text: "Done.", at }], queue: [] },
    "GET /api/coder/settings": { prefs: {} },
    "GET /api/coder/schedules": cancelled ? { ...sched, crons: [] } : sched,
    "POST /api/coder/schedules": { ...sched, crons: [] },
    "GET /api/coder/projects/c1/background": { ok: true, background: [], finished: [], earlier, project },
    "POST /api/coder/projects/c1/background": { ok: true, background: [], untold: 0, project },
  }[m + " " + p] || {});
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) { if (m !== "GET") { const b = route.request().postData() || ""; posts.push(m + " " + u.pathname + u.search + " " + b); if (b.includes('"cancel"')) cancelled = true; } return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname)) }); }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    mkdirSync(SHOTS, { recursive: true });
    const shot = (n) => page.screenshot({ path: path.join(SHOTS, "background-1201d-" + n + ".png") });
    // (Since 2026-12-15 the chat's scheduled prompts, wake-up and goal are parked: not counted, not in the Background window;
    // the earlier helpers are under Finished of Helpers. bgwin-1215.)
    await page.waitForFunction(() => /0 running tasks/.test(document.body.textContent), null, { timeout: 15000 });
    await shot("count");
    await page.click(".cd-bglink");
    await page.waitForSelector(".cd-bgw-win");
    assert.equal(await page.getAttribute(".cd-bgw-kind.on", "data-bg-kind"), "helpers");
    await page.waitForTimeout(300);
    const body = await page.textContent(".cd-bgp");
    for (const w of ["Loop wake-up", "Every 10 minutes", "keep checking the CI run", "all tests pass"]) assert.ok(!body.includes(w), w);
    await shot("panel");
    await page.click('[data-bg-kind="helpers"]');
    await page.click("[data-bg-showmenu]");
    await page.click('[data-bg-show="finished"]');
    await page.waitForFunction(() => /Review the TODOs/.test(document.querySelector(".cd-bgw-list").textContent));
    await page.click('[data-bg-etr="earlier-1"]');
    await page.waitForSelector(".hc-win .hc-t");
    assert.ok((await page.textContent(".hc-log")).includes("rounding bug"));
    await shot("earlier-transcript");
    await page.click("[data-bg-back]");
    await page.click('[data-bg-emsg="earlier-2"]');
    assert.equal(await page.inputValue("#cdIn"), "Send a message to helper earlier-2: ");
    await shot("message");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
