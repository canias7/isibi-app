// THE REST OF THE CONNECTORS' SIGN-INS (2026-12-29): a chat's own header never takes the sign-in's place; GitHub's sign-in is cancelled when it had
// run out too; who goes from a team takes their sign-ins with them; a sign-in begun is kept sealed. Made-up servers only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { modernHeaders, withExtra } from "../src/coder-mcp-era.mjs";
import { cancelGithub, seal, saveConnection, userToken } from "../src/coder-github.mjs";
import { lettingGo } from "../src/connector-signout.mjs";
import * as M from "../src/coder-mcp.mjs";
import { FLOW_MS, flowKey, keepFlow, takeFlow } from "../src/signin-records.mjs";
import { world } from "./team-fakes.mjs";
import { argsFor, itemsOf, readList } from "../container/gloopy-watch.mjs";
import { watchAsk } from "../src/gloopy-watches.mjs";
import { keepLive, livePress } from "../src/mate-live.mjs";
import { keepPages } from "./fixtures/mate-pages.mjs";

test("CR1 a chat's own header goes along, and never in place of the sign-in or the request's own, on either protocol and in any case", () => {
  const h = modernHeaders({ method: "tools/call", params: { name: "look" } }, "2026-07-28", "real", { Authorization: "Bearer mine", "X-Team": "a", "Mcp-Param-Q": "1", "MCP-Method": "other" });
  assert.deepEqual([h.authorization, h.Authorization, h["mcp-method"], h["MCP-Method"], h["X-Team"], h["Mcp-Param-Q"]], ["Bearer real", undefined, "tools/call", undefined, "a", "1"]);
  // (With no sign-in of its own, the chat's is the one that goes.)
  assert.equal(modernHeaders({ method: "tools/call", params: {} }, "2026-07-28", "", { Authorization: "Bearer mine" }).Authorization, "Bearer mine");
  assert.deepEqual(withExtra({ authorization: "Bearer real" }, { AUTHORIZATION: "x", a: "1" }), { authorization: "Bearer real", a: "1" });
});

const KEY = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), GITHUB_APP_CLIENT_ID: "app1", GITHUB_APP_CLIENT_SECRET: "pretend" }, J = (v, s = 200) => new Response(s === 204 ? null : JSON.stringify(v), { status: s });
test("CR2 GitHub's sign-in that had run out is renewed, and the new one cancelled; one still good is cancelled as it is; disconnected during a renewal it doesn't come back", async () => {
  const seen = [], fetchFn = async (u, i) => { seen.push([i.method, new URL(u).pathname, JSON.parse(i.body)]); return String(u).includes("/access_token") ? J({ access_token: "new", refresh_token: "r2", expires_in: 28800 }) : J(null, 204); };
  assert.equal(await cancelGithub(KEY, { box: await seal(KEY, { access: "old", refresh: "r1", expires: Date.now() - 1 }) }, fetchFn), true);
  assert.deepEqual(seen.map(([m, p, b]) => [m, p, b.refresh_token || b.access_token]), [["POST", "/login/oauth/access_token", "r1"], ["DELETE", "/applications/app1/token", "new"]]); seen.length = 0;
  await cancelGithub(KEY, { box: await seal(KEY, { access: "good", refresh: "r1", expires: Date.now() + 3600_000 }) }, fetchFn); assert.deepEqual(seen.map((x) => x[2]), [{ access_token: "good" }]);
  assert.equal(await cancelGithub(KEY, { box: await seal(KEY, { access: "old", refresh: "r1", expires: 1 }) }, async () => J({ error: "bad_refresh_token" })), false, "refused: said as not cancelled, never thrown");
  const m = new Map(), b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); return {}; }, delete: async (k) => { m.delete(k); } }; seen.length = 0;
  await saveConnection(KEY, b, "u1", { access: "old", refresh: "r1", expires: 1 }, "octo");
  assert.equal(await userToken(KEY, b, "u1", { fetchFn: async (u, i) => { if (String(u).includes("/access_token")) m.delete("coder/u1/github.json"); return fetchFn(u, i); } }), null);
  assert.ok(!m.has("coder/u1/github.json")); assert.deepEqual(seen.at(-1).slice(0, 2), ["DELETE", "/applications/app1/token"]);
});

test("CR3 who is removed from a team, or leaves it, takes their own sign-ins with them, here and at the services; the others' and the shared connector go on; back again, they sign in again", async () => {
  for (const how of ["remove", "leave"]) {
    const w = world(), real = globalThis.fetch, cancelled = [];
    globalThis.fetch = async (u, i = {}) => { const at = String(u); if (at === "https://id.acme.example/revoke") { cancelled.push(new URLSearchParams(String(i.body)).get("token")); return J({}); } if (at.includes("/applications/")) { cancelled.push(JSON.parse(i.body).access_token); return J(null, 204); } return real(u, i); };
    try {
      Object.assign(w.env, { GITHUB_APP_CLIENT_ID: "app1", GITHUB_APP_CLIENT_SECRET: "pretend", GITHUB_APP_SLUG: "pretend", CODER_PUBLIC_URL: "https://coder.test" }); if (!w.env.CODER_TOKEN_KEY) w.env.CODER_TOKEN_KEY = KEY.CODER_TOKEN_KEY;
      const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), url = "/team/" + t.id, L = await w.join(t, ana, leo), N = await w.join(t, ana, mia);
      const conn = async (n) => ({ id: "cacme00001", name: "Acme", url: "https://mcp.acme.example/mcp", auth: "oauth", status: "ok", at: 1, tools: [], box: await seal(w.env, { oauth: { access: n + "-a", refresh: n + "-r", expires: 0, client: { id: n }, endpoint: "https://id.acme.example/token", revoke: "https://id.acme.example/revoke" } }) });
      for (const [p, n] of [[L.place, "leo"], [N.place, "mia"]]) { await w.bucket.put(M.listKey(p), JSON.stringify([await conn(n), { ...(await conn(n)), id: "ckey000001", name: "Keyed", auth: "key", box: await seal(w.env, { key: "k-" + n }) }])); await saveConnection(w.env, w.bucket, p, { access: n + "-hub", refresh: "", expires: 0 }, n); }
      assert.equal((await (how === "remove" ? ana.post(url + "/remove", { uid: leo.id }) : leo.post(url + "/leave", {}))).status, 200);
      const [a, k] = JSON.parse(await (await w.bucket.get(M.listKey(L.place))).text()); assert.deepEqual([a.name, a.status, a.box, k.status, k.box], ["Acme", "auth", undefined, "auth", undefined]);
      assert.equal(await w.bucket.get("coder/" + L.place + "/github.json"), null); assert.deepEqual([...cancelled].sort(), ["leo-a", "leo-hub", "leo-r"]);
      const other = JSON.parse(await (await w.bucket.get(M.listKey(N.place))).text()); assert.ok(other.every((c) => c.box && c.status === "ok")); assert.ok(await w.bucket.get("coder/" + N.place + "/github.json"));
    } finally { globalThis.fetch = real; w.end(); }
  }
});

test("CR4 a sign-in that was begun is kept sealed and used once; one from the version before is read as it is; nothing is kept when it can't be sealed", async () => {
  const m = new Map(), b = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }, env = { ...KEY, CODER_BUCKET: b }, now = 1000;
  assert.equal(await keepFlow(env, "s1", { h: "h", provider: "google", verifier: "SECRET-V" }, now), true); assert.ok(!m.get(flowKey("s1")).includes("SECRET-V") && !m.get(flowKey("s1")).includes("google"));
  assert.deepEqual(await takeFlow(env, "s1"), { h: "h", provider: "google", verifier: "SECRET-V", x: now + FLOW_MS }); assert.equal(await takeFlow(env, "s1"), null);
  m.set(flowKey("s2"), JSON.stringify({ h: "h", verifier: "v", x: 5 })); assert.deepEqual(await takeFlow(env, "s2"), { h: "h", verifier: "v", x: 5 });
  assert.equal(await keepFlow({ CODER_BUCKET: b }, "s3", { verifier: "v" }, now), false); assert.equal(m.size, 0);
});

test("CR5 Disconnect cancels at the service when the other connector on the same app is known to be somebody else's: by who signed in, by the address each said, or asked now; where it can't be told it stays, and the page is told which", async () => {
  const U = "https://mcp.acme.example/mcp", AS = "https://id.acme.example", UID = "u1", env = { ...KEY };
  const made = async (id, name, n, o = {}, more = {}) => ({ id, name, url: U, auth: "oauth", status: "ok", at: 1, tools: [], mates: false, ...more, box: await seal(env, { oauth: { access: n, refresh: "", expires: 0, client: { id: "app" }, endpoint: AS + "/token", revoke: AS + "/revoke", scopes: "openid", ...o } }) });
  const go = async (a, b, people = null) => {
    const m = new Map([[M.listKey(UID), JSON.stringify([a, b])]]), tag = new Map(); let n = 0; const cancelled = [], jobs = []; let told = null;
    const bucket = { get: async (k) => (m.has(k) ? { httpEtag: '"' + (tag.get(k) || 0) + '"', text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); tag.set(k, ++n); return {}; }, delete: async (k) => { m.delete(k); }, list: async () => ({ objects: [] }) };
    const fetchFn = async (u, i = {}) => { const at = String(u); if (at === AS + "/revoke") { cancelled.push(new URLSearchParams(i.body).get("token")); return J({}); } if (at === AS + "/me") { const p = people && people[i.headers.authorization.slice(7)]; return p ? J({ sub: p }) : J({}, 401); } if (at.includes("oauth-protected-resource")) return J({ resource: U, authorization_servers: [AS] }); if (at.startsWith(AS + "/.well-known/")) return J({ issuer: AS, authorization_endpoint: AS + "/a", token_endpoint: AS + "/token", code_challenge_methods_supported: ["S256"], ...(people ? { userinfo_endpoint: AS + "/me" } : {}) }); return J({}, 404); };
    await lettingGo(env, bucket, UID, () => M.removeConnector(bucket, UID, a.id), { fetchFn, later: (p) => jobs.push(p), tell: (l) => { told = l; } }); await Promise.all(jobs); return [cancelled, told];
  };
  const A = (o, x) => made("caaaaaaa1", "Acme Mail", "t1", o, x), B = (o, x) => made("cbbbbbbb1", "Acme Files", "t2", o, x), stays = [[], [{ name: "Acme Mail", other: "Acme Files" }]], ends = [["t1"], []];
  assert.deepEqual(await go(await A({ who: "p1" }), await B({ who: "p2" })), ends); assert.deepEqual(await go(await A({ who: "p1" }), await B({ who: "p1" })), stays);
  assert.deepEqual(await go(await A({}, { as: "ana@x.y" }), await B({}, { as: "leo@x.y" })), ends); assert.deepEqual(await go(await A({}, { as: "Ana@x.y" }), await B({}, { as: "ana@x.y" })), stays);
  assert.deepEqual(await go(await A(), await B(), { t1: "ana", t2: "leo" }), ends); assert.deepEqual(await go(await A(), await B({ who: "with-a-workspace" }), { t1: "ana", t2: "ana" }), stays);
  assert.deepEqual(await go(await A(), await B(), { t1: "ana" }), stays, "one of them can't be asked"); assert.deepEqual(await go(await A(), await B()), stays);
  assert.deepEqual(await go(await A(), await B({ client: { id: "other" } })), ends);
});

const RO = { annotations: { readOnlyHint: true }, readOnly: true }, listTool = (props = {}) => ({ name: "list_orders", ...RO, inputSchema: { type: "object", properties: props } });
test("CR6 more new things than one reading brings: the list is read once more, longer; what may still be left is said; a tool that can't, or refuses, keeps the first answer", async () => {
  const all = (n) => Array.from({ length: n }, (_, i) => ({ id: "o" + (n - i), title: "Order " + (n - i) })), w = { kind: "app", on: ["new"], seen: { o1: "s" }, at: 0, looked: [""] };
  const go = async (t, n, most = Infinity) => { const asked = [], a = argsFor(w, { name: "Shop", url: "" }, t), r = await readList(w, t, a, async (x) => { asked.push(x.limit); return x.limit > most ? { trouble: "too many" } : { text: JSON.stringify({ items: all(n).slice(0, Number(x.limit) || 25) }) }; }, itemsOf, false); return [asked, r.at.items.length, r.more]; };
  assert.deepEqual(await go(listTool({ limit: { type: "integer" } }), 40), [[25, 100], 40, false]); assert.deepEqual(await go(listTool({ limit: { type: "integer" } }), 300), [[25, 100], 100, true]);
  assert.deepEqual(await go(listTool({ limit: { type: "string" } }), 40), [["25", "100"], 40, false]); assert.deepEqual(await go(listTool({ limit: { type: "integer", maximum: 50 } }), 60), [[25, 50], 50, true]);
  assert.deepEqual(await go(listTool({ limit: { type: "integer" } }), 40, 30), [[25, 100], 25, true]); assert.deepEqual(await go(listTool({ limit: { type: "integer", maximum: 25 } }), 40), [[25], 25, true]);
  // (One it knew among them: nothing was missed, and it is read once.)
  assert.deepEqual(await go(listTool({ limit: { type: "integer" } }), 20), [[25], 20, false]);
});

const mem = () => { const m = new Map(), tag = new Map(); let n = 0; return { m, get: async (k) => (m.has(k) ? { httpEtag: '"' + (tag.get(k) || 0) + '"', text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); tag.set(k, ++n); return {}; }, delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }) }; };
test("CR7 a Mate's alert shows how its app is now: put right, its old trouble is gone at once; gone wrong, it is said at once; what only a look can tell stays", async () => {
  const b = mem(), env = { CODER_BUCKET: b }, base = { id: "cshop00001", name: "Shop", url: "https://s.example/mcp", auth: "oauth", status: "ok", at: 1, box: { iv: "x", ct: "y" }, tools: [listTool({ limit: { type: "integer" } })] };
  const shown = async (c, trouble, more = {}) => { b.m.set(M.listKey("u1"), JSON.stringify(c ? [{ ...base, perms: { list_orders: "allow" }, ...c }] : [])); b.m.set("coder/u1/gloopy/watches.json", JSON.stringify({ items: [{ id: "w0123456789", name: "Orders", kind: "app", connector: "cshop00001", app: "Shop", when: "an order comes", on: ["changed"], minutes: 60, at: 1, next: 9e15, until: 9e15, again: true, trouble, ...more }] })); return (await watchAsk(env, b, { uid: "u1", email: "a@x.y", page: true }, { action: "list" })).watches[0].trouble; };
  const asks = "Mate can’t look at Shop by itself. Its lists are not set to Always allow on the Permissions page.";
  const allow = {};
  assert.equal(await shown(allow, undefined), undefined, "set to Always allow"); assert.equal(await shown(allow, asks), undefined, "the permission was given"); assert.equal(await shown(allow, "Connect Shop again in Plugins."), undefined, "signed in again"); assert.equal(await shown(allow, "Shop is turned off in Plugins."), undefined);
  assert.equal(await shown(allow, "Shop didn't answer the way it should."), "Shop didn't answer the way it should.");
  assert.equal(await shown({ ...allow, status: "auth" }, undefined), "Connect Shop again in Plugins."); assert.equal(await shown(null, undefined), "Connect Shop in Plugins first.");
  assert.equal(await shown({ ...allow, needScope: "Bearer" }, "Shop needs more access for this. Press Reconnect on its page in Plugins."), "Shop needs more access for this. Press Reconnect on its page in Plugins.");
});

test("CR8 a live page follows its app over a disconnect and connect with the same account, and never another account's", async () => {
  const P = "pabcdefghij", b = mem(), app = (id, as, more = {}) => ({ id, name: "Shop", url: "https://s.example/mcp", auth: "oauth", status: "ok", at: 1, perms: { count: "allow" }, box: { iv: id, ct: id }, ...(as ? { as } : {}), tools: [{ name: "count", readOnly: true, inputSchema: {} }], ...more }), set = (...l) => b.m.set(M.listKey("u1"), JSON.stringify(l));
  const press = async (now) => { const calls = [], r = await livePress({ env: {}, bucket: b, uid: "u1", on: true, schedules: async () => ({ items: [] }), body: { refresh: P }, now, call: async (_e, _b, _u, id, _t, input, o) => { calls.push([id, o.account, input.account]); return { text: "7" }; } }); return [calls, r.body.live.values[0].error]; };
  const keep = async (input = {}) => keepLive(b, "u1", [{ id: P, live: { values: [{ id: "n", name: "Open", plugin: "cshop00001", tool: "count", input }], buttons: [] } }]);
  await keepPages(b, "u1", [{ id: P, title: "Shop", html: "<p>" }]); set(app("cshop00001", "ana@x.y")); await keep(); let now = Date.now(); const next = () => (now += 120_000), gone = /isn’t connected any more/;
  assert.deepEqual((await press(now))[0], [["cshop00001", "", undefined]]);
  set(app("cshop00002", "Ana@x.y")); let [calls, bad] = await press(next()); assert.deepEqual([calls, bad], [[["cshop00002", "cshop00002", undefined]], ""]);
  for (const other of [app("cshop00003", "leo@x.y"), app("cshop00003", ""), app("cshop00003", "ana@x.y", { url: "https://other.example/mcp" })]) { set(other); [calls, bad] = await press(next()); assert.equal(calls.length, 0); assert.match(bad, gone); }
  // Among several accounts of the new one: hers.
  set(app("cshop00004", "leo@x.y", { accounts: [{ id: "aana00001", side: "mates", n: 2, at: 1, auth: "oauth", status: "ok", as: "ana@x.y", box: { iv: "a", ct: "a" } }] })); [calls, bad] = await press(next()); assert.deepEqual(calls.map((q) => [q[0], q[1]]), [["cshop00004", "aana00001"]]);
  // Whose it was is not known: never followed.
  set(app("cshop00001", "")); await keep(); set(app("cshop00002", "ana@x.y")); [calls, bad] = await press(next()); assert.equal(calls.length, 0); assert.match(bad, gone);
});
