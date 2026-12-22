// THE CHANGES AND FILES PANES OF A LOCAL CHAT (owner, 2026-12-11): the chat's folder as a list of files, one file's text,
// and what changed in it against the main branch (git diff). For a trusted folder only, and only files inside it.
// Writing (2026-12-12): fileWrite saves one file the Files pane edits, only an existing text file inside the folder, never
// one of the settings files the pane shows as View only, and only over the text it was opened with unless told to.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { chooseGit, coderGitEnv, missingError, gitReason } = require("./git-path");

const SKIP = new Set([".git", "node_modules", ".next", "dist", "build", ".cache", ".venv", "__pycache__", ".DS_Store"]);
const MAX_FILES = 5000;
const MAX_LINES = 5000;
const MAX_BYTES = 4 * 1024 * 1024;
// (Changes: at most this many files, this much of one file's lines, and this much in all.)
const MAX_CHANGED = 2000, PATCH_MAX = 400_000, PATCHES_MAX = 20_000_000;
/** Git's empty tree, what a repository with no commit yet is compared with. */
const EMPTY_TREE = { sha1: "4b825dc642cb6eb9a060e54bf8d69288fbee4904", sha256: "6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321" };

/** `git diff --name-status -z` -> [{ status, path, from }] (a rename or a copy names two files). */
function statusList(out) {
  const t = String(out || "").split("\0"), list = [];
  for (let i = 0; i + 1 < t.length;) {
    const s = t[i++][0];
    if (s === "R" || s === "C") { list.push({ status: s === "C" ? "A" : "R", from: t[i], path: t[i + 1] }); i += 2; } else list.push({ status: s, path: t[i++] });
  }
  return list;
}
/** `git diff --numstat -z` -> [{ path, from, add, del, binary }]. A file with a merge conflict comes twice; it is kept once. */
function numList(out) {
  const t = String(out || "").split("\0"), map = new Map();
  for (let i = 0; i < t.length; i++) {
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(t[i]); if (!m) continue;
    let p = m[3], from = ""; if (!p) { from = t[++i]; p = t[++i]; }
    const had = map.get(p); if (!p || (had && had.add + had.del >= (Number(m[1]) || 0) + (Number(m[2]) || 0))) continue;
    map.set(p, { path: p, ...(from ? { from } : {}), add: Number(m[1]) || 0, del: Number(m[2]) || 0, binary: m[1] === "-" });
  }
  return [...map.values()];
}
/** One `git diff` cut into its files' parts, in the list's order; null when they don't pair one to one. (A line of a file
 *  always starts with " ", "+", "-" or "\\", so "diff --git" at a line's start is a new file.) */
function patchParts(out, list) {
  const parts = String(out || "").split(/^(?=diff --git )/m).filter((x) => x.startsWith("diff --git "));
  if (parts.length !== list.length || list.some((x) => x.status === "T" || x.status === "U")) return null;
  return parts;
}

function makeDeskFiles({ trusted, git = gitRun }) {
  const inside = (folder, file) => {
    const full = path.resolve(folder, String(file || ""));
    const rel = path.relative(folder, full);
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Only a file inside the chat's folder can be shown.");
    return { full, rel: rel.split(path.sep).join("/") };
  };

  /** The folder's files, as paths with "/" (hidden build and package folders left out), at most 5000. */
  function filesList({ folder }) {
    folder = trusted(folder);
    const files = [];
    let cut = false;
    const walk = (dir, pre) => {
      let ents = [];
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      ents.sort((a, b) => a.name.localeCompare(b.name));
      for (const e of ents) {
        if (files.length >= MAX_FILES) { cut = true; return; }
        if (SKIP.has(e.name) || e.isSymbolicLink()) continue;
        const rel = pre ? pre + "/" + e.name : e.name;
        if (e.isDirectory()) walk(path.join(dir, e.name), rel);
        else if (e.isFile()) files.push(rel);
      }
    };
    walk(folder, "");
    return { files, cut };
  }

  /** One file's text: the first 5000 lines, or { binary: true } for a file that is not text. */
  function fileRead({ folder, file }) {
    folder = trusted(folder);
    const { full, rel } = inside(folder, file);
    let st;
    try { st = fs.statSync(full); } catch { throw new Error("There is no file " + rel + "."); }
    if (!st.isFile()) throw new Error("There is no file " + rel + ".");
    const fd = fs.openSync(full, "r");
    let buf;
    try { buf = Buffer.alloc(Math.min(st.size, MAX_BYTES)); fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
    // (UTF-16 with its mark at the start, as PowerShell 5.1's ">" and Windows' own .reg files are written: text, shown and not edited
    //  here. It has zero bytes, so it was taken for a file that can't be shown. 2026-12-22.)
    const wide = utf16(buf);
    if (wide == null && isBinary(buf)) return { ok: true, file: rel, binary: true };
    // (`other`: text in another encoding, an old Windows one say. Shown, but not edited here: saving would turn its accents into
    //  other characters for good. 2026-12-22.)
    const all = (wide == null ? buf.toString("utf8") : wide).replace(/\r\n/g, "\n").split("\n");
    if (all.length > 1 && all[all.length - 1] === "") all.pop();
    const cut = all.length > MAX_LINES || st.size > MAX_BYTES;
    // (`part`: only the first 4 MB were read, so how many lines the file has is not known.)
    return { ok: true, file: rel, binary: false, text: all.slice(0, MAX_LINES).join("\n"), lines: all.length, cut, ...(st.size > MAX_BYTES ? { part: true } : {}), ...(cut || (wide == null && isUtf8(buf)) ? {} : { other: true }) };
  }

  /**
   * What changed in the folder against its main branch (where this branch started from), files not yet added included.
   * (2026-12-22, docs/features/settings-accounts-updates.md: a renamed file, a name with other letters than plain English, and
   * every file of a chat whose folder is inside a repository came back with no lines or not at all; so did what was added
   * before a first commit. Names are read with -z, as they are; paths are the folder's own (--relative); a rename says what it
   * was; one git call gives every file's lines, so a thousand changed files are not a thousand gits.)
   */
  async function changes({ folder }) {
    folder = trusted(folder);
    const g = (args) => git(folder, ["-c", "core.quotePath=false", "--literal-pathspecs", ...args]);
    const line = async (args) => (await g(args).catch(() => "")).trim();
    if ((await line(["rev-parse", "--is-inside-work-tree"])) !== "true") return { ok: true, git: false, files: [] };
    const born = !!(await line(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]));
    const branch = born ? await line(["rev-parse", "--abbrev-ref", "HEAD"]) : await line(["symbolic-ref", "--short", "HEAD"]);
    const remote = await line(["config", "--get", "remote.origin.url"]);
    let def = await line(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
    if (!def) for (const b of ["main", "master"]) if (await line(["rev-parse", "--verify", "--quiet", b])) { def = b; break; }
    const baseName = def.replace(/^origin\//, "") || "main";
    const from = !born ? EMPTY_TREE[await line(["rev-parse", "--show-object-format"])] || EMPTY_TREE.sha1 : def ? (await line(["merge-base", def, "HEAD"])) || "HEAD" : "HEAD";
    // (The person's own git settings, colours, another diff program, other prefixes, don't change what is read here.)
    const diff = (args) => g(["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--relative", "-M", "--src-prefix=a/", "--dst-prefix=b/", ...args]);
    let error = "", tracked = [];
    try {
      const kinds = new Map(statusList(await diff(["--name-status", "-z", from])).map((x) => [x.path, x]));
      tracked = numList(await diff(["--numstat", "-z", from])).map((x) => ({ ...x, status: (kinds.get(x.path) || {}).status || "M" }));
    } catch (e) { error = "Git couldn't list the changes: " + (gitReason(e) || "no reason given") + "."; }
    const others = [...new Set((await g(["ls-files", "--others", "--exclude-standard", "-z"]).catch(() => "")).split("\0"))].filter((f) => f && !f.endsWith("/"));
    const more = Math.max(0, tracked.length + others.length - MAX_CHANGED);
    const shown = tracked.slice(0, MAX_CHANGED);
    // Every file's lines from one call; too much for one, or not one part per file, each file by itself.
    let parts = shown.length ? patchParts(await diff([from]).catch(() => ""), tracked) : [];
    if (!parts) { parts = new Array(shown.length).fill(""); let i = 0; const one = async () => { while (i < shown.length) { const n = i++, x = shown[n]; parts[n] = await diff([from, "--", ...(x.from ? [x.from] : []), x.path]).catch(() => null); } }; await Promise.all([one(), one(), one(), one()]); }
    let room = PATCHES_MAX;
    /** A file's lines as they are sent: at most PATCH_MAX of one file, and PATCHES_MAX in all. */
    const fit = (patch) => {
      if (patch == null) return { patch: "", big: true };
      if (patch.length > room) return { patch: "", big: true };
      const cut = patch.length > PATCH_MAX, t = cut ? patch.slice(0, patch.lastIndexOf("\n", PATCH_MAX) > 0 ? patch.lastIndexOf("\n", PATCH_MAX) : PATCH_MAX) : patch;
      room -= t.length;
      return { patch: t, ...(cut ? { cut: true } : {}) };
    };
    const files = shown.map((x, i) => ({ path: x.path, ...(x.from ? { from: x.from } : {}), status: x.status, add: x.add, del: x.del, binary: x.binary, ...(x.binary ? { patch: "" } : fit(parts[i])) }));
    for (const f of others.slice(0, Math.max(0, MAX_CHANGED - shown.length))) {
      let r; try { r = newFile(folder, f); } catch { continue; }
      // (An empty file has no lines: +0, not +1.)
      const lines = r.binary || !r.text ? [] : r.text.split("\n"), all = r.binary || !r.text ? 0 : r.lines;
      const p = r.binary || !lines.length ? { patch: "" } : fit("@@ -0,0 +1," + lines.length + " @@\n" + lines.map((x) => "+" + x).join("\n"));
      files.push({ path: f, status: "A", add: all, del: 0, binary: !!r.binary, ...p, ...(r.cut && !p.big ? { cut: true } : {}) });
    }
    return { ok: true, git: true, branch, base: baseName, repo: repoOf(remote), files, ...(more ? { more } : {}), ...(error ? { error } : {}) };
  }
  /** A new file's text for Changes: a link is its target's name (as git keeps it), never what it points to. */
  function newFile(folder, f) {
    const st = fs.lstatSync(path.join(folder, f));
    if (st.isSymbolicLink()) return { binary: false, text: fs.readlinkSync(path.join(folder, f)), lines: 1, cut: false };
    return fileRead({ folder, file: f });
  }
  /** Save one file the Files pane edited. `expect` is the text it was opened with: when the file on disk no longer has
   *  it, nothing is written and { changed: true } comes back, unless `force`. */
  function fileWrite({ folder, file, text, expect, force }) {
    folder = trusted(folder);
    const { full, rel } = inside(folder, file);
    if (isViewOnly(rel)) throw new Error(rel + " is view only.");
    text = String(text == null ? "" : text);
    if (text.includes("\0")) throw new Error("Only text can be saved.");
    if (Buffer.byteLength(text) > MAX_BYTES) throw new Error("This file is too big to save here.");
    let st;
    try { st = fs.lstatSync(full); } catch { throw new Error("There is no file " + rel + "."); }
    if (!st.isFile()) throw new Error("Only a file inside the chat's folder can be saved.");
    // (A folder on the way that links outside the chat's folder: refused.)
    const realRoot = fs.realpathSync(folder), real = fs.realpathSync(full), rr = path.relative(realRoot, real);
    if (!rr || rr.startsWith("..") || path.isAbsolute(rr)) throw new Error("Only a file inside the chat's folder can be saved.");
    const now = fs.readFileSync(full);
    if (isBinary(now)) throw new Error("Only text can be saved.");
    if (!isUtf8(now)) throw new Error("This file isn't UTF-8 text, so it can't be saved here. Open it in an editor.");
    if (!force && expect != null) {
      const plain = (t) => String(t).replace(/\r\n?/g, "\n").replace(/\n$/, "");
      if (plain(now.toString("utf8")) !== plain(expect)) return { ok: false, changed: true, file: rel };
    }
    let out = text;
    if (now.length && now[now.length - 1] === 10 && !out.endsWith("\n")) out += "\n";
    out = keepEndings(now.toString("utf8"), out);
    // (A full disk in the middle of the write must not leave half a file: what was there goes back.)
    try { fs.writeFileSync(full, out); }
    catch (e) { try { fs.writeFileSync(full, now); } catch { /* it is said below */ } throw new Error(e && e.code === "ENOSPC" ? "It wasn't saved: this computer's disk is full." : "It wasn't saved: " + String((e && e.message) || e)); }
    return { ok: true, file: rel };
  }

  /** The full path of a file or folder of the chat's folder, for Show in Finder. */
  function revealPath({ folder, file }) {
    folder = trusted(folder);
    const { full } = inside(folder, file);
    if (!fs.existsSync(full)) throw new Error("There is no file " + String(file) + ".");
    return full;
  }
  return { filesList, fileRead, changes, fileWrite, revealPath };
}

/** The settings files the Files pane shows but never saves (the reference app's View only). */
function isViewOnly(rel) {
  rel = String(rel || "").replace(/\\/g, "/").replace(/^\.\//, "");
  return rel === ".mcp.json" || rel === ".claude/settings.json" || /^\.coder\/settings[^/]*\.json$/.test(rel);
}
/** "owner/name" from a GitHub remote address, else "". */
function repoOf(url) {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(String(url || ""));
  return m ? m[1] + "/" + m[2] : "";
}
/** The text of a UTF-16 file (with its mark), or null for any other. */
function utf16(buf) {
  const le = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe, be = buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff;
  if (!le && !be) return null;
  let b = Buffer.from(buf.subarray(2, buf.length - (buf.length % 2)));
  if (be) b = b.swap16();
  const t = b.toString("utf16le");
  return t.includes("\0") ? null : t;
}
function isUtf8(buf) { return Buffer.from(buf.toString("utf8"), "utf8").equals(buf); }
/**
 * `text` with the line ends the file had: the lines that didn't change (from the top and from the bottom) keep their own, and
 * new or changed lines take the file's most used one. (2026-12-22: one Windows line end in a file turned every line into one.)
 */
function keepEndings(was, text) {
  const cut = (t) => { const L = [], E = []; let at = 0; for (const m of t.matchAll(/\r\n|\n|\r/g)) { L.push(t.slice(at, m.index)); E.push(m[0]); at = m.index + m[0].length; } L.push(t.slice(at)); E.push(""); return { L, E }; };
  const a = cut(was), b = cut(text), n = {};
  for (const e of a.E) if (e) n[e] = (n[e] || 0) + 1;
  const main = Object.keys(n).sort((x, y) => n[y] - n[x])[0] || "\n";
  if (Object.keys(n).length <= 1) return b.L.join(main);
  let top = 0; while (top < a.L.length && top < b.L.length && a.L[top] === b.L[top]) top++;
  let end = 0; while (end < a.L.length - top && end < b.L.length - top && a.L[a.L.length - 1 - end] === b.L[b.L.length - 1 - end]) end++;
  return b.L.map((l, i) => l + (i === b.L.length - 1 ? "" : (i < top ? a.E[i] : i >= b.L.length - end ? a.E[a.L.length - b.L.length + i] : main) || main)).join("");
}
function isBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}
// (The git chosen by git-path.js: the person's own, else the copy the Windows app carries. 2026-12-14. GIT_OPTIONAL_LOCKS=0: only
//  reading, it never holds the repository's lock while Coder or the person commits.)
function gitRun(cwd, args, exec = execFile) {
  const g = chooseGit();
  if (!g.path) return Promise.reject(missingError());
  return new Promise((ok, no) => exec(g.path, args, { cwd, maxBuffer: 64 * 1024 * 1024, windowsHide: true, env: { ...process.env, ...coderGitEnv(), GIT_OPTIONAL_LOCKS: "0" } }, (e, out) => (e ? no(e) : ok(String(out)))));
}

module.exports = { makeDeskFiles, keepEndings, statusList, numList, patchParts, MAX_CHANGED, repoOf, isBinary, isViewOnly, MAX_LINES, gitRun };
