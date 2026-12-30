// WHAT RUNS BY ITSELF IN A TEAM'S PLACE, PUT AWAY AND BACK (2026-12-30). A place that shuts starts nothing any more: its waiting lines and what
// was due are taken off the clock (`putAway`). What was only on the clock was never put back, so a schedule or an alert stood as on, with its next
// time, and never ran again. Now a team brought back goes on where it was (`goesOn`), and somebody invited again finds what they had set up turned
// off, to turn on themselves (`restsHere`): their sign-ins are gone, and nothing starts by itself that they may not remember.
import { getJson, putJson } from "./coder-store.mjs";
import { restAlerts, wakeAlerts } from "./alerts-db.mjs";
import { whereMates, pauseWatches } from "./gloopy-watches.mjs";
import { whereCoder, turnAlertsOff } from "./coder-alerts.mjs";
import { skipMissed as missedByMates, pauseEach } from "./gloopy-schedules.mjs";
import { skipMissed as missedByCoder, turnTasksOff } from "./coder-schedules.mjs";

/** What would start by itself in a place nobody may use: its waiting lines and what is due. (The schedules themselves stay in it.) */
const DUE = ["gloopy-due", "gloopy-waiting", "gloopy-watch", "cloud-waiting", "trigger-due", "cron-due", "page-wakes", "autofix-watch"];
const awayKey = (place) => "coder/" + place + "/put-away.json";
const said = (what) => (e) => console.log("team " + what + ": " + String((e && e.message) || e).slice(0, 120));

/** `keep`: what is taken off the clock is written down first, for `goesOn`. */
export async function putAway(env, bucket, place, { keep = false } = {}) {
  // (Its alerts, in their database. Not reached just now: the clock itself leaves a shut place alone, alerts-clock.mjs.)
  await restAlerts(env, place).catch(said("alerts"));
  const keys = [], kept = {};
  for (const d of DUE) { let cursor; do { const page = await bucket.list({ prefix: "coder/" + d + "/", cursor }); for (const x of page.objects || []) if (x.key.includes(place)) keys.push(x.key); cursor = page.truncated ? page.cursor : undefined; } while (cursor); }
  if (keep) { for (const k of keys) { const v = await getJson(bucket, k, null); if (v) kept[k] = v; } if (Object.keys(kept).length) await putJson(bucket, awayKey(place), kept); }
  for (const k of keys) await bucket.delete(k).catch(() => {});
}
/** The team is there again: all of it goes on, and what came due meanwhile does not all start at once. */
export async function goesOn(env, bucket, place, now = Date.now()) {
  for (const [k, v] of Object.entries((await getJson(bucket, awayKey(place), null)) || {})) await putJson(bucket, k, v);
  await bucket.delete(awayKey(place));
  await missedByMates(bucket, place, now, "The team was deleted").catch(said("schedules"));
  await missedByCoder(bucket, place, now, "The team was deleted").catch(said("tasks"));
  await wakeAlerts(env, place, { mates: whereMates, coder: whereCoder }).catch(said("alerts"));
}
/** Somebody is back in the place they had: what they had running is turned off, and each can be turned on again. */
export async function restsHere(env, bucket, place, email, now = Date.now()) {
  await bucket.delete(awayKey(place));
  await pauseEach(bucket, place, email, now).catch(said("schedules"));
  await turnTasksOff(bucket, place, email, now).catch(said("tasks"));
  await pauseWatches(env, place, email, now).catch(said("alerts"));
  await turnAlertsOff(env, place, email, now).catch(said("alerts"));
  await wakeAlerts(env, place, { mates: whereMates, coder: whereCoder }).catch(said("alerts")); // (GitHub's news finds them again, once they are on)
}
