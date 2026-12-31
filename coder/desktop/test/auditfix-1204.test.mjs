// THE AUDIT OF 2026-12-04, the desktop app's side: a version of the agent's code a running chat was started from is never
// removed (and a runner whose folder is gone anyway is started again); a version's name can never be "." or ".."; a scheduled
// run that waited on an answer is in the History as "Needs your answer" and frees its task; a worktree's memory is its
// project's; two folders whose names differ only by punctuation each have their own memory.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync, readdirSync, copyFileSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { makeBundle } from "../../make-agent-bundle.mjs";
import * as RUNNER from "../../container/coder-local.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const { makeAgentOta, okVersion } = require("../agent-ota.js");
const { makeLocal } = require("../local.js");
const { makeFolders } = require("../folders.js");
const { makeScheduled, MODES } = require("../scheduled.js");
const { makeMemory, memoryDir, mainCheckout, projectBase, projectKey } = require("../memory.js");

const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "af-" + n + "-")));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const waitFor = async (f, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await new Promise((r) => setTimeout(r, 30)); } return false; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeSrc(tag) {
  const d = tmp("src");
  writeFileSync(join(d, "coder-local.mjs"), "export const v = '" + tag + "';\n");
  mkdirSync(join(d, "tools")); writeFileSync(join(d, "tools", "x.sh"), "echo " + tag);
  return d;
}
function site(bundles) {
  let current = null;
  const fetchFn = async (url) => {
    const name = url.split("/agent/")[1].split("?")[0];
    const body = name === "manifest.json" ? (current ? Buffer.from(JSON.stringify(current.manifest)) : null) : (Object.values(bundles).find((b) => b.manifest.file === name) || {}).gz;
    return body ? { ok: true, status: 200, arrayBuffer: async () => body } : { ok: false, status: 404 };
  };
  return { fetchFn, use: (v) => { current = bundles[v]; } };
}
async function deploy(o, s, v) { s.use(v); const r = await o.check(); assert.equal(r.updated, true, v + ": " + JSON.stringify(r)); await sleep(15); }

test("AF1 a version a running chat was started from is kept through any number of updates, and removed once nothing runs from it", async () => {
  const dir = tmp("ota"), bundled = join(tmp("packed"), "coder-local.mjs"); writeFileSync(bundled, "packed");
  const b = {}; for (const v of ["v1", "v2", "v3", "v4", "v5"]) b[v] = makeBundle(fakeSrc(v), v);
  const s = site(b), o = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn });
  await deploy(o, s, "v1");
  // A chat's runner starts from v1, and another one too.
  const a = o.hold(o.script().script), a2 = o.hold(join(dir, "v1", "coder-local.mjs"));
  assert.deepEqual(o.inUse(), ["v1"]);
  await deploy(o, s, "v2");
  const c = o.hold(o.script().script); // (a second chat, on v2)
  for (const v of ["v3", "v4", "v5"]) await deploy(o, s, v);
  assert.ok(existsSync(join(dir, "v1", "tools", "x.sh")), "v1 is still whole after four updates: a chat runs from it");
  assert.ok(existsSync(join(dir, "v2", "coder-local.mjs")), "and v2");
  assert.equal(existsSync(join(dir, "v3")), false, "a version nothing runs from, older than the two newest, is removed");
  assert.ok(existsSync(join(dir, "v4")) && existsSync(join(dir, "v5")), "the two newest are kept");
  // The site names v1 again (a rollback) while a chat runs from it: used as it is, never taken away for a moment.
  const before = readFileSync(join(dir, "v1", "tools", "x.sh"), "utf8");
  s.use("v1"); assert.equal((await o.check()).updated, true);
  assert.equal(readFileSync(join(dir, "v1", "tools", "x.sh"), "utf8"), before);
  await deploy(o, s, "v5");
  // One of v1's two runners ends: still held by the other.
  a(); a();
  assert.ok(existsSync(join(dir, "v1")), "the other runner still holds it");
  a2();
  assert.equal(existsSync(join(dir, "v1")), false, "removed when its last runner ended");
  c();
  assert.equal(existsSync(join(dir, "v2")), false);
  assert.deepEqual(o.inUse(), []);
  assert.equal(o.script().version, "v5");
  // The packed copy, or a file outside the folder, holds nothing.
  o.hold(bundled)(); o.hold(join(dir, "..", "x", "coder-local.mjs"))();
  assert.deepEqual(o.inUse(), []);
});

test("AF2 the real agent, started from a downloaded version, still reads a file after two more deploys", async () => {
  const dir = tmp("ota2"), bundled = join(tmp("packed"), "coder-local.mjs"); writeFileSync(bundled, "packed");
  const b = { real: makeBundle(join(here, "..", "..", "container"), "real"), n1: makeBundle(fakeSrc("n1"), "n1"), n2: makeBundle(fakeSrc("n2"), "n2"), n3: makeBundle(fakeSrc("n3"), "n3") };
  const s = site(b), o = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn });
  await deploy(o, s, "real");
  const script = o.script().script;
  assert.equal(script, join(dir, "real", "coder-local.mjs"));
  const release = o.hold(script);
  const top = tmp("pc"), home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(home); mkdirSync(proj); writeFileSync(join(proj, "notes.txt"), "THE-FILE-TEXT-4471\n");
  const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
  const callTool = (name, args) => ({ message: { role: "assistant", content: "", tool_calls: [{ id: "c" + Math.random().toString(36).slice(2, 8), type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
  let i = 0, steps = [];
  const send = async () => steps[Math.min(i++, steps.length - 1)];
  const R = await import(pathToFileURL(script).href);
  const r = await R.makeLocalRunner({ folder: proj, send, home, login: { PATH: process.env.PATH }, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: process.platform });
  const turn = async (project) => {
    i = 0; steps = [callTool("read", { file_path: join(proj, "notes.txt") }), say("Read it.")];
    const t = await r.call("POST", "/turn", { project, messages: [], rules: { allow: [] }, text: "read notes.txt", mode: "default" });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let k = 0; k < 600 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(25); }
    assert.ok(st && st.result, "the turn ended");
    return JSON.stringify(st.events);
  };
  try {
    assert.match(await turn("local-af2a"), /THE-FILE-TEXT-4471/, "the file tool works on the downloaded version");
    for (const v of ["n1", "n2", "n3"]) await deploy(o, s, v);
    assert.ok(existsSync(join(dir, "real", "coder-tools.mjs")), "the running chat's version, its tool program included, is still there");
    assert.match(await turn("local-af2b"), /THE-FILE-TEXT-4471/, "and its file tool still works after three deploys");
  } finally { release(); }
  assert.equal(existsSync(join(dir, "real")), false, "gone once the chat's runner ended");
});

test("AF3 a version's name: never '.', '..', a hidden name or a path; the app's data folder is never touched", async () => {
  for (const bad of [".", "..", "...", ".x", "a..b", "-v1", "a/b", "a\\b", "", "v 1", "x".repeat(65), null, undefined, 7]) assert.equal(okVersion(bad), false, String(bad));
  for (const good of ["v1", "0a1b2c3d4e5f", "1.2.3-beta", "A", "x".repeat(64)]) assert.equal(okVersion(good), true, good);
  // The app's data folder, with the agent's versions in "agent" and its own files beside it.
  const data = tmp("data"), dir = join(data, "agent"), bundled = join(tmp("packed"), "coder-local.mjs"); writeFileSync(bundled, "packed");
  mkdirSync(dir);
  writeFileSync(join(data, "local-folders.json"), "{\"trusted\":[]}"); writeFileSync(join(data, "scheduled-tasks.json"), "{\"tasks\":[]}");
  mkdirSync(join(dir, ".keep-me")); writeFileSync(join(dir, ".keep-me", "f"), "x"); writeFileSync(join(dir, ".note"), "x");
  mkdirSync(join(dir, ".v9-0a1b2c3d")); // (a half-made folder of an unpack that was cut short)
  for (const name of [".", "..", "...", ".hidden"]) {
    const gz = gzipSync(Buffer.from(JSON.stringify({ version: name, files: { "coder-local.mjs": "eA==" } })));
    const s = site({ x: { gz, manifest: { version: name, file: "agent-" + name + ".json.gz", sha256: createHash("sha256").update(gz).digest("hex"), size: gz.length } } }); s.use("x");
    const r = await makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn }).check();
    assert.equal(r.updated, false, name); assert.match(r.error, /bad manifest/, name);
    assert.ok(existsSync(join(data, "local-folders.json")) && existsSync(join(data, "scheduled-tasks.json")), "the data folder is whole after '" + name + "'");
  }
  // A current.json that names "..": the packed copy runs.
  writeFileSync(join(dir, "current.json"), JSON.stringify({ version: ".." })); writeFileSync(join(data, "coder-local.mjs"), "not this");
  const o = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: async () => { throw new Error("offline"); } });
  assert.equal(o.script().from, "bundled");
  // A good update: only versions and half-made folders are ever removed, nothing else that starts with a dot.
  const b = {}; for (const v of ["v1", "v2", "v3"]) b[v] = makeBundle(fakeSrc(v), v);
  const s = site(b), o2 = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn });
  for (const v of ["v1", "v2", "v3"]) await deploy(o2, s, v);
  assert.equal(existsSync(join(dir, "v1")), false);
  assert.ok(existsSync(join(dir, ".keep-me", "f")) && existsSync(join(dir, ".note")), "other dot names are left alone");
  assert.equal(existsSync(join(dir, ".v9-0a1b2c3d")), false, "the half-made folder is cleared");
  assert.deepEqual(readdirSync(data).sort(), ["agent", "coder-local.mjs", "local-folders.json", "scheduled-tasks.json"]);
});

test("AF4 a runner whose code folder is gone is started again on the current version at its next message; an ended runner lets its version go", async () => {
  const d = tmp("desk"), home = tmp("home"), folder = join(home, "proj"), vers = tmp("vers");
  mkdirSync(folder);
  for (const v of ["v1", "v2"]) { mkdirSync(join(vers, v)); copyFileSync(join(here, "fixtures", "runner.mjs"), join(vers, v, "coder-local.mjs")); }
  let current = "v1";
  const held = [], spawned = [];
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  const { spawn } = await import("node:child_process");
  const local = makeLocal({ server: "https://gofarther.dev", script: () => join(vers, current, "coder-local.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), computer: "T",
    holdScript: (f) => { const h = { f, released: false }; held.push(h); return () => { h.released = true; }; },
    spawn: (cmd, args, o) => { spawned.push(args[0]); return spawn(cmd, args, o); },
    fetchFn: async () => new Response(JSON.stringify({ ok: true, credential: "a".repeat(32) + ".x" }), { status: 200 }) });
  folders.add(folder); folders.trust(folder);
  await local.signin({ token: "t", proof: "p" });
  try {
    await local.start({ chat: "loc-af4", folder });
    assert.equal(held.length, 1); assert.equal(held[0].f, join(vers, "v1", "coder-local.mjs")); assert.equal(held[0].released, false);
    assert.equal((await local.call({ chat: "loc-af4", method: "POST", path: "/turn", body: {} })).status, 200);
    // Its folder vanishes (something outside the app removed it) and a newer version is current.
    rmSync(join(vers, "v1"), { recursive: true }); current = "v2";
    // Looks at the turn that runs, and answers to its cards, still reach it.
    assert.equal((await local.call({ chat: "loc-af4", method: "GET", path: "/state" })).status, 200);
    // The next message: not sent into the broken runner. The page is told to start it again (as it does on "not running").
    const t = await local.call({ chat: "loc-af4", method: "POST", path: "/turn", body: {} });
    assert.equal(t.status, 404); assert.equal(t.body.notRunning, true);
    assert.equal(held[0].released, true, "the old version is let go");
    assert.deepEqual(local.running(), []);
    await local.start({ chat: "loc-af4", folder });
    assert.equal(spawned[1], join(vers, "v2", "coder-local.mjs"), "started again on the current version");
    const again = await local.call({ chat: "loc-af4", method: "POST", path: "/turn", body: {} });
    assert.equal(again.status, 200, "and the message goes through");
    // Stop lets the version go; so does a runner that ends by itself.
    assert.equal(held[1].released, false);
    local.stop({ chat: "loc-af4" });
    assert.equal(held[1].released, true);
    await local.start({ chat: "loc-af5", folder });
    const pidOf = again.body.child;
    assert.equal(held[2].released, false);
    local.stopAll();
    assert.ok(await waitFor(() => held[2].released), "released when the runner is ended");
    if (pidOf) await waitFor(() => !alive(pidOf));
  } finally { local.stopAll(); }
});

test("AF5 a scheduled run carries the mode saved with its task; one that waited on an answer is 'Needs your answer' in the History and frees the task", () => {
  const d = tmp("sch"), folder = join(d, "p"); mkdirSync(folder);
  const clock = { t: new Date(2026, 11, 4, 8, 0).getTime() }, runs = [];
  const s = makeScheduled({ dataFile: join(d, "t.json"), home: join(d, "h"), now: () => clock.t, deliver: (r) => { runs.push(r); return true; } });
  for (const mode of MODES) assert.equal(s.create({ name: "t-" + mode, prompt: "Run the tests.", folder, mode, schedule: { kind: "manual" } }).task.mode, mode);
  for (const mode of MODES) { assert.equal(s.runNow("t-" + mode.toLowerCase()).ok, true, mode); assert.equal(runs.at(-1).mode, mode, "the run is handed the task's own mode"); s.started(runs.at(-1).id, "local-" + mode.toLowerCase()); if (runs.length === 3) { for (const r of runs) s.ended("local-" + r.mode.toLowerCase()); } }
  for (const r of runs) s.ended("local-" + r.mode.toLowerCase());
  // A run that waits on a card nobody answers.
  const name = "t-acceptedits";
  const r1 = s.runNow(name); assert.equal(r1.ok, true);
  s.started(r1.id, "local-wait1");
  assert.equal(s.get(name).running, true);
  assert.match(s.runNow(name).skipped, /previous run was still in progress/, "while it runs, its next run is skipped");
  clock.t += 5 * 60000;
  assert.equal(s.needs(r1.id, "Bash command:   npm   test"), true);
  const t = s.get(name);
  assert.equal(t.running, false, "the task is free at once, not after six hours");
  const h = t.history.find((x) => x.id === r1.id);
  assert.equal(h.status, "needs"); assert.equal(h.why, "Needs your answer: Bash command: npm test"); assert.equal(h.chat, "local-wait1", "with its chat, to open and answer");
  assert.equal(s.runNow(name).ok, true, "its next run starts");
  assert.equal(s.needs("nope", "x"), false);
  // Kept on disk.
  assert.match(readFileSync(join(d, "t.json"), "utf8"), /"status": "needs"/);
  // The bridge and the main process.
  const main = readFileSync(join(here, "..", "main.js"), "utf8"), preload = readFileSync(join(here, "..", "preload.js"), "utf8");
  assert.match(main, /ipcMain\.handle\("sched:needs", allowed\(/);
  assert.match(preload, /needs: \(o\) => ipcRenderer\.invoke\("sched:needs", /);
});

function repo(dir) {
  mkdirSync(dir, { recursive: true });
  const git = (...a) => { const r = spawnSync("git", a, { cwd: dir, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }); assert.equal(r.status, 0, a.join(" ") + ": " + r.stderr); return r.stdout; };
  git("init", "-q"); writeFileSync(join(dir, "a.txt"), "a"); git("add", "."); git("commit", "-q", "-m", "one");
  return git;
}

test("AF6 a worktree's memory is its project's: the Memory page and a chat in its own worktree use one folder, the same in the app and the runner", () => {
  const d = tmp("wt"), home = join(d, "home"), shop = join(d, "shop");
  mkdirSync(home);
  const git = repo(shop);
  const wt = join(shop, ".coder", "worktrees", "local-chat1");
  git("worktree", "add", "-q", "-b", "worktree-local-chat1", wt);
  const away = join(d, "elsewhere", "wt2"); mkdirSync(dirname(away));
  git("worktree", "add", "-q", "-b", "w2", away);
  for (const w of [wt, away]) {
    assert.equal(mainCheckout(w), shop, "the app: " + w);
    assert.equal(RUNNER.mainCheckout(w), shop, "the runner: " + w);
    assert.equal(memoryDir(home, w), memoryDir(home, shop));
  }
  // A plain folder, a repository's own checkout, a folder inside one, and a broken .git file are themselves.
  const plain = join(d, "plain"); mkdirSync(plain);
  const odd = join(d, "odd"); mkdirSync(odd); writeFileSync(join(odd, ".git"), "gitdir: /nowhere/at/all\n");
  for (const f of [plain, shop, odd]) { assert.equal(mainCheckout(f), f); assert.equal(RUNNER.mainCheckout(f), f); }
  // The runner's lasting folder for a worktree chat is the project's, and what the worktree's own old folder held comes along.
  const old = join(home, ".coder", "projects", projectKey(wt), "memory");
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, "MEMORY.md"), "- [Deploy](deploy.md)\n"); writeFileSync(join(old, "deploy.md"), "Deploy with make ship.\n");
  const m = makeMemory({ home, isTrusted: (f) => f === shop });
  assert.deepEqual(m.save(shop, "MEMORY.md", "- [Tests](tests.md)\n"), { ok: true });
  assert.deepEqual(m.save(shop, "tests.md", "Use npm test.\n"), { ok: true });
  const roots = RUNNER.localDataRoots(home, wt);
  assert.equal(roots.memRoot, join(home, ".coder", "projects", projectKey(shop)), "keyed to the main checkout, not the worktree");
  assert.equal(join(roots.memRoot, "memory"), memoryDir(home, shop), "the folder the Memory page reads");
  assert.equal(RUNNER.localDataRoots(home, shop).memRoot, roots.memRoot, "a chat in the project itself: the same");
  const got = m.list(shop).files;
  assert.equal(got["tests.md"], "Use npm test.\n");
  assert.equal(got["deploy.md"], "Deploy with make ship.\n", "the worktree chat's old memory shows on the Memory page");
  assert.equal(got["MEMORY.md"], "- [Tests](tests.md)\n- [Deploy](deploy.md)\n", "its index lines are added to the project's");
  assert.ok(existsSync(join(old, "deploy.md")), "the old files stay where they were");
  RUNNER.localDataRoots(home, wt);
  assert.equal(m.list(shop).files["MEMORY.md"], "- [Tests](tests.md)\n- [Deploy](deploy.md)\n", "brought over once, not again");
});

test("AF6b a folder has a repository's memory only when that repository has it as a worktree of its own; one moved by hand still has it", () => {
  const d = tmp("wt-own"), home = join(d, "home"), shop = join(d, "shop"), wt = join(d, "wt"), other = join(d, "other"), third = join(d, "third"); mkdirSync(home);
  const git = repo(shop); git("worktree", "add", "-q", "-b", "w", wt);
  mkdirSync(join(other, "g"), { recursive: true }); writeFileSync(join(other, ".git"), "gitdir: ./g\n"); writeFileSync(join(other, "g", "commondir"), "../../shop/.git\n"); writeFileSync(join(other, "g", "gitdir"), join(other, ".git") + "\n");
  mkdirSync(third); writeFileSync(join(third, ".git"), "gitdir: ../shop/.git/worktrees/wt\n");
  for (const f of [other, third]) { assert.equal(mainCheckout(f), f); assert.equal(RUNNER.mainCheckout(f), f); assert.notEqual(memoryDir(home, f), memoryDir(home, shop)); assert.notEqual(RUNNER.localDataRoots(home, f).memDir, RUNNER.localDataRoots(home, shop).memDir); }
  assert.equal(mainCheckout(wt), shop); const moved = join(d, "moved"); renameSync(wt, moved);
  for (const m of [mainCheckout, RUNNER.mainCheckout]) assert.equal(m(moved), shop);
});

test("AF7 two folders whose names differ only by punctuation each have their own memory; what they shared before is kept by both", () => {
  const d = tmp("pn"), home = join(d, "home"), a = join(d, "my-app"), b = join(d, "my", "app");
  for (const x of [home, a, b]) mkdirSync(x, { recursive: true });
  assert.equal(projectKey(a), projectKey(b), "the same plain name");
  const m = makeMemory({ home, isTrusted: () => true });
  // From before folders were told apart: one shared memory folder.
  const shared = join(home, ".coder", "projects", projectKey(a), "memory");
  mkdirSync(shared, { recursive: true }); writeFileSync(join(shared, "old.md"), "From before.\n");
  assert.deepEqual(Object.keys(m.list(a).files), ["old.md"]);
  assert.deepEqual(Object.keys(m.list(b).files), ["old.md"], "read from the old place until it has its own");
  assert.deepEqual(m.save(a, "a.md", "A's.\n"), { ok: true });
  assert.deepEqual(m.save(b, "b.md", "B's.\n"), { ok: true });
  assert.deepEqual(Object.keys(m.list(a).files).sort(), ["a.md", "old.md"]);
  assert.deepEqual(Object.keys(m.list(b).files).sort(), ["b.md", "old.md"], "its own folder, started from what was shared; never the other's new memory");
  assert.notEqual(memoryDir(home, a), memoryDir(home, b));
  // The runner agrees with the app, for both.
  for (const f of [a, b]) {
    assert.deepEqual(RUNNER.projectBase(home, f), projectBase(home, f), f);
    assert.equal(join(RUNNER.localDataRoots(home, f).memRoot, "memory"), memoryDir(home, f), f);
  }
  // Two fresh folders with one name, the runner first this time: the second starts empty (nothing was shared).
  const c = join(d, "x.y"), e = join(d, "x", "y");
  for (const x of [c, e]) mkdirSync(x, { recursive: true });
  const rc = RUNNER.localDataRoots(home, c);
  mkdirSync(join(rc.memRoot, "memory"), { recursive: true }); writeFileSync(join(rc.memRoot, "memory", "c.md"), "C's.\n");
  const re = RUNNER.localDataRoots(home, e);
  assert.notEqual(re.memRoot, rc.memRoot);
  assert.deepEqual(m.list(e).files, {}, "another folder's memory is not shown");
  assert.deepEqual(Object.keys(m.list(c).files), ["c.md"]);
  assert.equal(RUNNER.localDataRoots(home, c).memRoot, rc.memRoot, "the same folder every time");
});
