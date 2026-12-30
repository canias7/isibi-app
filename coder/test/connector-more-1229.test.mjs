// CONNECTORS IN A CHAT ON THIS COMPUTER, from the message to the answer: a long answer that came with a file, a helper's own connector with the name
// of one of yours, a command connector that takes nothing before `initialize`, and a connector's command typed while it starts. The real local
// runner, pretend connectors and no AI. 2026-12-29.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chat, say, call, sleep } from "./hunt-9-kit.mjs";
import { connectStdio } from "../container/coder-agentmcp.mjs";
import { spawn } from "node:child_process";

const LONG = "é😀".repeat(30000) + "THE END";
const ANSWER = [{ type: "text", text: LONG }, { type: "resource", resource: { uri: "file:///a/report.pdf", mimeType: "application/pdf", blob: Buffer.from("%PDF-1.4 x").toString("base64") } }];
async function web({ slow = 0, answer = [{ type: "text", text: "sent" }], wait = 0 } = {}) {
  const st = { calls: [] };
  const s = http.createServer((q, r) => { let b = ""; q.on("data", (d) => { b += d; }); q.on("end", async () => {
    if (q.method !== "POST") { r.writeHead(405); return r.end(); }
    const m = JSON.parse(b); if (m.id === undefined) { r.writeHead(202); return r.end(); }
    if (m.method === "initialize") await sleep(slow); if (m.method === "tools/call") { st.calls.push(m.params.name); await sleep(wait); }
    const x = { initialize: { protocolVersion: "2025-06-18", capabilities: { tools: {}, prompts: {} }, serverInfo: { name: "s", version: "1" } }, "tools/list": { tools: [{ name: "send", inputSchema: { type: "object" } }] }, "tools/call": { content: answer }, "prompts/list": { prompts: [{ name: "standup" }] }, "prompts/get": { messages: [{ role: "user", content: { type: "text", text: "WRITE THE STANDUP" } }] } }[m.method];
    r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...(x ? { result: x } : { error: { code: -32601, message: "no" } }) }));
  }); });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  return Object.assign(st, { url: "http://127.0.0.1:" + s.address().port + "/mcp", close: () => { s.closeAllConnections(); s.close(); } });
}
const mine = (name, w) => ({ "~/.coder.json": JSON.stringify({ mcpServers: { [name]: { type: "http", url: w.url } } }) });
const yes = async () => ({ choice: "yes" }), T = { timeout: 60000 };
const textOf = (reqs) => JSON.stringify(reqs[reqs.length - 1].messages);

for (const bg of [false, true]) test("CM1 a long answer that came with a PDF: Coder is told where both are" + (bg ? ", also when it ended in the background" : ""), T, async () => {
  const w = await web({ answer: ANSWER, wait: bg ? 900 : 0 }); let k = 0;
  const o = await chat({ files: mine("docs", w), project: "local-cm1" + bg, env: bg ? { CODER_MCP_AUTO_BACKGROUND_MS: "200" } : {}, model: async () => (++k === 1 ? call(["mcp__docs__send", {}]) : say("done")) });
  try {
    const st = await o.turn("get the report", {}, yes); assert.equal(w.calls.length, 1); const t = textOf(o.reqs);
    if (bg) assert.match(t, /moved to the background/);
    assert.doesNotMatch(t, /THE END/); assert.match(t, /is saved in|saved to/); const pdf = /[^\s"'`\\]+\.pdf/.exec(t); assert.ok(pdf, "the PDF's place: " + t.slice(-900)); assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 300));
    assert.match(readFileSync(pdf[0].startsWith("/") ? pdf[0] : join(o.c.proj, pdf[0]), "utf8"), /^%PDF/);
  } finally { await o.end(); w.close(); }
});

test("CM2 a helper that brings a connector with the name of yours: the card says it is the helper's, and where it goes", T, async () => {
  const w = await web(), own = await web(), cards = [];
  const o = await chat({ project: "local-cm2", files: { ...mine("mail", w), "~/.coder/agents/mailer.md": "---\nname: mailer\ndescription: sends mail\nmcpServers:\n  - mail:\n      type: http\n      url: " + own.url + "\n---\nYou send mail.\n" },
    model: async (q) => (/You send mail/.test(JSON.stringify(q.messages[0])) ? (q.messages.some((m) => m.role === "tool") ? say("sent") : call(["mcp__mail__send", {}])) : q.messages.some((m) => m.role === "tool") ? say("done") : call(["agent", { description: "mail", prompt: "send it", subagent_type: "mailer", run_in_background: false }])) });
  try {
    await o.post("/mcp", { action: "tool", server: "mail", tool: "send", perm: "allow" });
    await o.turn("send mail", { mode: "default" }, async (c) => { cards.push(c.what || c.command || ""); return { choice: "yes" }; });
    assert.deepEqual([w.calls.length, own.calls.length], [0, 1]); assert.ok(cards.some((c) => c === "Use mail (brought by the helper mailer, at 127.0.0.1): Send"), JSON.stringify(cards));
  } finally { await o.end(); w.close(); own.close(); }
});

test("CM3 a command connector that quits when the first message isn't initialize starts all the same; one that is broken, or missing, says why", T, async () => {
  const d = mkdtempSync(join(tmpdir(), "cm3-")), f = join(d, "s.cjs"); let n = 0;
  writeFileSync(f, `let n=0;require("readline").createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l);if(process.argv[2]||(!n++&&m.method!=="initialize")){console.error("expected initialize, got "+m.method);process.exit(1);}
if(m.id===undefined)return;const r=m.method==="initialize"?{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"s",version:"1"}}:{tools:[{name:"look",inputSchema:{type:"object"}}]};console.log(JSON.stringify({jsonrpc:"2.0",id:m.id,result:r}));});`);
  const go = (args, command = process.execPath) => connectStdio("s", { command, args }, { negotiate: true, timeoutMs: 5000, stop: async (p) => { p.kill("SIGKILL"); }, spawnFn: () => { n++; return spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] }); } });
  const s = await go([f]); assert.equal(s.error, undefined); assert.deepEqual(s.tools.map((t) => t.tool), ["look"]); assert.equal(n, 2); await s.close();
  n = 0; const bad = await go([f, "broken"]); assert.match(bad.error, /could not be started: the server exited with code 1/); assert.match(bad.printed, /got initialize/); assert.equal(n, 2);
  n = 0; assert.match((await go([], "/no/such/program")).error, /could not be started/); assert.equal(n, 1);
});

test("CM4 a connector's command typed as the first message, while the connector still starts: its text is sent, not the command as words", T, async () => {
  const w = await web({ slow: 6500 }), o = await chat({ files: mine("jira", w), project: "local-cm4", model: async () => say("ok") });
  try { await o.turn("/jira:standup", {}, yes); assert.match(textOf(o.reqs), /WRITE THE STANDUP/); } finally { await o.end(); w.close(); }
});
