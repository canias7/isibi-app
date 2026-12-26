// PICTURES AND VIDEOS MATE MAKES (2026-12-25; Grok Bot's image and video creation, docs.grok.com/grok-bot/files-and-results).
// Two tools, create_image and create_video. The machine never has the AI's key: it asks Coder's Worker (src/gloopy-media.mjs),
// which makes the picture or video, keeps it with Mate's files and records what it cost. On the person's own computer the
// file is saved there instead and nothing of it is kept by the Worker.
//
// This file is shared by the machine and the Worker: only what both have, no Node APIs.

/** Grok's picture and video models and their prices in dollars (docs.grok.com/developers/pricing, read 2026-12-25). */
export const IMAGE_MODEL = "grok-imagine-image-2.0", IMAGE_PRICE = 0.04;
/** From words, or from one picture: the cheaper one. With reference pictures or a last picture: the one that takes them. */
export const VIDEO_MODEL = "grok-imagine-video-1.5-lite", VIDEO_PRICE = 0.02;
export const VIDEO_REF_MODEL = "grok-imagine-video-1.5", VIDEO_REF_PRICE = 0.08;
/** THE LIMITS AGAINST RUNAWAY SPENDING: how many of each one job may make, and how many an account may make in a day (UTC). */
export const MADE_PER_JOB = Object.freeze({ picture: 10, video: 3 });
export const MADE_PER_DAY = Object.freeze({ picture: 50, video: 10 });

export const SHAPES = Object.freeze(["1:1", "4:3", "3:4", "16:9", "9:16"]);
export const VIDEO_SECONDS = Object.freeze({ min: 1, max: 15, start: 6 });
export const VIDEO_SIZES = Object.freeze(["480p", "720p"]);
/** Pictures given with a request: a picture is changed from up to 5, a video follows up to 14. Each at most this big. */
export const PICS_FOR_IMAGE = 5, PICS_FOR_VIDEO = 14, PIC_IN_MAX = 8 * 1024 * 1024, PICS_IN_TOTAL = 12 * 1024 * 1024;
export const PROMPT_MAX = 8000;
/** How long a video is waited for, and how often it is looked at. */
export const VIDEO_WAIT_MS = 12 * 60 * 1000, VIDEO_LOOK_MS = 5000;

const fn = (name, description, properties, required) => Object.freeze({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
const PICTURES = { type: "array", items: { type: "string" } };
export const IMAGE_TOOL = fn("create_image", "Make a picture from words, or change a picture. Only when the owner asks for a picture, a drawing, a photo, a logo, an edit of a picture and the like. Not for charts, tables, diagrams with exact text or screenshots: make those with code. Each one costs money, so make one unless the owner asks for more. The owner sees it in the chat at once: don't send it again with files. To change it afterwards, call this again with its path in pictures.", {
  prompt: { type: "string", description: "What the picture shows, in full: subject, setting, style, light, any words that must be in it. For a change: what to change and what to keep. Refer to given pictures as <IMAGE_0>, <IMAGE_1> in their order." },
  shape: { type: "string", enum: SHAPES, description: "Width to height. Left out: 1:1, or the first given picture's own shape." },
  pictures: { ...PICTURES, description: "Pictures to change or follow, up to " + PICS_FOR_IMAGE + ": a path in your folder, or \"sent:1\" for the first picture in the owner's latest message with pictures, \"sent:2\" for the second." },
  name: { type: "string", description: "A short file name without its ending, such as \"beach-poster\"." },
}, ["prompt"]);
export const VIDEO_TOOL = fn("create_video", "Make a short video (MP4, with sound) from words, from a picture that starts it, from a first and a last picture, or following reference pictures. Only when the owner asks for a video or an animation. The videos look filmed: not for motion graphics or exact text. It takes up to a few minutes and costs money by the second, so make one, and keep it as short as it can be. The owner sees it in the chat with a player: don't send it again with files.", {
  prompt: { type: "string", description: "What happens in it: the scene, movement, camera, sound. Refer to reference pictures as <IMAGE_0>, <IMAGE_1> in their order." },
  seconds: { type: "integer", minimum: VIDEO_SECONDS.min, maximum: VIDEO_SECONDS.max, description: "How long, 1 to 15. Left out: 6." },
  shape: { type: "string", enum: SHAPES, description: "Width to height, 16:9 when left out. Not together with first: the video keeps that picture's own shape." },
  size: { type: "string", enum: VIDEO_SIZES, description: "480p unless the owner asks for better, then 720p." },
  first: { type: "string", description: "The picture it starts from: a path in your folder, or \"sent:1\"." },
  last: { type: "string", description: "The picture it ends on, only together with first." },
  pictures: { ...PICTURES, description: "Reference pictures for people, things or a style it should follow, up to " + PICS_FOR_VIDEO + "; not together with first." },
  name: { type: "string", description: "A short file name without its ending." },
}, ["prompt"]);
export const MEDIA_TOOLS = Object.freeze([IMAGE_TOOL, VIDEO_TOOL]);

/** What Mate is told of them, added to its instructions. */
export const MEDIA_LINE = "\n- When the owner asks for a picture or a video, make it with create_image or create_video, then say in a line what you made. Say plainly when one was refused or failed, and what they could change; never try a refused one again in other words. Don't use these for charts, tables or anything that needs exact text.";

// (Marks nobody sees are taken out, but not the joiners inside a word or an emoji: they are part of it, in a file's name too.)
const text = (v, n) => String(v == null ? "" : v).replace(/([\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F][\u200c\u200d])(?=[\p{L}\p{Extended_Pictographic}])|[\p{Cf}\u0000]/gu, (m, keep) => keep || "").trim().slice(0, n);
export const mediaName = (v, d) => text(v, 80).toLowerCase().replace(/\.[a-z0-9]{2,4}$/, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 50) || d;

/** What was asked, checked: { kind, prompt, shape, name, pictures … } or { error }. The pictures are still names here. */
export function mediaAsk(tool, args) {
  const a = args && typeof args === "object" ? args : {}, prompt = text(a.prompt, PROMPT_MAX + 1);
  if (!prompt) return { error: "give prompt: what it shows" };
  if (prompt.length > PROMPT_MAX) return { error: "prompt is over " + PROMPT_MAX + " characters: say it shorter" };
  const list = (Array.isArray(a.pictures) ? a.pictures : a.pictures ? [a.pictures] : []).map((x) => text(x, 1000)).filter(Boolean);
  if (a.shape !== undefined && a.shape !== null && a.shape !== "" && !SHAPES.includes(a.shape)) return { error: "shape is one of " + SHAPES.join(", ") };
  const shape = SHAPES.includes(a.shape) ? a.shape : "";
  if (tool === "create_image") {
    if (list.length > PICS_FOR_IMAGE) return { error: "at most " + PICS_FOR_IMAGE + " pictures" };
    return { kind: "picture", prompt, shape, pictures: list, name: mediaName(a.name, "picture") };
  }
  const seconds = a.seconds === undefined || a.seconds === null || a.seconds === "" ? VIDEO_SECONDS.start : Number(a.seconds);
  if (!Number.isInteger(seconds) || seconds < VIDEO_SECONDS.min || seconds > VIDEO_SECONDS.max) return { error: "seconds is a whole number from 1 to 15" };
  const size = a.size === undefined || a.size === null || a.size === "" ? "480p" : String(a.size);
  if (!VIDEO_SIZES.includes(size)) return { error: "size is 480p or 720p" };
  const first = text(a.first, 1000), last = text(a.last, 1000);
  if (last && !first) return { error: "last goes together with first" };
  // (The AI leaves a shape out when a picture starts the video: said before it costs anything.)
  if (first && shape) return { error: "a video that starts from a picture keeps that picture's shape: leave shape out, or first make the picture in that shape with create_image" };
  if (first && list.length) return { error: "give first, or reference pictures, not both" };
  if (list.length > PICS_FOR_VIDEO) return { error: "at most " + PICS_FOR_VIDEO + " reference pictures" };
  return { kind: "video", prompt, shape, seconds, size, first, last, pictures: list, name: mediaName(a.name, "video") };
}
/** Which model a video goes to, and what it costs in dollars. */
export const videoModel = (v) => (v.last || (v.pictures && v.pictures.length) ? { model: VIDEO_REF_MODEL, price: VIDEO_REF_PRICE } : { model: VIDEO_MODEL, price: VIDEO_PRICE });
export const TICKS = 10_000_000_000;

/** A picture's kind from its first bytes ("image/png" …), or "". The AI takes PNG, JPEG and WebP. */
export function pictureKind(b) {
  if (!b || b.length < 12) return "";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  const s = (i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  return s(0) === "RIFF" && s(8) === "WEBP" ? "image/webp" : "";
}
const headBytes = (b64) => { try { return Uint8Array.from(atob(String(b64).slice(0, 24)), (c) => c.charCodeAt(0)); } catch { return null; } };
export const dataKind = (b64) => pictureKind(headBytes(b64));

/** What a failure is called for the person, and what Mate is told. `why`: the Worker's own short word for it. */
export const MADE_NO = Object.freeze({
  rules: "Grok's content rules don't allow this one.",
  busy: "Grok is busy right now. Try again in a few minutes.",
  slow: "It took too long, so it was stopped.",
  failed: "Grok could not make it.",
  day: "Today's limit is used up. It starts again at midnight UTC.",
  reach: "Coder's server could not be reached. Check the connection and try again.",
  bad: "Grok did not accept the request.",
  plan: "There isn't enough of your plan left for this now. Plan and usage in Settings says when it starts again.",
  keep: "It was made, but it could not be kept.",
});

/**
 * The two tools for one job. `ask(body)`: the Worker's answer, { ok, … } or { error, why }; on the person's own computer a finished
 * file comes back with its bytes as base64 in `data`. `here`: that computer. Used by coder-agent.mjs (mateTools):
 *   plan(name, args) → { error } or { ask, verb, command }
 *   run(plan, io)    → { code, output, label, reply, events, usage, stopped }
 * io: { read(path) → { data, name } | { error }, sent() → data addresses of the owner's latest pictures, save(name, b64) → path or "",
 *       get(id) → b64 (a kept file), stopped(), wait(ms) }
 */
export function mediaTools({ ask, here = false, lookMs = VIDEO_LOOK_MS, waitMs = VIDEO_WAIT_MS } = {}) {
  const made = { picture: 0, video: 0 };
  const plan = (name, args) => {
    const a = mediaAsk(name, args);
    if (a.error) return { error: "error: " + a.error, verb: name === "create_video" ? "Create a video" : "Create a picture", command: "" };
    return { ask: a, tool: name, verb: a.kind === "video" ? "Create a video" : a.pictures.length ? "Change a picture" : "Create a picture", command: a.prompt.replace(/\s+/g, " ").slice(0, 160) };
  };
  async function run(p, io) {
    const a = p.ask, word = a.kind === "video" ? "video" : "picture";
    const no = (why, more = "") => ({ code: 1, output: (MADE_NO[why] || MADE_NO.failed) + (more ? " " + more : ""), reply: "error: " + (MADE_NO[why] || MADE_NO.failed) + (more ? " " + more : "") + (why === "rules" ? " Don't try it again in other words; tell the owner." : "") });
    if (made[a.kind] >= MADE_PER_JOB[a.kind]) return { code: 1, output: "At most " + MADE_PER_JOB[a.kind] + " " + word + "s in one job.", reply: "error: at most " + MADE_PER_JOB[a.kind] + " " + word + "s in one job. Tell the owner; they can ask for more in a new message." };
    // THE GIVEN PICTURES, READ: from its folder, or the ones the person sent.
    let total = 0; const sent = io.sent ? io.sent() : [];
    const pic = async (ref) => {
      const m = /^sent:(\d{1,2})$/i.exec(ref); let data = "";
      if (m) { const u = sent[Number(m[1]) - 1]; if (!u) return { error: "there is no picture " + m[1] + " in the owner's latest message with pictures (it has " + sent.length + ")" }; data = String(u).replace(/^data:[^,]*,/, ""); }
      else { const f = await io.read(ref, PIC_IN_MAX); if (f.error) return { error: ref + ": " + f.error }; data = f.data; }
      const kind = dataKind(data), size = Math.floor(data.length * 3 / 4);
      if (!kind) return { error: ref + " is not a PNG, JPEG or WebP picture" };
      total += size;
      if (size > PIC_IN_MAX || total > PICS_IN_TOTAL) return { error: "the pictures are too big: at most 8 MB each and 12 MB together" };
      return { url: "data:" + kind + ";base64," + data };
    };
    const pics = [], out = {};
    for (const [k, refs] of [["pictures", a.pictures], ["first", a.first ? [a.first] : []], ["last", a.last ? [a.last] : []]]) for (const ref of refs) {
      const r = await pic(ref);
      if (r.error) return { code: 1, output: r.error, reply: "error: " + r.error };
      if (k === "pictures") pics.push(r.url); else out[k] = r.url;
    }
    if (await io.stopped()) return { stopped: true };
    made[a.kind]++;
    let r = await ask({ do: word, prompt: a.prompt, shape: a.shape, name: a.name, pictures: pics, ...out, ...(a.kind === "video" ? { seconds: a.seconds, size: a.size } : {}) }).catch(() => null);
    if (a.kind === "video") {
      // (A video takes minutes: it is started, then looked at until it is done, the person stops the job, or it takes too long.)
      const until = Date.now() + waitMs; let missed = 0;
      while (r && r.ok && r.waiting) {
        if (await io.stopped()) return { stopped: true };
        if (Date.now() > until) return no("slow");
        await io.wait(lookMs);
        const n = await ask({ do: "video-look", id: r.id }).catch(() => null);
        if (n) { r = n; missed = 0; } else if (++missed > 5) r = null;
      }
    }
    if (!r) return no("reach");
    if (!r.ok) return no(r.why || "failed", r.more || "");
    const usage = [{ kind: word, cost_ticks: Number(r.cost) || 0 }];
    const file = { id: String(r.id || ""), name: String(r.name || a.name), size: Number(r.bytes) || 0 };
    let path = "";
    if (here) { path = r.data ? await io.save(file.name, r.data) : ""; if (path) path = await io.full(path); if (!path) return { ...no("keep"), usage }; }
    // (A picture is put in its folder too, so it can be changed again or used in something else.)
    else if (a.kind === "picture") { const b = await io.get(file.id).catch(() => null); path = b ? await io.save(file.name, b) : ""; }
    const events = [here ? { type: "sent_files", files: [{ path, name: file.name, size: file.size }], display: "render" } : { type: "file", ...file, made: word, prompt: a.prompt.replace(/\s+/g, " ").slice(0, 300) }];
    return { code: 0, usage, events, output: "Made " + file.name, label: (a.kind === "video" ? "Created a video, " + a.seconds + " seconds" : a.pictures.length ? "Changed a picture" : "Created a picture"),
      reply: "made: “" + file.name + "”" + (path ? ", saved at " + path : "") + (file.id ? " (id " + file.id + ")" : "") + ". The owner already sees it in the chat" + (a.kind === "video" ? " with a player" : "") + " and can download it: don't send it again." };
  }
  return { names: MEDIA_TOOLS.map((t) => t.function.name), tools: MEDIA_TOOLS, plan, run };
}
