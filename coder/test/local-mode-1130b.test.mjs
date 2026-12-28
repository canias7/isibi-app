// LOCAL MODE, PHASE 2 (2026-11-30; docs/local-mode-plan.md): the Worker's local model route and desktop credential, local
// chats' records, the runner's cloud-only features off, and one end-to-end turn: the desktop app's runner code, the real
// agent in a temp folder, its AI calls through the real Worker route to a stubbed xAI. No paid call is made.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import * as RUN from "../container/coder-local.mjs";
import { coderSend, apiErrorText } from "../container/coder-model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const KEY = "xai-SECRET-key-never-shown-123";
const uid = "user-1234567890abcdef";
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket, more = {}) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: KEY, CODER_BUCKET: bucket, ...more });
const me = { id: uid, email: "me@x.y" };
const deps = (user = me) => ({ authUser: async () => user, coderAllowed: R.coderAllowed });
const INSTALL = "0123456789abcdef0123456789abcdef";
const say = (text) => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }] });
const callTool = (name, args) => ({ output: [{ type: "function_call", call_id: "c1", name, arguments: JSON.stringify(args) }] });

async function registered(env) {
  const r = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's MacBook" }) }), env, deps());
  return (await r.json()).credential;
}
const localChat = async (bucket, id = "local-abc1") => { await bucket.put("coder/" + uid + "/" + id + "/meta.json", JSON.stringify(L.localChatMeta(id, { folder: "/Users/ana/shop", computer: "Ana's MacBook", computerId: INSTALL }))); return id; };
const modelReq = (cred, chat, more = {}) => new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": chat, "content-type": "application/json", ...more }, body: JSON.stringify({ model: "grok-4.7", input: [] }) });

test("LM1 the desktop credential: only the app's main process can get one (a page's request has an Origin), signed in and in CODER_USERS", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  const reg = (headers, user) => L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ install: INSTALL }) }), env, deps(user));
  assert.equal((await reg({ "x-coder-desktop-app": "1", origin: "https://gofarther.dev" })).status, 403, "a page, even gofarther.dev's own");
  assert.equal((await reg({})).status, 403, "not the app");
  assert.equal((await reg({ "x-coder-desktop-app": "1" }, null)).status, 401);
  assert.equal((await reg({ "x-coder-desktop-app": "1" }, { id: uid, email: "other@x.y" })).status, 403, "not in CODER_USERS");
  const ok = await reg({ "x-coder-desktop-app": "1" });
  assert.equal(ok.status, 200);
  const cred = (await ok.json()).credential;
  assert.ok(await L.desktopOk(env, bucket, uid, cred));
  assert.equal(await L.desktopOk(env, bucket, "user-someone-else-000", cred), false, "another account's");
  assert.equal(await L.desktopOk(env, bucket, uid, INSTALL + ".forged-forged-forged-forged"), false);
  // Ended for the account (its install off the list): refused.
  await bucket.put("coder/" + uid + "/desktop-installs.json", "[]");
  assert.equal(await L.desktopOk(env, bucket, uid, cred), false);
});

test("LM2 /api/coder/model for a local chat: sign-in, CODER_USERS, the desktop credential, a local chat of this account, no Origin, Coder's models, the daily limit; the key never in the answer", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket, { CODER_LOCAL_CALLS_DAY: "2" });
  const cred = await registered(env), chat = await localChat(bucket);
  let sent = null;
  const fetchFn = async (url, init) => { sent = { url, init }; return new Response(JSON.stringify(say("hi")), { status: 200, headers: { "content-type": "application/json" } }); };
  const go = (req, user) => L.handleLocalModel(req, env, deps(user), { fetchFn });
  assert.equal((await go(modelReq(cred, chat), null)).status, 401);
  assert.equal((await go(modelReq(cred, chat), { id: uid, email: "nope@x.y" })).status, 403);
  assert.equal((await go(modelReq("", chat))).status, 403, "a plain browser's token alone");
  assert.equal((await go(modelReq(cred, chat, { origin: "https://gofarther.dev" }))).status, 403, "a page");
  await bucket.put("coder/" + uid + "/cloud-chat1/meta.json", JSON.stringify({ id: "cloud-chat1", repo: "a/b" }));
  assert.equal((await go(modelReq(cred, "cloud-chat1"))).status, 403, "a cloud chat");
  const bad = new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": chat }, body: JSON.stringify({ model: "gpt-9" }) });
  assert.equal((await go(bad)).status, 403, "not one of Coder's models");
  const r = await go(modelReq(cred, chat));
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.equal(text.includes(KEY), false);
  for (const [, v] of r.headers) assert.equal(v.includes(KEY), false);
  assert.equal(sent.init.headers.authorization, "Bearer " + KEY, "the key is added on the server");
  assert.match(JSON.parse(new TextDecoder().decode(sent.init.body)).prompt_cache_key, /^coder-[0-9a-f]{32}$/); // (sent on as bytes since 2026-12-18)
  assert.equal((await go(modelReq(cred, chat))).status, 200);
  const over = await go(modelReq(cred, chat));
  assert.equal(over.status, 429, "the day's limit");
  assert.equal((await over.text()).includes(KEY), false);
  // The agent takes it as it is: one call, no retry, and the line in the chat says why (2026-12-24: the turn seemed to hang).
  let calls = 0; const waits = [];
  const send = coderSend({}, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, wait: async (ms) => { waits.push(ms); }, fetchFn: async () => { calls++; return go(modelReq(cred, chat)); } });
  const failed = await send({ model: "grok-4.5", messages: [{ role: "user", content: "hi" }], tools: [], onRetry: () => {} }).then(() => null, (e) => e);
  assert.equal(calls, 1); assert.deepEqual(waits, []);
  assert.equal(apiErrorText(failed), "You have used today's local AI calls. Try again tomorrow.");
  assert.match(apiErrorText(Object.assign(new Error("AI call failed: 429 slow down"), { status: 429 })), /temporary capacity issue/, "any other 429 as before");
});

test("LM3 a local chat's record on the server: made where: local in Manual, listed with its computer, saved after a turn, and nothing of Coder's machine for it", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket, { GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "y", GITHUB_APP_SLUG: "z" });
  let boxed = 0;
  const go = (path, init = {}) => R.handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me, container: () => ({ fetch: async () => { boxed++; return Response.json({ ok: true }); } }) });
  assert.equal((await go("projects", { method: "POST", body: JSON.stringify({ where: "local", folder: "" }) })).status, 400);
  const made = await (await go("projects", { method: "POST", body: JSON.stringify({ where: "local", folder: "/Users/ana/shop", computer: "Ana's MacBook", computerId: INSTALL }) })).json();
  const p = made.project;
  assert.equal(p.where, "local"); assert.equal(p.mode, "default"); assert.equal(p.computer, "Ana's MacBook"); assert.equal(p.folder, "/Users/ana/shop"); assert.equal(p.repo, "");
  const list = await (await go("projects")).json();
  assert.equal(list.projects.find((x) => x.id === p.id).where, "local");
  for (const a of ["message", "stream", "state", "stop", "answer", "branches", "env"]) {
    const r = await go("projects/" + p.id + "/" + a, { method: a === "state" || a === "branches" ? "GET" : "POST", body: a === "state" || a === "branches" ? undefined : "{}" });
    assert.equal(r.status, 409, a);
    assert.match((await r.json()).error, /lives on Ana's MacBook/);
  }
  const setup = await (await go("projects/" + p.id + "/local-setup")).json();
  assert.ok(setup.toolsPage && setup.rules);
  const saved = await (await go("projects/" + p.id + "/local-save", { method: "POST", body: JSON.stringify({ events: [{ type: "user", text: "hi" }, { type: "done", text: "Done." }], messages: [{ role: "user", content: "hi" }], title: "hi" }) })).json();
  assert.equal(saved.project.turn, 1);
  const got = await (await go("projects/" + p.id)).json();
  assert.deepEqual(got.events.map((e) => e.type), ["user", "done"]);
  assert.equal(got.messages.length, 1);
  assert.equal(boxed, 0, "no Coder machine was asked");
});

test("LM4 the runner: cloud-only features off, only the local paths, its model calls with the person's sign-in and the desktop credential, never a key", () => {
  assert.deepEqual({ ...RUN.LOCAL_OFF }, { room: false, sandbox: false, data: null, gitVia: false, modelVia: false, liveFetch: null });
  for (const p of ["/claim", "/push", "/gloopy/run", "/restore", "/network"]) assert.equal(RUN.LOCAL_PATHS.has(p), false, p);
  const v = RUN.localVia({ url: "https://gofarther.dev/api/coder/model", token: "tok", proof: "pf", desktop: "cred", chat: "local-abc1" });
  assert.deepEqual(v.headers, { authorization: "Bearer tok", "x-coder-proof": "pf", "x-coder-desktop": "cred", "x-coder-local-chat": "local-abc1" });
  assert.equal(RUN.localVia({ url: "https://evil.example/x", token: "t", desktop: "c", chat: "local-abc1" }), null);
  assert.equal(RUN.localVia({ url: "http://gofarther.dev/api/coder/model", token: "t", desktop: "c", chat: "local-abc1" }), null);
  assert.equal(RUN.localShell("darwin", { PATH: "/usr/bin" }).shell, "bash");
  assert.equal(RUN.localShell("win32", { ProgramFiles: "C:\\PF", PATH: "x" }, (p) => /bash\.exe$/.test(p)).shell, "bash");
  assert.equal(RUN.localShell("win32", { ProgramFiles: "C:\\PF", PATH: "x" }, () => false).shell, "powershell");
});

test("LM5 end to end: the desktop app's runner code starts the real agent in a temp folder; a stubbed model, through the real Worker route, drives a command there; Stop ends it", async () => {
  const bucket = mkBucket();
  const steps = [callTool("bash", { command: "echo made-by-coder > made.txt; pwd" }), say("Done.")];
  let n = 0;
  const env = mkEnv(bucket);
  await registered(env);
  const chat = await localChat(bucket, "local-e2e1");
  // (Auto mode's checker, on in local chats since 2026-12-02, goes through the same route: it allows the command.)
  // The Worker, on this computer only for the test (the real one is gofarther.dev): its local model route, xAI stubbed.
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const r = req.url === L.DESKTOP_PATH
      ? await L.handleDesktopRegister(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps())
      : await L.handleLocalModel(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps(), { fetchFn: async () => new Response(JSON.stringify(/safety checker of Coder's auto mode/.test(body) ? say('{"decision":"allow"}') : steps[Math.min(n++, 1)]), { status: 200, headers: { "content-type": "application/json" } }) });
    res.writeHead(r.status, { "content-type": "application/json" }); res.end(await r.text());
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const server = "http://127.0.0.1:" + srv.address().port;
  const { makeLocal } = require("../desktop/local.js");
  const { makeFolders } = require("../desktop/folders.js");
  const d = mkdtempSync(join(tmpdir(), "coder-e2e-")), home = mkdtempSync(join(tmpdir(), "coder-e2eh-")), folder = join(home, "My Shop");
  mkdirSync(folder); writeFileSync(join(folder, "README.md"), "shop");
  const folders = makeFolders({ file: join(d, "f.json"), home });
  folders.add(folder); folders.trust(folder);
  // (The install id is the one registered above, so its credential is on the account's list.)
  writeFileSync(join(d, "i.json"), JSON.stringify({ id: INSTALL }));
  const local2 = makeLocal({ server, script: join(here, "..", "container", "coder-local.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), computer: "Test", env: { ...process.env, CODER_LOCAL_TEST: "1", CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  try {
    assert.equal((await local2.signin({ token: "t", proof: "p" })).ok, true);
    const started = await local2.start({ chat, folder, token: "t", proof: "p" });
    assert.equal(started.ok, true);
    const t = await local2.call({ chat, method: "POST", path: "/turn", body: { project: chat, text: "make a file", messages: [], mode: "auto", rules: { allow: [] } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let i = 0; i < 300 && !(st && st.result); i++) { st = (await local2.call({ chat, method: "GET", path: "/state?project=" + chat + "&since=0" })).body; await new Promise((r) => setTimeout(r, 50)); }
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(0, 600));
    assert.equal(readFileSync(join(folder, "made.txt"), "utf8").trim(), "made-by-coder");
    const ran = st.events.find((e) => e.type === "result");
    assert.ok(ran.output.includes(folder), "the command ran in the folder");
    assert.ok(st.events.some((e) => e.type === "done" && e.text === "Done."));
    assert.equal(n, 2, "two model calls, both through the Worker route");
    assert.equal(JSON.stringify(st).includes(KEY), false);
  } finally {
    local2.stopAll();
    await new Promise((ok) => srv.close(ok));
  }
  assert.deepEqual(local2.running(), []);
  assert.ok(existsSync(join(folder, "README.md")), "the folder's own files are kept");
});

test("LM-limit: an account named in CODER_NO_DAY_LIMIT is counted and never stopped; any other one still is, the word everyone too", async () => {
  const bucket = mkBucket(), email = "me@x.y", fetchFn = async () => new Response(JSON.stringify(say("hi")), { status: 200, headers: { "content-type": "application/json" } });
  const times = async (list, n) => { const env = mkEnv(bucket, { CODER_LOCAL_CALLS_DAY: "2", CODER_USERS: email, CODER_NO_DAY_LIMIT: list }), cred = await registered(env), chat = await localChat(bucket), out = []; for (let i = 0; i < n; i++) out.push((await L.handleLocalModel(modelReq(cred, chat), env, deps({ id: uid, email: "Me@x.y" }), { fetchFn })).status); return out; };
  assert.deepEqual(await times("other@x.y, me@x.y", 5), [200, 200, 200, 200, 200]);
  assert.deepEqual(await times("everyone", 1), [429], "counted all the while"); assert.deepEqual(await times("", 1), [429]);
});
