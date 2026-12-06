// RIPGREP SHIPPED WITH THE APP (2026-12-06; the reference app ships its own `rg` and its USE_BUILTIN_RIPGREP=0 switches to the
// system one). Grep and Glob run on ripgrep; a normal Mac or Windows PC doesn't have it. The build fetches the official
// ripgrep release binaries (pinned version, checked against their SHA-256: fetch-ripgrep.js) into ripgrep/<os>/<arch>/,
// and electron-builder copies that folder next to the app (extraResources: outside the asar, so it can run). This file
// only says where the copy for this computer is; the runner (coder-search.mjs) picks between it and the one on PATH.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** The pinned release (fetch-ripgrep.js downloads exactly these files and refuses any other bytes). */
const RG_VERSION = "14.1.1";
const RG_FILES = Object.freeze({
  "mac/arm64": { file: "ripgrep-14.1.1-aarch64-apple-darwin.tar.gz", sha256: "24ad76777745fbff131c8fbc466742b011f925bfa4fffa2ded6def23b5b937be", exe: "rg" },
  "mac/x64": { file: "ripgrep-14.1.1-x86_64-apple-darwin.tar.gz", sha256: "fc87e78f7cb3fea12d69072e7ef3b21509754717b746368fd40d88963630e2b3", exe: "rg" },
  "win/x64": { file: "ripgrep-14.1.1-x86_64-pc-windows-msvc.zip", sha256: "d0f534024c42afd6cb4d38907c25cd2b249b79bbe6cc1dbee8e3e37c2b6e25a1", exe: "rg.exe" },
});
const osName = (platform) => (platform === "darwin" ? "mac" : platform === "win32" ? "win" : platform);

/**
 * The bundled ripgrep for this computer, or "" when the app has none (a build from before 2026-12-06, a run from source,
 * or a computer the build didn't fetch one for): the runner then uses the one on PATH, as before.
 */
function bundledRipgrep({ resourcesPath = process.resourcesPath, platform = process.platform, arch = process.arch, packaged = true, exists = fs.existsSync } = {}) {
  if (!packaged || !resourcesPath) return "";
  const entry = RG_FILES[osName(platform) + "/" + arch];
  if (!entry) return "";
  const p = path.join(resourcesPath, "ripgrep", osName(platform), arch, entry.exe);
  try { return exists(p) ? p : ""; } catch { return ""; }
}

module.exports = { RG_VERSION, RG_FILES, bundledRipgrep, osName };
