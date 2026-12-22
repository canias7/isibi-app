// EVERY PARAMETER OF EVERY TOOL, GIVEN WRONG (2026-12-22). The calls are made from the tools' own definitions
// (test/tool-facets.mjs), so a new tool or a new parameter is tried here without a line written for it. For each tool, with
// everything else about the call right (GOOD below):
//   each parameter with a value of every type its definition refuses, nested ones too;
//   each required one left out; a parameter the tool doesn't have; a value outside each list of values;
//   one under and one over each limit.
// What is right (Claude Code's tools check their input against a strict schema before anything else): the call is refused, its
// answer names the parameter, no card is shown and nothing runs. Where Claude Code's own tool takes such a value, or Coder's
// tool says what it does with it, TAKES says so, with the reason.
//
// Coder's real local runner (container/coder-local.mjs), a scripted model, no AI call and no internet: Coder's server and the
// Browser pane are stand-ins that fail the test when a refused call reaches them. PARAMS_ONLY: tools, comma-separated.
// PARAMS_OUT: where the log and results-<set>.json go. Free: `npm test` (tool-params-1222.test.mjs) and the test buttons' suite
// "params-dry".
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { toolDefs, wrongCalls } from "./tool-facets.mjs";
import { RIGHT } from "./params-right.mjs";
import { GOOD, GOOD_FOR, NEEDS, TAKES, NAMED, NOT_IN_A_LOCAL_CHAT, ELSEWHERE } from "./params-expected.mjs";

const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + "-dry";
const OUT = process.env.PARAMS_OUT || join(tmpdir(), "params-live");
const QUIET = process.env.PARAMS_QUIET === "1";
const ONLY = String(process.env.PARAMS_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "params-" + SET + ".log");
writeFileSync(LOG, "");
const log = (t) => { appendFileSync(LOG, String(t) + "\n"); if (!QUIET) console.log(String(t)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && (p.text ?? p.content)) || "").join("") : c == null ? "" : JSON.stringify(c));

const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "params-")));
const home = join(top, "home"), proj = join(home, ".coder", "repos", "ana__shop");
mkdirSync(proj, { recursive: true });
writeFileSync(join(proj, "a.txt"), "WORD\n"); writeFileSync(join(proj, "a.html"), "<h1>A page</h1>\n");
writeFileSync(join(proj, "n.ipynb"), JSON.stringify({ cells: [{ cell_type: "code", id: "c1", metadata: {}, source: ["x = 1"], outputs: [], execution_count: null }], metadata: {}, nbformat: 4, nbformat_minor: 5 }));
const git = (...a) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: proj });
git("init", "-q", "-b", "main"); git("add", "-A"); git("commit", "-qm", "first"); git("remote", "add", "origin", "https://github.com/ana/shop.git");
const filesNow = () => readdirSync(proj, { recursive: true }).map(String).filter((f) => !/^\.git([\\/]|$)/.test(f)).sort().join("\n");
const before = filesNow();
const env = {};
for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_|^CLAUDE|^CODER_(?!RECORD)/i.test(k)) env[k] = v;
Object.assign(env, { HOME: home, ...(WIN ? { USERPROFILE: home } : { SHELL: "/bin/bash" }), CODER_ENABLE_PROMPT_SUGGESTION: "false" });

// (What a call reached outside the loop, by name: a refused one reaches nothing.)
let reached = [], asked = [], models = [];
const pane = RUN.makePaneHub(async (op, a) => { if (!["running", "tabs", "stage", "describe"].includes(op) && !["closeAll", "frameSites"].includes(a.op)) reached.push("the browser: " + op + (a.op ? " " + a.op : "")); if (op === "tabs") return { tabs: [{ id: 1, url: "", title: "" }], sel: 1, max: 5 }; if (op === "running") return false; throw new Error("the stand-in browser"); });
const SETUP = new Set(["gh_status", "git_token"]);
const fetchFn = async (_u, init = {}) => {
  let b = {}; try { b = JSON.parse(String(init.body || "{}")); } catch { /* not ours */ }
  if (b.action && !SETUP.has(b.action)) asked.push(b);
  if (b.action && !SETUP.has(b.action)) reached.push("Coder's server: " + b.action);
  return new Response(JSON.stringify(b.action === "gh_status" ? { connected: true } : { error: "error: the stand-in server" }), { status: 200, headers: { "content-type": "application/json" } });
};
const peer = async (op) => { if (op !== "list") reached.push("the other chats: " + op); return op === "list" ? [] : { error: "the stand-in chats" }; };

/** One turn: `calls` ([tool, args]) one after the other. → each one's answer and what it reached, and the tools offered. */
let turnNo = 0;
async function turn(calls, need = {}) {
  if (need.pre) calls = [need.pre, ...calls];
  const chat = "c" + String(++turnNo).padStart(4, "0") + Math.random().toString(16).slice(2, 11).padEnd(9, "0"), got = [], offered = new Set();
  const names = [...new Set(calls.map((c) => c[0]))];
  let k = -1, loaded = false, n = 0;
  const send = async (req) => {
    const msgs = req.messages || [], usage = { in: 1, out: 1 };
    const say = (content) => ({ message: { role: "assistant", content }, usage });
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(msgs))) { reached.push("the safety checker"); return say('{"decision":"allow"}'); }
    if (!(req.tools || []).length) { reached.push("the model, a second time"); models.push({ model: req.model, effort: req.effort, system: textOf((msgs[0] || {}).content) }); return say("ok"); }
    // (A helper's own tool: the main chat starts one helper, which makes the calls.)
    const mainRound = /^You are Coder/.test(textOf(msgs[0].content));
    if (need.helper && mainRound) return n++ ? say("Done.") : { message: { role: "assistant", content: "", tool_calls: [{ id: "main", type: "function", function: { name: "agent", arguments: JSON.stringify({ description: "make calls", prompt: "make the calls", run_in_background: false }) } }] }, usage };
    if (!mainRound && !need.helper) { reached.push("a helper"); models.push({ helper: true, model: req.model, effort: req.effort || (req.reasoning && req.reasoning.effort), system: textOf(msgs[0].content) }); return (req.tools || []).some((t) => (t.function || t).name === "subagent_handback") ? { message: { role: "assistant", content: "", tool_calls: [{ id: "h" + ++n, type: "function", function: { name: "subagent_handback", arguments: '{"message":"done"}' } }] }, usage } : say("done"); }
    for (const t of req.tools) offered.add(t.name || (t.function && t.function.name));
    const last = [...msgs].reverse().find((m) => m.role === "tool");
    const call = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage });
    if (need.helper && !loaded) { loaded = true; reached = []; }
    if (!loaded) { loaded = true; reached = []; if (offered.has("tool_search")) return call("tool_search", { query: "select:" + names.join(","), max_results: 50 }, "load"); }
    if (k >= 0) got[k] = { out: last && last.tool_call_id === "k" + k ? textOf(last.content) : "(no answer)", reached, sent: asked, model: models };
    reached = []; asked = []; models = [];
    k++;
    return k < calls.length ? call(calls[k][0], calls[k][1], "k" + k) : need.helper ? call("subagent_handback", { message: "done" }, "last") : say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, home, chat, model: { url: "https://gofarther.dev/api/coder/model", token: "t", proof: "p", desktop: "d", chat }, send, fetchFn, env: { ...env, ...(need.env || {}) }, platform: process.platform, browser: pane, peer, login: {} });
  const cards = [];
  let st = null;
  try {
    const t = await r.call("POST", "/turn", { project: chat, text: "Tool test.", messages: [], kind: "github", mode: need.mode || "auto", effort: "low", rules: { allow: [], ask: [], deny: need.deny || [], toolsPage: startingChoices() } });
    if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 200));
    const t0 = Date.now(), done = new Set();
    while (Date.now() - t0 < 240_000) {
      st = (await r.call("GET", "/state?project=" + chat + "&since=0")).body;
      if (st && st.result) break;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !done.has(pid)) { done.add(pid); cards.push(k); await r.call("POST", "/answer", { project: chat, pid, ...(need.answer ? { choice: need.answer } : { choice: "no", comment: "No to this one, go on." }) }); }
      await sleep(20);
    }
    if (!(st && st.result)) { await r.call("POST", "/stop", { project: chat }).catch(() => null); }
  } finally { try { r.endCommands(); await r.close(); } catch { /* gone */ } }
  for (const c of cards) if (got[c]) got[c].reached.push("a card");
  if (need.pre) got.shift();
  return { got, offered, events: (st && st.events) || [] };
}

const defs = await toolDefs(), results = [];
const add = (tool, name, pass, detail) => { results.push({ tool, name, pass: !!pass, detail: String(detail || "").replace(/\s+/g, " ").slice(0, 300) }); log("  " + (pass ? "PASS" : "FAIL") + "  " + tool + ": " + name + (pass && !process.env.PARAMS_VERBOSE ? "" : "  — " + results[results.length - 1].detail)); };
const list = [...defs.keys()].filter((n) => (!ONLY.length || ONLY.includes(n)) && !Object.hasOwn(ELSEWHERE, n)).sort();
log("params: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | " + list.length + " tools");
try {
  // The tools a local chat doesn't have: called anyway, they are not there.
  const off = list.filter((n) => Object.hasOwn(NOT_IN_A_LOCAL_CHAT, n));
  if (off.length) {
    const o = await turn(off.map((n) => [n, GOOD[n] || {}]));
    off.forEach((n, i) => add(n, "not offered in a local chat, and not there when called (" + NOT_IN_A_LOCAL_CHAT[n] + ")", !o.offered.has(n) && /no such tool/i.test(o.got[i] ? o.got[i].out : "") && !o.got[i].reached.length, o.got[i] ? o.got[i].out + " " + o.got[i].reached.join(", ") : "never answered"));
  }
  const on = list.filter((n) => !off.includes(n));
  const groups = new Map(); // what the chat needs → its calls
  for (const n of on) {
    if (!GOOD[n]) { add(n, "test/params-expected.mjs has a good call for it (GOOD)", false, "a new tool: add one"); continue; }
    const need = JSON.stringify(NEEDS[n] || {});
    if (!groups.has(need)) groups.set(need, []);
    for (const w of wrongCalls(defs.get(n), GOOD[n], GOOD_FOR[n])) groups.get(need).push([n, w]);
  }
  // (A turn at most 60 calls, so its conversation stays small and quick.)
  // (The ones that may run, an optional parameter given as null, come last: what they start is not laid to the others.)
  const sets = [...groups].flatMap(([need, all]) => [all.filter(([, w]) => !w.optionalNull), all.filter(([, w]) => w.optionalNull)].map((calls) => [need, calls]));
  for (const [need, calls] of sets) for (let i = 0; i < calls.length; i += 60) {
    const part = calls.slice(i, i + 60), o = await turn(part.map(([n, w]) => [n, w.args]), JSON.parse(need));
    part.forEach(([n, w], k) => {
      const g = o.got[k] || { out: "(never made: the turn had ended)", reached: [] };
      const takes = (TAKES[n] || []).find((t) => t.at.test(w.what));
      if (takes) { add(n, w.what + ": " + takes.why, takes.out.test(g.out), g.out); return; }
      // (An optional parameter given as null: refused, or taken as left out, which changes nothing.)
      if (w.optionalNull && !/^\(no answer|no such tool/i.test(g.out)) { add(n, w.what + ": refused, or taken as left out", !!g.out, g.out); return; }
      const refused = /^(error|InputValidationError)/i.test(g.out) && !/no such tool/i.test(g.out);
      const named = !w.name || g.out.includes(w.name) || (NAMED[n] && NAMED[n].test(g.out));
      add(n, w.what + ": refused, naming it, and nothing happens", refused && named && !g.reached.length, (g.reached.length ? "[reached " + g.reached.join(", ") + "] " : "") + (refused && !named ? "[not named] " : "") + g.out);
    });
  }
  if (!ONLY.length) add("(all)", "the project's files are as they were", filesNow() === before, filesNow());
  // The values no other scenario gives, each with what it does.
  const right = RIGHT.filter((r) => !ONLY.length || ONLY.includes(r.tool)), kinds = new Map();
  for (const r of right) { const k = JSON.stringify(r.need || {}); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(r); }
  for (const [need, list1] of kinds) {
    const o = await turn(list1.map((r) => [r.tool, r.args]), JSON.parse(need));
    list1.forEach((r, k) => {
      const g = { sent: [], model: [], reached: [], out: "(never made: the turn had ended)", ...(o.got[k] || {}), events: o.events, read: (f) => readFileSync(join(proj, f), "utf8"), exists: (f) => existsSync(join(proj, f)) };
      let v; try { v = r.want(g.out, g); } catch (e) { v = [false, "check error: " + e.message]; }
      add(r.tool, "(right) " + r.name, v[0], (v[1] ? v[1] + " · " : "") + g.out);
    });
  }
} finally { await sleep(200); try { rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }
const bad = results.filter((r) => !r.pass);
log("\n═════ RESULTS (" + SET + ") ═════");
for (const r of bad) log("FAIL " + r.tool + " | " + r.name + " | " + r.detail);
log("checks: " + (results.length - bad.length) + " of " + results.length + " passed" + (bad.length ? ", " + bad.length + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, results }, null, 1));
process.exit(0);
