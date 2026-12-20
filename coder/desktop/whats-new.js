// WHAT'S NEW AFTER AN UPDATE (owner, 2026-12-15: mockup A, "but the card a bit bigger"). Each desktop version has its notes
// in release-notes/<version>.md, one item a line, starting "Fixed:" or "New:" (short plain English); the build bundles the
// folder into the app (package.json build.files) and, when publishing, stops if the notes for that version are missing
// (`node whats-new.js --check <version>`, .github/workflows/build-desktop.yml).
// On launch the app compares the version it runs (app.getVersion(), never package.json's 0.1.0, which only the build
// changes) with lastVersionSeen in the app's own data folder (whats-new.json). No saved version (a first install): it is
// saved quietly, nothing shown. The agent's over-the-air updates (agent-ota.js) never change app.getVersion(), so they never
// show it.
// IN THE VOICE VIEW, NOT CODER (owner, 2026-12-20: "the release notes gotta go in the control center not coder"): the version
// went up, so the voice view's update icon shows its dot and its panel a "What's new" tab, and the box opens once by itself
// (opened() saves `opened`, so a restart doesn't open it again); it stays under the update icon until Got it (shown(), which
// saves lastVersionSeen). Coder's page no longer shows it. "See all updates" opens RELEASES_URL in the browser.
// The same notes, every bundled version newest first, are Coder's /changelog command (the reference app's /changelog, alias
// /release-notes).
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const MAX_ITEMS = 40;
const MAX_LEN = 300;
/** Every published version's notes, on GitHub: the box's "See all updates". */
const RELEASES_URL = "https://github.com/canias7/isibi-app/releases";

/** -1, 0 or 1, like a sort: "0.1.9" < "0.1.52". Anything not x.y.z sorts as 0.0.0. */
function compareVersions(a, b) {
  const p = (v) => (VERSION_RE.test(String(v || "")) ? String(v).split(".").map(Number) : [0, 0, 0]);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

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

/** Every version's notes in a folder, newest first: [{ version, fixed, new }]. A missing folder is an empty list. */
function loadNotes(dir) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  const all = [];
  for (const n of names) {
    const m = /^(\d+\.\d+\.\d+)\.md$/.exec(n);
    if (!m) continue;
    let text = "";
    try { text = fs.readFileSync(path.join(dir, n), "utf8"); } catch { continue; }
    const notes = parseNotes(text);
    if (notes.fixed.length || notes.new.length) all.push({ version: m[1], ...notes });
  }
  return all.sort((a, b) => compareVersions(b.version, a.version));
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

/**
 * file: whats-new.json in the app's data folder; version: the running app's version; dir: the bundled notes.
 * pending() -> { version, fixed, new, auto } while this version's notes are unseen (null otherwise); `auto` is true until the
 * box has opened by itself once (opened()). shown() is Got it: saves lastVersionSeen, so pending() is null from then on.
 */
function makeWhatsNew({ file, version, dir }) {
  const v = String(version || "");
  const read = () => { try { const j = JSON.parse(fs.readFileSync(file, "utf8")); return j && typeof j === "object" ? j : {}; } catch { return null; } };
  const write = (o) => {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(o) + "\n"); return true; } catch { return false; }
  };
  const save = () => write({ lastVersionSeen: v });
  let decided = null; // the launch's answer, worked out once
  function decide() {
    if (decided) return decided;
    if (!VERSION_RE.test(v)) return (decided = { show: false });
    const saved = read();
    const last = saved && typeof saved.lastVersionSeen === "string" ? saved.lastVersionSeen : "";
    // First install (nothing saved yet): nothing shown, just remember this version.
    if (!VERSION_RE.test(last)) { save(); return (decided = { show: false }); }
    if (compareVersions(v, last) <= 0) {
      if (last !== v) save(); // an older version put back: remember it, so the next update compares with it
      return (decided = { show: false });
    }
    const mine = loadNotes(dir).find((x) => x.version === v);
    if (!mine) { save(); return (decided = { show: false }); } // a build without notes (never published): nothing to show
    return (decided = { show: true, notes: mine, last, auto: saved.opened !== v });
  }
  return {
    pending: () => { const d = decide(); return d.show ? { version: d.notes.version, fixed: d.notes.fixed.slice(), new: d.notes.new.slice(), auto: d.auto } : null; },
    /** The box opened by itself: not again on the next start, but still under the update icon until Got it. */
    opened: () => { const d = decide(); if (d.show && d.auto) { d.auto = false; write({ lastVersionSeen: d.last, opened: v }); } return { ok: true }; },
    shown: () => { const d = decide(); if (d.show) { d.show = false; save(); } return { ok: true }; },
    all: () => ({ version: v, versions: loadNotes(dir) }),
  };
}

module.exports = { compareVersions, parseNotes, loadNotes, checkNotes, makeWhatsNew, RELEASES_URL, NOTES_DIR: path.join(__dirname, "release-notes") };

// `node whats-new.js --check 0.1.52`: the publish step's check (exit 1 with the reason).
if (require.main === module) {
  const i = process.argv.indexOf("--check");
  if (i < 0) { console.error("usage: node whats-new.js --check <version>"); process.exit(2); }
  const why = checkNotes(path.join(__dirname, "release-notes"), process.argv[i + 1]);
  if (why) { console.error("::error::" + why); process.exit(1); }
  console.log("Release notes for " + process.argv[i + 1] + " found.");
}
