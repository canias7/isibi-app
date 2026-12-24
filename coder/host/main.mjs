#!/usr/bin/env node
// GLOOPY'S HOST (2026-12-24; README.md): one computer for each account's Gloopy, on a Linux machine of your own.
//
//   gloopy-host serve                       runs it (gloopy-host.service does)
//   gloopy-host check [--boot]              is this machine ready? (--boot: tries a real computer)
//   gloopy-host net                         loads the network rules and makes the links (root; gloopy-net.service does)
//   gloopy-host home                        looks up the home's address on the internet and refuses it to the computers (root;
//                                           gloopy-home.timer does, every ten minutes: it can change)
//   gloopy-host status                      the computers, and who waits
//   gloopy-host backup [--to <folder>] [--account <id>]    encrypted copies · restore <file>
//   gloopy-host update|recover|reset|sleep <account>   (its Gloopy's computer; another kind's: <account>:<kind>)
import http from "node:http";
import https from "node:https";
import { mkdirSync, rmSync, statfsSync, chmodSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig, memoryNeeded, SECRETS } from "./config.mjs";
import { openStore } from "./store.mjs";
import { makePool } from "./pool.mjs";
import { makeServer } from "./server.mjs";
import { makeTicker } from "./ticker.mjs";
import { containerDriver } from "./driver-container.mjs";
import { microvmDriver } from "./driver-microvm.mjs";
import { backupAll, restore } from "./backup.mjs";
import { look, bootCheck, printed, freeMemoryMb, gb } from "./check.mjs";
import { setupSteps, limitRules, homeAddress, homeRules, NFT } from "./net.mjs";
import { run, readUpTo } from "./run.mjs";
import { secretOk } from "../src/gloopy-link.mjs";

const log = (s) => console.log("gloopy-host: " + s);
export const makeDriver = (config) => (config.driver === "container" ? containerDriver(config) : microvmDriver(config, { log }));
/** (What answers there may be the account's own: never followed elsewhere, and only as much read as such an answer can have.) */
export const askBusy = async ({ url, key }) => { const r = await fetch(url + "/busy", { redirect: "manual", headers: { "x-coder-key": key }, signal: AbortSignal.timeout(5000) }), b = r.ok ? await readUpTo(r.body, 256 * 1024) : null; return b ? JSON.parse(b.toString()) : null; };

/** The whole host, started. `driver`, `env` and `fetchFn` can be given (tests). */
export async function serve({ config, env = process.env, driver = makeDriver(config), store = openStore(join(config.dataDir, "host.json")), sweepMs = 15_000, fetchFn = fetch, say = log, freeMb = freeMemoryMb, freeDiskGb = () => { const s = statfsSync(config.dataDir); return (s.bavail * s.bsize) / 2 ** 30; } }) {
  const secret = env[SECRETS.link];
  if (!secretOk(secret)) throw new Error(SECRETS.link + " is missing or shorter than 32 characters");
  await driver.ready();
  let ticker = null;
  const kick = () => { if (ticker) ticker.tick(); };
  const pool = makePool({ config, driver, store, log: say, askBusy, freeDiskGb, onRoom: kick, onEnded: kick });
  await pool.start({ freeMb: freeMb() });
  if (pool.limitMb < config.totalMemoryMb) say("NOT ENOUGH MEMORY: the settings let the computers use " + gb(config.totalMemoryMb) + " GB, which needs " + gb(memoryNeeded(config)) + " GB free here with each one's extra. Only " + gb(freeMb()) + " GB is free, so they get " + gb(pool.limitMb) + " GB together until this program starts again with more free.");
  if (!Object.values(config.machines).some((m) => m.memoryMb <= pool.limitMb)) throw new Error("this machine does not have enough free memory for even one computer");
  const server = makeServer({ pool, secret, log: say });
  server.requestTimeout = 120_000;
  await new Promise((ok, fail) => { server.once("error", fail); server.listen(config.port, config.listen, ok); });
  ticker = makeTicker({ url: config.workerUrl, secret, everyMs: config.tickSeconds * 1000, ready: pool.ready, fetchFn, log: say });
  ticker.start();
  const sweeps = setInterval(() => pool.sweep().catch((e) => say("the look failed: " + e.message)), sweepMs);
  const copy = ({ to, account = null } = {}) => { const dir = to || config.backupDir; if (!dir) throw new Error("say where: --to <folder on another disk>"); return backupAll({ pool, driver, dir, dataDir: config.dataDir, pass: env[SECRETS.backup], keep: config.backupKeep, only: account, log: say }); };
  let copied = "";
  const nightly = setInterval(() => { const d = new Date(); if (config.backupHour < 0 || d.getHours() !== config.backupHour || copied === d.toDateString()) return; copied = d.toDateString(); Promise.resolve().then(() => copy()).catch((e) => say("copies: " + e.message)); }, 60_000);

  // THE COMMANDS (status, backup…): over a socket only this program's own user can open.
  const doIt = {
    status: async () => ({ ...pool.status(), link: ticker.state }),
    backup: async (a) => copy(a), restore: (a) => restore({ pool, driver, file: a.file, pass: env[SECRETS.backup] }),
    update: (a) => pool.renew(a.id, "update"), recover: (a) => pool.renew(a.id, "recover"), reset: (a) => pool.renew(a.id, "reset"),
    sleep: async (a) => { const p = pool.toSleep(a.id); if (p) await p; return { ok: !!p }; },
  };
  mkdirSync(config.runDir, { recursive: true });
  const sock = join(config.runDir, "host.sock"); rmSync(sock, { force: true });
  const admin = http.createServer(async (req, res) => { let s = ""; for await (const c of req) s += c; let out; try { const a = JSON.parse(s || "{}"), f = doIt[req.url.slice(1)]; out = f ? await f(a) : { error: "no such command" }; } catch (e) { out = { error: e.message }; } res.end(JSON.stringify(out)); });
  admin.requestTimeout = 0; admin.timeout = 0;
  const mask = process.umask(0o177);
  try { await new Promise((ok, fail) => { admin.once("error", fail); admin.listen(sock, ok); }); } finally { process.umask(mask); }
  chmodSync(sock, 0o600);
  say("serving on " + config.listen + ":" + server.address().port + " with the " + driver.name + " driver");
  return { pool, server, ticker, driver, port: server.address().port, async stop() { clearInterval(sweeps); clearInterval(nightly); await ticker.stop(); admin.close(); server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); rmSync(sock, { force: true }); } };
}

/** What Cloudflare says of this machine, asked over IPv4: a computer has only that. */
export const myAddress = (site) => new Promise((ok, fail) => {
  const r = (site.startsWith("https:") ? https : http).get(site + "/cdn-cgi/trace", { family: 4, timeout: 10_000 }, (res) => { let s = ""; res.on("data", (d) => { if (s.length < 10_000) s += d; }); res.on("end", () => ok(res.statusCode === 200 ? s : "")); res.on("error", fail); });
  r.on("timeout", () => r.destroy(new Error("no answer in time"))); r.on("error", fail);
});
const command = (config, name, body) => new Promise((ok, fail) => {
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
    for (const [c, args, input, o] of setupSteps({ slots: config.maxComputers + 1, driver: config.driver, runDir: config.runDir, limits: limitRules(config) })) {
      try { await run(c, args, { input }); } catch (e) { if (!o || !o.soft) throw e; log("NOT LOADED, the limits on connections: " + e.message); }
    }
    return log("network rules loaded");
  }
  if (cmd === "home") {
    const a = homeAddress(await myAddress(config.workerUrl));
    if (!a) throw new Error("the home's address could not be told; the one before stays refused");
    await run(...NFT, { input: homeRules(a) });
    return log("the home's own address is refused to the computers");
  }
  if (cmd === "check") {
    process.umask(0o007); // (as the service has it: run by root with 022, the computer's own user could not write its disk)
    const driver = makeDriver(config);
    // (What is awake now holds some of the memory already.)
    const awakeMb = await command(config, "status", {}).then((s) => Number(s.usedMemoryMb) || 0, () => 0);
    const a = await look({ config, driver, awakeMb }); console.log(printed(a));
    let b = [];
    if (rest.includes("--boot")) { if (a.some((x) => !x.ok && ["KVM", "Firecracker", "Docker", "Network rules", "The computers' system"].includes(x.name))) console.log("  Put these right first; no computer was tried."); else { b = await bootCheck({ config, driver }); console.log(printed(b)); } }
    process.exitCode = [...a, ...b].every((x) => x.ok) ? 0 : 1; return;
  }
  const account = rest.find((x, i) => !x.startsWith("--") && !(rest[i - 1] || "").startsWith("--"));
  const asks = { status: {}, backup: { to: opt("to"), account: opt("account") }, restore: { file: account }, update: { id: account }, recover: { id: account }, reset: { id: account }, sleep: { id: account } };
  if (!asks[cmd]) { console.log("gloopy-host serve | check [--boot] | net | home | status | backup [--to folder] [--account id] | restore file | update, recover, reset, sleep account"); process.exitCode = 2; return; }
  const out = await command(config, cmd, asks[cmd]);
  console.log(JSON.stringify(out, null, 2));
  if (out.error || out.ok === false || (out.copies || []).some((c) => !c.ok && c.why !== "busy")) process.exitCode = 1;
}
const direct = () => { try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } };
if (direct()) main(process.argv.slice(2)).catch((e) => { console.error("gloopy-host: " + e.message); process.exit(1); });
