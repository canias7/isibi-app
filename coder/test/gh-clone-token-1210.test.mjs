// CLONING FOR A LOCAL GITHUB CHAT WITH THE GITHUB CONNECTION MADE IN THE APP (owner, 2026-12-10): private repositories clone
// with no git sign-in on the computer.
//   GC1  The Worker's POST /api/coder/desktop/git-token: the desktop app's main process only (sign-in, CODER_USERS, the app's
//        credential, no Origin), no chat needed; a READ token for the one repository (even when write is asked); refusals.
//   GC2  folders.js clone uses the token through git's environment only (clone, the mirror's fetch; never a pull):
//        real git, nothing in .git/config or the remote; each pick its own worktree, from the branch picked.
//   GC3  No GitHub connection: the computer's own git (no token env), and a failed clone says "Connect GitHub in Repositories
//        to open private repositories."; a refusal's reason is said.
//   GC4  local.js gitToken: signs in first when needed, sends the credential, gives back only the token; wiring in main,
//        preload and the page (the page passes its sign-in, never a GitHub token).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import * as R from "../src/coder-routes.mjs";
import * as L from "../src/coder-local.mjs";
import * as EA from "../src/coder-envapi.mjs";
import { saveConnection } from "../src/coder-github.mjs";

const require = createRequire(import.meta.url);
const { makeFolders, githubAuthEnv, CONNECT_GITHUB } = require("../desktop/folders.js");
const { makeLocal } = require("../desktop/local.js");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const made = [];
const tmp = (n) => { const d = realpathSync(mkdtempSync(path.join(tmpdir(), "ghc-" + n + "-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const GENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const TOKEN = "ghs_FAKE_clone_token_456";

// ── GC1 the Worker ──
const uid = "user-1234567890abcdef", me = { id: uid, email: "me@x.y" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
async function workerSetup({ visible = true, installed = true, connected = true, user = me } = {}) {
  const bucket = mkBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev" };
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url), m = init.method || "GET";
    calls.push({ m, u, body: init.body ? JSON.parse(init.body) : null });
    if (m === "GET" && /\/repos\/ana\/secret$/.test(u)) return visible ? Response.json({ full_name: "ana/secret", private: true, permissions: { push: false } }) : Response.json({ message: "Not Found" }, { status: 404 });
    if (m === "GET" && /\/repos\/ana\/secret\/installation$/.test(u)) return installed ? Response.json({ id: 77 }) : Response.json({ message: "Not Found" }, { status: 404 });
    if (m === "POST" && /\/app\/installations\/77\/access_tokens$/.test(u)) return Response.json({ token: TOKEN, expires_at: "2026-12-10T13:00:00Z" }, { status: 201 });
    return Response.json({ message: "nope" }, { status: 404 });
  };
  const deps = { authUser: async () => user, coderAllowed: R.coderAllowed, fetchFn, appJwtFn: async () => "app.jwt" };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: "0123456789abcdef0123456789abcdef", computer: "Mac" }) }), env, { ...deps, authUser: async () => me });
  const cred = (await reg.json()).credential;
  if (connected) await saveConnection(env, bucket, uid, { access: "ghu_user_token" }, "ana");
  const ask = async (body, headers = { "x-coder-desktop": cred }, method = "POST") => {
    const r = await EA.handleDesktopGitToken(new Request("https://gofarther.dev" + EA.DESKTOP_GIT_PATH, { method, headers: { "content-type": "application/json", ...headers }, ...(method === "POST" ? { body: JSON.stringify(body) } : {}) }), env, deps);
    return { status: r.status, data: await r.json() };
  };
  return { calls, ask, cred };
}

test("GC1 desktop git-token: the app's main process only, no chat needed; a read token for the one repository", async () => {
  const w = await workerSetup();
  const q = { repo: "ana/secret", write: true };
  assert.equal(EA.DESKTOP_GIT_PATH, "/api/coder/desktop/git-token");
  assert.equal((await w.ask(q, {})).status, 403, "no desktop credential");
  assert.equal((await w.ask(q, { "x-coder-desktop": "0123456789abcdef0123456789abcdef.forgedforgedforgedforged" })).status, 403);
  assert.equal((await w.ask(q, { "x-coder-desktop": w.cred, origin: "https://gofarther.dev" })).status, 403, "a web page's fetch always has an Origin");
  assert.equal((await w.ask(q, { "x-coder-desktop": w.cred }, "GET")).status, 405);
  assert.equal(w.calls.length, 0, "GitHub never asked");
  const ok = await w.ask(q);
  assert.equal(ok.status, 200); assert.equal(ok.data.token, TOKEN); assert.equal(ok.data.kind, "app");
  const mint = w.calls.find((c) => c.m === "POST" && /access_tokens$/.test(c.u));
  assert.deepEqual(mint.body, { repositories: ["secret"], permissions: { contents: "read" } }, "the one repository, Contents read only, even when write is asked");
  assert.match((await w.ask({ repo: "../etc" })).data.error, /could not be read/);
  // (Not signed in, or not in CODER_USERS: refused before anything.)
  const out = await workerSetup({ user: null });
  assert.equal((await out.ask(q, { "x-coder-desktop": out.cred })).status, 401);
  const stranger = await workerSetup({ user: { id: uid, email: "who@x.y" } });
  assert.equal((await stranger.ask(q, { "x-coder-desktop": stranger.cred })).status, 403);
  // (Not one the connection can see: refused, no token. App not installed: the person's own token. No connection: none.)
  const w2 = await workerSetup({ visible: false });
  assert.match((await w2.ask(q)).data.error, /can't reach ana\/secret/);
  assert.ok(!w2.calls.some((c) => /access_tokens/.test(c.u)));
  assert.deepEqual((await (await workerSetup({ installed: false })).ask(q)).data, { token: "ghu_user_token", kind: "user" });
  assert.deepEqual((await (await workerSetup({ connected: false })).ask(q)).data, { none: true });
  // (The Worker routes it, before the desktop register path.)
  const WORKER = readFileSync(path.join(ROOT, "worker.js"), "utf8");
  assert.match(WORKER, /url\.pathname === DESKTOP_GIT_PATH\) \{\s*\/\/[^\n]*\n\s*res = await handleDesktopGitToken\(request, env, \{ authUser: \(r\) => authUser\(r, env\), coderAllowed \}\)/);
});

// ── GC2/GC3 folders.js clone ──
function origin() {
  const bare = tmp("bare"), seed = tmp("seed");
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(seed, "init", "-q", "-b", "main"); writeFileSync(path.join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  git(seed, "push", "-q", bare, "main");
  git(seed, "switch", "-q", "-c", "fix"); writeFileSync(path.join(seed, "b.txt"), "two\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "fix"); git(seed, "push", "-q", bare, "fix");
  return bare;
}
/** Real git, recording each command's extra environment. */
function recGit() {
  const seen = [];
  const run = (args, cwd, extra = null) => { seen.push({ args, env: extra }); return new Promise((res, rej) => { try { res(execFileSync("git", args, { cwd, env: { ...GENV, GIT_TERMINAL_PROMPT: "0", ...(extra || {}) }, stdio: ["ignore", "pipe", "pipe"] }).toString()); } catch (e) { rej(e); } }); };
  return { run, seen };
}

test("GC2 clone uses the app's token through git's environment only; nothing left in .git/config; fetch and branch too", async () => {
  const bare = origin(), home = tmp("home"), g = recGit();
  const f = makeFolders({ file: path.join(home, "app", "folders.json"), home, git: g.run, remote: () => bare });
  const asked = [];
  const auth = async (repo) => { asked.push(repo); return { token: TOKEN }; };
  const r = await f.clone("ana/secret", "", { auth });
  assert.ok(r.path, JSON.stringify(r)); assert.deepEqual(asked, ["ana/secret"]);
  const cl = g.seen.find((x) => x.args[0] === "clone");
  assert.deepEqual(cl.env, githubAuthEnv(TOKEN), "the token goes in git's environment");
  assert.equal(cl.env.GIT_CONFIG_VALUE_0, "", "the computer's own credential helpers are off");
  assert.ok(!cl.args.join(" ").includes(TOKEN), "never on the command line");
  const b64 = Buffer.from("x-access-token:" + TOKEN).toString("base64");
  const mirror = path.join(home, ".coder", "repos", "ana__secret");
  const cfg = readFileSync(path.join(mirror, ".git", "config"), "utf8");
  assert.ok(!cfg.includes(TOKEN) && !cfg.includes(b64) && !/extraheader/i.test(cfg), "nothing kept in .git/config");
  assert.equal(git(r.path, "remote", "get-url", "origin"), bare, "the remote address is the plain one");
  // (Already here: the mirror is fetched with the token, never pulled; a branch picked: the new worktree starts from it.)
  g.seen.length = 0;
  const r2 = await f.clone("ana/secret", "fix", { auth });
  assert.equal(r2.note, undefined, JSON.stringify(r2));
  assert.deepEqual(g.seen.find((x) => x.args[0] === "fetch").env, githubAuthEnv(TOKEN), "fetch");
  assert.equal(g.seen.some((x) => x.args[0] === "pull"), false, "never a pull");
  assert.equal(r2.branch, "fix");
  assert.equal(readFileSync(path.join(r2.path, "b.txt"), "utf8"), "two\n");
  assert.ok(!readFileSync(path.join(mirror, ".git", "config"), "utf8").includes(b64));
  // (Changes in one chat's copy don't touch another's or the mirror.)
  writeFileSync(path.join(r.path, "a.txt"), "changed\n");
  const r3 = await f.clone("ana/secret", "main", { auth });
  assert.equal(r3.note, undefined);
  assert.equal(readFileSync(path.join(r3.path, "a.txt"), "utf8"), "one\n");
  assert.equal(git(mirror, "status", "--porcelain"), "");
});

test("GC3 no GitHub connection: the computer's own git; a failed clone says to connect GitHub; a refusal's reason is said", async () => {
  const bare = origin(), home = tmp("home"), g = recGit();
  const f = makeFolders({ file: path.join(home, "app", "folders.json"), home, git: g.run, remote: (n) => (n === "ana/pub" ? bare : path.join(home, "missing.git")) });
  const pub = await f.clone("ana/pub", "", { auth: async () => ({ none: true }) });
  assert.ok(pub.path, "a public repository still clones");
  assert.equal(g.seen.find((x) => x.args[0] === "clone").env, null, "no token env");
  const priv = await f.clone("ana/priv", "", { auth: async () => ({ none: true }) });
  assert.equal(priv.error, "The repository could not be cloned. " + CONNECT_GITHUB);
  assert.equal(CONNECT_GITHUB, "Connect GitHub in Repositories to open private repositories.");
  const noAns = await f.clone("ana/priv", "", { auth: async () => { throw new Error("offline"); } });
  assert.equal(noAns.error, "The repository could not be cloned. " + CONNECT_GITHUB);
  const old = await f.clone("ana/priv");
  assert.equal(old.error, "The repository could not be cloned. " + CONNECT_GITHUB, "no auth given at all");
  const refused = await f.clone("ana/priv", "", { auth: async () => ({ error: "error: your GitHub connection can't reach ana/priv." }) });
  assert.equal(refused.error, "The repository could not be cloned. your GitHub connection can't reach ana/priv.");
});

test("GC4 local.js gitToken: signs in first, sends the app's credential, gives back only the token; wiring", async () => {
  const d = tmp("loc");
  const sent = [];
  const fetchFn = async (url, init) => {
    sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    if (/register$/.test(url)) return Response.json({ credential: "a".repeat(32) + ".secretpart-of-the-credential" });
    return Response.json({ token: TOKEN, kind: "app", expires: "x" });
  };
  const loc = makeLocal({ server: "https://gofarther.dev", script: "x", folders: { isTrusted: () => false }, installFile: path.join(d, "install.json"), fetchFn });
  assert.equal(await loc.gitToken({ token: "", repo: "ana/secret" }), null, "no sign-in, nothing asked");
  assert.equal(sent.length, 0);
  assert.deepEqual(await loc.gitToken({ token: "sb.jwt", proof: "p", repo: "ana/secret" }), { token: TOKEN });
  assert.match(sent[0].url, /\/api\/coder\/desktop\/register$/);
  const ask = sent[1];
  assert.equal(ask.url, "https://gofarther.dev/api/coder/desktop/git-token");
  assert.equal(ask.headers["x-coder-desktop"], "a".repeat(32) + ".secretpart-of-the-credential");
  assert.equal(ask.headers.authorization, "Bearer sb.jwt");
  assert.ok(!("origin" in ask.headers));
  assert.deepEqual(ask.body, { repo: "ana/secret" });
  // (Wiring: main asks with the page's sign-in; the preload passes only token and proof; the page passes authPair().)
  const MAIN = readFileSync(path.join(ROOT, "desktop", "main.js"), "utf8");
  const PRELOAD = readFileSync(path.join(ROOT, "desktop", "preload.js"), "utf8");
  const PAGE = readFileSync(path.join(ROOT, "public", "coder.js"), "utf8");
  assert.match(MAIN, /auth: \(repo\) => loc\(\)\.gitToken\(\{ token: String\(\(a && a\.token\) \|\| ""\), proof: String\(\(a && a\.proof\) \|\| ""\), repo \}\)/);
  assert.match(PRELOAD, /"local:clone", String\(repo \|\| ""\), String\(branch \|\| ""\), \{ token: String\(\(a && a\.token\) \|\| ""\), proof: String\(\(a && a\.proof\) \|\| ""\) \}\)/);
  const calls = [...PAGE.matchAll(/DESKTOP_LOCAL\.clone\(([^)]*\))/g)].map((m) => m[1]);
  assert.equal(calls.length, 2, "+ Repository removed 2026-12-11: the pick and a GitHub event's chat");
  for (const c of calls) assert.match(c, /await authPair\(\)$/);
  assert.doesNotMatch(PAGE, /git-token/, "the page never asks for a GitHub token");
});
