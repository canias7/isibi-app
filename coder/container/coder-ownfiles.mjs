// THE PERSON'S OWN FILES, AS TEXT, AND THEIR OWN HELPERS' FILES (2026-12-22; docs/features/instructions-helpers.md). What CODER.md
// files, rules, helpers and output styles are read with:
//   plainTextOf      a file's bytes as text: UTF-8 with or without its mark, UTF-16 as Windows' editors save it; null when it is
//                    no text at all (a picture named CODER.md went to the model as thousands of odd characters)
//   readAgentFiles   every helper file a chat has, read by Coder itself. A shell script printed them before: at most 100 files,
//                    40,000 characters each, what a command's output holds in all, never through a link, and none at all on a
//                    Windows computer without Git Bash.
import { openSync, closeSync, fstatSync, readSync, readdirSync, statSync, realpathSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileText } from "./coder-tools.mjs";

/** A file's bytes as text, or null when they are not text (a NUL byte among the first 8,000 that UTF-16 doesn't explain). */
export function plainTextOf(buf) {
  let t;
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) { const b = Buffer.from(buf.subarray(2, buf.length - (buf.length % 2))); t = b.swap16().toString("utf16le"); }
  else t = fileText(buf);
  if (t.slice(0, 8000).includes("\0")) return null;
  return t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
}
/** A plain file of the person's, links followed: { text } or { why: "missing" | "big" | "binary" | "unreadable" }. */
export function readOwnText(file, max) {
  let fd = -1;
  try {
    if (!statSync(file).isFile()) return { why: "missing" }; // (Asked first: opening a pipe would wait for ever.)
    fd = openSync(file, "r");
    const size = fstatSync(fd).size;
    if (size > max) return { why: "big" };
    const buf = Buffer.alloc(size), n = size ? readSync(fd, buf, 0, size, 0) : 0;
    const text = plainTextOf(buf.subarray(0, n));
    return text === null ? { why: "binary" } : { text };
  } catch (e) { return { why: e && (e.code === "ENOENT" || e.code === "ENOTDIR") ? "missing" : "unreadable" }; } finally { if (fd >= 0) { try { closeSync(fd); } catch { /* closed */ } } }
}

/** One helper file at most, and how many of them and of folders are looked at: only a guard, no limit anyone meets. */
export const AGENT_FILE_MAX = 1024 * 1024, AGENT_FILES_MAX = 1000;
const slashed = (p) => String(p).replace(/\\/g, "/");
/**
 * THE FOLDERS WHOSE .coder/agents A CHAT READS, first wins: from the folder its commands are in (`cwd`) up to the repository's top
 * (Claude Code: "every .claude/agents/ between there and the repository root is scanned", "uses the definition closest to the
 * working directory"), a worktree with none of its own its main checkout's, the added folders, then the person's own.
 */
export function agentHomes({ cwd, home = "", added = [] }) {
  const has = (d) => existsSync(join(d, ".coder", "agents"));
  const real = (d) => { try { return realpathSync(d); } catch { return ""; } };
  const own = real(home), at = real(cwd) || cwd, up = [];
  let top = "";
  for (let d = at; ; d = dirname(d)) { up.push(d); if (existsSync(join(d, ".git"))) { top = d; break; } if (dirname(d) === d) break; }
  let dirs = top ? up : [at];
  if (!top) top = at;
  const wt = /^(.*?)[\\/]\.coder[\\/]worktrees[\\/]/.exec(top);
  if (wt && !has(top) && has(wt[1])) { dirs = [...dirs, wt[1]]; top = wt[1]; }
  const out = dirs.filter((d) => d !== own).map((d) => ({ dir: d, from: "repo" }));
  for (const a of added) { const d = real(a); if (d && d !== own && !out.some((x) => x.dir === d)) out.push({ dir: d, from: "added" }); }
  if (own) out.push({ dir: own, from: "user" });
  return { homes: out.filter((x) => has(x.dir)), top };
}
/**
 * Those folders' helper files, in the order they win: [{ file, path, text, from, user?, added? }], or `why` in place of `text` for one
 * that could not be read. `file`: its name as the chat says it, from the repository's top, or its full path.
 */
export function readAgentFiles(o) {
  const { homes, top } = agentHomes(o), out = [];
  for (const h of homes) {
    const been = new Set(), found = [];
    const walk = (dir, rel) => {
      let r; try { r = realpathSync(dir); } catch { return; }
      if (been.has(r) || been.size > AGENT_FILES_MAX) return; // (A folder reached twice through a link: a loop.)
      been.add(r);
      let names; try { names = readdirSync(dir); } catch { return; }
      for (const n of names.sort()) {
        let st; try { st = statSync(join(dir, n)); } catch { continue; }
        if (st.isDirectory()) walk(join(dir, n), rel + n + "/");
        else if (n.endsWith(".md") && st.isFile()) found.push(rel + n);
      }
    };
    walk(join(h.dir, ".coder", "agents"), "");
    for (const rel of found.sort()) {
      if (out.length >= AGENT_FILES_MAX) return out;
      const path = join(h.dir, ".coder", "agents", ...rel.split("/")), got = readOwnText(path, AGENT_FILE_MAX);
      const full = slashed(path), t = slashed(top) + "/";
      out.push({ file: full.startsWith(t) && h.from === "repo" ? full.slice(t.length) : full, path, from: h.from, ...(h.from === "user" ? { user: true } : h.from === "added" ? { added: true } : {}), ...(got.why ? { why: got.why, text: "" } : { text: got.text }) });
    }
  }
  return out;
}
/** A path named in an instruction file (an @ import), as a full path: from the naming file's folder, or the home with ~/. */
export const namedPath = (from, token, home) => { const t = String(token); return t.startsWith("~/") ? (home ? join(home, t.slice(2)) : "") : resolve(dirname(from), t); };
