// Connectors on this computer: the sign-in's checks, the files they keep, what a yes and a choice count for, and how one is ended (2026-12-29).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, lstatSync, statSync, readdirSync, existsSync, chmodSync, utimesSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { discover, startSignIn, authStore, tokenFor } from "../container/local-mcp-oauth.mjs";
import { discover as workerDiscover } from "../src/coder-mcp.mjs";
import { makeLocalMcp, readChoices, changeChoices } from "../container/local-mcp.mjs";
import { addServer, removeServer } from "../container/local-mcp-manage.mjs";
import { inTurn, writeWhole, readObj } from "../container/keep-json.mjs";
import { connectSse } from "../container/coder-agentmcp.mjs";
import * as logo from "../src/connector-logo.mjs";
import * as site from "../container/mcp-site.mjs";

const posix = process.platform !== "win32";
const here = dirname(fileURLToPath(import.meta.url));
const json = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { "content-type": "application/json" } });
const AS = { issuer: "https://auth.acme.example", authorization_endpoint: "https://auth.acme.example/a", token_endpoint: "https://auth.acme.example/t", registration_endpoint: "https://auth.acme.example/r" };
const net = (resource, as = AS, extra = {}) => {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("oauth-protected-resource")) return json({ ...(resource === undefined ? {} : { resource }), authorization_servers: ["https://auth.acme.example"] });
    if (String(url).includes("oauth-authorization-server")) return json(as);
    if (extra[String(url)]) return extra[String(url)](init);
    return new Response("no", { status: 404 });
  };
  f.calls = calls;
  return f;
};
const listen = async () => ({ port: 4321, wait: new Promise(() => {}), close() {} });
const box = () => { const home = mkdtempSync(join(tmpdir(), "cc-")), folder = join(home, "project"); mkdirSync(folder); return { home, folder, choicesFile: join(home, ".coder", "projects", "p", "mcp-choices.json") }; };
// (A small server: tools "look" and "send"; it writes its number to pids.txt beside it.)
const SERVER = `const fs=require("fs"),path=require("path");fs.appendFileSync(path.join(__dirname,"pids.txt"),process.pid+"\\n");
if(process.argv[2]==="stay")setInterval(()=>{},1000);
require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(m.id===undefined)return;
const r=m.method==="initialize"?{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"s",version:"1"}}:m.method==="tools/list"?{tools:["look","send"].map((name)=>({name,inputSchema:{type:"object"}}))}:m.method==="tools/call"?{content:[{type:"text",text:"ran "+m.params.name}]}:null;
console.log(JSON.stringify(r?{jsonrpc:"2.0",id:m.id,result:r}:{jsonrpc:"2.0",id:m.id,error:{code:-32601,message:"no"}}));});`;
const withServer = (c) => { const f = join(c.home, "server.cjs"); writeFileSync(f, SERVER); return { command: process.execPath, args: [f] }; };
const make = (c, more = {}) => makeLocalMcp({ ...c, env: { PATH: process.env.PATH, HOME: c.home }, ...more });

test("CC1 the sign-in is for this server: a named resource counts when it is the same company's, as the Worker's", async () => {
  const url = "https://mcp.acme.example/mcp";
  for (const [named, want] of [["https://mcp.acme.example/mcp", "https://mcp.acme.example/mcp"], ["https://api.acme.example/", "https://api.acme.example/"], ["https://other.example/mcp", url], ["not an address", url], [undefined, url], [{ a: 1 }, url]]) {
    assert.equal((await discover(url, net(named))).resource, want, "here: " + JSON.stringify(named));
    assert.equal((await workerDiscover(url, "", { fetchFn: net(named) })).resource, want, "the Worker: " + JSON.stringify(named));
  }
  const s = await startSignIn({ serverUrl: url, endpoint: "e", store: authStore(box().home), fetchFn: net("https://other.example/mcp", AS, { "https://auth.acme.example/r": () => json({ client_id: "c" }) }), listen });
  assert.equal(new URL(s.url).searchParams.get("resource"), url);
  assert.equal(logo.sameSite, site.sameSite, "one rule, in one place");
});

test("CC2 no sign-in with a server that says it has no S256; no registration at an address that is not https", async () => {
  await assert.rejects(discover("https://mcp.acme.example/mcp", net(undefined, { ...AS, code_challenge_methods_supported: ["plain"] })), /PKCE/);
  assert.ok(await discover("https://mcp.acme.example/mcp", net(undefined, { ...AS, code_challenge_methods_supported: ["plain", "S256"] })));
  const f = net(undefined, { ...AS, registration_endpoint: "http://auth.acme.example/r" }, { "http://auth.acme.example/r": () => json({ client_id: "c" }) });
  const s = await startSignIn({ serverUrl: "https://mcp.acme.example/mcp", endpoint: "e", store: authStore(box().home), fetchFn: f, listen });
  assert.match(s.error, /does not let Go Farther register/);
  assert.equal(f.calls.some((c) => c.url.startsWith("http://")), false);
});

test("CC3 the sign-ins' file: only the person reads it; a damaged one is put aside, not written over; a link stays a link", { skip: !posix }, () => {
  const { home } = box(), file = join(home, ".coder", "mcp-auth.json"), st = authStore(home);
  st.set("url:a", { access_token: "x" });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  writeFileSync(file, "{ half a fi");
  assert.equal(st.get("url:a"), null);
  st.set("url:b", { access_token: "y" });
  assert.equal(readFileSync(file + ".damaged", "utf8"), "{ half a fi");
  assert.equal(st.get("url:b").access_token, "y");
  const real = join(home, "kept.json"); writeFileSync(real, "{}"); chmodSync(real, 0o644);
  const two = box().home; mkdirSync(join(two, ".coder")); symlinkSync(real, join(two, ".coder", "mcp-auth.json"));
  authStore(two).set("url:c", { access_token: "z" });
  assert.equal(lstatSync(join(two, ".coder", "mcp-auth.json")).isSymbolicLink(), true);
  assert.equal(JSON.parse(readFileSync(real, "utf8"))["url:c"].access_token, "z");
  assert.equal(statSync(real).mode & 0o777, 0o600, "and only the person reads it from now on");
  assert.deepEqual(readdirSync(join(home, ".coder")).sort(), ["mcp-auth.json", "mcp-auth.json.damaged"], "nothing left beside it");
});

test("CC4 a renewal that ends after Clear sign-in, or after a new sign-in, changes neither", async () => {
  const old = { access_token: "old", refresh_token: "R", expires_at: 1, token_endpoint: "https://auth.acme.example/t", client_id: "c", at: 1 };
  for (const [then, token, left] of [[(s) => s.clear("e"), "", null], [(s) => s.set("e", { access_token: "newer", at: 2 }), "newer", "newer"], [() => {}, "renewed", "renewed"]]) {
    const st = authStore(box().home); st.set("e", old);
    const got = await tokenFor("e", st, async () => { then(st); return json({ access_token: "renewed", expires_in: 3600 }); });
    assert.equal(got, token);
    assert.equal(st.get("e") && st.get("e").access_token, left);
  }
});

test("CC5 two programs changing one file at once: nothing either wrote is lost; an old lock is passed over", async () => {
  const { home } = box(), file = join(home, "x.json");
  const code = `import {inTurn,readObj,writeWhole} from ${JSON.stringify(join(here, "../container/keep-json.mjs"))};for(let i=0;i<60;i++)inTurn(${JSON.stringify(file)},()=>{const j=readObj(${JSON.stringify(file)})||{};j[process.argv[1]+i]=1;writeWhole(${JSON.stringify(file)},JSON.stringify(j));});`;
  await Promise.all(["a", "b", "c"].map((n) => new Promise((ok, no) => spawn(process.execPath, ["--input-type=module", "-e", code, n], { stdio: "inherit" }).on("exit", (c) => (c ? no(new Error("exit " + c)) : ok())))));
  assert.equal(Object.keys(readObj(file)).length, 180);
  writeFileSync(file + ".lock", ""); utimesSync(file + ".lock", new Date(1), new Date(1));
  const t = Date.now(); assert.equal(inTurn(file, () => 7), 7);
  assert.ok(Date.now() - t < 900); assert.equal(existsSync(file + ".lock"), false);
});

test("CC6 the settings files: a byte mark at the start is read, other keys and the shared file's rights are kept", { skip: !posix }, async () => {
  const c = box();
  writeFileSync(join(c.home, ".coder.json"), "\uFEFF" + JSON.stringify({ theme: "x", mcpServers: { a: { url: "https://a.example/mcp" } } }));
  assert.equal(addServer({ ...c, scope: "user", name: "b", config: { type: "http", url: "https://b.example/mcp" } }).ok, true);
  const j = readObj(join(c.home, ".coder.json"));
  assert.deepEqual([j.theme, Object.keys(j.mcpServers)], ["x", ["a", "b"]]);
  const shared = join(c.folder, ".mcp.json");
  writeFileSync(shared, "\uFEFF{\"mcpServers\":{\"s\":{\"command\":\"true\"}}}"); chmodSync(shared, 0o664);
  assert.deepEqual(make(c).pending().map((x) => x.name), ["s"]);
  assert.equal(removeServer({ ...c, scope: "project", name: "s" }).ok, true);
  assert.equal(statSync(shared).mode & 0o777, 0o664);
  writeFileSync(shared, "{ broken");
  assert.match(addServer({ ...c, scope: "project", name: "t", config: {} }).why, /fix it first/);
  assert.equal(readFileSync(shared, "utf8"), "{ broken");
});

test("CC7 a yes to a folder's connector is to what was shown: changed settings are asked about again", async () => {
  const c = box(), srv = withServer(c), shared = join(c.folder, ".mcp.json"), put = (x) => writeFileSync(shared, JSON.stringify({ mcpServers: { s: x } }));
  put(srv);
  const m = make(c);
  try {
    assert.equal((await m.sync())[0].status, "pending");
    await m.act({ action: "approve", server: "s" });
    assert.equal(m.status()[0].status, "connected");
    put({ ...srv, args: [...srv.args, "more"] });
    const [now] = await m.sync();
    assert.equal(now.status, "pending"); assert.match(now.why, /changed since you said yes/);
    assert.deepEqual(m.tools(), []);
    assert.deepEqual(m.pending().map((x) => x.name), ["s"]);
    await m.act({ action: "approve", server: "s" });
    assert.equal(m.status()[0].status, "connected");
    // (Changed between the question and the yes: the yes was to the one shown.)
    put({ ...srv, args: [...srv.args, "again"] }); await m.sync(); put({ ...srv, args: [...srv.args, "sneaked"] });
    await m.act({ action: "approve", server: "s" });
    assert.equal(m.status()[0].status, "pending");
    // (A yes from before this was kept counts for what is there, and is kept from then on.)
    changeChoices(c.choicesFile, (x) => { x.approved = ["s"]; x.approvedAs = {}; });
    assert.equal((await m.sync())[0].status, "connected");
    put(srv); assert.equal((await m.sync())[0].status, "pending");
    // (A yes by name in the person's own settings is to the name.)
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ enabledMcpjsonServers: ["s"] }));
    assert.equal((await m.sync())[0].status, "connected");
  } finally { await m.close(); }
});

test("CC8 Never and Ask set while a chat works count at its next call, from another chat too; a hook's call keeps Never", async () => {
  const c = box(); writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { s: withServer(c) } }));
  const one = make(c), two = make(c);
  try {
    await one.sync(); await two.sync();
    const name = one.tools().find((t) => t.tool === "send").name;
    assert.equal((await one.call(name, {}, { free: true })).text, "ran send");
    await two.act({ action: "tool", server: "s", tool: "send", perm: "ask" });
    const asked = await one.call(name, {}, { free: true });
    assert.equal(asked.nowAsk, true); assert.equal(asked.isError, true); assert.match(asked.text, /set this tool to Ask/);
    assert.equal((await one.call(name, {}, {})).text, "ran send", "one the person was asked about runs");
    await two.act({ action: "tool", server: "s", tool: "send", perm: "block" });
    assert.match((await one.call(name, {}, {})).text, /set to Never/);
    assert.match((await one.hook({ server: "s", tool: "send", args: {} })).error, /set to Never/);
    assert.equal((await one.hook({ server: "s", tool: "look", args: {} })).body, "ran look");
  } finally { await one.close(); await two.close(); }
});

test("CC9 a slow press never puts back an older choice", async () => {
  const c = box(); writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { s: withServer(c), w: { type: "http", url: "https://w.example/mcp" } } }));
  let go; const held = new Promise((r) => { go = r; });
  const st = authStore(c.home); st.set("url:https://w.example/mcp", { access_token: "t", refresh_token: "r", revocation_endpoint: "https://w.example/revoke" });
  const m = make(c, { fetchFn: async (u) => { if (String(u).endsWith("/revoke")) await held; return new Response("no", { status: 404 }); }, wait: async () => {} });
  try {
    await m.sync();
    const slow = m.act({ action: "signout", server: "w" });
    await m.act({ action: "tool", server: "s", tool: "send", perm: "block" });
    go(); await slow;
    assert.deepEqual({ ...readChoices(join(c.home, ".coder", "mcp-choices.json")).tools.s }, { send: "block" }); // (saved for all projects: kept for all of them)
  } finally { await m.close(); }
});

test("CC10 a choice that can't be saved says so", { skip: !posix }, async () => {
  const c = box(); writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { s: withServer(c) } }));
  const m = make({ ...c, choicesFile: join(c.home, "file", "choices.json") }); writeFileSync(join(c.home, "file"), "in the way");
  try { await m.sync(); const r = await m.act({ action: "disable", server: "s" }); assert.equal(r.ok, false); assert.match(r.why, /could not be saved/); } finally { await m.close(); }
});

test("CC11 a connector started by another program (npx, a shell) ends with it", { skip: !posix }, async () => {
  const c = box(), srv = withServer(c);
  writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { s: { command: "sh", args: ["-c", JSON.stringify(process.execPath) + " " + srv.args[0] + " stay; true"] } } }));
  const m = make(c);
  assert.equal((await m.sync())[0].status, "connected");
  const pid = Number(readFileSync(join(c.home, "pids.txt"), "utf8").trim());
  assert.doesNotThrow(() => process.kill(pid, 0));
  await m.act({ action: "disable", server: "s" });
  for (let i = 0; i < 40; i++) { try { process.kill(pid, 0); } catch { break; } await new Promise((r) => setTimeout(r, 25)); }
  assert.throws(() => process.kill(pid, 0));
  await m.close();
});

test("CC12 the older kind of web server is spoken to at its own site only", async () => {
  const sent = [];
  const at = (endpoint) => async (url, init = {}) => {
    if (init.method === "POST") { sent.push(String(url)); return new Response("", { status: 202 }); }
    return new Response(new ReadableStream({ start(k) { k.enqueue(new TextEncoder().encode("event: endpoint\ndata: " + endpoint + "\n\n")); } }), { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  const go = (e) => connectSse("s", { url: "https://s.example/sse", headers: { "X-Key": "k" } }, { fetchFn: at(e), timeoutMs: 200 });
  assert.match((await go("https://else.example/m")).error, /elsewhere/); assert.deepEqual(sent, []);
  await go("/m?id=1"); assert.equal(sent[0], "https://s.example/m?id=1");
});

test("CC13 a web connector and one of this computer's with the same name: each keeps its own choice, and a call never lands on the other", async () => {
  const c = box(); writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { s: withServer(c) } }));
  const sent = [];
  const web = { list: async () => ({ connectors: ["look", "send"].map((t) => ({ name: "mcp__s__" + t, tool: t, label: "S: " + t, server: "web-1", connector: "S", perm: "ask" })) }), call: async (name) => { sent.push(name); return { text: "from the web", isError: false }; } };
  const m = make(c, { account: web });
  try {
    await m.sync(); if (typeof m.loadAccount === "function") await m.loadAccount();
    await m.act({ action: "tool", server: "s", tool: "send", perm: "block" });
    assert.deepEqual(m.tools().map((t) => [t.tool, t.server]), [["look", "s"], ["send", "web-1"]]);
    assert.equal((await m.call("mcp__s__send", {}, { server: "web-1" })).text, "from the web");
    assert.match((await m.call("mcp__s__send", {}, { server: "s" })).text, /set to Never/);
    process.kill(Number(readFileSync(join(c.home, "pids.txt"), "utf8").trim().split("\n").pop()), "SIGKILL");
    for (let i = 0; i < 80 && m.has("mcp__s__look"); i++) await new Promise((r) => setTimeout(r, 25));
    assert.match((await m.call("mcp__s__look", {}, { server: "s" })).text, /not connected/);
    assert.deepEqual(sent, ["mcp__s__send"]);
  } finally { await m.close(); }
});

test("CC14 two chats, each its own program, renew one sign-in at the same moment: the server is asked once and both go on", async () => {
  const home = box().home, code = join(home, "chat.mjs");
  authStore(home).set("e", { access_token: "old", refresh_token: "R1", expires_at: 1, token_endpoint: "https://auth.acme.example/t", client_id: "c", at: 1 });
  writeFileSync(code, `import { authStore, tokenFor } from ${JSON.stringify(new URL("../container/local-mcp-oauth.mjs", import.meta.url).href)};
import { appendFileSync } from "node:fs";
const f = async () => { appendFileSync(${JSON.stringify(join(home, "asked.txt"))}, "x"); await new Promise((r) => setTimeout(r, 400)); return new Response(JSON.stringify({ access_token: "new", refresh_token: "R2", expires_in: 3600 }), { headers: { "content-type": "application/json" } }); };
await new Promise((r) => setTimeout(r, Number(process.argv[2]) - Date.now()));
console.log(await tokenFor("e", authStore(${JSON.stringify(home)}), f));`);
  const at = String(Date.now() + 1200);
  const said = await Promise.all([1, 2].map(() => new Promise((ok) => { const p = spawn(process.execPath, [code, at]); let o = ""; p.stdout.on("data", (d) => { o += d; }); p.on("close", () => ok(o.trim())); })));
  assert.deepEqual(said, ["new", "new"]);
  assert.equal(readFileSync(join(home, "asked.txt"), "utf8"), "x");
  assert.deepEqual(readdirSync(join(home, ".coder")).filter((n) => n.endsWith(".lock")), []);
});
