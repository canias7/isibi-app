// THE APP PREVIEW OF A CLOUD CHAT, THE WORKER'S PART (2026-12-25): a web app that runs in the chat on the cloud computer, shown beside the
// chat, live. OFF until CODER_PREVIEW_HOST names a domain whose subdomains come to this Worker (coder/README.md, "The app preview").
//
// AN ADDRESS OF ITS OWN. The app is anyone's code, so it never runs as gofarther.dev: each chat's port gets its own address,
// <label>.<CODER_PREVIEW_HOST>, on another domain (one under gofarther.dev is refused). Nothing of the sign-in is there.
//
// ONLY ITS OWNER. The label alone opens nothing. The signed-in page asks for the address (POST /projects/<id>/preview, the chat read from
// the account's own folder) and gets one with a ticket in it, good for a minute; the address changes it for a cookie of its own (HttpOnly,
// for that address alone) and takes it out of the bar. Every request after that shows the cookie: signed here, for one account, one chat,
// one port, for some hours. A link sent to somebody else opens nothing.
//
// ONLY THAT CHAT'S PORTS: the computer looks each time whether the chat's own program listens there (container/coder-apppreview.mjs).
//
// ANOTHER SITE CAN'T USE THE COOKIE: a request that comes from another address is answered only when it opens a page (the pane does).
import { getJson } from "./coder-store.mjs";
import { placeShut } from "./team-place.mjs";
import { bodyUpTo } from "./host-cloud.mjs";

const enc = new TextEncoder(), dec = new TextDecoder();
const COOKIE = "__Host-gfpv", TICKET_MS = 60_000, COOKIE_MS = 8 * 60 * 60 * 1000, BODY_MAX = 10 * 1024 * 1024;
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const url64 = (bytes) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const from64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

/** The domain the previews are under, or "" (off). Never this site's own, where the sign-in lives. */
export function previewHost(env) {
  const h = String((env && env.CODER_PREVIEW_HOST) || "").trim().toLowerCase();
  if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(h) || /(^|\.)gofarther\.dev$/.test(h)) return "";
  return String((env && env.CODER_TOKEN_KEY) || "").length >= 32 ? h : "";
}
/** Whether an address is a preview's: its label, or "". */
export function previewLabel(env, hostname) { const h = previewHost(env), n = String(hostname || "").toLowerCase(); return h && n.endsWith("." + h) ? n.slice(0, -h.length - 1) || "-" : ""; }

async function sign(env, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode("coder-preview-v1|" + env.CODER_TOKEN_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
}
const labelOf = async (env, uid, id, port) => "p" + port + "-" + [...(await sign(env, "label:" + uid + "/" + id + ":" + port)).subarray(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function seal(env, kind, o) { const p = url64(enc.encode(JSON.stringify(o))); return p + "." + url64(await sign(env, kind + ":" + p)); }
/** What a ticket or cookie says, when it is ours, in time, and for this very address; else null. */
async function open(env, kind, text, label, now) {
  const [p, s, more] = String(text || "").split("."); if (!p || !s || more !== undefined || p.length > 1000) return null;
  if (!same(url64(await sign(env, kind + ":" + p)), s)) return null;
  try { const o = JSON.parse(dec.decode(from64(p))); return Number(o.x) > now && label === (await labelOf(env, o.u, o.c, o.p)) ? o : null; } catch { return null; }
}

/** /projects/<id>/preview for the chat's owner: GET says what runs there (never wakes the computer), POST { port } gives its address. */
export async function chatPreview({ request, env, uid, id, meta, call, now = Date.now }) {
  if (meta.where === "local" || meta.kind === "gloopy") return json({ error: "This chat has no cloud preview." }, 409);
  const host = previewHost(env);
  if (request.method === "GET") {
    if (!host) return json({ ok: true, off: true, ports: [] });
    const r = await call("/preview?project=" + id, { method: "GET" }).catch(() => null), d = r ? await r.json().catch(() => null) : null;
    if (r && r.status === 404) return json({ error: "Your cloud computer needs its update for this. It gets it the next time it starts." }, 502);
    if (!d || !r.ok || !Array.isArray(d.ports)) return json({ error: (d && d.waiting === true && d.error) || "Your cloud computer did not answer. Try again." }, 502);
    return json({ ok: true, ports: d.ports.map(Number).filter((p) => p > 0 && p < 65536), ...(d.asleep ? { asleep: true } : {}) });
  }
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (!host) return json({ error: "Preview isn’t set up yet." }, 409);
  let b; try { b = (await request.json()) || {}; } catch { b = {}; }
  const port = Number(b.port); if (!Number.isInteger(port) || port < 1 || port > 65535) return json({ error: "A port is a number from 1 to 65535." }, 400);
  const to = String(b.path || "/"), path = /^\/(?![/\\])[^\s\\]{0,1000}$/.test(to) ? to : "/";
  const t = await seal(env, "ticket", { u: uid, c: id, p: port, x: now() + TICKET_MS });
  return json({ ok: true, url: "https://" + (await labelOf(env, uid, id, port)) + "." + host + "/__preview/open?t=" + t + "&to=" + encodeURIComponent(path) });
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const PAGE_CSS = "html{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 Inter,system-ui,sans-serif;background:#fff;color:#1f1e1c}main{max-width:340px;padding:24px;text-align:center}h1{font-size:16px;margin:0 0 6px}p{margin:0;color:#706c65}@media(prefers-color-scheme:dark){body{background:#252525;color:#edeceb}p{color:#a8a39b}}";
const framers = (env) => "frame-ancestors " + String(env.APP_ORIGIN || "https://gofarther.dev") + " https://www.gofarther.dev";
/** What the preview's own address says when it has no app to show. */
const says = (env, status, title, text) => new Response("<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + esc(title) + "</title><style>" + PAGE_CSS + "</style><main><h1>" + esc(title) + "</h1><p>" + esc(text) + "</p></main></html>", { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; " + framers(env) } });
const cookieOf = (request) => { for (const c of String(request.headers.get("cookie") || "").split(";")) { const at = c.indexOf("="); if (at > 0 && c.slice(0, at).trim() === COOKIE) return c.slice(at + 1).trim(); } return ""; };
const DROP_IN = /^(host|connection|keep-alive|proxy-.*|te|trailer|transfer-encoding|upgrade|content-length|expect|accept-encoding|cf-.*|x-forwarded-.*|x-real-ip|true-client-ip|cdn-loop|sec-fetch-.*)$/i;
const DROP_OUT = /^(connection|keep-alive|proxy-.*|transfer-encoding|content-length|strict-transport-security|x-frame-options|public-key-pins|alt-svc|report-to|nel)$/i;

/** One request to a preview's own address. `chatOf(uid, id)`: that chat's computer, as the chat's routes use it. */
export async function handlePreview(request, env, { chatOf, now = Date.now } = {}) {
  const url = new URL(request.url), label = previewLabel(env, url.hostname), bucket = env.CODER_BUCKET;
  const lost = () => says(env, 403, "This preview is private", "It opens from its chat, for the person whose chat it is. Open it there again.");
  if (env.CODER_ON !== "on" || !bucket) return says(env, 503, "Not available", "Try again later.");
  if (url.pathname === "/__preview/open") {
    const o = await open(env, "ticket", url.searchParams.get("t"), label, now()); if (!o) return lost();
    const to = String(url.searchParams.get("to") || "/"), path = /^\/(?![/\\])[^\s\\]*$/.test(to) ? to : "/";
    const c = await seal(env, "cookie", { u: o.u, c: o.c, p: o.p, x: now() + COOKIE_MS });
    return new Response(null, { status: 302, headers: { location: "/__preview/go?to=" + encodeURIComponent(path), "cache-control": "no-store", "referrer-policy": "no-referrer", "set-cookie": COOKIE + "=" + c + "; Path=/; Max-Age=" + COOKIE_MS / 1000 + "; Secure; HttpOnly; SameSite=None; Partitioned" } });
  }
  let who = await open(env, "cookie", cookieOf(request), label, now());
  if (who && (await placeShut(env, who.u))) who = null; // (in a team they are not in any more: the cookie is worth nothing. 2026-12-25)
  if (url.pathname === "/__preview/go") {
    if (!who) return says(env, 403, "This browser keeps the preview out", "It blocks what the preview needs inside another page. Use Open in a new tab above.");
    const to = String(url.searchParams.get("to") || "/"); return new Response(null, { status: 302, headers: { location: /^\/(?![/\\])[^\s\\]*$/.test(to) ? to : "/", "cache-control": "no-store" } });
  }
  if (!who) return lost();
  const site = request.headers.get("sec-fetch-site") || "", mode = request.headers.get("sec-fetch-mode") || "";
  if ((site === "cross-site" || site === "same-site") && !(mode === "navigate" && request.method === "GET")) return new Response("Not from another site.", { status: 403 });
  // (The app's own calls come from its own address.)
  const origin = request.headers.get("origin"); if (origin && origin !== url.origin && request.method !== "GET" && request.method !== "HEAD") return new Response("Not from another site.", { status: 403 });
  if ((request.headers.get("upgrade") || "").toLowerCase() === "websocket") return new Response("The preview has no live connections. Reload it to see a change.", { status: 501 });
  const meta = await getJson(bucket, "coder/" + who.u + "/" + who.c + "/meta.json", null).catch(() => null), chat = meta && meta.where !== "local" ? chatOf(who.u, who.c) : null;
  if (!chat) return lost();
  const headers = []; request.headers.forEach((v, k) => { if (!DROP_IN.test(k) && k !== "cookie") headers.push([k, k === "origin" || k === "referer" ? v.split(url.origin).join("http://localhost:" + who.p) : v]); });
  const mine = String(request.headers.get("cookie") || "").split(";").map((c) => c.trim()).filter((c) => c && !c.startsWith(COOKIE + "=")).join("; "); if (mine) headers.push(["cookie", mine]);
  headers.push(["accept-encoding", "identity"], ["x-forwarded-proto", "https"], ["x-forwarded-host", url.host]);
  let body = ""; if (!["GET", "HEAD"].includes(request.method)) { const b = await bodyUpTo(request, BODY_MAX); if (!b) return new Response("That is too big for the preview.", { status: 413 }); body = b64(b); }
  const r = await chat.fetch(new Request("http://coder/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: who.c, port: who.p, method: request.method, path: url.pathname + url.search, headers, body }) })).catch(() => null);
  if (!r || !r.ok || !r.body || /^application\/json/.test(r.headers.get("content-type") || "")) {
    const d = r ? await r.json().catch(() => ({})) : {};
    if (d.asleep) return says(env, 503, "Your cloud computer is asleep", "Send the chat a message to wake it.");
    if (d.none) return says(env, 502, "Nothing is running on localhost:" + who.p, "Ask Coder to start the app, then reload.");
    if (d.slow) return says(env, 504, "The app didn’t answer", "It took more than a minute. Reload to try again.");
    if (d.big) return says(env, 502, "Too big for the preview", "This file is larger than the preview can show.");
    return says(env, 502, "The app couldn’t be reached", "Reload to try again.");
  }
  const got = await firstLine(r.body); if (!got) return says(env, 502, "The app couldn’t be reached", "Reload to try again.");
  const out = new Headers(); let encoded = false, csp = false;
  for (const [k, v] of got.head.headers) {
    const n = k.toLowerCase(); if (DROP_OUT.test(n)) continue;
    if (n === "set-cookie") { if (!v.trim().startsWith(COOKIE)) out.append("set-cookie", v.replace(/;\s*domain=[^;]*/gi, "")); continue; }
    if (n === "location") { out.set(k, v.replace(/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?(?=\/|$)/i, (m, h, p) => (!p || p === ":" + who.p ? url.origin : m))); continue; }
    if (n === "content-security-policy") { const l = v.split(";").filter((d) => !/^\s*frame-ancestors\b/i.test(d)).join(";").trim(); if (l) out.append(k, l); continue; }
    if (n === "content-encoding") encoded = true;
    try { out.append(k, v); } catch { /* not one a browser takes */ }
  }
  out.append("content-security-policy", framers(env)); out.set("x-robots-tag", "noindex"); if (!out.has("cache-control")) out.set("cache-control", "no-store");
  const st = Number(got.head.status), none = st === 204 || st === 205 || st === 304 || request.method === "HEAD"; if (none) got.body.cancel().catch(() => {});
  return new Response(none ? null : got.body, { status: st >= 200 && st <= 599 ? st : 502, headers: out, ...(encoded ? { encodeBody: "manual" } : {}) });
}
/** The computer's answer: its first line, ":" and { status, headers }, and the rest as it comes. */
async function firstLine(stream) {
  const rd = stream.getReader(); let had = new Uint8Array(0);
  for (;;) {
    const at = had.indexOf(10);
    if (at >= 0) {
      let head; try { head = JSON.parse(dec.decode(had.subarray(1, at))); } catch { return null; }
      if (!head || !Array.isArray(head.headers)) return null;
      const rest = had.subarray(at + 1);
      return { head, body: new ReadableStream({ start(c) { if (rest.length) c.enqueue(rest); }, async pull(c) { const x = await rd.read().catch(() => ({ done: true })); if (x.done) c.close(); else c.enqueue(x.value); }, cancel(e) { return rd.cancel(e); } }) };
    }
    const x = await rd.read(); if (x.done || had.length > 1 << 20) return null;
    const j = new Uint8Array(had.length + x.value.length); j.set(had); j.set(x.value, had.length); had = j;
  }
}
