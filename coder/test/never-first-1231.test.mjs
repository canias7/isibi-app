// A special permission on Never refuses a command at once, also where the command has another question of its own (a protected
// file, a link that leads out), whatever rules allow it and in every mode. 2026-12-31.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, rmSync, realpathSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { makeLocalRunner } from "../container/coder-local.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
const GUARD = "#!/bin/sh\nexit 0\n";
let n = 0;

async function withPlace(fn) {
  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), "never-"))), home = path.join(base, "home"), dir = path.join(home, "repo"), out = path.join(home, "other");
  for (const d of [dir + "/.coder/hooks", out, home + "/.ssh"]) mkdirSync(d, { recursive: true });
  writeFileSync(dir + "/a.js", "1\n"); writeFileSync(home + "/.ssh/config", "INSIDE-77\n"); writeFileSync(out + "/notes.txt", "NOTES-55\n");
  writeFileSync(dir + "/.coder/hooks/guard.sh", GUARD, { mode: 0o755 }); symlinkSync(out, dir + "/link");
  writeFileSync(dir + "/.coder/settings.json", JSON.stringify({ hooks: { PreToolUse: [{ matcher: "WebFetch", hooks: [{ type: "command", command: "$CODER_PROJECT_DIR/.coder/hooks/guard.sh" }] }] } }));
  spawnSync("git", ["init", "-q"], { cwd: dir });
  let queue = []; const heard = [];
  const send = async (q) => { if (!(q.tools || []).length) return say("ok"); heard.push(JSON.stringify((q.messages || []).slice(-1))); return queue.shift() || say("Done."); };
  const r = await makeLocalRunner({ folder: dir, home, login: {}, send, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_LOCAL: "1", USER: "ana" } });
  // One command, every card answered Yes: how many cards there were, and what Coder was told.
  const run = async (command, row, value, { mode = "default", allow = [] } = {}) => {
    heard.length = 0; queue = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "bash", arguments: JSON.stringify({ command, description: "d" }) } }] }, usage: { in: 1, out: 1 } }];
    const project = "local-never" + String(++n).padStart(6, "0"), seen = new Set();
    await r.call("POST", "/turn", { project, text: "go", messages: [], mode, rules: { allow, deny: [], toolsPage: { ...startingChoices(), [(mode === "auto" ? "auto:" : "") + row]: value } } });
    for (let k = 0, st = null; k < 1500 && !(st && (st.done || st.result)); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      for (const e of (st && st.events) || []) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); await r.call("POST", "/answer", { project, pid: e.pid, choice: "yes" }); }
      await new Promise((x) => setTimeout(x, 30));
    }
    return { cards: seen.size, told: heard.slice(1).join("\n") };
  };
  try { await fn({ home, dir, out, run }); } finally { await r.close?.(); rmSync(base, { recursive: true, force: true }); }
}

test("safety hook scripts on Never: a command that changes one is refused with no card", { timeout: 180000 }, () => withPlace(async ({ dir, run }) => {
  const at = dir + "/.coder/hooks/guard.sh";
  for (const mode of ["default", "auto"]) for (const c of ["echo n > .coder/hooks/guard.sh", "cp a.js .coder/hooks/guard.sh"]) {
    const got = await run(c, "special:hookScripts", "deny", { mode });
    assert.equal(got.cards, 0, mode + " " + c); assert.match(got.told, /hook script/i, mode + " " + c); assert.equal(readFileSync(at, "utf8"), GUARD, mode + " " + c);
  }
  // On Ask it is asked once, and a yes runs it, as before.
  const ask = await run("echo n > .coder/hooks/guard.sh", "special:hookScripts", "ask");
  assert.equal(ask.cards, 1); assert.equal(readFileSync(at, "utf8"), "n\n");
}));

test("changing files outside on Never: refused by a link too, in every mode, and no rule opens it", { timeout: 240000 }, () => withPlace(async ({ out, run }) => {
  for (const [c, o] of [
    ["echo n > link/new.txt", {}], ["cd link && echo n > new.txt", {}], ["cd link; touch new.txt", { mode: "auto" }], ["cp a.js link/new.txt", { allow: ["Edit", "Bash"] }], ["touch ../other/new.txt", { mode: "bypassPermissions" }],
  ]) {
    const got = await run(c, "special:outsideWrite", "deny", o);
    assert.equal(got.cards, 0, c); assert.match(got.told, /set to Never on the Permissions page/, c); assert.equal(existsSync(out + "/new.txt"), false, c);
  }
  const ask = await run("echo n > link/new.txt", "special:outsideWrite", "ask");
  assert.equal(ask.cards, 1); assert.equal(existsSync(out + "/new.txt"), true);
}));

test("reading there, and the password and key folders, on Never: refused though the command asks for something else too", { timeout: 180000 }, () => withPlace(async ({ run }) => {
  const keys = await run("cat ../.ssh/config > .coder/hooks/guard.sh", "special:keys", "deny");
  assert.equal(keys.cards, 0); assert.match(keys.told, /password and key folders/);
  const read = await run("cat ../other/notes.txt > .coder/hooks/guard.sh", "folder:outsideRead", "deny");
  assert.equal(read.cards, 0); assert.match(read.told, /set to Never on the Permissions page/);
}));
