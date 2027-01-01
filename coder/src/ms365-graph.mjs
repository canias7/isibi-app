// MICROSOFT GRAPH, ASKED WITH ONE ACCOUNT'S SIGN-IN (2026-12-31): one place for its address, its limits and its troubles, for the tools in ms365*.mjs.
//
// LIMITS: too many requests (429) and "not now" (503) wait as long as Graph says, at most WAIT_ONE each and WAIT_ALL in a call, then it is said when to try
// again. A list is followed page by page to the number asked for. NOTHING IS SENT TWICE: a change is asked for again only when Graph plainly did not take
// it (429, 503); one whose answer was lost says that it may be done.
// THE SIGN-IN goes to graph.microsoft.com only. A file's own address (its download, an upload) is made by Microsoft for that one file and for
// a short while, and is asked without it.
import { Say, SignedOut } from "./own-words.mjs";
import { retryAfterMs, steadyFetch } from "./coder-mcp-net.mjs";

export const BASE = "https://graph.microsoft.com/v1.0";
export const WAIT_ONE = 30_000, WAIT_ALL = 90_000, ASK_MS = 60_000, TRIES = 5;
const PAGES = 40;
/** Text in the address of a request: one part of a path, or a value. (".." as an id would lead to another place than the tool says.) */
export const part = (s) => { const t = String(s); if (/^\.{1,2}$/.test(t)) throw new Say("That id isn’t right. Use the id exactly as it was given."); return encodeURIComponent(t); };
/** A text inside a filter or a function: a quote in it is written twice. */
export const quoted = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const clean = (s, n = 300) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

const LOST = "Microsoft’s answer was lost, so this may have been done. Look whether it was before trying again.";
const WORDS = {
  MailboxNotEnabledForRESTAPI: "This Microsoft account has no Outlook mailbox that can be used here.", MailboxNotSupportedForRESTAPI: "This Microsoft account has no Outlook mailbox that can be used here.",
  ErrorFolderExists: "A folder with that name is already there.", ErrorItemNotFound: "That isn’t there any more, or its id is wrong. Look for it again.", itemNotFound: "There is nothing at that place in OneDrive.", ErrorInvalidIdMalformed: "That id isn’t right. Use the id exactly as it was given.", ErrorInvalidId: "That id isn’t right. Use the id exactly as it was given.",
  nameAlreadyExists: "Something with that name is already there.", quotaLimitReached: "The OneDrive is full, so it was not saved.", resourceLocked: "Somebody has that file open, so it can’t be changed right now. Try again later.",
  ErrorQuotaExceeded: "The mailbox is full.", ErrorMessageSizeExceeded: "That mail is too big to send. Share the file with a link instead.", ErrorSendAsDenied: "This account isn’t allowed to send from that address.", ErrorInvalidRecipients: "One of the addresses can’t be used. Check them.",
  ErrorExceededMessageLimit: "Microsoft’s limit for sending mail from this account is reached. Try again tomorrow.", ErrorAccountSuspend: "Microsoft has paused sending from this account. Its owner has to sign in to Outlook and confirm who they are.", ErrorAccountSuspendShowTierUpgrade: "Microsoft has paused sending from this account. Its owner has to sign in to Outlook and confirm who they are.",
};
/**
 * What came of several things in one call: `done`, what was done, in words ("" : nothing for certain), and `bad`, those that weren't: [its name, why]. One whose
 * answer was lost may be done, so of it is never said that nothing was changed.
 */
export const outcome = (done, bad) => {
  const all = (l) => l.map(([name, why]) => "- “" + name + "”: " + why).join("\n"), lost = bad.filter(([, why]) => why === LOST), no = bad.filter(([, why]) => why !== LOST);
  return [done || (lost.length ? "" : "Nothing was changed."), no.length ? "Not these:\n" + all(no) : "", lost.length ? "Not known of these:\n" + all(lost) : ""].filter(Boolean).join("\n");
};
/** Why Graph said no, in words. `j`: its answer, `path`: what it was asked about. */
function whyNot(status, j, path = "/me/drive") {
  const e = (j && j.error) || {}, code = String(e.code || ""), said = clean(e.message), deep = String((e.innerError && e.innerError.code) || (e.innererror && e.innererror.code) || "");
  const known = WORDS[code] || WORDS[deep]; if (known) return known === WORDS.itemNotFound && !/^\/(?:me\/drive|drives|shares)\b/.test(path) ? WORDS.ErrorItemNotFound : known; // (To Do may say it with the same word.)
  if (status === 403) return "Microsoft doesn’t let this account do that" + (said ? " (it said: " + said + ")" : "") + ". If a permission wasn’t given when it was connected, connecting it again under Connectors asks for it. For a work account its company may have switched it off.";
  if (status === 404) return "That isn’t there. Look for it again" + (said ? " (Microsoft said: " + said + ")" : "") + ".";
  if (status === 409) return "Something is already there, or it was changed at the same moment. Look again" + (said ? " (Microsoft said: " + said + ")" : "") + ".";
  if (status === 412) return "It was changed by somebody else meanwhile, so nothing was replaced. Read it again first.";
  if (status === 413 || status === 507) return status === 507 ? WORDS.quotaLimitReached : "That is too big.";
  if (status === 423) return WORDS.resourceLocked;
  if (status >= 500) return "Microsoft isn’t answering right now. Try again in a few minutes.";
  return "Microsoft did not take that" + (said ? ": " + said : "") + ".";
}
const busy = (ms) => { const s = Math.max(1, Math.ceil(ms / 1000)); return "Microsoft asks for a pause. Try again in about " + (s < 90 ? s + " seconds" : Math.ceil(s / 60) + " minutes") + "."; };
const pause = (ms, signal) => new Promise((ok, no) => { if (signal && signal.aborted) return no(new Say("It was stopped.")); const t = setTimeout(() => { if (signal) signal.removeEventListener("abort", off); ok(); }, ms), off = () => { clearTimeout(t); no(new Say("It was stopped.")); }; if (signal) signal.addEventListener("abort", off, { once: true }); return undefined; });
const drop = async (r) => { try { if (r && r.body) await r.body.cancel(); } catch { /* read */ } };
/** An answer's bytes, at most `max`: null when there are more. */
export async function bytesUpTo(res, max) {
  if (Number(res.headers.get("content-length")) > max) { await drop(res); return null; }
  const reader = res.body ? res.body.getReader() : null, parts = []; let n = 0;
  if (!reader) return new Uint8Array(0);
  for (;;) { const { value, done } = await reader.read(); if (done) break; n += value.length; if (n > max) { await reader.cancel().catch(() => {}); return null; } parts.push(value); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}

/** What a tool asks Graph with: one account's. Nothing in it outlives the call. `wait`: how a pause is made. */
export function graph(token, { fetchFn = fetch, signal = null, wait = pause } = {}) {
  let waited = 0;
  const timed = (ms) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms));
  /** One request. `as`: "json" (default), "bytes" (at most `max`), "text", "none", "res". `soft`: statuses given back as { status, body } instead of thrown. */
  async function ask(method, path, { query = null, body, headers = {}, as = "json", max = 0, soft = [], ms = ASK_MS } = {}) {
    const u = new URL(/^https:/.test(path) ? path : BASE + path);
    if (u.origin !== "https://graph.microsoft.com" || !u.pathname.startsWith("/v1.0/")) throw new Error("not Graph");
    // (Written by hand: Graph reads "+" in a query as a plus, not a space.)
    if (query) u.search = "?" + Object.entries(query).filter(([, v]) => v !== undefined && v !== "" && v !== null).map(([k, v]) => k + "=" + part(v)).join("&");
    const reads = method === "GET", h = { accept: "application/json", ...headers, authorization: "Bearer " + token }; let b = body;
    if (b !== undefined && typeof b !== "string" && !(b instanceof Uint8Array)) { b = JSON.stringify(b); h["content-type"] = h["content-type"] || "application/json"; }
    if (b === undefined && !reads) b = ""; // (a change without words still says its length: sending a draft asks for that)
    for (let n = 1; ; n++) {
      let r;
      try { r = await fetchFn(u.href, { method, headers: h, redirect: "manual", signal: timed(ms), ...(b === undefined ? {} : { body: b }) }); }
      catch { if (signal && signal.aborted) throw new Say("It was stopped. " + (reads ? "" : LOST)); if (reads && n < 3) { await wait(500 * n, signal); continue; } throw new Say(reads ? "Microsoft isn’t answering right now. Try again in a few minutes." : LOST); }
      if (r.status === 401) { await drop(r); throw new SignedOut(); }
      const passing = r.status === 429 || r.status === 503 || (reads && [500, 502, 504].includes(r.status));
      if (passing && !soft.includes(r.status)) {
        const said = retryAfterMs(r), ms2 = said === null ? 1000 * 2 ** (n - 1) : Math.max(said, 200);
        if (n < TRIES && ms2 <= WAIT_ONE && waited + ms2 <= WAIT_ALL) { await drop(r); waited += ms2; await wait(ms2, signal); continue; }
        if (said !== null || r.status === 429) { await drop(r); throw new Say(busy(said === null ? 60_000 : said)); }
      }
      if (as === "res" && (r.ok || (r.status >= 300 && r.status < 400))) return r;
      if (r.ok) {
        try {
          if (as === "none" || r.status === 204 || r.status === 202) { await drop(r); return null; }
          if (as === "bytes") return await bytesUpTo(r, max);
          if (as === "text") return await r.text();
          return await r.json();
        } catch { throw new Say(reads ? "Microsoft’s answer could not be read. Try again." : LOST); }
      }
      let j = null; try { j = JSON.parse((await r.text()).slice(0, 100_000)); } catch { j = null; }
      if (soft.includes(r.status)) return { status: r.status, body: j };
      // (Trouble on Microsoft's side in the middle of a change: nobody knows.)
      if (!reads && [500, 502, 504].includes(r.status)) throw new Say(LOST);
      throw Object.assign(new Say(whyNot(r.status, j, String(path))), { status: r.status, code: String((j && j.error && j.error.code) || "") });
    }
  }
  const g = {
    ask, signal, wait: (ms) => wait(ms, signal),
    get: (path, query, o = {}) => ask("GET", path, { query, ...o }),
    post: (path, body, o = {}) => ask("POST", path, { body, ...o }),
    patch: (path, body, o = {}) => ask("PATCH", path, { body, ...o }),
    del: (path, o = {}) => ask("DELETE", path, { as: "none", ...o }),
    /** A list, page by page, until `max` of it (`keep`: only those count). → { items, more, next }: whether there were others, and the first of them if it was seen. */
    async list(path, query, max, { keep = null, seen = Infinity, ...o } = {}) {
      const items = []; let j = await g.get(path, query, o), looked = 0;
      for (let n = 1; ; n++) {
        const page = Array.isArray(j && j.value) ? j.value : [], next = j && j["@odata.nextLink"];
        for (const x of page) { looked++; if (keep && !keep(x)) continue; if (items.length >= max) return { items, more: true, next: x }; items.push(x); }
        if (!next) return { items, more: false };
        if (items.length >= max || n >= PAGES || looked >= seen) return { items, more: true };
        j = await g.get(String(next), null, o);
      }
    },
    /** What is at an address Microsoft made for one file, without the sign-in. → bytes, or null when there are more than `max`. */
    async file(href, max) {
      const at = safe(href); let r; try { r = await steadyFetch(fetchFn, at, { method: "GET", signal: timed(ASK_MS * 5) }); } catch { throw new Say("The file could not be fetched from Microsoft. Try again."); }
      if (!r.ok) { await drop(r); throw new Say("The file could not be fetched from Microsoft (" + r.status + "). Try again."); }
      return bytesUpTo(r, max);
    },
    /** A piece sent to such an address. */
    async send(href, bytes, from, all) {
      const at = safe(href); let lost = false;
      for (let n = 1; ; n++) {
        let r = null; try { r = await fetchFn(at, { method: "PUT", redirect: "manual", headers: { "content-type": "application/octet-stream", "content-range": "bytes " + from + "-" + (from + bytes.length - 1) + "/" + all }, body: bytes, signal: timed(ASK_MS * 5) }); } catch { r = null; lost = true; }
        if (r && [200, 201, 202].includes(r.status)) return { status: r.status, body: await r.json().catch(() => null) };
        // (The address is gone after an answer that was lost: that was the last piece, and the file is there.)
        if (r && r.status === 404 && lost) { await drop(r); throw new Say(LOST); }
        // (416: that piece is there already, its answer was lost.)
        if (r && ![416, 429, 500, 502, 503, 504].includes(r.status)) { let j = null; try { j = await r.json(); } catch { j = null; } throw Object.assign(new Say(whyNot(r.status, j)), { status: r.status }); }
        if (r && r.status === 416) { await drop(r); const s = await fetchFn(at, { method: "GET", redirect: "manual", signal: timed(ASK_MS) }).then((x) => (x.ok ? x.json() : null)).catch(() => null), next = s && Array.isArray(s.nextExpectedRanges) ? Number.parseInt(s.nextExpectedRanges[0], 10) : NaN; if (next > from) return { status: 202, body: s }; throw new Say("The upload did not finish, so the file was not saved. Try again."); }
        if (n >= TRIES) { if (r) await drop(r); throw new Say("The upload did not finish, so the file was not saved. Try again."); }
        const ms = (r && retryAfterMs(r)) ?? 1000 * 2 ** (n - 1); if (r) await drop(r); await wait(Math.min(ms, WAIT_ONE), signal);
      }
    },
    async forget(href) { try { await drop(await fetchFn(safe(href), { method: "DELETE", redirect: "manual", signal: timed(10_000) })); } catch { /* it ends by itself */ } },
  };
  return g;
}
/** An address from Graph's answer that is asked as it is: https, and a name, not a number or this machine. */
function safe(href) { let u; try { u = new URL(String(href)); } catch { throw new Say("Microsoft gave no address for the file. Try again."); } if (u.protocol !== "https:" || !/\.[a-z]{2,}$/i.test(u.hostname)) throw new Say("Microsoft gave no address for the file. Try again."); return u.href; }
/** Several things one after the other, a few at once (Outlook takes four at a time for one mailbox). Each: { ok } or { no: words }. */
export async function each(list, fn, at = 4) {
  const out = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(at, list.length) }, async () => { while (i < list.length) { const n = i++; try { out[n] = { ok: await fn(list[n], n) }; } catch (e) { if (!(e instanceof Say)) throw e; out[n] = { no: e.message }; } } }));
  return out;
}
