// A CONNECTOR'S SERVICE THAT ASKS THE PERSON SOMETHING IN THE MIDDLE OF A CALL (MCP elicitation), on this computer: made up, for the tests.
// `st.calls`: what was called with what; `st.answers`: what its questions were answered; `st.asks[tool]`: the question of each tool (none: no question).
import http from "node:http";
export const NO_FIELDS = { type: "object", properties: {} };
export async function askingApp(asks = {}, { tools = null, late = null } = {}) {
  const st = { calls: [], answers: [], asks, seq: 0, open: [], drops: 0 };
  const list = tools || [
    { name: "execute_sql", description: "Runs SQL on the project", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
    { name: "list_tables", description: "Lists the tables", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  ];
  const s = http.createServer((q, r) => {
    let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => {
      if (q.method !== "POST") return r.writeHead(405).end();
      const m = JSON.parse(b);
      if (m.id !== undefined && !m.method) { st.answers.push(m.result); r.writeHead(202).end(); const o = st.open.find((x) => x.q === m.id); return o && o.then(m.result); }
      if (m.id === undefined) return r.writeHead(202).end();
      if (m.method === "tools/call") {
        const name = m.params.name, args = m.params.arguments, ask = typeof st.asks[name] === "function" ? st.asks[name](args) : st.asks[name]; st.calls.push({ name, args });
        const line = (x) => { if (!r.destroyed) r.write("data: " + JSON.stringify({ jsonrpc: "2.0", ...x }) + "\n\n"); }, over = (text) => { line({ id: m.id, result: { content: [{ type: "text", text }] } }); r.end(); };
        r.writeHead(200, { "content-type": "text/event-stream" }); r.on("close", () => { if (!r.writableEnded) st.drops++; });
        if (!ask) return over(late ? late(name, args) : name === "list_tables" ? "orders, guests" : "OK: " + JSON.stringify(args));
        const id = "q" + ++st.seq, one = { q: id, then: (a) => over(a.action === "accept" ? "Ran it: " + JSON.stringify(a.content || {}) : a.action === "decline" ? "Not run: the user declined." : "The confirmation was cancelled."), withdraw: () => { line({ method: "notifications/cancelled", params: { requestId: id, reason: "Request timed out" } }); setTimeout(() => over("Not run: no confirmation in time."), 50); } };
        st.open.push(one); return line({ id, method: "elicitation/create", params: ask });
      }
      r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...(m.method === "initialize" ? { result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } } : m.method === "tools/list" ? { result: { tools: list } } : { error: { code: -32601, message: "no" } }) }));
    });
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  return Object.assign(st, { url: "http://127.0.0.1:" + s.address().port + "/mcp", close: () => { s.closeAllConnections(); s.close(); } });
}
