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
  const notes = [{ name: "CODER.md", text: "a" }, { name: ".coder/rules/x.md", text: "b" }, { name: "AGENTS.md", text: "c" }];
  const w = largeInstructionNotes(notes, { "CODER.md": 39_000, ".coder/rules/x.md": 39_000, "AGENTS.md": 30_000 });
  assert.equal(w.length, 1, "no file alone is over 40,000");
  assert.equal(w[0], "Instruction files are long together: the 3 files loaded come to 108,000 characters (over 100,000 in all). That much takes a big share of the conversation and may be followed less closely: trim what isn't needed in every chat, or move parts into path-scoped rules that load only for matching files.");
  assert.ok(!largeInstructionNotes(notes, { "CODER.md": 50_000, ".coder/rules/x.md": 50_000, "AGENTS.md": 0 }).some((x) => /together/.test(x)), "exactly 100,000: no combined note");
  assert.equal(largeInstructionNotes(notes, { "CODER.md": 60_000, ".coder/rules/x.md": 50_000 }).length, 3, "two per-file notes and the combined one");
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
  assert.match(t, /ask_user \(one multi-select question\): create a CODER\.md file in the repository's root/);
  assert.match(t, /skills \(\.coder\/skills\/<name>\/SKILL\.md/);
  assert.match(t, /hooks \(commands in \.coder\/settings\.json/);
  assert.match(t, /agent tool \(subagent_type Explore\)/);
  assert.match(t, /AGENTS\.md, .*\.devin\/rules\/, \.windsurf\/rules\/ or \.windsurfrules, and \.clinerules/);
  assert.match(t, /3\. Fill the gaps with ask_user/);
  assert.match(t, /4\. Present the proposal before writing/);
  assert.match(t, /Write only what the owner approves/);
  assert.doesNotMatch(t, /CODER\.local\.md/);
  assert.doesNotMatch(t, VENDOR);
  assert.match(slashTurn("/init focus on the API").text, /The owner added: focus on the API$/);
  assert.match(page, /\['\/init', 'Write CODER\.md, what Coder should know about this project, and offer skills and hooks [^']*asks first, and shows you all of it before it writes'\]/);
});

test("M4-4 rules files: names checked; made empty in .coder/rules/; refuses one there, a link, or a file in the folder's place", async () => {
  assert.equal(ruleFileName("testing"), ".coder/rules/testing.md");
  assert.equal(ruleFileName("api-style.md"), ".coder/rules/api-style.md");
  for (const bad of ["", "../x", "a/b", "Big", ".hidden", "a..b", "x".repeat(61)]) assert.equal(ruleFileName(bad), "", bad);
  assert.equal(isMemoryNewFile(".coder/rules/testing.md"), true);
  assert.equal(isMemoryNewFile(".coder/rules/../x.md"), false);
  assert.equal(isMemoryNewFile("CODER.local.md"), false, "never the personal file");
  const root = mkdtempSync(join(tmpdir(), "m1204r-")), dir = join(root, "c1");
  mkdirSync(dir);
  try {
    const r = await newMemoryFile(dir, ".coder/rules/testing.md", { root });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(readFileSync(join(dir, ".coder/rules/testing.md"), "utf8"), "");
    assert.match((await newMemoryFile(dir, ".coder/rules/testing.md", { root })).why, /already in the repository/);
    symlinkSync("/etc/passwd", join(dir, ".coder/rules/link.md"));
    assert.equal((await newMemoryFile(dir, ".coder/rules/link.md", { root })).ok, false, "never through a link");
    const d2 = join(root, "c2"); mkdirSync(d2); symlinkSync("/tmp", join(d2, ".coder"));
    assert.match((await newMemoryFile(d2, ".coder/rules/a.md", { root })).why, /not a plain folder/);
    const d3 = join(root, "c3"); mkdirSync(join(d3, ".coder"), { recursive: true }); writeFileSync(join(d3, ".coder/rules"), "x");
    assert.match((await newMemoryFile(d3, ".coder/rules/a.md", { root })).why, /not a plain folder/);
  } finally { rmSync(root, { recursive: true, force: true }); }
  assert.match(routes, /name = "\.coder\/rules\/" \+ rn \+ "\.md";/);
  assert.doesNotMatch(page, /CODER\.local\.md'\)/);
});

// ── THE PAGE IN A BROWSER (screenshots: MEM_SHOTS, else docs/screens/memory-1204-*.png) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

// (M4-5: the old Memory screen; replaced by test/memory-page-1201.test.mjs, 2026-12-02.)
