// CONNECTING AN APP AND COMING BACK FROM ITS SIGN-IN (src/coder-mcp.mjs, src/coder-routes.mjs): two sign-ins at once in one browser, the return page
// loaded twice, somebody else's account, an app having a bad minute, one that follows MCP's older rules, and what a passing failure leaves alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { M, UID, J, store, envOf, service, browser, signedIn, list, wait, stateOf } from "./fixtures/signin-rig.mjs";

const rig = (o) => { const b = store(), w = service(o); return { b, w, go: browser(b, w) }; };
const q = (side) => (side === "mates" ? "?for=mates" : ""), names = async (b, side) => (await list(b, side)).map((c) => c.name + ":" + c.status);
const pending = (b) => [...b.m.keys()].filter((k) => k.includes("/pending/"));

test("SI1 two sign-ins begun at once in one browser: each is finished, in either order", async () => {
  for (const side of ["mates", "coder"]) for (const turn of [0, 1]) {
    const { b, go } = rig(), add = async (name, host) => (await go("POST", "/connectors" + q(side), { name, url: "https://" + host + "/mcp" })).data.signIn;
    const l = [await add("Notion", "notion.test"), await add("Linear", "linear.test")]; if (turn) l.reverse();
    for (const href of l) assert.match((await go.back(href)).to, /^\/\?connector=connected/); assert.deepEqual(await names(b, side), ["Notion:ok", "Linear:ok"]);
  }
});

test("SI2 the page's own look at an app whose sign-in has ended begins no sign-in, so one begun elsewhere goes on; a press on Sign in does", async () => {
  const { b, w, go } = rig(), id = await signedIn(b, w, { side: "mates" }); w.end(); const href = (await go("POST", "/connectors?for=mates", { name: "Notion", url: "https://notion.test/mcp" })).data.signIn;
  const n = go.jar.size, look = await go("POST", "/connectors/" + id + "?for=mates", { later: true }); assert.equal(look.data.connector.status, "auth"); assert.equal(look.data.signIn, undefined); assert.equal(go.jar.size, n); assert.equal(pending(b).length, 2);
  assert.match((await go.back(href)).to, /connector=connected/); assert.ok((await go("POST", "/connectors/" + id + "?for=mates", {})).data.signIn);
});

test("SI3 one begun before each had a cookie of its own is finished with the one they shared; from another browser it is not, and without either it says so, never the front page", async () => {
  const { b, w, go } = rig(), add = async () => { for (const k of [...b.m.keys()]) if (!k.includes("pending")) b.m.delete(k); return (await go("POST", "/connectors", { name: "Notion", url: "https://notion.test/mcp" })).data.signIn; };
  let href = await add(), [name, nonce] = [...go.jar][0]; assert.equal(name, M.cookieFor(stateOf(href))); go.jar.clear(); go.jar.set(M.STATE_COOKIE, nonce); assert.match((await go.back(href)).to, /connector=connected/);
  for (const other of [null, "somebody-elses"]) { go.jar.clear(); href = await add(); const own = [...go.jar][0]; go.jar.clear(); if (other) go.jar.set(M.cookieFor(stateOf(href)), other); const r = await go.back(href); if (other) assert.match(r.to, /connector=failed/); else { assert.deepEqual([r.status, r.to], [200, null]); assert.match(r.page, /<h1>Not connected<\/h1><p>This sign-in was started somewhere else, like the Go Farther app, so it can’t be finished here\. Go back there and try again\./); assert.doesNotMatch(r.page, /code-|<a |<script/); go.jar.set(...own); assert.match((await go.back(href)).to, /connector=failed/, "and it is over: the right browser can't finish that one either"); } assert.deepEqual(await names(b), ["Notion:auth"]); } assert.equal(w.n, 1);
});

test("SI4 a slow app: its sign-in is kept before its tools are read, the return page loaded again says it is connected, on the right side, and the code is used once", async () => {
  for (const side of ["mates", "coder"]) {
    const { b, w, go } = rig(), href = (await go("POST", "/connectors" + q(side), { name: "Notion", url: "https://notion.test/mcp" })).data.signIn; let free; const held = new Promise((ok) => { free = ok; }); w.on["tools/list"] = async () => { await held; return { tools: w.tools }; };
    const first = go.back(href); for (let i = 0; i < 100 && (await names(b, side))[0] !== "Notion:ok"; i++) await wait(10); assert.deepEqual(await names(b, side), ["Notion:ok"]); assert.equal((await list(b, side))[0].auth, "oauth");
    const again = await go.back(href); assert.match(again.to, /connector=connected/); assert.equal(/for=mates/.test(again.to), side === "mates"); free(); assert.equal((await first).to, again.to); assert.equal((await go.back(href)).to, again.to, "and once more"); assert.equal(w.n, 1);
    assert.deepEqual((await list(b, side))[0].tools.map((t) => t.name), ["read_mail", "send_mail"]); assert.equal(pending(b).length, 1); assert.doesNotMatch(b.m.get(pending(b)[0]).v, /access-1|refresh-1|a@b/);
    // Not to another browser, nor long after.
    const nonce = go.jar.get(M.cookieFor(stateOf(href))); go.jar.clear(); assert.match((await go.back(href)).page, /<h1>Not connected<\/h1>/);
    await assert.rejects(M.finishSignIn(envOf(b), b, { state: stateOf(href), code: "x", nonce, fetchFn: w.fetchFn, now: Date.now() + 11 * 60_000 }), /has ended/); assert.equal(w.n, 1);
  }
});

test("SI5 the return page loaded twice while the service is still giving the sign-in: both say the same, and the code is used once", async () => {
  const { b, w, go } = rig(), href = (await go("POST", "/connectors?for=mates", { name: "Notion", url: "https://notion.test/mcp" })).data.signIn; w.hook = async (u) => { if (u.pathname === "/token") await wait(300); };
  const l = await Promise.all([go.back(href), go.back(href), go.back(href)]); assert.equal(new Set(l.map((x) => x.to)).size, 1); assert.match(l[0].to, /connector=connected&for=mates&id=c/); assert.equal(w.n, 1);
});

test("SI6 one that failed, or was given up on the app's own page, says so again on the same side, and can't be finished any more", async () => {
  const { b, w, go } = rig(), add = async () => (await go("POST", "/connectors?for=mates", { name: "Notion", url: "https://notion.test/mcp" })).data.signIn; let href = await add();
  for (let i = 0; i < 2; i++) assert.equal((await go("GET", "/connectors/callback?error=access_denied&state=" + stateOf(href))).to, "/?connector=failed&for=mates"); assert.equal((await go.back(href)).to, "/?connector=failed&why=ended&for=mates"); assert.equal(w.n, 0);
  // (With the short code of what went wrong, the same when its page is loaded again. 2027-01-01.)
  href = (await go("POST", "/connectors/" + (await list(b, "mates"))[0].id + "?for=mates", {})).data.signIn; w.hook = async (u) => (u.pathname === "/token" ? J({ error: "invalid_grant" }, 400) : null); assert.equal((await go.back(href)).to, "/?connector=failed&why=invalid_grant&for=mates"); w.hook = null; assert.equal((await go.back(href)).to, "/?connector=failed&why=invalid_grant&for=mates"); assert.equal(w.n, 0);
});

test("SI7 in the phone app: finished twice it says it was connected, and only to the account that began it", async () => {
  const { b, w, go } = rig(), href = (await go("POST", "/connectors?for=mates", { name: "Notion", url: "https://notion.test/mcp" }, { "x-gf-app": "1" })).data.signIn, body = { code: "k", state: stateOf(href) };
  const other = browser(b, w, { uid: "22222222-2222-4222-9222-222222222222" });
  const one = await go("POST", "/connectors/finish", body), two = await go("POST", "/connectors/finish", body); assert.equal(one.status, 200); assert.deepEqual(two.data, { ...one.data, again: true }); assert.equal(one.data.for, "mates"); assert.equal((await other("POST", "/connectors/finish", body)).status, 400); assert.equal(w.n, 1);
});

test("SI8 one account, signed in again as somebody else: nothing changes and it is said, each time the page is loaded; as itself it works again; the page knows whose it is", async () => {
  for (const side of ["mates", "coder"]) {
    const { b, w, go } = rig({ who: "ana@work.test" }), id = await signedIn(b, w, { side }); await M.setPerms(b, UID, id, { tool: "send_mail", perm: "allow", side }); w.end(); await M.changeConnector(b, UID, id, (c) => { c.status = "auth"; });
    const sign = async () => (await go("POST", "/connectors/" + id + q(side), {})).data.signIn, own = async () => (await go("GET", "/connectors" + q(side))).data.connectors[0];
    w.who = "ana@home.test"; let href = await sign(); const no = "/?connector=other&id=" + id + "&aid=" + id + (side === "mates" ? "&for=mates" : ""); assert.equal((await go.back(href)).to, no); assert.equal((await go.back(href)).to, no); let c = await own(); assert.deepEqual([c.as, c.status], ["ana@work.test", "auth"]);
    w.who = "ana@work.test"; href = await sign(); assert.match((await go.back(href)).to, /connector=connected/); c = await own(); assert.deepEqual([c.as, c.status, c.tools[1].perm], ["ana@work.test", "ok", "allow"]);
  }
});

test("SI8b signed in again as somebody else: what the app just gave is given back, behind the answer; not where that account is in use on the other side; never for one it already had", async () => {
  const given = [], slow = { on: true }, meta = { revocation_endpoint: "https://id-mail.test/revoke" }, { b, w, go } = rig({ who: "ana@work.test", meta }), id = await signedIn(b, w, { side: "coder" });
  w.hook = async (u, init) => { if (u.pathname !== "/revoke") return null; if (slow.on) await wait(400); given.push(new URLSearchParams(init.body).get("token")); return J({}); };
  const again = async (who) => { w.who = who; w.end(); await M.changeConnector(b, UID, id, (c) => { c.status = "auth"; }); const href = (await go("POST", "/connectors/" + id, {})).data.signIn; given.length = 0; const t = Date.now(), r = (await go.back(href)).to, ms = Date.now() - t, n = w.n; await Promise.all(go.later); return { r, ms, n, given: [...given] }; };
  let x = await again("ana@home.test"); assert.match(x.r, /connector=other/); assert.ok(x.ms < 390, "a slow app doesn't hold the answer: " + x.ms); assert.deepEqual(x.given, ["refresh-" + x.n, "access-" + x.n]); slow.on = false;
  x = await again("ana@work.test"); assert.match(x.r, /connected/); assert.ok(!x.given.includes("refresh-" + x.n), "the one it goes on with is kept"); assert.equal((await list(b, "coder"))[0].status, "ok");
  // (The Mates' own Notion is signed in as the other one: giving this one back could end theirs too.)
  w.who = "ana@home.test"; await go.back((await go("POST", "/connectors?for=mates", { name: "Mail", url: "https://mail.test/mcp" })).data.signIn); assert.equal((await list(b, "mates")).length, 1);
  x = await again("ana@home.test"); assert.match(x.r, /connector=other/); assert.deepEqual(x.given, []);
});

test("SI9 an app that doesn't say whose account it is goes on working as it did, and one learnt to be somebody's keeps them", async () => {
  const { b, w, go } = rig(), id = await signedIn(b, w), again = async () => { w.end(); await M.changeConnector(b, UID, id, (c) => { c.status = "auth"; }); return (await go.back((await go("POST", "/connectors/" + id, {})).data.signIn)).to; };
  assert.match(await again(), /connected/); assert.equal((await go("GET", "/connectors")).data.connectors[0].as, undefined);
  w.who = "ana@work.test"; assert.match(await again(), /connected/); w.who = null; assert.match(await again(), /connected/); w.who = "bo@home.test"; assert.match(await again(), /connected/, "it was last signed in without saying who");
  // The service can let them choose: it is asked to, once somebody is known.
  const y = rig({ who: "ana@work.test", meta: { prompt_values_supported: ["select_account"] } }), i = await signedIn(y.b, y.w); y.w.end(); assert.equal(new URL((await y.go("POST", "/connectors/" + i, {})).data.signIn).searchParams.get("prompt"), "select_account");
});

test("SI10 an app whose sign-in can't answer for a moment: said as passing on both pages; one that has no sign-in is still said to have none", async () => {
  for (const s of [503, 429, 0]) for (const at of [/well-known/, /register/]) for (const side of ["mates", "coder"]) {
    const { b, w, go } = rig(); w.hook = async (u) => { if (!at.test(u.pathname)) return null; if (!s) throw new TypeError("fetch failed"); return new Response("busy", { status: s }); };
    const r = await go("POST", "/connectors" + q(side), { name: "Notion", url: "https://notion.test/mcp" }); assert.equal(r.status, 400); assert.match(r.data.error, /[Tt]ry again|could not be reached/, side + s + at); assert.doesNotMatch(r.data.error, /key|can’t be added/);
    w.hook = null; if (side === "mates") assert.match((await go.back((await go("POST", "/connectors?for=mates", { name: "Notion", url: "https://notion.test/mcp" })).data.signIn)).to, /connected/); assert.ok(b);
  }
  for (const side of ["mates", "coder"]) { const { w, go } = rig(); w.hook = async (u) => (/well-known|register/.test(u.pathname) ? new Response("", { status: 404 }) : null); assert.match((await go("POST", "/connectors" + q(side), { name: "Old", url: "https://old.test/mcp" })).data.error, side === "mates" ? /can’t be added with a link/ : /could not be found; it may need a key/); }
});

test("SI11 an older app with no sign-in settings of its own (MCP 2025-03-26) is signed in to at /authorize, /token and /register of its address", async () => {
  const { b, w, go } = rig(); w.hook = async (u) => (/well-known/.test(u.pathname) ? new Response("", { status: 404 }) : null);
  const href = (await go("POST", "/connectors", { name: "Old", url: "https://old.test/v1/mcp" })).data.signIn; assert.equal(href.split("?")[0], "https://old.test/authorize"); assert.match((await go.back(href)).to, /connected/); assert.ok(w.log.includes("POST https://old.test/register")); assert.ok(w.log.includes("POST https://old.test/token"));
  assert.deepEqual(await names(b), ["Old:ok"]); w.valid.clear(); assert.match((await M.callTool(envOf(b), b, UID, (await list(b))[0].id, "read_mail", {}, { fetchFn: w.fetchFn })).text, /done with sign-in 2/);
});

test("SI12 its prompts, resources or tools can't be read for a moment: the ones it had are kept; an empty answer empties them", async () => {
  const { b, w } = rig({ caps: { tools: {}, prompts: {}, resources: {} } }); let bad = false; w.on["prompts/list"] = () => (bad ? new Response("x", { status: 500 }) : { prompts: [{ name: "triage" }] }); w.on["resources/list"] = () => ({ resources: [{ uri: "doc://a", name: "A" }] });
  const id = await signedIn(b, w), read = async () => { await M.refreshTools(envOf(b), b, UID, { fetchFn: w.fetchFn, force: true }); const c = (await list(b))[0]; return [c.status, c.prompts.length, c.resources.length, c.tools.length]; }; assert.deepEqual(await read(), ["ok", 1, 1, 2]);
  bad = true; assert.deepEqual(await read(), ["ok", 1, 1, 2]); await M.addConnector(envOf(b), b, UID, { id, later: true, fetchFn: w.fetchFn }); assert.equal((await list(b))[0].prompts.length, 1);
  bad = false; w.on["prompts/list"] = () => ({ prompts: [] }); assert.deepEqual(await read(), ["ok", 0, 1, 2]);
});

test("SI13 the return page loaded a second time just as the first takes the sign-in: it waits for the first and says the same", async () => {
  const { b, w, go } = rig(), href = (await go("POST", "/connectors?for=mates", { name: "Notion", url: "https://notion.test/mcp" })).data.signIn, key = "connectors/pending/" + stateOf(href) + ".json", get = b.get; let first = null;
  // The second load has looked for what came of it, and found nothing yet; then the first load takes it.
  let n = 0; b.get = async (k) => { if (k === key && ++n === 1) { b.get = get; first = go.back(href); for (let i = 0; i < 200 && b.m.has(key); i++) await wait(5); assert.ok(!b.m.has(key)); } return get(k); };
  const nonce = [...go.jar][0][1], second = await M.finishSignIn(envOf(b), b, { state: stateOf(href), code: "k", nonce, fetchFn: w.fetchFn }).then(() => "twice", (e) => e); assert.match((await first).to, /connector=connected/); assert.equal(second.done && second.done.name, "Notion", String(second.code || second)); assert.equal(w.n, 1, "the code is used once");
});

test("SI14 come back after its 15 minutes, when the browser's mark is gone too: it says that it ended, on its own side, not that it was begun somewhere else", async () => {
  const { b, go } = rig(), href = (await go("POST", "/connectors?for=mates", { name: "Notion", url: "https://notion.test/mcp" })).data.signIn, now = Date.now; go.jar.clear();
  try { Date.now = () => now() + 16 * 60_000; assert.equal((await go.back(href)).to, "/?connector=failed&why=ended&for=mates"); } finally { Date.now = now; }
  assert.deepEqual(await names(b, "mates"), ["Notion:auth"]);
});
