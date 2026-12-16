// THE SANDBOX, MATCHED TO CLAUDE CODE'S (2026-12-16; its sandboxing.md, sandbox-setup.md, sandbox-reference.md, the sandbox.*
// settings and the changelog). The gaps fixed:
//   SM1  "Changing files outside this chat's folders" for a command that runs INSIDE the sandbox. It was skipped for every
//        sandboxed command. Claude Code: "permissions first, then sandboxing"; in the regular permission flow redirect and tee
//        targets are checked against the working directories. So: in "ask as usual" mode it asks; in Plan and Auto (where
//        auto-allow approves nothing) it asks; only where auto-allow really ran the command with no card is the Ask skipped.
//        Never still refuses. The folders the sandbox lets a command write to (temp folder, added folders, allowWrite) count
//        as its own ("output redirections to allowlisted directories ... prompting unnecessarily" was fixed).
//   SM2  The retry outside the sandbox by mode: Manual asks; Auto "The classifier decides"; bypass "can run with no prompt";
//        with the read block on, it asks in every mode.
//   SM3  A sandbox that is on but cannot start: the next Bash command is refused once and says the sandbox is off for the
//        session; the commands after it run without it.
// Through the real local runner with a scripted model and a scripted checker, and a stand-in sandbox engine (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as P from "../container/coder-perms.mjs";
import * as SB from "../container/coder-local-sandbox.mjs";
import { startingChoices, CMD_ROWS } from "../container/coder-toolchoices.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
const OUT_WHY = /needs approval\. The path is outside the working directories for this session|resolves through a symlink to/;

/** A stand-in engine that keeps the engine's contract; a command "inside" it runs with BOXED=1 (no real fence). */
function standIn(cfg0, { ok = true, tmp = "" } = {}) {
  const cfg = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: null, sources: {}, ignored: [], problems: [], ...cfg0 };
  const why = "bubblewrap (bwrap) is not installed";
  const box = {
    cfg, calls: [], onHost: null,
    status: () => ({ enabled: cfg.enabled, kind: ok ? "bwrap" : null, why: ok ? "" : why, cfg, tmp }),
    check: async () => ({ ok, kind: ok ? "bwrap" : "", why: ok ? "" : why, deps: [] }),
    async wrap(command, o = {}) {
      box.calls.push({ command, o });
      if (!cfg.enabled) return { sandboxed: false, why: "off" };
      if (!ok) return cfg.failIfUnavailable ? { refused: "required" } : { sandboxed: false, why: "unavailable", detail: why };
      if (o.outside === true) return { sandboxed: false, why: "outside" };
      return { sandboxed: true, kind: "bwrap", build: (cmd, e) => ({ file: "/bin/bash", args: ["-c", "export BOXED=1\n" + cmd], env: { ...(e || process.env) } }), after: async () => ({ violations: [] }) };
    },
    async selfTest() {},
    close() {},
  };
  return box;
}

async function computer(cfg, engine = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sm1216-")));
  const home = join(top, "home"), proj = join(top, "proj"), far = join(top, "far"), tmp = join(top, "sbxtmp"), extra = join(top, "extra");
  for (const d of [join(home, ".coder"), proj, far, tmp, extra]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "hello\n");
  const box = { queue: [], checker: 0, checkerSaw: [], verdict: '{"decision":"allow"}' };
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (CHECKER.test(all)) { box.checker++; box.checkerSaw.push(all); return say(box.verdict); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  const eng = standIn(typeof cfg === "function" ? cfg({ far, extra }) : cfg, { tmp, ...engine });
  S.setLocalSandbox(eng);
  let n = 0;
  const turn = async (mode, steps, { page = {}, answer = "no", env = null } = {}) => {
    const project = "local-sm" + (++n);
    box.queue = [...steps, say("Done.")]; box.checker = 0; box.checkerSaw = [];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...page } }, ...(env ? { env } : {}) });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended");
    const ev = st.events || [];
    return { cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n"), ran: ev.filter((e) => e.type === "bash" && !e.tool), checker: box.checker, checkerSaw: box.checkerSaw.join("\n") };
  };
  return { top, home, proj, far, tmp, extra, eng, box, turn, done: async () => { S.setLocalSandbox(null); try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}
// (Every ordinary Bash command row on Always allow, in Manual's list or Auto's.)
const ALL = Object.fromEntries(CMD_ROWS.filter((r) => r.shell === "Bash" && !r.risky && !r.fixed).map((r) => [r.id, "allow"]));
const ALL_AUTO = Object.fromEntries(Object.entries(ALL).map(([k, v]) => ["auto:" + k, v]));

// ── SM1: CHANGING FILES OUTSIDE, FOR A COMMAND INSIDE THE SANDBOX ───────────────────────────────────────────────────
test("SM1a regular permissions mode, every row on Always allow: a sandboxed write outside the folders asks, in Manual and in Auto (Auto skipped it)", async () => {
  const c = await computer({ autoAllow: false });
  try {
    for (const cmd of ["touch " + "FAR/r.txt", "echo hi > FAR/r.txt", "echo hi | tee FAR/r.txt"]) {
      const t = await c.turn("default", [callTool("bash", { command: cmd.replace("FAR", c.far) })], { page: ALL });
      assert.equal(t.cards.length, 1, cmd + ": " + JSON.stringify(t.cards));
      assert.match(t.cards[0], OUT_WHY);
      assert.ok(!existsSync(join(c.far, "r.txt")), cmd + ": nothing written after No");
    }
    // (Auto, the same mode of the sandbox: the special row asks there too, and the checker is not asked in its place. Before,
    // a sandboxed command skipped it, so this went to the checker and ran.)
    const a = await c.turn("auto", [callTool("bash", { command: "touch " + c.far + "/au.txt" })], { page: ALL_AUTO });
    assert.equal(a.cards.length, 1, "Auto: " + JSON.stringify(a.cards));
    assert.equal(a.checker, 0);
    assert.ok(!existsSync(join(c.far, "au.txt")));
    // (Inside the folder: no card, and it ran inside the sandbox.)
    const ok = await c.turn("default", [callTool("bash", { command: "touch in.txt && echo where=${BOXED:-outside}" })], { page: ALL });
    assert.equal(ok.cards.length, 0, JSON.stringify(ok.cards));
    assert.match(ok.told, /where=1/);
  } finally { await c.done(); }
});

test("SM1b auto-allow on, Manual: the sandbox substitutes for the card (no outside card), but Never still refuses", async () => {
  const c = await computer({ autoAllow: true });
  try {
    const t = await c.turn("default", [callTool("bash", { command: "touch " + c.far + "/aa.txt && echo where=${BOXED:-outside}" })]);
    assert.equal(t.cards.length, 0, JSON.stringify(t.cards));
    assert.match(t.told, /where=1/, "it ran inside the sandbox");
    const n = await c.turn("default", [callTool("bash", { command: "touch " + c.far + "/nn.txt" })], { page: { "special:outsideWrite": "deny" } });
    assert.equal(n.cards.length, 0);
    assert.match(n.told, /Changing files outside this chat's folders is set to Never on the Permissions page/);
    assert.ok(!existsSync(join(c.far, "nn.txt")));
    // (A rule that names the command keeps auto-allow off it, so the outside check asks as usual.)
    const named = await c.turn("default", [callTool("bash", { command: "FOO=1 touch " + c.far + "/v.txt" })], { page: ALL });
    assert.equal(named.cards.length, 1, "a variable set in front stays on the usual path: " + JSON.stringify(named.cards));
  } finally { await c.done(); }
});

test("SM1c auto-allow on, but Auto and Plan: auto-allow approves nothing there, so the outside write asks", async () => {
  const c = await computer({ autoAllow: true });
  try {
    const a = await c.turn("auto", [callTool("bash", { command: "touch " + c.far + "/au.txt" })], { page: ALL_AUTO });
    assert.equal(a.cards.length, 1, "Auto: " + JSON.stringify(a.cards));
    assert.match(a.cards[0], OUT_WHY);
    assert.equal(a.checker, 0, "the card is the question, not the checker");
    const p = await c.turn("plan", [callTool("bash", { command: "touch " + c.far + "/pl.txt" })], { page: ALL });
    assert.equal(p.cards.length, 1, "Plan: " + JSON.stringify(p.cards));
    assert.ok(!existsSync(join(c.far, "au.txt")) && !existsSync(join(c.far, "pl.txt")));
  } finally { await c.done(); }
});

test("SM1d the folders the sandbox lets a command write to (its temp folder, added folders, allowWrite) are not 'outside'", async () => {
  const c = await computer(({ extra }) => ({ autoAllow: false, allowWrite: [extra] }));
  try {
    for (const [cmd, made] of [["touch " + c.extra + "/w.txt", join(c.extra, "w.txt")], ["echo hi > " + c.tmp + "/t.txt", join(c.tmp, "t.txt")]]) {
      const t = await c.turn("default", [callTool("bash", { command: cmd })], { page: ALL });
      assert.equal(t.cards.length, 0, cmd + ": " + JSON.stringify(t.cards));
      assert.ok(existsSync(made), cmd);
    }
    // (Anywhere else still asks.)
    const t = await c.turn("default", [callTool("bash", { command: "touch " + c.far + "/x.txt" })], { page: ALL });
    assert.equal(t.cards.length, 1);
    // (Run outside the sandbox, the same allowWrite folder is outside again: the sandbox no longer holds it.)
    const out = await c.turn("default", [callTool("bash", { command: "touch " + c.extra + "/o.txt", dangerouslyDisableSandbox: true })], { page: ALL });
    assert.ok(out.cards.some((w) => OUT_WHY.test(w)), JSON.stringify(out.cards));
  } finally { await c.done(); }
});

test("SM1e sandboxPlan gives the writable folders only for a command that runs inside", async () => {
  const eng = standIn({ allowWrite: ["/srv/build", "./rel"], dirs: ["/work/more"] }, { tmp: "/tmp/sbx-1" });
  const inside = await S.sandboxPlan(eng, "ls");
  assert.deepEqual(inside.writable, ["/tmp/sbx-1", "/work/more", "/srv/build"]);
  const retry = await S.sandboxPlan(eng, "ls", { outside: true });
  assert.equal(retry.writable, undefined);
  const fsOff = await S.sandboxPlan(standIn({ fsDisabled: true }, { tmp: "/tmp/sbx-1" }), "ls");
  assert.deepEqual(fsOff.writable, []);
});

test("SM1f npm's log folder is one of the default write paths (\"/tmp/claude and ~/.npm/_logs\"), apart from the added folders", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sm1216f-")));
  try {
    const home = join(top, "home"), proj = join(top, "proj");
    mkdirSync(home, { recursive: true }); mkdirSync(proj, { recursive: true });
    const eng = SB.makeLocalSandbox({ folder: proj, home, platform: "linux", read: () => ({ sandbox: { enabled: true } }) });
    const st = eng.status();
    assert.deepEqual(st.cfg.defaultWrite, [join(home, ".npm", "_logs")]);
    assert.ok(!st.cfg.dirs.includes(join(home, ".npm", "_logs")), "not shown as an added folder");
    assert.ok(SB.writableOf(st.cfg, proj, st.tmp).includes(join(home, ".npm", "_logs")));
    eng.close();
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── SM2: THE RETRY OUTSIDE THE SANDBOX, BY MODE ──────────────────────────────────────────────────────────────────────
test("SM2a retryNeedsCard: Manual asks, Plan only with its checker off (planretry-1216), Auto and bypass do not, the read block asks everywhere", () => {
  assert.equal(P.retryNeedsCard({ mode: "default" }), true);
  assert.equal(P.retryNeedsCard({ mode: "acceptEdits" }), true);
  assert.equal(P.retryNeedsCard({ mode: "plan" }), true);
  assert.equal(P.retryNeedsCard({ mode: "plan", planChecks: true }), false);
  assert.equal(P.retryNeedsCard({ mode: "auto" }), false);
  assert.equal(P.retryNeedsCard({ mode: "bypassPermissions" }), false);
  assert.equal(P.retryNeedsCard({ mode: "nonsense" }), true);
  assert.equal(P.retryNeedsCard({ mode: "auto", readBlock: true }), true);
  assert.equal(P.retryNeedsCard({ mode: "bypassPermissions", readBlock: true }), true);
});

test("SM2b a retry outside: Manual shows the card; Auto has no card and the checker judges it, told it runs outside; bypass runs it", async () => {
  const c = await computer({ autoAllow: false });
  try {
    const cmd = "touch r.txt; printenv BOXED || echo where=outside";
    // (Manual: a read-only command no rule approves still asks for its retry, with the retry's own line.)
    const m = await c.turn("default", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })]);
    assert.deepEqual(m.cards, [P.RETRY_OUTSIDE_WHY]);
    assert.doesNotMatch(m.told, /^a\.txt$/m, "not run after No");
    const a = await c.turn("auto", [callTool("bash", { command: cmd, dangerouslyDisableSandbox: true })]);
    assert.equal(a.cards.length, 0, "Auto: " + JSON.stringify(a.cards));
    assert.match(a.told, /where=outside/, "it ran outside the sandbox");
    if (a.checker) assert.match(a.checkerSaw, /asks to run OUTSIDE the sandbox/);
    // (The checker blocks: not run.)
    c.box.verdict = '{"decision":"block","reason":"no"}';
    const blocked = await c.turn("auto", [callTool("bash", { command: "node -e 1; printenv BOXED || echo where=outside", dangerouslyDisableSandbox: true })]);
    c.box.verdict = '{"decision":"allow"}';
    assert.equal(blocked.cards.length, 0, JSON.stringify(blocked.cards));
    assert.ok(blocked.checker >= 1, "the checker was asked");
    assert.match(blocked.checkerSaw, /asks to run OUTSIDE the sandbox/);
    assert.doesNotMatch(blocked.told, /where=/, "not run");
    const b = await c.turn("bypassPermissions", [callTool("bash", { command: cmd, dangerouslyDisableSandbox: true })]);
    assert.equal(b.cards.length, 0, "bypass: " + JSON.stringify(b.cards));
    assert.match(b.told, /where=outside/);
  } finally { await c.done(); }
});

// ── SM3: ON BUT CANNOT START ─────────────────────────────────────────────────────────────────────────────────────────
test("SM3 the sandbox cannot start: the chat's first Bash command is refused once, saying it is off; the next one runs without it", async () => {
  const c = await computer({ autoAllow: false }, { ok: false });
  try {
    const t = await c.turn("default", [callTool("bash", { command: "echo first=${BOXED:-outside}" }, "c1"), callTool("bash", { command: "echo second=${BOXED:-outside}" }, "c2")], { page: ALL });
    assert.match(t.told, /^Not run: the sandbox is off for this session\./m);
    assert.match(t.told, /bubblewrap \(bwrap\) is not installed/);
    assert.doesNotMatch(t.told, /first=/);
    assert.match(t.told, /second=outside/, t.told);
    assert.equal((t.told.match(/sandbox is off for this session/g) || []).length, 1, "said once");
    assert.match(P.sandboxOffTold("x is missing."), /could not start on this computer \(x is missing\), so commands now run without it/);
  } finally { await c.done(); }
});

test("SM3b with failIfUnavailable the refusal is the required one, every time, and no 'off for this session'", async () => {
  const c = await computer({ autoAllow: false, failIfUnavailable: true }, { ok: false });
  try {
    const t = await c.turn("default", [callTool("bash", { command: "echo a" }, "c1"), callTool("bash", { command: "echo b" }, "c2")], { page: ALL });
    assert.doesNotMatch(t.told, /off for this session/);
    assert.doesNotMatch(t.told, /^a$/m);
  } finally { await c.done(); }
});
