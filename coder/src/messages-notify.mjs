// WHO IS TOLD OF A MESSAGE, AND WHEN NOT (2026-12-25): the quiet hours, and the push to somebody's devices. Whoever has the page in front
// of them needs none; the desktop app shows its own from the open line (public/messages.js), as a browser's push does for the rest.
import { sendNative } from "./coder-push-native.mjs";
import { readPush, changePush, vapidKeys, sendPush } from "./coder-push.mjs";
import { accountBlocked } from "./coder-account-scope.mjs";

export const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Do not disturb: { on, from, to, tz }, the hours by that person's own clock. */
export function cleanQuiet(q) {
  const x = q && typeof q === "object" ? q : {}, tz = String(x.tz || "").slice(0, 60);
  let ok = "UTC"; try { if (tz) { new Intl.DateTimeFormat("en", { timeZone: tz }); ok = tz; } } catch { /* no such place */ }
  return { on: x.on === true, from: HM.test(x.from) ? x.from : "20:00", to: HM.test(x.to) ? x.to : "08:00", tz: ok };
}
export function quietNow(q, now) {
  const c = cleanQuiet(q);
  if (!c.on || c.from === c.to) return false;
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: c.tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  return c.from < c.to ? t >= c.from && t < c.to : t >= c.from || t < c.to;
}
/** To every device of these people, each once: the ones they turned notifications on for, in their own account or in the team's place. */
export async function pushTo(env, people, data, { fetchFn = fetch } = {}) {
  const bucket = env.CODER_BUCKET, msg = { title: String(data.title).slice(0, 120), body: String(data.body || "").replace(/\s+/g, " ").trim().slice(0, 240), tag: data.tag, url: data.url };
  let vapid = null, sent = 0;
  for (let i = 0; i < people.length; i += 10) await Promise.all(people.slice(i, i + 10).map(async (p) => {
    // (Somebody whose account is blocked is still in the team, and reads nothing: not on a phone either. When it can't be told, nothing goes out.)
    if (await accountBlocked(env, p.uid).catch(() => true)) return;
    const done = new Set();
    for (const uid of [p.uid, p.place]) for (const s of (await readPush(env, bucket, uid)).subs) {
      if (done.has(s.endpoint)) continue;
      done.add(s.endpoint);
      // (A phone's app: through Apple or Google.)
      if (s.native) {
        const r = await sendNative(env, s, msg, { fetchFn, urgent: true }).catch(() => null);
        if (r && r.ok) sent++; else if (r && r.gone) await changePush(env, bucket, uid, (c) => ({ ...c, subs: c.subs.filter((y) => y.endpoint !== s.endpoint) }));
        continue;
      }
      vapid = vapid || (await vapidKeys(env, bucket));
      const r = await sendPush(s, msg, vapid, { fetchFn, urgency: "high" }).catch(() => null);
      if (r && r.ok) sent++;
      else if (r && (r.status === 404 || r.status === 410)) await changePush(env, bucket, uid, (c) => ({ ...c, subs: c.subs.filter((y) => y.endpoint !== s.endpoint) }));
    }
  }));
  return sent;
}
