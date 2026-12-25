// A COMPANY'S WEB DOMAIN AND ITS METADATA LINK (2026-12-25): the two things the outside world is asked while a team sets up its
// company's sign-in. Both are given by a person, so both are checked here before anything is believed or fetched.
//
// THE DOMAIN: a line of text only its owner can put in its settings (DNS, a TXT record on the domain itself). Asked over HTTPS from a public
// name service. One team can have a domain; who has it is kept in one object named by the domain (team-secure.mjs, sec.claim).
import { team } from "./team-ledger.mjs";

export const TXT_PREFIX = "gofarther-domain-verification=";
/** Mail anybody can sign up for, and shared names nobody owns: never a company's. */
const PUBLIC_MAIL = new Set(("gmail.com googlemail.com outlook.com hotmail.com live.com msn.com passport.com yahoo.com ymail.com rocketmail.com yahoo.co.uk yahoo.fr yahoo.de yahoo.es yahoo.it yahoo.co.jp yahoo.co.in yahoo.com.br yahoo.ca hotmail.co.uk hotmail.fr hotmail.de hotmail.es hotmail.it live.co.uk live.fr live.nl outlook.fr outlook.de outlook.es outlook.it icloud.com me.com mac.com aol.com aim.com proton.me protonmail.com protonmail.ch pm.me tutanota.com tutanota.de tuta.io tuta.com gmx.com gmx.net gmx.de gmx.at gmx.ch web.de mail.com email.com usa.com zoho.com zohomail.com yandex.com yandex.ru ya.ru mail.ru inbox.ru list.ru bk.ru rambler.ru qq.com foxmail.com 163.com 126.com yeah.net sina.com sohu.com naver.com daum.net hanmail.net nate.com rediffmail.com t-online.de freenet.de arcor.de orange.fr wanadoo.fr free.fr laposte.net sfr.fr libero.it virgilio.it tiscali.it alice.it tin.it terra.com.br uol.com.br bol.com.br ig.com.br comcast.net verizon.net att.net sbcglobal.net bellsouth.net cox.net charter.net earthlink.net btinternet.com sky.com virginmedia.com talktalk.net ntlworld.com blueyonder.co.uk shaw.ca rogers.com sympatico.ca bigpond.com optusnet.com.au telus.net hey.com fastmail.com fastmail.fm hushmail.com mailinator.com guerrillamail.com 10minutemail.com yopmail.com tempmail.com trashmail.com duck.com relay.firefox.com mozmail.com privaterelay.appleid.com seznam.cz wp.pl o2.pl onet.pl interia.pl ziggo.nl kpnmail.nl planet.nl telenet.be skynet.be bluewin.ch").split(" "));
const INSIDE = /(^|\.)(local|localhost|localdomain|internal|intranet|lan|home|corp|private|test|example|invalid|onion|alt|arpa)$/;

/** The name as it is looked up ("Bücher.de" → "xn--bcher-kva.de"), or "" when it is not a domain a company can have. */
export function cleanDomain(v) {
  let s = String(v || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^@/, "").replace(/\/.*$/, "").replace(/\.$/, "");
  if (!s || s.length > 253 || /[\s:@?#\\%[\]]/.test(s)) return "";
  try { s = new URL("https://" + s).hostname; } catch { return ""; }
  return /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(s) && !INSIDE.test(s) ? s : "";
}
export const isPublicMail = (name) => { const p = name.split("."); return p.some((_, i) => PUBLIC_MAIL.has(p.slice(i).join("."))); };

const SERVICES = ["https://cloudflare-dns.com/dns-query", "https://dns.google/resolve"];
/** What a public name service answers for `name`: { ok, data: [..] }. Only lines for this very name count: one that stands for another is no answer for TXT. */
export async function lookUp(name, type, { fetchFn = fetch } = {}) {
  const code = { A: 1, AAAA: 28, TXT: 16 }[type];
  for (const at of SERVICES) {
    try {
      const r = await fetchFn(at + "?name=" + encodeURIComponent(name) + "&type=" + type, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(6000) });
      if (!r.ok) continue;
      const d = await r.json();
      if (d.Status !== 0 && d.Status !== 3) continue;
      const own = (x) => String(x.name || "").toLowerCase().replace(/\.$/, "") === name;
      return { ok: true, data: (Array.isArray(d.Answer) ? d.Answer : []).filter((x) => x && x.type === code && (type !== "TXT" || own(x))).map((x) => String(x.data || "")) };
    } catch { /* the next one */ }
  }
  return { ok: false, data: [] };
}
const txtOf = (v) => (/^"/.test(v) ? [...v.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1")).join("") : v).trim();
/** Is the team's line there? true, false, or null (could not be asked). */
export async function domainProved(name, token, o) {
  const r = await lookUp(name, "TXT", o);
  return r.ok ? r.data.some((v) => txtOf(v) === TXT_PREFIX + token) : null;
}
/** The domain made this team's alone. False: another team has it (one that is gone, or gave it up, has not). */
export async function takeDomain(env, id, name) {
  const key = "domain:" + name;
  const r = await team(env, key, "sec.claim", { team: id });
  if (r.ok) return true;
  if ((await team(env, r.holder, "sec.holds", { name })).holds) return false;
  return (await team(env, key, "sec.claim", { team: id, from: r.holder })).ok;
}
export const dropDomain = (env, id, name) => team(env, "domain:" + name, "sec.unclaim", { team: id });
/** The team that has a domain, or "". */
export const teamOfDomain = async (env, name) => (name && !isPublicMail(name) ? (await team(env, "domain:" + name, "sec.holder")).holder : "");

// ── THE METADATA LINK ── Only a public https address, looked up before it is asked, each step of a redirect too; read up to a size.
export const METADATA_MAX = 512 * 1024;
export function privateIp(ip) {
  const v = String(ip).toLowerCase(), m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (m) { const [a, b, c] = m.slice(1).map(Number); return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113); }
  // (Of the other kind only the public range, 2000::/3, without the parts that wrap or stand for other addresses.)
  return !/^[23][0-9a-f]{3}:/.test(v) || /^(2001:0{0,3}:|2001::|2001:0?db8:|2001:0?[12][0-9a-f]:|2002:|3fff:)/.test(v);
}
/** The link as a URL when it may be asked; otherwise a word: "link" or "private". */
async function publicUrl(raw, o) {
  let u; try { u = new URL(String(raw || "").trim()); } catch { return "link"; }
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.href.length > 2000) return "link";
  const h = u.hostname.replace(/\.$/, "");
  if (h.startsWith("[") || /^[\d.]+$/.test(h) || !cleanDomain(h)) return "private";
  const [a, b] = await Promise.all([lookUp(h, "A", o), lookUp(h, "AAAA", o)]), all = [...a.data, ...b.data];
  if (!a.ok && !b.ok) return "down";
  return all.length && !all.some(privateIp) ? u : all.length ? "private" : "link";
}
export const looksLikeMetadata = (x) => /<([\w.-]+:)?EntityDescriptor[\s>]/.test(x) && !/<!DOCTYPE|<!ENTITY/i.test(x);
/** The file at a metadata link: { url, xml } or { why }. */
export async function readMetadata(raw, { fetchFn = fetch } = {}) {
  let next = raw;
  for (let i = 0; i < 4; i++) {
    const u = await publicUrl(next, { fetchFn });
    if (typeof u === "string") return { why: u };
    let r;
    try { r = await fetchFn(u.href, { redirect: "manual", headers: { accept: "application/samlmetadata+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(10000) }); } catch { return { why: "down" }; }
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { try { next = new URL(r.headers.get("location"), u).href; } catch { return { why: "link" }; } continue; }
    if (!r.ok || !r.body) return { why: "down" };
    if (Number(r.headers.get("content-length")) > METADATA_MAX) return { why: "big" };
    const rd = r.body.getReader(), parts = []; let n = 0;
    try { for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.byteLength; if (n > METADATA_MAX) { rd.cancel().catch(() => {}); return { why: "big" }; } parts.push(value); } } catch { return { why: "down" }; }
    const xml = new TextDecoder().decode(await new Blob(parts).arrayBuffer());
    // (The link kept is the one given, or where it ended: never one of the steps between.)
    return looksLikeMetadata(xml) ? { url: u.href, xml } : { why: "xml" };
  }
  return { why: "link" };
}
