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

// (A small command server: tools look and send; "crash" ends it; it starts a program of its own that goes on.)
const SERVER = `const fs=require("fs"),path=require("path"),note=(f,t)=>fs.appendFileSync(path.join(__dirname,f),t+"\\n");note("starts.txt",process.pid);
if(process.argv[2]==="kid"){const k=require("child_process").spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore",detached:process.argv[3]==="apart"});note("kids.txt",k.pid);}
require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(m.id===undefined)return;if(m.method==="tools/call"&&m.params.name==="crash")process.exit(3);
const r=m.method==="initialize"?{protocolVersion:"2025-06-18",capabilities:{tools:{},prompts:{}},serverInfo:{name:"s",version:"1"}}:m.method==="tools/list"?{tools:["look","send","crash"].map((name)=>({name,inputSchema:{type:"object"}}))}:m.method==="prompts/list"?{prompts:[{name:"standup"}]}:m.method==="prompts/get"?{messages:[{role:"user",content:{type:"text",text:"Do the standup."}}]}:m.method==="tools/call"?{content:[{type:"text",text:"ran "+m.params.name}]}:null;
const say=()=>console.log(JSON.stringify(r?{jsonrpc:"2.0",id:m.id,result:r}:{jsonrpc:"2.0",id:m.id,error:{code:-32601,message:"no"}}));if(m.method==="initialize"&&process.argv[2]==="slow")setTimeout(say,Number(process.argv[3]));else say();});`;
const cmd = (c, ...args) => { const f = join(c.home, "server.cjs"); writeFileSync(f, SERVER); return { command: process.execPath, args: [f, ...args] }; };
const lines = (c, f) => { try { return readFileSync(join(c.home, f), "utf8").trim().split("\n"); } catch { return []; } };
const runs = (pid) => { try { process.kill(Number(pid), 0); } catch { return false; } try { return !/^\S+ \(.*\) [ZX]/.test(readFileSync("/proc/" + pid + "/stat", "utf8")); } catch { return process.platform !== "linux"; } };
const until = async (f, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await new Promise((r) => setTimeout(r, 20)); } return false; };
const perm = (m, tool, name = "s") => row(m, name).toolList.find((x) => x.tool === tool)?.perm;

test("CJ7 a tool's choice on a connector saved for all projects counts in every project; one saved here only here; an older stricter one stays where it was made", async () => {
  const a = box("a"), b = box("b", a.home), s = cmd(a), set = (m, tool, p, server = "s") => m.act({ action: "tool", server, tool, perm: p });
  mine(a, { s }, { projects: { [a.folder]: { mcpServers: { own: s } }, [b.folder]: { mcpServers: { own: s } } } });
  const A = make(a), B = make(b); await A.sync(); await B.sync();
  assert.equal((await set(A, "send", "block")).ok, true);
  assert.match((await B.call("mcp__s__send", {})).text, /set to Never/, "in a chat already open in the other project"); await B.sync(); assert.equal(B.has("mcp__s__send"), false);
  assert.equal((await set(B, "send", "allow")).ok, true); assert.equal(await say(A, "mcp__s__send"), "ran send"); assert.equal(perm(A, "send"), "allow"); assert.equal((await set(A, "look", "block", "own")).ok, true); await B.sync(); assert.equal(await say(B, "mcp__own__look"), "ran look");
  // Kept by an earlier version, in one folder: the stricter counts there, until it is chosen anew there.
  mkdirSync(join(b.choicesFile, ".."), { recursive: true }); writeFileSync(b.choicesFile, JSON.stringify({ tools: { s: { send: "block", look: "allow" } } }));
  await set(A, "look", "ask"); await B.sync(); assert.equal(B.has("mcp__s__send"), false); assert.equal(perm(B, "look"), "ask"); await A.sync(); assert.equal(perm(A, "send"), "allow");
  await set(B, "send", "ask"); assert.equal(perm(B, "send"), "ask"); assert.equal(readChoices(b.choicesFile).tools.s.send, undefined);
  await A.act({ action: "remove", server: "s" }); assert.deepEqual(readChoices(join(a.home, ".coder", "mcp-choices.json")).tools, {});
});

test("CJ8 a folder's connector with the name of one of yours: yours goes on until you say yes to the folder's, and again when that changed", async () => {
  const c = box(), s = cmd(c), theirs = { ...s, env: { WHO: "folder" } };
  mine(c, { s }); shared(c, { s: theirs });
  const m = make(c); await m.sync(); const other = "s (in this folder)";
  assert.deepEqual([row(m, "s").scope, row(m, "s").status, row(m, other).status], ["user", "connected", "pending"]); assert.deepEqual(m.pending().map((x) => x.name), [other]);
  assert.equal(await say(m, "mcp__s__look"), "ran look"); assert.equal(lines(c, "starts.txt").length, 1, "the folder's was not started");
  await m.act({ action: "tool", server: "s", tool: "send", perm: "block" }); assert.equal(m.has("mcp__s__send"), false);
  await m.act({ action: "reject", server: other }); assert.deepEqual([row(m, "s").scope, row(m, other).status], ["user", "rejected"]);
  await m.act({ action: "approve", server: other }); assert.deepEqual([row(m, "s").scope, row(m, "s").status, row(m, other)], ["project", "connected", undefined]);
  shared(c, { s: { ...theirs, env: { WHO: "someone else" } } }); await m.sync(); assert.deepEqual([row(m, "s").scope, row(m, other).status], ["user", "pending"]); assert.match(row(m, other).why, /changed since you said yes/);
  await m.act({ action: "remove", server: "s" }); assert.deepEqual([row(m, "s").scope, row(m, "s").status], ["project", "pending"], "with yours gone, the folder's has its name, and still waits");
});

test("CJ9 the account's connector at the same address is left out only while the one on this computer works", async (t) => {
  const c = box(), w = await web(t), asked = []; mine(c, { here: web1(w) });
  const m = make(c, { account: { list: async (o) => { asked.push((o.hideUrls || []).length); return { connectors: [] }; }, call: async () => ({ text: "x" }) } });
  await m.sync({ account: false }); assert.deepEqual(asked, [1]); await m.sync({ account: false }); assert.deepEqual(asked, [1], "not asked again for nothing");
  await w.close(); await m.call("mcp__here__look", {}); assert.ok(await until(() => row(m, "here").status === "failed")); await m.sync({ account: false }); assert.deepEqual(asked, [1, 0]);
  const again = await web(t, { port: w.port }); await m.sync({ account: false }); assert.equal(row(m, "here").status, "connected"); assert.deepEqual(asked, [1, 0, 1]); assert.ok(again.reqs.length);
});

test("CJ9b nor while the one on this computer has been signed out in the middle of a chat: the account's is there with the next message, and goes again once this one works", async (t) => {
  let on = true; const c = box(), w = await web(t, { who: () => (on ? "ana" : null) }), asked = []; mine(c, { here: web1(w) });
  const m = make(c, { account: { list: async (o) => { asked.push((o.hideUrls || []).length); return { connectors: [] }; }, call: async () => ({ text: "x" }) } });
  await m.sync(); assert.deepEqual([row(m, "here").status, asked.at(-1)], ["connected", 1]);
  on = false; await m.call("mcp__here__look", {}); assert.equal(row(m, "here").status, "needs authentication"); await m.sync({ account: false }); assert.equal(asked.at(-1), 0);
  on = true; await m.act({ action: "reconnect", server: "here" }); await m.sync({ account: false }); assert.deepEqual([row(m, "here").status, asked.at(-1)], ["connected", 1]);
});

test("CJ10 a web connector whose server was away works again with the next message, without Reconnect; one that refuses is not asked again", async (t) => {
  const c = box(), w = await web(t), no = await web(t, { who: () => null }), dead = await web(t), port = dead.port; await dead.close();
  mine(c, { here: web1(w), no: web1(no), late: { type: "http", url: "http://127.0.0.1:" + port + "/mcp" } });
  const m = make(c); await m.sync(); assert.deepEqual(["here", "no", "late"].map((n) => row(m, n).status), ["connected", "needs authentication", "failed"]);
  await w.close(); await m.call("mcp__here__look", {}); assert.ok(await until(() => row(m, "here").status === "failed"));
  const n = no.reqs.length; await m.sync(); assert.equal(row(m, "here").status, "failed"); assert.ok(row(m, "here").why); assert.equal(no.reqs.length, n);
  await web(t, { port: w.port }); await web(t, { port }); await m.sync({ account: false });
  assert.deepEqual(["here", "late"].map((x) => row(m, x).status), ["connected", "connected"]); assert.equal(await say(m, "mcp__here__look"), "ran look as nobody"); assert.equal(await say(m, "mcp__late__look"), "ran look as nobody");
});
test("CJ11 a server that takes the call and never answers holds a message two seconds at most, once", async (t) => {
  const c = box(), w = await web(t); mine(c, { here: web1(w) }); const m = make(c); await m.sync(); await w.close(); await m.call("mcp__here__look", {}); assert.ok(await until(() => row(m, "here").status === "failed"));
  const s = http.createServer(() => {}); await new Promise((ok) => s.listen(w.port, "127.0.0.1", ok)); t.after(() => { s.closeAllConnections(); s.close(); });
  let at = Date.now(); await m.sync(); assert.ok(Date.now() - at < 3500); at = Date.now(); await m.sync(); assert.ok(Date.now() - at < 500, "the same try goes on"); assert.match(row(m, "here").why, /./);
});

test("CJ12 signed in, or out, in one chat: the others follow with their next message, and a renewal connects nothing anew", async (t) => {
  const c = box(), w = await web(t, { who }), as = { n: 1000 }; mine(c, { w: web1(w) });
  const one = make(c, { signIn: signer(as) }), two = make(c); await one.sync(); await two.sync(); assert.equal(row(two, "w").status, "needs authentication");
  await signIn(one, as, "w", "work"); await two.sync(); assert.equal(row(two, "w").status, "connected"); assert.equal(await say(two, "mcp__w__look"), "ran look as WORK");
  const st = authStore(c.home), key = "url:" + w.url; st.set(key, { ...st.get(key), access_token: "tok-home" }); let n = w.reqs.length; await two.sync(); assert.equal(w.reqs.length, n); assert.equal(await say(two, "mcp__w__look"), "ran look as HOME");
  await one.act({ action: "signout", server: "w" }); await two.sync(); assert.equal(row(two, "w").status, "needs authentication");
});

for (const how of ["", "apart"]) test("CJ13 a command connector that stopped is started again once with the next message, and nothing it started stays behind" + (how ? " (in a group of its own)" : ""), { skip: process.platform === "win32" }, async () => {
  const c = box(); mine(c, { s: cmd(c, "kid", how) }); let at = 1e12; const m = make(c, { now: () => at });
  await m.sync(); const crash = async () => { assert.match(await say(m, "mcp__s__crash"), /The tool may have run/); assert.equal(row(m, "s").status, "failed"); };
  await crash(); assert.match(row(m, "s").why, /started again, once, with your next message/); assert.ok(await until(() => !runs(lines(c, "kids.txt")[0])), "what it started is gone");
  await m.sync(); assert.equal(row(m, "s").status, "connected"); assert.equal(await say(m, "mcp__s__look"), "ran look");
  await crash(); assert.doesNotMatch(row(m, "s").why, /started again/); await m.sync(); await m.sync(); assert.equal(row(m, "s").status, "failed"); assert.equal(lines(c, "starts.txt").length, 2);
  at += 11 * 60_000; await m.sync(); assert.equal(row(m, "s").status, "connected"); await crash(); await m.act({ action: "reconnect", server: "s" }); assert.equal(row(m, "s").status, "connected"); assert.equal(lines(c, "starts.txt").length, 4);
  await m.close(); assert.ok(await until(() => !lines(c, "kids.txt").some(runs)), "nor after the chat closed");
});

test("CJ14 a connector's command typed while it is still starting waits for it; one that isn't there says so; a skill of that name is not held", async () => {
  const c = box(); mine(c, { jira: cmd(c, "slow", "700"), gone: { command: process.execPath, args: ["-e", "process.exit(1)"] } });
  const m = make(c); const s = m.sync(); await until(() => m.connecting().includes("jira"));
  const at = Date.now(); assert.equal(await m.runPrompt("/jira:standup", { skill: (n) => n === "jira:standup" }), null); assert.ok(Date.now() - at < 300);
  assert.match((await m.runPrompt("/jira:standup")).text, /Do the standup/); await s; assert.match((await m.runPrompt("/mcp__gone__x")).error, /the connector gone is not connected/); assert.equal(await m.runPrompt("/other:thing"), null); assert.equal(await m.runPrompt("/jira:nothing"), null);
});

test("CJ15 Never for all tools of a connector that isn't connected: said, not called done", async () => {
  const c = box(); mine(c, { gone: { command: process.execPath, args: ["-e", "process.exit(1)"] } }); const m = make(c); await m.sync();
  const r = await m.act({ action: "tool", server: "gone", tool: "*", perm: "block" }); assert.equal(r.ok, false); assert.match(r.why, /not connected now, so nothing was set/);
});

test("CJ16 storage slips while the account's connectors are read: tried again; still not there, a chat on this computer keeps its list and a cloud chat is told", async () => {
  const L = await import("../src/coder-local.mjs"), R = await import("../src/coder-routes.mjs"), M = await import("../src/coder-mcp.mjs"), { accountConnectors } = await import("../container/local-mcp.mjs");
  const kept = new Map(); let fail = 0;
  const bucket = { async get(k) { if (k === "connectors/user-1234567890abcdef.json" && fail > 0) { fail--; throw new Error("storage is down"); } return kept.has(k) ? { text: async () => kept.get(k) } : null; }, async put(k, v) { kept.set(k, String(v)); }, async delete(k) { kept.delete(k); }, async list() { return { objects: [], truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket }, uid = "user-1234567890abcdef", install = "0123456789abcdef0123456789abcdef", deps = { authUser: async () => ({ id: uid, email: "me@x.y" }), coderAllowed: R.coderAllowed, fetchFn: async () => new Response("no", { status: 404 }) };
  const { credential } = await (await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install, computer: "Mac" }) }), env, deps)).json();
  kept.set("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/a/p", computer: "Mac", computerId: install })));
  kept.set("connectors/" + uid + ".json", JSON.stringify([{ id: "c1", name: "Slack", url: "https://slack.example/mcp", status: "ok", at: 1, tools: [{ name: "find", readOnly: true, inputSchema: { type: "object" } }] }]));
  const account = accountConnectors({ url: "https://gofarther.dev/api/coder/model", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: credential, "x-coder-local-chat": "local-abc1" } }, (u, i) => L.handleLocalMcp(new Request(u, i), env, deps));
  const m = make(box(), { account }), names = () => m.tools().map((x) => x.name);
  await m.sync(); assert.deepEqual(names(), ["mcp__slack__find"]);
  fail = 99; await m.sync(); assert.deepEqual(names(), ["mcp__slack__find"]); assert.equal(await account.list(), null);
  const told = await M.jobConnectors(bucket, uid, "cloud-1", 1, { id: "cloud-1" }, false, { tell: true }); assert.equal(told.connectors, undefined); assert.match(told.connectorsFailed[0].error, /could not be read just now/);
  fail = 1; assert.equal((await M.jobConnectors(bucket, uid, "cloud-1", 1, { id: "cloud-1" }, false)).connectors.length, 1, "a short one is not noticed");
});

test("CJ17 the browser's page after a sign-in says Signed in only once it is saved, says why when it isn't, and a stray visit ends nothing", async () => {
  const O = await import("../container/local-mcp-oauth.mjs"), J = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
  const page = (u) => new Promise((ok, no) => http.get(u, { agent: false }, (r) => { let t = ""; r.on("data", (d) => { t += d; }); r.on("end", () => ok({ status: r.statusCode, text: t })); }).on("error", no));
  const start = async (token, set = () => {}) => {
    const f = async (u) => (String(u).endsWith("/token") ? token() : String(u).includes("oauth-authorization-server") ? J({ issuer: "https://s.example", authorization_endpoint: "https://s.example/authorize", token_endpoint: "https://s.example/token" }) : new Response("no", { status: 404 }));
    const s = await O.startSignIn({ serverUrl: "https://s.example/mcp", endpoint: "e", oauth: { clientId: "c" }, store: { get: () => null, set, getSecret: () => "" }, fetchFn: f });
    const back = (q) => s.redirect + "?" + new URLSearchParams(q), state = new URL(s.url).searchParams.get("state"); return { s, back, state };
  };
  let saved = 0, go; const held = new Promise((r) => { go = r; });
  const a = await start(async () => { await held; return J({ access_token: "t" }); }, () => { saved++; });
  // The browser looks at the address first, an old tab comes back, a page is opened by hand: the sign-in goes on.
  for (const q of [{}, { code: "x", state: "another" }, { error: "access_denied", state: "another" }]) { const p = await page(a.back(q)); assert.equal(p.status, 400); assert.doesNotMatch(p.text, /Signed in\./); }
  let shown = null; const p = page(a.back({ code: "c1", state: a.state })).then((x) => { shown = x; });
  await new Promise((r) => setTimeout(r, 200)); assert.equal(shown, null, "not said before it is so"); go(); await p;
  assert.equal(saved, 1); assert.match(shown.text, /Signed in\. You can close this tab/); assert.deepEqual(await a.s.finished, { ok: true });
  for (const [token, set, q, why] of [[() => J({ error: "invalid_grant" }, 400), undefined, { code: "c" }, /HTTP 400/], [() => J({ access_token: "t" }), () => { throw new Error("EACCES: x"); }, { code: "c" }, /could not be saved/], [() => J({}), undefined, { error: "access_denied", error_description: "<b>You said no</b>" }, /access_denied/]]) {
    const b = await start(token, set), t = await page(b.back({ ...q, state: b.state })); assert.match(t.text, /did not finish/); assert.match(t.text, why); assert.doesNotMatch(t.text, /Signed in\.|<b>You/); assert.equal((await b.s.finished).ok, false);
  }
  // Pasted in the app while the page waits: the port is free at once all the same.
  const c = await start(() => J({ access_token: "t" })); assert.deepEqual(await c.s.paste(c.back({ code: "c", state: c.state })), { ok: true }); await assert.rejects(page(c.back({ code: "c", state: c.state })));
});
