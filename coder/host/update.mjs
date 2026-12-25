// EVERYTHING ON THE HOST UP TO DATE WITH ONE LINE (2026-12-25): `sudo gloopy-host update`. It gets the newest code, builds the computers'
// system, tries it with a practice computer that is nobody's, puts it all in place, starts the host again and looks whether it
// works. When something doesn't, everything is put back as it was, and it says so in plain words.
//
//   - Nobody's job is stopped: computers that run go on while the host starts again, and each takes the new system once it is idle.
//   - Nobody's computer ever starts with a system the practice computer did not start with.
//   - The old program, system, kernel and Firecracker stay beside the new ones until the next update.
//
// Two halves: the first gets the new code; the new code's own copy of this file does the rest, so a fix to the update itself counts at
// once. The second runs as a unit of its own (gloopy-update), not in the terminal: closing the window, or Ctrl+C, only stops the
// watching. What the builds print goes to the log file.
//
// THE PROJECT'S FOLDER is only ever read. When files in it were changed by hand, or it can't be brought up to date, it stays as it is and the
// update keeps a copy of its own (PATHS.own). That copy can also be made first, on a machine whose host is from before this
// command (README.md, "New versions"): nothing here needs anything of the installed one.
import { spawn } from "node:child_process";
import { appendFileSync, closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cpus } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadConfig } from "./config.mjs";
import { freeMemoryMb, windowsFreeGb } from "./check.mjs";
import { run as realRun } from "./run.mjs";

export const PATHS = { source: "/etc/gloopy/source", opt: "/opt/gloopy", firecracker: "/usr/local/bin/firecracker", log: "/var/log/gloopy-update.log", lock: "/run/gloopy-update.lock", words: "/run/gloopy-update.words", done: "/run/gloopy-update.done", own: "/usr/local/src/gofarther" };
export const NEED_GB = 45, NEED_WINDOWS_GB = 35, PRACTICE_MB = 3072, BUILD_MB = 4096;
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

const ROOT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
export const URL_OF_IT = "https://github.com/canias7/isibi-app", UNIT = "gloopy-update";
export async function updateAll({ config, from = "", paths = PATHS, self = ROOT, run = realRun, logged = realLogged(paths.log), say = console.log, uid = process.getuid(), host = realHost(config), freeGb = () => { const s = statfsSync(config.dataDir); return (s.bavail * s.bsize) / 2 ** 30; }, windowsGb = () => windowsFreeGb(config), freeMb = freeMemoryMb, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), nextHalf = null, roomMs = 30 * 60_000 }) {
  if (uid !== 0) { say("Type it with sudo: sudo gloopy-host update"); return false; }
  if (config.driver !== "microvm") { say("This host uses Docker containers, for tests: update it by hand (README.md)."); return false; }
  const whole = (d) => !!d && existsSync(join(d, "coder", "host", "install.sh"));
  if (!from) {
    // ── THE FIRST HALF: the newest code ──
    if (await goesOn(run)) { say("An update is running already. This is how far it is:"); return follow({ paths, run, say, wait }); }
    if (!existsSync(paths.opt)) { say("The host is not installed on this machine (README.md, step 3). Nothing was changed."); return false; }
    if (!take(paths.lock)) { say("An update is running already. Its log: " + paths.log); return false; }
    try {
      say("1 of 5  Getting the newest code…");
      const gitIn = async (src) => { const owner = (await run("stat", ["-c", "%U", src])).out.trim(); return (...a) => run("runuser", ["-u", owner, "--", "git", "-C", src, ...a], { timeoutMs: 10 * 60_000 }); };
      /** Brought up to date where it is: its folder, or "" with the reason said. */
      async function pulled(src) {
        const git = await gitIn(src), changed = (await git("status", "--porcelain", "--untracked-files=no")).out.trim();
        if (changed) { say("        These files in " + src + " were changed by hand: " + changed.split("\n").map((l) => l.trim().replace(/^\S+\s+/, "")).join(", ") + ".\n        They stay as they are" + (src === paths.own ? ", in " + paths.own + ".before" : "") + ". The update takes the project's own newest code, without these changes, into " + paths.own + "."); return ""; }
        await git("pull", "--ff-only"); return src;
      }
      let src = "", why = "";
      const noted = readText(paths.source);
      for (const d of [...new Set([existsSync(join(self, ".git")) && !self.startsWith(paths.opt) ? self : "", noted, paths.own])]) if (!src && whole(d)) try { src = await pulled(d); } catch (e) { why = e.message; }
      if (!src) {
        const fresh = paths.own + ".new";
        try {
          rmSync(fresh, { recursive: true, force: true }); mkdirSync(join(paths.own, ".."), { recursive: true });
          await run("git", ["clone", "--quiet", "--depth", "1", "--branch", "main", URL_OF_IT, fresh], { timeoutMs: 15 * 60_000 });
          if (!whole(fresh)) throw new Error("it is not whole");
          if (existsSync(paths.own)) { rmSync(paths.own + ".before", { recursive: true, force: true }); renameSync(paths.own, paths.own + ".before"); }
          renameSync(fresh, paths.own); src = paths.own;
        } catch (e) { say("The newest code could not be fetched (" + (e.message || why) + "). Nothing was changed: try again later."); return false; }
      }
      const was = (await (await gitIn(src))("rev-parse", "HEAD")).out.trim();
      if (nextHalf) return await nextHalf(was, src);
      for (const f of [paths.words, paths.done]) rmSync(f, { force: true });
      writeFileSync(paths.words, "");
      try {
        await run("systemd-run", ["--unit=" + UNIT, "--collect", "--quiet", "-p", "StandardOutput=append:" + paths.words, "-p", "StandardError=append:" + paths.words, "-E", "HOME=/root", ...(process.env.GLOOPY_HOST_CONFIG ? ["-E", "GLOOPY_HOST_CONFIG=" + process.env.GLOOPY_HOST_CONFIG] : []), process.execPath, join(src, "coder", "host", "update.mjs"), "--from", was]);
      } catch (e) { say("The update could not be started (" + e.message + "). Nothing was changed."); return false; }
      say("        From here it goes on by itself, also when this window is closed. To see how far it is: sudo gloopy-host update,\n        or paste the same line again.");
    } finally { rmSync(paths.lock, { force: true }); }
    return follow({ paths, run, say, wait });
  }

  // ── THE SECOND HALF, by the new code itself ──
  const here = join(self, "coder", "host");
  const systems = join(config.dataDir, "system"), at = (f) => join(systems, f), before = paths.opt + ".before", kernel = at("vmlinux"), nextKernel = at("next.vmlinux"), fc = paths.firecracker;
  const put = (f, text) => { writeFileSync(at(f) + ".new", text, { mode: 0o644 }); renameSync(at(f) + ".new", at(f)); };
  const sum = async (f) => (existsSync(f) ? (await run("sha256sum", [f], { timeoutMs: 120_000 })).out.slice(0, 64) : "");
  const keep = (f) => { if (existsSync(f)) copyFileSync(f, f + ".prev"); };
  const PARTS = ["", ".recipe", ".config"], lastWords = () => readText(paths.log).split("\n").filter((l) => l.trim()).slice(-3).map((l) => l.trim().slice(0, 200)).join(" / ");
  const wasOn = (await run("systemctl", ["is-active", "gloopy-host"], { okCodes: [0, 1, 3, 4] })).out.trim() === "active";
  const old = { system: readText(at("current")), kernel: await sum(kernel), fc: await sum(fc) };
  let installed = false;
  const bash = (file, ...args) => logged("bash", [file, ...args], { env: { ...process.env, GLOOPY_FROM_HERE: "1" } }), rulesAndStart = async () => {
    const main = join(paths.opt, "coder", "host", "main.mjs");
    await logged(process.execPath, [main, "net"]); await logged(process.execPath, [main, "home"]).catch(() => {}); // (the timer does it again)
    if (wasOn) await run("systemctl", ["restart", "gloopy-host"], { timeoutMs: 120_000 });
    // (Installing only says that it starts with this machine: from today on, not from the next restart.)
    if (existsSync(join(paths.opt, "coder", "host", "tidy.mjs"))) await run("systemctl", ["start", "gloopy-tidy.timer"]).catch(() => {});
  };
  /**
   * Room in memory, asked of the running host so that none is promised twice; a host from before this can't lend, so its own numbers count.
   * Building without it could end somebody's computer: those are the first Linux ends when there is none left.
   */
  async function room(mb, minutes, what) {
    for (let said = false, until = Date.now() + roomMs; ; ) {
      let ok = true;
      if (wasOn) {
        const r = await host.lend(mb, minutes).catch(() => ({ error: "away" })); ok = r.ok === true;
        if (r.error) { const s = await host.status().catch(() => ({})); ok = !(s.totalMemoryMb > 0) || s.totalMemoryMb - (Number(s.usedMemoryMb) || 0) >= mb; }
      }
      if (ok && freeMb() >= mb) return;
      if (ok && wasOn) await host.lend(0).catch(() => {});
      if (Date.now() > until) throw new Stop("Everybody's computers are busy, so there is no memory for " + what + " now. Try again later.");
      if (!said) say("        waiting for free memory: the computers are busy"); said = true;
      await wait(30_000);
    }
  }
  const giveBack = () => (wasOn ? host.lend(0).catch(() => {}) : null);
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
    if (old.kernel && (await sum(kernel)) !== old.kernel && existsSync(kernel + ".prev")) { renameSync(kernel + ".prev", kernel); for (const p of PARTS.slice(1)) if (existsSync(kernel + p + ".prev")) renameSync(kernel + p + ".prev", kernel + p); else rmSync(kernel + p, { force: true }); }
    if (old.fc && (await sum(fc)) !== old.fc && existsSync(fc + ".prev")) { copyFileSync(fc + ".prev", fc + ".new"); await run("chmod", ["755", fc + ".new"]); renameSync(fc + ".new", fc); }
    for (const f of ["next", ...PARTS.map((p) => "next.vmlinux" + p)]) rmSync(at(f), { force: true });
  };
  async function back(why) {
    say("The new version does not work here (" + why + "). Putting everything back as it was…");
    await same();
    if (old.system && readText(at("current")) !== old.system) put("current", old.system);
    if (installed && existsSync(before)) {
      // (Its own installer, from beside: an installer replaces what it finds in place.)
      const tmp = paths.opt + ".back"; rmSync(tmp, { recursive: true, force: true }); renameSync(before, tmp);
      let still = "";
      try { await bash(join(tmp, "coder", "host", "install.sh")); rmSync(tmp, { recursive: true, force: true }); if (!existsSync(join(paths.opt, "coder", "host", "tidy.mjs"))) await run("systemctl", ["disable", "--now", "gloopy-tidy.timer"]).catch(() => {}); await rulesAndStart(); still = await works(); } catch (e) { still = e.message; }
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
    const win = windowsGb(); if (win !== null && win < NEED_WINDOWS_GB) throw new Stop("Windows' own disk has only " + Math.round(win) + " GB free. This Ubuntu's disk is a file on it that grows, and building needs " + NEED_WINDOWS_GB + " GB there. Make room on it, then try again.");
    for (const [what, args, fix] of [["docker", ["info", "--format", "{{.ServerVersion}}"], "sudo systemctl start docker"], ["docker", ["buildx", "version"], "sudo apt install -y docker-buildx"]]) try { await run(what, args); } catch { throw new Stop("Docker " + (args[0] === "info" ? "is not running" : "has no builder") + ", and the computers' system is built with it. Type: " + fix + "   then try again."); }
    await room(BUILD_MB, 60, "building");
    say("2 of 5  Building the computers' system… (a few minutes, or up to an hour when much is new)");
    for (const p of PARTS) keep(kernel + p); keep(fc);
    try { await bash(join(here, "image", "build.sh")); await logged("bash", [join(here, "image", "build-rootfs.sh")], { env: { ...process.env, GLOOPY_NEXT: "1", GLOOPY_DATA: config.dataDir, JOBS: String(Math.max(2, Math.min(cpus().length, Math.floor(freeMb() / 768)))) } }); }
    catch (e) { throw new Stop("The new system could not be built (" + e.message + "). Its last words: " + lastWords()); }
    finally { await giveBack(); }
    const next = readText(at("next")); if (!next) throw new Stop("The new system could not be built (it has no name).");
    const newKernel = existsSync(nextKernel) && (await sum(nextKernel)) !== old.kernel, newSystem = next !== old.system || newKernel || (await sum(fc)) !== old.fc;
    if (newSystem) {
      say("3 of 5  Trying it with a practice computer…");
      if (!existsSync(join(config.runDir, "net-ready"))) await run("systemctl", ["start", "gloopy-net"], { timeoutMs: 60_000 });
      await room(PRACTICE_MB, 20, "the practice computer");
      let words = "";
      try { words = (await run(process.execPath, [join(here, "main.mjs"), "check", "--boot", "--system", next, "--memory", String(PRACTICE_MB), ...(newKernel ? ["--kernel", nextKernel] : [])], { okCodes: [0, 1], timeoutMs: 15 * 60_000 })).out; } finally { await giveBack(); }
      appendFileSync(paths.log, words);
      const lines = words.split("\n").map((l) => /^ {2}(ok|NO) +((?:Coder's: )?[^:]+): (.*)$/.exec(l)).filter(Boolean), bad = lines.filter((l) => l[1] === "NO" && MUST.test(l[2]));
      if (!lines.some((l) => l[1] === "ok" && /Start$/.test(l[2])) || bad.length) throw new Stop("The new system does not start well here (" + (bad.length ? bad.map((l) => l[2] + ": " + l[3]).join("; ").slice(0, 300) : "the practice computer said nothing") + ").");
    } else say("3 of 5  The computers' system is the newest already.");
    say("4 of 5  Putting it in place. Jobs that run go on…");
    installed = true;
    try {
      // (From here on it is there only when the installer got as far as putting the old program aside.)
      rmSync(before, { recursive: true, force: true });
      await bash(join(here, "install.sh"));
      if (next !== old.system) { if (old.system) put("before", old.system); put("current", next); }
      if (newKernel) for (const p of [".recipe", ".config", ""]) if (existsSync(nextKernel + p)) renameSync(nextKernel + p, kernel + p);
      for (const f of ["next", ...PARTS.map((p) => "next.vmlinux" + p)]) rmSync(at(f), { force: true });
      await rulesAndStart();
    } catch (e) { return await back(e.message); }
    say("5 of 5  Looking whether all is well…");
    const why = await works(); if (why) return await back(why);
    for (const f of [...PARTS.map((p) => kernel + p), fc]) rmSync(f + ".prev", { force: true });
    say(await clean());
    say("\nDone: everything is up to date. " + (wasOn ? (newSystem ? "Each computer takes the new system by itself once it is idle; no job was stopped." : "No job was stopped.") : "The host was not running, and was left so: sudo systemctl start gloopy-host") + "\nTo see how it is: sudo gloopy-host health");
    return true;
  } catch (e) {
    await same().catch(() => {});
    say((e instanceof Stop ? e.message : "Something went wrong (" + e.message + ").") + "\nNothing was changed: everything runs as before. The log: " + paths.log);
    return false;
  } finally { rmSync(paths.lock + "2", { force: true }); }
}
/** Whether the second half runs now. */
const goesOn = async (run) => /^(active|activating|deactivating|reloading)$/.test((await run("systemctl", ["is-active", UNIT + ".service"], { okCodes: [0, 1, 3, 4] })).out.trim());
/** What it says, as it says it, until it is over: whether all went well. */
async function follow({ paths, run, say, wait }) {
  let seen = 0;
  const more = () => { const s = existsSync(paths.words) ? readFileSync(paths.words, "utf8") : "", end = s.lastIndexOf("\n") + 1; if (end > seen) say(s.slice(seen, end - 1)); seen = Math.max(seen, end); };
  for (;;) { const on = await goesOn(run).catch(() => true); more(); if (!on) break; await wait(2000); }
  const done = readText(paths.done); if (!done) say("It was cut short (this Linux stopped, say). Nothing is lost: type the same line again, and it starts over.");
  return done === "0";
}
/** Only one at a time; one left by a power cut or a closed window doesn't count. */
function take(file) {
  mkdirSync(join(file, ".."), { recursive: true });
  const pid = Number(readText(file)); if (pid && pid !== process.pid) { try { process.kill(pid, 0); return false; } catch { /* gone */ } }
  writeFileSync(file, String(process.pid)); return true;
}
function realHost(config) {
  const ask = async (name, body) => (await import("./main.mjs")).command(config, name, body);
  return { status: () => ask("status", {}), lend: (mb, minutes) => ask("lend", { mb, minutes }), health: async () => (await fetch("http://" + config.listen + ":" + config.port + "/health", { signal: AbortSignal.timeout(5000) })).ok };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--from");
  const from = i > 0 ? process.argv[i + 1] : "", over = (code) => { process.exitCode = code; if (from) writeFileSync(PATHS.done, String(code)); };
  // (Settings that can't be read: said before anything is done.)
  Promise.resolve().then(() => updateAll({ config: loadConfig(), from })).then((ok) => over(ok ? 0 : 1), (e) => { console.log(e.message + "\nNothing was changed."); over(1); });
}
