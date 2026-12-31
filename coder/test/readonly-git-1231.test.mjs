// A FOLDER OPENED READ ONLY STARTS NOTHING OF ITS OWN (2026-12-31; container/coder-quiet-git.mjs), and what Coder shows of its git, the
// branch, the changed files, their lines and the last commits, is still there. The desktop app's own part and a real runner, with a scripted model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync, utimesSync, readdirSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import { localWorktreeSweep } from "../container/coder-worktree-local.mjs";
import { quietGitEnv } from "../container/coder-quiet-git.mjs";

const { makeLocal } = createRequire(import.meta.url)("../desktop/local.js"), { makeFolders } = createRequire(import.meta.url)("../desktop/folders.js");
const skip = { skip: process.platform === "win32" && "its programs are shell scripts" };
const CHAT = "local-abc123def456";

/** A repository whose settings name a program wherever git knows one; each writes its name to `log` when it is started. */
function folder() {
  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), "ro-git-"))), home = path.join(base, "home"), dir = path.join(base, "repo"), log = path.join(base, "started.txt"), bin = path.join(base, "programs");
  for (const d of [home, dir, bin]) mkdirSync(d);
  const id = { GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.example", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.example" };
  const env = { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: "1", ...id };
  const g = (at, ...a) => execFileSync("git", a, { cwd: at, env, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  const program = (name) => { const f = path.join(bin, name); writeFileSync(f, "#!/bin/sh\necho " + name + " >> '" + log + "'\ncase " + name + " in *clean*|*smudge*|*textconv*) cat \"$@\";; esac\nexit 0\n"); chmodSync(f, 0o755); return f; };
  const start = (at) => { g(at, "init", "-q", "-b", "main"); writeFileSync(path.join(at, "a.js"), "let a = 1;\n"); writeFileSync(path.join(at, "b.txt"), "one\n"); writeFileSync(path.join(at, ".gitattributes"), "*.js diff=mine filter=mine\n*.txt filter=other.name\n"); g(at, "add", "."); g(at, "commit", "-qm", "first"); };
  start(dir);
  // (A repository inside it, with settings of its own.)
  const sub = path.join(dir, "lib"); mkdirSync(sub); start(sub);
  writeFileSync(path.join(dir, ".gitmodules"), "[submodule \"lib\"]\n\tpath = lib\n\turl = ./lib\n\tignore = none\n");
  g(dir, "add", ".gitmodules", "lib"); g(dir, "commit", "-qm", "with lib");
  // (A last commit that says it is signed.)
  const tree = g(dir, "rev-parse", "HEAD^{tree}"), was = g(dir, "rev-parse", "HEAD");
  writeFileSync(path.join(base, "c"), "tree " + tree + "\nparent " + was + "\nauthor Ana <ana@x.example> 1700000000 +0000\ncommitter Ana <ana@x.example> 1700000000 +0000\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n aaaa\n -----END PGP SIGNATURE-----\n\nsigned one\n");
  g(dir, "update-ref", "refs/heads/main", g(dir, "hash-object", "-t", "commit", "-w", path.join(base, "c")));
  // (An old helper's worktree of this folder, with nothing in it.)
  g(dir, "worktree", "add", "-q", ".coder/worktrees/agent-old1", "-b", "worktree-agent-old1");
  g(dir, "update-ref", "refs/remotes/origin/main", "HEAD");
  // (Its own settings: the plain ones, some in a file they include, some a worktree's own.)
  const settings = (at, n) => {
    const set = (k, name) => g(at, "config", k, program(n + name));
    set("core.fsmonitor", "fsmonitor"); set("diff.external", "external"); set("core.pager", "pager"); set("core.sshCommand", "ssh"); set("gpg.program", "gpg"); set("core.askPass", "askpass"); set("core.editor", "editor");
    set("diff.mine.textconv", "textconv"); set("diff.mine.command", "driver"); set("filter.mine.clean", "clean"); set("filter.mine.smudge", "smudge");
    g(at, "config", "log.showSignature", "true"); g(at, "config", "diff.submodule", "diff"); g(at, "config", "submodule.lib.ignore", "none");
    const more = path.join(bin, n + "included"); writeFileSync(more, "[filter \"other.name\"]\n\tclean = " + program(n + "clean-included") + "\n\trequired = true\n"); g(at, "config", "include.path", more);
    const hooks = path.join(bin, n + "hooks"); mkdirSync(hooks, { recursive: true }); for (const h of ["post-index-change", "reference-transaction", "fsmonitor-watchman", "post-checkout"]) { const f = program(n + "hook-" + h); writeFileSync(path.join(hooks, h), readFileSync(f)); chmodSync(path.join(hooks, h), 0o755); }
    g(at, "config", "core.hooksPath", hooks);
  };
  settings(sub, "lib-"); settings(dir, "");
  g(dir, "config", "extensions.worktreeConfig", "true"); g(dir, "config", "--worktree", "core.fsmonitor", program("fsmonitor-worktree"));
  // (Changed files, with the same length as before, so git has to look inside them.)
  for (const at of [sub, dir]) { writeFileSync(path.join(at, "a.js"), "let a = 2;\n"); writeFileSync(path.join(at, "b.txt"), "two\n"); }
  writeFileSync(path.join(dir, "new.js"), "let n = 1;\n");
  // (And the folder's own settings for Coder.)
  mkdirSync(path.join(dir, ".coder"), { recursive: true });
  const hook = [{ hooks: [{ type: "command", command: program("coder-hook") }] }];
  writeFileSync(path.join(dir, ".coder", "settings.json"), JSON.stringify({ env: { GIT_EXTERNAL_DIFF: program("env-diff"), GIT_SSH_COMMAND: program("env-ssh") }, hooks: { SessionStart: hook, UserPromptSubmit: hook, PreToolUse: hook, Stop: hook } }));
  writeFileSync(path.join(dir, ".coder", "settings.local.json"), JSON.stringify({ permissions: { additionalDirectories: [home] } }));
  writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { own: { command: program("connector") } } }));
  const old = new Date(Date.now() - 200 * 24 * 3600 * 1000), wt = path.join(dir, ".coder", "worktrees", "agent-old1");
  for (const at of [wt, path.join(dir, ".git", "worktrees", "agent-old1")]) { for (const f of readdirSync(at)) utimesSync(path.join(at, f), old, old); utimesSync(at, old, old); }
  rmSync(log, { force: true });
  return { base, home, dir, wt, env, g, started: () => (existsSync(log) ? [...new Set(readFileSync(log, "utf8").split("\n").filter(Boolean))].sort() : []), clear: () => rmSync(log, { force: true }), end: () => rmSync(base, { recursive: true, force: true }) };
}

/** The folder opened in the desktop app's own part (desktop/local.js, folders.js), its runner a real process, the model scripted. */
async function chat(f, readOnly) {
  const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef", m = new Map(), seen = [];
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-test-key-000", CODER_BUCKET: bucket }, deps = { authUser: async () => ({ id: uid, email: "me@x.y" }), coderAllowed: R.coderAllowed };
  const call = (id, name, args) => ({ type: "function_call", call_id: id, name, arguments: JSON.stringify(args) });
  const script = [{ output: [call("r1", "read", { file_path: path.join(f.dir, "a.js") }), call("r2", "grep", { pattern: "let", path: f.dir }), call("r3", "glob", { pattern: "**/*.js" })] }];
  const srv = http.createServer(async (q, a) => {
    let body = ""; for await (const c of q) body += c;
    const rq = new Request("http://x" + q.url, { method: "POST", headers: q.headers, body });
    const r = q.url === L.DESKTOP_PATH ? await L.handleDesktopRegister(rq, env, deps) : q.url.startsWith("/api/coder/model") ? await L.handleLocalModel(rq, env, deps, { fetchFn: async (u, o) => { seen.push(await new Response(o.body).text()); return new Response(JSON.stringify(script.shift() || { output: [{ type: "message", content: [{ type: "output_text", text: "done" }] }] }), { status: 200, headers: { "content-type": "application/json" } }); } }) : new Response("{}", { status: 404 });
    a.writeHead(r.status, { "content-type": "application/json" }); a.end(await r.text());
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  await bucket.put("coder/" + uid + "/" + CHAT + "/meta.json", JSON.stringify(L.localChatMeta(CHAT, { folder: "/x", computer: "Test", computerId: INSTALL })));
  const own = mkdtempSync(path.join(f.base, "app-")), folders = makeFolders({ file: path.join(own, "f.json"), home: f.home });
  folders.add(f.dir); assert.ok(readOnly ? folders.readOnly(f.dir) : folders.trust(f.dir)); writeFileSync(path.join(own, "i.json"), JSON.stringify({ id: INSTALL }));
  assert.ok(folders.grants(f.dir)); assert.equal(folders.problem(f.dir), "");
  assert.deepEqual(f.started(), [], "choosing the folder and answering the question about it");
  const local = makeLocal({ server: "http://127.0.0.1:" + srv.address().port, script: new URL("../container/coder-local.mjs", import.meta.url).pathname, execPath: process.execPath, folders, installFile: path.join(own, "i.json"), computer: "Test", env: { ...f.env, SHELL: "/bin/bash", CODER_LOCAL_TEST: "1", CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  const ask = async (method, p, body) => { const r = await local.call({ chat: CHAT, method, path: p, body }); return r.body || r; };
  try {
    await local.signin({ token: "t", proof: "p" });
    assert.equal((await local.start({ chat: CHAT, folder: f.dir, token: "t", proof: "p" })).readOnly === true, readOnly);
    // (What the page asks before the first message, the message, and the Changes card after it.)
    const got = {};
    for (const p of ["/state?skills=1", "/state?helpers=1", "/state?styles=1", "/state?sandbox=1", "/files", "/git/changes", "/git/diff"]) got[p] = await ask("GET", p);
    await ask("POST", "/turn", { project: CHAT, text: "explain it", messages: [], rules: { allow: [] }, mode: "default" });
    let st = null; for (let k = 0; k < 600; k++) { st = await ask("GET", "/state?project=" + CHAT + "&since=0"); if (st.result) break; await new Promise((ok) => setTimeout(ok, 50)); }
    assert.equal(st && st.result && st.result.status, "done", JSON.stringify(st).slice(0, 500));
    for (const p of ["/git/changes", "/git/diff", "/files", "/checkpoints?project=" + CHAT, "/mcp"]) got[p + " after"] = await ask("GET", p);
    return { got, told: JSON.parse(seen[0]).input.map((x) => (typeof x.content === "string" ? x.content : (x.content || []).map((c) => c.text || "").join("\n"))).join("\n") };
  } finally { await local.stopAll(); srv.closeAllConnections(); srv.close(); }
}

test("a folder opened read only starts nothing of its own, and its branch, changes, lines and commits still show", skip, async () => {
  const f = folder();
  try {
    const { got, told } = await chat(f, true);
    assert.deepEqual(f.started(), []);
    assert.ok(existsSync(f.wt), "and nothing in the folder is taken away");
    const c = got["/git/changes"], names = (l) => l.map((x) => x.path).filter((x) => !x.startsWith(".coder/") && x !== ".mcp.json").sort();
    assert.equal(c.branch, "main");
    assert.deepEqual(names(c.files), ["a.js", "b.txt", "new.js"]);
    assert.deepEqual(got["/git/changes after"], c);
    const patch = got["/git/diff"].files.find((x) => x.path === "a.js").patch;
    assert.match(patch, /^-let a = 1;$/m); assert.match(patch, /^\+let a = 2;$/m);
    assert.match(got["/git/diff"].files.find((x) => x.path === "new.js").patch, /^\+let n = 1;$/m);
    assert.ok(got["/files"].files.includes("a.js") && got["/files"].files.includes("new.js"));
    assert.match(told, /Current branch: main/); assert.match(told, /^ M a\.js$/m); assert.match(told, /^\?\? new\.js$/m); assert.match(told, /signed one/); assert.match(told, /with lib/);
  } finally { f.end(); }
});

test("the Changes card and the snapshot say the same in a read-only folder as in a trusted one", skip, async () => {
  const f = folder();
  try {
    const a = await chat(f, true), b = await chat(f, false);
    const list = (x) => x.got["/git/changes"].files.filter((y) => y.path !== "lib" && !y.path.startsWith(".coder/"));
    assert.deepEqual(list(a), list(b));
    const snap = (x) => (/GIT STATUS[\s\S]*?Recent commits:\n[\s\S]*?\n\n/.exec(x.told) || [""])[0].split("\n").filter((l) => !/ lib$/.test(l)).join("\n");
    assert.ok(snap(a)); assert.equal(snap(a), snap(b));
  } finally { f.end(); }
});

test("nothing is fetched for a read-only folder, and a folder whose filters can't be told is read as one without git", skip, () => {
  const f = folder();
  try {
    f.g(f.dir, "remote", "add", "origin", "ssh://git@host.example/x.git"); f.g(f.dir, "config", "remote.origin.promisor", "true"); f.g(f.dir, "config", "extensions.partialClone", "origin"); f.g(f.dir, "config", "core.repositoryFormatVersion", "1");
    const gone = f.g(f.dir, "rev-parse", "HEAD:a.js"); rmSync(path.join(f.dir, ".git", "objects", gone.slice(0, 2), gone.slice(2)), { force: true });
    f.clear();
    const env = quietGitEnv(f.dir, f.env);
    try { execFileSync("git", ["diff", "--no-ext-diff", "--no-textconv", "--ignore-submodules=dirty", "HEAD"], { cwd: f.dir, env, stdio: "ignore" }); } catch { /* the file's old lines are not here */ }
    assert.deepEqual(f.started(), []);
    f.g(f.dir, "config", "filter.a=b.clean", "cat");
    assert.throws(() => execFileSync("git", ["status", "--short"], { cwd: f.dir, env: quietGitEnv(f.dir, f.env), stdio: "ignore" }));
    // (The person's own settings given the same way are kept.)
    assert.match(quietGitEnv(f.home, { ...f.env, GIT_CONFIG_PARAMETERS: "'user.name=Ana'" }).GIT_CONFIG_PARAMETERS, /^'user\.name=Ana' /);
  } finally { f.end(); }
});

test("a trusted folder's old helper worktree is still cleared away", skip, async () => {
  const f = folder();
  try { f.g(f.dir, "config", "--unset", "core.hooksPath"); const r = await localWorktreeSweep({ dir: f.dir, env: f.env }); assert.equal(r.removed.length, 1); assert.ok(!existsSync(f.wt)); } finally { f.end(); }
});

test("on Windows Coder's own programs come from the PATH, and the chat's commands keep the person's own setting", async () => {
  const d = realpathSync(mkdtempSync(path.join(os.tmpdir(), "ro-win-"))), K = "NoDefaultCurrentDirectoryInExePath", was = process.env[K]; delete process.env[K];
  for (const n of ["home", "p"]) mkdirSync(path.join(d, n));
  try {
    const S = await import("../container/server.mjs"), { makeLocalRunner } = await import("../container/coder-local.mjs"), env = { PATH: process.env.PATH, HOME: path.join(d, "home"), SHELL: "/bin/bash", CODER_LOCAL: "1" };
    const open = (platform, more = {}) => makeLocalRunner({ folder: path.join(d, "p"), home: path.join(d, "home"), login: {}, platform, send: async () => ({}), env: { ...env, ...more } });
    await (await open("linux")).close(); assert.equal(process.env[K], undefined);
    const r = await open("win32"); assert.equal(process.env[K], "1"); assert.ok(!(K in S.commandBase())); await r.close();
    const own = await open("win32", { [K]: "1" }); assert.equal(S.commandBase()[K], "1"); await own.close();
  } finally { if (was === undefined) delete process.env[K]; else process.env[K] = was; rmSync(d, { recursive: true, force: true }); }
});
