// A CONNECTOR'S OWN WORDS WHEN IT FAILS (2026-12-15; the owner approved the connector fixes, "match Claude Code").
//
// Claude Code's MCP docs and changelog, read 2026-12-15:
//   - "Error text longer than about 11,000 characters keeps only its first 5,000 and last 5,000 characters, with a marker
//     between them that says how many characters were removed" (mcp.md, output limits). Coder cut connector errors to 200 or
//     300 characters before they ever reached that rule: now they keep the same start and end.
//   - A failed request shows the HTTP status with the server's own text, credentials redacted (changelog 2.1.219, 2.1.286),
//     where Coder said only "got HTTP 401".
//   - "Fixed /mcp not showing why a local (stdio) MCP server failed to start" (changelog 2.1.326): the end of what the server
//     printed on its error output is kept, credentials hidden, and shown with the failure.
//
// No node: modules here: the Worker (src/coder-mcp.mjs) loads it too.
import { scrub } from "./coder-checks.mjs";

/** Claude Code's error limit: text over ERR_MAX characters keeps its first and last ERR_KEEP. */
export const ERR_MAX = 11_000, ERR_KEEP = 5_000;
/** The end of a command connector's error output kept (characters), and how much of a server's error body is read. */
export const STDERR_KEEP = 8_000, BODY_READ_MAX = 64 * 1024;

/** Text over ERR_MAX characters as its first and last ERR_KEEP, with how many characters were left out between them. */
export function headTail(text, max = ERR_MAX, keep = ERR_KEEP) {
  const t = String(text == null ? "" : text);
  if (t.length <= max) return t;
  return t.slice(0, keep) + "\n… [" + (t.length - 2 * keep).toLocaleString("en-US") + " characters left out] …\n" + t.slice(-keep);
}

// (Credentials as they show up in error text: a header line, a key=value pair, a JSON field, a web address with a login.)
const CRED_WORDS = "authorization|proxy-authorization|x-api-key|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|secret|password|passwd|token|bearer|cookie|set-cookie|session[_-]?id";
const HEADER_LINE = new RegExp("\\b(" + CRED_WORDS + ")(\\s*[:=]\\s*)(\"?)((?:(?:Bearer|Basic|Token)\\s+)?)([^\\s\"',;&]{4,})", "gi");
// (A value that looks like a credential, not a plain word: "token: expired" stays readable.)
const secretish = (v) => v.length >= 20 || (v.length >= 8 && /\d/.test(v) && /[A-Za-z]/.test(v));
const JSON_FIELD = new RegExp("(\"(?:" + CRED_WORDS + ")\"\\s*:\\s*\")[^\"]{4,}(\")", "gi");
const URL_LOGIN = /\b([a-z][a-z0-9+.-]*:\/\/)[^/\s@:]+(?::[^/\s@]*)?@/gi;

/**
 * Error text with credentials hidden: key-shaped values (scrub), credential headers and fields, a web address's login, and
 * `values` (the connector's own secrets: its env values and header values, 6 characters or more) wherever they appear.
 */
export function redact(text, values = []) {
  let t = scrub(String(text == null ? "" : text));
  for (const v of (Array.isArray(values) ? values : []).map(String).filter((v) => v.length >= 6).sort((a, b) => b.length - a.length)) t = t.split(v).join("[hidden]");
  return t.replace(JSON_FIELD, "$1[hidden]$2").replace(HEADER_LINE, (m, k, sep, q, pre, v) => (pre || secretish(v) ? k + sep + q + pre + "[hidden]" : m)).replace(URL_LOGIN, "$1[hidden]@");
}

/** A connector's secrets for `redact`: the values of its env and headers (what its config gives it). */
export function secretsOf(config) {
  const c = config && typeof config === "object" ? config : {};
  const vals = [];
  for (const k of ["env", "headers"]) for (const v of Object.values(c[k] && typeof c[k] === "object" ? c[k] : {})) if (typeof v === "string") vals.push(v.replace(/^(?:Bearer|Basic|Token)\s+/i, ""), v);
  return vals.filter((v) => v.length >= 6);
}

/** An app's own error in its words: its message; one that is no text as what it holds (read "[object Object]" before), one that is only text as that. 2026-12-31. */
export const errSaid = (e) => { const v = e && typeof e === "object" ? e.message : e; return v && typeof v === "object" ? JSON.stringify(v) : String(v || "error"); };

/** Connector error text as it is shown and told: credentials hidden, then Claude Code's first and last 5,000 characters. */
export const errText = (text, values = []) => headTail(redact(text, values));

/**
 * THE SERVER'S OWN WORDS IN A FAILED HTTP ANSWER: its JSON error's message (JSON-RPC's error.message, OAuth's
 * error_description or error, a plain message or detail), else its text with tags taken out, on one line; "" when it said
 * nothing. Read up to BODY_READ_MAX.
 */
export const bodyWords = async (res) => wordsOf(await bodyText(res));
/** The body itself, as far as it is read (BODY_READ_MAX). */
export async function bodyText(res) {
  let raw = "";
  try {
    if (res && res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader(), dec = new TextDecoder();
      for (;;) { const { value, done } = await reader.read(); if (done) break; raw += dec.decode(value, { stream: true }); if (raw.length >= BODY_READ_MAX) { reader.cancel().catch(() => {}); break; } }
    } else if (res && typeof res.text === "function") raw = await res.text();
  } catch { /* nothing more */ }
  return raw.slice(0, BODY_READ_MAX);
}
/** The words of a body already read (bodyWords). */
export function wordsOf(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const j = JSON.parse(s);
    const e = j && typeof j === "object" ? j.error : null;
    const pick = e && typeof e === "object" ? e.message || e.description : typeof e === "string" ? (j.error_description ? e + ": " + j.error_description : e) : j && (j.message || j.detail || j.error_description);
    if (typeof pick === "string" && pick.trim()) return pick.trim();
  } catch { /* not JSON */ }
  return s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * A CALL WHOSE ANSWER WAS LOST (2026-12-29): the line dropped, it took too long, or something in between answered with an error of its own.
 * The tool may have done its work all the same, and Coder read only "terminated" and could send an email twice. One sentence for every
 * such loss, said once; not for a tool that only reads where that is known, a call that never left (neverLeft), a refusal, or the tool's own error.
 */
export const MAY_HAVE_RUN = "The tool may have run: check whether it did before running it again. If you can't check, say so and ask first.";
export const mayHaveRun = (text) => { const t = String(text || "").trim(); return t.includes(MAY_HAVE_RUN) ? t : t.replace(/\.$/, "") + ". " + MAY_HAVE_RUN; };
/**
 * WHAT WORK THAT STOPPED HAD DONE IN THE PERSON'S CONNECTED APPS (2026-12-30), from its steps: what went through, and what may have (an app was at it).
 * With nothing said of it, a message already sent is sent again. A helper in the background and a workflow have their steps to themselves: only which
 * one it was is known here. `line(text, max)`: cuts a step's words to one line. → a sentence for each, or none.
 */
export function appsSaid(steps, line = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n)) {
  const l = (Array.isArray(steps) ? steps : []).filter((e) => e && typeof e === "object"), went = [], maybe = [];
  for (const b of l) if (b.type === "bash" && b.tool === "connector" && b.verb === "Used" && b.readOnly !== true) {
    const r = l.find((e) => e.type === "result" && e.id === b.id), word = line(b.command, 120) + (b.input ? " (" + line(typeof b.input === "string" ? b.input : JSON.stringify(b.input), 160) + ")" : ""), out = String((r && r.output) || "");
    if (!r || r.code === -1 && r.ran !== false || /^Still running after |^Running as MCP task /.test(out) || out.includes(MAY_HAVE_RUN)) maybe.push(word); else if (!r.code) went.push(word);
  }
  const apart = [...new Set(l.map((e) => (e.type === "agent" && e.background === true && e.apps === true ? line(e.description || e.name, 80) || "a helper" : e.type === "note" && e.wfView && e.wfView.apps === true ? line(e.wfView.name, 80) || "a workflow" : "")).filter(Boolean))];
  const some = (x) => x.slice(0, 10).join("; ") + (x.length > 10 ? " and " + (x.length - 10) + " more" : "") + ".";
  return [went.length ? "Already done in the owner's apps, and not undone: " + some(went) : "", maybe.length ? "Stopped while an app was at it, so it may have been done all the same (look in the app before doing it again): " + some(maybe) : "", apart.length ? "Did something in the owner's apps too, or may have, in the background (look in the app before doing it again): " + some(apart) : ""].filter(Boolean);
}
/** Whether a request surely never reached the other side: refused, no such address, no way there, or no safe line made. */
export const neverLeft = (e) => {
  const c = e && e.cause, code = String((c && c.code) || (e && e.code) || "");
  return /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|EADDRNOTAVAIL|UND_ERR_CONNECT_TIMEOUT|CERT_|ERR_TLS_|ERR_SSL_|DEPTH_ZERO_|SELF_SIGNED_|UNABLE_TO_)/.test(code) || /\bECONNREFUSED\b/.test(String((e && e.message) || "") + " " + String((c && c.message) || ""));
};

/** "tools/call got HTTP 500: <the server's words>" (the words left out when it said none). */
/** The id an answer carries, as the number it was asked with: some servers give our number back as text ("3"), which Claude Code takes too. (2026-12-31) */
export const askedId = (id) => (typeof id === "string" && /^\d{1,15}$/.test(id) ? Number(id) : id);
export const httpError = (method, status, words) => method + " got HTTP " + status + (words ? ": " + words : "");

/**
 * THE END OF A COMMAND CONNECTOR'S ERROR OUTPUT: `add(chunk)` as it comes, `text()` the last STDERR_KEEP characters (a cut
 * start says so). Always read, so a server that prints a lot is never stopped by a full pipe.
 */
export function stderrTail(keep = STDERR_KEEP) {
  let buf = "", cut = false;
  return {
    add(d) { buf += String(d); if (buf.length > keep * 2) { buf = buf.slice(-keep); cut = true; } },
    text() { const t = buf.length > keep ? buf.slice(-keep) : buf; return (cut || buf.length > keep ? "…" : "") + t.replace(/\s+$/, ""); },
  };
}

/**
 * A TOOL NAME TOO LONG FOR THE MODEL (Claude Code: "leaves an MCP tool out of the tools it sends to Claude when its full name
 * is over 128 characters", errors.md "MCP tool name over 128 characters"; the server's other tools keep working). Grok's own
 * limit is 64: the xAI function-calling docs give none, and Coder has always held tool names to 64 (OpenAI-style APIs'
 * `^[a-zA-Z0-9_-]{1,64}$`), so 64 is kept, and a longer name is left out rather than cut (cut names could be the same).
 */
export const TOOL_NAME_MAX = 64;
export const longNameWhy = (full) => "its full name " + full.slice(0, 80) + (full.length > 80 ? "…" : "") + " has " + full.length + " characters and Grok takes at most " + TOOL_NAME_MAX + ": give the server a shorter name, or ask its maker for a shorter tool name";

/**
 * The scopes a sign-in asks for when none are pinned: the ones the server's own refusal named, alone after a 401, and with the
 * others (`had`: the last sign-in's) after a 403 insufficient_scope, so signing in again gives what was missing. 2026-12-26.
 */
export function askedScopes(listed, wwwAuth, had = "") {
  const h = String(wwwAuth || ""), named = ((/(?:^|[\s,])scope="([^"]*)"/i.exec(h) || [])[1] || "").split(/\s+/).filter((x) => /^[\x21\x23-\x5b\x5d-\x7e]{1,200}$/.test(x)).slice(0, 50);
  if (!named.length) return listed;
  return /error="?insufficient_scope/i.test(h) ? [...new Set([...listed, ...String(had || "").split(/\s+/).filter(Boolean), ...named])] : named;
}

/**
 * A MESSAGE'S @server:uri, without the sentence's own punctuation after it ("see @docs:file://a.md, please"; "(@docs:file://a.md)"),
 * unless a resource the server listed is called exactly that. `known`: the listed uris. 2026-12-26.
 */
export function mentionedUri(raw, known = []) {
  let u = String(raw || "");
  if (known.includes(u)) return u;
  for (;;) {
    const last = u.slice(-1);
    if (/[.,;:!?'"”’»*]/.test(last) || (last === ")" && !u.includes("(")) || (last === "]" && !u.includes("[")) || (last === "}" && !u.includes("{")) || (last === ">" && !u.includes("<"))) { u = u.slice(0, -1); if (known.includes(u)) return u; } else return u;
  }
}
/** Text put into a message, its end left out when it is over `max` characters, and said so. */
export const cutNote = (text, max) => (text.length > max ? text.slice(0, max) + "\n…(cut: this is the first " + max.toLocaleString("en-US") + " of " + text.length.toLocaleString("en-US") + " characters)" : text);
/** The most @server:uri mentions one message attaches; past them the message says so. */
export const MENTIONS_MAX = 5;
export const mentionsLeft = (n) => (n > MENTIONS_MAX ? "\n\n(Only the first " + MENTIONS_MAX + " of the message's " + n + " @ resources were attached.)" : "");
/**
 * Which server and prompt "/mcp__<server>__<prompt> …" or "/<server>:<prompt> …" names: { server, prompt, args } or null. A server's own
 * name may hold "__", so the servers that are there decide where it ends. `has(key, prompt)`: whether that server has it. 2026-12-26.
 */
export function promptNamed(said, keys, has) {
  const m = /^\/(?:mcp__([\w.-]+)|([a-z0-9_-]+):([\w.-]+))(?:\s+([\s\S]*))?$/i.exec(String(said || "").trim());
  if (!m) return null;
  const args = m[4] || "";
  if (m[2]) return { server: m[2].toLowerCase(), prompt: m[3], args };
  const low = m[1].toLowerCase(), fits = [...new Set(keys)].filter((k) => low.startsWith(k + "__")).sort((a, b) => b.length - a.length).map((k) => ({ server: k, prompt: m[1].slice(k.length + 2), args }));
  return fits.find((x) => has(x.server, x.prompt)) || fits[0] || null;
}

/** A text that is nothing but JSON objects or lists one after another: those, or null. */
function jsonsIn(text) {
  const out = []; let from = -1, deep = 0, str = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (str) { if (c === "\\") i++; else if (c === '"') str = false; continue; }
    if (c === "{" || c === "[") { if (!deep++) from = i; } else if (!deep) { if (!/\s/.test(c)) return null; } else if (c === '"') str = true;
    else if ((c === "}" || c === "]") && !--deep) { try { out.push(JSON.parse(text.slice(from, i + 1))); } catch { return null; } }
  }
  return deep || str ? null : out;
}
/**
 * A TOOL'S STRUCTURED CONTENT BESIDE ITS TEXT: said after the text unless the text says it already, whole, as the same JSON, or as the one
 * thing it holds ({ "result": … }, { "content": … }: how many apps wrap an answer that is only text; a file read came twice until
 * 2026-12-30), on lines of its own: an invoice's number "12" is not said by "Total: $1200". For the account's connectors (src/coder-mcp.mjs resultText) and this computer's (coder-agentmcp.mjs contentOf).
 */
export function withStructured(text, sc) {
  const json = (v) => { try { return JSON.stringify(v) || ""; } catch { return ""; } };
  // (The same whatever order its fields are in, and a list given an item at a time, each in a text of its own, as many apps give one: both came twice, in
  // full, until 2027-01-01.)
  const flat = (v) => { try { return JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x)) || ""; } catch { return ""; } };
  const j = sc === undefined || sc === null ? "" : json(sc);
  if (!text || !j) return text || j;
  let same = ""; try { same = flat(JSON.parse(text)); } catch { /* words, or several */ }
  const says = (v) => (typeof v === "string" ? ("\n" + text + "\n").includes("\n" + v + "\n") : text.includes(json(v)) || (!!same && same === flat(v)));
  const apart = (l) => { const t = same ? null : jsonsIn(text); return !!t && t.length === l.length && l.every((x, i) => flat(x) === flat(t[i])); };
  const only = typeof sc === "object" && !Array.isArray(sc) && Object.keys(sc).length === 1 ? Object.values(sc)[0] : undefined;
  if (says(sc) || (only !== undefined && (typeof only === "string" || typeof only === "object") && (says(only) || (Array.isArray(only) && only.length > 0 && (only.every((x) => typeof x === "string" && says(x)) || apart(only)))))) return text;
  return text + "\n\nStructured content:\n" + j;
}
/** A prompt's messages (prompts/get) as one text. What is no text (a picture, a sound, a file) is named, not left out without a word. */
export const promptSaid = (r) => (r && Array.isArray(r.messages) ? r.messages : []).map((m) => {
  const c = (m && m.content) || {}, res = (c.type === "resource" && c.resource) || {};
  if (c.type === "text") return String(c.text || "");
  if (c.type === "resource" && typeof res.text === "string") return res.text;
  return c.type ? "[" + ({ image: "a picture", audio: "a sound", resource: "a file: " + String(res.uri || "").slice(0, 300), resource_link: "a link: " + String(c.uri || "").slice(0, 300) }[c.type] || String(c.type).slice(0, 40)) + ", not shown]" : "";
}).filter(Boolean).join("\n\n");
