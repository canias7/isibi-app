// The second half of mate-page-1224.test.mjs (split 2026-12-25: together they came near the time limit of one file on a busy machine).

import { assert, say, call, ok, walk, DESK, PHONE } from "./fixtures/mate-page-walk.mjs";
for (const [where, o] of [["desktop", DESK], ["phone", PHONE]]) walk("WM6 " + where + ": its computer stops in the middle: the message stays, also after a reload, the page says so, Try again and Resume work, and so does a new message", o, async (x) => {
  const { p, r } = x, mine = (s) => p.locator('#gfGloopyApp .cd-user:has-text("' + s + '")').count(); await x.make("Rosa", "Watch my orders");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("It arrives Friday.")]); await x.send("Where is it?"); await r.gate(); await x.reload(); await x.see("Where is it?"); assert.equal(await mine("Where is it?"), 1);
  await r.crash({ whole: true }); await x.see("Rosa's computer stopped while it was working"); assert.equal(await mine("Where is it?"), 1); await x.reload(); await x.see("Try again"); assert.equal(await mine("Where is it?"), 1);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/" + (x.phone ? "phone" : "desk") + "-50-stopped.png" });
  x.steps([say("", [call("bash", { command: "echo one" }, "c1")]), say("Halfway.")]); await p.click('#gfGloopyApp [data-resume="again"]'); await x.see("Halfway."); await r.settle(); assert.equal(await mine("Where is it?"), 2);
  await x.send("And the other one?"); await x.see("Halfway."); await r.settle(); await p.waitForFunction(() => !document.querySelector("#gfGloopyApp [data-resume]"));
  // Something was done already before it stopped: Resume, which goes on from there.
  const key = [...r.bucket.m.keys()].find((k) => /gloopy-chat-[^/]+\/events\.json$/.test(k)), at = Date.now();
  await r.bucket.put(key, JSON.stringify([{ at, type: "user", text: "Sort them" }, { at: at + 1, type: "bash", id: "z1", command: "ls" }, { at: at + 2, type: "result", id: "z1", code: 0, output: "a" }, { at: at + 3, type: "error", lost: true, text: "Mate's computer stopped while it was working." }]));
  await x.reload(); await x.see("Resume"); x.steps([say("Going on.")]); await p.click('#gfGloopyApp [data-resume="lost"]'); await x.see("Going on."); assert.equal(await mine("Your computer stopped. Carry on"), 1);
});

walk("WM7: a slow start says it is working at once, a second message waits its turn, and a reload in the middle loses neither", DESK, async (x) => {
  const { p, r } = x, real = r.deps.fetchFn; let slow = true, go; await x.make("Rosa", "Watch my orders"); const held = new Promise((ok) => { go = ok; });
  r.deps.fetchFn = async (u, o) => { const res = await real(u, o); if (slow && /\/turn$/.test(String(u))) { slow = false; await held; } return res; };
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("It arrives Friday."), say("Both are done.")]); await x.send("Where is it?"); await x.see("Thinking", 4000); await p.waitForSelector("#gfGloopyApp #cdStop", { state: "attached" });
  await r.gate(); await x.send("And the other one?"); await x.see("And the other one?"); await x.reload(); await x.see("Where is it?");
  // (Since 2026-12-30 the second goes once the server says it has the first. Closed before that, it is back in the box, with why: Enter sends it.)
  await x.see("Your message is back in the box."); assert.equal(await p.inputValue("#gfGloopyApp #cdIn"), "And the other one?"); await p.press("#gfGloopyApp #cdIn", "Enter"); await x.see("And the other one?"); go(); r.open(); await x.see("done.", 25000); await r.settle();
  assert.equal(await p.locator("#gfGloopyApp .cd-user").count(), 2); assert.equal(await p.locator("#gfGloopyApp .cd-err").count(), 0);
});

const PIC = "data:image/jpeg;base64,/9j/" + "A".repeat(200), WHY = "the safe space its commands run in could not start on this computer, so nothing was run, and nothing outside it may be. It is tried again with your next message, and your files are as they were before this step.";
for (const [where, o] of [["desktop", DESK], ["phone", PHONE]]) walk("WM8 " + where + ": an account from before the new name reads Mate; a step that did not run keeps its title and says the whole reason below; one picture of the page, not two; a line about its computer is said once; nothing refused is asked for", o, async (x) => {
  const { p, r } = x, at = Date.now() - 60000, key = "coder/u1/gloopy-main/"; let n = 0; const e = (o) => ({ at: at + ++n * 1000, ...o });
  await r.go("gloopy"); const m = r.bucket.read(key + "meta.json"), box = { type: "error", once: true, text: "Mate's computer can't run commands right now." };
  await r.bucket.put(key + "meta.json", JSON.stringify({ ...m, name: "Gloopy", title: "Gloopy", turn: 2, saved: 2 }));
  await r.bucket.put(key + "events.json", JSON.stringify([e({ type: "user", text: "Look at example.com" }), e(box), e({ type: "bash", id: "b1", tool: "browser", verb: "Opened", command: "https://example.com" }), e({ type: "result", id: "b1", code: 0, output: "ok", thumbs: [PIC] }), e({ type: "done", text: "Here it is.", shots: [PIC] }),
    e({ type: "user", text: "List my files" }), e(box), e({ type: "bash", id: "b2", command: "ls -la", desc: "List files in my work folder" }), e({ type: "result", id: "b2", code: -1, ran: false, output: WHY }), e({ type: "done", text: "I could not." })]));
  r.pageAsks.length = 0; await x.reload(); await x.see("I could not.");
  const text = await p.innerText("#gfGloopyApp"); assert.doesNotMatch(text, /Gloopy/); assert.equal(await p.textContent(".gls-me b, .gls-head .ph-who b"), "Mate"); assert.equal(await p.getAttribute("#gfGloopyApp #cdIn", "placeholder"), "Ask your Mate");
  for (const b of await p.locator("#gfGloopyApp [data-grp], #gfGloopyApp .cd-steps-row, #gfGloopyApp [data-group]").all()) await b.click().catch(() => {});
  assert.equal(await p.locator('#gfGloopyApp .cd-err').count(), 1); const [u, err] = await p.evaluate(() => [document.querySelector("#gfGloopyApp .cd-user"), document.querySelector("#gfGloopyApp .cd-err")].map((q) => q.getBoundingClientRect().top)); assert.ok(u < err, "after the message");
  assert.equal(await p.locator('#gfGloopyApp img[src^="data:image/jpeg"]').count(), 1);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/" + (x.phone ? "phone" : "desk") + "-51-notrun.png" });
  assert.ok((await p.innerText("#gfGloopyApp")).includes(WHY), "the whole reason"); assert.equal(await p.$eval('#gfGloopyApp .cd-cmd-desc:text("List files")'.replace(':text("List files")', ""), (q) => q.scrollWidth <= q.clientWidth + 1), true, "the title is whole");
  assert.deepEqual(r.pageAsks.filter((a) => /background/.test(a)), []);
});

walk("WM9: a plugin's tool nobody chose for shows Ask on Mate's Plugins page, one that only reads too, and Coder's own start on Coder's; a choice made there stays there", DESK, async (x) => {
  const { p, r } = x; await r.bucket.put("connectors/u1.json", JSON.stringify([{ id: "cgmail0001", name: "Gmail", url: "https://gmail.example/mcp", status: "ok", at: Date.now(), perms: { drop: "ask" }, tools: [{ name: "find", title: "Find emails", readOnly: true }, { name: "send", title: "Send an email" }, { name: "drop", title: "Delete an email" }, { name: "pay", title: "Pay", always: true }] }]));
  const see = async (at) => { await p.click(at + ' [data-cx="open"][data-id="cgmail0001"]'); await p.waitForSelector(at + " [data-cx-tool]"); return p.$$eval(at + " [data-cx-tool]", (l) => l.map((e) => [e.dataset.cxTool, e.querySelector("input:checked").value])); };
  const M = "#gfGloopyApp", tool = (n) => p.locator(M + ' [data-cx-tool="' + n + '"]'); await p.click("#glsPlug"); await p.click(M + ' [data-mks-top="connectors"]'); await p.click(M + ' [data-cx="open"][data-id="cgmail0001"]'); await p.waitForSelector(M + " [data-cx-tool]");
  assert.deepEqual(await p.$$eval(M + " [data-cx-tool]", (l) => l.map((e) => [e.dataset.cxTool, e.querySelector("input:checked").value])), [["find", "ask"], ["send", "ask"], ["drop", "ask"], ["pay", "ask"]]);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/desk-63-plugin-tools.png" });
  await tool("send").locator('input[value="deny"]').click({ force: true }); const kept = () => r.bucket.read("connectors/u1.json")[0]; for (let i = 0; i < 60 && !kept().mates; i++) await p.waitForTimeout(50);
  assert.equal(kept().mates.perms.send, "block", "kept as the Mates' own"); assert.deepEqual(kept().perms, { drop: "ask" }, "Coder's untouched");
  // (Opening its page checked it, and nothing answers at that made-up address: working again for Coder's look.)
  await r.bucket.put("connectors/u1.json", JSON.stringify([{ ...kept(), status: "ok", error: "" }]));
  await p.click('.gf-place[data-place="coder"]'); await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getClientRects().length && /^Plugins$/.test(b.textContent.trim())).click()); const C = "#gfApp"; await p.click(C + ' [data-mks-top="connectors"]'); assert.deepEqual(await see(C), [["find", "allow"], ["send", "ask"], ["drop", "ask"], ["pay", "ask"]]);
});
