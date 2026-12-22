// Safety rules of 2026-12-19, each as Claude Code has it: macOS kernel paths, Windows shortcuts, downloads marked as
// downloaded on macOS, find with -prune and -delete, read-only awk, git -C before a rule's subcommand, and Bash in its own
// PID namespace while the environment scrub is on (Linux).
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bashDecision, kernelWord, BASH_KERNEL_WHY, BASH_LNK_WHY } from "../container/coder-perms.mjs";
import { macKernelPath, realPath, findPruneDelete, FIND_PRUNE_DELETE } from "../container/coder-bashcheck.mjs";
import { networkPath, networkPathOf, networkWhy } from "../container/coder-agent.mjs";
import { FIND_GUARD, PROC_WRAPPERS } from "../container/coder-checks.mjs";
import { fetchPage, markDownloaded, quarantineValue, QUARANTINE_ATTR } from "../container/coder-webfetch.mjs";
import { pidNsProbe, pidNsBox, PIDNS_FLAGS, PIDNS_ROOT_FLAGS } from "../container/coder-pidns.mjs";

const cwd = "/Users/dev/proj", home = "/Users/dev";
const dec = (cmd, o = {}) => bashDecision(cmd, { mode: "default", rules: {}, cwd, workdirs: [cwd], home, platform: "darwin", ...o });

// ── 1. macOS /.vol, /.nofollow, /.resolve ────────────────────────────────────
test("kernel paths are recognised however they are spelled", () => {
  for (const p of ["/.vol/16777220/12345", "/.nofollow/Users/dev/proj/.git/config", "/.resolve/1/Users/dev/x", "//.vol/1/2", "/./.vol/1", "/../.nofollow/x", "/.vol", "/Users/../.vol/1/2", "/a/b/../../.resolve/1/x"]) assert.equal(macKernelPath(p), true, p);
  for (const p of ["/Users/dev/proj/.vol/x", "/.volume/x", "/vol/x", ".vol/x", "/x", "", "/.vol/../Users/x"]) assert.equal(macKernelPath(p), false, p);
  // (A wildcard as the first folder, as the shell matches dot names: only one that starts with a dot.)
  for (const p of ["/.v*/1/2", "/.[v]ol/1", "/.?ol/1", "/.*/x"]) assert.equal(macKernelPath(p, { glob: true }), true, p);
  for (const p of ["/*/x", "/[.]vol/x", "/.x*/1"]) assert.equal(macKernelPath(p, { glob: true }), false, p);
  for (const t of ["--file=/.vol/1/2", "of=/.nofollow/x", "'/.resolve/1/x'"]) assert.equal(kernelWord(t), true, t);
});

test("a command naming a kernel path asks in every mode, with no lookup first", () => {
  for (const mode of ["default", "acceptEdits", "plan", "auto"]) {
    const d = dec("cat /.vol/16777220/12345", { mode });
    assert.equal(d.verdict, "ask", mode);
    assert.equal(d.why, BASH_KERNEL_WHY);
    assert.equal(d.safety, true);
  }
  // (A protected file of the project by another name; a home file an allow rule would otherwise open.)
  assert.equal(dec("echo x > /.nofollow/Users/dev/proj/.git/hooks/pre-commit", { mode: "auto" }).verdict, "ask");
  assert.equal(dec("cat /.resolve/1/Users/dev/.ssh/id_rsa", { mode: "acceptEdits", rules: { allow: ["Read(//**)", "Bash"] } }).verdict, "ask");
  assert.equal(dec("cat ../../../.vol/1/2", { mode: "auto" }).verdict, "ask");
  assert.equal(dec("cat ../../.vol/1/2", { mode: "auto" }).verdict, "allow"); // (/Users/.vol: an ordinary folder)
  assert.equal(dec("ls /.v*/1", { mode: "auto" }).verdict, "ask");
  assert.equal(dec("dd if=/.vol/1/2 of=out", { mode: "auto" }).verdict, "ask");
  let looked = 0;
  dec("cat /.vol/1/2", { mode: "default", real: (p) => { looked++; return p; } });
  assert.equal(looked, 0, "nothing is looked up before the owner says yes");
});

test("deny rules still refuse; ordinary paths are not affected", () => {
  assert.equal(dec("cat /.vol/1/2", { rules: { deny: ["Bash(cat:*)"] } }).verdict, "deny");
  assert.equal(dec("ls /Users/dev/proj").verdict, "allow");
  assert.equal(dec("cat .vol/x").verdict, "allow");
  assert.equal(dec("ls /*/x", { mode: "auto" }).verdict, "allow");
});

test("Read, Grep and Glob treat a kernel path as a network path; following links stops at one", () => {
  assert.equal(networkPath("/.vol/16777220/12345"), true);
  assert.equal(networkPath("/.nofollow/Users/dev/proj/x"), true);
  assert.equal(networkPathOf("glob", { pattern: "/.v*/1/*" }), "/.v*/1/*");
  assert.equal(networkPath("/Users/dev/proj/.vol"), false);
  assert.match(networkWhy("read", "/.vol/1/2"), /macOS \/\.vol, \/\.nofollow or \/\.resolve path/);
  assert.match(networkWhy("read", "//srv/share/x"), /network path/);
  const seen = [];
  const lstat = (p) => { seen.push(p); if (p === "/l") return { isSymbolicLink: () => true }; return { isSymbolicLink: () => false }; };
  assert.equal(realPath("/.vol/1/2", { lstat, readlink: () => "" }), "");
  assert.equal(realPath("/l/x", { lstat, readlink: () => "/.nofollow/Users/dev" }), "");
  assert.ok(!seen.some((p) => p.startsWith("/.")), "no lookup under a kernel path: " + seen.join(","));
});

// ── 2. Windows shortcuts ─────────────────────────────────────────────────────
test("on Windows, a command that writes, moves or deletes a .lnk asks in every mode", () => {
  const win = (cmd, mode = "acceptEdits", rules = {}) => bashDecision(cmd, { mode, rules, cwd: "/w", workdirs: ["/w"], home: "/h", platform: "win32" });
  for (const cmd of ["echo x > evil.lnk", "rm old.lnk", "mv a.lnk b", "cp a b.lnk", "cp a.lnk dir/", "ln -s a d.lnk", "dd if=a of=f.LNK", "tee c.lnk", "sed -i s/a/b/ g.lnk", "echo > \"x y.lnk\""]) {
    for (const mode of ["default", "acceptEdits", "auto"]) {
      const d = win(cmd, mode, { allow: ["Bash"] });
      assert.equal(d.verdict, "ask", cmd + " / " + mode);
      assert.equal(d.safety, true);
      assert.match(d.why, /Windows shortcut/);
    }
  }
  assert.equal(BASH_LNK_WHY("/w/a.lnk"), "This command writes, moves or deletes the Windows shortcut /w/a.lnk. A shortcut opens whatever program it names, so this needs your approval.");
});

test("reading a shortcut, other files and other systems are not affected", () => {
  const on = (cmd, platform) => bashDecision(cmd, { mode: "acceptEdits", cwd: "/w", workdirs: ["/w"], home: "/h", platform }).verdict;
  assert.equal(on("cat a.lnk", "win32"), "allow");
  assert.equal(on("echo x > notes.txt", "win32"), "allow");
  assert.equal(on("echo x > a.lnk", "linux"), "allow");
  assert.equal(on("echo x > a.lnk", "darwin"), "allow");
  assert.equal(bashDecision("rm a.lnk", { mode: "default", rules: { deny: ["Bash(rm:*)"] }, cwd: "/w", workdirs: ["/w"], platform: "win32" }).verdict, "deny");
});

// ── 3. Downloads marked as downloaded on macOS ───────────────────────────────
test("a binary web download gets the quarantine mark on macOS only", async () => {
  const dir = mkdtempSync(join(tmpdir(), "coder-dl-"));
  try {
    const request = async () => ({ status: 200, headers: { "content-type": "application/pdf" }, body: Buffer.from("%PDF-1.4 x") });
    const calls = [];
    const mark = async (f, v) => { calls.push([f, v]); };
    await fetchPage({ url: "https://example.com/a.pdf" }, { request, scratch: dir, platform: "darwin", mark, now: () => 1_700_000_000_000 });
    assert.equal(calls.length, 1);
    assert.match(calls[0][0], /webfetch-.*\.pdf$/);
    assert.ok(existsSync(calls[0][0]));
    assert.equal(calls[0][1], quarantineValue(1_700_000_000_000));
    assert.equal(calls[0][1], "0081;" + (1_700_000_000).toString(16) + ";Coder;");
    calls.length = 0;
    for (const platform of ["linux", "win32"]) await fetchPage({ url: "https://example.com/b.pdf" }, { request, scratch: dir, platform, mark });
    assert.equal(calls.length, 0);
    // (A text page is not saved, so not marked.)
    const textReq = async () => ({ status: 200, headers: { "content-type": "text/plain" }, body: Buffer.from("hi") });
    await fetchPage({ url: "https://example.com/c.txt" }, { request: textReq, scratch: dir, platform: "darwin", mark });
    assert.equal(calls.length, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("markDownloaded is best effort and uses the quarantine attribute", async () => {
  assert.equal(QUARANTINE_ATTR, "com.apple.quarantine");
  assert.equal(await markDownloaded("/x", { platform: "darwin", mark: async () => { throw new Error("no xattr"); } }), false);
  assert.equal(await markDownloaded("/x", { platform: "linux", mark: async () => {} }), false);
  assert.equal(await markDownloaded("/x", { platform: "darwin", mark: async () => {} }), true);
});

// ── 4. find with both -prune and -delete ─────────────────────────────────────
test("find with -prune and -delete is refused in every mode, in Claude Code's words", () => {
  assert.equal(FIND_PRUNE_DELETE, "find: -prune does nothing with -delete, because -delete visits each folder's contents first. Nothing was deleted. Use -exec rm {} + in place of -delete.");
  for (const mode of ["default", "acceptEdits", "plan", "auto", "dontAsk"]) {
    const d = dec("find . -path ./keep -prune -o -delete", { mode, rules: { allow: ["Bash(find . -path ./keep -prune -o -delete)", "Bash"] } });
    assert.equal(d.verdict, "deny", mode);
    assert.equal(d.why, FIND_PRUNE_DELETE);
  }
  for (const cmd of ["sudo find / -name x -prune -o -delete", "bash -c \"find . -prune -o -delete\"", "nice -n 5 find . -name keep -prune -o -type f -delete", "ls; find . -prune -o -delete", "find . -prune -o -delete; (echo"]) assert.equal(findPruneDelete(cmd), FIND_PRUNE_DELETE, cmd);
  for (const cmd of ["find . -name '*.o' -delete", "find . -prune -o -print", "echo -prune -delete", "find . -name -prune.txt -delete"]) assert.equal(findPruneDelete(cmd), "", cmd);
  assert.equal(dec("find . -name '*.o' -delete", { mode: "acceptEdits" }).verdict, "ask");
});

test("the shell's find wrapper refuses it when it runs, and leaves other finds alone", () => {
  assert.ok(PROC_WRAPPERS.endsWith(FIND_GUARD));
  const dir = mkdtempSync(join(tmpdir(), "coder-find-"));
  try {
    mkdirSync(join(dir, "keep"));
    writeFileSync(join(dir, "keep", "a"), "a");
    writeFileSync(join(dir, "b"), "b");
    const r = spawnSync("bash", ["-c", PROC_WRAPPERS + "cd " + JSON.stringify(dir) + "; X=-delete; eval \"find . -path ./keep -prune -o -type f $X\"; echo code=$?; find . -name b"], { encoding: "utf8" });
    assert.match(r.stdout, /code=2/);
    assert.match(r.stdout, /\.\/b/);
    assert.match(r.stderr, /-prune does nothing with -delete/);
    assert.ok(existsSync(join(dir, "keep", "a")), "nothing was deleted");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── 5. Fewer needless prompts ────────────────────────────────────────────────
test("git -C DIR before the subcommand matches an allow rule, as Claude Code 2.1.0", () => {
  const rules = { allow: ["Bash(git log:*)"] };
  assert.equal(dec("git -C sub log", { rules }).verdict, "allow");
  assert.equal(dec("git -C sub log --oneline -5", { rules }).verdict, "allow");
  assert.equal(dec("git -C a -C b log", { rules }).verdict, "allow");
  // (Another subcommand, another global option, a folder that can't be known, a folder outside: still asked.)
  for (const cmd of ["git -C sub push", "git -C sub -c core.pager=x log", "git -C sub --git-dir=/x log", "git -C $D log", "git -C /etc log", "git -C ../other log"]) assert.equal(dec(cmd, { rules }).verdict, "ask", cmd);
  // (Deny and ask rules look past git.s own options since 2026-12-22: git-rows-1222.test.mjs. An allow rule alone denies nothing.)
  assert.notEqual(dec("git -C . push", { rules: { allow: ["Bash(git push:*)"], deny: [] } }).verdict, "deny");
});

test("awk that only reads runs without asking; awk that could write or run still asks", () => {
  for (const cmd of ["awk '{print $1}' file", "awk -F: '{print $1}' f", "awk -F : -v n=2 'NR>n {print $2}' f g", "awk '$3 > 100 {print $1}' f", "gawk '{print}' f", "awk -- '{print}' f", "mawk 'END{print NR}' f"]) assert.equal(dec(cmd).verdict, "allow", cmd);
  for (const cmd of ["awk '{system(\"rm x\")}' f", "awk '{print > \"out\"}' f", "awk '{print $1 >> \"/tmp/x\"}' f", "awk '{printf \"%s\", $1 > \"o\"}' f", "awk '{print | \"sh\"}' f", "awk '{getline l < \"/etc/passwd\"; print l}' f", "awk -i inplace '{print}' f", "awk -f prog.awk f", "awk -E prog.awk f", "awk 'BEGIN{print ENVIRON[\"HOME\"]}'", "awk '{print}' *.txt", "awk \"{print $X}\" f", "awk --version", "awk '{print}' /etc/passwd"]) assert.equal(dec(cmd).verdict, "ask", cmd);
});

// ── 6. Bash in its own PID namespace while the scrub is on (Linux) ───────────
test("the PID namespace is used only on Linux, with the scrub on, where unshare works without root", () => {
  const ok = (stdout) => () => ({ status: 0, stdout });
  assert.equal(pidNsProbe({ platform: "darwin", run: ok("1:501"), exists: () => true, uid: 501 }), null);
  assert.equal(pidNsProbe({ platform: "linux", run: ok("1:1000"), exists: () => false, uid: 1000 }), null);
  assert.equal(pidNsProbe({ platform: "linux", run: () => ({ status: 1, stdout: "" }), exists: () => true, uid: 1000 }), null);
  // (Not process 1, or a different user inside: not used.)
  assert.equal(pidNsProbe({ platform: "linux", run: ok("4242:1000"), exists: () => true, uid: 1000 }), null);
  assert.equal(pidNsProbe({ platform: "linux", run: ok("1:0"), exists: () => true, uid: 1000 }), null);
  const got = pidNsProbe({ platform: "linux", run: ok("1:1000"), exists: (p) => p === "/usr/bin/unshare", uid: 1000 });
  assert.deepEqual(got, { file: "/usr/bin/unshare", flags: [...PIDNS_FLAGS] });
  assert.ok(PIDNS_FLAGS.includes("--map-current-user") && PIDNS_FLAGS.includes("--pid") && PIDNS_FLAGS.includes("--mount-proc"));
  // (As root, a user namespace isn't needed: tried after the usual way.)
  let n = 0;
  const asRoot = pidNsProbe({ platform: "linux", run: () => (++n === 1 ? { status: 1, stdout: "" } : { status: 0, stdout: "1:0" }), exists: () => true, uid: 0 });
  assert.deepEqual(asRoot.flags, [...PIDNS_ROOT_FLAGS]);
  assert.equal(pidNsBox({ scrub: false, ns: got }), null);
  assert.equal(pidNsBox({ scrub: true, ns: null }), null);
  const box = pidNsBox({ scrub: true, shell: "/bin/zsh", ns: got });
  assert.deepEqual(box("echo hi", { A: "1" }), { file: "/usr/bin/unshare", args: [...PIDNS_FLAGS, "--", "/bin/zsh", "-c", "echo hi"], env: { A: "1" } });
});

test("on this machine, where unshare works, a command can't read another process's environment", { skip: process.platform !== "linux" }, async () => {
  const ns = pidNsProbe();
  if (!ns) return; // (No unprivileged PID namespace here: commands run as before, nothing to check.)
  const { spawn } = await import("node:child_process");
  const holder = spawn("sleep", ["20"], { env: { ...process.env, DEMO_SCRUB_TOKEN: "tok-should-not-leak" }, stdio: "ignore", detached: true });
  try {
    await new Promise((r) => setTimeout(r, 150));
    const box = pidNsBox({ scrub: true, shell: "bash", ns });
    const how = box("cat /proc/" + holder.pid + "/environ 2>/dev/null | tr '\\0' '\\n' | grep -c DEMO_SCRUB_TOKEN; echo \"pid=$$\"", { PATH: process.env.PATH });
    const r = spawnSync(how.file, how.args, { env: how.env, encoding: "utf8" });
    assert.match(r.stdout, /^0\npid=1\n$/);
  } finally { holder.kill(); }
});
