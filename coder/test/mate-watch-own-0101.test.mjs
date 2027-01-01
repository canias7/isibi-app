// A MATE'S ALERT ON A REPOSITORY NEVER STARTS ITSELF (2027-01-01; src/gloopy-watches.mjs markOwn): what its own job wrote there through a connected app, as
// the person, came back as GitHub's news and started it again, and again. The whole product together, with a made-up app; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHmac } from "node:crypto";
import { joined, use, sleep } from "./fixtures/joined.mjs";
import { HOOK, REPO } from "./fixtures/github-stand-in.mjs";
import { d1 } from "./fixtures/d1.mjs";
import { addConnector, setPerms } from "../src/coder-mcp.mjs";
import { proofFor } from "../src/coder-auth.mjs";
import { watchAsk } from "../src/gloopy-watches.mjs";

const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { const x = await f(); if (x) return x; await sleep(50); } return null; };
for (const perm of ["allow", "ask"]) test("its own answer starts nothing; the next comment, and the person's own words, do: an app set to " + perm, { timeout: 90000 }, async () => {
  const calls = [], app = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => {
    if (q.method !== "POST") return r.writeHead(405).end(); const m = JSON.parse(b); if (m.id === undefined) return r.writeHead(202).end();
    const tool = { name: "add_issue_comment", description: "Comment", inputSchema: { type: "object", properties: { body: { type: "string" }, number: { type: "number" } } } };
    if (m.method === "tools/call") calls.push(m.params.arguments.body);
    const x = m.method === "initialize" ? { result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } } : m.method === "tools/list" ? { result: { tools: [tool] } } : m.method === "tools/call" ? { result: { content: [{ type: "text", text: "commented" }] } } : { error: { code: -32601, message: "no" } };
    r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...x })); }); });
  await new Promise((ok) => app.listen(0, "127.0.0.1", ok));
  const J = await joined(), p = J.person("ana@x.test"), w = J.w;
  try {
    w.env.ALERTS_DB = d1(); J.beat(); await J.github(p); const proof = await proofFor(w.env, "sid-" + p.name);
    const go = (path, body) => fetch("https://gofarther.test/api/coder/" + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + p.token, "x-coder-proof": proof, "content-type": "application/json" }, body: body && JSON.stringify(body) });
    await go("gloopy"); const { connector } = await addConnector(w.env, w.bucket, p.id, { name: "Hub", url: "http://127.0.0.1:" + app.address().port + "/mcp", side: "mates" }); await setPerms(w.bucket, p.id, connector.id, { group: "all", perm, side: "mates" });
    let n = 0, k = 100; J.ai.answer = (q) => (q.last.type === "function_call_output" ? "Answered." : use("mcp__hub__add_issue_comment", { number: 5, body: "Thanks, we look at it. (" + ++n + ")" }));
    const made = await watchAsk(w.env, w.bucket, { uid: p.id, email: p.email, chat: "gloopy-main", page: true }, { action: "add", kind: "github", repo: REPO, on: ["comment"], again: true, task: "Answer the comment there.", name: "Comments" }, { now: Date.now(), fetchFn: fetch }); assert.ok(made.ok, made.error);
    const said = async (body, by) => { const raw = JSON.stringify({ action: "created", repository: { full_name: REPO, id: 77 }, installation: { id: 1 }, sender: { login: by }, issue: { number: 5, title: "Mugs" }, comment: { id: ++k, body, html_url: "https://github.com/x", user: { login: by } } });
      assert.equal((await fetch("https://gofarther.test/api/coder/github/webhook", { method: "POST", headers: { "x-github-event": "issue_comment", "x-github-delivery": "d" + k, "x-hub-signature-256": "sha256=" + createHmac("sha256", HOOK).update(raw).digest("hex") }, body: raw })).status, 202); };
    const meta = () => w.bucket.json("coder/" + p.id + "/gloopy-main/meta.json") || {}, still = () => until(() => meta().status !== "running" && !meta().pending);
    const answers = async (to) => { if (perm === "ask") { const m = await until(() => meta().status !== "running" && meta().pending); assert.ok(m, "its card"); assert.equal((await go("projects/gloopy-main/approve", { id: m.id, decision: "once" })).status, 200); } assert.ok(await until(() => calls.length === to), "answer " + to); await sleep(300); await still(); };
    await said("Is it in blue?", "bob"); await answers(1);
    const ran = J.ai.asked.length; await said(calls[0], "ana"); await sleep(2500); assert.equal(J.ai.asked.length, ran, "its own answer starts nothing"); assert.equal(calls.length, 1);
    await said("And in red?", "bob"); await answers(2);
    await said("I think so too", "ana"); await answers(3);
  } finally { app.close(); app.closeAllConnections(); await J.end(); }
});
