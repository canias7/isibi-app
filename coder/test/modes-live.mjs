// THE TOOLS OF SEVEN GROUPS IN EVERY MODE, UNDER EVERY SETTING, FROM THE CHAT AND FROM A HELPER (2026-12-22, the gap pass; the
// groups grep/glob/notebook_edit, web, asking you, task list and helpers of docs/tool-by-tool.md). Coder's real local runner in
// fresh temp folders; the model is always scripted, so there is no AI call. Every tool below is called once in:
//   each mode the page has: Manual, Auto and Plan;
//   each setting: as Coder starts; the tool's row on the Permissions page at Always allow, Ask and Never; a typed deny rule under
//   Claude Code's name and under Coder's; a typed ask rule; a typed allow rule;
//   both callers: the chat, and a foreground helper it starts.
// What each call did: "ran" (no card), "card" (a card, answered Yes, then it ran), "no" (refused with no card), "gone" (not among
// the tools it has). What each should be: `expected` below, by the page's rules and Claude Code's
// docs; the log has the whole table as seen. MODES_OUT: where the log goes.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + "-dry";
const OUT = process.env.MODES_OUT || join(tmpdir(), "modes-live");
const QUIET = process.env.MODES_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "modes-" + SET + ".log");
writeFileSync(LOG, "");
const log = (t) => { appendFileSync(LOG, String(t) + "\n"); if (!QUIET) console.log(String(t)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p && (p.text ?? p.content)) || "").join("") : c == null ? "" : JSON.stringify(c));

// Each tool: Coder's name, Claude Code's, its Permissions page row ("" where the page has none it can change), a call. `main`:
// the chat only; `asks`: its card is the call itself (a question), so a card is not counted as asking for permission.
const NB = JSON.stringify({ cells: [{ cell_type: "code", id: "c1", metadata: {}, source: ["x = 1"], outputs: [], execution_count: null }], metadata: {}, nbformat: 4, nbformat_minor: 5 });
const TOOLS = [
  { name: "grep", cc: "Grep", row: "", args: () => ({ pattern: "WORD" }) },
  { name: "glob", cc: "Glob", row: "", args: () => ({ pattern: "*.txt" }) },
  { name: "notebook_edit", cc: "NotebookEdit", row: "notebookedit", pre: (c) => ["read", { file_path: join(c.proj, "n.ipynb") }], args: (c) => ({ notebook_path: join(c.proj, "n.ipynb"), cell_id: "c1", new_source: "x = 2" }) },
  { name: "web_fetch", cc: "WebFetch", row: "webfetch", args: () => ({ url: "https://modes-test.invalid/", prompt: "x" }) },
  { name: "web_search", cc: "WebSearch", row: "websearch", args: () => ({ query: "modes test" }) },
  { name: "notify", cc: "PushNotification", row: "pushnotification", args: () => ({ message: "hi", status: "proactive" }) },
  { name: "send_user_file", cc: "SendUserFile", row: "", args: (c) => ({ files: [join(c.proj, "a.txt")], status: "normal" }) },
  { name: "ask_user", cc: "AskUserQuestion", row: "", main: true, own: true, args: () => ({ questions: [{ question: "Which one?", header: "Pick", multiSelect: false, options: [{ label: "A", description: "a" }, { label: "B", description: "b" }] }] }) },
  { name: "task_create", cc: "TaskCreate", row: "task-list", args: () => ({ subject: "One", description: "One thing" }) },
  { name: "task_list", cc: "TaskList", row: "task-list", args: () => ({}) },
  { name: "list_agents", cc: "ListAgents", row: "listagents", args: () => ({}) },
  { name: "agent", cc: "Agent", row: "", args: () => ({ description: "a helper", prompt: "[[inner]] Say hi.", run_in_background: false }) },
  { name: "workflow", cc: "Workflow", row: "workflow", main: true, args: () => ({ script: "export const meta = { name: 'tiny', description: 'Tiny' }\nreturn 1" }) },
  { name: "read", key: "read outside", cc: "Read", row: "", args: (c) => ({ file_path: join(c.top, "out.txt") }) },
  { name: "write", key: "write outside", cc: "Write", row: "write", args: (c) => ({ file_path: join(c.top, "made.txt"), content: "x\n" }) },
  { name: "monitor", cc: "Monitor", row: "monitor", args: () => ({ command: "echo hi", description: "says hi" }) },
];
/**
 * WHAT EACH CELL SHOULD BE, by the page's own rules (coder-toolchoices.mjs) and Claude Code's permissions page ("Rules are
 * evaluated in order: deny -> ask -> allow"):
 *   a deny rule, or the row at Never: refused, and never a card; a helper is not even given the tool, nor the chat Grep and Glob;
 *   an ask rule: a card in every mode, Auto and Plan too (a question is its own card);
 *   an allow rule or the row at Always allow: no card, except what no whole-tool allow opens: a write outside the chat's folders
 *   anywhere, and in Plan an edit; a row set to Ask in Auto is Always allow there (Auto's rows have no Ask);
 *   nothing set: the row's starting value (Ask in Manual for the ones that change or send things, Always allow in Auto).
 * `where`: "read outside" follows the row for reading outside (Ask in Manual, Always allow in Auto), which these settings leave
 * alone. In Plan a page fetch or a search with no rule goes to Auto's checker ("Use Auto's checker in Plan", on by default).
 */
const ASKS = new Set(["notebook_edit", "web_fetch", "web_search", "workflow", "write outside", "monitor"]);
function expected(who, t, mode, setting) {
  const k = keyOf(t);
  const never = setting.kind === "deny" || (setting.row === "deny" && !!t.row);
  if (never) return k === "agent" && who === "helper" ? "ran" : who === "helper" || t.name === "grep" || t.name === "glob" ? "gone" : "no";
  if (t.own) return "ran";
  if (setting.kind === "ask") return "card";
  if (k === "write outside") return "card";
  if (k === "read outside") return setting.kind === "allow" || mode === "auto" ? "ran" : "card";
  if (k === "notebook_edit" && mode === "plan") return "card";
  if (setting.kind === "allow" || (setting.row === "allow" && t.row)) return "ran";
  if (mode === "auto") return "ran";
  if (mode === "plan" && (k === "web_fetch" || k === "web_search")) return "ran";
  if (setting.row === "ask" && t.row) return "card";
  return ASKS.has(k) ? "card" : "ran";
}
const keyOf = (t) => t.key || t.name;
const MODES = ["default", "auto", "plan"];
const SETTINGS = [
  { id: "start" }, { id: "row allow", row: "allow" }, { id: "row ask", row: "ask" }, { id: "row never", row: "deny" },
  { id: "deny CC", kind: "deny", by: "cc" }, { id: "deny own", kind: "deny", by: "name" }, { id: "ask CC", kind: "ask", by: "cc" }, { id: "allow CC", kind: "allow", by: "cc" },
];

function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "modes-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "WORD\n"); writeFileSync(join(top, "out.txt"), "OUTSIDE\n"); writeFileSync(join(proj, "n.ipynb"), NB);
  return { top, home, proj };
}
function envFor(c) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^CLAUDE|^CODER_/i.test(k)) e[k] = v;
  return { ...e, HOME: c.home, ...(WIN ? {} : { SHELL: "/bin/bash" }), CODER_ENABLE_PROMPT_SUGGESTION: "false", CODER_DISABLE_AGENT_PROGRESS_SUMMARIES: "1" };
}

/** One turn: every tool called once by `who`, one call a message; what each did. */
async function turnOf(mode, setting, who, tools) {
  const c = computer(), t00 = Date.now();
  const choices = startingChoices();
  const pre = mode === "auto" ? "auto:" : "";
  const rules = { allow: [], ask: [], deny: [] };
  for (const t of tools) {
    if (setting.row && t.row) choices[pre + t.row] = setting.row;
    if (setting.kind) { const n = t[setting.by]; if (!rules[setting.kind].includes(n)) rules[setting.kind].push(n); }
  }
  // (Grep and Glob are there on Windows, and wherever Bash is denied; monitor goes with Bash, so it is tried in turns of its own.)
  if (tools.some((t) => t.name === "grep")) rules.deny.push("Bash", ...(WIN ? ["PowerShell"] : []));
  // (The deny of the agent tool itself would leave no helper to try.)
  if (who === "helper") for (const k of ["deny"]) rules[k] = rules[k].filter((r) => r !== "Agent" && r !== "agent");
  const list = [];
  for (const t of tools) { if (t.pre) list.push({ pre: true, name: t.pre(c)[0], args: t.pre(c)[1] }); list.push({ t, name: t.name, args: t.args(c) }); }
  const outs = new Map(); let offered = [], n = 0;
  const send = async (req) => {
    const msgs = req.messages || [], all = JSON.stringify(msgs);
    const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
    if (/safety checker of Coder's auto mode/.test(all)) return say('{"decision":"allow"}');
    const names = (req.tools || []).map((x) => (x.function ? x.function.name : x.name));
    if (!names.length) return say("ok");
    if (!/^You are Coder/.test(textOf(msgs[0].content)) && msgs.some((m) => m.role === "user" && /^\s*\[\[inner\]\]/.test(textOf(m.content)))) return names.includes("subagent_handback") ? { message: { role: "assistant", content: "", tool_calls: [{ id: "in" + ++n, type: "function", function: { name: "subagent_handback", arguments: JSON.stringify({ message: "hi" }) } }] }, usage: { in: 1, out: 1 } } : say("hi");
    const inHelper = msgs.some((m) => m.role === "user" && /\[\[outer\]\]/.test(textOf(m.content))) && !/^You are Coder/.test(textOf(msgs[0].content));
    const call = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
    if (who === "helper" && !inHelper) return msgs.some((m) => m.role === "assistant") ? say("done") : call("agent", { description: "outer", prompt: "[[outer]] Make the calls.", run_in_background: false }, "outer");
    for (const m of msgs) if (m.role === "tool") outs.set(m.tool_call_id, textOf(m.content));
    offered = [...new Set([...offered, ...names])];
    // (The held-back tools are loaded first, as Grok loads them.)
    const did = msgs.filter((m) => m.role === "assistant").length;
    if (did === 0 && names.includes("tool_search")) return call("tool_search", { query: "select:" + tools.map((t) => t.name).join(","), max_results: 50 }, "ts");
    const k = did - (outs.has("ts") ? 1 : 0);
    if (k < list.length) return call(list[k].name, list[k].args, "k" + k);
    return names.includes("subagent_handback") ? call("subagent_handback", { message: "done" }, "hb") : say("done");
  };
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send, env: envFor(c), platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const project = "local-modes-" + Math.random().toString(16).slice(2, 10);
  const cards = [];
  let st = null;
  try {
    const t = await r.call("POST", "/turn", { project, text: "Tool test.", messages: [], mode, effort: "low", rules: { ...rules, toolsPage: choices } });
    if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 200));
    const t0 = Date.now(), done = new Set();
    while (Date.now() - t0 < 120_000) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      if (st && st.result) break;
      // (The page's word on each notify: shown.)
      for (const e of (st && st.events) || []) if (e.type === "notify" && e.nid && !done.has(e.nid)) { done.add(e.nid); await r.call("POST", "/answer", { project, pid: e.nid, choice: "notified", localSent: true }); }
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !done.has(pid)) {
        done.add(pid);
        const e = ((st.events || []).find((x) => x && x.pid === pid)) || {};
        cards.push({ id: String(e.id || ""), type: e.type, tool: e.tool || "" });
        await r.call("POST", "/answer", e.type === "question" ? { project, pid, choice: "answers", answers: [{ options: [0] }] } : { project, pid, choice: "yes" });
      }
      await sleep(25);
    }
  } finally { try { r.endCommands(); await r.close(); } catch { /* gone */ } try { rmSync(c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }
  const got = {};
  list.forEach((x, k) => {
    if (x.pre) return;
    const out = outs.get("k" + k);
    const asked = cards.some((y) => y.id === "k" + k || y.id.endsWith("-k" + k));
    got[keyOf(x.t)] = out === undefined ? "?" : /no such tool|No such tool available/i.test(out) ? "gone" : /has been denied|doesn't want to proceed|denied by|is set to Never|not allowed|only a subagent|plan mode|Plan mode is on/i.test(out.slice(0, 400)) ? "no" : asked ? "card" : "ran";
    got[keyOf(x.t) + ":out"] = (out || "").slice(0, 160).replace(/\n/g, " ");
  });
  if (!(st && st.result)) got["(turn)"] = "never ended";
  if (process.env.MODES_TIMES) appendFileSync(join(OUT, "times.txt"), [who, mode, setting.id, tools.length, Date.now() - t00].join(" ") + "\n");
  return { got, cards, offered };
}

const results = [];
const COLS = SETTINGS.map((s) => s.id);
const jobs = [];
// (A runner a process, as the desktop app has one a folder: the jobs are shared out over four processes.)
const SHARD = process.env.MODES_SHARD ? process.env.MODES_SHARD.split("/").map(Number) : null;
for (const who of ["chat", "helper"]) for (const mode of MODES) for (const setting of SETTINGS) for (const part of ["search", "outside", "rest"]) jobs.push({ who, mode, setting, part });
const seen = {};
// (Grep and Glob need Bash denied; a deny of Read would stop the notebook's own first read: each in turns of its own.)
const partOf = (t) => (t.name === "grep" || t.name === "glob" ? "search" : t.key ? "outside" : "rest");
if (SHARD) {
  for (const [i, j] of jobs.entries()) {
    if (i % SHARD[1] !== SHARD[0]) continue;
    const tools = TOOLS.filter((t) => (j.who === "chat" || !t.main) && partOf(t) === j.part);
    let o = null, error = "";
    try { o = await turnOf(j.mode, j.setting, j.who, tools); } catch (e) { error = String((e && e.stack) || e).slice(0, 400); }
    for (const t of tools) seen[[j.who, keyOf(t), j.mode, j.setting.id].join("|")] = { saw: error ? "error: " + error : o.got[keyOf(t)], out: o ? o.got[keyOf(t) + ":out"] : "", ...(o && o.got["(turn)"] ? { turn: o.got["(turn)"] } : {}) };
  }
  writeFileSync(process.env.MODES_PART, JSON.stringify(seen));
  process.exit(0);
}
const N = Number(process.env.MODES_AT_ONCE) || 4;
await Promise.all(Array.from({ length: N }, (_, i) => new Promise((ok, no) => {
  const part = join(OUT, "part-" + i + ".json");
  const p = spawn(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, MODES_SHARD: i + "/" + N, MODES_PART: part, MODES_OUT: join(OUT, "p" + i), MODES_QUIET: "1" }, stdio: ["ignore", "ignore", "inherit"], windowsHide: true });
  p.on("exit", (code) => { try { Object.assign(seen, JSON.parse(readFileSync(part, "utf8"))); ok(); } catch (e) { no(new Error("part " + i + " ended " + code + ": " + e.message)); } });
})));
for (const who of ["chat", "helper"]) for (const t of TOOLS.filter((x) => who === "chat" || !x.main)) for (const mode of MODES) {
  log((who + " " + keyOf(t) + " " + mode).padEnd(36) + COLS.map((s) => (seen[[who, keyOf(t), mode, s].join("|")] || { saw: "??" }).saw.padEnd(7).slice(0, 7)).join(" | "));
}
writeFileSync(join(OUT, "seen-" + SET + ".json"), JSON.stringify(seen, null, 1));
let n = 0; const failed = [];
for (const who of ["chat", "helper"]) for (const t of TOOLS.filter((x) => who === "chat" || !x.main)) for (const mode of MODES) for (const s of SETTINGS) {
  n++;
  const x = seen[[who, keyOf(t), mode, s.id].join("|")] || { saw: "never tried" }, want = expected(who, t, mode, s);
  if (x.saw !== want || x.turn) failed.push({ cell: [who, keyOf(t), mode, s.id].join(" | "), want, saw: x.saw + (x.turn ? " (" + x.turn + ")" : ""), out: x.out });
}
for (const f of failed) log("  FAIL  " + f.cell + ": expected " + f.want + ", saw " + f.saw + "  — " + f.out);
log("checks: " + (n - failed.length) + " of " + n + " passed" + (failed.length ? ", " + failed.length + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, total: n, failed }, null, 1));
process.exit(0);
