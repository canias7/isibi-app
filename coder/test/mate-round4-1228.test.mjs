// WHAT THE FOURTH ROUND OF LIVE TESTS FOUND (2026-12-28). No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { callTrouble } from "../container/gloopy-sitetools.mjs";
import { GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";

test("a site's tool with a big input: what is wrong is said with the part it is about, never cut before it", () => {
  const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ["field" + i, { type: "string", description: "One of the many things this checkout can take, said at length " + i }]));
  const schema = { type: "object", required: ["checkout"], properties: { checkout: { type: "object", properties: { context: { type: "object", properties: many }, fulfillment: { type: "object", required: ["methods"], properties: { methods: { type: "array", items: { type: "object", properties: { id: { type: "string" }, destinations: { type: "array", items: { type: "object", properties: { street: { type: "string" } } } } } } } } } } } } };
  assert.match(callTrouble({ schema }, { checkout: { fulfillment: {} } }), /^not done: input\.checkout\.fulfillment\.methods is missing\. input\.checkout\.fulfillment takes \{ methods\*: list of \{ id: string, destinations: list of/);
  assert.match(callTrouble({ schema }, { checkout: { fulfillment: { methods: [{ address: 1 }] } } }), /address is not one of its inputs \(id, destinations\)\. input\.checkout\.fulfillment\.methods\[0\] takes \{ id: string, destinations: list of \{ street: string/);
  assert.match(callTrouble({ schema: { type: "object", required: ["a"], properties: { a: { type: "string" } } } }, {}), /input\.a is missing\. It takes \{ a\*: string \}$/);
  assert.equal(callTrouble({ schema }, { checkout: {} }), "");
});

test("an order's photo is the app's to find: the tools say not to run a command for it", () => {
  const p = GLOOPY_TOOLS.find((t) => t.function.name === "pay").function.parameters.properties.items.items.properties.picture.description;
  assert.match(p, /leave it out/); assert.match(p, /never run a command/);
});
