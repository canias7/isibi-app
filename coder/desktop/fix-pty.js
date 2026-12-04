// NODE-PTY'S spawn-helper MUST BE RUNNABLE (2026-12-04): on a Mac, node-pty starts every shell through its spawn-helper; when
// that file lost its run permission (npm installing the prebuilt package can drop it), each terminal fails with
// "posix_spawnp failed". Run after install and rebuild, and by the app before a terminal starts (best effort).
"use strict";
const fs = require("node:fs");
const path = require("node:path");

function fixPty(root = path.join(__dirname, "node_modules", "node-pty")) {
  const fixed = [];
  const walk = (d, depth) => {
    let names = []; try { names = fs.readdirSync(d); } catch { return; }
    for (const n of names) {
      const p = path.join(d, n);
      let st; try { st = fs.statSync(p); } catch { continue; }
      if (st.isDirectory()) { if (depth < 5 && n !== "src" && n !== "node_modules") walk(p, depth + 1); }
      else if (n === "spawn-helper" && (st.mode & 0o111) !== 0o111) { try { fs.chmodSync(p, 0o755); fixed.push(p); } catch { /* read-only */ } }
    }
  };
  walk(root, 0);
  return fixed;
}

module.exports = { fixPty };
if (require.main === module) { const f = fixPty(); console.log("node-pty spawn-helper: " + (f.length ? f.length + " made runnable" : "already runnable")); }
