// MEMORY ON /memory WITH ITS FIELDS (owner, 2026-12-01): add and edit an auto memory with a name, a description and a type;
// the Worker names the file and keeps MEMORY.md's line in step; the machine takes the latest copy at the start of each job,
// and a job's own changes at its end never undo an edit saved while it ran (the newer one wins).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, statSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import { memoryFields, memoryText, memoryFileName, memoryIndexLine, indexWithLine, indexFits, mergeMemoryFiles, mergeMemoryIndex, memoryFilesBase, memoryTopicName, MEMORY_TYPES } from "../container/memory-files.mjs";
import { memoryRoute } from "../src/coder-memory.mjs";
import { writeMemoryFiles, readMemoryFiles, writeMemory, readMemory, repoMemoryFile, isRepoInstructionFile, ruleParts } from "../container/server.mjs";
import { symlinkSync, lstatSync } from "node:fs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");

function fakeBucket() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
}
const url = new URL("https://x.test/api/coder/memory?repo=ana/shop");
const post = async (b, body) => { const r = await memoryRoute(new Request(url, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }), b, "u1", url); return { status: r.status, data: await r.json() }; };
const IDX = "coder/u1/memory/ana__shop.md", FILES = "coder/u1/memory/ana__shop.files.json";

test("M1205-1 file names: type + name, safe characters only, unique with -2, -3", () => {
  assert.equal(memoryFileName("feedback", "Commit messages"), "feedback_commit_messages.md");
  assert.equal(memoryFileName("user", "  Ana's role / team!  "), "user_ana_s_role_team.md");
  assert.equal(memoryFileName("project", "Café déjà vu"), "project_cafe_deja_vu.md");
  assert.equal(memoryFileName("reference", "!!!"), "reference_memory.md");
  assert.equal(memoryFileName("feedback", "Commit messages", { "feedback_commit_messages.md": "x" }), "feedback_commit_messages-2.md");
  assert.equal(memoryFileName("feedback", "Commit messages", { "feedback_commit_messages.md": "x", "feedback_commit_messages-2.md": "y" }), "feedback_commit_messages-3.md");
  const long = memoryFileName("project", "a".repeat(300));
  assert.ok(memoryTopicName(long) && long.length <= 100, long);
  assert.deepEqual(MEMORY_TYPES, ["feedback", "user", "project", "reference"]);
});

test("M1205-2 the front matter is Coder's own (name, description, type, modified) and reads back", () => {
  const t = memoryText({ name: "Commit messages", description: "Short\nand plain", type: "feedback", text: "Keep them under 50 characters." }, new Date("2026-12-01T10:00:00Z"));
  assert.equal(t, "---\nname: Commit messages\ndescription: Short and plain\ntype: feedback\nmodified: 2026-12-01T10:00:00.000Z\n---\n\nKeep them under 50 characters.");
  const f = memoryFields(t);
  assert.deepEqual([f.name, f.description, f.type, f.modified, f.text, f.front], ["Commit messages", "Short and plain", "feedback", "2026-12-01T10:00:00.000Z", "Keep them under 50 characters.", true]);
  assert.deepEqual(memoryFields("just text"), { name: "", description: "", type: "", modified: "", text: "just text", front: false });
  // The same keys the machine's memory instructions give Coder.
  assert.match(server, /`name:`, `description:` \(one line\) and `type:` \(one of user, feedback, project, reference\)/);
});

test("M1205-3 index lines: added, replaced by their (file.md) link, removed; other lines untouched", () => {
  const i0 = "# Memory\n- [Testing](feedback_testing.md) — run all tests\n";
  const i1 = indexWithLine(i0, "user_role.md", memoryIndexLine("user_role.md", "Role", "Ana is the owner"));
  assert.equal(i1, i0 + "- [Role](user_role.md) — Ana is the owner\n");
  const i2 = indexWithLine(i1, "feedback_testing.md", memoryIndexLine("feedback_testing.md", "Tests", ""));
  assert.equal(i2, "# Memory\n- [Tests](feedback_testing.md)\n- [Role](user_role.md) — Ana is the owner\n");
  assert.equal(indexWithLine(i2, "user_role.md", null), "# Memory\n- [Tests](feedback_testing.md)\n");
  assert.equal(indexWithLine(i2, "nothing.md", null), i2);
  assert.equal(indexFits("- a\n".repeat(200)), true);
  assert.equal(indexFits("- a\n".repeat(201)), false);
  assert.equal(indexFits("x".repeat(25001)), false);
});

test("M1205-4 the route: create adds the file and its index line; rename/redescribe changes the line; delete removes it", async () => {
  const b = fakeBucket();
  b.m.set(IDX, "# Notes\n- [Other](project_other.md) — keep me\n");
  let r = await post(b, { repo: "ana/shop", memory: { name: "Commit messages", description: "Keep them short", type: "feedback", text: "Under 50 characters." } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.file, "feedback_commit_messages.md");
  const saved = JSON.parse(b.m.get(FILES))["feedback_commit_messages.md"];
  assert.match(saved, /^---\nname: Commit messages\ndescription: Keep them short\ntype: feedback\nmodified: \d{4}-\d\d-\d\dT[\d:.]+Z\n---\n\nUnder 50 characters\.$/);
  assert.equal(b.m.get(IDX), "# Notes\n- [Other](project_other.md) — keep me\n- [Commit messages](feedback_commit_messages.md) — Keep them short\n");
  assert.equal(r.data.memory, b.m.get(IDX));
  // The same name again gets -2.
  r = await post(b, { repo: "ana/shop", memory: { name: "Commit messages", description: "", type: "feedback", text: "Again." } });
  assert.equal(r.data.file, "feedback_commit_messages-2.md");
  assert.match(b.m.get(IDX), /- \[Commit messages\]\(feedback_commit_messages-2\.md\)\n$/);
  // Rename + new description: the line changes in place.
  r = await post(b, { repo: "ana/shop", memory: { file: "feedback_commit_messages.md", name: "Commits", description: "Short, plain", type: "feedback", text: "Under 50 characters." } });
  assert.equal(r.status, 200);
  assert.equal(r.data.file, "feedback_commit_messages.md", "the file keeps its name");
  assert.equal(b.m.get(IDX), "# Notes\n- [Other](project_other.md) — keep me\n- [Commits](feedback_commit_messages.md) — Short, plain\n- [Commit messages](feedback_commit_messages-2.md)\n");
  // Only the text changes: the line stays as it is (the owner may have reworded it).
  const before = b.m.get(IDX).replace("— Short, plain", "— my own words");
  b.m.set(IDX, before);
  await post(b, { repo: "ana/shop", memory: { file: "feedback_commit_messages.md", name: "Commits", description: "Short, plain", type: "feedback", text: "Under 60 characters." } });
  assert.equal(b.m.get(IDX), before);
  // A raw save that changes the front matter's name updates the line too.
  await post(b, { repo: "ana/shop", name: "feedback_commit_messages-2.md", text: "---\nname: Second\ndescription: d2\ntype: feedback\n---\nAgain." });
  assert.match(b.m.get(IDX), /- \[Second\]\(feedback_commit_messages-2\.md\) — d2\n$/);
  assert.match(JSON.parse(b.m.get(FILES))["feedback_commit_messages-2.md"], /\nmodified: /, "a raw save is stamped too");
  // Delete: its line goes, the others stay.
  r = await post(b, { repo: "ana/shop", name: "feedback_commit_messages.md", text: "" });
  assert.equal(r.status, 200);
  assert.equal(b.m.get(IDX), "# Notes\n- [Other](project_other.md) — keep me\n- [Second](feedback_commit_messages-2.md) — d2\n");
  assert.ok(!("feedback_commit_messages.md" in JSON.parse(b.m.get(FILES))));
  // A file with no front matter, new: its line uses the file's name.
  await post(b, { repo: "ana/shop", name: "plain_note.md", text: "No front matter." });
  assert.match(b.m.get(IDX), /- \[plain_note\]\(plain_note\.md\)\n$/);
});

test("M1205-5 the route refuses bad fields and an index that would pass 200 lines or 25KB", async () => {
  const b = fakeBucket();
  for (const [memory, re] of [[{ name: "", type: "user", text: "x" }, /name/], [{ name: "A", type: "secret", text: "x" }, /type/], [{ name: "A", type: "user", text: " " }, /memory itself/], [{ file: "gone.md", name: "A", type: "user", text: "x" }, /no longer there/]]) {
    const r = await post(b, { repo: "ana/shop", memory });
    assert.equal(r.status, 400); assert.match(r.data.error, re);
  }
  b.m.set(IDX, "- line\n".repeat(200));
  let r = await post(b, { repo: "ana/shop", memory: { name: "One more", description: "", type: "user", text: "x" } });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /MEMORY\.md is full .*200 lines or 25KB/);
  assert.equal(b.m.has(FILES), false, "nothing saved");
  b.m.set(IDX, "x".repeat(24990) + "\n");
  r = await post(b, { repo: "ana/shop", memory: { name: "One more", description: "a long enough description", type: "user", text: "x" } });
  assert.equal(r.status, 400);
  // Deleting still works when full.
  b.m.set(IDX, "- line\n".repeat(199) + "- [Z](user_z.md)\n");
  b.m.set(FILES, JSON.stringify({ "user_z.md": "z" }));
  r = await post(b, { repo: "ana/shop", name: "user_z.md", text: "" });
  assert.equal(r.status, 200);
  assert.ok(!b.m.get(IDX).includes("user_z.md"));
});

test("M1205-6 the machine takes the Worker's latest copy at the start of every job, even awake with an old one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mem1205-"));
  try {
    // An earlier message left these on the machine (it stays awake between messages).
    await writeMemory(join(dir, "MEMORY.md"), "- [Old](user_old.md)\n");
    await writeMemoryFiles(dir, { "user_old.md": "old", "feedback_a.md": "a v1" });
    // The owner edited on /memory; the next job brings the Worker's copy.
    await writeMemory(join(dir, "MEMORY.md"), "- [A](feedback_a.md) — new\n");
    await writeMemoryFiles(dir, { "feedback_a.md": "a v2" });
    assert.equal(await readMemory(join(dir, "MEMORY.md"), null), "- [A](feedback_a.md) — new\n");
    assert.deepEqual(await readMemoryFiles(dir, null), { "feedback_a.md": "a v2" });
    assert.deepEqual(readdirSync(dir).sort(), ["MEMORY.md", "feedback_a.md"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // Every job writes both, whatever the machine held (no "same as before, skip"), and the Worker reads them fresh per job.
  assert.match(server, /if \(memOn\) await writeMemory\(memFile, typeof body\.memory === "string" \? body\.memory : ""/);
  assert.match(server, /if \(memOn && !gloopy && body\.memoryFiles && typeof body\.memoryFiles === "object"\) await writeMemoryFiles\(memDir, body\.memoryFiles/);
  assert.match(server, /if \(memOn && !gloopy\) memStart = \{ index: await readMemory\(memFile\), files: await readMemoryFiles\(memDir\) \};/);
  assert.match(routes, /const memoryFilesP = soon\(async \(\) => \(body\.fromGithub === true \? \{\} : cleanMemoryFiles\(await getJson\(bucket, memoryFilesKey\(uid, meta\.repo\), \{\}\)\)\)\);/);
  assert.match(routes, /memFilesNew = mergeMemoryFiles\(cleanMemoryFiles\(oldMemoryFiles\), s\.result\.memoryFilesBase, memFilesNew\)/);
  assert.match(routes, /memNew = mergeMemoryIndex\(oldMemory \?\? "", utf8Cut\(s\.result\.memoryBase, MEMORY_MAX\), memNew\)/);
});

test("M1205-7 a job's end keeps an edit saved while it ran: only what the job changed goes back, the newer one wins", () => {
  const T = (n, at) => "---\nname: " + n + "\nmodified: " + at + "\n---\nbody " + n;
  const start = { "a.md": T("a", "2026-12-01T10:00:00Z"), "b.md": T("b", "2026-12-01T10:00:00Z"), "c.md": "c" };
  // The job changed b.md, added n.md, removed c.md; a.md it left alone.
  const after = { "a.md": start["a.md"], "b.md": T("b-job", "2026-12-01T10:05:00Z"), "n.md": "new" };
  const base = memoryFilesBase(start, after);
  assert.deepEqual(Object.keys(base).sort(), ["b.md", "c.md", "n.md"]);
  assert.equal(base["n.md"], null);
  // Meanwhile the owner edited a.md (newer) and added o.md on /memory.
  const stored = { ...start, "a.md": T("a-owner", "2026-12-01T10:03:00Z"), "o.md": "owner's" };
  const m = mergeMemoryFiles(stored, base, after);
  assert.equal(m["a.md"], stored["a.md"], "the owner's edit stays");
  assert.equal(m["o.md"], "owner's");
  assert.equal(m["b.md"], after["b.md"]);
  assert.equal(m["n.md"], "new");
  assert.ok(!("c.md" in m));
  // Both changed b.md: the later modified time wins, either way.
  assert.equal(mergeMemoryFiles({ ...start, "b.md": T("b-owner", "2026-12-01T10:09:00Z") }, base, after)["b.md"], T("b-owner", "2026-12-01T10:09:00Z"));
  assert.equal(mergeMemoryFiles({ ...start, "b.md": T("b-owner", "2026-12-01T10:01:00Z") }, base, after)["b.md"], after["b.md"]);
  // The index: the job's lines, the owner's added line kept, the owner's removed line left out.
  const i0 = "- [A](a.md)\n- [B](b.md)\n", iJob = "- [A](a.md)\n- [B](b.md) — job\n- [N](n.md)\n", iOwner = "- [B](b.md)\n- [O](o.md)\n";
  assert.equal(mergeMemoryIndex(iOwner, i0, iJob), "- [B](b.md) — job\n- [N](n.md)\n- [O](o.md)\n");
  assert.equal(mergeMemoryIndex(iOwner, i0, i0), iOwner, "the job left it: the owner's stays");
  assert.equal(mergeMemoryIndex(i0, i0, iJob), iJob, "only the job changed it");
});

test("M1205-8 the page: + New memory opens the form; existing ones open filled in; raw text stays one click away", () => {
  const fn = page.slice(page.indexOf("async function showMemory()"), page.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));
  for (const w of ["'+ New memory'", "['feedback', 'Feedback'], ['user', 'About you'], ['project', 'Project'], ['reference', 'Reference']", "Edit as raw text", "Saved. Coder uses it from your next message.", "JSON.stringify({ repo, memory })", ">Discard<"]) assert.ok(fn.includes(w), w);
  assert.doesNotMatch(fn, /Claude|Anthropic/);
});

// ── THE FORM IN A BROWSER (screenshots: MEM_SHOTS, else docs/screens/memform-*.png) ──
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || new URL("../../docs/screens/", import.meta.url).pathname;

test("M1205-9 the page: add a memory with the form, edit one, switch to raw text, delete", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at, context: { window: 500000, used: 20000, model: "Grok 4.7", parts: [], memory: [] } };
  // The real route behind the page, on a fake bucket.
  const b = fakeBucket();
  b.m.set(IDX, "- [Testing](feedback_testing.md) — run the full suite\n");
  b.m.set(FILES, JSON.stringify({ "feedback_testing.md": "---\nname: Testing\ndescription: run the full suite\ntype: feedback\n---\n\nRun the full suite before pushing." }));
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
      if (u.pathname === "/api/coder/memory") {
        const r = await memoryRoute(new Request(u, { method: m, ...(m === "POST" ? { body: route.request().postData() || "", headers: { "content-type": "application/json" } } : {}) }), b, "u1", u);
        return route.fulfill({ status: r.status, contentType: "application/json", body: await r.text() });
      }
      if (u.pathname.startsWith("/api/")) {
        const d = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project] }, "GET /api/coder/projects/c1": { project, events: [{ type: "text", text: "Hi.", at }], queue: [] }, "GET /api/coder/settings": { prefs: { autoMemoryEnabled: true } } }[m + " " + u.pathname] || {};
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(d) });
      }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    mkdirSync(SHOTS, { recursive: true });
    const shot = (n) => pg.screenshot({ path: path.join(SHOTS, "memform-" + n + ".png") });
    await pg.waitForSelector("#cdIn", { timeout: 15000 });
    await pg.waitForFunction(() => /Hi\./.test(document.body.textContent), null, { timeout: 15000 });
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory");
    assert.ok((await pg.textContent(".cd-memory")).includes("+ New memory"));
    await shot("list");
    // New memory.
    await pg.click('[data-mem="new"]');
    await pg.waitForSelector("#cdMemTitle");
    assert.deepEqual(await pg.$$eval("#cdMemType option", (o) => o.map((x) => x.textContent)), ["Feedback", "About you", "Project", "Reference"]);
    await pg.fill("#cdMemTitle", "Commit messages");
    await pg.fill("#cdMemDesc", "Keep them short and plain");
    await pg.selectOption("#cdMemType", "feedback");
    await pg.fill("#cdMemText", "Commit messages stay under 50 characters, in plain English.");
    await shot("new");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved\. Coder uses it from your next message\./.test(document.querySelector(".cd-memory").textContent));
    assert.match(JSON.parse(b.m.get(FILES))["feedback_commit_messages.md"], /^---\nname: Commit messages\ndescription: Keep them short and plain\ntype: feedback\nmodified: /);
    assert.match(b.m.get(IDX), /- \[Commit messages\]\(feedback_commit_messages\.md\) — Keep them short and plain\n$/);
    await shot("saved");
    // Edit an existing one: filled in from its front matter.
    await pg.click("#cdMemBack");
    await pg.click('[data-mem="feedback_testing.md"]');
    assert.equal(await pg.inputValue("#cdMemTitle"), "Testing");
    assert.equal(await pg.inputValue("#cdMemDesc"), "run the full suite");
    assert.equal(await pg.inputValue("#cdMemType"), "feedback");
    assert.equal(await pg.inputValue("#cdMemText"), "Run the full suite before pushing.");
    await pg.fill("#cdMemTitle", "Tests before push");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved\./.test(document.querySelector(".cd-memory").textContent));
    assert.match(b.m.get(IDX), /^- \[Tests before push\]\(feedback_testing\.md\) — run the full suite\n/);
    await shot("edit");
    // Raw text.
    await pg.click("#cdMemRaw");
    assert.match(await pg.inputValue("#cdMemText"), /^---\nname: Tests before push\n/);
    await shot("raw");
    await pg.click("#cdMemBack");
    // Delete.
    await pg.click('[data-mem="feedback_commit_messages.md"]');
    await pg.click("#cdMemDel");
    await pg.waitForFunction(() => /Deleted\./.test(document.querySelector(".cd-memory").textContent));
    assert.ok(!b.m.get(IDX).includes("feedback_commit_messages.md"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── RULES AS A FORM, AND THE REPOSITORY'S INSTRUCTION FILES EDITED AND DELETED FROM /memory (owner, 2026-12-01) ──
test("M1205-10 repoMemoryFile: lists, writes and deletes only CLAUDE.md, .claude/CLAUDE.md and .claude/rules/*.md; never through a link", async () => {
  const root = mkdtempSync(join(tmpdir(), "m1205r-")), dir = join(root, "c1");
  mkdirSync(dir);
  try {
    for (const ok of ["CLAUDE.md", ".claude/CLAUDE.md", ".claude/rules/testing.md"]) assert.equal(isRepoInstructionFile(ok), true, ok);
    for (const bad of ["CLAUDE.local.md", "../CLAUDE.md", ".claude/rules/../x.md", ".claude/rules/a/b.md", "src/CLAUDE.md", ".claude/settings.json"]) {
      assert.equal(isRepoInstructionFile(bad), false, bad);
      assert.equal((await repoMemoryFile(dir, "write", bad, "x", { root })).ok, false, bad);
    }
    assert.deepEqual(await repoMemoryFile(dir, "list", "", "", { root }), { ok: true, files: {} });
    assert.equal((await repoMemoryFile(dir, "write", ".claude/rules/testing.md", "---\npaths:\n  - \"**/*.test.mjs\"\n---\n\nUse node:test.", { root })).ok, true);
    assert.equal((await repoMemoryFile(dir, "write", "CLAUDE.md", "Run npm test.", { root })).ok, true);
    assert.equal((await repoMemoryFile(dir, "write", "CLAUDE.md", "Run npm test first.", { root })).ok, true, "replaced");
    assert.deepEqual((await repoMemoryFile(dir, "list", "", "", { root })).files, { "CLAUDE.md": "Run npm test first.", ".claude/rules/testing.md": "---\npaths:\n  - \"**/*.test.mjs\"\n---\n\nUse node:test." });
    assert.deepEqual(readdirSync(join(dir, ".claude/rules")), ["testing.md"], "no temporary file left");
    assert.equal((await repoMemoryFile(dir, "delete", "CLAUDE.md", "", { root })).ok, true);
    assert.equal(existsSync(join(dir, "CLAUDE.md")), false);
    assert.match((await repoMemoryFile(dir, "delete", "CLAUDE.md", "", { root })).why, /not in the repository/);
    // A link is never followed or replaced: not as the file, not as its folder.
    writeFileSync(join(root, "secret"), "s");
    symlinkSync(join(root, "secret"), join(dir, "CLAUDE.md"));
    assert.match((await repoMemoryFile(dir, "write", "CLAUDE.md", "x", { root })).why, /not a plain file/);
    assert.match((await repoMemoryFile(dir, "delete", "CLAUDE.md", "", { root })).why, /not a plain file/);
    assert.ok(lstatSync(join(dir, "CLAUDE.md")).isSymbolicLink());
    assert.equal(readFileSync(join(root, "secret"), "utf8"), "s");
    assert.ok(!("CLAUDE.md" in (await repoMemoryFile(dir, "list", "", "", { root })).files), "a link is not listed");
    const d2 = join(root, "c2"); mkdirSync(d2); mkdirSync(join(root, "elsewhere")); symlinkSync(join(root, "elsewhere"), join(d2, ".claude"));
    assert.match((await repoMemoryFile(d2, "write", ".claude/CLAUDE.md", "x", { root })).why, /not a plain folder/);
    assert.deepEqual(readdirSync(join(root, "elsewhere")), []);
    // Outside the project folder: refused.
    assert.equal((await repoMemoryFile(tmpdir(), "list", "", "", { root })).ok, false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("M1205-11 the Worker's memfile route: list, write and delete go to the machine, then to the chat's branch; the next job reads the same checkout", () => {
  assert.match(routes, /if \(body\.op === "list"\) \{\n\s+const l = await post\("\/memfile", \{ project: id, op: "list" \}\)/);
  assert.match(routes, /Open a chat on this repository to edit these\./);
  assert.match(routes, /if \(body\.op === "write" \|\| body\.op === "delete"\) \{/);
  assert.match(routes, /"Saved to the chat's branch" : "Deleted on the chat's branch"/);
  assert.match(routes, /if \(meta\.status === "running"\) return json\(\{ error: "Coder is still working\. Try again when it is done\." \}, 409\);\n\s+const r = await post\("\/memfile", \{ project: id, op: body\.op/);
  assert.match(routes, /const pu = await pushChat\(env, bucket, uid, id, meta, post, \{ mark: markUnpushed \}\);\n\s+if \(!pu\.ok\) return json\(\{ ok: true, name, text: verb/);
  // The machine: the same project folder the job reads its instructions from at its start.
  assert.match(server, /try \{ return send\(200, await repoMemoryFile\(projectDir\(project\), op, name/);
  assert.match(server, /const dir = projectDir\(project\);/);
  assert.match(server, /const ins = mdsOn \? await repoInstructions\(cfgDir,/);
});

test("M1205-12 a rule's form writes paths: as the rule loader reads it", () => {
  const fn = page.slice(page.indexOf("async function showMemory()"), page.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));
  const ruleTextOf = new Function("return " + /const ruleTextOf = (\(pats, text\) => [^\n]+);/.exec(fn)[1])();
  const t = ruleTextOf(["src/**/*.ts", "lib/{a,b}.js"], "Validate input.");
  assert.deepEqual(ruleParts(t).globs, ["src/**/*.ts", "lib/{a,b}.js"]);
  assert.match(ruleParts(t).body, /^\s*Validate input\.$/);
  assert.equal(ruleTextOf([], "Always."), "Always.");
  for (const w of [">Every chat<", ">Only these files<", "Edit as raw text", "Open a chat on this repository to edit these."]) assert.ok(fn.includes(w), w);
});

const harness = async (api, fn) => {
  const ORIGIN = "https://gofarther.test";
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const pg = await (await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: "block" })).newPage();
    const errors = [];
    pg.on("pageerror", (e) => errors.push(String(e)));
    await pg.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) { const r = api(m, u.pathname, route.request().postData() || ""); return route.fulfill({ status: r.status || 200, contentType: "application/json", body: JSON.stringify(r.body || r) }); }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    mkdirSync(SHOTS, { recursive: true });
    await pg.waitForFunction(() => /Hi\./.test(document.body.textContent), null, { timeout: 15000 });
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory");
    await fn(pg, (n) => pg.screenshot({ path: path.join(SHOTS, "memform-" + n + ".png") }));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
};
const project1205 = () => ({ id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at: Date.now(), context: { window: 500000, used: 20000, model: "Grok 4.7", parts: [], memory: [{ name: "/work/shop/CLAUDE.md", tokens: 90 }] } });
const baseApi = (project, extra = {}) => ({ "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project] }, "GET /api/coder/projects/c1": { project, events: [{ type: "text", text: "Hi.", at: Date.now() }], queue: [] }, "GET /api/coder/settings": { prefs: { autoMemoryEnabled: true } }, ...extra });

test("M1205-13 the page: a rules file and CLAUDE.md edited and deleted on the chat's branch; a personal rule by its form", { skip: !chromium && "playwright not installed" }, async () => {
  const project = project1205();
  const repoFiles = { "CLAUDE.md": "Run npm test.", ".claude/rules/api.md": "---\npaths:\n  - \"src/api/**/*.ts\"\n---\n\nValidate input." };
  const rules = { "preferences.md": "Short answers." };
  const api = (m, p, body) => {
    if (m === "POST" && p === "/api/coder/projects/c1/memfile") {
      const b = JSON.parse(body);
      if (b.op === "list") return { ok: true, files: repoFiles };
      if (b.op === "write") { repoFiles[b.name] = b.text; return { ok: true, name: b.name, text: "Saved to the chat's branch · " + b.name + " · Coder uses it from your next message." }; }
      if (b.op === "delete") { delete repoFiles[b.name]; return { ok: true, name: b.name, text: "Deleted on the chat's branch · " + b.name + " · Coder uses it from your next message." }; }
      if (b.rule) { repoFiles[".claude/rules/" + b.rule + ".md"] = b.text || ""; return { ok: true, made: ".claude/rules/" + b.rule + ".md", text: "Created .claude/rules/" + b.rule + ".md · Pushed to the branch coder/c1" }; }
    }
    if (m === "POST" && p === "/api/coder/memory") { const b = JSON.parse(body); if (b.text) rules[b.rule] = b.text; else delete rules[b.rule]; return { ok: true, personalRules: rules }; }
    return baseApi(project, { "GET /api/coder/memory": { ok: true, personal: "", personalRules: rules, memory: "", memoryFiles: {} } })[m + " " + p] || {};
  };
  await harness(api, async (pg, shot) => {
    await pg.waitForSelector('[data-mem="repo:.claude/rules/api.md"]');
    await shot("rules-list");
    // A repository rule, filled in from its paths:.
    await pg.click('[data-mem="repo:.claude/rules/api.md"]');
    assert.equal(await pg.inputValue("#cdMemName"), "api");
    assert.equal(await pg.inputValue("#cdRuleScope"), "paths");
    assert.equal(await pg.inputValue("#cdRulePaths"), "src/api/**/*.ts");
    assert.equal(await pg.inputValue("#cdMemText"), "Validate input.");
    await pg.fill("#cdRulePaths", "src/api/**/*.ts, lib/**/*.js");
    await shot("rule-edit");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved to the chat's branch/.test(document.querySelector(".cd-memory").textContent));
    assert.equal(repoFiles[".claude/rules/api.md"], "---\npaths:\n  - \"src/api/**/*.ts\"\n  - \"lib/**/*.js\"\n---\n\nValidate input.");
    await pg.click("#cdMemRaw");
    assert.match(await pg.inputValue("#cdMemText"), /^---\npaths:/);
    await pg.click("#cdMemBack");
    // A new repository rule for every chat.
    await pg.click('[data-mem="reporule:new"]');
    await pg.fill("#cdMemName", "Style Guide");
    await pg.fill("#cdMemText", "Two spaces.");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Created \.claude\/rules\/style-guide\.md/.test(document.querySelector(".cd-memory").textContent));
    assert.equal(repoFiles[".claude/rules/style-guide.md"], "Two spaces.");
    await pg.click("#cdMemBack");
    // CLAUDE.md as text: edit, then delete.
    await pg.click('[data-mem="repo:CLAUDE.md"]');
    assert.equal(await pg.inputValue("#cdMemText"), "Run npm test.");
    await pg.fill("#cdMemText", "Run npm test first.");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved to the chat's branch/.test(document.querySelector(".cd-memory").textContent));
    assert.equal(repoFiles["CLAUDE.md"], "Run npm test first.");
    await shot("claude-md");
    await pg.click("#cdMemDel");
    await pg.waitForFunction(() => /Deleted on the chat's branch/.test(document.querySelector(".cd-memory").textContent));
    assert.ok(!("CLAUDE.md" in repoFiles));
    // A personal rule by its form: every chat.
    await pg.click('[data-mem="rule:preferences.md"]');
    assert.equal(await pg.inputValue("#cdRuleScope"), "all");
    assert.ok(await pg.isHidden("#cdRulePaths"));
    await pg.fill("#cdMemText", "Short answers, plain words.");
    await shot("personal-rule");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved\. New messages use it\./.test(document.querySelector(".cd-memory").textContent));
    assert.equal(rules["preferences.md"], "Short answers, plain words.");
  });
});

test("M1205-14 the page: with no machine answering, the repository's files are read-only with a note", { skip: !chromium && "playwright not installed" }, async () => {
  const project = project1205();
  const api = (m, p) => (p === "/api/coder/projects/c1/memfile" ? { status: 409, body: { ok: false, error: "Open a chat on this repository to edit these." } } : baseApi(project, { "GET /api/coder/memory": { ok: true, personal: "", memory: "", memoryFiles: {} } })[m + " " + p] || {});
  await harness(api, async (pg, shot) => {
    await pg.waitForFunction(() => /Open a chat on this repository to edit these\./.test(document.querySelector(".cd-memory").textContent));
    assert.match(await pg.textContent(".cd-memory"), /\/work\/shop\/CLAUDE\.md\s*Loaded · in the repository \(read-only here\)/);
    assert.equal(await pg.$('[data-mem="repo:CLAUDE.md"]'), null);
    await shot("readonly");
  });
});
