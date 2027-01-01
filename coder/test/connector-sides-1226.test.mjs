// CODER'S CONNECTORS AND THE MATES' ARE APART (2026-12-26): each side has its own list, its own on and off, and its own Allow, Ask and Never.
// What was connected before is on both sides, each with the settings it had, and one sign-in under both. A stand-in connector server and
// sign-in server; the real Worker's code; no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/coder-mcp.mjs";

const URL1 = "https://mcp.example.com/mcp", KEY = Buffer.alloc(32, 7).toString("base64");
function bucketOf(start = {}) {
  const m = new Map(Object.entries(start).map(([k, v]) => [k, JSON.stringify(v)]));
  let n = 0; const tag = new Map([...m.keys()].map((k) => [k, "e" + ++n]));
  const of = (k) => ({ text: async () => m.get(k), json: async () => JSON.parse(m.get(k)), etag: tag.get(k), httpEtag: '"' + tag.get(k) + '"' });
  return { m, puts: [], async get(k) { return m.has(k) ? of(k) : null; },
    async put(k, v, o) { const w = o && o.onlyIf, c = w && (typeof w.get === "function" ? w : new Headers({ "if-match": '"' + w.etagMatches + '"' })), at = c && c.get("if-match"); if (c && ((at && at !== '"' + tag.get(k) + '"') || (c.get("if-none-match") === "*" && m.has(k)))) return null; m.set(k, String(v)); tag.set(k, "e" + ++n); this.puts.push(k); return of(k); },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
const j = (v, s = 200, h = {}) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json", ...h } });
const TOOLS = [{ name: "find", description: "Find", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } }, { name: "make", description: "Make", inputSchema: { type: "object", properties: {} } }];
/** Servers at any https://<x>.example.com/mcp; a sign-in at auth.example.com whose refresh tokens work once each. `o.signIn`, `o.register`: how it is. */
function net(o = {}) {
  const w = { calls: [], refresh: "r0", access: "a0", n: 0, tools: TOOLS, asked: [] };
  w.fetchFn = async (url, init = {}) => {
    const u = String(url), h = init.headers || {}; w.asked.push(u);
    if (o.dead && u.includes(o.dead)) throw new TypeError("no such host");
    if (o.signIn && u.includes("/.well-known/oauth-protected-resource")) return j({ resource: URL1, authorization_servers: ["https://auth.example.com"] });
    if (u === "https://auth.example.com/.well-known/oauth-authorization-server") return j({ issuer: "https://auth.example.com", authorization_endpoint: "https://auth.example.com/authorize", token_endpoint: "https://auth.example.com/token", ...(o.register === false ? {} : { registration_endpoint: "https://auth.example.com/register" }) });
    if (u === "https://auth.example.com/register") return o.refuse ? j({ error: "access_denied" }, 403) : j({ client_id: "client-1" }, 201);
    if (u === "https://auth.example.com/token") {
      const f = new URLSearchParams(init.body);
      if (f.get("grant_type") === "refresh_token" && f.get("refresh_token") !== w.refresh) return j({ error: "invalid_grant" }, 400);
      w.n++; w.access = "a" + w.n; w.refresh = "r" + w.n; return j({ access_token: w.access, refresh_token: w.refresh, expires_in: 3600 });
    }
    if (!/^https:\/\/[a-z0-9-]+\.example\.com\/mcp$/.test(u)) return new Response("not found", { status: 404 });
    if (o.signIn && h.authorization !== "Bearer " + w.access) return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp"' } });
    const msg = JSON.parse(init.body); if (!("id" in msg)) return new Response(null, { status: 202 });
    if (msg.method === "tools/call") w.calls.push([new URL(u).hostname.split(".")[0], msg.params.name]);
    return j({ jsonrpc: "2.0", id: msg.id, result: msg.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } : msg.method === "tools/list" ? { tools: w.tools } : { content: [{ type: "text", text: "did " + msg.params.name }] } }, 200, { "mcp-session-id": "s" });
  };
  return w;
}
const BASE = M.listKey("u1"), OWN = M.matesKey("u1"), rec = (id, name, x = {}) => ({ id, name, url: "https://" + name.toLowerCase() + ".example.com/mcp", auth: "none", status: "ok", at: 1, tools: TOOLS.map((t) => ({ name: t.name, description: t.description, readOnly: !!t.annotations })), ...x });
const names = async (b, side) => (await M.readConnectors(b, "u1", side)).map((c) => c.name), one = async (b, id, side) => (await M.readConnectors(b, "u1", side)).find((c) => c.id === id);
const raw = (b, k) => JSON.parse(b.m.get(k) || "[]");
const COOKIE = { u: { id: "u1", email: "me@x.y" } };
/** The Worker itself, with one Mate's machine that keeps what it was sent. */
async function worker(b, w, extra = {}) {
  const { handleCoder } = await import("../src/coder-routes.mjs");
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: KEY, CODER_BUCKET: b, CODER_PUBLIC_URL: "https://gofarther.example", ...extra }, sent = [], s = { env, sent, state: null };
  const deps = { fetchFn: w.fetchFn, authUser: async () => COOKIE.u, container: () => ({ fetch: async (req) => { const p = new URL(req.url).pathname; sent.push({ path: p, body: req.method === "POST" ? await req.json() : null }); return j(p === "/state" && s.state ? s.state : { ok: true }); } }) };
  s.go = async (p, method = "GET", body, h = {}) => { const r = await handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + p, { method, headers: { Authorization: "Bearer ok", "content-type": "application/json", ...h }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, {}, deps), t = await r.text(); let d = null; try { d = JSON.parse(t); } catch { /* a redirect */ } return { status: r.status, d, to: r.headers.get("location") || "", cookie: r.headers.get("set-cookie") || "" }; };
  return s;
}

test("CS1 what was connected before is on both sides with its settings, and reading it writes nothing; a change on one side leaves the other as it was, whichever changes first", async () => {
  for (const first of ["coder", "mates"]) {
    const other = first === "coder" ? "mates" : "coder", b = bucketOf({ [BASE]: [rec("c1notes", "Notes", { perms: { make: "ask" }, box: "sealed" }), rec("c2mail0", "Mail", { disabled: true })] }), was = b.m.get(BASE);
    for (const s of M.SIDES) assert.deepEqual((await M.readConnectors(b, "u1", s)).map((c) => [c.id, !!c.disabled, (c.perms || {}).make || "", c.box || ""]), [["c1notes", false, "ask", "sealed"], ["c2mail0", true, "", ""]]);
    assert.equal(b.m.get(BASE), was); assert.deepEqual(b.puts, []);
    await M.setPerms(b, "u1", "c1notes", { tool: "make", perm: "block", side: first }); await M.setConnectorState(b, "u1", "c1notes", { disabled: true, side: first });
    assert.deepEqual([(await one(b, "c1notes", first)).perms.make, (await one(b, "c1notes", first)).disabled], ["block", true]);
    assert.deepEqual([(await one(b, "c1notes", other)).perms.make, !!(await one(b, "c1notes", other)).disabled], ["ask", false], other);
    await M.setPerms(b, "u1", "c1notes", { group: "all", perm: "allow", side: other });
    assert.equal((await one(b, "c1notes", first)).perms.make, "block"); assert.equal(b.m.has(OWN), false, "still one record, with one sign-in");
    assert.ok(!("mates" in (await one(b, "c1notes", "coder"))) && !("mates" in (await one(b, "c1notes", "mates"))), "how it is kept is not shown");
  }
});

test("CS2 Turn off all is each side's own; until one side changes it, the one from before holds for both", async () => {
  const set = async (b) => Promise.all(M.SIDES.map(async (s) => (await M.readConnectorSettings(b, "u1", s)).allOff));
  let b = bucketOf({ "connectors/u1-settings.json": { allOff: true } });
  assert.deepEqual(await set(b), [true, true]); await M.writeConnectorSettings(b, "u1", { allOff: false }, "mates"); assert.deepEqual(await set(b), [true, false]);
  b = bucketOf({ "connectors/u1-settings.json": { allOff: true } }); await M.writeConnectorSettings(b, "u1", { allOff: false }); assert.deepEqual(await set(b), [false, true]);
  await M.writeConnectorSettings(b, "u1", { allOff: true }); assert.deepEqual(await set(b), [true, true]);
  b = bucketOf(); await M.writeConnectorSettings(b, "u1", { allOff: true }); assert.deepEqual(await set(b), [true, false]);
});

test("CS3 connecting adds it to one side only; the same tool may be on both; each side holds twenty, and one twice on a side is refused", async () => {
  const b = bucketOf({ [BASE]: [rec("c1notes", "Old")] }), w = net(), env = { CODER_TOKEN_KEY: KEY };
  const add = (n, side) => M.addConnector(env, b, "u1", { name: n, url: "https://" + n.toLowerCase() + ".example.com/mcp", side, fetchFn: w.fetchFn });
  await add("Work", "coder"); await add("Home", "mates"); await add("Both", "coder"); await add("Both", "mates");
  assert.deepEqual([await names(b, "coder"), await names(b, "mates")], [["Old", "Work", "Both"], ["Old", "Home", "Both"]]);
  const [x, y] = [(await M.readConnectors(b, "u1")).at(-1), (await M.readConnectors(b, "u1", "mates")).at(-1)]; assert.notEqual(x.id, y.id, "two connectors, each with its own sign-in");
  for (const s of M.SIDES) { await assert.rejects(add("Both", s), /already on your list/); await assert.rejects(add("Old", s), /already on your list/); }
  for (let i = 3; i < 20; i++) await add("M" + i, "mates");
  await assert.rejects(add("One-more", "mates"), /at most 20 connectors/); assert.equal((await names(b, "mates")).length, 20); assert.equal((await names(b, "coder")).length, 3);
  await add("Still", "coder");
  // Two at once at the last place: one gets it.
  await M.removeConnector(b, "u1", y.id, "mates"); const two = await Promise.allSettled([add("Pa", "mates"), add("Pb", "mates")]);
  assert.deepEqual(two.map((r) => r.status).sort(), ["fulfilled", "rejected"]); assert.equal((await names(b, "mates")).length, 20);
});

test("CS4 Disconnect is one side's: the other keeps it, with its own settings and the sign-in; the sign-in goes when the last side disconnects", async () => {
  const start = () => bucketOf({ [BASE]: [rec("c1notes", "Notes", { box: "sealed-sign-in", perms: { make: "ask" } }), rec("c2mail0", "Mail")] });
  let b = start(); await M.setPerms(b, "u1", "c1notes", { tool: "make", perm: "block", side: "mates" });
  assert.equal(await M.removeConnector(b, "u1", "c1notes", "coder"), true); assert.deepEqual([await names(b, "coder"), (await names(b, "mates")).sort()], [["Mail"], ["Mail", "Notes"]]);
  assert.deepEqual([(await one(b, "c1notes", "mates")).perms.make, (await one(b, "c1notes", "mates")).box], ["block", "sealed-sign-in"]);
  assert.equal(await M.removeConnector(b, "u1", "c1notes", "coder"), false, "not Coder's any more"); assert.equal(await M.removeConnector(b, "u1", "c1notes", "mates"), true);
  assert.ok(![...b.m.values()].some((v) => v.includes("sealed-sign-in")), "nothing of its sign-in is left");
  b = start(); await M.removeConnector(b, "u1", "c1notes", "mates"); assert.deepEqual([await names(b, "coder"), await names(b, "mates")], [["Notes", "Mail"], ["Mail"]]); assert.equal((await one(b, "c1notes", "coder")).perms.make, "ask");
  await M.removeConnector(b, "u1", "c1notes", "coder"); assert.ok(![...b.m.values()].some((v) => v.includes("sealed-sign-in"))); assert.equal(b.m.has(OWN), false);
  for (let i = 0; i < 8; i++) { b = start(); await Promise.all([M.removeConnector(b, "u1", "c1notes", "coder"), M.removeConnector(b, "u1", "c1notes", "mates")]); assert.ok(![...b.m.values()].some((v) => v.includes("sealed-sign-in")), "both at once: gone from both"); }
});

test("CS5 one sign-in under both sides: a refreshed token is kept once and works on both, also after one side let go of it", async () => {
  const b = bucketOf(), w = net({ signIn: true }), env = { CODER_TOKEN_KEY: KEY, CODER_PUBLIC_URL: "https://gofarther.example" };
  const r = await M.addConnector(env, b, "u1", { name: "Notes", url: URL1, nonce: "nonce-nonce-nonce", fetchFn: w.fetchFn });
  const state = new URL(r.signIn.url || r.signIn).searchParams.get("state"); await M.finishSignIn(env, b, { state, code: "c", nonce: "nonce-nonce-nonce", iss: "https://auth.example.com", fetchFn: w.fetchFn });
  const l = raw(b, BASE); delete l[0].mates; b.m.set(BASE, JSON.stringify(l)); // (as it was kept before the sides)
  const id = l[0].id, call = (side, now) => M.callTool(env, b, "u1", id, "find", {}, { side, fetchFn: w.fetchFn, now });
  let now = Date.now(); const day = 86400000;
  for (const side of ["mates", "coder", "mates"]) { now += day; assert.equal((await call(side, now)).isError, false, side); }
  await M.removeConnector(b, "u1", id, "coder"); assert.match((await call("coder", now)).text, /that connector was removed/); now += day; assert.equal((await call("mates", now)).isError, false, "the refresh is kept where the record is now"); now += day; assert.equal((await call("mates", now)).isError, false);
});

test("CS6 the server: a side never sees, changes, checks, disconnects or calls the other's connector, by its id or by a name made up for it", async () => {
  const b = bucketOf({ [BASE]: [rec("cc1work", "Work", { mates: false })], [OWN]: [rec("cm1home", "Home")] }), w = net(), s = await worker(b, w), before = JSON.stringify([...b.m]);
  for (const [q, id, mine] of [["", "cm1home", "Work"], ["?for=mates", "cc1work", "Home"]]) {
    const l = await s.go("connectors" + q); assert.deepEqual(l.d.connectors.map((c) => c.name), [mine]); assert.equal(l.d.for, q ? "mates" : "coder");
    for (const [p, m, x] of [["", "DELETE"], ["", "POST", {}], ["/state", "POST", { disabled: true }], ["/perms", "POST", { group: "all", perm: "block" }]]) assert.ok([400, 404].includes((await s.go("connectors/" + id + p + q, m, x)).status), p + m);
  }
  assert.equal(JSON.stringify([...b.m].filter(([k]) => /^connectors/.test(k))), JSON.stringify(JSON.parse(before).filter(([k]) => /^connectors/.test(k)))); assert.deepEqual(w.calls, []);
  assert.match((await M.callTool(s.env, b, "u1", "cm1home", "find", {}, { fetchFn: w.fetchFn })).text, /removed/); assert.match((await M.callTool(s.env, b, "u1", "cc1work", "find", {}, { side: "mates", fetchFn: w.fetchFn })).text, /removed/);
  // A chat's turn: only its side's tools; and even a map of names that points at the other's id calls nothing.
  for (const [meta, mine, theirs] of [[{ id: "p1" }, "work", "cm1home"], [{ id: "gloopy-main", kind: "gloopy" }, "home", "cc1work"], [{ id: "local-1", where: "local", mate: true }, "home", "cc1work"]]) {
    const t = await M.jobConnectors(b, "u1", meta.id, 1, meta, false); assert.deepEqual([...new Set(t.connectors.map((x) => x.name.split("__")[1]))], [mine]);
    const ask = async (tool) => (await M.mcpCallFor(s.env, b, "u1", meta.id, 1, meta, { tool, args: {} }, { fetchFn: w.fetchFn })).json(), n = w.calls.length;
    assert.match((await ask("mcp__" + (mine === "work" ? "home" : "work") + "__find")).error, /not one of this job/); assert.equal(w.calls.length, n);
    await M.keepJobTools(b, "u1", meta.id, 1, { mcp__x__find: { id: theirs, tool: "find" } }); assert.equal((await ask("mcp__x__find")).isError, true); assert.equal(w.calls.length, n, "nothing was called");
    const res = await M.resourceCall(s.env, b, "u1", meta, { op: "list" }, { fetchFn: w.fetchFn }); assert.ok(!JSON.stringify(res).toLowerCase().includes(mine === "work" ? "home" : "work"));
  }
  await s.go("gloopy"); assert.deepEqual((await s.go("projects/gloopy-main/permissions")).d.plugins.map((p) => p.name), ["Home"]); assert.equal((await s.go("projects/gloopy-main/permissions", "POST", { plugin: "cc1work", tool: "find", mode: "deny" })).status >= 400, true); assert.equal((raw(b, BASE)[0].perms || {}).find, undefined);
  // Several of a connector's tools at once (the Permissions page's group): all of them, or none when one isn't there.
  const many = (tools, mode) => s.go("projects/gloopy-main/permissions", "POST", { plugin: "cm1home", tools, mode }), modes = (r) => r.d.plugins[0].tools.map((t) => t.mode), names = (await s.go("projects/gloopy-main/permissions")).d.plugins[0].tools.map((t) => t.name);
  assert.ok(names.length > 1); assert.deepEqual(modes(await many(names, "deny")), names.map(() => "deny")); for (const bad of [[...names, "nope"], []]) assert.equal((await many(bad, "ask")).status, 400); assert.deepEqual(modes(await s.go("projects/gloopy-main/permissions")), names.map(() => "deny")); assert.deepEqual(modes(await many([names[1]], "ask")), names.map((n, i) => (i === 1 ? "ask" : "deny")));
});

test("CS7 a Mate's turn and its answer to a card use the Mates' own settings; one switched off meanwhile is not called", async () => {
  const b = bucketOf({ [BASE]: [rec("c1notes", "Notes")] }), w = net(), s = await worker(b, w); await s.go("gloopy"); assert.equal((await s.go("projects/gloopy-main/message", "POST", { text: "hi" })).status, 200); assert.ok(s.sent.filter((x) => x.path === "/turn").at(-1).body.connectors.length);
  s.state = { running: false, events: [], next: 1, result: { status: "done", messages: [{ role: "user", content: "hi" }], memory: "", summary: "x" } }; assert.notEqual((await s.go("projects/gloopy-main/state?since=0")).d.project.status, "running"); s.state = null;
  await s.go("connectors/c1notes/state?for=mates", "POST", { disabled: true });
  assert.equal((await s.go("connectors")).d.connectors[0].disabled, false);
  assert.equal((await s.go("projects/gloopy-main/message", "POST", { text: "hi" })).status, 200); assert.deepEqual(s.sent.filter((x) => x.path === "/turn").at(-1).body.connectors || [], []);
  await s.go("connectors/c1notes/state?for=mates", "POST", { disabled: false }); await s.go("connectors/c1notes/perms?for=mates", "POST", { tool: "make", perm: "ask" });
  const meta = { id: "gloopy-main", kind: "gloopy" }, call = async () => (await M.mcpCallFor(s.env, b, "u1", "gloopy-main", 7, meta, { tool: "mcp__notes__find", args: {} }, { fetchFn: w.fetchFn, cloud: true })).json();
  await M.jobConnectors(b, "u1", "gloopy-main", 7, meta, false); let r = await call(); assert.equal(r.isError, true, "nobody chose for it: it asks"); assert.match(r.text, /set to Ask on the owner's Permissions page/); assert.equal(w.calls.length, 0);
  await s.go("connectors/c1notes/perms?for=mates", "POST", { tool: "find", perm: "allow" }); assert.equal((await call()).isError, false);
  await M.setConnectorState(b, "u1", "c1notes", { disabled: true, side: "coder" }); assert.equal((await call()).isError, false, "Coder's switch is not the Mates'");
  await M.setConnectorState(b, "u1", "c1notes", { disabled: true, side: "mates" }); assert.match((await call()).text, /the Notes plugin is turned off now/); await M.setConnectorState(b, "u1", "c1notes", { disabled: false, side: "mates" });
  await M.writeConnectorSettings(b, "u1", { allOff: true }, "mates"); assert.match((await call()).text, /all plugins are turned off now/); assert.equal(w.calls.length, 2);
  const conn = { tool: "mcp__notes__make", args: {} }; await M.writeConnectorSettings(b, "u1", { allOff: false }, "mates");
  const card = async (id) => { const turn = JSON.parse(b.m.get("coder/u1/gloopy-main/meta.json")).turn; await M.jobConnectors(b, "u1", "gloopy-main", turn, meta, false); s.state = { running: false, events: [{ type: "approval", id, step: "Use Notes: make", site: "Notes", url: "", why: "", detail: "{}", request: true, kind: "connector" }], next: 1, result: { status: "done", messages: [{ role: "user", content: "x" }], memory: "", summary: "x", approvalRequest: { id, kind: "connector", step: "Use Notes: make", site: "Notes", url: "", connector: conn } } }; await s.go("projects/gloopy-main/state?since=0"); s.state = null; };
  await card("ap1"); await M.setConnectorState(b, "u1", "c1notes", { disabled: true, side: "mates" }); let n = w.calls.length; assert.equal((await s.go("projects/gloopy-main/approve", "POST", { id: "ap1", decision: "once" })).status, 200); assert.equal(w.calls.length, n, "off since the card: not done");
});

test("CS7b a tool that always asks waits for its card as any other on Ask does, whatever was chosen for it", async () => {
  const b = bucketOf({ [BASE]: [{ ...rec("c1notes", "Notes"), tools: [{ name: "find", readOnly: true }, { name: "make", always: true }] }] }), w = net(), s = await worker(b, w), meta = { id: "gloopy-main", kind: "gloopy" }; await s.go("gloopy");
  await M.setPerms(b, "u1", "c1notes", { group: "all", perm: "allow", side: "mates" }); await M.jobConnectors(b, "u1", "gloopy-main", 7, meta, false);
  const call = async (tool) => (await M.mcpCallFor(s.env, b, "u1", "gloopy-main", 7, meta, { tool: "mcp__notes__" + tool, args: {} }, { fetchFn: w.fetchFn, cloud: true })).json();
  assert.equal((await call("find")).isError, false); assert.equal(w.calls.length, 1);
  const r = await call("make"); assert.equal(r.isError, true); assert.match(r.text, /set to Ask on the owner's Permissions page/); assert.equal(w.calls.length, 1);
});

test("CS8 connecting from the Mates' page: the sign-in comes back to the Mates, for that side alone; the phone app too; an old page's sign-in still ends at Coder's", async () => {
  const b = bucketOf(), w = net({ signIn: true }), s = await worker(b, w);
  const add = await s.go("connectors?for=mates", "POST", { name: "Notes", url: URL1 }); assert.equal(add.status, 200, JSON.stringify(add.d)); assert.match(String(add.d.signIn), /auth\.example\.com/);
  assert.deepEqual([await names(b, "coder"), await names(b, "mates")], [[], ["Notes"]]);
  const back = async (signIn, cookie) => s.go("connectors/callback?code=c&iss=https%3A%2F%2Fauth.example.com&state=" + new URL(signIn).searchParams.get("state"), "GET", null, { cookie: cookie.split(";")[0] });
  const r = await back(add.d.signIn, add.cookie); assert.equal(r.status, 302); const to = new URL(r.to); assert.deepEqual([to.searchParams.get("connector"), to.searchParams.get("for"), to.searchParams.get("id")], ["connected", "mates", (await M.readConnectors(b, "u1", "mates"))[0].id]);
  assert.equal((await one(b, to.searchParams.get("id"), "mates")).status, "ok"); assert.equal(b.m.has("connectors/u1/auth-notes.json"), false);
  const c = await s.go("connectors", "POST", { name: "Notes", url: URL1 }), rc = await back(c.d.signIn, c.cookie); assert.match(rc.to, /\?connector=connected&id=[a-z0-9]+$/); assert.notEqual((await M.readConnectors(b, "u1"))[0].id, to.searchParams.get("id"), "Coder's own, with its own sign-in");
  // A sign-in the person said no to.
  await M.removeConnector(b, "u1", to.searchParams.get("id"), "mates"); const again = await s.go("connectors?for=mates", "POST", { url: URL1 }), st = new URL(again.d.signIn).searchParams.get("state");
  assert.match((await s.go("connectors/callback?error=access_denied&state=" + st, "GET", null, { cookie: again.cookie.split(";")[0] })).to, /\?connector=failed&for=mates$/);
  // Disconnected while the sign-in was open: not signed in, and nothing comes back.
  const third = await s.go("connectors/" + (await M.readConnectors(b, "u1", "mates"))[0].id + "?for=mates", "POST", {}); await M.removeConnector(b, "u1", (await M.readConnectors(b, "u1", "mates"))[0].id, "mates");
  assert.match((await back(third.d.signIn, third.cookie)).to, /failed&why=removed&for=mates$/); assert.deepEqual(await names(b, "mates"), []);
});

test("CS9 the Mates' page says what went wrong in a sentence, and nothing half-added is left: refused without its own codes, no answer, a wrong page, not an address, twice, full; codes and scopes sent anyway are not taken", async () => {
  const { CANT_LINK } = await import("../src/mate-connectors.mjs"); assert.equal(CANT_LINK, "This tool can’t be added with a link.");
  for (const o of [{ signIn: true, register: false }, { signIn: true, refuse: true }]) { const b = bucketOf(), s = await worker(b, net(o)), r = await s.go("connectors?for=mates", "POST", { url: URL1, clientId: "mine", clientSecret: "x", scopes: "a b" }); assert.deepEqual([r.status, r.d.error], [400, CANT_LINK]); assert.deepEqual([await names(b, "mates"), await names(b, "coder")], [[], []]); }
  const b = bucketOf({ [BASE]: [rec("c1notes", "Notes")] }), s = await worker(b, net({ dead: "gone." })), say = async (url) => { const r = await s.go("connectors?for=mates", "POST", { url }); return [r.status, r.d.error]; };
  assert.deepEqual(await say("https://gone.example.com/mcp"), [400, "Nothing answered at that address. Check it and try again."]);
  assert.deepEqual(await say("https://mcp.example.com/other"), [400, "There’s no connector at that address. Check it and try again."]);
  for (const bad of ["", "notes", "http://mcp.example.com/mcp", "ftp://x.example.com", "https://a:b@mcp.example.com/mcp"]) assert.deepEqual(await say(bad), [400, "That isn’t a web address that can be used. It starts with https://."], bad.slice(0, 40));
  assert.deepEqual(await say("https://x.example.com/" + "x".repeat(5000)), [400, "That address is too long."]);
  for (const inside of ["https://localhost/mcp", "https://10.0.0.5/mcp", "https://printer.local/mcp"]) assert.deepEqual(await say(inside), [400, "That address is on a private network. Use the tool’s public address, which starts with https://."], inside);
  assert.deepEqual(await say("https://notes.example.com/mcp"), [400, "That one is already in your connectors. For another account of it, open it and press “Add another account”."]); assert.deepEqual(await names(b, "mates"), ["Notes"]);
  b.m.set(OWN, JSON.stringify(Array.from({ length: 19 }, (_, i) => rec("m" + i, "N" + i)))); assert.deepEqual(await say(URL1), [400, "You have 20 connectors, the most there can be. Disconnect one first."]);
});

test("CS10 a chat on the person's computer: its runner says it is a Mate's; so does its record, for an app from before; and Coder's chat there is Coder's", async () => {
  const L = await import("../src/coder-local.mjs"), K = await import("../src/coder-kept.mjs");
  const b = bucketOf({ [BASE]: [rec("cc1work", "Work", { mates: false })], [OWN]: [rec("cm1home", "Home")], "coder/u1/local-abc/meta.json": { id: "local-abc", where: "local" }, "coder/u1/local-mate/meta.json": { id: "local-mate", where: "local", mate: true } });
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: KEY, CODER_BUCKET: b }, w = net(), deps = { authUser: async () => COOKIE.u, coderAllowed: () => true, fetchFn: w.fetchFn };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { authorization: "Bearer t", "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: "0123456789abcdef0123456789abcdef", computer: "Mac" }) }), env, deps), cred = (await reg.json()).credential; assert.ok(cred);
  const ask = async (chat, body, h = {}) => (await L.handleLocalMcp(new Request("https://gofarther.dev/api/coder/mcp", { method: "POST", headers: { authorization: "Bearer t", "x-coder-desktop": cred, "x-coder-local-chat": chat, "content-type": "application/json", ...h }, body: JSON.stringify(body) }), env, deps, { fetchFn: w.fetchFn })).json();
  const of = (r) => [...new Set((r.connectors || []).map((x) => x.name.split("__")[1]))], mate = { [M.MATE_HEADER]: "1" };
  assert.deepEqual([of(await ask("local-abc", { list: true })), of(await ask("local-abc", { list: true }, mate)), of(await ask("local-mate", { list: true }))], [["work"], ["home"], ["home"]]);
  assert.equal((await ask("local-abc", { tool: "mcp__home__find", args: {} }, mate)).isError, false); assert.equal((await ask("local-abc", { tool: "mcp__home__find", args: {} })).isError, true, "without the word of a Mate"); assert.deepEqual(w.calls, [["home", "find"]]);
  // (A private one's too, whose names are worked out again for each call.)
  const priv = "priv-0a1b2c3d4e5f6g7h"; w.calls.length = 0;
  assert.deepEqual([of(await ask(priv, { list: true }, mate)), (await ask(priv, { tool: "mcp__home__find", args: {} }, mate)).isError, (await ask(priv, { tool: "mcp__home__find", args: {} })).isError !== false], [["home"], false, true]); assert.deepEqual(w.calls, [["home", "find"]]);
  assert.equal(K.keptMeta("local-x1", { computer: "Mac", computerId: "0123456789abcdef0123456789abcdef", folder: "/m/rosa", gloopy: { name: "Rosa" } }).mate, true); assert.equal("mate" in K.keptMeta("local-x2", { computer: "Mac", computerId: "0123456789abcdef0123456789abcdef", folder: "/work" }), false);
});

test("CS11 Coder's plugins bring their connectors to Coder only; one from before stays the Mates' when the plugin goes, or is switched off", async () => {
  const b = bucketOf({ [BASE]: [rec("c1notes", "Notes", { fromPlugin: "pack@mk" })] });
  await M.setConnectorState(b, "u1", "c1notes", { disabled: true, side: "coder" }); assert.equal(!!(await one(b, "c1notes", "mates")).disabled, false);
  await M.removeConnector(b, "u1", "c1notes"); assert.deepEqual([await names(b, "coder"), await names(b, "mates")], [[], ["Notes"]]);
  const src = (await import("node:fs")).readFileSync(new URL("../src/coder-plugins.mjs", import.meta.url), "utf8"); assert.equal((src.match(/mates: false/g) || []).length, 2); assert.match(src, /partSettings\(c\); c\.disabled = !p\.enabled/);
});

test("CS12 a Worker from before, during a deploy, changes Coder's list as it knows it and loses nothing: the Mates' settings and their own connectors stay", async () => {
  const b = bucketOf({ [BASE]: [rec("c1notes", "Notes"), rec("c2mail0", "Mail", { mates: false })], [OWN]: [rec("cm1home", "Home")] }); await M.setPerms(b, "u1", "c1notes", { tool: "make", perm: "block", side: "mates" });
  const old = raw(b, BASE); old[0].disabled = true; old[0].perms = { make: "allow" }; old.push(rec("c3newer", "New")); b.m.set(BASE, JSON.stringify(old)); // (what it does: the whole list, its records as they were with its change)
  assert.deepEqual((await M.readConnectors(b, "u1", "mates")).map((c) => [c.name, !!c.disabled, (c.perms || {}).make || ""]), [["Notes", false, "block"], ["New", false, ""], ["Home", false, ""]]);
  b.m.set(OWN, "{broken"); await assert.rejects(M.readConnectors(b, "u1", "mates"), (e) => e && e.name === "StoreError" || /storage|read/i.test(String(e.message))); assert.equal((await M.readConnectors(b, "u1")).length, 3, "Coder's still opens");
});

test("CS13 what a connector offers changed: each side is told, and each puts it away for itself", async () => {
  const b = bucketOf({ [BASE]: [rec("c1notes", "Notes")] }), w = net(), env = { CODER_TOKEN_KEY: KEY }; w.tools = [...TOOLS, { name: "wipe", description: "Wipe", inputSchema: { type: "object", properties: {} } }];
  await M.setPerms(b, "u1", "c1notes", { tool: "make", perm: "ask", side: "mates" });
  await M.refreshTools(env, b, "u1", { fetchFn: w.fetchFn, force: true, side: "mates" }); for (const s of M.SIDES) assert.deepEqual((await one(b, "c1notes", s)).changes.added, ["wipe"], s);
  await M.setConnectorState(b, "u1", "c1notes", { seen: true, side: "mates" }); assert.equal((await one(b, "c1notes", "mates")).changes, undefined); assert.deepEqual((await one(b, "c1notes", "coder")).changes.added, ["wipe"]);
  assert.equal(M.connectorOut(await one(b, "c1notes", "mates"), "u1", Date.now(), "mates").tools.find((t) => t.name === "wipe").perm, "ask"); assert.equal(M.connectorOut(await one(b, "c1notes", "coder"), "u1").tools.find((t) => t.name === "wipe").perm, "ask");
});

test("CS14 a deleted chat leaves none of its connector records: the tools its last job had, an answer nobody took; another chat's stay", async () => {
  const { dropChatRecords } = await import("../src/coder-routes.mjs"), { elicitKey } = await import("../src/coder-elicit.mjs"), b = bucketOf({ "coder/u1/c1/meta.json": { id: "c1" }, [elicitKey("u1", "c1", "e1")]: { result: { content: { name: "x" } } }, [elicitKey("u1", "c2", "e1")]: {} });
  for (const c of ["c1", "c2"]) await M.keepJobTools(b, "u1", c, 1, { mcp__notes__find: { id: "c1notes", tool: "find" } }); await dropChatRecords(b, "u1", "c1", { id: "c1" });
  assert.deepEqual([...b.m.keys()].filter((k) => k.startsWith("coder/u1/c1/")), []); assert.equal([...b.m.keys()].filter((k) => k.startsWith("coder/u1/c2/")).length, 2);
});
