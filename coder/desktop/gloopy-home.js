// GLOOPY ON THIS COMPUTER (2026-12-24): the switch, Gloopy's own folder, and the folders the person always allows. A chat is
// Gloopy's because its folder is Gloopy's folder, and that is decided here, in the app, never by the page: local.js tells the
// chat's runner so, and a runner that does not know what that means is not used.
//
// THE SWITCH, OFF UNTIL IT IS RELEASED, read here and nowhere else, once, at the start:
//   - the environment variable GOFARTHER_GLOOPY_LOCAL: "1" on, "0" off (it wins), or
//   - the file gloopy-local.json in the app's data folder (userData): {"on": true} turns it on.
// Off, the page is offered nothing, and no folder is made.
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
const NAME = "Gloopy", MARK = ".gloopy-folder", MOST = 200;

/**
 * `file`: where the folder and the allowed ones are remembered (userData/gloopy-folders.json). `documents()`: the system's Documents
 * folder (on Windows the one OneDrive may have moved), or "". `check(dir)`: false for a folder that must never be allowed for good.
 */
function makeGloopyHome({ file, on = true, documents = () => "", home: homeSaid = "", paths = pathReal, fs = fsReal, check = async () => true }) {
  const win = paths.sep === "\\";
  const same = (p) => { const s = paths.normalize(String(p || "")); const t = s.length > 3 ? s.replace(/[\\/]+$/, "") : s; return win ? t.toLowerCase() : t; };
  const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
  const real = (p) => { try { return fs.realpathSync.native ? fs.realpathSync.native(p) : fs.realpathSync(p); } catch { return p; } };
  // (The home folder by its real name: told by a short name (Windows' RUNNER~1) or a link, it was not known again below, and could be
  // allowed for good with everything in it. 2026-12-24.)
  const home = homeSaid ? real(homeSaid) : "";
  const read = () => { const v = readKept(file, (x) => x && typeof x === "object" && !Array.isArray(x)) || {}; return { folder: typeof v.folder === "string" ? v.folder : "", allowed: (Array.isArray(v.allowed) ? v.allowed : []).filter((x) => typeof x === "string" && paths.isAbsolute(x)).slice(0, MOST) }; };
  const write = (v) => writeWhole(file, JSON.stringify(v));
  const marked = (p) => { try { return fs.statSync(paths.join(p, MARK)).isFile(); } catch { return false; } };
  const mark = (p) => { try { fs.writeFileSync(paths.join(p, MARK), "This is Gloopy's folder. What Gloopy makes on this computer is saved here.\n", { flag: "wx" }); } catch (e) { if (!e || e.code !== "EEXIST") throw e; } };
  const show = (p) => (home && (same(p) === same(home) || same(p).startsWith(same(home) + paths.sep)) ? "~" + p.slice(home.length) : p);
  /** Gloopy's folder, made when it isn't there: in Documents, or in the home folder when there is none. "" when neither can be written. */
  function ensure() {
    if (!on) return "";
    const kept = read();
    if (kept.folder && isDir(kept.folder)) return kept.folder;
    const docs = String(documents() || "");
    // (Deleted or moved by the person: made again where it was, if that place is still there; else where a new one goes.)
    const tops = [...(kept.folder && isDir(paths.dirname(kept.folder)) ? [paths.dirname(kept.folder)] : []), ...(docs && isDir(docs) && same(docs) !== same(home) ? [docs] : []), ...(home && isDir(home) ? [home] : [])];
    for (const top of [...new Set(tops)]) {
      for (let n = 1; n <= 50; n++) {
        const p = paths.join(top, NAME + (n > 1 ? " " + n : ""));
        try {
          let made = false;
          try { fs.mkdirSync(p); made = true; } catch (e) { if (!e || e.code !== "EEXIST") throw e; }
          // (A link, or a folder that isn't marked as Gloopy's, is someone else's: the next name.)
          if (!made && (fs.lstatSync(p).isSymbolicLink() || !isDir(p) || !marked(p))) continue;
          mark(p);
          const at = real(p);
          write({ ...kept, folder: at });
          return at;
        } catch { break; } // (this place can't be written: the next one)
      }
    }
    return "";
  }
  const folder = () => read().folder;
  /** Is this Gloopy's folder? Said from the app's own record, on or off, so a chat there is never taken for one of Coder's. */
  const is = (p) => { const f = folder(); return !!f && typeof p === "string" && !!p && (same(p) === same(f) || same(real(p)) === same(f)); };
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
    /** For the page: the folder, and every folder on the list (one that isn't there now too, so it can be removed). */
    view() { const f = ensure(); return { on, folder: f, label: f ? show(f) : "", allowed: read().allowed.map((p) => ({ path: p, label: show(p), missing: !isDir(p) })) }; },
  };
}

module.exports = { isOn, makeGloopyHome, NAME, MARK };
