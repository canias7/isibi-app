// CODER'S MEMORY AS A FOLDER (audit M-f-17; Claude Code's memory docs: "The directory contains a `MEMORY.md` index and one
// topic file per memory"). MEMORY.md is the index, loaded at the start of each chat; each memory sits in its own topic file
// beside it (`user_role.md`, `feedback_testing.md`, …), opened with the read tool when needed. The Worker keeps the topic
// files of each repository between chats (coder-routes.mjs) and the machine writes them into the memory folder before a
// job and reads them back after it (server.mjs). Shared by both, so both hold to the same names and sizes.
// (No node:path: the Worker imports this file too.)
// (coder-winpath.mjs has none either.)
import { driveMsys } from "./coder-winpath.mjs";
const normAbs = (p) => { const out = []; for (const x of p.split("/")) { if (!x || x === ".") continue; if (x === "..") out.pop(); else out.push(x); } return "/" + out.join("/"); };
const dirOf = (p) => p.slice(0, p.lastIndexOf("/")) || "/";
const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);

/**
 * A FULL PATH IN ONE SPELLING, for the checks below; "" for any other (2026-12-22, FC24): `/x/y`, a Windows drive path (`C:\x`,
 * `C:/x`) as `/c/x`, a network one (`\\\\server\x`) as `//server/x`. They took only a path that starts with "/", so on
 * Windows no path was ever a memory's: each memory asked on a card, got no `modified` time and no "Saved" line, and one was
 * written while memory was off.
 */
const fullPath = (p) => (typeof p !== "string" ? "" : p.startsWith("/") ? normAbs(p) : driveMsys(p) || (/^\\\\[^\\?.]/.test(p) ? "/" + normAbs(p.replace(/\\/g, "/")) : ""));
/** Two paths as the computer of the memory folder `memFile` compares them: any case the same on Windows. */
const foldFor = (memFile) => (String(memFile).startsWith("/") ? (x) => x : (x) => x.toLowerCase());
/** The memory folder of the index `memFile`, in that spelling (as the shell's checks read a path); "" when there is none. */
export const memoryDirOf = (memFile) => { const f = fullPath(memFile); return f ? dirOf(f) : ""; };
/** Is `p` that memory folder itself? */
export const isMemoryDir = (p, memFile) => { const f = fullPath(p), d = memoryDirOf(memFile), as = foldFor(memFile); return !!f && !!d && as(f) === as(d); };

/** At most this many topic files, each at most this many characters, and all of them together at most this many. */
export const MEMORY_FILES_MAX = 50, MEMORY_FILE_MAX = 40_000, MEMORY_FILES_TOTAL = 500_000;
/** A topic file's name: letters, digits, `_`, `-` and `.`, ending in `.md`; never hidden, never the index itself. */
export const MEMORY_NAME = /^[A-Za-z0-9_][\w.-]{0,99}\.md$/;
export const MEMORY_INDEX = "MEMORY.md";
/**
 * MEMORY.md's 25KB, IN BYTES (2026-12-01; Claude Code's memory docs: "the first 200 lines or 25KB of `MEMORY.md`, whichever
 * comes first"): the index is kept and loaded up to MEMORY_INDEX_BYTES bytes of UTF-8, not characters.
 */
export const MEMORY_INDEX_BYTES = 25_000;
/** `text` cut to at most `max` bytes of UTF-8, never inside a character. */
export function utf8Cut(text, max = MEMORY_INDEX_BYTES) {
  const s = String(text ?? "");
  const b = new TextEncoder().encode(s);
  if (b.length <= max) return s;
  let end = max;
  while (end > 0 && (b[end] & 0xc0) === 0x80) end--;
  return new TextDecoder().decode(b.subarray(0, end));
}
/** The length of `text` in bytes of UTF-8. */
export const utf8Size = (text) => new TextEncoder().encode(String(text ?? "")).length;
/**
 * ONE MEMORY PER REPOSITORY (Claude Code keeps a project's memory by its project, not by its session; live test, 2026-11-21:
 * the folder was named after the chat while what it held was the repository's). The repository's name as both the Worker's
 * storage key (coder/<uid>/memory/<this>.md, unchanged, so memory saved before still loads) and the machine's memory folder
 * (<this>.memory: the dot keeps it apart from a chat's own folders, whose names have none).
 */
export const memorySlug = (repo) => String(repo || "").replace(/[^A-Za-z0-9._-]+/g, "__");
export const memoryFolderName = (repo) => { const s = memorySlug(repo); return s && !/^\.*$/.test(s) ? s + ".memory" : ""; };
export const memoryTopicName = (n) => typeof n === "string" && MEMORY_NAME.test(n) && n !== MEMORY_INDEX && !n.includes("..");

/**
 * The topic files as they may be kept: `{ name: text }` with good names and text only, each cut to MEMORY_FILE_MAX, the
 * first MEMORY_FILES_MAX of them in name order, and none past MEMORY_FILES_TOTAL in all. Anything else → {}.
 */
export function cleanMemoryFiles(obj) {
  const out = {};
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  let total = 0, n = 0;
  for (const name of Object.keys(obj).sort()) {
    if (n >= MEMORY_FILES_MAX) break;
    if (!memoryTopicName(name) || typeof obj[name] !== "string") continue;
    const text = obj[name].slice(0, MEMORY_FILE_MAX);
    if (total + text.length > MEMORY_FILES_TOTAL) break;
    out[name] = text; total += text.length; n++;
  }
  return out;
}
/** The same two sets of topic files (names and texts)? */
export function sameMemoryFiles(a, b) {
  const ka = Object.keys(a || {}).sort(), kb = Object.keys(b || {}).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}
/** Is `p` (in full) one of Coder's memory files: the index `memFile` itself, or a topic file in its folder? */
export function isMemoryPath(p, memFile) {
  const f0 = fullPath(p), m0 = fullPath(memFile);
  if (!f0 || !m0) return false;
  const as = foldFor(memFile), full = as(f0), mem = as(m0);
  return full === mem || (dirOf(full) === dirOf(mem) && memoryTopicName(baseOf(f0)));
}
/**
 * A WRITE OR EDIT OF THE CHAT'S OWN AUTO MEMORY, WITH NO CARD (memwrite-1216; Claude Code's permissions docs: file edits need
 * approval "except files such as Claude Code's own plan and auto memory files"). Live, 2026-12-16: asked to remember something,
 * Coder's write to its own memory folder (under ~/.coder, a protected folder) showed "… which is a sensitive file", then again
 * for MEMORY.md. Only this chat's memory folder (the index `memFile` or a topic file beside it, so only .md names), the path as
 * given with no "..", and not through a link: `real` (a path with its links followed) must land on the same file of the same
 * folder. Everything else under ~/.coder stays a protected path.
 */
export function ownMemoryWrite(full, given, memFile, real = null) {
  if (!isMemoryPath(full, memFile)) return false;
  if (/(^|[\\/])\.\.([\\/]|$)/.test(String(given ?? ""))) return false;
  if (typeof real === "function") {
    const f = fullPath(full), a = real(f), d = real(memoryDirOf(memFile)), as = foldFor(memFile);
    if (!a || !d || as(a) !== as((d === "/" ? "" : d) + "/" + baseOf(f))) return false;
  }
  return true;
}
/**
 * A WRITE INTO A MEMORY FOLDER WHILE AUTO MEMORY IS OFF (memwrite-1216; Claude Code: with auto memory off, "Claude doesn't read
 * from or write to the auto memory directory"). `memDirOff`: the chat's memory folder, given only while memory is off. True for
 * a path in it, or in any other folder's memory folder beside it (<projects>/<folder>/memory/…).
 */
export function memoryOffWrite(full, memDirOff) {
  const as = foldFor(memDirOff), f = as(fullPath(full)), m = as(fullPath(memDirOff)), projects = dirOf(dirOf(m));
  if (!f || !m) return false;
  if (f === m || f.startsWith(m + "/")) return true;
  if (projects === "/" || !f.startsWith(projects + "/")) return false;
  const rest = f.slice(projects.length + 1).split("/");
  return rest.length >= 2 && rest[1] === "memory";
}
export const MEMORY_OFF_WRITE = "Not written: auto memory is off for this folder, so Coder has no memory folder here and doesn't write into one. Tell the owner auto memory is off for this folder, and offer to add this to the project's CODER.md or to ~/.coder/CODER.md instead, or to turn auto memory on with /memory.";
/**
 * A MEMORY FILE'S `modified` TIME (Claude Code: when it writes a memory file that starts with front matter it stamps a
 * `modified` time): a text that begins with a `---` front-matter block gets `modified: <ISO time>` in it, an old one
 * replaced. Any other text is left as it is.
 */
export function stampModified(text, at = new Date()) {
  const m = /^---(\r?\n)([\s\S]*?)(\r?\n)---[ \t]*(?=\r?\n|$)/.exec(String(text));
  if (!m) return text;
  const nl = m[1], iso = new Date(at).toISOString();
  const lines = m[2] === "" ? [] : m[2].split(/\r?\n/);
  const i = lines.findIndex((l) => /^modified[ \t]*:/.test(l));
  if (i >= 0) lines[i] = "modified: " + iso; else lines.push("modified: " + iso);
  return "---" + nl + lines.join(nl) + m[3] + "---" + String(text).slice(m[0].length);
}
/**
 * "SAVED N MEMORIES" AND "RECALLED N MEMORIES" (2026-12-01; Claude Code's memory docs: "When you see messages like "Saved 2
 * memories" or "Recalled 2 memories" in the Claude Code interface, Claude is actively updating or reading from
 * `~/.claude/projects/<project>/memory/`."). Watches a job's steps as they are recorded: a write or edit of one of the memory
 * folder's topic files that worked counts as saved, a read of one as recalled (the MEMORY.md index itself is not a memory:
 * it loads at the start). A run of such steps ends with one line, `{ type: "note", memory: "saved" | "recalled", text }`,
 * given before the next other step (or by `flush()` at the job's end). `see(e)` answers the lines to record before `e`.
 */
export function memoryNotices(memFile) {
  const steps = new Map(), saved = new Set(), recalled = new Set();
  const line = (kind, n) => ({ type: "note", memory: kind, text: (kind === "saved" ? "Saved " : "Recalled ") + n + (n === 1 ? " memory" : " memories") });
  const flush = () => {
    const out = [];
    if (saved.size) out.push(line("saved", saved.size));
    if (recalled.size) out.push(line("recalled", recalled.size));
    saved.clear(); recalled.clear();
    return out;
  };
  const pathOf = (e) => String(e.command || "").replace(/ (?:pages .*|from line \d+)$/, "");
  const see = (e) => {
    if (!e || typeof memFile !== "string" || !memFile) return [];
    if (e.type === "bash" && ["write", "edit", "read"].includes(e.tool)) {
      const p = pathOf(e);
      const as = foldFor(memFile), f = as(fullPath(p));
      if (isMemoryPath(p, memFile) && f !== as(fullPath(memFile))) { steps.set(e.id, { kind: e.tool === "read" ? "recalled" : "saved", path: f }); return []; }
    }
    if (e.type === "result" && steps.has(e.id)) {
      const s = steps.get(e.id); steps.delete(e.id);
      if (e.code === 0) (s.kind === "saved" ? saved : recalled).add(s.path);
      return [];
    }
    return flush();
  };
  return { see, flush };
}

// ── A MEMORY'S FIELDS, AND THE INDEX KEPT IN STEP (owner, 2026-12-01: add and edit auto memories on /memory with a name, a
// description and a type, and Coder always knows). The front matter is the one Coder writes itself (server.mjs's memory
// instructions): `name:`, `description:` (one line), `type:` (user, feedback, project or reference), then `modified:`.
/** The four kinds of memory, as Coder's own instructions name them. */
export const MEMORY_TYPES = ["feedback", "user", "project", "reference"];
/** MEMORY.md loads up to its first 200 lines. */
export const MEMORY_INDEX_LINES = 200;
const oneLine = (s) => String(s ?? "").replace(/[\r\n]+/g, " ").trim();
/** A memory's fields from its text: { name, description, type, modified, text (the body), front (had front matter) }. */
export function memoryFields(raw) {
  const s = String(raw ?? "");
  const m = /^---\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/.exec(s);
  if (!m) return { name: "", description: "", type: "", modified: "", text: s, front: false };
  const get = (k) => { const x = new RegExp("^" + k + "[ \\t]*:[ \\t]*(.*)$", "m").exec(m[1]); return x ? x[1].trim().replace(/^(["'])(.*)\1$/, "$2") : ""; };
  return { name: get("name"), description: get("description"), type: get("type"), modified: get("modified"), text: s.slice(m[0].length).replace(/^\r?\n/, ""), front: true };
}
/** A memory's text from its fields, front matter first, stamped with its `modified` time. */
export function memoryText({ name, description, type, text }, at = new Date()) {
  return stampModified("---\nname: " + oneLine(name) + "\ndescription: " + oneLine(description) + "\ntype: " + oneLine(type) + "\n---\n\n" + String(text ?? "").replace(/^\s*\n/, ""), at);
}
/** A new topic file's name from its type and name (`feedback_commit_messages.md`), -2, -3 … when taken. */
export function memoryFileName(type, name, taken = {}) {
  const t = MEMORY_TYPES.includes(type) ? type : "memory";
  const slug = oneLine(name).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60).replace(/_+$/, "") || "memory";
  const base = t + "_" + slug;
  for (let i = 1; ; i++) {
    const n = base + (i === 1 ? "" : "-" + i) + ".md";
    if (memoryTopicName(n) && !(n in taken)) return n;
  }
}
/** The index's one line for a memory: `- [Name](file.md) — description`. */
export const memoryIndexLine = (file, name, description) => "- [" + (oneLine(name).replace(/[[\]]/g, "") || file.replace(/\.md$/, "")) + "](" + file + ")" + (oneLine(description) ? " — " + oneLine(description) : "");
const linksTo = (line, file) => line.includes("](" + file + ")");
/** The index with `file`'s line set to `line` (replaced where it is, else added at the end), or removed when `line` is null. Other lines stay. */
export function indexWithLine(index, file, line) {
  const s = String(index ?? "");
  const lines = s === "" ? [] : s.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const at = lines.findIndex((l) => linksTo(l, file));
  if (line === null) { if (at < 0) return s; lines.splice(at, 1); }
  else if (at >= 0) lines[at] = line;
  else lines.push(line);
  return lines.length ? lines.join("\n") + "\n" : "";
}
/** Does the index still fit what loads (200 lines, 25KB)? */
export const indexFits = (index) => { const s = String(index ?? "").replace(/\n$/, ""); return (s === "" ? 0 : s.split("\n").length) <= MEMORY_INDEX_LINES && utf8Size(index) <= MEMORY_INDEX_BYTES; };

// ── THE NEWER ONE WINS (2026-12-01): a job's memory, saved at its end, changes only what the job itself changed, so an edit
// the owner saved on /memory while it ran is not lost. `base` is what the job started with (the files it changed only:
// `{ name: text | null }`, null when it had none); a file both changed keeps the later `modified:` time (the job's on a tie
// or when neither has one); a file one side removed and the other changed keeps the change.
const timeOf = (t) => { const v = Date.parse(memoryFields(t).modified); return Number.isFinite(v) ? v : 0; };
export function mergeMemoryFiles(stored, base, after) {
  const out = { ...(stored || {}) };
  for (const name of Object.keys(base || {})) {
    const was = base[name] ?? undefined, job = (after || {})[name], now = out[name];
    if (job === was) continue;
    if (now === was) { if (job === undefined) delete out[name]; else out[name] = job; continue; }
    if (job === undefined) continue;
    if (now === undefined || timeOf(job) >= timeOf(now)) out[name] = job;
  }
  return cleanMemoryFiles(out);
}
/** What a job changed in the topic files, as mergeMemoryFiles takes it: `{ name: text it started with | null }`. */
export function memoryFilesBase(start, after) {
  const out = {};
  for (const n of new Set([...Object.keys(start || {}), ...Object.keys(after || {})])) if ((start || {})[n] !== (after || {})[n]) out[n] = n in (start || {}) ? start[n] : null;
  return out;
}
/** MEMORY.md the same way, by its lines: the job's index, with the lines the owner added kept and those they removed left out. */
export function mergeMemoryIndex(stored, base, after) {
  const st = String(stored ?? ""), bs = String(base ?? ""), af = String(after ?? "");
  if (af === bs) return st;
  if (st === bs) return af;
  const L = (s) => s.split("\n").filter((l) => l !== "");
  const b = new Set(L(bs)), s = new Set(L(st));
  const lines = L(af).filter((l) => !(b.has(l) && !s.has(l)));
  for (const l of L(st)) if (!b.has(l) && !lines.includes(l)) lines.push(l);
  return utf8Cut(lines.length ? lines.join("\n") + "\n" : "", MEMORY_INDEX_BYTES);
}
