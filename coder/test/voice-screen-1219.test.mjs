// THE VOICE'S SCREEN HELPER ON THE WORKER (2026-12-19; desktop/screen-agent.js): its model calls use the local chats' route
// (/api/coder/model) as the pseudo chat "voice-screen", which has no chat record; every other check stays (the desktop
// credential, signed in, no Origin, the model list). And the page answers the desktop app's "auth" ask with the sign-in.
// A stand-in for xAI: no paid call is made.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";

function r2() {
  const m = new Map();
  let n = 0;
  return {
    async get(k) { const x = m.get(k); return x ? { text: async () => x, json: async () => JSON.parse(x), arrayBuffer: async () => new TextEncoder().encode(x).buffer, etag: "e" + n, httpEtag: '"e' + n + '"' } : null; },
    async head(k) { return m.has(k) ? { etag: "e" + n } : null; },
    async put(k, v) { n++; m.set(k, typeof v === "string" ? v : new TextDecoder().decode(v)); return { key: k, etag: "e" + n }; },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const uid = "user-1234567890abcdef";
const INSTALL = "0123456789abcdef0123456789abcdef";
const me = { id: uid, email: "me@x.y" };
const deps = (user = me) => ({ authUser: async () => user, coderAllowed: R.coderAllowed });
const mkEnv = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "test-key-not-real", CODER_BUCKET: bucket });

async function rig() {
  const b = r2(), env = mkEnv(b);
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps());
  const cred = (await reg.json()).credential;
  const req = (chat, { c = cred, origin = null, body = { model: "grok-4.7", input: [{ role: "user", content: [{ type: "input_text", text: "the screen" }, { type: "input_image", image_url: "data:image/jpeg;base64,AAAA" }] }], reasoning: { effort: "medium" }, store: false } } = {}) =>
    new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: c, "x-coder-local-chat": chat, "content-type": "application/json", ...(origin ? { origin } : {}) }, body: JSON.stringify(body) });
  return { env, req };
}

test("VS1 the screen helper's pseudo chat passes with the desktop credential; its picture and effort go on to xAI", async () => {
  const { env, req } = await rig();
  assert.equal(L.VOICE_SCREEN_CHAT, "voice-screen");
  let sent = null;
  const fetchFn = async (_u, init) => { sent = JSON.parse(new TextDecoder().decode(init.body)); return new Response("{}", { status: 200, headers: { "content-type": "application/json" } }); };
  const r = await L.handleLocalModel(req("voice-screen"), env, deps(), { fetchFn });
  assert.equal(r.status, 200);
  assert.equal(sent.reasoning.effort, "medium");
  assert.equal(sent.input[0].content[1].type, "input_image");
});
test("VS2 the other checks still hold for it: no credential, a page's Origin, a model not on the list; another unknown chat is refused", async () => {
  const { env, req } = await rig();
  const fetchFn = async () => { throw new Error("no call should reach xAI"); };
  assert.equal((await L.handleLocalModel(req("voice-screen", { c: "nope" }), env, deps(), { fetchFn })).status, 403);
  assert.equal((await L.handleLocalModel(req("voice-screen", { origin: "https://gofarther.dev" }), env, deps(), { fetchFn })).status, 403);
  assert.equal((await L.handleLocalModel(req("voice-screen", { body: { model: "grok-9", input: [] } }), env, deps(), { fetchFn })).status, 403);
  assert.equal((await L.handleLocalModel(req("voice-screens"), env, deps(), { fetchFn })).status, 403, "only that one name skips the chat record");
  assert.equal((await L.handleLocalModel(req("voice-screen"), env, deps(null), { fetchFn })).status, 401);
});
test("VS3 the page hands the desktop app its sign-in for the helper's calls (the voice bridge's auth)", () => {
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(src, /if \(op === 'auth'\) return authPair\(\);/);
});
