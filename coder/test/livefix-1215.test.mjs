// LIVE FIXES OF 2026-12-15 (found trying the desktop app live):
//   LF1 the Background window's running helper showed its model as an id, "grok-4.7 · low": now "Grok 4.7 · Low", as the
//       composer's model button (one label function for both).
//   LF2 a finished helper kept from earlier showed "general-purpose  earlier-1  Ended": the machine's key is no longer shown.
//   LF3 the chat's line when a background helper ends read "Background agent aa4396… finished.": now its description,
//       Background helper “List folder files” finished.; Coder's own notification still carries the id.
//   LF4 the empty message box in a narrow chat (split view, about 450px) showed scroll arrows for its wrapped placeholder: the
//       box grows to fit it, and an empty box never scrolls.
//   LF5 /debug named only the transcript's folder, so Coder walked ~/.coder/projects until find timed out: the skill now has
//       the chat's exact transcript file, and says not to search that folder.
// No model call is made: the model is stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync, mkdtempSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const A = await import("../container/coder-agent.mjs");
const S = await import("../container/server.mjs");
const MS = await import("../container/coder-more-skills.mjs");
const SK = await import("../container/coder-skills.mjs");

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const dark = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const VENDOR = /(?<!\.)claude|anthropic/i;

/** The page's model label functions, run on their own. */
function labels(models) {
  const s = page.indexOf("  const EFFORT_NAME = {"), e = page.indexOf("  async function loadSettings()");
  // eslint-disable-next-line no-new-func
  return new Function("MODELS", page.slice(s, e) + "\nreturn { modelNameOf, modelEffortLabel };")(models);
}
/** The page's bgHTML, run on its own (as bgwin-1215's test does). */
function bgHTMLWith(list, st = {}) {
  const start = page.indexOf("  const bgList = () =>");
  const end = page.indexOf("  // ONE'S OUTPUT, OPENED FROM ITS ROW");
  const L = labels([{ id: "grok-4.7", name: "Grok 4.7", efforts: ["low", "medium", "high", "xhigh"], effort: "low" }]);
  // eslint-disable-next-line no-new-func
  return new Function("S", "esc", "bgOutHTML", "call", "draw", "BG_OUT_POLL_MS", "GLOOPY", "note", "modelEffortLabel", "const UI_X = '<svg></svg>', GLS = () => false, wfLatest = () => ({ view: new Map() });\n" + page.match(/^  const sinceClock = .*$/m)[0] + "\n" + page.slice(start, end) + "\nreturn bgHTML();")({ background: list, ...st }, esc, () => "", async () => ({}), () => {}, 3000, false, () => {}, L.modelEffortLabel);
}
const P = { id: "p1" };

test("LF1 a helper's model and effort as the composer shows them: Grok 4.7 · Low; one function for both", () => {
  const L = labels([{ id: "grok-4.7", name: "Grok 4.7", efforts: ["low"], effort: "low" }]);
  assert.equal(L.modelEffortLabel("grok-4.7", "low"), "Grok 4.7 · Low");
  assert.equal(L.modelEffortLabel("grok-4.7", "xhigh"), "Grok 4.7 · Extra high");
  assert.equal(L.modelEffortLabel("grok-4.7", ""), "Grok 4.7");
  assert.equal(L.modelEffortLabel("grok-5-fast", "turbo"), "Grok 5 Fast · Turbo", "a model the list doesn't have: its id tidied");
  const html = bgHTMLWith([{ id: "h1", helper: "agent", agentType: "general-purpose", desc: "List folder files", model: "grok-4.7", effort: "low", at: Date.now() }], { project: P, bgPanel: {} });
  assert.match(html, /<span class="cd-bgp-type">Grok 4\.7 · Low<\/span>/);
  assert.doesNotMatch(html, /grok-4\.7|· low/);
  // (The composer's button uses the same function.)
  assert.match(page, /aria-label="Model and effort: ' \+ esc\(modelEffortLabel\(m\.id, eff\)\)/, "the button's name read out loud; its own words have no dot since 2026-12-30");
  assert.match(page, /esc\(modelEffortLabel\(b\.model, b\.effort\)\)/);
});

test("LF2 a finished helper kept from earlier: its description and type, never its key earlier-N", () => {
  const earlier = [{ id: "earlier-1", name: "", type: "general-purpose", desc: "List folder files", prompt: "List the files", status: "failed", endedAt: 1 }];
  const html = bgHTMLWith([], { project: P, bgPanel: {}, bgShow: "finished", bgEarlier: earlier, bgEarlierFor: "p1" });
  const shown = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  assert.match(shown, /List folder files general-purpose Failed/); // (it failed: "Ended" until 2026-12-30)
  assert.doesNotMatch(shown, /earlier-1/, "the key only in the buttons' data");
  assert.match(html, /data-bg-etr="earlier-1"/);
  // (Named: name · description; with neither, the prompt's first line; a name alone stands.)
  const named = bgHTMLWith([], { project: P, bgPanel: {}, bgShow: "finished", bgEarlier: [{ ...earlier[0], name: "lister" }], bgEarlierFor: "p1" });
  assert.match(named, /cd-bgp-name" data-tip="List folder files">lister · List folder files</);
  const bare = bgHTMLWith([], { project: P, bgPanel: {}, bgShow: "finished", bgEarlier: [{ ...earlier[0], desc: "" }], bgEarlierFor: "p1" });
  assert.match(bare, /cd-bgp-name" data-tip="List the files">List the files</);
  const nameOnly = bgHTMLWith([], { project: P, bgPanel: {}, bgShow: "finished", bgEarlier: [{ ...earlier[0], desc: "", name: "lister" }], bgEarlierFor: "p1" });
  assert.match(nameOnly, />lister</);
  assert.doesNotMatch(nameOnly.replace(/<[^>]*>/g, " "), /earlier-1/);
});

test("LF3 the chat's line when a background helper ends: its description, never its id; Coder's notification keeps the id", async () => {
  assert.equal(A.bgDoneLine("agent", "List folder files", "ok"), "Background helper “List folder files” finished.");
  assert.equal(A.bgDoneLine("agent", "List folder files", "killed"), "Background helper “List folder files” was stopped.");
  assert.equal(A.bgDoneLine("agent", "", "failed"), "A background helper failed.");
  assert.equal(A.bgDoneLine("workflow", "", "ok"), "A background workflow finished.");
  // End to end: a helper that finishes after the turn, kept by the machine, told in a later turn.
  let release;
  const gate = new Promise((r) => { release = r; });
  let mainN = 0;
  const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
  const send = async (req) => {
    if (isSub(req)) { await gate; return say("a.txt b.txt"); }
    mainN++;
    return mainN === 1 ? say("", [call("agent", { description: "List folder files", prompt: "List the files here", subagent_type: "general-purpose" }, "a1")]) : say("Started a helper.");
  };
  const ROOT = "/data/coder/projects/lf3";
  const base = (sendFn, extra = {}) => ({ send: sendFn, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "lf3", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", ...extra });
  const opts = (text, more = {}) => ({ text, mode: "auto", rules: { allow: [], ask: [], deny: [] }, ...more });
  let handed = null;
  const r = await A.runCoder(base(send, { helpersAfter: (list) => { handed = list; } }), opts("list the files"));
  assert.ok(handed && handed.length === 1);
  const id = handed[0].id;
  S.helpersAdd("p-lf3", handed);
  release();
  await handed[0].b.promise;
  await new Promise((ok) => setTimeout(ok, 5));
  const news = S.takeHelperNews("p-lf3");
  assert.equal(news[0].name, "List folder files");
  const notes = [];
  let seen = "";
  await A.runCoder(base(async (req) => { seen = JSON.stringify(req.messages); return say("It found a.txt and b.txt."); }, { emit: (e) => { if (e && e.type === "note") notes.push(e.text); } }), opts("", { helperNotes: news, messages: r.messages }));
  assert.ok(notes.includes("Background helper “List folder files” finished."), notes.join("\n"));
  assert.ok(!notes.some((t) => t.includes(id)), "no raw id in the chat");
  assert.ok(seen.includes("<task-id>" + id + "</task-id>"), "Coder is still told the id");
  // A note with no name (the machine's fallback): the row's description fills in.
  const b = { entry: { id: "x", description: "Check the build" }, done: false, kind: "agent" };
  b.promise = Promise.resolve().then(() => { b.done = true; });
  S.helpersAdd("p-lf3b", [{ id: "a0123456789abcdef", b, note: () => null }]);
  await b.promise; await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(S.takeHelperNews("p-lf3b")[0].name, "Check the build");
});

test("LF4 an empty message box never scrolls its placeholder and grows again when it gets narrower; dark sheet made", () => {
  assert.match(css, /#gfApp \.cd-compose textarea:placeholder-shown\{overflow-y:hidden\}/);
  assert.match(page, /S\.inRO = new ResizeObserver\(/);
  assert.match(page, /S\.inRO\.disconnect\(\); input\.dataset\.growW = String\(Math\.round\(input\.clientWidth\)\); S\.inRO\.observe\(input\);/);
  assert.ok(dark.length > 0);
});

test("LF5 /debug gets the chat's exact transcript file and is told not to search ~/.coder/projects; only built-in skills get it", async () => {
  const text = MS.MORE_SKILL_TEXTS.debug;
  assert.match(text, /This chat's transcript is exactly this file: \$\{CODER_TRANSCRIPT_PATH\}/);
  assert.match(text, /never search or list ~\/\.coder\/projects/);
  assert.doesNotMatch(text, /<this project's folder>/);
  assert.equal(SK.claudeVars("at ${CODER_TRANSCRIPT_PATH}", { transcriptPath: "/x/c.transcript/c.jsonl" }), "at /x/c.transcript/c.jsonl");
  assert.equal(SK.claudeVars("at ${CODER_TRANSCRIPT_PATH}", {}), "at ${CODER_TRANSCRIPT_PATH}", "not given: left as written");
  assert.match(readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8"), /\.\.\.\(gloopy(?: \|\| isPrivateChat\(project\))? \? \{\} : \{ transcriptFile: transcriptFileFor\(memRoot, project\) \}\)/);
  const d = realpathSync(mkdtempSync(path.join(tmpdir(), "lf5-")));
  try {
    const FILE = "/home/dev/.coder/projects/app-1a2b/chat-9.transcript/chat-9.jsonl";
    const run = async (skills, txt, extra = {}) => { const reqs = []; await A.runCoder({ send: async (q) => { reqs.push(q); return say("ok"); }, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => d, root: d, home: "/home/dev", chatId: "chat-9", where: (p) => p, toolSearch: "false", ...extra }, { text: txt, mode: "acceptEdits", noBg: true, rules: { allow: [], ask: [], deny: [] }, skills }); return JSON.stringify(reqs[0].messages); };
    const got = await run(MS.withMoreSkills([]), "/debug the build fails", { transcriptFile: FILE });
    assert.ok(got.includes("This chat's transcript is exactly this file: " + FILE), "the exact path");
    assert.ok(got.includes("~/.coder/debug/chat-9.txt"));
    const none = await run(MS.withMoreSkills([]), "/debug the build fails");
    assert.match(none, /exactly this file: \(none: this chat keeps no transcript file\)/);
    // (A skill of the folder's own is not given the path.)
    const own = await run([{ name: "mine", description: "Mine", body: "Look at ${CODER_TRANSCRIPT_PATH} now", dir: d }], "/mine", { transcriptFile: FILE });
    assert.ok(!own.includes(FILE));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("LF6 no vendor names in the changed lines' app text", () => {
  for (const s of [A.bgDoneLine("agent", "x", "ok"), MS.MORE_SKILL_TEXTS.debug]) assert.doesNotMatch(s.replace(/CLAUDE_SESSION_ID/g, ""), VENDOR);
});

// ── THE PAGE IN A BROWSER ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LIVEFIX_SHOTS ? process.env.LIVEFIX_SHOTS.replace(/\/?$/, "/") : "";

test("LF7 in Chromium: the running helper says Grok 4.7 · Low, the finished one has no earlier-N, the narrow empty box shows its whole placeholder unscrolled", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const busy = { background: [{ id: "h1", helper: "agent", agentType: "general-purpose", agentId: "aa439643798070798", desc: "List folder files", model: "grok-4.7", effort: "low", at: at - 12000 }], finished: [] };
  const earlier = [{ id: "earlier-1", name: "", type: "general-purpose", desc: "List folder files", prompt: "List the files in this folder", status: "", endedAt: at - 60000 }];
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const browser = await chromium.launch();
  const errors = [];
  try {
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    const shot = (pg, n) => (SHOTS ? pg.screenshot({ path: path.join(SHOTS, "livefix-1215-" + n + ".png") }) : null);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: "block", colorScheme: "light" });
    const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, ...busy };
    const api = (m, p) => ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "List the files with a helper", at }, { type: "text", text: "I started a helper.", at }], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
      "GET /api/coder/schedules": { ok: true, crons: [], triggers: [] },
      "GET /api/coder/projects/c1/background": { ok: true, ...busy, earlier, project },
    }[m + " " + p] || {});
    const pg = await ctx.newPage();
    pg.on("pageerror", (e) => errors.push(String(e)));
    await pg.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname)) });
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    await pg.waitForSelector("#cdIn", { timeout: 15000 });
    await pg.waitForFunction(() => /1 running task/.test((document.querySelector(".cd-bglink") || {}).textContent || ""), null, { timeout: 15000 });
    // 1. Running: the model as the composer shows it.
    await pg.click(".cd-bglink");
    await pg.waitForSelector(".cd-bgw-win .cd-bgp-card");
    const run = (await pg.textContent(".cd-bgw-list")).replace(/\s+/g, " ");
    assert.match(run, /List folder files/);
    assert.match(run, /Grok 4\.7 · Low/);
    assert.doesNotMatch(run, /grok-4\.7/);
    const composer = (await pg.textContent("#cdModelEff > span")).trim();
    assert.equal(composer, "Grok 4.7 Low", "the same words as the composer's button (no dot there since 2026-12-30)");
    await shot(pg, "1-running-model");
    // 2. Finished: no earlier-N.
    await pg.click("[data-bg-showmenu]");
    await pg.click('[data-bg-show="finished"]');
    await pg.waitForSelector('[data-bg-etr="earlier-1"]');
    const fin = (await pg.textContent(".cd-bgw-list")).replace(/\s+/g, " ");
    assert.match(fin, /List folder files/);
    assert.doesNotMatch(fin, /earlier-\d/);
    await shot(pg, "2-finished-no-key");
    await pg.keyboard.press("Escape");
    // 3. A narrow chat (as in split view): the whole placeholder, no scrolling.
    const wide = await pg.evaluate(() => { const t = document.getElementById("cdIn"); return { h: t.clientHeight, sh: t.scrollHeight }; });
    assert.ok(wide.sh <= wide.h + 1, "wide: it fits " + JSON.stringify(wide));
    await pg.evaluate(() => { const a = document.getElementById("gfApp"); a.style.flex = "0 0 450px"; a.style.maxWidth = "450px"; });
    await pg.waitForFunction(() => { const t = document.getElementById("cdIn"); return t.scrollHeight <= t.clientHeight + 1; }, null, { timeout: 5000 });
    const narrow = await pg.evaluate(() => { const t = document.getElementById("cdIn"); return { h: t.clientHeight, ov: getComputedStyle(t).overflowY, val: t.value }; });
    assert.equal(narrow.val, "");
    assert.equal(narrow.ov, "hidden", "an empty box never scrolls");
    assert.equal(narrow.h, wide.h, "what it says while empty is one line, cut with … (2026-12-30)");
    await shot(pg, "3-narrow-placeholder");
    // Typing brings back the usual box, and wide again it shrinks back.
    await pg.fill("#cdIn", "hi");
    assert.equal(await pg.evaluate(() => getComputedStyle(document.getElementById("cdIn")).overflowY), "auto");
    await pg.fill("#cdIn", "");
    await pg.evaluate(() => { const a = document.getElementById("gfApp"); a.style.flex = ""; a.style.maxWidth = ""; });
    await pg.waitForFunction((h) => document.getElementById("cdIn").clientHeight <= h, wide.h, { timeout: 5000 });
    await ctx.close();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
