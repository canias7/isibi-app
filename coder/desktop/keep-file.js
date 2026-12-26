// WHAT THE APP KEEPS, WRITTEN WHOLE (2026-12-22; docs/features/updating.md): the text goes to a file beside it, which then takes
// its place, so an app or a computer that stops in the middle leaves the old file or the new one, never half of one. A file that
// can't be read as what it should be is put aside as "<name>.damaged" before a new one starts, so nothing is written over.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** Writes `text` whole. Throws when it can't (the file is as it was then). */
function writeWhole(file, text, { fsx = fs, mode } = {}) {
  fsx.mkdirSync(path.dirname(file), { recursive: true });
  const part = file + ".part";
  fsx.writeFileSync(part, text, mode ? { mode } : undefined);
  try { fsx.renameSync(part, file); } catch (e) {
    // (Windows: a virus scanner may hold the old file for a moment. Then it is written in place, as before.)
    if (!/^(EPERM|EACCES|EBUSY)$/.test(String(e && e.code))) throw e;
    try { fsx.writeFileSync(file, text, mode ? { mode } : undefined); } finally { try { fsx.unlinkSync(part); } catch { /* gone */ } }
  }
}
/** A kept JSON file → its value, or null (not there, not readable now, or not `ok`: a damaged one is put aside first). */
function readKept(file, ok = (v) => !!v && typeof v === "object", { fsx = fs } = {}) {
  let text = "";
  try { text = fsx.readFileSync(file, "utf8"); } catch { return null; }
  try { const v = JSON.parse(text); if (ok(v)) return v; } catch { /* damaged */ }
  try { fsx.renameSync(file, file + ".damaged"); } catch { /* it stays */ }
  return null;
}

/** The person's own settings file (~/.coder/settings.json) → its settings, {} when there is none. Throws when it can't be read as settings,
 *  so nothing in it is lost. (A byte mark at its start, as some Windows programs write, is passed over: the runner reads it too.) */
function readSettings(file) {
  if (!fs.existsSync(file)) return {};
  let j = null;
  try { j = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); } catch { j = null; }
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("~/.coder/settings.json could not be read as settings: fix it first, so nothing in it is lost.");
  return j;
}
/** Those settings written whole, where the file really is (one kept elsewhere and linked here stays a link), with the rights it had. */
function writeSettings(file, j) {
  let at = file, mode;
  try { at = fs.realpathSync(file); mode = fs.statSync(at).mode & 0o777; } catch { /* a new one */ }
  writeWhole(at, JSON.stringify(j, null, 2) + "\n", { mode });
}

module.exports = { writeWhole, readKept, readSettings, writeSettings };
