// THE SANDBOX'S FLOWS IN A LOCAL CHAT (2026-12-05, piece C of the sandbox job; Claude Code's sandboxing.md, permissions.md and
// settings-reference.md; the owner's decisions of 2026-12-05):
//   SF1  what is inside and what is not: the AI's commands inside, the person's own `!` commands outside, hooks and tools outside;
//   SF2  auto-allow ("run without asking when sandboxed"): off by default, and with it on only a command that runs inside;
//   SF3  the retry outside the sandbox (dangerouslyDisableSandbox) through the usual permission path, and strict mode;
//   SF4  a site that is not on the list: a card, Allow for this chat or Deny;
//   SF5  what the sandbox did, in the command's result; what the AI is told; the `sandbox` event;
//   SF6  the three runner routes for the page;
//   SF7  the same with the REAL bubblewrap (skipped, with the reason, where it cannot start).
// Through the real local runner with a made-up model: no paid model call. The settings reader (piece A) and the new engine
// (piece B) are not in this branch yet, so SF1 to SF6 use a stand-in engine that follows the plan's contract, and SF7 puts
// the settings the old reader does not know (autoAllow, allowUnsandboxed) over the real engine's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as P from "../container/coder-perms.mjs";
import * as SB from "../container/coder-local-sandbox.mjs";
import { LOCAL_UNSANDBOXED_DESC, SANDBOX_HOST_WHY } from "../container/coder-agent.mjs";

const require = createRequire(import.meta.url);
const DESK = require("../desktop/local.js");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const AGENT = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ENV = { PATH: process.env.PATH, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" };

function computer({ settings = null } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sf1205-")));
  const home = join(top, "home"), proj = join(top, "proj"), mem = join(top, "mem"), git = join(top, "git"), bg = join(top, "bg");
  for (const d of [join(home, ".coder"), proj, mem, git, bg]) mkdirSync(d, { recursive: true });
  if (settings) writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify(settings));
  return { top, home, proj, roots: { memRoot: mem, gitRoot: git, bgRoot: bg }, done: () => rmSync(top, { recursive: true, force: true }) };
}
/** A runner whose model gives `answer(req, n)`, `n` counted from 1 in each message's turn; every request is kept in `sent`. */
async function runner(c, answer) {
  const sent = [], script = { n: 0 };
  // (The safety checker, which since 2026-12-15 also looks at what runs unasked in Manual, lets everything run here: these
  // tests are about the sandbox. Its requests are not counted as the model's steps.)
  const send = async (req) => { if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}'); sent.push(req); return answer(req, ++script.n); };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: ENV, platform: "linux", ...c.roots });
  r.script = script;
  return { r, sent };
}
/**
 * One message, followed to its end. `answer`: what the person clicks on each card ("yes", "no", or a function of the card);
 * every card seen is kept. -> { st, cards, out, events }.
 */
async function turn(r, project, body, { answer = "yes", n = 800 } = {}) {
  if (r.script) r.script.n = 0;
  const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode: "default", rules: { allow: [] }, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  const cards = [], seen = new Set();
  for (let k = 0; k < n && !(st && st.result); k++) {
    st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    for (const e of (st && st.events) || []) if (e.type === "permission" && e.pid && !seen.has(e.pid)) {
      seen.add(e.pid); cards.push(e);
      const a = typeof answer === "function" ? answer(e) : answer;
      if (a) await r.call("POST", "/answer", { project, pid: e.pid, choice: a });
    }
    await sleep(20);
  }
  const events = (st && st.events) || [];
  // (`out`: what the page shows of each result, its output and then the sandbox's own lines, the result's `violations`.)
  return { st, cards, events, out: events.filter((e) => e.type === "result").map((e) => [String(e.output || ""), ...(Array.isArray(e.violations) ? e.violations.map((v) => "[sandbox] " + v) : [])].join("\n")).join("\n"), ran: events.filter((e) => e.type === "bash" && !e.tool) };
}
/** Everything one request told the model: its instructions and the context given in the conversation. */
const toldIn = (req) => req.messages.map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
// (Since 2026-12-15 Bash is set by its command rows: "ask" keeps the Manual list's Ask on "Any other command", which an old
// Bash Ask is moved to; the page always sends its rows.)
const page = (bash) => ({ allow: [], ask: [], deny: [], toolsPage: bash === "ask" ? { v: 2, "cmd:bash:other": "ask" } : { bash } });

/**
 * A STAND-IN ENGINE THAT FOLLOWS THE PLAN'S CONTRACT (status, check, wrap with `outside` and `after`, onHost, selfTest). A
 * command "inside" it runs through bash with BOXED=1 set, so a test can tell where it ran. `reach`: a command that holds the
 * text `reach:<host>` makes the engine ask about that site while it runs (as its proxy would for a held connection); the
 * command then prints `site=<allow|deny>`.
 */
function standIn(cfg0, { ok = true, top = "" } = {}) {
  const cfg = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: null, sources: {}, ignored: [], problems: [], ...cfg0 };
  const why = "bubblewrap (bwrap) is not installed";
  let n = 0;
  const box = {
    cfg, calls: [], violations: [], onHost: null,
    status: () => ({ enabled: cfg.enabled, kind: ok ? "bwrap" : null, why: ok ? "" : why, cfg }),
    check: async () => ({ ok, kind: ok ? "bwrap" : "", why: ok ? "" : why, deps: [{ name: "bubblewrap", found: ok, needed: true }] }),
    async wrap(command, o = {}) {
      box.calls.push({ command, o });
      if (!cfg.enabled) return { sandboxed: false, why: "off" };
      if (!o.ps && P.excludedCall(command, cfg.excludedCommands)) return { sandboxed: false, why: "excluded" };
      if (!ok) return cfg.failIfUnavailable ? { refused: "The sandbox is required (sandbox.failIfUnavailable) but cannot run on this computer: " + why + ". The command was not started." } : { sandboxed: false, why: "unavailable", detail: why };
      if (o.outside === true) return cfg.allowUnsandboxed === false ? { refused: "Running outside the sandbox is turned off." } : { sandboxed: false, why: "outside" };
      const m = /reach:([a-z0-9.-]+)/.exec(command);
      const file = m ? join(top, "site-" + (++n) + "-" + Math.random().toString(36).slice(2, 8) + ".txt") : "";
      return {
        sandboxed: true, kind: "bwrap",
        build: (cmd, e) => {
          if (m) Promise.resolve().then(() => (typeof box.onHost === "function" ? box.onHost({ host: m[1], port: 443 }) : "deny")).then((a) => writeFileSync(file, String(a)), () => writeFileSync(file, "deny"));
          const wait = m ? "__k=0; while [ ! -s " + JSON.stringify(file) + " ] && [ $__k -lt 400 ]; do sleep 0.05; __k=$((__k+1)); done; echo \"site=$(cat " + JSON.stringify(file) + ")\"\n" : "";
          return { file: "/bin/bash", args: ["-c", "export BOXED=1\n" + wait + cmd], env: { ...(e || process.env), CODER_SANDBOX: "1" } };
        },
        after: async () => ({ violations: box.violations.splice(0) }),
      };
    },
    async selfTest({ emit }) { emit("Sandbox self-test · stand-in"); emit("PASS 01 the sandbox starts"); emit("FAIL 02 write inside the folder: no"); emit("RESULT 1 of 2 passed"); },
    close() {},
  };
  return box;
}
/** A runner with the stand-in engine in place of the real one. */
async function boxedRunner(c, cfg, answer, opts = {}) {
  const x = await runner(c, answer);
  const box = standIn(cfg, { top: c.top, ...opts });
  S.setLocalSandbox(box);
  return { ...x, box };
}
const WHERE = "echo where=${BOXED:-outside}";

// ── SF1: WHAT IS INSIDE AND WHAT IS NOT ────────────────────────────────────────────────────────────────────────────────
test("SF1a the AI's command runs inside the sandbox; the person's own ! command runs outside it and the engine is never asked", async () => {
  const c = computer();
  try {
    let ai = true;
    const { r, box } = await boxedRunner(c, {}, (req, n) => (n === 1 && ai ? callTool("bash", { command: WHERE }) : say("Done.")));
    const a = await turn(r, "local-sf1a", { rules: page("allow") });
    assert.match(a.out, /where=1/, a.out);
    assert.equal(box.calls.length, 1);
    assert.deepEqual([a.ran[0].sandboxed, a.ran[0].outside], [true, ""], "the Ran line says it ran inside");
    // The person's own command: sandboxing.md, "a command you enter at the ! shell-mode prompt runs unsandboxed".
    box.calls.length = 0; ai = false;
    const b = await turn(r, "local-sf1a", { shell: WHERE });
    assert.match(b.out, /where=outside/, b.out);
    assert.equal(box.calls.length, 0, "the engine is not asked about the person's own command");
    r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF1b the person's own ! command still runs when the sandbox is required and cannot start; the AI's is refused in the reference's words", async () => {
  const c = computer();
  try {
    let byAi = true;
    const { r, box } = await boxedRunner(c, { failIfUnavailable: true }, (req, n) => (n === 1 && byAi ? callTool("bash", { command: "touch ai-made.txt" }) : say("Done.")), { ok: false });
    const ai = await turn(r, "local-sf1b", { rules: page("allow") });
    assert.equal(existsSync(join(c.proj, "ai-made.txt")), false);
    byAi = false;
    const own = await turn(r, "local-sf1b", { shell: "touch own-made.txt && echo own=ok" });
    assert.match(own.out, /own=ok/);
    assert.equal(existsSync(join(c.proj, "own-made.txt")), true, "commands you type keep running outside the sandbox");
    assert.match(ai.out, /Sandbox is required but failed to initialize: bubblewrap \(bwrap\) is not installed\./);
    assert.match(ai.out, /sandbox is required[^]*not started/, "the older wording's test still reads it");
    // Said once in the chat, and the page is told it is on but not available.
    const ev = ai.events.find((e) => e.type === "sandbox");
    assert.deepEqual([ev.on, ev.available, ev.required], [true, false, true]);
    assert.equal(ai.events.filter((e) => e.type === "note" && /cannot start on this computer[^]*Your settings require it, so Coder's commands are not started until it can\./.test(e.text)).length, 1);
    assert.equal(own.events.filter((e) => e.type === "note" && /cannot start on this computer/.test(e.text)).length, 0, "once per chat");
    assert.equal(box.calls.filter((x) => /own-made/.test(x.command)).length, 0);
    r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF1c the runner's hook: only the AI's own commands, never a hook, one of Coder's tools, a direct start or the person's own", () => {
  assert.match(SERVER, /if \(LOCAL_SANDBOX && !tool && !hook && !direct && !own\)/);
  assert.match(SERVER, /typeof boxed === "function" \? \(\(\) => \{ const b = boxed\(command, env\)/);
  assert.match(AGENT, /timeoutS: ownS, here: true, follow: true, own: true, desc: "! "/, "the ! command is marked as the person's own");
  // (Hooks, MCP servers and file tools: "run with your full access"; they are started with tool or hook set, or not by exec at all.)
  assert.match(AGENT, /hookCommand\(h, mark\), hookSpec: h, hookMark: mark, payload: JSON\.stringify\(input\), timeoutS: h\.timeout \|\| 600, tool: true/);
});

// ── SF2: AUTO-ALLOW ────────────────────────────────────────────────────────────────────────────────────────────────────
test("SF2a the forms that keep a sandboxed command on the usual path, and the decision, case by case", () => {
  for (const cmd of ["FOO=bar npm test", "make CC=clang", "eval \"ls\"", "ls && A=1 npm test", "env X=1 npm test", "timeout 5 eval ls", "echo $(FOO=1 ls)", "echo 'no end", "x".repeat(10001)]) assert.notEqual(P.sandboxAutoAllowWhy(cmd), "", cmd);
  for (const cmd of ["npm test", "make test", "ls -la && npm run build", "git status | head"]) assert.equal(P.sandboxAutoAllowWhy(cmd), "", cmd);
  const on = { sandboxed: true, autoAllow: true, mode: "default", command: "npm test" };
  assert.equal(P.sandboxAutoAllow(on).skip, true);
  assert.equal(P.sandboxAutoAllow({ ...on, dec: { verdict: "ask" } }).skip, true, "the mode's own ask");
  assert.equal(P.sandboxAutoAllow({ ...on, dec: { verdict: "ask", byRule: true, rule: "Bash" } }).skip, true, "a bare Bash ask rule is skipped");
  assert.equal(P.sandboxAutoAllow({ ...on, dec: { verdict: "ask", byRule: true, rule: "Bash(*)" } }).skip, true, "and the equivalent Bash(*)");
  // The negatives.
  assert.equal(P.sandboxAutoAllow({ ...on, autoAllow: false }).skip, false, "off by default");
  assert.equal(P.sandboxAutoAllow({ ...on, sandboxed: false }).skip, false, "never a command that runs outside");
  assert.equal(P.sandboxAutoAllow({ ...on, mode: "plan" }).skip, false, "Plan only plans");
  assert.equal(P.sandboxAutoAllow({ ...on, monitor: true }).skip, false, "Monitor commands aren't approved automatically");
  assert.equal(P.sandboxAutoAllow({ ...on, ps: true }).skip, false, "PowerShell: the safer choice");
  assert.equal(P.sandboxAutoAllow({ ...on, command: "FOO=bar npm test" }).skip, false);
  assert.equal(P.sandboxAutoAllow({ ...on, dec: { verdict: "ask", byRule: true, rule: "Bash(git push *)" } }).skip, false, "a content-scoped ask rule still asks");
  assert.equal(P.sandboxAutoAllow({ ...on, dec: { verdict: "ask", byRule: true, rule: "Bash(dangerouslyDisableSandbox:true)" } }).skip, false);
  assert.equal(P.sandboxAutoAllow({ ...on, dec: { verdict: "ask", byRule: true, rule: "Edit(/src/**)" } }).skip, false, "a file rule's ask");
  assert.equal(P.sandboxAutoAllow({ ...on, dec: { verdict: "ask", safety: true } }).skip, false);
  assert.equal(P.sandboxAutoAllow({ ...on, dec: { verdict: "deny" } }).skip, false);
});

test("SF2b off by default: with the Tools page on Ask a sandboxed command still shows its card; switched on, it runs inside with no card", async () => {
  const c = computer();
  try {
    const cmd = "touch made.txt && " + WHERE;
    const off = await boxedRunner(c, {}, (req, n) => (n === 1 ? callTool("bash", { command: cmd }) : say("Done.")));
    const a = await turn(off.r, "local-sf2b", { rules: page("ask") });
    assert.equal(a.cards.length, 1, "regular permissions mode: the card");
    assert.equal(a.cards[0].tool, "bash");
    assert.equal("outside" in a.cards[0], false, "a command that runs inside is not marked as outside");
    assert.match(a.out, /where=1/);
    off.r.close();
    const on = await boxedRunner(c, { autoAllow: true }, (req, n) => (n === 1 ? callTool("bash", { command: cmd }) : say("Done.")));
    const b = await turn(on.r, "local-sf2b2", { rules: page("ask") });
    assert.equal(b.cards.length, 0, "auto-allow: no card");
    assert.match(b.out, /where=1/, "and it ran inside the sandbox: " + JSON.stringify(b.events.filter((e) => !["skills", "token"].includes(e.type))).slice(0, 1500));
    assert.equal(b.events.find((e) => e.type === "sandbox").mode, "auto");
    // The same with no Tools page choice at all: the mode's own ask is replaced too.
    const d = await turn(on.r, "local-sf2b3", {});
    assert.equal(d.cards.length, 0);
    assert.match(d.out, /where=1/);
    on.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF2c auto-allow never covers a command that runs outside: an excluded one, or a computer where the sandbox cannot start", async () => {
  const c = computer();
  try {
    const ex = await boxedRunner(c, { autoAllow: true, excludedCommands: ["echo excl *"] }, (req, n) => (n === 1 ? callTool("bash", { command: "echo excl [$BOXED]" }) : say("Done.")));
    const a = await turn(ex.r, "local-sf2c", { rules: page("ask") });
    assert.equal(a.cards.length, 1, "an excluded command asks as usual");
    assert.equal(a.cards[0].outside, "excluded", "and its card says it runs outside");
    assert.match(a.out, /excl \[\]/, "it ran outside the sandbox");
    assert.deepEqual([a.ran[0].sandboxed, a.ran[0].outside], [false, "excluded"]);
    ex.r.close();
    // (The whole call must be covered: one more command keeps it inside, where auto-allow applies.)
    const part = await boxedRunner(c, { autoAllow: true, excludedCommands: ["echo excl *"] }, (req, n) => (n === 1 ? callTool("bash", { command: "echo excl x && " + WHERE }) : say("Done.")));
    const p2 = await turn(part.r, "local-sf2c1", { rules: page("ask") });
    assert.equal(p2.cards.length, 0);
    assert.match(p2.out, /where=1/);
    part.r.close();
    // (Since 2026-12-16 the chat's first command where the sandbox cannot start is refused once, saying it is off for the
    // session, as Claude Code does; sandboxmatch-1216 SM3. The next one is the one that asks.)
    const un = await boxedRunner(c, { autoAllow: true }, (req, n) => (n <= 2 ? callTool("bash", { command: WHERE }, "c" + n) : say("Done.")), { ok: false });
    const b = await turn(un.r, "local-sf2c2", { rules: page("ask") });
    assert.match(b.out, /sandbox is off for this session/);
    assert.equal(b.cards.length, 1, "no sandbox here: the usual card");
    assert.match(b.out, /where=outside/);
    assert.equal(b.ran[b.ran.length - 1].sandboxed, false);
    un.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF2d with auto-allow on: a deny rule still denies, an ask rule that names the command still asks, a variable in front still asks, Never still refuses, Always allow is unchanged", async () => {
  const c = computer();
  try {
    const one = (cmd) => (req, n) => (n === 1 ? callTool("bash", { command: cmd }) : say("Done."));
    // A deny rule.
    let x = await boxedRunner(c, { autoAllow: true }, one("echo denied-word && touch denied.txt"));
    let a = await turn(x.r, "local-sf2d1", { rules: { allow: [], ask: [], deny: ["Bash(echo denied-word *)", "Bash(echo denied-word)"] } });
    assert.equal(existsSync(join(c.proj, "denied.txt")), false);
    assert.match(a.out, /has been denied/);
    assert.equal(a.cards.length, 0);
    x.r.close();
    // An ask rule that names the command.
    x = await boxedRunner(c, { autoAllow: true }, one("echo named-word hello"));
    a = await turn(x.r, "local-sf2d2", { rules: { allow: [], ask: ["Bash(echo named-word *)"], deny: [] } });
    assert.equal(a.cards.length, 1, "a content-scoped ask rule still forces a prompt");
    assert.match(a.cards[0].why, /Bash\(echo named-word \*\)/);
    x.r.close();
    // A whole-tool ask rule the owner wrote: skipped for a sandboxed command.
    x = await boxedRunner(c, { autoAllow: true }, one(WHERE));
    a = await turn(x.r, "local-sf2d3", { rules: { allow: [], ask: ["Bash"], deny: [] } });
    assert.equal(a.cards.length, 0, "a bare Bash ask rule is skipped for commands that run sandboxed");
    assert.match(a.out, /where=1/);
    x.r.close();
    // A variable set in front of the command.
    x = await boxedRunner(c, { autoAllow: true }, one("FOO=bar bash -c 'echo foo=$FOO'"));
    a = await turn(x.r, "local-sf2d4", { rules: page("ask") });
    assert.equal(a.cards.length, 1, "FOO=bar … goes through the regular permission flow");
    assert.match(a.out, /foo=bar/);
    x.r.close();
    // Never.
    x = await boxedRunner(c, { autoAllow: true }, one("touch never.txt"));
    a = await turn(x.r, "local-sf2d5", { rules: page("deny") });
    assert.equal(existsSync(join(c.proj, "never.txt")), false, "Never is unchanged");
    assert.equal(a.cards.length, 0);
    x.r.close();
    // Always allow, auto-allow off: as before, inside, no card.
    x = await boxedRunner(c, {}, one(WHERE));
    a = await turn(x.r, "local-sf2d6", { rules: page("allow") });
    assert.equal(a.cards.length, 0);
    assert.match(a.out, /where=1/);
    x.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF2e Plan still only plans: auto-allow does not let a command that changes things run", async () => {
  const c = computer();
  try {
    const x = await boxedRunner(c, { autoAllow: true }, (req, n) => (n === 1 ? callTool("bash", { command: "touch planned.txt" }) : say("Here is the plan.")));
    // (With Plan's checker off: on, the default since 2026-12-16, the checker decides it instead, planchecker-1216.)
    const a = await turn(x.r, "local-sf2e", { mode: "plan", rules: page("ask"), account: { prefs: { planChecksOff: true } } }, { answer: "no" });
    assert.equal(a.cards.length, 1, "Plan's card, not auto-allow");
    assert.equal(existsSync(join(c.proj, "planned.txt")), false, "nothing was changed while planning");
    x.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

// ── SF3: THE RETRY OUTSIDE THE SANDBOX, AND STRICT MODE ────────────────────────────────────────────────────────────────
test("SF3a where a command will run: off, excluded, no sandbox here, a retry, strict, and the scrub that turns auto-allow off", async () => {
  const mk = (cfg, o) => standIn(cfg, o);
  assert.deepEqual(await S.sandboxPlan(null, "ls"), { on: false, sandboxed: false, outside: "", autoAllow: false, strict: false, kind: "", why: "off", detail: "", required: false, retryIgnored: "" });
  assert.equal((await S.sandboxPlan(mk({ enabled: false }), "ls", { outside: true })).on, false, "off: the input changes nothing");
  let p = await S.sandboxPlan(mk({ autoAllow: true }), "ls");
  assert.deepEqual([p.on, p.sandboxed, p.outside, p.autoAllow, p.strict], [true, true, "", true, false]);
  assert.equal((await S.sandboxPlan(mk({ autoAllow: true }), "ls", { scrub: true })).autoAllow, false, "the subprocess scrub turns auto-allow off");
  p = await S.sandboxPlan(mk({ excludedCommands: ["docker *"] }), "docker ps");
  assert.deepEqual([p.sandboxed, p.outside], [false, "excluded"]);
  assert.equal((await S.sandboxPlan(mk({ excludedCommands: ["docker *"] }), "docker ps && rm -rf ~")).sandboxed, true, "every command in the call must match");
  assert.equal((await S.sandboxPlan(mk({ excludedCommands: ["docker *"] }), "docker ps", { ps: true })).sandboxed, true, "the list is for Bash calls");
  p = await S.sandboxPlan(mk({}), "curl example.com", { outside: true });
  assert.deepEqual([p.sandboxed, p.outside], [false, "retry"]);
  p = await S.sandboxPlan(mk({ allowUnsandboxed: false }), "curl example.com", { outside: true });
  assert.deepEqual([p.sandboxed, p.outside, p.strict, p.retryIgnored], [true, "", true, "strict"]);
  p = await S.sandboxPlan(mk({ failIfUnavailable: true }, { ok: false }), "ls", { outside: true });
  assert.deepEqual([p.sandboxed, p.outside, p.why, p.required], [false, "", "unavailable", true], "a required sandbox that cannot start: no retry either");
  // Which rules approve a retry: a rule that matches, or the Tools page's Always allow; never the mode alone.
  assert.equal(P.retryAllowedByRules("curl example.com", { allow: ["Bash(curl *)"] }), true);
  assert.equal(P.retryAllowedByRules("curl example.com && rm x", { allow: ["Bash(curl *)"] }), false);
  assert.equal(P.retryAllowedByRules("ls", { allow: [] }), false, "a command only the mode lets run is not approved by a rule");
  assert.equal(P.retryAllowedByRules("ls", { allow: ["Bash"], toolChoices: { ruled: ["Bash"] } }), true);
  assert.ok(P.BASH_SETTINGS.includes("dangerouslyDisableSandbox"), "an ask rule can name the input");
});

test("SF3b the retry goes through the usual permission path: Ask shows the card (marked as outside) and Allow runs it outside; Deny does not run it", async () => {
  const c = computer();
  try {
    const cmd = "touch retried.txt && " + WHERE;
    const x = await boxedRunner(c, {}, (req, n) => (n === 1 ? callTool("bash", { command: cmd, dangerouslyDisableSandbox: true }) : say("Done.")));
    const a = await turn(x.r, "local-sf3b", { rules: page("ask") });
    assert.equal(a.cards.length, 1);
    assert.deepEqual([a.cards[0].tool, a.cards[0].outside], ["bash", "retry"]);
    assert.match(a.out, /where=outside/, "the approved retry ran outside the sandbox");
    assert.equal(x.box.calls.at(-1).o.outside, true, "the engine was told it is an approved run outside");
    assert.deepEqual([a.ran[0].sandboxed, a.ran[0].outside], [false, "retry"]);
    x.r.close();
    const y = await boxedRunner(c, {}, (req, n) => (n === 1 ? callTool("bash", { command: "touch refused.txt", dangerouslyDisableSandbox: true }) : say("Done.")));
    const b = await turn(y.r, "local-sf3b2", { rules: page("ask") }, { answer: "no" });
    assert.equal(b.cards.length, 1);
    assert.equal(existsSync(join(c.proj, "refused.txt")), false);
    assert.equal(y.box.calls.length, 0, "never started");
    y.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF3c the retry and the rules: Always allow or a matching allow rule runs it with no card; with no rule a command that only reads still asks; auto-allow never covers it; an ask rule on the input asks", async () => {
  const c = computer();
  try {
    const one = (cmd) => (req, n) => (n === 1 ? callTool("bash", { command: cmd, dangerouslyDisableSandbox: true }) : say("Done."));
    let x = await boxedRunner(c, {}, one(WHERE));
    let a = await turn(x.r, "local-sf3c1", { rules: page("allow") });
    assert.equal(a.cards.length, 0, "Always allow: the retry runs with no card, as the reference's matching allow rule");
    assert.match(a.out, /where=outside/);
    x.r.close();
    x = await boxedRunner(c, {}, one(WHERE));
    a = await turn(x.r, "local-sf3c2", { rules: { allow: ["Bash(echo *)"], ask: [], deny: [] } });
    assert.equal(a.cards.length, 0, "a matching allow rule also approves the retry");
    assert.match(a.out, /where=outside/);
    x.r.close();
    // No rule and no Tools page choice: `echo` only reads, so the mode would run it; its retry outside still asks.
    x = await boxedRunner(c, {}, one("ls"));
    a = await turn(x.r, "local-sf3c3", { rules: { allow: [], ask: [], deny: [] } });
    assert.equal(a.cards.length, 1);
    assert.equal(a.cards[0].outside, "retry");
    assert.equal(a.cards[0].why, P.RETRY_OUTSIDE_WHY);
    x.r.close();
    // Auto-allow on: a retry is not a sandboxed command.
    x = await boxedRunner(c, { autoAllow: true }, one(WHERE));
    a = await turn(x.r, "local-sf3c4", { rules: page("ask") });
    assert.equal(a.cards.length, 1, "auto-allow never applies to a run outside the sandbox");
    assert.equal(a.cards[0].outside, "retry");
    x.r.close();
    // An ask rule for the input, over a matching allow rule.
    x = await boxedRunner(c, {}, one(WHERE));
    a = await turn(x.r, "local-sf3c5", { rules: { allow: ["Bash(echo *)"], ask: ["Bash(dangerouslyDisableSandbox:true)"], deny: [] } });
    assert.equal(a.cards.length, 1, "the rule takes precedence over a matching allow rule");
    x.r.close();
    // A deny rule still denies the retry.
    x = await boxedRunner(c, {}, one("echo denied-word"));
    a = await turn(x.r, "local-sf3c6", { rules: { allow: [], ask: [], deny: ["Bash(echo denied-word)"] } });
    assert.match(a.out, /has been denied/);
    assert.equal(x.box.calls.length, 0);
    x.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF3d strict mode (allowUnsandboxedCommands: false) blocks the retry: the input is ignored, the command stays inside, and the AI is told so", async () => {
  const c = computer();
  try {
    const x = await boxedRunner(c, { allowUnsandboxed: false }, (req, n) => (n === 1 ? callTool("bash", { command: WHERE, dangerouslyDisableSandbox: true }) : say("Done.")));
    const a = await turn(x.r, "local-sf3d", { rules: page("allow") });
    assert.match(a.out, /where=1/, "it ran inside the sandbox");
    assert.equal(x.box.calls.some((k) => k.o.outside === true), false, "the engine was never asked for a run outside");
    assert.deepEqual([a.ran[0].sandboxed, a.ran[0].outside], [true, ""]);
    // TWO READERS, TWO LINES (the live test, 2026-12-05): the AI reads its instruction at the end of the command's result...
    const told = x.sent[1].messages.filter((m) => m.role === "tool").map((m) => String(m.content)).join("\n");
    assert.match(told, /where=1\n\[sandbox\] dangerouslyDisableSandbox was ignored: the owner turned off running commands outside the sandbox \(strict sandbox mode\), so this command ran inside it\. Do not ask again; the owner can change what the sandbox allows with \/sandbox\.$/, "the AI reads it in the command's result, as before");
    // ...and the person gets a plain line of their own, as a note: nothing was blocked, so nothing is among `violations`.
    const res = a.events.find((e) => e.type === "result");
    assert.equal(res.sandboxNote, "Strict sandbox mode is on, so this ran inside the sandbox.");
    assert.equal(res.sandboxNote, S.SANDBOX_STRICT_NOTE);
    assert.equal(res.violations, undefined, "not filed under what the sandbox blocked");
    assert.doesNotMatch(JSON.stringify(a.events), /dangerouslyDisableSandbox|the owner|Do not ask again/, "nothing the page is sent holds the AI's line, its input's name or \"the owner\"");
    assert.doesNotMatch(S.SANDBOX_STRICT_NOTE, /dangerously|owner|Do not|Claude|Anthropic/i);
    assert.match(toldIn(x.sent[0]), /Running outside the sandbox is turned off by the owner \(strict sandbox mode\)/);
    assert.equal(a.events.find((e) => e.type === "sandbox").strict, true);
    // With Ask on the Tools page it is an ordinary sandboxed command's card, not a retry's.
    const b = await turn(x.r, "local-sf3d2", { rules: page("ask") });
    assert.equal(b.cards.length, 1);
    assert.equal("outside" in b.cards[0], false);
    x.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

// ── SF4: A SITE THAT IS NOT ON THE LIST ────────────────────────────────────────────────────────────────────────────────
test("SF4a a sandboxed command reaches for a new site: a card with the site and the command, Allow lets it through for this chat, and the next command is not asked again", async () => {
  const c = computer();
  try {
    const x = await boxedRunner(c, {}, (req, n) => (n === 1 ? callTool("bash", { command: "echo reach:registry.example.org" }) : n === 2 ? callTool("bash", { command: "echo again reach:registry.example.org" }, "c2") : say("Done.")));
    const a = await turn(x.r, "local-sf4a", { rules: page("allow") });
    const sites = a.cards.filter((k) => k.tool === "sandbox_host");
    assert.equal(sites.length, 1, "one card, for the first command only");
    assert.deepEqual([sites[0].host, sites[0].port, sites[0].what, sites[0].why], ["registry.example.org", 443, "echo reach:registry.example.org", SANDBOX_HOST_WHY]);
    assert.ok(Number(sites[0].blockAt) > Date.now(), "it has a wait limit");
    assert.equal((a.out.match(/site=allow/g) || []).length, 2, a.out);
    // Another chat in the same folder is asked for itself: Allow is for this chat.
    x.sent.length = 0;
    const y = await runner(c, (req, n) => (n === 1 ? callTool("bash", { command: "echo reach:registry.example.org" }) : say("Done.")));
    const box2 = standIn({}, { top: c.top }); S.setLocalSandbox(box2);
    const b = await turn(y.r, "local-sf4a-other", { rules: page("allow") }, { answer: "no" });
    assert.equal(b.cards.filter((k) => k.tool === "sandbox_host").length, 1);
    assert.match(b.out, /site=deny/);
    x.r.close(); y.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF4b Deny refuses the connection and the command's result names the site; the card shows even in a mode that answers other cards by itself; strictAllowlist refuses without a card", async () => {
  const c = computer();
  try {
    const one = (req, n) => (n === 1 ? callTool("bash", { command: "echo reach:evil.example.net" }) : say("Done."));
    let x = await boxedRunner(c, {}, one);
    let a = await turn(x.r, "local-sf4b1", { rules: page("allow") }, { answer: "no" });
    assert.equal(a.cards.filter((k) => k.tool === "sandbox_host").length, 1);
    assert.match(a.out, /site=deny/);
    assert.match(a.out, /\[sandbox\] The connection to evil\.example\.net:443 was blocked: it is not on the allowed sites, and it was not allowed\./);
    assert.match(x.sent[1].messages.filter((m) => m.role === "tool").map((m) => String(m.content)).join("\n"), /The connection to evil\.example\.net:443 was blocked/, "the AI sees what was blocked");
    x.r.close();
    // Bypass permissions answers a tool's card by itself; the site's card is still the person's to answer (the owner's decision).
    x = await boxedRunner(c, {}, one);
    a = await turn(x.r, "local-sf4b2", { mode: "bypassPermissions", allowBypass: true, rules: page("ask") });
    assert.equal(a.cards.filter((k) => k.tool === "sandbox_host").length, 1, "always asked");
    assert.match(a.out, /site=allow/);
    x.r.close();
    // strictAllowlist: refused, never asked.
    x = await boxedRunner(c, { strictAllowlist: true }, one);
    a = await turn(x.r, "local-sf4b3", { rules: page("allow") });
    assert.equal(a.cards.length, 0);
    assert.match(a.out, /site=deny/);
    assert.match(a.out, /refuse other sites without asking/);
    x.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

// ── SF5: THE RESULT, THE INSTRUCTIONS, THE EVENT ───────────────────────────────────────────────────────────────────────
test("SF5a the engine's violations end the command's result, less what sandbox.ignoreViolations names for that command", async () => {
  assert.deepEqual(P.keptViolations(["deny file-read /etc/hosts", "deny file-write /Users/a/.zshrc"], "npm test", { "*": ["/etc/hosts"] }), ["deny file-write /Users/a/.zshrc"]);
  assert.deepEqual(P.keptViolations(["deny file-read /etc/hosts"], "npm test", { "cargo": ["/etc/hosts"] }), ["deny file-read /etc/hosts"], "a key is a substring of the command");
  assert.deepEqual(P.keptViolations(["a", "b"], "x", null), ["a", "b"]);
  assert.deepEqual(S.sandboxResultLines({ blocked: new Map([["a.com:443", "no"]]), violations: ["deny file-write /x"] }), ["[sandbox] The connection to a.com:443 was blocked: no.", "[sandbox] deny file-write /x"]);
  const c = computer();
  try {
    const x = await boxedRunner(c, { ignoreViolations: { "echo": ["/etc/hosts"] } }, (req, n) => (n === 1 ? callTool("bash", { command: "echo ran" }) : say("Done.")));
    x.box.violations.push("file-read denied: /etc/hosts", "file-write denied: " + join(c.home, ".zshrc"));
    const a = await turn(x.r, "local-sf5a", { rules: page("allow") });
    assert.match(a.out, /ran\n\[sandbox\] file-write denied: .*\.zshrc/);
    assert.equal(/etc\/hosts/.test(a.out), false, "the ignored one is not reported");
    const res = a.events.find((e) => e.type === "result");
    assert.deepEqual([res.output, res.violations], ["ran", ["file-write denied: " + join(c.home, ".zshrc")]], "the page gets them beside the output, not in it");
    assert.match(toldIn(x.sent[1]), /ran\n\[sandbox\] file-write denied: /, "the AI reads them after the output");
    x.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF5b the AI is told about the sandbox only while it is on, in Coder's words: what is allowed, and when to ask for a run outside", async () => {
  const c = computer();
  try {
    const x = await boxedRunner(c, { allowedDomains: ["registry.npmjs.org", "*.github.com"], excludedCommands: ["docker *"], denyRead: [join(c.home, ".ssh")] }, () => say("Hello."));
    await turn(x.r, "local-sf5b", {});
    const sys = toldIn(x.sent[0]);
    const part = sys.slice(sys.indexOf("THE SANDBOX:"));
    assert.ok(sys.includes("THE SANDBOX:"), "there is a part named THE SANDBOX");
    for (const re of [/may change files only in the project folder/, /Temporary files: use \$TMPDIR/, /registry\.npmjs\.org, \*\.github\.com/, /waits while the owner is asked on a card/, /These commands run outside the sandbox, with the usual permission check: docker \*/, /Always run commands inside the sandbox first/, /dangerouslyDisableSandbox to true only when the owner asks[^]*or when a command has just failed and its result shows the sandbox caused it/, /Decide for each command on its own/, /\.ssh/]) assert.match(part, re);
    assert.equal(/claude|anthropic/i.test(S.sandboxNote({ on: true, available: true, strict: false, mode: "auto" }, x.box.cfg, { folder: c.proj })), false, "Coder's own names");
    assert.equal(/claude|anthropic/i.test(LOCAL_UNSANDBOXED_DESC + SANDBOX_HOST_WHY + P.RETRY_OUTSIDE_WHY + P.RETRY_OUTSIDE_TOLD), false);
    const bash = x.sent[0].tools.find((t) => t.function.name === "bash");
    assert.equal(bash.function.parameters.properties.dangerouslyDisableSandbox.description, LOCAL_UNSANDBOXED_DESC);
    x.r.close();
    // Off: no part, no event, and the plan says off.
    const y = await boxedRunner(c, { enabled: false }, () => say("Hello."));
    const b = await turn(y.r, "local-sf5b2", {});
    assert.equal(toldIn(y.sent[0]).includes("THE SANDBOX:"), false);
    assert.equal(b.events.some((e) => e.type === "sandbox"), false, "off and never on: nothing to draw");
    y.r.close();
    assert.equal(S.sandboxNote({ on: true, available: false }, {}), "", "on but not able to start: not told it is sandboxed");
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF5c the sandbox event for the page: on, kind, mode, strict, available; once more when it is turned off; cannot start is said once", async () => {
  const c = computer();
  try {
    const x = await boxedRunner(c, { autoAllow: true }, () => say("Hello."));
    const a = await turn(x.r, "local-sf5c", {});
    assert.deepEqual(a.events.filter((e) => e.type === "sandbox").map(({ on, kind, mode, strict, available, why, problems }) => ({ on, kind, mode, strict, available, why, problems })), [{ on: true, kind: "bwrap", mode: "auto", strict: false, available: true, why: "", problems: [] }]);
    x.box.cfg.enabled = false;
    const b = await turn(x.r, "local-sf5c", {});
    assert.deepEqual(b.events.filter((e) => e.type === "sandbox").map((e) => e.on), [false], "told once that it is off now");
    const d = await turn(x.r, "local-sf5c", {});
    assert.equal(d.events.some((e) => e.type === "sandbox"), false);
    x.r.close();
    const y = await boxedRunner(c, { problems: [{ key: "sandbox.network.allowedDomains", said: "One allowed site could not be read: exa mple.com." }] }, () => say("Hello."), { ok: false });
    const e1 = await turn(y.r, "local-sf5c2", {});
    assert.deepEqual(e1.events.find((e) => e.type === "sandbox").problems, [{ key: "sandbox.network.allowedDomains", said: "One allowed site could not be read: exa mple.com." }]);
    assert.equal(e1.events.filter((e) => e.type === "note" && /The sandbox is switched on in your settings, but it cannot start on this computer: bubblewrap \(bwrap\) is not installed\. Coder's commands run without it\./.test(e.text)).length, 1);
    assert.deepEqual([e1.events.find((e) => e.type === "sandbox").available, e1.events.find((e) => e.type === "sandbox").why], [false, "bubblewrap (bwrap) is not installed"]);
    const e2 = await turn(y.r, "local-sf5c2", {});
    assert.equal(e2.events.filter((e) => e.type === "note" && /cannot start/.test(e.text)).length, 0, "said once");
    y.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

// ── SF6: THE RUNNER'S ROUTES FOR THE PAGE ──────────────────────────────────────────────────────────────────────────────
test("SF6 the three routes: the state, a save through the settings module (a stand-in here), and the self-test's lines", async () => {
  const c = computer();
  try {
    for (const p of ["/sandbox", "/sandbox/test"]) assert.ok(RUN.LOCAL_PATHS.has(p), p);
    assert.match(readFileSync(new URL("../desktop/local.js", import.meta.url), "utf8"), /"\/sandbox", "\/sandbox\/test"/, "the desktop app passes them on");
    assert.ok(DESK, "the desktop module loads");
    const { r } = await runner(c, () => say("Hello."));
    // The real engine, off: the state as it is.
    const g = (await r.call("GET", "/sandbox")).body;
    assert.equal(g.ok, true);
    assert.equal(g.status.enabled, false);
    assert.ok(Array.isArray(g.protected) && g.protected.includes(join(c.proj, ".coder", "settings.json")) && g.protected.includes(join(c.proj, ".git", "hooks")));
    assert.equal(typeof g.cfg, "object");
    assert.deepEqual((await r.call("GET", "/state?sandbox=1")).body.status, g.status, "the way an older desktop app can ask");
    // A save with no settings module in this branch: said, nothing written.
    const s0 = (await r.call("POST", "/sandbox", { enabled: true })).body;
    if (!existsSync(new URL("../container/coder-sandbox-config.mjs", import.meta.url))) {
      assert.deepEqual(s0, { ok: false, said: "Sandbox settings not changed: this version of Coder cannot save them yet." });
      assert.equal(existsSync(join(c.proj, ".coder", "settings.local.json")), false);
    }
    assert.deepEqual((await r.call("POST", "/sandbox", { nothing: 1 })).body, { ok: false, said: "Sandbox settings not changed: nothing to change was sent." });
    assert.equal((await r.call("POST", "/sandbox/test", {})).body.ok === true || /not in this version/.test((await r.call("POST", "/sandbox/test", {})).body.said), true);
    r.close();
    // With a stand-in for the settings module: only the four known keys go to it, and the new state comes back.
    const box = standIn({ enabled: false }, { top: c.top });
    const got = [];
    const config = { saveSandboxChoice: async (o) => { got.push(o); if (o.choice.allowedDomains && o.choice.allowedDomains.includes("bad")) return { ok: false, said: "Sandbox settings not changed: the file could not be written." }; Object.assign(box.cfg, o.choice); return { ok: true }; } };
    const at = { box, home: c.home, folder: c.proj, platform: "linux", config };
    const s1 = await RUN.sandboxCall(at, "POST", "/sandbox", { enabled: true, autoAllow: true, allowUnsandboxed: false, allowedDomains: [" Example.com ", "example.com", 7], secret: "x", filesystem: { disabled: true } });
    assert.deepEqual(got[0], { home: c.home, folder: c.proj, choice: { enabled: true, autoAllow: true, allowUnsandboxed: false, allowedDomains: ["example.com"] } });
    assert.deepEqual([s1.body.ok, s1.body.status.enabled, s1.body.cfg.autoAllow, s1.body.check.ok], [true, true, true, true]);
    assert.deepEqual((await RUN.sandboxCall(at, "POST", "/sandbox", { allowedDomains: ["bad"] })).body, { ok: false, said: "Sandbox settings not changed: the file could not be written." });
    assert.deepEqual((await RUN.sandboxCall({ ...at, platform: "win32" }, "POST", "/sandbox", { enabled: true })).body, { ok: false, said: "The sandbox is not available on Windows. Commands run without it." });
    // The self-test's lines, with no AI call.
    const t1 = await RUN.sandboxCall(at, "POST", "/sandbox/test", {});
    assert.deepEqual(t1.body, { ok: true, lines: ["Sandbox self-test · stand-in", "PASS 01 the sandbox starts", "FAIL 02 write inside the folder: no", "RESULT 1 of 2 passed"] });
    assert.equal((await RUN.sandboxCall(at, "GET", "/sandbox/test")).status, 405);
  } finally { S.setLocalSandbox(null); c.done(); }
});

// ── SF7: WITH THE REAL BUBBLEWRAP ──────────────────────────────────────────────────────────────────────────────────────
const BWRAP = (() => {
  if (process.platform !== "linux") return "this is not Linux";
  const r = spawnSync("bwrap", ["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--unshare-net", "--unshare-pid", "true"], { encoding: "utf8" });
  if (r.error) return "bubblewrap is not installed (" + r.error.code + ")";
  return r.status === 0 ? "" : "bubblewrap cannot start here: " + String(r.stderr || "").trim().slice(0, 160);
})();
/** The real engine, with the settings its old reader does not know yet put over what it read (piece A's part). */
function realWith(real, more) {
  return {
    status: () => { const st = real.status(); return { ...st, cfg: { ...st.cfg, ...more } }; },
    wrap: (cmd, o) => real.wrap(cmd, o),
    close: () => real.close(),
  };
}

test("SF7a real bubblewrap, auto-allow on, Tools page on Ask: the command runs with no card and what it writes is held inside the folder", { skip: BWRAP || false }, async () => {
  const c = computer({ settings: { sandbox: { enabled: true } } });
  try {
    const cmd = "touch inside.txt; touch " + JSON.stringify(join(c.home, "escaped.txt")) + " 2>&1; echo kind=${CODER_SANDBOX:-none}";
    const { r } = await runner(c, (req, n) => (n === 1 ? callTool("bash", { command: cmd }) : say("Done.")));
    S.setLocalSandbox(realWith(r.sandbox, { autoAllow: true }));
    const a = await turn(r, "local-sf7a", { rules: page("ask") });
    assert.equal(a.cards.length, 0, "no card");
    assert.match(a.out, /kind=1/);
    assert.equal(existsSync(join(c.proj, "inside.txt")), true, "the write inside the folder worked");
    assert.equal(existsSync(join(c.home, "escaped.txt")), false, "the write outside it was held back");
    assert.match(a.out, /Read-only file system/);
    assert.deepEqual([a.ran[0].sandboxed, a.ran[0].outside], [true, ""]);
    r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF7b real bubblewrap: the same write as a retry outside asks first, and after Allow it lands; under strict mode it is held inside", { skip: BWRAP || false }, async () => {
  const c = computer({ settings: { sandbox: { enabled: true } } });
  try {
    const out = join(c.home, "retried.txt");
    const cmd = "touch " + JSON.stringify(out) + " 2>&1; echo kind=${CODER_SANDBOX:-none}";
    const { r } = await runner(c, (req, n) => (n === 1 ? callTool("bash", { command: cmd, dangerouslyDisableSandbox: true }) : say("Done.")));
    S.setLocalSandbox(realWith(r.sandbox, { autoAllow: true, allowUnsandboxed: false }));
    const a = await turn(r, "local-sf7b1", { rules: page("allow") });
    assert.equal(existsSync(out), false, "strict: the input is ignored and the sandbox holds the write");
    assert.match(a.out, /kind=1/);
    assert.doesNotMatch(a.out, /dangerouslyDisableSandbox/, "the AI's line is not the page's");
    assert.equal(a.events.find((e) => e.type === "result").sandboxNote, "Strict sandbox mode is on, so this ran inside the sandbox.");
    S.setLocalSandbox(realWith(r.sandbox, { autoAllow: true }));
    const b = await turn(r, "local-sf7b2", { rules: page("ask") });
    assert.equal(b.cards.length, 1, "auto-allow does not cover a run outside");
    assert.equal(b.cards[0].outside, "retry");
    assert.match(b.out, /kind=none/);
    assert.equal(existsSync(out), true, "allowed: it ran outside the sandbox");
    r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF7c real bubblewrap: the person's own ! command is not held by the sandbox", { skip: BWRAP || false }, async () => {
  const c = computer({ settings: { sandbox: { enabled: true } } });
  try {
    const out = join(c.home, "own.txt");
    const { r } = await runner(c, () => say("Done."));
    const a = await turn(r, "local-sf7c", { shell: "touch " + JSON.stringify(out) + "; echo kind=${CODER_SANDBOX:-none}" });
    assert.match(a.out, /kind=none/);
    assert.equal(existsSync(out), true);
    r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("SF7 says why when bubblewrap could not be used", () => { if (BWRAP) console.log("SF7a-c skipped: " + BWRAP); assert.ok(true); });
