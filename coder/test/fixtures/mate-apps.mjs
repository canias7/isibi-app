// MATES AND PRETEND APPS (2026-12-29): Coder's real Worker with storage in memory, a pretend computer whose answers the test gives, and MCP
// servers at https://<name>.example.com/mcp. No network, no AI call.
import { handleCoder, GLOOPY_ID } from "../../src/coder-routes.mjs";
import * as M from "../../src/coder-mcp.mjs";
import { runCoder, connectorTools } from "../../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../../container/gloopy-agent.mjs";
import { ALL_KEYS } from "../../container/gloopy-permissions.mjs";
import { bucketOf } from "./mate-rig.mjs";

export const WHO = { id: "u1", email: "me@x.y" };
const SEND = { name: "send_email", title: "Send email", description: "Send an email", inputSchema: { type: "object", properties: { to: { type: "string" } } } };
/** `apps`: { name: its tools }, connected for the Mates. `r.answer(call, app)`: what a call gives (a Response, a result, or nothing: "sent"). */
export async function place(apps = { gmail: [SEND] }) {
  const b = bucketOf(), r = { b, calls: [], jobs: [], answer: null, state: null };
  r.env = { CODER_ON: "on", CODER_USERS: WHO.email, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: b, CODER_PUBLIC_URL: "https://gofarther.example" };
  r.fetchFn = async (url, init = {}) => {
    const app = new URL(String(url)).hostname.split(".")[0], tools = apps[app]; if (!tools || init.method !== "POST") return new Response("no", { status: 404 });
    const q = JSON.parse(init.body); if (!("id" in q)) return new Response(null, { status: 202 });
    if (q.method === "tools/call") { r.calls.push({ app, ...q.params }); const a = r.answer && (await r.answer(q.params, app)); if (a instanceof Response) return a; return Response.json({ jsonrpc: "2.0", id: q.id, result: a || { content: [{ type: "text", text: "sent" }] } }); }
    if (q.method !== "initialize" && q.method !== "tools/list") return Response.json({ jsonrpc: "2.0", id: q.id, error: { code: -32601, message: "no" } });
    return Response.json({ jsonrpc: "2.0", id: q.id, result: q.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: app, version: "1" } } : { tools } });
  };
  r.deps = { fetchFn: r.fetchFn, authUser: async () => WHO, container: () => ({ fetch: async (req) => { const at = new URL(req.url).pathname, body = req.method === "POST" ? await req.json().catch(() => null) : null; if (at === "/turn") r.jobs.push(body); return Response.json(at === "/state" && r.state ? r.state : { ok: true }); } }) };
  r.coder = (req) => handleCoder(req, r.env, {}, r.deps);
  r.json = async (p, body, method = body ? "POST" : "GET") => { const x = await r.coder(new Request("https://gofarther.dev/api/coder/" + p, { method, headers: { Authorization: "Bearer ok", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })), d = await x.json().catch(() => ({})); return { ...d, status: x.status }; };
  const P = (id) => "projects/" + id + "/", file = (id, f) => b.read("coder/u1/" + id + "/" + f);
  r.meta = (id = GLOOPY_ID) => file(id, "meta.json"); r.events = (id = GLOOPY_ID) => file(id, "events.json") || [];
  r.send = (text, more = {}, id = GLOOPY_ID) => r.json(P(id) + "message", { text, ...more });
  /** The computer's job ends: `result` on top of an ordinary answer. */
  r.end = async (result = {}, events = [], id = GLOOPY_ID) => { r.state = { running: false, events, next: events.length, result: { status: "done", messages: [{ role: "user", content: "x" }], memory: "", ...result } }; const x = await r.json(P(id) + "state?since=0"); r.state = null; return x; };
  r.card = (cid, tool, args, id = GLOOPY_ID) => { const step = "Use " + tool; return r.end({ approvalRequest: { id: cid, kind: "connector", step, site: "x", url: "", connector: { tool: "mcp__" + tool.split(":")[0].toLowerCase() + "__" + tool.split(": ")[1], args } } }, [{ type: "approval", id: cid, step, kind: "connector", request: true }], id); };
  r.press = (cid, decision, more = {}, id = GLOOPY_ID) => r.json(P(id) + "approve", { id: cid, decision, ...more });
  r.apps = () => M.readConnectors(b, "u1", "mates");
  r.perm = async (app, tool, perm) => M.setPerms(b, "u1", (await r.apps()).find((c) => c.name.toLowerCase() === app).id, { tool, perm, side: "mates" });
  await r.json("gloopy");
  for (const n of Object.keys(apps)) await M.addConnector(r.env, b, "u1", { name: n[0].toUpperCase() + n.slice(1), url: "https://" + n + ".example.com/mcp", fetchFn: r.fetchFn, side: "mates" });
  return r;
}

export const ALLOW = Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"]));
export const call = (name, args, id = "k1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls) => ({ message: { role: "assistant", content, ...(calls ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
/** One turn of a Mate that makes `calls` of the app tool `label` ("Gmail: Send email"); `verdict`: what the check says of each. */
export async function turn(label, calls, { verdict = { decision: "allow", kind: "send", why: "It sends." }, text = "go", perm = "ask", deps = {}, ...input } = {}) {
  const events = [], ran = [], checks = []; let i = 0;
  const steps = [say("", calls.map((a, n) => call("mcp__c1__x", a, "k" + (n + 1)))), say("ok")];
  const out = await runCoder({ send: async (q) => { if ((q.tools || []).length) return steps[Math.min(i++, 1)]; checks.push(String(q.messages.at(-1).content)); return say(JSON.stringify(verdict)); }, exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), mcp: async (n, a) => { ran.push(a); return deps.mcp ? deps.mcp(n, a) : { text: "done", isError: false }; }, ...(deps.shop ? { shop: deps.shop } : {}), ...(deps.ask ? { ask: deps.ask } : {}) },
    { text, system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: ALLOW, connectors: connectorTools([{ name: "mcp__c1__x", label, description: "", perm, parameters: { type: "object", properties: {} } }]), ...input });
  return { out, events, ran, checks, card: events.find((e) => e.type === "approval"), told: (id = "k1") => String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content) };
}
