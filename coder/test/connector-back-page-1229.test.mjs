// BACK FROM A CONNECTOR'S SIGN-IN WITH AN ACCOUNT THAT IS HERE ALREADY, ON THE PAGE: it says whose, from its own list; no address had the name.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { connectors, net, done } from "./fixtures/connectors-page.mjs";
after(done);

for (const coder of [true, false]) test("BP1 " + (coder ? "Coder" : "the Mates") + ": the same account again is said by its name", async () => {
  const w = net({ signIn: ["mcp.notion.com"], who: "ana@shop.test" }), x = await connectors({ w, ...(coder ? { gh: "out", have: [] } : {}) }), { p } = x, seen = []; p.on("request", (r) => seen.push(r.url())); p.on("framenavigated", (f) => seen.push(f.url()));
  await p.click('[data-cx-tab="discover"]'); await p.click('[data-cx="connect"][data-url*="notion"]'); await p.click("#yes"); await x.row("Notion").waitFor();
  await x.row("Notion").locator('[data-cx="open"]').click(); await p.waitForSelector(".mcx-hd"); await p.click('[data-cx="another"]'); const box = p.getByRole("alertdialog"); await box.waitFor(); await box.getByText("Continue").click(); await p.click("#yes");
  await p.waitForFunction(() => document.body.innerText.includes("You already have that account (ana@shop.test)"));
  assert.ok(seen.some((u) => /[?&]connector=same/.test(u)), "it came back by the address"); assert.deepEqual(seen.filter((u) => /shop\.test|ana(@|%40)/.test(u) && /connector=/.test(u)), []); assert.equal(new URL(p.url()).search, ""); await x.end();
});

for (const coder of [true, false]) test("BP2 " + (coder ? "Coder" : "the Mates") + ": signed in, and the app says no to the whole account: it says that, and no other sign-in is opened", async () => {
  const w = net({ signIn: ["mcp.notion.com"], who: "ana@shop.test" }), real = w.fetchFn; let shut = true;
  w.fetchFn = async (u, i = {}) => { const h = Object.fromEntries(Object.entries(i.headers || {}).map(([k, v]) => [k.toLowerCase(), v])); return shut && new URL(String(u)).hostname === "mcp.notion.com" && /^Bearer a\d/.test(h.authorization || "") ? Response.json({ error: "Not turned on for your workspace" }, { status: 403 }) : real(u, i); };
  const x = await connectors({ w, ...(coder ? { gh: "out", have: [] } : {}) }), { p } = x, NO = "Notion: You’re signed in, but it says no to this account. Its plan or its administrator may not allow this.";
  await p.click('[data-cx-tab="discover"]'); await p.click('[data-cx="connect"][data-url*="notion"]'); await p.click("#yes");
  await p.waitForFunction((t) => document.body.innerText.includes(t), NO); await x.row("Notion").waitFor(); assert.match(await x.row("Notion").innerText(), /Not working/); assert.equal(new URL(p.url()).search, "");
  await x.row("Notion").locator(".mcx-n").click(); await p.waitForSelector(".mcx-bad"); assert.match(await p.innerText(".mcx-bad"), /Not working: You’re signed in, but it says no to this account/); assert.equal(/Not turned on for your workspace/.test(await p.innerText(".mcx-bad")), coder);
  // Pressed while it still says no: the page stays, with no sign-in opened. Allowed since: it is connected.
  await p.click('.mcx-bad [data-cx="sign"]'); await p.waitForTimeout(2500); assert.equal(await p.locator("#yes").count(), 0); assert.match(await p.innerText(".mcx-bad"), /says no to this account/);
  shut = false; await p.click('.mcx-bad [data-cx="sign"]'); await p.waitForFunction(() => !document.querySelector(".mcx-bad")); await x.end();
});
