// MATE'S FILES, ITS PERMISSIONS PAGE AND ITS BROWSER'S TYPING ROW AT THEIR LIMITS, IN THE REAL PAGE (2026-12-25): the page over the real
// Worker, host and machine service (fixtures/mate-page.mjs) with a stand-in model. No network, no AI call.
import { test, assert, matePage, pw, walk, say, DESK, PHONE } from "./fixtures/mate-page-walk.mjs";
import { join } from "node:path";
import { TOOL_PERMISSIONS, PERMISSIONS } from "../container/gloopy-permissions.mjs";
import { openAllCards } from "./pm-open-all.mjs";

const SHOTS = process.env.MATE_SHOTS || "", shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, n + ".png") }); };
const file = (name, n = 5) => ({ name, mimeType: "text/plain", buffer: Buffer.alloc(n, 97) });
const chips = (p) => p.$$eval("#gfGloopyApp .cd-attach-list .cd-file-chip", (l) => l.map((x) => x.innerText.replace(/\s+/g, " ")));
const rest = (p, n) => p.waitForFunction((k) => { const l = [...document.querySelectorAll("#gfGloopyApp .cd-attach-list .cd-file-chip")]; return l.length === k && !l.some((x) => x.classList.contains("is-up")); }, n);

walk("MTP1 a file still going up when another Mate is opened stays with its own; 20 with one message, not 21; over 25 MB is said", DESK, async (x) => {
  const { p, r } = x; await x.make("Rosa", "Orders"); await x.make("Leo", "Trips");
  let free, held = new Promise((ok) => { free = ok; }), uploads = 0;
  await p.route(/\/projects\/gloopy-[^/]+\/files$/, async (q) => { if (q.request().method() === "PUT" && uploads++ === 0) await held; await q.fallback(); });
  await p.setInputFiles("#gfGloopyApp #cdFile", file("trip plan 😀.txt")); await p.waitForSelector("#gfGloopyApp .cd-file-chip.is-up");
  await p.click('.gls-bot:has-text("Rosa")'); await p.waitForFunction(() => document.querySelector(".gls-me b").textContent === "Rosa"); assert.deepEqual(await chips(p), []);
  free(); await p.waitForResponse((q) => q.request().method() === "PUT" && /\/files$/.test(q.url())); await p.waitForTimeout(500); assert.deepEqual(await chips(p), [], "not in Rosa's box");
  await p.click('.gls-bot:has-text("Leo")'); await rest(p, 1); assert.match((await chips(p))[0], /trip plan 😀(?!\.txt)/); await shot(p, "mtp1-chip");
  // One over the most of a message, and one too big.
  await p.setInputFiles("#gfGloopyApp #cdFile", [file("big.txt", 25 * 1048576 + 1)]); await x.see("big.txt is over 25 MB.");
  await p.setInputFiles("#gfGloopyApp #cdFile", Array.from({ length: 20 }, (_, i) => file("doc " + i + ".txt"))); await x.see("At most 20 files with one message."); await rest(p, 20); await shot(p, "mtp1-twenty");
  x.steps([say("Read them all.")]); await x.send("Read these"); await x.see("Read them all."); assert.deepEqual(await chips(p), []);
  const words = r.seen.filter((q) => (q.tools || []).length).at(-1).messages.map((m) => String(m.content)).join("\n"); assert.match(words, /the owner attached 20 files/); assert.match(words, /doc 18\.txt/);
  assert.equal(await p.locator("#gfGloopyApp .cd-log .cd-file-chip, #gfGloopyApp .cd-user-files > *").count() >= 20 || /doc 18\.txt/.test(await p.innerText("#gfGloopyApp")), true, "the message shows every file"); await shot(p, "mtp1-sent");
});

for (const [where, o] of [["desktop", DESK], ["phone", PHONE]]) walk("MTP2 " + where + ": every row of the Permissions page takes another choice, keeps it over a reload, and the Worker has it", o, async (x) => {
  const { p, r } = x; await x.side("=permissions"); await p.waitForSelector(".gls-perm");
  await openAllCards(p); const rows = await p.$$eval(".gls-perm input[type=radio]", (l) => [...new Set(l.map((i) => i.name))]), all = [...PERMISSIONS, ...TOOL_PERMISSIONS].map((t) => t.key);
  assert.ok(rows.length > 20 && rows.every((k) => all.includes(k)), String(rows)); await shot(p, "mtp2-" + where);
  const kept = async () => (await r.json("projects/gloopy-main/permissions")).permissions;
  for (const [i, k] of rows.entries()) {
    const values = await p.$$eval('.gls-perm input[name="' + k + '"]', (l) => l.map((v) => v.value)); assert.ok(values.length >= 2, k);
    const want = values[i % values.length] === await p.$eval('.gls-perm input[name="' + k + '"]:checked', (v) => v.value) ? values[(i + 1) % values.length] : values[i % values.length];
    await p.click('.gls-perm label:has([name="' + k + '"][value="' + want + '"])');
    await p.waitForFunction(([n, v]) => { const e = document.querySelector('.gls-perm input[name="' + n + '"][value="' + v + '"]'); return e && e.checked && !e.closest("fieldset").disabled; }, [k, want]);
    assert.equal((await kept())[k], want, k);
  }
  const said = await kept(); await p.click("#gfGloopyApp .cd-page-back"); await x.reload(); await x.side("=permissions"); await p.waitForSelector(".gls-perm input:checked");
  assert.deepEqual(await p.$$eval(".gls-perm input:checked", (l) => Object.fromEntries(l.map((v) => [v.name, v.value]))), Object.fromEntries(rows.map((k) => [k, said[k]])));
});

test("MTP3 while you have its browser: long words typed in the row all reach the page, in order, in pieces that cut no emoji", { skip: !pw && "no browser" }, async () => {
  const b = await pw.chromium.launch(); try {
    const x = await matePage(b, { on: false, web: true, width: 393, height: 852, touch: true }), { p } = x, sent = []; let mine = false;
    await p.route(/projects\/gloopy-[^/]*\/screen/, async (q) => {
      const d = q.request().method() === "POST" ? JSON.parse(q.request().postData() || "{}") : null; if (d && "take" in d) mine = d.take; if (d && d.input) sent.push(d.input);
      if (/stream=1/.test(q.request().url())) return q.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      return q.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, view: "screen", shot: "/9j/" + "A".repeat(200), hash: "h1", w: 1280, h: 800, control: mine, url: "https://shop.example/", title: "Shop" }) });
    });
    await p.fill("#gfGloopyApp #cdIn", "Open the shop"); await p.tap("#gfGloopyApp .cd-main-send"); await p.waitForSelector("#gfGloopyApp .cd-ai"); // (its three dots come with the first message)
    await p.tap("#gfGloopyApp #cdPc"); await p.click("#cdWebTake"); await p.waitForSelector("#cdWebGive");
    for (const t of ["x".repeat(1000), "x".repeat(1001), "a" + "😀".repeat(1200) + "end"]) {
      sent.length = 0; await p.tap("#cdWebType"); await p.fill("#cdWebType", t); await p.tap("#cdWebSend");
      for (let i = 0; i < 100 && sent.map((s) => s.text).join("").length < t.length; i++) await p.waitForTimeout(100);
      assert.equal(sent.map((s) => s.text).join(""), t); assert.ok(sent.every((s) => s.text.length <= 1000 && s.text.isWellFormed()));
    }
    assert.deepEqual(x.errors, []); await x.end();
  } finally { await b.close(); }
});

walk("MTP4 files with one message are 300 MB together: exactly that goes, more is said and not taken", DESK, async (x) => {
  const { p } = x; let n = 0; // (Each small file's answer says 25 MB: what counts is the size kept.)
  await p.route(/\/projects\/gloopy-[^/]+\/files$/, (q) => (q.request().method() === "PUT" ? q.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, file: { id: "f" + String(n++).padStart(12, "0"), name: "part " + n + ".zip", size: 25 * 1048576 } }) }) : q.fallback()));
  await p.setInputFiles("#gfGloopyApp #cdFile", Array.from({ length: 13 }, (_, i) => file("part " + i + ".txt")));
  await x.see("Files with one message can be 300 MB together."); await rest(p, 12); assert.equal(n, 12);
});

walk("MTP2b phone: after a reload the two-lines button leads to Schedule, Plugins and Permissions, and the profile to Settings, with Mates listed and with none", PHONE, async (x) => {
  const { p } = x;
  for (const mates of [false, true]) {
    if (mates) { await p.click(".gls-start [data-gl-new]"); if (await p.locator('[data-new="mate"]').count()) await p.click('[data-new="mate"]'); await p.fill("#glsName", "Alba"); await p.fill("#glsJob", "Books"); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => document.querySelector(".gls-me b, .gls-head .ph-who b")?.textContent === "Alba"); }
    for (const [name, see] of [["schedule", "/gloopy/schedule"], ["skills", "/gloopy/"], ["permissions", "/gloopy/permissions"]]) {
      await x.reload(); if (!(await x.listed()) && !(await p.locator("[data-ph-two]").isVisible())) await p.click("#gfGloopyApp #cdMenu");
      await p.click(x.two); await p.click('.ph-pop [data-go="' + name + '"]'); await p.waitForFunction((w) => location.pathname.startsWith(w) && document.querySelector("#gfGloopyApp .cd-page").checkVisibility(), see);
      await p.click("#gfGloopyApp .cd-page-back"); await p.waitForFunction(() => !window.CoderPage.cur);
    }
    await x.reload(); await p.click("#gfTabYou"); await p.click("#phYou .ph-gear"); await p.waitForSelector('.cd-set-page .ac-row[data-ac="general"]');
    assert.equal(await p.getAttribute("#gfTabYou", "aria-current"), "page"); await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector('.cd-set-page .ac-row[data-ac="general"]'); assert.equal(await p.getAttribute("#gfTabYou", "aria-current"), "page", "still the profile's tab after a reload");
    await p.click('.gf-tab[data-agent="gloopy"]'); await p.waitForFunction(() => !window.CoderPage.cur);
  }
});
