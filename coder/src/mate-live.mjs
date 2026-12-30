// LIVE PAGES, THE WORKER'S SIDE (2026-12-25; container/mate-live.mjs). What a page may read again and run is kept beside it:
//   coder/<uid>/gloopy/live/<page>.json   { values, buttons, now: { <value id>: { text, at, error } }, at }
//
// WHO MAY DO WHAT. The page's code keeps its sandbox and never holds a sign-in: it only says "button X was pressed" to the window around
// it. That window asks the owner Run or Cancel, with the button's real work as kept here, then calls POST …/pages with the owner's own
// sign-in. Anyone else sees the saved values, and no buttons.
import { getJson, putJson, updateJson } from "./coder-store.mjs";
import { readConnectors, connectorsNow, callTool, mateMode, asksAlways, offWords } from "./coder-mcp.mjs";
import { cleanLive, valueOf } from "../container/mate-live.mjs";
import { matePages } from "./mate-pages.mjs";
import { permsHere } from "./team-shared.mjs";
import { startPurchase, placePurchase, donePurchase, limitSays } from "./gloopy-purchases.mjs";
import { plainLook, foreverLook } from "../container/gloopy-check.mjs";
import { permissionLabel } from "../container/gloopy-permissions.mjs";
import { priceGiven, moneyWent, overCard, NO_PRICE } from "../container/gloopy-money.mjs";
import { toolTitle } from "../container/connector-input.mjs";
import { isWho, keyOf as fieldOf } from "../container/mate-no.mjs";
import { isMail, blankCodes, codesMode } from "../container/gloopy-codes.mjs";

const PAGE = /^p[a-z0-9]{10}$/, FRESH_MS = 60_000, RUNS_PER_HOUR = 60;
const key = (uid, id) => "coder/" + uid + "/gloopy/live/" + id + ".json";
const clean = (r) => { const c = r && cleanLive(r, (t) => (typeof t === "string" && t ? { tool: t, reads: true } : null)); if (!c || !c.live) return null; for (const k of ["values", "buttons"]) c.live[k].forEach((x, i) => { if (!x.routine) { x.plugin = String(r[k][i].plugin || ""); if (r[k][i].account) x.account = String(r[k][i].account); const w = r[k][i].whose; if (w && typeof w === "object") x.whose = { app: String(w.app || ""), url: String(w.url || ""), as: String(w.as || ""), ...(w.none === true ? { none: true } : {}) }; } }); return c.live; };
export async function readLive(bucket, uid, id) { const r = PAGE.test(String(id)) ? await getJson(bucket, key(uid, id), null) : null, l = clean(r); return l && { ...l, now: (r.now && typeof r.now === "object" && r.now) || {}, ran: Array.isArray(r.ran) ? r.ran : [] }; }
/** Published pages: each one's `live` kept, changed, or (null) taken away. (Only for pages a Mate made.) */
export async function keepLive(bucket, uid, requests) {
  const have = new Set((await matePages(bucket, uid)).map((p) => p.id));
  for (const r of (Array.isArray(requests) ? requests : []).slice(0, 5)) {
    if (!r || !have.has(r.id) || r.live === undefined) continue;
    const l = clean(r.live), was = l ? await readLive(bucket, uid, r.id) : null;
    if (!l) { await dropLive(bucket, uid, r.id); continue; }
    // (Which account each uses, of an app with several, is kept with it: said in its input, or the only one ticked. 2026-12-27.)
    const apps = await readConnectors(bucket, uid, "mates").catch(() => []);
    for (const x of [...l.values, ...l.buttons]) { const c = x.plugin && apps.find((y) => y.id === x.plugin), a = c && (c.accounts ? (c.accounts.find((y) => y.id === x.input.account || y.id === x.input.connector_account) || {}).id : c.aid); if (a) x.account = a; const w = c && whoseOf(c, a); if (w) x.whose = w; else delete x.whose; }
    // (A value read the same way as before keeps what was read last.)
    const same = (v) => was && was.values.some((w) => JSON.stringify(w) === JSON.stringify(v));
    await putJson(bucket, key(uid, r.id), { ...l, now: Object.fromEntries(l.values.filter(same).map((v) => [v.id, was.now[v.id]]).filter((x) => x[1])), ran: was ? was.ran : [] });
  }
}
export const dropLive = async (bucket, uid, id) => { if (typeof bucket.delete === "function") await bucket.delete(key(uid, id)); };

/**
 * THE APP A VALUE OR BUTTON USES, as it is now: by its id; disconnected and connected again it has a new one, and is then the one of its name and
 * address, as an alert's is (itsApp), and only with the same account: the one it was set up with, by the address its service said. Else
 * none, and the page says to ask the Mate. 2026-12-29. → { c, account } (`account`: its id now) or null.
 */
function appOf(x, list) {
  const c = list.find((y) => y.id === x.plugin), old = c ? { c, account: x.account || "" } : null;
  if (c && (!x.account || (c.every || [{ id: c.aid || c.id }]).some((a) => a.id === x.account))) return old;
  const w = x.whose, low = (t) => String(t || "").trim().toLowerCase(); if (!w || !w.url || !(w.as || w.none)) return old;
  const there = list.filter((y) => y.url === w.url && low(y.name) === low(w.app));
  if (w.none) return there.length === 1 && (there[0].auth || "none") === "none" && !there[0].every ? { c: there[0], account: "" } : old;
  const hits = there.flatMap((y) => (y.every || [{ id: y.aid || y.id, as: y.as, box: y.box }]).filter((a) => a.box && low(a.as) === low(w.as)).map((a) => ({ c: y, account: a.id })));
  return hits.length === 1 ? hits[0] : old;
}
/** Whose account it is, kept with it for `appOf`: { app, url, as } as the service said it, { …, none: true } for an app nobody signs in to; null: not known, so it is never followed. */
function whoseOf(c, account) {
  const a = c.every ? c.every.find((z) => z.id === (account || c.id)) : c, base = { app: c.name, url: c.url };
  return a && a.as ? { ...base, as: a.as } : !c.every && (c.auth || "none") === "none" ? { ...base, as: "", none: true } : null;
}
/** Its input for that account: where the account is said in it, the one of now. */
const inputNow = (x, account) => (x.account && account !== x.account ? Object.fromEntries(Object.entries(x.input).map(([k, v]) => [k, ["account", "connector_account"].includes(k) && v === x.account ? account : v])) : x.input);
/** The person's rows, as they are now. */
const rowsOf = async (bucket, uid) => permsHere(bucket, uid, await getJson(bucket, "coder/" + uid + "/gloopy/permissions.json", null));
// (A SIGN-IN CODE in a value from email is hidden as in an alert, also in one kept from before. 2026-12-29.)
const saved = (l, perms, apps = []) => l.values.map((v) => ({ id: v.id, name: v.name, text: hidden((l.now[v.id] && l.now[v.id].text) || "", { connector: ((appOf(v, apps) || {}).c || {}).name, tool: v.tool }, perms), at: (l.now[v.id] && l.now[v.id].at) || 0, error: (l.now[v.id] && l.now[v.id].error) || "" }));
const hidden = (text, tool, perms) => (text && isMail(tool, text) ? blankCodes(text, codesMode(perms)).text : text);
/**
 * WHAT A BUTTON'S STEP IS (2026-12-29), by its app's own words and what it is given, without AI: the rows it falls under, and money. The person pressed
 * Run beside what it does, which is the answer to Ask; Never still holds, and so do the spending limits. → { never } | { pay?, total?, what? }
 */
function stepOf(c, t, input, perms) {
  const tool = { label: c.name + ": " + toolTitle(t), description: t.description, args: input }, own = plainLook({ tool: { ...tool, label: toolTitle(t) } }), kinds = new Set(t.readOnly === true ? own.filter((k) => k === "transfer") : own);
  if (t.readOnly !== true && foreverLook({ tool })) kinds.add("delete");
  const never = [...kinds].find((k) => perms[k] === "deny"); if (never) return { never: permissionLabel(never) + " is set to Never in Permissions." };
  const pay = kinds.has("transfer") ? "send" : kinds.has("buy") ? "buy" : ""; if (!pay) return {};
  const who = (Object.entries(input).find(([k, v]) => typeof v === "string" && v.trim() && isWho(fieldOf(k))) || [])[1];
  return { pay, total: priceGiven(input), what: pay === "send" ? "To " + String(who || "somebody").slice(0, 120) : toolTitle(t) };
}
/** What the owner's window is given: the values, and what each button really does. */
export async function liveFor(bucket, uid, id, schedules, { fetchFn = fetch } = {}) {
  const l = await readLive(bucket, uid, id); if (!l) return null;
  const list = l.buttons.some((b) => !b.routine) || l.values.length ? await readConnectors(bucket, uid, "mates") : [], jobs = l.buttons.some((b) => b.routine) ? (await schedules()).items : [];
  const perms = await rowsOf(bucket, uid), says = async (s) => { if (!s.pay) return ""; const x = await limitSays(bucket, uid, s.total, { fetchFn }); return x.over ? overCard(x.over) : x.unknown ? NO_PRICE : ""; };
  return { values: saved(l, perms, list), buttons: await Promise.all(l.buttons.map(async (b) => {
    if (b.routine) { const s = jobs.find((x) => x.id === b.routine); return { id: b.id, name: b.name, ...(s ? { what: "Runs “" + s.name + "” from your Schedule now.", detail: s.task } : { gone: "That was deleted from your Schedule." }) }; }
    const at = appOf(b, list), c = at && at.c; if (c && c.disabled) return { id: b.id, name: b.name, gone: offWords(c, "Its app") };
    const t = c && (c.tools || []).find((x) => x.name === b.tool);
    const who = c && c.every && (c.every.find((a) => a.id === (at.account || c.id)) || {}).name;
    const step = t ? stepOf(c, t, b.input, perms) : {}; if (step.never) return { id: b.id, name: b.name, gone: step.never };
    const limit = await says(step);
    return { id: b.id, name: b.name, ...(t ? { what: "Uses " + c.name + (who ? " · " + who : "") + ": " + toolTitle(t) + "." + (limit ? " " + limit : ""), detail: Object.entries(b.input).filter(([, v]) => !b.account || v !== b.account).map(([k, v]) => k + ": " + (typeof v === "string" ? v : JSON.stringify(v))).join("\n") } : { gone: "That app isn’t connected any more. Connected again? Ask your Mate to update this page." }) };
  })) };
}
/** A connected app's tool, asked as the owner: { text } or { error }. The app's own Never holds; for a value, so does Ask (nobody is there to answer). */
async function ask(env, bucket, uid, x, { value, perms, fetchFn, now, call = callTool }) {
  const l = await connectorsNow(bucket, uid, "mates"), at = appOf(x, l), c = at && !at.c.disabled ? at.c : null, t = c && (c.tools || []).find((y) => y.name === x.tool);
  if (!t) return { error: at && at.c.disabled ? offWords(at.c, "Its app") : "Its app isn’t connected any more. Connected again? Ask your Mate to update this page." };
  // (A button on Ask is its own question: it runs only after the owner pressed Run beside what it does.)
  const mode = mateMode(c, t), what = c.name + ": " + toolTitle(t);
  if (mode === "block") return { error: what + " is set to Never in Permissions." };
  if (value && mode !== "allow") return { error: what + " is set to Ask in Permissions, and a number refreshes with nobody there to ask." + (asksAlways(c, t) ? "" : " Set it to Always allow there to keep it fresh.") };
  if (value && !t.readOnly) return { error: "It can change things, so it is not read by itself." };
  const input = inputNow(x, at.account);
  // (MONEY FROM A BUTTON, 2026-12-29: held to the limits and written down first, as from a card.)
  const step = value ? {} : stepOf(c, t, input, perms); if (step.never) return { error: step.never, status: 403 };
  let order = null;
  if (step.pay) {
    const app = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "app", o = { perms, fetchFn, now };
    const s = await startPurchase(env, bucket, uid, { app: step.pay !== "send", kind: step.pay, site: app, shop: c.name, what: step.what, total: step.total }, o), p = s.ok ? await placePurchase(bucket, uid, s.order.id, o) : s;
    if (!p.ok) return { error: p.unsure ? "Something sent or bought in " + c.name + " before may have gone through. Settle it first, under Purchases in your Vault." : p.limit ? (step.total ? overCard((await limitSays(bucket, uid, step.total, { fetchFn, now })).over || "It is over your limit") : "You have a spending limit, and how much this sends isn’t known, so it can’t go through.") : "It wasn’t run: " + p.error + ".", status: 403 };
    order = s.order.id;
  }
  const went = async (r) => { if (!order) return ""; const w = moneyWent(r); if (w) await donePurchase(bucket, uid, order, { paid: w === "paid", looked: true, now }); return w ? "" : " It may have gone through, so it counts. Look in " + c.name + " before you press again, then settle it under Purchases in your Vault."; };
  try { const r = await call(env, bucket, uid, c.id, t.name, input, { fetchFn, now, side: "mates", account: at.account, one: c.id }); const maybe = await went(r); return r && r.isError ? { error: c.name + " did not answer: " + String(r.text || "").replace(/^error:\s*/i, "").replace(/\s+/g, " ").slice(0, 160) + (maybe ? "." + maybe : "") } : { text: hidden(String((r && r.text) || ""), { connector: c.name, tool: t.name }, perms) }; } catch { return { error: c.name + " could not be reached." + (await went(null)) }; }
}
/**
 * THE OWNER'S PRESSES (POST /projects/<chat>/pages): { refresh: page } reads its values again (at most once a minute); { run: page,
 * button } does what that button does, once, after Run was pressed. `on`: the Permissions row; `runJob(id)`: the API's own Run now.
 */
export async function livePress({ env, bucket, uid, body, on, fetchFn, now = Date.now(), runJob, schedules, call }) {
  const id = String(body.refresh || body.run), l = await readLive(bucket, uid, id), no = (error, status = 400) => ({ status, body: { error } });
  if (!l) return no("That page is not there any more.", 404);
  if (!on) return no("Live pages are set to Never in Permissions, so it shows what it had.", 403);
  const perms = await rowsOf(bucket, uid);
  if (body.refresh) {
    const last = Math.max(0, ...l.values.map((v) => Number((l.now[v.id] || {}).tried) || 0));
    if (now - last >= FRESH_MS || body.force === true && now - last >= 5000) {
      const got = await Promise.all(l.values.map((v) => ask(env, bucket, uid, v, { value: true, perms, fetchFn, now, call })));
      // (An answer that fails keeps the last value, with why.)
      l.values.forEach((v, i) => { const g = got[i], t = g.error ? "" : valueOf(g.text, v.pick), was = l.now[v.id] || {}; l.now[v.id] = t ? { text: t, at: now, tried: now } : { ...was, tried: now, error: g.error || "The answer didn’t have it." }; });
      // (Whose account each uses, for a page kept before that was, or that service said since.)
      const list = await readConnectors(bucket, uid, "mates").catch(() => []), know = (x) => { const c = x && x.plugin && list.find((y) => y.id === x.plugin), w = c && whoseOf(c, x.account); return w ? { ...x, whose: w } : x; };
      await updateJson(bucket, key(uid, id), (cur) => (cur ? { ...cur, values: (cur.values || []).map(know), buttons: (cur.buttons || []).map(know), now: { ...cur.now, ...l.now } } : undefined));
    }
    return { status: 200, body: { ok: true, live: { values: saved(l, perms, await readConnectors(bucket, uid, "mates").catch(() => [])) } } };
  }
  const b = l.buttons.find((x) => x.id === body.button); if (!b) return no("That button is not there any more.", 404);
  // (Counted by one writer at a time: two presses at the same moment are two.)
  let full = false; await updateJson(bucket, key(uid, id), (cur) => { if (!cur) return undefined; const ran = (Array.isArray(cur.ran) ? cur.ran : []).filter((t) => t > now - 3600_000); full = ran.length >= RUNS_PER_HOUR; return full ? undefined : { ...cur, ran: [...ran, now] }; }, { tries: 8 });
  if (full) return no("Its buttons were pressed " + RUNS_PER_HOUR + " times in the last hour. Try again later.", 429);
  if (b.routine) {
    if (!(await schedules()).items.some((x) => x.id === b.routine)) return no("That was deleted from your Schedule.", 404);
    const r = await runJob(b.routine), d = await r.json().catch(() => ({}));
    return r.status === 200 ? { status: 200, body: { ok: true, said: "Started. It answers in its chat." } } : no(d.error || "It could not be started.", r.status);
  }
  const r = await ask(env, bucket, uid, b, { perms, fetchFn, now, call });
  return r.error ? no(r.error, r.status || 502) : { status: 200, body: { ok: true, said: "Done." } };
}

// ── THE PAGE'S SIDE: a small script put in when the page uses any of it. No sign-in, nothing fetched. ──
const SCRIPT = "(function(){var V=__V__,D=document,$=function(s,r){return [].slice.call((r||D).querySelectorAll(s))};" +
  "function put(l){l.forEach(function(v){$('[data-live]').forEach(function(e){if(e.getAttribute('data-live')!==v.id)return;if(v.text)e.textContent=v.text;e.title=v.error?v.error:v.at?'Updated '+new Date(v.at).toLocaleString():''})})}" +
  "function tab(b,go){var all=$('[data-tab]').filter(function(x){return x.parentNode===b.parentNode}),n=b.getAttribute('data-tab');all.forEach(function(x){var on=x===b,p=$('[data-panel]').filter(function(y){return y.getAttribute('data-panel')===x.getAttribute('data-tab')});x.setAttribute('role','tab');x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;p.forEach(function(y){y.hidden=!on;y.setAttribute('role','tabpanel')})});if(go)b.focus()}" +
  "function start(){put(V);var seen=[];$('[data-tab]').forEach(function(b){if(seen.indexOf(b.parentNode)<0){seen.push(b.parentNode);b.parentNode.setAttribute('role','tablist');tab(b)}});" +
  "$('[data-filter]').forEach(function(i){i.addEventListener('input',function(){var t=null;try{t=D.querySelector(i.getAttribute('data-filter'))}catch(e){}if(!t)return;var q=i.value.trim().toLowerCase(),r=$('tbody tr',t);if(!r.length)r=$('tr',t).filter(function(x){return !x.querySelector('th')});if(!r.length)r=[].slice.call(t.children);r.forEach(function(x){x.hidden=!!q&&x.textContent.toLowerCase().indexOf(q)<0})})})}" +
  "D.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-tab],[data-run]');if(!b)return;if(b.hasAttribute('data-tab'))return tab(b);if(e.isTrusted&&window.parent!==window&&D.documentElement.hasAttribute('data-live-owner'))window.parent.postMessage({mateLive:{run:b.getAttribute('data-run')}},'*')});" +
  "D.addEventListener('keydown',function(e){var b=e.target.closest&&e.target.closest('[data-tab]'),k={ArrowRight:1,ArrowLeft:-1}[e.key];if(!b||!k)return;var l=$('[data-tab]').filter(function(x){return x.parentNode===b.parentNode});e.preventDefault();tab(l[(l.indexOf(b)+k+l.length)%l.length],true)});" +
  "window.addEventListener('message',function(e){var m=e.source===window.parent&&e.data&&e.data.mateLive;if(!m)return;if(m.owner)D.documentElement.setAttribute('data-live-owner','');if(m.values)put(m.values)});" +
  "function go(){start();if(window.parent!==window)window.parent.postMessage({mateLive:{ready:true}},'*')}if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',go);else go()})();";
/** A Mate's page as it is served, with this script in it when it uses any of it: { html, live }. `live`: it has values or buttons (such a page never gets an old page's looser picture rules, so what it reads can't leave in an address). */
export async function withLive(bucket, uid, id, html) {
  const l = await readLive(bucket, uid, id); if (!l && !/\sdata-(?:tab|filter)=/i.test(html)) return { html, live: false };
  const perms = l ? await rowsOf(bucket, uid) : null, apps = l ? await readConnectors(bucket, uid, "mates").catch(() => []) : [];
  const add = "<style>[hidden]{display:none!important}html:not([data-live-owner]) [data-run]{display:none!important}</style><script>" + SCRIPT.replace("__V__", () => JSON.stringify(l ? saved(l, perms, apps).map(({ id: i, text, at }) => ({ id: i, text, at })) : []).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, " ")) + "</script>";
  return { html: /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + add) : /^\s*<!doctype[^>]*>/i.test(html) ? html.replace(/^\s*<!doctype[^>]*>/i, (m) => m + add) : add + html, live: !!l };
}
