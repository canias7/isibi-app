// MATE'S TOOLS, CHECKED ONE BY ONE (2026-12-26): pages of the web, results to choose from, paying, pictures and videos, pages,
// skills and connected apps, with the values an AI really sends: null for what it leaves out, numbers as text, one thing instead of
// a list, other languages. Everything outside is a stand-in: no network, no money, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { mediaAsk } from "../container/gloopy-media.mjs";
import { makeMedia, madeKey, MEDIA_API } from "../src/gloopy-media.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";

test("TC1 pictures and videos: what is left out may be null, and a prompt or a path keeps its joined letters", () => {
  const p = mediaAsk("create_image", { prompt: "A fox", shape: null, pictures: null, name: null });
  assert.deepEqual([p.error, p.shape, p.pictures, p.name], [undefined, "", [], "picture"]);
  const v = mediaAsk("create_video", { prompt: "A fox", shape: null, size: null, seconds: null, first: null, last: null, pictures: null, name: null });
  assert.deepEqual([v.error, v.shape, v.size, v.seconds, v.first], [undefined, "", "480p", 6, ""]);
  assert.equal(mediaAsk("create_video", { prompt: "x", seconds: "8" }).seconds, 8);
  const family = "👩\u200d👩\u200d👧", word = "می\u200cخواهم";
  const q = mediaAsk("create_image", { prompt: family + " " + word + "\u200b\u202e", pictures: ["files/" + word + ".png"] });
  assert.equal(q.prompt, family + " " + word, "joined, and nothing hidden"); assert.deepEqual(q.pictures, ["files/" + word + ".png"]);
  assert.equal(mediaAsk("create_image", { prompt: "one\n\ntwo\tthree" }).prompt, "one\n\ntwo\tthree", "its lines stay");
  assert.match(mediaAsk("create_image", { prompt: "x", shape: "2:1" }).error, /shape is one of/); assert.match(mediaAsk("create_video", { prompt: "x", size: "4k" }).error, /480p or 720p/);
  assert.match(mediaAsk("create_video", { prompt: "x", first: "a.png", shape: "9:16" }).error, /keeps that picture's shape/, "never quietly another shape than asked"); assert.equal(mediaAsk("create_video", { prompt: "x", first: "a.png" }).error, undefined);
});

test("TC2 a finished video too big to keep says so at once, instead of being waited for", async () => {
  const bucket = bucketOf(), env = { XAI_API_KEY: "test" }, J = (x) => new Response(JSON.stringify(x));
  let fetched = 0;
  const go = (b) => makeMedia(env, bucket, { uid: "u1" }, b, { fetchFn: async (u) => {
    if (u === MEDIA_API + "/videos/generations") return J({ request_id: "r1" });
    if (u.startsWith(MEDIA_API)) return J({ status: "done", video: { url: "https://vid.example/v.mp4" }, usage: { cost_in_usd_ticks: 7 } });
    fetched++; return new Response("x", { headers: { "content-length": String(5e9) } });
  } });
  const a = await go({ do: "video", prompt: "Waves", seconds: 6, size: "480p" }), r = await go({ do: "video-look", id: a.id });
  assert.deepEqual([r.ok, r.why, fetched], [false, "keep", 1]); const rec = bucket.read(madeKey("u1")); assert.deepEqual([rec.ticks, Object.keys(rec.waiting).length], [7, 0], "its cost counted");
});
