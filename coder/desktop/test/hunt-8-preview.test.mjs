// APP PREVIEW (bug hunt, 2026-12-26): two starts at once are one server.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import http from "node:http";
const require = createRequire(import.meta.url);
const { makeDesk } = require("../desk.js");
const freePort = () => new Promise((ok) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });

test("H8-9 Start pressed twice, or Coder and the person at once: one server, and both wait until it answers", async () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "h8-prev-"))), port = await freePort();
  mkdirSync(join(d, ".coder"));
  writeFileSync(join(d, "s.js"), "setTimeout(() => require('http').createServer((q, r) => r.end('hi')).listen(process.env.PORT, '127.0.0.1'), 700);");
  writeFileSync(join(d, ".coder", "launch.json"), JSON.stringify({ configurations: [{ name: "web", runtimeExecutable: process.execPath, runtimeArgs: ["s.js"], port }] }));
  const up = [];
  const answers = (u) => new Promise((ok) => http.get(u, (r) => { r.resume(); ok(true); }).on("error", () => ok(false)));
  let spawned = 0;
  const desk = makeDesk({ folders: { isTrusted: () => true }, spawn: (...a) => { spawned++; return require("node:child_process").spawn(...a); }, openWindow: async (u) => { up.push(await answers(u)); } });
  try {
    const [a, b] = await Promise.all([desk.previewStart({ folder: d, name: "web" }), desk.previewStart({ folder: d, name: "web" })]);
    const c = await desk.previewStart({ folder: d, name: "web" });
    assert.equal(spawned, 1);
    assert.deepEqual([a.port, b.port, c.port], [port, port, port]);
    assert.deepEqual(up, [true, true, true], "opened only once it answers");
    assert.equal(desk.previewStop({ folder: d, name: "web" }).stopped, 1);
  } finally {
    desk.stopAll();
    // (Windows holds the folder until its server has really ended, and Node's own retries don't cover that: up to 10 seconds, then it is a failure.)
    for (let i = 0; ; i++) { try { rmSync(d, { recursive: true, force: true }); break; } catch (e) { if (i >= 100 || !/^(EBUSY|EPERM|ENOTEMPTY)$/.test(e.code)) throw e; await new Promise((ok) => setTimeout(ok, 100)); } }
  }
});
