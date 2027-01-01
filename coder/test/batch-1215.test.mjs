// THE 2026-12-15 BATCH, "match Claude Code" (the owner approved the list):
//  B1  a helper's name may be given again while the earlier one runs; a message to the name reaches the newest
//  B2  /debug writes a local debug log for the chat: size-limited, rotated to .1.txt, old logs pruned, secrets hidden
//  B3  /btw's "Fork to a helper" while Coder is busy starts the fork at once (/forknow), not after the turn
//  B4  an output style file edited mid-chat reaches Coder from the next message, as a note
//  B6  an MCP task that ends while the chat is idle wakes the chat with its result
//  B9  local connectors sign in with Go Farther's client document (CIMD) where the server reads them, else register
//  B10 the last tick boxes are switches (connector parts, feedback's conversation); question cards keep checkboxes, drawn round
//  B11 Normal/Verbose view is one choice, remembered across chats and restarts
// The model is stubbed and the servers are faked: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync, utimesSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const D = await import("../container/coder-debuglog.mjs");
const OS = await import("../container/coder-output-styles.mjs");
const S = await import("../container/server.mjs");
const O = await import("../container/local-mcp-oauth.mjs");
const L = await import("../container/local-mcp.mjs");
const MCP = await import("../src/coder-mcp.mjs");
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const PAGE = src("../public/coder.js");
const SERVER = src("../container/server.mjs");
const RUNNER = src("../container/coder-local.mjs");
const DESKTOP = src("../desktop/local.js");
const ROUTES = src("../src/coder-routes.mjs");
const DOCKER = src("../container/Dockerfile");

const ROOT = "/work/shop";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const isFork = (req) => (req.messages || []).some((m) => m.role === "user" && String(m.content).includes(G.FORK_DIRECTIVE));
const base = (send, extra = {}) => ({ send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "batch-1215", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), ask: async () => ({ choice: "yes" }), toolSearch: "false", ...extra });

test("B1 a running helper's name can be given again: the newest holds it; only \"main\" is refused", () => {
  const agents = new Map([["a1", { id: "a1", name: "scout", state: "running", at: 1 }], ["a2", { id: "a2", name: "scout", state: "running", at: 2 }]]);
  assert.equal(G.nameHeldByRunning(agents, "scout"), false, "a running helper's name may be reused");
  assert.equal(G.nameHeldByRunning(agents, "main"), true);
  assert.match(G.nameHeldNote("main"), /the name of the chat itself/);
  const newest = G.newestNamed(agents, "scout");
  assert.equal(newest && newest.id, "a2", "a message to the name goes to the newest");
});

test("B2 /debug: the log file, its lines (one line each, capped, secrets hidden), rotation and pruning", () => {
  const home = mkdtempSync(join(tmpdir(), "dbg1215-"));
  try {
    assert.equal(D.isDebugCommand("/debug"), true);
    assert.equal(D.isDebugCommand("/debug the hook never runs"), true);
    assert.equal(D.isDebugCommand("/debugger"), false);
    assert.equal(D.debugLogPath(home, "../x"), "", "a name that isn't a chat's");
    assert.equal(D.turnDebugLog(home, "chat-1"), null, "off until /debug");
    const s = D.startDebugLog(home, "chat-1");
    assert.equal(s.started, true);
    assert.equal(s.file, join(home, ".coder", "debug", "chat-1.txt"));
    assert.equal(statSync(s.file).mode & 0o777, 0o600, "only the owner can read it");
    assert.equal(D.startDebugLog(home, "chat-1").started, false, "already on");
    assert.equal(D.debugOn(home, "chat-1"), true);
    // A line: secrets hidden, one line, capped.
    const secret = "sk-live-" + "A".repeat(30);
    const l = D.debugLineText("step", "token " + secret + "\nnext line", [secret]);
    assert.doesNotMatch(l, /AAAAAAAAAAAA/);
    assert.doesNotMatch(l, /\n/);
    assert.ok(D.debugLineText("x", "y".repeat(10_000)).length <= D.LINE_MAX);
    // A turn: steps, a model request, an error and the end.
    let t = 0;
    const log = D.turnDebugLog(home, "chat-1", { secrets: [secret], clock: () => (t += 100) });
    log.line("turn", "start · message");
    log.event({ type: "bash", id: "b1", tool: "bash", command: "npm test" });
    log.event({ type: "result", id: "b1", code: 1, output: "failed with " + secret });
    log.event({ type: "note", warn: true, text: "The connector Notes failed to start" });
    log.event({ type: "error", text: "boom" });
    return (async () => {
      const send = log.send(async () => say("", [call("read", {}, "r1")]));
      await send({});
      await assert.rejects(log.send(async () => { throw new Error("network down"); })({}));
      log.end("done");
      const text = readFileSync(s.file, "utf8");
      assert.match(text, /\[step\] bash · npm test · exit 1 · /);
      assert.match(text, /\[connector\] The connector Notes failed to start/);
      assert.match(text, /\[error\] boom/);
      assert.match(text, /\[model\] request 1 · .* · in 1 · out 1 tokens · 1 tool call/);
      assert.match(text, /\[error\] model request 2 failed .*network down/);
      assert.match(text, /\[turn\] end · done · .* · 2 model requests/);
      assert.ok(!text.includes(secret), "the secret never reaches the file");
      // Rotation past FILE_MAX: the older part moves to .1.txt.
      writeFileSync(s.file, "x".repeat(D.FILE_MAX - 10) + "\n");
      assert.equal(D.appendDebug(s.file, ["one more line that passes the limit"]), true);
      assert.ok(existsSync(join(home, ".coder", "debug", "chat-1.1.txt")));
      assert.match(readFileSync(s.file, "utf8"), /Log continued; the earlier part is in chat-1\.1\.txt/);
      assert.ok(statSync(s.file).size < 1000);
      // Pruning: only the newest KEEP_FILES stay.
      const dir = join(home, ".coder", "debug");
      for (let i = 0; i < D.KEEP_FILES + 5; i++) { const f = join(dir, "old-" + i + ".txt"); writeFileSync(f, "x"); utimesSync(f, 1000 + i, 1000 + i); }
      D.pruneDebugLogs(home);
      assert.equal(readdirSync(dir).filter((f) => f.endsWith(".txt")).length, D.KEEP_FILES);
      assert.ok(existsSync(s.file), "the newest log stays");
    })().finally(() => rmSync(home, { recursive: true, force: true }));
  } catch (e) { rmSync(home, { recursive: true, force: true }); throw e; }
});

test("B2 the runner writes the log for local chats only: /debug turns it on, the model requests and events go through it", () => {
  assert.match(SERVER, /if \(isDebugCommand\(body\.text\)\) startDebugLog\(LOCAL\.home, project\);/);
  assert.match(SERVER, /dbg = turnDebugLog\(LOCAL\.home, project, \{ secrets:/);
  assert.match(SERVER, /dbg \? dbg\.send\(f\) : f/);
  assert.match(SERVER, /if \(t\.dbg\) t\.dbg\.end\(/);
  assert.match(DOCKER, /coder-debuglog\.mjs/);
  const skill = src("../container/coder-more-skills.mjs");
  assert.match(skill, /~\/\.coder\/debug\/\\\$\{CLAUDE_SESSION_ID\}\.txt/);
});

test("B3 /btw's Fork while Coder is busy: the runner's /forknow starts it in the running job; its launch line comes in after the round", async () => {
  let live = null, started = null, forkAsked = 0, mainN = 0;
  const send = async (req) => {
    if (isFork(req)) { forkAsked++; return say("FORK DONE"); }
    mainN++;
    if (mainN === 1) { started = await live("draft unit tests for the parser"); return say("", [call("bash", { command: "ls" }, "b1")]); }
    return say("Done.");
  };
  const r = await A.runCoder(base(send, { liveFork: (fn) => { live = fn; } }), { text: "go", mode: "auto" });
  assert.equal(typeof live, "function", "the job registers its fork starter");
  assert.deepEqual(started, { ok: true, name: "draft unit tests for the" });
  assert.equal(forkAsked, 1, "the fork ran");
  assert.equal(r.status, "done");
  assert.equal((await live("later")).notRunning, true, "after the job, the page falls back to its queue");
  // The runner and the desktop app pass /forknow on; the page uses it while running.
  assert.match(SERVER, /"\/forknow"/);
  assert.match(RUNNER, /"\/forknow"/);
  assert.match(DESKTOP, /"\/forknow"/);
  assert.match(PAGE, /localCall\('POST', '\/forknow', \{ text: task \}, p\.id\)/);
});

test("B4 an output style edited mid-chat: the next message carries a note with its new text; unchanged text adds nothing", async () => {
  const seen = [];
  const deps = base(async (req) => { seen.push(req); return say("ok"); });
  const v1 = { name: "Terse", text: "ONE LINE.", keepCoding: true, source: "project" };
  const v2 = { ...v1, text: "TWO LINES AT MOST." };
  const r1 = await A.runCoder(deps, { text: "hi", mode: "acceptEdits", noBg: true, outputStyle: v1 });
  assert.equal(OS.conversationStyleKey(r1.messages), OS.styleKey(v1));
  const r2 = await A.runCoder(deps, { text: "again", mode: "acceptEdits", noBg: true, outputStyle: v1, messages: r1.messages });
  assert.ok(!seen.at(-1).messages.some((m) => /was edited/.test(String(m.content))), "same text: no note");
  const r3 = await A.runCoder(deps, { text: "and now", mode: "acceptEdits", noBg: true, outputStyle: v2, messages: r2.messages });
  const note = seen.at(-1).messages.find((m) => m.role === "user" && /the output style Terse was edited/.test(String(m.content)));
  assert.ok(note, "the edit is told");
  assert.match(note.content, /TWO LINES AT MOST\./);
  assert.equal(seen.at(-1).messages[0].content, seen[0].messages[0].content, "the system prompt stays: the cache holds");
  assert.equal(OS.conversationStyleKey(r3.messages), OS.styleKey(v2));
  // A chat from before keys were recorded: no note for the same name.
  const old = [{ role: "user", content: "a" }, { role: "assistant", content: "b", systemSent: "OLD", styleSent: "Terse" }];
  assert.equal(OS.conversationStyleKey(old), null);
  await A.runCoder(deps, { text: "c", mode: "acceptEdits", noBg: true, outputStyle: v2, messages: old });
  assert.ok(!seen.at(-1).messages.some((m) => /was edited/.test(String(m.content))));
});

test("B6 an MCP task still running when Coder answers: the turn ends, the machine follows it, its end wakes the chat with the result", async () => {
  let finish;
  const gate = new Promise((r) => { finish = r; });
  const conn = A.connectorTools([{ name: "mcp__build__export", label: "Build: export", readOnly: true, perm: "allow", parameters: { type: "object", properties: {} } }]);
  let mainN = 0, handed = null;
  const send = async () => (++mainN === 1 ? say("", [call("mcp__build__export", {}, "k1")]) : say("The export is running; I'll pick it up when it ends."));
  const mcp = async (name, args, o) => { o.onTask({ taskId: "t1", server: "build", tool: "export" }); await gate; return { text: "exported 12 files", isError: false }; };
  const r = await A.runCoder(base(send, { mcp, helpersAfter: (list) => { handed = list; } }), { text: "export it", mode: "auto", connectors: conn });
  assert.equal(r.status, "done", "the turn did not wait for the task");
  assert.equal(mainN, 2);
  assert.ok(Array.isArray(handed) && handed.length === 1);
  assert.equal(handed[0].b.kind, "mcp");
  const rows = S.helpersAdd("p-b6", handed);
  assert.equal(rows.length, 1);
  assert.equal(S.helpersOf("p-b6")[0].helper, "mcp");
  finish();
  await handed[0].b.promise;
  await new Promise((ok) => setTimeout(ok, 5));
  const news = S.takeHelperNews("p-b6");
  assert.equal(news.length, 1);
  assert.match(news[0].text, /MCP task t1 \(build\/export\) completed/);
  assert.match(news[0].text, /exported 12 files/);
  let seen = "";
  const events = [];
  const r2 = await A.runCoder(base(async (req) => { seen = JSON.stringify(req.messages); return say("The export finished."); }, { emit: (e) => events.push(e) }), { text: "", mode: "auto", helperNotes: news, messages: r.messages });
  assert.equal(r2.status, "done");
  assert.match(seen, /an MCP task ended while you were idle/);
  assert.ok(events.some((e) => e.type === "note" && /MCP task t1 \(build\/export\) completed/.test(e.text)));
  // The page names its row.
  // (Shown as "Connector task" since 2026-12-15, owner: bgwin-1215.)
  assert.match(PAGE, /b\.helper === 'mcp' \? 'Connector task'/);
});

test("B6 Stop on an MCP task's row stops following it", () => {
  let hang;
  const promise = new Promise((r) => { hang = r; });
  const rows = S.helpersAdd("p-b6s", [{ id: "connector-1", b: { kind: "mcp", promise, entry: { description: "build/export (MCP task t9)", name: "Build: export" } }, note: () => ({ id: "connector-1", kind: "mcp", ok: true, usage: [], line: "x", text: "x" }) }]);
  assert.equal(S.stopHelper("p-b6s", rows[0].key), true);
  hang();
  assert.equal(S.takeHelperNews("p-b6s").length, 0, "no wake for a task the owner stopped");
});

test("B9 local connectors: Go Farther's client document where the server reads them (CIMD), registration otherwise", async () => {
  const doc = "https://gofarther.dev/api/coder/connectors/local-client.json";
  const run = async (meta) => {
    const asked = [];
    const fetchFn = async (url, init = {}) => {
      asked.push(String(url));
      if (/oauth-protected-resource/.test(url)) return new Response(JSON.stringify({ resource: "https://srv.dev/mcp", authorization_servers: ["https://auth.dev"] }), { status: 200 });
      if (/oauth-authorization-server/.test(url)) return new Response(JSON.stringify({ issuer: "https://auth.dev", authorization_endpoint: "https://auth.dev/authorize", token_endpoint: "https://auth.dev/token", registration_endpoint: "https://auth.dev/register", ...meta }), { status: 200 });
      if (url === "https://auth.dev/register") return new Response(JSON.stringify({ client_id: "registered-1" }), { status: 201 });
      return new Response("", { status: 404 });
    };
    const listen = async () => ({ port: 4321, wait: new Promise(() => {}), close: () => {}, give: () => {} });
    const s = await O.startSignIn({ serverUrl: "https://srv.dev/mcp", endpoint: "url:https://srv.dev/mcp", store: { set() {}, getSecret: () => "" }, fetchFn, listen, clientDocUrl: doc });
    return { s, asked, id: new URL(s.url).searchParams.get("client_id") };
  };
  const yes = await run({ client_id_metadata_document_supported: true });
  assert.match(yes.id, /^https:\/\/gofarther\.dev\/api\/coder\/connectors\/local-client\/[\w-]{22}\.json$/, "the document's address is the id");
  assert.notEqual((await run({ client_id_metadata_document_supported: true })).id, yes.id, "another sign-in has another: one on a second computer doesn't end the first");
  assert.ok(!yes.asked.includes("https://auth.dev/register"), "nothing registered");
  const no = await run({});
  assert.equal(no.id, "registered-1", "falls back to registration");
  // The address follows the Worker the app talks to; https only.
  assert.equal(L.localClientDocUrl({ url: "https://test.gofarther.dev/api/coder/model" }), "https://test.gofarther.dev/api/coder/connectors/local-client.json");
  assert.equal(L.localClientDocUrl(null), doc);
  assert.equal(L.localClientDocUrl({ url: "http://evil.dev/api/coder/model" }), doc);
  assert.match(RUNNER, /clientDocUrl: localClientDocUrl\(via\)/);
  // The Worker serves it: its id is its own address, loopback answers, no secret.
  const d = MCP.localClientDoc("https://gofarther.dev", {});
  assert.equal(d.client_id, doc);
  assert.deepEqual(d.redirect_uris, ["http://localhost/callback", "http://127.0.0.1/callback"]);
  assert.equal(d.token_endpoint_auth_method, "none");
  assert.equal(MCP.localClientDoc("not an origin", { APP_ORIGIN: "https://gofarther.dev" }).client_id, doc);
  assert.match(ROUTES, /parts\[1\] === "local-client\.json" && request\.method === "GET"\) return new Response\(JSON\.stringify\(localClientDoc\(new URL\(request\.url\)\.origin, env\)\)/);
});

test("B10 the last tick boxes are switches", () => {
  for (const attr of ["data-fb-tr"]) {
    const at = PAGE.indexOf(attr + "=");
    assert.ok(at > 0, attr);
    const tag = PAGE.slice(PAGE.lastIndexOf("<input", at), PAGE.indexOf(">", at));
    assert.match(tag, /cd-switch/, attr + " is a switch");
    assert.match(tag, /role="switch"/, attr);
  }
  // A question's answers are choices, not settings: checkboxes, not switches (owner, 2026-12-15: "the questions dont need
  // switches"), drawn as the single-answer card's round markers ("bro like this"; switches-1215 SW1b, qcard-1211 QC4).
  assert.doesNotMatch(PAGE, /sw = q\.multi \? ' class="cd-switch" role="switch"' : ''/, "multi-answer questions are not switches");
});

test("B11 the transcript view is one choice saved for the browser, not per chat", () => {
  assert.match(PAGE, /'cd\.tview'/);
  assert.doesNotMatch(PAGE, /tviewMap/);
});
