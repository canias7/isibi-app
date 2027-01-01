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
