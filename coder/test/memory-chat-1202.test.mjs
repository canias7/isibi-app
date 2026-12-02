// CODER CHANGES THE OWNER'S PERSONAL INSTRUCTIONS AND RULES FROM A CHAT (owner, 2026-12-02: the Memory page is view only; all
// adding, changing and deleting happens through Coder in a chat). At a job's start they are real files in the machine's home
// (.coder/CODER.md, .coder/rules/<name>.md with `paths:` front matter); at its end what changed goes back to the Worker,
// which saves it within the limits (the job's change winning, as the auto memory's merge) and shows a card in the chat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, unlinkSync, symlinkSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writePersonalFiles, readPersonalFiles, personalFilesText, contextTextPieces, PERSONAL_FILE } from "../container/server.mjs";
import { memoryFilesBase } from "../container/memory-files.mjs";
import { savePersonalFromJob, memoryCards, savedCard, readPersonal, readPersonalRules, personalEditedKey } from "../src/coder-memory.mjs";

const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
function fakeBucket() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
}
const API = "---\npaths:\n  - \"src/api/**\"\n---\n\nEvery API error returns JSON.";

test("PC1 the files appear in the machine's home at a job's start; stale rules go; read back as written", async () => {
  const home = mkdtempSync(join(tmpdir(), "pc1-"));
  try {
    mkdirSync(join(home, ".coder", "rules"), { recursive: true });
    writeFileSync(join(home, ".coder", "rules", "old.md"), "gone");
    const start = await writePersonalFiles(home, "Use pnpm.", { "api-errors.md": API, "../bad.md": "no" });
    assert.equal(readFileSync(join(home, ".coder", PERSONAL_FILE), "utf8"), "Use pnpm.");
    assert.equal(readFileSync(join(home, ".coder", "rules", "api-errors.md"), "utf8"), API);
    assert.equal(existsSync(join(home, ".coder", "rules", "old.md")), false, "a rule the account no longer has is removed");
    assert.deepEqual(start, { "CODER.md": "Use pnpm.", "rules/api-errors.md": API });
    // No personal text: no CODER.md, so Coder can make one.
    await writePersonalFiles(home, "", {});
    assert.equal(existsSync(join(home, ".coder", "CODER.md")), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("PC2 Coder's edits, a new rule and a deletion sync back: only what the job changed, saved with a card each", async () => {
  const home = mkdtempSync(join(tmpdir(), "pc2-"));
  const b = fakeBucket();
  try {
    b.m.set("coder/u1/instructions/CODER.md", "Use pnpm.");
    b.m.set("coder/u1/instructions/rules.json", JSON.stringify({ "tests.md": "Run the tests.", "style.md": "Short." }));
    const start = await writePersonalFiles(home, await readPersonal(b, "u1"), await readPersonalRules(b, "u1"));
    // What Coder does with its file tools during the job.
    writeFileSync(join(home, ".coder", "CODER.md"), "Use pnpm.\nAnswer briefly.");
    writeFileSync(join(home, ".coder", "rules", "api-errors.md"), API);
    unlinkSync(join(home, ".coder", "rules", "tests.md"));
    // Meanwhile another chat changed style.md: the job did not touch it, so it stays.
    b.m.set("coder/u1/instructions/rules.json", JSON.stringify({ "tests.md": "Run the tests.", "style.md": "Short and plain." }));
    const after = await readPersonalFiles(home);
    const base = memoryFilesBase(start, after);
    assert.deepEqual(Object.keys(base).sort(), ["CODER.md", "rules/api-errors.md", "rules/tests.md"]);
    const r = await savePersonalFromJob(b, "u1", after, base);
    assert.equal(r.refused, "");
    assert.equal(await readPersonal(b, "u1"), "Use pnpm.\nAnswer briefly.");
    assert.deepEqual(await readPersonalRules(b, "u1"), { "api-errors.md": API, "style.md": "Short and plain." });
    assert.deepEqual(r.cards.map((c) => c.text), ["✓ Saved personal instructions", "✓ Saved personal rule · api-errors · Applies to src/api/**", "✓ Deleted personal rule · tests"]);
    assert.deepEqual(r.cards[1].saved, { ok: true, verb: "Saved", what: "personal rule", name: "api-errors", applies: ["src/api/**"] });
    const ed = JSON.parse(b.m.get(personalEditedKey("u1")));
    assert.ok(ed.personal && ed["rule:api-errors.md"] && ed["rule:tests.md"]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("PC3 the Worker's limits: 40,000 characters a file, names 60, paths 500 in all, 50 rules; a refusal is a card and told to Coder", async () => {
  const b = fakeBucket();
  const one = async (name, text) => savePersonalFromJob(b, "u1", { [name]: text }, { [name]: null });
  let r = await one("CODER.md", "x".repeat(40_001));
  assert.match(r.cards[0].text, /^✗ Not saved · personal instructions · Each file can be up to 40,000 characters\.$/);
  assert.match(r.refused, /personal instructions: Each file can be up to 40,000/);
  assert.equal((await one("CODER.md", "x".repeat(40_000))).refused, "");
  r = await one("rules/" + "a".repeat(61) + ".md", "x"); assert.match(r.refused, /60 characters/);
  assert.equal((await one("rules/" + "a".repeat(60) + ".md", "x")).refused, "");
  const wide = "---\npaths:\n" + Array.from({ length: 60 }, (_, i) => "  - \"src/folder" + i + "/**\"").join("\n") + "\n---\n\nx";
  r = await one("rules/wide.md", wide); assert.match(r.refused, /paths can be up to 500/);
  r = await one("rules/big.md", "x".repeat(40_001)); assert.match(r.refused, /40,000/);
  for (let i = 0; i < 48; i++) await one("rules/r" + i + ".md", "x");
  assert.equal(Object.keys(await readPersonalRules(b, "u1")).length, 49);
  assert.equal((await one("rules/fifty.md", "x")).refused, "");
  r = await one("rules/fifty-one.md", "x"); assert.match(r.refused, /up to 50 personal rules/);
  assert.equal((await savePersonalFromJob(b, "u1", { "rules/r0.md": "changed" }, { "rules/r0.md": "x" })).refused, "", "a rule already there can still change at 50");
  // Told to Coder with the next message, and gone once a job saves cleanly.
  assert.match(routes, /if \(pf\.refused\) meta\.personalRefused = pf\.refused\.slice\(0, 2000\); else delete meta\.personalRefused;/);
  assert.match(routes, /personalRefused: body\.fromGithub !== true && typeof meta\.personalRefused === "string" \? meta\.personalRefused : undefined,/);
  assert.match(personalFilesText("/home/dev", "personal rule wide: A rule's paths can be up to 500 characters in all."), /NOT SAVED LAST TIME[^\n]*personal rule wide/);
});

test("PC4 Coder is told where the files are, what \"my instructions\" means and how to set paths; never a vendor's name", () => {
  const t = personalFilesText("/home/dev");
  for (const w of ["/home/dev/.coder/CODER.md", "/home/dev/.coder/rules/", "\"my instructions\"", "\"my personal rule\"", "paths:\n  - \"src/api/**\"", "Set `paths:` from the files and folders the owner mentions", "40,000 characters", "500 characters", "at most 50 rules"]) assert.ok(t.includes(w), w);
  assert.doesNotMatch(t, /Claude|Anthropic/);
  const pieces = contextTextPieces([{ name: "Personal files", personalFiles: true, text: t }], null, "", [], "");
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].key, "i:THE OWNER'S PERSONAL FILES");
  assert.doesNotMatch(pieces[0].text, /THE REPO'S OWN INSTRUCTIONS|PERSONAL RULE \(/);
  // Wired into the job: written at its start (Coder's chat only, never from GitHub), read back at its end.
  assert.match(server, /if \(!gloopy && home && !LOCAL && body\.github !== true\) \{\n\s+personalStart = await writePersonalFiles\(home, body\.personal, body\.personalRules,/);
  assert.match(server, /const personalNow = personalStart \? await readPersonalFiles\(home\)/);
  assert.match(server, /return personalBase && Object\.keys\(personalBase\)\.length \? \{ personalFiles: personalNow, personalBase \} : \{\};/);
  assert.match(server, /cwd: t\.cwd \}; \}, async \(e\) => crashed/);
  assert.match(server, /\.\.\.\(await personalBack\(\)\),/);
  // The home's .coder is a protected folder: Coder's edits there ask as any other file there does.
  assert.match(readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8"), /PROTECTED_DIRS = \[[^\]]*"\.coder"\]/);
});

test("PC5 a home whose .coder is a link is never written through", async () => {
  const home = mkdtempSync(join(tmpdir(), "pc5-")), other = mkdtempSync(join(tmpdir(), "pc5o-"));
  try {
    symlinkSync(other, join(home, ".coder"));
    assert.equal(await writePersonalFiles(home, "x", { "a.md": "y" }), null);
    assert.equal(existsSync(join(other, "CODER.md")), false);
    assert.deepEqual(await readPersonalFiles(home), {});
  } finally { rmSync(home, { recursive: true, force: true }); rmSync(other, { recursive: true, force: true }); }
});

test("PC6 auto memory changed in the chat gets the same cards: saved, edited and deleted", () => {
  const base = { "project_pm.md": "---\nname: Package manager\n---\n\npnpm", "user_new.md": null, "feedback_x.md": "---\nname: Old\n---\n\nx" };
  const after = { "user_new.md": "---\nname: Role\n---\n\nDesigner", "feedback_x.md": "---\nname: Commit style\n---\n\ny" };
  assert.deepEqual(memoryCards(base, after, base).map((c) => c.text), ["✓ Saved memory · Commit style", "✓ Deleted memory · Package manager", "✓ Saved memory · Role"]);
  assert.match(routes, /for \(const c of memoryCards\(s\.result\.memoryFilesBase, cleanMemoryFiles\(s\.result\.memoryFiles\), s\.result\.memoryFilesBase\)\) fresh\.push/);
  assert.match(routes, /for \(const c of pf\.cards\) fresh\.push\(\{ at: Date\.now\(\), \.\.\.c \}\);/);
  // The page draws them as small cards (a refused one in the warning colour).
  assert.match(page, /e\.saved && typeof e\.saved === 'object' \? ' cd-savecard' \+ \(e\.saved\.ok === false \? ' cd-note-warn' : ''\)/);
  assert.equal(savedCard({ verb: "Saved", what: "personal instructions" }).text, "✓ Saved personal instructions");
});
