// RIPGREP SHIPPED WITH THE APP (2026-12-06): the build fetches the official, pinned, checksummed release binaries and
// electron-builder copies them next to the app (outside the asar); the app gives the runner their path.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const RG = require("../ripgrep.js");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("ripgrep is pinned, with a SHA-256 for each of Mac arm64, Mac x64 and Windows x64", () => {
  assert.equal(RG.RG_VERSION, "14.1.1");
  assert.deepEqual(Object.keys(RG.RG_FILES).sort(), ["mac/arm64", "mac/x64", "win/x64"]);
  for (const [k, e] of Object.entries(RG.RG_FILES)) {
    assert.match(e.sha256, /^[0-9a-f]{64}$/, k);
    assert.ok(e.file.startsWith("ripgrep-14.1.1-"), k);
  }
  assert.equal(RG.RG_FILES["win/x64"].exe, "rg.exe");
  const { BASE } = require("../fetch-ripgrep.js");
  assert.equal(BASE, "https://github.com/BurntSushi/ripgrep/releases/download/14.1.1/");
});

test("the fetch refuses bytes whose checksum is wrong", async () => {
  const { fetchOne } = require("../fetch-ripgrep.js");
  const os = require("node:os");
  const fs = require("node:fs");
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "rgf-"));
  await assert.rejects(fetchOne("mac/x64", { outRoot: out, fetchFn: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode("not ripgrep").buffer }) }), /checksum mismatch/);
  assert.equal(fs.existsSync(path.join(out, "mac", "x64", "rg")), false);
});

test("the packaging includes the binaries outside the asar, and both builds fetch them first", () => {
  const er = pkg.build.extraResources.find((x) => x.from === "ripgrep/${os}");
  assert.ok(er, "extraResources has ripgrep");
  assert.equal(er.to, "ripgrep/${os}");
  assert.match(pkg.scripts["dist:mac"], /^node fetch-ripgrep\.js mac && (node fetch-tools\.js mac && )?electron-builder --mac/);
  assert.match(pkg.scripts["dist:win"], /^node fetch-ripgrep\.js win && (node fetch-mingit\.js && )?(node fetch-tools\.js win && )?electron-builder --win/);
  assert.ok(pkg.build.files.includes("ripgrep.js"));
  // The universal Mac app carries both Macs' copies, the same in both halves.
  assert.match(pkg.build.mac.x64ArchFiles, /\*\*\/ripgrep\/\*\*/);
  assert.match(pkg.build.mac.x64ArchFiles, /node-pty\/prebuilds/);
  assert.match(readFileSync(new URL("../.gitignore", import.meta.url), "utf8"), /^ripgrep\/$/m);
});

test("the app finds its copy for this computer, and none when it has none", () => {
  const has = (want) => (p) => p === want;
  const mac = path.join("/R", "ripgrep", "mac", "arm64", "rg");
  assert.equal(RG.bundledRipgrep({ resourcesPath: "/R", platform: "darwin", arch: "arm64", exists: has(mac) }), mac);
  const intel = path.join("/R", "ripgrep", "mac", "x64", "rg");
  assert.equal(RG.bundledRipgrep({ resourcesPath: "/R", platform: "darwin", arch: "x64", exists: has(intel) }), intel);
  const win = path.join("/R", "ripgrep", "win", "x64", "rg.exe");
  assert.equal(RG.bundledRipgrep({ resourcesPath: "/R", platform: "win32", arch: "x64", exists: has(win) }), win);
  assert.equal(RG.bundledRipgrep({ resourcesPath: "/R", platform: "darwin", arch: "arm64", exists: () => false }), "");
  assert.equal(RG.bundledRipgrep({ resourcesPath: "/R", platform: "win32", arch: "arm64", exists: () => true }), "");
  assert.equal(RG.bundledRipgrep({ resourcesPath: "/R", platform: "darwin", arch: "arm64", packaged: false, exists: () => true }), "");
});

test("the runner is started with CODER_RIPGREP_PATH when the app has a copy, and without it when not", async () => {
  const { makeLocal } = require("../local.js");
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /rgPath: bundledRipgrep\(\{ packaged: app\.isPackaged \}\)/);
  const local = readFileSync(new URL("../local.js", import.meta.url), "utf8");
  assert.match(local, /\.\.\.\(rgPath \? \{ CODER_RIPGREP_PATH: String\(rgPath\) \} : \{\}\)/);
  assert.equal(typeof makeLocal, "function");
});

test("RG-W the Windows zip is unpacked by Windows' own tar (System32), not Expand-Archive, and a missing rg.exe after unpacking stops the build", async () => {
  const src = readFileSync(new URL("../fetch-ripgrep.js", import.meta.url), "utf8");
  assert.match(src, /"System32", "tar\.exe"/);
  assert.doesNotMatch(src, /"Expand-Archive /);
  assert.match(src, /not found after unpacking/);
});
