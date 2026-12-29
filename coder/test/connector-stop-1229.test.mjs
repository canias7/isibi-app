// STOP while a connector's call waits for its answer, wherever that call was made: in the chat, in a helper (with the chat's connector or one of its
// own), in a background helper, in a workflow and in Code Mode. The real local runner, a pretend connector and no AI. 2026-12-29.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { chat, say, call, sleep } from "./hunt-9-kit.mjs";

const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(30); } return false; };
/** A connector whose tool never answers: { url, calls, cancelled, gone }. */
async function hangs() {
  const st = { calls: 0, cancelled: 0, gone: 0 };
  const s = http.createServer((q, r) => { let b = ""; q.on("data", (d) => { b += d; }); q.on("end", () => {
    if (q.method !== "POST") { r.writeHead(405); return r.end(); }
    const m = JSON.parse(b); if (m.method === "notifications/cancelled") st.cancelled++;
    if (m.id === undefined) { r.writeHead(202); return r.end(); }
    if (m.method === "tools/call") { st.calls++; r.on("close", () => st.gone++); return; }
    const x = m.method === "initialize" ? { result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } } : m.method === "tools/list" ? { result: { tools: [{ name: "send", inputSchema: { type: "object" } }] } } : { error: { code: -32601, message: "no" } };
    r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...x }));
  }); });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  return Object.assign(st, { url: "http://127.0.0.1:" + s.address().port + "/mcp", close: () => new Promise((ok) => { s.closeAllConnections(); s.close(() => ok()); }) });
}
const SEND = ["mcp__mail__send", { to: "ana" }];
const mine = (w) => ({ "~/.coder.json": JSON.stringify({ mcpServers: { mail: { type: "http", url: w.url } } }) });
const helper = (more = "") => ({ "~/.coder/agents/mailer.md": "---\nname: mailer\ndescription: sends mail\n" + more + "---\nYou send mail.\n" });
const agent = (background) => ["agent", { description: "mail", prompt: "send it", subagent_type: "mailer", run_in_background: background }];
let nth = 0;
/** A turn whose connector call hangs, then `stop(o)`; the call must end, and the app be told, in a few seconds. */
async function stopped(w, files, model, stop, { env, ends = true } = {}) {
  const o = await chat({ files, model, env, project: "local-cs" + ++nth }), said = new Set();
  const yes = async () => { const a = (await o.state()).asking, pid = a && (a.pid || a); if (pid && !said.has(pid)) { said.add(pid); await o.post("/answer", { pid, choice: "yes" }); } };
  try {
    await o.start("send mail");
    assert.ok(await until(async () => { await yes(); return w.calls === 1; }), "the call was made: " + JSON.stringify((await o.state()).events.slice(-3)).slice(0, 600));
    const at = Date.now(); await stop(o);
    assert.ok(await until(() => w.gone === 1 && w.cancelled === 1, 5000), "the app was told: " + JSON.stringify(w));
    if (ends) { const st = await o.wait(null, 6000); assert.ok(st.result, "the turn ended"); assert.ok(Date.now() - at < 6000); assert.equal(st.result.status, "stopped"); }
    assert.equal(w.calls, 1);
    return o.st;
  } finally { await o.end(); await w.close(); }
}
const press = (o) => o.post("/stop");
const T = { timeout: 60000 };

test("CS1 in the chat itself", T, async () => { const w = await hangs(); await stopped(w, mine(w), async () => call(SEND), press); });
test("CS2 in a helper the chat waits for, with the chat's connector", T, async () => { const w = await hangs(); await stopped(w, { ...mine(w), ...helper() }, async (q, x) => (x.sub || /You send mail/.test(JSON.stringify(q.messages[0])) ? call(SEND) : call(agent(false))), press); });
test("CS3 in a helper with a connector of its own", T, async () => { const w = await hangs(); await stopped(w, helper("mcpServers:\n  - mail:\n      type: http\n      url: " + w.url + "\n"), async (q, x) => (x.sub || /You send mail/.test(JSON.stringify(q.messages[0])) ? call(SEND) : call(agent(false))), press); });
test("CS4 a background helper, stopped on its own", T, async () => {
  const w = await hangs(); let k = 0;
  await stopped(w, { ...mine(w), ...helper() }, async (q, x) => (x.sub || /You send mail/.test(JSON.stringify(q.messages[0])) ? call(SEND) : k++ ? say("ok") : call(agent(true))), async (o) => { const got = (await o.r.call("GET", "/bgstate?project=" + o.project)).body, id = JSON.stringify(got).match(/"id":"(h\d+)"/); assert.ok(id, JSON.stringify(got).slice(0, 500)); assert.equal((await o.post("/bgstop", { id: id[1] })).ok, true); }, { ends: false });
});
test("CS5 in a workflow's helper", T, async () => {
  const w = await hangs(); let k = 0;
  await stopped(w, mine(w), async (q) => (JSON.stringify(q.messages).includes("SEND THE MAIL NOW") && !JSON.stringify(q.messages).includes("send mail") ? call(SEND) : k++ ? say("ok") : call(["workflow", { script: "export const meta = { name: 'mail', description: 'mail' };\nreturn await agent('SEND THE MAIL ' + 'NOW');" }])), async (o) => { const got = (await o.r.call("GET", "/bgstate?project=" + o.project)).body, id = JSON.stringify(got).match(/"agentId":"(wf[^"]*)"/); assert.ok(id, JSON.stringify(got).slice(0, 700)); const r = await o.post("/wfctl", { run: id[1], stop: true }); assert.equal(r.ok, true, JSON.stringify(r)); }, { ends: false });
});
test("CS6 a call that Code Mode's code made", T, async () => { const w = await hangs(); await stopped(w, mine(w), async () => call(["repl", { code: "await tool('mcp__mail__send', { to: 'ana' })", description: "send" }]), press, { env: { CODER_EXPERIMENTAL_CODE_MODE: "1" } }); });
