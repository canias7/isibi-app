// FETCH MINGIT FOR THE WINDOWS BUILD (owner, 2026-12-14; git-path.js says why). `node fetch-mingit.js`: downloads the pinned
// MinGit release (Git for Windows' small copy made for apps to ship) from Git for Windows' own GitHub releases, checks it
// against the pinned SHA-256 (any other bytes stop the build: nothing unchecked is ever shipped), and unpacks it into
// mingit/x64/, which electron-builder copies into the Windows app as resources/git/ (package.json build.win.extraResources).
// Run by `npm run dist:win` and by the Windows step of .github/workflows/build-desktop.yml. The Mac build doesn't use it.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { MINGIT_TAG, MINGIT_FILE, MINGIT_SHA256 } = require("./git-path");

const URL_ = "https://" + "github.com/git-for-windows/git/releases/download/" + MINGIT_TAG + "/" + MINGIT_FILE;

async function fetchMinGit({ outDir = path.join(__dirname, "mingit", "x64"), fetchFn = fetch, unpack = unpackZip } = {}) {
  const exe = path.join(outDir, "cmd", "git.exe");
  if (fs.existsSync(exe)) { console.log("MinGit: already there"); return outDir; }
  const res = await fetchFn(URL_);
  if (!res.ok) throw new Error("MinGit: download failed (" + res.status + ")");
  const buf = Buffer.from(await res.arrayBuffer());
  const sum = crypto.createHash("sha256").update(buf).digest("hex");
  if (sum !== MINGIT_SHA256) throw new Error("MinGit: checksum mismatch (got " + sum + ", want " + MINGIT_SHA256 + ")");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mingit-"));
  const arc = path.join(tmp, MINGIT_FILE);
  fs.writeFileSync(arc, buf);
  const into = path.join(tmp, "out");
  fs.mkdirSync(into);
  unpack(arc, into);
  if (!fs.existsSync(path.join(into, "cmd", "git.exe"))) throw new Error("MinGit: cmd\\git.exe not found after unpacking " + MINGIT_FILE);
  if (!fs.existsSync(path.join(into, "LICENSE.txt"))) throw new Error("MinGit: LICENSE.txt not found after unpacking " + MINGIT_FILE);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(outDir), { recursive: true });
  fs.cpSync(into, outDir, { recursive: true });
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("MinGit: " + MINGIT_FILE + " (" + buf.length + " bytes, SHA-256 checked)");
  return outDir;
}

// (On Windows by Windows' own tar (System32\tar.exe, bsdtar, which reads a zip), as fetch-ripgrep.js does; unzip elsewhere.)
function unpackZip(arc, into) {
  const winTar = path.join(process.env.SystemRoot || process.env.windir || "C:\\Windows", "System32", "tar.exe");
  const r = process.platform === "win32" ? spawnSync(winTar, ["-xf", arc, "-C", into], { stdio: "inherit" }) : spawnSync("unzip", ["-q", arc, "-d", into], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("MinGit: could not unpack");
}

if (require.main === module) fetchMinGit().catch((e) => { console.error(String(e.message || e)); process.exit(1); });

module.exports = { fetchMinGit, URL: URL_ };
