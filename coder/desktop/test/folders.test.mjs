// LOCAL MODE, PHASE 1 (2026-11-30): the folders a Local chat may use, remembered in the app (folders.js), and the bridge
// the page reaches them through (preload.js, main.js).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, realpathSync, symlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { makeFolders, MAX } = require("../folders.js");

const setup = () => {
  const home = realpathSync.native(mkdtempSync(path.join(tmpdir(), "coder-local-")));
  const a = path.join(home, "projects", "shop"), b = path.join(home, "projects", "notes");
  mkdirSync(a, { recursive: true }); mkdirSync(b, { recursive: true });
  return { home, a, b, f: makeFolders({ file: path.join(home, "app", "local-folders.json"), home }) };
};

test("L1 a chosen folder is remembered, newest first, shown with ~, not trusted yet", () => {
  const { home, a, b, f } = setup();
  try {
    assert.deepEqual(f.add(a), { path: a, label: "~" + path.sep + path.join("projects", "shop"), name: "shop", trusted: false });
    f.add(b);
    assert.deepEqual(f.recent().map((x) => x.label), ["~" + path.sep + path.join("projects", "notes"), "~" + path.sep + path.join("projects", "shop")]);
    f.add(a);
    assert.deepEqual(f.recent().map((x) => x.name), ["shop", "notes"]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("L1b on Windows the home folder shows as ~ in its own separators, whatever the drive letter's case", () => {
  const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "coder-local-")));
  try {
    const f = makeFolders({ file: path.join(dir, "f.json"), home: "C:\\Users\\me", paths: path.win32, isDir: () => true });
    assert.equal(f.add("C:\\Users\\me\\projects\\shop").label, "~\\projects\\shop");
    assert.equal(f.add("c:\\users\\me\\notes").label, "~\\notes");
    assert.equal(f.add("C:\\Users\\meg\\x").label, "C:\\Users\\meg\\x", "a neighbour's folder is not home");
    assert.equal(f.add("D:\\work").label, "D:\\work");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("L2 only a real, absolute folder is added; a gone one drops from the list", () => {
  const { home, a, f } = setup();
  try {
    assert.equal(f.add("projects/shop"), null);
    assert.equal(f.add(path.join(home, "nope")), null);
    assert.equal(f.add(42), null);
    f.add(a); rmSync(a, { recursive: true });
    assert.deepEqual(f.recent(), []);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("L3 trust: only a folder in the list, never the home folder; it stays trusted when chosen again", () => {
  const { home, a, b, f } = setup();
  try {
    assert.equal(f.trust(a), false, "not chosen yet");
    f.add(a); f.add(b);
    assert.equal(f.trust(a), true);
    assert.equal(f.recent().find((x) => x.path === a).trusted, true);
    assert.equal(f.recent().find((x) => x.path === b).trusted, false);
    f.add(a);
    assert.equal(f.recent()[0].trusted, true);
    f.add(home);
    assert.equal(f.trust(home), false);
    assert.doesNotMatch(readFileSync(path.join(home, "app", "local-folders.json"), "utf8"), /token|secret|key/i);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("L4 at most MAX folders are kept; forget takes one out", () => {
  const { home, f } = setup();
  try {
    for (let i = 0; i < MAX + 3; i++) { const p = path.join(home, "d" + i); mkdirSync(p); f.add(p); }
    assert.equal(f.recent().length, MAX);
    const top = f.recent()[0].path;
    f.forget(top);
    assert.ok(!f.recent().some((x) => x.path === top));
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("L5 the bridge: the page gets info, recent, choose, trust, forget, each answered only for the app's own pages", () => {
  const preload = readFileSync(new URL("../preload.js", import.meta.url), "utf8");
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  for (const c of ["info", "recent", "choose", "trust", "forget"]) {
    assert.match(preload, new RegExp("ipcRenderer\\.invoke\\(\"local:" + c + "\""));
    assert.match(main, new RegExp('ipcMain\\.handle\\("local:' + c + '", allowed\\('));
  }
  assert.match(main, /properties: \["openDirectory", "createDirectory"\]/);
  assert.ok(pkg.build.files.includes("folders.js"));
});

test("L6b a worktree git lists under another name of the chat's folder is still seen as inside it; one beside it is not (a Mac's git keeps the letters a folder was opened with)", async () => {
  const { home } = setup();
  try {
    const top = path.join(home, ".coder", "worktrees", "o__r"), p = path.join(top, "aa"), other = path.join(top, "aab"), alias = path.join(home, "Other");
    for (const d of [path.join(p, ".coder", "worktrees", "inner"), other]) mkdirSync(d, { recursive: true });
    // (Another name for the same folder, on every system: a link, a junction on Windows.)
    symlinkSync(top, alias, "junction");
    const inner = path.join(alias, "aa", ".coder", "worktrees", "inner"), removed = [];
    const git = async (args, cwd) => {
      if (args[1] === "list") return ["worktree " + p, "worktree " + inner, "worktree " + other, "worktree " + path.join(alias, "aab")].join("\n") + "\n";
      if (args[1] === "remove") { removed.push(args[2]); return ""; }
      return args[0] === "status" ? (cwd === inner ? "?? work.txt\n" : cwd === p ? "" : "?? not-ours.txt\n") : "0\n";
    };
    const f = makeFolders({ file: path.join(home, "app", "l.json"), home, git }), st = await f.worktreeState(p);
    assert.deepEqual(st, { files: [".coder/worktrees/inner/work.txt"], unpushed: 0, inside: 1 });
    assert.equal(await f.drop(p), false); assert.deepEqual(removed, [], "not removed unasked");
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5 }); }
});

test("L6 the worktrees inside a chat's copy are counted however git spells their paths: a file in one keeps the copy (2026-12-22)", async () => {
  const { home, f } = setup();
  const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  try {
    const root = path.join(home, ".coder", "repos", "o__r"), top = path.join(home, ".coder", "worktrees", "o__r"), p = path.join(top, "2026-12-22-aa");
    mkdirSync(root, { recursive: true }); mkdirSync(top, { recursive: true });
    git(root, "init", "-q"); writeFileSync(path.join(root, ".gitignore"), ".coder/\n"); git(root, "add", "-A"); git(root, "commit", "-qm", "one");
    git(root, "update-ref", "refs/remotes/origin/main", "HEAD");
    git(root, "worktree", "add", "-q", "--detach", p);
    // (Windows and a Mac open the folder in any letters; a Linux computer doesn't, so there the plain path is used.)
    const odd = process.platform === "win32" || process.platform === "darwin" ? path.join(home, ".CODER", "Worktrees", "O__R", path.basename(p)) : p;
    git(odd, "worktree", "add", "-q", "--detach", path.join(odd, ".coder", "worktrees", "inner"));
    const inner = path.join(p, ".coder", "worktrees", "inner"), listed = git(p, "worktree", "list", "--porcelain").split(/\r?\n/).filter((l) => l.startsWith("worktree ")).map((l) => path.normalize(l.slice(9)));
    console.log("L6 the copy: " + p + "\nL6 git lists: " + listed.join(" | ") + "\nL6 found by the letters alone: " + listed.some((d) => d.startsWith(p + path.sep)));
    writeFileSync(path.join(inner, "work.txt"), "not committed\n");
    const st = await f.worktreeState(p);
    assert.equal(st.inside, 1); assert.deepEqual(st.files, [".coder/worktrees/inner/work.txt"]);
    assert.equal(await f.drop(p), false, "not removed unasked");
    assert.ok(existsSync(path.join(inner, "work.txt")));
    // THE HOME FOLDER IN OTHER LETTERS (Windows' USERPROFILE as c:\\users\\Me, a Mac's HOME): the app's path is then not git's.
    if (odd !== p) {
      const h2 = path.join(path.dirname(home), path.basename(home).toUpperCase()), p2 = path.join(h2, path.relative(home, p)), f2 = makeFolders({ file: path.join(home, "app", "two.json"), home: h2 });
      const said = git(p2, "worktree", "list", "--porcelain").split(/\r?\n/).filter((l) => l.startsWith("worktree ")).map((l) => path.normalize(l.slice(9)));
      console.log("L6 home in other letters: " + h2 + "\nL6 git then lists: " + said.join(" | ") + "\nL6 home in other letters, found by the letters alone: " + said.some((d) => [p2, realpathSync.native(p2)].some((t) => d.startsWith(t + path.sep))) + "; by the app's own path alone: " + said.some((d) => d.startsWith(p2 + path.sep)));
      const s2 = await f2.worktreeState(p2); assert.equal(s2.inside, 1); assert.deepEqual(s2.files, [".coder/worktrees/inner/work.txt"]);
      assert.equal(await f2.drop(p2), false); assert.ok(existsSync(path.join(inner, "work.txt")));
    }
  } finally { rmSync(home, { recursive: true, force: true, maxRetries: 5 }); }
});
