// A FOLDER'S MEMORIES, FOR THE MEMORY PAGE (2026-12-04; Coder is local only). What Coder remembers about a project is kept
// on this computer, in ~/.coder/projects/<project>/memory/ (MEMORY.md and its topic files; container/coder-local.mjs
// localDataRoots, "<project>" the folder's real path with every character but a letter or digit a "-"; a Git worktree's is
// its main checkout's, so a chat in its own worktree shares the project's memory: mainCheckout). The Memory page was
// keyed by GitHub repository and read Coder's server, so a local folder's memories never showed there. Here the app reads
// (and saves) them for a folder the person trusted, with no chat or runner needed. Only plain .md files in that one folder,
// never through a link; nothing here reaches the network.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const NAME = /^[A-Za-z0-9_][\w.-]{0,99}\.md$/;
const FILE_MAX = 200_000, FILES_MAX = 100;

/** The runner's own name for a project's lasting folder (container/coder-local.mjs projectKey). */
function projectKey(folder) { return String(folder || "").replace(/[^A-Za-z0-9]/g, "-").slice(0, 200) || "-"; }
/**
 * A GIT WORKTREE'S MAIN CHECKOUT (2026-12-04; the reference app: "all worktrees ... within the same git repository share one
 * auto memory directory"): a worktree's .git is a file naming its own git folder, whose "commondir" names the repository's.
 * Anything else (a plain folder, a repository's own checkout, a submodule) is itself. The same as coder-local.mjs's.
 */
function mainCheckout(folder) {
  try {
    const dot = path.join(folder, ".git");
    if (!fs.lstatSync(dot).isFile()) return folder;
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(dot, "utf8").slice(0, 4000));
    if (!m) return folder;
    const gitdir = path.resolve(folder, m[1]);
    const common = path.resolve(gitdir, fs.readFileSync(path.join(gitdir, "commondir"), "utf8").trim());
    if (path.basename(common) !== ".git") return folder;
    return fs.realpathSync(path.dirname(common));
  } catch { return folder; }
}
/**
 * WHICH LASTING FOLDER IS THIS PROJECT'S (2026-12-04): two folders whose paths differ only by punctuation (my-app, my/app)
 * have the same name here and shared one memory. The plain name's folder now says whose it is (project.json); another
 * folder with the same name gets its own, the name with a short hash of its path. `claim`: say so on disk (a save, the
 * runner); a read claims nothing. The same as coder-local.mjs's projectBase.
 */
const MARK = "project.json";
function projectBase(home, real, { claim = false } = {}) {
  const root = path.join(home, ".coder", "projects"), key = projectKey(real), first = path.join(root, key);
  const own = path.join(root, key.slice(0, 180) + "-" + crypto.createHash("sha256").update(String(real)).digest("hex").slice(0, 10));
  let mark = null;
  try { mark = JSON.parse(fs.readFileSync(path.join(first, MARK), "utf8")); } catch { mark = null; }
  if (mark && mark.folder === real) return { base: first };
  // (`names`: the memory files that were there when the other folder took the plain name, the ones both may have written.)
  if (mark && typeof mark.folder === "string") return { base: own, ...(Array.isArray(mark.shared) && mark.shared.length ? { from: first, names: mark.shared.filter((n) => typeof n === "string" && NAME.test(n)) } : {}) };
  if (fs.existsSync(own)) return { base: own };
  if (claim) {
    // (Memories already here are from before folders were told apart: another folder with this name starts from a copy.)
    let shared = [];
    try { shared = fs.readdirSync(path.join(first, "memory")).filter((n) => NAME.test(n)).slice(0, FILES_MAX); } catch { shared = []; }
    try { fs.mkdirSync(first, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(first, MARK), JSON.stringify({ folder: real, ...(shared.length ? { shared } : {}) })); } catch { /* claimed at the next use */ }
  }
  return { base: first };
}
/** Where a folder's memories are: `dir`, and `only` (names) when it is read from the folder it shared before. */
function memoryPlace(home, folder, opts) {
  let real = folder;
  try { real = fs.realpathSync(folder); } catch { real = folder; }
  const b = projectBase(home, mainCheckout(real), opts);
  const dir = path.join(b.base, "memory");
  if (!b.from || fs.existsSync(dir)) return { dir, only: null };
  // (Its own folder's first use: what the shared one held then is copied in, so no memory is lost.)
  if (!(opts && opts.claim)) return { dir: path.join(b.from, "memory"), only: new Set(b.names) };
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const n of b.names) { const f = path.join(b.from, "memory", n); if (plain(f)) fs.copyFileSync(f, path.join(dir, n)); }
  } catch { /* starts empty */ }
  return { dir, only: null };
}
const memoryDir = (home, folder, opts) => memoryPlace(home, folder, opts).dir;
const plain = (f) => { try { const st = fs.lstatSync(f); return st.isFile() && !st.isSymbolicLink() ? st : null; } catch { return null; } };

/** `home`: the person's home; `isTrusted(folder)`: folders.js's. */
function makeMemory({ home, isTrusted = () => false }) {
  const ok = (folder) => typeof folder === "string" && path.isAbsolute(folder) && isTrusted(folder);
  const NOT = { ok: false, why: "That folder is not one you trusted on this computer." };
  return {
    /** { ok, folder, dir, files: { "<name>.md": text } }: MEMORY.md first, then the topic files by name. */
    list(folder) {
      if (!ok(folder)) return NOT;
      const { dir, only } = memoryPlace(home, folder);
      let names = [];
      try { names = fs.readdirSync(dir).filter((n) => NAME.test(n) && (!only || only.has(n))).sort((a, b) => (a === "MEMORY.md" ? -1 : b === "MEMORY.md" ? 1 : a < b ? -1 : 1)).slice(0, FILES_MAX); } catch { names = []; }
      const files = {};
      for (const n of names) {
        const st = plain(path.join(dir, n));
        if (!st || st.size > FILE_MAX) continue;
        try { files[n] = fs.readFileSync(path.join(dir, n), "utf8"); } catch { /* skipped */ }
      }
      return { ok: true, folder, dir, files };
    },
    /** Saves one memory file's text (an existing one, or a new .md name). */
    save(folder, name, text) {
      if (!ok(folder)) return NOT;
      if (!NAME.test(String(name || "")) || typeof text !== "string") return { ok: false, why: "That is not a memory file." };
      if (text.length > FILE_MAX) return { ok: false, why: "That file is too long." };
      const dir = memoryDir(home, folder, { claim: true }), f = path.join(dir, name);
      try { fs.lstatSync(f); if (!plain(f)) return { ok: false, why: "That file is a link or not a plain file, so it was left as it is." }; } catch { /* new */ }
      try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(f, text); } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
      return { ok: true };
    },
  };
}

module.exports = { makeMemory, memoryDir, projectKey, projectBase, mainCheckout, NAME, FILE_MAX };
