// WHETHER A CHAT IS WORKING, for the desktop app's question before it quits (2026-12-22): server.mjs workingOf, and a real chat's runner
// with a scripted model through desktop/local.js working(): a turn, a command left in the background, an approval waited for, idle, and
// a runner that answers nobody. No paid call.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import { workingOf, HELPERS, JOBS, LATE_CARDS } from "../container/server.mjs";

const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);

test("QW1 who counts: a turn, a background command, a helper, a workflow; not one that only waits for the person", () => {
  const p = "local-qw", cards = (...a) => new Set(a), turn = (o) => ({ running: true, result: null, ...o }), helper = (k, kind = "agent") => HELPERS.set(k, { key: k, project: p, kind, end: null });
  try {
    assert.equal(workingOf(p, null), false); assert.equal(workingOf(p, turn({ running: false })), false); assert.equal(workingOf(p, turn({ result: {} })), false);
    assert.equal(workingOf(p, turn()), true); assert.equal(workingOf(p, turn({ askingAll: cards("a") })), false, "waiting for an approval");
    helper("h1"); assert.equal(workingOf(p, null), true); assert.equal(workingOf("local-other", null), false);
    assert.equal(workingOf(p, turn({ askingAll: cards("a") })), true, "one waits, the other works");
    assert.equal(workingOf(p, turn({ settling: true, askingAll: cards("a") })), false, "the answer is given, the helper waits for an approval");
    LATE_CARDS.set(p, new Map([["late", {}]])); assert.equal(workingOf(p, null), false, "and after the turn");
    helper("h2", "workflow"); assert.equal(workingOf(p, null), true); HELPERS.clear(); LATE_CARDS.clear();
    JOBS.set("j1", { id: "j1", project: p, end: null, command: "x" }); assert.equal(workingOf(p, turn({ askingAll: cards("a") })), true, "a command in the background");
  } finally { HELPERS.clear(); LATE_CARDS.clear(); JOBS.delete("j1"); }
});

test("QW2 a real runner says so, and one that doesn't answer is taken as its last answer said", { timeout: 120_000, skip: process.platform === "win32" && "bash" }, async () => {
  const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef", m = new Map(), chat = "local-qwreal";
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-test-key-000", CODER_BUCKET: bucket }, deps = { authUser: async () => ({ id: uid, email: "me@x.y" }), coderAllowed: R.coderAllowed };
  let n = 0, hold = null; const say = (text) => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }] }), tool = (name, args) => ({ output: [{ type: "function_call", call_id: "c" + (++n), name, arguments: JSON.stringify(args) }] });
  const script = [say("Hello."), tool("bash", { command: "sleep 60", description: "Wait", run_in_background: true }), say("It runs."), tool("bash", { command: "touch asked.txt", description: "Make a file" }), say("Done.")];
  const srv = http.createServer(async (q, a) => {
    let body = ""; for await (const c of q) body += c; const rq = new Request("http://x" + q.url, { method: "POST", headers: q.headers, body });
    const r = q.url === L.DESKTOP_PATH ? await L.handleDesktopRegister(rq, env, deps) : await L.handleLocalModel(rq, env, deps, { fetchFn: async () => { if (hold) await hold; return new Response(JSON.stringify(script.shift() || say("Done.")), { status: 200, headers: { "content-type": "application/json" } }); } });
    a.writeHead(r.status, { "content-type": "application/json" }); a.end(await r.text());
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  await bucket.put("coder/" + uid + "/" + chat + "/meta.json", JSON.stringify(L.localChatMeta(chat, { folder: "/x", computer: "Test", computerId: INSTALL })));
  const { makeLocal } = require("../desktop/local.js"), { makeFolders } = require("../desktop/folders.js"), d = mkdtempSync(join(tmpdir(), "coder-qw-")), home = join(d, "home"), folder = join(home, "proj"); mkdirSync(folder, { recursive: true });
  const folders = makeFolders({ file: join(d, "f.json"), home }); folders.add(folder); folders.trust(folder); writeFileSync(join(d, "i.json"), JSON.stringify({ id: INSTALL }));
  const local = makeLocal({ server: "http://127.0.0.1:" + srv.address().port, script: join(here, "..", "container", "coder-local.mjs"), folders, installFile: join(d, "i.json"), computer: "Test", env: { ...process.env, HOME: home, CODER_LOCAL_TEST: "1", CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  const call = (method, path, body) => local.call({ chat, method, path, body }), state = async () => (await call("GET", "/state?project=" + chat + "&since=0")).body || {};
  const turn = (text, mode) => call("POST", "/turn", { project: chat, messages: [], mode, text }), until = async (f, what) => { for (let i = 0; i < 200; i++) { const v = await f(); if (v) return v; await new Promise((ok) => setTimeout(ok, 150)); } throw new Error("waited for " + what); };
  try {
    await local.signin({ token: "t", proof: "p" }); assert.deepEqual(await local.working(), []); await local.start({ chat, folder, token: "t", proof: "p" }); assert.deepEqual(await local.working(), [], "open, idle");
    let go; hold = new Promise((ok) => { go = ok; }); await turn("Hi", "bypassPermissions"); assert.deepEqual(await local.working(), [chat], "a turn");
    // Its process stopped dead, as one that hangs: what it said last.
    const pid = (await import("node:child_process")).execFileSync("pgrep", ["-P", String(process.pid), "-f", "coder-local.mjs"]).toString().trim().split("\n")[0]; process.kill(Number(pid), "SIGSTOP");
    try { const t = Date.now(); assert.deepEqual(await local.working(300), [chat], "no answer"); assert.ok(Date.now() - t < 2000); } finally { process.kill(Number(pid), "SIGCONT"); }
    hold = null; go(); await until(async () => (await state()).result, "the answer"); assert.deepEqual(await local.working(), [], "answered");
    await turn("Run it in the background", "bypassPermissions"); await until(async () => { const s = await state(); return s.result && s.background.length; }, "the background command"); assert.deepEqual(await local.working(), [chat], "its command goes on");
    const id = (await state()).background[0].id; await call("POST", "/bgstop", { project: chat, id }); await until(async () => !(await state()).background.length, "it stopped"); assert.deepEqual(await local.working(), []);
    await turn("Make a file", "default"); await until(async () => (await state()).asking, "the approval"); assert.deepEqual(await local.working(), [], "only waiting for the person"); assert.deepEqual(await local.working(1000, { waiting: true }), [chat], "but a switch of place would end it");
  } finally { await local.stopAll(); srv.closeAllConnections(); srv.close(); }
});
