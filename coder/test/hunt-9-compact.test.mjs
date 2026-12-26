// A SUMMARY reads the files worked on again, whichever of the two names the calls gave the path by (read, edit and write take both).
import { test } from "node:test";
import assert from "node:assert/strict";
import { chat, say, call } from "./hunt-9-kit.mjs";

test("H9-C1 after /compact, a file read by file_path is read again too", { timeout: 90000 }, async () => {
  let k = 0;
  const o = await chat({ files: { "a.txt": "ALPHA\n", "b.txt": "BRAVO\n" }, model: async (req) => (!(req.tools || []).length ? say("SUM") : k++ ? say("fin") : call(["read", { file_path: "a.txt" }], ["read", { path: "b.txt" }])) });
  try {
    await o.turn("look");
    await o.turn("/compact", { compact: { focus: "", label: "/compact" } });
    o.reqs.length = 0;
    await o.turn("go on");
    const said = JSON.stringify(o.reqs[0].messages);
    assert.match(said, /BRAVO/);
    assert.match(said, /ALPHA/);
  } finally { await o.end(); }
});
