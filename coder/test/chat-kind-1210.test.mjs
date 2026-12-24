// WHAT A CHAT ON THIS COMPUTER WORKS IN (2026-12-10; since 2026-12-24 always a folder): the kind kept with its record, and that a chat that
// began on a repository adds folders like any other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as K from "../container/chat-kind.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const DOCKER = readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8");
const REPO1 = "/Users/ana/.coder/repos/ana__shop", REPO2 = "/Users/ana/.coder/repos/ana__blog", FOLDER = "/Users/ana/notes";

test("CK1 the rule: kind from the stored value or the folder", () => {
  assert.equal(K.clonedRepoOf(REPO1), "ana/shop");
  assert.equal(K.clonedRepoOf("C:\\Users\\ana\\.coder\\repos\\ana__my.app"), "ana/my.app");
  assert.equal(K.clonedRepoOf(FOLDER), "");
  assert.equal(K.chatKind("", REPO1), "github");
  assert.equal(K.chatKind(undefined, FOLDER), "folder");
  assert.equal(K.chatKind("folder", REPO1), "folder", "the stored kind wins");
  assert.deepEqual(Object.keys(K).sort(), ["chatKind", "clonedRepoOf"], "and no rule keeps repositories and folders apart (2026-12-24)");
});

test("CK2 the chat's record keeps its kind", () => {
  const INSTALL = "0123456789abcdef0123456789abcdef";
  assert.equal(L.localChatMeta("local-a1", { folder: REPO1, computer: "Mac", computerId: INSTALL, kind: "github" }).kind, "github");
  assert.equal(L.localChatMeta("local-a1", { folder: FOLDER, computer: "Mac", computerId: INSTALL }).kind, "folder");
  assert.equal(L.localChatMeta("local-a1", { folder: REPO1, computer: "Mac", computerId: INSTALL, kind: "bogus" }).kind, "github");
});

const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef", me = { id: uid, email: "me@x.y" };
const memBucket = () => { const m = new Map(); return { async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket });
const coder = (env) => async (p, init = {}) => { const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me, container: () => ({ fetch: async () => { throw new Error("no machine"); } }), cloudPaused: true }); return { status: r.status, data: await r.json().catch(() => null) }; };
const post = (body) => ({ method: "POST", body: JSON.stringify(body) });

test("CK3 the Worker: a chat on this computer adds any folder, also one that began on a repository (2026-12-24)", async () => {
  const bucket = memBucket(), go = coder(mkEnv(bucket));
  await bucket.put("coder/" + uid + "/local-gh1/meta.json", JSON.stringify(L.localChatMeta("local-gh1", { folder: REPO1, computer: "Mac", computerId: INSTALL, kind: "github" })));
  await bucket.put("coder/" + uid + "/local-fo1/meta.json", JSON.stringify(L.localChatMeta("local-fo1", { folder: FOLDER, computer: "Mac", computerId: INSTALL, kind: "folder" })));
  for (const [chat, add] of [["local-gh1", FOLDER], ["local-gh1", REPO2], ["local-fo1", REPO2], ["local-fo1", "/Users/ana/more"]]) assert.equal((await go("permissions", post({ chat, kind: "dirs", add }))).status, 200, chat + " " + add);
});

test("CK4 the runner takes a chat's folders as they are, and the cloud machine's image still has the file", () => {
  assert.doesNotMatch(SERVER, /splitDirs|addProblem|chatKindNow/);
  assert.match(DOCKER, / chat-kind\.mjs /);
});

test("CK5 the page: /add-dir and Add folder ask nothing about the chat's kind", () => {
  assert.doesNotMatch(PAGE, /kindAddProblem|KIND_GITHUB_ONLY|KIND_FOLDER_ONLY/);
});
