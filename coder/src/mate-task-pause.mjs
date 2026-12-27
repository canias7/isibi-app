// A REPEATING TASK THAT FAILED FIVE TIMES IN A ROW IS PAUSED, AND THE PERSON IS TOLD ONCE (2026-12-27). What counts, and the words: mate-core.mjs
// (runVerdict, cardVerdict, pausedLine). The count and the pause: gloopy-schedules.mjs endRunCounted, in one write, which answers `paused` to the
// one that paused it only; so the message and the notification below go out once, also when two runs end at the same moment.
import { updateJson } from "./coder-store.mjs";
import { notifyOwner, keepNews } from "./coder-push.mjs";
import { siteName } from "../container/mate-core.mjs";

const MAX_EVENTS = 4000;
const key = (uid, chat, file) => ["coder", uid, chat, file].join("/");

/** The start of a run, kept with its chat while it goes on: what endRunCounted needs of it later. */
export const runStart = (sched, now = Date.now()) => ({ at: now, ...(sched && sched.test ? { test: true } : {}) });

/** What endRunCounted is given. `sites`: where the Mate has been signed in; `values`: keys and the like, never to be said. */
export function countOf(run, verdict, { email = "", sites = null, values = [] } = {}) {
  if (!verdict) return null;
  const signedIn = (Array.isArray(sites) ? sites : []).map((x) => siteName(x && x.site));
  return {
    verdict, at: Number(run && run.at) || 0, test: !!(run && run.test), email,
    known: verdict.kind !== "signed_out" || !verdict.site || signedIn.some((s) => s && (s === verdict.site || s.endsWith("." + verdict.site) || verdict.site.endsWith("." + s))),
    tidy: (line) => values.reduce((t, v) => (v ? t.split(v).join("[hidden]") : t), line),
  };
}

/** Mate is told with the next message that its task is off, so it can say why when asked. */
export const pausedNote = (p) => "(Note from Mate's app, not the owner: your repeating task “" + p.name + "” failed several times in a row and was paused. The owner was told: " + p.line + " Don't turn it on again unless they ask.)";

/** The one message in the Mate's chat and the one notification. The chat's record says so too, for its row and for the Mate's next turn. */
export async function tellPaused(env, { uid, chat, paused }, { fetchFn = fetch, ctx = null, now = Date.now() } = {}) {
  const bucket = env.CODER_BUCKET;
  await updateJson(bucket, key(uid, chat, "events.json"), (ev) => [...(Array.isArray(ev) ? ev : []), { at: now, type: "text", text: paused.line }].slice(-MAX_EVENTS));
  let name = "Mate";
  const { value } = await updateJson(bucket, key(uid, chat, "meta.json"), (cur) => {
    if (!cur) return undefined;
    name = String(cur.name || "Mate");
    return { ...cur, last: paused.line.slice(0, 200), note: [cur.note, pausedNote(paused)].filter(Boolean).join("\n\n") };
  });
  const p = { kind: "decides", title: name.slice(0, 60), body: paused.line };
  await keepNews(bucket, uid, chat, [], [p], now).catch(() => {});
  const work = notifyOwner(env, uid, { ...p, chat }, { fetchFn, now }).catch((e) => console.log("task paused: not notified: " + String((e && e.message) || e).slice(0, 120)));
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(work); else await work;
  return value;
}
