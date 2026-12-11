// ONE CONNECTOR, TWO PLACES (2026-12-11). Claude Code's MCP docs: "A server you've added in Claude Code takes precedence over
// a claude.ai connector that points at the same URL. When this happens, /mcp lists the connector as hidden and shows how to
// remove the duplicate if you'd rather use the connector." Coder does the same between a connector on this computer and a web
// connector from the Connectors page. Matched by endpoint: the URL with its scheme and host in lower case, the default port
// and a trailing slash ignored; a different path, query or port is a different server.
/** The URL's key for matching, or "" when it is not a URL. */
export function urlKey(url) {
  let u;
  try { u = new URL(String(url || "").trim()); } catch { return ""; }
  if (!/^(https?|wss?):$/.test(u.protocol)) return "";
  const def = { "https:": "443", "http:": "80", "wss:": "443", "ws:": "80" }[u.protocol];
  const port = u.port && u.port !== def ? ":" + u.port : "";
  const who = u.username ? u.username + (u.password ? ":" + u.password : "") + "@" : "";
  return u.protocol + "//" + who + u.hostname.toLowerCase() + port + u.pathname.replace(/\/+$/, "") + u.search;
}
/** Whether two URLs are the same server. */
export const sameEndpoint = (a, b) => { const x = urlKey(a); return !!x && x === urlKey(b); };
/**
 * The web connectors hidden by this computer's: `connectors` ({ id, name, url }) whose URL matches one of `localUrls` (the
 * computer's web servers that are on). Our built-in GitHub connector is not a web connector here and is never hidden: the
 * workspace decides (a GitHub workspace uses ours, a folder chat the computer's).
 */
export function hiddenByLocal(connectors, localUrls) {
  const keys = new Set((Array.isArray(localUrls) ? localUrls : []).map(urlKey).filter(Boolean));
  if (!keys.size) return [];
  return (Array.isArray(connectors) ? connectors : []).filter((c) => c && !c.builtIn && c.id !== "github" && keys.has(urlKey(c.url)));
}
