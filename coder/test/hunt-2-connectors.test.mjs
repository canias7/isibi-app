// A page that uses its viewer's own connectors asks once; when a later version of the page wants more than was allowed, it asks again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pageOf, BO } from "./hunt-2-fake.mjs";

const caps = (tools, write) => ({ mcp: { servers: [{ server: "Linear", tools, ...(write ? { write: true } : {}) }] } });
const tool = (name, readOnly) => ({ name, description: name, readOnly, inputSchema: { type: "object" } });

test("allowed once for what the page asked then: more tools, or changing things, asks again", async () => {
  const fx = await pageOf(caps(["list_issues"]));
  await fx.bucket.put("connectors/u2.json", JSON.stringify([{ id: "c1", name: "Linear", url: "https://linear.test/mcp", tools: [tool("list_issues", true), tool("list_users", true), tool("create_issue", false)] }]));
  await fx.call({ id: "u1", email: "ana@test.dev" }, "page-share/LINK", { who: "bo@test.dev", role: "viewer" });
  const ran = [], deps = { callTool: async (...a) => { ran.push(a[4]); return { text: "{}" }; } };
  const mcp = (op, name) => fx.call(BO, "page-cap/LINK", { cap: "mcp", op, args: { server: "Linear", tool: name } }, deps);
  assert.equal((await mcp("call", "list_issues")).data.code, "needs_approval");
  assert.equal((await mcp("approve", "list_issues")).status, 200);
  assert.equal((await mcp("call", "list_issues")).status, 200);
  assert.equal((await fx.publish({ op: "publish", id: fx.id, base: 1, capabilities: caps(["list_issues", "list_users", "create_issue"], true) })).ok, true);
  assert.equal((await mcp("call", "list_users")).data.code, "needs_approval", "a tool the page did not name when it was allowed");
  assert.equal((await mcp("call", "create_issue")).data.code, "needs_approval", "and one that changes things");
  assert.equal((await mcp("call", "list_issues")).status, 200, "what was allowed stays allowed");
  assert.equal((await mcp("approve", "create_issue")).status, 200);
  assert.equal((await mcp("call", "create_issue")).status, 200);
  assert.equal((await mcp("call", "list_users")).status, 200, "one question covers all the page names");
  assert.deepEqual(ran, ["list_issues", "list_issues", "create_issue", "list_users"]);
});
