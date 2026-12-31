// The Permissions page's row "Password and key folders": Ask asks each time and Never refuses, for the file tools as for
// commands, whichever way the path is written and whatever else the chat is allowed. 2026-12-31.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { makeLocalRunner } from "../container/coder-local.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
const ALL = ["Read", "Edit", "Write", "Bash"];
let n = 0;

async function withPlace(fn) {
  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), "keys-"))), home = path.join(base, "home"), dir = path.join(home, "repo");
  mkdirSync(home + "/.ssh", { recursive: true }); mkdirSync(dir);
  writeFileSync(home + "/.ssh/config", "INSIDE-77\n"); writeFileSync(home + "/notes.txt", "NOTES-55\n");
  symlinkSync(home + "/.ssh", dir + "/link"); symlinkSync(home + "/notes.txt", dir + "/notes.txt");
  spawnSync("git", ["init", "-q"], { cwd: dir });
  let queue = []; const heard = [];
  const send = async (q) => { if (!(q.tools || []).length) return say("ok"); heard.push(JSON.stringify((q.messages || []).slice(-1))); return queue.shift() || say("Done."); };
  const r = await makeLocalRunner({ folder: dir, home, login: {}, send, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_LOCAL: "1", USER: "ana" } });
  // One call of a tool: how many cards it showed, what they said, and what Coder was told.
  const one = async (name, args, { keys, open = "ask", allow = [], mode = "default", answer = "no" }) => {
    const pre = mode === "auto" ? "auto:" : "";
    heard.length = 0; queue = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } }];
    const project = "local-keys" + String(++n).padStart(6, "0"), cards = [], seen = new Set();
    await r.call("POST", "/turn", { project, text: "go", messages: [], mode, rules: { allow, deny: [], toolsPage: { ...startingChoices(), [pre + "special:keys"]: keys, [pre + "folder:outsideRead"]: open } } });
    for (let k = 0, st = null; k < 1500 && !(st && (st.done || st.result)); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      for (const e of (st && st.events) || []) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); cards.push(JSON.stringify(e)); await r.call("POST", "/answer", { project, pid: e.pid, choice: answer }); }
      await new Promise((x) => setTimeout(x, 30));
    }
    return { cards, told: heard.slice(1).join("\n") };
  };
  try { await fn({ home, dir, one }); } finally { await r.close?.(); rmSync(base, { recursive: true, force: true }); }
}

test("Ask asks once, whatever the chat may read otherwise", { timeout: 180000 }, () => withPlace(async ({ home, one }) => {
  for (const [args, o] of [
    [{ path: home + "/.ssh/config" }, { keys: "ask", allow: ALL }],
    [{ path: "../.ssh/config" }, { keys: "ask", allow: ALL }],
    [{ path: "link/config" }, { keys: "ask", open: "allow" }],
    [{ path: "link/config" }, { keys: "ask", open: "allow", mode: "auto" }],
    [{ path: "link/config" }, { keys: "ask", open: "ask" }],
    [{ path: home + "/.ssh/config" }, { keys: "ask", open: "ask" }],
  ]) {
    const got = await one("read", args, o), what = JSON.stringify([args, o]);
    assert.equal(got.cards.length, 1, what); assert.doesNotMatch(got.told, /INSIDE-77/, what);
  }
  const yes = await one("read", { path: home + "/.ssh/config" }, { keys: "ask", allow: ALL, answer: "yes" });
  assert.equal(yes.cards.length, 1); assert.match(yes.cards[0], /one of the password and key folders/); assert.match(yes.told, /INSIDE-77/);
}));

test("Never refuses by a link too, for reading and for writing", { timeout: 180000 }, () => withPlace(async ({ home, one }) => {
  for (const mode of ["default", "auto"]) {
    const read = await one("read", { path: "link/config" }, { keys: "deny", open: "allow", mode, answer: "yes" });
    assert.equal(read.cards.length, 0, mode); assert.match(read.told, /password and key folders/, mode); assert.doesNotMatch(read.told, /INSIDE-77/, mode);
  }
  const write = await one("write", { path: "link/new", content: "x" }, { keys: "deny", answer: "yes" });
  assert.equal(write.cards.length, 0); assert.equal(existsSync(home + "/.ssh/new"), false);
}));

test("Sending a file from there asks too", { timeout: 120000 }, () => withPlace(async ({ home, one }) => {
  const got = await one("send_user_file", { files: [home + "/.ssh/config"], caption: "c", status: "normal" }, { keys: "ask", allow: ALL });
  assert.equal(got.cards.length, 1); assert.match(got.told, /said no/);
}));

test("Other files outside keep their own row: a rule or Always allow opens them with no question", { timeout: 120000 }, () => withPlace(async ({ home, one }) => {
  for (const [p, o] of [[home + "/notes.txt", { keys: "ask", allow: ALL }], ["notes.txt", { keys: "ask", open: "allow" }], ["notes.txt", { keys: "deny", open: "allow", mode: "auto" }]]) {
    const got = await one("read", { path: p }, o);
    assert.equal(got.cards.length, 0, p); assert.match(got.told, /NOTES-55/, p);
  }
}));
