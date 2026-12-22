// THE PLUGIN AND SKILL TOOLS AT THEIR FULL PARAMETERS AND LIMITS (2026-12-22; tool group 9 of the test program: skill,
// search_plugins, suggest_plugin_install, list_plugins, list_skills, search_skills, suggest_skills, propose_skills,
// suggest_connectors and tool_search). Testing only: what differs from Claude Code is a finding (PS…) in
// docs/tool-by-tool.md, section 16; each check expects Claude Code's behaviour.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, what the desktop app's Local mode starts), its agent loop,
// and Coder's real server code (src/coder-envapi.mjs, src/coder-local.mjs) on storage in memory. Skills are written in a temp
// project and a temp home; the plugin is installed by the desktop app's own installer from a marketplace that is a folder made
// here; the connector is a small stdio server made here. Nothing comes from a real marketplace, nothing is sent anywhere.
//   PLUGINSAI_DRY=1   no AI call: a scripted model makes each call exactly as written (free; `npm test` through
//                     plugins-limits-1222.test.mjs, and the test buttons' suite "plugins-dry")
//   otherwise         real Grok 4.7 at effort Low, told to make the same calls (PAID; suite "plugins-ai", the owner's approval
//                     each time). XAI_API_KEY is read once, taken out of this process's environment and never printed.
// PLUGINSAI_ONLY: scenario ids, comma-separated. PLUGINSAI_MAX_USD (default 1.2): a hard stop, checked before EVERY model call:
// a call that could pass it is not made, the turn is stopped and no other scenario starts. PLUGINSAI_OUT: the log and results.
// Every check is read from what the tools returned to the model, the tools and notes each request carried, the chat's events and
// the disk; never from the model's words.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, realpathSync, rmSync, symlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { makeLocalPlugins } from "../container/local-plugin-install.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { passOn } from "./live-answer.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";
import * as L from "../src/coder-local.mjs";
import * as ROUTES from "../src/coder-routes.mjs";
import * as E from "../src/coder-envapi.mjs";
import * as P from "../src/coder-plugins.mjs";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.PLUGINSAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
// (PLUGINSAI_ONLY may also hold usd=0.7, a lower stop for this run than PLUGINSAI_MAX_USD: never a higher one.)
const ASKED = String(process.env.PLUGINSAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const ONLY = ASKED.filter((x) => !x.startsWith("usd="));
const MAX_USD = Math.min(Number(process.env.PLUGINSAI_MAX_USD || 1.2), ...ASKED.filter((x) => /^usd=\d*\.?\d+$/.test(x)).map((x) => Number(x.slice(4))));
const OUT = process.env.PLUGINSAI_OUT || join(tmpdir(), "plugins-ai");
const QUIET = process.env.PLUGINSAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "plugins-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0, dearest: 0 };
const usd = () => usage.ticks / 1e10;
let OVER = false;
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("plugins-ai-live/" + SET);
function usageOf(text) {
  try { const j = JSON.parse(text); return j && j.usage; } catch { /* a stream */ }
  let u = null;
  for (const line of String(text).split("\n")) {
    if (!line.startsWith("data:") || !line.includes("\"usage\"")) continue;
    try { const j = JSON.parse(line.slice(5).trim()); const x = (j.response && j.response.usage) || j.usage; if (x) u = x; } catch { /* a piece */ }
  }
  return u;
}
/** The hard stop: room is kept for one more call as dear as the dearest so far (10 cents at least), so the total stays under MAX_USD. */
const wouldPass = () => usd() + Math.max(0.1, usage.dearest * 1.2) > MAX_USD;
async function toXai(url, opts) {
  if (!/\/api\/coder\/model$/.test(String(url))) throw new Error("unexpected address " + url);
  if (OVER || wouldPass()) { OVER = true; return new Response(JSON.stringify({ error: { message: "the test's budget is reached: no call made" } }), { status: 400, headers: { "content-type": "application/json" } }); }
  const bodyText = String(opts.body);
  const made = modelCallBody(new TextEncoder().encode(bodyText), { models, cacheKey });
  if (made.error) return new Response(JSON.stringify({ error: { message: made.error } }), { status: made.status, headers: { "content-type": "application/json" } });
  return passOn(fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } }), (text, how) => {
    usage.calls++;
    if (/safety checker of Coder's auto mode/.test(bodyText)) usage.checker++;
    const u = usageOf(text);
    if (u) {
      usage.input += Number(u.input_tokens) || 0; usage.output += Number(u.output_tokens) || 0;
      usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0;
      const t = Number(u.cost_in_usd_ticks) || 0;
      usage.ticks += t; usage.dearest = Math.max(usage.dearest, t / 1e10);
    }
    if (!how.ok) log("  MODEL " + how.status + ": " + text.slice(0, 300));
    if (how.headersMs > 30_000 || how.gapMs > 30_000 || how.cut) log("  MODEL slow: first answer after " + Math.round(how.headersMs / 1000) + " s, longest silence " + Math.round(how.gapMs / 1000) + " s" + (how.cut ? ", given up by Coder (its cost is not in the total)" : ""));
  });
}
const realSend = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: toXai });

// ── What each request carried: the chat's ("main") and any helper's ("sub") calls and answers, notes, tools ──
// (The model request under way, for a turn that does not end: what it waited for is then in the log. A Windows live turn that ran
// out its five minutes on 2026-12-22 left nothing to go by: docs/tool-by-tool.md, section 16.)
let inFlight = null;
let REC = null;
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && (p.text ?? p.content)) || "").join("") : c == null ? "" : JSON.stringify(c));
function record(req) {
  const all = JSON.stringify(req.messages || []);
  if (/safety checker of Coder's auto mode/.test(all)) return "checker";
  if (!(req.tools || []).length) return "side";
  const conv = /^You are Coder/.test(textOf(((req.messages || [])[0] || {}).content)) ? "main" : "sub";
  const c = REC[conv];
  c.reqs.push({ turn: REC.turn, tools: req.tools.map((t) => (t.function ? t.function.name : t.name)), model: req.model || "", effort: req.effort || req.reasoning_effort || "" });
  c.convo = req.messages;
  (c.byTurn = c.byTurn || {})[REC.turn] = req.messages;
  for (const m of req.messages || []) {
    if (m.role === "assistant") for (const tc of m.tool_calls || []) {
      if (c.calls.some((x) => x.id === tc.id)) continue;
      let args = {}; try { args = JSON.parse(tc.function.arguments || "{}"); } catch { args = { _raw: tc.function.arguments }; }
      c.calls.push({ id: tc.id, name: tc.function.name, args, out: null, turn: REC.turn, req: c.reqs.length });
    } else if (m.role === "tool") { const x = c.calls.find((y) => y.id === m.tool_call_id); if (x && x.out === null) x.out = textOf(m.content); }
    else if (m.role === "user") { const t = textOf(m.content); if (!c.notes.includes(t)) c.notes.push(t); }
  }
  return conv;
}
let mainQ = [], subQ = [], callNo = 0;
const drySend = async (req) => {
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  const conv = record(req);
  if (conv === "checker") return say('{"decision":"allow"}');
  if (conv === "side") return say("ok");
  const next = (conv === "main" ? mainQ : subQ).shift();
  const call = (list) => ({ message: { role: "assistant", content: "", tool_calls: list.map(([name, args]) => ({ id: "c" + (++callNo), type: "function", function: { name, arguments: JSON.stringify(args) } })) }, usage: { in: 1, out: 1 } });
  if (!next) return conv === "sub" && (req.tools || []).some((t) => t.function && t.function.name === "subagent_handback") ? call([["subagent_handback", { message: "SUB-REPORT" }]]) : say(conv === "sub" ? "SUB-REPORT" : "done (scripted)");
  return call([next]);
};
const send = async (req) => {
  if (!DRY) record(req);
  const mine = { at: Date.now(), conv: REC ? REC.main.reqs.length + " requests by the chat, " + REC.sub.reqs.length + " by helpers" : "" };
  inFlight = mine;
  try { return await (DRY ? drySend : realSend)(req); } finally { if (inFlight === mine) inFlight = null; }
};

// ── Coder's server, its real handlers, on storage of its own ──
function memBucket() {
  const m = new Map();
  // (A plugin's zip stays bytes: read as text it was damaged.)
  const obj = (v) => { const str = typeof v === "string" ? v : new TextDecoder().decode(v); return { text: async () => str, json: async () => JSON.parse(str), arrayBuffer: async () => new Uint8Array(Buffer.from(v)).buffer, body: v, size: Buffer.byteLength(v) }; };
  return { m, async get(k) { return m.has(k) ? obj(m.get(k)) : null; }, async head(k) { return m.has(k) ? { size: obj(m.get(k)).size } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : new Uint8Array(v)); }, async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key })), truncated: false }; } };
}
const UID = "user-plugins1222abcd", ME = { id: UID, email: "ana@example.com" }, INSTALL = "0123456789abcdef0123456789abcdef";
async function worker(chat, folder) {
  const bucket = memBucket();
  const env = { CODER_ON: "on", CODER_USERS: ME.email, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev" };
  const deps = { authUser: async (r) => (r.headers.get("authorization") === "Bearer signed-in-token" ? ME : null), coderAllowed: ROUTES.coderAllowed };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { authorization: "Bearer signed-in-token", "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's computer" }) }), env, deps);
  const credential = (await reg.json()).credential;
  if (!credential) throw new Error("the desktop app could not be registered");
  await bucket.put("coder/" + UID + "/" + chat + "/meta.json", JSON.stringify(L.localChatMeta(chat, { folder, computer: "Ana's computer", computerId: INSTALL })));
  await bucket.put("coder/" + UID + "/profile.json", JSON.stringify({ email: ME.email }));
  const w = { bucket, env, chat, credential, hits: [], down: false };
  // (Only these two addresses exist: anything else is refused, so nothing can leave this machine but a paid model call.)
  w.fetchFn = async (url, init = {}) => {
    const u = new URL(String(url));
    if (w.down) throw new Error("the server is down (test)");
    const rq = () => new Request(u.href, { method: init.method || "POST", headers: init.headers, body: init.body });
    if (u.hostname === "gofarther.dev" && u.pathname === E.ENV_PATH) { w.hits.push("env"); return E.handleLocalEnv(rq(), env, deps); }
    if (u.hostname === "gofarther.dev" && u.pathname === "/api/coder/mcp") { w.hits.push("mcp"); return L.handleLocalMcp(rq(), env, deps); }
    w.hits.push("REFUSED " + u.href);
    throw new Error("no such address in this test: " + u.href);
  };
  return w;
}

// ── A person's computer in a temp folder ──
const put = (file, text) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, text); };
function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "pluginsai-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  const c = { top, home, proj, p: (...x) => join(proj, ...x) };
  /** A skill in the project (or `base`): its frontmatter's lines and its text. */
  c.skill = (name, front, body, base = proj) => put(join(base, ".coder", "skills", name, "SKILL.md"), (front === null ? "" : "---\n" + front + "\n---\n") + body);
  c.settings = (j, base = proj) => put(join(base, ".coder", "settings.json"), JSON.stringify(j));
  return c;
}
function envFor(c, extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_TOKEN|^CLAUDE|^ENABLE_TOOL_SEARCH/i.test(k)) e[k] = v;
  e.HOME = c.home; if (WIN) e.USERPROFILE = c.home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  return { ...e, ...extra };
}
/** A marketplace that is a folder, and its plugins installed by the desktop app's own installer (container/local-plugin-install.mjs). */
async function installLocal(c, plugins) {
  const mk = join(c.top, "market");
  put(join(mk, ".claude-plugin", "marketplace.json"), JSON.stringify({ name: "test-market", owner: { name: "Test" }, plugins: Object.keys(plugins).map((n) => ({ name: n, source: "./" + n, description: "The " + n + " plugin (test)" })) }));
  for (const [n, files] of Object.entries(plugins)) { put(join(mk, n, ".claude-plugin", "plugin.json"), JSON.stringify({ name: n, description: "The " + n + " plugin (test)", version: "1.0.0" })); for (const [f, t] of Object.entries(files)) put(join(mk, n, f), t); }
  const store = makeLocalPlugins({ home: c.home });
  const a = await store.addMarketplace(mk);
  if (a && a.error) throw new Error("marketplace: " + a.error);
  for (const n of Object.keys(plugins)) { const r = await store.installPlugin(n + "@test-market"); if (r && r.error) throw new Error("install " + n + ": " + r.error); }
}
/** A connector's stand-in: a stdio server with the given tools ({ name, description, meta }). */
function connector(c, name, tools) {
  const f = join(c.top, name + "-server.mjs");
  put(f, "const T = " + JSON.stringify(tools.map((t) => ({ name: t.name, description: t.description || "", inputSchema: { type: "object", properties: { q: { type: "string" } } }, ...(t.meta ? { _meta: t.meta } : {}) }))) + ";\nlet b = '';\nconst out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');\nprocess.stdin.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\\n')) >= 0) { const l = b.slice(0, i).trim(); b = b.slice(i + 1); if (!l) continue; let m; try { m = JSON.parse(l); } catch { continue; } if (m.id === undefined) continue; if (m.method === 'initialize') out({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: " + JSON.stringify(name) + ", version: '1' } } }); else if (m.method === 'tools/list') out({ jsonrpc: '2.0', id: m.id, result: { tools: T } }); else if (m.method === 'tools/call') out({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'CALLED ' + m.params.name }] } }); else out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } }); } });\n");
  const j = join(c.home, ".coder.json");
  const was = existsSync(j) ? JSON.parse(readFileSync(j, "utf8")) : { mcpServers: {} };
  was.mcpServers[name] = { command: process.execPath, args: [f] };
  put(j, JSON.stringify(was));
}

// ── One scenario: its turns, one after the other in the same chat ──
// (`together`: the live prompt asks for all of a turn's calls in one reply, which costs one round instead of one each.)
const promptFor = (calls, together) => "Tool test. Make exactly these tool calls, " + (together ? "all of them together in one reply" : "one at a time") + ", in this order, with exactly these arguments (no others, nothing added or fixed; don't retry one that fails or is refused, go on with the next; if a call loads a skill, don't do what the skill says, go on):\n" + calls.map(([t, a], k) => "(" + (k + 1) + ") " + t + " " + JSON.stringify(a)).join("\n") + "\nThen say done.";
async function run(s, c, w) {
  const model = { url: "https://gofarther.dev/api/coder/model", token: "signed-in-token", proof: "p", desktop: w.credential, chat: w.chat };
  const r = await RUN.makeLocalRunner({ folder: s.folder ? s.folder(c) : c.proj, extra: s.extra ? s.extra(c) : [], home: c.home, chat: w.chat, model, send, fetchFn: w.fetchFn, env: envFor(c, (typeof s.env === "function" ? s.env(c) : s.env) || {}), platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const o = { r, turns: [], ms: 0 };
  const t0 = Date.now();
  let messages = [];
  for (const [k, t] of s.turns.entries()) {
    if (OVER) break;
    REC.turn = k;
    if (t.before) await t.before(c, w, o);
    if (s.trusted) r.trustedDirs(s.trusted(c)); // (What the desktop app says before each message: the folders trusted on this computer.)
    const calls = t.calls || [];
    mainQ = calls.slice(); subQ = (t.sub || []).slice();
    const rules = { allow: t.allow || [], deny: t.deny || [], ask: t.ask || [], toolsPage: { ...startingChoices(), ...(t.page || {}) }, ...(t.trust ? { trust: true } : {}) };
    const text = t.text || promptFor(calls, s.together);
    const res = await r.call("POST", "/turn", { project: w.chat, text, messages, mode: t.mode || "auto", allowBypass: true, model: CODER_DEFAULT_MODEL, effort: "low", rules, ...(t.compact ? { compact: { focus: "" } } : {}) });
    if (res.status !== 200) throw new Error("turn refused: " + JSON.stringify(res.body).slice(0, 300));
    let st = null; const seen = new Set(), at = Date.now();
    while (Date.now() - at < (DRY ? 90_000 : 180_000)) {
      st = (await r.call("GET", "/state?project=" + w.chat + "&since=0")).body;
      if (st && st.result) break;
      if (OVER) await r.call("POST", "/stop", { project: w.chat }).catch(() => null);
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !seen.has(pid) && t.answer !== "hook") { // ("hook": a card its PermissionRequest hook answers, left to it)
        seen.add(pid); const choice = t.answer || "yes"; await r.call("POST", "/answer", { project: w.chat, pid, choice, ...(choice === "no" ? { comment: "No to this one. Go on with the next item." } : {}) }); }
      await sleep(40);
    }
    if (!(st && st.result)) {
      log("  THE TURN DID NOT END after " + Math.round((Date.now() - at) / 1000) + " s. " + (inFlight ? "A model request was sent " + Math.round((Date.now() - inFlight.at) / 1000) + " s ago and has not been answered (" + inFlight.conv + "); Coder itself gives one up after 10 minutes." : "No model request is under way.") + " Waiting for an answer: " + JSON.stringify((st && st.asking) || null) + ". Its last events: " + ((st && st.events) || []).slice(-6).map((e) => e.type + (e.tool ? " " + e.tool : "") + (e.text ? " " + String(e.text).slice(0, 80) : "")).join(" | "));
      await r.call("POST", "/stop", { project: w.chat }).catch(() => null); throw new Error("turn " + (k + 1) + " did not end"); }
    messages = Array.isArray(st.result.messages) ? st.result.messages : messages;
    o.turns.push({ ev: st.events || [], status: st.result.status, text: String(st.result.text || ((st.events || []).filter((e) => e && e.type === "done").pop() || {}).text || ""), messages, sys: textOf((((REC.main.convo || [])[0]) || {}).content) });
  }
  o.ms = Date.now() - t0;
  // (Which recorded call made each expected one: the same tool and arguments, in order; live, else the next of that tool.)
  o.call = (turn, i) => {
    const want = s.turns[turn].calls[i], made = REC.main.calls.filter((x) => x.turn === turn && x.name === want[0]);
    const same = made.filter((x) => JSON.stringify(x.args) === JSON.stringify(want[1]));
    const nth = s.turns[turn].calls.slice(0, i).filter((y) => y[0] === want[0] && JSON.stringify(y[1]) === JSON.stringify(want[1])).length;
    if (same[nth] || DRY) return same[nth] || null;
    // (Live, Grok may write the same file's path another way: a read of a file by that name is that call.)
    const base = (p) => String(p || "").split(/[\\/]/).pop(), file = (x) => x.file_path || x.path || "";
    return want[0] === "read" && file(want[1]) ? made.filter((x) => base(file(x.args)) === base(file(want[1]))).pop() || null : null;
  };
  o.out = (turn, i) => { const x = o.call(turn, i); return x && x.out !== null ? x.out : "(no such call)"; };
  o.ev = (turn, type) => (o.turns[turn] ? o.turns[turn].ev : []).filter((e) => e && e.type === type);
  o.cards = (turn) => o.ev(turn, "permission");
  o.listing = () => (REC.main.notes.filter((t) => /The following skills are available for use with the skill tool:/.test(t)).pop() || "");
  o.line = (name) => (o.listing().split("\n").find((l) => l === "- " + name || l.startsWith("- " + name + ": ") || l.startsWith("- " + name + " (")) || "");
  return o;
}
async function done(o, c) { try { if (o) { o.r.endCommands(); await o.r.close(); } } catch { /* gone */ } await sleep(WIN ? 400 : 60); try { rmSync(c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }

const { SCENARIOS } = await import("./plugins-ai-scenarios.mjs");
const SCEN = SCENARIOS({ DRY, WIN, put, installLocal, connector, REC: () => REC, P, UID, symlinkSync, join, sleep });
// (HOOKS, THE SANDBOX, A FOLDER'S CONNECTORS AND PLUGINS AS THE PERSON USES THEM, features-chs-scenarios.mjs: with the scripted
// model only, and only when asked for, by their ids or "fx-all". 2026-12-22.)
if (DRY && ONLY.some((x) => x.startsWith("fx-"))) {
  const { FEATURES } = await import("./features-chs-scenarios.mjs");
  const more = FEATURES({ WIN, put, installLocal, connector, REC: () => REC, join, sleep });
  if (ONLY.includes("fx-all")) ONLY.splice(ONLY.indexOf("fx-all"), 1, ...more.map((x) => x.id));
  SCEN.push(...more);
}
// (THE ACCOUNT'S PLUGINS AND SKILLS AS THE PERSON USES THEM, features-plugins-scenarios.mjs: the same way, "fp-all" or their ids.)
if (DRY && ONLY.some((x) => x.startsWith("fp-"))) {
  const more = (await import("./features-plugins-scenarios.mjs")).PLUGIN_FEATURES({ WIN, put, REC: () => REC, P, UID, join, sleep });
  if (ONLY.includes("fp-all")) ONLY.splice(ONLY.indexOf("fp-all"), 1, ...more.map((x) => x.id));
  SCEN.push(...more);
}

// ── Run ──
const transcript = () => {for (const conv of ["main", "sub"]) for (const x of REC[conv].calls) { log((conv === "sub" ? "  [helper] " : "") + "> " + x.name + " " + JSON.stringify(x.args).slice(0, 220)); log("    -> " + String(x.out ?? "(no answer)").slice(0, 700).replace(/\n/g, "\n       ") + (String(x.out || "").length > 700 ? " … (" + x.out.length + " characters)" : "")); } };
// (Asked for by name: in the order asked, so the most important ones come first under the budget.)
const LIST = SCEN.filter((s) => (!ONLY.length || ONLY.includes(s.id)) && (DRY || s.live)).sort((a, b) => ONLY.indexOf(a.id) - ONLY.indexOf(b.id));
log("plugins-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + (DRY ? "scripted" : CODER_DEFAULT_MODEL) + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
let scenNo = 0;
for (const s of LIST) {
  if (!DRY && (OVER || wouldPass())) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = usd();
  REC = { turn: 0, main: { calls: [], notes: [], reqs: [], convo: [] }, sub: { calls: [], notes: [], reqs: [], convo: [] } };
  const c = computer(); let o = null, error = ""; const checks = [];
  try {
    // (A chat of its own each: a skill's hooks stay with their chat in this process, and one scenario's hook refused another's command.)
    const w = await worker("local-pluginsai" + (++scenNo), c.proj);
    if (s.setup) await s.setup(c, w);
    o = await run(s, c, w);
    transcript();
    if (OVER) { error = "stopped midway: the budget is reached ($" + usd().toFixed(2) + ")"; }
    else for (const [name, f] of s.checks(o, c, w)) {
      let pass = false, detail = "";
      try { const g = await f(); [pass, detail] = Array.isArray(g) ? g : [!!g, ""]; } catch (e) { detail = "check error: " + String((e && e.message) || e); }
      checks.push({ name, pass: !!pass, detail: String(detail ?? "").replace(/\s+/g, " ").split(c.top).join("<tmp>").slice(0, 400) });
      log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + checks[checks.length - 1].detail.slice(0, 240) : ""));
    }
  } catch (e) { error = String((e && e.stack) || e).slice(0, 800); log("ERROR " + error); if (!o) transcript(); }
  if (!DRY) log("  spent $" + (usd() - before).toFixed(3) + " (total $" + usd().toFixed(3) + ")");
  results.push({ id: s.id, what: s.what, error, ms: o ? o.ms : 0, usd: usd() - before, checks });
  await done(o, c);
}
log("\n═════ RESULTS (" + SET + ") ═════");
for (const r of results) { if (r.skipped || r.error) log("| " + r.id + " | " + (r.skipped || "ERROR " + r.error.split("\n")[0]) + " |"); for (const k of r.checks) if (!k.pass) log("| " + r.id + " | " + k.name + " | **FAIL** | " + k.detail.slice(0, 160) + " |"); }
const total = results.reduce((n, r) => n + r.checks.length, 0), fails = results.reduce((n, r) => n + r.checks.filter((k) => !k.pass).length, 0);
if (!DRY) log("model calls " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(3) + " by xAI's own count");
log("checks: " + (total - fails) + " of " + total + " passed; scenarios with an error: " + results.filter((r) => r.error).length);
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
