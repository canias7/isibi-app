// PICTURES AND VIDEOS MATE MAKES (2026-12-25; container/gloopy-media.mjs, src/gloopy-media.mjs): the real Worker, host and machine
// service with a scripted model, and a stand-in for the AI's picture and video addresses. No network, no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, say } from "./fixtures/mate-rig.mjs";
import { mediaAsk, mediaTools, videoModel, dataKind, pictureKind, MADE_PER_JOB, MADE_PER_DAY, IMAGE_MODEL, IMAGE_PRICE, VIDEO_MODEL, VIDEO_REF_MODEL, TICKS, SHAPES } from "../container/gloopy-media.mjs";
import { makeMedia, madeKey, refusal, MEDIA_API } from "../src/gloopy-media.mjs";
import { handleLocalEnv } from "../src/coder-envapi.mjs";
import { usageSummary } from "../src/coder-routes.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";

const G = "gloopy-main", KEY = "test-ai-key";
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42"), Buffer.alloc(5000, 7)]);
const J = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
const tool = (name, args) => say("", [{ id: "m" + Math.random().toString(36).slice(2), type: "function", function: { name, arguments: JSON.stringify(args) } }]);
/** The AI's picture and video addresses, made up: what it was asked, and its answers. */
function ai(o = {}) {
  const a = { asked: [], looks: 0, ...o };
  a.fetch = async (u, init = {}) => {
    if (u === "https://vidgen.example/v.mp4") { a.fetched = init.headers; return new Response(MP4); }
    if (!u.startsWith(MEDIA_API)) return null;
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer " + KEY);
    const path = u.slice(MEDIA_API.length), body = init.body ? JSON.parse(init.body) : null;
    a.asked.push({ path, body });
    if (a.no) return J(a.no.body, a.no.status);
    if (path.startsWith("/images/")) return J({ data: [{ b64_json: PNG.toString("base64") }], usage: { cost_in_usd_ticks: 400000000 } });
    if (path === "/videos/generations") return J({ request_id: "req-1" });
    a.looks++;
    return J(a.video ? a.video(a.looks) : a.looks < 2 ? { status: "pending", progress: 40 } : { status: "done", video: { url: "https://vidgen.example/v.mp4", duration: 6, respect_moderation: true }, usage: { cost_in_usd_ticks: 1200000000 } });
  };
  return a;
}
async function on(steps, o = {}) {
  const r = await rig({ worker: true }); r.env.XAI_API_KEY = KEY; r.ai = ai(o.ai); r.world = r.ai.fetch;
  r.steps = steps; r.asks = []; r.answer = (q) => { r.asks.push(q); return r.steps.shift() || say("All right."); };
  await r.json("gloopy");
  r.told = () => r.asks.at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content));
  return r;
}

test("MM1 what is asked is checked before anything is made", () => {
  assert.deepEqual(mediaAsk("create_image", { prompt: "A fox", name: "My Fox.png" }), { kind: "picture", prompt: "A fox", shape: "", pictures: [], name: "my-fox" });
  for (const [t, a, re] of [["create_image", {}, /prompt/], ["create_image", { prompt: "x", shape: "2:1" }, /shape/], ["create_image", { prompt: "x", pictures: Array(6).fill("a.png") }, /at most 5/], ["create_video", { prompt: "x", seconds: 16 }, /1 to 15/], ["create_video", { prompt: "x", seconds: 2.5 }, /1 to 15/], ["create_video", { prompt: "x", size: "1080p" }, /480p or 720p/], ["create_video", { prompt: "x", last: "b.png" }, /first/], ["create_video", { prompt: "x", first: "a.png", pictures: ["b.png"] }, /not both/]]) assert.match(mediaAsk(t, a).error, re);
  const v = mediaAsk("create_video", { prompt: "x" }); assert.deepEqual([v.seconds, v.size], [6, "480p"]); assert.deepEqual(SHAPES, ["1:1", "4:3", "3:4", "16:9", "9:16"]);
  assert.equal(videoModel(v).model, VIDEO_MODEL); assert.equal(videoModel({ pictures: ["a"] }).model, VIDEO_REF_MODEL); assert.equal(videoModel({ last: "a", pictures: [] }).model, VIDEO_REF_MODEL);
  assert.equal(dataKind(PNG.toString("base64")), "image/png"); assert.equal(pictureKind(Buffer.from("<svg xmlns=...>")), "");
  assert.equal(refusal(400, { error: "Generated image rejected by content moderation." }), "rules"); assert.equal(refusal(429, {}), "busy"); assert.equal(refusal(503, {}), "busy"); assert.equal(refusal(400, { error: "bad ratio" }), "bad");
});

test("MM2 a picture from words, in the cloud: made by the Worker, kept as Mate's file, in the chat, its cost counted; then changed", async () => {
  const r = await on([tool("create_image", { prompt: "A fox in the snow", shape: "16:9", name: "fox" }), say("Here is your fox.")]);
  try {
    await r.send(G, "Draw me a fox"); await r.until(G);
    const [a] = r.ai.asked; assert.equal(a.path, "/images/generations"); assert.deepEqual([a.body.model, a.body.aspect_ratio, a.body.n, a.body.response_format], [IMAGE_MODEL, "16:9", 1, "b64_json"]);
    assert.match(r.told()[0], /^made: “fox\.png”, saved at files\/fox\.png \(id f[a-z0-9]{12}\)/);
    const e = r.events(G).find((x) => x.type === "file"); assert.deepEqual([e.name, e.made, e.size, e.prompt], ["fox.png", "picture", PNG.length, "A fox in the snow"]);
    assert.ok(r.events(G).some((x) => x.type === "result" && x.label === "Created a picture"));
    const v = await r.json("projects/" + G + "/files/" + e.id + "/view"); assert.equal(v.type, "image/png");
    const shown = await r.go(v.url.replace("/api/coder/", "")); assert.equal(shown.status, 200); assert.deepEqual(Buffer.from(await shown.arrayBuffer()), PNG);
    assert.equal((await r.go(v.url.replace("/api/coder/", "").replace(/t=.{4}/, "t=AAAA"))).status, 404, "only with its signature");
    const rec = r.bucket.read(madeKey("u1")); assert.deepEqual([rec.picture, rec.video, rec.ticks, rec.all], [1, 0, 400000000, 400000000]);
    assert.ok(!JSON.stringify(r.asks).includes(KEY), "the key never reaches the machine"); assert.ok(!JSON.stringify(r.events(G)).includes(KEY));
    // Changed: the kept copy in its folder goes along, and no shape is sent, so it keeps its own.
    r.steps.push(tool("create_image", { prompt: "Make the fox blue", pictures: ["files/fox.png"] }), say("Blue now."));
    await r.send(G, "Make it blue"); await r.until(G);
    const b = r.ai.asked[1]; assert.equal(b.path, "/images/edits"); assert.equal(b.body.image.url, "data:image/png;base64," + PNG.toString("base64")); assert.equal(b.body.aspect_ratio, undefined);
    // The picture the person sent, by its number.
    r.steps.push(tool("create_image", { prompt: "Add a hat", pictures: ["sent:1"] }), say("Done.")); 
    const s = await r.send(G, "Add a hat", { body: { images: [{ type: "image/png", data: PNG.toString("base64") }] } }); assert.equal(s.status, 200, JSON.stringify(s)); await r.until(G);
    assert.equal(r.ai.asked[2].path, "/images/edits"); assert.match(r.ai.asked[2].body.image.url, /^data:image\/png;base64,iVBOR/);
  } finally { r.stop(); }
});

test("MM3 a video: started, looked at until done, kept, played in parts; the AI's own number for it stays with the Worker", async () => {
  const r = await on([tool("create_video", { prompt: "Waves at dusk", name: "waves" }), say("Your video is ready.")]);
  try {
    await r.perms({ t_video: "allow" }); /* (videos start at Ask, 2026-12-28) */ await r.send(G, "Make a video of waves"); await r.until(G); await r.until(G); // (It is looked at every 5 seconds.)
    assert.deepEqual(r.ai.asked[0].body, { model: VIDEO_MODEL, prompt: "Waves at dusk", duration: 6, resolution: "480p", aspect_ratio: "16:9" });
    assert.equal(r.ai.asked[1].path, "/videos/req-1"); assert.ok(!r.ai.fetched, "the key isn't sent to the address of the finished file");
    assert.match(r.told()[0], /^made: “waves\.mp4”.*with a player/); assert.ok(!JSON.stringify(r.asks).includes("req-1"));
    const e = r.events(G).find((x) => x.type === "file"); assert.deepEqual([e.made, e.size], ["video", MP4.length]);
    const v = await r.json("projects/" + G + "/files/" + e.id + "/view"); assert.equal(v.type, "video/mp4");
    const at = "https://gofarther.dev" + v.url, get = (range) => import("../src/coder-routes.mjs").then((m) => m.handleCoder(new Request(at, { headers: range ? { range } : {} }), r.env, {}, r.deps));
    const part = await get("bytes=0-1"); assert.equal(part.status, 206); assert.equal(part.headers.get("content-range"), "bytes 0-1/" + MP4.length); assert.equal((await part.arrayBuffer()).byteLength, 2);
    assert.equal((await get("bytes=99999-")).status, 416); const all = await get(""); assert.equal(all.status, 200); assert.deepEqual(Buffer.from(await all.arrayBuffer()), MP4);
    const rec = r.bucket.read(madeKey("u1")); assert.deepEqual([rec.video, rec.ticks, Object.keys(rec.waiting).length], [1, 1200000000, 0]);
  } finally { r.stop(); }
});

test("MM4 the Permissions page: Never makes nothing, Ask shows a card first; the address refuses all but a running Mate job", async () => {
  const r = await on([]);
  try {
    const set = await r.json("projects/" + G + "/permissions", { method: "POST", body: { set: { t_image: "deny", t_video: "ask" } } }); assert.equal(set.status, 200, JSON.stringify(set));
    r.steps.push(tool("create_image", { prompt: "A fox" }), say("It is set to Never.")); await r.send(G, "Draw a fox"); await r.until(G);
    assert.match(r.told()[0], /never allows this tool \(Create pictures\)/); assert.equal(r.ai.asked.length, 0);
    r.steps.push(tool("create_video", { prompt: "A fox runs" })); await r.send(G, "A video then"); await r.until(G);
    assert.ok(r.events(G).some((e) => e.type === "approval" && e.step === "Create a video: A fox runs")); assert.equal(r.ai.asked.length, 0);
    for (const b of [{ do: "image", prompt: "x" }]) assert.equal((await r.json("gloopy-media", { method: "POST", body: b })).status, 403);
  } finally { r.stop(); }
});

test("MM5 the day's limit, the job's limit, and a refusal that costs nothing", async () => {
  const bucket = bucketOf(), env = { XAI_API_KEY: KEY }, a = ai(), go = (b, o) => makeMedia(env, bucket, { uid: "u1", ...o }, b, { fetchFn: a.fetch });
  const pic = { do: "picture", prompt: "x" };
  a.no = { status: 400, body: { error: "rejected by content moderation" } }; assert.equal((await go(pic)).why, "rules"); assert.equal(bucket.read(madeKey("u1")).picture, 0);
  a.no = { status: 429, body: {} }; assert.equal((await go(pic)).why, "busy"); a.no = null;
  const all = await Promise.all(Array.from({ length: 12 }, () => go(pic, { local: true }))); assert.equal(all.filter((x) => x.ok).length, 12); assert.equal(bucket.read(madeKey("u1")).picture, 12, "side by side, each counted");
  await bucket.put(madeKey("u1"), JSON.stringify({ ...bucket.read(madeKey("u1")), picture: MADE_PER_DAY.picture })); const n = a.asked.length;
  assert.equal((await go(pic)).why, "day"); assert.equal(a.asked.length, n); assert.equal((await go(pic, { uid: "u2" })).ok, true, "another account has its own");
  assert.equal((await go({ ...pic, prompt: "" })).why, "bad"); assert.equal((await go({ ...pic, pictures: ["https://evil.example/x.png"] })).why, "bad"); assert.equal((await go({ ...pic, pictures: ["data:image/png;base64,PHN2Zz4="] })).why, "bad");
  assert.equal((await makeMedia(env, bucket, { uid: "u2" }, { do: "video-look", id: "v0123456789abcdef" }, { fetchFn: a.fetch })).why, "failed", "only a video this person started");
  assert.equal((await makeMedia({}, bucket, { uid: "u1" }, pic, { fetchFn: a.fetch })).ok, false);
  const kit = mediaTools({ ask: async () => ({ ok: true, id: "f1", name: "x.png", bytes: 1, cost: 5 }) }), io = { read: async () => ({}), sent: () => [], get: async () => null, save: async () => "", stopped: async () => false, wait: async () => {} };
  for (let i = 0; i < MADE_PER_JOB.picture; i++) assert.equal((await kit.run(kit.plan("create_image", { prompt: "x" }), io)).code, 0);
  assert.match((await kit.run(kit.plan("create_image", { prompt: "x" }), io)).reply, /at most 10 pictures in one job/);
});

test("MM6 a video that is refused, fails, takes too long or is stopped says so plainly", async () => {
  const io = (o = {}) => ({ read: async () => ({ error: "no such file" }), sent: () => [], get: async () => null, save: async () => "", full: async (p) => p, stopped: async () => false, wait: async () => {}, ...o });
  const run = async (answers, o = {}, opts = {}) => { let i = 0; const k = mediaTools({ ask: async () => answers[Math.min(i++, answers.length - 1)], lookMs: 1, ...opts }); return k.run(k.plan("create_video", { prompt: "x", ...o.args }), io(o)); };
  const W = { ok: true, waiting: true, id: "v1" };
  assert.match((await run([W, { ok: false, why: "rules" }])).output, /content rules/); assert.match((await run([W, { ok: false, why: "failed" }])).output, /could not make it/);
  assert.match((await run([W], {}, { waitMs: -1 })).output, /took too long/); assert.match((await run([null])).output, /could not be reached/); assert.match((await run([W, null])).output, /could not be reached/);
  let n = 0; assert.equal((await run([W], { stopped: async () => ++n > 2 })).stopped, true); assert.match((await run([W], { args: { first: "a.png" } })).output, /a\.png: no such file/); assert.match((await run([W], { args: { first: "sent:2" } })).output, /no picture 2/);
});

test("MM7 on this computer: the file goes back to it and nothing of it is kept by the Worker; a private chat can't", async () => {
  const a = ai(), saved = [], k = mediaTools({ here: true, ask: (b) => makeMedia({ XAI_API_KEY: KEY }, bucketOf(), { uid: "u1", local: true }, b, { fetchFn: a.fetch }) });
  const out = await k.run(k.plan("create_image", { prompt: "A fox", name: "fox" }), { read: async () => ({}), sent: () => [], stopped: async () => false, wait: async () => {}, full: async (p) => "/home/me/Mate/" + p, save: async (n, d) => { saved.push([n, d]); return "files/" + n; } });
  assert.deepEqual(saved, [["fox.png", PNG.toString("base64")]]); assert.deepEqual(out.events, [{ type: "sent_files", files: [{ path: "/home/me/Mate/files/fox.png", name: "fox.png", size: PNG.length }], display: "render" }]); assert.equal(out.usage[0].cost_ticks, 400000000);
  assert.equal(typeof handleLocalEnv, "function");
  const s = usageSummary([{ in: 10, cost_ticks: 5 }, { kind: "picture", cost_ticks: 400000000 }, { kind: "video", cost_ticks: 1200000000 }]); assert.deepEqual(s.made, { pictures: 1, videos: 1, costTicks: 1600000000 });
  assert.equal(IMAGE_PRICE * TICKS, 400000000);
});
