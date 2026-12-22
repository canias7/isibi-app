// A CHAT'S SESSIONEND HOOKS ARE GIVEN THEIR TIME AS ITS RUNNER IS STOPPED (2026-12-22): the runner says how long they may take
// (`endMs`), and Stop, or Quit, ends it that much later at the latest. Before, it was ended 1.5 seconds on, whatever they were set to.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, existsSync, rmSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const { makeLocal } = require("../local.js");
const { makeFolders } = require("../folders.js");

for (const [how, end] of [["one chat stopped", (l) => l.stop({ chat: "loc-end1" })], ["the app quits", (l) => l.stopAll()]]) test("SE1 a runner whose hooks may take 4 seconds is not ended at 1.5: " + how, { timeout: 30_000 }, async () => {
  const d = realpathSync.native(mkdtempSync(join(tmpdir(), "coder-se-"))), folder = join(d, "home", "proj"), done = join(d, "done.txt"), script = join(d, "runner.mjs");
  mkdirSync(folder, { recursive: true });
  writeFileSync(script, `import { writeFileSync } from "node:fs";
let on = false; const bye = () => { if (on) return; on = true; setTimeout(() => { writeFileSync(${JSON.stringify(done)}, "ran"); process.exit(0); }, 2600); };
process.on("SIGTERM", bye); process.on("disconnect", bye); setInterval(() => {}, 1000);
process.on("message", (m) => { if (m.type === "init") { process.send({ type: "ready" }); process.send({ type: "endMs", ms: 4000 }); } });`);
  const folders = makeFolders({ file: join(d, "f.json"), home: join(d, "home") });
  const local = makeLocal({ server: "https://gofarther.dev", script, execPath: process.execPath, folders, installFile: join(d, "i.json"), computer: "Test", fetchFn: async () => new Response(JSON.stringify({ ok: true, credential: "b".repeat(32) + ".test-credential-value" })) });
  try {
    folders.add(folder); folders.trust(folder); await local.signin({ token: "t", proof: "p" });
    await local.start({ chat: "loc-end1", folder }); await new Promise((ok) => setTimeout(ok, 200));
    await end(local);
    if (how === "the app quits") assert.ok(existsSync(done), "Quit waited for it");
    for (let i = 0; i < 100 && !existsSync(done); i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.ok(existsSync(done), "it was let finish");
  } finally { local.stopAll(); rmSync(d, { recursive: true, force: true }); }
});
