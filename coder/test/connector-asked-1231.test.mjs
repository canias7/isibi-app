// AN APP'S PROMPT OR RESOURCE WHEN ITS SIGN-IN HAS ENDED, OR WHEN IT SAYS NO TO THAT ONE (2026-12-31, src/coder-mcp.mjs askApp): said and kept as
// for a tool's call. Before, the page went on saying Connected, and both were "this MCP server asks you to sign in".
import test from "node:test";
import assert from "node:assert/strict";
import { M, UID, service, store, envOf, signedIn, list } from "./fixtures/signin-rig.mjs";

async function docs() {
  const b = store(), env = envOf(b), w = service({ caps: { tools: {}, prompts: {}, resources: {} } });
  w.on["resources/list"] = { resources: [{ uri: "doc://1", name: "One" }] }; w.on["prompts/list"] = { prompts: [{ name: "hello" }] };
  w.on["prompts/get"] = { messages: [{ role: "user", content: { type: "text", text: "Say hello" } }] }; w.on["resources/read"] = { contents: [{ uri: "doc://1", text: "words" }] };
  await signedIn(b, w, { name: "Docs" }); const o = { fetchFn: w.fetchFn };
  return { b, w, read: () => M.resourceCall(env, b, UID, {}, { op: "read", server: "Docs", uri: "doc://1" }, o), type: (t) => M.expandConnectorRefs(env, b, UID, t, o), state: async () => (await list(b))[0] };
}
const AGAIN = "sign in again (Plugins, on its page)";

test("its sign-in has ended: said so to the AI and to the person, and the page says it needs a sign-in", async () => {
  for (const [ask, said] of [[(x) => x.read(), "error: the Docs connector needs the owner to " + AGAIN], [(x) => x.type("/docs:hello"), "the Docs connector's prompt could not be had: the Docs connector needs you to " + AGAIN], [(x) => x.type("See @docs:doc://1"), "@docs:doc://1 could not be read: the Docs connector needs you to " + AGAIN]]) {
    const x = await docs(); assert.equal((await ask(x)).error, undefined); assert.equal((await x.state()).status, "ok");
    x.w.end(); assert.equal((await ask(x)).error, said); assert.equal((await x.state()).status, "auth");
  }
});

test("it says no to one (403): that one only, and the connector stays signed in", async () => {
  const x = await docs(), no = (h = {}) => () => new Response("no", { status: 403, headers: h });
  x.w.on["resources/read"] = no(); assert.match((await x.read()).error, /^error: Docs said no to this one \(403, not allowed\)\. The sign-in still works/);
  assert.equal((await x.type("See @docs:doc://1")).error, "@docs:doc://1 could not be read: Docs said no to this one (403, not allowed)"); assert.equal((await x.state()).status, "ok");
  x.w.on["resources/read"] = no({ "www-authenticate": 'Bearer error="insufficient_scope", scope="docs.read"' });
  assert.equal((await x.type("See @docs:doc://1")).error, "@docs:doc://1 could not be read: the Docs connector needs more permissions for that: reconnect it (Plugins, Docs) to give them");
  const c = await x.state(); assert.equal(c.status, "ok"); assert.ok(c.needScope, "Reconnect asks for it");
});
