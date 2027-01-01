// SEVERAL ACCOUNTS OF ONE CONNECTOR, ON THE PAGE (2026-12-27; public/mate-connectors.js): one row in Yours that says how many, and in Manage the
// accounts with a tick, a status and a Disconnect each. The Mates' page and Coder's, on the website and on a phone, over the Worker's own code.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { connectors, net, rec, done, M } from "./fixtures/connectors-page.mjs";
after(done);
const H = "mcp.notion.com", acc = (id, as, n, side, x = {}) => ({ id, side, n, at: n, as, auth: "oauth", status: "ok", ...x });
const notion = (l, x = {}, side = "mates") => rec("cnotion001", "Notion", { auth: "oauth", as: "ana@gmail.com", ...(l.length ? { accounts: l.map(([id, as, y], i) => acc(id, as, i + 2, side, y)) } : {}), ...x });
const open = (l, { coder = false, ...o } = {}) => (coder ? connectors({ gh: "out", have: [{ ...notion(l, o.x, "coder"), mates: false }], ...o }) : connectors({ mates: [notion(l, o.x)], ...o }));
const manage = async (x) => { await x.row("Notion").locator('[data-cx="open"]').click(); await x.p.waitForSelector(".mcx-hd"); };
const SHOP = ["asunnyshop1", "ana@sunnyshop.com"], fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const kept = async (x, side) => (await M.readConnectors(x.bucket, "u1", side))[0];

for (const coder of [false, true]) for (const phone of [false, true]) {
  const who = (coder ? "Coder" : "the Mates") + (phone ? ", on a phone" : ", on the website"), side = coder ? "coder" : "mates", q = coder ? "" : "?for=mates";
  test("AP1 " + who + ": one account is as it was, with the button; two are one row, and a list with a tick, a status and a Disconnect each", async () => {
    let x = await open([], { coder, phone }), { p } = x; await x.row("Notion").waitFor(); assert.equal(await x.row("Notion").locator("i").count(), 0); await manage(x);
    assert.equal(await p.locator('[data-cx="another"]').innerText(), "+ Add another account"); assert.equal(await p.locator('[data-cx="disconnect"]').count(), 1); assert.equal(await p.locator(".mcx-as").count(), 0); assert.ok(await fits(p)); await x.end();
    x = await open([SHOP], { coder, phone }); p = x.p; await p.waitForSelector(".mcx-n i"); assert.equal(await p.locator(".mcx-n i").innerText(), "2 accounts"); assert.equal(await p.locator('.mcx-row[data-row="cnotion001"]').count(), 1); assert.ok(await fits(p));
    // (On a phone its kind and its state are the line under "2 accounts": not on it.)
    if (phone) assert.ok(await p.locator('.mcx-row[data-row="cnotion001"]').evaluate((r) => r.querySelector(".mcx-ty").getBoundingClientRect().top - r.querySelector(".mcx-n i").getBoundingClientRect().bottom) >= 0, "the lines touch"); await manage(x);
    assert.equal(await p.locator('.mcx-hd [data-cx="disconnect"]').count(), 0, "each has its own"); assert.deepEqual(await p.locator(".mcx-an").allInnerTexts(), ["ana@gmail.com", "ana@sunnyshop.com"]); assert.equal(await p.locator(".mcx-as [data-cx=adrop]").count(), 2);
    assert.deepEqual(await p.locator(".mcx-as input").evaluateAll((l) => l.map((e) => [e.type, e.getAttribute("aria-label"), e.checked])), [["checkbox", "Use ana@gmail.com", true], ["checkbox", "Use ana@sunnyshop.com", true]]);
    assert.equal(await p.locator(".mcx-as .mcx-st").first().isVisible(), !phone); const b = await p.locator(".mcx-tick").evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.width, r.height]; })); assert.equal(b[0][0], b[1][0], "in line"); if (phone) assert.ok(b[0][1] >= 40 && b[0][2] >= 40); assert.ok(await fits(p)); await x.end();
  });
  test("AP2 " + who + ": the ticks are kept; with none it says so in Manage and in Yours, and one ticked brings it back", async () => {
    const x = await open([SHOP], { coder, phone }), { p } = x; await x.row("Notion").waitFor(); await manage(x); const t = (n) => p.getByRole("checkbox", { name: "Use " + n }), saved = () => p.waitForFunction(() => true).then(() => p.waitForTimeout(250));
    await t("ana@gmail.com").click(); await saved(); assert.equal((await kept(x, side)).only, "ana@sunnyshop.com"); assert.ok(x.asked.includes("POST /connectors/cnotion001/accounts/cnotion001/use" + q), x.asked.join("\n"));
    await t("ana@sunnyshop.com").press("Space"); await saved(); assert.match(await p.locator(".mcx-nouse").innerText(), /No account is ticked, so Notion isn’t used/); assert.equal((await kept(x, side)).disabled, true); assert.equal(await p.locator('[data-cx="flip"]').getAttribute("aria-checked"), "true");
    await p.goBack(); await x.row("Notion").waitFor(); assert.equal(await x.row("Notion").locator(".mcx-st").innerText(), "No account ticked"); assert.equal(await p.locator(".mcx-n i").innerText(), "2 accounts"); await manage(x); await t("ana@gmail.com").click(); await saved(); assert.equal(await p.locator(".mcx-nouse").count(), 0); assert.equal((await kept(x, side)).only, "ana@gmail.com"); await x.end();
  });
}

test("AP3 + Add another account: it says to switch accounts there first, then the sign-in, and back with two; the same account again is said and not kept", async () => {
  const w = net({ signIn: [H], who: "ana@gmail.com" }), x = await connectors({ w }), { p } = x; await p.click('[data-cx-tab="discover"]'); await p.click('[data-cx="connect"][data-url*="notion"]'); await p.click("#yes"); await p.waitForSelector('.cx-note:has-text("Notion is connected.")');
  await manage(x); await p.click('[data-cx="another"]'); const box = p.getByRole("alertdialog"); await box.waitFor(); assert.match(await box.innerText(), /Add another Notion account[\s\S]*sign out or switch account there first/); await box.getByText("Cancel").click(); assert.equal(await p.locator('[data-cx="another"]').isEnabled(), true);
  await p.click('[data-cx="another"]'); await box.getByText("Continue").click(); await p.click("#yes"); await p.waitForSelector('.cx-note:has-text("You already have that account (ana@gmail.com)")'); assert.equal(await p.locator(".mcx-n i").count(), 0);
  w.who = "ana@sunnyshop.com"; await manage(x); await p.click('[data-cx="another"]'); await box.getByText("Continue").click(); await p.click("#yes"); await p.waitForSelector(".mcx-n i"); assert.equal(await p.locator(".mcx-n i").innerText(), "2 accounts"); assert.equal(new URL(p.url()).search, ""); await x.end();
});

test("AP4 Disconnect asks first, by the account's name; the other stays, and with one left the page is as with one; one signed out has its own Sign in; five are the most", async () => {
  let x = await open([SHOP]), { p } = x; await x.row("Notion").waitFor(); await manage(x); await p.getByRole("button", { name: "Disconnect ana@gmail.com" }).click(); const box = p.getByRole("alertdialog"); assert.match(await box.innerText(), /Disconnect ana@gmail\.com\?/); await box.getByRole("button", { name: "Disconnect" }).click();
  await p.waitForSelector('.cx-note:has-text("ana@gmail.com is disconnected.")'); assert.equal(await p.locator(".mcx-as").count(), 0); assert.equal(await p.locator('.mcx-hd [data-cx="disconnect"]').count(), 1); assert.equal((await kept(x, "mates")).only, "ana@sunnyshop.com"); await x.end();
  for (const phone of [false, true]) { x = await open([[SHOP[0], SHOP[1], { status: "auth" }], ["along000001", "a.very.long.address.of.somebody@a-very-long-company-name.example.com"]], { phone }); p = x.p; await x.row("Notion").waitFor(); assert.equal(await x.row("Notion").locator(".mcx-st").innerText(), "Needs sign-in"); await manage(x); assert.ok(await p.getByRole("button", { name: "Sign in: ana@sunnyshop.com" }).isVisible()); assert.ok(await fits(p)); assert.equal(new Set(await p.locator(".mcx-tick").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().x))).size, 1); await x.end(); }
  x = await open([1, 2, 3, 4].map((n) => ["amany00000" + n, "n" + n + "@x.y"])); p = x.p; await x.row("Notion").waitFor(); await manage(x); assert.equal(await p.locator('[data-cx="another"]').count(), 0); await x.end();
});

test("AP5 a tick that can't be saved goes back and says so; names are shown as text", async () => {
  const x = await open([["amarkup0001", "<img src=x onerror=alert(1)>"]]), { p } = x; await x.row("Notion").waitFor(); await manage(x); assert.equal(await p.locator(".mcx-an img").count(), 0); x.answer = (k) => (/\/use$/.test(k) ? [500, { error: "x" }] : null); const t = p.getByRole("checkbox", { name: "Use ana@gmail.com" }); await t.click(); await p.waitForSelector(".cx-note:not([hidden])"); await p.waitForTimeout(200); assert.equal(await t.isChecked(), true); await x.end();
});
