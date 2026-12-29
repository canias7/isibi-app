// EACH VERSION'S RELEASE NOTES (2026-12-15): release-notes/<version>.md, one item a line, starting "Fixed:" or "New:" (short plain
// English). Publishing stops if the notes for that version are missing (`node whats-new.js --check <version>`,
// .github/workflows/build-desktop.yml). Not packaged: the app shows none of them now.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const NOTES_DIR = path.join(__dirname, "release-notes");
const MAX_ITEMS = 40;
const MAX_LEN = 300;

/** A notes file's text -> { fixed: [...], new: [...] }. Only lines starting "Fixed:" or "New:" (an optional "- " before) count. */
function parseNotes(text) {
  const out = { fixed: [], new: [] };
  for (const raw of String(text || "").split(/\r?\n/)) {
    const m = /^\s*(?:[-*]\s+)?(fixed|new)\s*:\s*(.+?)\s*$/i.exec(raw);
    if (!m) continue;
    const list = m[1].toLowerCase() === "fixed" ? out.fixed : out.new;
    if (out.fixed.length + out.new.length < MAX_ITEMS) list.push(m[2].slice(0, MAX_LEN));
  }
  return out;
}

/** The build's check: null when release-notes/<version>.md is there with at least one item, or what is wrong. */
function checkNotes(dir, version) {
  const v = String(version || "");
  if (!VERSION_RE.test(v)) return "Not a version number: \"" + v + "\".";
  const file = path.join(dir, v + ".md");
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch {
    return "The release notes for version " + v + " are missing. Add coder/desktop/release-notes/" + v + ".md (lines starting \"Fixed:\" or \"New:\") and press the button again.";
  }
  const n = parseNotes(text);
  if (!n.fixed.length && !n.new.length) return "coder/desktop/release-notes/" + v + ".md has no lines starting \"Fixed:\" or \"New:\".";
  return null;
}

module.exports = { parseNotes, checkNotes, NOTES_DIR };

// `node whats-new.js --check 0.1.52`: the publish step's check (exit 1 with the reason).
if (require.main === module) {
  const i = process.argv.indexOf("--check");
  if (i < 0) { console.error("usage: node whats-new.js --check <version>"); process.exit(2); }
  const why = checkNotes(NOTES_DIR, process.argv[i + 1]);
  if (why) { console.error("::error::" + why); process.exit(1); }
  console.log("Release notes for " + process.argv[i + 1] + " found.");
}
