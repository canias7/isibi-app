// WHAT ALWAYS ASKS, WHATEVER THE PERMISSIONS PAGE SAYS (2026-12-27): steps with no way back get a card of their own even on Always allow,
// and a yes on it is for that one step. Never stays Never. Here: the card's words, and what is found by looking, without AI, at a
// command, at the person's phone and at Mate's own things. A step in the browser, on the screen, in a connected service or sent with
// a saved key is looked at in gloopy-check.mjs (`forever`).
//
// A CARD is { kind, title, lines, yes, no }: the page draws it as it is (public/coder.js, gloopy-here.js), the server takes only a
// once or a no for it (src/coder-routes.mjs answerCard), and it is never answered by voice.
import { readdirSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { posix as posixPath, win32 as winPath } from "node:path";
import { parseShell, progName, unwrapped } from "./coder-shell.mjs";
import { SCRATCH } from "./coder-tools.mjs";

const one = (t, n) => { const s = String(t == null ? "" : t).replace(/[\p{Cf}\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

/** The card for something that can't come back. `gone`: what and how many; `maybe`: it may have a trash; `step`: the very step, and where. */
export function foreverCard({ gone = "", maybe = false, step = "", site = "" }) {
  const what = one(gone, 120) || "this", line = one(step, 300);
  return {
    kind: "delete", title: "Delete " + what + (maybe ? "?" : " forever?"),
    lines: [...(line ? [line + (site ? " on " + one(site, 100) : "")] : []), maybe ? "It may not be possible to get this back." : "You can't get this back."],
    yes: "Delete", no: "Don't delete",
  };
}
/** What Mate is told of such a card. */
export const SURE_WHY = Object.freeze({ delete: "deleting something for good always asks", install: "installing a program from a place that isn't known always asks", money: "sending money asks", secrets: "a file with a password or a key in it always asks before it leaves" });

// ── COMMANDS ──
// Outside services by their own programs: none of these has a trash. [the words of the command, what goes]
const SERVICES = [
  [/\bgh\s+(repo|release|gist|issue|run|secret|variable|label|workflow|cache|ssh-key|codespace|project)\s+delete\b/i, (m) => "a GitHub " + m[1]],
  [/\baws\s+s3\s+(?:rm|rb)\b/i, () => "files or a bucket in Amazon S3"], [/\baws\s+[\w-]+\s+(?:delete|terminate|purge|destroy|deregister)-([\w-]+)/i, (m) => "an AWS " + m[1].replace(/-/g, " ")],
  [/\b(?:gsutil\s+(?:-m\s+)?(?:rm|rb)|gcloud\s+(?:[\w-]+\s+){1,5}(?:delete|rm))\b/i, () => "something in Google Cloud"], [/\baz\s+(?:[\w-]+\s+){1,5}(?:delete|purge|delete-batch)\b/i, () => "something in Azure"],
  [/\b(?:kubectl|oc)\s+delete\b/i, () => "something in the cluster"], [/\b(?:terraform|tofu|pulumi)\s+destroy\b/i, () => "everything it set up"], [/\bheroku\s+(?:apps:destroy|pg:reset|addons:destroy)\b/i, () => "a Heroku app or its data"],
  [/\b(?:vercel|now)\s+(?:rm|remove)\b|\bnetlify\s+[\w:]*delete\b|\bfly(?:ctl)?\s+(?:[\w-]+\s+)*destroy\b|\bdoctl\s+(?:[\w-]+\s+){1,5}(?:delete|rm)\b|\bfirebase\s+[\w:]*delete\b|\bsupabase\s+(?:[\w-]+\s+)+delete\b|\bwrangler\s+(?:[\w-]+\s+)*delete\b|\brailway\s+(?:down|delete)\b/i, () => "something at your hosting service"],
  [/\brclone\s+(?:delete|deletefile|purge|cleanup|rmdirs?)\b|\bs3cmd\s+(?:del|rm|rb)\b|\bmc\s+(?:rm|rb)\b/i, () => "files in your storage"], [/\bnpm\s+unpublish\b/i, () => "a package on npm"],
  [/\bgit\s+push\s+(?:[^\n;|&]*\s)?(?:--delete|-d|--mirror|:[\w./-]+)(?:\s|$)/i, () => "a branch on the server"],
  [/\bdropdb\b|\bmysqladmin\s+[^\n;|&]*\bdrop\b/i, () => "a database"],
  [/\b(?:psql|mysql|mariadb|mongo(?:sh)?|sqlcmd|cockroach|clickhouse-client|bq)\b[\s\S]*?(?:\bdrop\s+(?:table|database|schema|collection)\b|\btruncate\b|\bdelete\s+from\b|\bdropDatabase\b|\bdeleteMany\b|\.drop\s*\()/i, () => "data in a database"],
  [/\bredis-cli\b[\s\S]*?\bflush(?:all|db)\b/i, () => "everything in a Redis database"],
];
const ON_DISK = [[/\bsqlite3\b[\s\S]*?(?:\bdrop\s+table\b|\bdelete\s+from\b)/i, () => "data in a database file"], [/\bdocker\s+(?:volume\s+(?:rm|prune)|system\s+prune[^\n;|&]*--volumes)\b/i, () => "what Docker keeps on a volume"]];
/** A request that deletes, sent with a key written in the command itself (one with a saved key is held and asked about by itself). */
const CURLS = /\b(?:curl|http|https|xh)\b[^\n;|&]*?(?:(?:-X\s*|--request[= ]\s*)["']?DELETE\b|\s(?:DELETE)\s+\S)/i, SIGNED = /authorization:|(?:^|\s)-u\s|--user[ =]|--oauth2-bearer|x-api-key|[?&](?:api_?key|access_?token|token|key)=/i;
const PS_DELETES = /\bInvoke-(?:RestMethod|WebRequest)\b[^\n;|]*-Method\s+["']?Delete\b|\birm\b[^\n;|]*-Method\s+["']?Delete\b/i;

/** Programs' own ways to delete a file, inside a script that a command carries. */
const IN_SCRIPT = /\bos\.(?:remove|unlink|rmdir|removedirs)\s*\(|\bshutil\.rmtree\s*\(|\.unlink\s*\(|\bfs(?:\.promises|\/promises)?["')]*\.(?:rm|unlink|rmdir)\s*\(|\.(?:rmSync|unlinkSync|rmdirSync)\s*\(|\brimraf\b|\bFile\.delete\b|\bFileUtils\.rm|\[(?:System\.)?IO\.(?:File|Directory)\]::Delete|\bdelete\s+(?:POSIX file|file|folder)\b[^\n]*\bpermanently\b/i;
const EMPTIES = /\bClear-RecycleBin\b|\btrash-empty\b|\bgio\s+trash\s+--empty\b|\bempty\s+(?:the\s+)?trash\b|[\\/]\.Trash(?:es)?[\\/]?["']?\s*\*?/i;
const PS_REMOVE = /(?:^|[\s;|&({])(?:remove-item|ri|rm|rmdir|rd|del|erase)(?:\.exe)?(?=\s|$)([^;|\n})]*)/gi, CMD_DEL = /\bcmd(?:\.exe)?\s+\/c\s+["']?(?:del|erase|rd|rmdir)\s+([^"'\n;|&]*)/i;
const TEMP_NAME = /(?:^|[\\/])(?:tmp|temp|\.tmp|\.cache|node_modules|__pycache__|\.venv|venv|\.pytest_cache)(?:[\\/]|$)|\.(?:tmp|temp|pyc|log|part|crdownload|swp|bak~?)$|~$/i;

/** How many files are at a place, up to a bound, and whether every one was made since `since`. */
function within(p, since, fs) {
  let n = 0, old = false, seen = 0;
  const walk = (at) => {
    if (seen++ > 3000) { old = true; return; }
    let st; try { st = fs.lstat(at); } catch { return; }
    if (!(st.birthtimeMs >= since)) old = true;
    if (st.isDirectory()) { let l = []; try { l = fs.list(at); } catch { old = true; } for (const x of l) walk(at.replace(/[\\/]+$/, "") + "/" + x); } else n++;
  };
  walk(p);
  return { n, old, there: seen > 0 };
}
/** What a pattern in a path's last part stands for ("*.txt"), or null where it can't be told. */
function matching(p, P, fs) {
  const dir = P.dirname(p), name = P.basename(p);
  if (/[*?[{]/.test(dir) || /[[{]/.test(name)) return null;
  const re = new RegExp("^" + name.replace(/[.+^$()|\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
  try { return fs.list(dir).filter((x) => (name.startsWith(".") || !x.startsWith(".")) && re.test(x)).map((x) => P.join(dir, x)); } catch { return []; }
}
const FS = { lstat: (p) => lstatSync(p), list: (p) => readdirSync(p) };

/**
 * WHAT A COMMAND WOULD DELETE FOR GOOD: { gone, maybe } or null. `here`: it runs on the person's own computer, with { root (Mate's own folder),
 * cwd, home, since (when this job started) }: a file there is theirs, but for what this job made itself, temporary files, and what isn't
 * there at all. In the cloud the files are Mate's own computer's, so only outside services count.
 */
export function commandForever(name, command, { here = false, root = "", cwd = "", home = "", since = 0, win = process.platform === "win32", fs = FS, temp = [tmpdir(), "/tmp", "/private/tmp", "/var/folders", SCRATCH] } = {}) {
  const cmd = String(command || "");
  if (!cmd.trim()) return null;
  // (What is only said, not run: the text of an echo or a commit message.)
  const bare = cmd.replace(/\b(?:echo|printf)\s+(?:"[^"]*"|'[^']*')/g, " ").replace(/(\s-m\s+)(?:"[^"]*"|'[^']*')/g, "$1x");
  for (const [re, what] of here ? [...SERVICES, ...ON_DISK] : SERVICES) { const m = re.exec(bare); if (m && !/--dry-?run\b|--help\b/.test(bare)) return { gone: what(m), maybe: false }; }
  if ((CURLS.test(bare) && SIGNED.test(bare)) || PS_DELETES.test(bare)) return { gone: "something with a web request", maybe: true };
  if (!here) return null;
  if (EMPTIES.test(bare)) return { gone: "everything in the trash", maybe: false };
  const P = win ? winPath : posixPath, targets = []; let unknown = false, at = cwd || root || "/";
  const native = (p) => (win ? p.replace(/^\/(?:cygdrive\/)?([a-z])(?=\/|$)/i, (_, d) => d.toUpperCase() + ":") : p);
  const full = (p) => P.resolve(native(at), native(String(p).replace(/^~(?=[\\/]|$)|^\$\{?HOME\}?(?=[\\/]|$)|^\$env:USERPROFILE(?=[\\/]|$)/i, () => home || "~")));
  const add = (p) => {
    const w = String(p || "").trim().replace(/^["']|["']$/g, "");
    if (!w) return;
    const f = full(w);
    if (/[$`]|^@/.test(f)) { unknown = true; return; }
    if (/[*?[{]/.test(f)) { const l = matching(f, P, fs); if (l) targets.push(...l); else unknown = true; return; }
    targets.push(f);
  };
  if (name === "powershell") {
    for (const m of bare.matchAll(PS_REMOVE)) {
      const words = (m[1].match(/"[^"]*"|'[^']*'|[^\s,]+/g) || []), named = words.filter((w, i) => !w.startsWith("-") && !/^-(?:ErrorAction|EA|Filter|Include|Exclude|Stream)$/i.test(words[i - 1] || ""));
      if (named.length) named.forEach(add); else unknown = true;
    }
    const d = CMD_DEL.exec(bare); if (d) d[1].split(/\s+/).filter((w) => w && !/^\/\w$/.test(w)).forEach(add);
  } else {
    let r; try { r = parseShell(cmd); } catch { r = { commands: [], hidden: [] }; }
    for (const c of [...r.commands, ...r.hidden]) {
      const w = unwrapped(c.words || []) || [], prog = w[0] ? progName(w[0].text) : "", args = w.slice(1).map((x) => x.text), plain = args.filter((a, i) => a !== "--" && !(a.startsWith("-") && !args.slice(0, i).includes("--")));
      if (prog === "cd" && plain[0] && !/[$`]/.test(plain[0])) { at = full(plain[0]); continue; }
      if (["rm", "unlink", "shred", "srm"].includes(prog)) { if (plain.length) plain.forEach(add); else unknown = true; }
      else if (prog === "xargs" && args.some((a) => ["rm", "unlink", "shred"].includes(progName(a)))) unknown = true;
      else if (["find", "fd"].includes(prog) && (args.includes("-delete") || args.some((a, i) => /^(?:-exec(?:dir)?|-ok|-x|-X|--exec(?:-batch)?)$/.test(a) && ["rm", "unlink", "shred"].includes(progName(args[i + 1] || ""))))) { const from = plain[0] && !/^[(!]$/.test(plain[0]) ? full(plain[0]) : at; if (!own(from)) unknown = true; }
      else if (prog === "git" && args.includes("clean") && args.some((a) => /^-[a-z]*f|^--force$/.test(a)) && !args.some((a) => /^-[a-z]*n|^--dry-run$/.test(a))) unknown = true;
      else if (prog === "rsync" && args.some((a) => /^--delete/.test(a))) unknown = true;
      else if (prog === "truncate") plain.filter((a, i) => !/^-/.test(args[args.indexOf(a) - 1] || "")).forEach(add);
      else if (prog === "cmd" && CMD_DEL.test(bare)) CMD_DEL.exec(bare)[1].split(/\s+/).filter((x) => x && !/^\/\w$/.test(x)).forEach(add);
      else if (/^(?:powershell|pwsh)$/i.test(prog)) for (const m of args.join(" ").matchAll(PS_REMOVE)) m[1].split(/\s+/).filter((x) => x && !x.startsWith("-")).forEach(add);
    }
  }
  if (IN_SCRIPT.test(cmd)) unknown = true;
  function own(p) {
    const low = (x) => (win || process.platform === "darwin" ? String(x).toLowerCase() : String(x)).replace(/\\/g, "/").replace(/\/+$/, ""), inside = (d) => !!d && low(p).startsWith(low(d) + "/");
    if (temp.filter(Boolean).some((d) => inside(native(d)))) return true;
    const x = within(p, since, fs);
    if (!x.there) return true;
    if (!inside(native(root))) return since > 0 && !x.old;
    return TEMP_NAME.test(p.slice(native(root).length)) || (since > 0 && !x.old);
  }
  const theirs = [...new Set(targets)].filter((p) => { try { return !own(p); } catch { return true; } });
  if (!theirs.length) return unknown ? { gone: "files on this computer", maybe: false } : null;
  const names = theirs.map((p) => { let dir = false; try { dir = fs.lstat(p).isDirectory(); } catch { /* a file */ } const n = P.basename(p) || p; if (!dir) return n; const k = within(p, 0, fs).n; return "the folder " + n + " (" + (k > 3000 ? "over 3,000" : k) + " file" + (k === 1 ? "" : "s") + ")"; });
  return { gone: names.slice(0, 3).join(", ") + (names.length > 3 ? " and " + (names.length - 3) + " more" : "") + (unknown ? ", and maybe more" : ""), maybe: false };
}

// ── THE PHONE, AND MATE'S OWN THINGS ──
/** What an id stands for, from the line of a tool's own list that has it ("- 2026-12-26 09:00: Dentist · id e1"), or "". */
export function namedIn(convo, id, { phone = false } = {}) {
  const want = String(id || "").trim(); if (!want) return "";
  for (const m of [...(Array.isArray(convo) ? convo : [])].reverse()) {
    if (!m || m.role !== "tool" || typeof m.content !== "string" || !m.content.includes(want)) continue;
    const l = m.content.split("\n").find((x) => (phone ? x.startsWith("- ") && x.includes("· id " + want) : x.startsWith("- " + want + " · ")));
    if (l) return phone ? one(l.slice(2).split(" · id ")[0].replace(/ · (?:repeats|done|can't be changed)/g, ""), 120) : one(l.slice(2).split(" · ")[1], 80);
  }
  return "";
}
/** A call that deletes on the phone, or one of Mate's own things: { gone, maybe, step } or null. `lists`: { schedules, webhooks }. */
export function toolForever(name, args, { convo = [], lists = {} } = {}) {
  const a = args && typeof args === "object" ? args : {}, id = String(a.id || "");
  if (a.op === "delete" && ["phone_calendar", "phone_contacts", "phone_reminders"].includes(name)) {
    const called = name === "phone_contacts" ? one(a.who, 120) : namedIn(convo, id, { phone: true }), place = { phone_calendar: "your phone's calendar", phone_contacts: "your contacts", phone_reminders: "your phone's reminders" }[name], what = { phone_calendar: "an event", phone_contacts: "a contact", phone_reminders: "a reminder" }[name];
    return { gone: called ? "“" + called + "”" : what, maybe: false, step: "Delete " + (called ? "“" + called + "”" : what) + " from " + place };
  }
  if (a.action !== "remove" || !["schedule", "webhook", "watch"].includes(name)) return null;
  const it = name === "watch" ? null : (Array.isArray(lists[name + "s"]) ? lists[name + "s"] : []).find((x) => x && x.id === id);
  // (One it set up a moment ago in this job, and a time it set for itself to come back, are its own to take away. One not on the list is refused by the tool itself.)
  if (name !== "watch" && (!it || it.spec || it.fresh || it.self === true)) return null;
  const kind = { schedule: "the schedule", webhook: "the web address", watch: "the watch" }[name], called = it ? one(it.name, 80) : namedIn(convo, id) || one(a.name, 80);
  return { gone: kind + (called ? " “" + called + "”" : ""), maybe: false, step: "Remove " + kind + (called ? " “" + called + "”" : "") };
}
