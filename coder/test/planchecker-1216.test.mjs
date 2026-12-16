// AUTO'S CHECKER IN PLAN, ON BY DEFAULT (2026-12-16).
//   The owner: "OK PUT A SWITCH ON THE SETTINGS, BUT AS DEFAULT THE SAFETY CHECK THO". Claude Code's useAutoModeDuringPlan
//   ("Auto mode available and the useAutoModeDuringPlan setting on, which it is by default: the classifier reviews shell
//   commands other than some critical-path removals instead of prompting you"; off: "commands outside the built-in
//   read-only set prompt for approval"). Live, Plan with the switch on still showed a card for
//   `node -e "console.log(process.version)"`: in a chat the Permissions page drives, Plan's asks never reached the checker.
//   Now, with the switch on, a command Plan would ask about (the Manual list's Ask, or the mode's own ask) goes to the
//   checker: it runs on its approval and is refused on its block, with its reason, no card. Switch off: the card. Never
//   still refuses; Always allow still runs with no card (checked only by the every-mode safety checker the Permissions
//   page already had, guardEvery, and not at all with it off); the person's own ask rules and the risky rows still ask; Plan's file tools still don't
//   write; the built-in read-only list runs unchecked.
// Through the real local runner with a scripted model and a scripted checker (no AI call), the sandbox off.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
const NODE = 'node -e "console.log(\'ver-\' + process.version)"';
const RAN = /^ver-v\d+/m;

async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pck1216-")));
  const home = join(top, "home"), proj = join(top, "proj");
  for (const d of [join(home, ".coder"), proj]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "hello\n");
  const box = { queue: [], checker: 0, checkerSaw: [], verdict: '{"decision":"allow"}' };
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (CHECKER.test(all)) { box.checker++; box.checkerSaw.push(all); return say(box.verdict); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  S.setLocalSandbox(null);
  let n = 0;
  const turn = async (mode, steps, { page = {}, answer = "no", extra = {}, rules = {} } = {}) => {
    const project = "local-pck" + (++n);
    box.queue = [...steps, say("Done.")]; box.checker = 0; box.checkerSaw = [];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, rules: { allow: [], ...rules, toolsPage: { ...startingChoices(), ...page } }, ...extra });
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
    return { cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n"), checker: box.checker, checkerSaw: box.checkerSaw.join("\n") };
  };
  return { top, home, proj, box, turn, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

test("PCK1 switch on (the default): a command Plan would ask about goes to the checker; approved, it runs with no card", async () => {
  const c = await computer();
  try {
    const p = await c.turn("plan", [callTool("bash", { command: NODE })]);
    assert.deepEqual(p.cards, [], "no card");
    assert.equal(p.checker, 1, "the checker decided: " + JSON.stringify(p));
    assert.match(p.checkerSaw, /process\.version/);
    assert.match(p.told, RAN, "it ran: " + p.told);
    // (Any other command on Ask, the Manual list's starting value, too.)
    const o = await c.turn("plan", [callTool("bash", { command: "touch made.txt && echo other-ok" })]);
    assert.deepEqual(o.cards, []);
    assert.equal(o.checker, 1, "checker for the other command");
    assert.ok(existsSync(join(c.proj, "made.txt")), "a shell command the checker approved may change files in Plan, as Claude Code says");
    assert.match(o.told, /^other-ok$/m);
  } finally { await c.done(); }
});

test("PCK2 switch on: the checker's block refuses it, with its reason, and no card (as in Auto)", async () => {
  const c = await computer();
  try {
    c.box.verdict = '{"decision":"block","rule":"Test rule","reason":"not while planning"}';
    const p = await c.turn("plan", [callTool("bash", { command: NODE })]);
    assert.deepEqual(p.cards, [], "no card: " + JSON.stringify(p.cards));
    assert.equal(p.checker, 1);
    assert.doesNotMatch(p.told, RAN, "not run");
    assert.match(p.told, /not while planning/, "its reason: " + p.told);
  } finally { await c.done(); }
});

test("PCK3 switch off (Settings, a settings file): Plan asks as before, no checker", async () => {
  const c = await computer();
  try {
    const off = await c.turn("plan", [callTool("bash", { command: NODE })], { extra: { account: { prefs: { planChecksOff: true } } } });
    assert.equal(off.cards.length, 1, "the card");
    assert.equal(off.checker, 0);
    assert.doesNotMatch(off.told, RAN, "not run after No");
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: false }));
    const file = await c.turn("plan", [callTool("bash", { command: NODE })]);
    assert.equal(file.cards.length, 1);
    assert.equal(file.checker, 0);
  } finally { await c.done(); }
});

test("PCK4 auto mode turned off (disableAutoMode): Plan asks as before", async () => {
  const c = await computer();
  try {
    mkdirSync(join(c.proj, ".coder"), { recursive: true });
    writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ permissions: { disableAutoMode: "disable" } }));
    const p = await c.turn("plan", [callTool("bash", { command: NODE })]);
    assert.equal(p.cards.length, 1);
    assert.equal(p.checker, 0);
  } finally { await c.done(); }
});

test("PCK5 Never still refuses, with no checker and no card", async () => {
  const c = await computer();
  try {
    const p = await c.turn("plan", [callTool("bash", { command: NODE })], { page: { "cmd:bash:run": "deny" } });
    assert.deepEqual(p.cards, []);
    assert.equal(p.checker, 0);
    assert.doesNotMatch(p.told, RAN);
    // (A rule of the person's own too.)
    const d = await c.turn("plan", [callTool("bash", { command: NODE })], { rules: { deny: ["Bash(node *)"] } });
    assert.deepEqual(d.cards, []);
    assert.equal(d.checker, 0);
    assert.doesNotMatch(d.told, RAN);
  } finally { await c.done(); }
});

test("PCK6 Always allow still runs with no card; with the page's every-mode safety check off, without any checker", async () => {
  const c = await computer();
  try {
    const p = await c.turn("plan", [callTool("bash", { command: NODE })], { page: { "cmd:bash:run": "allow" } });
    assert.deepEqual(p.cards, []);
    assert.match(p.told, RAN);
    // (The Permissions page's safety-checker switch off: Always allow is not checked at all.)
    // (A narrow row, mkdir: an interpreter's rule, node *, is one auto mode drops, so the checker still sees that one.)
    const g = await c.turn("plan", [callTool("bash", { command: "mkdir made-dir" })], { page: { "cmd:bash:files": "allow", guardAll: "off" } });
    assert.deepEqual(g.cards, []);
    assert.equal(g.checker, 0, "no checker");
    assert.ok(existsSync(join(c.proj, "made-dir")), "it ran");
  } finally { await c.done(); }
});

test("PCK7 what asks in Auto too still asks in Plan: the person's own ask rule and a risky row's Ask", async () => {
  const c = await computer();
  try {
    const own = await c.turn("plan", [callTool("bash", { command: NODE })], { rules: { ask: ["Bash(node *)"] } });
    assert.equal(own.cards.length, 1, "the person's ask rule");
    assert.equal(own.checker, 0);
    const risky = await c.turn("plan", [callTool("bash", { command: "sudo true" })]);
    assert.equal(risky.cards.length, 1, "sudo's row is Ask: " + JSON.stringify(risky.cards));
    assert.equal(risky.checker, 0);
  } finally { await c.done(); }
});

test("PCK8 the built-in read-only list runs with no checker and no card; Plan's file tools still don't write", async () => {
  const c = await computer();
  try {
    const ro = await c.turn("plan", [callTool("bash", { command: "cat a.txt" })]);
    assert.deepEqual(ro.cards, []);
    assert.equal(ro.checker, 0);
    assert.match(ro.told, /^hello$/m);
    const w = await c.turn("plan", [callTool("write", { file_path: "new.txt", content: "x\n" })]);
    assert.equal(existsSync(join(c.proj, "new.txt")), false, "not written: " + w.told + JSON.stringify(w.cards));
    assert.equal(w.checker, 0, "no checker for a file write in Plan");
  } finally { await c.done(); }
});

test("PCK9 the code: the stale note is gone, the Plan ask reaches the checker in a page-driven chat, and owner preferences say so", () => {
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /no longer used; Plan only looks and plans/);
  assert.doesNotMatch(src, /planChecks && dec\.verdict === "ask" && !ownRules\.toolChoices/);
  assert.match(src, /const planInstead = !github && modeB === "plan" && planChecks && dec\.verdict === "ask" && \(!dec\.byRule \|\| planSoft\);/);
  const prefs = readFileSync(new URL("../../docs/owner-preferences.md", import.meta.url), "utf8");
  assert.match(prefs, /Plan uses Auto's checker by default/);
});

test("PCK10 a row's Ask that the page writes as a rule (Any other command on Always allow): the checker in Plan, the card in Manual", async () => {
  const c = await computer();
  try {
    const page = { "cmd:bash:other": "allow", "cmd:bash:run": "ask" };
    const p = await c.turn("plan", [callTool("bash", { command: NODE })], { page });
    assert.deepEqual(p.cards, [], JSON.stringify(p.cards));
    assert.equal(p.checker, 1);
    assert.match(p.told, RAN);
    const m = await c.turn("default", [callTool("bash", { command: NODE })], { page });
    assert.equal(m.cards.length, 1, "Manual still asks");
    assert.equal(m.checker, 0);
  } finally { await c.done(); }
});

test("PCK11 a write outside the chat's folders still asks in Plan, before the checker, as in Auto", async () => {
  const c = await computer();
  try {
    const far = join(c.top, "far"); mkdirSync(far);
    const p = await c.turn("plan", [callTool("bash", { command: "touch " + far + "/pl.txt" })]);
    assert.equal(p.cards.length, 1, JSON.stringify(p.cards));
    assert.equal(p.checker, 0);
    assert.equal(existsSync(join(far, "pl.txt")), false);
  } finally { await c.done(); }
});
