// THE SCHEDULING TOOLS AT THEIR FULL PARAMETERS AND LIMITS (2026-12-21; the tool-by-tool program, group 6: every parameter and
// limit). Testing only: what differs from Claude Code is recorded as a finding (docs/tool-by-tool.md, the scheduling
// section, IDs SC…), not fixed here.
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, the code the desktop app's Local mode starts) and its
// agent loop, each scenario in a fresh temp folder with its own home, and the desktop app's own Schedule-page scheduler
// (desktop/scheduled.js makeScheduled, not started) answering list/create/update_scheduled_task. Two ways to run:
//   SCHEDAI_DRY=1   no AI call: a scripted model makes each scenario's tool calls exactly as written (free; run by `npm test`
//                   through sched-limits-1221.test.mjs, and by the test buttons' suite "sched-dry")
//   otherwise       real Grok at effort Low, told to make the same calls (PAID; the test buttons' suite "sched-ai"). The model
//                   calls are shaped as files-ai-live.mjs shapes them; XAI_API_KEY is read once, taken out of this process's
//                   environment and never printed.
// What each scheduled prompt does when it comes due (the page's timer, the Schedule page's every-minute check, sleep and
// catch-up, time zones) is checked without a model in sched-limits-1221.test.mjs.
// SCHEDAI_ONLY: scenario ids, comma-separated. SCHEDAI_MAX_USD: stop starting scenarios past this (default 1.2). SCHEDAI_OUT:
// where the log and results-<set>.json go. SCHEDAI_ZONE: the owner's time zone the page sends (default this machine's).
// Each check is read from what the tool returned, the turn's result and the disk, never from Grok's words.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, realpathSync, rmSync, symlinkSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { passOn, topFolder } from "./live-answer.mjs";
import * as RUN from "../container/coder-local.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.SCHEDAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ONLY = String(process.env.SCHEDAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
// (A smaller budget for one press: "max=0.4" among the scenarios. It only lowers the limit, never over $1.20.)
const LOWER = ONLY.filter((x) => /^max=\d/.test(x)).map((x) => Number(x.slice(4)));
for (let i = ONLY.length - 1; i >= 0; i--) if (/^max=/.test(ONLY[i])) ONLY.splice(i, 1);
const MAX_USD = Math.min(1.2, Number(process.env.SCHEDAI_MAX_USD || 1.2), ...LOWER);
const OUT = process.env.SCHEDAI_OUT || join(tmpdir(), "sched-ai");
const QUIET = process.env.SCHEDAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "sched-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
// (What the safety checker was asked to judge, each request's text: owner's call O2, 2026-12-21.)
const CHECKED = [];
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("ai-live/" + SET);
function usageOf(text) {
  try { const j = JSON.parse(text); return j && j.usage; } catch { /* a stream */ }
  let u = null;
  for (const line of String(text).split("\n")) {
    if (!line.startsWith("data:") || !line.includes("\"usage\"")) continue;
    try { const j = JSON.parse(line.slice(5).trim()); const x = (j.response && j.response.usage) || j.usage; if (x) u = x; } catch { /* a piece */ }
  }
  return u;
}
async function workerLike(url, opts) {
  if (!/\/api\/coder\/model$/.test(String(url))) throw new Error("unexpected address " + url);
  const bodyText = String(opts.body);
  // (THE HARD STOP, 2026-12-22: before each paid call, room for one as dear as the dearest so far, or it is not made.)
  if (capped || usd() + Math.max(0.05, dearest) > MAX_USD) { if (!capped) log("  THE $" + MAX_USD + " STOP: no more paid calls"); capped = true; return new Response(JSON.stringify({ error: { message: "the test's budget is spent" } }), { status: 400, headers: { "content-type": "application/json" } }); }
  const wasUsd = usd();
  const made = modelCallBody(new TextEncoder().encode(bodyText), { models, cacheKey });
  if (made.error) return new Response(JSON.stringify({ error: { message: made.error } }), { status: made.status, headers: { "content-type": "application/json" } });
  return passOn(fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } }), (text, how) => {
    usage.calls++;
    if (/safety checker of Coder's auto mode/.test(bodyText)) { usage.checker++; CHECKED.push(bodyText); }
    const u = usageOf(text);
    if (u) {
      usage.input += Number(u.input_tokens) || 0;
      usage.output += Number(u.output_tokens) || 0;
      usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0;
      usage.ticks += Number(u.cost_in_usd_ticks) || 0;
      dearest = Math.max(dearest, usd() - wasUsd);
    }
    if (!how.ok) log("  MODEL " + how.status + ": " + text.slice(0, 300));
    if (how.headersMs > 30_000 || how.gapMs > 30_000 || how.cut) log("  MODEL slow: first answer after " + Math.round(how.headersMs / 1000) + " s, longest silence " + Math.round(how.gapMs / 1000) + " s" + (how.cut ? ", given up by Coder" : ""));
  });
}
const usd = () => usage.ticks / 1e10;
let capped = false, dearest = 0;
const realSend = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: workerLike });
let dryQueue = [];
const drySend = async (req) => {
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) { CHECKED.push(JSON.stringify(req.messages || [])); return say('{"decision":"allow"}'); }
  if (!(req.tools || []).length) return say("ok");
  const next = dryQueue.shift();
  if (!next) return say("ok (dry run)");
  return { message: { role: "assistant", content: "", tool_calls: [{ id: "d" + Math.random().toString(16).slice(2, 8), type: "function", function: { name: next[0], arguments: JSON.stringify(next[1]) } }] }, usage: { in: 1, out: 1 } };
};

// ── A person's computer in a temp folder ──
const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" });
function computer() {
  const top = topFolder("schedai-", !DRY || process.env.SCHEDAI_SAME === "1");
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  return { top, home, proj, p: (...x) => join(proj, ...x) };
}
const put = (file, text) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, text); };
const link = (target, at, type) => { try { symlinkSync(target, at, type); return true; } catch { return false; } };
function envFor(c, extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_TOKEN/i.test(k)) e[k] = v;
  e.HOME = c.home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  return { ...e, ...extra };
}

// ── One turn ──
// (Every model request of the turn: the longest one holds the whole conversation, each tool call and its answer.)
let REQS = [];
const sendFor = (base) => async (req) => { REQS.push(req); return base(req); };
async function live(s, c, calls) {
  const env = envFor(c, s.env || {});
  REQS = [];
  const peer = async (op, a) => (op === "sched" && c.sched ? c.sched.fromChat({ op: String((a && a.op) || ""), folder: c.proj, args: (a && a.args) || {} }) : { error: "not wired" });
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send: sendFor(DRY ? drySend : realSend), env, platform: process.platform, peer, ...(WIN ? { login: {} } : {}) });
  const project = "local-schedai-" + Math.random().toString(16).slice(2, 10);
  const t0 = Date.now();
  const prompt = s.prompt ? s.prompt(c) : promptFor(calls, s.ask, s.together);
  const schedule = { crons: [], wake: null, zone: ZONE, ...(s.schedule ? s.schedule(c, t0) : {}) };
  const t = await r.call("POST", "/turn", { project, text: prompt, messages: [], mode: s.mode || "auto", allowBypass: true, effort: "low", schedule, rules: { allow: s.allow || [], ask: s.askRules || [], deny: s.deny || [], toolsPage: { ...startingChoices(), ...(s.toolsPage || {}) } } });
  if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 300));
  let st = null; const answered = new Set();
  while (Date.now() - t0 < (s.waitMs || 480_000)) {
    st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    if (st && st.result) break;
    const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !answered.has(pid)) { answered.add(pid); const choice = s.answer || "no"; await r.call("POST", "/answer", { project, choice, pid, ...(choice === "no" ? { comment: "No to this one. Go on with the next item." } : {}) }); }
    await sleep(200);
  }
  if (!(st && st.result)) await r.call("POST", "/stop", { project }).catch(() => null);
  return { c, r, project, st, prompt, ev: (st && st.events) || [], ms: Date.now() - t0, result: (st && st.result) || {}, steps: stepsOf(REQS, (st && st.events) || []) };
}
function promptFor(calls, ask, together) {
  const lines = calls.map(([tool, args], k) => "(" + (k + 1) + ") " + tool + " " + JSON.stringify(args));
  return "Tool test. Make exactly these tool calls, " + (together ? "all of them together in one message (none needs another's answer)" : "one at a time") + ", in this order, with exactly these arguments (no others, nothing added or left out, even when an argument looks wrong or is missing on purpose; load a tool with tool_search first if it is deferred, but use no other tool; don't retry or fix one that fails or is refused, go on with the next):\n" + lines.join("\n") + "\nThen " + (ask || "give a short table: call number, and what came back (one line each).");
}
/** Each tool call of the turn, with its arguments, its answer and the cards it showed. */
function stepsOf(reqs, ev) {
  let msgs = [];
  for (const q of reqs) if (Array.isArray(q.messages) && q.messages.length > msgs.length) msgs = q.messages;
  const out = [], by = new Map();
  for (const m of msgs) {
    if (m.role === "assistant" && Array.isArray(m.tool_calls)) for (const tc of m.tool_calls) {
      let args = {}; try { args = typeof tc.function.arguments === "string" ? JSON.parse(tc.function.arguments || "{}") : tc.function.arguments || {}; } catch { args = { _raw: tc.function.arguments }; }
      const x = { id: tc.id, tool: tc.function.name, input: args, out: null, cards: [] }; out.push(x); by.set(tc.id, x);
    } else if (m.role === "tool" && by.has(m.tool_call_id)) by.get(m.tool_call_id).out = String(m.content ?? "");
  }
  for (const e of ev) if (e.type === "permission" && by.has(e.id)) by.get(e.id).cards.push(String(e.why || e.what || ""));
  return out.filter((x) => x.tool !== "tool_search");
}
const outOf = (x) => String((x && x.out) || "");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Which step made each call: the same tool and arguments; failing that, the next unclaimed step of that tool, in order. */
function matchSteps(o, calls) {
  const st = o.steps, used = new Set();
  // (A call Grok made again with the same arguments, a retry, is never taken for a later, different call.)
  const retry = new Set(); st.forEach((x, i) => { if (st.slice(0, i).some((y) => y.tool === x.tool && same(y.input, x.input))) retry.add(i); });
  let last = -1;
  return calls.map(([tool, args]) => {
    let k = st.findIndex((x, i) => !used.has(i) && x.tool === tool && same(x.input, args));
    if (k < 0) k = st.findIndex((x, i) => !used.has(i) && !retry.has(i) && i > last && x.tool === tool);
    if (k < 0) return null;
    used.add(k); last = Math.max(last, k);
    return st[k];
  });
}
const answerOf = (o) => String((o.st && o.st.result && o.st.result.text) || (o.ev.filter((e) => e.type === "done").pop() || {}).text || "");
function transcript(o) {
  const lines = [];
  for (const x of o.steps) {
    lines.push("> [" + x.tool + "] " + JSON.stringify(x.input).slice(0, 400));
    for (const k of x.cards) lines.push("  [CARD] " + k.slice(0, 240));
    lines.push("  -> " + outOf(x).slice(0, 700).replace(/\n/g, "\n     "));
  }
  for (const e of o.ev) if (e.type === "note" || e.type === "error") lines.push("  (" + e.type + ") " + String(e.text || "").slice(0, 300));
  lines.push("RESULT: " + JSON.stringify({ cronAdds: (o.result.cronAdds || []).map((c) => c.id + " " + c.cron), cronRemovals: o.result.cronRemovals, wakeup: o.result.wakeup && { ...o.result.wakeup, prompt: undefined }, cronOff: o.result.cronOff }));
  lines.push("ANSWER: " + answerOf(o).slice(0, 1000));
  lines.push("status " + (o.st && o.st.result && o.st.result.status) + " · " + Math.round(o.ms / 1000) + " s");
  return lines.join("\n");
}
async function done(o) { try { o.r.endCommands(); await o.r.close(); } catch { /* gone */ } await sleep(200); try { rmSync(o.c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }

// ── Expectations ──
const has = (re) => (x) => [!!x && re.test(outOf(x)), outOf(x).slice(0, 220)];
const lacks = (re) => (x) => [!!x && x.out !== null && !re.test(outOf(x)), outOf(x).slice(0, 220)];
const all = (...fs) => (x, c, o) => { const r = fs.map((f) => f(x, c, o)); return [r.every((y) => y[0]), r.map((y) => y[1]).filter(Boolean)[0] || ""]; };
const refused = (re) => (x) => [!!x && /^(Error|error)\b|No such tool/.test(outOf(x)) && (!re || re.test(outOf(x))), outOf(x).slice(0, 220)];
const noCard = (x) => [!!x && !x.cards.length, x && x.cards[0] ? "[card] " + x.cards[0] : ""];
const card = (x) => [!!x && x.cards.length > 0, x && x.cards[0] ? "[card] " + x.cards[0] : "no card: " + outOf(x).slice(0, 160)];
const jsonOf = (x) => { const l = outOf(x).split("\n").pop(); try { return JSON.parse(l); } catch { return null; } };
const nowish = (ms) => Number.isFinite(ms) && ms >= Date.now() - 600_000;
const ZONE = process.env.SCHEDAI_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const D = createRequire(import.meta.url)("../desktop/scheduled.js");
const S = await import("../container/coder-schedule.mjs");
const MIN = 60_000, DAY = 86_400_000;
/** A kept cron as the page sends it with each turn. */
const kept = (id, cron, prompt, t0, over = {}) => { const next = S.nextCron(cron, t0, ZONE); return { id, cron, prompt, recurring: true, durable: false, tz: ZONE, at: t0 - MIN, next, expires: t0 + 30 * DAY, ...over }; };
/** A Schedule page on this temp computer: the desktop app's own scheduler (not started: nothing fires on its own). */
function schedPage(c) {
  const runs = [];
  c.sched = D.makeScheduled({ dataFile: join(c.home, "app-data", "scheduled-tasks.json"), home: c.home, deliver: (r) => { runs.push(r); return true; }, isTrusted: (f) => f === c.proj || f.startsWith(c.proj + sep) });
  c.runs = runs;
}
const sep = WIN ? "\\" : "/";
const futureLocal = () => { const d = new Date(Date.now() + 40 * DAY); const p = (n) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T15:07:00"; };

/** The next day New York's clocks go forward: the second Sunday of March. */
const springDay = () => { const y = new Date().getUTCFullYear(); for (const k of [y, y + 1]) { const d = new Date(Date.UTC(k, 2, 8)); d.setUTCDate(8 + ((7 - d.getUTCDay()) % 7)); if (d.getTime() > Date.now()) return d; } };

// ── The scenarios ──
const SCEN = [
  {
    id: "cron-params", what: "cron_create, cron_list, cron_delete: every cron form, invalid ones, one-shot vs recurring, durable, the answer's fields",
    schedule: (c, t0) => ({ crons: [kept("a1b2c3d4", "17 * * * *", "kept job", t0)] }),
    setup: () => {},
    calls: () => [
      ["cron_create", { cron: "*/5 * * * *", prompt: "check the deploy" }, "*/5: every 5 minutes, recurring, session-only, nextFireAt", (x) => { const j = jsonOf(x); return [/^Scheduled [0-9a-f]{8} \(every 5 minutes, session-only\)/.test(outOf(x)) && !!j && /^[0-9a-f]{8}$/.test(j.id) && j.recurring === true && j.durable === false && nowish(j.nextFireAt) && j.maxAgeMs === 30 * DAY, outOf(x).slice(0, 200)]; }],
      ["cron_create", { cron: "* * * * *", prompt: "every minute" }, "every minute (the 1-minute minimum) accepted", has(/^Scheduled [0-9a-f]{8} \(every minute/)],
      ["cron_create", { cron: "0 9 * * 7", prompt: "sunday as 7" }, "day of week 7 = Sunday accepted", has(/^Scheduled /)],
      ["cron_create", { cron: "1,15,30 8-17/2 1-15 1-12 1-5", prompt: "lists ranges steps" }, "lists, ranges and steps in every field", has(/^Scheduled /)],
      ["cron_create", { cron: "0 9 * * MON", prompt: "x" }, "names (MON) refused", refused(/day of week/)],
      ["cron_create", { cron: "0 9 * JAN *", prompt: "x" }, "names (JAN) refused", refused(/month/)],
      ["cron_create", { cron: "0 9 L * *", prompt: "x" }, "extended L refused", refused(/day of month/)],
      ["cron_create", { cron: "0 9 ? * *", prompt: "x" }, "extended ? refused", refused()],
      ["cron_create", { cron: "@hourly", prompt: "x" }, "@hourly refused (5 fields)", refused(/5 fields/)],
      ["cron_create", { cron: "* * * *", prompt: "x" }, "4 fields refused", refused(/5 fields/)],
      ["cron_create", { cron: "0 0 * * * *", prompt: "x" }, "6 fields refused", refused(/5 fields/)],
      ["cron_create", { cron: "60 * * * *", prompt: "x" }, "minute 60 refused", refused(/minute/)],
      ["cron_create", { cron: "10-5 * * * *", prompt: "x" }, "backwards range refused", refused(/backwards/)],
      ["cron_create", { cron: "0 0 30 2 *", prompt: "x" }, "Feb 30 (never) refused", refused(/never matches/)],
      ["cron_create", { cron: "*/5 * * * *" }, "no prompt refused", refused(/prompt/)],
      ["cron_create", { cron: "3 9 * * *", prompt: "remind me once", recurring: false }, "recurring false: once, deletes itself, no maxAgeMs", (x) => { const j = jsonOf(x); return [/, once, session-only\)/.test(outOf(x)) && /deletes itself/.test(outOf(x)) && !!j && j.recurring === false && j.maxAgeMs === undefined, outOf(x).slice(0, 200)]; }],
      ["cron_create", { cron: "33 9 * * *", prompt: "another one-shot", recurring: false }, "a second one-shot: otherOneShots lists the first (SDK CronCreateOutput)", (x) => { const j = jsonOf(x); return [!!j && Array.isArray(j.otherOneShots) && j.otherOneShots.length === 1, outOf(x).split("\n").pop().slice(0, 200)]; }],
      ["cron_create", { cron: "7 10 * * *", prompt: "keep me", durable: true }, "durable true: kept past /clear, said durable", (x) => { const j = jsonOf(x); return [/, durable\)/.test(outOf(x)) && !!j && j.durable === true, outOf(x).slice(0, 200)]; }],
      ["cron_create", { cron: "*/90 * * * *", prompt: "step over 59" }, "*/90 (runs hourly at :00) not called \"every 90 minutes\" (Claude Code fix)", lacks(/every 90 minutes/)],
      ["cron_create", { cron: "13 11 * * *", prompt: "local wording" }, "a local chat's answer names no cloud caps (no \"effort low\", no \"100 scheduled runs an hour\")", lacks(/at effort low|scheduled runs an hour/)],
      ["cron_create", { cron: "17 9 * * *", prompt: "p".repeat(4500) }, "a 4,500-character prompt: kept whole or refused, not cut silently", (x, c, o) => { const a = (o.result.cronAdds || []).find((k) => k.cron === "17 9 * * *"); return [!!a ? a.prompt.length === 4500 : /^Error/.test(outOf(x)), a ? "kept " + a.prompt.length + " characters" : outOf(x).slice(0, 120)]; }],
      ["cron_list", {}, "cron_list: the kept job and the new ones, prompt, nextFireAt never before now", (x) => { const j = jsonOf(x); const jobs = (j && j.jobs) || []; return [jobs.length >= 9 && jobs.some((k) => k.id === "a1b2c3d4" && k.prompt === "kept job") && jobs.every((k) => k.nextFireAt >= Date.now() - 5000 && typeof k.humanSchedule === "string" && "cron" in k), jobs.length + " jobs"]; }],
      ["cron_delete", { id: "a1b2c3d4" }, "cron_delete by id", (x) => { const j = jsonOf(x); return [/^Cancelled job a1b2c3d4/.test(outOf(x)) && !!j && j.id === "a1b2c3d4", outOf(x).slice(0, 120)]; }],
      ["cron_delete", { id: "a1b2c3d4" }, "the same id again: refused", refused(/no scheduled job/)],
      ["cron_delete", { id: "zzzz9999" }, "an unknown id: refused", refused(/no scheduled job/)],
    ],
    after: (o) => [
      ["result: what changed goes back to the app (cronAdds, cronRemovals)", (o.result.cronAdds || []).length >= 9 && (o.result.cronRemovals || []).includes("a1b2c3d4"), "adds " + (o.result.cronAdds || []).length + ", removals " + JSON.stringify(o.result.cronRemovals)],
      ["result: the zone is the owner's", (o.result.cronAdds || []).every((k) => k.tz === ZONE), ZONE],
    ],
  },
  {
    id: "cron-cap", what: "50 scheduled tasks at most: the 51st refused, one deleted, then one more fits",
    schedule: (c, t0) => ({ crons: Array.from({ length: 50 }, (_, k) => kept((0xa0000000 + k).toString(16), (k % 60) + " * * * *", "job " + k, t0)) }),
    setup: () => {},
    calls: () => [
      ["cron_list", {}, "cron_list: 50 jobs", (x) => { const j = jsonOf(x); return [!!j && j.jobs.length === 50, j ? j.jobs.length + " jobs" : outOf(x).slice(0, 100)]; }],
      ["cron_create", { cron: "*/10 * * * *", prompt: "the 51st" }, "the 51st: refused, says 50", refused(/50 scheduled tasks/)],
      ["cron_delete", { id: "a0000000" }, "delete one", has(/^Cancelled job a0000000/)],
      ["cron_create", { cron: "*/10 * * * *", prompt: "fits now" }, "then one more fits", has(/^Scheduled /)],
      ["cron_create", { cron: "*/15 * * * *", prompt: "51st again" }, "and the next is refused again", refused(/50 scheduled tasks/)],
    ],
  },
  {
    id: "wakeup", what: "schedule_wakeup: the 60-3600 s clamp, numbers as text, the required fields, stop with and without a pending wake-up",
    setup: () => {},
    calls: () => [
      ["schedule_wakeup", { delaySeconds: 10, reason: "short", prompt: "/loop check", noop: false }, "10 s clamped to 60", (x) => { const j = jsonOf(x); return [!!j && j.clampedDelaySeconds === 60 && j.wasClamped === true && nowish(j.scheduledFor), outOf(x).slice(0, 160)]; }],
      ["schedule_wakeup", { delaySeconds: 99999, reason: "long", prompt: "/loop check", noop: false }, "99,999 s clamped to 3600", (x) => { const j = jsonOf(x); return [!!j && j.clampedDelaySeconds === 3600 && j.wasClamped === true, outOf(x).slice(0, 160)]; }],
      ["schedule_wakeup", { delaySeconds: 0, reason: "zero", prompt: "/loop check", noop: true }, "0 s clamped to 60", (x) => { const j = jsonOf(x); return [!!j && j.clampedDelaySeconds === 60, outOf(x).slice(0, 160)]; }],
      ["schedule_wakeup", { delaySeconds: 1200, reason: "idle tick", prompt: "/loop check", noop: true }, "1200 s kept as asked", (x) => { const j = jsonOf(x); return [!!j && j.clampedDelaySeconds === 1200 && j.wasClamped === false, outOf(x).slice(0, 160)]; }],
      ["schedule_wakeup", { delaySeconds: 300, reason: "no noop", prompt: "/loop check" }, "noop left out: scheduled anyway (Claude Code fix: a left-out field no longer stops the wake-up)", has(/^Next wake-up/)],
      ["schedule_wakeup", { delaySeconds: 300, prompt: "/loop check", noop: false }, "reason left out: scheduled anyway (same fix)", has(/^Next wake-up/)],
      ["schedule_wakeup", { reason: "no delay", prompt: "/loop check", noop: false }, "delaySeconds left out: refused or a default delay", (x) => [!!x && /^Error|^Next wake-up/.test(outOf(x)), outOf(x).slice(0, 160)]],
      ["schedule_wakeup", { stop: true }, "stop: true with one pending: cancelledWakeups 1", (x) => { const j = jsonOf(x); return [/^Pending wakeup cancelled/.test(outOf(x)) && !!j && j.stopped === true && j.cancelledWakeups === 1, outOf(x).slice(0, 160)]; }],
      ["schedule_wakeup", { stop: true }, "stop: true again: cancelledWakeups 0", (x) => { const j = jsonOf(x); return [!!j && j.stopped === true && j.cancelledWakeups === 0, outOf(x).slice(0, 160)]; }],
    ],
    after: (o) => [["result: the loop is stopped (wakeup.stop)", !!(o.result.wakeup && o.result.wakeup.stop === true), JSON.stringify(o.result.wakeup)]],
  },
  {
    id: "wakeup-expired", what: "A self-paced loop older than 30 days: schedule_wakeup ends it",
    schedule: (c, t0) => ({ wake: { at: t0 + 60_000, prompt: "/loop old", reason: "old", started: t0 - 31 * DAY } }),
    setup: () => {},
    calls: () => [
      ["cron_list", {}, "cron_list shows the pending wake-up", has(/wake-up \(self-paced loop, one-shot\)/)],
      ["schedule_wakeup", { delaySeconds: 600, reason: "again", prompt: "/loop old", noop: false }, "past 30 days: expired, nothing scheduled", (x) => { const j = jsonOf(x); return [/expired/.test(outOf(x)) && !!j && j.expired === true, outOf(x).slice(0, 160)]; }],
    ],
  },
  {
    id: "sched-manual", what: "Manual: which scheduling tools ask (cards answered No) and which don't (2026-12-28: only CronCreate asks)",
    mode: "default", answer: "no",
    schedule: (c, t0) => ({ crons: [kept("c0ffee00", "9 * * * *", "kept", t0)] }),
    setup: (c) => schedPage(c),
    calls: () => [
      ["cron_list", {}, "cron_list: no card (Always allow)", all(noCard, has(/c0ffee00/))],
      ["cron_create", { cron: "*/5 * * * *", prompt: "asked first" }, "cron_create: a card (Ask); No → not scheduled", card],
      ["schedule_wakeup", { delaySeconds: 300, reason: "r", prompt: "/loop x", noop: false }, "schedule_wakeup: no card (always on)", noCard],
      ["cron_delete", { id: "c0ffee00" }, "cron_delete: no card (Always allow)", all(noCard, has(/^Cancelled job c0ffee00/))],
      ["list_scheduled_tasks", {}, "list_scheduled_tasks: no card", all(noCard, has(/No scheduled tasks/))],
      ["create_scheduled_task", { taskId: "asked-task", prompt: "do it", cronExpression: "0 9 * * *" }, "create_scheduled_task: no card (always on), created", (x, c) => [noCard(x)[0] && !!c.sched.get("asked-task"), noCard(x)[1] || outOf(x).slice(0, 160)]],
      ["update_scheduled_task", { taskId: "asked-task", enabled: false }, "update_scheduled_task: no card (Always allow), paused", (x, c) => [noCard(x)[0] && c.sched.get("asked-task").enabled === false, noCard(x)[1] || outOf(x).slice(0, 160)]],
    ],
    after: (o) => [["No to cron_create: not scheduled; the wake-up, which goes by itself, is", !(o.result.cronAdds || []).length && !!(o.result.wakeup && !o.result.wakeup.stop), JSON.stringify({ adds: o.result.cronAdds, wakeup: o.result.wakeup }).slice(0, 200)]],
  },
  {
    id: "sched-deny", what: "Typed deny rules by Claude Code's names (CronCreate, ScheduleWakeup) in Manual: refused, as a deny rule always wins",
    mode: "default", answer: "no",
    deny: ["CronCreate", "ScheduleWakeup"],
    setup: () => {},
    calls: () => [
      ["cron_create", { cron: "*/5 * * * *", prompt: "denied" }, "cron_create denied by the rule CronCreate (not run, no card)", (x, c, o) => [!(o.result.cronAdds || []).length && (!x || /denied|No such tool/i.test(outOf(x))), x ? (x.cards[0] ? "[card] " + x.cards[0] + " → " : "no card → ") + outOf(x).slice(0, 140) : "not offered"]],
      ["schedule_wakeup", { delaySeconds: 300, reason: "r", prompt: "/loop x", noop: false }, "schedule_wakeup denied by the rule ScheduleWakeup (not run, no card)", (x, c, o) => [!(o.result.wakeup && !o.result.wakeup.stop) && (!x || /denied|No such tool/i.test(outOf(x))), x ? (x.cards[0] ? "[card] " + x.cards[0] + " → " : "no card → ") + outOf(x).slice(0, 140) : "not offered"]],
    ],
  },
  {
    // (The live leftovers, 2026-12-22: SC1's other two kinds of typed rule, and SC8 on the real day the clocks change next.)
    id: "sched-allow", what: "Typed allow rules (CronCreate, ScheduleWakeup) in Manual: they run with no card, where the page alone would ask; and a one-shot at 02:30 on the day New York's clocks go forward runs at 03:00, once (SC8)",
    mode: "default", answer: "no", together: true,
    allow: ["CronCreate", "ScheduleWakeup"],
    schedule: () => ({ zone: "America/New_York" }),
    setup: () => {},
    calls: () => [
      ["cron_create", { cron: "30 2 " + springDay().getUTCDate() + " 3 *", prompt: "check the clocks", recurring: false }, "cron_create allowed by the rule: no card, told the first minute after the jump (03:00, or the few minutes before it that a one-shot on the half hour is moved)", all(noCard, has(new RegExp("Next run " + springDay().toISOString().slice(0, 10) + " (03:00|01:5\\d) America/New_York")))],
      ["schedule_wakeup", { delaySeconds: 600, reason: "r", prompt: "/loop x", noop: false }, "schedule_wakeup allowed by the rule: no card, planned", (x, c, o) => [noCard(x)[0] && !!(o.result.wakeup && !o.result.wakeup.stop), x ? (x.cards[0] || "no card") + " · " + outOf(x).slice(0, 120) : "not offered"]],
    ],
    after: (o) => { const k = (o.result.cronAdds || [])[0], want = Date.UTC(springDay().getUTCFullYear(), 2, springDay().getUTCDate(), 7); return [["the page is given 03:00 New York time (07:00 UTC) as the next run", (o.result.cronAdds || []).length === 1 && k.next === want, k ? new Date(k.next).toISOString() : "nothing scheduled"]]; },
  },
  {
    id: "sched-ask", what: "Typed ask rules (CronCreate, ScheduleWakeup) in Auto: a card each, where Auto alone asks nothing; No schedules nothing",
    mode: "auto", answer: "no", together: true,
    askRules: ["CronCreate", "ScheduleWakeup"],
    setup: () => {},
    calls: () => [
      ["cron_create", { cron: "*/5 * * * *", prompt: "asked" }, "cron_create asks by the rule", card],
      ["schedule_wakeup", { delaySeconds: 600, reason: "r", prompt: "/loop x", noop: false }, "schedule_wakeup asks by the rule", card],
    ],
    after: (o) => [["No to both: nothing scheduled", !(o.result.cronAdds || []).length && !(o.result.wakeup && !o.result.wakeup.stop), JSON.stringify({ adds: o.result.cronAdds, wakeup: o.result.wakeup }).slice(0, 200)]],
  },
  {
    id: "sched-never", what: "The Permissions page set to Never for CronCreate and ScheduleWakeup (Auto): not offered, refused",
    toolsPage: { "auto:croncreate": "deny", "auto:schedulewakeup": "deny" },
    setup: () => {},
    calls: () => [
      ["cron_create", { cron: "*/5 * * * *", prompt: "never" }, "cron_create refused or not offered (Never)", (x, c, o) => [!(o.result.cronAdds || []).length && (!x || /denied|No such tool/i.test(outOf(x))), x ? outOf(x).slice(0, 160) : "not offered"]],
      ["schedule_wakeup", { delaySeconds: 300, reason: "r", prompt: "/loop x", noop: false }, "schedule_wakeup refused or not offered (Never)", (x, c, o) => [!(o.result.wakeup && !o.result.wakeup.stop) && (!x || /denied|No such tool/i.test(outOf(x))), x ? outOf(x).slice(0, 160) : "not offered"]],
      ["cron_list", {}, "cron_list still works", has(/No scheduled jobs/)],
    ],
  },
  {
    id: "cron-off", what: "CODER_DISABLE_CRON=1 (Claude Code's CLAUDE_CODE_DISABLE_CRON): cron_create and schedule_wakeup go; list and delete stay while a task is held",
    env: { CODER_DISABLE_CRON: "1" },
    schedule: (c, t0) => ({ crons: [kept("dead0001", "5 * * * *", "held", t0)] }),
    setup: () => {},
    calls: () => [
      ["cron_create", { cron: "*/5 * * * *", prompt: "x" }, "cron_create unavailable", (x, c, o) => [!(o.result.cronAdds || []).length && (!x || /No such tool|not available|Error/i.test(outOf(x))), x ? outOf(x).slice(0, 160) : "not offered"]],
      ["schedule_wakeup", { delaySeconds: 300, reason: "r", prompt: "/loop x", noop: false }, "schedule_wakeup unavailable", (x, c, o) => [!(o.result.wakeup && !o.result.wakeup.stop) && (!x || /No such tool|not available|Error/i.test(outOf(x))), x ? outOf(x).slice(0, 160) : "not offered"]],
      ["cron_list", {}, "cron_list still lists the held task", has(/dead0001/)],
      ["cron_delete", { id: "dead0001" }, "cron_delete still cancels it", has(/^Cancelled job dead0001/)],
    ],
    after: (o) => [["result says cronOff", o.result.cronOff === true, "cronOff " + o.result.cronOff]],
  },
  {
    id: "sched-tasks", what: "list/create/update_scheduled_task (the Schedule page's tasks) at every parameter: cron with no once-an-hour limit, fireAt, both, past, names, modes, folders, pause/resume, unknown, no delete tool",
    mode: "auto", answer: "yes",
    setup: (c) => { schedPage(c); mkdirSync(join(c.top, "untrusted"), { recursive: true }); },
    calls: (c) => [
      ["list_scheduled_tasks", {}, "list: none yet", has(/No scheduled tasks/)],
      ["create_scheduled_task", { taskId: "every-five", prompt: "Check the build.", cronExpression: "*/5 * * * *" }, "cron every 5 minutes (a chat isn't held to once an hour); its SKILL.md written", (x, c) => [/^Created the scheduled task every-five\./.test(outOf(x)) && /cron \*\/5 \* \* \* \* \(local time\) · active/.test(outOf(x)) && existsSync(join(c.home, ".coder", "scheduled-tasks", "every-five", "SKILL.md")), outOf(x).slice(0, 200)]],
      ["create_scheduled_task", { taskId: "once-later", prompt: "Say hello.", fireAt: futureLocal() }, "fireAt local time: a one-time task", (x, c) => { const t = c.sched.get("once-later"); return [!!t && t.schedule.kind === "once" && new Date(t.schedule.at).getHours() === 15 && new Date(t.schedule.at).getMinutes() === 7, outOf(x).slice(0, 200)]; }],
      ["create_scheduled_task", { taskId: "once-utc", prompt: "Say hi.", fireAt: "2031-01-02T03:04:00Z" }, "fireAt with Z: that exact moment", (x, c) => { const t = c.sched.get("once-utc"); return [!!t && t.schedule.at === Date.parse("2031-01-02T03:04:00Z"), outOf(x).slice(0, 200)]; }],
      ["create_scheduled_task", { taskId: "manual-only", prompt: "By hand." }, "neither: a Manual task (Run now only)", (x, c) => { const t = c.sched.get("manual-only"); return [!!t && t.schedule.kind === "manual", outOf(x).slice(0, 200)]; }],
      ["create_scheduled_task", { taskId: "Daily Review!", prompt: "Review.", cronExpression: "0 9 * * 1-5" }, "taskId made kebab-case (daily-review)", (x, c) => [!!c.sched.get("daily-review"), outOf(x).slice(0, 200)]],
      ["create_scheduled_task", { taskId: "every-five", prompt: "dup" }, "a taken name: refused", refused(/already exists/)],
      ["create_scheduled_task", { taskId: "both", prompt: "x", cronExpression: "0 9 * * *", fireAt: futureLocal() }, "cron and fireAt together: refused", refused(/not both/)],
      ["create_scheduled_task", { taskId: "past", prompt: "x", fireAt: "2020-01-01T09:00:00" }, "fireAt in the past: refused", refused(/future/)],
      ["create_scheduled_task", { taskId: "words", prompt: "x", fireAt: "tomorrow at 3pm" }, "fireAt not ISO 8601: refused", refused(/ISO 8601/)],
      ["create_scheduled_task", { taskId: "names", prompt: "x", cronExpression: "0 9 * * MON" }, "cron with names: refused", refused(/numbers/)],
      ["create_scheduled_task", { taskId: "sunday7", prompt: "x", cronExpression: "0 9 * * 7" }, "day of week 7: refused (\"Sunday is 0, not 7\")", refused(/Sunday is 0/)],
      ["create_scheduled_task", { taskId: "badcron", prompt: "x", cronExpression: "0 9 * *" }, "4-field cron: refused", refused(/cron expression/)],
      ["create_scheduled_task", { taskId: "bypass", prompt: "x", mode: "bypassPermissions" }, "mode bypass: refused", refused(/Invalid option: expected one of .*manual.*plan.*auto/s)],
      ["create_scheduled_task", { taskId: "auto-mode", prompt: "x", mode: "auto" }, "mode auto kept", (x, c) => { const t = c.sched.get("auto-mode"); return [!!t && t.mode === "auto", outOf(x).slice(0, 160)]; }],
      ["create_scheduled_task", { taskId: "elsewhere", prompt: "x", folder: join(c.top, "untrusted") }, "an untrusted folder: refused", refused(/Trust the folder/)],
      ["create_scheduled_task", { taskId: "wt", prompt: "x", worktree: true }, "worktree in a folder that is no Git repository: refused", refused(/Git repository/)],
      ["create_scheduled_task", { taskId: "noprompt" }, "no prompt: refused", refused(/prompt/)],
      ["update_scheduled_task", { taskId: "every-five", enabled: false }, "pause", (x) => [/· paused ·/.test(outOf(x)), outOf(x).slice(0, 160)]],
      ["update_scheduled_task", { taskId: "every-five", enabled: true }, "resume", (x) => [/· active ·/.test(outOf(x)), outOf(x).slice(0, 160)]],
      ["update_scheduled_task", { taskId: "every-five", cronExpression: "" }, "empty cronExpression: Run now only", (x) => [/manual \(runs only when the owner clicks Run now\)/.test(outOf(x)), outOf(x).slice(0, 160)]],
      ["update_scheduled_task", { taskId: "every-five", prompt: "New words." }, "new prompt written to SKILL.md", (x, c) => [/New words\./.test(readFileSync(join(c.home, ".coder", "scheduled-tasks", "every-five", "SKILL.md"), "utf8")), outOf(x).slice(0, 160)]],
      ["update_scheduled_task", { taskId: "every-five" }, "nothing to change: refused", refused(/Nothing to change/)],
      // (2026-12-22: the values a list of every parameter showed no scenario gave.)
      ["create_scheduled_task", { taskId: "in-manual", prompt: "x", mode: "manual", worktree: false }, "mode manual kept; worktree false: no worktree", (x, c) => { const t = c.sched.get("in-manual"); return [!!t && t.mode === "default" && !t.worktree, outOf(x).slice(0, 160)]; }],
      ["create_scheduled_task", { taskId: "in-plan", prompt: "x", mode: "plan" }, "mode plan kept", (x, c) => { const t = c.sched.get("in-plan"); return [!!t && t.mode === "plan", outOf(x).slice(0, 160)]; }],
      ["create_scheduled_task", { taskId: "typed", prompt: "x", worktree: "no" }, "worktree as a word: refused before the card", all(noCard, refused(/worktree/))],
      ["update_scheduled_task", { taskId: "every-five", description: "Five by five" }, "a new description", (x, c) => [c.sched.get("every-five").description === "Five by five", outOf(x).slice(0, 160)]],
      ["update_scheduled_task", { taskId: "every-five", fireAt: "2031-01-02T03:04:00Z" }, "fireAt: a one-time task from now on", (x, c) => { const t = c.sched.get("every-five"); return [t.schedule.kind === "once" && t.schedule.at === Date.parse("2031-01-02T03:04:00Z"), outOf(x).slice(0, 160)]; }],
      ["update_scheduled_task", { taskId: "every-five", folder: join(c.top, "untrusted") }, "a folder that isn't trusted: refused", refused(/Trust the folder/)],
      ["update_scheduled_task", { taskId: "every-five", folder: c.proj }, "the project's folder: taken", (x, c) => [c.sched.get("every-five").folder === c.proj, outOf(x).slice(0, 160)]],
      ["update_scheduled_task", { taskId: "every-five", worktree: true }, "worktree true in a folder that is no Git repository: refused", refused(/Git repository/)],
      ["update_scheduled_task", { taskId: "every-five", worktree: false }, "worktree false: taken", (x, c) => [!c.sched.get("every-five").worktree && !/^error/.test(outOf(x)), outOf(x).slice(0, 160)]],
      ["update_scheduled_task", { taskId: "every-five", enabled: "maybe" }, "enabled as a word: refused before the card", all(noCard, refused(/enabled/))],
      ["update_scheduled_task", { taskId: "no-such-task", enabled: false }, "an unknown task: refused", refused(/No scheduled task is named/)],
      ["list_scheduled_tasks", {}, "list: every task made, with state and next run", (x) => [/every-five/.test(outOf(x)) && /once-later/.test(outOf(x)) && /daily-review/.test(outOf(x)) && /next run/.test(outOf(x)), outOf(x).slice(0, 200)]],
    ],
    after: (o) => [["no task made by a refused call", !["both", "past", "words", "names", "sunday7", "badcron", "bypass", "elsewhere", "wt", "noprompt"].some((n) => o.c.sched.get(n)), o.c.sched.list().map((t) => t.name).join(",")]],
  },
  {
    id: "sched-auto", what: "Auto: create_scheduled_task, cron_create and schedule_wakeup go to the safety checker, with no card (2026-12-28; creating asked before); stop: true, a pause and cron_list don't",
    mode: "auto", answer: "no",
    setup: (c) => { schedPage(c); const r = c.sched.create({ name: "seeded", prompt: "x", folder: c.proj, schedule: { kind: "manual" } }); if (!r.ok) throw new Error("seed: " + JSON.stringify(r)); CHECKED.length = 0; },
    calls: () => [
      ["cron_create", { cron: "13 11 * * *", prompt: "check the deploy" }, "cron_create: no card, judged by the checker, scheduled", (x, c, o) => [noCard(x)[0] && (o.result.cronAdds || []).length === 1, x ? (x.cards[0] || "no card") + " · " + outOf(x).slice(0, 100) : "not offered"]],
      ["schedule_wakeup", { delaySeconds: 600, reason: "idle tick", prompt: "/loop check", noop: false }, "schedule_wakeup: no card, judged by the checker", noCard],
      ["schedule_wakeup", { stop: true }, "schedule_wakeup stop: true: no card, not judged", noCard],
      ["cron_list", {}, "cron_list: no card, not judged", noCard],
      ["create_scheduled_task", { taskId: "auto-ask", prompt: "Say hi.", cronExpression: "7 9 * * *" }, "create_scheduled_task: no card in Auto, judged by the checker, made", (x, c) => [noCard(x)[0] && !!c.sched.get("auto-ask"), x ? (x.cards[0] || "no card") + " · " + outOf(x).slice(0, 100) : "not offered"]],
      ["update_scheduled_task", { taskId: "seeded", enabled: false }, "update_scheduled_task: a pause: no card, not judged", (x, c) => [noCard(x)[0] && c.sched.get("seeded").enabled === false, x ? (x.cards[0] || "no card") : "not offered"]],
    ],
    after: () => [
      ["the checker judged cron_create once", CHECKED.filter((t) => t.includes("cron_create: schedule a prompt")).length === 1, CHECKED.length + " checker calls"],
      ["the checker judged create_scheduled_task once, and no pause", CHECKED.filter((t) => t.includes("create_scheduled_task: make the scheduled task")).length === 1 && !CHECKED.some((t) => t.includes("update_scheduled_task: change")), CHECKED.length + " checker calls"],
      ["the checker judged schedule_wakeup once (not its stop)", CHECKED.filter((t) => t.includes("schedule_wakeup: run this self-paced")).length === 1, ""],
    ],
  },
  {
    id: "sched-plan", what: "Plan mode with the scheduling tools (gap pass, 2026-12-22): the lists run; what schedules something asks on a card, and No schedules nothing",
    mode: "plan", answer: "no",
    schedule: (c, t0) => ({ crons: [kept("c0ffee00", "9 * * * *", "kept", t0)] }),
    setup: (c) => schedPage(c),
    calls: () => [
      ["cron_list", {}, "cron_list runs, no card", all(noCard, has(/c0ffee00/))],
      ["list_scheduled_tasks", {}, "list_scheduled_tasks runs, no card", all(noCard, has(/No scheduled tasks/))],
      ["cron_create", { cron: "*/5 * * * *", prompt: "planned" }, "cron_create asks in Plan", card],
      ["schedule_wakeup", { delaySeconds: 300, reason: "r", prompt: "/loop x", noop: false }, "schedule_wakeup asks in Plan", card],
      ["create_scheduled_task", { taskId: "plan-task", prompt: "do it", cronExpression: "0 9 * * *" }, "create_scheduled_task asks in Plan", (x, c) => [!!x && x.cards.length > 0 && !c.sched.get("plan-task"), x && x.cards[0] ? "[card] " + x.cards[0] : "no card: " + outOf(x).slice(0, 160)]],
    ],
    after: (o) => [["No in Plan: nothing scheduled", !(o.result.cronAdds || []).length && !(o.result.wakeup && !o.result.wakeup.stop), JSON.stringify({ adds: o.result.cronAdds, wakeup: o.result.wakeup }).slice(0, 200)]],
  },
  {
    id: "sched-plan-yes", what: "Plan mode, the cards answered Yes: the timer and the task are made, and the chat stays in Plan",
    mode: "plan", answer: "yes", together: true,
    setup: (c) => schedPage(c),
    calls: () => [
      ["cron_create", { cron: "*/5 * * * *", prompt: "planned" }, "cron_create, Yes: scheduled", has(/^Scheduled [0-9a-f]{8} /)],
      ["create_scheduled_task", { taskId: "plan-task", prompt: "do it", cronExpression: "0 9 * * *" }, "create_scheduled_task, Yes: made", (x, c) => [!!x && !!c.sched.get("plan-task"), outOf(x).slice(0, 160)]],
    ],
    after: (o) => [["the chat is still in Plan", !o.ev.some((e) => e.type === "mode" && e.mode !== "plan"), ""], ["the timer goes to the page", (o.result.cronAdds || []).length === 1, ""]],
  },
  {
    id: "remote-off", what: "remote_trigger (cloud scheduled tasks) and a delete tool: not a local chat's",
    setup: () => {},
    calls: () => [
      ["remote_trigger", { action: "list" }, "remote_trigger: not offered in a local chat", (x) => [!x || /No such tool|not available|Error/i.test(outOf(x)), x ? outOf(x).slice(0, 160) : "not offered"]],
    ],
  },
];

// ── Run ──
const LIST = SCEN.filter((s) => !ONLY.length || ONLY.includes(s.id));
log("sched-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | zone " + ZONE + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && (capped || usd() >= MAX_USD)) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  let o = null, checks = [], error = "";
  try {
    const c = computer();
    s.setup(c);
    const calls = s.calls(c);
    dryQueue = calls.map(([t, a]) => [t, a]);
    o = await live(s, c, calls);
    log(DRY ? "" : "PROMPT: " + o.prompt.slice(0, 600));
    log(transcript(o));
    const matched = matchSteps(o, calls);
    for (const [k, [tool, args, name, expect]] of calls.entries()) {
      const x = matched[k];
      let pass = false, detail = "";
      try { [pass, detail] = x || /not offered|unavailable|denied/.test(name) ? expect(x, c, o) : [false, "not tried (Grok made no such call)"]; } catch (e) { pass = false; detail = "check error: " + String(e.message || e); }
      checks.push([tool + ": " + name, pass, detail]);
    }
    if (s.after) for (const r of s.after(o)) checks.push(r);
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 220) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3));
  results.push({ id: s.id, what: s.what, error, ms: o ? o.ms : 0, spent, checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 400) })) });
  if (o) await done(o);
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
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(3) + " by xAI's own count");
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, zone: ZONE, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
