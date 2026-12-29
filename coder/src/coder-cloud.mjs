// CODER'S CLOUD CHATS ON THE OWN HOST (2026-12-24): the Worker's side. An account has one machine for Coder (apart from its
// Gloopy's), with every cloud chat of Coder's in it, each in a folder of its own behind its own walls
// (container/coder-hub.mjs). Off unless everything it needs is set, and then only for the accounts on its list:
//
//   CODER_CLOUD_ON      "on"
//   CODER_CLOUD_USERS   emails, comma-separated; `everyone`: all who may use Coder; an empty list is nobody
//   GLOOPY_HOST_URL, GLOOPY_HOST_SECRET   the host, the same one as Gloopy's (host-cloud.mjs)
//
// With it off, every cloud chat says it is paused, as before. With it on, those accounts' scheduled tasks run too, and
// GitHub's news starts work in their chats (coder-ghcloud.mjs). Anything Cloudflare's own machines did stays stopped (`cloudPaused`).
//
// NO MACHINE NOW (the host is off, every machine is in use, or it is still starting): a typed message is kept in its chat's
// queue and the chat joins the account's line, coder/cloud-waiting/<uid>.json. Several of Coder's chats may work at once, so
// the whole line goes as soon as there is a machine; it moves at each of the host's ticks (gloopy-cloud.mjs hostTick).
//
// A DELETED CHAT'S FILES are deleted on the machine at once when it is awake. Asleep or away, what to delete is written down
// (coder/cloud-drop/<uid>__<chat>.json) and done at a tick; after an hour the machine is woken for it.
import { hostLink, waitingLine, flushChat, openTo, readJson, keysUnder, some } from "./host-cloud.mjs";
import { putJson } from "./coder-store.mjs";
import { runWatchedJobs, runBackgroundJobs } from "./coder-watch.mjs";
import { runCoderCrons } from "./coder-schedules.mjs";
import { runMentionJobs } from "./coder-mentions.mjs";
import { autofixLooks, dropOldOnce, reviewsAgain } from "./coder-ghcloud.mjs";
import { openToEmail } from "./coder-open.mjs";
import { GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";

export const CLOUD_WAITING = "coder/cloud-waiting/", CLOUD_DROP = "coder/cloud-drop/";
export const DROP_WAKE_MS = 60 * 60 * 1000;
const CHAT = /^[a-z0-9][a-z0-9-]{2,40}$/;

/** Why no message can start now, in words for the person. `place`: in the host's line. */
export function cloudWaitWords({ why, place = 0 } = {}) {
  const kept = "Your message is kept";
  return {
    offline: "The cloud can't be reached right now. " + kept + ", and goes out by itself when it is back.",
    full: "Every cloud computer is busy right now, so this chat is waiting for yours" + (place > 1 ? " (number " + place + " in line)" : "") + ". " + kept + ", and goes out by itself.",
    starting: "Your cloud computer is still starting. " + kept + ", and goes out as soon as it is ready.",
    chats: "Too many of your cloud chats are working at once. " + kept + ", and goes out when one of them is done.",
    disk: "There is no room for your cloud computer right now. " + kept + ", and goes out when there is.",
    accounts: "Every cloud computer is in use right now, so this chat is waiting for yours" + (place > 1 ? " (number " + place + " in line)" : "") + ". " + kept + ", and goes out by itself.",
    turn: "Others are waiting for a cloud computer too, so this chat waits for its next turn. " + kept + ", and goes out by itself.",
    back: "Your cloud computer was put away while you were gone and is on its way back, with everything on it. " + kept + ", and goes out in a few minutes.",
    "not-allowed": "Cloud chats aren't open to this account yet.",
  }[why] || "Your cloud computer could not be started. " + kept + ", and is tried again every minute.";
}
/** The first sentence alone, for something that can't wait. */
export const cloudShortWords = (w) => cloudWaitWords(w).split(". Your message")[0].replace(/\.$/, "") + ".";
export const DISK_FULL = "Your cloud computer's disk is full. Delete a cloud chat you no longer need, then send this again.";

/** The host as Coder's chats reach it, or null: the switch is off, or something it needs is missing. */
export function coderCloudOf(env, { fetchFn = fetch, now = Date.now } = {}) {
  if (!env || env.CODER_CLOUD_ON !== "on") return null;
  const link = hostLink(env, "coder", { fetchFn, now, shortWords: cloudShortWords });
  if (!link) return null;
  return {
    ...link,
    allowed: openTo(env.CODER_CLOUD_USERS, env),
    /** One chat's own service on the account's machine. */
    chat: (uid, id) => { if (!CHAT.test(String(id))) throw new Error("not a chat"); return link.box(uid, "/c/" + id); },
    /** A deleted chat's folder: { ok }, or { ok: false } when the machine is asleep or can't be reached (`wake`: woken for it). */
    async drop(uid, id, { wake = false } = {}) {
      if (!CHAT.test(String(id))) return { ok: true };
      const box = link.box(uid);
      if (wake) { const h = await box.fetch(new Request("http://coder/health")); if (!h.ok) return { ok: false }; }
      const r = await box.fetch(new Request("http://coder/drop", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat: id }) }));
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok === true) return { ok: true };
      // (An account that never had a machine has nothing on it.)
      return { ok: d.asleep === true && ((await link.status(uid)) || {}).state === "none" };
    },
  };
}

/** A deleted chat's folder goes now, or is written down for a tick (false). */
export async function dropCloudChat(bucket, cloud, uid, id, now = Date.now()) {
  const r = await cloud.drop(uid, id).catch(() => ({ ok: false }));
  if (!r.ok) await putJson(bucket, CLOUD_DROP + uid + "__" + id + ".json", { uid, id, at: now });
  return r.ok;
}

const line = waitingLine(CLOUD_WAITING, (id) => CHAT.test(id) && !GLOOPY_CHAT_ID.test(id));
export const readCloudLine = line.read, joinCloudLine = line.join, leaveCloudLine = line.leave;
/** THE LINE MOVES: every waiting chat, the first come first, until there is no machine. How many went out. */
export async function moveCloudLine(bucket, coder, user) {
  let sent = 0;
  for (const x of (await line.read(bucket, user.id)).sort((a, b) => a.at - b.at)) {
    const r = await flushChat(coder, user, x.id);
    if (r === "sent" || r === "none") await line.leave(bucket, user.id, x.id);
    if (r === "sent") sent++;
    if (r === "waiting") break;
  }
  return sent;
}

/**
 * CODER'S PART OF THE HOST'S TICK, once a minute: the files of deleted chats go, the jobs that ended are saved (tab open or
 * not), what background commands said is told, what waited goes out, the chats' own scheduled prompts and the cloud scheduled
 * tasks that are due run, watched pull requests are looked at, and the jobs written down (a task's run, a fix, a review, an
 * @coder comment) start or are told on GitHub. Only of accounts on the list; never a local chat or Gloopy.
 */
export async function coderTick(env, bucket, cloud, coder, now = Date.now(), { fetchFn = fetch, installToken } = {}) {
  const mine = (x) => !!x && typeof x.uid === "string" && openToEmail(env, x.email) && cloud.allowed({ email: x.email });
  const out = {};
  await some(await keysUnder(bucket, CLOUD_DROP), async ({ key }) => {
    const d = await readJson(bucket, key);
    if (!d || typeof d.uid !== "string" || !CHAT.test(String(d.id)) || (await cloud.drop(d.uid, d.id, { wake: now - Number(d.at) > DROP_WAKE_MS })).ok) await bucket.delete(key);
  });
  out.jobs = await runWatchedJobs(env, { coder, only: (job) => !GLOOPY_CHAT_ID.test(String(job.id)) && mine(job) }, now);
  out.background = await runBackgroundJobs(env, { coder, only: (x) => !GLOOPY_CHAT_ID.test(String(x && x.id)) && mine(x) }, now);
  let sent = 0;
  await some(await keysUnder(bucket, CLOUD_WAITING), async ({ key }) => { const d = await readJson(bucket, key); if (mine(d)) sent += await moveCloudLine(bucket, coder, { id: d.uid, email: d.email }); });
  out.sent = sent;
  out.prompts = await runCoderCrons(env, { coder, only: mine, cloud, fetchFn }, now);
  // (GITHUB'S JOBS, 2026-12-24. Each part by itself: GitHub away must not hold back the rest of the minute.)
  const gh = { coder, only: mine, cloud, fetchFn, installToken, allowed: (email) => openToEmail(env, email) && cloud.allowed({ email }) };
  const part = async (name, f) => { try { out[name] = await f(); } catch (e) { console.log("coder tick " + name + " failed: " + String((e && e.message) || e).slice(0, 200)); } };
  await part("looks", () => autofixLooks(env, gh, now));
  await part("github", () => runMentionJobs(env, gh, now));
  await part("reviews", () => reviewsAgain(env, gh, now));
  await dropOldOnce(bucket, now).catch(() => {});
  return out;
}
