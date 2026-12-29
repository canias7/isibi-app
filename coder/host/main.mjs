#!/usr/bin/env node
// GLOOPY'S HOST (2026-12-24; README.md): one computer for each account's Gloopy, on a Linux machine of your own.
//
//   gloopy-host serve                       runs it (gloopy-host.service does)
//   gloopy-host check [--boot]              is this machine ready? (--boot: tries a real computer)
//   gloopy-host net                         loads the network rules and makes the links (root; gloopy-net.service does)
//   gloopy-host home                        looks up the home's address on the internet and refuses it to the computers (root;
//                                           gloopy-home.timer does, every ten minutes: it can change)
//   gloopy-host health                      how it all is, in plain words, and what to type when something is not right
//   gloopy-host update                      EVERYTHING brought up to date, and put back as it was when the new one doesn't work (root; update.mjs)
//   gloopy-host tidy                        old systems, build leftovers and logs over their size (root; gloopy-tidy.timer does, each day)
//   gloopy-host install                     its users, folders and services again, after a change of a size or of maxComputers (root)
//   gloopy-host status                      the computers, and who waits
//   gloopy-host backup [--to <folder>] [--account <id>]    encrypted copies · restore <file>
//   gloopy-host update|recover|reset|sleep <account>   (its Gloopy's computer; another kind's: <account>:<kind>)
import http from "node:http";
import https from "node:https";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statfsSync, chmodSync, realpathSync, writeFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig, memoryNeeded, SECRETS } from "./config.mjs";
import { openStore } from "./store.mjs";
import { makePool } from "./pool.mjs";
import { makeServer } from "./server.mjs";
import { makeTicker } from "./ticker.mjs";
import { containerDriver } from "./driver-container.mjs";
import { microvmDriver } from "./driver-microvm.mjs";
import { backupAll, restore } from "./backup.mjs";
import { look, bootCheck, printed, freeMemoryMb, windowsFreeGb, gb } from "./check.mjs";
import { setupSteps, limitRules, homeAddress, putHome } from "./net.mjs";
import { startNoted, healthOf } from "./health.mjs";
import { run, readUpTo } from "./run.mjs";
import { secretOk } from "../src/gloopy-link.mjs";

const log = (s) => console.log("gloopy-host: " + s);
export const makeDriver = (config) => (config.driver === "container" ? containerDriver(config) : microvmDriver(config, { log }));
/** (What answers there may be the account's own: never followed elsewhere, and only as much read as such an answer can have.) */
export const askBusy = async ({ url, key }) => { const r = await fetch(url + "/busy", { redirect: "manual", headers: { "x-coder-key": key }, signal: AbortSignal.timeout(5000) }), b = r.ok ? await readUpTo(r.body, 256 * 1024) : null; return b ? JSON.parse(b.toString()) : null; };

/** How many slots have a link: maxComputers and the spare one, and every slot made before that number was made smaller (it may hold a computer). */
export const slotsHere = (config) => { let made = []; try { made = readdirSync(join(config.dataDir, "vm")).filter((x) => /^\d{1,3}$/.test(x)).map(Number); } catch { /* none yet */ } return Math.max(config.maxComputers + 1, ...made); };
/** The installer again, of the folder the updates use; then the links of the computers that are new. The installer's code. */
export function installAgain({ config, source = "/etc/gloopy/source", opt = "/opt/gloopy", spawn = spawnSync }) {
  let from = ""; try { from = readFileSync(source, "utf8").trim(); } catch { /* none */ }
  if (!from) throw new Error("the host is not installed on this machine (README.md, step 3)");
  const go = (c, args) => spawn(c, args, { stdio: "inherit" }).status ?? 1, code = go("bash", [join(from, "coder", "host", "install.sh")]);
  if (code || config.driver !== "microvm" || !existsSync(join(config.runDir, "net-ready"))) return code;
  const main = join(opt, "coder", "host", "main.mjs"), net = go(process.execPath, [main, "net"]); go(process.execPath, [main, "home"]); // (the timer does the second again)
  return net;
}

/** The whole host, started. `driver`, `env` and `fetchFn` can be given (tests). */
export async function serve({ config, env = process.env, driver = makeDriver(config), store = openStore(join(config.dataDir, "host.json"), { log }), sweepMs = 15_000, fetchFn = fetch, say = log, freeMb = freeMemoryMb, windowsGb = () => windowsFreeGb(config), freeDiskGb = () => { const s = statfsSync(config.dataDir); return (s.bavail * s.bsize) / 2 ** 30; } }) {
  const secret = env[SECRETS.link];
  if (!secretOk(secret)) throw new Error(SECRETS.link + " is missing or shorter than 32 characters");
  await driver.ready();
  // WHY IT STARTED (health.mjs): the machine started again, it crashed, or it was stopped. And when it was last seen running.
  const seen = join(config.dataDir, "seen"), lastSeen = (() => { try { return statSync(seen).mtimeMs; } catch { return 0; } })();
  const started = startNoted(store.data, { lastSeen }), alive = () => { try { writeFileSync(seen, "", { mode: 0o600 }); } catch { /* the disk is full: said elsewhere */ } };
  try { store.save(); } catch (e) { say("records not saved: " + e.message); }
  say(started.words); alive();
  let ticker = null;
  const kick = () => { if (ticker) ticker.tick(); };
  const pool = makePool({ config, driver, store, log: say, askBusy, freeDiskGb, onRoom: kick, onEnded: kick, pass: env[SECRETS.backup] });
  await pool.start({ freeMb: freeMb() });
  if (pool.limitMb < config.totalMemoryMb) say("NOT ENOUGH MEMORY: the settings let the computers use " + gb(config.totalMemoryMb) + " GB, which needs " + gb(memoryNeeded(config)) + " GB free here with each one's extra. Only " + gb(freeMb()) + " GB is free, so they get " + gb(pool.limitMb) + " GB together until this program starts again with more free.");
  if (!Object.values(config.machines).some((m) => m.memoryMb <= pool.limitMb)) throw new Error("this machine does not have enough free memory for even one computer");
  const server = makeServer({ pool, secret, log: say });
  server.requestTimeout = 120_000;
  await new Promise((ok, fail) => { server.once("error", fail); server.listen(config.port, config.listen, ok); });
  ticker = makeTicker({ url: config.workerUrl, secret, everyMs: config.tickSeconds * 1000, ready: pool.ready, fetchFn, log: say });
  ticker.start();
  const sweeps = setInterval(() => pool.sweep().catch((e) => say("the look failed: " + e.message)), sweepMs);
  // (One at a time: each run clears away what the one before left half written, which would be another's that is still being made.)
  let copies = Promise.resolve();
  const copy = ({ to, account = null } = {}) => { const dir = to || config.backupDir; if (!dir) throw new Error("say where: --to <folder on another disk>"); const w = windowsGb(); return (copies = copies.catch(() => {}).then(() => backupAll({ leaveGb: config.diskHardFloorGb * 2, windowsDisk: w === null ? "" : config.windowsDisk, freeGb: (d) => (w !== null && d.startsWith(config.windowsDisk) ? w : freeDiskGb()), pool, driver, dir, dataDir: config.dataDir, pass: env[SECRETS.backup], keep: config.backupKeep, only: account, log: say }))); };
  // THE NIGHTLY COPY: at its hour, or as soon as this machine is on again that day (it was off, or restarting). One that was busy is tried
  // again every half hour.
  const nights = store.data.copies ||= { day: "", at: 0, left: [] }; let copying = false;
  const nightly = setInterval(async () => {
    alive(); pool.disks.look();
    const d = new Date(), today = d.toDateString();
    if (copying || config.backupHour < 0 || !config.backupDir || d.getHours() < config.backupHour) return;
    const first = nights.day !== today; if (!first && (!nights.left.length || Date.now() - nights.at < 30 * 60_000)) return;
    copying = true;
    try {
      const out = []; for (const who of first ? [null] : nights.left) { const r = await copy({ account: who }); out.push(...r.copies); nights.same = !!r.warning; }
      nights.left = out.filter((c) => c.why === "busy").map((c) => c.id); nights.failed = (first ? 0 : nights.failed || 0) + out.filter((c) => !c.ok && c.why !== "busy").length; nights.made = (first ? 0 : nights.made || 0) + out.filter((c) => c.ok).length; nights.why = "";
    } catch (e) { say("copies: " + e.message); nights.why = String(e.message).slice(0, 200); if (first) { nights.left = pool.ids(); nights.made = nights.failed = 0; } } // (all of them, in half an hour)
    nights.day = today; nights.at = Date.now(); copying = false;
    try { store.save(); } catch { /* at the next look */ }
  }, 60_000);

  // THE COMMANDS (status, backup…): over a socket only this program's own user can open.
  const doIt = {
    status: async () => ({ ...pool.status(), link: ticker.state, started, copies: { ...nights, hour: config.backupHour, dir: !!config.backupDir } }),
    lend: async (a) => ({ ok: pool.lend(Number(a.mb) || 0, Math.min(60, Number(a.minutes) || 15) * 60_000) }),
    backup: async (a) => copy(a), restore: (a) => restore({ pool, driver, file: a.file, pass: env[SECRETS.backup] }),
    update: (a) => pool.renew(a.id, "update"), recover: (a) => pool.renew(a.id, "recover"), reset: (a) => pool.renew(a.id, "reset"),
    sleep: async (a) => { const p = pool.toSleep(a.id); if (p) await p; return { ok: !!p }; },
  };
  mkdirSync(config.runDir, { recursive: true });
  const sock = join(config.runDir, "host.sock"); rmSync(sock, { force: true });
  const admin = http.createServer(async (req, res) => { let s = ""; for await (const c of req) s += c; let out; try { const a = JSON.parse(s || "{}"), name = req.url.slice(1), f = Object.hasOwn(doIt, name) ? doIt[name] : null; out = f ? await f(a) : { error: "no such command" }; } catch (e) { out = { error: e.message }; } res.end(JSON.stringify(out)); });
  admin.requestTimeout = 0; admin.timeout = 0;
  const mask = process.umask(0o177);
  try { await new Promise((ok, fail) => { admin.once("error", fail); admin.listen(sock, ok); }); } finally { process.umask(mask); }
  chmodSync(sock, 0o600);
  say("serving on " + config.listen + ":" + server.address().port + " with the " + driver.name + " driver");
  return { pool, server, ticker, driver, port: server.address().port, async stop() { store.data.running = { ...store.data.running, clean: true }; try { store.save(); } catch { /* taken for a crash */ } alive(); clearInterval(sweeps); clearInterval(nightly); await ticker.stop(); admin.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); rmSync(sock, { force: true }); } };
}

/** What Cloudflare says of this machine, asked over IPv4: a computer has only that. */
export const myAddress = (site) => new Promise((ok, fail) => {
  const r = (site.startsWith("https:") ? https : http).get(site + "/cdn-cgi/trace", { family: 4, timeout: 10_000 }, (res) => { let s = ""; res.on("data", (d) => { if (s.length < 10_000) s += d; }); res.on("end", () => ok(res.statusCode === 200 ? s : "")); res.on("error", fail); });
  r.on("timeout", () => r.destroy(new Error("no answer in time"))); r.on("error", fail);
});
/** How far this machine's clock is from Cloudflare's (seconds, more is behind), when that is enough to be put right; else 0. `text`: what it said. */
export function clockOff(text, now = Date.now()) {
  const ts = Number((/^ts=(\d{10}(?:\.\d+)?)$/m.exec(String(text)) || [])[1]);
  const off = ts > 1.7e9 ? ts - now / 1000 : 0;
  return Math.abs(off) >= 20 ? Math.round(off) : 0;
}
export const command = (config, name, body) => new Promise((ok, fail) => {
  const r = http.request({ socketPath: join(config.runDir, "host.sock"), path: "/" + name, method: "POST" }, (res) => { let s = ""; res.on("data", (d) => { s += d; }); res.on("end", () => ok(JSON.parse(s))); });
  r.on("error", (e) => fail(new Error(e.code === "EACCES" ? "run this as the host's own user: sudo -u gloopy gloopy-host " + name : "the host is not running (sudo systemctl start gloopy-host)")));
  r.end(JSON.stringify(body));
});

async function main([cmd, ...rest]) {
  const config = loadConfig(), opt = (k) => { const i = rest.indexOf("--" + k); return i < 0 ? undefined : rest[i + 1]; };
  if (cmd === "serve") {
    const h = await serve({ config });
    // (The computers go on when only this program is restarted: the next one takes them over.)
    const end = () => { h.stop().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 10_000).unref(); };
    process.on("SIGTERM", end); process.on("SIGINT", end);
    return;
  }
  if (cmd === "net") {
    for (const [c, args, input, o] of setupSteps({ slots: slotsHere(config), driver: config.driver, runDir: config.runDir, limits: limitRules(config) })) {
      try { await run(c, args, { input }); } catch (e) { if (!o || !o.soft) throw e; log("NOT LOADED, the limits on connections: " + e.message); }
    }
    return log("network rules loaded");
  }
  if (cmd === "home") {
    const said = await myAddress(config.workerUrl), off = clockOff(said);
    // (2026-12-29: behind by a minute after the PC slept, every request between the website and this machine is refused.)
    if (off) await run("date", ["-u", "-s", "@" + Math.round(Date.now() / 1000 + off)]).then(() => log("this machine's clock was " + Math.abs(off) + " s " + (off > 0 ? "behind" : "ahead") + ": put right"), (e) => log("this machine's clock is " + Math.abs(off) + " s off and could not be set: " + e.message));
    const a = homeAddress(said);
    if (!a) throw new Error("the home's address could not be told; the one before stays refused");
    if (await putHome(a, { run, limits: limitRules(config) })) log("THE NETWORK RULES WERE GONE: loaded again");
    return log("the home's own address is refused to the computers");
  }
  if (cmd === "check") {
    process.umask(0o007); // (as the service has it: run by root with 022, the computer's own user could not write its disk)
    const driver = makeDriver(config);
    // (What is awake now holds some of the memory already.)
    const status = await command(config, "status", {}).catch(() => null), awakeMb = (status && Number(status.usedMemoryMb)) || 0;
    // (`--system next`: only a practice computer with a system no account has yet, in this much memory: update.mjs.)
    if (opt("system")) { const b = await bootCheck({ config, driver: opt("kernel") ? makeDriver({ ...config, kernelFile: opt("kernel") }) : driver, image: opt("system"), memoryMb: Number(opt("memory")) || 0 }); console.log(printed(b)); process.exitCode = b.length && b.every((x) => x.ok) ? 0 : 1; return; }
    const a = await look({ config, driver, awakeMb, status }); console.log(printed(a));
    let b = [];
    if (rest.includes("--boot")) { if (a.some((x) => !x.ok && ["KVM", "Firecracker", "Docker", "Network rules", "The computers' system"].includes(x.name))) console.log("  Put these right first; no computer was tried."); else { b = await bootCheck({ config, driver }); console.log(printed(b)); } }
    process.exitCode = [...a, ...b].every((x) => x.ok) ? 0 : 1; return;
  }
  if (cmd === "health") {
    const status = await command(config, "status", {}).catch((e) => ({ away: e.message })), checks = await look({ config, driver: makeDriver(config), awakeMb: Number(status.usedMemoryMb) || 0, status });
    const h = healthOf({ config, status, checks, freeGb: (() => { try { const s = statfsSync(config.dataDir); return (s.bavail * s.bsize) / 2 ** 30; } catch { return null; } })(), windowsGb: windowsFreeGb(config) });
    console.log(h.text); process.exitCode = h.ok ? 0 : 1; return;
  }
  // (After a change of a computer's size or maxComputers: with the code the update last used, wherever that is.)
  if (cmd === "install") {
    process.exitCode = installAgain({ config }); return;
  }
  if (cmd === "tidy") { const { tidy } = await import("./tidy.mjs"); console.log(await tidy({ config })); return; }
  if (cmd === "update" && !rest.some((x) => !x.startsWith("--"))) { const { updateAll } = await import("./update.mjs"); process.exitCode = (await updateAll({ config })) ? 0 : 1; return; }
  const account = rest.find((x, i) => !x.startsWith("--") && !(rest[i - 1] || "").startsWith("--"));
  const asks = { status: {}, backup: { to: opt("to") && resolve(opt("to")), account: opt("account") }, restore: { file: account && resolve(account) }, update: { id: account }, recover: { id: account }, reset: { id: account }, sleep: { id: account } };
  if (!asks[cmd]) { console.log("gloopy-host health | update | install | status | check [--boot] | tidy | serve | net | home | backup [--to folder] [--account id] | restore file | update, recover, reset, sleep account"); process.exitCode = 2; return; }
  const out = await command(config, cmd, asks[cmd]);
  console.log(JSON.stringify(out, null, 2));
  if (out.error || out.ok === false || (out.copies || []).some((c) => !c.ok && c.why !== "busy")) process.exitCode = 1;
}
const direct = () => { try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } };
if (direct()) main(process.argv.slice(2)).catch((e) => { console.error("gloopy-host: " + e.message); process.exit(1); });
