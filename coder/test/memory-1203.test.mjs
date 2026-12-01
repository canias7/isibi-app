// MEMORY, 2026-12-01 (third round), against Claude Code's memory docs (https://code.claude.com/docs/en/memory), its commands
// reference (/status, /doctor) and its skills page ("Check your setup with /doctor"): the Project instructions setting, the
// "no CLAUDE.md found; AGENTS.md loaded" line, /memory creating the project CLAUDE.md, /status, /doctor and prompt-audit,
// MEMORY.md's 25KB in bytes and the near-200-lines reminder, and @imports with escaped spaces.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, statSync, mkdirSync, writeFileSync, symlinkSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import { utf8Cut, utf8Size, MEMORY_INDEX_BYTES } from "../container/memory-files.mjs";
import { memoryNote } from "../container/coder-tools.mjs";
import { repoInstructions, folderNotes, importTokens, agentsLoadedNote, instructionMode, INSTRUCTION_FILE_MODES, newMemoryFile, MEMORY_NEW_FILES } from "../container/server.mjs";
import { memoryRoute } from "../src/coder-memory.mjs";
import { prefsOf, prefsChange, machinePrefs, slashTurn, INSTRUCTION_FILE_VALUES, DOCTOR_TEXT, PROMPT_AUDIT_TEXT } from "../src/coder-routes.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const VENDOR = /claude(?![._-]?(md|local\.md)\b|\/)|anthropic/i;
const repo = (files) => {
  const d = mkdtempSync(join(tmpdir(), "m1203-"));
  for (const [f, t] of Object.entries(files)) { mkdirSync(path.dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), t); }
  return d;
};
const names = (ins) => ins.notes.map((n) => n.name);

// ── 2. THE PROJECT INSTRUCTIONS SETTING ──
test("M3-1 Project instructions: three values, the default first; an account setting sent to the machine when not the default", () => {
  assert.deepEqual(INSTRUCTION_FILE_VALUES, ["claude-md-or-agents-md", "claude-md-and-agents-md", "claude-md"]);
  assert.deepEqual([...INSTRUCTION_FILE_MODES], [...INSTRUCTION_FILE_VALUES], "the Worker and the machine agree");
  assert.equal(prefsOf({}).instructionFiles, "claude-md-or-agents-md");
  assert.equal(prefsOf({ instructionFiles: "managed-only" }).instructionFiles, "claude-md-or-agents-md", "no managed layer");
  assert.equal(prefsChange({}, { instructionFiles: "claude-md" }).prefs.instructionFiles, "claude-md");
  assert.match(prefsChange({}, { instructionFiles: "managed-only" }).error, /one of/);
  assert.equal(prefsChange({}, { instructionFiles: "only" }).prefs.instructionFiles, "claude-md", "the page's short names");
  assert.equal(machinePrefs({}).instructionFiles, undefined);
  assert.equal(machinePrefs({ instructionFiles: "claude-md-and-agents-md" }).instructionFiles, "claude-md-and-agents-md");
  assert.equal(instructionMode("x"), "claude-md-or-agents-md");
  assert.match(server, /const insMode = instructionMode\(body\.prefs && body\.prefs\.instructionFiles\);/);
  assert.match(page, /id="cdSetInsFiles"/);
});

test("M3-2 load order per setting: CLAUDE.md or AGENTS.md; both (CLAUDE.md first, AGENTS.md once); CLAUDE.md only", async () => {
  const both = repo({ "CLAUDE.md": "claude\n@AGENTS.md\n", "AGENTS.md": "agents", "sub/AGENTS.md": "sub agents", "sub/x.js": "" });
  const only = repo({ "AGENTS.md": "agents" });
  const coder = repo({ "CODER.md": "coder", "AGENTS.md": "agents" });
  try {
    assert.deepEqual(names(await repoInstructions(both)), ["CLAUDE.md"], "default: CLAUDE.md wins");
    const and = await repoInstructions(both, { mode: "claude-md-and-agents-md" });
    assert.deepEqual(names(and), ["CLAUDE.md"], "AGENTS.md imported already: not read twice");
    assert.ok(and.later.some((x) => x.name === "sub/AGENTS.md"), "a subfolder's AGENTS.md loads on demand with both");
    assert.ok(!(await repoInstructions(both)).later.some((x) => x.name === "sub/AGENTS.md"));
    const plain = repo({ "CLAUDE.md": "claude", "AGENTS.md": "agents" });
    try { assert.deepEqual(names(await repoInstructions(plain, { mode: "claude-md-and-agents-md" })), ["CLAUDE.md", "AGENTS.md"], "CLAUDE.md first, AGENTS.md after"); } finally { rmSync(plain, { recursive: true, force: true }); }
    assert.deepEqual(names(await repoInstructions(only)), ["AGENTS.md"]);
    assert.deepEqual(names(await repoInstructions(only, { mode: "claude-md" })), [], "claude-md: never AGENTS.md");
    assert.deepEqual(names(await repoInstructions(coder)), ["CODER.md"], "CODER.md stays Coder's first choice");
    const shown = new Set();
    assert.equal((await folderNotes(both, join(both, "sub/x.js"), shown, { tool: "read", found: true })).length, 0);
    assert.equal((await folderNotes(both, join(both, "sub/x.js"), new Set(), { tool: "read", found: true, mode: "claude-md-and-agents-md" })).length, 1);
  } finally { for (const d of [both, only, coder]) rmSync(d, { recursive: true, force: true }); }
});

// ── 3. THE AGENTS.md LINE ──
test("M3-3 'no CLAUDE.md found; AGENTS.md loaded: …' when the top has no CLAUDE.md and AGENTS.md loaded", async () => {
  const only = repo({ "AGENTS.md": "agents" }), withClaude = repo({ "CLAUDE.md": "c", "AGENTS.md": "a" });
  try {
    const a = await repoInstructions(only);
    assert.deepEqual(a.agentsLoaded, ["AGENTS.md"]);
    assert.equal(agentsLoadedNote(a.agentsLoaded), "no CLAUDE.md found; AGENTS.md loaded: AGENTS.md");
    assert.equal((await repoInstructions(withClaude, { mode: "claude-md-and-agents-md" })).agentsLoaded, undefined, "a CLAUDE.md was found");
    assert.match(server, /if \(!gloopy && ins\.agentsLoaded && \(!Array\.isArray\(body\.messages\) \|\| body\.messages\.length <= 1\)\) t\.events\.push\(\{ at: Date\.now\(\), type: "note", text: agentsLoadedNote\(ins\.agentsLoaded\) \}\);/);
  } finally { for (const d of [only, withClaude]) rmSync(d, { recursive: true, force: true }); }
});

// ── 4. /memory CREATES THE PROJECT CLAUDE.md ──
test("M3-4 newMemoryFile: makes an empty CLAUDE.md; refuses one already there, a link, or another name", async () => {
  const root = mkdtempSync(join(tmpdir(), "m1203r-")), dir = join(root, "c1");
  mkdirSync(dir);
  try {
    assert.deepEqual([...MEMORY_NEW_FILES], ["CLAUDE.md"]);
    const r = await newMemoryFile(dir, "CLAUDE.md", { root });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(readFileSync(join(dir, "CLAUDE.md"), "utf8"), "");
    assert.match((await newMemoryFile(dir, "CLAUDE.md", { root })).why, /already in the repository/);
    assert.equal((await newMemoryFile(dir, "evil.sh", { root })).ok, false);
    rmSync(join(dir, "CLAUDE.md"));
    symlinkSync("/etc/passwd", join(dir, "CLAUDE.md"));
    assert.equal((await newMemoryFile(dir, "CLAUDE.md", { root })).ok, false, "never through a link");
    assert.ok(lstatSync(join(dir, "CLAUDE.md")).isSymbolicLink());
  } finally { rmSync(root, { recursive: true, force: true }); }
  assert.match(server, /url\.pathname === "\/memfile" && req\.method === "POST"/);
  assert.match(routes, /action === "memfile" && request\.method === "POST"/);
  assert.match(routes, /const pu = await pushChat\(env, bucket, uid, id, meta, post, \{ mark: markUnpushed \}\);\n    if \(!pu\.ok\) return json\(\{ ok: true, made: name/);
});

// ── 5. /status ──
test("M3-5 /status: typed only, no AI call; model, account, repository, session kind, memory files and the long-file warning", () => {
  assert.match(page, /if \(!GLOOPY && \/\^\\\/status\$\/i\.test\(text\)\) \{ boxEmpty\(\); statusCmd\(\); return; \}/);
  assert.match(page, /\['\/status', 'Show the model, account, repository and instruction files loaded'\]/);
  for (const w of ["'Model: '", "'Account: '", "'Repository: '", "'Session kind: interactive'", "'Memory files'", "'Large instruction file: '"]) assert.ok(page.includes(w), w);
});

// ── 6. /doctor ──
test("M3-6 /doctor and /doctor prompt-audit [path] (alias /checkup): a turn that reports first and changes nothing unconfirmed", () => {
  const d = slashTurn("/doctor");
  assert.equal(d.text, DOCTOR_TEXT);
  assert.match(d.text, /derive from the codebase/);
  assert.match(d.text, /do NOT change any files/);
  assert.equal(slashTurn("/checkup").text, DOCTOR_TEXT);
  assert.equal(slashTurn("/doctor prompt-audit").text, PROMPT_AUDIT_TEXT);
  assert.match(slashTurn("/doctor prompt-audit .claude/skills/deploy").text, /Audit only this file or folder instead: \.claude\/skills\/deploy$/);
  for (const t of [DOCTOR_TEXT, PROMPT_AUDIT_TEXT]) assert.doesNotMatch(t, VENDOR);
  assert.match(page, /\['\/doctor', /);
});

// ── 8. MEMORY.md IN BYTES, AND NEAR 200 LINES ──
test("M3-7 MEMORY.md's 25KB is bytes of UTF-8: cut without splitting a character; the route measures bytes", async () => {
  assert.equal(MEMORY_INDEX_BYTES, 25000);
  const s = "é".repeat(13000);
  assert.equal(s.length, 13000);
  assert.equal(utf8Size(s), 26000);
  const c = utf8Cut(s, 25000);
  assert.equal(utf8Size(c), 25000);
  assert.ok(!c.includes("�"));
  assert.equal(utf8Size(utf8Cut("a€", 3)), 1, "never half a character");
  const m = new Map(), b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
  const r = await memoryRoute(new Request("https://x.test/api/coder/memory", { method: "POST", body: JSON.stringify({ repo: "a/b", name: "MEMORY.md", text: s }) }), b, "u", new URL("https://x.test/api/coder/memory"));
  assert.equal(r.status, 400, "13,000 characters but 26,000 bytes");
  assert.match(server, /await writeNew\(file, utf8Cut\(text \|\| "", MEMORY_MAX\), owner\);/);
  assert.match(routes, /utf8Cut\(s\.result\.memory, MEMORY_MAX\)/);
});

test("M3-8 the near-limit reminder also when the line count nears 200", () => {
  const lines = Array.from({ length: 170 }, (_, i) => "- line " + i).join("\n");
  assert.match(memoryNote(Buffer.from(lines)), /^Note: the memory file is near its 200-line read limit \(170 lines\)\. Shorten it: keep one line per entry, move detail into topic files, and merge or drop stale entries\.$/);
  assert.equal(memoryNote(Buffer.from(Array.from({ length: 100 }, () => "x").join("\n"))), "");
  assert.match(memoryNote(Buffer.from(Array.from({ length: 210 }, () => "x").join("\n"))), /^Error: .*210 lines/);
});

// ── ALSO: @imports with escaped spaces, quoted paths not imported ──
test("M3-9 @Design\\ Docs/… imports the path with its space; a quoted path is not imported", async () => {
  assert.deepEqual(importTokens("- API conventions @Design\\ Docs/api-conventions.md"), ["Design Docs/api-conventions.md"]);
  assert.deepEqual(importTokens('see @"Design Docs/a.md" and "@b.md"'), []);
  assert.deepEqual(importTokens("@Design Docs/a.md"), ["Design"], "without the backslash the path ends at the space");
  const d = repo({ "CLAUDE.md": "Top\n- API @Design\\ Docs/api.md\n", "Design Docs/api.md": "Use REST." });
  try { assert.match((await repoInstructions(d)).notes[0].text, /Use REST\./); } finally { rmSync(d, { recursive: true, force: true }); }
});

test("M3-10 nothing new names the vendor in what users or the model see", () => {
  for (const t of [agentsLoadedNote(["AGENTS.md"]), DOCTOR_TEXT, PROMPT_AUDIT_TEXT]) assert.doesNotMatch(t, VENDOR);
});

// ── THE PAGE IN A BROWSER (screenshots: MEM_SHOTS, else docs/screens/memory-1203-*.png) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

test("M3-11 the page: /memory lists CLAUDE.md before it exists and creates it; /status; the Project instructions setting", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, context: { window: 500000, used: 20000, model: "grok-4.7", parts: [], memory: [{ name: "Personal instructions", tokens: 10, chars: 40 }, { name: "/work/shop/AGENTS.md", tokens: 12000, chars: 48000 }] } };
  const posts = [];
  let prefs = { autoMemoryEnabled: true, instructionFiles: "claude-md-or-agents-md" };
  const api = (m, p, body) => {
    if (m === "POST" && p === "/api/coder/settings") { const ch = prefsChange(prefs, JSON.parse(body).prefs); prefs = { ...prefs, ...ch.prefs }; return { ok: true, prefs }; }
    if (m === "POST" && p === "/api/coder/projects/c1/memfile") return { ok: true, made: "CLAUDE.md", text: "Created CLAUDE.md · Pushed to the branch coder/c1" };
    return ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "note", text: "no CLAUDE.md found; AGENTS.md loaded: AGENTS.md", at }, { type: "user", text: "hi", at }, { type: "text", text: "Hello.", at }], queue: [] },
      "GET /api/coder/settings": { prefs },
      "GET /api/coder/memory": { ok: true, personal: "", memory: "", memoryFiles: {} },
    }[m + " " + p] || {});
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" });
    const pg = await ctx.newPage();
    const errors = [];
    pg.on("pageerror", (e) => errors.push(String(e)));
    await pg.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) { const b = route.request().postData() || ""; if (m !== "GET") posts.push(m + " " + u.pathname + " " + b); return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname, b)) }); }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    mkdirSync(SHOTS, { recursive: true });
    const shot = (n) => pg.screenshot({ path: path.join(SHOTS, "memory-1203-" + n + ".png") });
    await pg.waitForFunction(() => /AGENTS\.md loaded/.test(document.body.textContent), null, { timeout: 15000 });
    await shot("agents-line");
    // /status
    await pg.fill("#cdIn", "/status");
    await pg.press("#cdIn", "Enter");
    await pg.waitForFunction(() => /Session kind: interactive/.test(document.body.textContent));
    const body = await pg.textContent("body");
    for (const w of ["Account: ana@test.dev", "Repository: ana/shop · branch coder/c1", "/work/shop/AGENTS.md: 48,000 characters", "Large instruction file: /work/shop/AGENTS.md is 48,000 characters"]) assert.ok(body.includes(w), w);
    await shot("status");
    // /memory: CLAUDE.md before it exists, then created
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory");
    assert.match(await pg.textContent(".cd-memory"), /Not created yet/);
    await shot("memory-new");
    await pg.click('[data-mem="new:CLAUDE.md"]');
    await pg.waitForFunction(() => /Created CLAUDE\.md/.test(document.querySelector(".cd-memory").textContent));
    assert.ok(posts.some((x) => x.startsWith("POST /api/coder/projects/c1/memfile") && x.includes('"name":"CLAUDE.md"')));
    assert.doesNotMatch(await pg.textContent(".cd-memory"), /Not created yet/);
    await shot("memory-created");
    await pg.keyboard.press("Escape");
    // The Project instructions setting
    await pg.evaluate(() => window.dispatchEvent(new CustomEvent("gf:settings")));
    await pg.waitForSelector("#cdSetInsFiles");
    await pg.selectOption("#cdSetInsFiles", "and");
    await pg.waitForFunction(() => /Saved\./.test(document.body.textContent));
    assert.equal(prefs.instructionFiles, "claude-md-and-agents-md");
    await pg.$eval("#cdSetInsFiles", (e) => e.scrollIntoView({ block: "center" }));
    await shot("setting");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
