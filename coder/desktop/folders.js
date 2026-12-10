// LOCAL MODE, PHASE 1 (2026-11-30; docs/local-mode-plan.md): the folders a Local chat may work in, remembered on this
// computer only (userData/local-folders.json). A folder gets here only through the system's own folder dialog, and is
// trusted only after the page's "Trust this folder?" dialog, like Claude Code's workspace trust. No secrets are kept here.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

// (50 since 2026-12-02: enough for a month of folders, so the environments made for you see them all.)
const MAX = 50;

function makeFolders({ file, home = "", paths = path, isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } } }) {
  const read = () => { try { const v = JSON.parse(fs.readFileSync(file, "utf8")); return Array.isArray(v) ? v.filter((x) => x && typeof x.path === "string") : []; } catch { return []; } };
  const write = (list) => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(list.slice(0, MAX))); } catch { /* not kept */ } };
  // Shown with ~ for the home folder, in this computer's own separators (~\\projects\\shop on Windows, where C:\\Users\\me
  // and c:\\users\\me are the same folder, so the match ignores case there; 2026-11-30, the Windows build).
  const win = paths.sep === "\\";
  const same = (x) => (win ? x.toLowerCase() : x);
  const show = (p) => (home && (same(p) === same(home) || same(p).startsWith(same(home) + paths.sep)) ? "~" + p.slice(home.length) : p);
  const view = (x) => ({ path: x.path, label: show(x.path), name: paths.basename(x.path) || x.path, trusted: !!x.trusted, ...(typeof x.at === "number" ? { at: x.at } : {}) });
  return {
    // The remembered folders, newest first, that still exist.
    recent: () => read().filter((x) => isDir(x.path)).map(view),
    // A folder the system dialog gave: to the top of the list (kept trusted if it was).
    add(p) {
      if (typeof p !== "string" || !paths.isAbsolute(p) || !isDir(p)) return null;
      // (Kept by its real path, the one the runner works in: /tmp/x on a Mac is /private/tmp/x. 2026-12-03.)
      p = real(p);
      const list = read(), old = list.find((x) => x.path === p);
      write([{ path: p, trusted: !!(old && old.trusted), at: Date.now() }, ...list.filter((x) => x.path !== p)]);
      return view({ path: p, trusted: !!(old && old.trusted) });
    },
    // Trust only a folder already in the list (one the person chose in the system dialog), never the home folder itself
    // (Claude Code keeps trust in the home folder for one session only), never a path the page made up.
    trust(p) {
      const list = read(), x = list.find((y) => y.path === p);
      if (!x || (home && p === home) || folderProblem(p, { home, paths })) return false;
      x.trusted = true; write(list); return true;
    },
    // A CHAT WITH NO FOLDER (2026-12-10; the reference app starts a local session with "Choose folder" left empty): a fresh,
    // empty folder of its own under ~/.coder/chats/, made here (never a path the page gives) and trusted, so the chat works
    // there. A folder can still be added later (Add folder). Not the home folder: that can't be trusted.
    scratch(now = Date.now(), rand = () => require("node:crypto").randomBytes(4).toString("hex")) {
      if (!home) return null;
      const top = paths.join(home, ".coder", "chats");
      let p = "";
      try {
        fs.mkdirSync(top, { recursive: true, mode: 0o700 });
        p = paths.join(top, new Date(now).toISOString().slice(0, 10) + "-" + rand());
        fs.mkdirSync(p, { mode: 0o700 });
      } catch { return null; }
      p = real(p);
      if (folderProblem(p, { home, paths })) return null;
      write([{ path: p, trusted: true, at: now, scratch: true }, ...read().filter((x) => x.path !== p)]);
      return view({ path: p, trusted: true });
    },
    forget(p) { write(read().filter((x) => x.path !== p)); return true; },
    // (Phase 2: a Local chat starts only in a folder on the list, trusted, still there, and never the home folder.)
    isTrusted(p) { return typeof p === "string" && !(home && p === home) && isDir(p) && read().some((x) => x.path === p && x.trusted === true); },
    // CHECKED WHEN THE FOLDER IS CHOSEN (2026-12-03): why a Local chat can't work in it ("" when it can), the same checks the
    // runner makes (container/server.mjs localDirProblem), so a refusal shows in the trust dialog, not on the first message.
    // No check of the folder's parent: on this computer the folder itself is the project (the cloud's /work check is not
    // for here; /tmp/shop was refused because anyone can write to /tmp).
    problem(p) { return folderProblem(p, { home, paths }); },
    // WHAT THE FOLDER WOULD GRANT (the permissions docs, "Project allow rules and workspace trust": a project's
    // permissions.allow rules and extra directories apply only after the trust dialog, which lists them): read from its
    // .claude/settings.json and .claude/settings.local.json, only for a folder on the list. Nothing is applied here.
    grants(p) { return read().some((x) => x.path === p) ? folderGrants(p, { paths }) : null; },
    show,
  };
}

function real(p) { try { return fs.realpathSync.native(p); } catch { return p; } }

/** Why a Local chat can't work in `p` ("" when it can). */
function folderProblem(p, { home = "", paths = path } = {}) {
  if (typeof p !== "string" || !paths.isAbsolute(p)) return "This isn't a folder on this computer.";
  let st;
  try { st = fs.lstatSync(p); } catch { return "This folder is missing."; }
  if (st.isSymbolicLink()) return "This is a link to another folder. Choose the folder it leads to.";
  if (!st.isDirectory()) return "This isn't a folder.";
  if (real(p) !== p) return "This folder leads somewhere else. Choose " + real(p) + " instead.";
  if (home && p === home) return "Your home folder can't be trusted. Choose a folder inside it.";
  try { fs.accessSync(p, fs.constants.R_OK | fs.constants.X_OK); } catch { return "This folder can't be opened by your account."; }
  return "";
}

const LIST_MAX = 50;
/** The folder's own settings' grants: { allow, dirs, mode, hooks, files, bad } (each file read alone; a bad one is said). */
function folderGrants(p, { paths = path } = {}) {
  const out = { allow: [], dirs: [], mode: "", hooks: [], files: [], bad: [] };
  for (const name of ["settings.json", "settings.local.json"]) {
    const f = paths.join(p, ".coder", name);
    let raw;
    try { raw = fs.readFileSync(f, "utf8"); } catch { continue; }
    let j;
    try { j = JSON.parse(raw); } catch { out.bad.push(".coder/" + name); continue; }
    out.files.push(".coder/" + name);
    const perms = j && typeof j.permissions === "object" && j.permissions ? j.permissions : {};
    for (const r of Array.isArray(perms.allow) ? perms.allow : []) if (typeof r === "string" && !out.allow.includes(r)) out.allow.push(r.slice(0, 300));
    for (const d of Array.isArray(perms.additionalDirectories) ? perms.additionalDirectories : []) if (typeof d === "string" && !out.dirs.includes(d)) out.dirs.push(d.slice(0, 300));
    if (typeof perms.defaultMode === "string") out.mode = perms.defaultMode.slice(0, 40);
    if (j && j.hooks && typeof j.hooks === "object") for (const ev of Object.keys(j.hooks)) if (!out.hooks.includes(ev)) out.hooks.push(ev.slice(0, 60));
  }
  out.allow = out.allow.slice(0, LIST_MAX); out.dirs = out.dirs.slice(0, LIST_MAX); out.hooks = out.hooks.slice(0, LIST_MAX);
  return out;
}

module.exports = { makeFolders, MAX, folderProblem, folderGrants };
