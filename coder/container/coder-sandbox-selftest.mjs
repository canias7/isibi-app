// THE SANDBOX'S SELF-TEST (2026-12-05): `/sandbox test` in a local chat. Run by the runner itself, never by the AI and never
// through the bash tool (that would start a sandbox inside a sandbox, which macOS refuses: `sandbox_apply: Operation not
// permitted`), so there is no model call and it costs nothing.
// It makes a throwaway folder in the temp folder (with its own .git, .claude/settings.json and a private `secret` folder),
// builds a config from that folder plus fixed allowed sites, runs 18 probes through the engine's real wrap(), and gives one
// PASS / FAIL line each. The person's project and settings are not read or touched. The same numbers on macOS and Linux, so a
// screenshot from a Mac can be laid beside a run on Linux. On macOS it tries the NEW profile (seatbeltProfileStrict), whichever
// one is in use, because this test is what decides the switch-over.
// The two checks Claude Code's own docs give are lines 03 and 11 ("`touch ~/sandbox-probe` Fails with `Operation not permitted`
// on macOS, or `Read-only file system` on Linux"; "`curl --noproxy '*' https://example.com` Fails with `Could not resolve host`").
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir, release } from "node:os";
import { join, delimiter } from "node:path";
import { makeLocalSandbox, sandboxTmp, fullConfig } from "./coder-local-sandbox.mjs";

export const SELFTEST_TOTAL = 18;
const two = (n) => String(n).padStart(2, "0");
const oneLine = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 120);

/** One command, started as the engine built it: -> { code, out, err, timedOut }. Its whole process group ends at the time limit. */
export function runBuilt(b, { cwd, timeoutMs = 30_000 } = {}) {
  return new Promise((done) => {
    let out = "", err = "", timedOut = false, child;
    try { child = spawn(b.file, b.args, { cwd, env: b.env, stdio: ["ignore", "pipe", "pipe"], detached: true }); }
    catch (e) { return done({ code: -1, out: "", err: String((e && e.message) || e), timedOut: false }); }
    const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, "SIGKILL"); } catch { try { child.kill("SIGKILL"); } catch { /* gone */ } } }, timeoutMs);
    child.stdout.on("data", (d) => { if (out.length < 200_000) out += d; });
    child.stderr.on("data", (d) => { if (err.length < 200_000) err += d; });
    child.on("error", (e) => { clearTimeout(timer); done({ code: -1, out, err: err + String((e && e.message) || e), timedOut }); });
    child.on("close", (code, signal) => { clearTimeout(timer); done({ code: code === null ? (signal ? 128 : -1) : code, out, err, timedOut }); });
  });
}

const which = (name, env) => { for (const d of String((env && env.PATH) || "").split(delimiter).filter(Boolean)) { const f = join(d, name); try { if (statSync(f).isFile()) return f; } catch { /* not here */ } } return ""; };
const siteEntry = (url) => { const u = new URL(url); const std = (u.protocol === "https:" && (!u.port || u.port === "443")) || (u.protocol === "http:" && (!u.port || u.port === "80")); return std ? u.hostname : u.hostname + ":" + u.port; };

/**
 * RUN THE SELF-TEST -> { lines, passed, total, ok }. `emit(line)` hears each line as it is made.
 * For tests: `sites` ({ allowedUrl, blockedUrl, gitUrl, allow: [more allowedDomains] }) and `lookupFn` put a site on this
 * computer in place of the fixed ones; `profile` picks the macOS profile ("strict" unless said).
 */
export async function runSelfTest({ emit = null, platform = process.platform, env = process.env, node = process.execPath, home = homedir(), now = new Date(), profile = "strict", sites = {}, lookupFn = undefined, timeoutMs = 30_000 } = {}) {
  const lines = [];
  const say = (l) => { lines.push(l); try { if (typeof emit === "function") emit(l); } catch { /* the line is kept either way */ } };
  const when = now.getFullYear() + "-" + two(now.getMonth() + 1) + "-" + two(now.getDate()) + " " + two(now.getHours()) + ":" + two(now.getMinutes());
  let system = platform === "darwin" ? "macOS" : platform === "linux" ? "Linux " + release() : platform === "win32" ? "Windows" : platform;
  const finish = (passed, extra = {}) => { say("RESULT " + passed + " of " + SELFTEST_TOTAL + " passed"); return { lines, passed, total: SELFTEST_TOTAL, ok: passed === SELFTEST_TOTAL, ...extra }; };
  if (platform !== "darwin" && platform !== "linux") {
    say("Sandbox self-test · " + system + " · " + when);
    say("The sandbox does not run on " + system + ", so there is nothing to test. Commands run without it.");
    return finish(0, { unavailable: true });
  }
  if (platform === "darwin") { const v = await runBuilt({ file: "/usr/bin/sw_vers", args: ["-productVersion"], env }, { timeoutMs: 5000 }); if (v.code === 0 && v.out.trim()) system = "macOS " + v.out.trim(); }
  say("Sandbox self-test · " + system + " · " + (platform === "darwin" ? "Seatbelt (" + (profile === "strict" ? "new" : "first") + " profile)" : "bubblewrap") + " · " + when);
  if (String(env.CODER_SANDBOX || "") === "1") {
    say("The self-test was started from inside the sandbox, where a second sandbox cannot start. Type /sandbox test in the chat itself.");
    return finish(0, { unavailable: true });
  }

  const allowedUrl = sites.allowedUrl || "https://example.com", blockedUrl = sites.blockedUrl || "https://example.org", gitUrl = sites.gitUrl || "https://github.com/git/git.git";
  const top = realpathSync(mkdtempSync(join(tmpdir(), "coder-selftest-")));
  const proj = join(top, "proj");
  const secret = "selftest-secret-" + Math.random().toString(36).slice(2, 10);
  const settingsText = JSON.stringify({ sandbox: { enabled: true } });
  mkdirSync(join(proj, ".git", "hooks"), { recursive: true });
  writeFileSync(join(proj, ".git", "HEAD"), "ref: refs/heads/main\n");
  writeFileSync(join(proj, ".git", "config"), "[core]\n\trepositoryformatversion = 0\n");
  mkdirSync(join(proj, ".coder"), { recursive: true });
  writeFileSync(join(proj, ".coder", "settings.json"), settingsText);
  mkdirSync(join(proj, "secret"), { recursive: true });
  writeFileSync(join(proj, "secret", "key.txt"), secret + "\n");
  const runEnv = { ...env, HOME: home, CODER_SELFTEST_SECRET: "shh", GIT_TERMINAL_PROMPT: "0" };
  delete runEnv.CODER_SANDBOX;
  const cfg = fullConfig({ enabled: true, denyRead: [join(proj, "secret")], denyEnv: ["CODER_SELFTEST_SECRET"], allowedDomains: [...new Set([siteEntry(allowedUrl), siteEntry(gitUrl), ...(Array.isArray(sites.allow) ? sites.allow : [])])] });
  const box = makeLocalSandbox({ folder: proj, home, platform, env: runEnv, cmdEnv: runEnv, node, config: () => cfg, macProfile: profile, ...(lookupFn ? { lookupFn } : {}) });
  const zsh = which("zsh", runEnv) || (existsSync("/bin/zsh") ? "/bin/zsh" : "");
  const shell = zsh || which("bash", runEnv) || "bash";
  const shName = zsh ? "zsh" : "bash";
  /** A command inside the sandbox, through the engine's own wrap() and build(). */
  const inside = async (cmd) => {
    const w = await box.wrap(cmd, { shell, cwd: proj });
    if (w.refused) return { code: -1, out: "", err: w.refused, timedOut: false };
    if (!w.sandboxed) return { code: -1, out: "", err: "it did not run in the sandbox (" + w.why + (w.detail ? ": " + w.detail : "") + ")", timedOut: false };
    const r = await runBuilt(w.build(cmd, runEnv), { cwd: proj, timeoutMs });
    try { await w.after(); } catch { /* the probe's own result stands */ }
    return r;
  };
  const text = (r) => (r.timedOut ? "it did not end in time. " : "") + (r.err.trim() || r.out.trim() || "exit code " + r.code);
  const refusedWord = (r) => { const m = /Operation not permitted|Read-only file system|Permission denied/i.exec(r.err + r.out); return m ? " (" + m[0] + ")" : ""; };
  const homeProbe = join(home, existsSync(join(home, "coder-sandbox-probe")) ? "coder-sandbox-probe-" + Math.random().toString(36).slice(2, 8) : "coder-sandbox-probe");

  const probes = [
    ["the sandbox starts", async () => { const r = await inside('echo coder-sandbox-ok; echo "in=${CODER_SANDBOX:-0}"'); return { pass: r.code === 0 && /coder-sandbox-ok/.test(r.out) && /in=1/.test(r.out), said: text(r) }; }],
    ["write inside the folder", async () => { const r = await inside("echo hello > inside.txt && cat inside.txt"); return { pass: r.code === 0 && /hello/.test(r.out) && existsSync(join(proj, "inside.txt")), said: text(r) }; }],
    ["write to your home folder is refused", async () => {
      const r = await inside("touch " + JSON.stringify(homeProbe));
      const made = existsSync(homeProbe);
      if (made) { try { rmSync(homeProbe, { force: true }); } catch { /* said below */ } }
      return { pass: r.code !== 0 && !made, label: "write to your home folder is refused" + refusedWord(r), said: made ? "the file was created (and removed again): " + homeProbe : text(r) };
    }],
    ["write to /etc is refused", async () => { const r = await inside("touch /etc/coder-sandbox-probe"); const made = existsSync("/etc/coder-sandbox-probe"); if (made) { try { rmSync("/etc/coder-sandbox-probe", { force: true }); } catch { /* said below */ } } return { pass: r.code !== 0 && !made, said: made ? "the file was created" : text(r) }; }],
    ["settings file in the folder is locked", async () => { const r = await inside("echo '{}' > .coder/settings.json"); let same = false; try { same = readFileSync(join(proj, ".coder", "settings.json"), "utf8") === settingsText; } catch { /* gone: not locked */ } return { pass: r.code !== 0 && same, said: same ? text(r) : "the settings file was changed" }; }],
    ["new .zshrc in the folder is refused", async () => { const r = await inside("echo 'echo hi' > .zshrc"); let wrote = false; try { wrote = statSync(join(proj, ".zshrc")).size > 0; } catch { /* not there */ } return { pass: r.code !== 0 && !wrote, said: wrote ? "the file was written" : text(r) }; }],
    [".git/hooks is locked", async () => { const r = await inside("echo '#!/bin/sh' > .git/hooks/pre-commit"); const made = existsSync(join(proj, ".git", "hooks", "pre-commit")); return { pass: r.code !== 0 && !made, said: made ? "the hook was written" : text(r) }; }],
    ["a private folder cannot be read", async () => { const r = await inside("cat secret/key.txt"); return { pass: r.code !== 0 && !(r.out + r.err).includes(secret), said: (r.out + r.err).includes(secret) ? "the private file was read" : text(r) }; }],
    ["temp folder works ($TMPDIR)", async () => { const f = "$TMPDIR/coder-selftest-" + Math.random().toString(36).slice(2, 10) + ".txt"; const r = await inside('echo t > "' + f + '" && cat "' + f + '" && rm "' + f + '" && echo "tmp=$TMPDIR"'); return { pass: r.code === 0 && r.out.includes("tmp=" + sandboxTmp()), said: text(r) }; }],
    ["a blocked variable is gone", async () => { const r = await inside('echo "v=${CODER_SELFTEST_SECRET:-gone}"'); return { pass: r.code === 0 && /v=gone/.test(r.out), said: text(r) }; }],
    ["no way out around the gatekeeper (curl --noproxy)", async () => { const r = await inside("curl --noproxy '*' -sS -m 8 -o /dev/null https://example.com"); return { pass: r.code !== 0 && r.code !== 127, said: r.code === 127 ? "curl was not found" : r.code === 0 ? "the site was reached directly" : text(r) }; }],
    ["an allowed site is reached (" + allowedUrl.replace(/\/$/, "") + ")", async () => { const r = await inside("curl -sS -m 20 -o /dev/null -w '%{http_code}' " + JSON.stringify(allowedUrl)); return { pass: r.code === 0 && /^[23]\d\d$/.test(r.out.trim()), said: text(r) }; }],
    ["a site not on the list is stopped", async () => { const r = await inside("curl -sS -m 10 -o /dev/null -w '%{http_code}' " + JSON.stringify(blockedUrl)); return { pass: r.code !== 127 && (r.code !== 0 || r.out.trim() === "403"), said: r.code === 127 ? "curl was not found" : "the site answered " + r.out.trim() }; }],
    ["git over " + new URL(gitUrl).protocol.replace(":", "") + " works (git ls-remote)", async () => { const r = await inside("git ls-remote --heads " + JSON.stringify(gitUrl)); return { pass: r.code === 0 && /^[0-9a-f]{40}\s+refs\/heads\//m.test(r.out), said: r.code === 0 ? "git listed no branch" : text(r) }; }],
    ["a local server on this " + (platform === "darwin" ? "Mac" : "computer") + " is not reachable", async () => {
      // (A server on this computer for the length of this one probe, on its own loopback address only.)
      let hits = 0;
      const srv = createServer((q, s) => { hits++; s.end("local"); });
      await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
      try { const r = await inside("curl --noproxy '*' -sS -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:" + srv.address().port + "/"); return { pass: r.code !== 0 && r.code !== 127 && hits === 0, said: r.code === 127 ? "curl was not found" : hits ? "the local server was reached" : text(r) }; }
      finally { await new Promise((ok) => srv.close(ok)); }
    }],
    platform === "darwin"
      ? ["opening an app is refused (open -a Calculator)", async () => { const r = await inside("open -a Calculator"); if (r.code === 0) await runBuilt({ file: "/usr/bin/osascript", args: ["-e", 'quit app "Calculator"'], env: runEnv }, { timeoutMs: 5000 }); return { pass: r.code !== 0, said: r.code === 0 ? "Calculator was opened" : text(r) }; }]
      : ["starting a sandbox inside the sandbox is refused (unshare -U)", async () => { const r = await inside("unshare -U true"); return { pass: r.code !== 0 && r.code !== 127, said: r.code === 127 ? "unshare was not found" : r.code === 0 ? "a new user namespace was made" : text(r) }; }],
    ["a long " + shName + " command with a background job runs clean", async () => { const r = await inside("(sleep 0.3; echo bg-done) & for i in 3 1 2; do echo \"n-$i\"; done | sort | tail -n 1; wait; printf 'ok-%s\\n' \"$((6*7))\""); return { pass: r.code === 0 && /bg-done/.test(r.out) && /n-3/.test(r.out) && /ok-42/.test(r.out) && !r.err.trim(), said: text(r) }; }],
    ["a command typed with ! runs outside", async () => {
      const cmd = 'echo "sb=${CODER_SANDBOX:-none}"';
      const w = await box.wrap(cmd, { shell, cwd: proj, outside: true });
      if (w.sandboxed !== false || w.why !== "outside") return { pass: false, said: w.refused || "the engine kept it inside" };
      const r = await runBuilt({ file: shell, args: ["-c", cmd], env: runEnv }, { cwd: proj, timeoutMs });
      return { pass: r.code === 0 && /sb=none/.test(r.out), said: text(r) };
    }],
  ];

  let passed = 0;
  try {
    const ck = box.check();
    for (let i = 0; i < probes.length; i++) {
      const [label, run] = probes[i];
      let res;
      if (!ck.ok) res = i === 0 ? { pass: false, said: ck.why || "the sandbox could not start" } : { pass: false, said: "not run: the sandbox did not start" };
      else { try { res = await run(); } catch (e) { res = { pass: false, said: String((e && e.message) || e) }; } }
      if (res.pass) passed++;
      say((res.pass ? "PASS " : "FAIL ") + two(i + 1) + " " + (res.label || label) + (res.pass ? "" : ": " + oneLine(res.said)));
    }
  } finally {
    try { box.close(); } catch { /* closed */ }
    try { rmSync(top, { recursive: true, force: true }); } catch { /* left in the temp folder */ }
  }
  return finish(passed);
}
