// EVERY ROW OF THE PERMISSIONS PAGE ON THE PERSON'S OWN COMPUTER (2026-12-26): the real local runner with a scripted model, real files and
// commands in a made-up home folder. Each row on Always allow, Ask (Yes, No) and Never, and the ways round it. The cloud: mate-tools-E-1226.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } }), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), J = JSON.stringify;
let n = 0; const call = (name, args) => ({ message: { role: "assistant", content: "", tool_calls: [{ id: "k" + ++n, type: "function", function: { name, arguments: J(args) } }] }, usage: { in: 1, out: 1 } });
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "e4-1226-"))), home = join(top, "home"), dir = join(home, "Documents", "Mate"); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "a.txt"), "hello\n"); writeFileSync(join(dir, "e.txt"), "x");
  return { home, dir, done: () => rmSync(top, { recursive: true, force: true }) };
}
/** One turn: what each call got back, the cards shown, and what a helper's calls got back. */
async function run(c, steps, permissions, choice = "yes", helper = []) {
  const cards = [], own = [], helped = [], seen = new Set(); let i = 0;
  const send = async (q) => {
    if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}');
    if (/You are one of Mate's helpers/.test(J(q.messages))) { helped.splice(0, helped.length, ...q.messages.filter((m) => m.role === "tool").map((m) => String(m.content))); return helper.shift() || say("looked"); }
    own.push(q); return steps[i++] || say("ok");
  };
  const r = await RUN.makeLocalRunner({ folder: c.dir, home: c.home, send, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong", SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", gloopy: { dirs: [], guard: [] } });
  try {
    const t = await r.call("POST", "/turn", { project: "gloopy-e4", text: "do it", messages: [], mode: "auto", gloopy: { permissions }, rules: { allow: [], trust: true } }); assert.equal(t.status, 200, J(t.body));
    let st; for (let k = 0; k < 800; k++) {
      st = (await r.call("GET", "/state?project=gloopy-e4&since=0")).body;
      for (const e of st.events || []) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); cards.push(e); await r.call("POST", "/answer", { project: "gloopy-e4", pid: e.pid, choice }); }
      if (st.result) break; await sleep(15);
    }
    assert.equal(st.result && st.result.status, "done", J(st).slice(0, 800));
    return { told: own.at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content)), cards, helped };
  } finally { await r.close(); }
}
const ONE = { t_read: ["read", { path: "a.txt" }], t_find: ["glob", { pattern: "*.txt" }], t_write: ["write", { path: "w.txt", content: "x" }], t_edit: ["edit", { path: "e.txt", old_string: "x", new_string: "xy" }], t_bash: ["bash", { command: "echo hi" }], t_bg: ["bash", { command: "echo hi", run_in_background: true }], t_notify: ["notify", { message: "Done it" }], t_todo: ["todo", { items: [{ text: "x", status: "pending" }] }], t_helpers: ["helpers", { tasks: [{ name: "Ana", task: "look" }] }] };
const NEVER = /never allows|no such tool/, JOB = ["t_read", "t_find", "t_todo"];

test("ML1 here, every row: Always allow does it with no card; Ask is one card, Yes does it, and the next asks again but for a job's own rows; No and Never do nothing, in words", async () => {
  const c = computer(), bad = [];
  try {
    for (const [key, [name, args]] of Object.entries(ONE)) {
      const s = () => (rmSync(join(c.dir, "w.txt"), { force: true }), [...(key === "t_edit" ? [call("read", { path: "e.txt" })] : []), call(name, args), call(name, args)]), at = key === "t_edit" ? 1 : 0, no = (m, x) => bad.push(key + " " + m + J(x).slice(0, 400));
      let x = await run(c, s(), { [key]: "allow" }); if (x.cards.length || x.told.slice(at).some((t) => NEVER.test(t))) no("allow", x);
      x = await run(c, s(), { [key]: "deny" }); if (x.cards.length || x.told.slice(at).some((t) => !NEVER.test(t))) no("never", x);
      x = await run(c, s(), { [key]: "ask" }); if (x.cards.length !== (JOB.includes(key) ? 1 : 2) || x.cards.some((k) => k.perm !== key || /\[object|undefined/.test(J(k))) || x.told.slice(at).some((t) => NEVER.test(t) || /said no/.test(t))) no("ask, yes", x);
      x = await run(c, s().slice(0, at + 1), { [key]: "ask" }, "no"); if (x.cards.length !== 1 || !/said no/.test(x.told[at])) no("ask, no", x);
    }
    assert.deepEqual(bad, []);
  } finally { c.done(); }
});

test("ML2 here, the ways round a row: a command that reads, makes, changes, fetches or stays running, a change that makes a file, a helper", async () => {
  const c = computer(), sh = (command) => call("bash", { command });
  try {
    let x = await run(c, [sh("cat a.txt"), sh("echo x > made.txt"), sh("sed -i s/x/z/ e.txt"), sh("curl -s https://a.example"), sh("sleep 30 & echo on"), call("edit", { path: "new.txt", old_string: "", new_string: "made" }), sh("echo fine")], { t_read: "deny", t_write: "deny", t_edit: "deny", t_fetch: "deny", t_bg: "deny" });
    assert.equal(x.cards.length, 0); for (const t of x.told.slice(0, 6)) assert.match(t, NEVER); assert.match(x.told[6], /fine/); assert.ok(!existsSync(join(c.dir, "made.txt")) && !existsSync(join(c.dir, "new.txt"))); assert.equal(readFileSync(join(c.dir, "e.txt"), "utf8"), "x");
    x = await run(c, [sh("echo x > made.txt")], { t_write: "ask" }, "no"); assert.deepEqual(x.cards.map((k) => k.perm), ["t_write"]); assert.ok(!existsSync(join(c.dir, "made.txt")));
    x = await run(c, [sh("echo x > made.txt")], { t_write: "ask" }); assert.deepEqual(x.cards.map((k) => k.perm), ["t_write"], "one card"); assert.ok(existsSync(join(c.dir, "made.txt")));
    for (const mode of ["ask", "deny"]) { x = await run(c, [call("helpers", { tasks: [{ name: "Ana", task: "look" }] })], { t_read: mode }, "yes", [call("read", { path: "a.txt" }), say("looked")]); assert.equal(x.cards.length, 0); assert.match(x.helped[0], mode === "ask" ? /a helper can't ask/ : NEVER); }
  } finally { c.done(); }
});
