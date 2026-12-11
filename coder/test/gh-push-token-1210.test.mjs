// A LOCAL GITHUB CHAT PUSHES WITH THE GITHUB CONNECTION MADE IN THE APP (owner, 2026-12-10: "Yes bro bring it back pls").
//   GP1  The Worker's git_token (handleLocalEnv): only with the desktop credential; a token for the ONE repository (the App's
//        installation token limited to it, Contents write for a push, read for a fetch), else the person's own connection
//        token; refused for a repository the connection can't see or (for a push) may only read; { none } with no connection.
//   GP2  The push uses the token through git's environment only: not on the command line, not in .git/config or the remote,
//        and the computer's own credential helpers are off for that command (real git, a real bare repository).
//   GP3  Refused by Coder's server: nothing is pushed; no GitHub connection: the computer's own git, and a refused push says
//        "Connect GitHub in Repositories to push."; Pull's fetch and the card's fetch use the token too.
//   GP4  The runner's ask (envCaller action git_token) gives back only the token or { none }; push_branch's deps pass it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../container/local-git.mjs";
import * as R from "../src/coder-routes.mjs";
import * as L from "../src/coder-local.mjs";
import * as EA from "../src/coder-envapi.mjs";
import { envCaller } from "../container/coder-servercall.mjs";
import { saveConnection } from "../src/coder-github.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const made = [];
const tmp = (n) => { const d = realpathSync(mkdtempSync(path.join(tmpdir(), "ghp-" + n + "-"))); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const GENV = { ...process.env, GIT_AUTHOR_NAME: "Ana", GIT_AUTHOR_EMAIL: "ana@x.y", GIT_COMMITTER_NAME: "Ana", GIT_COMMITTER_EMAIL: "ana@x.y", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: GENV, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const TOKEN = "ghs_FAKE_repo_token_123";

function clone() {
  const bare = tmp("bare"), seed = tmp("seed"), work = tmp("work");
  git(bare, "init", "-q", "--bare", "-b", "main");
  git(seed, "init", "-q", "-b", "main"); writeFileSync(path.join(seed, "a.txt"), "one\n"); git(seed, "add", "-A"); git(seed, "commit", "-qm", "first");
  git(seed, "push", "-q", bare, "main");
  git(work, "clone", "-q", bare, ".");
  git(work, "remote", "set-url", "origin", "https://github.com/ana/shop.git");
  git(work, "config", "url." + bare + ".pushInsteadOf", "https://github.com/ana/shop.git");
  git(work, "config", "user.name", "Ana"); git(work, "config", "user.email", "ana@x.y");
  return { bare, work };
}
/** The real runner, recording each git command's arguments and extra environment. */
function recording(cwd) {
  const real = G.runIn(cwd, GENV), seen = [];
  const run = async (cmd, args, opts = {}) => { seen.push({ args, env: opts.env || null }); return real(cmd, args, opts); };
  return { run, seen };
}

// ── GP1 the Worker ──
const uid = "user-1234567890abcdef", me = { id: uid, email: "me@x.y" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
async function workerSetup({ push = true, visible = true, installed = true, connected = true, jwt = "app.jwt" } = {}) {
  const bucket = mkBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev" };
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url), m = init.method || "GET";
    calls.push({ m, u, auth: init.headers && init.headers.authorization, body: init.body ? JSON.parse(init.body) : null });
    if (m === "GET" && /\/repos\/ana\/shop$/.test(u)) return visible ? Response.json({ full_name: "ana/shop", default_branch: "main", permissions: { push } }) : Response.json({ message: "Not Found" }, { status: 404 });
    if (m === "GET" && /\/repos\/ana\/shop\/installation$/.test(u)) return installed ? Response.json({ id: 77 }) : Response.json({ message: "Not Found" }, { status: 404 });
    if (m === "POST" && /\/app\/installations\/77\/access_tokens$/.test(u)) return Response.json({ token: TOKEN, expires_at: "2026-12-10T13:00:00Z" }, { status: 201 });
    return Response.json({ message: "nope" }, { status: 404 });
  };
  const deps = { authUser: async () => me, coderAllowed: R.coderAllowed, fetchFn, appJwtFn: async () => jwt };
  const INSTALL = "0123456789abcdef0123456789abcdef";
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps);
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/ana/shop", computer: "Mac", computerId: INSTALL })));
  if (connected) await saveConnection(env, bucket, uid, { access: "ghu_user_token" }, "ana");
  const ask = async (body, headers = { "x-coder-desktop": cred }) => {
    const r = await EA.handleLocalEnv(new Request("https://gofarther.dev" + EA.ENV_PATH, { method: "POST", headers: { "content-type": "application/json", "x-coder-local-chat": "local-abc1", ...headers }, body: JSON.stringify(body) }), env, deps);
    return { status: r.status, data: await r.json() };
  };
  return { calls, ask, cred };
}

test("GP1 git_token: desktop credential only; the App's token for the one repository; refusals; none without a connection", async () => {
  const w = await workerSetup();
  const q = { action: "git_token", repo: "ana/shop", write: true };
  assert.equal((await w.ask(q, {})).status, 403);
  assert.equal((await w.ask(q, { "x-coder-desktop": w.cred, origin: "https://evil.example" })).status, 403);
  assert.equal(w.calls.length, 0, "GitHub never asked");
  const ok = await w.ask(q);
  assert.equal(ok.status, 200); assert.equal(ok.data.token, TOKEN); assert.equal(ok.data.kind, "app");
  const made = w.calls.find((c) => c.m === "POST" && /access_tokens$/.test(c.u));
  assert.deepEqual(made.body, { repositories: ["shop"], permissions: { contents: "write" } }, "limited to the one repository, Contents only");
  assert.equal(made.auth, "Bearer app.jwt");
  await w.ask({ ...q, write: false });
  assert.equal(w.calls.filter((c) => /access_tokens$/.test(c.u)).pop().body.permissions.contents, "read");
  // (Not one the connection can see; read only, for a push; a bad name: refused, no token made.)
  const w2 = await workerSetup({ visible: false });
  assert.match((await w2.ask(q)).data.error, /can't reach ana\/shop/);
  const w3 = await workerSetup({ push: false });
  assert.match((await w3.ask(q)).data.error, /not push/);
  assert.equal((await w3.ask({ ...q, write: false })).data.token, TOKEN, "a fetch of a read-only repository is fine");
  assert.match((await w.ask({ ...q, repo: "../etc" })).data.error, /could not be read/);
  for (const x of [w2]) assert.ok(!x.calls.some((c) => /access_tokens/.test(c.u)));
  // (The App not on the repository, or no App key: the person's own connection token.)
  const w4 = await workerSetup({ installed: false });
  assert.deepEqual((await w4.ask(q)).data, { token: "ghu_user_token", kind: "user" });
  const w5 = await workerSetup({ jwt: null });
  assert.equal((await w5.ask(q)).data.kind, "user");
  // (No GitHub connection in the app: none, so the computer's own git is used.)
  const w6 = await workerSetup({ connected: false });
  assert.deepEqual((await w6.ask(q)).data, { none: true });
});

test("GP2 the push uses the token through git's environment only; nothing in .git/config, the remote or the command line", async () => {
  const { work, bare } = clone();
  const cfgWas = readFileSync(path.join(work, ".git/config"), "utf8");
  // (git sees the header and no credential helper, from the environment alone.)
  const env = G.githubAuthEnv(TOKEN);
  const r = await G.runIn(work, GENV)("git", ["config", "--get-all", "http.https://github.com/.extraheader"], { env });
  assert.equal(r.out.trim(), "Authorization: Basic " + Buffer.from("x-access-token:" + TOKEN).toString("base64"));
  const h = await G.runIn(work, GENV)("git", ["config", "--get-all", "credential.helper"], { env });
  assert.equal(h.out.trim(), "", "the computer's own helpers are off for the command");
  writeFileSync(path.join(work, "b.txt"), "new\n");
  const asked = [];
  const { run, seen } = recording(work);
  const p = await G.localPushNow(run, { chat: "local-xyz999", message: "Add b", auth: async (repo, write) => { asked.push([repo, write]); return { token: TOKEN }; } });
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.deepEqual(asked, [["ana/shop", true]]);
  assert.equal(git(bare, "rev-parse", "coder/local-xyz999"), p.sha);
  const pushCmd = seen.find((s) => s.args[0] === "push");
  assert.ok(pushCmd.env && /Basic /.test(pushCmd.env.GIT_CONFIG_VALUE_1), "the push had the token");
  for (const s of seen) assert.doesNotMatch(s.args.join(" "), /ghs_|Basic/, "never on a command line");
  for (const s of seen.filter((x) => x.args[0] !== "push")) assert.equal(s.env, null, "only the push gets it");
  const cfg = readFileSync(path.join(work, ".git/config"), "utf8");
  assert.doesNotMatch(cfg, /ghs_|extraheader|Basic|x-access-token/);
  assert.equal(cfg.replace(/\[branch "coder\/local-xyz999"\][^[]*/, ""), cfgWas, "only the branch's upstream was added");
  assert.equal(git(work, "remote", "get-url", "origin"), "https://github.com/ana/shop.git");
  assert.doesNotMatch(JSON.stringify(p), /ghs_|Basic/, "nothing of it in the answer");
});

test("GP3 refused by the server: nothing pushed; no connection: own git, and a refused push says Connect GitHub; Pull fetches with it", async () => {
  const { work, bare } = clone();
  writeFileSync(path.join(work, "c.txt"), "x\n");
  const no = await G.localPushNow(G.runIn(work, GENV), { chat: "local-q1", auth: async () => ({ error: "error: your GitHub connection can read ana/shop but not push to it" }) });
  assert.equal(no.ok, false); assert.match(no.why, /^error: your GitHub connection can read/);
  assert.throws(() => git(bare, "rev-parse", "--verify", "coder/local-q1"), "nothing pushed");
  // (No connection: the computer's own git, which here can push to the bare repository.)
  const own = await G.localPushNow(G.runIn(work, GENV), { chat: "local-q1", auth: async () => ({ none: true }) });
  assert.equal(own.ok, true, JSON.stringify(own));
  // (The computer's own git refused: the plain message.)
  const fake = async (cmd, args) => {
    const a = args.join(" ");
    if (a === "remote get-url origin") return { code: 0, out: "https://github.com/ana/shop.git\n", err: "" };
    if (a === "rev-parse --is-inside-work-tree") return { code: 0, out: "true\n", err: "" };
    if (a === "rev-parse --abbrev-ref HEAD") return { code: 0, out: "coder/local-q1\n", err: "" };
    if (a.startsWith("symbolic-ref")) return { code: 0, out: "origin/main\n", err: "" };
    if (a === "status --porcelain") return { code: 0, out: "", err: "" };
    if (a === "rev-parse HEAD") return { code: 0, out: "abc\n", err: "" };
    if (args[0] === "push") return { code: 128, out: "", err: "fatal: could not read Username for 'https://github.com': terminal prompts disabled" };
    return { code: 0, out: "", err: "" };
  };
  const refused = await G.localPushNow(fake, { chat: "local-q1", auth: async () => ({ none: true }) });
  assert.equal(refused.why, "error: " + G.CONNECT_GITHUB);
  assert.equal(G.CONNECT_GITHUB, "Connect GitHub in Repositories to push.");
  const card = await G.localGit("/git/push", {}, { cwd: work, run: fake, auth: async () => ({ none: true }) });
  assert.equal(card.body.error, G.CONNECT_GITHUB);
  // (Pull: its fetch asks for a read token and uses it; a refusal changes nothing.)
  const asked = [];
  const seen = [];
  const run = async (cmd, args, opts = {}) => { seen.push({ args, env: opts.env || null }); return args[0] === "fetch" ? { code: 0, out: "", err: "" } : fake(cmd, args); };
  const pl = await G.localGit("/git/pull", {}, { cwd: work, run, auth: async (repo, write) => { asked.push([repo, write]); return { token: TOKEN }; } });
  assert.deepEqual(asked, [["ana/shop", false]]);
  assert.ok(seen.find((s) => s.args[0] === "fetch").env.GIT_CONFIG_VALUE_1.startsWith("Authorization: Basic "));
  assert.ok(pl.body);
  const pr = await G.localGit("/git/pull", {}, { cwd: work, run: G.runIn(work, GENV), auth: async () => ({ error: "error: nope" }) });
  assert.deepEqual(pr.body, { ok: false, error: "nope" });
});

test("GP4 the runner's ask gives back only the token or none; push_branch's deps and the card pass it", async () => {
  const via = { url: "https://gofarther.dev/api/coder/model", headers: { authorization: "Bearer s" } };
  const at = [];
  const f = (ans) => async (u, init) => { at.push({ u, body: JSON.parse(init.body) }); return Response.json(ans); };
  assert.deepEqual(await envCaller(via, f({ token: TOKEN, kind: "app", extra: 1 }))({ action: "git_token", repo: "ana/shop", write: true }), { token: TOKEN });
  assert.equal(at[0].u, "https://gofarther.dev/api/coder/environment");
  assert.deepEqual(await envCaller(via, f({ none: true }))({ action: "git_token", repo: "ana/shop" }), { none: true });
  assert.match((await envCaller(via, f({ error: "error: no" }))({ action: "git_token", repo: "ana/shop" })).error, /no/);
  const srv = readFileSync(path.join(ROOT, "container/server.mjs"), "utf8");
  assert.match(srv, /localGhDeps\(dir, project, commandBase\(home, dir\), typeof localServer === "function" \? localServer : null, \{ kind: chatKindNow, connected: ghConnected \}\)/);
  assert.match(srv, /pushNow: \(message\) => localPushNow\(run, \{ chat, message, auth \}\)/);
  const loc = readFileSync(path.join(ROOT, "container/coder-local.mjs"), "utf8");
  assert.match(loc, /localGit\(p, body, \{ cwd: real, env: cmdEnv, auth: gitTokenFn \}\)/);
  assert.match(loc, /localPushNow\(gitRunIn\(real, cmdEnv\), \{ chat, message: title, auth: gitTokenFn \}\)/);
});
