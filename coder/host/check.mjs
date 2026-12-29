// GLOOPY'S HOST: THE SELF-CHECK (2026-12-24): `gloopy-host check` looks at this machine and says what is right and what is not.
// `gloopy-host check --boot` also makes a real computer, tries every wall from the inside, puts it to sleep, wakes it, says
// how long each took, and removes it again. Nothing secret is shown: only whether each secret is there.
import net from "node:net";
import { networkInterfaces, totalmem, userInfo } from "node:os";
import { accessSync, constants, existsSync, readFileSync, readdirSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { run as realRun } from "./run.mjs";
import { DEFAULTS, SECRETS, fitsAtOnce, memoryNeeded, memoryWeHave } from "./config.mjs";
import { secretOk } from "../src/gloopy-link.mjs";
import { KEY_MIN, opensWith } from "./backup.mjs";
import { awayDirOf } from "./places.mjs";
import { rules, rulesId, limitRules } from "./net.mjs";
import { newKey } from "./store.mjs";

/** Memory this machine can give out now, without swapping (Linux's own estimate). */
export const freeMemoryMb = (text = readFileSync("/proc/meminfo", "utf8")) => Math.floor(Number(/^MemAvailable:\s+(\d+)/m.exec(text)[1]) / 1024);
/** On WSL: what is free on the Windows disk this Linux's own disk is a file on (config.mjs windowsDisk), in GB; elsewhere null. */
export function windowsFreeGb(config, version = (() => { try { return readFileSync("/proc/version", "utf8"); } catch { return ""; } })()) {
  if (!config.windowsDisk || !/microsoft/i.test(version)) return null;
  try { const s = statfsSync(config.windowsDisk); return (s.bavail * s.bsize) / 2 ** 30; } catch { return null; }
}
/** The room there really is, in GB: on WSL this Linux's disk is a file on Windows' disk, so the smaller of the two counts (2026-12-29). */
export function roomGb(config, { own = (d) => { const s = statfsSync(d); return (s.bavail * s.bsize) / 2 ** 30; }, windows = windowsFreeGb } = {}) {
  const w = windows(config), o = own(config.dataDir);
  return w === null ? o : Math.min(o, w);
}
/** What the computers' kernel can do: a TUN device (Full internet and Docker in a chat), looked for in the kernel itself. */
export function kernelSay(file) {
  let k; try { k = readFileSync(file); } catch { throw new Error("there is none yet: run sudo ./image/build-rootfs.sh"); }
  if (!k.includes("Universal TUN/TAP device driver")) throw new Error("it has no TUN device, so chats with Full internet reach websites only, and Docker in a chat has no network: run sudo gloopy-host update, which builds one that has it");
  return ((/Linux version (\S+)/.exec(k.subarray(Math.max(0, k.indexOf("Linux version ")), k.indexOf("Linux version ") + 80).toString("latin1")) || [])[1] || "ready") + ", with a TUN device";
}
export const gb = (mb) => Math.round(mb / 102.4) / 10;
/** The two secrets in the service's own file, only to say whether each is set: never printed. */
const secretsIn = (text) => Object.fromEntries(Object.values(SECRETS).map((k) => [k, (new RegExp("^" + k + "=(.*)$", "m").exec(text) || [])[1]]).filter(([, v]) => v).map(([k, v]) => [k, v.trim().replace(/^(["'])(.*)\1$/, "$2")]));
/** Which computers can be awake at once, in words. */
export function awakeWords(c) {
  const { gloopy: g, coder: k } = c.machines, out = [];
  if (g) out.push(fitsAtOnce(c) + " of Mate's");
  if (k) out.push(g && k.memoryMb + g.memoryMb <= c.totalMemoryMb ? "one of Coder's and one of Mate's" : fitsAtOnce(c, "coder") + " of Coder's");
  return out.join(", or ") + " awake at once" + (k ? "" : "; none of Coder's: one takes " + gb(DEFAULTS.machines.coder.memoryMb) + " GB");
}
export async function look({ config, driver, env = process.env, status = null, run = realRun, fetchFn = fetch, now = Date.now, totalMb = totalmem() / 1048576, freeMb = freeMemoryMb, awakeMb = 0, uid = userInfo().uid, kvmNested = (k) => { try { return readFileSync("/sys/module/" + k + "/parameters/nested", "utf8"); } catch { return ""; } }, secretsText = () => { try { return readFileSync("/etc/gloopy/secrets.env", "utf8"); } catch { return ""; } }, freeGb = () => roomGb(config) }) {
  const out = [], add = (ok, name, say) => out.push({ ok, name, say });
  const tries = async (name, f) => { try { add(true, name, await f()); } catch (e) { add(false, name, String(e.message || e).slice(0, 300)); } };
  add(Number(process.versions.node.split(".")[0]) >= 22, "Node", process.versions.node + " (22 or newer)");
  // (`sudo gloopy-host check` is root's, for a moment. What counts is the user the service runs as, and the secrets it is given.)
  if (uid === 0 && config.driver === "microvm") {
    await tries("No admin rights", async () => { const u = (await run("systemctl", ["show", "-p", "User", "--value", "gloopy-host.service"])).out.trim(); if (!u || u === "root" || u === "0") throw new Error("the host would run as root: run sudo gloopy-host install"); return "the host runs as " + u; });
    env = { ...secretsIn(secretsText()), ...env };
  } else add(uid !== 0, "No admin rights", uid === 0 ? "this runs as root: run the host as its own user (install.sh makes it)" : "runs as " + userInfo().username);
  add(secretOk(env[SECRETS.link]), SECRETS.link, secretOk(env[SECRETS.link]) ? "is set" : "is missing or shorter than 32 characters");
  const bk = String(env[SECRETS.backup] || "").trim().length >= KEY_MIN;
  add(bk || !config.backupDir, SECRETS.backup, bk ? "is set" : config.backupDir ? "is missing or shorter than " + KEY_MIN + " characters" : "is not set: no copies are made");
  // (A key that was changed or typed again wrongly is found here, not when somebody's computer can't come back, 2026-12-29. The newest of each folder.)
  if (bk) {
    const newest = [awayDirOf(config), config.backupDir].map((d) => { try { const f = readdirSync(d).filter((x) => /^gl-[0-9a-f]{20}-[\dTZ]+\.glbak$/.test(x)).sort((a, b) => (a.slice(24) < b.slice(24) ? -1 : 1)).pop(); return f && join(d, f); } catch { return ""; } }).filter(Boolean);
    if (newest.length) await tries("The copies open with the key", async () => { for (const f of newest) if (!(await opensWith(f, env[SECRETS.backup]))) throw new Error(f + " does not open with GLOOPY_BACKUP_KEY. If the key was changed, put the one before back in /etc/gloopy/secrets.env, then sudo systemctl restart gloopy-host: without it these copies can't be used"); return "the newest one was tried"; });
  }
  // (Each computer's extra is on top of the total, so 16 GB and 8 GB fit in 24 GB together.)
  const need = memoryNeeded(config), free = freeMb() + awakeMb;
  add(free >= need, "Memory", "the computers may use " + gb(config.totalMemoryMb) + " GB together (" + awakeWords(config) + "), which needs " + gb(need) + " GB free; " + gb(free) + " GB of this machine's " + gb(totalMb) + " GB is free" + (free >= need ? "" : ". NOT ENOUGH: give it more (on WSL: memory= in .wslconfig) or lower totalMemoryMb; until then they get " + gb(memoryWeHave(config, free)) + " GB"));
  await tries("Disk", async () => { const f = freeGb(config.dataDir); if (f < config.diskFloorGb) throw new Error(Math.round(f) + " GB free: under " + config.diskFloorGb + " GB no new computers are made"); const w = windowsFreeGb(config); return Math.round(f) + " GB free in " + config.dataDir + (w !== null && w <= f ? " (what Windows' own disk has left: this Linux's disk is a file on it)" : ""); });
  await tries("Network rules", async () => {
    const got = (() => { try { return readFileSync(join(config.runDir, "net-ready"), "utf8").trim(); } catch { throw new Error("not loaded: start gloopy-net.service"); } })();
    if (got !== rulesId(rules())) throw new Error("an older version is loaded: sudo gloopy-host net && sudo gloopy-host home");
    return "loaded";
  });
  await tries("Limits on connections", async () => {
    let got = ""; try { got = readFileSync(join(config.runDir, "net-limits"), "utf8").trim(); } catch { /* none */ }
    if (got !== rulesId(limitRules(config))) throw new Error((got ? "older ones are loaded" : "not loaded") + ": sudo gloopy-host net && sudo gloopy-host home");
    return config.openConnections + " open and " + config.newConnections + " new a second for each computer (0: no limit)";
  });
  // (Only root can read the rules themselves.)
  if (uid === 0) await tries("The home's own address", async () => {
    if (!/elements = \{ *\d/.test((await run("nft", ["list", "set", "inet", "gloopy", "home"])).out)) throw new Error("not refused yet, so a computer may reach the router's page: sudo systemctl start gloopy-home");
    return "refused to the computers";
  });
  if (config.driver === "microvm") {
    await tries("KVM", async () => { if (!existsSync("/dev/kvm")) throw new Error("there is no /dev/kvm: turn on virtualization in the BIOS (and nestedVirtualization in .wslconfig on WSL 2)"); accessSync("/dev/kvm", constants.F_OK); return "/dev/kvm is there"; });
    // (A computer that could make computers of its own reaches far more of this machine's kernel: Firecracker's own guide says to turn it off.)
    await tries("No virtualization inside a computer", async () => {
      const on = ["kvm_intel", "kvm_amd"].find((k) => /^[Y1]/.test(kvmNested(k)));
      if (on) throw new Error("a computer could use it: run sudo gloopy-host install, then restart this Linux (on Windows: wsl --shutdown)");
      return "off";
    });
    await tries("Firecracker", async () => (await run("firecracker", ["--version"])).out.split("\n")[0]);
    await tries("Starting units", async () => { await run("systemctl", ["cat", "gloopy-vm@1.service"]); return "gloopy-vm@.service is installed"; });
  } else {
    await tries("Docker", async () => (await run("docker", ["version", "--format", "{{.Server.Version}}"])).out.trim());
    add(config.ownerAccounts.length > 0, "Owner's accounts", config.ownerAccounts.length ? config.ownerAccounts.length + " may use containers; everybody else is refused" : "ownerAccounts is empty: nobody can use a container");
  }
  // (Without a TUN device a chat with Full internet has no direct link: it goes through the gate, websites only.)
  if (config.driver === "microvm") await tries("The computers' kernel", async () => kernelSay(join(config.dataDir, "system", "vmlinux")));
  await tries("The computers' system", async () => { await driver.ready(); return driver.image().slice(0, 40); });
  // (After a restart of this machine nobody types anything: systemd must be told to start each of these.)
  if (config.driver === "microvm") await tries("Starts by itself", async () => {
    const off = [];
    for (const u of UNITS) { const said = (await run("systemctl", ["is-enabled", u], { okCodes: [0, 1, 4] })).out.trim(); if (/^(disabled|masked|not-found|)$/.test(said)) off.push(u); }
    if (off.length) throw new Error(off.join(", ") + " would not start after a restart: run sudo gloopy-host install");
    return "after a restart of this Linux";
  });
  await tries("The tunnel", async () => {
    const said = (await run("systemctl", ["is-active", "cloudflared"], { okCodes: [0, 1, 3, 4] })).out.trim();
    if (/^(inactive|failed|activating|unknown|)$/.test(said)) throw new Error("cloudflared is not running, so the website can't reach this machine: sudo systemctl restart cloudflared (README.md, step 6)");
    return "is running";
  });
  if (status && status.started) add(true, "Last start", status.started.words);
  add(true, "Newer code by itself", keyThere() ? "the signing key is in this code" : "not yet: the signing key is not made (coder/README.md, \"Signed agent updates\"). Until then `sudo gloopy-host update` brings new code");
  await tries("The clock and the Worker", async () => {
    const r = await fetchFn(config.workerUrl + "/health", { signal: AbortSignal.timeout(10_000) });
    const off = Math.abs(now() - Date.parse(r.headers.get("date") || "")) / 1000;
    if (!(off < 45)) throw new Error("this machine's clock is " + Math.round(off) + " s off (a minute off and every request is refused): sudo hwclock -s, or turn on time sync");
    return "reached; the clock agrees to " + Math.round(off) + " s";
  });
  return out;
}

export const UNITS = ["gloopy-net.service", "gloopy-host.service", "gloopy-home.timer", "gloopy-tidy.timer"];
/** Whether this code has the public key newer code is checked with (install.sh brings the file along). */
export function keyThere(file = new URL("../desktop/agent-signing-key.js", import.meta.url)) { try { return !/^const AGENT_PUBLIC_KEY = ""/m.test(readFileSync(file, "utf8")); } catch { return false; } }

/** The walls and the sleep, tried for real with one computer in the spare slot, of each kind in turn. `image`, `memoryMb`: with that system, in at most that much memory. */
export async function bootCheck({ config, driver, log = () => {}, image = "", memoryMb = 0 }) {
  const out = [];
  for (const kind of Object.keys(config.machines)) for (const x of await bootOne({ config, driver, kind, log, image, memoryMb })) out.push({ ...x, name: (kind === "gloopy" ? "" : "Coder's: ") + x.name });
  return out;
}
async function bootOne({ config, driver, kind, log, image, memoryMb }) {
  const out = [], add = (ok, name, say) => out.push({ ok, name, say });
  // (The spare slot. After maxComputers was made smaller the first ones past it may still hold somebody's computer.)
  const held = new Set((driver.holders ? driver.holders() : []).filter((h) => h.name !== "gl-selfcheck").map((h) => h.slot)); let slot = config.maxComputers + 1; while (held.has(slot)) slot++;
  const m = { name: "gl-selfcheck", slot, key: newKey(), ...config.machines[kind], kind, diskGb: 5, account: "self-check" };
  if (memoryMb && memoryMb < m.memoryMb) m.memoryMb = memoryMb;
  const how = image ? { image } : {};
  const listener = net.createServer((s) => s.end()); // (a service of this machine's, open on every address)
  await new Promise((ok) => listener.listen(0, "0.0.0.0", ok));
  const port = listener.address().port;
  try {
    let t = Date.now();
    await driver.create(m);
    const one = await driver.start(m, how);
    m.image = image || driver.image();
    add(true, "Start", "a new computer in " + (Date.now() - t) + " ms"); log("started");
    const mine = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === "IPv4" && !a.internal).map((a) => a.address);
    let gateway = ""; try { gateway = /default via (\S+)/.exec((await realRun("ip", ["route"])).out)[1]; } catch { /* none */ }
    const shut = [...mine.map((a) => [a, port]), ...mine.map((a) => [a, config.port]), ...(gateway ? [[gateway, 80], [gateway, 443], [gateway, 53]] : []), ["169.254.169.254", 80], ["192.168.1.1", 80], ["10.0.0.1", 80]];
    const r = await driver.probe(m, [...shut, ["1.1.1.1", 443]]);
    const holes = shut.filter((_, i) => r[i]).map((x) => x.join(":"));
    add(!holes.length, "Walls", holes.length ? "OPEN FROM INSIDE: " + holes.join(", ") : "this machine, the home network and private addresses can't be reached from inside (" + shut.length + " tried)");
    add(r.at(-1) === true, "Internet", r.at(-1) ? "reached from inside" : "not reached from inside");
    const refused = await fetch(one.url + "/busy", { headers: { connection: "close" } }).then((x) => x.status, () => 0);
    add(refused === 403, "Its own lock", refused === 403 ? "refuses a request without its key" : "answered " + refused);
    if (kind === "coder") {
      const ask = (method, path, body) => fetch(one.url + path, { method, headers: { "x-coder-key": m.key, "content-type": "application/json", connection: "close" }, body, signal: AbortSignal.timeout(60_000) }).then((x) => x.json().then((j) => ({ status: x.status, ...j })), (e) => ({ status: 0, error: e.message }));
      const two = await Promise.all(["check-a", "check-b"].map((c) => ask("POST", "/c/" + c + "/warm", JSON.stringify({ project: c }))));
      const b = await ask("GET", "/busy");
      add(two.every((x) => x.ok) && b.chats === 2, "Two chats", two.every((x) => x.ok) ? "each has a service of its own" : "did not start: " + (two.find((x) => !x.ok).error || ""));
      // (Without them the chats are still apart, by user; only their ports are shared.)
      add(b.walls === true, "Walls between its chats", b.walls === true ? "each chat has its own files, programs and network" : "this computer can't make them: chats are apart by user, and share ports");
      add(b.box === true, "A sandbox for the commands", b.box === true ? "what a chat runs can't change its own service" : "it can't be made here: a chat's commands run as a user without rights, behind the chat's walls");
      add(b.limits === true, "Memory for each chat", b.limits === true ? "one chat can't take all of it" : "this computer's kernel can't limit it: one chat may take all of it");
      const d = await ask("POST", "/drop", '{"chat":"check-a"}'); add(d.ok === true, "Deleting a chat", d.ok ? "its files are gone" : String(d.error));
    }
    t = Date.now(); await driver.sleep(m); add(!(await driver.alive(m)), "Sleep", Date.now() - t + " ms");
    t = Date.now(); const two = await driver.start(m, how);
    // (From its disk, the programs that ran in it are gone: its sleep did not keep them.)
    const kept = two.how !== "from its disk"; add(kept, "Wake", Date.now() - t + " ms, " + (two.how || "") + (kept ? "" : ": its sleep was not kept, the reason is in the lines above"));
    const well = await fetch(two.url + "/busy", { headers: { "x-coder-key": m.key, connection: "close" } }).then((x) => x.status, () => 0);
    add(well === 200, "After waking", well === 200 ? "answers" : "answered " + well);
  } catch (e) { add(false, "A real computer", String(e.message || e).slice(0, 400)); }
  finally { listener.close(); await driver.kill(m).catch(() => {}); await driver.remove(m).catch((e) => add(false, "Tidying up", e.message)); }
  return out;
}
export const printed = (list) => list.map((x) => (x.ok ? "  ok   " : "  NO   ") + x.name + ": " + x.say).join("\n");
