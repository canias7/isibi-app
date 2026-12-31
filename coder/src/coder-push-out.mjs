// SIGNED OUT EVERYWHERE, AND NO NOTIFICATIONS EITHER (2026-12-31). Sign out ends every session of the account (src/coder-signin.mjs), so none of its
// devices gets its notifications any more: a phone or a browser it was signed in on went on showing them until Go Farther was opened there.
// The two switches (what to be told) stay; notifications are turned on again on a device after signing in there, as in the phone app.
import { changePush, dropPhone, readPush } from "./coder-push.mjs";
import { listOf } from "./team-one.mjs";
import { team } from "./team-ledger.mjs";
import { teamsOn } from "./team-config.mjs";

/** `uid`: the account whose sessions were just ended. Its devices are kept for Personal and for its place in a team, each by itself. */
export async function forgetDevices(env, uid) {
  const bucket = env && env.CODER_BUCKET;
  if (!bucket || !uid) return;
  const teams = teamsOn(env) ? (await listOf(bucket, uid)).teams.filter((id) => /^[0-9a-f]{12}$/.test(id)).slice(0, 50) : [];
  const places = await Promise.all(teams.map((id) => team(env, id, "card", { uid }).then((r) => r.place, () => "")));
  for (const at of [uid, ...places.filter(Boolean)]) {
    const { subs } = await readPush(env, bucket, at), had = new Set(subs.map((s) => s.endpoint));
    if (!had.size) continue;
    await changePush(env, bucket, at, (c) => ({ ...c, subs: c.subs.filter((s) => !had.has(s.endpoint)) }));
    for (const s of subs) if (s.native) await dropPhone(bucket, at, s.endpoint);
  }
}
