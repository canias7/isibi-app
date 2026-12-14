// THE SOURCE OF THE GIT THE WINDOWS APP CARRIES, AND THE NOTICES FOR EVERYTHING CODER SHIPS (owner, 2026-12-14):
// src/coder-git-source.mjs, desktop/mingit-sources.json, build-desktop.yml's source step, make-notices.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import worker from "../worker.js";
import { handleGitSource, sourcePage, sourceFiles, assetName, GIT_SOURCE_PATH, SOURCE_CONTACT } from "../src/coder-git-source.mjs";
import { lockPackages, requiredNames, BUNDLED, TARGETS, buildNotices, CONTACT, SOURCE_URL } from "../make-notices.mjs";

const require = createRequire(import.meta.url);
const M = JSON.parse(readFileSync(new URL("../desktop/mingit-sources.json", import.meta.url), "utf8"));
const G = require("../desktop/git-path.js");
const call = (path, init) => worker.fetch(new Request("https://gofarther.dev" + path, init), { CODER_ON: "on" }, { waitUntil() {} });

test("GS1 the manifest pins the same MinGit as the build, and covers every package in MinGit's list exactly once", () => {
  assert.equal(M.mingit.version, G.MINGIT_VERSION);
  assert.equal(M.mingit.tag, G.MINGIT_TAG);
  assert.equal(M.mingit.file, G.MINGIT_FILE);
  assert.equal(M.mingit.sha256, G.MINGIT_SHA256);
  assert.equal(M.release, "mingit-source-" + G.MINGIT_VERSION);
  const claimed = M.sources.flatMap((s) => s.packages);
  assert.deepEqual([...claimed].sort(), [...M.packageVersions].sort(), "each listed package in exactly one source entry");
  assert.equal(new Set(claimed).size, claimed.length);
  assert.ok(M.packageVersions.includes("mingw-w64-ucrt-x86_64-git 2.56.1.2-1"));
  assert.ok(M.packageVersions.includes("msys2-runtime 3.6.12-1"));
});

test("GS2 every source file is pinned: an official https address, a SHA-256, a size and a licence; names stay unique as assets", () => {
  for (const s of M.sources) {
    assert.match(s.sha256, /^[0-9a-f]{64}$/, s.file);
    assert.ok(Number.isInteger(s.size) && s.size > 0, s.file);
    assert.ok(s.license, s.file);
    assert.match(s.from, /^https:\/\/(repo\.msys2\.org\/(msys|mingw)\/sources\/|github\.com\/git-for-windows\/pacman-repo\/releases\/download\/[^/]+\/)/, s.file);
    assert.ok(s.from.endsWith("/" + s.file), s.file);
    assert.match(s.file, /\.src\.tar\.(zst|gz|xz)$/);
    assert.ok(["MSYS2", "Git for Windows"].includes(s.builtBy));
  }
  const names = sourceFiles(M);
  assert.equal(new Set(names).size, names.length);
  for (const n of names) assert.match(n, /^[A-Za-z0-9._-]+$/);
  // Git's own source comes with Git for Windows' own source package of that exact version; the runtime is Git for Windows' fork.
  assert.equal(M.sources.find((s) => s.file === "mingw-w64-git-2.56.1.2-1.src.tar.gz").builtBy, "Git for Windows");
  assert.equal(M.sources.find((s) => s.file === "msys2-runtime-3.6.12-1.src.tar.gz").builtBy, "Git for Windows");
  assert.equal(assetName("grep-1~3.12-1.src.tar.zst"), "grep-1.3.12-1.src.tar.zst");
});

test("GS3 /download/git-source lists every file, the MinGit pin and the written offer, with our address", async () => {
  const r = await call(GIT_SOURCE_PATH);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/html/);
  assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
  const html = await r.text();
  for (const n of sourceFiles(M)) assert.ok(html.includes(`href="${GIT_SOURCE_PATH}/${n}"`), n);
  assert.ok(html.includes(M.mingit.sha256) && html.includes(M.mingit.tag));
  assert.equal(SOURCE_CONTACT, "support@gofarther.dev");
  assert.ok(html.includes("mailto:support@gofarther.dev"));
  assert.match(html, /three years/);
  assert.match(html, /no more than our cost of\s+physically performing/);
  assert.match(html, /any third party/);
  assert.doesNotMatch(html, /\[CONTACT EMAIL\]|Claude|Anthropic/);
  assert.equal((await call(GIT_SOURCE_PATH + "/")).status, 200);
  const h = await call(GIT_SOURCE_PATH, { method: "HEAD" });
  assert.equal(h.status, 200);
  assert.equal(await h.text(), "");
});

test("GS4 each file is a redirect to our own release; nothing else answers", async () => {
  const n = assetName(M.sources[0].file);
  let r = await call(`${GIT_SOURCE_PATH}/${n}`);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), `https://github.com/canias7/isibi-app/releases/download/${M.release}/${n}`);
  r = await call(`${GIT_SOURCE_PATH}/SHA256SUMS.txt`);
  assert.equal(r.headers.get("location"), `https://github.com/canias7/isibi-app/releases/download/${M.release}/SHA256SUMS.txt`);
  for (const bad of ["/nope.tar.zst", "/..%2Fdesktop%2Flatest.json", "/" + M.sources[0].file + "x", "/%E0%A4%A", "/grep-1~3.12-1.src.tar.zst"]) {
    assert.equal((await call(GIT_SOURCE_PATH + bad)).status, 404, bad);
  }
  assert.equal(handleGitSource(new Request("https://gofarther.dev" + GIT_SOURCE_PATH, { method: "POST" })).status, 405);
  // The installers' own routes are untouched.
  assert.equal((await call("/download/files/0.1.1/nope.exe")).status, 404);
});

test("GS5 the publish job attaches the pinned source, once per MinGit version, before the installers' release, never as latest", () => {
  const wf = readFileSync(new URL("../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  const pub = wf.slice(wf.indexOf("\n  publish:"));
  const step = pub.indexOf("- name: Attach MinGit's source");
  assert.ok(step > 0);
  assert.ok(step < pub.indexOf("- name: Publish the release"), "before the installers go out");
  const body = pub.slice(step, pub.indexOf("- name: Publish the release"));
  assert.match(pub.slice(0, step), /uses: actions\/checkout@v4\n\s+with:\n\s+path: repo\n\s+sparse-checkout: coder\/desktop/);
  assert.match(body, /node repo\/coder\/desktop\/fetch-mingit-source\.js mingit-source/);
  assert.match(body, /--prerelease --latest=false/);
  assert.match(body, /gh release upload "\$TAG" mingit-source\/\*/);
  assert.match(body, /if \[ "\$HAVE" -ge "\$WANT" \]; then .*exit 0; fi/, "skips when the release is already complete");
  assert.match(body, /sources\.length \+ 2/, "the files plus SHA256SUMS.txt and README.txt");
  assert.doesNotMatch(body, /delete/);
  assert.match(pub, /--latest\s/, "the installers' release stays the latest");
});

test("GS6 every notices file names every runtime package of its lockfile and every bundled program (make-notices --check)", () => {
  for (const [kind, t] of Object.entries(TARGETS)) {
    const text = readFileSync(new URL("../" + t.out, import.meta.url), "utf8");
    const packages = t.lock ? lockPackages(JSON.parse(readFileSync(new URL("../" + t.lock, import.meta.url), "utf8"))) : [];
    for (const n of requiredNames(packages, BUNDLED[kind])) assert.ok(text.includes(n), `${t.out} names ${n}`);
    assert.doesNotMatch(text, /Claude|Anthropic|\[CONTACT EMAIL\]/);
  }
  const d = readFileSync(new URL("../desktop/THIRD-PARTY-NOTICES.txt", import.meta.url), "utf8");
  assert.ok(d.includes(SOURCE_URL) && d.includes(CONTACT) && CONTACT === "support@gofarther.dev");
  for (const s of M.sources) assert.ok(d.includes(s.packages[0]), s.packages[0]);
  for (const name of ["electron-updater 6.8.11", "node-pty 1.1.0", "@xterm/xterm 5.5.0", "Electron", "ripgrep", "MinGit"]) assert.ok(d.includes(name), name);
  assert.match(d, /The Apache License, Version 2\.0/);
  const mob = readFileSync(new URL("../mobile/www/THIRD-PARTY-NOTICES.txt", import.meta.url), "utf8");
  for (const name of ["@capacitor/android 8.5.3", "@capacitor/ios 8.5.3", "tslib 2.9.1", "AndroidX", "Cordova"]) assert.ok(mob.includes(name), name);
  // Both desktop apps carry the file (the shared list), not only Windows.
  const pkg = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));
  assert.ok(pkg.build.extraResources.some((x) => x.from === "THIRD-PARTY-NOTICES.txt" && x.to === "THIRD-PARTY-NOTICES.txt"));
});

test("GS7 lockPackages keeps run-time packages only; buildNotices uses a package's own licence file or says where it is", () => {
  const lock = { packages: { "": {}, "node_modules/a": { version: "1.0.0", license: "MIT" }, "node_modules/b": { version: "2.0.0", license: "ISC", dev: true }, "node_modules/a/node_modules/c": { version: "3.0.0", license: "MIT" } } };
  const p = lockPackages(lock);
  assert.deepEqual(p.map((x) => x.name + " " + x.version), ["a 1.0.0", "c 3.0.0"]);
  const { text, missing } = buildNotices({ title: "T", intro: "I", packages: p, bundled: [{ name: "Thing", version: "1", license: "MIT", where: "x", text: "TEXT" }], modulesRoot: "/nonexistent" });
  assert.deepEqual(missing, ["a", "c"]);
  assert.match(text, /a 1\.0\.0 \(MIT\)/);
  assert.match(text, /npmjs\.com\/package\/a\/v\/1\.0\.0/);
  assert.match(text, /Thing 1 \(MIT\)\nUsed in: x/);
});
