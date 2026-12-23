// THE SERVER AT ITS LIMITS (2026-12-22, docs/features/heavy-server-browser.md): Coder's whole Worker on a storage of its own
// (server-standin.mjs), asked as the page asks it: no sign-in, another person's ids, bodies and addresses that make no sense, many
// changes at once, storage that fails at each step, and a very long chat.
import test from "node:test";
import assert from "node:assert/strict";
import { server } from "./server-standin.mjs";
import { keptMessages, keptSteps, MESSAGES_KEPT } from "../src/coder-local.mjs";

const PC = "0123456789abcdef0123456789abcdef", WF = "export const meta = {name:'x',description:'d'};\nreturn 1;";
const mcp = async (u, i) => {
  if (!u.startsWith("https://mcp")) return null;
  const b = JSON.parse(i.body || "{}"), J = (result) => Response.json({ jsonrpc: "2.0", id: b.id, result });
  if (b.method === "initialize") return J({ protocolVersion: b.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "x", version: "1" } });
  if (b.method === "tools/list") return J({ tools: [{ name: "look", description: "d", inputSchema: { type: "object" } }] });
  return new Response(null, { status: 202 });
};
const SUB = (n) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/" + n, keys: { p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url"), auth: Buffer.alloc(16, 2).toString("base64url") } });
async function up(o = {}) {
  const S = await server({ outside: mcp, ...o });
  const ana = (m, p, b) => S.ask("ana", m, "/api/coder" + p, b);
  const chat = async (folder = "/home/a/one") => (await ana("POST", "/projects", { where: "local", folder, computer: "pc", computerId: PC })).json.project.id;
  return { S, ana, chat };
}

test("SL1 a body of `null`, a list, a number or broken JSON is answered, never a crash; a broken address is said to be one", async () => {
  const { S, ana, chat } = await up(); const id = await chat();
  const at = ["/settings", "/permissions", "/tool-choices", "/owner-skills", "/personal-workflows", "/connectors", "/push/subscribe", "/push/settings", "/projects/" + id, "/projects/" + id + "/local-save", "/projects/" + id + "/goal", "/projects/" + id + "/archive", "/schedules", "/plugins/marketplaces"];
  for (const p of at) for (const b of ["null", "[]", "7", "\"x\"", "{", ""]) { const r = await ana("POST", p, b); assert.ok(!r.threw && r.status >= 200 && r.status < 500, p + " " + b + " -> " + (r.threw || r.status)); }
  for (const p of ["/api/coder/projects/%E0%A4%A", "/api/coder/owner-skills/%", "/api/coder/plugins/marketplaces/%zz", "/page/%"]) { const r = await S.ask("ana", "GET", p); assert.ok(!r.threw && r.status < 500, p + " -> " + (r.threw || r.status)); }
  assert.match((await ana("GET", "/projects/" + id)).text, /"project"/);
  S.close();
});

test("SL2 nobody else reads or changes a person's chat: signed out, not on the list, or another person", async () => {
  const { S, ana, chat } = await up(); const id = await chat("/home/a/secret-folder");
  await ana("POST", "/projects/" + id + "/local-save", { events: [{ type: "user", text: "SECRETWORDS" }], messages: [{ role: "user", content: "SECRETWORDS" }] });
  const was = JSON.stringify((await ana("GET", "/projects/" + id)).json);
  for (const who of ["", "noproof:ana", "stranger", "ben"]) for (const [m, p, b] of [["GET", ""], ["POST", "", { title: "x" }], ["POST", "/local-save", { events: [{ type: "user", text: "mine" }] }], ["POST", "/share", {}], ["POST", "/archive", { archived: true }], ["POST", "/goal", { text: "g", condition: "g" }], ["DELETE", ""]]) {
    const r = await S.ask(who, m, "/api/coder/projects/" + id + p, b);
    assert.ok([401, 403, 404].includes(r.status), who + " " + m + p + " " + r.status); assert.doesNotMatch(r.text, /SECRETWORDS|secret-folder/);
  }
  assert.equal(JSON.stringify((await ana("GET", "/projects/" + id)).json), was);
  S.close();
});

test("SL3 six changes at the same moment are all kept: skills, workflows, connectors, devices, tool choices, permission rules", async () => {
  const { S, ana, chat } = await up(); const id = await chat(); S.bucket.slow = 5;
  const six = ["read2", "write", "edit", "lsp", "monitor", "webfetch"];
  const all = async (p, f) => { for (const r of await Promise.all(six.map((n) => ana("POST", p, f(n))))) assert.equal(r.status, 200, p + " " + r.text.slice(0, 200)); };
  await all("/owner-skills", (n) => ({ name: "s-" + n, description: "d", body: "b" })); assert.equal((await ana("GET", "/owner-skills")).text.match(/"s-/g).length >= 6, true);
  await all("/personal-workflows", (n) => ({ name: "w" + n, script: WF })); assert.equal(Object.keys((await ana("GET", "/personal-workflows")).json.workflows).length, 6);
  await all("/connectors", (n) => ({ name: "C" + n, url: "https://mcp" + n + ".example.com/x" })); assert.equal((await ana("GET", "/connectors")).json.connectors.length, 6);
  await all("/push/subscribe", (n) => SUB(n)); assert.equal((await ana("GET", "/push")).json.devices, 6);
  await all("/permissions", (n) => ({ chat: id, kind: "allow", add: "Bash(" + n + " *)" })); assert.equal((await ana("GET", "/permissions?chat=" + id)).json.rules.allow.length, 6);
  const five = six.slice(1); await Promise.all(five.map((n) => ana("POST", "/tool-choices", { id: n, value: "ask", list: "manual" })));
  const c = (await ana("GET", "/tool-choices")).json.choices; assert.deepEqual(five.map((n) => c[n]), five.map(() => "ask"));
  S.close();
});

test("SL4 storage that fails at any step of a change: said (503), and what was kept before is still there", async () => {
  const { S, ana } = await up();
  await ana("POST", "/owner-skills", { name: "kept", description: "d", body: "b" }); await ana("POST", "/personal-workflows", { name: "kept", script: WF }); await ana("POST", "/connectors", { name: "Kept", url: "https://mcpkept.example.com/x" }); await ana("POST", "/push/subscribe", SUB("kept"));
  const before = new Map(S.bucket.m);
  const list = [["/owner-skills", { name: "fresh", description: "d", body: "b" }, "/owner-skills", /kept/], ["/personal-workflows", { name: "new", script: WF }, "/personal-workflows", /kept/], ["/connectors", { name: "New", url: "https://mcpnew.example.com/x" }, "/connectors", /Kept/], ["/push/subscribe", SUB("new"), "/push", /"devices":[12]/]];
  for (const [p, b, look, want] of list) for (let k = 1; k <= 12; k++) {
    S.bucket.m.clear(); for (const [x, y] of before) S.bucket.m.set(x, y);
    let n = 0, hit = false; S.bucket.fail = () => (++n === k ? (hit = true) : false);
    const r = await ana("POST", p, b); S.bucket.fail = null;
    if (!hit) break;
    assert.ok(!r.threw && (r.status === 200 || r.status === 503), p + " step " + k + ": " + (r.threw || r.status) + " " + r.text.slice(0, 200));
    if (r.status === 503) assert.match(r.text, /"retry":true/);
    assert.match((await ana("GET", look)).text, want, p + " step " + k);
  }
  S.close();
});

test("SL5 a very long chat: the last 4,000 steps, and it says the first are gone; the conversation never starts with a result without its call", async () => {
  const step = (i) => ({ type: "say", text: "s" + i, at: i + 1 });
  assert.equal(keptSteps([], [step(0)], 5).length, 1);
  assert.deepEqual(keptSteps(Array.from({ length: 5 }, (_, i) => step(i)), [], 5).map((e) => e.text), ["s0", "s1", "s2", "s3", "s4"], "at the limit: whole");
  let k = keptSteps(Array.from({ length: 5 }, (_, i) => step(i)), [step(5)], 5);
  assert.deepEqual([k.length, k[0].trimmed, k[0].type, k[1].text, k.at(-1).text], [5, true, "note", "s2", "s5"]);
  k = keptSteps(k, [step(6)], 5); assert.equal(k.filter((e) => e.trimmed).length, 1); assert.equal(k.at(-1).text, "s6");
  const turn = (i) => [{ role: "user", content: "u" + i }, { type: "function_call", call_id: "c" + i }, { type: "function_call_output", call_id: "c" + i }, { role: "assistant", content: "a" }];
  const long = Array.from({ length: 2001 }, (_, i) => turn(i)).flat();
  assert.equal(keptMessages(long.slice(0, MESSAGES_KEPT)).length, MESSAGES_KEPT, "at the limit: whole");
  const m = keptMessages([...long, { role: "assistant", content: "x" }, { role: "assistant", content: "y" }]);
  assert.equal(m[0].role, "user"); assert.ok(m.length > MESSAGES_KEPT - 4 && m.length <= MESSAGES_KEPT);
  const { S, ana, chat } = await up(); const id = await chat();
  for (let i = 0; i < 3; i++) assert.equal((await ana("POST", "/projects/" + id + "/local-save", { events: Array.from({ length: 1900 }, (_, j) => step(i * 1900 + j)), messages: long })).status, 200);
  const ev = (await ana("GET", "/projects/" + id)).json.events; assert.equal(ev.length, 4000); assert.match(ev[0].text, /only its last 4,000 steps/); assert.equal(ev.at(-1).text, "s5699");
  // One save of more steps than that keeps its end, not its start.
  await ana("POST", "/projects/" + id + "/local-save", { events: Array.from({ length: 2500 }, (_, j) => step(9000 + j)) });
  assert.equal((await ana("GET", "/projects/" + id)).json.events.at(-1).text, "s11499");
  S.close();
});

test("SL6 one past each limit is refused in words, and nothing of it is kept", async () => {
  const { S, ana } = await up(), big = "x".repeat(12 * 1024 * 1024), size = () => [...S.bucket.m.values()].reduce((n, x) => n + (x.v ? x.v.length : 0), 0), was = size();
  for (const [p, b] of [["/owner-skills", { name: "big", description: "d", body: big }], ["/personal-workflows", { name: "big", script: WF + big }], ["/connectors", { name: big, url: "https://mcpbig.example.com/x" }], ["/settings", { prefs: { hooks: big } }]]) {
    const r = await ana("POST", p, b); assert.ok(!r.threw && r.status < 500, p + " " + (r.threw || r.status));
    assert.ok(size() - was < 1024 * 1024, p + " kept " + (size() - was) + " bytes");
  }
  S.close();
});

test("SL7 the public pages open for anyone, and every link of this site in them leads somewhere", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const pub = new URL("../public/", import.meta.url), assets = { fetch: async (q) => { let f = decodeURIComponent(new URL(q.url).pathname); if (f === "/") f = "/index.html"; const at = new URL("." + f, pub); return existsSync(at) && !f.endsWith("/") ? new Response(q.method === "HEAD" ? null : readFileSync(at), { headers: { "content-type": f.endsWith(".html") ? "text/html" : "application/octet-stream" } }) : new Response("no", { status: 404 }); } };
  const S = await server({ assets }), seen = new Map();
  for (const p of ["/", "/docs", "/privacy", "/terms"]) {
    const r = await S.ask("", "GET", p); assert.equal(r.status, 200, p + " " + r.status); assert.match(r.headers.get ? r.headers.get("content-type") : r.headers["content-type"], /html/);
    const ids = new Set([...r.text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const [, h] of r.text.matchAll(/href="([^"]+)"/g)) { if (h.startsWith("#") && h.length > 1) assert.ok(ids.has(h.slice(1)), p + " links to its own " + h); else if (/^\/(?!\/)/.test(h) || h.startsWith("https://gofarther.dev/")) seen.set(h.replace("https://gofarther.dev", "").split("#")[0], p); }
  }
  for (const [h, from] of seen) { const r = await S.ask("", "GET", h); assert.ok(r.status < 400 || (/download/.test(h) && r.status !== 404), from + " links to " + h + ": " + r.status); }
  S.close();
});
