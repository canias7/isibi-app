// MEMORY, 2026-12-01 (owner's decisions): a warning when all instruction files together pass 100,000 characters (at a chat's
// start and in /status), /init as the docs' newer guided flow (asks what to set up, explores with a helper agent, asks
// follow-up questions, shows a proposal before writing), and /memory creating rules files in .claude/rules/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, statSync, mkdirSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import { largeInstructionNotes, INSTRUCTION_TOTAL_WARN_CHARS, combinedInstructionNote, newMemoryFile, ruleFileName, isMemoryNewFile } from "../container/server.mjs";
import { slashTurn, INIT_TEXT } from "../src/coder-routes.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const VENDOR = /claude(?![._-]?(md|local\.md)\b|\/)|anthropic/i;

test("M4-1 combined warning: over 100,000 characters in all, one plain note; none at or under", () => {
  assert.equal(INSTRUCTION_TOTAL_WARN_CHARS, 100_000);
  const notes = [{ name: "CLAUDE.md", text: "a" }, { name: ".claude/rules/x.md", text: "b" }, { name: "AGENTS.md", text: "c" }];
  const w = largeInstructionNotes(notes, { "CLAUDE.md": 39_000, ".claude/rules/x.md": 39_000, "AGENTS.md": 30_000 });
  assert.equal(w.length, 1, "no file alone is over 40,000");
  assert.equal(w[0], "Instruction files are long together: the 3 files loaded come to 108,000 characters (over 100,000 in all). That much takes a big share of the conversation and may be followed less closely: trim what isn't needed in every chat, or move parts into path-scoped rules that load only for matching files.");
  assert.ok(!largeInstructionNotes(notes, { "CLAUDE.md": 50_000, ".claude/rules/x.md": 50_000, "AGENTS.md": 0 }).some((x) => /together/.test(x)), "exactly 100,000: no combined note");
  assert.equal(largeInstructionNotes(notes, { "CLAUDE.md": 60_000, ".claude/rules/x.md": 50_000 }).length, 3, "two per-file notes and the combined one");
  assert.doesNotMatch(combinedInstructionNote(1, 1), VENDOR);
});

test("M4-2 /status shows the combined warning too", () => {
  assert.match(page, /STATUS_TOTAL_WARN_CHARS = 100000/);
  assert.ok(page.includes("'Instruction files are long together: the '"));
});

test("M4-3 /init is the guided flow: asks what to set up, explores with a helper agent, follow-up questions, proposal before writing", () => {
  const t = slashTurn("/init").text;
  assert.equal(t, INIT_TEXT);
  assert.match(t, /do NOT write any file before step 4/);
  assert.match(t, /ask_user \(one multi-select question\): create a CLAUDE\.md file in the repository's root/);
  assert.match(t, /skills \(\.claude\/skills\/<name>\/SKILL\.md/);
  assert.match(t, /hooks \(commands in \.claude\/settings\.json/);
  assert.match(t, /agent tool \(subagent_type Explore\)/);
  assert.match(t, /AGENTS\.md, .*\.devin\/rules\/, \.windsurf\/rules\/ or \.windsurfrules, and \.clinerules/);
  assert.match(t, /3\. Fill the gaps with ask_user/);
  assert.match(t, /4\. Present the proposal before writing/);
  assert.match(t, /Write only what the owner approves/);
  assert.doesNotMatch(t, /CLAUDE\.local\.md/);
  assert.doesNotMatch(t, VENDOR);
  assert.match(slashTurn("/init focus on the API").text, /The owner added: focus on the API$/);
  assert.match(page, /\['\/init', 'Set up CLAUDE\.md, skills and hooks: asks first, shows a proposal before writing'\]/);
});

test("M4-4 rules files: names checked; made empty in .claude/rules/; refuses one there, a link, or a file in the folder's place", async () => {
  assert.equal(ruleFileName("testing"), ".claude/rules/testing.md");
  assert.equal(ruleFileName("api-style.md"), ".claude/rules/api-style.md");
  for (const bad of ["", "../x", "a/b", "Big", ".hidden", "a..b", "x".repeat(61)]) assert.equal(ruleFileName(bad), "", bad);
  assert.equal(isMemoryNewFile(".claude/rules/testing.md"), true);
  assert.equal(isMemoryNewFile(".claude/rules/../x.md"), false);
  assert.equal(isMemoryNewFile("CLAUDE.local.md"), false, "never the personal file");
  const root = mkdtempSync(join(tmpdir(), "m1204r-")), dir = join(root, "c1");
  mkdirSync(dir);
  try {
    const r = await newMemoryFile(dir, ".claude/rules/testing.md", { root });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(readFileSync(join(dir, ".claude/rules/testing.md"), "utf8"), "");
    assert.match((await newMemoryFile(dir, ".claude/rules/testing.md", { root })).why, /already in the repository/);
    symlinkSync("/etc/passwd", join(dir, ".claude/rules/link.md"));
    assert.equal((await newMemoryFile(dir, ".claude/rules/link.md", { root })).ok, false, "never through a link");
    const d2 = join(root, "c2"); mkdirSync(d2); symlinkSync("/tmp", join(d2, ".claude"));
    assert.match((await newMemoryFile(d2, ".claude/rules/a.md", { root })).why, /not a plain folder/);
    const d3 = join(root, "c3"); mkdirSync(join(d3, ".claude"), { recursive: true }); writeFileSync(join(d3, ".claude/rules"), "x");
    assert.match((await newMemoryFile(d3, ".claude/rules/a.md", { root })).why, /not a plain folder/);
  } finally { rmSync(root, { recursive: true, force: true }); }
  assert.match(routes, /name = "\.claude\/rules\/" \+ rn \+ "\.md";/);
  assert.doesNotMatch(page, /CLAUDE\.local\.md'\)/);
});

// ── THE PAGE IN A BROWSER (screenshots: MEM_SHOTS, else docs/screens/memory-1204-*.png) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

test("M4-5 the page: /status with the combined warning; /memory makes a rules file from the name box", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, context: { window: 500000, used: 20000, model: "grok-4.7", parts: [], memory: [{ name: "/work/shop/CLAUDE.md", tokens: 9000, chars: 38000 }, { name: "/work/shop/.claude/rules/api.md", tokens: 9000, chars: 36000 }, { name: "/work/shop/AGENTS.md", tokens: 8000, chars: 31000 }] } };
  const posts = [];
  const api = (m, p, body) => {
    if (m === "POST" && p === "/api/coder/projects/c1/memfile") return { ok: true, made: ".claude/rules/testing.md", text: "Created .claude/rules/testing.md · Pushed to the branch coder/c1" };
    return ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "hi", at }, { type: "text", text: "Hello.", at }], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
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
    const shot = (n) => pg.screenshot({ path: path.join(SHOTS, "memory-1204-" + n + ".png") });
    await pg.waitForFunction(() => /Hello\./.test(document.body.textContent), null, { timeout: 15000 });
    await pg.fill("#cdIn", "/status");
    await pg.press("#cdIn", "Enter");
    await pg.waitForFunction(() => /Session kind: interactive/.test(document.body.textContent));
    assert.ok((await pg.textContent("body")).includes("Instruction files are long together: the 3 files loaded come to 105,000 characters (over 100,000 in all)."));
    await shot("status-combined");
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory");
    assert.match(await pg.textContent(".cd-memory"), /New rules file/);
    assert.doesNotMatch(await pg.textContent(".cd-memory"), /CLAUDE\.local\.md/);
    await shot("memory-rules-row");
    await pg.click('[data-mem="reporule:new"]');
    await pg.waitForSelector("#cdMemName");
    await pg.fill("#cdMemName", "testing");
    await shot("memory-rules-name");
    await pg.fill("#cdMemText", "Use node:test.");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Created \.claude\/rules\/testing\.md/.test(document.querySelector(".cd-memory").textContent));
    assert.ok(posts.some((x) => x.startsWith("POST /api/coder/projects/c1/memfile") && x.includes('"rule":"testing"')));
    await shot("memory-rules-created");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
