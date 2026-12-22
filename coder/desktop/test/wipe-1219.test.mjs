// DELETE ALL GO FARTHER DATA ON THIS COMPUTER (owner, 2026-12-19; the reference app's `purge --all`): wipe.js, in a temp
// userData and a temp home only. What goes, what stays (the sign-in, your own instructions and settings, every project file and
// a project's own .coder/), never through a link, only with DELETE, only from the voice view (2026-12-20; it was Coder's page), and done at the next start
// before anything else runs.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const W = require("../wipe.js");
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

const put = (f, t = "x") => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, t); };
function world() {
  const root = mkdtempSync(join(tmpdir(), "wipe-1219-"));
  const userData = join(root, "userData"), home = join(root, "home"), proj = join(root, "work", "shop");
  // The app's data folder: everything it lists, and what it keeps.
  for (const [n] of W.USER_DATA) if (!["activity", "logs"].includes(n)) put(join(userData, n), "{}");
  put(join(userData, "activity", "2026-12-19.jsonl"), "{}"); put(join(userData, "logs", "main.log"), "log");
  for (const k of ["account.bin", "desktop-install.json", "remote.json", "launcher.json", "whats-new.json", "agent/agent.mjs", "Local Storage/leveldb/000003.log", "Cookies"]) put(join(userData, k), "keep");
  // ~/.coder: what goes (memory, undo snapshots, plans, background output, debug logs, scheduled tasks' prompts)...
  put(join(home, ".coder", "projects", "-work-shop", "memory", "MEMORY.md"), "- note");
  put(join(home, ".coder", "projects", "-work-shop", "checkpoints", "local-a1", "index.json"), "{}");
  put(join(home, ".coder", "projects", "-work-shop", "background", "b1.txt"), "out");
  put(join(home, ".coder", "debug", "local-a1.txt"), "log");
  put(join(home, ".coder", "scheduled-tasks", "daily", "SKILL.md"), "task");
  // ...and what stays: your own instructions and settings, and project files.
  const kept = ["CODER.md", "settings.json", "rules/style.md", "skills/s/SKILL.md", "plugins/installed_plugins.json", "mcp-auth.json", "agent-memory/x/MEMORY.md",
    "chats/2026-12-19-ab12/notes.txt", "repos/ana__shop/README.md", "worktrees/ana__shop/w1/app.js", "hook-worktrees"].map((k) => join(home, ".coder", k));
  for (const f of kept) put(f, "keep");
  // A project with its own .coder/ and CODER.md, and a file of its own.
  const projFiles = [".coder/settings.json", ".coder/settings.local.json", ".coder/projects/note.md", ".coder/debug/x.txt", "CODER.md", "app.js"].map((k) => join(proj, k));
  for (const f of projFiles) put(f, "mine");
  return { root, userData, home, proj, kept, projFiles };
}

test("WP1 every listed thing is deleted; the sign-in, the agent, your own ~/.coder files, project files and a project's own .coder/ stay", () => {
  const w = world();
  try {
    const plan = W.wipePlan({ userData: w.userData, home: w.home });
    assert.equal(plan.blocked.length, 0);
    W.markPending(w.userData);
    const res = W.runPending({ userData: w.userData, home: w.home });
    assert.equal(res.failed.length, 0, JSON.stringify(res.failed));
    for (const [n] of W.USER_DATA) assert.equal(existsSync(join(w.userData, n)), false, "userData/" + n);
    assert.ok(W.USER_DATA.some(([n]) => n === "session-crons.json"), "the chats' kept timed prompts too (2026-12-22)");
    for (const n of ["projects", "debug", "scheduled-tasks"]) assert.equal(existsSync(join(w.home, ".coder", n)), false, "~/.coder/" + n);
    assert.equal(existsSync(join(w.userData, W.PENDING)), false, "the note is gone");
    for (const k of ["account.bin", "desktop-install.json", "remote.json", "launcher.json", "whats-new.json", "agent/agent.mjs", "Local Storage/leveldb/000003.log", "Cookies"]) assert.equal(readFileSync(join(w.userData, k), "utf8"), "keep", "kept: " + k);
    for (const f of w.kept) assert.equal(readFileSync(f, "utf8"), "keep", "kept: " + f);
    for (const f of w.projFiles) assert.equal(readFileSync(f, "utf8"), "mine", "project file untouched: " + f);
    assert.ok(res.deleted.some((d) => d.what === "voice's saved words") && res.deleted.some((d) => d.what === "screen-control settings"));
  } finally { rmSync(w.root, { recursive: true, force: true }); }
});

test("WP2 nothing happens without the note; the note is used once", () => {
  const w = world();
  try {
    assert.equal(W.runPending({ userData: w.userData, home: w.home }), null);
    assert.ok(existsSync(join(w.userData, "voice-terms.json")) && existsSync(join(w.home, ".coder", "projects")));
    W.markPending(w.userData);
    assert.ok(W.runPending({ userData: w.userData, home: w.home }));
    assert.equal(W.runPending({ userData: w.userData, home: w.home }), null, "a second start deletes nothing more");
  } finally { rmSync(w.root, { recursive: true, force: true }); }
});

test("WP3 never through a link: a linked ~/.coder/projects, or a linked ~/.coder, is left and listed to delete by hand", () => {
  const w = world();
  try {
    const elsewhere = join(w.root, "elsewhere");
    put(join(elsewhere, "keep.md"), "elsewhere");
    rmSync(join(w.home, ".coder", "projects"), { recursive: true });
    symlinkSync(elsewhere, join(w.home, ".coder", "projects"));
    W.markPending(w.userData);
    const res = W.runPending({ userData: w.userData, home: w.home });
    assert.equal(readFileSync(join(elsewhere, "keep.md"), "utf8"), "elsewhere");
    assert.ok(res.failed.some((f) => f.path === join(w.home, ".coder", "projects") && /link/.test(f.why)));
    assert.equal(existsSync(join(w.home, ".coder", "debug")), false, "the rest still goes");
    const words = W.resultWords(res);
    assert.equal(words.failed, true); assert.match(words.detail, /Not deleted \(delete these by hand\)/);
    // A linked ~/.coder: nothing in it is touched.
    const h2 = join(w.root, "home2"), real = join(w.root, "realcoder");
    put(join(real, "projects", "p", "memory", "MEMORY.md"), "m"); mkdirSync(h2);
    symlinkSync(real, join(h2, ".coder"));
    const plan = W.wipePlan({ userData: join(w.root, "ud2"), home: h2 });
    assert.equal(plan.items.length, 0); assert.ok(plan.blocked.length >= 1);
    W.runWipe(plan);
    assert.ok(existsSync(join(real, "projects", "p", "memory", "MEMORY.md")));
  } finally { rmSync(w.root, { recursive: true, force: true }); }
});

test("WP4 the logs folder outside userData only when it is the app's own; never home or a stranger", () => {
  const w = world();
  try {
    const logs = join(w.root, "Library", "Logs", "Go Farther"); put(join(logs, "a.log"), "l");
    const other = join(w.root, "Library", "Logs", "Other"); put(join(other, "a.log"), "l");
    assert.ok(W.wipePlan({ userData: w.userData, home: w.home, logs }).items.some((i) => i.path === logs));
    assert.ok(!W.wipePlan({ userData: w.userData, home: w.home, logs: other }).items.some((i) => i.path === other));
    assert.ok(!W.wipePlan({ userData: w.userData, home: w.home, logs: w.home }).items.some((i) => i.path === w.home));
    assert.deepEqual(W.wipePlan({ userData: "relative", home: "also-relative" }).items, [], "only absolute folders");
  } finally { rmSync(w.root, { recursive: true, force: true }); }
});

test("WP5 only the word DELETE, exactly", () => {
  assert.equal(W.confirmed({ confirm: "DELETE" }), true);
  for (const v of ["delete", "DELETE ", " DELETE", "DELET", "", null, undefined, 1]) assert.equal(W.confirmed({ confirm: v }), false, String(v));
  assert.equal(W.confirmed(null), false); assert.equal(W.confirmed("DELETE"), false);
});

// (Changed 2026-12-20: asked for in the voice view's Profile panel, not Coder's Settings; voice:wipe for the voice window only.
//  The voice side: wipe-voice-1220.test.mjs.)
test("WP6 main.js: the IPC is the voice window's only, checks DELETE, leaves the note and restarts; the start deletes before anything else", () => {
  const m = src("main.js");
  assert.match(m, /ipcMain\.handle\("voice:wipe", voiceOnly\(wipeAsk\)\);/);
  assert.match(m, /const wipeAsk = \(o\) => \{\n\s+if \(!W\.confirmed\(o\)\) return \{ ok: false/);
  assert.doesNotMatch(m, /"wipe:run"/, "no longer asked from Coder's page");
  assert.match(m, /W\.markPending\(app\.getPath\("userData"\)\)/);
  assert.match(m, /setTimeout\(\(\) => \{ quitting = true; app\.relaunch\(\); app\.quit\(\); \}, 300\)/);
  const run = m.indexOf("W.runPending("), firstReady = m.indexOf("app.whenReady("), firstStore = m.search(/makeFolders\(\{|makeLocal\(\{|makeScheduled\(\{/);
  assert.ok(run > 0 && run < firstReady && run < firstStore, "the wipe runs at load, before the app is ready and before any store");
  assert.match(m, /if \(app\.hasSingleInstanceLock\(\)\) \{[^]*?W\.runPending\(\{ userData: app\.getPath\("userData"\), home: os\.homedir\(\)/);
  // The bridge: the voice window's preload only, passing only the typed word; Coder's page has none.
  assert.doesNotMatch(src("preload.js"), /wipe: \{|"wipe:run"/);
  assert.match(src("voice-preload.js"), /wipe: \(confirm\) => ipcRenderer\.invoke\("voice:wipe", \{ confirm: String\(confirm \|\| ""\)\.slice\(0, 20\) \}\),/);
  assert.ok(JSON.parse(src("package.json")).build.files.includes("wipe.js"), "packaged");
});

test("WP7 the guard refuses a call from anything but the app's own page", () => {
  const { guardIpc } = require("../links.js");
  let ran = 0;
  const h = guardIpc(() => false, () => { ran++; return { ok: true }; });
  assert.throws(() => h({ sender: {} }, { confirm: "DELETE" }));
  assert.equal(ran, 0);
});

test("WP8 our names only: no other product's name or 'purge' in what the person sees", () => {
  const w = W.resultWords({ deleted: [{ path: "/x", what: "voice's saved words" }], failed: [{ path: "/y", what: "logs", why: "EBUSY" }] });
  for (const t of [w.message, w.detail]) assert.doesNotMatch(t, /claude|anthropic|purge/i);
  assert.match(w.message, /Go Farther/);
  assert.equal(W.resultWords(null), null);
});
