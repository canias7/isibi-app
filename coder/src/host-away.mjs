/**
 * THE COMPUTER THAT RUNS THE CLOUD IS OFF: ONE EMAIL TO CODER'S MAKERS (2026-12-29), and one when it is back. Without it nobody was told: the
 * people see it in their chats, and the program that could say so is on the computer that is off. Looked at each minute by the
 * Worker's own timer (worker.js `scheduled`), from the time of that computer's last tick (gloopy-cloud.mjs TICK_KEY).
 *
 * NOTHING AT ALL, not one read, unless the cloud is linked and the feedback email is set up (coder-feedback-mail.mjs mailSetup): it goes the same
 * way to the same address. A restart or a short drop of the line says nothing (AWAY_MS), and there are at most MAILS_A_DAY.
 */
import { mailSetup, sendWithin } from "./coder-feedback-mail.mjs";
import { getJson, updateJson } from "./coder-store.mjs";
import { gloopyCloudOf, TICK_KEY } from "./gloopy-cloud.mjs";
import { coderCloudOf } from "./coder-cloud.mjs";

export const AWAY_KEY = "coder/gloopy-host/away.json", AWAY_MS = 15 * 60_000, HERE_MS = 3 * 60_000, MAILS_A_DAY = 6;
const span = (ms) => { const m = Math.round(ms / 60_000); return m < 90 ? m + " minutes" : m < 48 * 60 ? Math.round(m / 60) + " hours" : Math.round(m / 1440) + " days"; };
const when = (at) => new Date(at).toISOString().slice(0, 16).replace("T", " ") + " UTC";
export const awayMail = (last, now) => ({ subject: "The cloud is off: its computer does not answer", text: "The computer that runs the cloud chats and the Mates was last heard " + span(now - last) + " ago (" + when(last) + ").\n\n" +
  "People can still open the app and read their chats. Their messages are kept and go out by themselves when it is back, and what was scheduled runs once then.\n\n" +
  "What to look at, in this order: is the PC on, is somebody signed in to Windows on it, is its internet up. Then open Ubuntu on it and type: sudo gloopy-host health\n\nThis is the only email about it until it is back.\n" });
export const hereMail = (last, now) => ({ subject: "The cloud is back", text: "The computer that runs the cloud answers again. It was away for about " + span(now - last) + ", from " + when(last) + ".\n\nWhat waited goes out by itself. To see how it is, type on it: sudo gloopy-host health\n" });

/** → "away" or "back" when an email went, else "". Never throws for a failed email: it is tried again a minute later. */
export async function hostAwayMinute(env, { now = Date.now(), timeoutMs } = {}) {
  if (!env || env.CODER_ON !== "on" || !env.CODER_BUCKET) return "";
  const setup = mailSetup(env);
  if (!setup || !(gloopyCloudOf(env) || coderCloudOf(env))) return "";
  const bucket = env.CODER_BUCKET, last = Number(((await getJson(bucket, TICK_KEY, null)) || {}).at) || 0;
  if (!last) return "";
  const away = now - last > AWAY_MS, here = now - last < HERE_MS;
  if (!away && !here) return "";
  const was = await getJson(bucket, AWAY_KEY, null), told = Number(was && was.told) || 0, day = new Date(now).toISOString().slice(0, 10);
  if (away ? told === last : !told) return "";
  // (Taken first, over the record as it is: two timers at once send one.)
  let mail = null, before = null;
  await updateJson(bucket, AWAY_KEY, (v) => {
    const cur = v && typeof v === "object" ? v : {}, t = Number(cur.told) || 0, n = cur.day === day ? Number(cur.n) || 0 : 0;
    mail = null; before = cur;
    if (away ? t === last : !t) return undefined;
    if (n >= MAILS_A_DAY) return undefined;
    mail = away ? awayMail(last, now) : hereMail(t, now);
    return { told: away ? last : 0, day, n: n + 1 };
  }, { fallback: {} });
  if (!mail) return "";
  try { await sendWithin(setup, mail, { ms: timeoutMs, name: "Coder cloud" }); return away ? "away" : "back"; }
  catch (e) {
    console.log("coder: the email about the cloud's computer: " + String((e && e.why) || "failed").slice(0, 80));
    // (Surely not sent: put back, so the next minute tries again. One that only took too long may have gone.)
    if (!(e && e.slow)) await updateJson(bucket, AWAY_KEY, (v) => (v && v.day === day ? { ...v, told: Number(before.told) || 0, n: Math.max(0, (Number(v.n) || 1) - 1) } : undefined), { fallback: {} }).catch(() => {});
    return "";
  }
}
