// A body that never says how long it is, is read only as far as its limit, never whole into the Worker's memory; and one exactly at the limit is taken.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeBucket, pageOf, ANA } from "./hunt-2-fake.mjs";
import { profileRoute, PHOTO_MAX } from "../src/coder-profile.mjs";
import { transcribeRoute, VOICE_MAX_BYTES } from "../src/coder-voice.mjs";
import { pageLiveRoute } from "../src/coder-artifact-live.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { FILE_IN_MAX } from "../src/gloopy-files.mjs";
import { servePic, picAddress } from "../src/gloopy-purchases.mjs";

const PART = 64 * 1024, PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** `size` bytes that start as a PNG's do, in pieces, with no length said; `sent.n`: how many were really taken. */
function endless(size) {
  const sent = { n: 0 };
  const stream = new ReadableStream({ pull(c) { const n = Math.min(PART, size - sent.n); if (n <= 0) return c.close(); const b = new Uint8Array(n); if (!sent.n) b.set(PNG); sent.n += n; c.enqueue(b); } });
  return { sent, stream };
}
const ask = (path, method, type, stream, headers = {}) => new Request("https://gofarther.dev/api/coder/" + path, { method, body: stream, duplex: "half", headers: { "content-type": type, ...headers } });
/** Far over the limit: refused as too big, having taken no more than the limit and a little. */
async function over(max, run) {
  const { sent, stream } = endless(max * 3 + 4 * PART), res = await run(stream);
  assert.equal(res.status, 413); assert.ok((await res.json()).error, "it says why");
  assert.ok(sent.n <= max + 4 * PART, "took " + sent.n + " of a limit of " + max);
}

test("a profile photo", async () => {
  const b = fakeBucket(), run = (s) => profileRoute(ask("profile/photo", "POST", "image/png", s), b, "u1", ["profile", "photo"]);
  await over(PHOTO_MAX, run);
  assert.equal((await run(endless(PHOTO_MAX).stream)).status, 200, "exactly at the limit");
  assert.equal((await run(endless(PHOTO_MAX + 1).stream)).status, 413, "one byte over");
});
test("a recording", async () => {
  const url = new URL("https://gofarther.dev/api/coder/transcribe?s=5"), env = { AI: { run: async () => ({ text: "hi" }) } };
  await over(VOICE_MAX_BYTES, (s) => transcribeRoute(ask("transcribe", "POST", "audio/webm", s), env, fakeBucket(), "u1", url, Date.now()));
});
test("a file for Mate", async () => {
  const b = fakeBucket(), env = { CODER_ON: "on", CODER_BUCKET: b, CODER_USERS: "everyone", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") };
  await handleCoder(new Request("https://gofarther.dev/api/coder/gloopy"), env, {}, { authUser: async () => ANA, container: () => null });
  await over(FILE_IN_MAX, (s) => handleCoder(ask("projects/gloopy-main/files", "PUT", "application/octet-stream", s, { "x-file-name": "a.bin" }), env, {}, { authUser: async () => ANA, container: () => null }));
});
test("a picture from a shop", async () => {
  const env = { CODER_TOKEN_KEY: "k".repeat(40) }, at = await picAddress(env, "https://shop.example/a.png"), [sig, enc] = at.split("/").slice(-2);
  const { sent, stream } = endless(60 * 1024 * 1024);
  assert.equal((await servePic(env, sig, enc, { fetchFn: async () => new Response(stream, { headers: { "content-type": "image/png" } }) })).status, 404);
  assert.ok(sent.n < 20 * 1024 * 1024, "took " + sent.n);
});
