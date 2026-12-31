// A NETWORK PATH ASKS FIRST, WHICHEVER TOOL IT IS GIVEN TO (2026-12-31; the guide, "Network paths on Windows": it "asks first in every mode, Auto too").
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, realpathSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { makeLocalRunner } from "../container/coder-local.mjs";
import { localFilesIn } from "../container/coder-connfile.mjs";

const SHARE = "//files.example/team/";
const say = (t) => ({ message: { role: "assistant", content: t }, usage: { in: 1, out: 1 } });

test("a file to send, a workflow's script and a worktree on a network path: Auto asks with read's words, and a no looks nothing up", async () => {
  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), "nf-"))), home = path.join(base, "home"), dir = path.join(base, "p");
  mkdirSync(home); mkdirSync(dir); execFileSync("git", ["init", "-q"], { cwd: dir });
  let step = null, n = 0;
  const send = async (q) => { const s = (q.tools || []).length ? step : null; if (s) step = null; return s || say("Done."); };
  const r = await makeLocalRunner({ folder: dir, home, login: {}, send, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_LOCAL: "1", USER: "ana" } });
  const turn = async (name, args, mode, choice) => {
    const project = "local-ab" + String(++n).padStart(10, "0"), cards = [];
    step = { message: { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } };
    await r.call("POST", "/turn", { project, text: "go", messages: [], mode, rules: { allow: [] } });
    for (let k = 0; k < 500; k++) {
      const st = (await r.call("GET", "/state?project=" + project + "&since=0")).body, asked = st && st.asking && (st.asking.pid || st.asking);
      if (asked && !cards.includes(asked)) { cards.push(asked); await r.call("POST", "/answer", { project, pid: asked, choice }); }
      if (st.result) { const e = st.events || []; return { why: e.filter((x) => x.type === "permission").map((x) => x.why), said: e.filter((x) => x.type === "result").map((x) => String(x.output)).join("\n") }; }
      await new Promise((ok) => setTimeout(ok, 30));
    }
    throw new Error("the turn did not end");
  };
  try {
    for (const [name, args, looked] of [["send_user_file", { files: [SHARE + "a.txt"], status: "normal" }, /there is no file at/], ["workflow", { scriptPath: SHARE + "w.js" }, /could not read/], ["enter_worktree", { path: SHARE + "wt" }, /no such folder/]]) {
      const no = await turn(name, args, "auto", "no");
      assert.equal(no.why.length, 1, name); assert.match(no.why[0], /which is a network path\. Looking it up can contact the computer it names/, name); assert.doesNotMatch(no.said, looked, name);
      const yes = await turn(name, args, "auto", "yes"); assert.equal(yes.why.length, 1, name); assert.match(yes.said, looked, name);
    }
  } finally { await r.close?.(); rmSync(base, { recursive: true, force: true }); }
});

test("a connector given a file of a network share on Windows: counted as a file to send, not looked up first", () => {
  const looks = [], isFile = (p) => { looks.push(p); return true; }, full = (p) => p;
  assert.deepEqual(localFilesIn({ a: "\\\\files.example\\team\\a.txt", b: "C:\\x\\b.txt" }, { full, isFile, win: true }).map((f) => f.name), ["a.txt", "b.txt"]);
  assert.deepEqual(looks, ["C:\\x\\b.txt"]);
  localFilesIn({ a: SHARE + "a.txt" }, { full, isFile, win: false }); assert.equal(looks.length, 2);
});
