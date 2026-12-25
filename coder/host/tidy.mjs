// WHAT OLD VERSIONS LEAVE BEHIND (2026-12-25): `sudo gloopy-host tidy`, each night by itself (gloopy-tidy.timer) and at the end of an
// update. It keeps the system in use, the one before it, and any a computer still runs; everybody's files, copies and
// put-away computers are never touched. Logs and Docker's build store are kept under a size (config.mjs logsMb, buildCacheGb).
import { existsSync, lstatSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run as realRun } from "./run.mjs";

const HOUR = 60 * 60 * 1000, LOG_MOST = 5 * 1024 * 1024;
const text = (f) => { try { return readFileSync(f, "utf8").trim(); } catch { return ""; } };
/** The systems that must stay, by their names; null when the records can't be read (then nothing is deleted). */
export function systemsInUse(dataDir) {
  const dir = join(dataDir, "system"), keep = new Set(["current", "before", "next"].map((f) => text(join(dir, f))).filter(Boolean)), file = join(dataDir, "host.json");
  if (!keep.size) return null;
  if (existsSync(file)) {
    let d; try { d = JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
    if (d.goodImage) keep.add(d.goodImage);
    for (const m of Object.values(d.machines || {})) if (m.image && (m.awake || m.heldBack)) keep.add(m.image);
  }
  return keep;
}
export async function tidy({ config, run = realRun, now = Date.now, updateLog = "/var/log/gloopy-update.log", work = "/var/tmp" }) {
  let bytes = 0; const did = [];
  const old = (f, ms) => { try { return now() - statSync(f).mtimeMs > ms; } catch { return false; } };
  const dir = join(config.dataDir, "system"), keep = systemsInUse(config.dataDir);
  if (keep) { let n = 0; for (const f of readdirSync(dir)) { const m = /^([\w.-]+)\.ext4$/.exec(f), p = join(dir, f); if (m && !keep.has(m[1]) && old(p, HOUR)) { bytes += lstatSync(p).blocks * 512; rmSync(p); n++; } } if (n) did.push(n + (n === 1 ? " old system" : " old systems")); }
  // (A build that was cut short. One that runs now is younger.)
  for (const [d, re] of [[dir, /^build\.\w{6}$/], [work, /^kernel\.\w{6}$/]]) { let l = []; try { l = readdirSync(d); } catch { /* none */ } for (const f of l) if (re.test(f) && old(join(d, f), 24 * HOUR)) { rmSync(join(d, f), { recursive: true, force: true }); did.push("a build cut short"); } }
  const freed = async (cmd, args) => { try { const m = /(?:Total reclaimed space|Total|freed)[: ]+([\d.]+) ?([kKMGT]?)i?B/.exec((await run(cmd, args, { timeoutMs: 10 * 60_000 })).out); return m ? Number(m[1]) * { "": 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 }[m[2]] : 0; } catch { return -1; } };
  let d = await freed("docker", ["image", "prune", "--force"]); if (d > 0) { bytes += d; did.push("Docker's old images"); }
  // (The words for the size changed between Docker's versions.)
  d = await freed("docker", ["builder", "prune", "--force", "--keep-storage", config.buildCacheGb + "GB"]); if (d < 0) d = await freed("docker", ["builder", "prune", "--force", "--max-used-space", config.buildCacheGb + "GB"]);
  if (d > 0) { bytes += d; did.push("Docker's build store"); }
  await run("journalctl", ["--vacuum-size=" + config.logsMb + "M"], { timeoutMs: 120_000 }).catch(() => {});
  try { if (statSync(updateLog).size > LOG_MOST) { const s = readFileSync(updateLog); writeFileSync(updateLog, s.subarray(s.length - LOG_MOST / 5)); did.push("the update's log"); } } catch { /* none */ }
  return did.length ? "Tidied: " + did.join(", ") + (bytes > 1e8 ? " (" + Math.round(bytes / 1e8) / 10 + " GB)" : "") + "." : "Nothing to tidy.";
}
