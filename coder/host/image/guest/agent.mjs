// INSIDE THE MICROVM (2026-12-24), as root: starts the machine's code (/app/server.mjs; Coder's: /app/coder-hub.mjs) with its settings and starts it again
// if it ends; and answers the host, on port 8081 with the computer's own key, for the few things only the inside can do:
//   POST /clock { now }   the time, after waking (the computer's clock stood still while it slept)
//   POST /quiet           everything written to the disk, and memory it doesn't need given back, before it sleeps
//   POST /off             a clean end
//   POST /probe { to }    which of these addresses can be opened from here (the host's self-check of its network rules)
import http from "node:http";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";

const conf = JSON.parse(readFileSync("/dev/vdc", "utf8").replace(/\0+$/, ""));
const env = { PATH: process.env.PATH, HOME: "/root", LANG: "C.UTF-8", NODE_ENV: "production", CODER_IMAGE: "full", GLOOPY_SCREEN: "on", CHROME_PATH: "/usr/bin/google-chrome", CODER_RUN_UID: "1001", CODER_RUN_GID: "1001", GLOOPY_WEB_UID: "1002", GLOOPY_WEB_GID: "1002", CODER_DATA: "/data", CODER_CONTROL_KEY: conf.key, CODER_IMAGE_REF: conf.system };
// (Coder's computer has every cloud chat of the account in it, each with a service of its own: container/coder-hub.mjs.)
const CODE = conf.kind === "coder" ? "/app/coder-hub.mjs" : "/app/server.mjs";
if (conf.kind === "coder") { delete env.GLOOPY_SCREEN; if (conf.site) env.CODER_CODE_FROM = conf.site; } // (where its hub asks for newer code: code-updates.mjs)
// (Mate's: this program asks, and moves its one service to newer code when nothing runs: mate-code.mjs, 2026-12-25.)
let mate = null;
if (conf.kind !== "coder" && conf.site) try {
  const log = (s) => console.log("gloopy: " + s);
  const [{ codeUpdates }, { mateCode }, { MACHINE_LEVEL }] = await Promise.all([import("./code-updates.mjs"), import("./mate-code.mjs"), import("/app/coder-hub.mjs")]);
  env.CODER_CODE_SAYS = "/run/coder-code.json";
  mate = mateCode({ code: codeUpdates({ site: conf.site, level: MACHINE_LEVEL, log }), key: conf.key, env: { ...env, MATE_OWN: CODE }, says: env.CODER_CODE_SAYS, log });
} catch (e) { console.log("gloopy: this machine keeps its image's code: " + e.message); }
let child = null, ending = false, quick = 0;
function up() {
  const at = Date.now(), use = mate ? mate.next() : null;
  child = spawn("node", [use ? use.server : CODE], { cwd: "/app", env: use ? { ...env, CODER_CODE_AT: use.dir } : env, stdio: "inherit" });
  child.on("exit", (code, sig) => {
    child = null;
    if (ending) return;
    if (mate) mate.ended(Date.now() - at);
    quick = Date.now() - at < 10_000 ? quick + 1 : 0;
    console.log("gloopy: the machine's code ended (" + (sig || code) + "), starting it again");
    setTimeout(up, Math.min(30_000, 500 * 2 ** quick));
  });
}
up();
if (mate) { const look = () => mate.look().then((move) => { if (move && child && !ending) { console.log("gloopy: moving to the newest code"); child.kill("SIGTERM"); } }, (e) => console.log("gloopy: " + e.message)); look(); setInterval(look, 30_000); }
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
async function off() {
  ending = true;
  if (child) { const gone = new Promise((ok) => child.once("exit", ok)); child.kill("SIGTERM"); await Promise.race([gone, new Promise((ok) => setTimeout(ok, 8000))]); }
  spawnSync("sync");
  writeFileSync("/proc/sysrq-trigger", "b"); // (Firecracker ends when its guest restarts)
}
http.createServer((req, res) => {
  const say = (st, o) => { res.writeHead(st, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (!same(req.headers["x-coder-key"] || "", conf.key)) return say(403, { error: "not allowed" });
  let s = "";
  req.on("data", (c) => { s += c; if (s.length > 10_000) req.destroy(); });
  req.on("end", () => {
    try {
      if (req.method === "POST" && req.url === "/clock") {
        const now = Number(JSON.parse(s).now);
        if (!(now > 1.7e12)) return say(400, { error: "no time" });
        const r = spawnSync("date", ["-u", "-s", "@" + (now / 1000).toFixed(3)]);
        return say(r.status === 0 ? 200 : 500, { ok: r.status === 0, now: Date.now() });
      }
      if (req.method === "POST" && req.url === "/quiet") {
        spawnSync("sync"); try { writeFileSync("/proc/sys/vm/drop_caches", "3"); writeFileSync("/proc/sys/vm/compact_memory", "1"); } catch { /* only smaller */ }
        spawnSync("fstrim", ["/data"]);
        return say(200, { ok: true });
      }
      if (req.method === "POST" && req.url === "/off") { say(200, { ok: true }); setTimeout(off, 50); return; }
      if (req.method === "POST" && req.url === "/probe") {
        const one = ([host, port]) => new Promise((ok) => { const c = net.connect({ host, port }); const end = (v) => { c.destroy(); ok(v); }; c.setTimeout(3000, () => end(false)); c.on("connect", () => end(true)); c.on("error", () => end(false)); });
        Promise.all(JSON.parse(s).to.slice(0, 50).map(one)).then((r) => say(200, r));
        return;
      }
      say(404, { error: "not found" });
    } catch (e) { say(400, { error: String(e.message).slice(0, 200) }); }
  });
}).listen(8081);
