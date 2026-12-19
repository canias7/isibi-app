// The agent's code over the air (agent-ota.js, make-agent-bundle.mjs), 2026-12-03.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { makeBundle } from "../../make-agent-bundle.mjs";

const require = createRequire(import.meta.url);
const { makeAgentOta } = require("../agent-ota.js");

function src(tag) {
  const d = mkdtempSync(join(tmpdir(), "ota-src-"));
  writeFileSync(join(d, "coder-local.mjs"), "export const v = '" + tag + "';\n");
  mkdirSync(join(d, "tools")); writeFileSync(join(d, "tools", "x.sh"), "echo " + tag);
  writeFileSync(join(d, "Dockerfile"), "FROM x");
  return d;
}
function site(bundles) {
  let current = null; const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    const name = url.split("/agent/")[1].split("?")[0];
    const body = name === "manifest.json" ? (current ? Buffer.from(JSON.stringify(current.manifest)) : null) : (Object.values(bundles).find((b) => b.manifest.file === name) || {}).gz;
    if (!body) return { ok: false, status: 404 };
    return { ok: true, status: 200, arrayBuffer: async () => body };
  };
  return { fetchFn, calls, use: (v) => { current = bundles[v]; } };
}
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "ota-dir-"));
  const bundled = join(mkdtempSync(join(tmpdir(), "ota-packed-")), "coder-local.mjs");
  writeFileSync(bundled, "packed");
  return { dir, bundled };
}

test("OTA1 the bundle: every file but the ones the app leaves out, its hash and size in the manifest", () => {
  const { gz, manifest } = makeBundle(src("a"), "v1");
  assert.equal(manifest.version, "v1"); assert.equal(manifest.file, "agent-v1.json.gz"); assert.equal(manifest.size, gz.length);
  assert.equal(manifest.sha256, createHash("sha256").update(gz).digest("hex"));
  assert.equal(manifest.count, 2, "coder-local.mjs and tools/x.sh, not the Dockerfile");
  assert.throws(() => makeBundle(src("a"), "../x"), /bad version/);
});

test("OTA2 a new version is downloaded, checked, unpacked and run; the same version is not fetched again", async () => {
  const b = { v1: makeBundle(src("one"), "v1"), v2: makeBundle(src("two"), "v2") };
  const s = site(b); const { dir, bundled } = setup();
  const o = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev/", fetchFn: s.fetchFn });
  assert.deepEqual(o.script(), { script: bundled, version: "bundled", from: "bundled" }, "the packed copy before any download");
  s.use("v1");
  assert.deepEqual(await o.check(), { updated: true, version: "v1" });
  assert.equal(o.script().script, join(dir, "v1", "coder-local.mjs"));
  assert.match(readFileSync(o.script().script, "utf8"), /one/);
  assert.ok(existsSync(join(dir, "v1", "tools", "x.sh")));
  const n = s.calls.length;
  assert.deepEqual(await o.check(), { updated: false, version: "v1" });
  assert.equal(s.calls.length, n + 1, "only the manifest");
  s.use("v2"); await o.check();
  assert.equal(o.script().version, "v2");
  assert.match(readFileSync(o.script().script, "utf8"), /two/);
});

test("OTA3 anything off keeps what is here: offline, a wrong hash, a wrong size, a bad manifest, a path out of the folder", async () => {
  const good = makeBundle(src("ok"), "v1");
  const { dir, bundled } = setup();
  // Offline.
  let o = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: async () => { throw new Error("offline"); } });
  let r = await o.check(); assert.equal(r.updated, false); assert.match(r.error, /offline/); assert.equal(o.script().from, "bundled");
  // A wrong hash.
  const bad = { ...good, manifest: { ...good.manifest, sha256: "0".repeat(64) } };
  let s = site({ v1: bad }); s.use("v1");
  o = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn });
  r = await o.check(); assert.match(r.error, /hash differs/); assert.equal(o.script().from, "bundled");
  // A wrong size.
  s = site({ v1: { ...good, manifest: { ...good.manifest, size: good.manifest.size + 1 } } }); s.use("v1");
  r = await makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn }).check(); assert.match(r.error, /size differs/);
  // A bad manifest (a version that is a path).
  s = site({ v1: { ...good, manifest: { ...good.manifest, version: "../../etc" } } }); s.use("v1");
  r = await makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn }).check(); assert.match(r.error, /bad manifest/);
  // A file whose path leaves the folder (with a right hash).
  const evil = gzipSync(Buffer.from(JSON.stringify({ version: "v9", files: { "coder-local.mjs": "eA==", "../../escape.txt": "eA==" } })));
  s = site({ v9: { gz: evil, manifest: { version: "v9", file: "agent-v9.json.gz", sha256: createHash("sha256").update(evil).digest("hex"), size: evil.length } } }); s.use("v9");
  r = await makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn }).check(); assert.match(r.error, /bad path/);
  assert.equal(existsSync(join(dir, "..", "escape.txt")), false);
  assert.equal(readdirSync(dir).filter((n) => n.startsWith(".")).length, 0, "no half-made folder left");
  // And a good one after all that still installs.
  s = site({ v1: good }); s.use("v1");
  o = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn });
  assert.equal((await o.check()).updated, true); assert.equal(o.script().version, "v1");
});

test("OTA4 a version folder that went missing falls back to the packed copy; with no chat running from them, only the two newest versions are kept (one a chat runs from always is: auditfix-1204.test.mjs AF1, AF2)", async () => {
  const { dir, bundled } = setup();
  const b = {}; for (const v of ["v1", "v2", "v3"]) b[v] = makeBundle(src(v), v);
  const s = site(b);
  const o = makeAgentOta({ publicKey: "", dir, bundled, server: "https://x.dev", fetchFn: s.fetchFn });
  for (const v of ["v1", "v2", "v3"]) { s.use(v); await o.check(); await new Promise((r) => setTimeout(r, 15)); }
  assert.equal(existsSync(join(dir, "v1")), false, "the oldest removed");
  assert.ok(existsSync(join(dir, "v2")) && existsSync(join(dir, "v3")));
  // (The same three deploys with a chat started from the first: it is kept, whole. This test only checked the removal,
  // which is what broke a running chat's file tools: the audit, 2026-12-04.)
  const two = setup(), o2 = makeAgentOta({ publicKey: "", dir: two.dir, bundled: two.bundled, server: "https://x.dev", fetchFn: s.fetchFn });
  s.use("v1"); await o2.check();
  const release = o2.hold(o2.script().script);
  for (const v of ["v2", "v3"]) { s.use(v); await o2.check(); await new Promise((r) => setTimeout(r, 15)); }
  assert.ok(existsSync(join(two.dir, "v1", "tools", "x.sh")), "kept while a chat runs from it");
  release();
  assert.equal(existsSync(join(two.dir, "v1")), false, "removed when that chat's runner ended");
  rmSync(join(dir, "v3"), { recursive: true });
  assert.equal(o.script().from, "bundled");
});

test("OTA5 the app: runners start the over-the-air script, the file is packed, the deploy makes the bundle", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /script: runnerScript,/, "a function, read at each runner's start");
  assert.match(main, /ota\(\)\.check\(\)/);
  const local = readFileSync(new URL("../local.js", import.meta.url), "utf8");
  assert.match(local, /typeof script === "function" \? script\(\) : script/);
  assert.ok(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).build.files.includes("agent-ota.js"));
  const wf = readFileSync(new URL("../../../.github/workflows/deploy-coder.yml", import.meta.url), "utf8");
  assert.match(wf, /node make-agent-bundle\.mjs/);
});
