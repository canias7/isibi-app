// HOW THE HOST IS, IN PLAIN WORDS (2026-12-25): `sudo gloopy-host health`. First whether all is well; when not, what is wrong and what to
// type. Then a few lines: since when it runs and why it started, the computers, who waits, the disk, the website, the copies.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const bootNow = () => { try { return readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim(); } catch { return randomUUID(); } };
const span = (ms) => { const m = Math.round(ms / 60_000); return m < 1 ? "less than a minute" : m < 90 ? m + (m === 1 ? " minute" : " minutes") : m < 48 * 60 ? Math.round(m / 60) + " hours" : Math.round(m / 1440) + " days"; };
/** Written down at each start: { at, why: "first" | "stopped" | "machine" | "crash", words }. `data`: the host's records. */
export function startNoted(data, { now = Date.now(), boot = bootNow(), lastSeen = 0 } = {}) {
  const was = data.running, off = was && lastSeen && now > lastSeen ? now - lastSeen : 0;
  const why = !was ? "first" : was.boot !== boot ? "machine" : was.clean ? "stopped" : "crash";
  const words = {
    first: "started for the first time",
    stopped: "started again after it was stopped (an update, say)",
    machine: "started by itself after this machine " + (was && was.clean ? "was restarted" : "went off without warning (a power cut, or Windows restarting)"),
    crash: "started by itself after it had stopped without warning",
  }[why] + (off > 120_000 ? "; it was off for " + span(off) : "");
  data.running = { at: now, boot, clean: false };
  data.starts = [...(Array.isArray(data.starts) ? data.starts : []), { at: now, why, off }].slice(-20);
  return { at: now, why, words, crashes: data.starts.filter((s) => s.why === "crash" && now - s.at < 24 * 60 * 60 * 1000).length };
}

const gb = (mb) => Math.round(mb / 102.4) / 10, many = (n, one, more = one + "s") => (n === 1 ? "1 " + one : n + " " + more);
/** What to do about a line of the check that is not right, when its own words don't say. */
const DO = { "Disk": "sudo gloopy-host tidy, then look what else fills this disk", "The clock and the Worker": "", "Firecracker": "sudo ./image/firecracker.sh in the project's coder/host folder", "KVM": "", "Network rules": "", "GLOOPY_HOST_SECRET": "type it into /etc/gloopy/secrets.env, then sudo systemctl restart gloopy-host" };
/** { ok, text }. `status`: what the running host says of itself, or { away }. `checks`: check.mjs look(). */
export function healthOf({ config, status, checks = [], freeGb = null, windowsGb = null, now = Date.now() }) {
  const wrong = [], notes = [];
  if (status.away) wrong.push("The host is not running, so nobody can use the cloud. Type: sudo systemctl start gloopy-host   (why it stopped: journalctl -u gloopy-host -n 30)");
  for (const c of checks) if (!c.ok) wrong.push(c.name + ": " + c.say + (DO[c.name] ? ". Type: " + DO[c.name] : ""));
  const on = !status.away, link = status.link || {}, list = status.computers || [], st = (s) => list.filter((c) => c.state === s).length;
  if (on && !link.lastOk && link.failed) wrong.push("The website does not answer this machine (" + link.why + "). Until it does, no waiting message goes out.");
  else if (on && link.lastOk && now - link.lastOk > 10 * 60_000) wrong.push("The website has not answered for " + span(now - link.lastOk) + (link.why ? " (" + link.why + ")" : "") + ".");
  // (One person's computer that does not start: said here with what helps, for the others go on as if nothing was.)
  for (const c of list.filter((x) => x.failed && x.state === "asleep").slice(0, 5)) wrong.push("One person's computer does not start (" + c.id + ", " + many(c.failed.times, "time") + " since " + span(now - c.failed.first) + " ago: " + c.failed.why + "). Everybody else is fine, and its files are kept. Type: sudo gloopy-host recover " + c.id);
  if (status.newestSystemBad) wrong.push("The newest system does not start (" + status.newestSystemBad + "). Every computer keeps the one before, so nobody is affected.");
  if (status.recordsUnsaved) wrong.push("The records can't be written: the disk is full. Make room, and it goes on by itself.");
  if (on && status.started && status.started.crashes > 2) wrong.push("The host stopped without warning " + status.started.crashes + " times today (journalctl -u gloopy-host -p err).");
  // (A write that Windows has no room for breaks files inside this Linux.)
  if (windowsGb !== null && windowsGb < 20) wrong.push("Windows' own disk has only " + Math.round(windowsGb) + " GB free, and this Ubuntu's disk is a file on it that grows. Make room on it soon: when it is full, the computers' files can be damaged.");
  const copies = status.copies || {}, p = status.places || {};
  if (copies.dir && (copies.failed || copies.why)) wrong.push("The last copies did not all work" + (copies.why ? " (" + copies.why + ")" : ": " + many(copies.failed, "computer") + " without one") + ".");
  const lines = [];
  if (on) {
    if (status.started) lines.push("Running for " + span(now - status.started.at) + ": it " + status.started.words + ".");
    const away = p.away || 0, busy = list.length - st("asleep") - st("away");
    lines.push("Computers: " + (list.length ? [busy ? busy + " in use" : "", st("asleep") ? st("asleep") + " asleep" : "", away ? away + " put away" : ""].filter(Boolean).join(", ") : "none yet") + (p.most ? "; " + many(p.free, "free place") + " of " + p.most : "") + ".");
    lines.push("Memory: " + gb(status.usedMemoryMb) + " of " + gb(status.totalMemoryMb) + " GB in use." + (status.waiting ? " " + many(status.waiting, "computer waits", "computers wait") + " in line" + (status.line && status.line.length ? ", the first for " + span(status.line[0].minutes * 60_000) : "") + "." : " Nobody waits."));
    if (link.lastOk) lines.push("The website: answered " + span(now - link.lastOk) + " ago.");
  }
  if (freeGb !== null) lines.push("Disk: " + Math.round(freeGb) + " GB free" + (windowsGb !== null ? "; Windows' own disk: " + Math.round(windowsGb) + " GB" : "") + ".");
  if (on) lines.push("Copies on another disk: " + (!copies.dir ? "none are made (README.md, \"Backups on another disk\")" : copies.hour < 0 ? "only when you ask" : copies.at ? "last made " + span(now - copies.at) + " ago, " + many(copies.made || 0, "computer") + (copies.left && copies.left.length ? "; " + copies.left.length + " busy, tried again" : "") : "the first comes tonight") + ".");
  if (on && p.most && !checks.some((c) => c.name === "GLOOPY_BACKUP_KEY" && c.ok && /is set$/.test(c.say))) notes.push("Without GLOOPY_BACKUP_KEY no computer can be put away, so once " + p.most + " are made the next person waits.");
  // (Said each time, 2026-12-29: whoever runs this machine should know what one broken disk would take.)
  if (on && !copies.dir) notes.push("No copies are made on another disk. If this machine's disk breaks, what is only in the computers is gone: Coder's work that was not pushed to GitHub, Mate's files over 25 MB, installed programs (README.md, \"Backups on another disk\").");
  else if (copies.dir && copies.same) notes.push("The copies are on the same disk as the computers, so a broken disk takes both. Put them on another one (backupDir in host.json).");
  if (status.goneCopies) notes.push("Copies of deleted accounts are still on a disk that is not connected (" + status.goneCopies.join(", ") + "). They are deleted by themselves once it is.");
  const newer = list.filter((c) => c.newerImage).length;
  if (newer) notes.push(many(newer, "computer takes", "computers take") + " the newest system at the next start.");
  const code = checks.find((c) => c.name === "Newer code by itself"); if (code && /^not yet/.test(code.say)) notes.push("New code by itself: " + code.say + ".");
  const text = (wrong.length ? "NOT RIGHT (" + wrong.length + "):\n" + wrong.map((w) => "  - " + w).join("\n") : "All is well.") + "\n\n" + lines.map((l) => "  " + l).join("\n") + (notes.length ? "\n\nGood to know:\n" + notes.map((n) => "  - " + n).join("\n") : "");
  return { ok: !wrong.length, text };
}
