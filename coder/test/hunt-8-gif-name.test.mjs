// THE GIF A RECORDING IS SAVED AS (bug hunt, 2026-12-26): never over a file that is there; a name in any language.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const CH = await import("../container/coder-chrome.mjs");

test("H8-8 export keeps a file that is there and takes a free name; other alphabets stay; a name of signs only is recording.gif", async () => {
  const root = mkdtempSync(join(tmpdir(), "h8-gif-"));
  const data = Buffer.from("GIF89a-new").toString("base64");
  const hub = { act: async () => ({ text: "", url: "http://localhost/", lanes: [{ id: 1, url: "http://localhost/" }] }), cc: async () => ({ data, frames: 2, width: 10, height: 10, bytes: 10 }), tabs: async () => ({ tabs: [] }) };
  const save = async (filename) => { const out = []; await CH.chromeTool("gif_creator", { args: { action: "export", download: true, ...(filename ? { filename } : {}) }, id: "g", deps: { chrome: hub, root }, emit() {}, reply: (t) => out.push(String(t)), canAsk: () => false, where: (p) => p, root }); return out.join("\n"); };
  try {
    writeFileSync(join(root, "demo.gif"), "mine");
    writeFileSync(join(root, "out.txt"), "keep"); symlinkSync(join(root, "out.txt"), join(root, "link.gif"));
    const said = await save("demo.gif");
    assert.equal(readFileSync(join(root, "demo.gif"), "utf8"), "mine", said);
    assert.match(said, /demo-2\.gif/);
    await save("link.gif");
    assert.equal(readFileSync(join(root, "out.txt"), "utf8"), "keep");
    assert.match(await save("демо.gif"), /[\\/]демо\.gif /);
    assert.match(await save("???.gif"), /[\\/]recording\.gif /);
    assert.deepEqual(readdirSync(root).filter((f) => f.startsWith(".")), []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
