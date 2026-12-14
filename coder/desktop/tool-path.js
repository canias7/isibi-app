// NPM AND UV SHIPPED WITH THE APP (owner, 2026-12-14: "bundle npm and uv in both desktop apps so computer connectors using
// `npx …` or `uvx …` work with nothing else installed; if the person already has their own Node/npx or uv/uvx, use THEIRS").
//
// Most "On this computer" connectors start as `npx -y <package>` or `uvx <package>`, and a new Mac or Windows PC has neither.
//   npm:  Node is already inside the app (Electron 44.10.2 carries Node 24.22.2). The build fetches the pinned npm package
//         from the npm registry (checked against the registry's own SHA-512) into node-dist/<os>/lib/node_modules/npm, and
//         writes three launchers next to it, node-dist/<os>/bin/{node,npm,npx} (Mac: small sh scripts; Windows: .cmd files),
//         which start the app's own program with ELECTRON_RUN_AS_NODE=1 (so it runs as plain Node). electron-builder copies
//         node-dist/<os> into the app as resources/node.
//   uv:   the build fetches the pinned uv release files from astral-sh/uv's GitHub releases (checked against their SHA-256)
//         into uv/<os>/<arch>/ (uv and uvx; Windows uv.exe and uvx.exe), copied into the app as resources/uv/<os>/<arch>.
//         The Mac app carries both the Apple-chip and the Intel copy and uses the one for the Mac it runs on.
// Which one a connector gets is chosen by the runner each time a connector starts (coder/container/local-tools.mjs): the
// person's own npx / uvx first, else these, whose folders are then put at the END of that connector's PATH. This file only
// pins the versions and says where the app's own copies are; local.js hands their folders to the runner
// (CODER_BUNDLED_NODE_BIN, CODER_BUNDLED_UV_BIN), which never passes those names on to the AI's commands.
// npm keeps its cache and global installs in the person's usual places, never inside the app (read-only on a Mac): the
// launchers set npm_config_prefix (unless the person set one) to ~/.npm-global on a Mac and %APPDATA%\npm on Windows; the
// cache is npm's default, ~/.npm (Windows %LOCALAPPDATA%\npm-cache). uv fetches Python into its own usual folders on first use.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** The pinned npm (fetch-tools.js downloads exactly this file and refuses any other bytes). */
const NPM_VERSION = "11.21.3";
const NPM_FILE = "npm-" + NPM_VERSION + ".tgz";
const NPM_URL = "https://" + "registry.npmjs.org/npm/-/" + NPM_FILE;
// (The registry's own integrity for npm@11.21.3, `npm view npm@11.21.3 dist.integrity`, the same as the file downloaded on
// 2026-12-14; its SHA-256 is ee5fc68e724c4bdba38db9d96d9c661d4e736e4be7001ae44d2fbbaa52159514.)
const NPM_SHA512 = "sha512-5Cf+jE+XctbhH/zjOOqXC+ity7eec/Tkk4Ql38tf6w+1htp2wYPHmE4c1R1Es3DY227Ac14+SLrlYJwkBicbTg==";

/** The pinned uv release (each file's SHA-256 is the one in the release's own <file>.sha256, the same as the files downloaded on 2026-12-14). */
const UV_VERSION = "0.13.12";
const UV_FILES = Object.freeze({
  "mac/arm64": { file: "uv-aarch64-apple-darwin.tar.gz", sha256: "d905e1a64548255c3ed1235fc933e5f7d0d5b7351d2b458c715d47577fe1412c", exes: ["uv", "uvx"] },
  "mac/x64": { file: "uv-x86_64-apple-darwin.tar.gz", sha256: "ed4e96c5b2c69dc1d3f0866ad5e3b659eeb6bd3e0f2dcf60b7c7d8fa39e77e72", exes: ["uv", "uvx"] },
  "win/x64": { file: "uv-x86_64-pc-windows-msvc.zip", sha256: "12c4aa5774d2924cbc8b9b7a6b351951f9dfc5d7f11995742ed558434114bd1d", exes: ["uv.exe", "uvx.exe"] },
});
const UV_BASE = "https://" + "github.com/astral-sh/uv/releases/download/" + UV_VERSION + "/";

const osName = (platform) => (platform === "darwin" ? "mac" : platform === "win32" ? "win" : platform);
const fileThere = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

/** A path as one sh word: in single quotes, each ' written '\'' (so "/Applications/Go Farther.app/…" stays one word). */
const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";

/**
 * THE LAUNCHERS (written by fetch-tools.js into node-dist/<os>/bin): { fileName: text }. Each finds the app's own program
 * from its own place, so the app can live in any folder, spaces and all:
 *   Mac:     <App>.app/Contents/Resources/node/bin/npx  ->  <App>.app/Contents/MacOS/<exeName>
 *   Windows: <install>\resources\node\bin\npx.cmd       ->  <install>\<exeName>.exe
 * and runs it with ELECTRON_RUN_AS_NODE=1, exported, so it acts as Node, and so does every Node npm starts in turn (a
 * package's bin, found as `node` on PATH, which is this folder). `npm` and `npx` run npm's own npm-cli.js / npx-cli.js.
 */
function launcherFiles({ platform, exeName = "Go Farther" }) {
  const name = String(exeName);
  if (/["%\r\n]/.test(name)) throw new Error("the app's program name can't be used in a launcher: " + name);
  const scripts = { node: "", npm: "lib/node_modules/npm/bin/npm-cli.js", npx: "lib/node_modules/npm/bin/npx-cli.js" };
  const out = {};
  if (platform === "win32") {
    for (const [cmd, rel] of Object.entries(scripts)) {
      out[cmd + ".cmd"] = [
        "@echo off",
        "setlocal",
        "rem Go Farther: " + cmd + " for computer connectors, run by the app's own Node (Electron run as Node).",
        "set \"ELECTRON_RUN_AS_NODE=1\"",
        ...(cmd === "node" ? [] : ["if not defined npm_config_prefix if defined APPDATA set \"npm_config_prefix=%APPDATA%\\npm\""]),
        "\"%~dp0..\\..\\..\\" + name + ".exe\"" + (rel ? " \"%~dp0..\\" + rel.split("/").join("\\") + "\"" : "") + " %*",
        "",
      ].join("\r\n");
    }
    return out;
  }
  for (const [cmd, rel] of Object.entries(scripts)) {
    out[cmd] = [
      "#!/bin/sh",
      "# Go Farther: " + cmd + " for computer connectors, run by the app's own Node (Electron run as Node).",
      "here=$(cd \"$(dirname \"$0\")\" && pwd -P) || exit 127",
      "ELECTRON_RUN_AS_NODE=1",
      "export ELECTRON_RUN_AS_NODE",
      ...(cmd === "node" ? [] : ["if [ -z \"${npm_config_prefix:-}\" ] && [ -n \"${HOME:-}\" ]; then npm_config_prefix=\"$HOME/.npm-global\"; export npm_config_prefix; fi"]),
      "exec \"$here/../../../MacOS/\"" + shq(name) + (rel ? " \"$here/../\"" + shq(rel) : "") + " \"$@\"",
      "",
    ].join("\n");
  }
  return out;
}

/**
 * The app's own copies for this computer: { node, uv }, each the folder to put on a connector's PATH, or "" when the app
 * carries none (a run from source, a build from before 2026-12-14, a computer the build didn't fetch one for).
 */
function bundledTools({ resourcesPath = process.resourcesPath, platform = process.platform, arch = process.arch, packaged = true, exists = fileThere } = {}) {
  const none = { node: "", uv: "" };
  if (!packaged || !resourcesPath) return none;
  const J = platform === "win32" ? path.win32.join : path.posix.join;
  const safe = (p) => { try { return exists(p); } catch { return false; } };
  const nodeBin = J(resourcesPath, "node", "bin");
  const node = safe(J(nodeBin, platform === "win32" ? "npx.cmd" : "npx")) && safe(J(resourcesPath, "node", "lib", "node_modules", "npm", "bin", "npx-cli.js")) ? nodeBin : "";
  const entry = UV_FILES[osName(platform) + "/" + arch];
  const uvBin = entry ? J(resourcesPath, "uv", osName(platform), arch) : "";
  const uv = uvBin && entry.exes.every((e) => safe(J(uvBin, e))) ? uvBin : "";
  return { node, uv };
}

/** The runner's variables naming them (only those the app carries). */
function toolsEnv(tools) {
  const t = tools || {};
  return { ...(t.node ? { CODER_BUNDLED_NODE_BIN: String(t.node) } : {}), ...(t.uv ? { CODER_BUNDLED_UV_BIN: String(t.uv) } : {}) };
}

module.exports = { NPM_VERSION, NPM_FILE, NPM_URL, NPM_SHA512, UV_VERSION, UV_FILES, UV_BASE, osName, launcherFiles, bundledTools, toolsEnv, shq };
