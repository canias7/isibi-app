// The agent's downloaded code with a file lost or emptied afterwards (a power cut, a virus scanner): the packed copy runs, and the next
// check brings the same version whole again. And the limits of a download.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const { makeAgentOta } = createRequire(import.meta.url)("../agent-ota.js");

const FILES = { "coder-local.mjs": "import './lib/a.mjs';", "lib/a.mjs": "export const a = 1;", "lib/empty.txt": "" };
function site(over = {}) {
  const s = { asked: 0, make(version, files = FILES) { const gz = gzipSync(JSON.stringify({ version, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString("base64")])) })); s.gz = gz; s.m = { version, file: "agent-" + version + ".json.gz", sha256: createHash("sha256").update(gz).digest("hex"), size: gz.length, ...over }; } };
  s.fetchFn = async (u) => { if (u.includes("manifest")) return new Response(JSON.stringify(s.m)); s.asked++; return new Response(s.gz); };
  return s;
}
const room = (t) => { const d = mkdtempSync(join(tmpdir(), "h19-ota-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test("H19 a lost, emptied or cut file: the packed copy runs, and the next check mends the version", async (t) => {
  const dir = room(t), s = site(); s.make("v1");
  const o = makeAgentOta({ dir, bundled: "/packed.mjs", server: "https://x.example", fetchFn: s.fetchFn, publicKey: "" });
  assert.equal((await o.check()).updated, true); assert.equal(o.script().from, "ota");
  assert.equal((await o.check()).updated, false); assert.equal(s.asked, 1, "a whole one is not fetched again");
  for (const hurt of [() => rmSync(join(dir, "v1", "lib", "a.mjs")), () => writeFileSync(join(dir, "v1", "coder-local.mjs"), ""), () => writeFileSync(join(dir, "v1", "lib", "a.mjs"), "export")]) {
    hurt(); assert.deepEqual([o.script().from, o.script().script], ["bundled", "/packed.mjs"]);
    assert.equal((await o.check()).updated, true); assert.equal(o.script().from, "ota");
    for (const [f, x] of Object.entries(FILES)) assert.equal(readFileSync(join(dir, "v1", f), "utf8"), x);
  }
  // Held by a chat that runs from it: mended too.
  const let1 = o.hold(o.script().script); rmSync(join(dir, "v1", "lib", "a.mjs")); await o.check(); assert.ok(existsSync(join(dir, "v1", "lib", "a.mjs"))); let1();
  // One installed before sizes were kept is run as before.
  writeFileSync(join(dir, "current.json"), JSON.stringify({ version: "v1" })); assert.equal(o.script().from, "ota");
});

test("H19 the download's limits: a size said over 30 MB, none, or another than what came is refused", async (t) => {
  for (const [size, ok] of [[30 * 1024 * 1024 + 1, false], [30 * 1024 * 1024, false], [0, false], [-1, false], ["x", false], [undefined, false], [null, true]]) {
    const dir = room(t), s = site(); s.make("v2"); if (size !== null) s.m.size = size;
    const o = makeAgentOta({ dir, bundled: "/packed.mjs", server: "https://x.example", fetchFn: s.fetchFn, publicKey: "" }), r = await o.check();
    assert.equal(r.updated, ok, String(size)); assert.equal(o.script().from, ok ? "ota" : "bundled");
  }
  for (const [version, ok] of [["a".repeat(64), true], ["a".repeat(65), false], ["..", false], ["a..b", false], ["", false], [".x", false]]) {
    const dir = room(t), s = site(); s.make(version);
    const r = await makeAgentOta({ dir, bundled: "/packed.mjs", server: "https://x.example", fetchFn: s.fetchFn, publicKey: "" }).check();
    assert.equal(r.updated, ok, version);
  }
});
