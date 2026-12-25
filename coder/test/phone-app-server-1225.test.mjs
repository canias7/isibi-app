// THE PHONE APP'S SIDE OF THE WORKER (2026-12-25): notifications through Apple's and Google's services (src/coder-push-native.mjs),
// off until their keys exist, and GitHub's and a connector's sign-in started in the app and finished there (src/coder-appback.mjs).
// Apple, Google, GitHub and the connector are stand-ins; the keys are made here; no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { handleCoder } from "../src/coder-routes.mjs";
import { cleanNative, nativeReady } from "../src/coder-push-native.mjs";
import { notifyOwner, readPush } from "../src/coder-push.mjs";
import { isAppNonce, stateNonce } from "../src/coder-appback.mjs";
import { planFor } from "../src/coder-account-delete.mjs";
import { walletStart, walletFinish, walletList } from "../src/gloopy-wallets.mjs";
import { bucketOf } from "./fixtures/cloud-rig.mjs";

const ec = generateKeyPairSync("ec", { namedCurve: "P-256" }), rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = (k) => k.privateKey.export({ type: "pkcs8", format: "pem" });
const KEYS = { APNS_KEY_P8: pem(ec), APNS_KEY_ID: "KEY1234567", APNS_TEAM_ID: "TEAM123456\n", FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "go-farther", client_email: "push@go-farther.iam.gserviceaccount.com", private_key: pem(rsa) }) };
const BASE = () => ({ CODER_ON: "on", CODER_BUCKET: bucketOf(), CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_USERS: "everyone", CODER_PUBLIC_URL: "https://coder.gofarther.dev", APP_ORIGIN: "https://gofarther.dev", GITHUB_APP_CLIENT_ID: "Iv1.x", GITHUB_APP_CLIENT_SECRET: "s", GITHUB_APP_SLUG: "x" });
const U1 = "11111111-aaaa-4aaa-8aaa-111111111111", U2 = "22222222-bbbb-4bbb-8bbb-222222222222";
const IOS = "a1".repeat(32), DROID = "fGx1:" + "APA91b".repeat(20);
const go = (env, path, { user = U1, body, headers = {}, fetchFn } = {}) => handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", headers, ...(body ? { body: JSON.stringify(body) } : {}) }), env, {}, { fetchFn, authUser: async () => (user ? { id: user, email: user.slice(0, 4) + "@x.y" } : null) });
/** Apple's and Google's services: what they were sent, and what they answer. */
function services(answer = {}) {
  const seen = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url), r = { url: u, headers: init.headers || {}, body: init.body };
    seen.push(r);
    if (u === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "ya29.x", expires_in: 3600 });
    if (u.startsWith("https://api.push.apple.com/")) return answer.apple ? answer.apple(r) : new Response(null, { status: 200 });
    if (u.startsWith("https://api.sandbox.push.apple.com/")) return answer.sandbox ? answer.sandbox(r) : new Response(null, { status: 200 });
    if (u.startsWith("https://fcm.googleapis.com/")) return answer.google ? answer.google(r) : Response.json({ name: "m1" });
    return new Response("", { status: 404 });
  };
  return { seen, fetchFn };
}

test("PN1 off until the keys exist: nothing is ready, a phone can't be added, and a phone already on the list is kept and not sent to", async () => {
  assert.deepEqual(nativeReady(BASE()), { ios: false, android: false });
  assert.deepEqual(nativeReady({ ...KEYS, FCM_SERVICE_ACCOUNT: "not json" }), { ios: true, android: false });
  const env = BASE(), s = services();
  assert.deepEqual((await (await go(env, "push")).json()).native, { ios: false, android: false });
  assert.equal((await go(env, "push/subscribe", { body: { native: "ios", token: IOS } })).status, 503);
  const on = { ...env, ...KEYS };
  assert.equal((await go(on, "push/subscribe", { body: { native: "ios", token: IOS } })).status, 200);
  assert.equal((await notifyOwner(env, U1, { kind: "actions", title: "x", body: "y" }, s)).sent, 0);
  assert.equal(s.seen.length, 0); assert.equal((await readPush(env, env.CODER_BUCKET, U1)).subs.length, 1);
});

test("PN2 a token is checked, kept sealed, and replaced by the phone's new one; only the phone's own kinds are taken", async () => {
  for (const bad of [null, {}, { native: "ios", token: "zz" }, { native: "ios", token: "../" + IOS }, { native: "android", token: "short" }, { native: "android", token: "https://x.y/" + "a".repeat(80) }, { native: "web", token: IOS }]) assert.equal(cleanNative(bad), null);
  const env = { ...BASE(), ...KEYS };
  assert.equal((await go(env, "push/subscribe", { body: { native: "ios", token: "nope" } })).status, 400);
  await go(env, "push/subscribe", { body: { native: "android", token: DROID } });
  assert.ok(!(await (await env.CODER_BUCKET.get("coder/" + U1 + "/push.json")).text()).includes(DROID), "sealed");
  const next = DROID + "2", r = await (await go(env, "push/subscribe", { body: { native: "android", token: next, was: DROID } })).json();
  assert.equal(r.devices, 1);
  assert.deepEqual((await readPush(env, env.CODER_BUCKET, U1)).subs.map((x) => x.token), [next]);
  assert.equal((await (await go(env, "push/unsubscribe", { body: { endpoint: "android:" + next } })).json()).devices, 0);
  assert.deepEqual((await env.CODER_BUCKET.list({ prefix: "coder/push/" })).objects.map((o) => o.key).filter((k) => !/vapid/.test(k)), []);
});

test("PN3 the message Apple gets: a real ES256 note, the app's topic, the words, and the chat to open; Mate's opens that Mate", async () => {
  const env = { ...BASE(), ...KEYS }, s = services(), now = 1_800_000_000_000;
  await go(env, "push/subscribe", { body: { native: "ios", token: IOS } });
  assert.equal((await notifyOwner(env, U1, { kind: "actions", title: "Coder needs your answer · Shop", body: "Which colour?", chat: "shop-aaaa1" }, { ...s, now })).sent, 1);
  await notifyOwner(env, U1, { kind: "decides", title: "Mate finished", body: "Done.", chat: "gloopy-chat-0123456789ab" }, { ...s, now });
  const [a, m] = s.seen, b = JSON.parse(a.body);
  assert.equal(a.url, "https://api.push.apple.com/3/device/" + IOS);
  assert.equal(a.headers["apns-topic"], "dev.gofarther.app"); assert.equal(a.headers["apns-push-type"], "alert"); assert.equal(a.headers["apns-collapse-id"], "shop-aaaa1");
  assert.deepEqual(b, { aps: { alert: { title: "Coder needs your answer · Shop", body: "Which colour?" }, sound: "default", "thread-id": "shop-aaaa1" }, url: "/?chat=shop-aaaa1" });
  const [h, p, sig] = a.headers.authorization.replace("bearer ", "").split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { alg: "ES256", kid: "KEY1234567" });
  assert.deepEqual(JSON.parse(Buffer.from(p, "base64url")), { iss: "TEAM123456", iat: now / 1000 });
  assert.ok(verify("sha256", Buffer.from(h + "." + p), { key: ec.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
  assert.equal(JSON.parse(m.body).url, "/gloopy?chat=gloopy-chat-0123456789ab");
  assert.equal(m.headers.authorization, a.headers.authorization, "one note for many messages: Apple refuses a new one each time");
});

test("PN4 the message Google gets: an RS256 note for a token, asked for once, then the message on the app's channel", async () => {
  const env = { ...BASE(), ...KEYS }, s = services(), now = 1_800_000_000_000;
  await go(env, "push/subscribe", { body: { native: "android", token: DROID } });
  await notifyOwner(env, U1, { kind: "decides", title: "Coder finished", body: "Done.", chat: "shop-aaaa1" }, { ...s, now });
  await notifyOwner(env, U1, { kind: "actions", title: "Q", body: "?", chat: "shop-aaaa1" }, { ...s, now });
  assert.deepEqual(s.seen.map((x) => new URL(x.url).hostname), ["oauth2.googleapis.com", "fcm.googleapis.com", "fcm.googleapis.com"]);
  const [h, p, sig] = new URLSearchParams(s.seen[0].body).get("assertion").split(".");
  assert.ok(verify("sha256", Buffer.from(h + "." + p), rsa.publicKey, Buffer.from(sig, "base64url")));
  assert.equal(JSON.parse(Buffer.from(p, "base64url")).scope, "https://www.googleapis.com/auth/firebase.messaging");
  assert.equal(s.seen[1].url, "https://fcm.googleapis.com/v1/projects/go-farther/messages:send"); assert.equal(s.seen[1].headers.authorization, "Bearer ya29.x");
  const { message } = JSON.parse(s.seen[1].body);
  assert.equal(message.token, DROID); assert.deepEqual(message.notification, { title: "Coder finished", body: "Done." }); assert.deepEqual(message.data, { url: "/?chat=shop-aaaa1" });
  assert.equal(message.android.notification.channel_id, "jobs"); assert.equal(message.android.priority, "NORMAL"); assert.equal(JSON.parse(s.seen[2].body).message.android.priority, "HIGH");
});

test("PN5 a phone without the app any more is forgotten; one refused for another reason is kept; a test build's token goes to Apple's test service", async () => {
  const env = { ...BASE(), ...KEYS }, say = (status, reason) => () => new Response(JSON.stringify({ reason }), { status });
  const add = async () => { await go(env, "push/subscribe", { body: { native: "ios", token: IOS } }); await go(env, "push/subscribe", { body: { native: "android", token: DROID } }); };
  const left = async () => (await readPush(env, env.CODER_BUCKET, U1)).subs.map((x) => x.native);
  const push = (s) => notifyOwner(env, U1, { kind: "actions", title: "x", body: "y" }, s);
  await add(); await push(services({ apple: say(503, "ServiceUnavailable"), google: () => Response.json({ error: { status: "UNAVAILABLE" } }, { status: 503 }) }));
  assert.deepEqual(await left(), ["ios", "android"]);
  const t = services({ apple: say(400, "BadDeviceToken") }); assert.equal((await push(t)).sent, 2);
  assert.ok(t.seen.some((x) => x.url.startsWith("https://api.sandbox.push.apple.com/")));
  await push(services({ apple: say(410, "Unregistered"), google: () => Response.json({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 }) }));
  assert.deepEqual(await left(), []);
});

test("PN6 one phone, one account: signing in on it as someone else moves its notifications; deleting the account takes the phone's record too", async () => {
  const env = { ...BASE(), ...KEYS }, s = services();
  await go(env, "push/subscribe", { body: { native: "ios", token: IOS } });
  await go(env, "push/subscribe", { user: U2, body: { native: "ios", token: IOS } });
  assert.equal((await notifyOwner(env, U1, { kind: "actions", title: "private", body: "" }, s)).sent, 0);
  assert.equal((await notifyOwner(env, U2, { kind: "actions", title: "theirs", body: "" }, s)).sent, 1);
  // (The first account turning it off later doesn't take it from the second.)
  await go(env, "push/unsubscribe", { body: { endpoint: "ios:" + IOS } });
  const rec = async () => (await env.CODER_BUCKET.list({ prefix: "coder/push/" })).objects.map((o) => o.key).filter((k) => !/vapid/.test(k));
  assert.equal((await rec()).length, 1);
  assert.ok((await planFor(env, env.CODER_BUCKET, U2, "")).remove.includes((await rec())[0]));
});

const github = async (url) => (String(url).endsWith("/login/oauth/access_token") ? Response.json({ access_token: "ghu_x", expires_in: 28800, refresh_token: "ghr_x", refresh_token_expires_in: 1000000 }) : /api\.github\.com\/user$/.test(String(url)) ? Response.json({ login: "ana", id: 1 }) : new Response("{}", { status: 404 }));
test("AB1 GitHub started in the app: its return goes back to the app and connects nothing by itself; the app finishes it signed in, and only the account that started it can", async () => {
  const env = BASE(), start = async (headers) => new URL((await (await go(env, "github/start", { headers, fetchFn: github })).json()).url).searchParams.get("state");
  const state = await start({ "x-gf-app": "1" }); assert.ok(isAppNonce(stateNonce(state)));
  const back = await go(env, "github/callback?code=good&state=" + encodeURIComponent(state), { user: null, fetchFn: github });
  const to = new URL(back.headers.get("location"));
  assert.equal(back.status, 302); assert.equal(to.protocol + "//" + to.host, "gofarther://back"); assert.deepEqual(Object.fromEntries(to.searchParams), { github: "finish", code: "good", state });
  assert.equal((await (await go(env, "github", { fetchFn: github })).json()).connected, false);
  assert.equal((await go(env, "github/finish", { user: U2, body: { code: "good", state }, fetchFn: github })).status, 400);
  assert.equal((await go(env, "github/finish", { body: { code: "good", state }, fetchFn: github })).status, 200);
  assert.equal((await (await go(env, "github", { fetchFn: github })).json()).login, "ana");
  // Cancelled at GitHub: back to the app, saying so. From the website: as before, never to the app.
  assert.equal(new URL((await go(env, "github/callback?error=access_denied&state=" + encodeURIComponent(state), { user: null })).headers.get("location")).search, "?github=failed&state=" + encodeURIComponent(state).replace(/%20/g, "+"));
  const web = await start({}); assert.ok(!isAppNonce(stateNonce(web)));
  assert.match((await go(env, "github/callback?code=good&state=" + encodeURIComponent(web), { user: null, fetchFn: github })).headers.get("location"), /^https:\/\/gofarther\.dev\/\?github=finish/);
});

function mcp() {
  return async (url, init = {}) => {
    const u = String(url), h = new Headers(init.headers), j = (v, status = 200, extra = {}) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", ...extra } });
    if (u === "https://mcp.example.com/.well-known/oauth-protected-resource/mcp") return j({ resource: "https://mcp.example.com/mcp", authorization_servers: ["https://auth.example.com"] });
    if (u === "https://auth.example.com/.well-known/oauth-authorization-server") return j({ issuer: "https://auth.example.com", authorization_endpoint: "https://auth.example.com/authorize", token_endpoint: "https://auth.example.com/token", registration_endpoint: "https://auth.example.com/register", code_challenge_methods_supported: ["S256"] });
    if (u === "https://auth.example.com/register") return j({ client_id: "client-1" }, 201);
    if (u === "https://auth.example.com/token") return j({ access_token: "good", refresh_token: "r1", expires_in: 3600 });
    if (u !== "https://mcp.example.com/mcp") return new Response("", { status: 404 });
    if (h.get("authorization") !== "Bearer good") return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp"' } });
    const m = JSON.parse(init.body); if (!("id" in m)) return new Response(null, { status: 202 });
    return j({ jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "f", version: "1" } } : { tools: [{ name: "list", inputSchema: { type: "object" } }] } });
  };
}
test("AB2 a connector's sign-in started in the app: back to the app, finished there by the account that started it; one from the website can't be finished that way", async () => {
  const env = BASE(), fetchFn = mcp(), start = async (headers) => new URL((await (await go(env, "connectors", { headers, body: { name: "Tasks", url: "https://mcp.example.com/mcp" }, fetchFn })).json()).signIn).searchParams.get("state");
  const again = async (headers) => { const id = (await (await go(env, "connectors", { fetchFn })).json()).connectors[0].id; return new URL((await (await go(env, "connectors/" + id, { headers, body: {}, fetchFn })).json()).signIn).searchParams.get("state"); };
  const status = async () => (await (await go(env, "connectors", { fetchFn })).json()).connectors[0].status;
  const app = { "x-gf-app": "1" }, state = await start(app);
  const to = new URL((await go(env, "connectors/callback?code=c1&state=" + state, { user: null, fetchFn })).headers.get("location"));
  assert.equal(to.protocol, "gofarther:"); assert.deepEqual(Object.fromEntries(to.searchParams), { connector: "finish", code: "c1", state });
  assert.equal(await status(), "auth", "nothing is signed in by the visit alone");
  assert.equal((await go(env, "connectors/finish", { user: U2, body: { code: "c1", state }, fetchFn })).status, 400);
  const web = await again({});
  assert.equal((await go(env, "connectors/finish", { body: { code: "c1", state: web }, fetchFn })).status, 400);
  const s3 = await again(app);
  assert.match((await go(env, "connectors/callback?error=access_denied&state=" + s3, { user: null, fetchFn })).headers.get("location"), /^gofarther:\/\/back\?connector=failed/);
  const s2 = await again(app);
  assert.equal((await go(env, "connectors/finish", { body: { code: "c1", state: s2 }, fetchFn })).status, 200); assert.equal(await status(), "ok");
});

test("AB3 a payment account connected in the app: back to the app with nothing kept, finished there only by the account that started it, and never one from the website", async () => {
  const env = { ...BASE(), GLOOPY_ON: "on", LINK_CLIENT_ID: "lc", LINK_CLIENT_SECRET: "ls", LINK_PUBLISHABLE_KEY: "pk" }, told = [];
  const fetchFn = async (u) => { told.push(String(u)); return Response.json({ access_token: "at", refresh_token: "rt", expires_in: 3600, scope: "payment_methods.agentic userinfo:read" }); };
  const start = async (app) => new URL((await walletStart(env, U1, "link", Date.now(), { app })).url).searchParams.get("state"), on = async (u) => (await walletList(env, env.CODER_BUCKET, u))[0].connected;
  const state = await start(true), back = await go(env, "gloopy-pay/callback?code=good&state=" + encodeURIComponent(state), { user: null, fetchFn }), to = new URL(back.headers.get("location"));
  assert.equal(back.status, 302); assert.equal(to.protocol + "//" + to.host, "gofarther://back"); assert.deepEqual(Object.fromEntries(to.searchParams), { pay: "finish", code: "good", state }); assert.deepEqual(told, []);
  const fin = (u, s, o = {}) => walletFinish(env, env.CODER_BUCKET, u, { code: "good", state: s }, { fetchFn, ...o });
  assert.equal(await fin(U2, state), ""); assert.equal(await fin(U1, "junk"), ""); assert.equal(await fin(U1, state, { now: Date.now() + 3600e3 }), ""); assert.deepEqual(told, []);
  const web = await start(false); assert.equal(await fin(U1, web), "", "one from the website keeps its own check"); assert.deepEqual(told, []);
  assert.match((await go(env, "gloopy-pay/callback?code=good&state=" + encodeURIComponent(web), { user: null, fetchFn })).headers.get("location"), /^https:\/\/gofarther\.dev\/\?pay=failed$/);
  assert.equal(await on(U1), false); assert.equal(await fin(U1, state), "link"); assert.equal(await on(U1), true); assert.equal(await on(U2), false);
});
