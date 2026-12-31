// UNDO AND MEMORY, FIXED (2026-12-22; docs/tool-by-tool.md section 17: FC9 to FC14, FC16, FC20, FC24, FC25, O-FC3). The parts of it
// that need no chat: the checkpoints (container/local-checkpoints.mjs), the memory paths on Windows (container/memory-files.mjs), whose
// memory a folder has and the memories saved under an older name (container/coder-local.mjs, desktop/memory.js), and the page's words.
// The whole of it through the real runner: test/code-limits-1222.test.mjs and the buttons' suite code-dry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, symlinkSync, realpathSync, chmodSync, utimesSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import { makeCheckpoints } from "../container/local-checkpoints.mjs";
import * as RUN from "../container/coder-local.mjs";
import { isMemoryPath, isMemoryDir, memoryDirOf, ownMemoryWrite, memoryOffWrite, memoryNotices } from "../container/memory-files.mjs";
import { memoryLoaded, memoryNote, MEMORY_READ_MAX } from "../container/coder-tools.mjs";
import { realDrivePath } from "../container/coder-bashcheck.mjs";
import { toolFullPath } from "../container/coder-agent.mjs";
import { memorySecretsRefused } from "../container/coder-secretscan.mjs";
import { personOwn, memoryOn, instructionsOn } from "../container/server.mjs";
const D = createRequire(import.meta.url)("../desktop/memory.js"), VT = createRequire(import.meta.url)("../desktop/voice-tools.js");

const put = (f, t) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t); };
const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return null; } };
const within = (fn) => () => { const top = realpathSync(mkdtempSync(join(tmpdir(), "undomem-"))); try { return fn(top, { root: join(top, "root"), dir: join(top, "proj"), home: join(top, "home") }); } finally { rmSync(top, { recursive: true, force: true }); } };
const cpIn = (p, more = {}) => { mkdirSync(p.dir, { recursive: true }); return makeCheckpoints({ root: p.root, folder: p.dir, chat: "local-um1", ...more }); };

test("FC25: a Windows path in a sub folder (src\\app.js) is kept, listed and put back", within((top, p) => {
  const cp = cpIn(p, { platform: "win32" });
  put(join(p.dir, "src", "app.js"), "one\n");
  const id = cp.begin({ text: "x" });
  assert.equal(cp.beforeEdit("src\\app.js"), true); put(join(p.dir, "src", "app.js"), "two\n");
  assert.equal(cp.beforeEdit("src\\new\\n.js"), true); put(join(p.dir, "src", "new", "n.js"), "n\n");
  // (Another spelling of the same file is the same file: its later state never goes back over the first.)
  assert.equal(cp.beforeEdit("SRC/App.js"), false);
  assert.equal(cp.list()[0].changed, 2);
  const r = cp.restore(id);
  assert.deepEqual([r.restored.sort(), r.skipped, r.kept], [["src/app.js", "src/new/n.js"], [], []]);
  assert.equal(read(join(p.dir, "src", "app.js")), "one\n");
  assert.equal(existsSync(join(p.dir, "src", "new", "n.js")), false);
}));

test("FC10: a file outside the folder goes back too, through a linked folder's real place; Coder's own files don't", within((top, p) => {
  const memDir = join(p.root, "memory");
  const cp = cpIn(p, { own: (f) => RUN.leftByUndo(f, { memDir, bases: [p.root] }) });
  put(join(top, "out", "o.txt"), "out\n"); put(join(memDir, "MEMORY.md"), "- a\n"); put(join(p.dir, ".git", "config"), "[core]\n");
  symlinkSync(join(top, "out"), join(top, "alias"));
  const id = cp.begin({ text: "x" });
  cp.beforeEdit(join(top, "alias", "o.txt")); put(join(top, "out", "o.txt"), "changed\n");
  cp.beforeEdit("../out/made.txt"); put(join(top, "out", "made.txt"), "m\n");
  cp.beforeEdit(join(memDir, "MEMORY.md")); put(join(memDir, "MEMORY.md"), "- a\n- b, another chat's\n");
  cp.beforeEdit(".git/config"); put(join(p.dir, ".git", "config"), "[core]\nx\n");
  assert.equal(cp.beforeEdit(join(p.root, "local-um1.plans", "p.md")), false, "its plan file: not followed");
  const r = cp.restore(id);
  assert.deepEqual(r.restored.sort(), [join(top, "out", "made.txt"), join(top, "out", "o.txt")]);
  assert.equal(read(join(top, "out", "o.txt")), "out\n"); assert.equal(existsSync(join(top, "out", "made.txt")), false);
  assert.match(r.why[join(memDir, "MEMORY.md")], /memories/); assert.match(r.why[".git/config"], /Git/);
  assert.match(read(join(memDir, "MEMORY.md")), /another chat/, "the memory is left as it is");
  assert.equal(cp.list()[0].code, false, "they alone offer no code to restore");
}));

test("FC11: when a file can't be put back nothing is deleted, each is named with why, and the undo can be tried again", within((top, p) => {
  const cp = cpIn(p);
  for (const n of ["a.txt", "gone.txt", "hurt.txt"]) put(join(p.dir, n), n + " before\n");
  const id0 = cp.begin({ text: "first" }), id = cp.begin({ text: "second" });
  for (const n of ["a.txt", "gone.txt", "hurt.txt"]) { cp.beforeEdit(n); put(join(p.dir, n), "after\n"); }
  cp.beforeEdit("new.txt"); put(join(p.dir, "new.txt"), "new\n");
  const blob = (n) => join(cp.dir, "blobs", cp.entries[1].files[n].blob), kept = readFileSync(blob("gone.txt"));
  rmSync(blob("gone.txt")); writeFileSync(blob("hurt.txt"), "\0\0\0");
  const r = cp.restore(id);
  assert.deepEqual([r.restored, r.skipped.sort(), r.kept], [["a.txt"], ["gone.txt", "hurt.txt"], ["new.txt"]]);
  assert.match(r.why["gone.txt"], /gone or damaged/); assert.match(r.why["hurt.txt"], /gone or damaged/);
  assert.equal(read(join(p.dir, "hurt.txt")), "after\n", "never a damaged copy over the file"); assert.equal(read(join(p.dir, "new.txt")), "new\n");
  // The conversation goes back with it: what is still to undo is kept for the message before, and works from there.
  cp.dropFrom(id);
  writeFileSync(join(cp.dir, "blobs", cp.entries[0].files["gone.txt"].blob), kept);
  put(join(p.dir, "hurt.txt"), "hurt.txt before\n");
  const again = cp.restore(id0);
  assert.deepEqual([again.restored.sort(), again.skipped], [["gone.txt", "new.txt"], []]);
  assert.equal(existsSync(join(p.dir, "new.txt")), false);
}));

test("undo: a file that can't be looked at is not taken for a missing one (it was deleted)", { skip: process.getuid && process.getuid() === 0 ? "needs a user who isn't root" : false }, within((top, p) => {
  const cp = cpIn(p); put(join(p.dir, "shut", "f.txt"), "keep me\n");
  const id = cp.begin({ text: "x" }); chmodSync(join(p.dir, "shut"), 0); cp.beforeEdit("shut/f.txt"); chmodSync(join(p.dir, "shut"), 0o755);
  put(join(p.dir, "shut", "f.txt"), "changed\n");
  const r = cp.restore(id);
  assert.deepEqual(r.skipped, ["shut/f.txt"]); assert.equal(read(join(p.dir, "shut", "f.txt")), "changed\n");
}));

test("undo: a link that an edit left alone holds nothing up and isn't named", within((top, p) => {
  const cp = cpIn(p); put(join(p.dir, "t.txt"), "t\n"); symlinkSync(join(p.dir, "t.txt"), join(p.dir, "ln.txt"));
  const id = cp.begin({ text: "x" }); cp.beforeEdit("ln.txt"); cp.beforeEdit("n.txt"); put(join(p.dir, "n.txt"), "n\n");
  const r = cp.restore(id);
  assert.deepEqual([r.restored, r.skipped, r.kept], [["n.txt"], [], []]);
}));

test("the page's words after an undo: counts, names, reasons, what was kept", () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), a = src.indexOf("  const restoredText = (b) => {"), end = src.indexOf("\n  };", a);
  const say = new Function(src.slice(a, end + 5) + "\nreturn restoredText;")();
  assert.equal(say({ restored: ["a", "b"], skipped: [] }), "Restored the files: 2 files put back as they were.");
  assert.equal(say({ restored: ["a"], skipped: ["b"], why: { b: "it is a link" }, kept: ["n"] }), "Restored the files: 1 file put back as it was, but skipped 1 file: b (it is a link). Because of that, the 1 file made since then was kept: n. Delete what you don’t want.");
  assert.match(say({ restored: [], skipped: ["b"] }), /^No files were put back\. Skipped 1 file: b \(a link, a hard-linked file, or one too big to keep\)\.$/, "an older agent's answer");
});

test("FC24: the memory folder is known on Windows, in any spelling and case, and nothing else is", () => {
  const mem = "C:\\Users\\Ana\\.coder\\projects\\C--p\\memory\\MEMORY.md", dir = "C:\\Users\\Ana\\.coder\\projects\\C--p\\memory\\";
  for (const p of [mem, dir + "user_role.md", "c:/users/ana/.coder/projects/c--p/memory/user_role.md", dir + ".\\x.md"]) assert.equal(isMemoryPath(p, mem), true, p);
  for (const p of [dir + "sub\\x.md", dir + "x.sh", dir + "..\\x.md", "D" + mem.slice(1), "user_role.md", "", null, "\\\\srv\\share\\MEMORY.md"]) assert.equal(isMemoryPath(p, mem), false, String(p));
  assert.equal(isMemoryPath("\\\\srv\\home\\memory\\a.md", "\\\\SRV\\home\\memory\\MEMORY.md"), true, "a home on the network");
  assert.equal(isMemoryPath("/h/Memory/a.md", "/h/memory/MEMORY.md"), false, "case counts on Mac and Linux, as before");
  assert.equal(memoryDirOf(mem), "/c/Users/Ana/.coder/projects/C--p/memory"); assert.equal(memoryDirOf(""), "");
  assert.equal(isMemoryDir(dir, mem), true); assert.equal(isMemoryDir("C:\\Users", mem), false);
  const same = (x) => x, away = (x) => (x.endsWith("ln.md") ? "/c/other.md" : x);
  assert.equal(ownMemoryWrite(dir + "a.md", dir + "a.md", mem, same), true);
  assert.equal(ownMemoryWrite(dir + "ln.md", dir + "ln.md", mem, away), false, "never through a link");
  assert.equal(ownMemoryWrite(dir + "a.md", dir + "sub\\..\\a.md", mem, same), false, "nor a path with ..");
  const off = dir.slice(0, -1);
  assert.equal(memoryOffWrite(dir + "a.md", off), true); assert.equal(memoryOffWrite("C:\\Users\\Ana\\.coder\\projects\\Other\\memory\\a.md", off), true);
  assert.equal(memoryOffWrite("C:\\Users\\Ana\\proj\\a.md", off), false);
  const n = memoryNotices(mem);
  n.see({ type: "bash", tool: "write", id: "1", command: dir + "a.md" }); n.see({ type: "result", id: "1", code: 0 });
  assert.deepEqual(n.flush().map((x) => x.text), ["Saved 1 memory"]);
});

test("FC24: where a Windows path really is: links followed, what isn't there yet kept, a link to nowhere refused; ~ is a Windows home too", () => {
  const disk = { "C:\\h\\memory": "C:\\h\\memory", "C:\\h\\ln": "D:\\out", "C:\\": "C:\\", "C:\\h": "C:\\h" };
  const o = { real: (p) => { if (p in disk) return disk[p]; throw new Error("ENOENT"); }, lstat: (p) => { if (p === "C:\\h\\memory\\dead.md") return { isSymbolicLink: () => true }; throw new Error("ENOENT"); } };
  assert.equal(realDrivePath("/c/h/memory/new.md", o), "/c/h/memory/new.md");
  assert.equal(realDrivePath("/c/h/ln/a.md", o), "/d/out/a.md");
  assert.equal(realDrivePath("/c/h/memory/dead.md", o), "");
  assert.equal(toolFullPath({ home: "C:\\Users\\Ana", where: (p) => p }, "~/.coder/x.md"), "C:\\Users\\Ana/.coder/x.md");
  assert.equal(toolFullPath({ home: "/home/ana/", where: (p) => p }, "~/x.md"), "/home/ana/x.md");
});

test("FC13: memory's switches from the environment and the person's own file, over and under the rest", () => {
  const on = (o, own = {}, off = false) => { const p = personOwn(o); return memoryOn({ ...(off ? { ...p.user, CODER_AUTO_MEMORY_ENABLED: "false" } : p.user), ...own, ...p.launch }); };
  assert.equal(on({}), true);
  for (const k of ["CODER_DISABLE_AUTO_MEMORY", "CLAUDE_CODE_DISABLE_AUTO_MEMORY", "CLAUDE_CODE_DISABLE_CLAUDE_MDS"]) { assert.equal(on({ env: { [k]: "1" } }), false, k); assert.equal(on({ settings: { env: { [k]: "1" } } }), false, k + " in their file"); }
  assert.equal(on({ settings: RUN.userTurnSettings({ autoMemoryEnabled: false }) }), false);
  assert.equal(on({ settings: { autoMemoryEnabled: false } }, { CODER_AUTO_MEMORY_ENABLED: "true" }), true, "the project's file over theirs");
  assert.equal(on({ env: { CODER_DISABLE_AUTO_MEMORY: "0" } }, { CODER_AUTO_MEMORY_ENABLED: "false" }), true, "the variable's 0 over the key");
  assert.equal(on({ settings: { autoMemoryEnabled: true } }, {}, true), false, "the folder's own switch over their usual");
  assert.equal(instructionsOn(personOwn({ env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" } }).launch), false, "the instruction files' switch, left out the same way");
});

test("FC13: the Memory page and Coder's voice go by the same switches", within((top, p) => {
  mkdirSync(p.dir, { recursive: true });
  const m = (env = {}) => D.makeMemory({ home: p.home, isTrusted: () => true, env }), forced = (env) => m(env).list(p.dir).forced;
  put(join(D.memoryDir(p.home, p.dir), "MEMORY.md"), "- [A](a.md) — a\n");
  assert.equal(forced(), undefined); assert.match(VT.memoryText(m(), p.dir, true), /a\.md/);
  put(join(p.home, ".coder", "settings.json"), '{"autoMemoryEnabled": true}'); assert.equal(forced(), undefined, "on is only the usual: the folder's switch decides");
  put(join(p.home, ".coder", "settings.json"), '{"autoMemoryEnabled": false}');
  assert.deepEqual(forced(), { on: false, why: "Turned off by autoMemoryEnabled in ~/.coder/settings.json." });
  assert.equal(VT.memoryText(m(), p.dir, true), "", "the voice isn't told the memory while it is off");
  put(join(p.dir, ".coder", "settings.json"), '{"autoMemoryEnabled": true}'); assert.equal(forced().on, true, "the project's file over theirs");
  assert.equal(forced({ CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }).on, false);
}));

const contextWith = async (p, { env = {}, chat = "local-um2" } = {}) => {
  let sent = "";
  const send = async (req) => { if ((req.tools || []).length) sent = JSON.stringify(req); return { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }; };
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|CODER)/.test(k)));
  const r = await RUN.makeLocalRunner({ folder: p.dir, home: p.home, chat, send, login: {}, tmp: dirname(p.home), env: { ...clean, HOME: p.home, CODER_ENABLE_PROMPT_SUGGESTION: "false", ...env } });
  try {
    const t = await r.call("POST", "/turn", { project: chat, text: "hello", messages: [], mode: "auto" });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    for (let i = 0, st = null; i < 400 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=" + chat + "&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
  } finally { r.endCommands(); await r.close(); }
  return sent;
};
test("FC13: in a real turn: a private chat's memory stays off though a variable forces memory on; the instruction files' switch works from the environment", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "undomem-"))), p = { dir: join(top, "proj"), home: join(top, "home") };
  try {
    put(join(p.dir, "CODER.md"), "PROJECT-RULES-HERE\n"); put(join(D.memoryDir(p.home, p.dir), "MEMORY.md"), "- [A](a.md) — INDEX-HERE\n");
    const usual = await contextWith(p); assert.match(usual, /INDEX-HERE/); assert.match(usual, /PROJECT-RULES-HERE/);
    const priv = await contextWith(p, { chat: "priv-abcdefgh12345678", env: { CODER_DISABLE_AUTO_MEMORY: "0" } });
    assert.match(priv, /AUTO MEMORY IS OFF/); assert.doesNotMatch(priv, /INDEX-HERE|YOUR MEMORY FOR THIS PROJECT, kept/);
    const none = await contextWith(p, { env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" } });
    assert.doesNotMatch(none, /PROJECT-RULES-HERE|INDEX-HERE/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── FC14 ──
const repo = (d) => { put(join(d, ".git", "HEAD"), "ref: refs/heads/main\n"); return d; };
test("FC14: a sub folder has its repository's memory, a sub folder of a worktree its main checkout's; elsewhere its own", within((top, p) => {
  repo(p.dir); const pkg = join(p.dir, "a", "b"); mkdirSync(pkg, { recursive: true });
  const wt = join(top, "wt"); put(join(p.dir, ".git", "worktrees", "wt", "commondir"), "../..\n"); put(join(wt, ".git"), "gitdir: " + join(p.dir, ".git", "worktrees", "wt") + "\n"); mkdirSync(join(wt, "a"));
  const plain = join(top, "plain", "x"); mkdirSync(plain, { recursive: true }); mkdirSync(join(top, "plain", ".git"));
  for (const M of [RUN, D]) { for (const f of [p.dir, pkg, wt, join(wt, "a")]) assert.equal(M.memoryProject(f), p.dir, f); assert.equal(M.memoryProject(plain), plain, "an empty .git is no repository"); }
  const roots = RUN.localDataRoots(p.home, pkg), main = RUN.localDataRoots(p.home, p.dir);
  assert.equal(roots.memDir, main.memDir); assert.equal(D.memoryDir(p.home, pkg), main.memDir, "the page the same");
  assert.notEqual(roots.memRoot, main.memRoot, "its plans, checkpoints and output stay under its own name");
}));

for (const who of ["the runner", "the Memory page"]) test("FC14: the upgrade, " + who + ": a sub folder's memories from before are all kept", within((top, p) => {
  repo(p.dir); const pkg = join(p.dir, "pkg"); mkdirSync(pkg);
  const old = join(p.home, ".coder", "projects", D.projectKey(pkg), "memory"), now = join(D.projectBase(p.home, p.dir).base, "memory");
  put(join(now, "MEMORY.md"), "- [Same](same.md) — ours\n- [Role](role.md) — r\n"); put(join(now, "same.md"), "ours\n"); put(join(now, "role.md"), "r\n");
  put(join(old, "MEMORY.md"), "# Memory\n- [Same](same.md) — theirs\n- [Role](role.md) — r\n- [Long](long.md) — l\n"); put(join(old, "same.md"), "theirs\n"); put(join(old, "role.md"), "r\n"); put(join(old, "long.md"), "x".repeat(250_000));
  for (let i = 0; i < 120; i++) put(join(old, "n" + i + ".md"), "n" + i + "\n");
  const look = who === "the runner" ? () => RUN.localDataRoots(p.home, pkg).memDir : () => D.makeMemory({ home: p.home, isTrusted: () => true }).list(pkg).dir;
  assert.equal(look(), now);
  assert.equal(readdirSync(now).length, 3 + 1 + 1 + 120, "every one: same-2, long, and the 120");
  assert.equal(read(join(now, "same.md")), "ours\n"); assert.equal(read(join(now, "same-2.md")), "theirs\n");
  assert.equal(read(join(now, "MEMORY.md")), "- [Same](same.md) — ours\n- [Role](role.md) — r\n# Memory\n- [Same](same-2.md) — theirs\n- [Long](long.md) — l\n");
  assert.equal(read(join(old, "same.md")), "theirs\n", "the old files stay where they were");
  // Once: what Coder changes or deletes afterwards isn't undone by the next chat; what an older app saves there later still comes.
  put(join(now, "same-2.md"), "changed since\n"); rmSync(join(now, "n0.md"));
  look(); assert.equal(read(join(now, "same-2.md")), "changed since\n"); assert.equal(existsSync(join(now, "n0.md")), false); assert.equal(existsSync(join(now, "same-3.md")), false);
  put(join(old, "late.md"), "late\n"); const t = statSync(join(old, ".moved")).mtimeMs / 1000 + 5; utimesSync(join(old, "late.md"), t, t);
  look(); assert.equal(read(join(now, "late.md")), "late\n"); assert.equal(existsSync(join(now, "n0.md")), false);
}));

test("FC14: a sub folder that shared another folder's name before: only its share comes, once", within((top, p) => {
  const dir = join(top, "my-app"); repo(dir); const pkg = join(dir, "pkg"); mkdirSync(pkg);
  const twin = join(top, "my", "app-pkg"); mkdirSync(twin, { recursive: true });
  const first = join(p.home, ".coder", "projects", D.projectKey(pkg)); assert.equal(D.projectKey(twin), D.projectKey(pkg));
  put(join(first, "memory", "both.md"), "both\n"); put(join(first, "memory", "twin.md"), "twin's\n"); put(join(first, "project.json"), JSON.stringify({ folder: twin, shared: ["both.md"] }));
  const now = RUN.localDataRoots(p.home, pkg).memDir;
  assert.deepEqual(readdirSync(now), ["both.md"]);
  put(join(now, "both.md"), "changed\n"); RUN.localDataRoots(p.home, pkg); D.memoryDir(p.home, pkg);
  assert.deepEqual(readdirSync(now), ["both.md"]); assert.equal(existsSync(join(first, "memory", ".moved")), false, "the other folder's place isn't marked");
}));

test("FC12 and FC20: the index is measured, and cut, as it loads", () => {
  const L = (n, w = "") => Array.from({ length: n }, (_, k) => "- m" + k + w).join("\n") + "\n", note = "<!--\n" + "comment ".repeat(4000) + "\n-->\n";
  assert.equal(memoryNote(Buffer.from("---\nname: x\n---\n" + note + L(130))), "");
  assert.match(memoryNote(Buffer.from(note + L(214))), /214 lines, over its 200-line/);
  assert.equal(memoryLoaded(L(200)), L(200)); assert.match(memoryLoaded(L(201)), /limit: 1 more line, from line 201/); assert.match(memoryLoaded(L(214)), /limit: 14 more lines, from line 201/);
  assert.ok(memoryLoaded(note + L(150)).includes("- m149"), "a long comment takes no entry's room");
  const wide = memoryLoaded(L(150, " " + "é".repeat(150))), shown = wide.split("\n");
  assert.match(shown.at(-1), /^\[MEMORY\.md is over its 25,000-byte load limit: \d+ more lines, from line (\d+) of what loads/);
  assert.equal(Number(/from line (\d+)/.exec(wide)[1]), shown.length); assert.ok(Buffer.byteLength(shown.slice(0, -1).join("\n")) <= MEMORY_READ_MAX);
});

test("FC16: /memory in a chat says a file is too long instead of giving it as empty, and never saves over it", within((top, p) => {
  mkdirSync(p.dir); const memDir = join(top, "m"); put(join(memDir, "MEMORY.md"), "- a\n"); put(join(memDir, "big.md"), "x".repeat(200_001)); for (let i = 0; i < 110; i++) put(join(memDir, "n" + i + ".md"), "n\n");
  const call = (m, b) => RUN.memoryCall({ home: p.home, folder: p.dir, memDir }, m, b), l = call("GET").body.files;
  assert.equal(l.filter((x) => /^auto:/.test(x.key)).length, 112); assert.equal(l.find((x) => x.label === "big.md").tooLong, true);
  const r = call("POST", { key: "auto:big.md", text: "" }); assert.equal(r.status, 409); assert.match(r.body.why, /too long to change here/); assert.equal(read(join(memDir, "big.md")).length, 200_001);
  // The instruction files the same: said, not "not written yet".
  put(join(p.home, ".coder", "CODER.md"), "y".repeat(200_001)); put(join(p.dir, ".coder", "rules", "r.md"), "z".repeat(900_000));
  const ins = D.makeMemory({ home: p.home, isTrusted: () => true }).instructions(p.dir);
  assert.equal(ins.personal, ""); assert.deepEqual(ins.skipped.map((x) => [x.where, x.name]), [["personal", "CODER.md"], ["prule", "r.md"]]);
}));

test("O-FC3: a key in memory is refused with where memory is, and nothing says it is on the account", () => {
  assert.equal(memorySecretsRefused(["GitHub PAT"]), "Content contains potential secrets (GitHub PAT) and cannot be written to memory. Memory is kept as plain text on this computer, and later chats read it. Remove the sensitive content and try again.");
  for (const f of ["../container/coder-secretscan.mjs", "../container/coder-docs.txt", "../public/docs.html", "../public/coder.js"]) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8").replace(/^ \*.*$/gm, ""), /Memory is synced|memory[^.]{0,40}synced to your account/i, f);
});
