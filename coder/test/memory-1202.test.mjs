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
import { memoryRoute, personalRulesKey, readPersonalRules, savePersonalFromJob } from "../src/coder-memory.mjs";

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
test("MR1 personal rules: saved per account from Coder's chat, read back, deleted, bad names and full folders refused", async () => {
  const b = fakeBucket(), url = new URL("https://x.test/api/coder/memory");
  assert.equal(personalRulesKey("u1"), "coder/u1/instructions/rules.json");
  let s = await savePersonalFromJob(b, "u1", { "rules/preferences.md": "Short answers." }, { "rules/preferences.md": null });
  assert.equal(s.refused, "");
  assert.deepEqual(await readPersonalRules(b, "u1"), { "preferences.md": "Short answers." });
  assert.deepEqual(await readPersonalRules(b, "u2"), {}, "another account has none");
  const r = await memoryRoute(req("GET"), b, "u1", url);
  assert.deepEqual((await r.json()).personalRules, { "preferences.md": "Short answers." });
  for (const rule of ["../x.md", ".hidden.md", "notes.txt"]) { s = await savePersonalFromJob(b, "u1", { ["rules/" + rule]: "x" }, { ["rules/" + rule]: null }); assert.match(s.refused, /file name/, rule); }
  s = await savePersonalFromJob(b, "u1", { "rules/big.md": "x".repeat(40_001) }, { "rules/big.md": null });
  assert.match(s.refused, /40,000/);
  const many = {}, base = {};
  for (let i = 0; i < 49; i++) { many["rules/r" + String(i).padStart(2, "0") + ".md"] = "x"; base["rules/r" + String(i).padStart(2, "0") + ".md"] = null; }
  await savePersonalFromJob(b, "u1", many, base);
  s = await savePersonalFromJob(b, "u1", { "rules/zz.md": "one too many" }, { "rules/zz.md": null });
  assert.match(s.refused, /up to 50 personal rules/);
  await savePersonalFromJob(b, "u1", {}, { "rules/preferences.md": "Short answers." });
  assert.equal("preferences.md" in (await readPersonalRules(b, "u1")), false, "a removed file deletes it");
});

test("MR2 the Worker sends the personal rules with each message (not for a job from GitHub)", () => {
  assert.match(routes, /const personalRulesP = soon\(async \(\) => \(body\.fromGithub === true \? \{\} : readPersonalRules\(bucket, uid\)\)\);/);
  assert.match(routes, /personalRules: Object\.keys\(personalRules\)\.length \? personalRules : undefined/);
  assert.match(server, /personalInstructions\(dir, own \? own\.personal : body\.personal, own \? own\.personalRules : body\.personalRules, \{ excludes: mdExcludes, withhold: insWithhold, home: LOCAL \? LOCAL\.home : "", local: !!LOCAL \}\)/);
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

test("MR4 none without a repository's folder still loads the rules; a long rule with no paths is whole; the machine adds them first", async () => {
  const p = await personalInstructions("", "", { "x.md": "y".repeat(NOTE_ONE_MAX + 10) });
  assert.equal(p.notes.length, 1);
  assert.equal(p.notes[0].text.length, NOTE_ONE_MAX + 10);
  assert.equal(personalRuleName("x.md"), "Personal rule x.md");
  assert.match(server, /if \(personal\.notes\.length\) ins\.notes\.unshift\(\.\.\.personal\.notes\);/);
  assert.match(server, /if \(personal\.later\.length\) ins\.later\.unshift\(\.\.\.personal\.later\);/);
});

// ── 3. @ IMPORTS ──
test("MR5 @ imports in the personal file: other personal files, the repository's files, four hops at most", async () => {
  const d = repo({ "README.md": "Read me. @docs/a.md", "docs/a.md": "A. @b.md", "docs/b.md": "B. @c.md", "docs/c.md": "C. @d.md", "docs/d.md": "D." });
  try {
    const rules = { "git.md": "Small commits. @../CODER.md", "style.md": "---\npaths: src/**\n---\nTwo spaces." };
    const p = await personalInstructions(d, "Mine.\n@rules/git.md\n@~/.coder/rules/style.md\n`@README.md` stays literal\n@README.md", rules);
    const t = p.notes[0].text;
    assert.match(t, /Small commits\./, "a relative import of a personal rule");
    assert.match(t, /Two spaces\./, "@~/.coder/rules/ is the personal rules folder");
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
    assert.match(line, /^Not imported: @~\/notes\/mine\.md in Personal instructions \(it is in a home folder, which Coder's machine doesn't have: ask Coder to add it as a personal rule, or put it in the repository\); @\/etc\/passwd in Personal instructions \(it is outside the repository/);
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
// (MR8: the old Memory screen; replaced by test/memory-page-1201.test.mjs, 2026-12-02.)
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

// (MR9: the old Memory screen; replaced by test/memory-page-1201.test.mjs, 2026-12-02.)
// (MR10: the old Memory screen's project list; that list is gone since 2026-12-02.)
