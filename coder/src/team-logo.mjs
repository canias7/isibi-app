// A TEAM'S LOGO (2026-12-26): one small picture, put there by its admin (the setup screen after paying, and the team's Settings), seen by
// everybody in the team. Kept at coder/team-logo/<team>; the team's record says since when (0: none, its first letter is shown).
//   GET  /api/coder/team/<id>/logo        its bytes, for anybody in the team
//   POST /api/coder/team/<id>/logo        { pic: "data:image/…;base64,…" } a new one, or { pic: "" } none (admin)
import { sniffImage } from "./coder-profile.mjs";
import { team } from "./team-ledger.mjs";

export const LOGO_MAX = 200 * 1024;
const logoKey = (id) => "coder/team-logo/" + id;
function bytesIn(pic) {
  const m = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(pic || "").slice(0, Math.ceil((LOGO_MAX * 4) / 3) + 100));
  if (!m) return null;
  try { return Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)); } catch { return null; }
}
/** → { ok } or { error }. (`by` may: asked of the team before a byte is kept.) */
export async function setLogo(env, bucket, id, by, pic, now) {
  const b = pic ? bytesIn(pic) : null, type = b && b.length <= LOGO_MAX ? sniffImage(b) : "";
  if (pic && !type) return { error: "Use a JPEG, PNG or WebP picture of at most 200 KB." };
  const may = await team(env, id, "logo", { by, at: -1 }, now);
  if (!may.ok) return may;
  if (type) await bucket.put(logoKey(id), b, { httpMetadata: { contentType: type } }); else await dropLogo(bucket, id);
  return team(env, id, "logo", { by, at: type ? now : 0 }, now);
}
export const dropLogo = (bucket, id) => bucket.delete(logoKey(id));
export async function logoOut(bucket, id) {
  const o = await bucket.get(logoKey(id)), bytes = o ? await o.arrayBuffer() : null, type = bytes ? sniffImage(bytes) : "";
  return type ? new Response(bytes, { headers: { "content-type": type, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-disposition": "inline", "content-security-policy": "default-src 'none'" } }) : null;
}
