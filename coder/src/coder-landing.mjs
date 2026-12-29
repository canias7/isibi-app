// THE FIRST PAGE'S SERVER SIDE (2026-12-25; the page: public/index.html #gfLanding, landing-boot.js, landing.js).
//
// TWO PARTS WAIT BEHIND THEIR OWN SWITCH, both off until set on the Worker:
//   LANDING_TEAMS_ON   "on"   the Teams part and its link in the menu (also on by itself while Teams are on)
//   LANDING_PLANS_ON   "on"   the Plans part, with its prices, and its link in the menu (also on by itself while memberships are on)
// The ones that are on are written into the page's own tag (<meta name="gf-landing">) as it is served, so nothing on the page
// moves and no extra call is made. To tie a part to the feature's own switch, change its line in PARTS.

import { plansOn, teamsOn } from "./plan-config.mjs";

export const PARTS = Object.freeze({
  teams: (env) => env.LANDING_TEAMS_ON === "on" || teamsOn(env),
  plans: (env) => env.LANDING_PLANS_ON === "on" || plansOn(env),
});
export const landingParts = (env) => Object.keys(PARTS).filter((k) => !!env && PARTS[k](env));

const TAG = '<meta name="gf-landing" content="" />';
/** The app's page as it is kept, or, with a part switched on, with its name in the page's tag. */
export async function homePage(request, env) {
  const parts = landingParts(env), at = new URL("/", request.url);
  if (!parts.length) return env.ASSETS.fetch(new Request(at, request));
  // (A browser that kept the page from before the switch must not be told "nothing changed": the whole page, with no mark of its own.)
  const headers = new Headers(request.headers); for (const h of ["if-none-match", "if-modified-since", "range"]) headers.delete(h);
  const res = await env.ASSETS.fetch(new Request(at, { method: request.method, headers }));
  if (res.status !== 200) return res;
  const out = new Headers(res.headers); for (const h of ["etag", "last-modified", "content-length", "content-encoding"]) out.delete(h);
  return new Response(request.method === "HEAD" ? null : (await res.text()).replace(TAG, TAG.replace('""', '"' + parts.join(" ") + '"')), { status: 200, headers: out });
}

export const LANDING_FILE = /^\/landing\/[a-z0-9-]+\.(mp4|webm|webp|png|woff2)$/;
const TYPES = { mp4: "video/mp4", webm: "video/webm", webp: "image/webp", png: "image/png", woff2: "font/woff2" };
/**
 * THE FIRST PAGE'S RECORDINGS, PICTURES AND FONT: their own types, kept a year when asked for with a version (landing.js,
 * landing.css), and in parts when asked: Safari plays no video from a server that doesn't answer "Range".
 */
export async function landingFile(request, env) {
  const url = new URL(request.url), ext = LANDING_FILE.exec(url.pathname)[1];
  const headers = new Headers(request.headers), range = /^bytes=(\d*)-(\d*)$/.exec(headers.get("range") || ""); headers.delete("range");
  if (range) for (const h of ["if-none-match", "if-modified-since"]) headers.delete(h);
  const res = await env.ASSETS.fetch(new Request(url, { method: range ? "GET" : request.method, headers }));
  if (res.status !== 200 && res.status !== 304) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  const out = new Headers(res.headers);
  out.set("content-type", TYPES[ext]);
  // (The font may be used by Stripe's form on our payment page, which is a frame of another site: a font needs that said.)
  if (ext === "woff2") out.set("access-control-allow-origin", "*");
  out.set("cache-control", url.searchParams.get("v") ? "public, max-age=31536000, immutable" : "public, max-age=86400");
  out.set("accept-ranges", "bytes");
  if (!range || (!range[1] && !range[2])) return new Response(res.body, { status: res.status, headers: out });
  const all = new Uint8Array(await res.arrayBuffer()), size = all.length;
  const from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2])), to = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (from >= size || to < from) { out.set("content-range", "bytes */" + size); out.delete("content-length"); return new Response(null, { status: 416, headers: out }); }
  out.set("content-range", "bytes " + from + "-" + to + "/" + size); out.set("content-length", String(to - from + 1));
  return new Response(request.method === "HEAD" ? null : all.slice(from, to + 1), { status: 206, headers: out });
}
