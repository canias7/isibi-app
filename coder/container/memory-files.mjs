// CODER'S MEMORY AS A FOLDER (audit M-f-17; Claude Code's memory docs: "The directory contains a `MEMORY.md` index and one
// topic file per memory"). MEMORY.md is the index, loaded at the start of each chat; each memory sits in its own topic file
// beside it (`user_role.md`, `feedback_testing.md`, …), opened with the read tool when needed. The Worker keeps the topic
// files of each repository between chats (coder-routes.mjs) and the machine writes them into the memory folder before a
// job and reads them back after it (server.mjs). Shared by both, so both hold to the same names and sizes.
// (No node:path: the Worker imports this file too.)
const normAbs = (p) => { const out = []; for (const x of p.split("/")) { if (!x || x === ".") continue; if (x === "..") out.pop(); else out.push(x); } return "/" + out.join("/"); };
const dirOf = (p) => p.slice(0, p.lastIndexOf("/")) || "/";
const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);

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
  if (typeof p !== "string" || !p.startsWith("/") || typeof memFile !== "string" || !memFile.startsWith("/")) return false;
  const full = normAbs(p), mem = normAbs(memFile);
  return full === mem || (dirOf(full) === dirOf(mem) && memoryTopicName(baseOf(full)));
}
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
      if (isMemoryPath(p, memFile) && normAbs(p) !== normAbs(memFile)) { steps.set(e.id, { kind: e.tool === "read" ? "recalled" : "saved", path: normAbs(p) }); return []; }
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
