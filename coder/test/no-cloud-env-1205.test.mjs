// THE CLOUD ENVIRONMENT CODE IS DELETED (owner, 2026-12-05, after being told the AI's cloud environment tools were only
// switched off in local chats: "delete the cloud stuff. Delete it."). Coder is local only: the desktop app runs the agent on
// the owner's computer, and a local environment is the desktop app's own (desktop/envs.js), not this.
//   NC1  Coder has no environment tools, anywhere they were named; request_secret stays (Gloopy uses it).
//   NC2  The Worker has no environment routes and no environment lookups; asking changes nothing that is stored.
//   NC3  An old cloud chat with environment steps still opens, and the page shows them as plain past steps, no buttons.
//   NC4  A local chat still publishes a page through its runner to Coder's Worker.
//   NC5  Gloopy keeps its tools and its own key store.
// Code only: no stored record (a saved cloud environment, an old chat) is deleted by any of this.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, existsSync, readdirSync, mkdtempSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as A from "../container/coder-agent.mjs";
import * as R from "../src/coder-routes.mjs";
import * as L from "../src/coder-local.mjs";
import * as EA from "../src/coder-envapi.mjs";
import * as ES from "../src/coder-environments.mjs";
import * as SC from "../container/coder-servercall.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const src = (f) => readFileSync(path.join(ROOT, f), "utf8");
const PAGE = src("public/coder.js");
const ENV_TOOLS = ["get_environment", "update_environment", "create_environment", "switch_environment", "list_environments"];
const uid = "user-1234567890abcdef", me = { id: uid, email: "me@x.y" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket });
const coder = (env, more = {}) => async (p, init = {}) => {
  const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, { ...more, fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me, container: () => ({ fetch: async () => new Response(JSON.stringify({ ok: true })) }) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const made = [];
const tmp = (name) => { const d = mkdtempSync(path.join(tmpdir(), "nce-" + name + "-")); made.push(d); return realpathSync(d); };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

test("NC1 Coder has no cloud environment tools: not offered, not handled, not in its instructions, the tool search list, the sizes for the Tools page or the image; request_secret stays, by its two names", async () => {
  const names = A.CODER_TOOLS.map((t) => t.function.name);
  for (const n of ENV_TOOLS) {
    assert.equal(names.includes(n), false, n + " is not a tool");
    assert.equal(A.LOCAL_OFF_TOOLS.includes(n), false, n + ": nothing left to switch off in a local chat");
    assert.equal(A.NOT_FROM_GITHUB.includes(n), false, n);
    assert.equal(A.CODER_SYSTEM.includes(n), false, n + " is not in Coder's instructions");
  }
  assert.doesNotMatch(A.CODER_SYSTEM, /THIS CHAT'S ENVIRONMENT/);
  assert.equal(A.ENV_TOOL_NAMES, undefined);
  assert.equal(existsSync(path.join(ROOT, "container/coder-envtools.mjs")), false, "the module is gone");
  // A call to one anyway is no tool: Coder is told so, no card is shown, and Coder's server is never asked.
  const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  const steps = [{ message: { role: "assistant", content: "", tool_calls: [call("update_environment", { environment_name: "Default", reason: "r", add_allowed_hosts: ["api.example.com"] }, "u1"), call("get_environment", {}, "g1")] }, usage: { in: 1, out: 1 } }, { message: { role: "assistant", content: "Done." }, usage: { in: 1, out: 1 } }];
  let n = 0; const events = [], asked = [];
  const out = await A.runCoder({ send: async () => steps[Math.min(n++, 1)], exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), envApi: async (b) => { asked.push(b); return {}; }, ask: async () => ({ choice: "approved", result: "x" }) }, { text: "allow api.example.com" });
  const told = out.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
  assert.equal(told.length, 2);
  for (const t of told) assert.match(t, /^Error: No such tool available: (update|get)_environment/);
  assert.equal(events.some((e) => e.type === "envchange"), false, "no card");
  assert.deepEqual(asked, [], "Coder's server was not asked");
  // Where else they were named.
  const TS = await import("../container/coder-toolsearch.mjs");
  const { TOOL_SIZES } = await import("../container/coder-toolsizes.mjs");
  const P = await import("../container/coder-privacy.mjs");
  const PARK = await import("../container/coder-park.mjs");
  const AG = await import("../container/coder-agents.mjs");
  for (const n of ENV_TOOLS) {
    assert.equal(TS.DEFERRED_TOOLS.includes(n), false, n);
    assert.equal(Object.keys(TOOL_SIZES).some((k) => k.endsWith("__" + n) || k === n), false, n + " has no size on the Tools page");
    assert.equal(n in P.REMOTE_TOOLS, false, n);
    assert.equal(AG.SUBAGENT_FOREGROUND_EXTRA.includes(n), false, n);
  }
  assert.equal(PARK.PARK_KINDS.includes("envchange"), false);
  for (const f of readdirSync(path.join(ROOT, "container")).filter((x) => /^(coder|gloopy|local)-.*\.mjs$|^server\.mjs$/.test(x))) {
    const text = src("container/" + f);
    assert.equal(text.includes("coder-envtools.mjs\""), false, f + " imports the deleted module");
    assert.doesNotMatch(text, /c\.name === "(get|update|create|switch)_environment"|ENV_TOOL_NAMES/, f);
  }
  assert.match(src("container/Dockerfile"), / coder-servercall\.mjs /);
  assert.doesNotMatch(src("container/Dockerfile"), /coder-envtools\.mjs/);
  // request_secret stays (Gloopy's key card), with Claude Code's name for hooks and rules.
  assert.ok(names.includes("request_secret"));
  assert.deepEqual({ ...SC.REMOTE_TOOL_NAMES }, { request_secret: "mcp__claude-code-remote__request_credential" });
  assert.deepEqual(SC.remoteAliases("mcp__claude-code-remote__request_credential"), ["mcp__Claude_Code_Remote__request_credential", "mcp__bf7c680d-5fdc-5ef4-b4a0-abadb619bf0a__request_credential"]);
  assert.deepEqual(SC.remoteAliases("mcp__claude-code-remote__get_environment"), []);
  assert.ok(Object.keys(TOOL_SIZES).includes("mcp__claude-code-remote__request_credential"));
});

test("NC2 an account without cloud chats has no environment routes, and nobody has an environment card or lookups for the AI: listing, making, renaming, archiving, picking and changing one, and an environment card's approval, all are refused; nothing stored changes (the routes for cloud chats: cloud-env-1224.test.mjs)", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), go = coder(env);
  // What an account from the cloud days has stored: its list, a saved environment (sealed), a cloud chat.
  await ES.writeEnvData(env, bucket, uid, "shop-ab12", { script: "npm ci", vars: { NODE_ENV: "test" }, secrets: [], network: { mode: "custom", hosts: ["api.example.com"], defaults: true } });
  await ES.saveEnvList(bucket, uid, [{ id: "default", name: "Default", at: 0, repos: [] }, { id: "shop-ab12", name: "shop", at: 1, repos: ["ana/shop"] }]);
  await bucket.put("coder/" + uid + "/shop-old1/meta.json", JSON.stringify({ id: "shop-old1", repo: "ana/shop", base: "main", branch: "coder/shop-old1", turn: 4, status: "idle", envId: "shop-ab12" }));
  // (This account's own records: a signed-in request also notes who the person is, elsewhere.)
  const mine = () => JSON.stringify([...bucket.m.entries()].filter(([k]) => k.startsWith("coder/" + uid + "/")).sort());
  const before = mine();
  const asks = [
    ["environments", "GET"], ["environments", "POST", { name: "testing", script: "echo hi" }], ["environments/shop-ab12", "POST", { name: "renamed" }], ["environments/shop-ab12", "POST", { archive: true }],
    ["projects/shop-old1/env", "GET"], ["projects/shop-old1/env", "POST", { script: "rm -rf x", network: { mode: "full" } }], ["projects/shop-old1/environment", "POST", { envId: "default" }],
    ["projects/shop-old1/envchange", "POST", { tool: "update_environment", args: { environment_name: "shop", add_allowed_hosts: ["evil.example"] }, shown: {} }],
  ];
  for (const [p, method, body] of asks) {
    const r = await (p.startsWith("environments") ? coder(env, { cloudPaused: true }) : go)(p, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.ok(r.status >= 400, method + " " + p + " answered " + r.status);
    assert.equal(r.data.environments, undefined, p); assert.equal(r.data.environment, undefined, p);
  }
  assert.equal(mine(), before, "the stored list, the saved environment and the chat are as they were");
  // The saved environment is still readable by what is kept (the store), sealed as before.
  assert.deepEqual((await ES.readEnvData(env, bucket, uid, "shop-ab12")).vars, { NODE_ENV: "test" });
  // The runner's address answers no environment lookup, for a cloud job or a local chat.
  for (const gone of ["approveEnvChange", "envState", "pushNetwork"]) assert.equal(EA[gone], undefined, gone);
  for (const a of ["get", "list", "check"]) assert.equal(EA.LOCAL_ENV_REFUSED.includes(a), false, a + ": nothing left to refuse by name");
  const routes = src("src/coder-routes.mjs"), envapi = src("src/coder-envapi.mjs");
  assert.doesNotMatch(routes, /action === "envchange"|action === "env" &&|action === "environment" &&|envMoved|coder-envtools/);
  assert.doesNotMatch(envapi, /envAnswer|envCard|planUpdate|planCreate|planSwitch|coder-envtools/);
  for (const gone of ["reposFrom", "envRepos"]) assert.equal(ES[gone], undefined, gone);
  // (The store stays: Gloopy's keys, the key card's route and the paused cloud turn read it.)
  for (const kept of ["listEnvs", "readEnvData", "writeEnvData", "envIdOf", "envForRepo", "GLOOPY_ENV"]) assert.ok(ES[kept], kept);
  // The machine's side: no moved-chat handling, no environment name note.
  const server = src("container/server.mjs");
  assert.doesNotMatch(server, /envMoved|envNameNote|setupMoved/);
});

test("NC3 an old cloud chat with environment steps still opens: its steps come back whole, and the page draws each environment card as one plain past line (no card, no buttons, nothing to click) and an environment lookup as plain output", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), go = coder(env);
  const old = [
    { type: "user", text: "allow the registry" },
    { type: "bash", id: "g1", tool: "environment", verb: "Looked up", command: "this chat's environment" },
    { type: "result", id: "g1", code: 0, output: "{\"name\":\"Default\"}", envTable: { name: "Default", network: "Limited" } },
    { type: "envchange", kind: "update", tool: "update_environment", name: "Default", pid: "p1abcdef", args: { add_allowed_hosts: ["registry.example.com"] }, change: { add: ["registry.example.com"] } },
    { type: "permanswer", pid: "p1abcdef", choice: "approved" },
    { type: "envchange", kind: "create", tool: "create_environment", name: "shop <b>api</b>", pid: "p2abcdef", script: "npm ci" },
    { type: "envchange", kind: "switch", tool: "switch_environment", name: "shop", pid: "p3abcdef" },
    { type: "envchange", kind: "allow_host", host: "registry.example.com", reason: "the private packages" },
    { type: "envchange", kind: "new_environment", name: "blog", script: "npm ci", network: "trusted" },
    { type: "envchange", kind: "setup_script", script: "npm ci" },
    { type: "text", text: "Done." },
  ];
  await bucket.put("coder/" + uid + "/shop-old1/meta.json", JSON.stringify({ id: "shop-old1", repo: "ana/shop", base: "main", branch: "coder/shop-old1", turn: 2, status: "idle", envId: "default", title: "Allow the registry" }));
  await bucket.put("coder/" + uid + "/shop-old1/events.json", JSON.stringify(old));
  const opened = await go("projects/shop-old1");
  assert.equal(opened.status, 200, JSON.stringify(opened.data).slice(0, 200));
  const events = opened.data.events || [];
  assert.equal(events.filter((e) => e.type === "envchange").length, 6, "every environment step is still in the chat");
  assert.equal(bucket.m.get("coder/" + uid + "/shop-old1/events.json"), JSON.stringify(old), "opening it changed nothing");
  // THE PAGE'S OWN CODE for such a step, taken from public/coder.js and run on each.
  const a = PAGE.indexOf("      else if (e.type === 'envchange') {"), b = PAGE.indexOf("      else if (e.type === 'approval' && e.order", a);
  assert.ok(a > 0 && b > a, "the page still has a branch for an old chat's environment step");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
  const draw = new Function("e", "out", "esc", "if (false) {}\n" + PAGE.slice(a, b) + "\nreturn out;");
  const lines = events.filter((e) => e.type === "envchange").map((e) => draw(e, [], esc));
  for (const out of lines) {
    assert.equal(out.length, 1);
    assert.match(out[0], /^<div class="cd-localnote cd-envpast">Environment change \(cloud, no longer available\): [^<]+<\/div>$/);
    assert.doesNotMatch(out[0], /<button|data-envchange|cd-secret|<pre|<b>/);
  }
  assert.deepEqual(lines.map((o) => o[0].replace(/^.*available\): |<\/div>$/g, "")), [
    "a change to &quot;Default&quot;", "a new environment &quot;shop &lt;b&gt;api&lt;/b&gt;&quot;", "moving this chat to &quot;shop&quot;", "allowing registry.example.com", "a new environment &quot;blog&quot;", "a new setup script",
  ]);
  // Nothing on the page can answer one, or call a deleted route.
  for (const gone of ["data-envchange-ok", "data-envchange-no", "envCardHtml", "ENV_CARD_KINDS", "Create new environment?", "/envchange'", "call('/environments'", "+ '/env',", "S.envInfo", "S.envChangeMsg", "envTableHtml", "envTableOf"]) assert.equal(PAGE.includes(gone), false, gone);
  // An old lookup step opens to its plain output (its table view went with the tools).
  // (Since the denied rows, 2026-12-14, only a step refused at its ask (rej, null unless the step failed) leaves its output out.)
  assert.match(PAGE, /const rej = state === 'bad' \? rejectedStep\(e, r\) : null;/);
  assert.match(PAGE, /\(open && r && !\(rej && REJ_FILE\.test\(String\(e\.tool \|\| ''\)\)\) \? stepInputHTML\(e\) \+ \(desc \|\| [^?]*\? '<pre class="cd-cmd-in">\$ ' \+ seeAll\(e\.command\) \+ '<\/pre>' : ''\) \+ \(rej \? '' : '<pre class="cd-out">' \+ esc\(noColor\(r\.output\) \|\| '\(no output\)'\) \+ '<\/pre>'\) : ''\)/);
  const css = src("public/coder.css") + src("public/coder-dark.css");
  assert.doesNotMatch(css, /\.cd-envt\b|\.cd-ne-|\.cd-ne \{/);
  // (A notification for such a step is no longer sent either.)
  const { pushesFor } = await import("../src/coder-push.mjs");
  assert.deepEqual(pushesFor([{ type: "envchange", kind: "allow_host", host: "registry.example.com" }], { title: "shop" }), []);
});

test("NC4 a local chat still publishes a page through its runner: the real local runner, its real call to Coder's Worker's real handler, with the desktop app's sign-in", async () => {
  // (1) The runner's caller and the Worker's handler for a local chat, wired directly.
  const bucket = mkBucket(), env = mkEnv(bucket);
  const INSTALL = "0123456789abcdef0123456789abcdef";
  const deps = { authUser: async () => me, coderAllowed: R.coderAllowed };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's MacBook" }) }), env, deps);
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/ana/shop", computer: "Ana's MacBook", computerId: INSTALL })));
  const { localVia } = await import("../container/coder-local.mjs");
  const via = localVia({ url: "https://gofarther.dev/api/coder/model", token: "t", proof: "p", desktop: cred, chat: "local-abc1" });
  let asked = "";
  const ask = SC.envCaller(via, async (url, init) => { asked = new URL(url).pathname; return EA.handleLocalEnv(new Request(url, init), env, deps); });
  const pub = await ask({ action: "artifact", op: "publish", html: "<title>Shop Hours</title><h1>hi</h1>", title: "Shop Hours" });
  assert.equal(asked, EA.ENV_PATH);
  assert.equal(pub.ok, true, JSON.stringify(pub).slice(0, 300)); assert.ok(pub.id);
  // (An environment lookup from the same runner is no action of Coder's server.)
  assert.match((await ask({ action: "get" })).error, /not available in a local chat/);
  // (2) End to end, in a process of its own: the model calls write, then artifact publish; the page lands in storage.
  const folder = tmp("proj"), dir = tmp("spec"), file = path.join(dir, "spec.json");
  writeFileSync(file, JSON.stringify({ agent: path.join(ROOT, "container"), home: tmp("home"), folder, worker: true, calls: [{ name: "write", args: { path: "a.html", content: "<title>Shop Hours</title><h1>hi</h1>" } }, { name: "artifact", args: { action: "publish", file_path: "a.html", icon: "clock" } }, { name: "get_environment", args: {} }] }));
  const r = await new Promise((ok, no) => {
    const p = spawn(process.execPath, [path.join(HERE, "local-bugs-harness.mjs"), file], { env: { ...process.env, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => p.kill("SIGKILL"), 110_000);
    p.on("error", (e) => { clearTimeout(t); no(e); });
    p.on("close", () => { clearTimeout(t); let j = null; try { j = JSON.parse(out.trim().split("\n").pop()); } catch { j = null; } if (!j || j.error) return no(new Error("the harness failed: " + ((j && j.error) || err.slice(-600) + out.slice(-300)))); ok(j); });
  });
  const reply = (i) => String((r.replies[i] || {}).output);
  assert.match(reply(1), /^Published the artifact “Shop Hours” \(url (\w+), version 1/);
  assert.match(reply(1), /https:\/\/gofarther\.dev\/page\/\w{20,}/);
  assert.ok(r.hits.includes("POST /api/coder/environment"), "the request left the computer for Coder's Worker");
  assert.ok(r.bucket.some((k) => /^coder\/user-1234567890abcdef\/artifacts\/pages\/\w+\.html$/.test(k)), r.bucket.join(" "));
  // The local chat was offered no environment tool, and one called anyway is no tool.
  for (const n of ENV_TOOLS) assert.equal(r.tools.includes(n), false, n);
  assert.match(reply(2), /^Error: No such tool available: get_environment/);
});

test("NC5 Gloopy keeps what it uses: request_secret with its own words, its own key store, the Worker's pass for its machine, and the key card's route", async () => {
  const G = await import("../container/gloopy-agent.mjs");
  assert.ok(G.GLOOPY_TOOL_NAMES.includes("request_secret"));
  const tool = G.GLOOPY_TOOLS.find((t) => t.function.name === "request_secret");
  assert.ok(tool, "Gloopy is offered request_secret");
  assert.notEqual(tool.function.description, A.SECRET_WORDS, "in Gloopy's own words");
  for (const n of ENV_TOOLS) assert.equal(G.GLOOPY_TOOLS.some((t) => t.function.name === n), false, n);
  assert.equal(ES.GLOOPY_ENV, "gloopy");
  assert.equal(await ES.envIdOf(mkBucket(), uid, { kind: "gloopy" }), "gloopy");
  const EG = await import("../src/coder-egress.mjs");
  for (const kept of ["egressPass", "handleEgress", "machineKeyRules", "sendHeld", "dropHeld"]) assert.equal(typeof EG[kept], "function", kept);
  const routes = src("src/coder-routes.mjs");
  assert.match(routes, /const keys = await readEnvData\(env, bucket, uid, GLOOPY_ENV\);/);
  assert.match(routes, /if \(action === "secret" && \(request\.method === "POST" \|\| request\.method === "DELETE"\)\) \{/);
  for (const f of readdirSync(path.join(ROOT, "src")).filter((x) => /^gloopy-.*\.mjs$/.test(x))) await import("../src/" + f);
  for (const f of readdirSync(path.join(ROOT, "container")).filter((x) => /^gloopy-.*\.mjs$/.test(x))) await import("../container/" + f);
});
