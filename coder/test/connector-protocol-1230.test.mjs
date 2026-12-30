// CONNECTORS THAT SPEAK THE PROTOCOL AS IT IS WRITTEN (2026-12-30), found by trying the official example servers and the protocol's own checks: the
// account's side (src/coder-mcp.mjs) and this computer's (container/local-mcp.mjs), against small stand-ins that behave as those did.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as L from "../container/local-mcp.mjs";
import * as M from "../src/coder-mcp.mjs";
import * as O from "../container/local-mcp-oauth.mjs";
import { issuerOf } from "../container/mcp-site.mjs";
import { withStructured, promptSaid } from "../container/coder-mcperr.mjs";
import { resultText } from "../src/coder-mcp.mjs";
import { fitConnectors } from "../src/coder-connector-fit.mjs";
import { J, service, store, envOf, browser, list, SITE } from "./fixtures/signin-rig.mjs";

const NEW = "2026-07-28", wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(20)) if (f()) return true; return false; };
const T = (name, props = {}) => ({ name, description: name, inputSchema: { type: "object", properties: props } });
/** A home and a folder for one computer's connectors, with a chat's own making of them. */
async function computer(servers, run, o = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "proto-"))), home = join(top, "h"), folder = join(top, "f");
  mkdirSync(home); mkdirSync(folder); writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: servers }));
  const m = L.makeLocalMcp({ home, folder, env: { PATH: process.env.PATH, HOME: home }, choicesFile: join(top, "c.json"), wait: async () => {}, ...o });
  try { await m.sync(); return await run(m, { home, folder }); } finally { await m.close(); rmSync(top, { recursive: true, force: true }); }
}
/** A web server: `on(m, req, res)` answers each message (m null for a GET); a value returned is the result. */
async function web(on, run) {
  const seen = [], open = new Set();
  const srv = http.createServer((req, res) => {
    let b = ""; req.on("data", (d) => { b += d; });
    req.on("end", async () => {
      const m = b && b[0] === "{" ? JSON.parse(b) : null; seen.push({ m, req, body: b });
      const say = (code, v, h = {}) => { res.writeHead(code, { "content-type": "application/json", ...h }); res.end(v === undefined ? "" : JSON.stringify(v)); };
      const r = await on(m, req, res, say); if (r === undefined || res.headersSent) return;
      say(200, { jsonrpc: "2.0", id: m.id, result: r });
    });
  });
  srv.on("connection", (s) => { open.add(s); s.on("close", () => open.delete(s)); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try { return await run("http://127.0.0.1:" + srv.address().port, seen); } finally { for (const s of open) s.destroy(); await new Promise((ok) => srv.close(ok)); }
}
const modern = { supportedVersions: [NEW], capabilities: { tools: { listChanged: true } }, serverInfo: { name: "n", version: "1" }, resultType: "complete" };
const said = (text, more = {}) => ({ content: [{ type: "text", text }], ...more });
const only = (m, say) => say(400, { jsonrpc: "2.0", id: m.id, error: { code: -32022, message: "Unsupported protocol version", data: { supported: [NEW] } } });

test("a tool's marked parameters go as headers too on a 2026-07-28 connection, and a tool whose marks are not valid is left out", async () => {
  const tools = [T("find", { region: { type: "string", "x-mcp-header": "Region" }, q: { type: "string" } }), T("bad", { a: { type: "string", "x-mcp-header": "No Good" } })];
  await web((m, req, res, say) => {
    if (!m || m.id === undefined) return say(405);
    if (m.method === "server/discover") return { ...modern, capabilities: { tools: {} } };
    if (m.method === "tools/list") return { tools, resultType: "complete" };
    if (req.headers["mcp-param-region"] !== "=?base64?w6k=?=") return say(400, { jsonrpc: "2.0", id: m.id, error: { code: -32020, message: "header is absent" } });
    return said("ran", { resultType: "complete" });
  }, (url) => computer({ s: { type: "http", url } }, async (m) => {
    const r = await m.call("mcp__s__find", { region: "é", q: "x" }, {});
    assert.equal(r.text, "ran");
    assert.deepEqual(m.tools().map((t) => t.name), ["mcp__s__find"]);
  }));
});

test("a tool added meanwhile reaches the chat on a 2026-07-28 connection, over the web and from a command", async () => {
  let tools = [T("one")], tell = null, asked = null;
  await web((m, req, res, say) => {
    if (!m || m.id === undefined) return say(405);
    if (m.method === "server/discover") return modern;
    if (m.method === "tools/list") return { tools, resultType: "complete" };
    if (m.method === "subscriptions/listen") { asked = m.params; res.writeHead(200, { "content-type": "text/event-stream" }); res.write(": hi\n\n"); tell = () => res.write("data: " + JSON.stringify({ jsonrpc: "2.0", method: "notifications/tools/list_changed" }) + "\n\n"); return; }
    return said("ok", { resultType: "complete" });
  }, (url) => computer({ s: { type: "http", url } }, async (m) => {
    assert.ok(await until(() => tell), "it asked to be told");
    assert.deepEqual(asked.notifications, { toolsListChanged: true });
    tools = [T("one"), T("two")]; tell();
    assert.ok(await until(() => m.tools().some((t) => t.name === "mcp__s__two")));
  }));
  const code = `let more=false;const T=(n)=>({name:n,description:n,inputSchema:{type:"object",properties:{}}});const say=(o)=>process.stdout.write(JSON.stringify({jsonrpc:"2.0",...o})+"\\n");
    require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(m.id===undefined)return;const ok=(r)=>say({id:m.id,result:{...r,resultType:"complete"}});
    if(m.method==="server/discover")return ok({supportedVersions:["${NEW}"],capabilities:{tools:{listChanged:true}},serverInfo:{name:"n",version:"1"}});
    if(m.method==="tools/list")return ok({tools:more?[T("one"),T("two")]:[T("one")]});
    if(m.method==="subscriptions/listen"){setTimeout(()=>{more=true;say({method:"notifications/tools/list_changed"});},50);return;}
    ok({});});`;
  await computer({ c: { command: process.execPath, args: ["-e", code] } }, async (m) => { assert.ok(await until(() => m.tools().some((t) => t.name === "mcp__c__two"))); });
});

test("a server that lets anyone connect and asks for a sign-in only for its tools needs a sign-in, not a reconnect", () => web((m, req, res, say) => {
  if (!m || m.id === undefined) return say(m ? 202 : 405);
  if (m.method === "initialize") return { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "n", version: "1" } };
  if (m.method === "tools/list") return say(401, { error: "invalid_token" }, { "www-authenticate": "Bearer" });
  return say(400, { error: "no" });
}, (url) => computer({ s: { type: "http", url } }, async (m) => { assert.equal(m.status()[0].status, "needs authentication"); })));

test("an app on the newest protocol only, slow to wake, is connected at the first try, on both sides", async () => {
  const slowFirst = () => { let n = 0; return async (m, req, res, say) => {
    if (!m || m.id === undefined) return say(405);
    if (m.method === "server/discover") { if (!n++) await wait(900); return { ...modern, capabilities: { tools: {} } }; }
    if (m.method === "initialize") return only(m, say);
    return m.method === "tools/list" ? { tools: [T("one")], resultType: "complete" } : said("ok", { resultType: "complete" });
  }; };
  await web(slowFirst(), (url) => computer({ s: { type: "http", url } }, async (m) => { assert.equal(m.status()[0].status, "connected", m.status()[0].why); }, { env: { PATH: process.env.PATH, MCP_TIMEOUT: "2000" } }));
  let asks = 0;
  const f = async (u, init = {}) => {
    const m = init.body ? JSON.parse(init.body) : null;
    if (!m) return new Response(null, { status: 405 });
    if (m.method === "server/discover") { if (!asks++) await new Promise((_, no) => init.signal.addEventListener("abort", () => no(new Error("aborted")))); return J({ jsonrpc: "2.0", id: m.id, result: modern }); }
    if (m.method === "initialize") return J({ jsonrpc: "2.0", id: m.id, error: { code: -32022, message: "Unsupported protocol version", data: { supported: [NEW] } } }, 400);
    return J({ jsonrpc: "2.0", id: m.id, result: { tools: [T("one")], resultType: "complete" } });
  };
  const [r] = await M.mcpSession("https://slow.example/mcp", "", [["tools/list", {}]], { fetchFn: f, probeMs: 50, wait: async () => {} });
  assert.equal(r.tools.length, 1);
  assert.equal(asks, 2);
});

test("an answer cut on its way is taken up where it stopped; the call is not sent again", async () => {
  let calls = 0, from = null;
  await web((m, req, res, say) => {
    if (!m) { if (!req.headers["last-event-id"]) return say(405); from = req.headers["last-event-id"]; res.writeHead(200, { "content-type": "text/event-stream" }); return void res.end("id: 2\ndata: " + JSON.stringify({ jsonrpc: "2.0", id: calls.id, result: said("paid once") }) + "\n\n"); }
    if (m.id === undefined) return say(202);
    if (m.method === "initialize") return { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "n", version: "1" } };
    if (m.method === "tools/list") return { tools: [T("pay")] };
    if (m.method !== "tools/call") return say(400, { error: "no" });
    calls = { id: m.id, n: (calls.n || 0) + 1 }; res.writeHead(200, { "content-type": "text/event-stream" }); res.end("retry: 10\nid: 1\ndata: \n\n");
  }, (url) => computer({ s: { type: "http", url } }, async (m) => {
    const r = await m.call("mcp__s__pay", {}, {});
    assert.deepEqual([r.text, calls.n, from], ["paid once", 1, "1"]);
  }));
});

test("what an app gives only as structured content is told beside its text, and not twice", () => {
  const ids = { ids: ["inv_1", "inv_2"], total: 2 };
  assert.match(resultText(said("Found 2 invoices", { structuredContent: ids })).text, /Found 2 invoices\n\nStructured content:\n\{"ids":\["inv_1","inv_2"\],"total":2\}/);
  assert.equal(resultText({ structuredContent: ids }).text, JSON.stringify(ids));
  assert.equal(withStructured(JSON.stringify(ids, null, 2), ids), JSON.stringify(ids, null, 2));
  assert.equal(withStructured("a long\nfile", { content: "a long\nfile" }), "a long\nfile");
  assert.equal(withStructured("a\nb", { result: ["a", "b"] }), "a\nb");
  assert.equal(withStructured("[\n 1\n]", { items: [1] }), "[\n 1\n]");
  assert.match(withStructured("Done", { id: "x7" }), /x7/);
  assert.match(withStructured("Page 1 of 1", { total: 1 }), /"total":1/);
  assert.match(withStructured("Invoice created. Total: $1200", { number: "12" }), /"number":"12"/);
  assert.match(withStructured("Found 2 invoices from 2021", { ids: ["1", "2"] }), /"ids":\["1","2"\]/);
  assert.equal(resultText({ content: [{ type: "resource_link", uri: "a://b", name: "Plan" }] }).text, "[a link: a://b (Plan)]");
  assert.equal(promptSaid({ messages: [{ content: { type: "text", text: "Look" } }, { content: { type: "image", data: "AA==" } }] }), "Look\n\n[a picture, not shown]");
});

test("a command that prints without ending its line still has its answer read", async () => {
  const code = `const say=(o)=>process.stdout.write(JSON.stringify(o)+"\\n");require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(m.id===undefined)return;const ok=(result)=>say({result,jsonrpc:"2.0",id:m.id});
    if(m.method==="initialize")return ok({protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"n",version:"1"}});if(m.method==="tools/list")return ok({tools:[{name:"go",inputSchema:{type:"object"}}]});
    if(m.method==="tools/call"){process.stdout.write("working... ");return ok({content:[{type:"text",text:"done"}]});}say({jsonrpc:"2.0",id:m.id,error:{code:-32601,message:"no"}});});`;
  await computer({ c: { command: process.execPath, args: ["-e", code] } }, async (m) => { assert.equal(await Promise.race([m.call("mcp__c__go", {}, {}).then((r) => r.text), wait(4000).then(() => "no answer")]), "done"); });
});

test("a sign-in on this computer reads the sign-in server's own settings before its site's, and says what kind of app it is", async () => {
  const at = { "https://app.example/.well-known/oauth-protected-resource/mcp": { resource: "https://app.example/mcp", authorization_servers: ["https://id.example/acme"] },
    "https://id.example/.well-known/oauth-authorization-server": { issuer: "https://id.example", authorization_endpoint: "https://id.example/a", token_endpoint: "https://id.example/t" },
    "https://id.example/acme/.well-known/openid-configuration": { issuer: "https://id.example/acme", authorization_endpoint: "https://id.example/acme/a", token_endpoint: "https://id.example/acme/t", registration_endpoint: "https://id.example/acme/r" } };
  let sent = null;
  const f = async (u, init = {}) => { if (String(u).endsWith("/acme/r")) { sent = JSON.parse(init.body); return J({ client_id: "c" }, 201); } return at[String(u)] ? J(at[String(u)]) : new Response("", { status: 404 }); };
  assert.equal((await O.discover("https://app.example/mcp", f)).token, "https://id.example/acme/t");
  await O.startSignIn({ serverUrl: "https://app.example/mcp", endpoint: "e", store: {}, fetchFn: f, listen: async () => ({ port: 4999, wait: new Promise(() => {}), close() {} }) });
  assert.equal(sent.application_type, "native");
});

test("the name a sign-in's answer must give is the one that was looked up, unless the settings' own name fits its token address", () => {
  const asked = "https://app.example", s = (issuer, token_endpoint) => issuerOf({ issuer, token_endpoint }, asked);
  assert.equal(s("https://login.other.example", "https://app.example/token"), asked);
  assert.equal(s("https://auth.idp.example", "https://api.idp.example/token"), "https://auth.idp.example");
  assert.equal(s("https://accounts.google.com", "https://oauth2.googleapis.com/token"), "https://accounts.google.com");
  assert.equal(issuerOf({}, asked), asked);
});

test("the account's registration says it is a web app", async () => {
  const w = service(), b = store(), go = browser(b, { fetchFn: async (u, init) => { if (String(u).endsWith("/register")) w.reg = JSON.parse(init.body); return w.fetchFn(u, init); } });
  await go("POST", "/connectors", { name: "S", url: "https://acme.example/mcp" });
  assert.equal(w.reg.application_type, "web");
  assert.equal(M.clientDoc(envOf(b)).application_type, "web");
});

test("two accounts of one app: the one that works counts, so the app is not suggested again", () => {
  const url = "https://mcp.linear.app/mcp", acc = (id, status) => ({ id, name: "Linear", url, status });
  assert.deepEqual(fitConnectors({ query: "linear issues", owned: [acc("a", "auth"), acc("b", "ok")] }), []);
  assert.equal(fitConnectors({ query: "linear issues", owned: [acc("a", "auth")] })[0].id, "a");
});
