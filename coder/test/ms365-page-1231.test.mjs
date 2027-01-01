// MICROSOFT 365 ON THE CONNECTORS PAGE (2026-12-31): in Discover only with its two keys, signed in to on a made-up Microsoft, its own page with every tool
// on Ask for a Mate, and a company that has to approve first, said on the page with the link to send. For Mates and for Coder, on a computer and a phone.
// Drawn in Chromium over the Worker's own routes. MS365_SHOT=<dir> saves pictures.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, misfits } from "./phone-site.mjs";
import { connectors, rec, done, M } from "./fixtures/connectors-page.mjs";
import { microsoft, account, KEYS } from "./fixtures/graph-rig.mjs";
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 180_000 }, f);
after(done);
const SHOT = process.env.MS365_SHOT || "", NAME = "Microsoft 365", READY = /Microsoft 365 is connected|the connector is ready/; if (SHOT) mkdirSync(SHOT, { recursive: true });
const shot = async (x, n) => { if (SHOT) { await x.p.waitForTimeout(300); await x.p.screenshot({ path: SHOT + "/" + n + ".png" }); } };
const HAVE = () => [rec("cstripe001", "Stripe"), rec("cairtab001", "Airtable")];
/** The website on a phone. (In the phone app a sign-in opens in its own browser sheet, and that says the same: OW8 in own-connectors-1231.) */
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
/** The page, with Microsoft's own sign-in page made up: Accept, Not for me, and one that needs an administrator. */
async function at(o = {}) {
  const x = await connectors({ have: HAVE(), w: microsoft(account("ana@contoso.test", { name: "Ana" })), keys: KEYS, ...(o.phone ? { ua: UA } : {}), ...o });
  await x.p.context().route("https://login.microsoftonline.com/**", (r) => { const u = new URL(r.request().url()); x.went = u; const to = u.searchParams.get("redirect_uri"), s = encodeURIComponent(u.searchParams.get("state")), no = (n) => to + "?error=access_denied&error_description=" + encodeURIComponent("AADSTS" + n + ": made up") + "&state=" + s; return r.fulfill({ contentType: "text/html", body: "<h1>Sign in</h1><a id=yes href='" + to + "?code=ok&state=" + s + "'>Accept</a> <a id=company href='" + no(90094) + "'>Needs approval</a> <a id=no href='" + no(65004) + "'>Cancel</a>" }); });
  await x.p.waitForSelector(".mcx-row[data-row]"); return x;
}
const find = async (x) => { await x.p.click('[data-cx-tab="discover"]'); await x.p.fill(".cx-search input", "microsoft"); };
const note = (p, re) => p.waitForFunction((s) => { const n = [...document.querySelectorAll(".mcx .cx-note")].find((e) => !e.hidden && e.offsetParent); return n && new RegExp(s).test(n.textContent) && n.textContent; }, re.source).then((h) => h.jsonValue());
const end = async (x) => { assert.deepEqual(x.errors, []); await x.end(); };

T("MP1 Discover has it only with both keys, as any other card, with Microsoft's own sign; connected, its page says whose it is and has each tool on Ask for a Mate; on a computer and a phone, in the light and the dark", async () => {
  const none = await at({ keys: {} }); await find(none); assert.equal(await none.row(NAME).count(), 0); await end(none);
  for (const phone of [false, true]) for (const dark of [false, true]) {
    const x = await at({ phone, dark }), { p } = x, tag = (phone ? "phone" : "computer") + (dark ? "-dark" : ""); await find(x); const row = x.row(NAME); assert.equal(await row.count(), 1); assert.equal(await row.locator(".mcx-ty").innerText(), "Web");
    assert.match(await row.locator("img").getAttribute("src"), /logos\/microsoft\.svg/); assert.ok(await row.locator("img").evaluate((i) => i.decode().then(() => i.naturalWidth > 0)), "its sign is drawn"); let m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); await shot(x, "discover-" + tag);
    await row.locator('[data-cx="connect"]').click(); await p.waitForSelector("#yes"); assert.equal(x.went.pathname, "/common/oauth2/v2.0/authorize"); await p.click("#yes"); await note(p, READY); await shot(x, "connected-" + tag);
    await x.row(NAME).locator("button").click(); await p.waitForSelector(".mcx-m li"); const t = await p.innerText(".mcx"); assert.match(t, /ana@contoso\.test/); assert.match(t, /Send mail/); assert.match(t, /Write cells of a workbook/); assert.doesNotMatch(t, /gofarther\.dev|graph\.microsoft|Custom connector/);
    const on = await p.$$eval("[data-cx-tool] input:checked", (l) => l.map((i) => i.value)); assert.equal(on.length, 45); assert.deepEqual([...new Set(on)], ["ask"]); assert.deepEqual(await p.$$eval(".mcx-sb[data-g]", (l) => l.map((b) => b.textContent.trim())), ["Ask", "Ask"]); m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); await shot(x, "page-" + tag); await end(x);
  }
});

T("MP2 a company that has to approve it first: one plain sentence with the link for its administrator, and nothing of Microsoft's own words; the link opens Microsoft's page for it; a plain no says to send it if that was why", async () => {
  for (const o of [{}, { phone: true }, { gh: "on" }]) {
    const x = await at(o), { p } = x, LINK = "https://gofarther.test/api/coder/connectors/approve/microsoft-365"; await find(x); await x.row(NAME).locator('[data-cx="connect"]').click(); await p.click("#company"); let t = await note(p, /has to approve/); assert.equal(t, "Your company has to approve Go Farther first. Send this link to its administrator: " + LINK); assert.ok(!/AADSTS/.test(await p.innerText("body"))); assert.ok(!/connector=/.test(p.url()), "the address is clean again");
    const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); await shot(x, "approve-" + (o.phone ? "phone" : o.gh ? "coder" : "computer"));
    const r = await x.raw("GET", "/connectors/approve/microsoft-365"); assert.match(r.headers.get("location"), /^https:\/\/login\.microsoftonline\.com\/organizations\/v2\.0\/adminconsent\?/);
    await p.click('[data-cx-tab="yours"]').catch(() => {}); await x.row(NAME).locator("button").click(); await p.click("#no"); t = await note(p, /was not finished/); assert.ok(t.endsWith(LINK)); await end(x);
  }
});

T("MP3 in Coder it is the same card: tools that only read run without asking, as with any connector, and all others ask", async () => {
  const x = await at({ gh: "on" }), { p } = x; await find(x); await shot(x, "coder-discover"); await x.row(NAME).locator('[data-cx="connect"]').click(); await p.click("#yes"); await note(p, READY); await x.row(NAME).locator("button").click(); await p.waitForSelector(".mcx-m li"); await shot(x, "coder-page");
  const now = (n) => p.locator('[data-cx-tool$="' + n + '"] input:checked').getAttribute("value"); assert.equal(await now("search_mail"), "allow"); for (const n of ["send_mail", "delete_file", "share_file", "excel_write", "answer_invite"]) assert.equal(await now(n), "ask", n); const c = (await M.readConnectors(x.bucket, "u1", "coder")).find((k) => k.name === NAME); assert.equal(c.status, "ok"); await end(x);
});
