// THE APP PREVIEW OF A CLOUD CHAT (2026-12-25): a web app that runs in the chat on the cloud computer (`npm run dev`), for its owner to
// see. This is the computer's part: which ports something of this chat's listens on, and one request at a time passed to one of them.
// Who may ask is decided before (src/coder-apppreview.mjs, the Worker).
//
// ONLY THIS CHAT'S OWN PROGRAMS. Its commands run in a network of their own (coder-room.mjs), and a port counts only when the program that
// listens on it is one of the chat's own (the AI's user, or a user of its sandbox): never this service, Coder's gate, or another chat.
// It is looked at again at every request. Requests go to this computer's own address inside that network, nowhere else.
import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ROOM_NS, NSENTER } from "./coder-room.mjs";
import { SBX_BASE, SBX_RANGE } from "./coder-sandbox.mjs";

const HERE = fileURLToPath(import.meta.url);
const DIR = "/run/coder-preview", SOCK = DIR + "/door.sock";
const WAIT_MS = 60_000, BODY_MAX = 40 * 1024 * 1024;
/** Ports that are never a web page: databases, debuggers, mail. */
const NOT_WEB = new Set([22, 25, 53, 465, 587, 1433, 1521, 2181, 3306, 5432, 5433, 5672, 6379, 9042, 9092, 9229, 9230, 11211, 24678, 27017, 27018]);
const LIKELY = [3000, 5173, 8080, 8000, 4321, 4200, 5000, 3001, 5174, 8888, 80];

/** The ports in /proc/net/tcp (or tcp6)'s text that something listens on, with whose it is. */
export function listening(text) {
  const out = [];
  for (const l of String(text || "").split("\n").slice(1)) {
    const f = l.trim().split(/\s+/); if (f.length < 8 || f[3] !== "0A") continue;
    const [addr, port] = f[1].split(":"); out.push({ port: parseInt(port, 16), uid: Number(f[7]), addr });
  }
  return out;
}
/** Those a person can look at, the likeliest first. `mine(uid)`: whether it is the chat's own. */
export function portsOf(rows, mine) {
  const l = [...new Set(rows.filter((r) => r.port > 0 && mine(r.uid) && !NOT_WEB.has(r.port)).map((r) => r.port))];
  const rank = (p) => { const i = LIKELY.indexOf(p); return i >= 0 ? i : p < 32768 ? 100 : 200; };
  return l.sort((a, b) => rank(a) - rank(b) || a - b).slice(0, 20);
}
const readRows = () => ["tcp", "tcp6"].flatMap((f) => { try { return listening(readFileSync("/proc/self/net/" + f, "utf8")); } catch { return []; } });
/** Connects to a port here, whichever of this computer's two own addresses it listens on. */
const reach = (port) => new Promise((ok, no) => {
  const go = (hosts) => { const s = net.connect({ port, host: hosts[0] }); s.once("connect", () => { s.removeAllListeners("error"); ok(s); }); s.once("error", (e) => (hosts.length > 1 ? go(hosts.slice(1)) : no(e))); };
  go(["127.0.0.1", "::1"]);
});

// ── IN THE CHAT'S NETWORK: a small program of root's, asked over a socket only root can open: "ports", or "<port>" and then the bytes. ──
if (process.argv[1] === HERE && process.argv[2] === "door") {
  const s = net.createServer((c) => {
    c.on("error", () => c.destroy());
    let got = Buffer.alloc(0);
    const first = (d) => {
      got = Buffer.concat([got, d]); const at = got.indexOf(10); if (at < 0) { if (got.length > 100) c.destroy(); return; }
      c.off("data", first); c.pause();
      const ask = got.subarray(0, at).toString(), rest = got.subarray(at + 1);
      if (ask === "ports") return c.end(JSON.stringify(readRows()));
      reach(Number(ask)).then((to) => { to.on("error", () => c.destroy()); c.write("ok\n"); if (rest.length) to.write(rest); c.pipe(to); to.pipe(c); }, () => c.destroy());
    };
    c.on("data", first);
  });
  s.on("error", () => process.exit(1));
  s.listen(process.argv[3], () => process.stdout.write("ready\n"));
}

const HOP = /^(connection|keep-alive|proxy-.*|te|trailer|transfer-encoding|upgrade|host|content-length|expect)$/i;

export function makePreview({ inRoom = () => false, uid = null, only = null, waitMs = WAIT_MS } = {}) {
  const mine = (u) => (Number.isInteger(uid) ? u === uid || (u >= SBX_BASE && u < SBX_BASE + SBX_RANGE) : !!only && u === process.getuid()); // (no user of its own: nothing, but for the tests)
  let door = null, opening = null;
  /** The program in the chat's network, started when it is first needed. */
  const doorUp = () => {
    if (door && door.exitCode === null && door.signalCode === null) return Promise.resolve(true);
    return (opening ||= new Promise((ok) => {
      mkdirSync(DIR, { recursive: true, mode: 0o700 }); rmSync(SOCK, { force: true });
      const p = spawn(NSENTER, ["--net=" + ROOM_NS, "--", process.execPath, HERE, "door", SOCK], { cwd: "/", env: {}, stdio: ["ignore", "pipe", "ignore"] });
      const t = setTimeout(() => { p.kill("SIGKILL"); ok(false); }, 8000);
      p.once("error", () => { clearTimeout(t); ok(false); }); p.once("exit", () => { clearTimeout(t); ok(false); });
      p.stdout.once("data", () => { clearTimeout(t); door = p; ok(true); });
    }).finally(() => { opening = null; }));
  };
  const asked = (what) => new Promise((ok, no) => { const c = net.connect(SOCK, () => c.write(what + "\n")); c.once("error", no); ok(c); });
  async function rows() {
    if (!inRoom()) return readRows();
    if (!(await doorUp())) return [];
    const c = await asked("ports"); let s = ""; for await (const d of c) s += d;
    try { return JSON.parse(s); } catch { return []; }
  }
  const ports = async () => { const l = await rows().catch(() => []); return portsOf(only ? l.filter((r) => only(r.port)) : l, mine); };
  async function to(port) {
    if (!inRoom()) return reach(port);
    if (!(await doorUp())) throw new Error("no way in");
    const c = await asked(String(port));
    // (Its "ok" is all that comes before the request is sent: a server on a port says nothing first.)
    await new Promise((ok, no) => { c.once("data", () => ok()); c.once("close", () => no(new Error("refused"))); });
    return c;
  }

  /**
   * ONE REQUEST: { port, method, path, headers: [[name, value]], body (base64) }. The answer is one line, ":" and { status, headers }, and
   * then the bytes as they came; as server-sent events when that is what the app sends, so they come as they are said.
   */
  async function pass(b, res) {
    const no = (o) => { if (res.headersSent) return res.destroy(); res.writeHead(200, { "content-type": "application/json", "x-coder-machine": "1" }); res.end(JSON.stringify({ ok: false, ...o })); };
    const port = Number(b.port), path = String(b.path || "/"), method = String(b.method || "GET").toUpperCase();
    if (!Number.isInteger(port) || !/^\/[^\r\n]*$/.test(path) || !/^[A-Z]{1,20}$/.test(method) || method === "CONNECT") return no({ why: "bad request" });
    if (!(await ports()).includes(port)) return no({ none: true });
    let s; try { s = await to(port); } catch { return no({ none: true }); }
    s.on("error", () => {});
    const headers = {}; for (const [k, v] of Array.isArray(b.headers) ? b.headers : []) if (typeof k === "string" && typeof v === "string" && /^[\w-]{1,100}$/.test(k) && !HOP.test(k)) headers[k.toLowerCase()] = v;
    const body = b.body ? Buffer.from(String(b.body), "base64") : null;
    await new Promise((done) => {
      const q = http.request({ method, path, headers: { ...headers, host: "localhost:" + port, connection: "close", ...(body ? { "content-length": body.length } : {}) }, createConnection: () => s }, (r) => {
        clearTimeout(t);
        const list = []; for (let i = 0; i < r.rawHeaders.length; i += 2) if (!HOP.test(r.rawHeaders[i])) list.push([r.rawHeaders[i], r.rawHeaders[i + 1]]);
        const live = /^text\/event-stream/i.test(r.headers["content-type"] || "");
        if (Number(r.headers["content-length"]) > BODY_MAX) { q.destroy(); no({ big: true }); return done(); }
        res.writeHead(200, { "content-type": live ? "text/event-stream" : "application/octet-stream", "x-coder-machine": "1" });
        res.write(":" + JSON.stringify({ status: r.statusCode, headers: list }) + "\n");
        r.pipe(res); r.on("error", () => { res.destroy(); done(); }); r.on("end", done); res.on("close", () => { q.destroy(); done(); });
      });
      const t = setTimeout(() => { q.destroy(); no({ slow: true }); done(); }, waitMs);
      q.on("error", () => { clearTimeout(t); no({ broke: true }); done(); });
      q.end(body || undefined);
    });
  }
  return { list: async () => ({ ok: true, ports: await ports() }), pass, end: () => { if (door) door.kill("SIGKILL"); door = null; } };
}
