// GIT IN THE WINDOWS APP (owner, 2026-12-14). A new Windows user had no git, and picking a GitHub repository said "Connect
// GitHub" although she had. The Windows app now carries MinGit; git-path.js chooses the person's own git first, else the
// carried copy, else none; the runner's PATH gets the carried copy only when it is the one chosen; a failed clone says what
// really went wrong; and none of Coder's own git commands can open Git Credential Manager's sign-in window.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, realpathSync, existsSync } from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const G = require("../git-path.js");
const { makeFolders, githubAuthEnv, CONNECT_GITHUB, GIT_MISSING, runGit } = require("../folders.js");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const tmp = (n) => realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "coder-bg-" + n + "-")));
const W = path.win32;
const RES = "C:\\Users\\ana\\AppData\\Local\\Programs\\Go Farther\\resources";
const CARRIED = W.join(RES, "git", "cmd", "git.exe");
const has = (...files) => { const s = new Set(files.map((f) => f.toLowerCase())); return (p) => s.has(String(p).toLowerCase()); };
const winEnv = (Path) => ({ Path, ProgramFiles: "C:\\Program Files", LOCALAPPDATA: "C:\\Users\\ana\\AppData\\Local" });

test("BG1 Windows: the person's own git on PATH wins over the carried copy", () => {
  const own = "D:\\tools\\Git\\cmd\\git.exe";
  const c = G.chooseGit({ platform: "win32", env: winEnv("C:\\Windows\\system32;D:\\tools\\Git\\cmd"), resourcesPath: RES, exists: has(own, CARRIED) });
  assert.deepEqual(c, { kind: "user", path: own, dir: "" });
});

test("BG2 Windows: Git for Windows' standard folders count when PATH misses them (right after an install)", () => {
  const pf = "C:\\Program Files\\Git\\cmd\\git.exe";
  assert.deepEqual(G.chooseGit({ platform: "win32", env: winEnv("C:\\Windows\\system32"), resourcesPath: RES, exists: has(pf, CARRIED) }), { kind: "user", path: pf, dir: "" });
  const mine = "C:\\Users\\ana\\AppData\\Local\\Programs\\Git\\cmd\\git.exe";
  assert.deepEqual(G.chooseGit({ platform: "win32", env: winEnv("C:\\Windows\\system32"), resourcesPath: RES, exists: has(mine, CARRIED) }), { kind: "user", path: mine, dir: "" });
});

test("BG3 Windows: no git of their own → the carried copy, and its cmd folder goes first on the runner's PATH (as Path)", () => {
  const c = G.chooseGit({ platform: "win32", env: winEnv("C:\\Windows\\system32"), resourcesPath: RES, exists: has(CARRIED) });
  assert.deepEqual(c, { kind: "bundled", path: CARRIED, dir: W.join(RES, "git", "cmd") });
  const env = G.runnerEnv({ Path: "C:\\Windows\\system32", HOME: "x" }, c);
  assert.equal(env.Path, W.join(RES, "git", "cmd") + ";C:\\Windows\\system32");
  assert.equal("PATH" in env, false, "the name Windows already uses, not a second PATH");
  // (The carried folder already on PATH is still the carried copy, not the person's own.)
  const again = G.chooseGit({ platform: "win32", env: winEnv(W.join(RES, "git", "cmd") + ";C:\\Windows"), resourcesPath: RES, exists: has(CARRIED) });
  assert.equal(again.kind, "bundled");
});

test("BG4 Windows: no git at all → none; a relative PATH folder is never used", () => {
  assert.deepEqual(G.chooseGit({ platform: "win32", env: winEnv("C:\\Windows"), resourcesPath: RES, exists: () => false }), { kind: "none", path: "", dir: "" });
  assert.equal(G.chooseGit({ platform: "win32", env: winEnv(".;tools"), resourcesPath: "", exists: (p) => /^(\.|tools)\\git\.exe$/i.test(p) }).kind, "none");
  assert.match(G.GIT_MISSING, /^Git isn't installed on this computer/);
  assert.doesNotMatch(G.GIT_MISSING, /Connect GitHub|Claude|Anthropic/);
});

test("BG5 a person's own git leaves the runner's PATH exactly as it was; Mac and Linux are unchanged", () => {
  const env = { Path: "C:\\Windows" };
  assert.equal(G.runnerEnv(env, { kind: "user", path: "C:\\Program Files\\Git\\cmd\\git.exe", dir: "" }), env);
  for (const platform of ["darwin", "linux"]) {
    assert.deepEqual(G.chooseGit({ platform, env: { PATH: "/usr/bin" }, resourcesPath: "/R", exists: () => true }), { kind: "system", path: "git", dir: "" });
    assert.equal(G.bundledGit({ platform, resourcesPath: "/R", exists: () => true }), "");
  }
  const mac = { PATH: "/usr/bin" };
  assert.equal(G.runnerEnv(mac, G.chooseGit({ platform: "darwin", env: mac })), mac);
});

test("BG6 chosen afresh each time: a git installed while the app is open is used with no restart", () => {
  const files = new Set([CARRIED.toLowerCase()]);
  const exists = (p) => files.has(String(p).toLowerCase());
  const o = { platform: "win32", env: winEnv("C:\\Windows"), resourcesPath: RES, exists };
  assert.equal(G.chooseGit(o).kind, "bundled");
  files.add("c:\\program files\\git\\cmd\\git.exe");
  assert.equal(G.chooseGit(o).kind, "user");
});

test("BG7 the runner: started with the carried copy first on PATH and CODER_GIT_BUNDLED only when it is the chosen git", async () => {
  const { makeLocal } = require("../local.js");
  const d = tmp("loc");
  const seen = [];
  const spawn = (exe, args, opts) => { seen.push(opts.env); const c = new EventEmitter(); c.pid = 0; c.send = () => {}; c.kill = () => {}; return c; };
  const run = async (gitChoice) => {
    const loc = makeLocal({ server: "https://gofarther.dev", script: "x.mjs", folders: { isTrusted: () => true }, installFile: path.join(d, "i.json"), platform: "win32", env: { Path: "C:\\Windows", ProgramFiles: "C:\\Program Files" }, spawn, gitChoice, fetchFn: async () => Response.json({ credential: "c".repeat(40) }) });
    await loc.signin({ token: "t", proof: "p" });
    loc.start({ chat: "loc-git-1", folder: "C:\\proj", token: "t" }).catch(() => {});
    loc.stop({ chat: "loc-git-1" });
    return seen[seen.length - 1];
  };
  const b = await run(() => ({ kind: "bundled", path: CARRIED, dir: W.join(RES, "git", "cmd") }));
  assert.equal(b.Path, W.join(RES, "git", "cmd") + ";C:\\Windows");
  assert.equal(b.CODER_GIT_BUNDLED, "1");
  const u = await run(() => ({ kind: "user", path: "C:\\Program Files\\Git\\cmd\\git.exe", dir: "" }));
  assert.equal(u.Path, "C:\\Windows");
  assert.equal("CODER_GIT_BUNDLED" in u, false);
  const n = await run(() => ({ kind: "none", path: "", dir: "" }));
  assert.equal(n.Path, "C:\\Windows");
});

// ---- What a failed clone says ----
const failing = (err) => async (args) => { if (args[0] === "clone" || args[0] === "ls-remote" || args[0] === "fetch") throw err; return ""; };
const errWith = (stderr, extra = {}) => Object.assign(new Error("Command failed: git clone\n" + stderr), { stderr, code: 128 }, extra);

test("BG8 no git at all: the clone says git is missing, never \"Connect GitHub\" (with or without a GitHub connection)", async () => {
  const home = tmp("home");
  for (const auth of [async () => ({ token: "ghs_x" }), async () => ({ none: true }), null]) {
    const f = makeFolders({ file: path.join(home, "app", "f.json"), home, git: failing(G.missingError()) });
    const r = await f.clone("ana/shop", "", { auth });
    assert.equal(r.error, GIT_MISSING);
    assert.equal(r.gitMissing, true);
  }
  // (execFile's own "not found", from the real runGit with no git to choose: the same.)
  const f2 = makeFolders({ file: path.join(home, "app", "f.json"), home, git: (a, c, e) => runGit(a, c, e, { choose: () => ({ kind: "none", path: "" }) }) });
  assert.equal((await f2.clone("ana/shop")).error, GIT_MISSING);
  assert.equal((await f2.branches("ana/shop")).error, GIT_MISSING, "the branch list says so too");
  const f3 = makeFolders({ file: path.join(home, "app", "f.json"), home, git: failing(Object.assign(new Error("spawn git ENOENT"), { code: "ENOENT" })) });
  assert.equal((await f3.clone("ana/shop")).error, GIT_MISSING);
});

test("BG9 git ran and GitHub refused: \"Connect GitHub\" only with no connection in the app; with one, GitHub's refusal", async () => {
  const home = tmp("home");
  const refused = errWith("fatal: could not read Username for 'https://github.com': terminal prompts disabled");
  const f = makeFolders({ file: path.join(home, "app", "f.json"), home, git: failing(refused) });
  assert.equal((await f.clone("ana/priv", "", { auth: async () => ({ none: true }) })).error, "The repository could not be cloned. " + CONNECT_GITHUB);
  const notFound = errWith("remote: Repository not found.\nfatal: repository 'https://github.com/ana/priv.git/' not found");
  const f2 = makeFolders({ file: path.join(home, "app", "f.json"), home, git: failing(notFound) });
  const r = await f2.clone("ana/priv", "", { auth: async () => ({ token: "ghs_x" }) });
  assert.equal(r.error, "The repository could not be cloned: GitHub refused access (remote: Repository not found. repository 'https://github.com/ana/priv.git/' not found).");
});

test("BG10 any other failure: git's own reason, trimmed", async () => {
  const home = tmp("home");
  const f = makeFolders({ file: path.join(home, "app", "f.json"), home, git: failing(errWith("Cloning into 'x'...\nfatal: unable to access 'https://github.com/ana/shop.git/': Could not resolve host: github.com")) });
  const r = await f.clone("ana/shop", "", { auth: async () => ({ token: "ghs_x" }) });
  assert.equal(r.error, "The repository could not be cloned: unable to access 'https://github.com/ana/shop.git/': Could not resolve host: github.com.");
  const long = makeFolders({ file: path.join(home, "app", "f.json"), home, git: failing(errWith("fatal: " + "x".repeat(900))) });
  assert.ok((await long.clone("ana/shop")).error.length < 340, "trimmed");
  assert.equal(G.gitReason(errWith("fatal: bad\nhint: try this")), "bad");
});

// ---- No sign-in window from any of Coder's own git commands ----
function origin() {
  const src = tmp("src");
  const g = (...a) => execFileSync("git", a, { cwd: src, env: { ...process.env, GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@b", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@b" } });
  g("init", "-q", "-b", "main"); writeFileSync(path.join(src, "a.txt"), "one\n"); g("add", "."); g("commit", "-qm", "one");
  const bare = tmp("bare");
  execFileSync("git", ["clone", "-q", "--bare", src, bare]);
  return bare;
}

test("BG11 every git command a clone runs has Credential Manager told never to ask; token commands turn every helper off", async () => {
  const bare = origin(), home = tmp("home");
  const calls = [];
  const exec = (file, args, opts, cb) => { calls.push({ args, env: opts.env }); return execFile("git", args, opts, cb); };
  const choose = () => ({ kind: "bundled", path: "git", dir: "" });
  const f = makeFolders({ file: path.join(home, "app", "f.json"), home, remote: () => bare, git: (a, c, e) => runGit(a, c, e, { choose, exec }) });
  const r = await f.clone("ana/shop", "", { auth: async () => ({ token: "ghs_x" }) });
  assert.ok(r.path, JSON.stringify(r));
  await f.clone("ana/shop", "", { auth: async () => ({ token: "ghs_x" }) });
  await f.branches("ana/shop", { auth: async () => ({ token: "ghs_x" }) });
  await f.clone("ana/shop", "", { auth: async () => ({ none: true }) });
  assert.ok(calls.length >= 8, "clone, fetch, set-head, symbolic-ref, rev-parse, worktree, ls-remote …");
  for (const c of calls) assert.ok(G.noLoginWindow(c.env), "no window: " + c.args.join(" "));
  const tokenCalls = calls.filter((c) => c.env.GIT_CONFIG_VALUE_1 && /^Authorization: Basic /.test(c.env.GIT_CONFIG_VALUE_1));
  assert.ok(tokenCalls.some((c) => c.args[0] === "clone") && tokenCalls.some((c) => c.args[0] === "fetch") && tokenCalls.some((c) => c.args[0] === "ls-remote"));
  for (const c of tokenCalls) assert.ok(G.noLoginWindow(c.env, { token: true }), "credential.helper= on " + c.args.join(" "));
  assert.deepEqual(G.coderGitEnv(githubAuthEnv("t")).GIT_CONFIG_KEY_0, "credential.helper");
});

test("BG12 the Changes pane's and the environments' git commands: the chosen git, never a sign-in window", async () => {
  const { gitRun } = require("../desk-files.js");
  let got = null;
  await gitRun(os.tmpdir(), ["status"], (file, args, opts, cb) => { got = { file, opts }; cb(null, ""); });
  assert.ok(G.noLoginWindow(got.opts.env));
  const { makeEnvs } = require("../envs.js");
  const runs = [];
  const d = tmp("envs");
  const e = makeEnvs({ file: path.join(d, "e.json"), folders: { isTrusted: () => true }, run: (file, args, opts) => { runs.push({ file, opts }); return { status: 1, stdout: "" }; }, gitChoice: () => ({ kind: "bundled", path: CARRIED, dir: "" }) });
  assert.ok(e);
  const src = readFileSync(new URL("../envs.js", import.meta.url), "utf8");
  assert.match(src, /run\(g\.path, args, \{[^}]*env: \{ \.\.\.process\.env, \.\.\.coderGitEnv\(\) \}/);
  assert.match(readFileSync(new URL("../desk-files.js", import.meta.url), "utf8"), /exec\(g\.path, args, \{[^}]*\.\.\.coderGitEnv\(\)/);
});

// ---- The build ----
test("BG13 MinGit is pinned with its SHA-256; the fetch refuses any other bytes", async () => {
  assert.equal(G.MINGIT_VERSION, "2.56.1.2");
  assert.equal(G.MINGIT_TAG, "v2.56.1.windows.2");
  assert.equal(G.MINGIT_FILE, "MinGit-2.56.1.2-64-bit.zip");
  assert.match(G.MINGIT_SHA256, /^[0-9a-f]{64}$/);
  const { fetchMinGit, URL: u } = require("../fetch-mingit.js");
  assert.equal(u, "https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.2/MinGit-2.56.1.2-64-bit.zip");
  const out = path.join(tmp("mg"), "x64");
  await assert.rejects(fetchMinGit({ outDir: out, fetchFn: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode("not git").buffer }), unpack: () => { throw new Error("never unpacked"); } }), /checksum mismatch/);
  assert.equal(existsSync(out), false);
  await assert.rejects(fetchMinGit({ outDir: out, fetchFn: async () => ({ ok: false, status: 404 }) }), /download failed \(404\)/);
});

test("BG14 the workflow fetches it on Windows only; the Windows app carries it as resources/git; the Mac app carries none", () => {
  const wf = readFileSync(new URL("../../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  const step = /- name: Fetch MinGit[^\n]*\n\s+if: matrix\.name == 'windows'\n\s+run: node fetch-mingit\.js\n/.exec(wf);
  assert.ok(step, "a Windows-only step runs fetch-mingit.js");
  assert.ok(wf.indexOf(step[0]) < wf.indexOf("- name: Build the ${{ matrix.name }} app"), "before the build");
  assert.match(pkg.scripts["dist:win"], /node fetch-mingit\.js && (?:node fetch-tools\.js win && )?electron-builder --win/);
  assert.doesNotMatch(pkg.scripts["dist:mac"], /mingit/i);
  assert.deepEqual(pkg.build.win.extraResources.find((x) => x.from === "mingit/x64"), { from: "mingit/x64", to: "git", filter: ["**/*"] });
  // (Since 2026-12-14 the notices file lists everything the app ships, so both apps carry it: the shared list.)
  assert.ok(pkg.build.extraResources.some((x) => x.from === "THIRD-PARTY-NOTICES.txt"));
  assert.equal(pkg.build.extraResources.some((x) => /mingit/i.test(x.from)), false, "not in the shared list");
  assert.equal(JSON.stringify(pkg.build.mac).includes("mingit"), false);
  assert.ok(pkg.build.files.includes("git-path.js"));
  assert.match(readFileSync(new URL("../.gitignore", import.meta.url), "utf8"), /^mingit\/$/m);
});

test("BG15 the third-party notice names the exact release, its GPLv2 licence and where its source is", () => {
  const n = readFileSync(new URL("../THIRD-PARTY-NOTICES.txt", import.meta.url), "utf8");
  assert.match(n, /MinGit 2\.56\.1\.2/);
  assert.match(n, /GNU General Public\s+License, version 2/);
  assert.match(n, /https:\/\/github\.com\/git-for-windows\/git\/releases\/tag\/v2\.56\.1\.windows\.2/);
  assert.match(n, /https:\/\/github\.com\/git-for-windows\/git\/tree\/v2\.56\.1\.windows\.2/);
  assert.ok(n.includes(G.MINGIT_SHA256));
  assert.doesNotMatch(n, /Claude|Anthropic/);
});
