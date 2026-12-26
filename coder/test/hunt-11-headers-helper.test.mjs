// A connector's headersHelper: its headers over the file's, and a refused call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computer, local, httpMcp } from "./hunt-11-kit.mjs";

test("the helper's Authorization replaces the file's, whatever its case", async () => {
  const h = await httpMcp();
  const c = computer({ web: { type: "http", url: h.url, headers: { Authorization: "Bearer old", "X-Team": "a" }, headersHelper: "x" } });
  const mcp = local(c, { runHelper: async () => ({ code: 0, output: '{"authorization":"Bearer fresh"}' }) });
  try {
    await mcp.sync();
    assert.equal(h.seen[0].headers.authorization, "Bearer fresh");
    assert.equal(h.seen[0].headers["x-team"], "a");
  } finally { await mcp.close(); h.close(); c.done(); }
});

test("a call refused with 401 runs the helper again, connects with the new headers and is made once more; refused again, the server needs authentication", async () => {
  let good = "one", n = 0;
  const h = await httpMcp({ gate: (m, req) => (req.headers.authorization === "Bearer " + good ? null : { http: 401 }) });
  const c = computer({ web: { type: "http", url: h.url, headersHelper: "x" } });
  const outs = ["one", "two", "two", "two", "two"];
  const mcp = local(c, { runHelper: async () => ({ code: 0, output: JSON.stringify({ authorization: "Bearer " + outs[n++] }) }) });
  try {
    await mcp.sync();
    assert.equal((await mcp.call("mcp__web__Do", {})).text, "done");
    good = "two";
    assert.equal((await mcp.call("mcp__web__Do", {})).text, "done");
    assert.equal(n, 2);
    good = "three";
    const r = await mcp.call("mcp__web__Do", {});
    assert.equal(r.isError, true);
    assert.equal(n, 3, "one more run of the helper, one more try");
    assert.equal(mcp.status().find((x) => x.name === "web").status, "needs authentication");
  } finally { await mcp.close(); h.close(); c.done(); }
});
