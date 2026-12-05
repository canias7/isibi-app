// LOCAL MODE, FIXES FROM THE LIVE TEST (2026-12-03). 1 the folder's memory index (~/.coder/projects/<project>/memory/MEMORY.md,
// shared by every chat in the folder) was overwritten from the page's copy at each turn's start, so a new chat, which sends
// none, emptied it; 2 a background workflow's step that needed a card after the turn ended waited for ever, unseen: the page
// could not read the chat's background list (nor its late cards) from the runner, and nothing woke Coder when it ended; the run
// files were in a /tmp/coder-agents shared by the computer; 3 a background command that finished did not bring Coder back; 4
// the chat's plan file under ~/.coder counted in "Changed N files".
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as AG from "../container/coder-agents.mjs";
import { outsideWork, changedShown } from "../container/coder-agent.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "llf1203-")));
  const home = join(top, "home"), proj = join(top, "proj"), mem = join(top, "mem"), git = join(top, "git"), bg = join(top, "bg");
  for (const d of [home, proj, mem, git, bg]) mkdirSync(d, { recursive: true });
  return { top, home, proj, roots: { memRoot: mem, gitRoot: git, bgRoot: bg }, done: () => rmSync(top, { recursive: true, force: true }) };
}
const ENV = { PATH: process.env.PATH, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" };
async function runner(c, send, more = {}) {
  return RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: ENV, platform: "linux", ...c.roots, ...more });
}
/** The chat's state until `until`, every card answered Yes on the way (the person's clicks). */
async function follow(r, project, until, n = 600) {
  let st = null;
  const answered = new Set();
  for (let k = 0; k < n; k++) {
    st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    for (const e of (st && st.events) || []) if (e.type === "permission" && e.pid && !answered.has(e.pid)) { answered.add(e.pid); await r.call("POST", "/answer", { project, pid: e.pid, choice: "yes" }); }
    if (until(st)) break;
    await sleep(25);
  }
  return st;
}
const turnBody = (project, more = {}) => ({ project, text: "go", messages: [], mode: "default", rules: { allow: [] }, ...more });

test("LLF1 cause: the turn's start wrote the page's copy (none, for a new chat) over the folder's MEMORY.md; now a local chat's disk copy is kept", async () => {
  // (The cause, in the code that ran: an unconditional writeMemory(memFile, body.memory ?? "") at the job's start.)
  assert.match(SERVER, /if \(memOn && !LOCAL\) await writeMemory\(memFile, typeof body\.memory/);
  assert.match(SERVER, /if \(memOn && !gloopy && !LOCAL && body\.memoryFiles/, "nor are its topic files replaced (or removed) from the page's set");
  const c = computer();
  try {
    const memFile = join(c.roots.memRoot, "memory", "MEMORY.md");
    // CHAT A saves a memory (Coder's write to the folder's index).
    const sendA = (() => { let i = 0; const steps = [callTool("write", { path: memFile, content: "- The build uses pnpm, FACT-7731.\n" }), say("Saved.")]; return async () => steps[Math.min(i++, steps.length - 1)]; })();
    const a = await runner(c, sendA);
    try {
      assert.equal((await a.call("POST", "/turn", turnBody("local-mema", { memory: "" }))).status, 200);
      await follow(a, "local-mema", (st) => st && st.result);
    } finally { a.close(); }
    assert.match(readFileSync(memFile, "utf8"), /FACT-7731/, "chat A's memory is on the disk");
    // CHAT B, new, in the same folder: the page sends no memory (nor an old copy).
    const sentB = [];
    const b = await runner(c, async (req) => { sentB.push(JSON.stringify(req)); return say("Hi."); });
    try {
      assert.equal((await b.call("POST", "/turn", turnBody("local-memb", { memory: "stale copy from the page" }))).status, 200);
      const st = await follow(b, "local-memb", (x) => x && x.result);
      assert.match(readFileSync(memFile, "utf8"), /FACT-7731/, "the index was not overwritten");
      assert.ok(sentB.some((x) => x.includes("FACT-7731")), "chat B sees chat A's memory");
      assert.equal(sentB.some((x) => x.includes("stale copy from the page")), false, "never the page's copy");
      assert.match(String(st.result.memory || ""), /FACT-7731/);
    } finally { b.close(); }
    // A folder with no MEMORY.md yet gets an empty one, as before.
    rmSync(join(c.roots.memRoot, "memory"), { recursive: true, force: true });
    const d = await runner(c, async () => say("Hi."));
    try { await d.call("POST", "/turn", turnBody("local-memc")); await follow(d, "local-memc", (x) => x && x.result); } finally { d.close(); }
    assert.equal(readFileSync(memFile, "utf8"), "");
  } finally { c.done(); }
});

test("LLF2 a background workflow whose step 2 asks after the turn ended: the card is on the runner's list, its answer lets it finish, the chat is woken; its run files in the chat's lasting folder", async () => {
  const c = computer();
  const wakes = [];
  try {
    const script = "export const meta = { name: 'math-checks', description: 'two steps' }\nconst a = await agent('STEP-ONE add 1 and 1', { label: 'one' })\nconst b = await agent('STEP-TWO run the check', { label: 'two' })\nreturn [a, b]";
    let stepTwo = 0;
    const send = async (req) => {
      const t = JSON.stringify(req);
      if (t.includes("STEP-TWO") && !t.includes("math-checks")) { stepTwo++; return stepTwo === 1 ? callTool("bash", { command: "echo checked > checked.txt" }, "s2") : say("two done"); }
      if (t.includes("STEP-ONE") && !t.includes("math-checks")) { await sleep(800); return say("one done"); }
      if (t.includes("\"w1\"")) return say("Launched the workflow.");
      if (t.includes("task-notification")) return say("The workflow finished.");
      return callTool("workflow", { script }, "w1");
    };
    const r = await runner(c, send, { wake: (chat) => { wakes.push(chat); return true; }, wakeMs: 100 });
    try {
      // (Before the fix the runner refused the list: the page had no way to see the card.)
      assert.ok(RUN.LOCAL_PATHS.has("/bgstate") && RUN.LOCAL_PATHS.has("/bgout") && RUN.LOCAL_PATHS.has("/bgstop") && RUN.LOCAL_PATHS.has("/wfctl"));
      assert.equal((await r.call("POST", "/turn", turnBody("local-wf1"))).status, 200);
      // The turn: its own cards (the workflow's) answered, then it ends while the workflow runs.
      let st = null;
      for (let k = 0; k < 600 && !(st && st.result); k++) {
        st = (await r.call("GET", "/state?project=local-wf1&since=0")).body;
        for (const e of st.events) if (e.type === "permission" && !e.late && e.pid && !e._seen && !String(e.what || e.command || "").includes("checked.txt")) { e._seen = 1; await r.call("POST", "/answer", { project: "local-wf1", pid: e.pid, choice: "yes" }); }
        await sleep(25);
      }
      assert.ok(st.result, "the turn ended");
      // Step 2's Bash card comes after the turn's end: on the runner's background list (late), as the page now reads it.
      let bg = null;
      for (let k = 0; k < 400; k++) { bg = (await r.call("GET", "/bgstate?project=local-wf1")).body; if (bg && Array.isArray(bg.late) && bg.late.length) break; await sleep(25); }
      assert.equal(bg.ok, true);
      assert.ok(bg.background.some((x) => x.helper === "workflow"), "the workflow is listed");
      assert.equal(bg.late.length, 1, "step 2's card waits there");
      assert.deepEqual((await r.call("POST", "/answer", { project: "local-wf1", pid: bg.late[0].pid, choice: "yes" })).body.ok, true);
      for (let k = 0; k < 400 && !wakes.length; k++) await sleep(25);
      assert.deepEqual(wakes, ["local-wf1"], "the chat is woken, once");
      bg = (await r.call("GET", "/bgstate?project=local-wf1")).body;
      assert.ok(bg.untold >= 1, "its news waits for the turn that tells Coder");
      assert.equal(stepTwo, 2, "step 2 ran to its end");
      // Its run files: the chat's lasting folder, not /tmp/coder-agents.
      const agents = join(c.roots.memRoot, "local-wf1.agents");
      assert.equal(AG.OUTPUT_DIR, agents);
      assert.equal(AG.RUNS_DIR, join(agents, "workflow-runs"));
      const launched = st.events.find((e) => e.type === "result" && /Workflow launched/.test(e.output || ""));
      assert.match(launched.output, new RegExp("scriptPath: " + join(agents, "workflow-runs").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/wf-\\d+\\.js"));
      assert.ok(existsSync(join(agents, "workflow-runs")));
      // The wake's turn tells Coder: the runner starts it (the page sends it with wake), and refuses one with nothing to tell.
      assert.equal((await r.call("POST", "/turn", turnBody("local-wf1", { wake: true, text: "" }))).status, 200);
      const told = await follow(r, "local-wf1", (x) => x && x.result && x.running === false);
      assert.ok(told.result);
      assert.equal((await r.call("POST", "/turn", turnBody("local-wf1", { wake: true, text: "" }))).status, 409);
    } finally { r.close(); }
  } finally { AG.setAgentDirs("/tmp/coder-agents"); c.done(); }
});

test("LLF3 a background command that ends brings Coder back: the runner wakes the idle chat (once), and the wake turn tells Coder", async () => {
  const c = computer();
  const wakes = [];
  try {
    const sent = [];
    let n = 0;
    // (The command ends when the test says so, after the turn: it used to be "sleep 1", and on a slow machine the turn was
    // still going when it ended, so Coder was told inside the turn and, rightly, no wake followed.)
    const go = join(c.top, "go-8812");
    const send = async (req) => { const t = JSON.stringify(req); sent.push(t); n++; if (n === 1) return callTool("bash", { command: "until [ -f " + go + " ]; do sleep 0.05; done; echo done-8812", run_in_background: true }, "b1"); return say(t.includes("done-8812") ? "It finished: done-8812." : "Started."); };
    const r = await runner(c, send, { wake: (chat) => { wakes.push(chat); return true; }, wakeMs: 100 });
    try {
      assert.equal((await r.call("POST", "/turn", turnBody("local-bg1"))).status, 200);
      await follow(r, "local-bg1", (x) => x && x.result);
      assert.deepEqual(wakes, [], "nothing to wake for while the command runs");
      writeFileSync(go, "");
      for (let k = 0; k < 1200 && !wakes.includes("local-bg1"); k++) await sleep(25);
      assert.deepEqual(wakes.filter((x) => x === "local-bg1"), ["local-bg1"], "woken without a new message");
      await sleep(400);
      assert.equal(wakes.filter((x) => x === "local-bg1").length, 1, "once for that news");
      assert.equal((await r.call("POST", "/turn", turnBody("local-bg1", { wake: true, text: "" }))).status, 200);
      const st = await follow(r, "local-bg1", (x) => x && x.result && x.running === false);
      assert.ok(st.events.some((e) => e.type === "done" && /done-8812/.test(e.text || "")), "Coder was told the command's output");
    } finally { r.close(); }
  } finally { c.done(); }
  // (The wake's fetch: woken 1 when handed on, 0 when not, and only a chat id.)
  const f = RUN.localWakeFetch((chat) => chat === "local-ok1");
  assert.equal((await (await f(RUN.LOCAL_WAKE_URL, { headers: { "x-coder-chat": "local-ok1" } })).json()).woken, 1);
  assert.equal((await (await f(RUN.LOCAL_WAKE_URL, { headers: { "x-coder-chat": "local-no1" } })).json()).woken, 0);
  assert.equal((await (await f(RUN.LOCAL_WAKE_URL, { headers: { "x-coder-chat": "../x" } })).json()).woken, 0);
});

test("LLF3b the desktop app hands a runner's wake to the page, which starts the wake turn; the page reads a local chat's background list from its runner", async () => {
  const { makeLocal, PATHS } = require("../desktop/local.js");
  for (const p of ["/bgstate", "/bgout", "/bgstop", "/wfctl"]) assert.ok(PATHS.has(p), p);
  // A runner's "wake" message reaches onWake, only for its own chat.
  const { EventEmitter } = require("node:events");
  const child = new EventEmitter(); child.pid = 1; child.send = () => {}; child.stdout = null; child.stderr = null;
  const got = [];
  const L = makeLocal({ server: "https://x", script: "s", folders: { isTrusted: () => true }, installFile: join(mkdtempSync(join(tmpdir(), "llf-i-")), "i.json"), fetchFn: async () => ({ ok: true, json: async () => ({ credential: "c" }) }), spawn: () => child, onWake: (m) => got.push(m.chat) });
  await L.signin({ token: "t" });
  L.start({ chat: "local-w1", folder: "/x", token: "t" });
  child.emit("message", { type: "wake", chat: "local-w1" });
  child.emit("message", { type: "wake", chat: "local-other" });
  assert.deepEqual(got, ["local-w1"]);
  assert.match(MAIN, /onWake: \(\{ chat \}\) => \{ if \(win && !win\.isDestroyed\(\)\) win\.webContents\.send\("local:wake"/);
  assert.match(PRELOAD, /onWake: \(fn\) =>[^\n]*ipcRenderer\.on\("local:wake"/);
  assert.match(PAGE, /DESKTOP_LOCAL\.onWake\(\(m\) => \{ localWake\(m && m\.chat\)/);
  assert.match(PAGE, /localCall\('POST', '\/turn', ltBody\(p, st, \{ wake: true, text: ''/);
  assert.match(PAGE, /if \(S\.bgUntold > 0 && !r\.data\.running\) return localWake\(id\)/, "the page's own look wakes it too");
  assert.match(PAGE, /return localBackground\(init, new URLSearchParams/);
  assert.match(PAGE, /localCall\('GET', '\/bgstate\?project='/);
  assert.match(PAGE, /lateCards: Array\.isArray\(st\.late\) \? st\.late : \[\]/, "a helper's card after the turn shows");
});

test("LLF4 only the project folder's and its working folders' files count as its changes: the plan file under ~/.coder does not", () => {
  const deps = { root: "/Users/ana/proj", otherRoots: ["/Users/ana/shared"] };
  assert.equal(outsideWork(deps, "/Users/ana/proj/src/a.js"), false);
  assert.equal(outsideWork(deps, "/Users/ana/shared/b.js"), false);
  assert.equal(outsideWork(deps, "/Users/ana/.coder/projects/-Users-ana-proj/local-x.plans/plan.md"), true);
  assert.equal(outsideWork(deps, "/Users/ana/proj2/a.js"), true, "not a folder whose name only starts the same");
  assert.equal(outsideWork({}, "/anything"), false, "unknown roots: as before");
  const shown = changedShown({ changedFiles: ["/Users/ana/proj/a.js", "/Users/ana/.coder/p/plan.md"], files: [{ path: "/Users/ana/proj/a.js", kind: "update", add: 1, del: 0 }, { path: "/Users/ana/.coder/p/plan.md", kind: "create", add: 3, del: 0 }] }, deps);
  assert.equal(shown.files[0].outside, undefined);
  assert.equal(shown.files[1].outside, true);
  // The page's box skips them, a write's or a command's.
  assert.match(PAGE, /&& c && !r\.outside && \(c\.kind === 'create'/);
  assert.match(PAGE, /typeof f\.path === 'string' && !f\.outside\) add\(/);
  const AGENT = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(AGENT, /\.\.\.\(change && outsideWork\(deps, toolFullPath\(deps, args\.path\)\) \? \{ outside: true \} : \{\}\)/);
});

test("LLF4b a write to the plan's folder outside the project is marked outside in a real local turn; one in the project is not", async () => {
  const c = computer();
  try {
    const out = join(c.roots.memRoot, "local-pl1.plans", "plan.md");
    mkdirSync(join(c.roots.memRoot, "local-pl1.plans"), { recursive: true });
    let i = 0;
    const steps = [callTool("write", { path: out, content: "# Plan\n" }, "p1"), callTool("write", { path: join(c.proj, "a.txt"), content: "hi\n" }, "p2"), say("Done.")];
    const r = await runner(c, async () => steps[Math.min(i++, steps.length - 1)]);
    try {
      assert.equal((await r.call("POST", "/turn", turnBody("local-pl1", { rules: { allow: ["Write"] } }))).status, 200);
      const st = await follow(r, "local-pl1", (x) => x && x.result);
      const res = (id) => st.events.find((e) => e.type === "result" && e.id === id);
      assert.ok(res("p1") && res("p1").change, JSON.stringify(st.events.filter((e) => e.type === "result")).slice(0, 600));
      assert.equal(res("p1").outside, true);
      assert.ok(res("p2").change);
      assert.equal(res("p2").outside, undefined);
    } finally { r.close(); }
  } finally { c.done(); }
});
