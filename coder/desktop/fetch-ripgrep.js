// FETCH RIPGREP FOR THE BUILD (2026-12-06; ripgrep.js says why). `node fetch-ripgrep.js mac` or `… win`: downloads the
// official ripgrep release files for that system from the ripgrep project's own releases, checks each against the pinned
// SHA-256 (a mismatch stops the build), and unpacks the one program into ripgrep/<os>/<arch>/. Uses `tar` for the Mac
// files and PowerShell for the Windows .zip. Run by `npm run dist:mac` / `dist:win` before electron-builder.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { RG_VERSION, RG_FILES } = require("./ripgrep");

const BASE = "https://" + "github.com/BurntSushi/ripgrep/releases/download/" + RG_VERSION + "/";

async function fetchOne(key, { outRoot = path.join(__dirname, "ripgrep"), fetchFn = fetch } = {}) {
  const e = RG_FILES[key];
  const dest = path.join(outRoot, ...key.split("/"), e.exe);
  if (fs.existsSync(dest)) { console.log("ripgrep " + key + ": already there"); return dest; }
  const res = await fetchFn(BASE + e.file);
  if (!res.ok) throw new Error("ripgrep " + key + ": download failed (" + res.status + ")");
  const buf = Buffer.from(await res.arrayBuffer());
  const sum = crypto.createHash("sha256").update(buf).digest("hex");
  if (sum !== e.sha256) throw new Error("ripgrep " + key + ": checksum mismatch (got " + sum + ", want " + e.sha256 + ")");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rg-"));
  const arc = path.join(tmp, e.file);
  fs.writeFileSync(arc, buf);
  // (A .zip on Windows by Windows' own tar, System32\tar.exe (bsdtar, which reads a zip), not the `tar` first on PATH, which may
  // be Git's GNU tar and can't; PowerShell's Expand-Archive failed on GitHub's Windows machine on 2026-12-06 and still
  // answered 0. unzip elsewhere.)
  const winTar = path.join(process.env.SystemRoot || process.env.windir || "C:\\Windows", "System32", "tar.exe");
  const r = !e.file.endsWith(".zip") ? spawnSync("tar", ["-xzf", arc, "-C", tmp], { stdio: "inherit" })
    : process.platform === "win32" ? spawnSync(winTar, ["-xf", arc, "-C", tmp], { stdio: "inherit" })
    : spawnSync("unzip", ["-q", arc, "-d", tmp], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("ripgrep " + key + ": could not unpack");
  const inner = path.join(tmp, e.file.replace(/\.(tar\.gz|zip)$/, ""), e.exe);
  if (!fs.existsSync(inner)) throw new Error("ripgrep " + key + ": " + e.exe + " not found after unpacking " + e.file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(inner, dest);
  fs.chmodSync(dest, 0o755);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("ripgrep " + key + ": " + RG_VERSION + " (" + fs.statSync(dest).size + " bytes)");
  return dest;
}

async function main(which) {
  const keys = Object.keys(RG_FILES).filter((k) => k.startsWith(which + "/"));
  if (!keys.length) throw new Error("say mac or win");
  for (const k of keys) await fetchOne(k);
}

if (require.main === module) main(process.argv[2]).catch((e) => { console.error(String(e.message || e)); process.exit(1); });

module.exports = { fetchOne, BASE };
