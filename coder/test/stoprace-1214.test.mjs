// A STOP THAT COMES WHILE A COMMAND IS STILL BEING STARTED ENDS IT (2026-12-14, the stop race). An end-to-end test with two
// real local runners found that the owner's Stop sent about 100 ms after a 40-second command began did not end it: it ran its
// 40 seconds, then showed "(stopped by the owner while it ran)". The Stop came before the command's process existed, so there
// was nothing to end, and nothing ended it once it started. Now a process the turn starts after its Stop is ended as it starts
// (server.mjs fgStarted; a stopped helper's command, cutWatch's started). The owner's Stop and stop_chat, at 0, 50, 100 and
// 300 ms after the step shows, and once it runs: each ends within seconds, its process is gone, and the turn shows it stopped.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import * as SV from "../container/server.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
process.env.HOME = mkdtempSync(join(tmpdir(), "stoprace-"));
const server = readFileSync(join(here, "..", "container", "server.mjs"), "utf8");

test("SR1 fgStarted: on the turn's list; ended at once (group and mark) only when the turn was already stopped", () => {
  const killed = [], marks = [];
  const deps = { kill: (p) => killed.push(p), endMark: (m) => marks.push(m) };
  const t = { stop: false, fg: new Set() };
  assert.equal(SV.fgStarted(t, 4321, { mark: "abcdef0123456789", ...deps }), false);
  assert.deepEqual([...t.fg], [4321]);
  assert.deepEqual(killed, [], "not stopped: left running");
  t.stop = true;
  assert.equal(SV.fgStarted(t, 4322, { mark: "abcdef0123456789", ...deps }), true);
  assert.deepEqual(killed, [4322], "stopped already: ended as it starts");
  assert.deepEqual(marks, ["abcdef0123456789"]);
  assert.equal(SV.fgStarted(t, 0, deps), false, "no process: nothing");
  assert.equal(SV.fgStarted(null, 5, deps), false);
});

test("SR2 cutWatch: a helper stopped before its command's process existed ends it as it starts", async () => {
  const killed = [], marks = [];
  let leader = 0;
  const w = SV.cutWatch(() => true, () => leader, "m1", { every: 5, kill: (p) => killed.push(p), endMark: (m) => marks.push(m) });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(w.fired, true);
  assert.deepEqual(killed, [], "no process yet");
  leader = 777;
  assert.equal(w.started(777), true);
  assert.deepEqual(killed, [777]);
  const w2 = SV.cutWatch(() => false, () => 0, "", { every: 5, kill: (p) => killed.push(p), endMark: () => {} });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(w2.started(888), false, "not stopped: left running");
  w2.end();
  assert.deepEqual(killed, [777]);
});

test("SR3 every process the turn starts goes through it: setup, snapshot, the AI's commands and hooks", () => {
  assert.doesNotMatch(server, /onStart: \(pid\) => t\.fg\.add\(pid\)/);
  // (An Interrupt hook, which runs after the stop, is the one left out: OC6 of 2026-12-21.)
  assert.match(server, /const onStart = \(pid\) => \{ if \(afterStop && hook\) return; leader = pid; if \(!fgStarted\(t, pid, \{ mark \}\) && cutW\) cutW\.started\(pid\); \};/);
  assert.match(server, /taskMark: smark, onStart: \(pid\) => fgStarted\(t, pid, \{ mark: smark \}\)/);
  assert.match(server, /box: t\.box, onStart: \(pid\) => fgStarted\(t, pid\),/);
});

// THE REAL RUNNERS (the desktop app's runner code twice, a stubbed model: no paid call).
const uid = "user-1234567890abcdef";
const CID = "0123456789abcdef0123456789abcdef";
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const me = { id: uid, email: "me@x.y" };
let cid = 0;
const say = (text) => ({ output: [{ type: "message", content: [{ type: "output_text", text }] }] });
const callTool = (name, args) => ({ output: [{ type: "function_call", call_id: "c" + (++cid), name, arguments: JSON.stringify(args) }] });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === "EPERM"; } };
// (Any process still running with this run's own word in its command line.)
const stillRunning = (word) => { const r = spawnSync("pgrep", ["-f", word], { encoding: "utf8" }); return String(r.stdout || "").trim(); };

test("SR-E2E the owner's Stop and stop_chat, 0 to 300 ms after a 40-second command shows, and once it runs, end it within seconds; its process is gone", { timeout: 300_000 }, async () => {
  const bucket = mkBucket(), env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "xai-test-key-000", CODER_BUCKET: bucket };
  const deps = () => ({ authUser: async () => me, coderAllowed: R.coderAllowed });
  await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: CID, computer: "Test" }) }), env, deps());
  const CA = "local-srchata", CB = "local-srchatb";
  for (const id of [CA, CB]) await bucket.put("coder/" + uid + "/" + id + "/meta.json", JSON.stringify(L.localChatMeta(id, { folder: "/x", computer: "Test", computerId: CID })));
  const pidDir = mkdtempSync(join(tmpdir(), "coder-srpid-"));
  // Each turn's text names its run (`run-<word>`); the model answers it with one long command, then words.
  const cmdFor = (word) => "node -e \"require('fs').writeFileSync(process.argv[1], String(process.pid)); setTimeout(() => {}, 40000)\" " + JSON.stringify(join(pidDir, word + ".pid")) + " sr" + word;
  const reply = (chat, body) => {
    const m = /run-(sr[a-z0-9]+)/.exec(body);
    if (chat === CB && m && !/function_call_output/.test(body)) return callTool("bash", { command: cmdFor(m[1].slice(2)) });
    return say("Done.");
  };
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const chat = String(req.headers["x-coder-local-chat"] || "");
    const checker = /safety checker of Coder's auto mode/.test(body);
    const r = req.url === L.DESKTOP_PATH
      ? await L.handleDesktopRegister(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps())
      : await L.handleLocalModel(new Request("http://x" + req.url, { method: "POST", headers: req.headers, body }), env, deps(), { fetchFn: async () => new Response(JSON.stringify(checker ? say('{"decision":"allow"}') : reply(chat, body)), { status: 200, headers: { "content-type": "application/json" } }) });
    res.writeHead(r.status, { "content-type": "application/json" }); res.end(await r.text());
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const serverUrl = "http://127.0.0.1:" + srv.address().port;
  const { makeLocal } = require("../desktop/local.js");
  const { makeFolders } = require("../desktop/folders.js");
  const d = mkdtempSync(join(tmpdir(), "coder-sr-")), h = mkdtempSync(join(tmpdir(), "coder-srh-"));
  const fa = join(h, "2026-12-14-aaaa"), fb = join(h, "2026-12-14-bbbb");
  mkdirSync(fa); mkdirSync(fb);
  const folders = makeFolders({ file: join(d, "f.json"), home: h });
  for (const f of [fa, fb]) { folders.add(f); folders.trust(f); }
  writeFileSync(join(d, "i.json"), JSON.stringify({ id: CID }));
  const rules = { allow: ["Bash"] };
  const local = makeLocal({ server: serverUrl, script: join(here, "..", "container", "coder-local.mjs"), execPath: process.execPath, folders, installFile: join(d, "i.json"), computer: "Test", onWake: () => {}, env: { ...process.env, CODER_LOCAL_TEST: "1", CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  const stateOf = async (chat) => (await local.call({ chat, method: "GET", path: "/state?project=" + chat + "&since=0" })).body || {};
  const until = async (fn, ms, every = 100) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, every)); } return v; };
  const runs = [];
  try {
    assert.equal((await local.signin({ token: "t", proof: "p" })).ok, true);
    assert.equal((await local.start({ chat: CA, folder: fa, token: "t", proof: "p" })).ok, true);
    assert.equal((await local.start({ chat: CB, folder: fb, token: "t", proof: "p" })).ok, true);
    for (const by of ["owner", "chat"]) {
      for (const ms of [0, 50, 100, 300, "running"]) {
        const word = by + ms + "x" + Math.random().toString(36).slice(2, 8);
        assert.equal((await local.call({ chat: CB, method: "POST", path: "/turn", body: { project: CB, messages: [], mode: "auto", rules, text: "run-sr" + word } })).status, 200);
        // The step shows (the bash row on the page), then the Stop, `ms` later.
        const shown = await until(async () => { const s = await stateOf(CB); return (s.events || []).some((e) => e.type === "bash") && s; }, 30_000, 5);
        assert.ok(shown, by + " " + ms + " ms: the command's step shows");
        // ("running": once its process has written its pid, as when the owner sees it run and presses Stop.)
        if (ms === "running") assert.ok(await until(async () => existsSync(join(pidDir, word + ".pid")), 30_000, 20), by + ": the command runs");
        else if (ms) await new Promise((r) => setTimeout(r, ms));
        const t0 = Date.now();
        if (by === "owner") await local.call({ chat: CB, method: "POST", path: "/stop", body: { project: CB } });
        else assert.equal((await local.peer(CA, "stop", { to: CB, fromName: "Stopper" })).status, "stopped");
        const done = await until(async () => { const s = await stateOf(CB); return s.result && s; }, 20_000);
        const took = Date.now() - t0;
        assert.ok(done, by + " " + ms + " ms: the turn ended");
        assert.ok(took < 8_000, by + " " + ms + " ms: ended within seconds, not waited out (" + took + " ms)");
        const outs = (done.events || []).filter((e) => e.type === "result").map((e) => String(e.output || ""));
        // (Stopped while it ran: its row says so. Stopped before it began: the turn's own "stopped" row, and no output of its.)
        const ranStopped = outs.some((o) => /stopped by the owner while it ran/.test(o));
        const stoppedFirst = (done.events || []).some((e) => e.type === "stopped") && !outs.length;
        assert.ok(ranStopped || stoppedFirst, by + " " + ms + " ms: the turn shows it stopped: " + JSON.stringify(outs).slice(0, 400));
        assert.ok(outs.every((o) => !/Done\./.test(o)), "no further step");
        if (by === "chat") assert.ok((done.events || []).some((e) => e.type === "note" && /^Stopped by another chat: Stopper\.$/.test(e.text)), "the row naming the chat that stopped it");
        // Its process is gone (by its pid, when it lived long enough to write it, and by its command line).
        const pf = join(pidDir, word + ".pid");
        const pid = existsSync(pf) ? Number(readFileSync(pf, "utf8")) : 0;
        if (ms === "running") assert.ok(pid > 1, "its pid was written");
        const gone = await until(async () => !(pid && alive(pid)) && !stillRunning("sr" + word), 3_000, 50);
        assert.ok(gone, by + " " + ms + " ms: its process is gone (pid " + pid + ")");
        runs.push({ by, ms, took, pid });
      }
    }
  } finally {
    local.stopAll();
    await new Promise((ok) => srv.close(ok));
  }
  console.log("stop race runs: " + JSON.stringify(runs));
});
