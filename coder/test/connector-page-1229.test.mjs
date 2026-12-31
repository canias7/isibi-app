// A PAGE AND A CONNECTOR'S TOOL THAT ALWAYS ASKS (2026-12-29): every call is asked about, with what it sends, and one yes is one call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium } from "./pages-harness-1222.mjs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { rememberPerson, setPerson } from "../src/coder-artifact-share.mjs";
import { pageLiveRoute } from "../src/coder-artifact-live.mjs";

const ANA = { id: "u1", email: "ana@test.dev" }, BO = { id: "u2", email: "bo@test.dev" }, ORDER = { server: "Bank", tool: "place_order" };
async function fixture() {
  const m = new Map(), tag = new Map(); let n = 0; const bucket = { m, get: async (k) => (m.has(k) ? { text: async () => bucket.m.get(k), httpEtag: '"' + (tag.get(k) || 0) + '"', httpMetadata: {} } : null), put: async (k, v, o = {}) => { const h = o.onlyIf, is = h && h.get("if-match"); if ((is && is !== '"' + (tag.get(k) || 0) + '"') || (h && h.get("if-none-match") && m.has(k))) return null; m.set(k, String(v)); tag.set(k, ++n); return {}; }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }) };
  const env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev,bo@test.dev", APP_ORIGIN: "https://gofarther.dev" };
  for (const u of [ANA, BO]) { await rememberPerson(bucket, u); await bucket.put("coder/" + u.id + "/profile.json", JSON.stringify({ email: u.email })); await bucket.put("connectors/" + u.id + ".json", JSON.stringify([{ id: "b" + u.id, name: "Bank", url: "https://bank.example/mcp", tools: [{ name: "balance", readOnly: true }, { name: "place_order", readOnly: false, always: true }, { name: "note", readOnly: false }], perms: { place_order: "allow" } }])); }
  const r = await artifactNow(env, bucket, "u1", {}, { html: "<!doctype html><title>Trades</title><p>x", title: "Trades", capabilities: { mcp: { servers: [{ server: "Bank", tools: ["balance", "place_order", "note"], write: true }] } } }, { chat: "chat-one" });
  assert.equal(r.ok, true, JSON.stringify(r)); await setPerson(env, bucket, "u1", r.id, "bo", "viewer");
  const ran = [], link = String(r.pageLink).split("/page/")[1];
  const mcp = async (u, op, args, ans) => { const url = new URL("https://gofarther.dev/api/coder/page-cap/" + link), q = await pageLiveRoute(new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cap: "mcp", op, args }) }), env, bucket, ["page-cap", link], url, { who: async () => u, callTool: async (e, b, uid, cid, tool, input) => { ran.push(uid + " " + tool + " " + JSON.stringify(input)); return ans ? ans() : { text: "{}" }; } }); return { status: q.status, ...(await q.json()) }; };
  return { mcp, ran, bucket, id: r.id };
}

test("CP1 the viewer's own connector: a yes to the page is not a yes to that tool; each call asks with what it sends, and the yes is for that call, once", async () => {
  const { mcp, ran } = await fixture();
  assert.equal((await mcp(BO, "approve", { server: "Bank", tool: "balance" })).ok, true); assert.equal((await mcp(BO, "call", { server: "Bank", tool: "balance" })).ok, true); assert.equal((await mcp(BO, "call", { server: "Bank", tool: "note" })).ok, true, "one that doesn't always ask goes on as before"); ran.length = 0;
  for (let i = 1; i <= 2; i++) {
    const input = { buy: i }, no = await mcp(BO, "call", { ...ORDER, input }); assert.equal(no.code, "needs_approval"); assert.equal(no.each, true); assert.match(no.error, /“Trades” wants to use “Place order” in Bank, /); assert.ok(no.error.includes('"buy":' + i), no.error);
    assert.equal((await mcp(BO, "approve", { ...ORDER, input })).ok, true); assert.equal((await mcp(BO, "call", { ...ORDER, input: { buy: 99 } })).code, "needs_approval", "not for another call");
    assert.equal((await mcp(ANA, "call", { ...ORDER, input })).code, "needs_approval", "not for another person");
    const two = await Promise.all([1, 2].map(() => mcp(BO, "call", { ...ORDER, input }))); assert.deepEqual(two.map((x) => !!x.ok).sort(), [false, true]);
  }
  assert.deepEqual(ran, ['u2 place_order {"buy":1}', 'u2 place_order {"buy":2}']);
});
test("CP2 live sharing: the owner is asked each time too, and nobody else can use it", async () => {
  const { mcp, ran, bucket } = await fixture(), key = [...bucket.m.keys()].find((k) => /artifacts\/list\.json$|artifacts\.json$/.test(k)) || [...bucket.m].find(([, v]) => /"title":"Trades"/.test(v) && /^\[/.test(v))[0];
  bucket.m.set(key, JSON.stringify(JSON.parse(bucket.m.get(key)).map((p) => ({ ...p, liveShare: true }))));
  const input = { buy: 1 };
  assert.equal((await mcp(ANA, "call", { ...ORDER, input })).each, true); await mcp(ANA, "approve", { ...ORDER, input }); assert.equal((await mcp(BO, "call", { ...ORDER, input })).code, "not_granted");
  assert.equal((await mcp(ANA, "call", { ...ORDER, input })).ok, true); assert.equal((await mcp(ANA, "call", { ...ORDER, input })).code, "needs_approval"); assert.deepEqual(ran, ['u1 place_order {"buy":1}']);
});
test("CP2b what the page asks and says is in plain words: the tool by its title, the account by its name", async () => {
  const { mcp, bucket } = await fixture(), key = [...bucket.m].find(([, v]) => /"title":"Trades"/.test(v) && /^\[/.test(v))[0], own = "connectors/u1.json";
  const live = (servers) => bucket.m.set(key, JSON.stringify(JSON.parse(bucket.m.get(key)).map((p) => ({ ...p, liveShare: true, capabilities: { mcp: { servers } } })))), S = { server: "Bank", tools: ["balance", "place_order", "note"], write: true };
  live([S]); assert.equal((await mcp(BO, "call", ORDER)).error, "“Place order” asks for an OK each time, so only the page's owner can use it here."); assert.equal((await mcp(BO, "call", { ...ORDER, tool: "note" })).error, "The page's owner has not allowed this page to use “Note” in Bank yet.");
  assert.match((await mcp(ANA, "call", { ...ORDER, tool: "note" })).error, /^Allow this page to use “Note” in Bank\? Live sharing is on/);
  bucket.m.set(own, JSON.stringify(JSON.parse(bucket.m.get(own)).map((c) => ({ ...c, tools: c.tools.map((t) => (t.name === "note" ? { ...t, title: "Write a note" } : t)), as: "ana@home.dev", accounts: [{ id: "bsecond001", side: "coder", status: "ok", as: "ana@work.dev" }] })))); live([{ ...S, account: "bsecond001" }]);
  assert.match((await mcp(ANA, "call", { ...ORDER, tool: "note" })).error, /^Allow this page to use “Write a note” in Bank \(ana@work\.dev\)\?/);
});
test("CP2c an app's step that failed is told to whoever has the page open: no words meant for the AI, and a sign-in that ended says whose it is", async () => {
  const { mcp, bucket } = await fixture(), key = [...bucket.m].find(([, v]) => /"title":"Trades"/.test(v) && /^\[/.test(v))[0]; let r = null; const say = async (u, x) => { r = { isError: true, ...x }; return (await mcp(u, "call", { server: "Bank", tool: "balance" }, () => r)).error; };
  await mcp(BO, "approve", { server: "Bank", tool: "balance" });
  const NO = { text: "error: Bank said no to this one: not your account. The sign-in still works, and so do the connector's other tools: the account may have no access to it. Say so; don't ask the owner to connect Bank again" }, LOST = { text: "error: the MCP server answered 502. The tool may have run: check whether it did before running it again. If you can't check, say so and ask first.", lost: true }, OVER = { text: "error: the Bank connector needs the owner to sign in again (Plugins, on its page)", signIn: true };
  assert.equal(await say(BO, NO), "Bank said no to this one: not your account"); assert.equal(await say(BO, LOST), "the MCP server answered 502. It may have been done all the same: look before you do it again.");
  assert.equal(await say(BO, OVER), "Your Bank connector needs you to sign in again. Do that in Connectors, then reload the page."); assert.equal(await say(BO, { text: "No such row" }), "No such row"); assert.equal(await say(BO, { text: "(no output)" }), "The step failed, and Bank did not say why.");
  bucket.m.set(key, JSON.stringify(JSON.parse(bucket.m.get(key)).map((p) => ({ ...p, liveShare: true })))); await mcp(ANA, "approve", { server: "Bank", tool: "balance" });
  assert.equal(await say(BO, OVER), "The page owner's Bank connector needs a new sign-in."); assert.match(await say(ANA, OVER), /^Your Bank connector needs you to sign in again/);
});
test("CP3 in the page: two calls are two questions, a remembered answer is not given for one, and the page can't say yes by itself", { timeout: 120000, skip: chromium ? false : "Playwright is not here" }, async () => {
  const s = await site();
  try {
    const p = await s.publish("ana", "Trades", "<!doctype html><html><head></head><body><p id=ok></p></body></html>", { capabilities: { mcp: { servers: [{ server: "Bank", tools: ["place_order"], write: true }] } } });
    const me = await s.person("ana"); let yes = 0, n = 0; const ops = [];
    await me.page.route("**/api/coder/page-cap/**", async (r) => { const b = r.request().postDataJSON(), say = (status, x) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(x) }); ops.push(b.op); if (b.op === "approve") { yes++; return say(200, { ok: true, value: {} }); } if (yes) { yes--; return say(200, { ok: true, value: { payload: ++n } }); } return say(403, { ok: false, code: "needs_approval", each: true, error: "Buy?" }); });
    await me.open(p.linkId); const f = await me.frame(); await f.waitForSelector("#ok", { state: "attached" });
    await f.evaluate(async () => { const m = await window.claude.use("mcp"); window.R = []; window.buy = () => m.callTool("Bank", "place_order", { buy: 1 }).then((v) => R.push(v.payload), (e) => R.push(e.code)); buy(); buy(); });
    const answers = () => f.evaluate(() => R);
    const until = async (g) => { for (let i = 0; i < 100; i++) { if (await g()) return; await new Promise((ok) => setTimeout(ok, 100)); } throw new Error("never " + JSON.stringify(await answers())); };
    for (let i = 1; i <= 2; i++) { await until(() => me.page.$("#pvAsk")); assert.equal((await answers()).length, i - 1); await me.page.click("#pvAsk .pv-go"); await until(async () => (await answers()).length === i); }
    assert.deepEqual(await answers(), [1, 2]);
    await f.evaluate(() => { buy(); }); await until(() => me.page.$("#pvAsk")); assert.equal((await answers()).length, 2, "nothing said before the person answered"); await me.page.click("#pvAsk button:not(.pv-go)"); await until(async () => (await answers()).length === 3); assert.equal((await answers())[2], "not_granted");
    const was = ops.filter((x) => x === "approve").length; await f.evaluate(() => window.parent.postMessage({ gfCap: { id: 991, cap: "mcp", op: "approve", args: { server: "Bank", tool: "place_order", input: { buy: 9 } } } }, "*")); await new Promise((ok) => setTimeout(ok, 500)); assert.equal(ops.filter((x) => x === "approve").length, was);
  } finally { await s.close(); }
});
