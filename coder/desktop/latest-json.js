// WHICH VERSION EACH SYSTEM GETS (2026-12-24): the publish of .github/workflows/build-desktop.yml runs this for desktop/latest.json
// in Coder's storage (read by coder/src/coder-desktop-dl.mjs). Windows is published as soon as it is built and the Mac app
// follows, so each has its own newest version: { version, files, now: { windows, mac }, versions }.
//   node latest-json.js <windows|mac> <version> <prev.json> <latest.json> <old.txt>
// old.txt lists the versions whose files can go: the newest 2 stay, and any version a system still downloads.
"use strict";
const VERSION = /^\d+\.\d+\.\d+$/;
const FILES = { windows: "GoFarther-windows.exe", mac: "GoFarther-mac.dmg" };
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

function nextLatest(kind, version, prev) {
  if (!Object.hasOwn(FILES, kind) || !VERSION.test(version)) throw new Error("latest-json.js: <windows|mac> <0.1.123>");
  const p = prev && typeof prev === "object" ? prev : {}, ok = (v) => (typeof v === "string" && VERSION.test(v) ? v : "");
  const now = {};
  // Before 2026-12-24 both systems had the one version. A late Mac part never puts an older version back.
  for (const k of Object.keys(FILES)) { const was = ok(p.now && p.now[k]) || ok(p.version); const v = k === kind && (!was || newer(version, was) > 0) ? version : was; if (v) now[k] = v; }
  const all = [...new Set([version, ...(Array.isArray(p.versions) ? p.versions : []), p.version, ...Object.values(now)].filter(ok))].sort((a, b) => newer(b, a));
  const keep = all.filter((v, i) => i < 2 || Object.values(now).includes(v));
  return { latest: { version: all[0], files: FILES, now, versions: keep }, old: all.filter((v) => !keep.includes(v)) };
}

module.exports = { nextLatest };
if (require.main === module) {
  const fs = require("node:fs"), [kind, version, prevFile, out, oldFile] = process.argv.slice(2);
  let prev = {}; try { prev = JSON.parse(fs.readFileSync(prevFile, "utf8")); } catch {}
  const r = nextLatest(kind, version, prev);
  fs.writeFileSync(out, JSON.stringify(r.latest)); fs.writeFileSync(oldFile, r.old.map((v) => v + "\n").join(""));
}
