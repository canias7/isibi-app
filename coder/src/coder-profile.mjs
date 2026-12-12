// THE PROFILE'S OWN NAME AND PHOTO (owner, 2026-12-12: "Change photo" and "Edit name" on Settings > Profile).
// Kept per account in the bucket, under the signed-in user's own prefix; only that user reads or changes them (the route
// sits after the sign-in and CODER_USERS checks in coder-routes.mjs). Sign-in itself is untouched: the name here only
// overrides the name sign-in gave, for display.
//
//   GET    /api/coder/profile          → { ok, name, photo: bool, photoAt }
//   POST   /api/coder/profile          { name }  ("" or null clears it: the sign-in name shows again)
//   GET    /api/coder/profile/photo    the photo's bytes, with its type, private cache
//   POST   /api/coder/profile/photo    the photo's bytes (image/jpeg, image/png or image/webp, 200 KB at most)
//   DELETE /api/coder/profile/photo    removes it (the letter shows again)

export const PROFILE_NAME_MAX = 40;
export const PHOTO_MAX = 200 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const meKey = (uid) => "coder/" + uid + "/me.json";
export const photoKey = (uid) => "coder/" + uid + "/me-photo";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** A display name, checked: `{ name }` (trimmed; "" clears) or `{ error }`. */
export function checkName(v) {
  if (v === null || v === undefined) return { name: "" };
  if (typeof v !== "string") return { error: "The name must be text." };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v)) return { error: "The name can't have line breaks or control characters." };
  const name = v.trim();
  if ([...name].length > PROFILE_NAME_MAX) return { error: "The name can be " + PROFILE_NAME_MAX + " characters at most." };
  return { name };
}

/** What the bytes really are, by their first bytes (magic numbers): one of PHOTO_TYPES, or "". */
export function sniffImage(b) {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  if (u.length >= 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return "image/jpeg";
  if (u.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => u[i] === x)) return "image/png";
  if (u.length >= 12 && String.fromCharCode(...u.slice(0, 4)) === "RIFF" && String.fromCharCode(...u.slice(8, 12)) === "WEBP") return "image/webp";
  return "";
}

async function readMe(bucket, uid) {
  const o = await bucket.get(meKey(uid));
  if (!o) return {};
  try { const v = JSON.parse(await o.text()); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
const writeMe = (bucket, uid, me) => bucket.put(meKey(uid), JSON.stringify(me), { httpMetadata: { contentType: "application/json" } });
const shown = (me) => ({ ok: true, name: typeof me.name === "string" ? me.name : "", photo: !!me.photoAt, photoAt: Number(me.photoAt) || 0 });

export async function profileRoute(request, bucket, uid, parts) {
  const m = request.method;
  if (parts.length === 1) {
    if (m === "GET") return json(shown(await readMe(bucket, uid)));
    if (m !== "POST") return json({ error: "method" }, 405);
    let body; try { body = await request.json(); } catch { return json({ error: "Send the name as JSON." }, 400); }
    const c = checkName(body && body.name);
    if (c.error) return json({ error: c.error }, 400);
    const me = await readMe(bucket, uid);
    if (c.name) me.name = c.name; else delete me.name;
    await writeMe(bucket, uid, me);
    return json(shown(me));
  }
  if (parts.length !== 2 || parts[1] !== "photo") return json({ error: "not found" }, 404);
  if (m === "GET") {
    const me = await readMe(bucket, uid);
    const o = me.photoAt ? await bucket.get(photoKey(uid)) : null;
    if (!o) return json({ error: "No photo." }, 404);
    const bytes = await o.arrayBuffer();
    const type = sniffImage(bytes);
    if (!type) return json({ error: "No photo." }, 404);
    return new Response(bytes, { status: 200, headers: { "content-type": type, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-disposition": "inline", "content-security-policy": "default-src 'none'" } });
  }
  if (m === "DELETE") {
    await bucket.delete(photoKey(uid));
    const me = await readMe(bucket, uid);
    delete me.photoAt;
    await writeMe(bucket, uid, me);
    return json(shown(me));
  }
  if (m !== "POST") return json({ error: "method" }, 405);
  const said = String(request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!PHOTO_TYPES.includes(said)) return json({ error: "The photo must be a JPEG, PNG or WebP picture." }, 415);
  const len = Number(request.headers.get("content-length"));
  if (len > PHOTO_MAX) return json({ error: "The photo is too big: 200 KB at most." }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) return json({ error: "The photo is empty." }, 400);
  if (bytes.length > PHOTO_MAX) return json({ error: "The photo is too big: 200 KB at most." }, 413);
  if (sniffImage(bytes) !== said) return json({ error: "That file isn't the picture it says it is." }, 415);
  await bucket.put(photoKey(uid), bytes, { httpMetadata: { contentType: said } });
  const me = await readMe(bucket, uid);
  me.photoAt = Date.now();
  await writeMe(bucket, uid, me);
  return json(shown(me));
}
