// PRIVATE CHATS (owner-approved, 2026-12-19; container/coder-private.mjs). Claude Code's CLAUDE_CODE_SKIP_PROMPT_HISTORY:
// "Set to `1` to skip writing prompt history and session transcripts to disk". The new-chat screen's switch
// "Private: don't save this chat" (off by default) starts a chat that:
//   PC1 has an id of its own ("priv-" + 16), a record made for one request only, and a temporary folder name;
//   PC2 gets its AI calls answered with no record on the server, and nothing of it is written to the bucket;
//   PC3 is answered only its turn's setup and its connectors' list by the chat route; every save, rename, share, goal, btw,
//       archive and the rest is refused (409) and writes nothing;
//   PC4 uses the account's connectors with nothing of the chat kept (privateView); a connector's question is refused;
//   PC5 gets no pages or pull requests through the local env route, and nothing is written there either;
//   PC6 on the computer: no transcript, no file under the project's lasting folder, its working files in a temporary folder
//       deleted on close, auto memory off; a normal chat next to it is unchanged;
//   PC7 the page: the switch (off by default, its note), the chip, nothing to the server, gone after a reload; screenshots;
//   PC8 normal local chats are unchanged: a record is still needed for their AI calls and is still saved.
// No paid model call: the model is stubbed everywhere.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, existsSync, writeFileSync, readdirSync, rmSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import * as P from "../container/coder-private.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import * as E from "../src/coder-envapi.mjs";
import * as RUN from "../container/coder-local.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const KEY = "xai-SECRET-key-never-shown-123";
const uid = "user-1234567890abcdef";
const INSTALL = "0123456789abcdef0123456789abcdef";
const PRIV = "priv-0a1b2c3d4e5f6g7h";
const mkBucket = () => { const m = new Map(), writes = []; return { m, writes, async get(k) { return m.has(k) ? { text: async () => m.get(k), etag: "e" } : null; }, async put(k, v) { writes.push(k); m.set(k, typeof v === "string" ? v : String(v)); return { etag: "e" }; }, async delete(k) { writes.push("DELETE " + k); m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket, more = {}) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: KEY, CODER_BUCKET: bucket, ...more });
const me = { id: uid, email: "me@x.y" };
const deps = () => ({ authUser: async () => me, coderAllowed: R.coderAllowed });
const say = (text) => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }] });
async function registered(env) {
  const r = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's MacBook" }) }), env, deps());
  return (await r.json()).credential;
}
/** Every key written since `from` that names the chat. */
const chatWrites = (bucket, chat, from = 0) => bucket.writes.slice(from).filter((k) => k.includes(chat));

// ── PC1 ──────────────────────────────────────────────────────────────────────
test("PC1 a private chat's id, its record for one request, its temporary folder; no other chat's id looks like one", () => {
  assert.ok(P.isPrivateChat(PRIV));
  for (const id of ["priv-abcd1234", "local-0a1b2c3d", "priv-0A1B2C3D4E5F6G7H", "priv-0a1b2c3d4e5f6g7h8", "", null]) assert.equal(P.isPrivateChat(id), false, String(id));
  // (The server's own ids end in 8 random characters, even for a repository named "priv": never 16.)
  assert.equal(P.isPrivateChat(R.projectIdFor("priv")), false);
  assert.equal(P.isPrivateChat(R.projectIdFor("local")), false);
  const m = P.privateMeta(PRIV, { folder: "/Users/ana/shop", computerId: INSTALL });
  assert.deepEqual([m.id, m.where, m.private, m.folder, m.computerId], [PRIV, "local", true, "/Users/ana/shop", INSTALL]);
  assert.equal(P.privateMeta(PRIV, { computerId: "nope" }).computerId, undefined, "only an install id");
  assert.equal(RUN.privateDirFor("/tmp", PRIV), join("/tmp", "coder-private-" + PRIV));
  assert.equal(RUN.privateDirFor("/tmp", "local-abc12345"), "", "never for another chat");
  // (The desktop app's copy of the pattern is the same.)
  const D = require("../desktop/local.js");
  assert.equal(D.PRIVATE_CHAT.source, P.PRIVATE_CHAT.source);
  assert.match(readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), new RegExp("const PRIVATE_CHAT = /" + P.PRIVATE_CHAT.source.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&") + "/;"));
  assert.match(readFileSync(new URL("../desktop/remote.js", import.meta.url), "utf8"), /\/\^priv-\[a-z0-9\]\{16\}\$\//);
});

// ── PC2 ──────────────────────────────────────────────────────────────────────
test("PC2 the AI call of a private chat is answered with no record on the server, and nothing of the chat reaches the bucket", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  const cred = await registered(env);
  const from = bucket.writes.length;
  let sent = 0;
  const fetchFn = async () => { sent++; return new Response(JSON.stringify(say("hi")), { status: 200, headers: { "content-type": "application/json" } }); };
  const req = (chat) => new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": chat, "content-type": "application/json" }, body: JSON.stringify({ model: "grok-4.7", input: [{ role: "user", content: "my secret plan" }] }) });
  const r = await L.handleLocalModel(req(PRIV), env, deps(), { fetchFn });
  assert.equal(r.status, 200);
  assert.equal(sent, 1, "the message still goes to the AI");
  assert.deepEqual(chatWrites(bucket, PRIV, from), [], "nothing under the chat");
  // (The only write is the account's count of the day's calls, which holds no words: as for every local chat.)
  assert.deepEqual(bucket.writes.slice(from).map((k) => k.replace(/\d{4}-\d{2}-\d{2}/, "DAY")), ["coder/" + uid + "/local-calls/DAY.json"]);
  for (const k of bucket.m.keys()) assert.equal(bucket.m.get(k).includes("my secret plan"), false, k);
  // (Still the desktop app's only: no credential, no answer.)
  const noCred = new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", "x-coder-local-chat": PRIV }, body: "{}" });
  assert.equal((await L.handleLocalModel(noCred, env, deps(), { fetchFn })).status, 403);
});

// ── PC3 ──────────────────────────────────────────────────────────────────────
test("PC3 the chat route: a private chat's turn setup and connectors' list are answered; every save and change is refused, and nothing is written", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  await bucket.put("coder/" + uid + "/settings.json", JSON.stringify({ prefs: {} }));
  let boxed = 0;
  const go = (p, init = {}) => R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me, container: () => ({ fetch: async () => { boxed++; return Response.json({ ok: true }); } }) });
  const from = bucket.writes.length;
  const s = await go("projects/" + PRIV + "/local-setup?pfolder=" + encodeURIComponent("/Users/ana/shop") + "&pcid=" + INSTALL);
  assert.equal(s.status, 200, await s.clone().text());
  const sj = await s.json();
  assert.ok(sj.ok && sj.rules && sj.account, "the account's setup");
  const c = await go("projects/" + PRIV + "/connectors");
  assert.equal(c.status, 200);
  assert.deepEqual((await c.json()).connectors, []);
  for (const [p, init] of [
    ["projects/" + PRIV, {}], ["projects/" + PRIV + "/local-save", { method: "POST", body: JSON.stringify({ events: [{ type: "user", text: "my secret plan" }], messages: [{ role: "user", content: "my secret plan" }] }) }],
    ["projects/" + PRIV, { method: "POST", body: JSON.stringify({ title: "x" }) }], ["projects/" + PRIV, { method: "DELETE" }],
    ["projects/" + PRIV + "/share", { method: "POST", body: JSON.stringify({ visibility: "public" }) }], ["projects/" + PRIV + "/archive", { method: "POST", body: JSON.stringify({ archived: true }) }],
    ["projects/" + PRIV + "/goal", { method: "POST", body: JSON.stringify({ condition: "done" }) }], ["projects/" + PRIV + "/btw", { method: "POST", body: JSON.stringify({ question: "q" }) }],
    ["projects/" + PRIV + "/connectors", { method: "POST", body: JSON.stringify({ off: [] }) }], ["projects/" + PRIV + "/message", { method: "POST", body: JSON.stringify({ text: "hi" }) }],
  ]) {
    const r = await go(p, init);
    assert.equal(r.status, 409, (init.method || "GET") + " " + p);
    assert.equal((await r.json()).error, P.PRIVATE_NOT_KEPT);
  }
  // (The only write is the account's sign-in record that every request of the page keeps up to date: no chat in it.)
  assert.deepEqual(bucket.writes.slice(from).filter((k) => !k.startsWith("coder/people/")), [], "nothing else was written");
  for (const k of bucket.writes.slice(from)) assert.equal(bucket.m.get(k).includes(PRIV) || bucket.m.get(k).includes("my secret plan"), false, k);
  assert.equal(boxed, 0, "no machine");
  // (A private chat is never in the account's list.)
  const list = await (await go("projects")).json();
  assert.equal(list.projects.some((x) => x.id === PRIV), false);
});

// ── PC4 ──────────────────────────────────────────────────────────────────────
test("PC4 connectors in a private chat: the account's, with nothing of the chat kept; its tool map made for each call; a question refused", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  const cred = await registered(env);
  await bucket.put("connectors/" + uid + ".json", JSON.stringify([{ id: "c1", name: "Notes", url: "https://notes.example/mcp", status: "ok", tools: [{ name: "search", description: "Search notes", inputSchema: { type: "object" }, readOnly: true }] }]));
  const view = L.privateView(bucket, uid, PRIV);
  const from = bucket.writes.length;
  await view.put("coder/" + uid + "/" + PRIV + "/mcp.json", "{}");
  await view.put("coder/" + uid + "/" + PRIV + "/elicit/e1.json", "{}");
  assert.deepEqual(bucket.writes.slice(from), [], "the chat's own files are never written");
  const map = JSON.parse(await (await view.get("coder/" + uid + "/" + PRIV + "/mcp.json")).text());
  assert.equal(map.turn, L.LOCAL_MCP_TURN);
  assert.ok(Object.values(map.map).some((x) => x && x.id === "c1" && x.tool === "search"), JSON.stringify(map));
  assert.equal(await view.get("coder/" + uid + "/" + PRIV + "/meta.json"), null);
  assert.ok(await view.get("connectors/" + uid + ".json"), "the account's own files as they are");
  await view.put("coder/" + uid + "/other.json", "{}");
  assert.deepEqual(bucket.writes.slice(from), ["coder/" + uid + "/other.json"], "an account write goes through");
  const mcp = (body) => L.handleLocalMcp(new Request("https://gofarther.dev/api/coder/mcp", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": PRIV, "content-type": "application/json" }, body: JSON.stringify(body) }), env, deps(), { fetchFn: async () => new Response("{}", { status: 500 }) });
  const at = bucket.writes.length;
  const list = await (await mcp({ list: true })).json();
  assert.ok(Array.isArray(list.connectors) && list.connectors.length === 1, JSON.stringify(list).slice(0, 300));
  assert.deepEqual(chatWrites(bucket, PRIV, at), [], "the tool map is not kept");
  const ans = await mcp({ answer: { id: "e1", action: "accept" } });
  assert.equal(ans.status, 400);
  assert.equal((await ans.json()).error.message, L.PRIVATE_NO_ASK);
  assert.deepEqual(chatWrites(bucket, PRIV, at), []);
});

// ── PC5 ──────────────────────────────────────────────────────────────────────
test("PC5 the local env route: no pages and no pull requests in a private chat, and nothing of it is written", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  const cred = await registered(env);
  const from = bucket.writes.length;
  const call = (body) => E.handleLocalEnv(new Request("https://gofarther.dev/api/coder/env", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": PRIV, "content-type": "application/json" }, body: JSON.stringify(body) }), env, deps());
  for (const action of E.PRIVATE_ENV_REFUSED) {
    const j = await (await call({ action, title: "My page", html: "<p>secret</p>" })).json();
    assert.match(String(j.error), /not available in a private chat/, action);
  }
  assert.deepEqual(chatWrites(bucket, PRIV, from), []);
  // (What needs nothing of the chat still answers: GitHub's status.)
  assert.equal((await (await call({ action: "gh_status" })).json()).connected, false);
});

// ── PC6 ──────────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ENV = { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" };
const sayC = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callC = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const isChecker = (req) => /safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []));
const told = (req) => (req.messages || []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
/** Every file under `dir`, as paths from it. */
function filesUnder(dir) {
  const out = [];
  const walk = (d, rel) => { let l = []; try { l = readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of l) { if (e.isDirectory()) walk(join(d, e.name), rel + e.name + "/"); else out.push(rel + e.name); } };
  walk(dir, "");
  return out;
}
async function oneTurn(chat, c, tmp, text = "write a note") {
  const sent = [];
  let n = 0;
  const send = async (req) => { if (isChecker(req)) return sayC('{"decision":"allow"}'); sent.push(req); n++; return n === 1 ? callC("todo_write", { todos: [{ content: "Read the cart", status: "in_progress", activeForm: "Reading the cart" }] }) : n === 2 ? callC("write", { file_path: join(c.proj, "note.txt"), content: "hello\n" }, "c2") : sayC("Done: the note is written."); };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: ENV, platform: "linux", chat, tmp });
  // (The project's memory, as a normal chat would load it.)
  mkdirSync(join(r.roots.memRoot, "memory"), { recursive: true });
  writeFileSync(join(r.roots.memRoot, "memory", "MEMORY.md"), "- The owner's dog is called ZEBRA-MEMORY-42.\n");
  const t = await r.call("POST", "/turn", { project: chat, text, messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 800 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + chat + "&since=0")).body; await sleep(25); }
  assert.ok(st && st.result, "the turn ended");
  return { r, st, sent };
}
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pc1219-")));
  const home = join(top, "home"), proj = join(top, "proj"), tmp = join(top, "tmp");
  for (const d of [join(home, ".coder"), proj, tmp]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "cart.js"), "export const total = 1;\n");
  return { top, home, proj, tmp, done: () => rmSync(top, { recursive: true, force: true }) };
}
test("PC6 on the computer: a private chat writes no transcript and nothing under the chat data folders; its working files go in a temporary folder deleted on close; auto memory is off; a normal chat is unchanged", async () => {
  const c = computer();
  try {
    // A NORMAL CHAT FIRST: its transcript and working files in the project's lasting folder, its memory loaded.
    const n = await oneTurn("local-norm1234", c, c.tmp);
    const lasting = n.r.roots.memRoot;
    await n.r.close();
    const normal = filesUnder(lasting);
    assert.ok(normal.some((f) => f.startsWith("local-norm1234.")), "a normal chat's working files in the lasting folder: " + normal.join(", "));
    assert.ok(normal.some((f) => f.startsWith("checkpoints/local-norm1234/")), "and its undo snapshots");
    assert.match(told(n.sent[0]), /ZEBRA-MEMORY-42/, "a normal chat loads the project's memory");
    assert.equal(readFileSync(join(c.proj, "note.txt"), "utf8"), "hello\n");
    rmSync(join(c.proj, "note.txt"));
    // THE PRIVATE CHAT.
    const before = filesUnder(c.home);
    const p = await oneTurn(PRIV, c, c.tmp, "write my private diary note");
    assert.equal(p.st.result.status, "done", JSON.stringify(p.st.events).slice(0, 400));
    assert.equal(readFileSync(join(c.proj, "note.txt"), "utf8"), "hello\n", "it did its work");
    assert.equal(p.r.private, true);
    const dir = RUN.privateDirFor(c.tmp, PRIV);
    assert.equal(p.r.work.memRoot, dir, "its working folder is the temporary one");
    assert.ok(existsSync(dir), "the temporary folder while it is open");
    const inTmp = filesUnder(dir);
    assert.equal(inTmp.some((f) => /transcript|\.jsonl$/.test(f)), false, "no transcript even there: " + inTmp.join(", "));
    const after = filesUnder(c.home);
    assert.deepEqual(after.filter((f) => f.includes(PRIV)), [], "nothing named for the chat under the person's home (~/.coder)");
    assert.deepEqual(after.filter((f) => !before.includes(f)), [], "and no new file at all there");
    for (const f of after) assert.equal(readFileSync(join(c.home, f), "utf8").includes("private diary"), false, f + " holds none of its words");
    assert.doesNotMatch(told(p.sent[0]), /ZEBRA-MEMORY-42/, "auto memory is off in a private chat");
    // (THE ACTIVITY LOG, ~/.coder/activity.jsonl: the normal chat's steps are there; none of the private chat's, not even its id.)
    const act = join(c.home, ".coder", "activity.jsonl");
    assert.ok(existsSync(act) && readFileSync(act, "utf8").includes("local-norm1234"), "a normal chat's steps are in the Activity log");
    assert.equal(readFileSync(act, "utf8").includes(PRIV), false, "a private chat is not in the Activity log");
    // (Rewind's undo snapshots, while it is open, are in the temporary folder too.)
    const cps = await p.r.call("GET", "/checkpoints?project=" + PRIV);
    assert.equal(cps.status, 200);
    await p.r.close();
    assert.equal(existsSync(dir), false, "deleted on close");
    assert.deepEqual(filesUnder(c.home).filter((f) => f.includes(PRIV)), []);
  } finally { c.done(); }
});
test("PC6a no transcript for a private chat: the agent is given neither the transcript writer nor its file (server.mjs)", () => {
  const SRV = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(SRV, /\.\.\.\(gloopy \|\| isPrivateChat\(project\) \? \{\} : \{ transcriptFile: transcriptFileFor\(memRoot, project\) \}\),/);
  assert.match(SRV, /\.\.\.\(gloopy \|\| isPrivateChat\(project\) \? \{\} : \{ transcript: \(convo, o = \{\}\) =>/);
  assert.equal((SRV.match(/transcript: \(convo, o = \{\}\) =>/g) || []).length, 1, "the only transcript writer");
});
test("PC6b dropPrivateDir deletes only a private chat's own temporary folder", () => {
  const top = mkdtempSync(join(tmpdir(), "pc1219b-"));
  try {
    const mine = join(top, "coder-private-" + PRIV), other = join(top, "coder-private-local-abc12345"), any = join(top, "keep");
    for (const d of [mine, other, any]) { mkdirSync(d); writeFileSync(join(d, "x"), "1"); }
    assert.equal(RUN.dropPrivateDir(mine), true);
    assert.equal(existsSync(mine), false);
    assert.equal(RUN.dropPrivateDir(other), false);
    assert.equal(RUN.dropPrivateDir(any), false);
    assert.equal(RUN.dropPrivateDir(top), false);
    assert.ok(existsSync(other) && existsSync(any));
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── PC8 ──────────────────────────────────────────────────────────────────────
test("PC8 normal local chats are unchanged: their AI calls still need their record, and their record and saves are kept", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  const cred = await registered(env);
  const fetchFn = async () => new Response(JSON.stringify(say("hi")), { status: 200, headers: { "content-type": "application/json" } });
  const req = (chat) => new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": chat, "content-type": "application/json" }, body: JSON.stringify({ model: "grok-4.7", input: [] }) });
  assert.equal((await L.handleLocalModel(req("local-nope1234"), env, deps(), { fetchFn })).status, 403, "no record, no call");
  const go = (p, init = {}) => R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me, container: () => ({ fetch: async () => Response.json({ ok: true }) }) });
  const made = await (await go("projects", { method: "POST", body: JSON.stringify({ where: "local", folder: "/Users/ana/shop", computer: "Ana's MacBook", computerId: INSTALL }) })).json();
  assert.ok(made.project && !P.isPrivateChat(made.project.id) && !made.project.private);
  assert.equal((await L.handleLocalModel(req(made.project.id), env, deps(), { fetchFn })).status, 200);
  const s = await go("projects/" + made.project.id + "/local-save", { method: "POST", body: JSON.stringify({ events: [{ type: "user", text: "hello" }], messages: [{ role: "user", content: "hello" }], title: "hello" }) });
  assert.equal(s.status, 200);
  assert.ok(bucket.m.has("coder/" + uid + "/" + made.project.id + "/events.json"));
  assert.ok(bucket.m.has("coder/" + uid + "/" + made.project.id + "/messages.json"));
});

// ── PC7 ──────────────────────────────────────────────────────────────────────
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
test("PC7 the page: the switch is a switch, off by default, with its one-line note; the chip; a private chat is never sent to Remote Control or the voice", () => {
  assert.match(PAGE, /<label class="cd-nl-private"><input type="checkbox" class="cd-switch" role="switch" id="cdNlPrivate"' \+ \(S\.nlPrivate \? ' checked' : ''\) \+ '><span><b>Private: don’t save this chat<\/b>/);
  assert.match(PAGE, /const PRIVATE_NOTE = 'Not saved on this computer or on Go Farther’s servers\. Messages still go to the AI to get answers\.';/);
  assert.equal(/nlPrivate: true/.test(PAGE), false, "never on by default");
  assert.match(PAGE, /if \(opened\(\)\) S\.nlPrivate = false;/, "off again once the chat is started; one that couldn't be made keeps it on (start-github-1222, SG7)");
  assert.match(PAGE, /'<span class="cd-priv-chip" id="cdPrivChip"/);
  assert.match(PAGE, /localHere\(p\) && !isPrivate\(p\) \? '<label class="cd-rc-sw-wrap"/, "no Remote Control switch on it");
  assert.match(PAGE, /if \(want && isPrivateId\(id\)\) \{ note\('Remote Control is not available in a private chat/);
  assert.match(PAGE, /const vmChats = \(\) => \(S\.projects \|\| \[\]\)\.filter\(\(x\) => x && x\.where === 'local' && !x\.archived && !isPrivateId\(x\.id\)\);/);
  for (const c of [".cd-nl-private {", ".cd-priv-chip {"]) assert.ok(CSS.includes(c), c);
  // (No white card: neither has a border or a white background.)
  for (const line of CSS.split("\n").filter((l) => /\.cd-nl-private \{|\.cd-priv-chip \{/.test(l))) assert.doesNotMatch(line, /border:|background: #fff/);
});

let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PRIVATE_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const SHOP = "/Users/ana/projects/shop";
const BRIDGE = `(() => { window.__calls = []; try { window.__calls = JSON.parse(sessionStorage.getItem('__calls') || '[]'); } catch (e) { /* about:blank */ } let ev = [];
  const log = (x) => { window.__calls.push(x); try { sessionStorage.setItem('__calls', JSON.stringify(window.__calls)); } catch (e) { /* about:blank */ } };
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${INSTALL}', platform: 'darwin' }), recent: async () => [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    scratch: async () => ({ path: '${SHOP}' }),
    signin: async () => ({ ok: true, computerId: '${INSTALL}' }), start: async (o) => { log(['start', o.chat]); return { ok: true }; }, stop: async (o) => { log(['stop', o.chat]); return { ok: true, stopped: true }; },
    dropPrivate: async () => { log(['dropPrivate']); return 0; },
    call: async (o) => { log([o.method, o.path.split('?')[0], o.chat]);
      if (o.path === '/turn') { ev = [{ at: Date.now(), type: 'user', text: o.body.shown || o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state') && /[?&]files=1/.test(o.path)) return { status: 200, body: { ok: true, files: [] } };
      if (o.path.startsWith('/state')) { if (ev.length === 1) ev.push({ at: Date.now(), type: 'done', text: 'The cart total adds shipping twice; fixed in cart.js.' });
        return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [{ role: 'user', content: 'fix the cart' }, { role: 'assistant', content: 'The cart total adds shipping twice; fixed in cart.js.' }] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
async function site(browser, scale = 1) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: scale });
  await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname, u.search, req.postData() || ""]);
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (/^\/api\/coder\/projects\/priv-[a-z0-9]{16}\/local-setup$/.test(u.pathname)) return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", account: { hooks: [], prefs: {} } });
      if (/^\/api\/coder\/projects\/priv-/.test(u.pathname)) return j({ error: "This is a private chat: nothing of it is kept on Go Farther's servers.", private: true }, 409);
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] } };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdNlIn", { timeout: 15000 });
  return { ctx, p, errors, api };
}

test("PC7b browser: the switch starts off; a private chat runs with nothing sent to save it, shows its chip, stays in the list while open, and is gone after a reload; screenshots", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, 1);
    await p.waitForSelector("#cdNlPrivate");
    assert.equal(await p.isChecked("#cdNlPrivate"), false, "off by default");
    assert.match(await p.textContent(".cd-nl-private"), /Private: don’t save this chat\s*Not saved on this computer or on Go Farther’s servers\. Messages still go to the AI to get answers\./);
    await p.click('.cd-nl-private');
    assert.equal(await p.isChecked("#cdNlPrivate"), true);
    await p.fill("#cdNlIn", "Fix the cart total");
    if (SHOTS) { await p.mouse.move(5, 5); await p.screenshot({ path: path.join(SHOTS, "private-new-chat-switch.png") }); }
    await p.keyboard.press("Enter");
    await p.waitForSelector("#cdPrivChip");
    await p.waitForFunction(() => document.body.textContent.includes("fixed in cart.js"));
    await p.waitForTimeout(500);
    const id = await p.evaluate(() => (window.__calls.find((c) => c[0] === "start") || [])[1]);
    assert.match(String(id), /^priv-[a-z0-9]{16}$/);
    assert.equal(api.some(([m, u]) => m === "POST" && u === "/api/coder/projects"), false, "no record made on the server");
    assert.equal(api.some(([, u]) => u.endsWith("/local-save")), false, "no save sent");
    assert.deepEqual(api.filter(([, u]) => u.includes(id)).map(([m, u]) => m + " " + u.replace(id, "ID")), ["GET /api/coder/projects/ID/local-setup"], "only its turn's setup");
    const setup = api.find(([, u]) => u.includes(id));
    assert.match(setup[2], /pfolder=%2FUsers%2Fana%2Fprojects%2Fshop&pcid=0123456789abcdef0123456789abcdef/);
    assert.equal(await p.$("#cdShare"), null, "no Share");
    assert.equal(await p.$("#cdRcToggle"), null, "no Remote Control");
    assert.ok(await p.$('.gf-item[data-chat="' + id + '"]'), "in the list while it is open");
    for (const t of await p.$$eval("#cdPrivChip", (x) => x.map((e) => e.textContent))) assert.equal(t, "Private");
    if (SHOTS) { await p.mouse.move(5, 5); await p.screenshot({ path: path.join(SHOTS, "private-chat-chip.png") }); }
    // RELOAD: the page held it in memory only; it is gone, and the desktop app is asked to end any private chat left.
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdNlIn", { timeout: 15000 });
    assert.equal(await p.isChecked("#cdNlPrivate"), false, "off again");
    assert.equal(await p.$('.gf-item[data-chat="' + id + '"]'), null, "gone after a reload");
    assert.ok(await p.evaluate(() => window.__calls.filter((c) => c[0] === "dropPrivate").length >= 2), "dropPrivate at each load");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PC7c browser: deleting a private chat forgets it and ends its runner, with nothing sent to the server; it has no Pin", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, 1);
    await p.click(".cd-nl-private");
    await p.fill("#cdNlIn", "Fix the cart total");
    await p.keyboard.press("Enter");
    await p.waitForSelector("#cdPrivChip");
    await p.waitForFunction(() => document.body.textContent.includes("fixed in cart.js"));
    const id = await p.evaluate(() => (window.__calls.find((c) => c[0] === "start") || [])[1]);
    await p.waitForTimeout(400);
    const before = api.length;
    await p.evaluate((id) => document.querySelector('[data-rowmenu="' + id + '"]').click(), id);
    await p.waitForSelector('[data-delete="' + id + '"]');
    assert.equal(await p.$('[data-pin="' + id + '"]'), null, "no Pin (pins are kept on this computer)");
    await p.evaluate((id) => document.querySelector('[data-delete="' + id + '"]').click(), id);
    await p.click(".cd-sure-yes");
    await p.waitForFunction((id) => !document.querySelector('.gf-item[data-chat="' + id + '"]'), id);
    assert.ok(await p.evaluate((id) => window.__calls.some((c) => c[0] === "stop" && c[1] === id), id), "its runner ended");
    assert.equal(api.slice(before).some(([, u]) => u.includes(id)), false, "nothing sent to the server");
    assert.ok(await p.$("#cdNlIn"), "back to a new chat");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PC9 browser: plan mode turned on by hand, half a message and the sign-in ending leave nothing of a private chat in the browser's storage (2026-12-22)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, 1);
    await p.click(".cd-nl-private"); await p.fill("#cdNlIn", "Fix the cart total"); await p.keyboard.press("Enter");
    await p.waitForSelector("#cdPrivChip"); await p.waitForFunction(() => document.body.textContent.includes("fixed in cart.js"));
    await p.evaluate(() => { document.querySelector("#cdPlanSw").click(); document.querySelector('[data-mdd="cdPlanSw"][data-sw="plan"]').click(); });
    await p.waitForFunction(() => document.querySelector("#cdPlanSw").dataset.cur === "plan"); await p.waitForTimeout(300);
    await p.fill("#cdIn", "SECRETWORDS half typed");
    await p.evaluate(() => { window.CoderView._state.draft = "SECRETWORDS half typed"; window.__ended = 0; window.Auth.accessToken = async () => null; window.Auth.end = () => { window.__ended++; }; });
    await p.click("#cdSideSchedule"); await p.waitForFunction(() => window.__ended > 0, null, { timeout: 10000 });
    const left = await p.evaluate(() => [localStorage, sessionStorage].flatMap((s) => Object.keys(s).filter((k) => k !== "__calls").map((k) => k + "=" + s.getItem(k))).filter((x) => /priv-[a-z0-9]{16}|SECRETWORDS/.test(x)));
    assert.deepEqual(left, []); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
