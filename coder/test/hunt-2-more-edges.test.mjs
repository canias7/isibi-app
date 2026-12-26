// MORE OF THE ACCOUNT'S LIMITS, at them and one over: a chat's name, attached files, devices, spoken words, and Mate's own file list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleCoder } from "../src/coder-routes.mjs";
import { fakeBucket, ANA } from "./hunt-2-fake.mjs";
import { keepAttach, attachedFor, readAttach, ATTACH_FILE_MAX, ATTACH_PER_MESSAGE, ATTACH_KEPT_MAX, ATTACH_TOTAL_MAX } from "../src/coder-attach.mjs";
import { voiceTtsRoute, VOICE_TTS_MAX } from "../src/coder-voice-live.mjs";
import { transcribeRoute, VOICE_MAX_SECONDS } from "../src/coder-voice.mjs";
import { cleanSub, changePush, MAX_DEVICES } from "../src/coder-push.mjs";

test("files attached to a chat: one file, one message, one chat", async () => {
  const b = fakeBucket(), keep = (n, name = "a.bin") => keepAttach(b, "u1", "c", { name, bytes: new Uint8Array(n) });
  assert.ok((await keep(ATTACH_FILE_MAX)).id); assert.match((await keep(ATTACH_FILE_MAX + 1)).error, /over 25 MB/); assert.match((await keep(0)).error, /empty/); assert.match((await keep(1, "")).error, /no name/);
  assert.equal((await keep(1, "x".repeat(500) + ".txt")).name.length, 120); for (const n of ["../../etc/passwd", "a\u0000b.txt"]) assert.doesNotMatch((await keep(1, n)).name, /[/\u0000]/);
  const ids = []; while (ids.length <= ATTACH_PER_MESSAGE) ids.push((await keep(1)).id);
  assert.equal((await attachedFor(b, "u1", "c", ids.slice(1))).left, 0); const over = await attachedFor(b, "u1", "c", ids); assert.deepEqual([over.files.length, over.left], [ATTACH_PER_MESSAGE, 1], "how many were left out is said");
  assert.match((await attachedFor(b, "u2", "c", ids)).error, /gone/, "nobody else's");
  const key = "coder/u1/c/attach.json", l = await readAttach(b, "u1", "c"), some = (n, size) => Array.from({ length: n }, (_, i) => ({ ...l[1], size, id: "a" + String(i).padStart(12, "0") }));
  await b.put(key, JSON.stringify(some(ATTACH_KEPT_MAX - 1, 1))); assert.ok((await keep(1)).id); assert.match((await keep(1)).error, /as many attached files as it can/); assert.equal((await readAttach(b, "u1", "c")).length, ATTACH_KEPT_MAX);
  await b.put(key, JSON.stringify(some(1, ATTACH_TOTAL_MAX - 5))); assert.match((await keep(6)).error, /as many/); assert.ok((await keep(5)).id);
});
test("spoken words and a recording's length", async () => {
  const b = fakeBucket(), env = { XAI_API_KEY: "test-key", AI: { run: async () => ({ text: "hi" }) } }, fetchFn = async () => new Response(new Uint8Array([1]), { headers: { "content-type": "audio/mpeg" } });
  const say = async (body) => (await voiceTtsRoute(new Request("https://x.test/", { method: "POST", body: JSON.stringify(body) }), env, b, "u1", Date.now(), fetchFn)).status;
  for (const [body, want] of [[{ text: "x".repeat(VOICE_TTS_MAX) }, 200], [{ text: "x".repeat(VOICE_TTS_MAX + 1) }, 413], [{ text: "" }, 400], [{}, 400], [{ text: "hi", voice: "__proto__", speed: 1e9 }, 200], [{ text: "hi", voice: 5, speed: "x" }, 200]]) assert.equal(await say(body), want, JSON.stringify(body).slice(0, 40));
  const hear = async (q) => { const url = new URL("https://x.test/?" + q); return (await transcribeRoute(new Request(url, { method: "POST", body: new Uint8Array(300), headers: { "content-type": "audio/webm" } }), env, b, "u1", url)).status; };
  for (const [q, want] of [["s=" + VOICE_MAX_SECONDS, 200], ["s=" + (VOICE_MAX_SECONDS + 6), 413], ["s=0", 400], ["s=-5", 400], ["", 400], ["s=x", 400], ["s=5&r=UP", 400], ["s=5&interim=1", 400], ["s=5&lang=__proto__", 200]]) assert.equal(await hear(q), want, q);
});
test("devices with notifications: the oldest makes room for the newest, and an address must be a push service's", async () => {
  const b = fakeBucket(), env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
  const sub = (n) => cleanSub({ endpoint: "https://fcm.googleapis.com/fcm/send/" + n, keys }); assert.ok(sub(1));
  for (const bad of [null, {}, { endpoint: "http://fcm.googleapis.com/x", keys }, { endpoint: "https://evil.example/x", keys }, { endpoint: "https://fcm.googleapis.com.evil.example/x", keys }, { endpoint: "https://fcm.googleapis.com/" + "x".repeat(1000), keys }, { endpoint: "https://fcm.googleapis.com:8443/x", keys }]) assert.equal(cleanSub(bad), null, JSON.stringify(bad).slice(0, 60));
  let cfg; for (let i = 0; i <= MAX_DEVICES; i++) cfg = await changePush(env, b, "u1", (c) => ({ ...c, subs: [...c.subs, sub(i)] }));
  assert.equal(cfg.subs.length, MAX_DEVICES); assert.match(cfg.subs[0].endpoint, /\/1$/); assert.match(cfg.subs.at(-1).endpoint, /\/10$/);
});
test("a cloud chat's name", async () => {
  const b = fakeBucket(), env = { CODER_ON: "on", CODER_BUCKET: b, CODER_USERS: "everyone", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") };
  await b.put("coder/u1/p-chat01/meta.json", JSON.stringify({ id: "p-chat01", title: "x", status: "idle", turn: 1, repo: "a/b", branch: "c", base: "main" }));
  const name = async (title) => (await handleCoder(new Request("https://gofarther.dev/api/coder/projects/p-chat01", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title }) }), env, { waitUntil() {} }, { authUser: async () => ANA, container: () => null, fetchFn: async () => new Response("{}") })).status;
  for (const [t, want] of [["x".repeat(80), 200], ["😀".repeat(80), 200], ["x".repeat(81), 400], ["", 400], ["  ", 400], [null, 400], [5, 400], [{}, 400]]) assert.equal(await name(t), want, JSON.stringify(t).slice(0, 20));
  assert.equal(b.json("coder/u1/p-chat01/meta.json").title, "😀".repeat(80));
});
