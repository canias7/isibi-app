// MATE'S PICTURES AND VIDEOS, MADE BY CODER'S WORKER (2026-12-25; container/gloopy-media.mjs has the tools, prices and limits).
// The AI's key is used here and never leaves. Asked by Mate's machine with its running job's pass, or by the desktop app's runner
// with the person's sign-in and the app's credential (src/gloopy-asks.mjs). A cloud Mate's file is kept with its files; a local
// one's goes back to the person's computer and is not kept.
//
// Kept for each person in coder/<uid>/gloopy/made.json: what was made today and what it cost, and the videos still being made
// (the AI's own id of one never goes to the machine). Docs: docs.grok.com/developers/model-capabilities/images/generation and
// .../video/generation, and their REST reference.
import { updateJson } from "./coder-store.mjs";
import { keepFile } from "./gloopy-files.mjs";
import { IMAGE_MODEL, IMAGE_PRICE, MADE_PER_DAY, SHAPES, VIDEO_SIZES, VIDEO_SECONDS, PROMPT_MAX, PICS_FOR_IMAGE, PICS_FOR_VIDEO, PICS_IN_TOTAL, TICKS, videoModel, mediaName, dataKind, pictureKind } from "../container/gloopy-media.mjs";

/** The AI's address, the same one every AI call of Coder's goes to. */
export const MEDIA_API = "https://api.x.ai/v1";
export const madeKey = (uid) => ["coder", uid, "gloopy", "made.json"].join("/");
/** The most a made video may be, how long a start or a look may take, and how long one being made is remembered. */
export const VIDEO_MAX = 25 * 1024 * 1024, CALL_MS = 120_000, LOOK_MS = 30_000, PENDING_MS = 60 * 60 * 1000;
const PENDING_MAX = 20, ID = /^v[a-z0-9]{16}$/;
const day = (now) => new Date(now).toISOString().slice(0, 10);
const fresh = (d, now) => { const x = d && typeof d === "object" ? d : {}, n = (v) => Math.max(0, Math.round(Number(v)) || 0); return { ...(x.day === day(now) ? { day: x.day, picture: n(x.picture), video: n(x.video), ticks: n(x.ticks) } : { day: day(now), picture: 0, video: 0, ticks: 0 }), all: n(x.all), waiting: Object.fromEntries(Object.entries(x.waiting && typeof x.waiting === "object" ? x.waiting : {}).filter(([, v]) => v && now - Number(v.at) < PENDING_MS).slice(-PENDING_MAX)) }; };

/** One more today, or false: the day's limit is used up. Counted before the call, so calls side by side can't pass it. */
async function take(bucket, uid, kind, now) {
  let ok = false;
  await updateJson(bucket, madeKey(uid), (d) => { const x = fresh(d, now); ok = x[kind] < MADE_PER_DAY[kind]; if (!ok) return undefined; x[kind]++; return x; });
  return ok;
}
/** Not made, and nothing was charged: it doesn't count. */
const back = (bucket, uid, kind, now) => updateJson(bucket, madeKey(uid), (d) => { const x = fresh(d, now); x[kind] = Math.max(0, x[kind] - 1); return x; });
const paid = (bucket, uid, ticks, now) => updateJson(bucket, madeKey(uid), (d) => { const x = fresh(d, now); x.ticks += ticks; x.all += ticks; return x; });

/** What the AI's refusal means: "rules", "busy" or "bad". */
export function refusal(status, body) {
  const said = JSON.stringify(body || "").toLowerCase();
  if (/moderat|content polic|safety|usage guideline|violat/.test(said)) return "rules";
  return status === 429 || status >= 500 ? "busy" : "bad";
}
async function call(env, fetchFn, path, body, ms) {
  let r;
  try { r = await fetchFn(MEDIA_API + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer " + env.XAI_API_KEY, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(ms) }); }
  catch (e) { return { why: e && e.name === "TimeoutError" ? "slow" : "busy" }; }
  const j = await r.json().catch(() => null);
  // (402: what is left of the account's plan isn't enough for it, plan-meter.mjs. Nothing was made.)
  return r.ok && j ? { j } : r.status === 402 ? { why: "plan" } : { why: refusal(r.status, j), status: r.status };
}
const no = (why) => ({ ok: false, why });
const costOf = (j, dollars) => { const t = Number(j && j.usage && j.usage.cost_in_usd_ticks); return Number.isFinite(t) && t > 0 ? Math.round(t) : Math.round(dollars * TICKS); };
const bytesOf = (b64) => { try { return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return null; } };
const b64Of = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
const picOk = (u) => { const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(String(u || "")); return !!m && dataKind(m[2]) === m[1]; };

/** `where`: { uid, local } (local: the bytes go back instead of being kept). Answers { ok, … } or { ok: false, why }. */
export async function makeMedia(env, bucket, { uid, local = false, chat = "" }, body, { fetchFn = fetch, now = Date.now() } = {}) {
  if (!env.XAI_API_KEY) return no("failed");
  const b = body && typeof body === "object" ? body : {};
  if (b.do === "video-look") return lookAtVideo(env, bucket, { uid, local, chat }, String(b.id || ""), { fetchFn, now });
  const video = b.do === "video", prompt = String(b.prompt || "").trim();
  const pics = Array.isArray(b.pictures) ? b.pictures : [], all = [...pics, ...(b.first ? [b.first] : []), ...(b.last ? [b.last] : [])];
  if (!prompt || prompt.length > PROMPT_MAX || (b.shape && !SHAPES.includes(b.shape)) || pics.length > (video ? PICS_FOR_VIDEO : PICS_FOR_IMAGE) || !all.every(picOk) || all.reduce((n, x) => n + x.length * 0.75, 0) > PICS_IN_TOTAL + 1024) return no("bad");
  if (video && (!Number.isInteger(b.seconds) || b.seconds < VIDEO_SECONDS.min || b.seconds > VIDEO_SECONDS.max || !VIDEO_SIZES.includes(b.size) || (b.last && !b.first) || (b.first && pics.length))) return no("bad");
  const kind = video ? "video" : "picture", name = mediaName(b.name, kind);
  if (!(await take(bucket, uid, kind, now))) return no("day");
  const url = (u) => ({ url: u, ...(video ? {} : { type: "image_url" }) });
  if (!video) {
    const r = await call(env, fetchFn, pics.length ? "/images/edits" : "/images/generations", { model: IMAGE_MODEL, prompt, n: 1, response_format: "b64_json", ...(b.shape ? { aspect_ratio: b.shape } : pics.length ? {} : { aspect_ratio: "1:1" }), ...(pics.length === 1 ? { image: url(pics[0]) } : pics.length ? { images: pics.map(url) } : {}) }, CALL_MS);
    if (!r.j) { await back(bucket, uid, kind, now); return no(r.why); }
    const cost = costOf(r.j, IMAGE_PRICE), d = (Array.isArray(r.j.data) && r.j.data[0]) || {};
    await paid(bucket, uid, cost, now);
    if (d.respect_moderation === false || !d.b64_json) return no(d.respect_moderation === false ? "rules" : "failed");
    const bytes = bytesOf(d.b64_json), type = pictureKind(bytes);
    if (!type) return no("failed");
    return handed(bucket, { uid, local, chat }, { name: name + (type === "image/jpeg" ? ".jpg" : type === "image/webp" ? ".webp" : ".png"), bytes, cost }, now);
  }
  const m = videoModel({ last: b.last, pictures: pics });
  const r = await call(env, fetchFn, "/videos/generations", { model: m.model, prompt, duration: b.seconds, resolution: b.size, ...(b.first ? { image: url(b.first) } : { aspect_ratio: b.shape || "16:9" }), ...(b.last ? { last_frame: url(b.last) } : {}), ...(pics.length ? { reference_images: pics.map(url) } : {}) }, CALL_MS);
  const rid = r.j && typeof r.j.request_id === "string" && /^[\w-]{1,200}$/.test(r.j.request_id) ? r.j.request_id : "";
  if (!rid) { await back(bucket, uid, kind, now); return no(r.why || "failed"); }
  const id = "v" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await updateJson(bucket, madeKey(uid), (d) => { const x = fresh(d, now); x.waiting[id] = { rid, at: now, name, dollars: Math.round(m.price * b.seconds * 1000) / 1000 }; return x; });
  return { ok: true, waiting: true, id };
}
async function handed(bucket, { uid, local, chat }, { name, bytes, cost, max }, now) {
  if (local) return { ok: true, name, bytes: bytes.length, cost, data: b64Of(bytes) };
  const f = await keepFile(bucket, uid, { name, bytes, dir: "out", chat, ...(max ? { max } : { max: 30 * 1024 * 1024 }) }, now);
  return f.error ? no("keep") : { ok: true, id: f.id, name: f.name, bytes: f.size, cost };
}
/** A video being made: { waiting }, or its file. Only one that this person's own request started. */
async function lookAtVideo(env, bucket, where, id, { fetchFn, now }) {
  const x = fresh(await bucket.get(madeKey(where.uid)).then((o) => (o ? o.json() : null)).catch(() => null), now), v = ID.test(id) ? x.waiting[id] : null;
  if (!v) return no("failed");
  const r = await call(env, fetchFn, "/videos/" + encodeURIComponent(v.rid), null, LOOK_MS);
  // (A look that failed for a moment is only a missed look.)
  if (!r.j) return r.why === "busy" || r.why === "slow" ? { ok: true, waiting: true, id } : no(r.why);
  const status = String(r.j.status || "");
  if (status === "pending") return { ok: true, waiting: true, id };
  const over = async (ticks) => { let mine = false; await updateJson(bucket, madeKey(where.uid), (d) => { const y = fresh(d, now); mine = !!y.waiting[id]; if (!mine) return undefined; delete y.waiting[id]; y.ticks += ticks; y.all += ticks; return y; }); return mine; };
  if (status !== "done") { await over(costOf(r.j, 0)); return no(refusal(/unavailable|internal/.test(String(r.j.error && r.j.error.code)) ? 503 : 400, r.j.error) === "rules" ? "rules" : status === "failed" ? "failed" : "bad"); }
  const cost = costOf(r.j, Number(v.dollars) || 0), out = r.j.video || {};
  if (out.respect_moderation === false || !out.url) { await over(cost); return no("rules"); }
  let bytes = null, big = false;
  try {
    const u = new URL(String(out.url)); if (u.protocol !== "https:") throw new Error("not https");
    const f = await fetchFn(u.href, { signal: AbortSignal.timeout(CALL_MS) });
    big = f.ok && Number(f.headers.get("content-length")) > VIDEO_MAX;
    if (big) await f.body?.cancel().catch(() => {}); else if (f.ok) bytes = new Uint8Array(await f.arrayBuffer());
  } catch { bytes = null; }
  // (Fetched again at the next look: the AI's own address for it lasts a while.)
  if (!bytes && !big) return { ok: true, waiting: true, id };
  if (!(await over(cost))) return no("failed");
  if (big || bytes.length > VIDEO_MAX) return no("keep");
  if (String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp") return no("failed");
  return handed(bucket, where, { name: v.name + ".mp4", bytes, cost, max: VIDEO_MAX }, now);
}
