// THE MATES' SCREENS (2026-12-26): New Mate with its eight colours, and where a picked colour is kept. A real browser, a stand-in for
// the server, no AI call. The phone's side menu, a chat and a group chat: mates-screens-b-1226.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { site, chromium, skip as noPw, misfits } from "./phone-site.mjs";
import { phoneApi, MATES } from "./fixtures/phone-list.mjs";
import { IOS_UA } from "./fixtures/phone-shell.mjs";
import { cleanLook, gloopyFields, tintOf, TINTS, DEFAULT_LOOK } from "../container/gloopy-chats.mjs";
import { matesOf } from "../src/messages-ai.mjs";
import { cleanMate } from "../src/mate-share.mjs";

const skip = { ...noPw, timeout: 120000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

test("MS1 a picked colour is checked and kept: an edit without one leaves it, a colour nobody picked is black", async () => {
  assert.equal(TINTS.length, 8);
  assert.equal(tintOf(cleanLook({ shape: "cat", color: "pick-pink" })), "pink");
  assert.equal(tintOf(cleanLook({ shape: "cat" }, { shape: "dog", color: "pick-teal" })), "teal", "an older page's edit, with the shape alone");
  for (const old of [DEFAULT_LOOK, { shape: "cat", color: "yellow" }, { shape: "cat" }, null, { color: "pick-red" }]) assert.equal(tintOf(old), "black");
  assert.equal(gloopyFields({ look: { shape: "cat", color: "pick-gold" } }).set.look.color, "pick-gold");
  assert.ok(gloopyFields({ look: { shape: "cat", color: "pick-red" } }).error, "one that is not of the eight");
  assert.equal(gloopyFields({ look: { shape: "owl" } }, { look: { shape: "cat", color: "pick-gold" } }).set.look.color, "pick-gold");
  // (Shared, it goes along.)
  assert.equal(cleanMate({ name: "Rosa", look: { shape: "cat", color: "pick-green" }, job: "" }).mate.look.color, "pick-green");
  // (And to the messages of a team, only when one was picked.)
  const coder = async () => new Response(JSON.stringify({ chats: [{ id: "gloopy-a", name: "Rosa", look: { shape: "cat", color: "pick-pink" } }, { id: "gloopy-b", name: "Old", look: { shape: "dog", color: "blue" } }] }), { status: 200 });
  const { mates } = await matesOf(coder, {}); assert.equal(mates[0].tint, "pink"); assert.ok(!("tint" in mates[1]));
});

test("MS2 a Mate on this computer keeps its colour in the desktop app's record", async () => {
  const { makeChatStore } = createRequire(import.meta.url)("../desktop/chat-store.js");
  const home = realpathSync(mkdtempSync(path.join(tmpdir(), "mate-look-"))), st = makeChatStore({ home, owner: () => "a".repeat(24) }), folder = path.join(home, "Mate"); mkdirSync(folder);
  const id = "local-0123456789abcdef", made = await st.run({ op: "create", id, project: { id, folder, kind: "folder", title: "", where: "local", status: "idle", turn: 0, at: 1 }, gloopy: { name: "Rosa", job: "", look: { shape: "cat", color: "pick-orange" } } });
  assert.ok(made.ok, made.error); assert.equal(made.project.gloopy.look.color, "pick-orange");
  const r = await st.run({ op: "gloopy", id, set: { name: "Rosa B", look: { shape: "owl" } } }); assert.deepEqual([r.ok, r.project.gloopy.look], [true, { shape: "owl", color: "pick-orange" }]);
  assert.equal((await st.run({ op: "gloopy", id, set: { look: { color: "pick-red" } } })).project.gloopy.look.color, "blue", "not one of the eight: as if none was picked");
});

const G = (o) => ({ mates: () => MATES().map((g) => (g.id === "gloopy-rosa" ? { ...g, look: { shape: "cat", color: "pick-teal" } } : g)), ...o });
const tints = (p, s) => p.$$eval(s + " svg.st-gloopy", (l) => [...new Set(l.map((x) => x.dataset.tint))]);
const at = (p, s) => p.$eval(s, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; });

test("MS3 New Mate on a computer: thirty black critters in three rows, eight colours with black chosen, the big one takes both; made with them", skip, async () => {
  let sent = null; const { api } = phoneApi(G({ answer: (k, b) => { if (k === "POST /gloopy/chats") { sent = b; return { ok: true, project: { id: "gloopy-rosa" } }; } } }));
  const x = await site(await browser(), { width: 1280, height: 800, touch: false, start: "/gloopy", api, ready: false }), p = x.page;
  await p.click("#glsNew"); await p.click("[data-new=mate]");
  assert.deepEqual(await tints(p, ".gls-cols"), ["black"]); assert.deepEqual(await tints(p, ".gls-big"), ["black"]);
  assert.equal(await p.locator(".gls-cols label").count(), 30);
  assert.equal(new Set(await p.$$eval(".gls-cols label", (l) => l.map((e) => Math.round(e.getBoundingClientRect().y)))).size, 3);
  assert.deepEqual(await p.$$eval("[name=glsTint]", (l) => l.map((e) => [e.value, e.checked])), TINTS.map((t, i) => [t, i === 0]));
  const d = await at(p, ".gls-dlg"); assert.equal(d.w, 500); assert.ok(d.y >= 0 && d.b <= 800, "all of it on the screen");
  // By keyboard: the arrow keys go through the colours, and what is chosen is named for a screen reader.
  await p.focus('[name="glsTint"]:checked'); await p.keyboard.press("ArrowRight");
  assert.equal(await p.$eval('[name="glsTint"]:checked', (e) => e.getAttribute("aria-label")), "Pink"); assert.deepEqual(await tints(p, ".gls-big"), ["pink"]);
  await p.click('.gls-cols label:has([value="bunny"])'); assert.deepEqual(await tints(p, ".gls-cols"), ["black"]);
  assert.equal(await p.$eval(".gls-big svg", (e) => e.dataset.shape + " " + e.dataset.tint), "bunny pink");
  assert.equal(await p.locator('[name="glsWhere"]').count(), 0, "Mates are in the cloud: nothing to choose");
  await p.fill("#glsName", "Rosa"); await p.click(".gls-dlg [type=submit]"); await p.waitForFunction(() => !document.querySelector(".gls-veil"));
  assert.deepEqual(sent.look, { shape: "bunny", color: "pick-pink" });
  assert.deepEqual(await tints(p, '[data-gl="gloopy-rosa"]'), ["teal"], "the list shows what is kept"); assert.deepEqual(await tints(p, '[data-gl="gloopy-inbox"]'), ["black"]);
  // Edit: the same screen, with what is there.
  await p.hover('[data-gl="gloopy-rosa"]'); await p.click('[data-more="gloopy-rosa"]'); await p.click('.gls-menu [data-do="edit"]');
  assert.deepEqual(await p.$$eval("[name=glsTint]:checked, [name=glsShape]:checked", (l) => l.map((e) => e.value)), ["cat", "teal"]); assert.equal(await p.inputValue("#glsName"), "Rosa");
  assert.deepEqual(x.errors, []); await x.ctx.close();
});

test("MS4 New Mate on a phone: a sheet from the bottom, eight in a row, nothing sideways, no Runs on; dark, small and lying down too", skip, async () => {
  for (const [w, h, dark] of [[393, 852, false], [412, 892, true], [320, 568, false], [740, 360, true]]) {
    const x = await site(await browser(), { width: w, height: h, dark, ua: IOS_UA, start: "/gloopy", api: phoneApi(G()).api, ready: false }), p = x.page, what = w + "x" + h;
    await p.tap("#gfGloopyApp #cdMenu"); await p.waitForTimeout(350); await p.tap("#phAdd"); await p.tap('[data-new="mate"]'); await p.waitForSelector(".gls-dlg");
    await p.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect && x.effect.getComputedTiming().iterations !== Infinity && x.effect.target && x.effect.target.closest(".gls-veil")).map((x) => x.finished.catch(() => {})))); // (measured once it has slid in: a slow machine is still a hair away at 250 ms)
    const d = await at(p, ".gls-dlg"); assert.deepEqual([d.x, Math.round(d.b), d.w], [0, h, w], what); assert.ok(d.y >= 0, what);
    assert.equal(new Set(await p.$$eval(".gls-cols label", (l) => l.map((e) => Math.round(e.getBoundingClientRect().y)))).size, 4, what);
    assert.equal(await p.locator(".gls-seg").count(), 0, what);
    const m = await misfits(p); assert.deepEqual([m.wide, m.out, m.small], [0, [], []], what);
    await p.tap('.gls-tints label[data-tint="purple"]'); assert.deepEqual(await tints(p, ".gls-big"), ["purple"], what);
    await p.tap(".gls-x"); assert.equal(await p.locator(".gls-veil").count(), 0, what);
    assert.deepEqual(x.errors, []); await x.ctx.close();
  }
});
