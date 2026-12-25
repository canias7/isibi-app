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
import { memoryRoute, personalKey, PERSONAL_MAX, readPersonal, savePersonalFromJob } from "../src/coder-memory.mjs";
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
test("MEM1 personal instructions: kept per account, read back; saved from Coder's chat or the page's Edit (2026-12-24), refused over 40,000 characters", async () => {
  const b = fakeBucket(), url = new URL("https://x.test/api/coder/memory");
  assert.equal(personalKey("u1"), "coder/u1/instructions/CODER.md");
  assert.equal(PERSONAL_MAX, 40000);
  let s = await savePersonalFromJob(b, "u1", { "CODER.md": "Always use pnpm." }, { "CODER.md": null });
  assert.equal(s.refused, "");
  assert.equal(await readPersonal(b, "u1"), "Always use pnpm.");
  assert.equal(await readPersonal(b, "u2"), "", "another account has none");
  let r = await memoryRoute(req("GET"), b, "u1", url);
  assert.equal((await r.json()).personal, "Always use pnpm.");
  s = await savePersonalFromJob(b, "u1", { "CODER.md": "x".repeat(PERSONAL_MAX + 1) }, { "CODER.md": "Always use pnpm." });
  assert.match(s.refused, /40,000 characters/);
  assert.equal(await readPersonal(b, "u1"), "Always use pnpm.", "kept as it was");
  await savePersonalFromJob(b, "u1", {}, { "CODER.md": "Always use pnpm." });
  assert.equal(b.m.has(personalKey("u1")), false, "a removed file removes it");
  const kept = JSON.stringify([...b.m]);
  r = await memoryRoute(req("POST", { personal: "x" }), b, "u1", url);
  assert.equal(r.status, 400, "a save that names no file saves nothing");
  assert.equal((await memoryRoute(req("POST", { item: "personal", was: "", text: "x".repeat(PERSONAL_MAX + 1) }), b, "u1", url)).status, 400, "Edit has the same limit");
  assert.equal(JSON.stringify([...b.m]), kept);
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
  assert.match(server, /const memVars = withRepoOwn\(insVars, \{ \.\.\.insMine\.user, \.\.\.\(body\.prefs && body\.prefs\.autoMemoryOff === true \? \{ CODER_AUTO_MEMORY_ENABLED: "false" \} : \{\}\) \}\);/);
});

test("MEM4 /memory's files: MEMORY.md and topic files read with the chats' keys; only an open file is saved over, and only while it is what was opened", async () => {
  const b = fakeBucket(), url = new URL("https://x.test/api/coder/memory?repo=ana/shop");
  b.m.set("coder/u1/memory/ana__shop.md", "- [Testing](feedback_testing.md) — run all tests");
  b.m.set("coder/u1/memory/ana__shop.files.json", JSON.stringify({ "feedback_testing.md": "Run the full suite.", "../x.md": "no" }));
  const got = await (await memoryRoute(req("GET"), b, "u1", url)).json();
  assert.equal(got.memory, "- [Testing](feedback_testing.md) — run all tests");
  assert.deepEqual(got.memoryFiles, { "feedback_testing.md": "Run the full suite." });
  const kept = JSON.stringify([...b.m]), item = "mem:feedback_testing.md";
  for (const [m, body, status] of [["PUT", { repo: "ana/shop", item, was: "Run the full suite.", text: "x" }, 405], ["POST", { repo: "ana/shop", name: "feedback_testing.md", text: "" }, 400],
    ["POST", { repo: "ana/shop", item, was: "Older text.", text: "x" }, 409], ["POST", { repo: "ana/shop", item: "mem:new.md", was: null, text: "x" }, 409], ["POST", { repo: "ana/shop", item: "mem:../x.md", was: "no", text: "x" }, 404], ["DELETE", { repo: "ana/shop", item }, 405]])
    assert.equal((await memoryRoute(req(m, body), b, "u1", url)).status, status, m + " " + JSON.stringify(body));
  assert.equal(JSON.stringify([...b.m]), kept, "nothing was written");
  assert.equal((await memoryRoute(req("POST", { repo: "ana/shop", item, was: "Run the full suite.", text: "Run the quick tests." }), b, "u2", url)).status, 409, "another account's own memory has no such file");
  assert.equal(JSON.stringify([...b.m]), kept);
  assert.equal((await memoryRoute(req("POST", { repo: "ana/shop", item, was: "Run the full suite.", text: "Run the quick tests." }), b, "u1", url)).status, 200);
  assert.match(JSON.parse(b.m.get("coder/u1/memory/ana__shop.files.json"))["feedback_testing.md"], /Run the quick tests\./);
});

// (MEM5: the old Memory screen; replaced by test/memory-page-1201.test.mjs, 2026-12-02.)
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
test("MEM7 a CODER.md loads whole past the old 100,000 characters, and one over 4 MiB loads none of it", async () => {
  assert.equal(CLAUDE_MD_MAX_BYTES, 4194304);
  assert.equal(NOTES_MAX, 1_000_000);
  const dir = mkdtempSync(join(tmpdir(), "mem1201-"));
  try {
    const big = "Rule: keep it short.\n".repeat(10_000); // 210,000 characters
    writeFileSync(join(dir, "CODER.md"), big);
    let ins = await repoInstructions(dir);
    assert.equal(ins.notes[0].text, big.slice(0, -1) === ins.notes[0].text ? big.slice(0, -1) : big, "whole");
    assert.equal(ins.sizes["CODER.md"], big.length);
    writeFileSync(join(dir, "CODER.md"), "x".repeat(CLAUDE_MD_MAX_BYTES + 1));
    writeFileSync(join(dir, "CODER.local.md"), "Local note.");
    ins = await repoInstructions(dir);
    assert.deepEqual(ins.tooBig, ["CODER.md"]);
    assert.deepEqual(ins.notes.map((x) => x.name), ["CODER.local.md"]);
    assert.equal(tooBigNote("CODER.md"), "Not loaded: CODER.md is over 4 MiB, so none of it loads. Trim it, or split it into path-scoped rules.");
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
  const w = largeInstructionNotes([{ name: "CODER.md", text: "…" }, { name: ".coder/CODER.md", text: "short" }], { "CODER.md": 52_300 });
  assert.deepEqual(w, ["Large instruction file: CODER.md is 52,300 characters (over 40,000). A file this long takes more of the conversation and may be followed less closely: trim what isn't needed in every chat, or move parts into path-scoped rules."]);
  assert.doesNotMatch(w[0], /Claude(?!\.md)|Anthropic/);
  assert.match(server, /if \(!gloopy && \(!Array\.isArray\(body\.messages\) \|\| body\.messages\.length <= 1\)\) for \(const text of largeInstructionNotes\(ins\.notes, ins\.sizes\)\)/);
});

// ── THE SCREEN IN A BROWSER (screenshots: MEM_SHOTS, else docs/screens/memory-1201-*.png) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

// (MEM10: the old Memory screen; replaced by test/memory-page-1201.test.mjs, 2026-12-02.)
