// SIGNED IN, AND ASKED TO SIGN IN AGAIN (2027-01-01): each way a sign-in that was good, or had just been made, was taken for one that had ended. Over the
// real routes, with a made-up service (fixtures/signin-rig.mjs). No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { M, UID, store, envOf, service, browser, list, wait } from "./fixtures/signin-rig.mjs";

const SIDES = ["coder", "mates"], q = (side) => (side === "mates" ? "?for=mates" : "");
const row = async (b, side) => { const [c] = await list(b, side); return c.status + (c.error ? ": " + c.error : ""); };
/** An app added and, unless `only`, signed in to. */
async function app(side, o = {}, only = false) {
  const b = store(), w = service(o), go = browser(b, w), r = await go("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" }), id = r.data.connector.id;
  if (!only) assert.match((await go.back(r.data.signIn)).to, /connector=connected/);
  return { b, w, go, id, press: (body = {}) => go("POST", "/connectors/" + id + q(side), body) };
}
/** `fn` with the clock `ms` later. */
async function later(ms, fn) { const real = Date.now; Date.now = () => real() + ms; try { return await fn(); } finally { Date.now = real; } }
const no = () => new Response("no", { status: 401, headers: { "www-authenticate": "Bearer" } });

test("AG1 pressed twice, or in two tabs: what the slow first press hears of the sign-in before is not said of the one made meanwhile, and it opens no other", async () => {
  for (const side of SIDES) for (const answer of [no, () => new Response("down", { status: 500 })]) for (const was of ["new", "ended"]) {
    const { b, w, go, id, press } = await app(side, {}, was === "new"); if (was === "ended") { w.end(); assert.equal((await press({ later: true })).data.connector.status, "auth"); }
    let slow = true, free; const held = new Promise((ok) => { free = ok; });
    w.hook = async (u, init) => { if (!slow || u.pathname !== "/mcp" || init.method !== "POST") return null; slow = false; await held; return answer(); };
    const first = press(); await wait(20); const second = await press(); assert.ok(second.data.signIn);
    assert.match((await go.back(second.data.signIn)).to, /connector=connected/); assert.equal(await row(b, side), "ok");
    free(); const r = await first; assert.equal(await row(b, side), "ok"); assert.equal(r.status, 200); assert.equal(r.data.connector.status, "ok"); assert.equal(r.data.signIn, undefined);
  }
});

test("AG2 a bad moment of its sign-in server while its page is open, or Reconnect is pressed: it isn't working right now, never signed out, and it is back by itself", async () => {
  const bad = { 503: () => new Response("down", { status: 503 }), 429: () => new Response("slow down", { status: 429 }), none: () => { throw new Error("no answer"); } };
  for (const side of SIDES) for (const [what, renew] of Object.entries(bad)) for (const body of [{ later: true }, {}]) {
    const { b, w, press } = await app(side, { exp: 120 }); w.exp = 3600; w.renew = renew;
    await later(200_000, async () => {
      const r = await press(body); assert.equal(r.status, 200); assert.equal(r.data.signIn, undefined, "no sign-in that the same server couldn't finish"); assert.equal(r.data.connector.status, "error", what);
      assert.equal(r.data.connector.error, "It isn’t answering right now. Press Reconnect in a few minutes."); assert.match(await row(b, side), /^error: the sign-in server/);
      w.renew = null; await M.refreshTools(envOf(b), b, UID, { side, fetchFn: w.fetchFn }); assert.equal(await row(b, side), "ok");
    });
  }
});

test("AG3 one whose sign-in server is gone for good: looked at, it says so; Reconnect opens its sign-in; one that refuses the sign-in needs a new one, as before", async () => {
  for (const side of SIDES) {
    const { b, w, press } = await app(side, { exp: 120 }); w.renew = () => new Response("gone", { status: 404 });
    await later(200_000, async () => {
      assert.equal((await press({ later: true })).data.connector.status, "error"); assert.match(await row(b, side), /refused \(404\)/); assert.ok((await press()).data.signIn);
      w.end(); w.renew = null; assert.equal((await press({ later: true })).data.connector.status, "auth"); assert.ok((await press()).data.signIn);
    });
  }
});

test("AG4 a page that stands before the sign-in server says no (a 403 with no word for it): the sign-in goes on; the service's own no ends it", async () => {
  for (const side of SIDES) {
    const { b, w, id } = await app(side, { exp: 120 }), use = () => M.callTool(envOf(b), b, UID, id, "read_mail", {}, { side, fetchFn: w.fetchFn }); w.exp = 3600;
    w.renew = () => new Response("<html>Just a moment…</html>", { status: 403, headers: { "content-type": "text/html" } });
    await later(200_000, async () => {
      const r = await use(); assert.equal(r.isError, true); assert.doesNotMatch(r.text, /sign in again/); assert.equal(await row(b, side), "ok");
      w.renew = null; assert.equal((await use()).isError, false);
    });
    w.renew = () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 403, headers: { "content-type": "application/json" } });
    await later(8_000_000, async () => { assert.match((await use()).text, /sign in again/); assert.equal(await row(b, side), "auth"); });
  }
});

test("AG5 an app that lists its tools with no sign-in, and wants one for using them: until it is signed in it says so, each press opens the sign-in, and one that can't be opened is said", async () => {
  for (const side of SIDES) {
    const { b, w, go, id, press } = await app(side, { open: true }, true); assert.equal(await row(b, side), "ok"); assert.equal((await press()).data.signIn, undefined, "nothing asks for one yet");
    w.on["tools/call"] = no; await M.callTool(envOf(b), b, UID, id, "read_mail", {}, { side, fetchFn: w.fetchFn }); assert.equal(await row(b, side), "auth");
    // Looked at, begun and left, begun and refused there: still to be signed in to.
    assert.equal((await press({ later: true })).data.connector.status, "auth"); assert.ok((await press()).data.signIn); assert.equal(await row(b, side), "auth");
    const href = (await press()).data.signIn, state = new URL(href).searchParams.get("state"); await go("GET", "/connectors/callback?error=access_denied&state=" + state); assert.equal(await row(b, side), "auth");
    w.hook = (u) => (u.hostname.startsWith("id-") ? new Response("down", { status: 503 }) : null); const r = await press(); assert.equal(r.status, 400); assert.match(r.data.error, side === "mates" ? /^Its sign-in couldn’t be opened/ : /sign-in server could not be reached/); assert.equal(await row(b, side), "auth"); w.hook = null;
    delete w.on["tools/call"]; assert.match((await go.back((await press()).data.signIn)).to, /connector=connected/); assert.equal(await row(b, side), "ok"); assert.equal((await press()).data.signIn, undefined);
  }
});

test("AG6 one with no sign-in anywhere, marked as wanting one: a press gives back what works without", async () => {
  const { b, w, press, id } = await app("coder", { open: true }, true); w.hook = (u) => (/well-known|register/.test(u.pathname) ? new Response("no", { status: 404 }) : null); await M.changeConnector(b, UID, id, (c) => { c.status = "auth"; });
  const r = await press(); assert.equal(r.status, 200); assert.equal(r.data.connector.status, "ok"); assert.equal(await row(b, "coder"), "ok");
});

test("AG7 a service that doesn't know its own new sign-in for a moment: its tools are asked for once more, and it is connected; still no, it is said", async () => {
  for (const side of SIDES) for (const times of [1, 9]) {
    const { b, w, go, press } = await app(side, {}, true), href = (await press()).data.signIn; let n = 0;
    w.hook = (u, init) => (u.pathname === "/mcp" && init.method === "POST" && n++ < times ? no() : null);
    assert.match((await go.back(href)).to, times === 1 ? /connector=connected/ : /connector=unread/); assert.match(await row(b, side), times === 1 ? /^ok$/ : /^error/); if (times > 1) assert.equal(n, 2, "once more, no oftener");
  }
});

test("AG8 an app's line that drops while its sign-in is being finished: the server finishes it all the same, and the app that asks again is told so", async () => {
  for (const side of SIDES) {
    const b = store(), w = service(), go = browser(b, w), app = { "x-gf-app": "1" }, href = (await go("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" }, app)).data.signIn, state = new URL(href).searchParams.get("state"); await wait(5); go.later.length = 0;
    let free; const held = new Promise((ok) => { free = ok; }); w.hook = async (u) => { if (u.pathname === "/token") await held; return null; };
    const first = go("POST", "/connectors/finish", { code: "k", state }, app); await wait(30); assert.ok(go.later.length, "the work goes on without the app"); free(); await Promise.all(go.later); assert.equal(await row(b, side), "ok"); await first;
    const again = await go("POST", "/connectors/finish", { code: "k", state }, app); assert.equal(again.status, 200); assert.equal(again.data.again, true);
  }
});

test("AG9 begun at the site's www address: it comes back there, where they are signed in; also refused, run out, loaded twice, and GitHub's own sign-in", async () => {
  const WWW = "https://www.gofarther.test";
  for (const side of SIDES) {
    const b = store(), w = service(), go = browser(b, w, { site: WWW }), press = () => go("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" });
    const r = await press(), at = "/connectors/callback?code=k&state=" + encodeURIComponent(new URL(r.data.signIn).searchParams.get("state")); assert.match((await go("GET", at)).to, /^https:\/\/www\.gofarther\.test\/\?connector=connected/); assert.equal(await row(b, side), "ok");
    assert.match((await go("GET", at)).to, /^https:\/\/www\.gofarther\.test\/\?connector=connected/, "the same page loaded again");
    const two = await press(), st = encodeURIComponent(new URL(two.data.signIn || "https://x.test/?state=").searchParams.get("state"));
    if (two.data.signIn) assert.match((await go("GET", "/connectors/callback?error=access_denied&state=" + st)).to, /^https:\/\/www\.gofarther\.test\/\?connector=failed/);
    // (At the plain address, and from an app: as it was.)
    const c = store(), plain = browser(c, w); assert.match((await plain.back((await plain("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" })).data.signIn)).to, /^\/\?connector=connected/);
    const d = store(), app1 = browser(d, w, { site: WWW }), h = (await app1("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" }, { "x-gf-app": "1" })).data.signIn; assert.match((await app1.back(h)).to, /^gofarther:\/\/back\?connector=finish/);
  }
  const b = store(), w = service(), env = { ...envOf(b), GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "x" }, go = browser(b, w, { site: WWW, env }), st = new URL((await go("GET", "/github/start")).data.url).searchParams.get("state");
  assert.match((await go("GET", "/github/callback?state=" + encodeURIComponent(st))).to, /^https:\/\/www\.gofarther\.test\/\?github=failed/);
  const other = browser(b, w, { site: "https://www.gofarther.test.evil.test", env }), o = new URL((await other("GET", "/github/start")).data.url).searchParams.get("state"); assert.match((await other("GET", "/github/callback?state=" + encodeURIComponent(o))).to, /^\/\?github=failed/);
});

test("AG10 a service that keeps one sign-in for a person and an app id: signed in for Coder and for the Mates, and with two accounts, each goes on; each sign-in's document is served at its own address", async () => {
  const b = store(), w = service({ meta: { client_id_metadata_document_supported: true } }), go = browser(b, w), by = new Map(), ids = [];
  w.hook = async (u, init) => {
    if (u.pathname === "/register") assert.fail("nothing is registered"); if (u.pathname !== "/token") return null;
    const f = Object.fromEntries(new URLSearchParams(init.body)); if (f.grant_type !== "authorization_code") return null;
    const was = by.get(f.client_id); if (was) { w.valid.delete("access-" + was); w.live.delete("refresh-" + was); } by.set(f.client_id, w.n + 1); return null;
  };
  const into = async (href) => { ids.push(new URL(href).searchParams.get("client_id")); assert.match((await go.back(href)).to, /connector=connected/); };
  for (const side of SIDES) await into((await go("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" })).data.signIn);
  const id = (await list(b, "coder"))[0].id; w.who = "two@b.test"; await into((await go("POST", "/connectors/" + id + "/accounts", {})).data.signIn);
  for (const side of SIDES) { const c = (await list(b, side))[0]; await go("POST", "/connectors/" + c.id + q(side), { later: true }); assert.equal(await row(b, side), "ok", side); for (const a of c.accounts || []) assert.equal(a.status, "ok"); }
  assert.equal(new Set(ids).size, 3);
  for (const at of ids) { const u = new URL(at); assert.equal(u.search + u.hash, ""); const d = (await go("GET", u.pathname.replace("/api/coder", ""))).data; assert.equal(d.client_id, at); assert.deepEqual(d.redirect_uris, [M.redirectUri(envOf(b))]); assert.equal(d.token_endpoint_auth_method, "none"); }
  assert.equal((await go("GET", "/connectors/client.json")).data.client_id, M.clientDocUrl(envOf(b)), "the one the sign-ins from before have");
  const here = "/connectors/local-client/" + "a".repeat(22) + ".json", l = (await go("GET", here)).data; assert.match(l.client_id, /^https:\/\/gofarther\.test\/api\/coder\/connectors\/local-client\/a{22}\.json$/); assert.match(l.redirect_uris[0], /^http:\/\/localhost/);
});

test("AG11 a service that follows OpenID's rule for lasting sign-ins (none without the person's yes being asked for): its sign-in is renewed by itself, and nobody is asked again when it runs out; one that doesn't take that word isn't sent it", async () => {
  const meta = { scopes_supported: ["read", "offline_access"] };
  for (const side of SIDES) {
    const b = store(), w = service({ meta, exp: 600 }), go = browser(b, w); let asked = null;
    w.hook = async (u, init) => {
      if (u.pathname.startsWith("/.well-known/oauth-protected-resource")) return Response.json({ resource: "https://notes.test/mcp", authorization_servers: ["https://id-notes.test"], scopes_supported: ["read"] });
      if (u.pathname !== "/token" || !/authorization_code/.test(init.body)) return null;
      w.n++; const a = "access-" + w.n, r = "refresh-" + w.n; w.valid.add(a); if (asked.get("prompt") !== "consent" || !/offline_access/.test(asked.get("scope"))) return Response.json({ access_token: a, expires_in: 600 }); w.live.add(r); return Response.json({ access_token: a, refresh_token: r, expires_in: 600 });
    };
    const r = await go("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" }), id = r.data.connector.id; asked = new URL(r.data.signIn).searchParams; await go.back(r.data.signIn); assert.equal(await row(b, side), "ok");
    await later(2 * 3600e3, async () => { await go("POST", "/connectors/" + id + q(side), { later: true }); assert.equal(await row(b, side), "ok"); }); assert.equal(w.renewals, 1);
  }
  const prompt = async (m, more = {}) => { const b = store(), w = service({ meta: { ...meta, ...m } }); w.hook = async (u) => (u.pathname.startsWith("/.well-known/oauth-protected-resource") ? Response.json({ resource: "https://notes.test/mcp", authorization_servers: ["https://id-notes.test"], scopes_supported: ["read"] }) : null); return new URL(await M.startSignIn(envOf(b), b, { uid: UID, connector: { id: "c1", url: "https://notes.test/mcp" }, wwwAuth: "", nonce: "n".repeat(24), fetchFn: w.fetchFn, ...more })).searchParams.get("prompt"); };
  assert.equal(await prompt({ prompt_values_supported: ["login"] }), null); assert.equal(await prompt({ prompt_values_supported: ["login", "consent", "select_account"] }, { add: true }), "select_account consent"); assert.equal(await prompt({ scopes_supported: ["read"] }), null, "nothing lasting is offered"); assert.equal(await prompt({}), "consent");
});

test("AG12 an app that names no permissions: a lasting sign-in is asked for where its sign-in server needs the word and nothing else is left out by it, and not elsewhere", async () => {
  const asks = async (scopes_supported, url = "https://notes.test/mcp") => { const at = new URL(url).origin, j = (v) => Response.json(v); return (await M.discover(url, "", { fetchFn: async (u) => (/oauth-protected-resource/.test(u) ? j({ resource: url, authorization_servers: [at], scopes_supported: [] }) : /oauth-authorization-server/.test(u) ? j({ issuer: at, authorization_endpoint: at + "/a", token_endpoint: at + "/t", ...(scopes_supported ? { scopes_supported } : {}) }) : new Response("", { status: 404 })) })).scopes; };
  assert.equal(await asks(["offline_access"]), "offline_access"); assert.equal(await asks(["openid", "offline_access"]), "offline_access");
  assert.equal(await asks(["openid", "profile", "email", "offline_access"]), "", "it may give its usual ones when none are named"); assert.equal(await asks(["openid"]), ""); assert.equal(await asks(null), "");
  for (const k of M.CATALOG.filter((x) => x.lasting)) assert.equal(await asks(["openid", "profile", "offline_access", "email"], k.url), "offline_access", k.name);
  assert.ok(M.CATALOG.some((x) => x.lasting));
});

test("AG13 Google's own servers, with an app the person registered there: a sign-in that can be renewed is asked for in Google's way, from the site and from the computer", async () => {
  const G = "https://accounts.google.com", url = "https://data.googleapis.com/mcp", meta = { issuer: G, authorization_endpoint: G + "/o/oauth2/v2/auth", token_endpoint: "https://oauth2.googleapis.com/token", scopes_supported: ["openid", "email", "profile"], code_challenge_methods_supported: ["S256"] };
  const fetchFn = async (at) => { const u = new URL(String(at)); return /oauth-protected-resource/.test(u.pathname) ? Response.json({ resource: url, authorization_servers: [G + "/"], scopes_supported: ["https://www.googleapis.com/auth/data"] }) : u.origin === G ? Response.json(meta) : new Response("no", { status: 401, headers: { "www-authenticate": "Bearer" } }); };
  const b = store(), r = await browser(b, { fetchFn })("POST", "/connectors", { name: "Data", url, clientId: "mine.example", clientSecret: "made-up" }), there = new URL(r.data.signIn).searchParams;
  const O = await import("../container/local-mcp-oauth.mjs"), s = await O.startSignIn({ serverUrl: url, endpoint: "url:" + url, store: { set() {}, getSecret: () => "made-up" }, fetchFn, oauth: { clientId: "mine.example" }, listen: async () => ({ port: 4321, wait: new Promise(() => {}), close() {}, give() {} }) }), here = new URL(s.url).searchParams;
  for (const q2 of [there, here]) { assert.equal(q2.get("client_id"), "mine.example"); assert.equal(q2.get("access_type"), "offline"); assert.equal(q2.get("prompt"), "consent"); assert.equal(q2.get("scope"), "https://www.googleapis.com/auth/data"); }
  // (Microsoft lists the word too, and is never asked for the yes again: a company's people would be stopped by it.)
  const { lasting } = await import("../container/mcp-site.mjs"); for (const h of ["login.microsoftonline.com", "login.microsoftonline.us", "contoso.ciamlogin.com"]) assert.deepEqual(lasting("https://" + h + "/common/oauth2/v2.0/authorize", ["Mail.Read", "offline_access"]), { google: false, consent: false }, h);
  assert.deepEqual(lasting("https://notmicrosoftonline.com/a", ["offline_access"]), { google: false, consent: true }); assert.deepEqual(lasting("https://accounts.google.com.evil.test/a", ["x"]), { google: false, consent: false });
  const other = service(), c = await browser(store(), other)("POST", "/connectors", { name: "Notes", url: "https://notes.test/mcp" }); assert.equal(new URL(c.data.signIn).searchParams.get("access_type"), null);
});

test("AG14 a renewed sign-in the app doesn't know yet for a moment: asked once more with the same one, not signed out; one it goes on refusing needs a new one, as before", async () => {
  await Promise.all(SIDES.flatMap((side) => ["a tool", "its page", "its list", "Reconnect"].flatMap((what) => [true, false].map(async (good) => {
    const { b, w, id, press } = await app(side), name = side + ", " + what + ", " + good; let knows = true, turned = 0;
    const use = async () => (what === "a tool" ? M.callTool(envOf(b), b, UID, id, "send_mail", {}, { side, fetchFn: w.fetchFn }) : what === "its list" ? M.refreshTools(envOf(b), b, UID, { side, fetchFn: w.fetchFn, force: true }) : press(what === "its page" ? { later: true } : {}));
    w.valid.clear(); w.renew = () => { knows = false; return null; }; // (the app has ended the one before early; its renewal works)
    w.hook = (u, init) => { if (knows || u.pathname !== "/mcp" || init.method !== "POST") return null; turned++; if (good) knows = true; return no(); };
    const r = await use(); assert.equal(w.renewals, 1, name); assert.ok(turned > 0, name); assert.equal(await row(b, side), good ? "ok" : "auth", name);
    if (what === "a tool") { assert.equal(r.isError, !good, name); assert.equal(w.calls.length, good ? 1 : 0, name + ": it ran once"); }
    if (what === "Reconnect") assert.equal(!!r.data.signIn, !good, name);
  }))));
});

test("AG15 signed in, and the app says no to the whole account (a 403 as it is connected to): said as that and the sign-in stays, not \"Needs sign-in\" each time it was given; a sign-in that did end still asks", async () => {
  const said = /^the MCP server said no to this account \(403\): .*not turned on for your workspace/, words = (t) => assert.match(t, /^You’re signed in, but it says no to this account\. Its plan or its administrator may not allow this\./);
  for (const side of SIDES) for (const exp of [3600, 0]) for (const renews of [true, false]) {
    const name = [side, exp, renews].join(", "), b = store(), w = service({ exp: exp || undefined }), go = browser(b, w); let no403 = true;
    w.hook = async (u, init) => { const t = String((init.headers || {}).authorization || "").slice(7); if (u.pathname === "/token" && !renews) { const f = Object.fromEntries(new URLSearchParams(init.body)); const n = "only-" + f.code; w.valid.add(n); return Response.json({ access_token: n, ...(exp ? { expires_in: exp } : {}) }); } return no403 && u.pathname === "/mcp" && w.valid.has(t) ? Response.json({ error: "MCP is not turned on for your workspace" }, { status: 403 }) : null; };
    const r = await go("POST", "/connectors" + q(side), { name: "Notes", url: "https://notes.test/mcp" }), id = r.data.connector.id, one = async () => (await list(b, side))[0], use = () => M.callTool(envOf(b), b, UID, id, "read_mail", {}, { side, fetchFn: w.fetchFn });
    assert.match((await go.back(r.data.signIn)).to, /connector=noaccess/, name); assert.equal((await one()).status, "error", name); assert.match((await one()).error, said, name);
    const shown = (await go("GET", "/connectors" + q(side))).data.connectors[0]; words(shown.error); assert.equal(/It said: “.*not turned on for your workspace”\.$/.test(shown.error), side === "coder", name);
    const look = await go("POST", "/connectors/" + id + q(side), { later: true }); assert.equal(look.data.connector.status, "error", name); assert.equal(look.data.signIn, undefined, name);
    await M.refreshTools(envOf(b), b, UID, { side, fetchFn: w.fetchFn, force: true }); assert.equal((await one()).status, "error", name);
    // (Pressed: renewed, it says so again. One that can't be renewed is offered its sign-in, as another account may do.)
    const pressed = await go("POST", "/connectors/" + id + q(side), {}); assert.equal(!!pressed.data.signIn, !renews, name); if (renews) words(pressed.data.connector.error);
    if (!renews) assert.match((await go.back(pressed.data.signIn)).to, /connector=noaccess/, name);
    // Allowed there since: it works by itself, with the same sign-in. Not allowed any more while it is used: its call says so, and it stays signed in.
    no403 = false; await M.refreshTools(envOf(b), b, UID, { side, fetchFn: w.fetchFn }); assert.equal((await one()).status, "ok", name); assert.equal((await use()).isError, false, name);
    w.valid.clear(); w.live.clear(); assert.match((await use()).text, /sign in again/, name); assert.equal((await one()).status, "auth", name);
  }
});

test("AG16 the same no in the middle of its use: the call says so, and it stays signed in", async () => {
  for (const side of SIDES) { const { b, w, id } = await app(side); w.hook = (u, init) => (u.pathname === "/mcp" && init.method === "POST" && w.valid.has(String((init.headers || {}).authorization || "").slice(7)) ? Response.json({ error: "Your plan has no MCP" }, { status: 403 }) : null);
    const r = await M.callTool(envOf(b), b, UID, id, "read_mail", {}, { side, fetchFn: w.fetchFn }); assert.equal(r.isError, true); assert.doesNotMatch(r.text, /sign in again/); assert.match(r.text, /said no to this (?:account|one)/); assert.equal(await row(b, side), "ok"); }
});
