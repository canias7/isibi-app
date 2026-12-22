// A person's data from the released app (0.1.89), read by the new agent (docs/features/updating.md). The whole move is tried with
// the real apps in coder/desktop/test/updating-live.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { localWorktree } from "../container/coder-local.mjs";
import * as agents from "../container/coder-agents.mjs";

const { agentMemoryDir } = agents, adoptAgentMemory = agents.adoptAgentMemory || (() => false);
const temp = () => fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "updating-")));
const put = (f, t) => { fs.mkdirSync(join(f, ".."), { recursive: true }); fs.writeFileSync(f, t); };
const text = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } };

test("UPD1 a helper with a letter outside A–Z in its name keeps the memory 0.1.89 wrote, in every scope; the old folder stays", () => {
  for (const [memory, dir] of [["user", "agent-memory"], ["project", "agent-memory"], ["local", "agent-memory-local"]]) {
    const root = temp(), home = temp(), at = memory === "user" ? home : root, was = join(at, ".coder", dir, "Pr-fer"), o = { root, home }, def = { name: "Prüfer", memory };
    put(join(was, "MEMORY.md"), "- learned"); put(join(was, "more", "a.md"), "A");
    adoptAgentMemory(def, o);
    const now = agentMemoryDir(def, o);
    assert.equal(text(join(now, "MEMORY.md")), "- learned", memory); assert.equal(text(join(now, "more", "a.md")), "A"); assert.equal(text(join(was, "MEMORY.md")), "- learned");
    // What the helper wrote since is never replaced by the old text again.
    put(join(now, "MEMORY.md"), "- newer"); adoptAgentMemory(def, o); assert.equal(text(join(now, "MEMORY.md")), "- newer");
  }
});
test("UPD2 nothing is copied for a plain name, no old memory, dots alone, no memory setting, or through a link", () => {
  const root = temp(), home = temp(), out = temp(), base = join(root, ".coder", "agent-memory"), o = { root, home };
  put(join(base, "plain", "MEMORY.md"), "p"); put(join(out, "MEMORY.md"), "outside");
  for (const name of ["plain", "neu-ü", "..", "."]) assert.equal(adoptAgentMemory({ name, memory: "project" }, o), false, name);
  assert.equal(adoptAgentMemory({ name: "ü" }, o), false); assert.deepEqual(fs.readdirSync(base), ["plain"]);
  let linked = true; try { fs.symlinkSync(out, join(base, "a-"), "junction"); } catch { linked = false; }
  if (linked) { assert.equal(adoptAgentMemory({ name: "aé", memory: "project" }, o), false); assert.equal(text(join(base, "aé", "MEMORY.md")), null); }
});
test("UPD6 the Worktree switch on Windows: the script never goes through the command line, which Git Bash reads by its own rules", () => {
  const root = temp(), git = (...a) => spawnSync("git", ["-C", root, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" });
  put(join(root, "a.txt"), "a"); git("init", "-q", "-b", "main"); git("add", "-A"); git("commit", "-qm", "start");
  const lines = [], run = (cmd, args, o) => { if (args[0] === "-c") lines.push(args[1]); return spawnSync(cmd, args, o); };
  const w = localWorktree(root, "local-abc12345", { run, platform: "win32", home: temp(), cfg: null, ...(process.platform === "win32" ? {} : { shell: "/bin/bash" }) });
  assert.equal(text(join(w.path, "a.txt")), "a"); assert.equal(w.made, true);
  assert.equal(lines.length, 1); assert.ok(lines[0].length < 200 && !lines[0].includes("'"), lines[0].slice(0, 200));
});
