// A CHAT'S SESSION WITH AN APP, KEPT BETWEEN ITS CALLS (2026-12-30; src/connector-sessions.mjs): a stand-in app that remembers a choice in its session,
// as the official example servers do, over the server's own code. No network.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { J, UID, M, envOf, list, service, signedIn, stateOf, store, tool, wait } from "./fixtures/signin-rig.mjs";
import { seal } from "../src/coder-github.mjs";

const S = await import("../src/connector-sessions.mjs").catch(() => ({ KEEP_MS: 900_000, TOUCH_MS: 300_000, SESSIONS: "connectors/sessions/", sweepSessions: async () => 0, sessionKey: () => "" }));
const O = await import("../src/connector-signout.mjs"), MIN = 60_000, T0 = 1_798_000_000_000; // (a minute the timer looks in is looked for below)
const said = (text) => ({ content: [{ type: "text", text }] });
/** An app with a session for each `initialize`: pick keeps a word in it, where says it, count counts what ran. `w.log2`: [method, session, token, id]. */
function app(o = {}) {
  const w = service({ exp: 36_000, ...o }); let n = 0;
  Object.assign(w, { sessions: new Map(), log2: [], ran: 0, ended: [], slow: 0, own: null, noId: false });
  w.tools = [tool("pick"), tool("where", true), tool("count")];
  w.hook = async (u, init) => {
    if (u.hostname.startsWith("id-") && /revoke/.test(u.pathname)) { w.log2.push(["revoke"]); return J({}); }
    if (u.hostname.startsWith("id-") && u.pathname.startsWith("/.well-known/")) { const r = J({ issuer: u.origin, authorization_endpoint: u.origin + "/authorize", token_endpoint: u.origin + "/token", registration_endpoint: u.origin + "/register", revocation_endpoint: u.origin + "/revoke", code_challenge_methods_supported: ["S256"] }); return r; }
    if (u.hostname.startsWith("id-") || u.pathname !== "/mcp") return null;
    const h = new Headers(init.headers), sid = h.get("mcp-session-id") || "", t = (h.get("authorization") || "").replace("Bearer ", "");
    if (init.method === "GET") return new Response("", { status: 405 });
    const m = init.method === "DELETE" ? null : JSON.parse(init.body);
    w.log2.push([m ? m.method : "DELETE", sid, t, m && m.id]);
    if (!w.open && !w.valid.has(t)) return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://' + u.hostname + '/.well-known/oauth-protected-resource"' } });
    if (!m) { w.ended.push(sid); return new Response(null, { status: w.sessions.delete(sid) ? 200 : 404 }); }
    if (w.own) { const r = await w.own(m, sid); if (r) return r; }
    if (m.method === "server/discover") return J({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "no" } });
    if (m.method === "initialize") { const s = "session-of-the-app-" + ++n; w.sessions.set(s, { choice: "nothing" }); return J({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-11-25", capabilities: { tools: {}, resources: {} }, serverInfo: { name: "a", version: "1" } } }, 200, w.noId ? {} : { "mcp-session-id": s }); }
    if (!("id" in m)) return new Response(null, { status: 202 });
    const s = w.sessions.get(sid); if (!w.noId && !s) return J({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Session not found" } }, 404);
    if (w.slow) await wait(w.slow);
    let r = { tools: w.tools };
    if (m.method === "resources/read") r = { contents: [{ uri: m.params.uri, text: s.choice }] };
    if (m.method === "resources/list") r = { resources: [{ uri: "a://1", name: "one" }] };
    if (m.method === "tools/call") { w.ran++; const { name, arguments: a } = m.params; if (name === "pick") s.choice = a.to; r = said(name === "where" ? (s ? s.choice : "none") : name === "count" ? "ran, in " + sid : "picked"); }
    return J({ jsonrpc: "2.0", id: m.id, result: r });
  };
  w.inits = () => w.log2.filter((x) => x[0] === "initialize").length;
  return w;
}
/** One person's connector, and `call(tool, args, options)` from a chat. */
async function rig(o = {}, { b = store(), key = "" } = {}) {
  const w = app(o), env = envOf(b);
  const id = o.open || key ? (await M.addConnector(env, b, UID, { name: "Notes", url: "https://notes.test/mcp", key, fetchFn: w.fetchFn })).connector.id : await signedIn(b, w, { name: "Notes", url: "https://notes.test/mcp" });
  w.log2.length = 0; w.sessions.clear(); // (those of reading its tools)
  const call = async (name, args = {}, more = {}) => (await M.callTool(env, b, more.uid || UID, id, name, args, { fetchFn: w.fetchFn, chat: "chat-one", ...more })).text;
  return { w, b, env, id, call, kept: () => [...b.m.keys()].filter((k) => k.startsWith(S.SESSIONS)) };
}

test("an app that remembers a choice still has it at the chat's next call, and the write is one for the session, not one for each call", async () => {
  const r = await rig(); let puts = 0; const put = r.b.put; r.b.put = (k, ...a) => { if (k.startsWith(S.SESSIONS)) puts++; return put(k, ...a); };
  await r.call("pick", { to: "Alpha" });
  for (let k = 0; k < 5; k++) assert.match(await r.call("where"), /Alpha/);
  assert.equal(r.w.inits(), 1); assert.equal(puts, 1); assert.equal(r.kept().length, 1);
  const ids = r.w.log2.filter((x) => x[0] === "tools/call").map((x) => x[3]); assert.equal(new Set(ids).size, ids.length);
});

test("never another chat's, side's, person's or account's, and none for a private chat or a call of no chat", async () => {
  const r = await rig({ who: "a@x.test" });
  await r.call("pick", { to: "Alpha" });
  assert.match(await r.call("where"), /Alpha/);
  assert.match(await r.call("where", {}, { chat: "chat-two" }), /nothing/);
  assert.match(await r.call("where", {}, { chat: "" }), /nothing/);
  await r.call("pick", { to: "Hidden" }, { chat: "priv-abcdef1234567890" });
  // (Shared with the Mates: the same connector and sign-in, a session of its own.)
  await M.changeConnectors(r.b, UID, (l) => { for (const c of l) delete c.mates; });
  assert.match(await r.call("where", {}, { side: "mates" }), /nothing/);
  // (Another person, or the same one's place in a team: the very same record under another name.)
  const other = "22222222-2222-4222-9222-222222222222"; await r.b.put(M.listKey(other), await (await r.b.get(M.listKey(UID))).text());
  assert.match(await r.call("where", {}, { uid: other }), /nothing/);
  // (A second account of the app.)
  r.w.who = "b@x.test"; const s = await M.signInAccount(r.env, r.b, UID, r.id, { nonce: "nonce-1234567890", fetchFn: r.w.fetchFn });
  await M.finishSignIn(r.env, r.b, { state: stateOf(s.signIn), code: "c9", nonce: "nonce-1234567890", fetchFn: r.w.fetchFn });
  const two = (await list(r.b)).find((c) => c.id === r.id); assert.equal(two.accounts.length, 2);
  assert.match(await r.call("where", {}, { one: two.accounts[1].id }), /nothing/);
  assert.match(await r.call("where", {}, { one: two.accounts[0].id }), /Alpha/);
  assert.equal(r.kept().filter((k) => /priv-/.test(k)).length, 0);
  // (A record carried to another chat's name opens nothing there.)
  const from = r.kept().find((k) => /coder-chat-one/.test(k) && k.includes(UID)); await r.b.put(from.replace("chat-one", "chat-six"), await (await r.b.get(from)).text());
  assert.match(await r.call("where", {}, { chat: "chat-six", one: two.accounts[0].id }), /nothing/);
});

test("a session the app has forgotten begins anew once, and the call runs once", async () => {
  const r = await rig(); await r.call("pick", { to: "Alpha" }); const ran = r.w.ran;
  r.w.sessions.clear();
  assert.match(await r.call("count"), /ran/); assert.equal(r.w.ran, ran + 1); assert.equal(r.w.inits(), 2);
  await r.call("pick", { to: "Beta" }); assert.match(await r.call("where"), /Beta/); assert.equal(r.w.inits(), 2);
  // (One that forgets at once, every time: said, after one more try.)
  r.w.log2.length = 0; r.w.own = (m) => { if (m.method === "tools/call") return J({}, 404); return null; };
  assert.match(await r.call("count"), /session expired/); assert.equal(r.w.log2.filter((x) => x[0] === "tools/call").length, 2);
});

test("trouble that may be the session's: said, not sent again, and the next call begins anew", async () => {
  const r = await rig(); await r.call("pick", { to: "Alpha" }); const ran = r.w.ran;
  r.w.own = (m) => { if (m.method === "tools/call") { r.w.ran++; return J({ error: "broken" }, 500); } return null; };
  assert.match(await r.call("count"), /500/); assert.equal(r.w.ran, ran + 1);
  r.w.own = null; assert.match(await r.call("where"), /nothing/); assert.equal(r.w.inits(), 2);
});

test("calls at the same moment from one chat share one session: no request id twice in it, and the one begun beside it is ended", async () => {
  const r = await rig(); r.w.slow = 30;
  const all = await Promise.all([1, 2, 3, 4].map(() => r.call("count")));
  assert.equal(r.w.ran, 4); assert.equal(new Set(all).size, 1, all.join(" | ").replace(/session-of\S+/g, "x"));
  const used = r.w.log2.filter((x) => x[0] === "tools/call"); assert.equal(new Set(used.map((x) => x[1])).size, 1); assert.equal(new Set(used.map((x) => x[3])).size, 4);
  await wait(20); assert.deepEqual([...r.w.sessions.keys()], [used[0][1]]);
});

test("disconnect, a new sign-in and a new key end it at the app, with the sign-in it had, before that is cancelled", async () => {
  const r = await rig(); await r.call("pick", { to: "Alpha" }); const sid = [...r.w.sessions.keys()].at(-1); r.w.log2.length = 0;
  await O.lettingGo(r.env, r.b, UID, () => M.removeConnector(r.b, UID, r.id), { fetchFn: r.w.fetchFn }); await wait(30);
  assert.deepEqual(r.w.log2.map((x) => x[0]).filter((x) => /DELETE|revoke/.test(x)).slice(0, 2), ["DELETE", "revoke"]); assert.deepEqual(r.w.ended, [sid]); assert.equal(r.kept().length, 0);
  // Signed in again: another person's perhaps.
  const q = await rig(); await q.call("pick", { to: "Alpha" }); q.w.ended.length = 0;
  const s = await M.signInAccount(q.env, q.b, UID, q.id, { aid: q.id, nonce: "nonce-1234567890", fetchFn: q.w.fetchFn });
  await M.finishSignIn(q.env, q.b, { state: stateOf(s.signIn), code: "c8", nonce: "nonce-1234567890", fetchFn: q.w.fetchFn });
  assert.equal(q.kept().length, 0); assert.equal(q.w.ended.length, 1); assert.match(await q.call("where"), /nothing/);
  // A key.
  const k = await rig({ open: true }, { key: "key-number-one" }); await k.call("pick", { to: "Alpha" }); k.w.ended.length = 0;
  assert.match(await k.call("where"), /Alpha/);
  await M.addConnector(k.env, k.b, UID, { id: k.id, key: "key-number-two", fetchFn: k.w.fetchFn });
  assert.equal(k.w.ended.length, 1); assert.equal(k.kept().length, 0); assert.match(await k.call("where"), /nothing/);
});

test("a sign-in that was only renewed keeps the session", async () => {
  const r = await rig(); await r.call("pick", { to: "Alpha" });
  r.w.valid.clear(); // (the app wants a renewed one)
  assert.match(await r.call("where"), /Alpha/); assert.equal(r.w.renewals, 1); assert.equal(r.w.inits(), 1);
});

test("its time over: the next call begins anew and ends the old one, and the timer ends those nobody came back to, never one in use", async () => {
  const at = Math.ceil(Date.now() / (10 * MIN)) * 10 * MIN, r = await rig(), look = (now) => S.sweepSessions(r.env, now, { fetchFn: r.w.fetchFn }), stamp = (t) => { for (const k of r.kept()) r.b.m.get(k).uploaded = new Date(t); };
  await r.call("pick", { to: "Alpha" }, { now: at }); stamp(at);
  // (Used 6 minutes later: written once more, so it is there 14 minutes after that.)
  assert.match(await r.call("where", {}, { now: at + 6 * MIN }), /Alpha/); stamp(at + 6 * MIN);
  assert.match(await r.call("where", {}, { now: at + 20 * MIN }), /Alpha/); r.w.ended.length = 0;
  assert.match(await r.call("where", {}, { now: at + 40 * MIN }), /nothing/); await wait(10); assert.equal(r.w.ended.length, 1);
  stamp(at); assert.equal(await look(at + 50 * MIN), 0, "used 10 minutes before, whatever the storage says of it"); assert.equal(r.kept().length, 1);
  assert.equal(await look(at + 61 * MIN), 0, "the timer looks every ten minutes");
  assert.equal(await look(at + 60 * MIN), 1); assert.equal(r.kept().length, 0); assert.equal(r.w.ended.length, 2); assert.equal(r.w.sessions.size <= 1, true);
});

test("the session's id is sealed where it is kept, and in no answer and no error", async () => {
  const r = await rig(), out = await r.call("count"), sid = r.w.log2.find((x) => x[0] === "tools/call")[1];
  assert.match(sid, /^session-of/); assert.equal(out.includes(sid), false); assert.match(out, /ran, in \[hidden\]/);
  for (const [k, o] of r.b.m) assert.equal((k + o.v).includes(sid), false, k);
  r.w.own = (m) => (m.method === "tools/call" ? J({ error: "no " + sid }, 400) : null); assert.equal((await r.call("count")).includes(sid), false);
});

test("nothing is kept for an app with no session or one on the newest protocol; and storage in trouble does not stop a call", async () => {
  const r = await rig(); r.w.noId = true; assert.match(await r.call("where"), /none/); assert.equal(r.kept().length, 0);
  const n = await rig({ open: true }); n.w.own = (m) => (m.method === "server/discover" ? J({ jsonrpc: "2.0", id: m.id, result: { supportedVersions: ["2026-07-28"], capabilities: { tools: {} }, serverInfo: { name: "n", version: "1" }, resultType: "complete" } }) : m.method === "tools/call" ? J({ jsonrpc: "2.0", id: m.id, result: { ...said("new"), resultType: "complete" } }) : null);
  await M.changeConnectors(n.b, UID, (l) => { for (const c of l) { delete c.conn; delete c.era; } });
  assert.match(await n.call("where"), /new/); assert.match(await n.call("where"), /new/); assert.equal(n.kept().length, 0);
  const t = await rig(); t.b.fail = (k) => k.startsWith(S.SESSIONS); const sess = 0;
  assert.match(await t.call("where"), /nothing/); await wait(10); assert.equal(t.w.sessions.size, sess, "one that could not be kept is ended");
});

test("the chat's tool calls, its hooks and its resources share it, each through its own door", async () => {
  const r = await rig(), meta = { id: "chat-one", kind: "coder" }, chat = "chat-one";
  await r.b.put(M.jobToolsKey(UID, chat), JSON.stringify({ turn: 1, map: { mcp__notes__pick: { id: r.id, tool: "pick" }, mcp__notes__where: { id: r.id, tool: "where" } } }));
  const go = async (body) => (await M.mcpCallFor(r.env, r.b, UID, chat, 1, meta, body, { fetchFn: r.w.fetchFn })).json();
  await go({ tool: "mcp__notes__pick", args: { to: "Alpha" } });
  assert.match((await go({ tool: "mcp__notes__where", args: {} })).text, /Alpha/);
  assert.match(JSON.stringify(await go({ hook: { server: "Notes", tool: "where", args: {} } })), /Alpha/);
  assert.match(JSON.stringify(await M.resourceCall(r.env, r.b, UID, meta, { op: "read", server: "Notes", uri: "a://1" }, { fetchFn: r.w.fetchFn, chat })), /Alpha/);
  assert.equal(r.w.inits(), 1);
});

test("an account deleted takes its sessions' records with it", async () => {
  const { planFor } = await import("../src/coder-account-delete.mjs"), { classify } = await import("../delete-accounts.mjs").catch(() => ({})), r = await rig(); await r.call("pick", { to: "Alpha" });
  assert.equal(r.kept().length, 1);
  assert.equal((await planFor(r.env, r.b, UID)).remove.includes(r.kept()[0]), true);
  const { CONNECTOR_KEY } = await import("../src/coder-account-scope.mjs"); assert.equal(CONNECTOR_KEY.test(r.kept()[0]), true);
});

test("a long call keeps the session it is using, also when another call of the chat's has written it meanwhile", async (t) => {
  const r = await rig(); await r.call("pick", { to: "Alpha" });
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: Date.now() });
  let end; r.w.own = (m) => (m.method === "tools/call" && m.params.name === "count" ? new Promise((ok) => { end = () => ok(null); }) : null);
  const at = () => JSON.parse(r.b.m.get(r.kept()[0]).v).at, long = r.call("count"); while (!end) await wait(5);
  let old = 0;
  for (let k = 0; k < 6; k++) {
    t.mock.timers.tick(5 * MIN); await wait(15); old = Math.max(old, Date.now() - at());
    // (Written by another call of the chat's: a new tag, the same session.)
    if (k === 2) { t.mock.timers.tick(MIN); const [key] = r.kept(); await r.b.put(key, r.b.m.get(key).v); }
  }
  end(); assert.match(await long, /ran/); assert.equal(old < 11 * MIN, true, String(old)); assert.match(await r.call("where"), /Alpha/); assert.equal(r.w.inits(), 1);
});

test("a chat whose folders change tells the session it goes on with, once; a call that knows no folders tells nothing", async () => {
  const r = await rig(), told = () => r.w.log2.filter((x) => x[0] === "notifications/roots/list_changed").length;
  await r.call("pick", { to: "Alpha" }); assert.equal(told(), 0);
  await r.call("where", {}, { roots: ["/home/a"] }); assert.equal(told(), 1);
  await r.call("where", {}, { roots: ["/home/a"] }); await r.call("where"); assert.equal(told(), 1);
  assert.match(await r.call("where", {}, { roots: ["/home/a", "/home/b"] }), /Alpha/); assert.equal(told(), 2); assert.equal(r.w.inits(), 1);
});

test("Stop cancels the call, not the chat's session: the choice made before is still there when the person goes on", async () => {
  const r = await rig(), at = new AbortController(), gone = () => new Promise((_, no) => at.signal.addEventListener("abort", () => setTimeout(() => no(new Error("aborted")), 5))); await r.call("pick", { to: "Alpha" });
  r.w.own = (m) => { if (m.method !== "tools/call" || m.params.name !== "count") return null; setTimeout(() => at.abort(), 20); return gone(); };
  r.w.log2.length = 0; assert.match(await r.call("count", {}, { stop: at.signal }), /stopped/);
  assert.equal(r.w.log2.filter((x) => x[0] === "notifications/cancelled").length, 1);
  assert.match(await r.call("where"), /Alpha/); assert.equal(r.w.inits(), 0);
});

test("Stop with an app of the older kind: one that is still connecting is not asked any more, one at work is told, once", async () => {
  const st = { calls: 0, told: [], slow: {} }; let out = null;
  const s = http.createServer((q, r) => {
    if (q.method === "GET") { out = r; r.writeHead(200, { "content-type": "text/event-stream" }); return r.write("event: endpoint\ndata: /m\n\n"); }
    let b = ""; q.on("data", (d) => (b += d)); q.on("end", async () => {
      r.writeHead(202).end(); const m = JSON.parse(b), to = out; if (m.method === "notifications/cancelled") st.told.push(m.params.requestId); if (m.id === undefined) return;
      if (m.method === "tools/call") st.calls++; await wait(st.slow[m.method] || 0);
      to.write("event: message\ndata: " + JSON.stringify({ jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "o", version: "1" } } : m.method === "tools/list" ? { tools: [tool("send")] } : said("sent") }) + "\n\n");
    });
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  try {
    const b = store(), env = envOf(b), c = (await M.addConnector(env, b, UID, { name: "Old", url: "http://127.0.0.1:" + s.address().port + "/sse" })).connector;
    for (const [slow, calls, told] of [[{ initialize: 400 }, 0, 0], [{ "tools/call": 1500 }, 1, 1]]) {
      st.slow = slow; const at = new AbortController(); setTimeout(() => at.abort(), 150);
      assert.match((await M.callTool(env, b, UID, c.id, "send", {}, { stop: at.signal, chat: "chat-one" })).text, /stopped/); await wait(500);
      assert.deepEqual([st.calls, st.told.length], [calls, told], JSON.stringify(slow));
    }
  } finally { s.closeAllConnections(); s.close(); }
});
