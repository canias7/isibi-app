// WHAT A STOPPED COMMAND STARTED, FOUND AND ENDED ON WINDOWS AND A MAC (FC23 and FC27, 2026-12-22). A stop used to look for a
// command's programs in Linux's /proc only. On Windows stop_job then ended the shell and said "Successfully stopped" while the
// servers and watchers it had started went on; on a Mac one started in a group of its own went on. Here each system is asked in its
// own way, and a stop is only called one when nothing of the command is left:
//   Mac      `ps` lists every process with its parent and group, and (`ps -E`) the environment it started with, where each of the
//            chat's commands carries its mark (coder-freeze.mjs TASK_MARK).
//   Windows  the system's process list gives each process its parent's number and the time it started. A program whose parent ended
//            keeps the dead parent's number, so the tree is followed through those too. Git Bash replaces a program by another
//            (nohup, setsid, timeout) through a process that ends at once, which breaks that chain, so Git Bash's own list is asked
//            as well: its processes' parents, and the mark in their environment.
// NOTHING OUTSIDE THE COMMAND IS EVER ENDED: a number can be given to a new process once its owner is gone, so a process counts as a
// child only when it started while its parent ran, and is ended only while it is still the one that was seen (its start time).
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { win32 } from "node:path";
import { TASK_MARK } from "./coder-freeze.mjs";

const isMark = (m) => typeof m === "string" && /^[0-9a-f]{16}$/.test(m);

// ── MAC ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const ps = (args) => { try { return execFileSync("/bin/ps", args, { encoding: "latin1", maxBuffer: 128 << 20, timeout: 5000, stdio: ["ignore", "pipe", "ignore"], env: { PATH: "/usr/bin:/bin", LC_ALL: "C", TZ: "UTC" } }); } catch (e) { return String((e && e.stdout) || ""); } };
/** Every process: { pid, ppid, pgrp, start }, from ps (one that ended and waits to be collected is left out). */
export function macTable(run = ps) {
  const out = [];
  for (const l of run(["-axo", "pid=,ppid=,pgid=,stat=,lstart="]).split("\n")) { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*?)\s*$/.exec(l); if (m && m[4][0] !== "Z") out.push({ pid: Number(m[1]), ppid: Number(m[2]), pgrp: Number(m[3]), start: m[5] }); }
  return out;
}
/** The processes that carry a mark (or one of a Set of them): pid → { pgrp }. (A Mac shows no environment for some of its own programs: the tree has those.) */
export function macMarked(mark, run = ps) {
  const out = new Map();
  const marks = new Set([...(mark instanceof Set ? mark : [mark])].filter(isMark));
  if (!marks.size) return out;
  const want = new RegExp("(?<= " + TASK_MARK + "=)[0-9a-f]{16}(?= )", "g");
  for (const l of run(["-axEww", "-o", "pid=,pgid=,stat=,command="]).split("\n")) { const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s/.exec(l); if (m && m[3][0] !== "Z" && ((l + " ").match(want) || []).some((x) => marks.has(x))) out.set(Number(m[1]), { pgrp: Number(m[2]) }); }
  return out;
}

// ── WINDOWS ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Git Bash's list: "<pid> <parent> <Windows pid> <session>" a line, then "M", then the environ files that hold one of the marks. */
export const MSYS_LIST = "for d in /proc/[0-9]*; do w=; q=; s=; { read -r w < \"$d/winpid\"; read -r q < \"$d/ppid\"; read -r s < \"$d/sid\"; } 2>/dev/null; [ -n \"$w\" ] && echo \"${d#/proc/} ${q:-0} $w ${s:-0}\"; done; echo M; ";
const marksGrep = (marks) => "/usr/bin/grep -lzsFx" + marks.map((m) => " -e " + TASK_MARK + "=" + m).join("") + " -- /proc/[0-9]*/environ";
/**
 * That list read: { edges: [[parent's Windows pid, its own]], seeds: [Windows pids that carry a mark] }. `spare`: not those started
 * in a session of their own (setsid), for a command whose shell has ended: their session's first process still runs then, while
 * the session of what the shell left behind (`&`, nohup) was the shell's.
 */
export function readMsys(text, { spare = false } = {}) {
  const [list, marked = ""] = String(text || "").replace(/\r/g, "").split(/^M$/m), win = new Map(), sid = new Map(), up = [];
  for (const l of list.split("\n")) { const m = /^(\d+) (\d+) (\d+)(?: (\d+))?$/.exec(l.trim()); if (m) { win.set(m[1], Number(m[3])); sid.set(m[1], m[4] || "0"); up.push([m[2], Number(m[3])]); } }
  const edges = up.filter(([q, w]) => win.has(q) && win.get(q) !== w).map(([q, w]) => [win.get(q), w]);
  const seeds = [...new Set([...marked.matchAll(/\/proc\/(\d+)\/environ/g)].filter((m) => !(spare && win.has(sid.get(m[1])))).map((m) => win.get(m[1])).filter((w) => w > 1))];
  return { edges, seeds };
}
/**
 * THE TREE, FOLLOWED AND ENDED, in Windows' own PowerShell (every Windows has it). It is told on its input: `root` (the command's own
 * process, 0 for none), `since` and `by` (it started between the two), `until` (when it ended, or now), `seeds` and `edges`
 * (readMsys), `now` (when those were read) and `self` (Coder's own process, never touched). Windows gives a number to a new process
 * soon after its owner ended, so a process that has the root's number but started at another time is not the root, and what was
 * started after the root's end is not its child. It lists the processes, adds each child of one it knows that started while that one ran, ends what
 * runs, parents first, and looks again until nothing is left (8 seconds at most). It answers { gone, left, ended }.
 */
export const WIN_STOP_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$o = [Console]::In.ReadToEnd() | ConvertFrom-Json
$epoch = New-Object DateTime 1970,1,1,0,0,0,([DateTimeKind]::Utc)
function Now-Ms { ([DateTime]::UtcNow - $epoch).TotalMilliseconds }
function Get-All {
  $h = @{}
  foreach ($p in ([wmisearcher]'SELECT ProcessId,ParentProcessId,CreationDate FROM Win32_Process').Get()) {
    if (-not $p.CreationDate) { continue }
    $t = [Management.ManagementDateTimeConverter]::ToDateTime($p.CreationDate).ToUniversalTime()
    $h[[int]$p.ProcessId] = @([int]$p.ParentProcessId, [double]($t - $epoch).TotalMilliseconds)
  }
  $h
}
$never = @(0, 4, $PID, [int]$o.self)
$known = @{}; $ended = @{}; $big = [double]::MaxValue
$first = $true; $gone = $false; $left = @()
$stopAt = (Now-Ms) + 8000
while ($true) {
  $all = Get-All
  if ($all.Count -lt 2) { break }
  $at = Now-Ms
  if ($first) {
    $r = [int]$o.root
    if ($r -gt 4) {
      if ($all.ContainsKey($r) -and $all[$r][1] -ge $o.since -and $all[$r][1] -le $o.by) { $known[$r] = @($all[$r][1], $big) }
      else {
        $u = [double]$o.until
        if ($all.ContainsKey($r) -and $all[$r][1] -le $u) { $u = $all[$r][1] - 0.001 }
        $known[$r] = @([double]$o.since, $u)
      }
    }
    foreach ($s in @($o.seeds)) { $s = [int]$s; if ($s -gt 4 -and $all.ContainsKey($s) -and $all[$s][1] -le $o.now) { $known[$s] = @($all[$s][1], $big) } }
  }
  foreach ($k in @($known.Keys)) {
    if ($known[$k][1] -ne $big) { continue }
    if (-not $all.ContainsKey($k)) { $known[$k] = @($known[$k][0], $at) }
    elseif ($all[$k][1] -ne $known[$k][0]) { $known[$k] = @($known[$k][0], ($all[$k][1] - 0.001)) }
  }
  do {
    $more = $false
    foreach ($q in @($all.Keys)) {
      if ($never -contains $q) { continue }
      $s = $all[$q][1]
      if ($known.ContainsKey($q) -and $known[$q][0] -eq $s) { continue }
      $up = $all[$q][0]
      if ($known.ContainsKey($up) -and $s -ge $known[$up][0] -and $s -le $known[$up][1]) { $known[$q] = @($s, $big); $more = $true }
    }
    if ($first) {
      foreach ($e in @($o.edges)) {
        $a = [int]$e[0]; $b = [int]$e[1]
        if ($known.ContainsKey($a) -and -not $known.ContainsKey($b) -and $all.ContainsKey($b) -and $all[$b][1] -le $o.now -and -not ($never -contains $b)) { $known[$b] = @($all[$b][1], $big); $more = $true }
      }
    }
  } while ($more)
  $first = $false
  $run = @($known.Keys | Where-Object { $all.ContainsKey($_) -and $all[$_][1] -eq $known[$_][0] -and -not ($never -contains $_) } | Sort-Object { $all[$_][1] })
  $left = $run
  if ($run.Count -eq 0) { $gone = $true; break }
  if ((Now-Ms) -gt $stopAt) { break }
  foreach ($k in $run) {
    $x = $null; $d = $null
    try { $x = [Diagnostics.Process]::GetProcessById($k); $d = ($x.StartTime.ToUniversalTime() - $epoch).TotalMilliseconds - $all[$k][1] } catch { continue }
    if ($null -ne $d -and [Math]::Abs($d) -lt 1000) { try { $x.Kill(); $ended[$k] = 1 } catch { } }
  }
  Start-Sleep -Milliseconds 100
}
[Console]::Out.Write((ConvertTo-Json -Compress @{ gone = $gone; left = @($left); ended = $ended.Count }))
`;
/** A program run to its end, its output (""s when it could not start or took too long). */
function ask(file, args, { input = "", ms = 10_000, env = process.env } = {}) {
  return new Promise((done) => {
    let out = "", p;
    const end = (code) => { clearTimeout(t); done({ code, out }); };
    const t = setTimeout(() => { try { p.kill("SIGKILL"); } catch { /* gone */ } end(-1); }, ms);
    try { p = spawn(file, args, { windowsHide: true, stdio: ["pipe", "pipe", "ignore"], env }); } catch { return end(-1); }
    p.stdout.setEncoding("utf8"); p.stdout.on("data", (d) => { out += d; });
    p.stdin.on("error", () => { /* it ended first */ }); p.stdin.end(input);
    p.on("error", () => end(-1)); p.on("close", (code) => end(code));
  });
}
const powershell = (env = process.env) => { const f = win32.join(env.SystemRoot || env.windir || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"); return existsSync(f) ? f : "pwsh.exe"; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === "EPERM"); } };

/**
 * A COMMAND AND EVERYTHING IT STARTED, ENDED ON WINDOWS: whether all of it is really gone. `pid` its own process (0: only what
 * carries the mark), `since` just before it was started and `by` just after, `until` when it ended (0: it runs, or nobody knows),
 * `bash` Git Bash's path ("" without one), `spare`: not what runs in a session of its own (readMsys). When PowerShell cannot be asked, Windows'
 * own `taskkill` ends the tree, and its word is taken only when it ended it whole.
 */
export async function winStop({ pid = 0, mark = "", since = 0, by = 0, until = 0, spare = false, bash = "", run = ask, isAlive = alive } = {}) {
  let edges = [], seeds = [];
  if (bash && isMark(mark)) ({ edges, seeds } = readMsys((await run(bash, ["--noprofile", "--norc", "-c", MSYS_LIST + marksGrep([mark])], { ms: 8000 })).out, { spare }));
  if (!(pid > 4) && !seeds.length) return true;
  const now = Date.now();
  const said = await run(powershell(), ["-NoProfile", "-NonInteractive", "-NoLogo", "-EncodedCommand", Buffer.from(WIN_STOP_SCRIPT, "utf16le").toString("base64")], { ms: 20_000, input: JSON.stringify({ root: pid, since: Math.max(0, Number(since) || 0) - 1000, by: by > 0 ? by + 1000 : now, until: until > 0 ? until : now, now, self: process.pid, seeds, edges }) });
  try { const j = JSON.parse(said.out); if (j && typeof j.gone === "boolean" && (j.gone || (Array.isArray(j.left) && j.left.length))) return j.gone; } catch { /* below */ }
  // (The shell's number is only used while the shell runs: it may be another program's by now.)
  if (until > 0) pid = 0;
  let whole = true;
  for (const p of [pid, ...seeds]) if (p > 4 && isAlive(p)) { const k = await run("taskkill", ["/pid", String(p), "/T", "/F"]); if (k.code !== 0 && isAlive(p)) whole = false; }
  return whole && ![pid, ...seeds].some((p) => p > 4 && isAlive(p));
}
/**
 * What carries one of these marks, ended by Git Bash on its own, for when Coder itself is closing and waits for nothing. `prefix`:
 * how every mark of this runner starts, so what a finished command left running with `&` ends too, as on a Mac, where its process
 * group is ended; not what was started in a session of its own (setsid), which goes on there as well.
 */
export function winEndLine(marks, prefix = "") {
  // (Git Bash keeps about 8,000 characters of an argument: the first 60, the others by the prefix.)
  const list = (Array.isArray(marks) ? marks : []).filter(isMark).slice(0, 60);
  const kill = "read -r w < \"$d/winpid\" && taskkill /F /T /PID \"$w\"; done; ";
  return (list.length ? marksGrep(list) + " | while read -r f; do d=${f%/environ}; " + kill : "")
    + (/^[0-9a-f]{8}$/.test(prefix) ? "/usr/bin/grep -lzsE '^" + TASK_MARK + "=" + prefix + "[0-9a-f]{8}$' -- /proc/[0-9]*/environ | while read -r f; do d=${f%/environ}; read -r s < \"$d/sid\"; [ -d \"/proc/$s\" ] && continue; " + kill : "");
}
export function winEndMarkedNow(marks, bash, prefix = "") {
  const line = winEndLine(marks, prefix);
  if (!bash || !line) return false;
  try { const p = spawn(bash, ["--noprofile", "--norc", "-c", line], { detached: true, windowsHide: true, stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } }); p.on("error", () => { /* none */ }); p.unref(); return true; } catch { return false; }
}
/**
 * EVERY COMMAND THAT STILL RUNS, ENDED AS CODER CLOSES ON WINDOWS (2026-12-24). A command Coder was waiting for (`sleep 91`, a build)
 * went on after the app had closed. Its tree was ended by a `taskkill` that nobody waited for: Windows ends a program's own children
 * with it, so that taskkill, and Git Bash's first process, went with Coder a moment later, and what that process had started stayed.
 * Nor did Git Bash's sweep reach it: only the background commands were told by name, and one whose shell runs is left out of the rest.
 * So all that run are told by name (`marks`), and their trees (`pids`) are ended before this returns, 3 seconds at most.
 */
export function winEndAll({ pids = [], marks = [], prefix = "", bash = "" } = {}, { run = spawnSync, marked = winEndMarkedNow } = {}) {
  marked(marks, bash, prefix);
  const list = [...new Set(pids)].filter((p) => Number.isInteger(p) && p > 4);
  for (let i = 0; i < list.length; i += 100) { try { run("taskkill", [...list.slice(i, i + 100).flatMap((p) => ["/pid", String(p)]), "/T", "/F"], { windowsHide: true, stdio: "ignore", timeout: 3000 }); } catch { /* the marks have them */ } }
  return list.length;
}
