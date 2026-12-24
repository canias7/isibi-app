// WHICH `sleep` COMMANDS RUN ON THIS COMPUTER (2026-12-24): their pids, to see that a stopped command, or one the app was closed over,
// is really gone. On a Mac and on Linux those with that time; on Windows every sleep.exe, as Git Bash shows Windows no arguments.
const { execFileSync } = require("node:child_process");
function sleeps(seconds) {
  const win = process.platform === "win32";
  try {
    const out = execFileSync(win ? "tasklist" : "ps", win ? ["/FI", "IMAGENAME eq sleep.exe", "/FO", "CSV", "/NH"] : ["-axo", "pid=,args="], { encoding: "utf8", windowsHide: true, timeout: 20000 });
    const re = win ? /^"sleep\.exe","(\d+)"/gim : new RegExp("^\\s*(\\d+) (?:\\S*/)?sleep " + seconds + "\\s*$", "gm");
    return [...out.matchAll(re)].map((m) => Number(m[1]));
  } catch { return []; }
}
/** Which of these still run, asked until none does or `ms` are over; and how long that took. */
async function gone(seconds, pids, ms = 15000) {
  const t = Date.now(); let left = pids;
  for (;;) { const now = sleeps(seconds); left = pids.filter((p) => now.includes(p)); if (!left.length || Date.now() - t > ms) return { left, ms: Date.now() - t }; await new Promise((r) => setTimeout(r, 250)); }
}
module.exports = { sleeps, gone };
