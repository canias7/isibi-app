// FETCH NPM AND UV FOR THE BUILD (owner, 2026-12-14; tool-path.js says why). `node fetch-tools.js mac` or `… win`:
//   npm: downloads the pinned npm package from the npm registry, checks it against the registry's SHA-512 (any other bytes
//        stop the build), unpacks it into node-dist/<os>/lib/node_modules/npm and writes the launchers for that system into
//        node-dist/<os>/bin (tool-path.js launcherFiles; the app's program name from package.json's productName);
//   uv:  downloads the pinned uv release files for that system from astral-sh/uv's GitHub releases, checks each against its
//        pinned SHA-256 (a mismatch stops the build) and unpacks uv and uvx into uv/<os>/<arch>/.
// electron-builder copies node-dist/<os> into the app as resources/node and uv/<os> as resources/uv/<os> (package.json
// build.extraResources). Run by `npm run dist:mac` / `dist:win` and by .github/workflows/build-desktop.yml.
// `node fetch-tools.js licenses` (after `… mac`): writes licenses/npm-LICENSE.txt and licenses/npm-packages.json, which
// coder/make-notices.mjs reads (run it again whenever NPM_VERSION changes; a test checks they match).
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const T = require("./tool-path");

const winTar = () => path.join(process.env.SystemRoot || process.env.windir || "C:\\Windows", "System32", "tar.exe");

/** The SRI form ("sha512-<base64>") of a buffer. */
const sri512 = (buf) => "sha512-" + crypto.createHash("sha512").update(buf).digest("base64");

async function download(url, fetchFn, what) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(what + ": download failed (" + res.status + ")");
  return Buffer.from(await res.arrayBuffer());
}

/** npm and its launchers for `which` ("mac" or "win") into node-dist/<which>. */
async function fetchNpm(which, { outRoot = path.join(__dirname, "node-dist"), fetchFn = fetch, exeName = require("./package.json").productName, untar = untarGz } = {}) {
  const platform = which === "win" ? "win32" : which === "mac" ? "darwin" : "";
  if (!platform) throw new Error("say mac or win");
  const root = path.join(outRoot, which);
  const cli = path.join(root, "lib", "node_modules", "npm", "bin", "npx-cli.js");
  if (!fs.existsSync(cli)) {
    const buf = await download(T.NPM_URL, fetchFn, "npm");
    const sum = sri512(buf);
    if (sum !== T.NPM_SHA512) throw new Error("npm: checksum mismatch (got " + sum + ", want " + T.NPM_SHA512 + ")");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "npm-"));
    const arc = path.join(tmp, T.NPM_FILE);
    fs.writeFileSync(arc, buf);
    untar(arc, tmp);
    const pkg = path.join(tmp, "package");
    if (!fs.existsSync(path.join(pkg, "bin", "npx-cli.js"))) throw new Error("npm: bin/npx-cli.js not found after unpacking " + T.NPM_FILE);
    if (!fs.existsSync(path.join(pkg, "LICENSE"))) throw new Error("npm: LICENSE not found after unpacking " + T.NPM_FILE);
    const dest = path.join(root, "lib", "node_modules", "npm");
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(pkg, dest, { recursive: true });
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log("npm: " + T.NPM_FILE + " (" + buf.length + " bytes, SHA-512 checked)");
  } else console.log("npm: already there");
  writeLaunchers(path.join(root, "bin"), { platform, exeName });
  return root;
}

/** The launchers, made fresh each time (sh scripts marked runnable on a Mac). */
function writeLaunchers(dir, { platform, exeName }) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(T.launcherFiles({ platform, exeName }))) {
    const f = path.join(dir, name);
    fs.writeFileSync(f, text);
    if (platform !== "win32") fs.chmodSync(f, 0o755);
  }
  return dir;
}

// (A .tar.gz by `tar` (Windows' own System32\tar.exe there, as fetch-ripgrep.js does), a .zip by Windows' tar or unzip.)
function untarGz(arc, into) {
  const r = spawnSync(process.platform === "win32" ? winTar() : "tar", ["-xzf", arc, "-C", into], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("could not unpack " + path.basename(arc));
}
function unzip(arc, into) {
  const r = process.platform === "win32" ? spawnSync(winTar(), ["-xf", arc, "-C", into], { stdio: "inherit" }) : spawnSync("unzip", ["-q", arc, "-d", into], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("could not unpack " + path.basename(arc));
}

/** One uv release file ("mac/arm64", "mac/x64", "win/x64") into uv/<os>/<arch>/. */
async function fetchUv(key, { outRoot = path.join(__dirname, "uv"), fetchFn = fetch, untar = untarGz, unpackZip = unzip } = {}) {
  const e = T.UV_FILES[key];
  if (!e) throw new Error("uv: no release file for " + key);
  const dest = path.join(outRoot, ...key.split("/"));
  if (e.exes.every((x) => fs.existsSync(path.join(dest, x)))) { console.log("uv " + key + ": already there"); return dest; }
  const buf = await download(T.UV_BASE + e.file, fetchFn, "uv " + key);
  const sum = crypto.createHash("sha256").update(buf).digest("hex");
  if (sum !== e.sha256) throw new Error("uv " + key + ": checksum mismatch (got " + sum + ", want " + e.sha256 + ")");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "uv-"));
  const arc = path.join(tmp, e.file);
  fs.writeFileSync(arc, buf);
  const into = path.join(tmp, "out");
  fs.mkdirSync(into);
  (e.file.endsWith(".zip") ? unpackZip : untar)(arc, into);
  // (The Mac files hold one folder named after the file; the Windows .zip holds the programs themselves.)
  const inner = e.file.endsWith(".zip") ? into : path.join(into, e.file.replace(/\.tar\.gz$/, ""));
  fs.mkdirSync(dest, { recursive: true });
  for (const x of e.exes) {
    const from = path.join(inner, x);
    if (!fs.existsSync(from)) throw new Error("uv " + key + ": " + x + " not found after unpacking " + e.file);
    fs.copyFileSync(from, path.join(dest, x));
    fs.chmodSync(path.join(dest, x), 0o755);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("uv " + key + ": " + T.UV_VERSION + " (" + buf.length + " bytes, SHA-256 checked)");
  return dest;
}

/**
 * NPM'S OWN PACKAGES, FOR THE NOTICES (coder/make-notices.mjs): every package bundled inside npm (its node_modules, nested
 * ones too) with its version and licence, sorted. Their licence files ship with them, inside the app's resources/node.
 */
function npmPackages(npmDir) {
  const out = [];
  const walk = (d) => {
    for (const n of fs.existsSync(d) ? fs.readdirSync(d).sort() : []) {
      if (n.startsWith(".")) continue;
      const f = path.join(d, n);
      if (n.startsWith("@")) { walk(f); continue; }
      let j = null;
      try { j = JSON.parse(fs.readFileSync(path.join(f, "package.json"), "utf8")); } catch { continue; }
      let lic = typeof j.license === "string" ? j.license : (j.license && j.license.type) || "";
      // (One package names no licence in its package.json; its LICENSE file is Apache-2.0.)
      if (!lic) { const t = (fs.readdirSync(f).find((x) => /^licen[cs]e/i.test(x)) || ""); lic = t && /Apache License/.test(fs.readFileSync(path.join(f, t), "utf8")) ? "Apache-2.0" : "see its LICENSE file"; }
      out.push({ name: j.name, version: j.version, license: lic });
      walk(path.join(f, "node_modules"));
    }
  };
  walk(path.join(npmDir, "node_modules"));
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

/** `node fetch-tools.js licenses`: writes licenses/npm-LICENSE.txt and licenses/npm-packages.json from the fetched npm. */
function writeNpmLicenses({ npmDir = path.join(__dirname, "node-dist", "mac", "lib", "node_modules", "npm"), outDir = path.join(__dirname, "licenses") } = {}) {
  const v = JSON.parse(fs.readFileSync(path.join(npmDir, "package.json"), "utf8")).version;
  if (v !== T.NPM_VERSION) throw new Error("npm: fetched " + v + ", pinned " + T.NPM_VERSION + " (run node fetch-tools.js mac first)");
  fs.mkdirSync(outDir, { recursive: true });
  fs.copyFileSync(path.join(npmDir, "LICENSE"), path.join(outDir, "npm-LICENSE.txt"));
  fs.writeFileSync(path.join(outDir, "npm-packages.json"), '{\n "npm": ' + JSON.stringify(v) + ',\n "packages": [\n' + npmPackages(npmDir).map((p) => "  " + JSON.stringify(p)).join(",\n") + "\n ]\n}\n");
  return outDir;
}

async function main(which) {
  if (which === "licenses") { console.log("npm licences: " + writeNpmLicenses()); return; }
  const keys = Object.keys(T.UV_FILES).filter((k) => k.startsWith(which + "/"));
  if (!keys.length) throw new Error("say mac or win");
  await fetchNpm(which);
  for (const k of keys) await fetchUv(k);
}

if (require.main === module) main(process.argv[2]).catch((e) => { console.error(String(e.message || e)); process.exit(1); });

module.exports = { fetchNpm, fetchUv, writeLaunchers, sri512, npmPackages, writeNpmLicenses };
