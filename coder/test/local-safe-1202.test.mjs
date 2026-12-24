// A LOCAL CHAT'S SAFETY AND SCHEDULE (2026-12-02; Claude Code's permission-modes.md, sandboxing.md and
// desktop-scheduled-tasks.md, for a session on the person's own computer):
//   SA  auto mode's checker in local chats, through the chat's own model route, told it judges the person's own computer;
//   SB  the optional sandbox (macOS Seatbelt, Linux bubblewrap): off unless turned on, its settings, rules, proxy and refusal;
//   SC  local scheduled tasks (the desktop app's scheduler) and the page's Scheduled on this computer.
// No paid model call: every model answer here is made up by the test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { createServer as httpServer } from "node:http";
import { connect } from "node:net";
import * as RUN from "../container/coder-local.mjs";
import * as SB from "../container/coder-local-sandbox.mjs";
import { checkerSystem, setCheckerLocal, defaultEnvironment } from "../container/coder-checker.mjs";

const require = createRequire(import.meta.url);
const SCH = require("../desktop/scheduled.js");
const PUBLIC = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const tmp = (n) => realpathSync(mkdtempSync(join(tmpdir(), n + "-")));

function computer({ settings = null, project = null } = {}) {
  const top = tmp("ls1202");
  const home = join(top, "home"), proj = join(top, "proj"), bin = join(top, "bin");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true }); mkdirSync(bin, { recursive: true });
  if (settings) writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify(settings));
  if (project) { mkdirSync(join(proj, ".coder"), { recursive: true }); writeFileSync(join(proj, ".coder", "settings.json"), JSON.stringify(project)); }
  return { top, home, proj, bin, done: () => rmSync(top, { recursive: true, force: true }) };
}
const baseEnv = () => ({ PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/wrong", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", GITHUB_TOKEN: "tok-should-go" });

/** A runner whose model gives `answer(req, n)` for each call; every request is kept. */
async function runner(c, answer, { path = "/usr/local/bin:/usr/bin:/bin" } = {}) {
  const sent = [];
  const send = async (req) => { sent.push(req); return answer(req, sent.length); };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: { PATH: path }, env: baseEnv(), platform: "linux" });
  return { r, sent };
}
async function turn(r, body) {
  const project = body.project || "local-sa1";
  const t = await r.call("POST", "/turn", { project, messages: [], rules: { allow: [] }, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 600 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
  return st;
}
const isChecker = (req) => Array.isArray(req.messages) && req.messages[0] && /safety checker of Coder's auto mode/.test(String(req.messages[0].content || ""));

// ── SA: AUTO MODE'S CHECKER ────────────────────────────────────────────────────────────────────────────────────────────
test("SA1 a local chat has auto mode's checker (LOCAL_ON), passed to the agent; it is no longer in LOCAL_OFF", () => {
  assert.equal(RUN.LOCAL_ON.checker, true);
  assert.equal("checker" in RUN.LOCAL_OFF, false);
  assert.match(readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8"), /createApp\(\{ \.\.\.LOCAL_OFF, \.\.\.LOCAL_ON,/);
});

test("SA2 the checker is told it judges actions on the owner's own computer, not a cloud machine", () => {
  setCheckerLocal(true);
  try {
    const s = checkerSystem({ workdir: "/Users/ana/proj" });
    assert.match(s, /in a folder on the owner's own computer/);
    assert.equal(s.includes("in its own cloud machine"), false);
    assert.equal(s.includes("sealed cloud machine"), false);
    assert.match(defaultEnvironment({ workdir: "/Users/ana/proj" }).join("\n"), /Trusted folder: \/Users\/ana\/proj, on the owner's own computer/);
  } finally { setCheckerLocal(false); }
  assert.match(checkerSystem({}), /in its own cloud machine/, "the cloud's words are unchanged");
});

test("SA3 in Auto, a local chat's file-changing command goes to the checker through the chat's model route: allowed runs, blocked doesn't", async () => {
  for (const verdict of ["allow", "block"]) {
    const c = computer();
    try {
      let checks = 0;
      const { r, sent } = await runner(c, (req) => {
        if (isChecker(req)) { checks++; return say(verdict === "allow" ? '{"decision":"allow"}' : '{"decision":"block","rule":"Irreversible Local Destruction","reason":"not asked"}'); }
        return sent.filter((x) => !isChecker(x)).length === 1 ? callTool("bash", { command: "touch made-" + verdict + ".txt" }) : say("Done.");
      });
      const st = await turn(r, { text: "make a file", mode: "auto", project: "local-sa3" + verdict[0] });
      assert.ok(st.result, "the turn ended");
      assert.equal(checks, 1, "one check, made with the same send as the chat's own calls");
      const req = sent.find(isChecker);
      assert.equal(req.effort, "low"); assert.deepEqual(req.tools, []);
      assert.match(String(req.messages[0].content), /on the owner's own computer/);
      assert.match(String(req.messages[1].content), /touch made-/);
      assert.equal(existsSync(join(c.proj, "made-" + verdict + ".txt")), verdict === "allow");
      if (verdict === "block") assert.ok(st.events.some((e) => /Blocked by the safety check/.test(String(e.output || e.text || ""))), "the block is shown");
      r.close();
    } finally { c.done(); }
  }
});

test("SA4 in Manual mode the checker is not asked (it is auto mode's)", async () => {
  const c = computer();
  try {
    const { r, sent } = await runner(c, (req) => (isChecker(req) ? say('{"decision":"allow"}') : sent.length === 1 ? callTool("bash", { command: "echo hi" }) : say("Done.")));
    await turn(r, { text: "hi", mode: "default", project: "local-sa4" });
    assert.equal(sent.filter(isChecker).length, 0);
    r.close();
  } finally { c.done(); }
});

// ── SB: THE SANDBOX ────────────────────────────────────────────────────────────────────────────────────────────────────
test("SB1 off by default; turned on by sandbox.enabled in a settings file; project files win for a single value, lists join", () => {
  const c = computer();
  try {
    assert.equal(SB.sandboxSettings({ home: c.home, folder: c.proj }).enabled, false, "off unless turned on");
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ sandbox: { enabled: true, filesystem: { allowWrite: ["~/.kube", "./out"], denyRead: ["~/.aws/credentials"] }, network: { allowedDomains: ["github.com"] }, credentials: { files: [{ path: "~/.ssh", mode: "deny" }], envVars: [{ name: "GITHUB_TOKEN", mode: "deny" }, { name: "NPM_TOKEN", mode: "mask" }] }, excludedCommands: ["docker compose *"] } }));
    mkdirSync(join(c.proj, ".coder"), { recursive: true });
    writeFileSync(join(c.proj, ".coder", "settings.local.json"), JSON.stringify({ sandbox: { filesystem: { allowWrite: ["./build", "/tmp/build"] }, network: { allowedDomains: ["*.npmjs.org"], deniedDomains: ["evil.npmjs.org"] } } }));
    const s = SB.sandboxSettings({ home: c.home, folder: c.proj });
    assert.equal(s.enabled, true);
    assert.deepEqual(s.allowWrite, [join(c.home, ".kube"), join(c.home, ".coder", "out"), join(c.proj, "build"), "/tmp/build"], "~/ is home; a relative path is from its own file's place");
    assert.deepEqual(s.denyRead, [join(c.home, ".aws", "credentials"), join(c.home, ".ssh")], "credentials.files deny entries are read denies");
    assert.deepEqual(s.denyEnv, ["GITHUB_TOKEN"], "only deny entries (mask is not done)");
    assert.deepEqual(s.allowedDomains, ["github.com", "*.npmjs.org"]);
    assert.deepEqual(s.excludedCommands, ["docker compose *"]);
    writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ sandbox: { enabled: false } }));
    // (2026-12-05: a project's shared file turns it off only once the folder's settings are trusted; until then it can only
    // tighten. The whole of this is test/sandbox-config-1205.test.mjs.)
    assert.equal(SB.sandboxSettings({ home: c.home, folder: c.proj, trust: true }).enabled, false, "the project's settings turn it off for the project");
    assert.equal(SB.sandboxSettings({ home: c.home, folder: c.proj }).enabled, true, "not while its settings are untrusted");
  } finally { c.done(); }
});

test("SB2 excludedCommands, protected paths, read rules (the narrower path wins) and allowed hosts", () => {
  assert.equal(SB.excluded("docker compose up -d", ["docker compose *"]), true);
  assert.equal(SB.excluded("docker compose", ["docker compose *"]), true);
  assert.equal(SB.excluded("docker run x", ["docker compose *"]), false);
  assert.equal(SB.excluded("npm test", ["npm test"]), true);
  const p = SB.protectedPaths("/Users/ana/proj", "/Users/ana");
  for (const x of ["/Users/ana/proj/.coder/settings.json", "/Users/ana/proj/.mcp.json", "/Users/ana/.coder/settings.json", "/Users/ana/proj/.bashrc", "/Users/ana/proj/.git/hooks", "/Users/ana/proj/.git/config", "/Users/ana/.coder", "/Users/ana/.coder.json", "/Users/ana/.coder"]) assert.ok(p.includes(x), x);
  assert.equal(p.includes("/Users/ana/.bashrc"), false, "shell startup files: in the working folder only");
  const rr = SB.readRules({ denyRead: ["/Users/ana", "/Users/ana/proj/.env"], allowRead: ["/Users/ana/proj"] });
  assert.deepEqual(rr.map((r) => (r.deny ? "-" : "+") + r.p), ["-/Users/ana", "+/Users/ana/proj", "-/Users/ana/proj/.env"]);
  const cfg = { allowedDomains: ["github.com", "*.npmjs.org", "127.0.0.1:8080"], deniedDomains: ["evil.npmjs.org"] };
  assert.equal(SB.hostAllowed("github.com", 443, cfg), true);
  assert.equal(SB.hostAllowed("api.github.com", 443, cfg), false, "no wildcard, no subdomain");
  assert.equal(SB.hostAllowed("registry.npmjs.org", 443, cfg), true);
  assert.equal(SB.hostAllowed("evil.npmjs.org", 443, cfg), false, "deniedDomains wins over a wider wildcard");
  assert.equal(SB.hostAllowed("127.0.0.1", 8080, cfg), true);
  assert.equal(SB.hostAllowed("127.0.0.1", 9090, cfg), false);
  assert.equal(SB.hostAllowed("example.com", 443, { allowedDomains: [], deniedDomains: [] }), false, "allowed domains start empty");
});

test("SB3 the Seatbelt profile (macOS) and bubblewrap's arguments (Linux): writes only to the writable folders, protected paths and denies kept, no network", () => {
  const cfg = { ...SB.sandboxSettings({ home: "/nohome", folder: "/noproj", read: () => null }), enabled: true, allowWrite: ["/Users/ana/.kube"], denyWrite: ["/Users/ana/proj/secret"], denyRead: ["/Users/ana/.ssh"], allowRead: [] };
  const prof = SB.seatbeltProfile(cfg, { folder: "/Users/ana/proj", home: "/Users/ana", tmp: "/tmp/coder-sandbox-501" });
  assert.match(prof, /^\(version 1\)\n\(allow default\)\n\(deny file-write\*\)/);
  assert.match(prof, /\(allow file-write\* \(subpath "\/Users\/ana\/proj"\) \(subpath "\/tmp\/coder-sandbox-501"\) \(subpath "\/Users\/ana\/.kube"\)/);
  assert.match(prof, /\(deny file-write\* [^\n]*\(subpath "\/Users\/ana\/proj\/.coder\/settings.json"\)[^\n]*\(subpath "\/Users\/ana\/proj\/secret"\)/);
  assert.match(prof, /\(deny file-read\* \(subpath "\/Users\/ana\/.ssh"\)\)/);
  assert.match(prof, /\(deny network\*\)/);
  assert.equal(/localhost/.test(prof), false, "no allowed domains: no bridge, no route out");
  assert.match(SB.seatbeltProfile(cfg, { folder: "/p", home: "/h", tmp: "/t", socket: "/t/p/p-1.s" }), /\(allow network\* \(remote unix-socket \(path-literal "\/t\/p\/p-1.s"\)\)\)/);
  const exists = (p) => ["/Users/ana/proj", "/tmp/coder-sandbox-501", "/Users/ana/.ssh", "/Users/ana/proj/.coder/settings.json", "/Users/ana/.coder"].includes(p);
  const a = SB.bwrapArgs(cfg, { folder: "/Users/ana/proj", home: "/Users/ana", tmp: "/tmp/coder-sandbox-501", exists, isDir: (p) => p.endsWith(".ssh") });
  const s = a.join(" ");
  assert.ok(s.startsWith("--die-with-parent --unshare-net"), "its own network namespace: no route out");
  // (2026-12-05: its own user namespace too, closed to more of them; and the mounts in order, parents before what is in them.)
  assert.match(s, /--unshare-user --disable-userns --ro-bind \/ \/ --dev \/dev --proc \/proc --bind \/Users\/ana\/proj \/Users\/ana\/proj /);
  assert.match(s, / --bind \/tmp\/coder-sandbox-501 \/tmp\/coder-sandbox-501/);
  assert.match(s, /--ro-bind \/dev\/null \/Users\/ana\/proj\/\.bashrc/, "a protected file that does not exist yet is held by a placeholder");
  assert.match(s, /--ro-bind \/Users\/ana\/proj\/.coder\/settings.json \/Users\/ana\/proj\/.coder\/settings.json/);
  assert.match(s, /--ro-bind \/Users\/ana\/.coder \/Users\/ana\/.coder/);
  assert.match(s, /--tmpfs \/Users\/ana\/.ssh/, "a denied folder is hidden");
  assert.equal(s.includes(".kube"), false, "an allowWrite path that doesn't exist is skipped");
  assert.match(SB.bwrapArgs({ ...cfg, fsDisabled: true }, { folder: "/p", home: "/h", tmp: "/t", exists }).join(" "), /--unshare-net[^]*--bind \/ \//, "filesystem.disabled keeps network isolation");
});

test("SB4 where it can run: Seatbelt on macOS, the first bwrap on PATH on Linux, nothing on Windows; failIfUnavailable refuses the command", async () => {
  assert.deepEqual(SB.sandboxKind({ platform: "darwin", exists: (p) => p === "/usr/bin/sandbox-exec" }), { kind: "seatbelt", bin: "/usr/bin/sandbox-exec" });
  assert.deepEqual(SB.sandboxKind({ platform: "linux", env: { PATH: "/a:/b" }, exists: (p) => p === "/b/bwrap" }), { kind: "bwrap", bin: "/b/bwrap" });
  assert.equal(SB.sandboxKind({ platform: "linux", env: { PATH: "/a" }, exists: () => false }).kind, null);
  assert.equal(SB.sandboxKind({ platform: "win32" }).kind, null);
  const read = (cfg) => (f) => (f.endsWith(join(".coder", "settings.json")) && f.includes("home") ? { sandbox: cfg } : null);
  const box = (cfg) => SB.makeLocalSandbox({ folder: "/proj", home: "/home/x", platform: "linux", env: { PATH: "/none" }, read: read(cfg), exists: () => false });
  assert.deepEqual(await box({}).wrap("ls"), { sandboxed: false, why: "off", detail: "" }, "off: runs as before");
  const un = await box({ enabled: true }).wrap("ls");
  assert.equal(un.sandboxed, false); assert.equal(un.why, "unavailable"); assert.match(un.detail, /bubblewrap/, "can't sandbox: runs without it, as Claude Code does by default");
  assert.match((await box({ enabled: true, failIfUnavailable: true }).wrap("ls")).refused, /not started/);
  assert.equal((await box({ enabled: true, excludedCommands: ["ls*"] }).wrap("ls -la")).why, "excluded");
  const mac = await SB.makeLocalSandbox({ folder: "/proj", home: "/home/x", platform: "darwin", env: { PATH: "/none", GITHUB_TOKEN: "t", HTTPS_PROXY: "http://x" }, read: read({ enabled: true, credentials: { envVars: [{ name: "GITHUB_TOKEN", mode: "deny" }] } }), exists: (p) => p === "/usr/bin/sandbox-exec" }).wrap("echo hi");
  assert.equal(mac.sandboxed, true);
  const b = mac.build("echo hi", { PATH: "/bin", GITHUB_TOKEN: "t", HTTPS_PROXY: "http://x" });
  assert.equal(b.file, "/usr/bin/sandbox-exec"); assert.equal(b.args[0], "-p"); assert.deepEqual(b.args.slice(2), ["bash", "-c", "echo hi"]);
  assert.equal(b.env.GITHUB_TOKEN, undefined, "a denied credential variable is unset"); assert.equal(b.env.HTTPS_PROXY, undefined);
  assert.equal(b.env.CODER_SANDBOX, "1"); assert.match(b.env.TMPDIR, /coder-sandbox-/, "TMPDIR is the per-user temp folder");
});

test("SB5 the proxy, on a Unix socket only: an allowed host goes through, another is refused with 403", async () => {
  const site = httpServer((q, s) => { s.end("hello from " + q.url); });
  await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
  const port = site.address().port;
  const dir = tmp("sbproxy");
  const px = SB.startProxy({ allowedDomains: ["127.0.0.1:" + port], deniedDomains: [] }, { dir });
  await px.ready;
  const ask = (head) => new Promise((ok) => { const s = connect(px.socket); let out = ""; s.on("data", (d) => { out += d; }); s.on("end", () => ok(out)); s.on("error", () => ok(out)); s.write(head); setTimeout(() => s.end(), 400); });
  try {
    assert.match(await ask("GET http://127.0.0.1:" + port + "/x HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n"), /hello from \/x/);
    assert.match(await ask("CONNECT example.com:443 HTTP/1.1\r\nHost: example.com\r\n\r\n"), /^HTTP\/1.1 403[^]*blocked by the sandbox's network allowlist/);
    assert.match(await ask("GET http://127.0.0.1:" + (port + 1) + "/ HTTP/1.1\r\n\r\n"), /^HTTP\/1.1 403/, "another port of an allowed address");
  } finally { px.close(); site.close(); rmSync(dir, { recursive: true, force: true }); }
  assert.match(SB.bridgeLines("/node", "/t/p.s"), /HTTPS_PROXY="http:\/\/127\.0\.0\.1:\$__port"/);
});

test("SB6 a local chat's command runs inside the sandbox when it is on (bubblewrap's arguments, then the command), and not when it is off", async () => {
  const c = computer({ settings: { sandbox: { enabled: true, credentials: { envVars: [{ name: "GITHUB_TOKEN", mode: "deny" }] } } } });
  try {
    // A stand-in bwrap first on PATH: it records its arguments and runs what follows "--".
    const rec = join(c.top, "bwrap-args.txt");
    writeFileSync(join(c.bin, "bwrap"), "#!/bin/bash\nprintf '%s\\n' \"$@\" > " + JSON.stringify(rec) + "\nwhile [ $# -gt 0 ] && [ \"$1\" != \"--\" ]; do shift; done; [ $# -gt 0 ] || exit 0; shift; exec \"$@\"\n");
    chmodSync(join(c.bin, "bwrap"), 0o755);
    const { r } = await runner(c, (req, n) => (n === 1 ? callTool("bash", { command: "echo inside=$CODER_SANDBOX token=${GITHUB_TOKEN:-none}" }) : say("Done.")), { path: c.bin + ":/usr/bin:/bin" });
    const st = await turn(r, { text: "run it", mode: "bypassPermissions", allowBypass: true, project: "local-sb6" });
    const out = st.events.filter((e) => e.type === "result").map((e) => String(e.output || "")).join("\n");
    assert.match(out, /inside=1 token=none/, out);
    const args = readFileSync(rec, "utf8").split("\n");
    assert.ok(args.includes("--unshare-net") && args.includes("--ro-bind"), "bubblewrap was used");
    assert.ok(args.join(" ").includes("--bind " + c.proj + " " + c.proj), "the working folder is writable");
    r.close();
    // Off: the stand-in is never run.
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ sandbox: { enabled: false } }));
    rmSync(rec);
    const { r: r2 } = await runner(c, (req, n) => (n === 1 ? callTool("bash", { command: "echo outside=${CODER_SANDBOX:-no}" }) : say("Done.")), { path: c.bin + ":/usr/bin:/bin" });
    const st2 = await turn(r2, { text: "run it", mode: "bypassPermissions", allowBypass: true, project: "local-sb6b" });
    assert.match(st2.events.filter((e) => e.type === "result").map((e) => String(e.output || "")).join("\n"), /outside=no/);
    assert.equal(existsSync(rec), false);
    r2.close();
  } finally { c.done(); }
});

test("SB7 failIfUnavailable with no sandbox on this computer: the command is not started, and said so", async () => {
  const c = computer({ settings: { sandbox: { enabled: true, failIfUnavailable: true } } });
  try {
    const { r } = await runner(c, (req, n) => (n === 1 ? callTool("bash", { command: "touch should-not-exist" }) : say("Done.")), { path: "/nonexistent-dir:/usr/bin:/bin" });
    const st = await turn(r, { text: "run it", mode: "bypassPermissions", allowBypass: true, project: "local-sb7" });
    r.close();
    if (existsSync("/usr/bin/bwrap") || existsSync("/bin/bwrap")) return; // (a machine with bubblewrap installed would sandbox it)
    assert.equal(existsSync(join(c.proj, "should-not-exist")), false);
    assert.ok(st.events.some((e) => /Sandbox is required[^]*not started/.test(String(e.output || ""))));
  } finally { c.done(); }
});

test("SB8 the runner's hook: only the AI's own commands, not hooks or Coder's own tools", () => {
  // (2026-12-05: a PowerShell command goes inside the sandbox too, as the reference app's "the limits apply to Bash,
  // PowerShell, and Monitor commands"; only one started with no shell, on Windows where nothing is sandboxed, stays out.)
  // (And not the person's own ! command, `own`: sandbox-flows-1205.test.mjs SF1.)
  assert.match(SERVER, /if \(LOCAL_SANDBOX && !tool && !hook && !direct && !own\)/);
  assert.match(SERVER, /typeof boxed === "function" \? \(\(\) => \{ const b = boxed\(command, env\)/);
});

// ── SC: LOCAL SCHEDULED TASKS ──────────────────────────────────────────────────────────────────────────────────────────
test("SC1 names, schedules and cron: kebab-case names, the six options, local time, numbers only, Sunday is 0, at most hourly in forms", () => {
  assert.equal(SCH.kebab("Daily Code Review!"), "daily-code-review");
  assert.deepEqual(SCH.checkSchedule({ kind: "daily", time: "9:05" }), { schedule: { kind: "daily", time: "09:05" } });
  assert.equal(SCH.cronOf({ kind: "weekdays", time: "09:00" }), "0 9 * * 1-5");
  assert.equal(SCH.cronOf({ kind: "weekly", time: "17:30", day: 5 }), "30 17 * * 5");
  assert.equal(SCH.cronOf({ kind: "hourly" }), "0 * * * *");
  assert.equal(SCH.cronOf({ kind: "manual" }), "");
  assert.match(SCH.checkSchedule({ kind: "custom", cron: "0 9 * * 7" }).error, /Sunday is 0/);
  assert.match(SCH.checkSchedule({ kind: "custom", cron: "0 9 * * MON" }).error, /numbers/);
  assert.match(SCH.checkSchedule({ kind: "custom", cron: "*/30 * * * *" }).error, /once an hour/);
  assert.equal(SCH.checkSchedule({ kind: "custom", cron: "*/30 * * * *" }, { fromForm: false }).schedule.cron, "*/30 * * * *", "set another way, it isn't held to the hourly limit");
  const from = new Date(2026, 11, 2, 8, 0).getTime();
  assert.equal(SCH.nextCron("0 9 * * *", from), new Date(2026, 11, 2, 9, 0).getTime(), "evaluated in local time");
  assert.equal(new Date(SCH.nextCron("0 9 * * 1-5", new Date(2026, 11, 5, 10, 0).getTime())).getDay(), 1, "Weekdays skips Saturday and Sunday");
  assert.equal(SCH.jitterMs("a-task"), SCH.jitterMs("a-task"), "the same offset each time");
  assert.ok(SCH.jitterMs("a-task") < SCH.JITTER_MAX_MS);
});

function sched({ at, ...more } = {}) {
  const d = tmp("sch"), home = join(d, "home"), folder = join(d, "proj");
  mkdirSync(folder, { recursive: true });
  const clock = { t: at || new Date(2026, 11, 2, 8, 0).getTime() };
  const runs = [], notes = [];
  const s = SCH.makeScheduled({ dataFile: join(d, "data", "scheduled-tasks.json"), home, now: () => clock.t, deliver: (r) => { runs.push(r); return true; }, notify: (t, b) => notes.push(t + ": " + b), ...more });
  return { d, home, folder, clock, runs, notes, s, done: () => rmSync(d, { recursive: true, force: true }) };
}

test("SC2 a task is kept as ~/.coder/scheduled-tasks/<name>/SKILL.md (name, description, the prompt as its body); edits on disk apply on the next run", () => {
  const x = sched();
  try {
    const r = x.s.create({ name: "Morning Review", description: "Review yesterday", prompt: "Only review today's commits.", folder: x.folder, schedule: { kind: "manual" }, mode: "acceptEdits" });
    assert.equal(r.ok, true, JSON.stringify(r));
    const f = join(x.home, ".coder", "scheduled-tasks", "morning-review", "SKILL.md");
    assert.equal(readFileSync(f, "utf8"), '---\nname: "morning-review"\ndescription: "Review yesterday"\n---\n\nOnly review today\'s commits.\n');
    assert.match(x.s.create({ name: "morning review", prompt: "x", folder: x.folder, schedule: { kind: "manual" } }).error, /already exists/);
    assert.match(x.s.create({ name: "y", prompt: "x", folder: "", schedule: { kind: "manual" } }).error, /folder/);
    writeFileSync(f, '---\nname: "morning-review"\ndescription: "Review yesterday"\n---\n\nEdited on disk.\n');
    assert.equal(x.s.runNow("morning-review").ok, true);
    assert.equal(x.runs[0].prompt, "Edited on disk.");
    assert.equal(x.runs[0].mode, "acceptEdits"); assert.equal(x.runs[0].folder, x.folder);
    // A new scheduler (the app restarted) reads the same list.
    const again = SCH.makeScheduled({ dataFile: join(x.d, "data", "scheduled-tasks.json"), home: x.home });
    assert.equal(again.list()[0].name, "morning-review");
    // Delete: off the list, its folder stays on disk, its chats are given back to be archived.
    assert.equal(x.s.started(x.runs[0].id, "loc-chat1"), true);
    const del = x.s.remove("morning-review");
    assert.deepEqual(del.chats, ["loc-chat1"]);
    assert.equal(existsSync(f), true, "the SKILL.md folder stays");
    assert.equal(x.s.list().length, 0);
  } finally { x.done(); }
});

test("SC3 due runs start at the scheduled time plus the task's fixed delay, checked every minute; Manual never runs on its own", () => {
  const x = sched();
  try {
    x.s.create({ name: "daily", prompt: "p", folder: x.folder, schedule: { kind: "daily", time: "09:00" } });
    x.s.create({ name: "by-hand", prompt: "p", folder: x.folder, schedule: { kind: "manual" } });
    const nine = new Date(2026, 11, 2, 9, 0).getTime(), j = SCH.jitterMs("daily");
    assert.equal(x.s.get("daily").nextRunAt, nine + j);
    x.clock.t = nine + j - 1000; x.s.tick();
    assert.equal(x.runs.length, 0, "not before its delay");
    x.clock.t = nine + j + 30_000; x.s.tick();
    assert.equal(x.runs.length, 1); assert.equal(x.runs[0].name, "daily"); assert.equal(x.runs[0].catchUp, false);
    x.clock.t += 60_000; x.s.tick();
    assert.equal(x.runs.length, 1, "once per scheduled time");
    x.clock.t += 3 * 86_400_000; // (the app open the whole time would have run them; here we skip ahead as if the computer slept)
    assert.equal(x.runs.filter((r) => r.name === "by-hand").length, 0);
  } finally { x.done(); }
});

test("SC4 missed runs: at start or wake, exactly one catch-up run for the latest missed time in the last 7 days, older ones discarded, a notification shown", () => {
  const x = sched();
  try {
    x.s.create({ name: "daily", prompt: "p", folder: x.folder, schedule: { kind: "daily", time: "09:00" } });
    x.clock.t = new Date(2026, 11, 8, 23, 0).getTime(); // six days later, at 11pm
    x.s.woke();
    assert.equal(x.runs.length, 1, "one run, not six");
    assert.equal(x.runs[0].catchUp, true);
    assert.equal(x.runs[0].scheduledFor, new Date(2026, 11, 8, 9, 0).getTime(), "the most recently missed time");
    assert.equal(x.notes.length, 1); assert.match(x.notes[0], /^Catch-up run started/);
    const h = x.s.get("daily").history;
    assert.equal(h.filter((e) => e.status === "skipped" && /asleep/.test(e.why)).length, 6, "the older ones, each noted as skipped");
    // Beyond seven days nothing is caught up from before then.
    const y = sched();
    try {
      y.s.create({ name: "weekly", prompt: "p", folder: y.folder, schedule: { kind: "weekly", time: "09:00", day: 3 } });
      y.clock.t += 30 * 86_400_000; y.s.woke();
      assert.equal(y.runs.length, 1);
      assert.ok(y.clock.t - y.runs[0].scheduledFor <= 7 * 86_400_000);
    } finally { y.done(); }
  } finally { x.done(); }
});

test("SC5 skipped with a reason: the previous run still in progress, other scheduled tasks already running, the app's page not ready", () => {
  const x = sched();
  try {
    for (const n of ["a", "b", "c", "d"]) x.s.create({ name: n, prompt: "p", folder: x.folder, schedule: { kind: "manual" } });
    assert.equal(x.s.runNow("a").ok, true);
    assert.equal(x.s.runNow("a").skipped, SCH.SKIP_WHY.busy);
    x.s.runNow("b"); x.s.runNow("c");
    assert.equal(x.s.runNow("d").skipped, SCH.SKIP_WHY.full);
    assert.equal(x.s.get("d").history[0].why, "Other scheduled tasks were already running");
    // The run's chat ended its turn: the task may run again.
    x.s.started(x.runs[0].id, "loc-a1"); assert.equal(x.s.ended("loc-a1"), true);
    assert.equal(x.s.runNow("a").ok, true);
    const z = sched({ deliver: () => false });
    try { z.s.create({ name: "e", prompt: "p", folder: z.folder, schedule: { kind: "manual" } }); assert.equal(z.s.runNow("e").skipped, SCH.SKIP_WHY.page); } finally { z.done(); }
  } finally { x.done(); }
});

test("SC6 Paused tasks don't run and resume from now; a one-time task disables itself after it fires; untrusted folders are refused", () => {
  const x = sched();
  try {
    x.s.create({ name: "hourly", prompt: "p", folder: x.folder, schedule: { kind: "hourly" } });
    x.s.setEnabled("hourly", false);
    x.clock.t += 5 * 3_600_000; x.s.tick();
    assert.equal(x.runs.length, 0);
    x.s.setEnabled("hourly", true); x.s.tick();
    assert.equal(x.runs.length, 0, "what was missed while paused is not caught up");
    const at = x.clock.t + 3_600_000;
    x.s.create({ name: "once", prompt: "p", folder: x.folder, schedule: { kind: "once", at } });
    x.clock.t = at + SCH.jitterMs("once") + 1000; x.s.tick();
    assert.equal(x.runs.filter((r) => r.name === "once").length, 1);
    assert.equal(x.s.get("once").enabled, false); assert.equal(x.s.get("once").ended, "ran once");
  } finally { x.done(); }
  const y = sched({ isTrusted: () => false });
  try { assert.match(y.s.create({ name: "t", prompt: "p", folder: y.folder, schedule: { kind: "manual" } }).error, /Trust/); } finally { y.done(); }
});

test("SC7 the app: the page's bridge, the every-minute check started when the page is ready, again on wake, runs only to gofarther.dev's page", () => {
  for (const k of ["list:", "create:", "edit:", "setEnabled:", "remove:", "runNow:", "started:", "failed:", "ended:", "ready:", "onRun:"]) assert.ok(PRELOAD.includes(k), k);
  assert.match(MAIN, /ipcMain\.handle\("sched:ready", allowed\(\(\) => \{ sc\(\)\.start\(\); return true; \}\)\)/);
  assert.match(MAIN, /powerMonitor\.on\("resume", \(\) => \{ if \(sched\) sched\.woke\(\); \}\)/);
  assert.match(MAIN, /deliver: \(run\) => \{ if \(!schedPage\(\)\) return false;/);
  assert.match(MAIN, /isTrusted: \(f\) => fold\(\)\.isTrusted\(f\)/);
});

test("SC8 the page: Scheduled on this computer (list, Run now, Active, Edit, Delete, History, the six schedule options), each run a new local chat with its mode and model", () => {
  assert.match(PUBLIC, /async function showLocalSchedule\(opts\)/);
  assert.match(PUBLIC, /const LSC_KINDS = \[\['hourly', 'Hourly'\], \['daily', 'Daily'\], \['weekdays', 'Weekdays'\], \['weekly', 'Weekly'\], \['manual', 'Manual'\], \['custom', "Custom"\]\]/); // (A GitHub event starts cloud tasks only since 2026-12-24. Before: GitHub event back 2026-12-10, gh-auto-1210)
  for (const k of ["data-lsc-run", "data-lsc-on", "data-lsc-edit", "data-lsc-del", "data-lsc-chat", "cdLscOpen"]) assert.ok(PUBLIC.includes(k), k);
  // (Since 2026-12-04 the run's chat is made and started in the background, not opened: livefix-page-1204.)
  assert.match(PUBLIC, /function runScheduled\(run\)[^]*where: 'local', folder: run\.folder,[^]*keepChatPlan\(chat, run\.mode === 'plan'\);[^]*devSet\(SCHED_MODE_KEY \+ chat,[^]*DESKTOP_SCHED\.started\(\{ id: run\.id, chat \}\);[^]*const o = \{ text: run\.prompt,[^]*await ltBgTurn\(chat, o\)[^]*watchScheduled\(run, chat\);/);
  assert.match(PUBLIC, /if \(p\) schedOver\(p\.id, why\);/);
  const block = PUBLIC.slice(PUBLIC.indexOf("SCHEDULED TASKS ON THIS COMPUTER"), PUBLIC.indexOf("function showSchedule()"));
  // (Nothing a user sees names the reference product: the owner's rule of 2026-11-30.)
  const shown = block.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.equal(/Claude|Anthropic/.test(shown), false);
});
