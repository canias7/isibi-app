// WHICH SHELL A LOCAL CHAT'S COMMANDS RUN IN (2026-12-05): picked the way the app Coder mirrors picks it. Its environment
// variables page, read that day: the override "Accepts a path to a `bash` or `zsh` binary, for example
// `/opt/homebrew/bin/bash`. Other shells such as `fish` are not supported. If the value is not a working `bash` or `zsh`
// path, [it] ignores it and falls back to auto-detection. Auto-detection uses your `$SHELL` when it points to `bash` or
// `zsh`, otherwise it picks the first working `zsh` then `bash` found on your `PATH` and standard install locations".
// Stand-in shells in temp folders (files named zsh, bash and fish; some not runnable, some that fail), on a PATH the test
// sets, through the real local runner with a scripted model.
//  SO0 what Coder did before (shellOf, which the cloud path and Windows keep); SO1-SO6 the picker; SO7 "works" on real files;
//  SO8-SO16 the real runner; SO17 the startup file and the snapshot; SO18 Windows and the cloud are left alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SERVER = readFileSync(join(here, "..", "container", "server.mjs"), "utf8");
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** This machine's own working zsh, if it has one (on its PATH, then the standard folders): the pick's first choice after $SHELL. */
const hostZsh = () => { for (const d of [...String(process.env.PATH || "").split(":"), ...S.SHELL_PLACES]) { const p = d && join(d, "zsh"); if (p && existsSync(p) && S.shellWorks(p)) return p; } return ""; };
/** A person's computer in a temp folder: a home, a project, and folders of stand-in shells. */
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "so1205-")));
  const home = join(top, "home"), proj = join(top, "proj"), log = join(top, "shells.log");
  mkdirSync(join(home, ".claude"), { recursive: true });
  mkdirSync(proj, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "one\n");
  /**
   * A stand-in shell `name` in folder `dir` of this computer. "ok": a real bash under that name, which notes each time it is
   * started; "noexec": the same file, not runnable; "fail": it ends with code 3; "mute": it ends well and runs nothing.
   */
  const shell = (dir, name, kind = "ok") => {
    const d = join(top, dir);
    mkdirSync(d, { recursive: true });
    const p = join(d, name);
    const body = kind === "fail" ? "#!/bin/sh\nexit 3\n" : kind === "mute" ? "#!/bin/sh\nexit 0\n" : '#!/bin/bash\nprintf "%s|%s\\n" "$0" "$*" | head -c 300 >> ' + JSON.stringify(log) + '\nprintf "\\n" >> ' + JSON.stringify(log) + '\nexec -a "$0" /bin/bash "$@"\n';
    writeFileSync(p, body);
    chmodSync(p, kind === "noexec" ? 0o644 : 0o755);
    return p;
  };
  return { top, home, proj, log, shell, dir: (d) => join(top, d), done: () => rmSync(top, { recursive: true, force: true }) };
}
/** One command through the real local runner (`vars`: more of the person's environment, where a local chat's CODER_SHELL is set); what it printed, the turn's state, and what the model was sent. */
async function runOne(c, { env = {}, vars = null, command = 'echo "SHELL_IS=$0"', project = "local-so" } = {}) {
  const sent = [];
  const steps = [callTool("bash", { command }), say("Done.")];
  let i = 0;
  const send = async (req) => { if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}'); sent.push(JSON.stringify(req)); return steps[Math.min(i++, steps.length - 1)]; };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", ...env, ...(vars || {}) }, platform: "linux" });
  try {
    const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, project, text: "run it" });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let k = 0; k < 800 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(25); }
    assert.ok(st && st.result, "the turn ended");
    const toolSaid = (JSON.parse(sent[1] || "{}").messages || []).filter((m) => m.role === "tool").map((m) => String(m.content)).join("\n");
    return { st, sent, out: toolSaid, ran: (/SHELL_IS=(\S+)/.exec(toolSaid) || [])[1] || "" };
  } finally { await r.close(); }
}

// ── SO0 ──────────────────────────────────────────────────────────────────────
test("SO0 before: what shellOf gave for each case (the cloud path and Windows still use it)", () => {
  const has = (...files) => ({ exists: (p) => files.includes(p) });
  // $SHELL a zsh or a bash, by its path: taken whenever the file was there, never tried.
  assert.equal(S.shellOf("/bin/zsh", has("/bin/zsh")), "/bin/zsh");
  assert.equal(S.shellOf("/bin/bash", has("/bin/bash")), "/bin/bash");
  assert.equal(S.shellOf("/opt/homebrew/bin/bash", has("/opt/homebrew/bin/bash")), "/opt/homebrew/bin/bash");
  // fish: `bash` by its bare name, even on a computer with a zsh (the app Coder mirrors takes the first working zsh).
  assert.equal(S.shellOf("/usr/local/bin/fish", has("/usr/local/bin/fish", "/bin/zsh", "/bin/bash")), "bash");
  // Unset: a zsh in three folders only (not the PATH's, not /opt/homebrew/bin), else `bash` by its bare name.
  assert.equal(S.shellOf("", has("/bin/zsh")), "/bin/zsh");
  assert.equal(S.shellOf("", has("/opt/homebrew/bin/zsh", "/bin/bash")), "bash");
  // An override that is not there, or not a bash or zsh: `bash` by name, with $SHELL never looked at.
  assert.equal(S.shellOf("/nope/zsh", has("/bin/zsh")), "bash");
  assert.equal(S.shellOf("fish", has("/bin/zsh")), "bash");
  assert.equal(S.shellOf("bash", has("/bin/bash", "/bin/zsh")), "bash");
  assert.equal(S.shellOf("zsh", has("/bin/zsh")), "/bin/zsh");
});

// ── SO1-SO6: the picker ──────────────────────────────────────────────────────
const works = (...good) => (p) => good.includes(p);
test("SO1 $SHELL is used when it points to a bash or a zsh that works, wherever it is", () => {
  for (const sh of ["/bin/zsh", "/bin/bash", "/opt/homebrew/bin/bash", "/Users/ana/tools/zsh"]) {
    assert.deepEqual(S.pickLocalShell({ shell: sh, path: "/usr/bin:/bin", works: works(sh, "/usr/bin/zsh", "/bin/bash") }), { shell: sh, from: "SHELL", ignored: "", error: "" });
  }
});
test("SO2 $SHELL is fish, unset, or a zsh that does not work: the first working zsh, then bash, on PATH then the standard folders", () => {
  const w = works("/opt/homebrew/bin/zsh", "/bin/bash", "/usr/bin/bash", "/usr/local/bin/fish");
  for (const sh of ["/usr/local/bin/fish", "", "/bin/zsh", "zsh", "/bin/sh"]) assert.equal(S.pickLocalShell({ shell: sh, path: "/usr/bin:/bin", works: w }).shell, "/opt/homebrew/bin/zsh", "a zsh in a standard folder wins over a bash on the PATH: " + sh);
  assert.equal(S.pickLocalShell({ shell: "", path: "/usr/bin:/bin", works: w }).from, "found");
  // PATH order first, then /bin, /usr/bin, /usr/local/bin, /opt/homebrew/bin.
  assert.equal(S.pickLocalShell({ shell: "", path: "/a:/b:/c", works: works("/c/zsh", "/b/zsh", "/bin/zsh") }).shell, "/b/zsh");
  assert.equal(S.pickLocalShell({ shell: "", path: "/a", works: works("/usr/local/bin/zsh", "/usr/bin/zsh") }).shell, "/usr/bin/zsh");
  assert.equal(S.pickLocalShell({ shell: "", path: "/a:/b/", works: works("/b/bash", "/bin/bash") }).shell, "/b/bash", "no zsh anywhere: the first working bash");
  assert.deepEqual(S.SHELL_PLACES, ["/bin", "/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"]);
});
test("SO3 the override takes a path to a bash or a zsh that works, and wins over $SHELL", () => {
  const w = works("/opt/homebrew/bin/bash", "/bin/zsh", "/bin/bash");
  assert.deepEqual(S.pickLocalShell({ override: "/opt/homebrew/bin/bash", shell: "/bin/zsh", path: "/bin", works: w }), { shell: "/opt/homebrew/bin/bash", from: "CODER_SHELL", ignored: "", error: "" });
  // (The bare names Coder always took: the first working one of that name.)
  assert.equal(S.pickLocalShell({ override: "bash", shell: "/bin/zsh", path: "/bin", works: w }).shell, "/bin/bash");
  assert.equal(S.pickLocalShell({ override: "zsh", shell: "/bin/bash", path: "/x", works: w }).shell, "/bin/zsh");
});
test("SO4 an override that is fish, is not there, or does not work is passed over: auto-detection, and it is said", () => {
  const w = works("/bin/zsh", "/bin/bash", "/usr/local/bin/fish");
  for (const o of ["fish", "/usr/local/bin/fish", "/nope/bin/zsh", "/bin/bash broken", "bin/zsh", "/bin/zsh; rm -rf x"]) {
    assert.deepEqual(S.pickLocalShell({ override: o, shell: "/bin/bash", path: "/bin", works: w }), { shell: "/bin/bash", from: "SHELL", ignored: o, error: "" }, o);
    assert.equal(S.pickLocalShell({ override: o, shell: "/usr/local/bin/fish", path: "/bin", works: w }).shell, "/bin/zsh", o);
  }
  // A bare name with no working file of that name: the other one, found.
  assert.deepEqual(S.pickLocalShell({ override: "zsh", shell: "", path: "/bin", works: works("/bin/bash") }), { shell: "/bin/bash", from: "found", ignored: "zsh", error: "" });
});
test("SO5 nothing works: no shell, and an error that names what was tried", () => {
  const p = S.pickLocalShell({ override: "/opt/x/fish", shell: "/bin/zsh", path: "/a:/b", works: () => false });
  assert.equal(p.shell, "");
  assert.match(p.error, /^Coder found no working zsh or bash on this computer, so the command was not started\./);
  assert.match(p.error, /CODER_SHELL \(\/opt\/x\/fish: not a bash or a zsh\)/);
  assert.match(p.error, /\$SHELL \(\/bin\/zsh: it does not work\)/);
  assert.match(p.error, /then zsh and bash in \/a, \/b, \/bin, \/usr\/bin, \/usr\/local\/bin, \/opt\/homebrew\/bin\./);
  assert.match(p.error, /set CODER_SHELL to the full path of one that works\.$/);
  assert.match(S.pickLocalShell({ works: () => false }).error, /\$SHELL \(not set\)/);
});
test("SO6 what counts as a bash or a zsh, and which startup file goes with it", () => {
  assert.deepEqual(["/bin/zsh", "/bin/zsh-5.9", "/opt/homebrew/bin/bash", "/usr/bin/bash5", "/usr/bin/fish", "/bin/sh", "/bin/dash", "/my tools/zsh", ""].map(S.shellKind), ["zsh", "zsh", "bash", "bash", "", "", "", "", ""]);
  assert.equal(S.startupFileOf("/home/ana", "/opt/homebrew/bin/zsh", ""), "/home/ana/.zshrc");
  assert.equal(S.startupFileOf("/home/ana", "/bin/zsh-5.9", ""), "/home/ana/.zshrc");
  assert.equal(S.startupFileOf("/home/ana", "/opt/homebrew/bin/bash", ""), "/home/ana/.bashrc");
  // The snapshot is taken by the picked file itself, as an interactive shell (it reads that startup file).
  assert.match(S.snapshotTakeFor("/opt/homebrew/bin/zsh"), /shell-snapshot\.zsh" && '\/opt\/homebrew\/bin\/zsh' -i -c '\n/);
  assert.match(S.snapshotTakeFor("/opt/homebrew/bin/bash"), /shell-snapshot\.sh" && '\/opt\/homebrew\/bin\/bash' -i -c '\n/);
  assert.doesNotMatch(S.snapshotTakeFor("/opt/homebrew/bin/bash"), /&& bash -i/);
});

// ── SO7 ──────────────────────────────────────────────────────────────────────
test("SO7 a shell works when it is a file this user may run that runs a command and ends well", () => {
  const c = computer();
  try {
    assert.equal(S.shellWorks(c.shell("a", "zsh")), true);
    assert.equal(S.shellWorks(c.shell("a", "bash")), true);
    assert.equal(S.shellWorks(c.shell("b", "zsh", "noexec")), false, "not runnable");
    assert.equal(S.shellWorks(c.shell("c", "zsh", "fail")), false, "ends with code 3");
    assert.equal(S.shellWorks(c.shell("d", "zsh", "mute")), false, "ends well but ran nothing");
    assert.equal(S.shellWorks(join(c.top, "nope", "zsh")), false, "not there");
    assert.equal(S.shellWorks(c.dir("a")), false, "a folder");
    assert.equal(S.shellWorks("/bin/bash"), true);
    // A file that worked and was then replaced is tried again.
    const p = c.shell("e", "bash");
    assert.equal(S.shellWorks(p), true);
    c.shell("e", "bash", "fail");
    assert.equal(S.shellWorks(p), false);
  } finally { c.done(); }
});

// ── SO8-SO16: the real runner ────────────────────────────────────────────────
test("SO8 $SHELL a zsh: the command runs in that very file", async () => {
  const c = computer();
  try {
    const zsh = c.shell("a", "zsh");
    const r = await runOne(c, { env: { SHELL: zsh } });
    assert.equal(r.ran, zsh, r.out);
    assert.match(r.sent[0], /YOUR SHELL: your commands run in zsh/, "and Coder is told it writes for zsh");
  } finally { c.done(); }
});
test("SO9 $SHELL a bash by its path (not on the PATH, not a standard folder): that very file", async () => {
  const c = computer();
  try {
    const bash = c.shell("homebrew/bin", "bash");
    const r = await runOne(c, { env: { SHELL: bash } });
    assert.equal(r.ran, bash, r.out);
  } finally { c.done(); }
});
test("SO10 $SHELL is fish: the first WORKING zsh on the PATH, past one that can't be run and one that fails", async () => {
  const c = computer();
  try {
    const fish = c.shell("f", "fish");
    c.shell("b", "zsh", "noexec"); c.shell("c", "zsh", "fail");
    const zsh = c.shell("d", "zsh");
    c.shell("b", "bash");
    const r = await runOne(c, { env: { SHELL: fish, PATH: [c.dir("b"), c.dir("c"), c.dir("d"), process.env.PATH].join(":") } });
    assert.equal(r.ran, zsh, r.out);
    assert.doesNotMatch(readFileSync(c.log, "utf8"), /\/f\/fish\|/, "fish was never started");
  } finally { c.done(); }
});
test("SO11 $SHELL unset and no zsh: the first working bash, by its full path (a failing bash earlier on the PATH is passed over)", async () => {
  const c = computer();
  try {
    c.shell("c", "bash", "fail");
    const bash = c.shell("d", "bash");
    const r = await runOne(c, { env: { SHELL: "", PATH: [c.dir("c"), c.dir("d"), process.env.PATH].join(":") } });
    // (On a machine with a real zsh, that zsh comes first, as it should: the test is about bash only where there is none.)
    assert.equal(r.ran, hostZsh() || bash, "run by its path: by its bare name the failing one would have run. " + r.out);
  } finally { c.done(); }
});
test("SO12 $SHELL a zsh that does not work: auto-detection goes on to the next", async () => {
  const c = computer();
  try {
    const bad = c.shell("c", "zsh", "fail");
    const bash = c.shell("d", "bash");
    const r = await runOne(c, { env: { SHELL: bad, PATH: [c.dir("d"), process.env.PATH].join(":") } });
    assert.equal(r.ran, hostZsh() || bash, r.out);
  } finally { c.done(); }
});
test("SO13 CODER_SHELL set to the path of a bash: it wins over $SHELL (in the person's environment under either name, or the project's settings)", async () => {
  const c = computer();
  try {
    const zsh = c.shell("a", "zsh"), bash = c.shell("homebrew/bin", "bash");
    assert.equal((await runOne(c, { env: { SHELL: zsh }, vars: { CODER_SHELL: bash }, project: "local-so13a" })).ran, bash);
    assert.equal((await runOne(c, { env: { SHELL: bash, CLAUDE_CODE_SHELL: zsh }, project: "local-so13b" })).ran, zsh);
    mkdirSync(join(c.proj, ".claude"), { recursive: true });
    writeFileSync(join(c.proj, ".claude", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_SHELL: bash } }));
    assert.equal((await runOne(c, { env: { SHELL: zsh }, project: "local-so13c" })).ran, bash, "the project's own settings");
  } finally { c.done(); }
});
test("SO14 CODER_SHELL set to fish, to a path that is not there, or to a file that can't be run: $SHELL is used, and a note says so", async () => {
  const c = computer();
  try {
    const zsh = c.shell("a", "zsh"), fish = c.shell("f", "fish"), noexec = c.shell("b", "bash", "noexec");
    let n = 0;
    for (const o of ["fish", fish, join(c.top, "nope", "bash"), noexec]) {
      const r = await runOne(c, { env: { SHELL: zsh }, vars: { CODER_SHELL: o }, project: "local-so14" + n++ });
      assert.equal(r.ran, zsh, o + ": " + r.out);
      const note = (r.st.events || []).find((e) => e.type === "note" && /CODER_SHELL is set to/.test(e.text));
      assert.ok(note, "a note for " + o);
      assert.equal(note.text, "CODER_SHELL is set to " + o + ", which is not a working bash or zsh, so Coder runs commands in " + zsh + " instead.");
    }
    assert.doesNotMatch(readFileSync(c.log, "utf8"), /\/f\/fish\|/, "fish was never started");
  } finally { c.done(); }
});
test("SO15 no note when CODER_SHELL is used or not set", async () => {
  const c = computer();
  try {
    const zsh = c.shell("a", "zsh");
    for (const vars of [null, { CODER_SHELL: zsh }]) {
      const r = await runOne(c, { env: { SHELL: "/bin/bash" }, vars, project: "local-so15" + (vars ? "b" : "a") });
      assert.equal((r.st.events || []).filter((e) => e.type === "note" && /CODER_SHELL/.test(e.text)).length, 0);
    }
  } finally { c.done(); }
});
test("SO16 no working zsh or bash anywhere: the command is not started, and Coder is told what was tried", async () => {
  const c = computer();
  const places = S.SHELL_PLACES.splice(0);
  try {
    const fish = c.shell("f", "fish");
    c.shell("b", "zsh", "noexec"); c.shell("c", "bash", "fail");
    const path = [c.dir("b"), c.dir("c")].join(":");
    const r = await runOne(c, { env: { SHELL: fish, PATH: path }, vars: { CODER_SHELL: join(c.dir("c"), "bash") } });
    assert.equal(r.ran, "", "nothing ran");
    assert.match(r.out, /Coder found no working zsh or bash on this computer, so the command was not started\./);
    assert.ok(r.out.includes("CODER_SHELL (" + join(c.dir("c"), "bash") + ": it does not work)"), r.out);
    assert.ok(r.out.includes("$SHELL (" + fish + ": not a bash or a zsh)"), r.out);
    assert.ok(r.out.includes("then zsh and bash in " + c.dir("b") + ", " + c.dir("c") + "."), r.out);
    assert.equal(r.st.result.status, "done", "the turn still ends with Coder's answer");
  } finally { S.SHELL_PLACES.push(...places); c.done(); }
});

// ── SO17 ─────────────────────────────────────────────────────────────────────
test("SO17 the picked shell's own startup file is the one read: ~/.bashrc for bash, and the picked zsh is started as an interactive shell", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.home, ".bashrc"), "alias fromrc='echo FROM_BASHRC'\n");
    writeFileSync(join(c.home, ".zshrc"), "alias fromrc='echo FROM_ZSHRC'\n");
    const bash = c.shell("homebrew/bin", "bash");
    const r = await runOne(c, { env: { SHELL: bash }, command: "fromrc", project: "local-so17a" });
    assert.match(r.out, /FROM_BASHRC/, "the alias of ~/.bashrc works in the command");
    assert.ok(readFileSync(c.log, "utf8").split("\n").some((l) => l.startsWith(bash + "|-i -c")), "the snapshot was taken by that very bash, interactive");
    assert.ok(existsSync(join(c.home, ".cache", "coder", "shell-snapshot.sh")));
  } finally { c.done(); }
  const z = computer();
  try {
    const zsh = z.shell("a", "zsh");
    await runOne(z, { env: { SHELL: zsh }, project: "local-so17b" });
    assert.ok(readFileSync(z.log, "utf8").split("\n").some((l) => l.startsWith(zsh + "|-i -c")), "the snapshot was taken by that very zsh, interactive (a zsh reads ~/.zshrc then)");
    assert.ok(existsSync(join(z.home, ".cache", "coder", "shell-snapshot.zsh")), "into zsh's own snapshot file");
  } finally { z.done(); }
});

// ── SO18 ─────────────────────────────────────────────────────────────────────
test("SO18 Windows and the cloud path keep the line they had", () => {
  assert.ok(SERVER.includes('t.shell = shellOf(rawVars.CODER_SHELL || (LOCAL && LOCAL_ENV ? LOCAL_ENV.SHELL || "" : ""));'), "the old line is still what a cloud turn and Windows get");
  assert.ok(SERVER.includes('if (LOCAL && LOCAL_ENV && LOCAL.platform !== "win32") {\n      const pick = pickLocalShell('), "the new pick is a local chat's, off Windows");
  assert.ok(SERVER.includes('const localShell = !!(LOCAL && LOCAL_ENV && LOCAL.platform !== "win32");'));
});
