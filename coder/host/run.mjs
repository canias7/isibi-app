// GLOOPY'S HOST: other programs, run without a shell; an error says which one and its last words.
import { spawn } from "node:child_process";

export function run(cmd, args, { input = null, timeoutMs = 60_000, env = process.env, okCodes = [0] } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, args, { env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "", late = false;
    const t = setTimeout(() => { late = true; p.kill("SIGKILL"); }, timeoutMs);
    p.stdout.on("data", (d) => { if (out.length < 4e6) out += d; });
    p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("error", (e) => { clearTimeout(t); fail(new Error(cmd + " could not be run (" + (e.code || e.message) + ")")); });
    p.on("close", (code) => { clearTimeout(t); if (okCodes.includes(code)) ok({ out, err, code }); else fail(new Error(cmd + " " + String(args[0] || "") + (late ? " took too long" : " failed (" + code + ")") + ": " + err.trim().split("\n").slice(-2).join(" ").slice(0, 300))); });
    p.stdin.on("error", () => {});
    p.stdin.end(input === null ? undefined : input);
  });
}
/** One whose output goes to a stream, or whose input comes from one (copies of a disk). */
export function pipe(cmd, args, { from = null, to = null } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, args, { stdio: [from ? "pipe" : "ignore", to ? "pipe" : "ignore", "pipe"] });
    let err = "", code = null, wrote = !to, bad = null;
    const end = () => { if (bad) return fail(bad); if (code === null || !wrote) return; if (code === 0) ok(); else fail(new Error(cmd + " failed (" + code + "): " + err.trim().slice(-300))); };
    p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("error", (e) => { bad = e; end(); });
    if (from) { from.on("error", (e) => { bad = e; p.kill("SIGKILL"); end(); }); p.stdin.on("error", () => {}); from.pipe(p.stdin); }
    if (to) { to.on("error", (e) => { bad = e; p.kill("SIGKILL"); end(); }); p.stdout.pipe(to, { end: false }); p.stdout.on("end", () => { wrote = true; end(); }); }
    p.on("close", (c) => { code = c; end(); });
  });
}
/**
 * A BODY READ UP TO `max` BYTES, or null when it is longer, or when `take(bytes)` says there is no room for more (2026-12-24).
 * Whoever has a computer may have changed what answers there, and an answer without an end would fill this program's memory:
 * every account's.
 */
export async function readUpTo(body, max, take = () => true) {
  const parts = []; let n = 0;
  if (body) for await (const c of body) { n += c.length; if (n > max || !take(c.length)) return null; parts.push(c); } // (leaving the loop ends the connection)
  return Buffer.concat(parts);
}
/** Waits until the computer's own code answers. (Never followed elsewhere: this machine reaches the home network, a computer must not.) */
export async function untilWell(url, { ms = 60_000, every = 200, stillThere = async () => true, fetchFn = fetch } = {}) {
  const end = Date.now() + ms;
  for (let n = 0; Date.now() < end; n++) {
    const r = await fetchFn(url + "/health", { redirect: "manual", signal: AbortSignal.timeout(2000) }).catch(() => null);
    if (r && r.ok) { await r.body?.cancel().catch(() => {}); return true; }
    if (n % 10 === 9 && !(await stillThere())) throw new Error("the computer stopped while it was starting");
    await new Promise((ok) => setTimeout(ok, every));
  }
  throw new Error("the computer did not answer in " + Math.round(ms / 1000) + " seconds");
}
