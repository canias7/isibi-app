// MEMORY, 2026-12-01, against Claude Code's memory docs (https://code.claude.com/docs/en/memory): personal instructions for
// all repositories (its ~/.claude/CLAUDE.md, loaded before the project's), /memory as a screen with the auto memory toggle,
// "Saved N memories" / "Recalled N memories", each instruction file whole up to 4 MiB, MEMORY.md's first 200 lines or 25KB,
// and the warning for a long instruction file at a chat's start.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import { memoryNotices } from "../container/memory-files.mjs";
import { memoryLoaded, memoryNote, CODER_HEADINGS } from "../container/coder-tools.mjs";
import { repoInstructions, personalNote, contextText, largeInstructionNotes, tooBigNote, CLAUDE_MD_MAX_BYTES, NOTES_MAX, INSTRUCTION_WARN_CHARS, memoryOn } from "../container/server.mjs";
import { memoryRoute, personalKey, PERSONAL_MAX, readPersonal } from "../src/coder-memory.mjs";
import { prefsOf, prefsChange, machinePrefs } from "../src/coder-routes.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");

function fakeBucket() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
}
const req = (method, body) => new Request("https://x.test/api/coder/memory", { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });

// ── 1. PERSONAL INSTRUCTIONS ──
test("MEM1 personal instructions: kept per account, read back, removed when empty, refused over 4 MiB", async () => {
  const b = fakeBucket(), url = new URL("https://x.test/api/coder/memory");
  assert.equal(personalKey("u1"), "coder/u1/instructions/CODER.md");
  assert.equal(PERSONAL_MAX, 4 * 1024 * 1024);
  let r = await memoryRoute(req("POST", { personal: "Always use pnpm." }), b, "u1", url);
  assert.equal(r.status, 200);
  assert.equal(await readPersonal(b, "u1"), "Always use pnpm.");
  assert.equal(await readPersonal(b, "u2"), "", "another account has none");
  r = await memoryRoute(req("GET"), b, "u1", url);
  assert.equal((await r.json()).personal, "Always use pnpm.");
  r = await memoryRoute(req("POST", { personal: "x".repeat(PERSONAL_MAX + 1) }), b, "u1", url);
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /4 MiB/);
  await memoryRoute(req("POST", { personal: "  " }), b, "u1", url);
  assert.equal(b.m.has(personalKey("u1")), false, "empty removes it");
});

test("MEM2 personal instructions load before the repository's, under their own heading, comments left out", async () => {
  const p = personalNote("Use tabs.\n<!-- a private note -->\nShort answers.");
  assert.equal(p.note.name, "Personal instructions");
  assert.equal(p.note.text, "Use tabs.\nShort answers.");
  assert.equal(personalNote("").note, null);
  assert.equal(personalNote("x".repeat(CLAUDE_MD_MAX_BYTES + 1)).tooBig, true);
  const ctx = contextText([p.note, { name: "CODER.md", text: "Run npm test." }], null, "", [], "");
  assert.ok(ctx.indexOf("THE OWNER'S PERSONAL INSTRUCTIONS") >= 0);
  assert.ok(ctx.indexOf("THE OWNER'S PERSONAL INSTRUCTIONS") < ctx.indexOf("THE REPO'S OWN INSTRUCTIONS (CODER.md)"), "user before project");
  assert.doesNotMatch(ctx, /Claude|Anthropic/);
  assert.ok(CODER_HEADINGS.includes("THE OWNER'S PERSONAL INSTRUCTIONS"), "memory text can't imitate its heading");
  // The Worker sends it with each message (not for a job from GitHub); the machine puts it first.
  assert.match(routes, /const personalP = soon\(async \(\) => \(body\.fromGithub === true \? "" : readPersonal\(bucket, uid\)\)\);/);
  assert.match(routes, /: 0, personal: personal \|\| undefined, personalRules: /);
  assert.match(server, /if \(personal\.notes\.length\) ins\.notes\.unshift\(\.\.\.personal\.notes\);/);
});

// ── 2. /memory AND THE AUTO MEMORY TOGGLE ──
test("MEM3 the auto memory toggle is the account's autoMemoryEnabled (on by default) and turns memory off on the machine", () => {
  assert.equal(prefsOf({}).autoMemoryEnabled, true);
  assert.equal(prefsChange({}, { autoMemoryEnabled: "no" }).error, "Auto memory is on or off.");
  const off = prefsChange({}, { autoMemoryEnabled: false }).prefs;
  assert.equal(off.autoMemoryEnabled, false);
  assert.equal(machinePrefs(off).autoMemoryOff, true);
  assert.equal(machinePrefs({}).autoMemoryOff, undefined);
  // The machine: the user setting, under the repository's settings and the variables (as the docs' precedence).
  const withUser = (raw) => memoryOn({ CODER_AUTO_MEMORY_ENABLED: "false", ...raw });
  assert.equal(withUser({}), false);
  assert.equal(withUser({ CODER_AUTO_MEMORY_ENABLED: "true" }), true, "the repository's own setting wins");
  assert.equal(withUser({ CODER_DISABLE_AUTO_MEMORY: "0" }), true, "the variable forces it on");
  assert.match(server, /memoryOn\(body\.prefs && body\.prefs\.autoMemoryOff === true \? \{ CODER_AUTO_MEMORY_ENABLED: "false", \.\.\.insVars \} : insVars\)/);
});

test("MEM4 /memory's files: MEMORY.md and topic files read, saved and deleted; bad names refused", async () => {
  const b = fakeBucket(), url = new URL("https://x.test/api/coder/memory?repo=ana/shop");
  let r = await memoryRoute(req("POST", { repo: "ana/shop", name: "MEMORY.md", text: "- [Testing](feedback_testing.md) — run all tests" }), b, "u1", url);
  assert.equal(r.status, 200);
  r = await memoryRoute(req("POST", { repo: "ana/shop", name: "feedback_testing.md", text: "Run the full suite." }), b, "u1", url);
  assert.deepEqual((await r.json()).memoryFiles, { "feedback_testing.md": "Run the full suite." });
  r = await memoryRoute(req("GET"), b, "u1", url);
  const got = await r.json();
  assert.equal(got.memory, "- [Testing](feedback_testing.md) — run all tests");
  assert.deepEqual(got.memoryFiles, { "feedback_testing.md": "Run the full suite." });
  // The same keys the chats use.
  assert.ok(b.m.has("coder/u1/memory/ana__shop.md") && b.m.has("coder/u1/memory/ana__shop.files.json"));
  r = await memoryRoute(req("POST", { repo: "ana/shop", name: "../x.md", text: "no" }), b, "u1", url);
  assert.equal(r.status, 400);
  r = await memoryRoute(req("POST", { repo: "ana/shop", name: "feedback_testing.md", text: "" }), b, "u1", url);
  assert.deepEqual((await r.json()).memoryFiles, {}, "deleted");
  assert.equal((await memoryRoute(req("PUT", {}), b, "u1", url)).status, 405);
});

test("MEM5 the page: /memory is typed by the owner only, opens the screen, saves the toggle in Settings; no Claude wording", () => {
  assert.match(page, /\['\/memory', 'Edit memory files and turn auto memory on or off'\]/);
  assert.match(page, /if \(!GLOOPY && \/\^\\\/memory\$\/i\.test\(text\)\) \{ boxEmpty\(\); showMemory\(\); return; \}/);
  const fn = page.slice(page.indexOf("async function showMemory()"), page.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));
  assert.match(fn, /prefs: \{ autoMemoryEnabled: want \}/);
  assert.match(fn, /Auto memory: ' \+ \(autoOn \? 'on' : 'off'\)/);
  assert.match(fn, /Personal instructions/);
  assert.match(fn, /read-only here/);
  // (Nothing the owner sees says Claude: comments aside.)
  const shown = fn.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(shown, /Claude|Anthropic/);
  // The memory tool never offers /memory to the AI: it is a slash command only.
  assert.doesNotMatch(server, /name: "memory"/);
});

// ── 3. SAVED / RECALLED ──
test("MEM6 \"Saved N memories\" and \"Recalled N memories\": one line after a run of memory steps that worked", () => {
  const mem = "/srv/coder-memory/ana__shop.memory/MEMORY.md";
  const n = memoryNotices(mem), out = [];
  const feed = (e) => { out.push(...n.see(e)); out.push(e); };
  feed({ type: "bash", id: "1", tool: "write", command: "/srv/coder-memory/ana__shop.memory/user_role.md" });
  feed({ type: "result", id: "1", code: 0 });
  feed({ type: "bash", id: "2", tool: "edit", command: "/srv/coder-memory/ana__shop.memory/feedback_testing.md" });
  feed({ type: "result", id: "2", code: 0 });
  feed({ type: "bash", id: "3", tool: "edit", command: mem }); // the index itself is not a memory
  feed({ type: "result", id: "3", code: 0 });
  feed({ type: "bash", id: "4", tool: "write", command: "/srv/coder-memory/ana__shop.memory/x.md" });
  feed({ type: "result", id: "4", code: 1 }); // failed: not saved
  feed({ type: "text", text: "Noted." });
  const lines = out.filter((e) => e.memory);
  assert.deepEqual(lines, [{ type: "note", memory: "saved", text: "Saved 2 memories" }]);
  assert.ok(out.indexOf(lines[0]) < out.findIndex((e) => e.type === "text"), "before the next step");
  const r = memoryNotices(mem);
  r.see({ type: "bash", id: "5", tool: "read", command: "/srv/coder-memory/ana__shop.memory/user_role.md from line 3" });
  r.see({ type: "result", id: "5", code: 0 });
  assert.deepEqual(r.see({ type: "done" }), [{ type: "note", memory: "recalled", text: "Recalled 1 memory" }]);
  assert.deepEqual(memoryNotices(mem).see({ type: "bash", id: "9", tool: "read", command: "src/a.js" }), []);
  assert.match(server, /if \(memNotices\) for \(const x of memNotices\.see\(e\)\) t\.events\.push/);
});

// ── 4. EACH INSTRUCTION FILE WHOLE UP TO 4 MiB ──
test("MEM7 a CLAUDE.md loads whole past the old 100,000 characters, and one over 4 MiB loads none of it", async () => {
  assert.equal(CLAUDE_MD_MAX_BYTES, 4194304);
  assert.equal(NOTES_MAX, 1_000_000);
  const dir = mkdtempSync(join(tmpdir(), "mem1201-"));
  try {
    const big = "Rule: keep it short.\n".repeat(10_000); // 210,000 characters
    writeFileSync(join(dir, "CLAUDE.md"), big);
    let ins = await repoInstructions(dir);
    assert.equal(ins.notes[0].text, big.slice(0, -1) === ins.notes[0].text ? big.slice(0, -1) : big, "whole");
    assert.equal(ins.sizes["CLAUDE.md"], big.length);
    writeFileSync(join(dir, "CLAUDE.md"), "x".repeat(CLAUDE_MD_MAX_BYTES + 1));
    writeFileSync(join(dir, "CLAUDE.local.md"), "Local note.");
    ins = await repoInstructions(dir);
    assert.deepEqual(ins.tooBig, ["CLAUDE.md"]);
    assert.deepEqual(ins.notes.map((x) => x.name), ["CLAUDE.local.md"]);
    assert.equal(tooBigNote("CLAUDE.md"), "Not loaded: CLAUDE.md is over 4 MiB, so none of it loads. Trim it, or split it into path-scoped rules.");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── 5. MEMORY.md: 200 LINES OR 25KB ──
test("MEM8 MEMORY.md loads its first 200 lines (and 25KB, as before), saying how many were cut and from where", () => {
  const text = Array.from({ length: 214 }, (_, i) => "- fact " + (i + 1)).join("\n");
  const got = memoryLoaded(text);
  assert.ok(got.startsWith("- fact 1\n"));
  assert.ok(got.includes("- fact 200\n"));
  assert.ok(!got.includes("- fact 201"));
  assert.match(got, /\[MEMORY\.md is over its 200-line load limit: 14 more lines, from line 201 of what loads, were not loaded\./);
  assert.equal(memoryLoaded("- a\n- b"), "- a\n- b");
  assert.match(memoryNote(Buffer.from("- a fact\n".repeat(214))), /^Error: this write left the memory file at 214 lines, over its 200-line read limit/);
  assert.match(server, /export async function readMemory\(file, uid = RUN_UID, max = MEMORY_MAX\)/);
  assert.match(server, /export const MEMORY_MAX = 25000;/);
});

// ── 6. THE WARNING FOR A LONG INSTRUCTION FILE ──
test("MEM9 an instruction file over 40,000 characters is warned about at the chat's start", () => {
  assert.equal(INSTRUCTION_WARN_CHARS, 40_000);
  const w = largeInstructionNotes([{ name: "CLAUDE.md", text: "…" }, { name: "CODER.md", text: "short" }], { "CLAUDE.md": 52_300 });
  assert.deepEqual(w, ["Large instruction file: CLAUDE.md is 52,300 characters (over 40,000). A file this long takes more of the conversation and may be followed less closely: trim what isn't needed in every chat, or move parts into path-scoped rules."]);
  assert.doesNotMatch(w[0], /Claude(?!\.md)|Anthropic/);
  assert.match(server, /if \(!gloopy && \(!Array\.isArray\(body\.messages\) \|\| body\.messages\.length <= 1\)\) for \(const text of largeInstructionNotes\(ins\.notes, ins\.sizes\)\)/);
});

// ── THE SCREEN IN A BROWSER (screenshots: MEM_SHOTS, else docs/screens/memory-1201-*.png) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

test("MEM10 the page: /memory lists the files, edits personal instructions and a memory file, and toggles auto memory", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, context: { window: 500000, used: 20000, model: "Grok 4.7", parts: [], memory: [{ name: "Personal instructions", tokens: 10 }, { name: "/work/shop/CLAUDE.md", tokens: 900 }, { name: "/work/shop/.claude/rules/testing.md", tokens: 80 }, { name: "/srv/coder-memory/ana__shop.memory/MEMORY.md", tokens: 40 }] } };
  const posts = [];
  let prefs = { autoMemoryEnabled: true }, personal = "Use tabs.", files = { "feedback_testing.md": "---\nname: testing\n---\nRun the full suite." };
  const api = (m, p, body) => {
    if (m === "POST" && p === "/api/coder/settings") { prefs = { ...prefs, ...JSON.parse(body).prefs }; return { ok: true, prefs }; }
    if (m === "POST" && p === "/api/coder/memory") { const b = JSON.parse(body); if ("personal" in b) { personal = b.personal; return { ok: true, personal }; } if (b.name !== "MEMORY.md") { if (b.text) files[b.name] = b.text; else delete files[b.name]; } return { ok: true, memoryFiles: files }; }
    return ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "Remember to run all tests", at }, { type: "note", memory: "saved", text: "Saved 1 memory", at }, { type: "text", text: "Noted.", at }], queue: [] },
      "GET /api/coder/settings": { prefs },
      "GET /api/coder/memory": { ok: true, personal, memory: "- [Testing](feedback_testing.md) — run the full suite", memoryFiles: files },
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
    const shot = (n) => pg.screenshot({ path: path.join(SHOTS, "memory-1201-" + n + ".png") });
    await pg.waitForFunction(() => /Saved 1 memory/.test(document.body.textContent), null, { timeout: 15000 });
    await shot("saved-line");
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory");
    const list = await pg.textContent(".cd-memory");
    for (const w of ["Auto memory: on", "Personal instructions", "/work/shop/CLAUDE.md", "/work/shop/.claude/rules/testing.md", "MEMORY.md", "feedback_testing.md"]) assert.ok(list.includes(w), w);
    assert.ok(!list.includes("ana__shop.memory/MEMORY.md"), "the memory folder is listed apart, not as a project file");
    await shot("list");
    await pg.click('[data-mem="personal"]');
    await pg.fill("#cdMemText", "Use tabs.\nAnswer in short lines.");
    await shot("personal");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved\. New messages use it\./.test(document.querySelector(".cd-memory").textContent));
    assert.equal(personal, "Use tabs.\nAnswer in short lines.");
    await pg.click("#cdMemBack");
    await pg.click('[data-mem="feedback_testing.md"]');
    assert.match(await pg.inputValue("#cdMemText"), /Run the full suite\./);
    await shot("topic");
    await pg.click("#cdMemBack");
    await pg.click("#cdMemAuto");
    await pg.waitForFunction(() => /Auto memory: off/.test(document.querySelector(".cd-memory").textContent));
    assert.equal(prefs.autoMemoryEnabled, false);
    await shot("off");
    assert.ok(posts.some((p) => p.includes('"autoMemoryEnabled":false')));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
