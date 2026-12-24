// A CHAT IS A GITHUB CHAT OR A FOLDER CHAT, NEVER BOTH (owner, 2026-12-10): the rule (container/chat-kind.mjs), the chat's
// stored kind, the Worker's working-folders route, the runner (a job's working folders and a hook's addDirectories) and the
// page (+ Repository, /add-dir, Add folder).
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

test("CK1 the rule: kind from the stored value or the folder; a GitHub chat adds repositories only, a folder chat folders only", () => {
  assert.equal(K.clonedRepoOf(REPO1), "ana/shop");
  assert.equal(K.clonedRepoOf("C:\\Users\\ana\\.coder\\repos\\ana__my.app"), "ana/my.app");
  assert.equal(K.clonedRepoOf(FOLDER), "");
  assert.equal(K.chatKind("", REPO1), "github");
  assert.equal(K.chatKind(undefined, FOLDER), "folder");
  assert.equal(K.chatKind("folder", REPO1), "folder", "the stored kind wins");
  assert.equal(K.addProblem("github", REPO2), "", "a chat that already has one keeps it");
  assert.equal(K.newDirProblem("github", REPO2), K.ONE_REPO);
  assert.equal(K.newDirProblem("github", FOLDER), K.GITHUB_ONLY);
  assert.equal(K.newDirProblem("folder", FOLDER), "");
  assert.equal(K.addProblem("github", FOLDER), "This chat works with GitHub repositories. Start a new chat to work in a folder.");
  assert.equal(K.addProblem("folder", FOLDER), "");
  assert.equal(K.addProblem("folder", REPO2), K.FOLDER_ONLY);
  assert.deepEqual(K.splitDirs("github", [REPO2, FOLDER]), { ok: [REPO2], refused: [FOLDER] });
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

test("CK3 the Worker: a GitHub chat refuses a folder, a folder chat refuses a repository, each in plain words", async () => {
  const bucket = memBucket(), go = coder(mkEnv(bucket));
  await bucket.put("coder/" + uid + "/local-gh1/meta.json", JSON.stringify(L.localChatMeta("local-gh1", { folder: REPO1, computer: "Mac", computerId: INSTALL, kind: "github" })));
  await bucket.put("coder/" + uid + "/local-fo1/meta.json", JSON.stringify(L.localChatMeta("local-fo1", { folder: FOLDER, computer: "Mac", computerId: INSTALL, kind: "folder" })));
  let r = await go("permissions", post({ chat: "local-gh1", kind: "dirs", add: FOLDER }));
  assert.equal(r.status, 400); assert.equal(r.data.error, K.GITHUB_ONLY);
  // (One chat, one repository, one branch, owner 2026-12-11: no other repository either.)
  r = await go("permissions", post({ chat: "local-gh1", kind: "dirs", add: REPO2 }));
  assert.equal(r.status, 400); assert.equal(r.data.error, K.ONE_REPO);
  r = await go("permissions", post({ chat: "local-fo1", kind: "dirs", add: REPO2 }));
  assert.equal(r.status, 400); assert.equal(r.data.error, K.FOLDER_ONLY);
  r = await go("permissions", post({ chat: "local-fo1", kind: "dirs", add: "/Users/ana/more" }));
  assert.equal(r.status, 200);
  // (A chat made before the rule: its kind from its folder.)
  const old = L.localChatMeta("local-old1", { folder: REPO1, computer: "Mac", computerId: INSTALL }); delete old.kind;
  await bucket.put("coder/" + uid + "/local-old1/meta.json", JSON.stringify(old));
  assert.equal((await go("permissions", post({ chat: "local-old1", kind: "dirs", add: FOLDER }))).status, 400);
});

test("CK4 the runner: a job's working folders and a hook's addDirectories keep to the chat's kind", () => {
  assert.match(SERVER, /import \{ chatKind, splitDirs, addProblem \} from "\.\/chat-kind\.mjs";/);
  assert.match(SERVER, /const chatKindNow = LOCAL && LOCAL\.folder && !gHere \? chatKind\(body\.kind, LOCAL\.folder\) : "";/);
  assert.match(SERVER, /const ownAdded = await extraDirsOf\(kindSplit\.ok,/);
  const a = SERVER.indexOf("addWorkdirs: async (paths) => {"), b = SERVER.indexOf("extraDirsOf(paths", a);
  assert.ok(a > 0 && b > a && SERVER.slice(a, b).includes("splitDirs(chatKindNow, paths).ok"));
  assert.match(DOCKER, / chat-kind\.mjs /);
});

test("CK5 the page: the chat is made with its kind; no + Repository (one chat, one repository, 2026-12-11); /add-dir and Add folder refuse across kinds", () => {
  assert.match(PAGE, /kind: L\.pickRepo && !\(how && how\.folder\) \? 'github' : 'folder', \.\.\.\(how && how\.env \? \{ env: how\.env \} : \{\}\) \}\)/);
  assert.doesNotMatch(PAGE, /id="cdNlAddRepo"/);
  assert.ok(PAGE.includes("'" + K.ONE_REPO + "'"), "a GitHub chat adds no other repository");
  assert.match(PAGE, /if \(kindAddProblem\(p, dir\)\) return note\(kindAddProblem\(p, dir\)\);/);
  assert.match(PAGE, /async function localAddDirPick\(\) \{\s*if \(localKind\(S\.project\) === 'github'\) return note\(KIND_GITHUB_ONLY\);/);
  assert.ok(PAGE.includes("'" + K.GITHUB_ONLY + "'") && PAGE.includes("'" + K.FOLDER_ONLY + "'"), "the same words as the runner's");
});
