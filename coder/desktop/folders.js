// LOCAL MODE, PHASE 1 (2026-11-30; docs/local-mode-plan.md): the folders a Local chat may work in, remembered on this
// computer only (userData/local-folders.json). A folder gets here only through the system's own folder dialog, and is
// trusted only after the page's "Trust this folder?" dialog, like Claude Code's workspace trust. No secrets are kept here.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MAX = 8;

function makeFolders({ file, home = "", isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } } }) {
  const read = () => { try { const v = JSON.parse(fs.readFileSync(file, "utf8")); return Array.isArray(v) ? v.filter((x) => x && typeof x.path === "string") : []; } catch { return []; } };
  const write = (list) => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(list.slice(0, MAX))); } catch { /* not kept */ } };
  const show = (p) => (home && (p === home || p.startsWith(home + path.sep)) ? "~" + p.slice(home.length) : p);
  const view = (x) => ({ path: x.path, label: show(x.path), name: path.basename(x.path) || x.path, trusted: !!x.trusted });
  return {
    // The remembered folders, newest first, that still exist.
    recent: () => read().filter((x) => isDir(x.path)).map(view),
    // A folder the system dialog gave: to the top of the list (kept trusted if it was).
    add(p) {
      if (typeof p !== "string" || !path.isAbsolute(p) || !isDir(p)) return null;
      const list = read(), old = list.find((x) => x.path === p);
      write([{ path: p, trusted: !!(old && old.trusted), at: Date.now() }, ...list.filter((x) => x.path !== p)]);
      return view({ path: p, trusted: !!(old && old.trusted) });
    },
    // Trust only a folder already in the list (one the person chose in the system dialog), never the home folder itself
    // (Claude Code keeps trust in the home folder for one session only), never a path the page made up.
    trust(p) {
      const list = read(), x = list.find((y) => y.path === p);
      if (!x || (home && p === home)) return false;
      x.trusted = true; write(list); return true;
    },
    forget(p) { write(read().filter((x) => x.path !== p)); return true; },
    // (Phase 2: a Local chat starts only in a folder on the list, trusted, still there, and never the home folder.)
    isTrusted(p) { return typeof p === "string" && !(home && p === home) && isDir(p) && read().some((x) => x.path === p && x.trusted === true); },
    show,
  };
}

module.exports = { makeFolders, MAX };
