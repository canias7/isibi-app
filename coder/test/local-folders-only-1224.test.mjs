// CHATS ON A COMPUTER WORK ON FOLDERS ONLY (2026-12-24): Coder's GitHub, and every tool it has, belongs to the cloud chats. This is the
// computer's side of it:
//   LF1  an installed app from before: its questions about GitHub are answered plainly, never with a crash
//   LF2  the /gh-auto addresses its page and app still ask: nothing to do (200), or gone with the reason (410); nothing is written
//   LF3  Remote Control hands no GitHub work to a computer
//   LF4  a chat that began on a repository keeps its record, and takes another folder like any chat
//   LF5  the runner has no Push, Pull or Create PR of its own, and its chats are offered no GitHub tool
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import * as E from "../src/coder-envapi.mjs";
import { ghAutoRoute, LOCAL_GONE } from "../src/coder-ghcloud.mjs";
import * as RUN from "../container/coder-local.mjs";
import * as G from "../container/local-git.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const UID = "user-1234567890abcdef", ME = { id: UID, email: "me@x.y" }, INSTALL = "0123456789abcdef0123456789abcdef", ORIGIN = "https://gofarther.dev";
const REPO_COPY = "/Users/ana/.coder/repos/ana__shop";
function memBucket() {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async head(k) { return m.has(k) ? {} : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })), truncated: false }; } };
}
const noNet = async (u) => { throw new Error("no request goes out: " + u); };
async function world() {
  const bucket = memBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: ORIGIN };
  const deps = { authUser: async (r) => (r.headers.get("authorization") === "Bearer in" ? ME : null), coderAllowed: R.coderAllowed, fetchFn: noNet, cloudPaused: true };
  const reg = await L.handleDesktopRegister(new Request(ORIGIN + L.DESKTOP_PATH, { method: "POST", headers: { authorization: "Bearer in", "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps);
  const credential = (await reg.json()).credential;
  const metaKey = "coder/" + UID + "/local-gh1/meta.json";
  await bucket.put(metaKey, JSON.stringify(L.localChatMeta("local-gh1", { folder: REPO_COPY, computer: "Mac", computerId: INSTALL, kind: "github" })));
  const agent = async (body) => { const r = await E.handleLocalEnv(new Request(ORIGIN + E.ENV_PATH, { method: "POST", headers: { authorization: "Bearer in", "content-type": "application/json", [L.DESKTOP_HEADER]: credential, "x-coder-local-chat": "local-gh1" }, body: JSON.stringify(body) }), env, deps); return { status: r.status, body: await r.json() }; };
  return { bucket, env, agent, metaKey };
}

test("LF1 an app from before: GitHub isn't connected here, there is no token for its git, and each GitHub action says where it works", async () => {
  const { bucket, agent } = await world();
  const before = JSON.stringify([...bucket.m]);
  assert.deepEqual(await agent({ action: "gh_status" }), { status: 200, body: { connected: false } });
  assert.deepEqual(await agent({ action: "git_token", repo: "ana/shop" }), { status: 200, body: { none: true } });
  for (const action of ["pr_read", "pull_request", "pr_update", "pr_review", "pr_diff", "pr_own", "autofix"]) {
    const r = await agent({ action, pr: 7, on: true, title: "T", body: "B" });
    assert.equal(r.status, 400, action); assert.equal(r.body.error, E.LOCAL_GITHUB_SAID, action);
  }
  assert.match(E.LOCAL_GITHUB_SAID, /cloud chats only/);
  assert.equal(JSON.stringify([...bucket.m]), before, "nothing is written");
  // (The app's own question, before a clone or a fetch.)
  const t = E.handleDesktopGitToken(new Request(ORIGIN + E.DESKTOP_GIT_PATH, { method: "POST" }));
  assert.equal(t.status, 200); assert.deepEqual(await t.json(), { none: true });
});

test("LF2 the page's and app's old /gh-auto addresses: nothing to do, or gone and why", async () => {
  const bucket = memBucket();
  const go = async (what, method = "POST", cloud = false) => { const r = await ghAutoRoute(new Request(ORIGIN + "/api/coder/gh-auto/" + what, { method, ...(method === "POST" ? { body: JSON.stringify({ chat: "local-gh1", repo: "ana/shop", on: true, events: [], tasks: [] }) } : {}) }), { CODER_BUCKET: bucket }, bucket, UID, ["gh-auto", what], { fetchFn: noNet, cloud, json: (b, status = 200) => Response.json(b, { status }) }); return { status: r.status, body: await r.json() }; };
  for (const cloud of [false, true]) {
    for (const what of ["poll", "human", "own", "events"]) { const r = await go(what, "POST", cloud); assert.equal(r.status, 200, what); assert.equal(r.body.text, undefined, what + ": no work"); }
    for (const [what, m] of [["autofix", "POST"], ["post", "POST"], ["diff", "GET"]]) { const r = await go(what, m, cloud); assert.equal(r.status, 410, what); assert.equal(r.body.error, LOCAL_GONE, what); }
  }
  assert.equal(bucket.m.size, 0, "nothing is written");
});

test("LF3 Remote Control hands a computer no GitHub work", () => {
  const src = read("src/coder-remote.mjs");
  assert.equal((src.match(/gh: \[\]/g) || []).length, 2, "both answers keep the empty list an older app reads");
  assert.doesNotMatch(src, /ghQueue|ghDone/);
});

test("LF4 a chat that began on a repository keeps its record and takes another folder", async () => {
  const { bucket, env, metaKey } = await world();
  const before = JSON.parse(bucket.m.get(metaKey));
  const r = await R.handleCoder(new Request(ORIGIN + "/api/coder/permissions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat: "local-gh1", kind: "dirs", add: "/Users/ana/notes" }) }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ME, container: () => ({ fetch: noNet }), cloudPaused: true });
  assert.equal(r.status, 200);
  const after = JSON.parse(bucket.m.get(metaKey));
  for (const k of ["id", "folder", "computerId", "kind", "where"]) assert.deepEqual(after[k], before[k], k);
});

test("LF5 the runner: no Push, Pull or Create PR of its own; no GitHub tool wired for a computer's chats", async () => {
  assert.deepEqual(G.GIT_PATHS, ["/git/changes", "/git/diff"]);
  for (const p of ["/git/push", "/git/pull", "/git/pr"]) { assert.equal(RUN.LOCAL_PATHS.has(p), false, p); assert.equal((await G.localGit(p, {}, { cwd: process.cwd() })).status, 404, p); }
  for (const f of ["container/coder-agent.mjs", "container/server.mjs", "container/coder-local.mjs"]) assert.doesNotMatch(read(f), /LOCAL_GH_TOOLS|LOCAL_GH_NOTE|localGhDeps/, f);
  assert.doesNotMatch(read("container/local-git.mjs"), /x-access-token|git_token/, "the computer's git goes with the person's own sign-in");
});
