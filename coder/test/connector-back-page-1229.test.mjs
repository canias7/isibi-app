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
