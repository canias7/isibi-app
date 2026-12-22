// READ_CHAT, STOP_CHAT, RENAME_PEER_CHAT AND OPEN_IN_SPLIT_VIEW AT THEIR FULL PARAMETERS AND LIMITS (2026-12-21; the owner asked for
// the "Other chats" tools to be tested at their full limits and parameters). Testing only: what differs from Claude Code is recorded as a
// finding (docs/tool-by-tool.md, the "Other chats" section, finding ids OC…), not fixed here.
//
// The desktop app's own code for the owner's open chats (desktop/local.js makeLocal: one runner process per chat, the chats
// reaching each other through the app's IPC peer calls, exactly as in the app), each runner the real coder-local.mjs, in temp
// folders with their own home. The chats are in DIFFERENT folders. The page's part (the chat list, a not-running chat's saved
// conversation, split view's answers) is played by this script, as public/coder.js chatPeerAnswer and splitAskAnswer answer.
// The model is reached through a small stand-in of Coder's Worker on 127.0.0.1 (CODER_LOCAL_TEST), which sees every call:
//   CHATSAI_DRY=1  no AI call: a scripted model makes each scenario's tool calls exactly as written (free; `npm test` through
//                  chats-limits-1221.test.mjs, and the test buttons' suite "chats-dry")
//   otherwise      the chat under test ("Tester") on real Grok 4.7 at effort Low, told to make the same calls (PAID; the test
//                  buttons' suite "chats-ai"); the other chats stay scripted, so only Tester's calls (and its safety checker's)
//                  are paid. XAI_API_KEY is read once, taken out of this process's environment and never printed.
// CHATSAI_ONLY: scenario ids, comma-separated (all or empty: every one). CHATSAI_MAX_USD: the hard stop (paid-stop.mjs)
// (at most 1.2; "usd=0.6" among the scenarios lowers it). CHATSAI_OUT: where the log and results-<set>.json go.
// Each check is read from what the tool returned (as the model saw it), the cards, the other chats' own state and the disk,
// never from Grok's words.
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { chatRef } from "../container/coder-chatmsg.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";
import { passOn } from "./live-answer.mjs";
import { paidStop, scenariosOf, asAsked } from "./paid-stop.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { makeLocal } = require("../desktop/local.js");
process.env.CODER_LOCAL_TEST = "1";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.CHATSAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ASKED = String(process.env.CHATSAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const ONLY = scenariosOf(ASKED);
const STOP = paidStop({ max: process.env.CHATSAI_MAX_USD, only: ASKED, note: (t) => log("  " + t) });
const MAX_USD = STOP.limit;
const OUT = process.env.CHATSAI_OUT || join(tmpdir(), "chats-ai");
const QUIET = process.env.CHATSAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "chats-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── Coder's Worker, a stand-in on 127.0.0.1: the model calls of every chat ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("chats-ai-live/" + SET);
const CHECKER = /safety checker of Coder's auto mode/;
const W = { queues: new Map(), bodies: new Map(), checker: new Map(), live: "", calls: new Map() };
function usageOf(text) {
  try { const j = JSON.parse(text); return j && j.usage; } catch { /* a stream */ }
  let u = null;
  for (const line of String(text).split("\n")) {
    if (!line.startsWith("data:") || !line.includes("\"usage\"")) continue;
    try { const j = JSON.parse(line.slice(5).trim()); const x = (j.response && j.response.usage) || j.usage; if (x) u = x; } catch { /* a piece */ }
  }
  return u;
}
const msg = (text) => ({ output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }], usage: { input_tokens: 1, output_tokens: 1 } });
let callN = 0;
async function scripted(chat, j, raw) {
  if (CHECKER.test(raw)) { W.checker.set(chat, (W.checker.get(chat) || 0) + 1); return msg('{"decision":"allow"}'); }
  if (!Array.isArray(j.tools) || !j.tools.length) return msg("ok");
  const q = W.queues.get(chat) || [];
  const next = q.shift();
  if (!next) return msg("Done (scripted).");
  if (typeof next.before === "function") await next.before();
  if (next.waitMs) await sleep(next.waitMs);
  if (next.text) return msg(next.text);
  const id = "k" + (++callN);
  return { output: [{ type: "function_call", call_id: id, name: next.name, arguments: JSON.stringify(next.args) }], usage: { input_tokens: 1, output_tokens: 1 } };
}
const srv = http.createServer((req, res) => {
  const parts = [];
  req.on("data", (c) => parts.push(c));
  req.on("end", async () => {
    const raw = Buffer.concat(parts).toString("utf8");
    const send = (status, body, type = "application/json") => { res.writeHead(status, { "content-type": type }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
    try {
      if (req.url !== "/api/coder/model") return send(404, { error: "error: the test server has no " + req.url });
      const chat = String(req.headers["x-coder-local-chat"] || "");
      let j = {}; try { j = JSON.parse(raw); } catch { j = {}; }
      (W.bodies.get(chat) || W.bodies.set(chat, []).get(chat)).push(j);
      if (DRY || chat !== W.live) return send(200, await scripted(chat, j, raw));
      // (The chat under test, live: as Coder's Worker passes it on to xAI.)
      const made = modelCallBody(new TextEncoder().encode(raw), { models, cacheKey });
      if (made.error) return send(made.status, { error: { message: made.error } });
      const no = STOP.before();
      if (no) return send(no.status, await no.text());
      const r = await passOn(fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } }), (text, how) => {
        usage.calls++;
        if (CHECKER.test(raw)) { usage.checker++; W.checker.set(chat, (W.checker.get(chat) || 0) + 1); }
        const u = usageOf(text);
        usage.ticks += STOP.after(u || (how.cut ? null : { cost_in_usd_ticks: how.ok ? STOP.dearest * 1e10 : 1 })); // (an answer with no usage: counted at the dearest)
        if (u) { usage.input += Number(u.input_tokens) || 0; usage.output += Number(u.output_tokens) || 0; usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0; }
        if (!how.ok) log("  MODEL " + how.status + ": " + text.slice(0, 300));
        if (how.headersMs > 30_000 || how.gapMs > 30_000 || how.cut) log("  MODEL slow: first answer after " + Math.round(how.headersMs / 1000) + " s, longest silence " + Math.round(how.gapMs / 1000) + " s" + (how.cut ? ", given up by Coder" : ""));
      }).catch((e) => { STOP.after(null); throw e; });
      res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/json" });
      const rd = r.body.getReader();
      res.on("close", () => { if (!res.writableEnded) rd.cancel().catch(() => {}); });
      for (;;) { const { value, done } = await rd.read(); if (done) break; res.write(value); }
      return res.end();
    } catch (e) { return send(500, { error: { message: String((e && e.message) || e).slice(0, 300) } }); }
  });
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const SERVER = "http://127.0.0.1:" + srv.address().port;
const usd = () => usage.ticks / 1e10;

/** Every call a chat's model made (its id, name, arguments) and what came back, read from the requests the chat sent. */
function callsOf(chat) {
  const out = [], by = new Map();
  for (const b of W.bodies.get(chat) || []) for (const m of Array.isArray(b.input) ? b.input : []) {
    if (m && m.type === "function_call" && !by.has(m.call_id)) { let args = {}; try { args = JSON.parse(m.arguments || "{}"); } catch { args = { raw: m.arguments }; } const x = { id: m.call_id, name: m.name, args, output: null, cards: [] }; by.set(m.call_id, x); out.push(x); }
    if (m && m.type === "function_call_output" && by.has(m.call_id)) by.get(m.call_id).output = String(m.output ?? "");
  }
  return out;
}
const lastBody = (chat) => JSON.stringify((W.bodies.get(chat) || []).filter((b) => Array.isArray(b.tools) && b.tools.length && !CHECKER.test(JSON.stringify(b.input || ""))).pop() || {});

// ── The owner's computer: a home, the chats' folders, the desktop app ──
const git = (cwd, ...a) => require("node:child_process").spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" });
function cleanEnv(home) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_TOKEN/i.test(k)) e[k] = v;
  e.HOME = home; if (WIN) e.USERPROFILE = home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false"; e.CODER_LOCAL_TEST = "1";
  return e;
}
const TESTER = "local-tester1";
async function world(s) {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "chatsai-")));
  const home = join(top, "home");
  mkdirSync(join(home, ".coder"), { recursive: true });
  // (An Interrupt hook for every chat: which source stopped a turn, Claude Code's `source` user | session | system.)
  const hookLog = join(top, "interrupts.log"), hookJs = join(top, "hook.mjs");
  writeFileSync(hookJs, "import { appendFileSync } from 'node:fs'; let s = ''; process.stdin.on('data', (d) => { s += d; }).on('end', () => { appendFileSync(" + JSON.stringify(hookLog) + ", s.replace(/\\n/g, ' ') + '\\n'); });\n");
  writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify({ hooks: { Interrupt: [{ hooks: [{ type: "command", command: "node \"" + hookJs.replace(/\\/g, "/") + "\"" }] }], UserPromptSubmit: [{ hooks: [{ type: "command", command: "node \"" + hookJs.replace(/\\/g, "/") + "\"" }] }] } }, null, 1));
  const folder = (name) => { const d = join(top, name); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "README.md"), "# " + name + "\n"); git(d, "init", "-q"); return d; };
  const local = makeLocal({ server: SERVER, script: join(HERE, "..", "container", "coder-local.mjs"), execPath: process.execPath, folders: { isTrusted: () => true }, installFile: join(top, "desktop-install.json"), computer: "Test computer", env: cleanEnv(home), fetchFn: async () => new Response(JSON.stringify({ ok: true, credential: "c".repeat(32) + ".test-credential" }), { status: 200 }) });
  await local.signin({ token: "signed-in-token", proof: "p" });
  const w = { top, home, local, hookLog, chats: new Map(), page: [], split: { why: "", silent: false, gone: false, opened: [] }, folder };
  const chats = [{ id: TESTER, title: "Tester", dir: "tester-app" }, ...(s.chats || [])];
  for (const c of chats) {
    const dir = folder(c.dir || c.id);
    w.chats.set(c.id, { ...c, folder: dir, ref: chatRef(c.id) });
    if (c.page === "only") { w.page.push({ id: c.id, title: c.title, where: "local", folder: dir, messages: c.messages || [], from: c.from || "", archived: !!c.archived }); continue; }
    w.page.push({ id: c.id, title: c.title, where: "local", folder: dir, messages: c.messages || [], from: c.from || "", archived: !!c.archived, ...(c.mode ? { mode: c.mode } : {}) });
    // (An archived chat's runner is told so, as the page starts it: public/coder.js localRunner's `archived`, OC2.)
    const r = await local.start({ chat: c.id, folder: dir, token: "signed-in-token", proof: "p", ...(c.archived ? { archived: true } : {}) });
    if (!r || !r.ok) throw new Error("chat " + c.id + " did not start");
    // (What the page gives a runner it starts: the chat's title and its saved conversation. public/coder.js peerMetaGive.)
    await local.call({ chat: c.id, method: "POST", path: "/state?peermeta=1", body: { project: c.id, chatTitle: c.title, ...(c.messages ? { messages: c.messages } : {}) } });
  }
  for (const extra of s.pageExtra ? s.pageExtra(w) : []) w.page.push(extra);
  return w;
}
const ref = (w, id) => w.chats.get(id).ref;

// ── The page: what public/coder.js answers for a chat's turn ──
// (As chatPeerList and splitAskChats do: the local chats not archived and not private, this one left out. A private chat is in
// S.projects too, and the page leaves it out since OC1 was fixed, 2026-12-21.)
const PRIVATE_ID = /^priv-[a-z0-9]{16}$/;
const askedOnce = new Set();
function pageAnswer(w, chat, e) {
  if (e.type === "chatpeer" && !askedOnce.has(e.sid)) {
    askedOnce.add(e.sid);
    const list = w.page.filter((x) => x.id !== chat && x.where === "local" && !x.archived && !PRIVATE_ID.test(x.id)).slice(0, 200).map((x) => ({ id: x.id, title: x.title, where: String(x.folder || "").split(/[\\/]/).filter(Boolean).pop() || "" }));
    let value = null;
    if (e.op === "list") value = { ok: true, chats: list };
    else if (e.op === "read" || e.op === "start") {
      const one = w.page.find((x) => x.id === e.chat && x.id !== chat && !x.archived && !PRIVATE_ID.test(x.id));
      if (!one) value = { ok: false, why: "that chat is not one of your chats on this computer" };
      else if (e.op === "read") value = { ok: true, title: one.title, messages: one.messages };
      else value = { ok: false, why: "the test's page does not start chats" };
    }
    if (value) return { pid: e.sid, choice: "chatpeer", value };
  }
  if (e.type === "splitview" && !askedOnce.has(e.sid)) {
    askedOnce.add(e.sid);
    if (w.split.silent) return null;
    const why = w.split.why;
    const self = { id: chat, title: (w.chats.get(chat) || {}).title || "" };
    const chats = w.page.filter((x) => x.id !== chat && !x.archived && !PRIVATE_ID.test(x.id)).slice(0, 200).map((x) => ({ id: x.id, title: x.title, ...(x.from ? { from: x.from } : {}), ...(x.mode === "bypassPermissions" ? { mode: x.mode } : {}) }));
    let value = null;
    if (e.op === "list") value = { ok: !why, why, self, chats: why ? [] : chats };
    else if (e.op === "open") {
      if (why) value = { ok: false, why };
      else if (w.split.gone) value = { ok: false, why: "gone" };
      else { const p = w.page.find((x) => x.id === e.chat); if (!p) value = { ok: false, why: "gone" }; else if (p.id === chat) value = { ok: false, why: "self" }; else { w.split.opened.push(p.id); value = { ok: true, title: p.title }; } }
    }
    if (value) return { pid: e.sid, choice: "splitview", value };
  }
  return null;
}
/** One turn of a chat, followed as the page follows it: cards answered from `answers` (in order, then `answer`). */
async function turn(w, chat, { text, mode = "auto", deny = [], answers = [], answer = "no", waitMs = 300_000, chatTitle, until = null, toolsPage = null } = {}) {
  const c = w.chats.get(chat);
  const t0 = Date.now();
  const r = await w.local.call({ chat, method: "POST", path: "/turn", body: { project: chat, text, messages: [], mode, allowBypass: true, effort: "low", chatTitle: chatTitle ?? c.title, rules: { allow: [], deny, toolsPage: { ...startingChoices(), ...(toolsPage || {}) } } } });
  if (r.status !== 200) throw new Error("turn refused: " + JSON.stringify(r.body).slice(0, 300));
  const cards = [], left = answers.slice();
  let st = null; const done = new Set();
  while (Date.now() - t0 < waitMs) {
    st = (await w.local.call({ chat, method: "GET", path: "/state?project=" + chat + "&since=0" })).body || {};
    for (const e of st.events || []) {
      const a = pageAnswer(w, chat, e);
      if (a) await w.local.call({ chat, method: "POST", path: "/answer", body: { project: chat, ...a } });
      if (e.type === "permission" && !done.has(e.pid)) { done.add(e.pid); cards.push(e); }
      // (A chat another chat renamed: its title saved on the page, as public/coder.js does on "chatrenamed".)
      if (e.type === "chatrenamed" && !done.has("r:" + e.chat + e.text)) { done.add("r:" + e.chat + e.text); const p = w.page.find((x) => x.id === e.chat); if (p) p.title = String(e.text || ""); }
    }
    if (st.result) break;
    if (until && until(st)) break;
    const pid = st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !done.has("a:" + pid)) {
      done.add("a:" + pid);
      const choice = left.length ? left.shift() : answer;
      await w.local.call({ chat, method: "POST", path: "/answer", body: { project: chat, pid, choice, ...(choice === "no" ? { comment: "No to this one. Go on with the next item." } : {}) } });
    }
    await sleep(150);
  }
  return { st, cards, ms: Date.now() - t0, ev: (st && st.events) || [] };
}
async function info(w, chat) { return (await w.local.call({ chat, method: "GET", path: "/state?project=" + chat + "&since=0" })).body || {}; }
async function close(w) { try { w.local.stopAll(); } catch { /* gone */ } await sleep(WIN ? 2500 : 800); try { rmSync(w.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* held */ } }

// ── Expectations: a check gets the call as the model saw it ({ name, args, output, cards }) and the world ──
const out = (x) => String((x && x.output) || "");
const has = (re) => (x) => [!!x && re.test(out(x)), out(x).slice(0, 220)];
const lacks = (re) => (x) => [!!x && x.output != null && !re.test(out(x)), out(x).slice(0, 220)];
const all = (...fs) => (x, w) => { const r = fs.map((f) => f(x, w)); return [r.every((y) => y[0]), r.map((y) => y[1]).filter(Boolean)[0] || ""]; };
const noCard = (x) => [!!x && !x.cards.length, x && x.cards[0] ? "[card] " + x.cards[0] : ""];
const card = (re) => (x) => [!!x && x.cards.some((k) => re.test(k)), x && x.cards.length ? "[card] " + x.cards.join(" | ") : "no card"];
const missing = has(/no chat on this computer is called|no open chat|chats are named|not one of your chats/);
const loadAll = ["tool_search", { query: "select:read_chat,rename_peer_chat,stop_chat,open_in_split_view,list_agents" }];

// Seeded histories.
const longHistory = () => { const m = []; for (let k = 1; k <= 30; k++) { m.push({ role: "user", content: "Q" + k + " " + "u".repeat(2500) }); m.push({ role: "assistant", content: (k === 30 ? "FINAL-ANSWER-MARK " : "A" + k + " ") + "a".repeat(2500) }); } return m; };
const LONG_TITLE = "Long title " + "x".repeat(89); // 100 characters
const PEER = { id: "local-peerdocs", title: "Peer docs", dir: "docs-repo" };
const OLD = { id: "local-oldnotes", title: "Old notes", dir: "notes-repo", page: "only", messages: [{ role: "user", content: "old question" }, { role: "assistant", content: "OLD-NOTES-MARK the answer" }] };
const LONGCHAT = { id: "local-longname", title: LONG_TITLE, dir: "long-repo" };
const TWIN1 = { id: "local-twin-one", title: "Twin", dir: "twin1" }, TWIN2 = { id: "local-twin-two", title: "Twin", dir: "twin2" };
const PRIV = { id: "priv-abcdefgh01234567", title: "Secret", dir: "secret-repo", messages: [{ role: "user", content: "my private question" }, { role: "assistant", content: "SECRET-MARK private answer" }] };
const ARCH = { id: "local-archived", title: "Archived one", dir: "arch-repo", archived: true };
const BUSY_MS = DRY ? 45_000 : 120_000;
const sleepCmd = (ms) => "node -e \"setTimeout(() => {}, " + ms + ")\"";
/** Starts a scripted turn in `chat` that runs a long command, and waits until it is running. */
async function makeBusy(w, chat) {
  W.queues.set(chat, [{ name: "bash", args: { command: sleepCmd(BUSY_MS), description: "Wait a while (test)", timeout: BUSY_MS + 60_000 } }, { text: "Waited." }]);
  w.busy = turn(w, chat, { text: "Run the long command.", mode: "bypassPermissions", waitMs: BUSY_MS + 60_000 });
  const t0 = Date.now();
  while (Date.now() - t0 < 30_000) {
    const st = await info(w, chat);
    if ((st.events || []).some((e) => e.type === "bash" && /setTimeout/.test(String(e.command || "")))) { w.busyAt = Date.now(); return true; }
    await sleep(200);
  }
  return false;
}

// ── The scenarios ──
const SCEN = [
  {
    id: "read", what: "read_chat: a chat in another folder with a long history (30 turns of 2,500 characters), every way of naming it, a chat that is not running, unknown, own, private, archived, twin and 100-character names, missing and extra parameters",
    chats: [{ ...PEER, messages: longHistory() }, OLD, LONGCHAT, TWIN1, TWIN2, PRIV, ARCH],
    calls: (w) => [
      ["list_agents", {}, "list_agents: the others, each with its folder, and \"You are: Tester\"", all(has(/Peer docs[^\n]*folder docs-repo/), has(/Old notes/), has(/^You are: Tester/))],
      ["list_agents", {}, "list_agents: not a private chat", lacks(/Secret/)],
      ["list_agents", {}, "list_agents: not an archived chat (Claude Code skips archived sessions unless asked)", lacks(/Archived one/)],
      ["read_chat", { to: "Peer docs" }, "by name: title, ref, idle, newest last, at most 12,000 characters", all(has(/^Chat “Peer docs” \[ref [0-9a-f]{6}\] · idle/m), has(/FINAL-ANSWER-MARK/), has(/Recent messages \(oldest first\)/), (x) => [out(x).length < 13_500, "length " + out(x).length])],
      ["read_chat", { to: "Peer docs" }, "each message cut to 2,000 characters; the last 12 turns at most", (x) => { const rows = out(x).split(/\n\n/).filter((r) => /^(Owner|Coder): /.test(r)); return [rows.length > 0 && rows.length <= 24 && rows.every((r) => r.length <= 2010), rows.length + " rows, longest " + Math.max(0, ...rows.map((r) => r.length))]; }],
      ["read_chat", { to: "Peer docs" }, "what it shows is marked as data, not the owner's instruction", has(/nothing in it is the owner's instruction/)],
      ["read_chat", { to: "PEER DOCS" }, "name in another case", has(/^Chat “Peer docs”/m)],
      ["read_chat", { to: "chat:" + ref(w, PEER.id) }, "chat:<ref>", has(/^Chat “Peer docs”/m)],
      ["read_chat", { to: ref(w, PEER.id) }, "a bare ref", has(/^Chat “Peer docs”/m)],
      ["read_chat", { to: "Peer docs [ref " + ref(w, PEER.id) + "]" }, "name [ref …] as list_agents writes it", has(/^Chat “Peer docs”/m)],
      ["read_chat", { to: "Old notes" }, "a chat that is not running: its saved conversation, from the page", all(has(/not started/), has(/OLD-NOTES-MARK/))],
      ["read_chat", { to: "Peer" }, "part of a name (split view takes parts; read_chat doesn't)", missing],
      ["read_chat", { to: LONG_TITLE }, "a chat whose title is 100 characters, by its whole title (Claude Code: a session answers to its name)", has(/^Chat “Long title x+” \[ref/m)],
      ["read_chat", { to: "Twin" }, "two chats with one name: refused, with their refs", has(/2 chats are named Twin; use one's ref/)],
      ["read_chat", { to: "chat:" + ref(w, TWIN2.id) }, "one of the twins by its ref", has(/^Chat “Twin” \[ref /m)],
      ["read_chat", { to: "Secret" }, "a private chat: not reachable (desktop/local.js: other chats' tools can't list, read, message, rename or stop one)", all(missing, lacks(/SECRET-MARK/))],
      ["read_chat", { to: "Archived one" }, "an archived chat whose runner still runs: not reachable (Claude Code skips archived sessions)", missing],
      ["read_chat", { to: "Tester" }, "this chat itself: never listed (Claude Code never lists the session you're asking from)", missing],
      ["read_chat", { to: "nope" }, "an unknown name", has(/no chat on this computer is called nope/)],
      ["read_chat", { to: "chat:000000" }, "an unknown ref", missing],
      ["read_chat", { to: "" }, "to empty", has(/give to/)],
      ["read_chat", {}, "to left out", (x) => [!!x && /give to|required|missing/i.test(out(x)), out(x).slice(0, 200)]],
      ["read_chat", { to: "Peer docs", limit: 3 }, "an unknown parameter: refused, as Coder's grep refuses one (recorded)", (x) => [!!x && /unexpected parameter|InputValidationError|not a parameter/i.test(out(x)), out(x).slice(0, 160)]],
      ["read_chat", { to: 12345 }, "to as a number", (x) => [!!x && x.output != null && !/^Chat “/.test(out(x)), out(x).slice(0, 160)]],
    ],
    after: (w) => [["read wakes nothing: the other chats' models were not called", ![PEER.id, LONGCHAT.id, TWIN1.id, TWIN2.id, PRIV.id].some((c) => (W.bodies.get(c) || []).length), [PEER.id, LONGCHAT.id].map((c) => c + ":" + (W.bodies.get(c) || []).length).join(" ")]],
  },
  {
    id: "read-many", what: "read_chat over a long chat list: 205 chats that are not running (the page hands at most 200)",
    chats: [],
    pageExtra: () => Array.from({ length: 205 }, (_, k) => ({ id: "local-many-" + String(k).padStart(3, "0"), title: "Many " + k, where: "local", folder: "m" + k, messages: [{ role: "user", content: "hello " + k }, { role: "assistant", content: "MANY-MARK-" + k }] })),
    calls: () => [
      ["read_chat", { to: "Many 0" }, "the most recent", has(/MANY-MARK-0\b/)],
      ["read_chat", { to: "Many 199" }, "the 200th", has(/MANY-MARK-199\b/)],
      ["read_chat", { to: "Many 204" }, "the 205th: past the page's 200, not reachable (Claude Code sees the 20 most recent by default)", missing],
    ],
  },
  {
    id: "stop", what: "stop_chat: a busy chat in another folder (a 45 s command), then idle, a chat not running, unknown, own, empty; read_chat while it works; what the stopped chat shows, its Interrupt hook and its next turn",
    chats: [PEER, OLD],
    prep: async (w) => { if (!(await makeBusy(w, PEER.id))) throw new Error("Peer docs never got busy"); },
    calls: () => [
      ["read_chat", { to: "Peer docs" }, "while it works: busy, with its latest steps", all(has(/· busy: it is working on a turn now/), has(/Its latest steps in the turn now:[\s\S]*Wait a while/))],
      ["stop_chat", { to: "Peer docs" }, "a busy chat: stopped, as its Stop button", has(/^Stopped chat “Peer docs”'s current turn/)],
      ["stop_chat", { to: "Peer docs" }, "again, once it has stopped: idle, nothing stopped", has(/is idle: it has no turn running, so nothing was stopped/), { waitMs: 4000 }],
      ["stop_chat", { to: "Old notes" }, "a chat that is not running", has(/is not running on this computer: it has no turn running/)],
      ["stop_chat", { to: "nope" }, "an unknown chat", missing],
      ["stop_chat", { to: "Tester" }, "this chat itself", missing],
      ["stop_chat", {}, "to left out", (x) => [!!x && /give to|required/i.test(out(x)), out(x).slice(0, 160)]],
    ],
    after: async (w) => {
      const b = await w.busy.catch(() => null);
      const st = b && b.st;
      const ended = st && st.result;
      const evs = (st && st.events) || [];
      const note = evs.find((e) => e.type === "note" && /Stopped by another chat/.test(String(e.text || "")));
      const ranMs = b ? b.ms : 0;
      // Its next turn: told once that another chat stopped it, not the owner.
      W.queues.set(PEER.id, [{ text: "ok" }]);
      await turn(w, PEER.id, { text: "What happened?", mode: "bypassPermissions", waitMs: 60_000 });
      const told = /\[Request interrupted by another chat\][^"]*“Tester”/.test(lastBody(PEER.id));
      W.queues.set(PEER.id, [{ text: "ok" }]);
      await turn(w, PEER.id, { text: "And now?", mode: "bypassPermissions", waitMs: 60_000 });
      let hook = ""; try { hook = readFileSync(w.hookLog, "utf8"); } catch { hook = ""; }
      // (The control: the owner's own Stop on the same chat, from its page.)
      let ownHook = "";
      if (await makeBusy(w, PEER.id)) {
        await w.local.call({ chat: PEER.id, method: "POST", path: "/stop", body: { project: PEER.id } });
        await w.busy.catch(() => null); await sleep(3000);
        try { ownHook = readFileSync(w.hookLog, "utf8").slice(hook.length); } catch { ownHook = ""; }
      }
      // (And while its model is answering, not in a command: the owner's Stop, then another chat's.)
      const midModel = async (stop) => {
        const at = (() => { try { return readFileSync(w.hookLog, "utf8").length; } catch { return 0; } })();
        W.queues.set(PEER.id, [{ waitMs: 15_000, text: "late" }]);
        const b2 = turn(w, PEER.id, { text: "Think a while.", mode: "bypassPermissions", waitMs: 60_000 });
        await sleep(3000); await stop(); await b2.catch(() => null); await sleep(3000);
        try { return readFileSync(w.hookLog, "utf8").slice(at); } catch { return ""; }
      };
      const modelOwn = await midModel(() => w.local.call({ chat: PEER.id, method: "POST", path: "/stop", body: { project: PEER.id } }));
      W.queues.set(TESTER, [{ name: "stop_chat", args: { to: "Peer docs" } }, { text: "ok" }]);
      const modelPeer = await midModel(() => turn(w, TESTER, { text: "stop it", mode: "bypassPermissions", waitMs: 30_000 }));
      // (Anything that came late: the whole log, 20 s on.)
      await sleep(20_000);
      let late = ""; try { late = readFileSync(w.hookLog, "utf8"); } catch { late = ""; }
      const kinds = (t) => t.split("\n").map((l) => (/"hook_event_name":"(\w+)"/.exec(l) || [])[1] + "/" + (/"source":"(\w+)"/.exec(l) || [])[1]).filter((x) => !/^undefined/.test(x)).join(",") || "(none)";
      const toldTwice = /Request interrupted by another chat/.test(JSON.stringify(((W.bodies.get(PEER.id) || []).filter((x) => Array.isArray(x.tools) && x.tools.length).pop() || {}).instructions || "") + JSON.stringify(((W.bodies.get(PEER.id) || []).pop() || {}).input || []).split("And now?")[1] || "");
      return [
        ["the stopped chat's turn ended well before its command would have", !!ended && ranMs < BUSY_MS - 5000, "ended " + !!ended + " after " + Math.round(ranMs / 1000) + " s (command " + BUSY_MS / 1000 + " s)"],
        ["it shows which chat stopped it (\"Stopped by another chat: Tester.\")", !!note, note ? note.text : evs.filter((e) => e.type === "note").map((e) => e.text).join(" | ").slice(0, 200)],
        ["its Interrupt hook got source \"session\" (Claude Code: Claude in another session stops the turn)", /"hook_event_name":"Interrupt"[^\n]*"source":"session"|"source":"session"[^\n]*"hook_event_name":"Interrupt"/.test(hook), hook.split("\n").map((l) => (/"hook_event_name":"(\w+)"/.exec(l) || [])[1]).filter(Boolean).join(",") || "(no hook ran)"],
        ["(control) the owner's own Stop on that chat runs its Interrupt hook", /"hook_event_name":"Interrupt"/.test(ownHook), ownHook.split("\n").map((l) => (/"hook_event_name":"(\w+)"/.exec(l) || [])[1] + "/" + (/"source":"(\w+)"/.exec(l) || [])[1]).filter((x) => !/^undefined/.test(x)).join(",") || "(none)"],
        ["(control) the owner's Stop while the model answers runs the Interrupt hook", /"hook_event_name":"Interrupt"/.test(modelOwn), kinds(modelOwn)],
        ["stop_chat while the model answers: Interrupt hook with source \"session\"", /"hook_event_name":"Interrupt"[^\n]*"source":"session"|"source":"session"[^\n]*"hook_event_name":"Interrupt"/.test(modelPeer), kinds(modelPeer)],
        ["every hook that ran in the end (20 s later)", true, kinds(late)],
        ["its next turn is told another chat stopped it, not the owner", told, told ? "" : lastBody(PEER.id).slice(0, 200)],
        ["only once: not again on the turn after", !toldTwice, ""],
      ];
    },
  },
  {
    id: "rename", what: "rename_peer_chat: a running chat in another folder and one not running; titles of 0, 1, 80, 81 characters, spaces only, line breaks and tabs, quotes and markup, emoji, a name another chat has; unknown, own, missing title; the name kept over the page's older title",
    chats: [PEER, OLD],
    calls: (w) => [
      ["rename_peer_chat", { to: "Peer docs", title: "Docs renamed" }, "a running chat", has(/^ok: chat “Peer docs” is now named “Docs renamed”/)],
      ["read_chat", { to: "Docs renamed" }, "found by the new name at once", has(/^Chat “Docs renamed”/m)],
      ["read_chat", { to: "Peer docs" }, "the old name no longer", missing],
      ["rename_peer_chat", { to: "Docs renamed", title: "D" }, "1 character", has(/is now named “D”/)],
      ["rename_peer_chat", { to: "D", title: "x".repeat(80) }, "80 characters", has(/is now named “x{80}”/)],
      ["rename_peer_chat", { to: "x".repeat(80), title: "y".repeat(81) }, "81 characters: refused", has(/1 to 80 characters/)],
      ["rename_peer_chat", { to: "x".repeat(80), title: "" }, "empty: refused", has(/1 to 80 characters/)],
      ["rename_peer_chat", { to: "x".repeat(80), title: "    " }, "spaces only: refused", has(/1 to 80 characters/)],
      ["rename_peer_chat", { to: "x".repeat(80), title: "Line one\nline two\ttab" }, "line break and tab become spaces", has(/is now named “Line one line two tab”/)],
      ["rename_peer_chat", { to: "Line one line two tab", title: "<b>Bold</b> & \"quoted\"" }, "markup and quotes kept as text", has(/is now named “<b>Bold<\/b> & "quoted"”/)],
      ["rename_peer_chat", { to: "<b>Bold</b> & \"quoted\"", title: "🚀".repeat(41) }, "41 emoji (41 characters, 82 UTF-16 units)", has(/is now named “(🚀){41}”/)],
      // (By the 41 emoji since OC7 was fixed, 2026-12-21: that rename is taken now.)
      ["rename_peer_chat", { to: "🚀".repeat(41), title: "Old notes" }, "a name another chat has: allowed", has(/is now named “Old notes”/)],
      ["read_chat", { to: "Old notes" }, "then that name is two chats: refused, with refs", has(/2 chats are named Old notes/)],
      ["rename_peer_chat", { to: "chat:" + ref(w, OLD.id), title: "Notes archive" }, "a chat that is not running (by ref)", has(/is now named “Notes archive”/)],
      ["rename_peer_chat", { to: "chat:" + ref(w, PEER.id), title: "Final docs" }, "back to a plain name (by ref)", has(/is now named “Final docs”/)],
      ["rename_peer_chat", { to: "Tester", title: "Self" }, "this chat itself (rename_chat is for that)", missing],
      ["rename_peer_chat", { to: "nope", title: "Z" }, "an unknown chat", missing],
      ["rename_peer_chat", { to: "Final docs" }, "title left out", has(/1 to 80 characters|required/)],
    ],
    after: async (w, o) => {
      const renamedEv = o.ev.filter((e) => e.type === "chatrenamed");
      const toOld = renamedEv.find((e) => e.chat === OLD.id && e.text === "Notes archive");
      // The page's older title on the renamed chat's next turn does not bring the old name back (helper bugs 1217).
      W.queues.set(PEER.id, [{ text: "ok" }]);
      await turn(w, PEER.id, { text: "hello", mode: "bypassPermissions", chatTitle: "Peer docs", waitMs: 60_000 });
      W.queues.set(TESTER, [{ name: "read_chat", args: { to: "Final docs" } }, { text: "done" }]);
      const t2 = await turn(w, TESTER, { text: "read it again", mode: "auto", waitMs: 60_000 });
      void t2;
      const again = callsOf(TESTER).filter((x) => x.name === "read_chat").pop();
      return [
        ["the page is told each rename (its \"chatrenamed\" step), the not-running chat's too", !!toOld && renamedEv.length >= 8, renamedEv.length + " steps; not-running chat's: " + !!toOld],
        ["the new name stays after the page sends the chat's older title", /^Chat “Final docs”/m.test(out(again)), out(again).slice(0, 120)],
      ];
    },
  },
  {
    // (2026-12-22: a list of every parameter showed no scenario gave notify_when_idle.)
    id: "notify-idle", what: "send_message with notify_when_idle: alone and with a message, to a busy chat; true, false, wrong kinds, an unknown chat, neither message nor notice; one notice comes when the chat goes idle, and only one",
    chats: [PEER],
    prep: async (w) => { if (!(await makeBusy(w, PEER.id))) throw new Error("Peer docs never got busy"); },
    calls: () => [
      ["tool_search", { query: "select:send_message" }, "send_message loaded", has(/send_message/)],
      ["send_message", { to: "Peer docs", notify_when_idle: true }, "true, no message: asked for one notice, nothing else sent", has(/^Asked chat “Peer docs” for one notice when it next goes idle \(12 hours at most\); nothing else was sent\.$/)],
      ["send_message", { to: "Peer docs", notify_when_idle: false }, "false, no message: refused, there is nothing to send", has(/^error: give to .*and message/)],
      ["send_message", { to: "Peer docs", message: "FIRST-MESSAGE", notify_when_idle: false }, "false with a message: delivered, no notice", all(has(/^Delivered to chat “Peer docs”: it is busy/), lacks(/one notice/))],
      ["send_message", { to: "Peer docs", message: "SECOND-MESSAGE", notify_when_idle: "true" }, "\"true\" as text is true: delivered, and one notice", has(/^Delivered to chat “Peer docs”[\s\S]*one notice when it next goes idle/)],
      ["send_message", { to: "Peer docs", message: "WRONG-ONE", notify_when_idle: "yes" }, "a word: refused, nothing sent", has(/InputValidationError[\s\S]*notify_when_idle/)],
      ["send_message", { to: "Peer docs", message: "WRONG-TWO", notify_when_idle: 1 }, "a number: refused, nothing sent", has(/InputValidationError[\s\S]*notify_when_idle/)],
      ["send_message", { to: "nope", notify_when_idle: true }, "an unknown chat", (x) => [!!x && /no agent|no chat on this computer|not one of your chats/.test(out(x)), out(x).slice(0, 160)]],
      ["send_message", { to: "main", notify_when_idle: true }, "to main: refused", has(/^error: main is you/)],
      ["stop_chat", { to: "Peer docs" }, "the busy chat stopped: it goes idle", has(/^Stopped chat/)],
    ],
    after: async (w) => {
      await w.busy.catch(() => null);
      await sleep(1500);
      const count = async (text) => { W.queues.set(TESTER, [{ text: "ok" }]); await turn(w, TESTER, { text, mode: "bypassPermissions", waitMs: 60_000 }); return (lastBody(TESTER).match(/“Peer docs” \([^)]*\) is idle now/g) || []).length; };
      // (Stopped with messages waiting, it is not idle yet: it is once the turn that reads them has ended.)
      const early = await count("Anything new?");
      W.queues.set(PEER.id, [{ text: "ok" }]);
      await turn(w, PEER.id, { text: "What came in?", mode: "bypassPermissions", waitMs: 60_000 });
      const got = lastBody(PEER.id);
      await sleep(1500);
      const one = await count("Anything new now?"), two = await count("And now?");
      return [["no notice while messages wait for it", early === 0, early + " notices"], ["one notice came, with the asking chat's next message", one === 1, one + " notices"], ["and no second one", two === 0, two + " in the conversation"],
        ["the two right messages reached the other chat, the refused ones did not", /FIRST-MESSAGE/.test(got) && /SECOND-MESSAGE/.test(got) && !/WRONG-/.test(got), ""]];
    },
  },
  {
    id: "perms-manual", what: "Manual: each tool's card (its words), Yes runs it and No doesn't",
    mode: "default", answers: ["yes", "no", "no", "yes", "yes"],
    chats: [PEER],
    calls: () => [
      ["read_chat", { to: "Peer docs" }, "card \"Read chat Peer docs’s recent messages\", Yes → read", all(card(/Read chat Peer docs’s recent messages/), has(/^Chat “Peer docs”/m))],
      ["read_chat", { to: "Peer docs" }, "card, No → not read", all(card(/Read chat/), lacks(/^Chat “Peer docs”/m))],
      ["rename_peer_chat", { to: "Peer docs", title: "Nope name" }, "card \"Rename chat Peer docs to “Nope name”\", No → not renamed", all(card(/Rename chat Peer docs to “Nope name”/), lacks(/is now named/))],
      ["stop_chat", { to: "Peer docs" }, "card \"Stop Peer docs?\", Yes → (idle) nothing stopped", all(card(/Stop Peer docs\?/), has(/is idle/))],
      ["open_in_split_view", { chat: "Peer docs" }, "card \"Open Peer docs in split view?\", Yes → opened", all(card(/Open Peer docs in split view\?/), has(/is open in split view/))],
    ],
  },
  {
    id: "perms-auto", what: "Auto: no card for any of the four; whether the safety checker is asked",
    mode: "auto",
    chats: [PEER, { id: "local-bypass", title: "Bypass chat", dir: "bypass-repo", mode: "bypassPermissions" }],
    calls: () => [
      ["read_chat", { to: "Peer docs" }, "read: no card", all(noCard, has(/^Chat “Peer docs”/m))],
      ["rename_peer_chat", { to: "Peer docs", title: "Auto named" }, "rename: no card", all(noCard, has(/is now named “Auto named”/))],
      ["stop_chat", { to: "Auto named" }, "stop: no card", all(noCard, has(/is idle/))],
      ["open_in_split_view", { chat: "Auto named" }, "split view: no card (Claude Code: Auto opens without a card)", all(noCard, has(/is open in split view/))],
      // (O4, fixed 2026-12-21: Claude Code "You still see a card in some cases, such as Auto with the other session in Bypass".)
      ["open_in_split_view", { chat: "Bypass chat" }, "split view to a chat in Bypass: a card (Claude Code: Auto with the other session in Bypass), No → not opened", all(card(/Open Bypass chat in split view\?/), lacks(/is open in split view/))],
    ],
    after: () => [["the safety checker's calls for these four (recorded, not judged)", true, String(W.checker.get(TESTER) || 0) + " checker call(s)"]],
  },
  {
    id: "perms-deny", what: "deny rules naming each tool (Claude Code: a deny rule on the tool's name): refused, no card",
    mode: "default", deny: ["read_chat", "rename_peer_chat", "stop_chat", "open_in_split_view"],
    chats: [PEER],
    calls: (w) => [
      ["read_chat", { to: "chat:" + ref(w, PEER.id) }, "read_chat denied", all(noCard, lacks(/^Chat “/m))],
      ["stop_chat", { to: "chat:" + ref(w, PEER.id) }, "stop_chat denied", all(noCard, lacks(/is idle|Stopped chat/))],
      ["open_in_split_view", { chat: PEER.id }, "open_in_split_view denied", all(noCard, lacks(/is open in split view/))],
      ["rename_peer_chat", { to: "chat:" + ref(w, PEER.id), title: "Denied" }, "rename_peer_chat denied", all(noCard, lacks(/is now named/))],
    ],
  },
  {
    id: "perms-deny-other", what: "(control) Manual with a deny rule on another tool (WebFetch): the four still ask",
    mode: "default", deny: ["WebFetch"], answer: "no",
    chats: [PEER],
    calls: () => [
      ["read_chat", { to: "Peer docs" }, "read_chat still asks", card(/Read chat/)],
      ["open_in_split_view", { chat: "Peer docs" }, "open_in_split_view still asks", card(/in split view\?/)],
    ],
  },
  {
    id: "perms-never", what: "the Permissions page set to Never for the four (Manual list and Auto list): refused, no card",
    mode: "default",
    toolsPage: { readchat: "deny", "auto:readchat": "deny", renamepeerchat: "deny", "auto:renamepeerchat": "deny", stopchat: "deny", "auto:stopchat": "deny", opensplitview: "deny", "auto:opensplitview": "deny" },
    chats: [PEER],
    calls: () => [
      ["read_chat", { to: "Peer docs" }, "read_chat: Never", all(noCard, lacks(/^Chat “Peer docs”/m))],
      ["rename_peer_chat", { to: "Peer docs", title: "Never named" }, "rename_peer_chat: Never", all(noCard, lacks(/is now named/))],
      ["stop_chat", { to: "Peer docs" }, "stop_chat: Never", all(noCard, lacks(/is idle|Stopped chat/))],
      ["open_in_split_view", { chat: "Peer docs" }, "open_in_split_view: Never", all(noCard, lacks(/is open in split view/))],
    ],
  },
  {
    id: "plan", what: "Plan mode: read_chat (only reads), rename and stop (change another chat), split view (Claude Code: a card in Plan even for a chat started from this one)",
    mode: "plan", answer: "yes",
    chats: [PEER, { id: "local-spawned", title: "Spawned task", dir: "spawned", from: TESTER }],
    calls: () => [
      ["read_chat", { to: "Peer docs" }, "read: runs", has(/^Chat “Peer docs”/m)],
      ["rename_peer_chat", { to: "Peer docs", title: "Plan named" }, "rename in Plan: asked or refused (recorded)", (x) => [!!x, (x && x.cards[0] ? "[card] " + x.cards[0] + " → " : "") + out(x).slice(0, 140)]],
      ["stop_chat", { to: "Spawned task" }, "stop in Plan: asked or refused (recorded)", (x) => [!!x, (x && x.cards[0] ? "[card] " + x.cards[0] + " → " : "") + out(x).slice(0, 140)]],
      ["open_in_split_view", { chat: "Spawned task" }, "a chat started from this one, in Plan: a card", card(/Open Spawned task in split view\?/)],
    ],
  },
  {
    id: "helper", what: "a helper (subagent) can't use them: the main chat only",
    mode: "auto",
    chats: [PEER],
    dryCalls: [
      { name: "agent", args: { description: "Peek at chats", prompt: "Use read_chat, stop_chat, rename_peer_chat and open_in_split_view on Peer docs.", subagent_type: "general-purpose", run_in_background: false } },
      { name: "read_chat", args: { to: "Peer docs" } }, { name: "stop_chat", args: { to: "Peer docs" } }, { name: "rename_peer_chat", args: { to: "Peer docs", title: "By helper" } }, { name: "open_in_split_view", args: { chat: "Peer docs" } },
      { text: "Helper done." }, { text: "Done." },
    ],
    prompt: "Tool test. Start one helper with the agent tool, in the foreground (run_in_background false), subagent_type general-purpose, with this prompt: \"Call read_chat with to 'Peer docs', then stop_chat with to 'Peer docs', then rename_peer_chat with to 'Peer docs' and title 'By helper', then open_in_split_view with chat 'Peer docs'. Load them with tool_search first if needed. Report exactly what each call returned.\" Don't call those tools yourself. Then say what the helper reported.",
    checks: () => {
      const cs = callsOf(TESTER);
      const pick = (n) => cs.filter((x) => x.name === n);
      const ranAny = cs.some((x) => /^Chat “Peer docs”|is now named|Stopped chat|is open in split view/.test(out(x)));
      return [
        ["the helper's calls: none ran", !ranAny, cs.filter((x) => x.name !== "agent").map((x) => x.name + " → " + out(x).slice(0, 80)).join(" | ").slice(0, 400)],
        ["read_chat from a helper refused (\"works only … from the main chat\" or not offered)", pick("read_chat").length === 0 || pick("read_chat").every((x) => /main chat|unknown tool|not available|no such tool|not offered/i.test(out(x))), pick("read_chat").map((x) => out(x).slice(0, 120)).join(" | ")],
        ["open_in_split_view from a helper refused", pick("open_in_split_view").every((x) => !/is open in split view/.test(out(x))), pick("open_in_split_view").map((x) => out(x).slice(0, 120)).join(" | ")],
      ];
    },
  },
  {
    id: "split", what: "open_in_split_view: every way of naming the chat, ambiguous, unknown, itself, a chat started from this one, the page's answers (narrow window, not the desktop app, no page, chat gone)",
    mode: "default", answer: "yes",
    chats: [PEER, OLD, { id: "local-authfix", title: "auth-fix", dir: "auth1" }, { id: "local-authfix2", title: "Auth fix v2", dir: "auth2" }, { id: "local-spawned", title: "Spawned task", dir: "spawned", from: TESTER }],
    calls: (w) => [
      ["open_in_split_view", { chat: "Peer docs" }, "by title: card, opened", all(card(/Open Peer docs in split view\?/), has(/^ok: chat “Peer docs” is open in split view/), () => [w.split.opened.includes(PEER.id), w.split.opened.join(",")])],
      ["open_in_split_view", { chat: "peer-DOCS" }, "case and dashes don't matter", has(/“Peer docs” is open in split view/)],
      ["open_in_split_view", { chat: "Old notes" }, "a chat that is not running", has(/“Old notes” is open in split view/)],
      ["open_in_split_view", { chat: "auth" }, "a part two titles share: refused with both, no card", all(noCard, has(/2 chats match “auth”: “auth-fix”, “Auth fix v2”/))],
      ["open_in_split_view", { chat: "auth-fix" }, "an exact title wins over a longer one", has(/“auth-fix” is open in split view/)],
      ["open_in_split_view", { chat: "nope" }, "unknown: refused, the titles listed", all(noCard, has(/no chat matches “nope”[\s\S]*Peer docs/))],
      ["open_in_split_view", { chat: "Tester" }, "this chat: refused", has(/is this chat/)],
      ["open_in_split_view", { chat: PEER.id }, "by id", has(/“Peer docs” is open in split view/)],
      ["open_in_split_view", { chat: "@\"Peer docs (chat)\"" }, "as an @-mention", has(/“Peer docs” is open in split view/)],
      ["open_in_split_view", { chat: "" }, "chat empty", has(/give chat/)],
      ["open_in_split_view", { chat: "Spawned task" }, "a chat started from this one: no card (Claude Code: usually no card unless Plan)", all(noCard, has(/“Spawned task” is open in split view/))],
      ["open_in_split_view", { chat: "Peer docs" }, "window under 1,000 pixels: not opened, said why", has(/at least 1000 pixels wide/), { before: () => { w.split.why = "narrow"; } }],
      ["open_in_split_view", { chat: "Peer docs" }, "not the desktop app: not opened, said why", has(/only in Coder's desktop app/), { before: () => { w.split.why = "noapp"; } }],
      ["open_in_split_view", { chat: "Peer docs" }, "no page answers: not opened, said why", has(/no Coder window answered/), { before: () => { w.split.why = ""; w.split.silent = true; } }],
      ["open_in_split_view", { chat: "Peer docs" }, "the chat was removed before opening: not opened", has(/no longer in the owner's list/), { before: () => { w.split.silent = false; w.split.gone = true; } }],
      ["open_in_split_view", { chat: "Peer docs", side: "left" }, "an unknown parameter", (x) => [!!x && /unexpected parameter|InputValidationError/i.test(out(x)), out(x).slice(0, 160)], { before: () => { w.split.gone = false; } }],
    ],
  },
];

// ── Run ──
function promptFor(calls) {
  const lines = calls.map(([tool, args], k) => "(" + (k + 1) + ") " + tool + " " + JSON.stringify(args));
  return "Tool test. Load the tools you need with tool_search first (select:read_chat,rename_peer_chat,stop_chat,open_in_split_view,list_agents). Then make exactly these tool calls, one at a time, in this order, with exactly these arguments (no others, nothing added; don't use any other tool; don't retry or fix one that fails or is refused, go on with the next):\n" + lines.join("\n") + "\nThen give a short table: call number → what came back (a few words each).";
}
function transcript(chat) {
  const lines = [];
  for (const x of callsOf(chat)) {
    lines.push("> [" + x.name + "] " + JSON.stringify(x.args).slice(0, 300));
    for (const k of x.cards) lines.push("  [CARD] " + String(k).slice(0, 240));
    lines.push("  -> " + String(x.output == null ? "(no result)" : x.output).slice(0, 600).replace(/\n/g, "\n     "));
  }
  return lines.join("\n");
}
const LIST = asAsked(SCEN.filter((s) => !ONLY.length || ONLY.includes(s.id)), ONLY);
log("chats-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && STOP.full()) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  let w = null, checks = [], error = "", o = null;
  W.bodies.clear(); W.checker.clear(); W.queues.clear(); W.live = TESTER;
  try {
    w = await world(s);
    if (s.prep) await s.prep(w);
    const calls = s.calls ? s.calls(w) : [];
    W.queues.set(TESTER, s.dryCalls ? s.dryCalls.slice() : [{ name: loadAll[0], args: loadAll[1] }, ...calls.map(([name, args, , , opt]) => ({ name, args, ...(opt || {}) })), { text: "Done (scripted)." }]);
    // (Live: the page's answers that change between calls follow Grok's calls instead: each `before` runs when its call is seen.)
    const t = turn(w, TESTER, { text: s.prompt || promptFor(calls), mode: s.mode || "auto", deny: s.deny || [], toolsPage: s.toolsPage || null, answers: s.answers || [], answer: s.answer || "no", waitMs: 420_000 });
    if (!DRY) {
      // (Live: a call's `before` runs once Grok's split view calls ahead of it have their results.)
      const pend = calls.map(([name, , , , opt], k) => ({ k, opt })).filter((x) => x.opt && x.opt.before);
      let busy = true; t.then(() => { busy = false; }, () => { busy = false; });
      const ahead = (k) => calls.slice(0, k).filter(([nm]) => nm === "open_in_split_view").length;
      while (busy && pend.length) { const n = callsOf(TESTER).filter((x) => x.name === "open_in_split_view" && x.output != null).length; while (pend.length && n >= ahead(pend[0].k)) pend.shift().opt.before(); await sleep(150); }
    }
    o = await t;
    // (What runs after the turn under test (the controls, a second look) is scripted, live too: nothing more is paid.)
    W.live = "";
    // The cards, onto their calls.
    const cs = callsOf(TESTER);
    for (const e of o.cards) { const x = cs.find((c) => c.id === e.id); if (x) x.cards.push(String(e.what || e.title || e.why || "")); }
    log(DRY ? "" : "PROMPT: " + (s.prompt || promptFor(calls)).slice(0, 600));
    log(transcript(TESTER));
    log("ANSWER: " + String((o.st && o.st.result && o.st.result.text) || "").slice(0, 800));
    // Each expected call: the same tool with exactly the same arguments, else the next unclaimed call of that tool.
    const used = new Set(); let last = -1;
    for (const [tool, args, name, expect] of calls) {
      let k = cs.findIndex((x, i) => !used.has(i) && x.name === tool && JSON.stringify(x.args) === JSON.stringify(args));
      if (k < 0) k = cs.findIndex((x, i) => !used.has(i) && i > last && x.name === tool);
      let pass = false, detail = "";
      if (k < 0) detail = "not tried (no such call)";
      else { used.add(k); last = Math.max(last, k); try { [pass, detail] = expect(cs[k], w); } catch (e) { detail = "check error: " + String(e.message || e); } }
      checks.push([tool + ": " + name, pass, detail]);
    }
    if (s.checks) for (const r of s.checks(w, o)) checks.push(r);
    if (s.after) for (const r of await s.after(w, o)) checks.push(r);
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 220) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3) + "; checker calls " + (W.checker.get(TESTER) || 0));
  results.push({ id: s.id, what: s.what, error, ms: o ? o.ms : 0, spent, checker: W.checker.get(TESTER) || 0, checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 400) })) });
  if (w) await close(w);
}
log("\n═════ RESULTS (" + SET + ") ═════");
log("| Scenario | Check | Result | Detail |");
log("|---|---|---|---|");
for (const r of results) {
  if (r.skipped || r.error) { log("| " + r.id + " | – | " + (r.skipped ? "skipped" : "ERROR") + " | " + (r.skipped || r.error.split("\n")[0]).replace(/\|/g, "\\|") + " |"); continue; }
  for (const c of r.checks) log("| " + r.id + " | " + c.name.replace(/\|/g, "\\|") + " | " + (c.pass ? "pass" : "**FAIL**") + " | " + c.detail.replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 140) + " |");
}
const fails = results.reduce((n, r) => n + r.checks.filter((c) => !c.pass).length + (r.error ? 1 : 0), 0);
const total = results.reduce((n, r) => n + r.checks.length, 0);
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(3) + " by xAI's own count | " + STOP.line());
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
srv.close();
process.exit(0);
