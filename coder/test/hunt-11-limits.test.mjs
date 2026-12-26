// Limits and odd values of connectors and plugins: at the limit it works, one over is said in words, nothing is cut in silence.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "../container/local-mcp-manage.mjs";
import { accountConnectors, makeLocalMcp, readServers, SERVERS_MAX } from "../container/local-mcp.mjs";
import * as PL from "../src/coder-plugins.mjs";
import * as MK from "../src/coder-marketplace.mjs";
import * as S from "../container/coder-mcpskills.mjs";
import { parseRule } from "../container/coder-perms.mjs";
import { contentFrom, elicitResultProblem } from "../container/coder-elicit.mjs";
import { checkToolSearchInput, runToolSearch } from "../container/coder-toolsearch.mjs";
import { addConnector, expandConnectorRefs, readConnectors, resourceCall } from "../src/coder-mcp.mjs";
import { pluginMonitorsOf } from "../container/coder-pluginmonitors.mjs";
import { pluginLspServers } from "../container/coder-lsp-plugins.mjs";
import { skillFrom } from "../container/coder-skills.mjs";
import { computer, httpMcp, local, read } from "./hunt-11-kit.mjs";
import { join } from "node:path";

const web = (o) => G.checkServer({ name: "a", kind: "web", url: "https://a.example/mcp", ...o });
const prog = (o) => G.checkServer({ name: "a", kind: "computer", command: "x", ...o });

test("a connector's name, address, headers, variables, port, scopes and client id: at and over each limit", () => {
  assert.ok(web({ name: "n".repeat(48) }).config);
  for (const name of ["", undefined, 5.5, "n".repeat(49), "a b", "é", "__proto__"]) assert.ok(web({ name }).error, String(name));
  for (const url of ["", undefined, "a.example", "ftp://a.example", "javascript:1"]) assert.match(web({ url }).error, /web address/, String(url));
  assert.ok(web({ keys: { ["H".repeat(60)]: "v" } }).config);
  for (const h of ["H".repeat(61), "a b", "a:b", ""]) assert.match(web({ keys: { [h]: "v" } }).error, /not a header name/, h);
  assert.ok(prog({ keys: { ["K".repeat(61)]: "v" } }).config);
  for (const k of ["K".repeat(62), "1A", "a-b", ""]) assert.match(prog({ keys: { [k]: "v" } }).error, /not a variable name/, k);
  for (const callbackPort of ["1", "65535", 8080]) assert.equal(web({ callbackPort }).config.oauth.callbackPort, Number(callbackPort));
  for (const callbackPort of ["0", "65536", "-1", "1.5", "x", "99999999999"]) assert.ok(web({ callbackPort }).error, callbackPort);
  assert.ok(web({ clientId: "c".repeat(300) }).config);
  for (const clientId of ["c".repeat(301), "a b"]) assert.ok(web({ clientId }).error);
  const sc = (n, l = 5) => Array.from({ length: n }, (_, i) => String(i).padEnd(l, "s")).join(" ");
  assert.equal(web({ scopes: sc(50, 200) }).config.oauth.scopes.split(" ").length, 50);
  for (const scopes of [sc(51), "s".repeat(201)]) assert.ok(web({ scopes }).error);
  for (const command of ["", "   ", undefined]) assert.match(prog({ command }).error, /command/);
  assert.ok(G.checkServer({ name: "a", kind: "other" }).error);
});

test("a connector may be named like one of JavaScript's own words, and is saved, found and removed", () => {
  const c = computer();
  try {
    for (const name of ["constructor", "toString", "hasOwnProperty"]) {
      const at = { home: c.home, folder: c.proj, scope: "user", name };
      assert.equal(G.addServer({ ...at, config: { command: "x" } }).ok, true, name);
      assert.match(G.addServer({ ...at, config: { command: "x" } }).why, /already saved/, name);
      assert.equal(read(join(c.home, ".coder.json")).mcpServers[name].command, "x");
      assert.equal(G.removeServer(at).ok, true, name);
      assert.match(G.removeServer(at).why, /No connector named/);
    }
  } finally { c.done(); }
});

test("the account's connectors stay in a chat when the site can't be reached for a moment, and go when it says there are none", async () => {
  const c = computer();
  let answer = () => new Response(JSON.stringify({ connectors: [{ name: "mcp__notes__add" }] }));
  const mcp = makeLocalMcp({ home: c.home, folder: c.proj, env: {}, account: accountConnectors({ url: "https://site.example/api/coder/model", headers: {} }, async () => answer()) });
  const names = async (fn) => { answer = fn; await mcp.refreshAccount(); return mcp.tools().map((t) => t.name); };
  try {
    assert.deepEqual(await names(answer), ["mcp__notes__add"]);
    for (const fn of [() => { throw new TypeError("fetch failed"); }, () => new Response("", { status: 503 }), () => new Response("<html>", { status: 200 })]) assert.deepEqual(await names(fn), ["mcp__notes__add"]);
    assert.deepEqual(await names(() => new Response("", { status: 401 })), []);
    assert.deepEqual(await names(() => new Response(JSON.stringify({ connectors: [] }))), []);
  } finally { await mcp.close(); c.done(); }
});

test("a rule on one connector's skills works when the connector's name holds __", () => {
  const [sk] = S.skillsForChat([{ connector: "My__Docs", uri: "skill://x/plan/SKILL.md", skill: "plan", description: "d", version: "1" }]);
  const slug = sk.mcp.slug;
  assert.ok(slug.includes("__"));
  for (const r of ["Skill(mcp__" + slug + "__*)", "Skill(mcp__" + slug + "__plan)"]) assert.equal(S.mcpSkillDecision(sk, { rules: { deny: [r] }, mode: "auto", parse: parseRule }).deny, r);
  for (const r of ["Skill(mcp__other__*)", "Skill(mcp__" + slug + "__planning)"]) assert.equal(S.mcpSkillDecision(sk, { rules: { deny: [r] }, mode: "auto", parse: parseRule }).deny, undefined);
});

test("a plugin's settings: at the most they can have they are kept whole, one over is refused, and a blank number is no number", async () => {
  const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, m = new Map();
  const b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
  const userConfig = MK.cleanUserConfig({ key: { type: "string", title: "Key", sensitive: true }, url: { type: "string", title: "Address" }, n: { type: "number", title: "Count", min: 1, max: 5 }, list: { type: "string", title: "Tags", multiple: true }, pick: { type: "string", title: "Pick", options: ["a", "b"] } });
  await b.put("coder/u1/plugins.json", JSON.stringify([{ name: "p", marketplace: "shop", version: "1", skills: [], commands: [], userConfig }]));
  const set = (values) => PL.setPluginConfig(env, b, "u1", "p@shop", values), max = PL.SETTING_MAX;
  const pem = "-----BEGIN KEY-----\n" + "k".repeat(max - 20);
  assert.equal((await set({ key: pem, url: "u".repeat(max), n: "5", list: Array(50).fill("t".repeat(500)), pick: "a" })).ok, true);
  assert.equal((await PL.readPluginSecrets(env, b, "u1"))["p@shop"].key, pem);
  const p = (await PL.readPlugins(b, "u1"))[0];
  assert.deepEqual([p.config.url.length, p.config.n, p.config.list.length, p.config.pick], [max, 5, 50, "a"]);
  assert.match((await set({ key: "k".repeat(max + 1) })).error, /Key is 10,001 characters\. It can have at most 10,000/);
  assert.match((await set({ list: Array(51).fill("t") })).error, /Tags has 51 values/);
  assert.match((await set({ list: ["t".repeat(501)] })).error, /over 500 characters/);
  assert.match((await set({ n: "6" })).error, /Count must be/);
  assert.match((await set({ n: "x" })).error, /must be a number/);
  assert.match((await set({ pick: "c" })).error, /must be one of a, b/);
  assert.equal((await set({ n: "  " })).ok, true);
  assert.equal((await PL.readPlugins(b, "u1"))[0].config.n, undefined);
  assert.equal((await PL.readPluginSecrets(env, b, "u1"))["p@shop"].key, pem, "nothing refused changed what was saved");
});

test("a saved skill's name, description and text, and how many there can be", async () => {
  const m = new Map(), b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
  const save = (o) => PL.saveSkill(b, "u1", { name: "s", description: "d", instructions: "t", ...o });
  assert.equal((await save({ name: "n".repeat(64), description: "d".repeat(250), instructions: "t".repeat(20_000) })).ok, true);
  for (const [o, why] of [[{ name: "n".repeat(65) }, /name/], [{ name: "" }, /name/], [{ name: "a b" }, /name/], [{ description: "d".repeat(251) }, /at most 250/], [{ instructions: "t".repeat(20_001) }, /at most 20,000/], [{ instructions: "  " }, /instructions/], [{ name: null }, /name/]]) assert.match((await save(o)).error, why, JSON.stringify(o).slice(0, 60));
  for (let i = 1; i < PL.SAVED_SKILLS_MAX; i++) assert.equal((await save({ name: "x" + i })).ok, true, "skill " + i);
  assert.match((await save({ name: "last" })).error, /50 saved skills, the most/);
});

test("a marketplace's lists: name, plugins and the size read", () => {
  const mk = (o) => MK.readMarketplace(JSON.stringify({ name: "shop", plugins: [], ...o }));
  assert.equal(mk({ name: "n".repeat(64) }).error, undefined);
  for (const o of [{ name: "n".repeat(65) }, { name: "" }, { plugins: {} }, { plugins: undefined }]) assert.ok(mk(o).error);
  const ps = (n) => Array.from({ length: n }, (_, i) => ({ name: "p" + i, source: "./p" }));
  assert.deepEqual([mk({ plugins: ps(1000) }).plugins.length, mk({ plugins: ps(1000) }).leftOut], [1000, undefined]);
  const over = mk({ plugins: ps(1001) });
  assert.equal(over.plugins.length, 1000);
  assert.match(over.leftOut.first[0], /p1000: past the 1000 plugins/);
  assert.match(mk({ plugins: [{ name: "big", source: "./p", hooks: { Stop: "x".repeat(100_001) } }] }).plugins[0].partsError, /over 100,000 characters/);
  assert.ok(MK.readMarketplace("nope").error);
});

test("a question's answer: fields, their size and their kinds", () => {
  const f = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ["f" + i, i]));
  assert.ok(contentFrom(f(100))); assert.equal(contentFrom(f(101)), null);
  assert.ok(contentFrom({ a: "x".repeat(32_768) })); assert.equal(contentFrom({ a: "x".repeat(32_769) }), null);
  assert.ok(contentFrom({ a: Array(100).fill("x") })); assert.equal(contentFrom({ a: Array(101).fill("x") }), null);
  assert.ok(contentFrom({ ["k".repeat(200)]: 1 })); assert.equal(contentFrom({ ["k".repeat(201)]: 1 }), null);
  for (const v of [null, [], "x", { a: null }, { a: NaN }, { a: { b: 1 } }, { a: [1] }]) assert.equal(contentFrom(v), null);
  assert.ok(elicitResultProblem({ action: "maybe" })); assert.equal(elicitResultProblem({ action: "cancel" }), "");
});

test("tool search: its query and how many it gives back", () => {
  const pool = Array.from({ length: 80 }, (_, i) => ({ type: "function", function: { name: "mcp__s__note" + i, description: "note", parameters: {} } })), deferred = new Set(pool.map((t) => t.function.name));
  const find = (a) => runToolSearch(checkToolSearchInput(a).args, { pool, deferred }).matches.length;
  for (const a of [null, {}, { query: 5 }, { query: "x", max_results: "5" }, { query: "x", max_results: null }, { query: "x", other: 1 }]) assert.match(checkToolSearchInput(a).error, /InputValidationError/, JSON.stringify(a));
  assert.equal(find({ query: "note" }), 5);
  assert.equal(find({ query: "note", max_results: 1 }), 1);
  assert.equal(find({ query: "note", max_results: 1e9 }), 80);
  assert.equal(find({ query: "", max_results: 5 }), 0);
  assert.equal(find({ query: "note " + "z ".repeat(20_000), max_results: 5 }), 5);
  assert.equal(find({ query: "select:" + pool.slice(0, 64).map((t) => t.function.name).join(",") }), 64);
  assert.equal(find({ query: "select:" + pool.slice(0, 65).map((t) => t.function.name).join(",") }), 64);
  assert.equal(find({ query: "+((( [", max_results: 5 }), 0);
});

test("the 51st connector of a folder is named with the reason, and a resource in many pieces comes back whole", async () => {
  const servers = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ["s" + i, { command: "x" + i }]));
  const c = computer(servers(SERVERS_MAX + 1));
  try {
    const rows = readServers({ home: c.home, folder: c.proj, env: {} });
    assert.equal(rows.length, 51);
    assert.equal(rows.filter((r) => r.status === "ready").length, 50);
    assert.match(rows.find((r) => r.status === "skipped").why, /at most 50 connectors/);
  } finally { c.done(); }
  const many = { capabilities: { tools: {}, resources: {}, prompts: {} } }, long = "note://" + "l".repeat(1500);
  const h = await httpMcp({ init: many, more: {
    "resources/list": () => ({ resources: [{ uri: long, name: "long" }] }), "resources/read": (m) => ({ contents: m.params.uri === long ? [{ uri: long, text: "LONG" }] : Array.from({ length: 51 }, (_, i) => ({ uri: m.params.uri, text: "part " + i })) }),
    "prompts/list": () => ({ prompts: Array.from({ length: 60 }, (_, i) => ({ name: "p" + i })) }), "prompts/get": (m) => ({ messages: [{ role: "user", content: { type: "text", text: "said " + m.params.name } }] }),
  } });
  const d = computer({ docs: { type: "http", url: h.url } }), mcp = local(d);
  const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.example" }, m = new Map();
  const b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
  const fetchFn = (u, i) => fetch(String(u).replace("https://mcp.example.com", h.origin), i);
  try {
    await mcp.sync();
    const here = await mcp.resources({ op: "read", server: "docs", uri: "note://many" });
    assert.equal(here.contents.length, 51);
    await addConnector(env, b, "u1", { name: "docs", url: "https://mcp.example.com/mcp", fetchFn });
    assert.equal((await resourceCall(env, b, "u1", {}, { op: "read", server: "docs", uri: "note://many" }, { fetchFn })).contents.length, 51);
    const [k] = await readConnectors(b, "u1");
    assert.equal(k.resources[0].uri, long);
    assert.match((await expandConnectorRefs(env, b, "u1", "/docs:p59", { fetchFn })).text, /said p59/);
  } finally { await mcp.close(); h.close(); d.done(); }
});

test("a plugin's monitors and language servers, and a skill's tool lists: at the limit all are used, one over is said", () => {
  const mon = (n, command = "x") => pluginMonitorsOf("/p", { monitors: Array.from({ length: n }, (_, i) => ({ name: "m" + i, command, description: "d" })) }, () => null, "p");
  assert.deepEqual([mon(20).monitors.length, mon(20).errors], [20, []]);
  assert.deepEqual([mon(21).monitors.length, mon(21).errors], [20, ["only its first 20 monitors are used"]]);
  assert.equal(mon(1, "c".repeat(10_000)).monitors[0].command.length, 10_000);
  assert.deepEqual(mon(1, "c".repeat(10_001)), { monitors: [], errors: ["monitor \"m0\" is not used: its command is over 10,000 characters"] });
  const lsp = (n) => pluginLspServers("/p", { entry: Object.fromEntries(Array.from({ length: n }, (_, i) => ["l" + i, { command: "x", extensionToLanguage: { [".e" + i]: "t" } }])) });
  assert.deepEqual([Object.keys(lsp(30).servers).length, lsp(30).errors.length], [30, 0]);
  assert.match(lsp(31).errors.join(), /only the first 30 language servers/);
  const sk = skillFrom("---\ndescription: d\ndisallowed-tools: " + Array.from({ length: 80 }, (_, i) => "T" + i).join(", ") + "\n---\nx", "s", "/s");
  assert.equal(sk.disallowed.length, 80, "a tool the skill shuts out stays out, however long the list");
});
