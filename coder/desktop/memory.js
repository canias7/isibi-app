// A FOLDER'S MEMORIES, FOR THE MEMORY PAGE (2026-12-04; Coder is local only). What Coder remembers about a project is kept
// on this computer, in ~/.coder/projects/<project>/memory/ (MEMORY.md and its topic files; container/coder-local.mjs
// localDataRoots, "<project>" the folder's real path with every character but a letter or digit a "-"). The Memory page was
// keyed by GitHub repository and read Coder's server, so a local folder's memories never showed there. Here the app reads
// (and saves) them for a folder the person trusted, with no chat or runner needed. Only plain .md files in that one folder,
// never through a link; nothing here reaches the network.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const NAME = /^[A-Za-z0-9_][\w.-]{0,99}\.md$/;
const FILE_MAX = 200_000, FILES_MAX = 100;

/** The runner's own name for a project's lasting folder (container/coder-local.mjs projectKey). */
function projectKey(folder) { return String(folder || "").replace(/[^A-Za-z0-9]/g, "-").slice(0, 200) || "-"; }
function memoryDir(home, folder) {
  let real = folder;
  try { real = fs.realpathSync(folder); } catch { real = folder; }
  return path.join(home, ".coder", "projects", projectKey(real), "memory");
}
const plain = (f) => { try { const st = fs.lstatSync(f); return st.isFile() && !st.isSymbolicLink() ? st : null; } catch { return null; } };

/** `home`: the person's home; `isTrusted(folder)`: folders.js's. */
function makeMemory({ home, isTrusted = () => false }) {
  const ok = (folder) => typeof folder === "string" && path.isAbsolute(folder) && isTrusted(folder);
  const NOT = { ok: false, why: "That folder is not one you trusted on this computer." };
  return {
    /** { ok, folder, dir, files: { "<name>.md": text } }: MEMORY.md first, then the topic files by name. */
    list(folder) {
      if (!ok(folder)) return NOT;
      const dir = memoryDir(home, folder);
      let names = [];
      try { names = fs.readdirSync(dir).filter((n) => NAME.test(n)).sort((a, b) => (a === "MEMORY.md" ? -1 : b === "MEMORY.md" ? 1 : a < b ? -1 : 1)).slice(0, FILES_MAX); } catch { names = []; }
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
      const dir = memoryDir(home, folder), f = path.join(dir, name);
      try { fs.lstatSync(f); if (!plain(f)) return { ok: false, why: "That file is a link or not a plain file, so it was left as it is." }; } catch { /* new */ }
      try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(f, text); } catch (e) { return { ok: false, why: String((e && e.message) || e).slice(0, 200) }; }
      return { ok: true };
    },
  };
}

module.exports = { makeMemory, memoryDir, projectKey, NAME, FILE_MAX };
