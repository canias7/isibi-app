// MATE'S REAL PAGE OVER ITS REAL SERVER SIDE, FOR TESTS (2026-12-24): one-site.mjs's page, with everything it asks about Mate answered by
// (`rig`: another page's, for a second window of the same account.) Coder's Worker, host and machine service in this process (mate-rig.mjs). Only the model is a stand-in. No network, no AI call.
import { handleCoder } from "../../src/coder-routes.mjs";
import { oneSite } from "./one-site.mjs";
import { rig } from "./mate-rig.mjs";
export async function matePage(browser, o = {}) {
  const r = o.rig || await rig(), x = await oneSite(browser, { dark: false, gloopy: {}, ...o }), { p } = x; r.pageAsks = [];
  p.setDefaultTimeout(60_000);
  await p.route(/\/api\/coder\/(?:projects\/gloopy-|(?:gloopy|mate-skills|owner-skills|plugins|connectors|settings)(?:[/?]|$))/, async (route) => {
    const q = route.request(), u = new URL(q.url()), method = q.method();
    r.pageAsks.push(method + " " + u.pathname.slice("/api/coder".length) + u.search);
    if (r.cut) return route.abort().catch(() => {});
    const h = q.headers(); delete h["accept-encoding"];
    const res = await handleCoder(new Request("https://gofarther.dev" + u.pathname + u.search, { method, headers: { ...h, authorization: "Bearer ok", "x-user": "u1" }, ...(method === "GET" || method === "HEAD" ? {} : { body: q.postDataBuffer() || "" }) }), r.env, {}, r.deps).catch((e) => new Response(JSON.stringify({ error: String(e) }), { status: 500 }));
    await route.fulfill({ status: res.status, contentType: res.headers.get("content-type") || "application/json", headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }).catch(() => {});
  });
  await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls :is(#cdForm, .gls-start, .gls-ended)", { state: "attached" });
  // (With no Mates yet the page says how to make one, 2026-12-26: the starting Mate's own chat is opened here, unless the test is about that: `fresh`.)
  if (!o.fresh && (await p.locator("#gfGloopyApp .gls-start").count())) { await p.evaluate(() => window.GloopyView.show("gloopy-main")); await p.waitForSelector("#gfGloopyApp.gls #cdForm", { state: "attached" }); }
  // (A phone opens on its list, 2026-12-25: the chat under it, unless the test asks for the list.)
  if (!o.list) await p.evaluate(() => { if (window.gfPhoneUI && window.gfPhoneUI.listOpen()) window.dispatchEvent(new CustomEvent("gf:side", { detail: false })); });
  return { ...x, r, end: async () => { await x.ctx.close(); if (!o.rig) r.stop(); } };
}
