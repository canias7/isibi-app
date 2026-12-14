// FETCHING MINGIT'S COMPLETE SOURCE FOR THE RELEASE (owner, 2026-12-14): fetch-mingit-source.js, mingit-sources.json.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const require = createRequire(import.meta.url);
const { fetchMinGitSource, assetName, readme } = require("../fetch-mingit-source.js");
const REAL = require("../mingit-sources.json");

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const A = Buffer.from("source a"), B = Buffer.from("source b");
const manifest = {
  mingit: { version: "9.9", tag: "v9.9.windows.1", file: "MinGit-9.9-64-bit.zip", sha256: "0".repeat(64) },
  release: "mingit-source-9.9",
  sources: [
    { file: "a-1.0-1.src.tar.zst", from: "https://repo.msys2.org/msys/sources/a-1.0-1.src.tar.zst", sha256: sha(A), size: A.length, license: "GPL-3.0-or-later", builtBy: "MSYS2", packages: ["a 1.0-1"] },
    { file: "b-1~2.0-1.src.tar.zst", from: "https://repo.msys2.org/msys/sources/b-1~2.0-1.src.tar.zst", sha256: sha(B), size: B.length, license: "MIT", builtBy: "MSYS2", packages: ["libb 1~2.0-1"] },
  ],
};
const fake = (map, asked = []) => async (u) => { asked.push(u); return map[u] ? { ok: true, arrayBuffer: async () => map[u] } : { ok: false, status: 404 }; };
const tmp = () => mkdtempSync(path.join(tmpdir(), "mgs-"));

test("MS1 downloads every pinned file, checks it, and writes SHA256SUMS.txt and README.txt", async () => {
  const out = tmp();
  try {
    const asked = [];
    await fetchMinGitSource(out, { manifest, fetchFn: fake({ [manifest.sources[0].from]: A, [manifest.sources[1].from]: B }, asked), log: () => {} });
    assert.deepEqual(asked, manifest.sources.map((s) => s.from), "only the pinned addresses");
    assert.deepEqual(readdirSync(out).sort(), ["README.txt", "SHA256SUMS.txt", "a-1.0-1.src.tar.zst", "b-1.2.0-1.src.tar.zst"]);
    assert.equal(readFileSync(path.join(out, "SHA256SUMS.txt"), "utf8"), `${sha(A)}  a-1.0-1.src.tar.zst\n${sha(B)}  b-1.2.0-1.src.tar.zst\n`);
    const r = readFileSync(path.join(out, "README.txt"), "utf8");
    assert.match(r, /MinGit 9\.9/);
    assert.match(r, /libb 1~2\.0-1/);
    // A second run finds the checked files and downloads nothing.
    const again = [];
    await fetchMinGitSource(out, { manifest, fetchFn: fake({}, again), log: () => {} });
    assert.deepEqual(again, []);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("MS2 any other bytes, or a failed download, stop it (nothing unchecked is published)", async () => {
  const out = tmp();
  try {
    await assert.rejects(fetchMinGitSource(out, { manifest, fetchFn: fake({ [manifest.sources[0].from]: Buffer.from("evil"), [manifest.sources[1].from]: B }), log: () => {} }), /checksum mismatch for a-1\.0-1/);
    assert.equal(readdirSync(out).includes("a-1.0-1.src.tar.zst"), false);
    assert.equal(readdirSync(out).includes("SHA256SUMS.txt"), false);
    // A wrong file already on disk is fetched again, not trusted.
    writeFileSync(path.join(out, "a-1.0-1.src.tar.zst"), "stale");
    await assert.rejects(fetchMinGitSource(out, { manifest, fetchFn: fake({}), log: () => {} }), /download failed for a-1\.0-1\.src\.tar\.zst \(404\)/);
    await assert.rejects(fetchMinGitSource("", { manifest }), /usage/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("MS3 the asset names are the Worker's, and the real manifest's README names every package", async () => {
  const w = await import("../../src/coder-git-source.mjs");
  for (const s of REAL.sources) assert.equal(assetName(s.file), w.assetName(s.file));
  assert.equal(assetName("x y~z+1.tar"), "x.y.z.1.tar");
  const r = readme(REAL);
  for (const p of REAL.packageVersions) assert.ok(r.includes(p), p);
  assert.match(r, /tag v2\.56\.1\.windows\.2/);
});
