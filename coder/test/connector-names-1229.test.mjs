// CONNECTORS WHOSE NAMES ARE TYPED THE SAME, LONG LISTS OF CHANGES, A TEAM'S ADDRESSES, AND WHAT THE GUIDE SAYS (2026-12-29). No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { M, UID, store, service, browser, list, envOf } from "./fixtures/signin-rig.mjs";
import { world } from "./team-fakes.mjs";
import { connectorOff } from "../src/team-shared.mjs";

const NAMES = ["متجري", "החנות שלי", "私の店"], HOSTS = ["a", "b", "c"].map((x) => "https://" + x + ".test/mcp");
const shops = () => service({ open: true, caps: { tools: {}, prompts: {}, resources: {} }, on: {
  "prompts/list": (m, H) => ({ prompts: [{ name: "report", description: "from " + H }] }), "resources/list": (m, H) => ({ resources: [{ uri: "file:///notes", name: "Notes of " + H }] }),
  "prompts/get": (m, H) => ({ messages: [{ role: "user", content: { type: "text", text: "words of " + H } }] }), "resources/read": (m, H) => ({ contents: [{ uri: m.params.uri, text: "file of " + H }] }) } });

test("CN1 three connectors named in other letters: each has its own typed name, and gives its own file and prompt", async () => {
  const w = shops(), b = store(), env = envOf(b), go = browser(b, w);
  for (const [i, name] of NAMES.entries()) assert.equal((await go("POST", "/connectors", { name, url: HOSTS[i] })).status, 200);
  const l = (await go("GET", "/connectors")).data.connectors.sort((x, y) => HOSTS.indexOf(x.url) - HOSTS.indexOf(y.url)); // (The list is from A to Z; here, as they were added.)
  assert.deepEqual(l.map((c) => c.resources[0].mention), ["@x:file:///notes", "@x2:file:///notes", "@x3:file:///notes"]); assert.deepEqual(l.map((c) => c.prompts[0].command), ["/x:report", "/x2:report", "/x3:report"]);
  for (const [i, h] of ["a.test", "b.test", "c.test"].entries()) {
    assert.match((await M.expandConnectorRefs(env, b, UID, "See " + l[i].resources[0].mention, { fetchFn: w.fetchFn })).text, new RegExp("file of " + h)); assert.match((await M.expandConnectorRefs(env, b, UID, l[i].prompts[0].command, { fetchFn: w.fetchFn })).text, new RegExp("words of " + h));
  }
  // One alone, after a change, has the same name; and one turned off keeps the others'.
  const third = await go("POST", "/connectors/" + l[2].id + "/state", { disabled: false }); assert.equal(third.data.connector.resources[0].mention, "@x3:file:///notes");
  await go("POST", "/connectors/" + l[0].id + "/state", { disabled: true }); assert.match((await M.expandConnectorRefs(env, b, UID, "See @x2:file:///notes", { fetchFn: w.fetchFn })).text, /file of b\.test/);
  assert.ok(![...b.m].some(([, o]) => /"typed"/.test(o.v)), "the number is worked out, never kept");
});

test("CN2 names that differ stay as they were typed, and a number never takes another's name", () => {
  const typed = (...n) => M.typedNames(n.map((name) => ({ name }))).map(M.typedOf);
  assert.deepEqual(typed("Notion", "My Shop", "Linear"), ["notion", "my-shop", "linear"].map((x, i) => typed(["Notion", "My Shop", "Linear"][i])[0]));
  assert.deepEqual(typed("م", "x2", "店"), ["x", "x2", "x3"]); assert.deepEqual(typed("م", "店", "x2"), ["x", "x3", "x2"]);
  const long = typed(...Array.from({ length: 12 }, () => "A very long name of a connector")); assert.equal(new Set(long).size, 12); assert.ok(long.every((n) => n.length <= 20));
});

test("CN3 more than 50 tools changed: all are counted, so the page can say how many", () => {
  const t = (n, d) => Array.from({ length: n }, (_, i) => ({ name: "t" + i, description: d, inputSchema: {} }));
  assert.equal(M.toolChanges(t(300, "a"), t(300, "b")).changed.length, 300); assert.equal(M.toolChanges([], t(300, "b")).added.length, 300);
});

test("CN4 a team's connector is one server at /sse and at /mcp: shared, off, and on the admin's list", async () => {
  const s = { off: { connectors: [], custom: true }, connectors: [{ url: "https://acme.test/sse", on: true }] };
  for (const [u, off] of [["https://acme.test/sse", false], ["https://acme.test/mcp", false], ["https://acme.test/sse/", false], ["https://acme.test/other", true], ["https://acme.test.evil.test/mcp", true]]) assert.equal(connectorOff(s, u, false), off, u);
  assert.equal(connectorOff({ ...s, connectors: [{ url: "https://acme.test/sse", on: false }] }, "https://acme.test/mcp", false), true, "one no longer shared");
  const w = world(); try {
    const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, on = async (name) => (await ana.get(url + "/shared")).d.apps.find((a) => a.name === name).on;
    assert.equal((await ana.post(url + "/connector", { name: "Stock", url: "https://stock.example/sse" })).status, 200); assert.equal(await on("Stock"), true); assert.equal(await on("Airtable"), true);
    for (const u of ["https://stock.example/mcp", "https://mcp.airtable.com/sse"]) assert.equal((await ana.post(url + "/part", { url: u, on: false })).status, 200);
    assert.equal(await on("Stock"), false); assert.equal(await on("Airtable"), false);
  } finally { w.end(); }
});

test("CN5 the guide says what is there: how many connectors, where one is turned off, and what a Mate's card offers", () => {
  const g = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8"), n = M.CATALOG.length;
  const said = Number((/Discover<\/b> lists about (\d+) ready ones/.exec(g) || [])[1]); assert.ok(Math.abs(said - n) <= 10, said + " said, " + n + " there"); assert.ok(!/connectors button by the message box/.test(g));
  const mate = g.slice(g.indexOf('id="conn-gloopy"'), g.indexOf('id="conn-more"')); assert.match(mate, /<b>Allow<\/b>, for that one time, or <b>Not now<\/b>/); assert.doesNotMatch(mate, /Always allow|Needs approval|Allow once|Deny/);
});
