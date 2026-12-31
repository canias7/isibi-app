// AN INVITE TO A TEAM, BY EMAIL (2026-12-25). It goes out the way feedback emails do (Cloudflare's send_email binding FEEDBACK_EMAIL,
// from FEEDBACK_EMAIL_FROM; src/coder-feedback-mail.mjs). That way may only reach addresses the domain has checked: whatever cannot
// be sent is answered with "not sent", and the person who invited copies the link instead. (The sign-in codes are sent by the
// sign-in service itself, which has no way to send anything else.)
//
// The link's secret is after a "#", so it is in no server's log, and only the hash of it is kept (src/team-ledger.mjs).
import { mailAddress } from "./coder-feedback-mail.mjs";

const SEND_MS = 10_000;
export const inviteUrl = (env, teamId, secret) => String((env && env.APP_ORIGIN) || "https://gofarther.dev").replace(/\/+$/, "") + "/team-invite#" + teamId + "." + secret;
export const mailReady = (env) => !!(env && env.FEEDBACK_EMAIL && typeof env.FEEDBACK_EMAIL.send === "function" && mailAddress(env.FEEDBACK_EMAIL_FROM));
/** (Names come from people: one plain line each, so nothing in one can look like another part of the email or be a link.) */
const LINK = /https?:\/\/|www\./gi;
const line = (v) => { let t = String(v || "").replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " "); for (let was = ""; was !== t;) { was = t; t = t.replace(LINK, ""); } return t.replace(/\s+/g, " ").trim().slice(0, 60); };
export function inviteMail({ team, from, url, days }) {
  const t = line(team) || "a team", f = line(from) || "Somebody";
  return {
    subject: f + " invited you to " + t + " on Go Farther",
    text: f + " invited you to join the team “" + t + "” on Go Farther.\n\nOpen this link to see the invite and join:\n" + url + "\n\n" +
      "The link works once, only for the email address this was sent to, and for " + days + " days.\n\n" +
      "The team’s place is apart from your Personal place. What you make in the team stays with the team if you leave.\n\n" +
      "If you didn’t expect this, you can ignore it.\n",
  };
}
/** Somebody in the team ran out of use and asks for more. (The answer is given in the app, signed in: a link in an email says yes to nothing.) */
export function askMail({ team, name, url }) {
  const n = line(name) || "Somebody", t = line(team) || "your team";
  return { subject: n + " ran out in " + t, text: n + " has used all of their part of " + t + " and asks for more.\n\nPick a bigger seat, give more once, or let it wait until it starts again:\n" + url + "\n\nNothing is charged until you choose.\n" };
}
/** Somebody with an invite that holds no seat (one from before 2026-12-31) wanted to join, and no seat is empty. */
export function seatMail({ team, email, kind, url }) {
  const n = line(email) || "Somebody", t = line(team) || "your team";
  return { subject: n + " can’t join " + t + " yet", text: n + " opened your invite to " + t + ", but no " + kind + " seat is empty.\n\nAdd a seat, or take the invite back:\n" + url + "\n\nNothing is charged until you choose.\n" };
}
/** True when it went out. Never throws, and says nothing of whom it was for in the log. */
export async function sendInvite(env, to, mail) {
  if (!mailReady(env) || !mailAddress(to)) return false;
  let timer;
  try {
    await Promise.race([(async () => env.FEEDBACK_EMAIL.send({ to, from: { email: mailAddress(env.FEEDBACK_EMAIL_FROM), name: "Go Farther" }, ...mail }))(), new Promise((_, no) => { timer = setTimeout(() => no(new Error("slow")), SEND_MS); })]);
    return true;
  } catch (e) { console.log("team invite email: " + String((e && e.code) || "failed").replace(/[^\w ]/g, "").slice(0, 60)); return false; } finally { clearTimeout(timer); }
}
