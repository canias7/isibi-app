// THE APP'S PAGE (2026-11-05: gofarther.dev is now only Coder): public/ served
// by Coder's own Worker. Any path that is not a file gets the page.
// The page's safety headers: scripts only from here, calls only to here and to
// sign-in (Supabase), fonts from Google, never inside another site's frame.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data:",
  // The page talks only to its own address (sign-in goes through the Worker).
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");
export function withPageHeaders(res) {
  const out = new Response(res.body, res);
  out.headers.set("content-security-policy", CSP);
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  out.headers.set("x-frame-options", "DENY");
  out.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return out;
}

/**
 * THE APP'S OWN PAGES' ADDRESSES (the owner, 2026-11-29: each sidebar page its own address, gofarther.dev/tools): the app's
 * page is served at each, in Coder's tab and in Gloopy's (/gloopy/settings), so a reload or a link opens that page.
 */
export const APP_PATHS = ["/tools", "/permissions", "/settings", "/notifications", "/repositories", "/pages", "/schedule", "/plugins", "/plugins/skills", "/plugins/connectors", "/plugins/commands", "/plugins/helpers", "/plugins/hooks"];
export const isAppPath = (p) => { const x = String(p || "").replace(/\/+$/, "") || "/"; return x === "/" || x === "/gloopy" || APP_PATHS.includes(x) || APP_PATHS.some((a) => x === "/gloopy" + a); };

/** The page or one of its files, with the safety headers. */
export async function servePage(request, env) {
  const path = new URL(request.url).pathname;
  if (path !== "/" && isAppPath(path)) return withPageHeaders(await env.ASSETS.fetch(new Request(new URL("/", request.url), request)));
  let res = await env.ASSETS.fetch(request);
  if (res.status === 404) res = await env.ASSETS.fetch(new Request(new URL("/", request.url), request));
  return withPageHeaders(res);
}
