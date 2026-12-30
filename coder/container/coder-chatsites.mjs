// SITES ALLOWED FOR ONE CHAT (2026-12-30): the ask card has no "don't ask again", so Allow on a web page's card is for that site for the rest of the chat.
// Kept in memory with the chat's own service, as the sites its browser was allowed: never a rule, never another chat's. (The browser's: coder-chrome.mjs, siteGate.)
//   kept   Map of host → what asked when it was allowed: the rule's text, or "" for none
//   → { may, ok, keep }: whether a yes may be kept at all, whether one stands, and keeping it; null for an address with no site.
// The site is the host the card names, with its port when it has one of its own; http and https are one. A parent, a sibling and the site a page sends on to ask
// for themselves. A yes stands only while the same thing asks: a row or a rule switched to Ask later asks again. An ask rule on what is asked of a page
// (WebFetch(prompt:…)) is not about the site, and asks each time.
export function chatSite(kept, url, dec, { auto = false } = {}) {
  let host = "";
  try { const u = new URL(String(url)); host = /^https?:$/.test(u.protocol) ? u.host.toLowerCase().replace(/\.+$/, "") : ""; } catch { host = ""; }
  if (!host || !(kept instanceof Map) || !dec) return null;
  if (dec.verdict === "allow" && !auto) kept.delete(host); // (a rule allows it now: back on Ask, it asks)
  const by = dec.byRule ? String(dec.rule || "environment") : "", may = !/^WebFetch\((?!domain:)/.test(by);
  return { may, ok: may && dec.verdict === "ask" && kept.get(host) === by, keep: () => { if (may) kept.set(host, by); } };
}
