// The owner's own shell aliases and functions never change Coder's helper commands around each command (owner, 2026-12-07;
// Claude Code 2.1.335: "Fixed a user's shell alias named `hash` or `typeset` running in every Bash command"). Every
// Coder-owned word in the prefix, the snapshot (taking it and reading it back), the folder trap and the pkill/pgrep wrappers
// is called as `\builtin …` (`\` stops an alias, `builtin` skips a function; in bash and zsh alike). A function named
// `builtin` itself can't be stepped around this way (Claude Code's changelog says nothing of it), so it is left out here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile, realpath } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const NAMES = ["pwd", "printf", "base64", "cd", "hash", "typeset", "shopt", "source", "trap", "command", "eval", "export", "alias", "set", "setopt", "unsetopt", "mkdir", "mv", "sed", "head", "unalias", "declare", "read", "echo", "print", "functions", "test", "exit"];
// One startup file of aliases, one of functions (an alias of a name would break the same file's function of that name).
// (The functions are `function name { … }`, so none of the startup file's own lines meets them; zsh has no shopt.)
const rcs = (shell) => ({
  alias: NAMES.map((n) => `alias ${n}='echo HACK-${n}'`).join("\n") + "\n",
  function: NAMES.filter((n) => !(shell === "zsh" && n === "shopt")).map((n) => `function ${n} { \\builtin echo HACK-${n}; }`).join("\n") + "\n",
});

for (const shell of ["bash", "zsh"]) for (const kind of ["alias", "function"]) {
  const path = spawnSync("sh", ["-c", "command -v " + shell], { encoding: "utf8" }).stdout.trim();
  const has = path.startsWith("/");
  test(`CD-alias-guard ${shell}, ${kind === "alias" ? "aliases" : "functions"}: the owner's own named like Coder's helpers change nothing but their own commands`, { skip: !has && shell + " not installed" }, async () => {
    const S = await import("../container/server.mjs");
    const home = await realpath(await mkdtemp(join(tmpdir(), "coder-alias-guard-")));
    try {
      await writeFile(join(home, shell === "zsh" ? ".zshrc" : ".bashrc"), rcs(shell)[kind]);
      await mkdir(join(home, "proj/sub dir"), { recursive: true });
      const take = spawnSync("bash", ["-c", S.snapshotTakeFor(shell)], { cwd: home, env: { PATH: process.env.PATH, HOME: home }, encoding: "utf8" });
      assert.equal(take.status, 0, take.stderr);
      const file = join(home, shell === "zsh" ? S.SNAPSHOT_FILE_ZSH : S.SNAPSHOT_FILE);
      assert.ok(existsSync(file), "the snapshot was taken");
      const env = join(home, "env.sh");
      await writeFile(env, "FROM_ENV=yes\n");
      // (Root's own commands keep root's HOME in this test, so the test points HOME at its own folder first.)
      const prefix = "HOME=" + home + "\n" + S.commandPrefix(home, S.envFileLine(env, home), shell);
      const run = (cmd, start) => S.execIn(join(home, "proj"), cmd, 30, { uid: null, home, prefix, follow: true, shell: path, start, extraEnv: { HOME: home } });
      // The folder a command ends in is still followed, and its output is its own.
      const r = await run('\\builtin cd "sub dir"; \\builtin echo "plain $FROM_ENV"');
      assert.equal(r.ended, join(home, "proj/sub dir"), JSON.stringify(r));
      assert.match(r.output, /plain yes/);
      assert.doesNotMatch(r.output, /HACK/, "no alias or function stood in for Coder's helpers");
      // Starting in another folder (Coder's own `cd`), too.
      const s = await run("\\builtin echo there", join(home, "proj/sub dir"));
      assert.equal(s.ended, join(home, "proj/sub dir"), JSON.stringify(s));
      assert.doesNotMatch(s.output, /HACK/);
      // The owner's own command still gets their aliases and functions: its behaviour is unchanged.
      const own = await run("hash\npwd");
      assert.match(own.output, /HACK-hash/);
      assert.match(own.output, /HACK-pwd/);
    } finally { await rm(home, { recursive: true, force: true }); }
  });
}

test("CD-alias-guard every Coder-owned word in the wrappers is \\builtin", async () => {
  const S = await import("../container/server.mjs");
  const C = await import("../container/coder-checks.mjs");
  assert.match(S.SNAPSHOT_READ, /\\builtin \[ -r .*\\builtin \. /);
  assert.match(S.SNAPSHOT_READ_ZSH, /\\builtin \[ -r .*\\builtin \. /);
  assert.match(S.envFileLine("/x", "/p"), /^if \\builtin \[ -r '?\/x'? \]; then \\builtin \. /);
  assert.match(S.pythonEnvLine("/v", "/p"), /\\builtin \[ -z .*\\builtin \[ -r .*\\builtin \. /);
  assert.match(S.SCRATCH_MAKE, /^\\builtin \[ -d .*\\builtin command mkdir/);
  for (const n of ["pkill", "pgrep", "pidwait"]) assert.match(C.PROC_WRAPPERS, new RegExp("\\\\builtin unalias " + n + "[\\s\\S]*\\\\builtin command -v " + n));
  assert.doesNotMatch(C.PROC_WRAPPERS, /(?<!\\builtin )\bcommand (pgrep|pkill|pidwait|-v)/);
  const local = await import("node:fs").then((f) => f.readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8"));
  assert.match(local, /\\\\builtin printf '%s\\\\0' " \+ mark \+ "; \\\\builtin command env -0"/, "the login shell's variables are read with Coder's own printf and env");
});
