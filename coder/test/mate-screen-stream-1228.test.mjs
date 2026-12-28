// THE LIVE PICTURE NEVER HOLDS UP THE REST (2026-12-28): on a computer without a whole screen, the live view of that screen has nothing to
// show; it waited without letting go, and a tap, Done or Stop was only answered when it ended, up to 25 seconds later.
import { test } from "node:test"; import assert from "node:assert/strict"; import http from "node:http"; import { mkdtempSync } from "node:fs"; import { join } from "node:path"; import { tmpdir } from "node:os";
import { createApp } from "../container/server.mjs";

test("a live view with nothing to show still lets everything else through, and ends in time", { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "mss-")), at = (n) => join(dir, n), env = { ...process.env, CODER_IMAGE: "full" }; delete env.GLOOPY_SCREEN;
  const srv = http.createServer(createApp({ root: at("r"), gitRoot: at("g"), memRoot: at("m"), bgRoot: at("b"), browserRoot: at("w"), env, streamMs: 3000, send: async () => ({ message: { role: "assistant", content: "Done." } }) }));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const url = "http://127.0.0.1:" + srv.address().port + "/gloopy/";
  try {
    const t0 = Date.now(), live = fetch(url + "screen?project=gloopy-main&stream=1&view=screen").then(async (r) => ({ text: await r.text(), ms: Date.now() - t0 }));
    await new Promise((ok) => setTimeout(ok, 200));
    const r = await fetch(url + "input", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "gloopy-main", kind: "click", x: 1, y: 1, view: "screen" }) }); assert.equal(r.status, 409); assert.match((await r.json()).error, /Take over first/);
    // (From the very start: the service and this test share a process, so a held-up one stops this clock's timers too.)
    assert.ok(Date.now() - t0 < 1700, "answered while the live view is open, not after it: " + (Date.now() - t0) + " ms");
    const l = await live; assert.ok(l.ms >= 2500 && l.ms < 6000, "it ends when it should: " + l.ms); assert.equal(l.text.split("data: ").length - 1, 1, "and says once that there is nothing to show"); assert.match(l.text, /"none":true/);
  } finally { srv.closeAllConnections(); srv.close(); }
});
