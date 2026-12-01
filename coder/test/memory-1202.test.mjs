// MEMORY, 2026-12-01 (second part), against Claude Code's memory docs (https://code.claude.com/docs/en/memory): personal rules
// (its ~/.claude/rules/, "Personal rules … apply to every project on your machine", loaded "before project rules", a `paths:`
// rule only for matching files, its patterns from "the session's primary working directory") and @ imports inside the personal
// file and personal rules ("Relative paths resolve relative to the file containing the import", "a maximum depth of four hops").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import { personalInstructions, skippedImportsNote, contextText, laterNotes, repoInstructions, personalRuleName, NOTE_ONE_MAX } from "../container/server.mjs";
import { CODER_HEADINGS } from "../container/coder-tools.mjs";
import { memoryRoute, personalRulesKey, readPersonalRules } from "../src/coder-memory.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");

function fakeBucket() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
}
const req = (method, body) => new Request("https://x.test/api/coder/memory", { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
const repo = (files) => {
  const d = mkdtempSync(join(tmpdir(), "mem1202-"));
  for (const [f, t] of Object.entries(files)) { mkdirSync(path.dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), t); }
  return d;
};

// ── 1. PERSONAL RULES ON THE ACCOUNT ──
test("MR1 personal rules: saved per account, read back, deleted, bad names and full folders refused", async () => {
  const b = fakeBucket(), url = new URL("https://x.test/api/coder/memory");
  assert.equal(personalRulesKey("u1"), "coder/u1/instructions/rules.json");
  let r = await memoryRoute(req("POST", { rule: "preferences.md", text: "Short answers." }), b, "u1", url);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).personalRules, { "preferences.md": "Short answers." });
  assert.deepEqual(await readPersonalRules(b, "u1"), { "preferences.md": "Short answers." });
  assert.deepEqual(await readPersonalRules(b, "u2"), {}, "another account has none");
  r = await memoryRoute(req("GET"), b, "u1", url);
  assert.deepEqual((await r.json()).personalRules, { "preferences.md": "Short answers." });
  for (const rule of ["../x.md", ".hidden.md", "notes.txt", "MEMORY.md"]) assert.equal((await memoryRoute(req("POST", { rule, text: "x" }), b, "u1", url)).status, 400, rule);
  r = await memoryRoute(req("POST", { rule: "big.md", text: "x".repeat(40_001) }), b, "u1", url);
  assert.equal(r.status, 400);
  for (let i = 0; i < 49; i++) await memoryRoute(req("POST", { rule: "r" + String(i).padStart(2, "0") + ".md", text: "x" }), b, "u1", url);
  r = await memoryRoute(req("POST", { rule: "zz.md", text: "one too many" }), b, "u1", url);
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /full/);
  await memoryRoute(req("POST", { rule: "preferences.md", text: "" }), b, "u1", url);
  assert.equal("preferences.md" in (await readPersonalRules(b, "u1")), false, "empty deletes it");
});

test("MR2 the Worker sends the personal rules with each message (not for a job from GitHub)", () => {
  assert.match(routes, /const personalRulesP = soon\(async \(\) => \(body\.fromGithub === true \? \{\} : readPersonalRules\(bucket, uid\)\)\);/);
  assert.match(routes, /personalRules: Object\.keys\(personalRules\)\.length \? personalRules : undefined/);
  assert.match(server, /personalInstructions\(dir, body\.personal, body\.personalRules, \{ excludes: mdExcludes, withhold: insWithhold \}\)/);
});

// ── 2. HOW THEY LOAD ──
test("MR3 rules without paths load at the start, after the personal file and before the repository's; paths: rules wait", async () => {
  const d = repo({ "CODER.md": "Run npm test.", ".coder/rules/style.md": "Repo style." });
  try {
    const p = await personalInstructions(d, "Use tabs.", { "b.md": "Rule B.", "a.md": "Rule A.\n<!-- private -->", "api.md": "---\npaths:\n  - \"src/api/**/*.ts\"\n---\nValidate input." });
    assert.deepEqual(p.notes.map((n) => n.name), ["Personal instructions", "Personal rule a.md", "Personal rule b.md"]);
    assert.equal(p.notes[1].text.trim(), "Rule A.", "comments left out");
    assert.deepEqual(p.later.map((x) => [x.name, x.globs, x.text.trim()]), [["Personal rule api.md", ["src/api/**/*.ts"], "Validate input."]]);
    const ins = await repoInstructions(d);
    const notes = [...p.notes, ...ins.notes];
    const ctx = contextText(notes, null, "", [...p.later, ...ins.later], "");
    const at = (s) => ctx.indexOf(s);
    assert.ok(at("THE OWNER'S PERSONAL INSTRUCTIONS") < at("THE OWNER'S PERSONAL RULE (Personal rule a.md)"));
    assert.ok(at("THE OWNER'S PERSONAL RULE (Personal rule b.md)") < at("THE REPO'S OWN INSTRUCTIONS (CODER.md)"));
    assert.ok(at("THE REPO'S OWN INSTRUCTIONS (CODER.md)") < at("THE REPO'S OWN INSTRUCTIONS (.coder/rules/style.md)"), "user rules before project rules");
    assert.ok(!ctx.includes("Validate input."), "a paths: rule waits");
    assert.doesNotMatch(ctx, /Claude|Anthropic/);
    assert.ok(CODER_HEADINGS.includes("THE OWNER'S PERSONAL RULE"));
    // Its patterns are from the project's top (the primary working folder); it comes with the tool's answer, once.
    const shown = new Set();
    assert.equal(laterNotes(p.later, d, "lib/x.ts", shown), "");
    const hit = laterNotes(p.later, d, join(d, "src/api/v1/users.ts"), shown);
    assert.match(hit, /and the owner's personal rules/);
    assert.match(hit, /— Personal rule api\.md:\nValidate input\./);
    assert.equal(laterNotes(p.later, d, "src/api/v1/other.ts", shown), "", "once a job");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("MR4 none without a repository's folder still loads the rules; a long rule is cut; the machine adds them first", async () => {
  const p = await personalInstructions("", "", { "x.md": "y".repeat(NOTE_ONE_MAX + 10) });
  assert.equal(p.notes.length, 1);
  assert.match(p.notes[0].text, /is cut here, past 40,000 characters\]$/);
  assert.equal(personalRuleName("x.md"), "Personal rule x.md");
  assert.match(server, /if \(personal\.notes\.length\) ins\.notes\.unshift\(\.\.\.personal\.notes\);/);
  assert.match(server, /if \(personal\.later\.length\) ins\.later\.unshift\(\.\.\.personal\.later\);/);
});

// ── 3. @ IMPORTS ──
test("MR5 @ imports in the personal file: other personal files, the repository's files, four hops at most", async () => {
  const d = repo({ "README.md": "Read me. @docs/a.md", "docs/a.md": "A. @b.md", "docs/b.md": "B. @c.md", "docs/c.md": "C. @d.md", "docs/d.md": "D." });
  try {
    const rules = { "git.md": "Small commits. @../CODER.md", "style.md": "---\npaths: src/**\n---\nTwo spaces." };
    const p = await personalInstructions(d, "Mine.\n@rules/git.md\n@~/.claude/rules/style.md\n`@README.md` stays literal\n@README.md", rules);
    const t = p.notes[0].text;
    assert.match(t, /Small commits\./, "a relative import of a personal rule");
    assert.match(t, /Two spaces\./, "@~/.claude/rules/ is the personal rules folder");
    assert.doesNotMatch(t, /^---/m, "an imported rule's front matter left out");
    assert.equal(t.split("Mine.").length, 2, "the file importing itself back: once");
    assert.match(t, /Read me\./);
    // README (hop 1) → a (2) → b (3) → c (4); d is a fifth hop.
    assert.match(t, /A\./); assert.match(t, /B\./); assert.match(t, /C\./);
    assert.doesNotMatch(t, /\bD\./, "at most four hops");
    assert.equal(t.split("Read me.").length, 2, "code spans are not imports");
    assert.deepEqual(p.notes.map((n) => n.name), ["Personal instructions"], "rules already imported are not loaded twice");
    assert.deepEqual(p.skipped, []);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("MR6 @ imports in a personal rule resolve from the rules folder; the home folder and outside paths are skipped and said", async () => {
  const d = repo({ "docs/guide.md": "Guide." });
  try {
    const p = await personalInstructions(d, "@~/notes/mine.md and @/etc/passwd", { "a.md": "A. @b.md @docs/guide.md", "b.md": "B." });
    assert.equal(p.notes.find((n) => n.name === "Personal rule a.md").text.includes("B."), true);
    assert.equal(p.notes.find((n) => n.name === "Personal rule a.md").text.includes("Guide."), true);
    assert.deepEqual(p.skipped.map((s) => s.token), ["~/notes/mine.md", "/etc/passwd"]);
    const line = skippedImportsNote(p.skipped);
    assert.match(line, /^Not imported: @~\/notes\/mine\.md in Personal instructions \(it is in a home folder, which Coder's machine doesn't have: add it as a personal rule in \/memory, or put it in the repository\); @\/etc\/passwd in Personal instructions \(it is outside the repository/);
    assert.doesNotMatch(line, /Claude|Anthropic/);
    assert.equal(skippedImportsNote([]), "");
    assert.match(server, /if \(personal\.skipped\.length\) t\.events\.push\(\{ at: Date\.now\(\), type: "note", text: skippedImportsNote\(personal\.skipped\) \}\);/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("MR7 imported repository files keep the repository's exclusions and Read deny rules", async () => {
  const d = repo({ "secret.md": "SECRET", "ok.md": "fine" });
  try {
    const p = await personalInstructions(d, "@secret.md @ok.md", {}, { withhold: (rel) => (rel === "secret.md" ? "a Read deny rule covers it" : "") });
    assert.doesNotMatch(p.notes[0].text, /SECRET/);
    assert.match(p.notes[0].text, /fine/);
    assert.deepEqual(p.withheld, [{ path: "secret.md", why: "a Read deny rule covers it" }]);
    const q = await personalInstructions(d, "@ok.md", {}, { excludes: ["ok.md"] });
    assert.doesNotMatch(q.notes[0].text, /fine/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ── 4. THE PAGE ──
test("MR8 the page: /memory lists personal rules with New personal rule; no vendor names", () => {
  const fn = page.slice(page.indexOf("async function showMemory()"), page.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));
  assert.match(fn, /row\('rule:new', 'New personal rule', 'A rule for all your repositories'\)/);
  assert.match(fn, /JSON\.stringify\(\{ rule: name, text \}\)/);
  assert.match(fn, /JSON\.stringify\(\{ rule: ruleOf\(open\), text: '' \}\)/);
  assert.doesNotMatch(fn, /Claude|Anthropic/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

test("MR9 the page: /memory adds, opens, edits and deletes a personal rule", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, context: { window: 500000, used: 20000, model: "Grok 4.7", parts: [], memory: [{ name: "Personal instructions", tokens: 10 }, { name: "Personal rule preferences.md", tokens: 5 }, { name: "/work/shop/CLAUDE.md", tokens: 900 }] } };
  let rules = { "preferences.md": "Short answers.", "api.md": "---\npaths:\n  - \"src/api/**/*.ts\"\n---\nValidate input." };
  const api = (m, p, body) => {
    if (m === "POST" && p === "/api/coder/memory") { const b = JSON.parse(body); if ("rule" in b) { if (b.text) rules[b.rule] = b.text; else delete rules[b.rule]; return { ok: true, personalRules: rules }; } return { ok: true }; }
    return ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "Hi", at }, { type: "text", text: "Hello.", at }], queue: [] },
      "GET /api/coder/settings": { prefs: { autoMemoryEnabled: true } },
      "GET /api/coder/memory": { ok: true, personal: "Use tabs.\n@rules/preferences.md", personalRules: rules, memory: "", memoryFiles: {} },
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
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname, route.request().postData() || "")) });
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    mkdirSync(SHOTS, { recursive: true });
    const shot = (n) => pg.screenshot({ path: path.join(SHOTS, "memory-1202-" + n + ".png") });
    await pg.waitForFunction(() => /Hello\./.test(document.body.textContent), null, { timeout: 15000 });
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory");
    const list = await pg.textContent(".cd-memory");
    for (const w of ["preferences.md", "Loads in every chat", "api.md", "Loads for matching files (paths:)", "New personal rule"]) assert.ok(list.includes(w), w);
    assert.ok(!list.includes("Personal rule preferences.md"), "a personal rule is not listed as a project file");
    await shot("list");
    await pg.click('[data-mem="personal"]');
    assert.match(await pg.textContent(".cd-memory"), /@rules\/name\.md one of your personal rules/);
    await shot("personal-imports");
    await pg.click("#cdMemBack");
    await pg.click('[data-mem="rule:new"]');
    await pg.fill("#cdMemName", "testing.md");
    // (The rule form since 2026-12-01: "Only these files" writes the paths: front matter.)
    await pg.selectOption("#cdRuleScope", "paths");
    await pg.fill("#cdRulePaths", "**/*.test.mjs");
    await pg.fill("#cdMemText", "Use node:test.");
    await shot("new-rule");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved\. New messages use it\./.test(document.querySelector(".cd-memory").textContent));
    assert.equal(rules["testing.md"], "---\npaths:\n  - \"**/*.test.mjs\"\n---\n\nUse node:test.");
    await pg.click("#cdMemBack");
    await pg.click('[data-mem="rule:preferences.md"]');
    assert.equal(await pg.inputValue("#cdMemText"), "Short answers.");
    await shot("open-rule");
    await pg.click("#cdMemDel");
    await pg.waitForFunction(() => /Deleted\./.test(document.querySelector(".cd-memory").textContent));
    assert.equal("preferences.md" in rules, false);
    assert.ok(!(await pg.textContent(".cd-memory")).includes("preferences.md"));
    await shot("deleted");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("MR10 /memory's read-only project list leaves out personal entries even when /context names them with a folder in front (live test, 2026-12-01)", () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const m = /filter\(\(n\) => n && !\/\(\^\|\\\/\)Personal \(rule \.\+\|instructions\)\$\/\.test\(n\)/.exec(src);
  assert.ok(m, "the filter is there");
  const re = /(^|\/)Personal (rule .+|instructions)$/;
  for (const n of ["Personal instructions", "Personal rule a.md", "/data/work/x/Personal rule greeting.md", "/data/work/x/Personal instructions"]) assert.ok(re.test(n), n);
  assert.ok(!re.test("/data/work/x/CLAUDE.md"));
});
