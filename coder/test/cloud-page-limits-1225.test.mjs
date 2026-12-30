// CLOUD CHATS AND THEIR PREVIEW AT THEIR LIMITS, ON THE REAL PAGE (2026-12-25), on a computer and at a phone's width: the page, the Worker's routes,
// the host and real shells; GitHub and the AI are stand-ins.   LIM_SHOTS=<folder> also saves pictures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WAYS, close, opt, shot, start } from "./fixtures/limits-page.mjs";

test.after(close);
for (const [where, way] of WAYS) {
  test("preview, " + where + ": a port over 65535, one that is 0 and another site's address are said and stay said; a right one after that opens", opt, async (t) => {
    const o = await start(t, way), { p, R } = o; R.env.CODER_PREVIEW_HOST = "previews.example"; await o.pane("Preview"); await o.see("Nothing is running");
    const at = async (v) => { await p.locator("#cvAt").fill(v); await p.locator("#cvAt").press("Enter"); }, posts = () => o.asked.filter(([m, q]) => m === "POST" && /preview$/.test(q));
    for (const v of ["localhost:70000", "localhost:0", "123456789"]) { await at(v); await o.see("A port is a number from 1 to 65535."); } await shot(o, "badport-" + where); assert.deepEqual(await o.fits("#cvPane, #cvPane button, #cvAt"), []);
    await new Promise((ok) => setTimeout(ok, 4600)); await o.see("A port is a number from 1 to 65535."); await at("https://example.com/"); await o.see("Type where your app runs, like localhost:3000."); assert.equal(posts().length, 0, "nothing was asked for them");
    await at("65535"); await p.locator("#cvBody iframe").waitFor({ state: "attached" }); assert.equal(JSON.parse(posts()[0][2]).port, 65535); assert.deepEqual(o.errors, []);
  });

  test("a new chat, " + where + ": with 50 cloud chats it says so with what to do, and the words are still in the box", opt, async (t) => {
    const o = await start(t, way), { p, R } = o; for (let i = 1; i < 50; i++) { const id = await R.scratch(); await R.bucket.put("coder/u1/" + id + "/meta.json", JSON.stringify({ ...R.meta(id), title: "Chat " + i, titleCustom: true })); }
    await p.evaluate(() => document.querySelector("#cdSideNew").click()); await p.locator("#cdNlIn").waitFor(); await p.waitForFunction(() => document.querySelector("[data-ce-btn], [data-cb-open]")); await p.locator("#cdNlIn").fill("One more shop"); await p.locator("#cdNlForm .cd-send").click();
    await o.see("You have 50 cloud chats, the most an account can have."); assert.equal(await p.locator("#cdNlIn").inputValue(), "One more shop"); await shot(o, "fifty-" + where); assert.deepEqual(o.errors, []);
  });
}
