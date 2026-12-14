// FETCH THE COMPLETE SOURCE OF THE MINGIT WE SHIP (owner, 2026-12-14; docs/licenses.md says why). The Windows app carries
// MinGit (fetch-mingit.js). Git and most of what is inside MinGit are under the GPL/LGPL, and once Coder is sold a link to
// someone else's copy of the source is not enough: we host the source ourselves. mingit-sources.json lists one source
// package for every package in MinGit's own etc/package-versions.txt, each with its upstream address (MSYS2's
// repo.msys2.org, or Git for Windows' own pacman-repo releases for what Git for Windows builds itself) and its SHA-256.
// `node fetch-mingit-source.js <outDir>` downloads every file, refuses any other bytes (nothing unchecked is ever
// published), and writes SHA256SUMS.txt and README.txt beside them. The publish job of .github/workflows/build-desktop.yml
// runs it once per MinGit version and attaches the files to the GitHub release named by the manifest's "release";
// gofarther.dev/download/git-source lists them (coder/src/coder-git-source.mjs). Nothing is uploaded from here.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MANIFEST = require("./mingit-sources.json");

/** The name a file gets as a GitHub release asset: GitHub rewrites other characters, so we do it first (same rule in
 *  coder/src/coder-git-source.mjs). grep's "1~3.12-1" (an epoch) becomes "1.3.12-1". */
function assetName(file) { return String(file).replace(/[^A-Za-z0-9._-]/g, "."); }

const hex = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

function readme(m) {
  return [
    "Complete corresponding source code for MinGit " + m.mingit.version + " (" + m.mingit.file + ", SHA-256 " + m.mingit.sha256 + "),",
    "as carried by the Go Farther app for Windows (resources\\git).",
    "",
    "Each file is the unmodified source package (PKGBUILD, patches and the upstream source archives) that the binary",
    "package of that exact version was built from. Git's own source (git-for-windows/git, tag " + m.mingit.tag + ") is",
    "inside the mingw-w64-git source package. SHA256SUMS.txt has every file's checksum.",
    "",
    ...m.sources.map((s) => assetName(s.file) + "\n  packages: " + s.packages.join(", ") + "\n  license:  " + s.license + "\n  built by: " + s.builtBy + "\n  original: " + s.from),
    "",
  ].join("\n");
}

async function fetchMinGitSource(outDir, { manifest = MANIFEST, fetchFn = fetch, log = console.log } = {}) {
  if (!outDir) throw new Error("usage: node fetch-mingit-source.js <outDir>");
  fs.mkdirSync(outDir, { recursive: true });
  const sums = [];
  for (const s of manifest.sources) {
    const name = assetName(s.file);
    const dest = path.join(outDir, name);
    if (fs.existsSync(dest) && hex(fs.readFileSync(dest)) === s.sha256) { log("source: " + name + " already there"); sums.push(s.sha256 + "  " + name); continue; }
    const res = await fetchFn(s.from);
    if (!res.ok) throw new Error("source: download failed for " + s.file + " (" + res.status + ")");
    const buf = Buffer.from(await res.arrayBuffer());
    const sum = hex(buf);
    if (sum !== s.sha256) throw new Error("source: checksum mismatch for " + s.file + " (got " + sum + ", want " + s.sha256 + ")");
    fs.writeFileSync(dest, buf);
    sums.push(s.sha256 + "  " + name);
    log("source: " + name + " (" + buf.length + " bytes, SHA-256 checked)");
  }
  fs.writeFileSync(path.join(outDir, "SHA256SUMS.txt"), sums.join("\n") + "\n");
  fs.writeFileSync(path.join(outDir, "README.txt"), readme(manifest));
  return outDir;
}

if (require.main === module) fetchMinGitSource(process.argv[2]).catch((e) => { console.error(String(e.message || e)); process.exit(1); });

module.exports = { fetchMinGitSource, assetName, readme };
