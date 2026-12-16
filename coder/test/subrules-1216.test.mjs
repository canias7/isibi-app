// PERSONAL RULES IN SUB FOLDERS (2026-12-16). The Memory page listed the rules in sub folders of ~/.coder/rules/, but local
// chats read only the folder's own files, so a rule like ~/.coder/rules/frontend/style.md was shown and never used. As Claude
// Code ("All `.md` files are discovered recursively, so you can organize rules into subdirectories like `frontend/` or
// `backend/`"), chats now read every .md file in ~/.coder/rules and its sub folders, the same as the folder's .coder/rules,
// with `paths:` frontmatter the same way; and "+ New rule" for a personal rule takes a sub folder name ("frontend/style").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { userInstructions, withAccount } from "../container/coder-local.mjs";
import { personalInstructions, personalRuleKey, contextText, repoInstructions } from "../container/server.mjs";

const require = createRequire(import.meta.url);
const { makeMemory } = require("../desktop/memory.js");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const FN = PAGE.slice(PAGE.indexOf("async function showMemory()"), PAGE.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));
const put = (f, t) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, t); };

test("SR1 a local chat reads ~/.coder/rules and its sub folders: .md files only (lower case, as the page), no hidden names, in name order", () => {
  const home = mkdtempSync(path.join(tmpdir(), "sr1-"));
  try {
    const R = path.join(home, ".coder", "rules");
    put(path.join(R, "tone.md"), "Be brief.");
    put(path.join(R, "frontend", "style.md"), "Small buttons.");
    put(path.join(R, "frontend", "forms", "inputs.MD"), "Label every input.");
    put(path.join(R, "backend", "api.md"), "---\npaths:\n  - \"src/api/**\"\n---\nReturn JSON errors.");
    put(path.join(R, "frontend", "notes.txt"), "Not a rule.");
    put(path.join(R, ".hidden", "secret.md"), "Hidden folder.");
    put(path.join(R, "frontend", ".draft.md"), "Hidden file.");
    const u = userInstructions(home);
    assert.deepEqual(Object.keys(u.rules), ["backend/api.md", "frontend/style.md", "tone.md"], "inputs.MD is not on the page either");
    assert.equal(u.rules["frontend/style.md"], "Small buttons.");
    // (And they go with the turn as they are.)
    assert.deepEqual(Object.keys(withAccount({}, { mine: u }).personalRules).sort(), Object.keys(u.rules).sort());
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("SR2 a linked rule file or folder is passed by, as the Memory page does (it never shows or writes through a link)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "sr2-")), shared = mkdtempSync(path.join(tmpdir(), "sr2s-"));
  try {
    const R = path.join(home, ".coder", "rules");
    put(path.join(shared, "team.md"), "Team rule.");
    put(path.join(R, "own.md"), "Own rule.");
    symlinkSync(shared, path.join(R, "shared"));
    symlinkSync(path.join(shared, "team.md"), path.join(R, "team.md"));
    symlinkSync(R, path.join(R, "loop"));
    assert.deepEqual(Object.keys(userInstructions(home).rules), ["own.md"]);
  } finally { rmSync(home, { recursive: true, force: true }); rmSync(shared, { recursive: true, force: true }); }
});

test("SR2b the chat reads exactly the personal rules the Memory page lists: names, links, depth, size and count", () => {
  const home = mkdtempSync(path.join(tmpdir(), "sr2b-")), shared = mkdtempSync(path.join(tmpdir(), "sr2bs-"));
  try {
    const R = path.join(home, ".coder", "rules");
    put(path.join(R, "a.md"), "A.");
    put(path.join(R, "UPPER.MD"), "Upper case.");
    put(path.join(R, "-dash.md"), "Starts with a dash.");
    put(path.join(R, "big.md"), "x".repeat(200_001));
    put(path.join(R, "edge.md"), "y".repeat(200_000));
    put(path.join(R, "1", "2", "3", "4", "deep.md"), "Four deep.");
    put(path.join(R, "1", "2", "3", "4", "5", "deeper.md"), "Five deep.");
    put(path.join(R, "sp ace", "x.md"), "A space in the folder.");
    put(path.join(shared, "s.md"), "Shared.");
    symlinkSync(shared, path.join(R, "linked"));
    for (let i = 0; i < 120; i++) put(path.join(R, "many", "r" + String(i).padStart(3, "0") + ".md"), "Rule " + i + ".");
    const page = makeMemory({ home, isTrusted: () => false }).instructions().rules, chat = userInstructions(home).rules;
    assert.deepEqual(Object.keys(chat), Object.keys(page), "the same rules, in the same order");
    assert.deepEqual(chat, page, "with the same text");
    assert.equal(Object.keys(chat).length, 100, "100 at most");
    assert.ok(chat["1/2/3/4/deep.md"] && !chat["1/2/3/4/5/deeper.md"], "4 sub folders deep");
    assert.ok(chat["edge.md"] && !chat["big.md"], "200 KB at most");
    for (const k of ["UPPER.MD", "-dash.md", "sp ace/x.md", "linked/s.md"]) assert.equal(k in chat, false, k);
  } finally { rmSync(home, { recursive: true, force: true }); rmSync(shared, { recursive: true, force: true }); }
});

test("SR3 a sub folder's rule loads like any personal rule: at the start, or with paths: only for matching files", async () => {
  const rules = { "frontend/style.md": "Small buttons.", "backend/api.md": "---\npaths:\n  - \"src/api/**\"\n---\nReturn JSON errors.", "tone.md": "Be brief. @frontend/style.md" };
  const p = await personalInstructions("", "", rules, { home: "/home/me", local: true });
  assert.deepEqual(p.notes.map((n) => n.name), ["Personal rule frontend/style.md", "Personal rule tone.md"], "in name order, each file once");
  assert.match(p.notes[0].text, /Small buttons\./);
  assert.doesNotMatch(p.notes[1].text, /Small buttons\./, "not loaded twice through tone.md's import");
  assert.deepEqual(p.later.map((x) => [x.name, x.globs, x.file]), [["Personal rule backend/api.md", ["src/api/**"], "backend/api.md"]]);
  const q = await personalInstructions("", "", { "frontend/style.md": "Small buttons. @../tone.md", "tone.md": "Be brief." }, { home: "/home/me", local: true });
  assert.deepEqual(q.notes.map((n) => n.name), ["Personal rule frontend/style.md"]);
  assert.match(q.notes[0].text, /Small buttons\.[\s\S]*Be brief\./, "an import relative to the sub folder");
  const text = contextText(q.notes, null, "");
  assert.ok(text.includes("in ~/.coder/rules/frontend/style.md on this computer"), text);
});

test("SR4 a personal rule's key: sub folders allowed, never .. or a hidden name", async () => {
  for (const ok of ["a.md", "frontend/style.md", "a/b/c/d/e.md"]) assert.equal(personalRuleKey(ok), true, ok);
  for (const bad of ["../x.md", "a/../x.md", ".hidden/x.md", "a/.x.md", "/abs.md", "a//b.md", "a/b.txt", "a/b.MD", "", 5, "a/b/c/d/e/f.md"]) assert.equal(personalRuleKey(bad), false, String(bad));
  const p = await personalInstructions("", "", { "../x.md": "Out.", ".hidden/y.md": "Hidden.", "ok/z.md": "In." });
  assert.deepEqual(p.notes.map((n) => n.name), ["Personal rule ok/z.md"]);
});

test("SR5 the folder's .coder/rules is read the same way: sub folders, .md only, paths: later", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sr5-"));
  try {
    put(path.join(dir, ".coder", "rules", "frontend", "style.md"), "Project small buttons.");
    put(path.join(dir, ".coder", "rules", "backend", "api.md"), "---\npaths:\n  - \"src/api/**\"\n---\nProject JSON errors.");
    put(path.join(dir, ".coder", "rules", "notes.txt"), "Not a rule.");
    const ins = await repoInstructions(dir);
    assert.ok(ins.notes.some((n) => n.name === ".coder/rules/frontend/style.md"));
    assert.ok(!ins.notes.some((n) => /notes\.txt/.test(n.name)));
    assert.deepEqual(ins.later.filter((x) => x.globs).map((x) => [x.name, x.globs]), [[".coder/rules/backend/api.md", ["src/api/**"]]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("SR6 the desktop app writes a personal rule in a sub folder, and refuses .., hidden names and links on the way", () => {
  const home = mkdtempSync(path.join(tmpdir(), "sr6-")), other = mkdtempSync(path.join(tmpdir(), "sr6o-"));
  try {
    const m = makeMemory({ home, isTrusted: () => false });
    assert.equal(m.write({ where: "rule", name: "frontend/style.md", text: "Small buttons.", base: null }).ok, true);
    assert.equal(readFileSync(path.join(home, ".coder", "rules", "frontend", "style.md"), "utf8"), "Small buttons.");
    assert.deepEqual(m.instructions().rules, { "frontend/style.md": "Small buttons." });
    assert.deepEqual(userInstructions(home).rules, { "frontend/style.md": "Small buttons." }, "what the page wrote, the chat reads");
    for (const bad of ["../x.md", "a/../x.md", ".hidden/x.md", "a/.x.md", "a/b/c/d/e/f.md"]) assert.equal(m.write({ where: "rule", name: bad, text: "x", base: null }).ok, false, bad);
    assert.equal(existsSync(path.join(home, ".coder", "x.md")), false);
    symlinkSync(other, path.join(home, ".coder", "rules", "linked"));
    const r = m.write({ where: "rule", name: "linked/x.md", text: "x", base: null });
    assert.equal(r.ok, false);
    assert.match(r.why, /link/);
    assert.equal(existsSync(path.join(other, "x.md")), false);
  } finally { rmSync(home, { recursive: true, force: true }); rmSync(other, { recursive: true, force: true }); }
});

test("SR7 the Memory page's + New rule takes a sub folder name for a personal rule too", () => {
  assert.match(FN, /const ruleName = \(t\) => \{/);
  assert.match(FN, /ruleName\(e\.name\)/);
  assert.doesNotMatch(FN, /ruleName\(e\.name, /);
  assert.match(FN, /like testing\.md or frontend\/style\.md/);
  assert.doesNotMatch(FN, /Claude|Anthropic/);
});
