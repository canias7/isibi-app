// THE OFFICIAL SEARCH SERVICES MATE CAN ASK (2026-12-25), each off until its switch or key is set on the Worker. Without them Mate
// searches the web and uses its browser, as always.
//   products  Shop's catalogue for agents (https://shop.dev/docs/search): SHOP_SEARCH "on". It needs no key and costs nothing.
//   flights   Duffel (https://duffel.com/docs): DUFFEL_KEY, the owner's access token.
//   hotels    Duffel Stays: the same key and DUFFEL_STAYS "on" (Duffel opens Stays to an account when it is asked to).
// What comes back is data from shops and airlines. Its prices are the service's own, kept by the app, so Mate can't change them.
import { cleanMoney, parseMoney, siteOf, moneyText } from "../container/gloopy-shop.mjs";
import { keepOffers } from "./gloopy-purchases.mjs";

export const SHOP_MCP = "https://mcp.shop.com/", DUFFEL = "https://api.duffel.com";
export const findersOn = (env) => [...(env && env.SHOP_SEARCH === "on" ? ["products"] : []), ...(env && env.DUFFEL_KEY ? ["flights", ...(env.DUFFEL_STAYS === "on" ? ["hotels"] : [])] : [])];
const line = (t, n) => String(t == null ? "" : t).replace(/[\p{Cf}\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, n);
const DAY = /^20\d\d-\d\d-\d\d$/, no = (error) => ({ error });

/** One call to Shop's server (it keeps no session) → the tool's document. `token`: a signed-in person's (gloopy-wallets.mjs). */
export async function shopCall(name, args, { fetchFn = fetch, token = "" } = {}) {
  const r = await fetchFn(SHOP_MCP, { method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/call", "Mcp-Name": name, ...(token ? { authorization: "Bearer " + token } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "go-farther-mate", version: "1.0.0" }, "io.modelcontextprotocol/clientCapabilities": {} } } }) });
  if (r.status === 401) throw Object.assign(new Error("signed out"), { signedOut: true });
  const d = await r.json().catch(() => null), res = d && d.result;
  if (!r.ok || !res || res.isError) throw new Error(line((d && d.error && d.error.message) || (res && res.content && res.content[0] && res.content[0].text) || "it answered " + r.status, 200));
  return res.structuredContent || JSON.parse(res.content[0].text);
}
async function products(s, { fetchFn }) {
  const currency = /^[A-Z]{3}$/.test(s.currency || "") ? s.currency : "", max = s.max_price && currency ? parseMoney(s.max_price, currency) : null;
  if (!line(s.query, 200)) return no("give query: what to look for");
  const d = await shopCall("search_catalog", { catalog: { query: line(s.query, 200), context: { ...(/^[A-Z]{2}$/.test(s.country || "") ? { address_country: s.country } : {}), ...(currency ? { currency } : {}) }, ...(max ? { filters: { price: { max: max.amount } } } : {}), pagination: { limit: 10 } } }, { fetchFn });
  const list = (d.products || []).map((p) => {
    const v = (p.variants || [])[0] || {}, m = [...(v.media || []), ...(p.media || [])].find((x) => x && typeof x.url === "string" && (!x.type || x.type === "image"));
    return { name: p.title, url: v.url, price: cleanMoney(v.price), from: v.seller && v.seller.name, picture: m && m.url, ...(p.rating && p.rating.value ? { rating: p.rating.value, reviews: p.rating.count } : {}), facts: (v.options || []).map((o) => ({ label: o.name, value: o.label })), ...(v.availability && v.availability.available === false ? { gone: true } : {}) };
  });
  return { list, from: "Shop", note: (d.messages || []).filter((m) => m && m.type === "warning").map((m) => line(m.content, 200)).join(" ") };
}
const duffel = async (env, path, data, fetchFn) => {
  const r = await fetchFn(DUFFEL + path, { method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000), headers: { "content-type": "application/json", accept: "application/json", "Duffel-Version": "v2", authorization: "Bearer " + env.DUFFEL_KEY }, body: JSON.stringify({ data }) }), d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new Error(line((d && d.errors && d.errors[0] && d.errors[0].message) || "it answered " + r.status, 200));
  return d.data;
};
const clock = (t) => { const m = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/.exec(String(t || "")); return m ? m[1].slice(5) + " " + m[2] : ""; };
const took = (t) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(String(t || "")); return m ? (Number(m[1] || 0) * 24 + Number(m[2] || 0)) + " h " + Number(m[3] || 0) + " min" : ""; };
const rule = (r, w) => (!r ? "" : r.allowed === false ? "No " + w : r.allowed === true ? (Number(r.penalty_amount) > 0 && r.penalty_currency ? w[0].toUpperCase() + w.slice(1) + " for " + moneyText(parseMoney(r.penalty_amount, r.penalty_currency)) : Number(r.penalty_amount) === 0 ? "Free " + w : "") : "");
async function flights(s, { env, fetchFn }) {
  const from = String(s.from || "").toUpperCase(), to = String(s.to || "").toUpperCase();
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return no("give from and to as airport or city codes, such as LIS and JFK");
  if (!DAY.test(s.start || "") || (s.end && !DAY.test(s.end))) return no("give start (and end for a return) as YYYY-MM-DD");
  const n = Math.max(1, Math.min(9, Math.round(Number(s.people)) || 1)), cabin = ["economy", "premium_economy", "business", "first"].includes(s.cabin) ? s.cabin : "economy";
  const d = await duffel(env, "/air/offer_requests?return_offers=true&supplier_timeout=15000", { slices: [{ origin: from, destination: to, departure_date: s.start }, ...(s.end ? [{ origin: to, destination: from, departure_date: s.end }] : [])], passengers: Array.from({ length: n }, () => ({ type: "adult" })), cabin_class: cabin }, fetchFn);
  const page = "https://www.google.com/travel/flights?q=" + encodeURIComponent("Flights from " + from + " to " + to + " on " + s.start + (s.end ? " through " + s.end : ""));
  const list = (d.offers || []).map((o) => ({ o, price: parseMoney(o.total_amount, o.total_currency) })).filter((x) => x.price).sort((a, b) => a.price.amount - b.price.amount).slice(0, 10).map(({ o, price }) => {
    const leg = (x) => { const g = x.segments || []; return clock(g[0] && g[0].departing_at) + " → " + clock(g.length && g[g.length - 1].arriving_at); }, out = (o.slices || [])[0] || {}, back = (o.slices || [])[1], first = (out.segments || [])[0] || {};
    const bags = ((first.passengers || [])[0] || {}).baggages, stops = (x) => Math.max(0, (x.segments || []).length - 1), c = o.conditions || {};
    return { name: line(o.owner && o.owner.name, 60) + " " + (out.segments || []).map((g) => ((g.marketing_carrier || {}).iata_code || "") + (g.marketing_carrier_flight_number || "")).join(", "), url: page, price, from: o.owner && o.owner.name,
      facts: [{ label: "Out", value: leg(out) }, { label: "Takes", value: took(out.duration) }, { label: "Stops", value: String(stops(out)) }, ...(back ? [{ label: "Back", value: leg(back) }] : []), ...(Array.isArray(bags) ? [{ label: "Bags", value: bags.filter((b) => b.quantity > 0).map((b) => b.quantity + " " + (b.type === "carry_on" ? "carry-on" : "checked")).join(", ") || "None included" }] : [])].filter((f) => f.value),
      cancel: [rule(c.refund_before_departure, "refund"), rule(c.change_before_departure, "changes")].filter(Boolean).join(". ") };
  });
  return { list, from: "Duffel", note: "Prices are for " + n + (n === 1 ? " person" : " people") + " in all. Book on the airline's own site: its price there may differ." };
}
async function hotels(s, { env, fetchFn }) {
  const latitude = Number(s.latitude), longitude = Number(s.longitude);
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) || s.latitude === undefined) return no("give latitude and longitude: the middle of the area");
  if (!DAY.test(s.start || "") || !DAY.test(s.end || "") || s.end <= s.start) return no("give start (check-in) and end (check-out) as YYYY-MM-DD");
  const n = Math.max(1, Math.min(8, Math.round(Number(s.people)) || 1)), nights = Math.round((Date.parse(s.end) - Date.parse(s.start)) / 86400e3);
  const d = await duffel(env, "/stays/search", { rooms: 1, location: { radius: 5, geographic_coordinates: { latitude, longitude } }, check_in_date: s.start, check_out_date: s.end, guests: Array.from({ length: n }, () => ({ type: "adult" })) }, fetchFn);
  const list = (d.results || []).slice(0, 10).map((x) => { const a = x.accommodation || {}, ad = (a.location || {}).address || {}; return { name: a.name, url: "https://www.google.com/travel/search?q=" + encodeURIComponent(line(a.name, 100) + " " + line(ad.city_name, 60)), price: parseMoney(x.cheapest_rate_total_amount, x.cheapest_rate_currency), picture: ((a.photos || [])[0] || {}).url, ...(a.review_score ? { rating: a.review_score, of: 10, reviews: a.review_count } : {}), facts: [...(a.rating ? [{ label: "Stars", value: String(a.rating) }] : []), { label: "Stay", value: nights + (nights === 1 ? " night" : " nights") }, ...(ad.line_one ? [{ label: "Where", value: line(ad.line_one, 80) }] : [])] }; }).filter((x) => x.price);
  return { list, from: "Duffel", note: "Each price is for the whole stay, " + n + (n === 1 ? " adult" : " adults") + ". Book on the hotel's own site or a booking site: its price there may differ." };
}
/** A search asked for by Mate's computer → { ok, options, from, note } | { error }. Its results are kept with their prices (gloopy-purchases.mjs). */
export async function findOffers(env, bucket, uid, s, { fetchFn = fetch, now = Date.now() } = {}) {
  const kind = String((s && s.kind) || "");
  if (!findersOn(env).includes(kind)) return no("no search service for " + (kind || "that") + " is switched on");
  let r;
  try { r = await { products, flights, hotels }[kind](s, { env, fetchFn }); } catch (e) { return no("the search service didn't answer (" + line(e && e.message, 120) + ")"); }
  if (r.error) return r;
  const list = r.list.filter((x) => line(x.name, 1) && siteOf(x.url)).map((x) => ({ ...x, name: line(x.name, 160), at: now, site: siteOf(x.url), facts: (x.facts || []).map((f) => ({ label: line(f.label, 30), value: line(f.value, 120) })).filter((f) => f.label && f.value).slice(0, 8), ...(x.from ? { from: line(x.from, 60) } : {}), ...(x.cancel ? { cancel: line(x.cancel, 160) } : {}) }));
  if (!list.length) return { ok: true, options: [], from: r.from };
  const kept = await keepOffers(bucket, uid, list.map((x) => ({ ...x, found: kind, full: x })), { env, now });
  return { ok: true, options: list.map((x, i) => ({ ...x, id: kept.options[i].id })), from: r.from, ...(r.note ? { note: r.note } : {}) };
}
