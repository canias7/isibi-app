// THE VOICE VIEW'S PROFILE (owner, 2026-12-19, voice first stage 3; approved mock-up prof-23): the Profile icon at the end of
// the voice view's menu shows the picture, name and email, and changes the name and the photo. It works with the app's own
// sign-in (account.js, stage 2), so it works while Coder is closed; Coder's Settings > Profile is gone from the desktop app
// (the website keeps it). Signing out is the app's (account.js signOut).
//   GET    /api/coder/profile          { ok, name, photo, photoAt }
//   POST   /api/coder/profile          { name } → { ok, name }
//   GET    /api/coder/profile/photo    the photo's bytes
//   POST   /api/coder/profile/photo    the photo's bytes → { ok, photoAt }
//   DELETE /api/coder/profile/photo    → { ok }
// The picture is made small here first, as the page's profile.js does: the middle square, 256×256, JPEG, under 60 KB.
// No Electron in this file: the account, fetch and nativeImage are handed in, so the tests run it.
"use strict";

const PLAN = "Free while testing";
const NAME_MAX = 40;
const SIZE = 256, PHOTO_MAX = 60 * 1024, IN_MAX = 8 * 1024 * 1024;
const QUALITIES = [86, 76, 64, 50, 36];
const NET = "Coder could not be reached. Check your connection.";
const TYPES = /^image\/(jpeg|png|webp)$/;

/** The name as the page checks it: no line breaks or control characters, 40 characters at most ('' goes back to the sign-in name). */
function checkName(s) {
  const name = String(s == null ? "" : s).trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(name)) return { error: "The name can't have line breaks or control characters." };
  if ([...name].length > NAME_MAX) return { error: "The name can be 40 characters at most." };
  return { name };
}

/**
 * A picture made small: the middle square, 256×256, JPEG under 60 KB. `img` is Electron's nativeImage made from the bytes.
 * → { jpeg: Buffer } or { error }.
 */
function shrink(img) {
  if (!img || (typeof img.isEmpty === "function" && img.isEmpty())) return { error: "That picture couldn't be read. Try a JPEG or PNG." };
  const { width: w, height: h } = img.getSize();
  if (!w || !h) return { error: "That picture couldn't be read. Try a JPEG or PNG." };
  const side = Math.min(w, h);
  const sq = img.crop({ x: Math.floor((w - side) / 2), y: Math.floor((h - side) / 2), width: side, height: side }).resize({ width: SIZE, height: SIZE, quality: "best" });
  for (const q of QUALITIES) { const b = sq.toJPEG(q); if (b && b.length && b.length <= PHOTO_MAX) return { jpeg: b }; }
  return { error: "That picture is too detailed to make small. Try another." };
}

/**
 * makeProfile({ account, server, fetchFn, nativeImage }):
 *   account      account.js's (signedIn, view, call, accessToken, pageSession, loadName)
 *   server       "https://gofarther.dev" (no trailing slash)
 *   fetchFn      fetch
 *   nativeImage  Electron's (createFromBuffer)
 * → { get(), setName(name), setPhoto({ data, type }), removePhoto() }, each → a plain answer, never a token.
 */
function makeProfile({ account, server, fetchFn, nativeImage }) {
  const base = String(server || "").replace(/\/+$/, "");
  let photo = { at: 0, url: "" }; // (the photo kept, by its photoAt)
  const signedOut = () => ({ error: "Sign in first.", signin: true });
  /** A call with the app's session that isn't JSON both ways (the photo's bytes). */
  async function raw(path, { method = "GET", body, type } = {}) {
    const tok = await account.accessToken();
    const ps = account.pageSession();
    if (!tok || !ps) return null;
    try { return await fetchFn(base + path, { method, headers: { authorization: "Bearer " + tok, "x-coder-proof": ps.proof || "", ...(type ? { "content-type": type } : {}) }, ...(body ? { body } : {}) }); } catch { return null; }
  }
  function view(name, url) {
    const v = account.view() || {};
    const email = String(v.email || "");
    const n = String(name || v.name || email.split("@")[0] || email);
    return { name: n, email, photo: url || "", letter: ((n || email)[0] || "?").toUpperCase(), plan: PLAN };
  }
  async function get() {
    if (!account.signedIn()) return signedOut();
    const d = await account.call("/api/coder/profile", null, { method: "GET" });
    if (!d || d.error) return { error: (d && d.error) || NET };
    if (!d.photo) photo = { at: 0, url: "" };
    else if (d.photoAt !== photo.at || !photo.url) {
      const r = await raw("/api/coder/profile/photo");
      if (r && r.ok) {
        const t = String((r.headers && r.headers.get && r.headers.get("content-type")) || "image/jpeg").split(";")[0].trim();
        const buf = Buffer.from(await r.arrayBuffer());
        if (TYPES.test(t) && buf.length) photo = { at: d.photoAt, url: "data:" + t + ";base64," + buf.toString("base64") };
      }
    }
    return view(d.name, photo.url);
  }
  async function setName(s) {
    if (!account.signedIn()) return signedOut();
    const c = checkName(s);
    if (c.error) return { ok: false, error: c.error };
    const d = await account.call("/api/coder/profile", { name: c.name });
    if (!d || d.error || !d.ok) return { ok: false, error: (d && d.error) || "The name could not be saved." };
    if (typeof account.loadName === "function") account.loadName().catch(() => {}); // (the greeting's name too)
    return { ok: true, ...view(d.name, photo.url) };
  }
  async function setPhoto(o) {
    if (!account.signedIn()) return signedOut();
    const type = String((o && o.type) || ""), data = String((o && o.data) || "");
    if (!TYPES.test(type) || !data || !/^[A-Za-z0-9+/=]+$/.test(data)) return { ok: false, error: "Pick a picture (JPEG, PNG or WebP)." };
    const buf = Buffer.from(data, "base64");
    if (!buf.length || buf.length > IN_MAX) return { ok: false, error: "Pick a picture (JPEG, PNG or WebP), 8 MB at most." };
    let img = null;
    try { img = nativeImage.createFromBuffer(buf); } catch { img = null; }
    const s = shrink(img);
    if (s.error) return { ok: false, error: s.error };
    const r = await raw("/api/coder/profile/photo", { method: "POST", body: s.jpeg, type: "image/jpeg" });
    const d = r ? await r.json().catch(() => ({})) : null;
    if (!r || !r.ok || !d || !d.ok) return { ok: false, error: (d && d.error) || (r ? "The photo could not be saved." : NET) };
    photo = { at: d.photoAt, url: "data:image/jpeg;base64," + s.jpeg.toString("base64") };
    return { ok: true, ...view(await nameNow(), photo.url) };
  }
  async function removePhoto() {
    if (!account.signedIn()) return signedOut();
    const r = await raw("/api/coder/profile/photo", { method: "DELETE" });
    const d = r ? await r.json().catch(() => ({})) : null;
    if (!r || !r.ok || !d || !d.ok) return { ok: false, error: (d && d.error) || (r ? "The photo could not be removed." : NET) };
    photo = { at: 0, url: "" };
    return { ok: true, ...view(await nameNow(), "") };
  }
  /** The profile's own name, for an answer after a photo change. */
  async function nameNow() { const d = await account.call("/api/coder/profile", null, { method: "GET" }).catch(() => null); return d && !d.error && d.name ? String(d.name) : ""; }
  return { get, setName, setPhoto, removePhoto };
}

module.exports = { makeProfile, checkName, shrink, PLAN, SIZE, PHOTO_MAX, NAME_MAX };
