// A CONNECTOR'S REQUESTS, KEPT WHERE THEY BELONG (2026-12-29). Everything here is an address or an answer a connector's server
// chose, so nothing about it is taken on trust: where a redirect leads (steadyFetch), how much of an answer is read (textUpTo),
// how long a server that is asked too often wants to be left alone (retryAfterMs), and a sign-in it repeats (hideIn).
import { blockedHost } from "./coder-marketplace.mjs";

/** An address only a person's own network has (their computer, their office): this site can't reach it. */
export function insideAddress(url) {
  let h; try { h = new URL(url).hostname.replace(/\.$/, ""); } catch { return false; }
  return blockedHost(h) || !/[.:]/.test(h) || /\.(?:local|localdomain|lan|home\.arpa|intranet)$/.test(h);
}

/** How many times one request is sent on. */
export const MOVED_MAX = 5;
const PLAIN = new Set(["accept", "content-type", "mcp-protocol-version", "mcp-session-id", "mcp-method", "mcp-name", "last-event-id"]);
/** Whether a request carries anything that is for its own server alone: a sign-in, or a header of the person's own making. */
const carries = (headers) => Object.keys(headers || {}).some((k) => { const n = k.toLowerCase(); return !PLAIN.has(n) && !n.startsWith("mcp-param-"); });
const refuse = (words) => Object.assign(new Error(words), { moved: true });

/**
 * ONE REQUEST, ITS REDIRECTS FOLLOWED HERE. Within the server's own origin (/mcp to /mcp/) it goes on as it is. To another one it
 * goes only when it carries no sign-in, and never to an address inside a network: `fetch` follows by itself with whatever headers
 * it doesn't know to be secret. `from`: the connector's address, whose own place is always fine (a server on this computer, in a test).
 * A refusal is an Error with `moved`, in plain words.
 */
export async function steadyFetch(fetchFn, url, init = {}, { from = url } = {}) {
  const home = new URL(from).origin, shut = (u) => u.origin !== home && !insideAddress(from) && insideAddress(u.href);
  let at = new URL(url), how = init;
  if (shut(at)) throw refuse("that address is on a private network");
  for (let n = 0; ; n++) {
    const r = await fetchFn(typeof url === "string" && n === 0 ? url : at.href, { ...how, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(r.status)) return r;
    const said = r.headers.get("location"), next = said && URL.canParse(said, at.href) ? new URL(said, at.href) : null;
    if (!next) return r;
    try { if (r.body) await r.body.cancel(); } catch { /* read */ }
    if (n >= MOVED_MAX) throw refuse("the server keeps sending the request on to another address");
    if (next.origin !== at.origin) {
      if (!/^https?:$/.test(next.protocol) || (at.protocol === "https:" && next.protocol !== "https:") || shut(next)) throw refuse("the server sends the request on to an address that can't be used");
      if (carries(how.headers)) throw refuse("the server has moved to another address (" + next.origin + next.pathname + "), and the sign-in isn't sent there: remove this connector and add it with that address");
    }
    // (As fetch does it: a 303, and a POST's 301 or 302, is asked for with a GET.)
    if ((r.status === 303 && how.method !== "GET") || (r.status < 303 && how.method === "POST")) { const { "content-type": _, ...headers } = how.headers || {}; how = { ...how, method: "GET", headers }; delete how.body; }
    at = next;
  }
}

/** The most characters of a sign-in server's answer, or of any answer that is only settings. */
export const SETTINGS_MAX = 1_000_000;
/** An answer's text, at most `max` characters: a longer one is an error, never read to its end. */
export async function textUpTo(res, max = SETTINGS_MAX) {
  if (!res.body || typeof res.body.getReader !== "function") return String(typeof res.text === "function" ? await res.text() : JSON.stringify(await res.json())).slice(0, max);
  const reader = res.body.getReader(), dec = new TextDecoder(), parts = []; let n = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const t = dec.decode(value, { stream: true });
    parts.push(t); n += t.length;
    if (n > max) { reader.cancel().catch(() => {}); throw new Error("the answer is too large"); }
  }
  return parts.join("") + dec.decode();
}
/** An answer's JSON within SETTINGS_MAX, or null. */
export async function jsonUpTo(res) { try { return JSON.parse(await textUpTo(res)); } catch { return null; } }

/** A server's Retry-After in milliseconds (seconds, or a date), or null when it says none. */
export function retryAfterMs(res, now = Date.now()) {
  const v = String((res.headers && res.headers.get("retry-after")) || "").trim();
  if (/^\d{1,9}$/.test(v)) return Number(v) * 1000;
  const at = /[a-z]/i.test(v) ? Date.parse(v) : NaN;
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}
/** What a 429 adds to the server's words. `ms`: its Retry-After. */
export function busyWords(ms) {
  const s = ms === null ? 0 : Math.max(1, Math.ceil(ms / 1000)), many = (n, w) => "about " + n + " " + w + (n === 1 ? "" : "s");
  return " (it is being asked too often: try again in " + (!s ? "a minute" : s < 60 ? many(s, "second") : s < 5400 ? many(Math.ceil(s / 60), "minute") : many(Math.ceil(s / 3600), "hour")) + ")";
}

/** What a server gave, without the sign-in it was sent: one that repeats it, in an answer, a list or an error, has it hidden. */
export function hideIn(v, token) {
  if (!token || token.length < 8) return v;
  if (typeof v === "string") return v.split(token).join("[hidden]");
  if (!v || typeof v !== "object") return v;
  const s = JSON.stringify(v), t = JSON.stringify(token).slice(1, -1);
  return s.includes(t) ? JSON.parse(s.split(t).join("[hidden]")) : v;
}
