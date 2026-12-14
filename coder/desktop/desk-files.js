// THE CHANGES AND FILES PANES OF A LOCAL CHAT (owner, 2026-12-11): the chat's folder as a list of files, one file's text,
// and what changed in it against the main branch (git diff). For a trusted folder only, and only files inside it.
// Writing (2026-12-12): fileWrite saves one file the Files pane edits, only an existing text file inside the folder, never
// one of the settings files the pane shows as View only, and only over the text it was opened with unless told to.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { chooseGit, coderGitEnv, missingError } = require("./git-path");

const SKIP = new Set([".git", "node_modules", ".next", "dist", "build", ".cache", ".venv", "__pycache__", ".DS_Store"]);
const MAX_FILES = 5000;
const MAX_LINES = 5000;
const MAX_BYTES = 4 * 1024 * 1024;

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
    if (isBinary(buf)) return { ok: true, file: rel, binary: true };
    const all = buf.toString("utf8").replace(/\r\n/g, "\n").split("\n");
    if (all.length > 1 && all[all.length - 1] === "") all.pop();
    const cut = all.length > MAX_LINES || st.size > MAX_BYTES;
    return { ok: true, file: rel, binary: false, text: all.slice(0, MAX_LINES).join("\n"), lines: all.length, cut };
  }

  /** What changed in the folder against its main branch (where this branch started from), files not yet added included. */
  async function changes({ folder }) {
    folder = trusted(folder);
    const g = (args) => git(folder, args);
    if ((await g(["rev-parse", "--is-inside-work-tree"]).catch(() => "")).trim() !== "true") return { ok: true, git: false, files: [] };
    const branch = (await g(["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => "")).trim();
    const remote = (await g(["config", "--get", "remote.origin.url"]).catch(() => "")).trim();
    let def = (await g(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]).catch(() => "")).trim();
    if (!def) for (const b of ["main", "master"]) if ((await g(["rev-parse", "--verify", "--quiet", b]).catch(() => "")).trim()) { def = b; break; }
    const baseName = def.replace(/^origin\//, "") || "main";
    const from = def ? (await g(["merge-base", def, "HEAD"]).catch(() => "")).trim() || "HEAD" : "HEAD";
    const num = (await g(["diff", "--numstat", from]).catch(() => "")).split("\n").filter(Boolean);
    const names = new Map((await g(["diff", "--name-status", from]).catch(() => "")).split("\n").filter(Boolean).map((l) => { const [s, ...p] = l.split("\t"); return [p[p.length - 1], s[0]]; }));
    const files = [];
    for (const l of num) {
      const [a, d, ...p] = l.split("\t"), f = p.join("\t");
      if (!f) continue;
      const patch = await g(["diff", from, "--", f]).catch(() => "");
      files.push({ path: f, status: names.get(f) || "M", add: Number(a) || 0, del: Number(d) || 0, binary: a === "-", patch: patch.slice(0, 400_000) });
    }
    for (const f of (await g(["ls-files", "--others", "--exclude-standard"]).catch(() => "")).split("\n").filter(Boolean)) {
      let r; try { r = fileRead({ folder, file: f }); } catch { continue; }
      const lines = r.binary ? [] : r.text.split("\n");
      files.push({ path: f, status: "A", add: lines.length, del: 0, binary: !!r.binary, patch: r.binary ? "" : "@@ -0,0 +1," + lines.length + " @@\n" + lines.map((x) => "+" + x).join("\n") });
    }
    return { ok: true, git: true, branch, base: baseName, repo: repoOf(remote), files };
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
    const crlf = now.includes("\r\n");
    if (!force && expect != null) {
      const was = now.toString("utf8").replace(/\r\n/g, "\n").replace(/\n$/, "");
      if (was !== String(expect).replace(/\n$/, "")) return { ok: false, changed: true, file: rel };
    }
    let out = text;
    if (now.length && now[now.length - 1] === 10 && !out.endsWith("\n")) out += "\n";
    if (crlf) out = out.replace(/\r?\n/g, "\r\n");
    fs.writeFileSync(full, out);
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
function isBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}
// (The git chosen by git-path.js: the person's own, else the copy the Windows app carries. 2026-12-14.)
function gitRun(cwd, args, exec = execFile) {
  const g = chooseGit();
  if (!g.path) return Promise.reject(missingError());
  return new Promise((ok, no) => exec(g.path, args, { cwd, maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: { ...process.env, ...coderGitEnv() } }, (e, out) => (e ? no(e) : ok(String(out)))));
}

module.exports = { makeDeskFiles, repoOf, isBinary, isViewOnly, MAX_LINES, gitRun };
