// EVERYTHING ON THE HOST UP TO DATE WITH ONE LINE (2026-12-25): `sudo gloopy-host update`. It gets the newest code, builds the computers'
// system, tries it with a practice computer that is nobody's, puts it all in place, starts the host again and looks whether it
// works. When something doesn't, everything is put back as it was, and it says so in plain words.
//
//   - Nobody's job is stopped: computers that run go on while the host starts again, and each takes the new system once it is idle.
//   - Nobody's computer ever starts with a system the practice computer did not start with.
//   - The old program, system, kernel and Firecracker stay beside the new ones until the next update.
//
// Two halves: the installed program gets the new code, then the new code's own copy of this file does the rest, so a fix to
// the update itself counts at once. What the builds print goes to the log file.
import { spawn } from "node:child_process";
import { appendFileSync, closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./config.mjs";
import { run as realRun } from "./run.mjs";

export const PATHS = { source: "/etc/gloopy/source", opt: "/opt/gloopy", firecracker: "/usr/local/bin/firecracker", log: "/var/log/gloopy-update.log", lock: "/run/gloopy-update.lock" };
export const NEED_GB = 45, PRACTICE_MB = 3072;
/** The practice computer's lines that must be right. (The others depend on this machine, not on what is new.) */
const MUST = /^(Coder's: )?(Start|Walls|Its own lock|Two chats|Sleep|After waking|A real computer|Tidying up)$/;
const readText = (f) => { try { return readFileSync(f, "utf8").trim(); } catch { return ""; } };
class Stop extends Error {}

/** Another program, what it prints added to the log. */
const realLogged = (log) => (cmd, args, { env = process.env } = {}) => new Promise((ok, fail) => {
  const fd = openSync(log, "a"); let done = false;
  const end = (e) => { if (done) return; done = true; closeSync(fd); if (e) fail(e); else ok(); };
  const p = spawn(cmd, args, { env, stdio: ["ignore", fd, fd] });
  p.on("error", (e) => end(new Error(cmd + " could not be run (" + (e.code || e.message) + ")")));
  p.on("close", (code) => end(code === 0 ? null : new Error((args.find((a) => /\.(sh|mjs)$/.test(a)) || cmd).split("/").pop() + " failed (" + code + ")")));
});

export async function updateAll({ config, from = "", paths = PATHS, run = realRun, logged = realLogged(paths.log), say = console.log, uid = process.getuid(), host = realHost(config), freeGb = () => { const s = statfsSync(config.dataDir); return (s.bavail * s.bsize) / 2 ** 30; }, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), nextHalf = null, roomMs = 30 * 60_000 }) {
  if (uid !== 0) { say("Type it with sudo: sudo gloopy-host update"); return false; }
  if (config.driver !== "microvm") { say("This host uses Docker containers, for tests: update it by hand (README.md)."); return false; }
  const src = readText(paths.source);
  if (!src || !existsSync(join(src, "coder", "host", "install.sh"))) { say("I don't know where the project's folder is" + (src ? " (it was " + src + ")" : "") + ". In it, type once: cd coder/host && sudo ./install.sh"); return false; }
  const here = join(src, "coder", "host");
  if (!from) {
    // ── THE FIRST HALF: the newest code ──
    if (!take(paths.lock)) { say("An update is running already. Its log: " + paths.log); return false; }
    try {
      const owner = (await run("stat", ["-c", "%U", src])).out.trim(), git = (...a) => run("runuser", ["-u", owner, "--", "git", "-C", src, ...a], { timeoutMs: 10 * 60_000 });
      if ((await git("status", "--porcelain", "--untracked-files=no")).out.trim()) { say("Files in " + src + " were changed by hand, so the new ones would write over them. Nothing was changed. (git -C " + src + " status shows them.)"); return false; }
      const was = (await git("rev-parse", "HEAD")).out.trim();
      say("1 of 5  Getting the newest code…");
      try { await git("pull", "--ff-only"); } catch (e) { say("The newest code could not be fetched (" + e.message + "). Nothing was changed: try again later."); return false; }
      if (nextHalf) return await nextHalf(was);
      return await new Promise((ok) => spawn(process.execPath, [join(here, "update.mjs"), "--from", was], { stdio: "inherit" }).on("close", (c) => ok(c === 0)).on("error", () => ok(false)));
    } finally { rmSync(paths.lock, { force: true }); }
  }

  // ── THE SECOND HALF, by the new code itself ──
  const systems = join(config.dataDir, "system"), at = (f) => join(systems, f), before = paths.opt + ".before", kernel = at("vmlinux"), fc = paths.firecracker;
  const put = (f, text) => { writeFileSync(at(f) + ".new", text, { mode: 0o644 }); renameSync(at(f) + ".new", at(f)); };
  const sum = async (f) => (existsSync(f) ? (await run("sha256sum", [f], { timeoutMs: 120_000 })).out.slice(0, 64) : "");
  const keep = (f) => { if (existsSync(f)) copyFileSync(f, f + ".prev"); };
  const wasOn = (await run("systemctl", ["is-active", "gloopy-host"], { okCodes: [0, 1, 3, 4] })).out.trim() === "active";
  const old = { system: readText(at("current")), kernel: await sum(kernel), fc: await sum(fc) };
  let installed = false;
  const bash = (file, ...args) => logged("bash", [file, ...args]), rulesAndStart = async () => {
    const main = join(paths.opt, "coder", "host", "main.mjs");
    await logged(process.execPath, [main, "net"]); await logged(process.execPath, [main, "home"]).catch(() => {}); // (the timer does it again)
    if (wasOn) await run("systemctl", ["restart", "gloopy-host"], { timeoutMs: 120_000 });
  };
  /** Does it run, answer, and go on doing so? "" or why not. */
  async function works() {
    if (!wasOn) return "";
    let why = "it did not answer";
    for (let i = 0; i < 45; i++) {
      await wait(2000);
      const s = await host.status().catch((e) => ({ away: e.message }));
      if (s.away || !(await host.health().catch(() => false))) { why = s.away || why; continue; }
      const pid = async () => (await run("systemctl", ["show", "-p", "MainPID", "--value", "gloopy-host"])).out.trim(), one = await pid();
      await wait(15_000);
      if ((await pid()) === one && !(await host.status().catch((e) => ({ away: e.message }))).away) return "";
      why = "it started and stopped again";
    }
    return why;
  }
  const same = async () => { // the kernel and Firecracker as they were
    if (old.kernel && (await sum(kernel)) !== old.kernel && existsSync(kernel + ".prev")) { renameSync(kernel + ".prev", kernel); if (existsSync(kernel + ".recipe.prev")) renameSync(kernel + ".recipe.prev", kernel + ".recipe"); }
    if (old.fc && (await sum(fc)) !== old.fc && existsSync(fc + ".prev")) { copyFileSync(fc + ".prev", fc + ".new"); await run("chmod", ["755", fc + ".new"]); renameSync(fc + ".new", fc); }
    rmSync(at("next"), { force: true });
  };
  async function back(why) {
    say("The new version does not work here (" + why + "). Putting everything back as it was…");
    await same();
    if (old.system && readText(at("current")) !== old.system) put("current", old.system);
    if (installed && existsSync(before)) {
      // (Its own installer, from beside: an installer replaces what it finds in place.)
      const tmp = paths.opt + ".back"; rmSync(tmp, { recursive: true, force: true }); renameSync(before, tmp);
      let still = "";
      try { await bash(join(tmp, "coder", "host", "install.sh")); rmSync(tmp, { recursive: true, force: true }); await rulesAndStart(); still = await works(); } catch (e) { still = e.message; }
      if (still) { say("THE HOST DOES NOT RUN (" + still + "). Everybody's files are safe. Type: sudo gloopy-host health"); return false; }
    }
    say("Done: everything is as it was before, and nothing was lost. The new version is left out until the next update. What happened: " + paths.log);
    return false;
  }

  if (!take(paths.lock + "2")) { say("An update is running already. Its log: " + paths.log); return false; }
  try {
    appendFileSync(paths.log, "\n==== " + new Date().toISOString() + ", from " + from + "\n");
    const { tidy } = await import("./tidy.mjs"), clean = () => tidy({ config, run }).catch((e) => "Tidying did not work: " + e.message);
    if (freeGb() < NEED_GB) { say("Making room on the disk… " + (await clean())); if (freeGb() < NEED_GB) throw new Stop("There is only " + Math.round(freeGb()) + " GB free here, and building needs " + NEED_GB + " GB. Make room, then try again."); }
    say("2 of 5  Building the computers' system… (a few minutes, or half an hour when much is new)");
    for (const f of [kernel, kernel + ".recipe", fc]) keep(f);
    try { await bash(join(here, "image", "build.sh")); await logged("bash", [join(here, "image", "build-rootfs.sh")], { env: { ...process.env, GLOOPY_NEXT: "1", GLOOPY_DATA: config.dataDir } }); }
    catch (e) { throw new Stop("The new system could not be built (" + e.message + ")."); }
    const next = readText(at("next")); if (!next) throw new Stop("The new system could not be built (it has no name).");
    const newSystem = next !== old.system || (await sum(kernel)) !== old.kernel || (await sum(fc)) !== old.fc;
    if (newSystem) {
      say("3 of 5  Trying it with a practice computer…");
      if (!existsSync(join(config.runDir, "net-ready"))) await run("systemctl", ["start", "gloopy-net"], { timeoutMs: 60_000 });
      // (Its memory is asked of the running host, which promises none twice.)
      for (const until = Date.now() + roomMs; wasOn; ) {
        const r = await host.lend(PRACTICE_MB).catch(() => ({ ok: true, older: true })); if (r.ok || r.error) break; // (a host from before this can't lend)
        if (Date.now() > until) throw new Stop("Everybody's computers are busy, so there is no memory for the practice computer now. Try again later.");
        say("        waiting for free memory: every computer is busy"); await wait(30_000);
      }
      let words = "";
      try { words = (await run(process.execPath, [join(here, "main.mjs"), "check", "--boot", "--system", next, "--memory", String(PRACTICE_MB)], { okCodes: [0, 1], timeoutMs: 15 * 60_000 })).out; } finally { if (wasOn) await host.lend(0).catch(() => {}); }
      appendFileSync(paths.log, words);
      const lines = words.split("\n").map((l) => /^ {2}(ok|NO) +((?:Coder's: )?[^:]+): (.*)$/.exec(l)).filter(Boolean), bad = lines.filter((l) => l[1] === "NO" && MUST.test(l[2]));
      if (!lines.some((l) => l[1] === "ok" && /Start$/.test(l[2])) || bad.length) throw new Stop("The new system does not start well here (" + (bad.length ? bad.map((l) => l[2] + ": " + l[3]).join("; ").slice(0, 300) : "the practice computer said nothing") + ").");
    } else say("3 of 5  The computers' system is the newest already.");
    say("4 of 5  Putting it in place. Jobs that run go on…");
    installed = true;
    try {
      await bash(join(here, "install.sh"));
      if (next !== old.system) { if (old.system) put("before", old.system); put("current", next); }
      rmSync(at("next"), { force: true });
      await rulesAndStart();
    } catch (e) { return await back(e.message); }
    say("5 of 5  Looking whether all is well…");
    const why = await works(); if (why) return await back(why);
    for (const f of [kernel, kernel + ".recipe", fc]) rmSync(f + ".prev", { force: true });
    say(await clean());
    say("\nDone: everything is up to date. " + (wasOn ? (newSystem ? "Each computer takes the new system by itself once it is idle; no job was stopped." : "No job was stopped.") : "The host was not running, and was left so: sudo systemctl start gloopy-host") + "\nTo see how it is: sudo gloopy-host health");
    return true;
  } catch (e) {
    await same().catch(() => {});
    say((e instanceof Stop ? e.message : "Something went wrong (" + e.message + ").") + "\nNothing was changed: everything runs as before. The log: " + paths.log);
    return false;
  } finally { rmSync(paths.lock + "2", { force: true }); }
}
/** Only one at a time; one left by a power cut or a closed window doesn't count. */
function take(file) {
  mkdirSync(join(file, ".."), { recursive: true });
  const pid = Number(readText(file)); if (pid && pid !== process.pid) { try { process.kill(pid, 0); return false; } catch { /* gone */ } }
  writeFileSync(file, String(process.pid)); return true;
}
function realHost(config) {
  const ask = async (name, body) => (await import("./main.mjs")).command(config, name, body);
  return { status: () => ask("status", {}), lend: (mb) => ask("lend", { mb }), health: async () => (await fetch("http://" + config.listen + ":" + config.port + "/health", { signal: AbortSignal.timeout(5000) })).ok };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--from");
  updateAll({ config: loadConfig(), from: i > 0 ? process.argv[i + 1] : "" }).then((ok) => { process.exitCode = ok ? 0 : 1; }, (e) => { console.error("gloopy-host: " + e.message); process.exitCode = 1; });
}
