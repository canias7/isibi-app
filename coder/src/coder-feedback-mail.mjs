/**
 * AN EMAIL TO CODER'S MAKERS FOR A SENT REPORT (the owner, 2026-12-22): before, a report was only kept (coder-feedback/<receipt>.json)
 * and nobody was told. The email goes through Cloudflare's own `send_email` binding (Email Service), after the person has their answer
 * (waitUntil), so a slow or failed email changes nothing for them: the report is already kept, marked `emailed: false`.
 *
 * SET UP ONLY WHEN ALL THREE ARE THERE: the binding FEEDBACK_EMAIL (feedback-mail-config.mjs adds it at a live deploy) and the two
 * Worker secrets FEEDBACK_EMAIL_TO and FEEDBACK_EMAIL_FROM. The addresses are never in the repository, a log or a report's record.
 *
 * LIMITS, by the UTC day: REPORTS_PER_ACCOUNT and REPORTS_PER_DAY emails, then one "more reports are waiting" email. Counted at
 * coder/<uid>/feedback-mail.json (deleted with the account) and coder/feedback-mail.json (numbers only, nobody named).
 */
import { hideKeys } from "../container/coder-hidekeys.mjs";
import { updateJson, getJson } from "./coder-store.mjs";

export const REPORTS_PER_ACCOUNT = 3;
export const REPORTS_PER_DAY = 10;
export const SEND_TIMEOUT_MS = 15_000;
const SUBJECT_TITLE_MAX = 150;
const TOTAL_KEY = "coder/feedback-mail.json";
const accountKey = (uid) => "coder/" + uid + "/feedback-mail.json";

/** One plain address, nothing around it: no name, no list, no line break. */
const ADDRESS = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9](?:[a-z0-9.-]{0,250}[a-z0-9])?\.[a-z]{2,63}$/i;
export const mailAddress = (v) => { const s = String(v || "").trim(); return ADDRESS.test(s) ? s : ""; };
/** The binding and both addresses, or null when any of them is missing or is not an address. */
export function mailSetup(env) {
  const to = mailAddress(env && env.FEEDBACK_EMAIL_TO), from = mailAddress(env && env.FEEDBACK_EMAIL_FROM), binding = env && env.FEEDBACK_EMAIL;
  return to && from && binding && typeof binding.send === "function" ? { to, from, binding } : null;
}

// (Control characters, the Unicode line breaks and the marks that turn text around: a space, so nothing in a title can start a new
// header or show an address backwards. Then keys are hidden again, in case one only shows once those are gone.)
const ODD = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g;
const cut = (s, n) => { const c = Array.from(s); return c.length > n ? c.slice(0, n - 1).join("") + "…" : s; };
const line = (v, n) => cut(hideKeys(String(v === undefined || v === null ? "" : v).toWellFormed().replace(ODD, " ").replace(/\s+/g, " ").trim()).text, n);
const block = (v, n) => cut(hideKeys(String(v || "").toWellFormed().replace(/\r\n?|[\u2028\u2029]/g, "\n").split("\n").map((l) => l.replace(ODD, " ")).join("\n").trim()).text, n);

/** The email for one kept report: { subject, text }. The conversation is only mentioned, never in it. */
export function reportMail(rec) {
  const e = (rec && rec.env) || {}, t = rec && rec.transcript;
  const rows = [
    ["Title", line(rec.title, 200)],
    ["Area", line(rec.area, 80) || "(none)"],
    // (Set in, so a line typed in the details can't pass for one of the lines below.)
    ["Details", "\n" + block(rec.details, 8000).split("\n").map((l) => "    " + l).join("\n") + "\n"],
    ["App version", line(e.version, 120) || "(unknown)"],
    ["System", line(e.os, 200) || "(unknown)"],
    ["Model", line(e.model, 80) || "(unknown)"],
    ["Account id", line(rec.uid, 80)],
    ["Time", new Date(Number(rec.at) || 0).toISOString()],
    ["Receipt", line(rec.receipt, 80)],
    ["Conversation", Array.isArray(t) && t.length ? "added; it is kept with the report, not in this email" : rec.transcriptDropped ? "asked for, but too big to keep" : "not added"],
  ];
  return { subject: "New Coder feedback: " + line(rec.title, SUBJECT_TITLE_MAX), text: rows.map(([k, v]) => k + ": " + v).join("\n") + "\n" };
}
/** The one email of a day whose limit was reached. */
export const waitingMail = () => ({
  subject: "New Coder feedback: more reports are waiting",
  text: "More feedback reports came in today than are emailed (" + REPORTS_PER_ACCOUNT + " from one account, " + REPORTS_PER_DAY + " in all).\n\n" +
    "They are kept with the others, in Coder's storage under coder-feedback/, marked \"emailed\": false. This is the only email about them today; the count starts again at midnight UTC.\n",
});

const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
const today = (v, day) => (v && typeof v === "object" && !Array.isArray(v) && v.day === day ? v : { day, n: 0 });
/** Takes one place in a counter → whether there was one. */
async function take(bucket, key, day, max) {
  let got = false;
  await updateJson(bucket, key, (v) => { const c = today(v, day); got = (Number(c.n) || 0) < max; return got ? { ...c, n: (Number(c.n) || 0) + 1 } : undefined; }, { fallback: {}, tries: 12 });
  return got;
}
/** Gives a place back when the email surely did not go, so a wrong set-up doesn't use up the day. */
const giveBack = (bucket, key, day) => updateJson(bucket, key, (v) => { const c = today(v, day); return Number(c.n) > 0 ? { ...c, n: c.n - 1 } : undefined; }, { fallback: {}, tries: 12 }).catch(() => {});
async function takeWaiting(bucket, day) {
  let got = false;
  await updateJson(bucket, TOTAL_KEY, (v) => { const c = today(v, day); got = c.waiting !== true; return got ? { ...c, waiting: true } : undefined; }, { fallback: {}, tries: 12 });
  return got;
}
const dropWaiting = (bucket, day) => updateJson(bucket, TOTAL_KEY, (v) => { const c = today(v, day); return c.waiting ? { ...c, waiting: false } : undefined; }, { fallback: {}, tries: 12 }).catch(() => {});

/** Sent within the time, or thrown: `code` is the service's own (never its message, which can hold an address). */
async function send(setup, mail, ms, name = "Coder feedback") {
  let timer;
  try {
    await Promise.race([
      (async () => setup.binding.send({ to: setup.to, from: { email: setup.from, name }, ...mail }))(),
      new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error("slow"), { code: "no answer in time", slow: true })), ms); }),
    ]);
  } catch (e) {
    const c = e && e.code;
    throw Object.assign(new Error("not sent"), { why: typeof c === "string" && /^[\w ]{1,60}$/.test(c) ? c : "failed", slow: !!(e && e.slow) });
  } finally { clearTimeout(timer); }
}

/** The same way for another email to Coder's makers (host-away.mjs). */
export const sendWithin = (setup, mail, { ms = SEND_TIMEOUT_MS, name } = {}) => send(setup, mail, ms, name);

/**
 * Tells Coder's makers about a report that is already kept. Never throws. → "sent", "not set up", "over the limit" or "failed".
 * The record then says `emailed: true`, or keeps `emailed: false` with why in `emailWhy`; one that is gone (its account was deleted
 * meanwhile) is not written back.
 */
export async function mailReport(env, bucket, receipt, { now = Date.now(), timeoutMs = SEND_TIMEOUT_MS } = {}) {
  const setup = mailSetup(env);
  if (!setup) return "not set up";
  const key = "coder-feedback/" + receipt + ".json", day = dayOf(now);
  const mark = (change) => updateJson(bucket, key, (v, found) => (found && v && typeof v === "object" ? { ...v, ...change } : undefined));
  try {
    const rec = await getJson(bucket, key, null);
    if (!rec) return "failed";
    const mine = accountKey(rec.uid);
    const room = await take(bucket, mine, day, REPORTS_PER_ACCOUNT) && await take(bucket, TOTAL_KEY, day, REPORTS_PER_DAY);
    if (!room) {
      await mark({ emailWhy: "over the day's limit" });
      if (await takeWaiting(bucket, day)) {
        try { await send(setup, waitingMail(), timeoutMs); } catch (e) { if (!e.slow) await dropWaiting(bucket, day); throw e; }
      }
      return "over the limit";
    }
    try { await send(setup, reportMail(rec), timeoutMs); }
    catch (e) {
      if (!e.slow) { await giveBack(bucket, mine, day); await giveBack(bucket, TOTAL_KEY, day); }
      await mark({ emailWhy: e.why });
      throw e;
    }
    await mark({ emailed: true });
    return "sent";
  } catch (e) {
    console.log("coder: feedback email " + receipt + ": " + String((e && (e.why || e.name)) || "failed").slice(0, 80));
    return "failed";
  }
}
