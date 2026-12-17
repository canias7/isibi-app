// A LOCAL CHAT, END TO END, FOR local-bugs-1204.test.mjs: the real local runner (coder-local.mjs) with a scripted model, wired as
// the desktop app wires it, started in a process of its own so the agent's code can be a COPY in any folder (".../Go
// Farther/agent/") and the program that runs it can be a copy too (".../Go Farther.app/Contents/MacOS/Go Farther").
//
//   <node> local-bugs-harness.mjs <spec.json>   -> one line of JSON on stdout
//
// spec: { agent (the folder with coder-local.mjs), folder (the project), home, calls: [{ name, args }] (the model's tool calls,
// one per round), text (the message), mode, rules, settings, worker (true: Coder's Worker's real handler for
// /api/coder/environment, with a signed-in desktop app and a local chat), turn (more fields for /turn), get: [paths asked of
// the runner after the turn] }.
// out: { replies: [{ name, output }], events, hits, tools (the first round's tool names), system (the first round's
// instructions), bucket (keys the Worker's storage ended with), got: { path: body }, sent (the paths send_user_file told the
// desktop app, 2026-12-17), error }.
import http from "node:http";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
process.env.CODER_LOCAL_TEST = "1";
const out = { replies: [], events: [], hits: [], tools: [], system: "", bucket: [], got: {}, error: "" };
const done = (code = 0) => { process.stdout.write(JSON.stringify(out) + "\n", () => process.exit(code)); };
const CHAT = "local-bugs1";

try {
  const RUN = await import(pathToFileURL(join(spec.agent, "coder-local.mjs")).href);
  // CODER'S WORKER, ITS REAL HANDLER (src/coder-envapi.mjs handleLocalEnv), behind the fake server: the person signed in, the
  // desktop app registered, the chat a local one.
  let worker = null;
  const uid = "user-1234567890abcdef", me = { id: uid, email: "me@x.y" };
  if (spec.worker) {
    const L = await import("../src/coder-local.mjs");
    const R = await import("../src/coder-routes.mjs");
    const E = await import("../src/coder-envapi.mjs");
    const m = new Map();
    const bucket = { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
    const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket };
    // (spec.ghConnected: GitHub connected in Coder, with a stand-in GitHub that knows only ana/shop, which the person may push to.)
    // (And pull request #7, for review, pr_comments and auto_fix: gh-review-1211.test.mjs. What was posted: out.ghPosted.)
    const ghFetch = async (url, init = {}) => {
      const u = String(url), m = init.method || "GET";
      if (m === "GET" && /\/repos\/ana\/shop$/.test(u)) return Response.json({ full_name: "ana/shop", default_branch: "main", permissions: { push: true } });
      if (m === "GET" && /\/repos\/ana\/shop\/pulls\/7$/.test(u)) return Response.json({ number: 7, title: "Add totals", body: "Adds totals.", state: "open", head: { ref: "coder/local-bugs1", sha: "abc123", repo: { full_name: "ana/shop" } }, base: { ref: "main" } });
      if (m === "GET" && /\/repos\/ana\/shop\/pulls\/7\/files/.test(u)) return Response.json([{ filename: "src/total.js", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-return a + b\n+return a - b" }]);
      if (m === "POST" && /\/repos\/ana\/shop\/pulls\/7\/reviews$/.test(u)) { (out.ghPosted = out.ghPosted || []).push(JSON.parse(init.body)); return Response.json({ id: 1, html_url: "https://github.com/ana/shop/pull/7#pullrequestreview-1" }); }
      return Response.json({ message: "Not Found" }, { status: 404 });
    };
    const deps = { authUser: async (r) => (r.headers.get("authorization") === "Bearer signed-in-token" ? me : null), coderAllowed: R.coderAllowed, ...(spec.ghConnected ? { fetchFn: ghFetch, appJwtFn: async () => null } : {}) };
    const INSTALL = "0123456789abcdef0123456789abcdef";
    const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { authorization: "Bearer signed-in-token", "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's MacBook" }) }), env, deps);
    const credential = (await reg.json()).credential;
    await bucket.put("coder/" + uid + "/" + CHAT + "/meta.json", JSON.stringify(L.localChatMeta(CHAT, { folder: spec.folder, computer: "Ana's MacBook", computerId: INSTALL })));
    if (spec.ghConnected) await (await import("../src/coder-github.mjs")).saveConnection(env, bucket, uid, { access: "ghu_harness_token" }, "ana");
    worker = { env, deps, bucket, credential, handle: (req) => E.handleLocalEnv(req, env, deps), path: E.ENV_PATH };
  }
  let n = 0;
  const bodies = [];
  const calls = Array.isArray(spec.calls) ? spec.calls : [];
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", async () => {
      const b = Buffer.concat(parts).toString("utf8");
      out.hits.push(req.method + " " + req.url);
      const json = (status, j) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
      if (req.url === "/api/coder/model") {
        let j = null; try { j = JSON.parse(b); } catch { j = null; }
        // (A call with no tools is not the chat's own round: the page reader of web_fetch, a title, a summary.)
        if (!j || !Array.isArray(j.tools) || !j.tools.length) return json(200, { output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "READER-ANSWER" }] }], usage: {} });
        bodies.push(j);
        const c = calls[n++];
        return json(200, { output: c ? [{ type: "function_call", call_id: "c" + n, name: c.name, arguments: JSON.stringify(c.args || {}) }] : [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Done." }] }], usage: {} });
      }
      if (worker && req.url === worker.path) {
        const headers = {}; for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string" && k !== "host" && k !== "content-length" && k !== "connection") headers[k] = v;
        const r = await worker.handle(new Request("https://gofarther.dev" + req.url, { method: req.method, headers, body: b }));
        res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/json" });
        return res.end(Buffer.from(await r.arrayBuffer()));
      }
      if (req.url === "/page") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<html><head><title>Fetched page</title></head><body><h1>FETCHED-MARK</h1></body></html>"); }
      json(404, { error: "error: the test server has no " + req.url });
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const port = srv.address().port;
  out.port = port;
  const tmp = (x) => mkdtempSync(join(tmpdir(), "lbh-" + x + "-"));
  const env = { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false", ...(spec.env || {}) };
  const model = { url: "http://127.0.0.1:" + port + "/api/coder/model", token: "signed-in-token", proof: "p", desktop: worker ? worker.credential : "d".repeat(8), chat: CHAT };
  const r = await RUN.makeLocalRunner({ folder: spec.folder, home: spec.home, login: {}, chat: CHAT, model, memRoot: tmp("m"), gitRoot: tmp("g"), bgRoot: tmp("b"), env, sent: (chat, paths) => { (out.sent = out.sent || []).push({ chat, paths }); return true; }, ...(spec.vars ? { vars: spec.vars } : {}), ...(spec.platform ? { platform: spec.platform } : {}) });
  const sub = (v) => JSON.parse(JSON.stringify(v).replaceAll("__PORT__", String(port)));
  for (const c of calls) c.args = sub(c.args || {});
  const turn = { project: CHAT, text: spec.text || "go", messages: [], mode: spec.mode || "bypassPermissions", allowBypass: true, rules: spec.rules || { allow: [] }, ...(spec.turn || {}) };
  const t = await r.call("POST", "/turn", turn);
  out.turn = { status: t.status, body: t.body };
  let st = null;
  const until = Date.now() + (spec.waitMs || 60_000);
  while (Date.now() < until && !(st && st.result)) {
    st = (await r.call("GET", "/state?project=" + CHAT + "&since=0")).body;
    // (A card: answered yes, as the person would.)
    if (st && st.asking && spec.answer !== false) await r.call("POST", "/answer", { project: CHAT, choice: spec.answerChoice || "yes", ...(spec.answerComment ? { comment: spec.answerComment } : {}), pid: typeof st.asking === "string" ? st.asking : st.asking.pid });
    await new Promise((ok) => setTimeout(ok, 40));
  }
  out.events = ((st && st.events) || []).map((e) => JSON.parse(JSON.stringify(e)));
  out.result = (st && st.result) || null;
  if (bodies[0]) {
    out.tools = (bodies[0].tools || []).map((x) => x.name || (x.function && x.function.name));
    out.system = String(bodies[0].instructions || "") || JSON.stringify((bodies[0].input || []).filter((m) => m && (m.role === "system" || m.role === "developer")));
  }
  out.rounds = bodies.map((b) => ({ system: String(b.instructions || "") || JSON.stringify((b.input || []).filter((m) => m && (m.role === "system" || m.role === "developer"))), tools: (b.tools || []).map((x) => x.name || (x.function && x.function.name)) }));
  // (`marks`: for each round the model was asked, which of these words were anywhere in what it was sent.)
  out.marks = bodies.map((b) => { const s = JSON.stringify({ i: b.instructions, in: b.input }); return Object.fromEntries((spec.marks || []).map((m) => [m, s.includes(m)])); });
  const last = bodies[bodies.length - 1];
  const outputs = new Map();
  for (const b of bodies) for (const m of b.input || []) if (m && m.type === "function_call_output") outputs.set(m.call_id, typeof m.output === "string" ? m.output : JSON.stringify(m.output));
  void last;
  calls.forEach((c, i) => out.replies.push({ name: c.name, output: outputs.has("c" + (i + 1)) ? outputs.get("c" + (i + 1)) : null }));
  for (const p of spec.get || []) out.got[p] = (await r.call("GET", p)).body;
  if (worker) out.bucket = [...worker.bucket.m.keys()];
  if (worker && worker.bucket.m.has("coder/" + uid + "/gh-auto.json")) out.ghAuto = JSON.parse(worker.bucket.m.get("coder/" + uid + "/gh-auto.json"));
  await Promise.resolve(r.close()).catch(() => {});
  srv.close();
  done(0);
} catch (e) { out.error = String((e && e.stack) || e).slice(0, 2000); done(1); }
