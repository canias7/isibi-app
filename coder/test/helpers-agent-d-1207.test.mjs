// Helpers, the owner's review of the Agent tool, fifth pass (2026-12-07), as Claude Code does it:
// A. (row 112) send_message to a running helper arrives mid-run, at its next step; the sender does not wait; a command the
//    helper waits on moves to the background (changelog 2.1.317, 2.0.68, 2.1.178).
// B. (row 113) a helper's clean worktree is not removed while helpers it started or its own background commands still run
//    there; removed when they end, if still clean (changelog 2.1.311).
// C. (row 122) helpers are told not to hand their whole task on to another helper (changelog 2.1.203).
// E. (row 124) a fork never gets, and can never call, exit_plan_mode (changelog 2.1.285).
// H. the sandbox's "Allow this site?" card says which helper's command asks.
// And /doctor's duplicate-helper-names message is a normal message, not a yellow warning (the owner's decision).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, existsSync, statSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const S = await import("../container/server.mjs");
const R = await import("../src/coder-routes.mjs");
const RUN = await import("../container/coder-local.mjs");
const P = await import("../container/coder-perms.mjs");

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ROOT = "/data/coder/projects/agentd-t";
const base = (send, extra = {}) => ({ send, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "agentd-t", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false", ...extra });
const opts = (text, more = {}) => ({ text, mode: "auto", rules: { allow: [], ask: [], deny: [] }, ...more });
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");

/** A kit for agentToolCall, as coder-agent.mjs makes one; startSub is the test's. */
const kOf = (startSub, extra = {}) => {
  const replies = [], events = [];
  return { replies, events, k: { reply: (t) => replies.push(t), emit: (e) => events.push(e), runs: new Map(), agents: new Map(), bg: new Map(), isSub: false, budget: { take: () => true, run: (f) => f(), caps: { total: 10 } }, startSub, stopped: async () => false, env: {}, chat: { model: "grok-4.7" }, ...extra } };
};
const doneRun = (text) => ({ status: "done", messages: [{ role: "user", content: "task" }, { role: "assistant", content: text }], usage: [{ in: 1, out: 1 }] });
const until = async (f, ms = 3000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error("timed out waiting"); await sleep(5); } };

// ── A. A MESSAGE TO A RUNNING HELPER ARRIVES MID-RUN ──────────────────────────────────────────────────────────────────────
test("AD1 send_message to a running helper: answered at once, the helper reads it at its next step, and its waited-on command moves", async () => {
  let release, sub = null;
  const moved = [];
  const { k, replies } = kOf(async (o) => {
    sub = o;
    // (Its command, waiting: the exec's mover is on the helper's list.)
    const fn = (how) => { moved.push(how); return true; };
    o.movers.add(fn);
    await new Promise((r) => { release = r; });
    o.movers.delete(fn);
    return doneRun("finished: " + JSON.stringify(o.inbox()));
  });
  await G.agentToolCall({ id: "a1", name: "agent", args: { description: "Scan the code", prompt: "scan", subagent_type: "general-purpose", name: "scanner", run_in_background: true } }, k);
  await until(() => sub);
  const sent = G.agentToolCall({ id: "m1", name: "send_message", args: { to: "scanner", message: "Also check the tests folder" } }, k);
  // (The sender does not wait for the helper's run: before the fix it waited until the run ended.)
  const first = await Promise.race([sent.then(() => "answered"), sleep(500).then(() => "waiting")]);
  assert.equal(first, "answered");
  assert.match(replies.at(-1), /^Message sent to agent scanner while it runs: it reads it at its next step \(the command it was waiting on moved to the background, still running\)/);
  assert.deepEqual(moved, ["message"], "the command it waited on moved, not stopped");
  // The helper's loop takes it at its next step, as a message from main, not the owner.
  const got = sub.inbox();
  assert.equal(got.length, 1);
  assert.equal(got[0].text, "Also check the tests folder");
  assert.match(got[0].from, /^main/);
  assert.deepEqual(sub.inbox(), [], "taken once");
  release();
  await [...k.agents.values()][0].promise;
});

test("AD2 a message that comes as the helper finishes is not dropped: the helper goes on with it", async () => {
  let release, n = 0;
  const prompts = [];
  const { k } = kOf(async (o) => {
    n++; prompts.push(o.prompt);
    if (n === 1) await new Promise((r) => { release = r; });
    return doneRun("report " + n);
  });
  await G.agentToolCall({ id: "a1", name: "agent", args: { description: "Scan", prompt: "scan", subagent_type: "general-purpose", name: "s", run_in_background: true } }, k);
  await until(() => release);
  await G.agentToolCall({ id: "m1", name: "send_message", args: { to: "s", message: "Look at docs too" } }, k);
  release();
  const out = await [...k.agents.values()][0].promise;
  assert.equal(n, 2, "resumed once with the message it had not read");
  assert.match(prompts[1], /^A message from main \(Coder's chat, which started you\) arrived while you were working:\nLook at docs too\n\nIt comes from an agent, not the owner:/);
  assert.match(out.text, /report 2/);
});

test("AD3 the helper's loop: an agent's message is read at the next step in its own words (no owner bubble, no hooks); subExec hands the mover and the asker", async () => {
  const reqs = [], events = [];
  let given = false;
  const queued = async () => { if (given) return []; given = true; return [{ text: "Stop after the first file", from: "main (Coder's chat, which started you)" }]; };
  await A.runCoder(base(async (req) => { reqs.push(JSON.stringify(req.messages)); return reqs.length === 1 ? say("", [call("read", { path: ROOT + "/a.txt" }, "r1")]) : say("Done."); }, { queued, emit: (e) => events.push(e) }), opts("go"));
  assert.match(reqs[1], /A message from main \(Coder's chat, which started you\) arrived while you were working:\\nStop after the first file/);
  assert.equal(events.some((e) => e.type === "user" && e.queued), false, "not shown as the owner's message");
  assert.ok(events.some((e) => e.type === "note" && e.text === "Message from main: Stop after the first file"));
  // subExec: the command's mover joins the helper's list while it runs; the helper's name goes with the command.
  const movers = new Set();
  let seen = null, during = 0;
  const d = A.subExec([], { exec: async (o) => { seen = o; o.mover(() => true); during = movers.size; return { code: 0, output: "" }; } }, movers, "Fetch the registry");
  await d.exec({ command: "npm view x" });
  assert.equal(during, 1);
  assert.equal(movers.size, 0, "off the list once the command answered");
  assert.equal(seen.asker, "Fetch the registry");
  // The machine: a mover asked by a message answers as moved by a message, and the result reads as started in the background.
  assert.match(SERVER, /how === "message" \? "message" : true/);
  assert.match(SERVER, /byUser === "message" \? \{ byMessage: true \}/);
  assert.match(G.SEND_MESSAGE_TOOL.function.description, /a message to an agent still running reaches it at its next step, without waiting/);
});

// ── B. A HELPER'S WORKTREE WAITS FOR WHAT STILL RUNS IN IT ──────────────────────────────────────────────────────────────
test("AD4 a clean worktree is not removed while a helper it started still runs there; removed when that one ends", async () => {
  const finished = [];
  let releaseChild, childK = null;
  const wt = { create: async (n) => ({ path: "/wt/" + n, branch: "b" }), finish: async (w) => { finished.push(w.path); return {}; } };
  const { k } = kOf(async (o) => {
    // The parent helper, in its worktree, starts a helper of its own in the background there, then finishes.
    const kid = kOf(async () => { await new Promise((r) => { releaseChild = r; }); return doneRun("child done"); }, { folder: o.folder, isSub: true });
    childK = kid.k;
    await G.agentToolCall({ id: "c1", name: "agent", args: { description: "Child", prompt: "child", subagent_type: "general-purpose", run_in_background: true } }, kid.k);
    return doneRun("parent done");
  }, { worktree: wt, freePollMs: 10 });
  await G.agentToolCall({ id: "a1", name: "agent", args: { description: "Parent", prompt: "p", subagent_type: "general-purpose", isolation: "worktree", run_in_background: false } }, k);
  assert.deepEqual(finished, [], "kept while its child runs there");
  assert.equal(k.agents.size, 1);
  const parent = [...k.agents.values()][0];
  assert.match(String(parent.status), /completed/);
  await until(() => releaseChild);
  releaseChild();
  await [...childK.agents.values()][0].promise;
  await until(() => finished.length === 1);
  assert.ok(finished[0].startsWith("/wt/agent-" + parent.id + "-"), finished[0]);
  assert.notEqual([...childK.agents.keys()][0], parent.id, "a helper's own helper has its own id");
});

test("AD5 nor while its own background command runs there; with nothing running it is removed at once, as before", async () => {
  const finished = [];
  let alive = true;
  const wt = { create: async (n) => ({ path: "/wt/" + n, branch: "b" }), finish: async (w) => { finished.push(w.path); return {}; } };
  const { k, replies } = kOf(async (o) => { o.started.push({ pid: 4242, monitor: false }); return doneRun("done"); }, { worktree: wt, freePollMs: 10, jobAlive: async (pid) => pid === 4242 && alive });
  await G.agentToolCall({ id: "a1", name: "agent", args: { description: "Build", prompt: "b", subagent_type: "general-purpose", isolation: "worktree", run_in_background: false } }, k);
  assert.deepEqual(finished, []);
  assert.match(replies.at(-1), new RegExp(G.WT_WAIT_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  alive = false;
  await until(() => finished.length === 1);
  // Nothing running: removed before the report, as before.
  const f2 = [];
  const two = kOf(async () => doneRun("done"), { worktree: { create: wt.create, finish: async (w) => { f2.push(w.path); return {}; } }, freePollMs: 10, jobAlive: async () => false });
  await G.agentToolCall({ id: "a2", name: "agent", args: { description: "Quick", prompt: "q", subagent_type: "general-purpose", isolation: "worktree", run_in_background: false } }, two.k);
  assert.equal(f2.length, 1);
  assert.doesNotMatch(two.replies.at(-1), /stays while helpers/);
});

// ── C. DON'T HAND THE WHOLE TASK ON ────────────────────────────────────────────────────────────────────────────────────
test("AD6 helpers are told to do their task themselves, not hand it all to another helper; parts they may delegate", () => {
  assert.equal(G.NO_REDELEGATE, "You are already the agent for this task: do the work yourself. Don't hand your whole task on to another agent; you may start helpers for separate parts of it when that helps.");
  assert.ok(G.SUBAGENT_SYSTEM.includes("- " + G.NO_REDELEGATE));
  assert.ok(G.SUBAGENT_TAIL.includes(G.NO_REDELEGATE), "custom agents too");
  assert.doesNotMatch(G.NO_REDELEGATE, /Claude|Anthropic/);
});

// ── E. A FORK NEVER LEAVES PLAN MODE ───────────────────────────────────────────────────────────────────────────────────
test("AD7 a fork never gets exit_plan_mode, and a call to it is refused: only the main chat leaves Plan", async () => {
  const tool = (n) => ({ type: "function", function: { name: n, description: n, parameters: { type: "object", properties: {} } } });
  let forkTools = null;
  const { k } = kOf(async (o) => { forkTools = o.fork.tools.map((t) => t.function.name); return doneRun("forked"); }, { forkOf: () => ({ system: "sys", tools: [tool("read"), tool("exit_plan_mode"), tool("agent")], messages: [] }), mode: "plan" });
  await G.agentToolCall({ id: "f1", name: "agent", args: { description: "Try it", prompt: "try", subagent_type: "fork", run_in_background: false } }, k);
  assert.deepEqual(forkTools, ["read", "agent"]);
  // In the loop: a fork in Plan is not offered it, and a call anyway is refused, the mode untouched.
  const reqs = [];
  const events = [];
  await A.runCoder(base(async (req) => { reqs.push(req); return reqs.length === 1 ? say("", [call("exit_plan_mode", { plan: "Do it" }, "x1")]) : say("Plan in my report."); }, { emit: (e) => events.push(e) }), opts("plan it", { mode: "plan", subagent: { id: "agent-1", type: "fork", depth: 1, fork: true } }));
  assert.equal((reqs[0].tools || []).some((t) => t.function && t.function.name === "exit_plan_mode"), false, "not offered");
  const answer = reqs[1].messages.find((m) => m.role === "tool" && m.tool_call_id === "x1");
  assert.equal(answer.content, A.FORK_NO_PLAN_EXIT);
  assert.equal(events.some((e) => e.type === "permission" && e.tool === "plan"), false, "no plan card");
  assert.equal(events.some((e) => e.type === "mode"), false);
});

// ── /doctor: A NORMAL MESSAGE, NOT A YELLOW WARNING ─────────────────────────────────────────────────────────────────────
const MARK = G.AGENT_FILES_MARK;
const agentFile = (file, name) => MARK + file + "\n---\nname: " + name + "\ndescription: d\n---\nbody";
async function doctorEvents() {
  const out = [agentFile(".coder/agents/a-review.md", "reviewer"), agentFile(".coder/agents/team/review.md", "reviewer")].join("\n");
  const events = [];
  const exec = async (o) => ({ code: 0, output: o && typeof o.command === "string" && o.command.includes(MARK) ? out : "" });
  await A.runCoder(base(async () => say("Here is the checkup."), { exec, emit: (e) => events.push(e) }), opts(R.DOCTOR_TEXT));
  return events;
}
test("AD8 /doctor's duplicate helper names: a normal message (no warn flag)", async () => {
  const events = await doctorEvents();
  const n = events.find((e) => e.type === "note" && /named “reviewer”/.test(e.text));
  assert.ok(n, JSON.stringify(events.filter((e) => e.type === "note")));
  assert.equal(n.warn, undefined);
});

// ── BROWSER: H's card and /doctor's message ─────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.AGENTD_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const ORIGIN = "https://gofarther.test";
async function openChat(browser, { project, events }) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const p = u.pathname;
      let data = {};
      if (p === "/api/coder/github") data = { connected: true, login: "ana" };
      else if (p === "/api/coder/projects") data = { projects: [project] };
      else if (p === "/api/coder/projects/c1") data = { project, events, queue: [] };
      else if (p === "/api/coder/settings") data = { prefs: {} };
      else if (p === "/api/coder/projects/c1/state") data = { running: project.status === "running", events: [], next: events.length, project, queue: [] };
      else if (p === "/api/coder/projects/c1/background") data = { ok: true, background: [], finished: [], project };
      void m;
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(data) });
    }
    const file = path.join(PUB, u.pathname === "/" || !path.extname(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  return { page, errors };
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };

// The machine side of H: a helper's sandboxed command reaches a new site, and the card the chat shows names that helper.
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ad1207-")));
  const home = join(top, "home"), proj = join(top, "proj"), mem = join(top, "mem"), git = join(top, "git"), bg = join(top, "bg");
  for (const d of [join(home, ".coder"), proj, mem, git, bg]) mkdirSync(d, { recursive: true });
  return { top, home, proj, roots: { memRoot: mem, gitRoot: git, bgRoot: bg }, done: () => rmSync(top, { recursive: true, force: true }) };
}
function standIn(top) {
  const cfg = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: null, sources: {}, ignored: [], problems: [] };
  let n = 0;
  const box = {
    cfg, calls: [], onHost: null,
    status: () => ({ enabled: true, kind: "bwrap", why: "", cfg }),
    check: async () => ({ ok: true, kind: "bwrap", why: "", deps: [{ name: "bubblewrap", found: true, needed: true }] }),
    async wrap(command, o = {}) {
      box.calls.push({ command, o });
      if (o.outside === true) return { sandboxed: false, why: "outside" };
      const m = /reach:([a-z0-9.-]+)/.exec(command);
      const file = m ? join(top, "site-" + (++n) + ".txt") : "";
      return {
        sandboxed: true, kind: "bwrap",
        build: (cmd, e) => {
          if (m) Promise.resolve().then(() => (typeof box.onHost === "function" ? box.onHost({ host: m[1], port: 443 }) : "deny")).then((a) => import("node:fs").then((fs) => fs.writeFileSync(file, String(a))));
          const wait = m ? "__k=0; while [ ! -s " + JSON.stringify(file) + " ] && [ $__k -lt 400 ]; do sleep 0.05; __k=$((__k+1)); done; echo \"site=$(cat " + JSON.stringify(file) + ")\"\n" : "";
          return { file: "/bin/bash", args: ["-c", "export BOXED=1\n" + wait + cmd], env: { ...(e || process.env), CODER_SANDBOX: "1" } };
        },
        after: async () => ({ violations: [] }),
      };
    },
    async selfTest() {}, close() {},
  };
  return box;
}
test("AD9 a helper's sandboxed command reaches a new site: the card says which helper asks (the main chat's own command: no helper named)", async () => {
  const c = computer();
  const isSub = (req) => (req.messages || []).some((m) => m.role === "system" && String(m.content).startsWith("You are an agent for Coder"));
  let mainN = 0, subN = 0;
  const send = async (req) => {
    if (isSub(req)) { subN++; return subN === 1 ? say("", [call("bash", { command: "echo reach:registry.example.org", description: "Reach the registry" }, "s1")]) : say("Fetched."); }
    mainN++;
    return mainN === 1 ? say("", [call("agent", { description: "Fetch the registry", prompt: "Fetch it", subagent_type: "general-purpose", run_in_background: false }, "a1")]) : mainN === 2 ? say("", [call("bash", { command: "echo reach:cdn.example.net", description: "Reach the cdn" }, "b1")]) : say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: { PATH: process.env.PATH, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", ...c.roots });
  S.setLocalSandbox(standIn(c.top));
  try {
    const t = await r.call("POST", "/turn", { project: "local-ad9", text: "go", messages: [], mode: "default", rules: { allow: [], ask: [], deny: [], toolsPage: { bash: "allow" } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    const cards = [], seen = new Set();
    let st = null;
    for (let k = 0; k < 800 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=local-ad9&since=0")).body;
      for (const e of (st && st.events) || []) if (e.type === "permission" && e.pid && !seen.has(e.pid)) { seen.add(e.pid); cards.push(e); await r.call("POST", "/answer", { project: "local-ad9", pid: e.pid, choice: "yes" }); }
      await sleep(20);
    }
    const sites = cards.filter((x) => x.tool === "sandbox_host");
    assert.deepEqual(sites.map((x) => [x.host, x.asker]), [["registry.example.org", "Fetch the registry"], ["cdn.example.net", undefined]], JSON.stringify(cards));
    r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("AD10 browser: the site card names the helper whose command asks; /doctor's duplicate names show as a normal message", skip, async () => {
  const at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "ana/shop", base: "main", branch: "coder/c1", status: "running", mode: "default", turn: 1, at };
  const events = [{ type: "user", text: "Update the packages", at }, { type: "bash", id: "a1", tool: "agent", verb: "Started an agent", command: "Fetch the registry", at }, { type: "permission", pid: "p1", tool: "sandbox_host", host: "registry.example.org", port: 443, what: "npm view left-pad", asker: "Fetch the registry", why: A.SANDBOX_HOST_WHY, blockAt: at + 600000, at }];
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser, { project, events });
    const line = page.getByText("Asked by the helper: Fetch the registry").first();
    await line.waitFor();
    await page.getByText("Let this command reach registry.example.org?").first().waitFor();
    await shot(page, "site-card-helper");
    // /doctor: the event as the machine now makes it, drawn as an ordinary note.
    const made = (await doctorEvents()).find((e) => e.type === "note" && /named “reviewer”/.test(e.text));
    const project2 = { ...project, status: "idle" };
    const { page: p2, errors: e2 } = await openChat(browser, { project: project2, events: [{ type: "user", text: "Run a setup checkup", at }, { ...made, at }, { type: "text", text: "Here is the checkup.", at }] });
    const note = p2.locator(".cd-localnote", { hasText: "named “reviewer”" });
    await note.waitFor();
    assert.equal(await note.evaluate((n) => n.classList.contains("cd-note-warn")), false, "not the yellow warning");
    await shot(p2, "doctor-duplicate-message");
    assert.deepEqual([...errors, ...e2], []);
  } finally { await browser.close(); }
});

test("AD11 the page and the machine pass the helper's name with the site question; no reference names written", () => {
  assert.match(PAGE, /e\.asker \? 'Asked by the helper: '/);
  assert.match(SERVER, /run\.t\.sandboxAsk\(\{ host, port, what: run\.command, \.\.\.\(run\.asker \? \{ asker: run\.asker \} : \{\}\) \}\)/);
  assert.doesNotMatch(PAGE.slice(PAGE.indexOf("e.asker ?") - 10, PAGE.indexOf("e.asker ?") + 200), /Claude|Anthropic|\.coder/);
  void P;
});
