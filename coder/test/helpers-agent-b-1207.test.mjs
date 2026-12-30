// THE AGENT TOOL, THE OWNER'S ITEM-BY-ITEM REVIEW OF 2026-12-07 (helper b). The model is stubbed: no paid call is made.
// 1. (rows 62/64) A helper Coder waits for can be moved to the background: "Run in background" on its step, or Ctrl+B. The
//    reference: "To keep working while Claude waits, press Ctrl+B ... or click Run in background"; "Claude stops waiting and
//    continues the turn. The ... subagent keeps running as a background task that notifies Claude when done".
// 2. (row 71, the owner's variant) Reminders to check on running background helpers: on, every 10 minutes by default, Settings
//    "Check on running helpers every" 5 min / 10 min / 30 min / 1 hour (the reference's CLAUDE_CODE_WORKER_CHECKIN_SCHEDULE).
// 3. (row 99) /doctor reports two helper types with one name in the same folder, and which one is used.
// 4. (row 100) /context lists the custom helper types and where each loaded from (Project, Personal, Plugin).
// 5. (row 65) Ctrl+X Ctrl+K stops all running background helpers: "Press twice within 3 seconds to confirm".
//
//   AGENTB_SHOTS=<folder> node --test test/helpers-agent-b-1207.test.mjs   saves the 2x screenshots
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const S = await import("../container/server.mjs");
const R = await import("../src/coder-routes.mjs");
const L = await import("../container/coder-local.mjs");

const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ROOT = "/data/coder/projects/agentb-t";
const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
const base = (send, extra = {}) => ({ send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "agentb-t", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", ...extra });
const opts = (text, more = {}) => ({ text, mode: "auto", rules: { allow: [], ask: [], deny: [] }, ...more });
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");

// ── 1. MOVING A HELPER CODER WAITS FOR ──────────────────────────────────────────────────────────────────────────────────
test("AB1 a helper the chat waits for is movable; the person's move frees the turn and the helper goes on in the background", async () => {
  let release, registered;
  const gate = new Promise((r) => { release = r; });
  const moverReady = new Promise((r) => { registered = r; });
  let mainN = 0, mover = null, dropped = false;
  const events = [];
  const send = async (req) => {
    if (isSub(req)) { await gate; return say("Found it in src/a.js."); }
    mainN++;
    return mainN === 1 ? say("", [call("agent", { run_in_background: false, description: "Search the docs", prompt: "Where is a?", subagent_type: "Explore" }, "a1")]) : say("It runs in the background now.");
  };
  let handed = null;
  const run = A.runCoder(base(send, { emit: (e) => events.push(e), helpersAfter: (list) => { handed = list; }, agentMove: (id, fn) => { assert.equal(id, "a1"); mover = fn; registered(); return () => { dropped = true; }; } }), opts("find a"));
  await moverReady;
  const step = events.find((e) => e.type === "bash" && e.id === "a1");
  assert.equal(step.movable, true, "its step says it can move");
  assert.equal(mover(), true);
  const r = await run;
  assert.equal(r.status, "done");
  assert.equal(mainN, 2, "the turn went on without the helper's answer");
  assert.equal(dropped, true, "the way to move it is taken back");
  const ans = r.messages.find((m) => m.role === "tool" && m.tool_call_id === "a1");
  assert.match(String(ans.content), /Async agent launched successfully/);
  assert.ok(Array.isArray(handed) && handed.length === 1 && /^a[0-9a-f]{16}$/.test(handed[0].id), "kept as a background helper");
  release();
  await handed[0].b.promise;
});

test("AB2 nothing to move: a helper started in the background, a subagent's own, or background tasks off", async () => {
  for (const [args, extra, o] of [[{ description: "Look", prompt: "Look", subagent_type: "Explore" }, {}, {}], [{ run_in_background: false, description: "Look", prompt: "Look", subagent_type: "Explore" }, {}, { noBg: true }]]) {
    let mainN = 0, asked = 0;
    const events = [];
    const send = async (req) => { if (isSub(req)) return say("ok"); mainN++; return mainN === 1 ? say("", [call("agent", args, "a1")]) : say("done"); };
    await A.runCoder(base(send, { emit: (e) => events.push(e), helpersAfter: () => {}, agentMove: () => { asked++; return () => {}; }, ...extra }), opts("look", o));
    assert.equal(asked, 0);
    assert.equal(events.find((e) => e.type === "bash" && e.id === "a1").movable, undefined);
  }
});

test("AB3 the machine: /bgmove takes a helper by its step's id, else the command first; the page and the Worker pass it on", () => {
  assert.ok(SERVER.includes('agentMove: (id, fn) => { const m = (t.agentMovers = t.agentMovers instanceof Map ? t.agentMovers : new Map()); m.set(String(id), fn);'));
  assert.ok(SERVER.includes('const moved = !!(t && t.running && (want ? typeof agentFn === "function" && agentFn() : (typeof t.movable === "function" && t.movable()) || (typeof agentFn === "function" && agentFn())));'));
  assert.ok(PAGE.includes("bgPost(p, { move: true, ...(b.dataset.bgAgent ? { agent: b.dataset.bgAgent } : {}) })"));
  assert.ok(PAGE.includes("localCall('POST', '/bgmove', { project: p.id, ...(typeof b.agent === 'string' ? { agent: b.agent } : {}) }, p.id)"));
  assert.ok(PAGE.includes("state === 'run' && e.tool === 'agent' && e.movable === true && S.running ? '<button type=\"button\" class=\"cd-bgmove\" data-bg-move=\"1\" data-bg-agent=\""));
});

// ── 2. REMINDERS TO CHECK ON RUNNING HELPERS ────────────────────────────────────────────────────────────────────────────
test("AB4 helperCheckin: due only while helpers run, every interval, the clock reset when none run; 10 minutes unless set", () => {
  assert.deepEqual(G.CHECKIN_MIN, [5, 10, 30, 60]);
  assert.equal(G.checkinMsOf(undefined), 600_000);
  assert.equal(G.checkinMsOf(30), 1_800_000);
  assert.equal(G.checkinMsOf(7), 600_000);
  const clock = { since: 0 }, t0 = 1_000_000_000;
  assert.equal(G.helperCheckin(clock, [], t0, 600_000), "", "none running: none");
  const run = [{ id: "agent-1", desc: "Search the docs", at: t0 }];
  assert.equal(G.helperCheckin(clock, run, t0 + 60_000, 600_000), "", "not due yet");
  assert.equal(clock.since, t0, "counted from when it started");
  const note = G.helperCheckin(clock, run, t0 + 600_000, 600_000);
  assert.match(note, /^<system-reminder>\nA reminder to check on your helpers still running in the background:\n- agent-1: Search the docs \(running for 10 min\)/);
  assert.match(note, /keep waiting: you are told automatically when each finishes, so do not sleep or poll/);
  assert.match(note, /stop it with stop_job/);
  assert.equal(G.helperCheckin(clock, run, t0 + 900_000, 600_000), "", "the next one an interval later");
  assert.ok(G.helperCheckin(clock, run, t0 + 1_200_000, 600_000));
  assert.equal(G.helperCheckin(clock, [], t0 + 1_300_000, 600_000), "");
  assert.equal(clock.since, 0, "idle: the clock starts again");
});

test("AB5 the chat's loop adds a due reminder to its next request; never one with none running; never a turn of its own", async () => {
  const t0 = Date.now();
  let seen = "";
  const hc = { clock: { since: t0 - 11 * 60_000 }, everyMs: 600_000, running: () => [{ id: "agent-4", desc: "Run the slow tests", at: t0 - 11 * 60_000 }] };
  const r = await A.runCoder(base(async (req) => { seen = JSON.stringify(req.messages); return say("ok"); }, { helperCheckin: hc }), opts("what next?"));
  assert.equal(r.status, "done");
  assert.match(seen, /A reminder to check on your helpers still running in the background:\\n- agent-4: Run the slow tests/);
  let seen2 = "";
  await A.runCoder(base(async (req) => { seen2 = JSON.stringify(req.messages); return say("ok"); }, { helperCheckin: { clock: { since: t0 - 3_600_000 }, everyMs: 600_000, running: () => [] } }), opts("hi"));
  assert.doesNotMatch(seen2, /A reminder to check on your helpers/);
  // (The machine gives it the chat's clock, the Settings' interval and the helpers earlier turns left running; Gloopy none.)
  assert.ok(SERVER.includes('...(gloopy ? {} : { helperCheckin: { clock: (t.checkin = t.checkin && typeof t.checkin === "object" ? t.checkin : { since: 0 }), everyMs: checkinMsOf(PREFS.checkinMin), running: () => [...HELPERS.values()].filter((r) => r.project === project && !r.end).map((r) => ({ id: r.id, desc: r.desc, at: r.at })) } }),'));
});

test("AB6 the setting: 10 minutes by default, 5/10/30/60 only, kept on the account and carried to a local turn", () => {
  assert.equal(R.prefsOf({}).checkinMin, 10);
  assert.equal(R.prefsOf({ checkinMin: 30 }).checkinMin, 30);
  assert.equal(R.prefsOf({ checkinMin: 0 }).checkinMin, 10, "no off");
  assert.match(R.prefsChange({}, { checkinMin: 0 }).error, /every 5, 10, 30, 60 minutes/);
  assert.equal(R.prefsChange({}, { checkinMin: 60 }).prefs.checkinMin, 60);
  assert.equal(R.machinePrefs({ checkinMin: 5 }).checkinMin, 5);
  assert.equal(L.withAccount({ prefs: { checkinMin: 30 } }).prefs.checkinMin, 30);
  assert.equal(L.withAccount({ prefs: { checkinMin: 7 } }).prefs.checkinMin, undefined);
  assert.equal(S.prefsIn({}).checkinMin, 10);
  assert.equal(S.prefsIn({ checkinMin: 60 }).checkinMin, 60);
});

// ── 3. /doctor: TWO HELPER TYPES WITH ONE NAME ──────────────────────────────────────────────────────────────────────────
const MARK = G.AGENT_FILES_MARK;
const agentFile = (file, name) => MARK + file + "\n---\nname: " + name + "\ndescription: Does " + name + "\n---\nDo it.";
test("AB7 duplicateAgentNames: two files in one helper folder (subfolders too) with one name; the first read is used", () => {
  const files = G.agentFilesOf([agentFile(".coder/agents/a-review.md", "reviewer"), agentFile(".coder/agents/team/review.md", "reviewer"), agentFile(".coder/agents/test.md", "tester"), agentFile("/Users/ana/.coder/agents/tester.md", "tester")].join("\n"));
  const d = G.duplicateAgentNames(files);
  assert.deepEqual(d, [{ name: "reviewer", dir: ".coder/agents", files: [".coder/agents/a-review.md", ".coder/agents/team/review.md"], used: ".coder/agents/a-review.md" }], "a project and a personal one with one name are not in the same folder");
  assert.equal(G.duplicateAgentWords(d), "Two helper types are named “reviewer” in .coder/agents/: .coder/agents/a-review.md, .coder/agents/team/review.md. Coder uses .coder/agents/a-review.md and ignores the other. Rename or remove all but one.");
  assert.equal(G.duplicateAgentWords([]), "");
});

test("AB8 /doctor's turn: the duplicates shown as a warning and given to Coder for its report", async () => {
  const out = [agentFile(".coder/agents/a.md", "fixer"), agentFile(".coder/agents/b.md", "fixer")].join("\n");
  const events = [];
  let seen = "";
  const exec = async (o) => ({ code: 0, output: o && typeof o.command === "string" && o.command.includes(MARK) ? out : "" });
  await A.runCoder(base(async (req) => { seen = JSON.stringify(req.messages); return say("Report."); }, { exec, emit: (e) => events.push(e) }), opts(R.DOCTOR_TEXT));
  const w = events.find((e) => e.type === "note" && !e.warn && /named “fixer”/.test(e.text));
  assert.ok(w, JSON.stringify(events.filter((e) => e.type === "note")));
  assert.match(seen, /share a name in the same folder, so only one of each loads/);
  assert.match(seen, /Coder uses .coder\/agents\/a.md/);
  // (Not on another message.)
  const ev2 = [];
  await A.runCoder(base(async () => say("hi"), { exec, emit: (e) => ev2.push(e) }), opts("hello"));
  assert.equal(ev2.some((e) => e.type === "note" && /named “fixer”/.test(String(e.text))), false);
});

// ── 4. /context and 5. Ctrl+X Ctrl+K: in the page's code ───────────────────────────────────────────────────────────────
test("AB9 the page: /context's custom helpers by source; Ctrl+X Ctrl+K asks first; /help lists it; no reference names written", () => {
  assert.ok(PAGE.includes("const helperSource = (a) => (a.from === 'plugin' ? 'Plugin' : a.from === 'user' ? 'Personal' : a.from === 'added' ? 'Project' : /^(\\/|~|[A-Za-z]:[\\\\/])/.test(String(a.file || '')) ? 'Personal' : 'Project');"));
  assert.ok(PAGE.includes("const KILL_CONFIRM_MS = 3000, CHORD_MS = 1500;"));
  assert.ok(PAGE.includes("['Ctrl+X Ctrl+K', 'Stop all running background helpers and replies to page comments (press twice within 3 seconds)']"));
  const mine = PAGE.slice(PAGE.indexOf("  // CTRL+X THEN CTRL+K"), PAGE.indexOf("  document.addEventListener('keydown', (e) => { if (e.ctrlKey && !e.altKey && !e.metaKey && e.key === ']'"));
  const ctx = PAGE.slice(PAGE.indexOf("  const helperSource = "), PAGE.indexOf("  function contextCmd() {"));
  for (const s of [mine, ctx]) assert.equal(/Claude|Anthropic|\.coder/.test(s), false);
});

// ── IN A BROWSER ─────────────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.AGENTB_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const ORIGIN = "https://gofarther.test";

async function openChat(browser, { project, events, background = [], state = null, settings = { prefs: {} }, clock = false }) {
  const posts = [];
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  let bg = background;
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const body = route.request().postData() || "";
      if (m !== "GET") posts.push(m + " " + u.pathname + " " + body);
      const p = u.pathname;
      let data = {};
      if (p === "/api/coder/github") data = { connected: true, login: "ana" };
      else if (p === "/api/coder/projects") data = { projects: [project] };
      else if (p === "/api/coder/projects/c1") data = { project, events, queue: [] };
      else if (p === "/api/coder/settings") data = m === "POST" ? { prefs: { ...settings.prefs, ...((JSON.parse(body || "{}").prefs) || {}) } } : settings;
      else if (p === "/api/coder/projects/c1/state") data = state ? state() : { running: project.status === "running", events: [], next: events.length, project, queue: [] };
      else if (p === "/api/coder/projects/c1/background") {
        if (m === "POST") { const b = JSON.parse(body || "{}"); if (b.id) bg = bg.filter((x) => x.id !== b.id); data = b.move ? { ok: true, moved: true } : { ok: true, background: bg, untold: 1, project }; }
        else data = { ok: true, background: bg, finished: [], project };
      }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(data) });
    }
    const file = path.join(PUB, u.pathname === "/" || !path.extname(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  // (clock: the page's own clock and timers are the test's to move, so a wait of 3 seconds is exact and takes no time. It runs
  // as usual until the test stops it.)
  if (clock) await page.clock.install();
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  return { page, posts, errors };
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };

test("AB10 browser: a helper Coder waits for shows Run in background; clicking it, and Ctrl+B, ask the machine to move that helper", skip, async () => {
  const at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "running", mode: "auto", turn: 1, at };
  const events = [{ type: "user", text: "Find where the prices are rounded", at }, { type: "bash", id: "call-1", tool: "agent", verb: "Started an agent", command: "Find the rounding code", movable: true, at }];
  const browser = await chromium.launch();
  try {
    const { page, posts, errors } = await openChat(browser, { project, events });
    const btn = page.locator('[data-bg-agent="call-1"]');
    // (Since 2026-12-29 it stands at the foot of the opened step; closed, Ctrl+B still presses it.)
    await btn.waitFor({ state: "attached" }); assert.equal(await btn.isVisible(), false);
    await page.keyboard.press("Control+b"); await page.waitForFunction(() => document.querySelector('[data-bg-agent="call-1"]').disabled);
    assert.equal(posts.filter((p) => p.includes('"agent":"call-1"')).length, 1, "Ctrl+B on the closed line"); posts.length = 0;
    // (Pressed once, it stays pressed for its step, also over redraws: bg-window-1230 BW12. Let go here, as after a while.)
    const again = () => page.evaluate(() => { window.CoderView._state.bgMoving = ""; }); await again();
    await page.click(".tl-live"); await page.click(".tl-row.is-run .tl-rh"); await page.locator(".tl-foot [data-bg-agent]").waitFor();
    assert.match(await page.locator(".tl-foot").innerText(), /^Running · \d+s\s+Run in background$/, "how long it has run stands beside the button");
    await shot(page, "helper-run-in-background");
    await page.click(".tl-foot [data-bg-agent]");
    await page.waitForFunction(() => (document.querySelector('.tl-foot [data-bg-agent="call-1"]') || {}).disabled);
    assert.ok(posts.some((p) => p.startsWith("POST /api/coder/projects/c1/background") && p.includes('"move":true') && p.includes('"agent":"call-1"')), posts.join("\n"));
    // Ctrl+B presses the same button (once it is ready again after a redraw).
    const before = posts.length; await again();
    await page.evaluate(() => { const b = document.querySelector('[data-bg-agent="call-1"]'); if (b) { b.disabled = false; b.textContent = 'Run in background'; } });
    await page.keyboard.press("Control+b");
    await page.waitForFunction(() => document.querySelector('[data-bg-agent="call-1"]').disabled);
    assert.ok(posts.slice(before).some((p) => p.includes('"agent":"call-1"')));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AB11 browser: Settings' Check on running helpers every, 10 min by default, saves the choice", skip, async () => {
  const at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  const browser = await chromium.launch();
  try {
    const { page, posts, errors } = await openChat(browser, { project, events: [{ type: "user", text: "hi", at }, { type: "text", text: "Hello.", at }], settings: { prefs: { checkinMin: 10 } } });
    await page.waitForSelector("#cdIn");
    await page.fill("#cdIn", "/config");
    await page.keyboard.press("Enter");
    const sel = page.locator("#cdSetCheckin");
    await sel.waitFor();
    assert.equal(await sel.inputValue(), "10");
    assert.deepEqual(await sel.locator("option").allTextContents(), ["5 min", "10 min (default)", "30 min", "1 hour"]);
    await sel.scrollIntoViewIfNeeded();
    await shot(page, "settings-check-on-helpers");
    await sel.selectOption("30");
    await page.waitForFunction(() => /Saved/.test((document.querySelector(".cd-settings") || {}).textContent || ""));
    assert.ok(posts.some((p) => p.startsWith("POST /api/coder/settings") && p.includes('"checkinMin":30')), posts.join("\n"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AB12 browser: /context lists the custom helpers by source; /doctor's warning shows as a warning line", skip, async () => {
  const at = Date.now();
  const context = { model: "grok-4", window: 256000, used: 30000, free: 200000, buffer: 26000, parts: [{ name: "System prompt", tokens: 8000 }, { name: "System tools", tokens: 12000 }, { name: "Messages", tokens: 10000 }], memory: [] };
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, context };
  const dup = "Two helper types are named “reviewer” in .coder/agents/: .coder/agents/a-review.md, .coder/agents/team/review.md. Coder uses .coder/agents/a-review.md and ignores the other. Rename or remove all but one.";
  const events = [{ type: "user", text: "Run a setup checkup", at }, { type: "agents", list: [{ name: "reviewer", description: "Reviews", from: "repo", file: ".coder/agents/a-review.md" }, { name: "notes", description: "Takes notes", from: "repo", file: "/Users/ana/.coder/agents/notes.md" }, { name: "shop:deploy", description: "Deploys", from: "plugin" }], at }, { type: "note", text: dup, at }, { type: "text", text: "Here is the checkup.", at }];
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser, { project, events });
    const warn = page.locator(".cd-localnote:not(.cd-note-warn)", { hasText: "named “reviewer”" });
    await warn.waitFor();
    await shot(page, "doctor-duplicate-warning");
    await page.fill("#cdIn", "/context");
    await page.keyboard.press("Enter");
    const list = page.locator(".cd-ctx-agents");
    await list.waitFor();
    assert.deepEqual(await list.locator("li").allTextContents(), ["└ reviewer · Project", "└ notes · Personal", "└ shop:deploy · Plugin"]);
    await list.scrollIntoViewIfNeeded();
    await shot(page, "context-custom-helpers");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AB13 browser: Ctrl+X Ctrl+K once says what it will stop; again within 3 seconds stops every running helper", skip, async () => {
  // WHY THIS TEST USED TO FAIL NOW AND THEN (2026-12-14; it failed three live deploys, each time after about 33.6 seconds). The
  // page had the fault, not the test: the "Press … again" line was not part of the chat's markup, so any redraw took it off the
  // page, while the first chord still counted for its 3 seconds. A chat that has just opened loads its schedules and redraws,
  // and when that landed just after the first chord, the line was gone: the test took that for the 3 seconds having run out,
  // pressed again, the page stopped the helpers at once, and the test waited 30 seconds for a question that never came. The
  // page now keeps the line through a redraw (keyHintKept). The test checks that, and moves the page's clock itself, so
  // "within 3 seconds" and "after 3 seconds" are exact however slow the machine is. Nothing is pressed again "until it works".
  const at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  const background = [{ id: "h1", desc: "Check the payment tests", helper: "agent", at: at - 120000 }, { id: "h2", desc: "Review the TODOs", helper: "agent", at: at - 60000 }, { id: "job1", desc: "npm run dev", at }];
  const ASK = "Press Ctrl+X Ctrl+K again to stop 2 running background helpers and Coder’s replies to page comments in this chat.";
  const browser = await chromium.launch();
  try {
    const { page, posts, errors } = await openChat(browser, { project, events: [{ type: "user", text: "hi", at }, { type: "text", text: "Two helpers are working.", at }], background, clock: true });
    const hint = page.locator(".cd-keyhint");
    const hintText = () => page.evaluate(() => (document.querySelector(".cd-keyhint") || {}).textContent || "");
    const stopsSent = () => posts.filter((p) => p.includes('"id":"h')).length;
    const chord = async () => { await page.keyboard.press("Control+x"); await page.keyboard.press("Control+k"); };
    // The chat is drawn with its background tasks, so the chord has something to stop and the page is listening.
    await page.locator(".cd-bglink", { hasText: "3 running tasks" }).waitFor();
    // From here the page's time moves only when the test moves it.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    // 1. The first chord asks, and stops nothing.
    await chord();
    await hint.waitFor();
    assert.equal(await hintText(), ASK);
    assert.equal(stopsSent(), 0, "nothing stopped on the first press");
    await shot(page, "ctrl-x-ctrl-k-confirm");
    // 2. The line stays through redraws: opening the background tasks panel redraws the chat, and so does closing it.
    await page.evaluate(() => { document.querySelector(".cd-keyhint").dataset.same = "1"; });
    await page.locator(".cd-bglink").click();
    await page.locator("[data-bg-stopall]").first().waitFor();
    assert.equal(await hint.count(), 1, "the line is still there after a redraw");
    assert.equal(await hint.getAttribute("data-same"), "1", "and it is the same line, not a new one");
    assert.equal(await hintText(), ASK);
    // 3. Just under 3 seconds later the line is still there; just past 3 seconds it is gone, and the first chord no longer counts:
    //    the next chord asks again and stops nothing.
    await page.clock.runFor(2900);
    assert.equal(await hint.count(), 1, "still asking at 2.9 seconds");
    await page.clock.runFor(200);
    await hint.waitFor({ state: "detached" });
    await chord();
    await hint.waitFor();
    assert.equal(await hintText(), ASK, "past 3 seconds the chord asks again");
    assert.equal(stopsSent(), 0, "an asking press stops nothing");
    // 4. The second chord 2.9 seconds after the question stops the two helpers, and only them.
    await page.clock.runFor(2900);
    assert.equal(await hintText(), ASK);
    await chord();
    await page.waitForFunction(() => /^Stopped 2 running background helpers/.test((document.querySelector(".cd-keyhint") || {}).textContent || ""));
    await page.waitForFunction(() => !/running task/.test(document.body.textContent) || /1 running task/.test(document.body.textContent));
    const stops = posts.filter((p) => p.startsWith("POST /api/coder/projects/c1/background"));
    assert.ok(stops.some((p) => p.includes('"id":"h1"')) && stops.some((p) => p.includes('"id":"h2"')), stops.join("\n"));
    assert.equal(stops.some((p) => p.includes('"id":"job1"')), false, "a shell keeps running");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
