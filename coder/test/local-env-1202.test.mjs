// SAVED LOCAL ENVIRONMENTS (2026-12-02; the desktop docs' "Environment configuration", "Create a saved environment",
// "Environments that Desktop creates for you", "Use, edit, or remove a saved environment", "Set environment variables for
// local sessions", "Run a session in its own worktree", and the Cmd+Option+1–9 / 0 shortcuts):
// E1 the desktop app's store (on this computer): create, edit, delete; trusted folders only; KEY=value lines
// E2 up to eight made for you from the folders used most in the last month, once
// E3 a chat started from an environment: its first folder, the others as extra folders, its variables, its Worktree default,
//    remembered for the chat's later starts
// E4 the runner: the variables over the person's own (never PATH or Coder's own), the extra folders, the session's own git
//    worktree in <project>/.coder/worktrees/<chat> on branch worktree-<chat>, .worktreeinclude, not a repository = the folder
// E5–E8 the page in Chromium: the selector, the dialog, the folder control hidden, the shortcuts, sending from one
//
//   ENV_SHOTS=<folder> node --test test/local-env-1202.test.mjs   saves the 2x screenshots
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const { makeEnvs, parseVars, MONTH_MS, AUTO_MAX, KEEP_MS } = require("../desktop/envs.js");
const { makeFolders } = require("../desktop/folders.js");
const { makeLocal } = require("../desktop/local.js");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");

const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "env1202-" + n + "-")));
function box(n = 3) {
  const d = tmp("d"), home = tmp("home");
  const dirs = Array.from({ length: n }, (_, i) => { const p = join(home, "p" + i); mkdirSync(p); return p; });
  const folders = makeFolders({ file: join(d, "local-folders.json"), home });
  for (const p of dirs) { folders.add(p); folders.trust(p); }
  return { d, home, dirs, folders };
}

test("E1 saved environments: create, edit, delete; a name and a trusted folder needed; kept on this computer only", () => {
  const { d, home, dirs, folders } = box(2);
  const envs = makeEnvs({ file: join(d, "local-envs.json"), folders });
  const untrusted = join(home, "nope"); mkdirSync(untrusted); folders.add(untrusted);
  assert.throws(() => envs.save({ name: "", folders: [dirs[0]] }), /name/);
  assert.throws(() => envs.save({ name: "x", folders: [] }), /folder/);
  assert.throws(() => envs.save({ name: "x", folders: [untrusted] }), /trusted/);
  assert.throws(() => envs.save({ name: "x", folders: ["/etc"] }), /trusted/);
  const e = envs.save({ name: "Shop", folders: [dirs[0], dirs[1]], vars: "API_URL=http://localhost:3000\nDEBUG=1", worktree: true });
  assert.match(e.id, /^env-[a-f0-9]{12}$/);
  assert.deepEqual(e.folders.map((f) => f.path), [dirs[0], dirs[1]]);
  assert.equal(e.folders[0].label, "~/p0");
  assert.equal(e.worktree, true);
  const e2 = envs.save({ id: e.id, name: "Shop 2", folders: [dirs[1]], vars: "", worktree: false });
  assert.equal(e2.id, e.id); assert.equal(e2.name, "Shop 2"); assert.equal(e2.worktree, false);
  assert.equal(envs.list().filter((x) => x.id === e.id).length, 1);
  assert.equal(envs.remove(e.id), true);
  assert.equal(envs.list().some((x) => x.id === e.id), false);
  assert.equal(existsSync(join(d, "local-envs.json")), true, "in the app's own data folder");
  // One KEY=value per line; blanks and # skipped; PATH and the app's own names never taken.
  const v = parseVars("A=1\n\n# note\nB = two=2\nPATH=/x\nCODER_LOCAL=0\nbad line\n1X=3\nEMPTY=");
  assert.deepEqual(v.vars, { A: "1", B: " two=2", EMPTY: "" });
  assert.deepEqual(v.skipped, ["PATH", "CODER_LOCAL", "bad line", "1X=3"]);
});

test("E2 up to eight environments made for you from the folders used most in the last month, only the first time", () => {
  const { d, home, folders } = box(0);
  assert.equal(AUTO_MAX, 8);
  const now = 10 * MONTH_MS;
  // (f7 was last used two months ago.)
  const dirs = Array.from({ length: 8 }, (_, i) => { const p = join(home, "f" + i); mkdirSync(p); folders.add(p); folders.trust(p); return p; });
  writeFileSync(join(d, "local-folders.json"), JSON.stringify(JSON.parse(readFileSync(join(d, "local-folders.json"), "utf8")).map((x) => ({ ...x, at: 0 }))));
  const uses = [];
  for (let i = 0; i < 7; i++) for (let k = 0; k < 7 - i; k++) uses.push({ path: dirs[i], at: now - 1000 });
  uses.push({ path: dirs[7], at: now - 2 * MONTH_MS });
  const file = join(d, "local-envs.json");
  writeFileSync(file, JSON.stringify({ seeded: false, envs: [], uses, chats: {} }));
  const envs = makeEnvs({ file, folders, now: () => now });
  const list = envs.list();
  assert.deepEqual(list.map((x) => x.name), ["f0", "f1", "f2", "f3", "f4", "f5", "f6"], "most used first; not one older than a month");
  assert.ok(list.every((x) => x.auto && x.folders.length === 1 && !x.worktree && !("vars" in x) && x.varNames.length === 0));
  // Made once: a deleted one does not come back.
  envs.remove(list[0].id);
  assert.equal(envs.list().length, 6);
  // A folder chosen this month counts too, with no chats yet.
  const d2 = box(0), g = join(d2.home, "g"); mkdirSync(g); d2.folders.add(g); d2.folders.trust(g);
  assert.deepEqual(makeEnvs({ file: join(d2.d, "local-envs.json"), folders: d2.folders }).list().map((x) => x.name), ["g"]);
});

function fakeSpawn(seen) {
  return (exe, args, opts) => {
    const c = new EventEmitter();
    c.pid = 0; c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
    c.send = (m) => { seen.push({ m, cwd: opts.cwd }); if (m.type === "init") setImmediate(() => c.emit("message", { type: "ready", folder: m.folder, shell: "bash", worktree: m.worktree ? { path: m.folder + "/.coder/worktrees/x", branch: "worktree-x" } : null })); };
    c.kill = () => {};
    return c;
  };
}

test("E3 a chat from a saved environment: its folders, variables and Worktree go to the runner, and are remembered for the chat", async () => {
  const { d, dirs, folders } = box(2);
  const envs = makeEnvs({ file: join(d, "local-envs.json"), folders });
  const e = envs.save({ name: "Shop", folders: [dirs[0], dirs[1]], vars: "API_URL=http://localhost:3000\nPATH=/evil", worktree: true });
  const seen = [];
  const local = makeLocal({ server: "https://gofarther.dev", script: "/x.mjs", folders, envs, installFile: join(d, "i.json"), spawn: fakeSpawn(seen), platform: "linux", fetchFn: async () => new Response(JSON.stringify({ credential: "c".repeat(40) }), { status: 200 }) });
  await local.signin({ token: "t" });
  const r = await local.start({ chat: "loc-env1", folder: "/made/up", env: e.id });
  assert.equal(r.ok, true);
  const init = seen.find((x) => x.m.type === "init");
  assert.equal(init.m.folder, dirs[0], "the environment's first folder, not the one the page said");
  assert.equal(init.cwd, dirs[0]);
  assert.deepEqual(init.m.extra, [dirs[1]]);
  assert.deepEqual(init.m.vars, { API_URL: "http://localhost:3000" });
  assert.equal(init.m.worktree, true, "the environment's Worktree default");
  assert.deepEqual(envs.chat("loc-env1"), { env: e.id, worktree: true });
  // The row's own Worktree choice wins over the default.
  await local.start({ chat: "loc-env2", folder: "", env: e.id, worktree: false });
  assert.equal(seen.filter((x) => x.m.type === "init").pop().m.worktree, false);
  // After the app restarts, a start with only the chat's folder starts it the same way.
  local.stop({ chat: "loc-env1" });
  await local.start({ chat: "loc-env1", folder: dirs[0] });
  const again = seen.filter((x) => x.m.type === "init").pop().m;
  assert.deepEqual([again.folder, again.extra, again.vars, again.worktree], [dirs[0], [dirs[1]], { API_URL: "http://localhost:3000" }, true]);
  // "This computer": no variables, no extra folders, Worktree as chosen.
  await local.start({ chat: "loc-env3", folder: dirs[1], worktree: true });
  const plain = seen.filter((x) => x.m.type === "init").pop().m;
  assert.deepEqual([plain.folder, plain.extra, plain.vars, plain.worktree], [dirs[1], [], {}, true]);
  // A deleted environment's new chat is refused; an untrusted folder in one too.
  envs.remove(e.id);
  assert.throws(() => local.start({ chat: "loc-env4", folder: "", env: e.id }), /gone/);
  // Counted for the environments made for you.
  assert.ok(JSON.parse(readFileSync(join(d, "local-envs.json"), "utf8")).uses.some((u) => u.path === dirs[1]));
});

test("E4 the runner: variables over the person's own, extra folders, and the session's own worktree", async () => {
  // Variables: theirs over the person's, never PATH, HOME or Coder's own.
  const out = RUN.withEnvVars({ PATH: "/usr/bin", HOME: "/h", API_URL: "old", CODER_LOCAL: "1" }, { API_URL: "new", PATH: "/evil", HOME: "/x", CODER_LOCAL: "0", XAI_API_KEY: "k", NEW: "1" });
  assert.deepEqual(out, { PATH: "/usr/bin", HOME: "/h", API_URL: "new", CODER_LOCAL: "1", NEW: "1" });
  assert.deepEqual(RUN.withExtraDirs({ allow: [], dirs: ["/a"] }, ["/a", "/b"]).dirs, ["/a", "/b"]);
  // The worktree, in a real repository.
  const top = tmp("wt"), proj = join(top, "proj"), other = join(top, "plain");
  mkdirSync(proj); mkdirSync(other);
  const g = (...a) => spawnSync("git", a, { cwd: proj, encoding: "utf8" });
  g("init", "-q"); g("config", "user.email", "a@b.c"); g("config", "user.name", "A");
  writeFileSync(join(proj, "a.txt"), "hi\n"); writeFileSync(join(proj, ".gitignore"), ".env\nbuild/\n"); writeFileSync(join(proj, ".env"), "SECRET_NAME=x\n");
  mkdirSync(join(proj, "build")); writeFileSync(join(proj, "build", "out.js"), "1");
  writeFileSync(join(proj, ".worktreeinclude"), ".env\n");
  g("add", "a.txt", ".gitignore", ".worktreeinclude"); g("commit", "-qm", "first");
  const wt = RUN.localWorktree(proj, "loc-wt1");
  assert.equal(wt.path, join(proj, ".coder", "worktrees", "loc-wt1"));
  assert.equal(wt.branch, "worktree-loc-wt1");
  assert.equal(wt.made, true);
  assert.equal(readFileSync(join(wt.path, "a.txt"), "utf8"), "hi\n");
  assert.equal(existsSync(join(wt.path, ".env")), true, ".worktreeinclude copies .env");
  assert.equal(existsSync(join(wt.path, "build", "out.js")), false, "only what .worktreeinclude names");
  assert.equal(spawnSync("git", ["branch", "--show-current"], { cwd: wt.path, encoding: "utf8" }).stdout.trim(), "worktree-loc-wt1");
  // Used again when the runner restarts.
  assert.equal(RUN.localWorktree(proj, "loc-wt1").made, false);
  // Not a repository: the folder itself.
  assert.equal(RUN.localWorktree(other, "loc-wt2"), null);
  assert.equal(RUN.localWorktree(proj, "../bad"), null);
  // The whole runner: works in the worktree, with the variables and the extra folder.
  const home = join(top, "home"); mkdirSync(home);
  const r = await RUN.makeLocalRunner({ folder: proj, extra: [other], vars: { API_URL: "http://localhost:3000", PATH: "/evil" }, worktree: true, chat: "loc-wt3", send: async () => ({ message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }), home, login: {}, env: { PATH: "/usr/bin:/bin", SHELL: "/bin/bash" }, platform: "linux" });
  try {
    assert.equal(r.folder, join(proj, ".coder", "worktrees", "loc-wt3"));
    assert.equal(r.main, proj);
    assert.equal(r.env.API_URL, "http://localhost:3000");
    assert.notEqual(r.env.PATH, "/evil");
    assert.deepEqual(r.extra, [other]);
  } finally { r.close(); }
  const r2 = await RUN.makeLocalRunner({ folder: proj, send: async () => ({}), home, login: {}, env: { PATH: "/usr/bin:/bin" }, platform: "linux" });
  try { assert.equal(r2.folder, proj, "Worktree off: the folder itself"); assert.equal(r2.env.API_URL, undefined, "only chats from the environment get its variables"); } finally { r2.close(); }
  rmSync(top, { recursive: true, force: true });
});

test("E4b the bridge and the app: the environment calls are only for the app's own page; nothing on Coder's server", () => {
  for (const ch of ["local:envs", "local:envSave", "local:envDelete"]) assert.match(MAIN, new RegExp('ipcMain\\.handle\\("' + ch + '", allowed\\('));
  assert.match(MAIN, /"local-envs\.json"/);
  assert.match(PRELOAD, /envs: \(\) => ipcRenderer\.invoke\("local:envs"\)/);
  assert.equal(/\/envs|environments/.test(PAGE.match(/function envSave[\s\S]*?\n  \}/)[0].replace(/DESKTOP_LOCAL\.envSave/g, "")), false, "saved by the desktop app, not sent to the server");
  // No "Claude" or "Anthropic" in what the person sees.
  const ui = PAGE.match(/function envDialogHTML[\s\S]*?\n  \}/)[0];
  assert.equal(/Claude|Anthropic/.test(ui), false);
});


test("E9 the folder list keeps a month of folders, so the environments made for you are the eight most used of many", () => {
  const { MAX } = require("../desktop/folders.js");
  assert.ok(MAX >= 50, "50 folders kept");
  const { d, home, folders } = box(0);
  const now = 10 * MONTH_MS;
  const dirs = Array.from({ length: 12 }, (_, i) => { const p = join(home, "m" + i); mkdirSync(p); folders.add(p); folders.trust(p); return p; });
  assert.equal(folders.recent().length, 12);
  const uses = [];
  dirs.forEach((p, i) => { for (let k = 0; k <= i; k++) uses.push({ path: p, at: now - 1000 }); });
  writeFileSync(join(d, "local-envs.json"), JSON.stringify({ seeded: false, envs: [], uses, chats: {} }));
  assert.deepEqual(makeEnvs({ file: join(d, "local-envs.json"), folders, now: () => now }).list().map((x) => x.name), ["m11", "m10", "m9", "m8", "m7", "m6", "m5", "m4"]);
});

function repo(top, name = "proj") {
  const proj = join(top, name); mkdirSync(proj);
  const g = (...a) => spawnSync("git", a, { cwd: proj, encoding: "utf8" });
  g("init", "-q"); g("config", "user.email", "a@b.c"); g("config", "user.name", "A");
  writeFileSync(join(proj, "a.txt"), "hi\n"); g("add", "a.txt"); g("commit", "-qm", "first");
  return proj;
}

test("E10 Settings' Worktree location and Branch prefix: new worktrees go there, on a prefixed branch; a location inside the project is ignored", () => {
  const top = tmp("wtset"), proj = repo(top), where = join(top, "elsewhere");
  const wt = RUN.localWorktree(proj, "loc-ws1", { location: where, prefix: "ana/" });
  assert.match(wt.path, new RegExp("^" + where.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/proj-[a-f0-9]{8}/loc-ws1$"));
  assert.equal(wt.branch, "ana/worktree-loc-ws1");
  assert.equal(spawnSync("git", ["branch", "--show-current"], { cwd: wt.path, encoding: "utf8" }).stdout.trim(), "ana/worktree-loc-ws1");
  assert.equal(RUN.localWorktree(proj, "loc-ws2", { location: join(proj, "inside") }).path, join(proj, ".coder", "worktrees", "loc-ws2"));
  assert.equal(RUN.localWorktree(proj, "loc-ws3", { prefix: "../bad" }).branch, "worktree-loc-ws3");
  // Kept by the desktop app; checked there too.
  const { d, folders } = box(0);
  const envs = makeEnvs({ file: join(d, "local-envs.json"), folders });
  assert.deepEqual(envs.settings(), { worktreeLocation: "", branchPrefix: "" });
  assert.deepEqual(envs.setSettings({ worktreeLocation: where, branchPrefix: "ana/" }), { worktreeLocation: where, branchPrefix: "ana/" });
  assert.throws(() => envs.setSettings({ worktreeLocation: "relative/path" }), /full folder path/);
  assert.throws(() => envs.setSettings({ branchPrefix: "a..b" }), /branch prefix/);
  rmSync(top, { recursive: true, force: true });
});

test("E11 an archived chat's worktree: removed at once with no changes; with changes kept, then removed 30 days after the archive or last open", async () => {
  const top = tmp("arch"), proj = repo(top);
  const { d, folders } = box(0);
  let now = 1000;
  const envs = makeEnvs({ file: join(d, "local-envs.json"), folders, now: () => now });
  const clean = RUN.localWorktree(proj, "loc-ar1"), dirty = RUN.localWorktree(proj, "loc-ar2");
  writeFileSync(join(dirty.path, "a.txt"), "changed\n");
  for (const [c, w] of [["loc-ar1", clean], ["loc-ar2", dirty]]) { envs.remember(c, { worktree: true }); envs.noteWorktree(c, w); }
  assert.deepEqual(envs.archived("loc-ar1", true), { kept: false, removed: true });
  assert.equal(existsSync(clean.path), false);
  assert.equal(spawnSync("git", ["rev-parse", "--verify", "worktree-loc-ar1"], { cwd: proj }).status, 0, "its branch stays");
  assert.deepEqual(envs.archived("loc-ar2", true), { kept: true, removed: false });
  now += KEEP_MS - 10; assert.equal(envs.sweep(), 0);
  envs.opened("loc-ar2"); // (opened again: the 30 days count from then)
  now += 20; assert.equal(envs.sweep(), 0); assert.ok(existsSync(dirty.path));
  // Unarchived: kept.
  envs.archived("loc-ar2", false); now += 2 * KEEP_MS; assert.equal(envs.sweep(), 0);
  envs.archived("loc-ar2", true); now += KEEP_MS + 1;
  assert.equal(envs.sweep(), 1);
  assert.equal(existsSync(dirty.path), false);
  rmSync(top, { recursive: true, force: true });
});

// ── IN CHROMIUM, the desktop bridge stubbed ──────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.ENV_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/projects/shop", API = "/Users/ana/projects/api", NEW = "/Users/ana/projects/web";
const BRIDGE = `(() => { const F = [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }, { path: '${API}', label: '~/projects/api', name: 'api', trusted: true }];
  let E = [{ id: 'env-aaaaaaaaaaaa', name: 'shop', folders: [{ path: '${SHOP}', label: '~/projects/shop', trusted: true }], vars: '', worktree: false, auto: true },
    { id: 'env-bbbbbbbbbbbb', name: 'Shop + API', folders: [{ path: '${SHOP}', label: '~/projects/shop', trusted: true }, { path: '${API}', label: '~/projects/api', trusted: true }], vars: 'API_URL=http://localhost:3000', worktree: true, auto: false }];
  window.__calls = []; let ev = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', home: '/Users/ana' }), recent: async () => F.map((x) => ({ ...x })),
    envs: async () => JSON.parse(JSON.stringify(E)),
    envSave: async (o) => { window.__calls.push(['envSave', JSON.stringify(o)]); const view = { id: o.id || 'env-cccccccccccc', name: o.name, folders: o.folders.map((p) => ({ path: p, label: p.replace('/Users/ana', '~'), trusted: true })), vars: o.vars, worktree: o.worktree, auto: false }; E = o.id ? E.map((x) => (x.id === o.id ? view : x)) : [...E, view]; return view; },
    settings: async () => ({ worktreeLocation: '', branchPrefix: '' }), setSettings: async (o) => { window.__calls.push(['setSettings', JSON.stringify(o)]); return o; }, archived: async (o) => { window.__calls.push(['archived', o.chat, String(o.archived)]); return { kept: false, removed: true }; },
    envDelete: async (id) => { window.__calls.push(['envDelete', id]); E = E.filter((x) => x.id !== id); return true; },
    choose: async () => { window.__calls.push(['choose']); if (!window.__choose) return null; let f = F.find((x) => x.path === window.__choose); if (!f) { f = { path: window.__choose, label: window.__choose.replace('/Users/ana', '~'), name: 'x', trusted: false }; F.unshift(f); } return { ...f }; },
    trust: async (p) => { window.__calls.push(['trust', p]); const f = F.find((x) => x.path === p); if (f) f.trusted = true; return true; }, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder, o.env || '', String(o.worktree)]); return { ok: true, ...(o.worktree ? { worktree: { path: o.folder + '/.coder/worktrees/' + o.chat, branch: 'ana/worktree-' + o.chat } } : {}) }; },
    stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0]]);
      if (o.path === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { ev.push({ type: 'done', text: 'Done here.' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") return j({ ok: true, project: LOCAL });
      if (m === "POST" && u.pathname.endsWith("/local-save")) return j({ ok: true, project: { ...LOCAL, turn: 1 } });
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      const A = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/projects": { projects: [] },
        "GET /api/coder/projects/local-shop1": { project: LOCAL, events: [], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(A[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click("#cdSideNew");
  await p.waitForSelector("#cdNlForm");
  await p.waitForSelector(".cd-local-conn:has-text('Connected')");
  return { ctx, p, errors, api };
}
const calls = (p) => p.evaluate(() => window.__calls);

test("E5 the selector: This computer, the saved environments with their gear, and New environment; choosing one hides the folder control", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdNlEnv");
    await p.waitForSelector("#cdNlEnvMenu");
    assert.deepEqual(await p.$$eval("#cdNlEnvMenu .cd-nl-item span", (l) => l.map((x) => x.textContent)), ["This computer", "shop", "Shop + API", "New environment"], "no cloud environment (Default) in the list: cloud parts deleted, 2026-12-03");
    assert.equal(await p.$eval("#cdNlNewEnv", (b) => b.disabled), false);
    await p.hover("[data-nl-env='env-bbbbbbbbbbbb']");
    await shot(p, "01-selector-saved-environments");
    await p.click("[data-nl-env='env-bbbbbbbbbbbb']");
    await p.waitForSelector("#cdNlEnvMenu", { state: "detached" });
    assert.equal(await p.textContent("#cdNlEnv span"), "Shop + API");
    assert.equal(await p.$("#cdNlFolder"), null, "a saved environment holds its folders: no folder control");
    assert.equal(await p.$("#cdNlCard"), null);
    assert.equal(await p.getAttribute("#cdNlWt", "aria-checked"), "true", "its Worktree default");
    await shot(p, "02-environment-chosen");
    // Back to This computer: the folder control returns.
    await p.click("#cdNlEnv"); await p.click("#cdNlLocal");
    assert.ok(await p.$("#cdNlFolder"));
    assert.equal(await p.getAttribute("#cdNlWt", "aria-checked"), "false");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("E6 New environment: name, folders (a new one asks to trust it), variables one KEY=value per line, Worktree, Create environment", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdNlEnv"); await p.click("#cdNlNewEnv");
    await p.waitForSelector("#cdEnvDlg");
    assert.equal(await p.textContent("#cdEnvT"), "New environment");
    await p.click("#cdEnvSave");
    assert.match(await p.textContent("#cdEnvErr"), /name/);
    await p.fill("#cdEnvName", "Web app");
    await p.evaluate((d) => { window.__choose = d; }, NEW);
    await p.click("#cdEnvAddFolder");
    await p.waitForSelector("#cdTrustWrap");
    await p.click("#cdTrustYes");
    await p.waitForSelector(".cd-envdlg-folder");
    await p.evaluate((d) => { window.__choose = d; }, API);
    await p.click("#cdEnvAddFolder");
    await p.waitForFunction(() => document.querySelectorAll(".cd-envdlg-folder").length === 2);
    assert.deepEqual(await p.$$eval(".cd-envdlg-folder span", (l) => l.map((x) => x.textContent)), ["~/projects/web", "~/projects/api"]);
    await p.click("#cdEnvVarsOpen");
    await p.waitForSelector("#cdEnvVars");
    await p.fill("#cdEnvVars", "API_URL=http://localhost:3000\nDEBUG=1");
    await shot(p, "04-environment-variables");
    await p.click("#cdEnvVarsDone");
    assert.equal(await p.textContent("#cdEnvVarsOpen small"), "2 variables");
    await p.check("#cdEnvWt");
    await shot(p, "03-new-environment");
    await p.click("#cdEnvSave");
    await p.waitForSelector("#cdEnvDlg", { state: "detached" });
    const saved = JSON.parse((await calls(p)).find((c) => c[0] === "envSave")[1]);
    assert.deepEqual(saved, { id: "", name: "Web app", folders: [NEW, API], vars: "API_URL=http://localhost:3000\nDEBUG=1", worktree: true });
    assert.equal(await p.textContent("#cdNlEnv span"), "Web app", "the new one is chosen");
    assert.equal(await p.$("#cdNlFolder"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("E7 the gear opens Edit environment: Save, and Delete environment", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdNlEnv");
    await p.hover("[data-nl-env='env-aaaaaaaaaaaa']");
    await p.click("[data-nl-envgear='env-aaaaaaaaaaaa']");
    await p.waitForSelector("#cdEnvDlg");
    assert.equal(await p.textContent("#cdEnvT"), "Edit environment");
    assert.equal(await p.inputValue("#cdEnvName"), "shop");
    assert.equal(await p.textContent("#cdEnvSave"), "Save");
    await shot(p, "05-edit-environment");
    await p.fill("#cdEnvName", "Shop (main)");
    await p.click("#cdEnvSave");
    await p.waitForSelector("#cdEnvDlg", { state: "detached" });
    assert.equal(JSON.parse((await calls(p)).find((c) => c[0] === "envSave")[1]).id, "env-aaaaaaaaaaaa");
    await p.click("#cdNlEnv");
    await p.hover("[data-nl-env='env-aaaaaaaaaaaa']");
    await p.click("[data-nl-envgear='env-aaaaaaaaaaaa']");
    await p.click("#cdEnvDel");
    await p.click("#cdEnvDelYes");
    await p.waitForSelector("#cdEnvDlg", { state: "detached" });
    assert.ok((await calls(p)).some((c) => c[0] === "envDelete" && c[1] === "env-aaaaaaaaaaaa"));
    assert.equal(await p.textContent("#cdNlEnv span"), "This computer");
    await p.click("#cdNlEnv");
    assert.equal(await p.$("[data-nl-env='env-aaaaaaaaaaaa']"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("E8 Cmd+Option+1–9 select an environment, Cmd+Option+0 opens New environment; sending starts the chat in it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdNlIn");
    await p.keyboard.press("Meta+Alt+Digit3");
    assert.equal(await p.textContent("#cdNlEnv span"), "Shop + API");
    await p.keyboard.press("Meta+Alt+Digit1");
    assert.equal(await p.textContent("#cdNlEnv span"), "This computer");
    await p.keyboard.press("Meta+Alt+Digit0");
    await p.waitForSelector("#cdEnvDlg");
    await p.click("#cdEnvCancel");
    await p.keyboard.press("Meta+Alt+Digit3");
    // Worktree off for this chat only, then send.
    await p.click("#cdNlWt");
    assert.equal(await p.getAttribute("#cdNlWt", "aria-checked"), "false");
    await p.fill("#cdNlIn", "say hi");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => (window.__calls || []).some((c) => c[0] === "start"));
    const st = (await calls(p)).find((c) => c[0] === "start");
    assert.deepEqual(st, ["start", "local-shop1", SHOP, "env-bbbbbbbbbbbb", "false"]);
    await p.waitForSelector("text=Done here.");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("E12 the chat shows its worktree's branch and folder; Settings has Worktree location and Branch prefix; archiving tells the desktop app", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdNlIn");
    await p.keyboard.press("Meta+Alt+Digit2");
    await p.click("#cdNlWt");
    assert.equal(await p.getAttribute("#cdNlWt", "aria-checked"), "true");
    await p.fill("#cdNlIn", "say hi");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => (window.__calls || []).some((c) => c[0] === "start"));
    await p.waitForSelector(".cd-branch-wt");
    assert.match(await p.textContent(".cd-branch-wt"), /ana\/worktree-local-shop1worktree/);
    assert.match(await p.getAttribute(".cd-branch-wt", "title"), /\/Users\/ana\/projects\/shop\/\.coder\/worktrees\/local-shop1, on branch ana\/worktree-local-shop1/);
    await p.waitForSelector("text=Done here.");
    await shot(p, "06-chat-worktree-branch");
    await p.evaluate(() => window.dispatchEvent(new Event("gf:settings")));
    await p.waitForSelector("#cdSetWtLoc");
    await p.fill("#cdSetWtLoc", "~/worktrees"); await p.press("#cdSetWtLoc", "Tab");
    await p.fill("#cdSetWtPre", "ana/"); await p.press("#cdSetWtPre", "Tab");
    await p.waitForFunction(() => window.__calls.filter((c) => c[0] === "setSettings").length >= 2);
    const last = JSON.parse((await calls(p)).filter((c) => c[0] === "setSettings").pop()[1]);
    assert.deepEqual(last, { worktreeLocation: "/Users/ana/worktrees", branchPrefix: "ana/" });
    await p.$eval("#cdSetWtLoc", (x) => x.scrollIntoView());
    await shot(p, "07-settings-worktrees");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
