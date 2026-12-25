// WHO SOMEBODY IS IN A TEAM (2026-12-25): their name, their picture (a photo or a logo) and, if they like, what they do. It starts as
// a copy of their Personal one and is theirs to change from then on; neither ever changes the other. The place is an account of its
// own (team-place.mjs), so it is kept, checked and shown to its person by the same code as any account's (coder-profile.mjs); the team's
// record keeps the name, what they do and when the picture was put there, for everybody else in the team.
//
//   GET, POST /api/coder/profile, …/photo   in the team's place: their own ({ name, does })
//   GET  /api/coder/team/<id>/photo?uid=    a teammate's picture, for anybody in the team
//   POST /api/coder/team/<id>/clear         { uid, what: "name" | "photo" } the Owner or an Admin takes away one that isn't fine (they can't put another)
import { profileRoute, meKey, photoKey, sniffImage } from "./coder-profile.mjs";
import { team } from "./team-ledger.mjs";
import { memberNow } from "./team-place.mjs";
import { getJson, putJson } from "./coder-store.mjs";

/** The Personal name and picture copied to a place that has none yet: { name, pic } (`pic`: when the picture was put there, 0 for none). */
export async function startProfile(bucket, uid, place, given = "") {
  const [me, there] = await Promise.all([getJson(bucket, meKey(uid), null).catch(() => null), getJson(bucket, meKey(place), null).catch(() => null)]);
  if (there) return { name: String(there.name || given).slice(0, 60), pic: Number(there.photoAt) || 0 };
  const photo = me && me.photoAt ? await bucket.get(photoKey(uid)) : null, bytes = photo ? await photo.arrayBuffer() : null, type = bytes ? sniffImage(bytes) : "";
  const out = { name: String((me && me.name) || given || "").slice(0, 60), pic: type ? Date.now() : 0 };
  if (type) await bucket.put(photoKey(place), bytes, { httpMetadata: { contentType: type } });
  await putJson(bucket, meKey(place), { ...(out.name ? { name: out.name } : {}), ...(out.pic ? { photoAt: out.pic } : {}) });
  return out;
}
/** Their own, asked for or changed in the team's place: what any account's Profile does, told to the team too. */
export async function profileInPlace(env, request, bucket, person, parts) {
  const post = request.method === "POST" && parts.length === 1, b = post ? await request.clone().json().catch(() => null) : null;
  const r = await profileRoute(request, bucket, person.place, parts);
  if (!r.ok || (request.method === "GET" && parts.length > 1)) return r;
  const me = await r.json();
  const does = request.method === "GET" ? await cardOf(env, person.team, person.uid) : await team(env, person.team, "profile", { uid: person.uid, name: me.name, pic: me.photoAt, ...(b && b.does !== undefined ? { does: b.does } : {}) });
  return Response.json({ ...me, does: (does && does.does) || "" }, { headers: { "cache-control": "no-store" } });
}
const cardOf = async (env, id, uid) => (await team(env, id, "card", { uid })).card || null;

/**
 * A TEAMMATE, FOR SOMEBODY IN THE TEAM: { uid, name, role, does, pic, here }, or null when nobody of that id was ever in it. `by` must be
 * in the team now (memberNow throws a PlaceStop if not); `here` is false for somebody who left. Their picture: /api/coder/team/<id>/photo?uid=.
 */
export async function teammate(env, teamId, by, uid, how = null) { await memberNow(env, teamId, { uid: by }, how); return cardOf(env, teamId, uid); }
/** All of them who are in it now. */
export async function teammates(env, teamId, by, how = null) { await memberNow(env, teamId, { uid: by }, how); return (await team(env, teamId, "cards")).cards; }

/** The picture's bytes for a teammate (the asker was checked: team-routes.mjs). */
export async function photoOut(env, bucket, id, uid) {
  const { place, card } = await team(env, id, "card", { uid }), o = card && card.pic ? await bucket.get(photoKey(place)) : null, bytes = o ? await o.arrayBuffer() : null, type = bytes ? sniffImage(bytes) : "";
  if (!type) return null;
  return new Response(bytes, { status: 200, headers: { "content-type": type, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-disposition": "inline", "content-security-policy": "default-src 'none'" } });
}
/** One that isn't fine, taken away. → the team's answer */
export async function clearProfile(env, bucket, id, { by, uid, what }, now) {
  const r = await team(env, id, "clear", { by, uid, what }, now);
  if (!r.ok) return r;
  const me = (await getJson(bucket, meKey(r.place), null)) || {};
  if (what === "photo") { delete me.photoAt; await bucket.delete(photoKey(r.place)); } else delete me.name;
  await putJson(bucket, meKey(r.place), me);
  return r;
}
