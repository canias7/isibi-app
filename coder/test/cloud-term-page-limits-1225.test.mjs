// A CLOUD CHAT'S TERMINAL AT ITS LIMITS, ON THE REAL PAGE (2026-12-25), on a computer and at a phone's width: the page, the Worker's routes,
// the host and real shells; GitHub and the AI are stand-ins.   LIM_SHOTS=<folder> also saves pictures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WAYS, close, opt, shot, start } from "./fixtures/limits-page.mjs";

test.after(close);
for (const [where, way] of WAYS) {
  test("terminal, " + where + ": six tabs and the seventh said, gone again once one is closed; one closed elsewhere says so; an ended one's words come once", opt, async (t) => {
    const o = await start(t, way), { p, R, id } = o; await o.pane("Terminal"); await o.ready();
    for (let n = 2; n <= 6; n++) { await p.locator('#ctPane [data-ct="new"]').click(); await p.locator("#ctTabs .cd-tp-tab").nth(n - 1).waitFor(); await p.waitForFunction(() => document.querySelector("#ctSay").hidden); }
    await p.locator('#ctPane [data-ct="new"]').click(); await p.locator("#ctSay [role=alert]").waitFor(); assert.match(await p.locator("#ctSay").textContent(), /6 terminals/); assert.equal(await p.locator("#ctTabs .cd-tp-tab").count(), 6); await shot(o, "six-" + where); assert.deepEqual(await o.fits("#ctPane, #ctSay, #ctPane [data-ct=new], #ctPane [data-ct=shut]"), []);
    await p.locator('#ctTabs [data-ct="close"]').first().click(); await p.waitForFunction(() => document.querySelector("#ctSay").hidden); assert.equal(await p.locator("#ctTabs .cd-tp-tab").count(), 5);
    // The one that shows ends by itself: its last words once, also after the page asked again.
    await p.locator("#ctPane .xterm:visible").first().click(); await p.keyboard.type("echo last-$((40+2)); exit\n"); await o.says(/The shell ended/); await new Promise((ok) => setTimeout(ok, 5000)); const s = await o.text(); assert.equal(s.split("last-42").length, 2, s); assert.equal(s.split("The shell ended").length, 2, s);
    // Closed from another device.
    const l = (await R.json("projects/" + id + "/term")).terms.filter((x) => !x.end), first = p.locator('#ctTabs [data-ct="tab"]').first(); await first.click(); const mine = l[0].id;
    await R.json("projects/" + id + "/term/close", { method: "POST", body: { id: mine } }); for (const at = Date.now(); !/closedfromanotherwindowordevice/.test((await o.text()).replace(/\s/g, "")); await new Promise((ok) => setTimeout(ok, 100))) assert.ok(Date.now() - at < 40000, await o.text()); await shot(o, "elsewhere-" + where); assert.deepEqual(o.errors, []);
  });

  test("terminal, " + where + ": 200,000 characters pasted arrive whole and in order; a long output ends at its end", opt, async (t) => {
    const o = await start(t, way), { p } = o; await o.pane("Terminal"); await o.ready(); await p.locator("#ctPane .xterm").first().click();
    await p.keyboard.type("stty -echo; cat > big.txt\n"); await new Promise((ok) => setTimeout(ok, 600));
    const lines = Array.from({ length: 5000 }, (_, i) => String(i).padStart(6, "0") + " " + "é🚀x".repeat(8)).join("\n") + "\n"; const { createHash } = await import("node:crypto"), sum = createHash("md5").update(lines).digest("hex");
    await p.evaluate((s) => { const d = new DataTransfer(); d.setData("text/plain", s); document.querySelector("#ctBody .cd-tp-x:not([hidden]) textarea").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, lines);
    for (const at = Date.now(); Date.now() - at < 60000; await new Promise((r) => setTimeout(r, 300))) { const n = o.asked.filter(([, q]) => /term\/input$/.test(q)).reduce((k, [, , b]) => k + (JSON.parse(b).data || "").length, 0); if (n >= lines.length) break; }
    await p.keyboard.press("Control+d"); await p.keyboard.type("stty echo; tr -d '\\r' < big.txt | sed 's/\\x1b\\[20[01]~//g' | md5sum; wc -l big.txt\n"); await o.says(/5000 big\.txt/); assert.ok((await o.text()).includes(sum), await o.text());
    await p.keyboard.type("seq 1 60000; echo end-$((1+1))\n"); await o.says(/59999\n60000\nend-2/); assert.deepEqual(o.errors, []);
  });
}
