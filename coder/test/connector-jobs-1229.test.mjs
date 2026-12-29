// Connectors on this computer doing their jobs: whose sign-in is used, whose connector is started, and what brings a lost one back (2026-12-29).
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeLocalMcp, readChoices } from "../container/local-mcp.mjs";
import { authStore } from "../container/local-mcp-oauth.mjs";

const box = (name = "p", home = mkdtempSync(join(tmpdir(), "cj-"))) => { const folder = join(home, name); mkdirSync(folder); mkdirSync(join(home, ".coder"), { recursive: true }); return { home, folder, choicesFile: join(home, ".coder", "projects", name, "mcp-choices.json") }; };
const made = [];
afterEach(() => Promise.all(made.splice(0).map((m) => m.close())));
const make = (c, more = {}) => { const m = makeLocalMcp({ ...c, env: { PATH: process.env.PATH, HOME: c.home }, wait: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))), ...more }); made.push(m); return m; };
const mine = (c, mcpServers, more = {}) => writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers, ...more }));
const shared = (c, mcpServers) => writeFileSync(join(c.folder, ".mcp.json"), JSON.stringify({ mcpServers }));
const web1 = (w, more = {}) => ({ type: "http", url: w.url, ...more });
const row = (m, name) => m.status().find((x) => x.name === name);
const say = async (m, tool) => (await m.call(tool, {})).text;
/** A pretend web server with the tools look and send; `who(token)` names the account, or null for a refusal. */
async function web(t, { who = null, port = 0 } = {}) {
  const st = { calls: [], reqs: [] };
  const s = http.createServer((q, r) => {
    let b = ""; q.on("data", (d) => { b += d; }); q.on("end", () => {
      if (q.method !== "POST") { r.writeHead(405); return r.end(); }
      const m = JSON.parse(b), me = who ? who(String(q.headers.authorization || "").replace(/^Bearer /, "")) : "nobody";
      st.reqs.push(m.method);
      if (!me) { r.writeHead(401, { "www-authenticate": "Bearer" }); return r.end(); }
      if (m.id === undefined) { r.writeHead(202); return r.end(); }
      const a = (x) => { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...x })); };
      if (m.method === "initialize") return a({ result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } });
      if (m.method === "tools/list") return a({ result: { tools: ["look", "send"].map((name) => ({ name, inputSchema: { type: "object" } })) } });
      if (m.method === "tools/call") { st.calls.push(m.params.name); return a({ result: { content: [{ type: "text", text: "ran " + m.params.name + " as " + me }] } }); }
      a({ error: { code: -32601, message: "Method not found" } });
    });
  });
  await new Promise((ok) => s.listen(port, "127.0.0.1", ok));
  st.port = s.address().port; st.url = "http://127.0.0.1:" + st.port + "/mcp";
  st.close = () => new Promise((ok) => { s.closeAllConnections(); s.close(() => ok()); });
  t.after(() => st.close());
  return st;
}
const PEOPLE = { "tok-work": "WORK", "tok-home": "HOME", old: "OLD" };
const who = (tok) => PEOPLE[tok] || null;
/** A pretend sign-in: `as.now` is the account signed in to. */
const signer = (as) => async ({ endpoint, store }) => ({ url: "https://sign.in", finished: Promise.resolve().then(() => { store.set(endpoint, { access_token: "tok-" + as.now, at: ++as.n }); return { ok: true }; }), cancel() {} });
const signIn = async (m, as, name, now) => { as.now = now; assert.equal((await m.act({ action: "signin", server: name })).ok, true); for (let i = 0; i < 100 && (row(m, name).signingIn || row(m, name).status !== "connected"); i++) await new Promise((r) => setTimeout(r, 10)); assert.equal(row(m, name).status, "connected", row(m, name).why); };

test("CJ1 one app added twice: each connector has a sign-in of its own, kept and removed on its own", async (t) => {
  const c = box(), w = await web(t, { who }), as = { n: 1000 };
  mine(c, { work: web1(w), home: web1(w) });
  let m = make(c, { signIn: signer(as) });
  await m.sync();
  await signIn(m, as, "work", "work");
  assert.equal(row(m, "home").signedIn, false); await m.sync(); assert.equal(row(m, "home").status, "needs authentication");
  await signIn(m, as, "home", "home");
  assert.deepEqual([await say(m, "mcp__work__send"), await say(m, "mcp__home__send")], ["ran send as WORK", "ran send as HOME"]);
  await m.close(); m = make(c, { signIn: signer(as) }); await m.sync();
  assert.deepEqual([await say(m, "mcp__work__send"), await say(m, "mcp__home__send")], ["ran send as WORK", "ran send as HOME"], "in a new chat too");
  await m.act({ action: "signout", server: "work" });
  assert.deepEqual([row(m, "work").signedIn, await say(m, "mcp__home__send")], [false, "ran send as HOME"]);
  await signIn(m, as, "work", "work");
  await m.act({ action: "remove", server: "home" }); await m.act({ action: "reconnect", server: "work" });
  assert.equal(await say(m, "mcp__work__send"), "ran send as WORK", "removing one leaves the other's");
  assert.equal(JSON.stringify(readFileSync(join(c.home, ".coder", "mcp-auth.json"), "utf8")).includes("tok-home"), false);
  await m.close();
});

test("CJ2 a sign-in saved by an earlier version goes on when it can only be one connector's, also once a second is added", async (t) => {
  const c = box(), w = await web(t, { who }), ep = "url:" + w.url, st = authStore(c.home);
  mine(c, { work: web1(w) }); st.set(ep, { access_token: "old", refresh_token: "r", at: 5 });
  const m = make(c);
  await m.sync(); assert.equal(await say(m, "mcp__work__send"), "ran send as OLD");
  await m.act({ action: "add", name: "home", kind: "web", url: w.url, scope: "user" });
  assert.deepEqual([row(m, "work").signedIn, row(m, "home").signedIn, row(m, "home").status], [true, false, "needs authentication"]);
  assert.equal(await say(m, "mcp__work__send"), "ran send as OLD");
  assert.equal(st.get(ep).refresh_token, "r", "still where an open chat of the earlier version looks for it");
  await m.close();
});

test("CJ3 when two could own the earlier sign-in, neither gets it: both are asked to sign in again, and why is said", async (t) => {
  const c = box(), w = await web(t, { who }), as = { n: 1000 };
  mine(c, { work: web1(w), home: web1(w) }); authStore(c.home).set("url:" + w.url, { access_token: "old", at: 5 });
  const m = make(c, { signIn: signer(as) });
  await m.sync();
  for (const n of ["work", "home"]) { assert.deepEqual([row(m, n).status, row(m, n).signedIn], ["needs authentication", false]); assert.match(row(m, n).why, /^Sign in again: more than one connector/); }
  await m.act({ action: "remove", server: "home" });
  assert.notEqual(row(m, "work").status, "connected", "the one left is not given what may have been the other's");
  await signIn(m, as, "work", "work"); assert.equal(await say(m, "mcp__work__send"), "ran send as WORK");
  await m.close();
  // (The same name at the same address in two folders: two connectors too.)
  const a = box("a"), b = box("b", a.home); const st = authStore(a.home);
  mine(a, {}, { projects: { [a.folder]: { mcpServers: { app: web1(w) } }, [b.folder]: { mcpServers: { app: web1(w) } } } }); st.set("url:" + w.url, { access_token: "old", at: 5 });
  const ma = make(a); await ma.sync(); assert.equal(row(ma, "app").status, "needs authentication"); await ma.close();
});

test("CJ4 a folder's own two chats at once: the earlier sign-in is claimed once and a renewal keeps whose it is", async (t) => {
  const c = box(), w = await web(t, { who }), ep = "url:" + w.url, st = authStore(c.home);
  const tokens = http.createServer((q, r) => { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ access_token: "tok-work", refresh_token: "r2", expires_in: 3600 })); });
  await new Promise((ok) => tokens.listen(0, "127.0.0.1", ok)); t.after(() => tokens.close());
  mine(c, { work: web1(w) }); st.set(ep, { access_token: "old", refresh_token: "r1", expires_at: 1, token_endpoint: "http://127.0.0.1:" + tokens.address().port + "/t", client_id: "x", at: 5 });
  const one = make(c), two = make(c);
  await Promise.all([one.sync(), two.sync()]);
  assert.deepEqual([await say(one, "mcp__work__send"), await say(two, "mcp__work__send")], ["ran send as WORK", "ran send as WORK"]);
  await one.act({ action: "add", name: "home", kind: "web", url: w.url, scope: "user" });
  assert.equal(row(one, "home").signedIn, false, "the renewed sign-in is still the first one's alone");
  await one.close(); await two.close();
});

test("CJ5 an own OAuth client's secret: one for each connector, the earlier one kept for the client it was given for", async (t) => {
  const c = box(), w = await web(t, { who }), seen = [];
  const signIn = async ({ endpoint, store }) => { seen.push(store.getSecret(endpoint)); let end; const finished = new Promise((ok) => { end = ok; }); return { url: "https://x", finished, cancel: () => end({ ok: false }) }; };
  mine(c, { work: web1(w, { oauth: { clientId: "A" } }) }); authStore(c.home).setSecret("url:" + w.url, "secret-a");
  const m = make(c, { signIn }); await m.sync();
  await m.act({ action: "signin", server: "work" });
  await m.act({ action: "add", name: "home", kind: "web", url: w.url, scope: "user", clientId: "B", clientSecret: "secret-b" });
  await m.act({ action: "signin", server: "home" }); await m.act({ action: "signin", server: "work" });
  assert.deepEqual(seen, ["secret-a", "secret-b", "secret-a"]);
  await m.act({ action: "remove", server: "home" }); await m.act({ action: "signin", server: "work" });
  assert.equal(seen[3], "secret-a"); await m.close();
  // (Two that could own it, for two different clients: not guessed.)
  const d = box(); mine(d, { a: web1(w, { oauth: { clientId: "A" } }), b: web1(w, { oauth: { clientId: "B" } }) }); authStore(d.home).setSecret("url:" + w.url, "one");
  const n = make(d, { signIn }); await n.sync(); await n.act({ action: "signin", server: "a" }); assert.equal(seen[4], ""); await n.close();
});

test("CJ6 a helper's own server uses the sign-in of the connector it names, and never guesses between two", async (t) => {
  const c = box(), w = await web(t, { who }), as = { n: 1000 };
  mine(c, { work: web1(w), home: web1(w) });
  const m = make(c, { signIn: signer(as) }); await m.sync();
  await signIn(m, as, "work", "work");
  const said = async (name) => { const s = await m.connectInlineServer(name, web1(w)); if (s.error) return s.error; try { return (await s.call(s.tools[1].name, {})).text; } finally { await s.close(); } };
  assert.equal(await said("other"), "ran send as WORK", "the only one signed in");
  await signIn(m, as, "home", "home");
  assert.equal(await said("home"), "ran send as HOME");
  assert.match(await said("other"), /401.*sign in to .*more than one/is);
  await m.close();
});
