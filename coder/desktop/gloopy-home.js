// GLOOPY ON THIS COMPUTER (2026-12-24): the switch, Gloopy's own folder, and the folders the person always allows. A chat is
// Gloopy's because its folder is Gloopy's folder, and that is decided here, in the app, never by the page: local.js tells the
// chat's runner so, and a runner that does not know what that means is not used.
//
// THE SWITCH, OFF SINCE 2026-12-28 (Mates run in the cloud), read here and nowhere else, once, at the start:
//   - the environment variable GOFARTHER_GLOOPY_LOCAL: "0" off, "1" on (it wins), or
//   - the file gloopy-local.json in the app's data folder (userData): {"on": true} turns it on.
// Off, no Mate can be made here or work here, and no folder is made. One made before is still found in its folder, so its chat can be
// read and deleted.
// No Electron in this file, so the tests run it.
"use strict";

const fsReal = require("node:fs");
const pathReal = require("node:path");
const { writeWhole, readKept } = require("./keep-file.js");

function isOn({ env = {}, file = "" } = {}, fsx = fsReal) {
  const v = String(env.GOFARTHER_GLOOPY_LOCAL || "").trim();
  if (v === "1") return true;
  if (v === "0") return false;
  try { return JSON.parse(fsx.readFileSync(file, "utf8")).on === true; } catch { return false; }
}

/** The folder's name, and the small file in it that says it is Gloopy's own, so a folder of yours with that name is left alone. */
const NAME = "Mate", MARK = ".gloopy-folder", MOST = 200;
/** A file that would run as a program: shown in its folder, never opened from the page. */
const RUNS = /\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|msi|msp|scr|pif|cpl|hta|jar|reg|lnk|url|inf|sh|bash|zsh|command|tool|workflow|scpt|applescript|app|pkg|dmg|desktop|appimage|run|py|pyw|rb|pl)$/i;

/**
 * `file`: where the folder and the allowed ones are remembered (userData/gloopy-folders.json). `documents()`: the system's Documents
 * folder (on Windows the one OneDrive may have moved), or "". `owner()`: { id, place } of who is signed in: the mark says whose folder it
 * is, so another account, or a team's place, on this computer gets a folder of its own (2026-12-25). `check(dir)`: false for a folder that must never be allowed for good.
 */
function makeGloopyHome({ file, on = true, documents = () => "", home: homeSaid = "", paths = pathReal, fs = fsReal, check = async () => true, owner = () => null }) {
  const win = paths.sep === "\\";
  const same = (p) => { const s = paths.normalize(String(p || "")); const t = s.length > 3 ? s.replace(/[\\/]+$/, "") : s; return win ? t.toLowerCase() : t; };
  const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
  const real = (p) => { try { return fs.realpathSync.native ? fs.realpathSync.native(p) : fs.realpathSync(p); } catch { return p; } };
  // (The home folder by its real name: told by a short name (Windows' RUNNER~1) or a link, it was not known again below, and could be
  // allowed for good with everything in it. 2026-12-24.)
  const home = homeSaid ? real(homeSaid) : "";
  const read = () => { const v = readKept(file, (x) => x && typeof x === "object" && !Array.isArray(x)) || {}; return { folder: typeof v.folder === "string" ? v.folder : "", allowed: (Array.isArray(v.allowed) ? v.allowed : []).filter((x) => typeof x === "string" && paths.isAbsolute(x)).slice(0, MOST), was: (Array.isArray(v.was) ? v.was : []).filter((x) => typeof x === "string" && paths.isAbsolute(x)).slice(0, 20) }; };
  /** The folder is at `at` now; where it was is kept, so the chats and jobs that name the old place still find it. */
  const moveTo = (kept, at) => { const was = [kept.folder, ...kept.was].filter((x, i, l) => x && same(x) !== same(at) && l.findIndex((y) => same(y) === same(x)) === i).slice(0, 20); write({ folder: at, allowed: kept.allowed, ...(was.length ? { was } : {}) }); return at; };
  const write = (v) => writeWhole(file, JSON.stringify(v));
  const who = () => { const o = owner() || {}; return { id: String(o.id || ""), place: o.place === true }; };
  /** Marked as Mate's, and not as somebody else's. One from before the mark said whose is an account's own, never a team's. */
  const ownerIn = (p) => (/^For: (\S+)$/m.exec(fs.readFileSync(paths.join(p, MARK), "utf8")) || [])[1] || "";
  const marked = (p) => { try { const o = ownerIn(p), w = who(); return o ? !w.id || o === w.id : !w.place; } catch { return false; } };
  const mark = (p) => {
    const w = who(), f = paths.join(p, MARK), line = w.id ? "For: " + w.id + "\n" : "";
    try { fs.writeFileSync(f, "This is Mate's folder. What Mate makes on this computer is saved here.\n" + line, { flag: "wx" }); return; } catch (e) { if (!e || e.code !== "EEXIST") throw e; }
    if (line && !ownerIn(p)) fs.appendFileSync(f, line);
  };
  const show = (p) => (home && (same(p) === same(home) || same(p).startsWith(same(home) + paths.sep)) ? "~" + p.slice(home.length) : p);
  /** Gloopy's folder, made when it isn't there: in Documents, or in the home folder when there is none. "" when neither can be written. */
  function ensure() {
    if (!on) return "";
    const kept = read();
    // (A link by now, it or a folder it is in: followed only to a folder marked as Mate's, as when the person moved it to another disk and
    // left a link. Any other place is not its folder: the runner says so and does not start. 2026-12-26.)
    if (kept.folder && isDir(kept.folder) && same(real(kept.folder)) !== same(kept.folder)) return marked(real(kept.folder)) ? moveTo(kept, real(kept.folder)) : kept.folder;
    if (kept.folder && isDir(kept.folder)) { try { if (marked(kept.folder)) mark(kept.folder); } catch { /* as it was */ } return kept.folder; }
    const docs = String(documents() || "");
    // (Deleted or moved by the person: made again where it was, if that place is still there; else where a new one goes.)
    const tops = [...(kept.folder && isDir(paths.dirname(kept.folder)) ? [paths.dirname(kept.folder)] : []), ...(docs && isDir(docs) && same(docs) !== same(home) ? [docs] : []), ...(home && isDir(home) ? [home] : [])];
    // (Moved with the folder it was in, as OneDrive moves Documents: found again by its mark before another is made. 2026-12-25.)
    for (const top of kept.folder && docs && isDir(docs) ? [docs] : []) { const p = paths.join(top, paths.basename(kept.folder)); try { if (isDir(p) && !fs.lstatSync(p).isSymbolicLink() && marked(p)) return moveTo(kept, real(p)); } catch { /* made below */ } }
    for (const top of [...new Set(tops)]) {
      for (let n = 1; n <= 50; n++) {
        const p = paths.join(top, NAME + (n > 1 ? " " + n : ""));
        try {
          let made = false;
          try { fs.mkdirSync(p); made = true; } catch (e) { if (!e || e.code !== "EEXIST") throw e; }
          // (A link, or a folder that isn't marked as Gloopy's, is someone else's: the next name.)
          if (!made && (fs.lstatSync(p).isSymbolicLink() || !isDir(p) || !marked(p))) continue;
          mark(p);
          return moveTo(kept, real(p));
        } catch { break; } // (this place can't be written: the next one)
      }
    }
    return "";
  }
  const folder = () => read().folder;
  /** Is this Gloopy's folder? Said from the app's own record, on or off, so a chat there is never taken for one of Coder's. */
  const is = (p) => { const f = folder(); return !!f && typeof p === "string" && !!p && (same(p) === same(f) || same(real(p)) === same(f) || wasHere(p)); };
  /** A place it was in before: gone now, or still marked. (A folder of yours made there since is yours.) */
  const wasHere = (p) => read().was.some((x) => same(x) === same(p)) && (!isDir(p) || marked(p));
  const allowed = () => { const v = read(); return v.allowed.filter((d) => isDir(d) && same(d) !== same(v.folder)); };
  return {
    on: () => on,
    ensure, folder, is, allowed,
    /** "Always allow this folder" was answered: → whether it is on the list now. */
    async allow(dir) {
      if (!on || typeof dir !== "string" || !paths.isAbsolute(dir) || !isDir(dir)) return false;
      const d = real(dir), h = same(home);
      if (paths.dirname(d) === d || same(d) === h || (h && h.startsWith(same(d) + paths.sep))) return false;
      if ((await check(d)) !== true) return false;
      const v = read();
      if (v.allowed.some((x) => same(x) === same(d))) return true;
      if (v.allowed.length >= MOST) return false;
      write({ ...v, allowed: [...v.allowed, d] });
      return true;
    },
    remove(dir) { const v = read(), left = v.allowed.filter((x) => same(x) !== same(dir)); if (left.length !== v.allowed.length) write({ ...v, allowed: left }); return left.length !== v.allowed.length; },
    /** WHAT IS IN ITS FOLDER, for Settings, Files: the newest first. No links, no hidden files, none of a program's own parts. */
    files() {
      const top = folder(), out = []; let seen = 0;
      const walk = (dir, pre, deep) => {
        let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const e of ents) {
          if (++seen > 20000) return;
          if (e.name.startsWith(".") || e.name === "node_modules" || e.isSymbolicLink()) continue;
          const full = paths.join(dir, e.name), rel = pre ? pre + "/" + e.name : e.name;
          if (e.isDirectory()) { if (deep < 8) walk(full, rel, deep + 1); } else if (e.isFile()) { try { const st = fs.statSync(full); out.push({ file: rel, size: st.size, at: Math.round(st.mtimeMs), opens: !RUNS.test(e.name) }); } catch { /* gone meanwhile */ } }
        }
      };
      if (top) walk(top, "", 0);
      out.sort((a, b) => b.at - a.at);
      return { files: out.slice(0, 300), more: Math.max(0, out.length - 300) };
    },
    /** One of those files by its full path, or "": a real file inside the folder, by its real name. */
    fileAt(rel) {
      const top = folder(); if (!top || typeof rel !== "string" || !rel || rel.includes("\0")) return "";
      const full = paths.resolve(top, rel), at = real(full), inTop = same(at).startsWith(same(real(top)) + paths.sep);
      try { return inTop && fs.lstatSync(full).isFile() ? at : ""; } catch { return ""; }
    },
    /** For the page: the folder, and every folder on the list (one that isn't there now too, so it can be removed). `make` false: the
     *  folder there has been, or "" (none is made before the first Mate here is). */
    view(make = true) { const f = make && on ? ensure() : folder(); return { on, folder: f, label: f ? show(f) : "", was: read().was, allowed: read().allowed.map((p) => ({ path: p, label: show(p), missing: !isDir(p) })) }; },
  };
}

/** Why one made before does no more work here: said in its chat, on its schedules and by the app. */
const ENDED = "Mates run in the cloud now, so this one can’t take new work on this computer.";

module.exports = { ENDED, isOn, makeGloopyHome, NAME, MARK, RUNS };
