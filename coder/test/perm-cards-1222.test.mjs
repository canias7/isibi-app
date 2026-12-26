// THE APPROVAL CARDS AT THEIR LIMITS, in a real browser with the real runner and a scripted model (2026-12-22, the permissions pass;
// docs/features/permissions.md).
//  PC1 a very long command, one of 300 lines and a very long file name: the buttons stay in the window and nothing scrolls
//      sideways, wide and phone, light and dark, today's layout and the new one. PERM_SHOTS=<folder> keeps the pictures.
//  PC2 one answer a card: a double-click, or Enter or Esc still held, never answers the card that comes next
//  PC3 Yes is for that once; several calls in one answer ask one after another
//  PC4 the page closed and opened again with a card open: the same card, and its answer works; Stop closes a waiting card and
//      nothing runs; the next message works
//  PC5 the mode changed while a card waits: the card stays; the next call follows the new mode
//  PC6 two windows with the same card: one answer counts, the other window lets go of it
//  PC7 "Trust this folder?" at its limits: a folder that asks for a great deal, a very long path, a folder that can't be trusted;
//      the buttons stay in view; Cancel and Esc trust nothing; the first screen with no folder yet
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, withChat, openChat, send, idle, say, callTool, sleep, waitFor, chatText } from "./chat-harness.mjs";

const skip = { skip: !chromium && "playwright not installed" };
const SHOTS = process.env.PERM_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const CARD = ".cd-perm.cd-pl.is-live";
const card = (p, ms = 20000) => p.waitForSelector(CARD, { timeout: ms });
const cardText = (p) => p.$eval(CARD, (e) => e.innerText);
const pick = (p, c) => p.click(CARD + ' [data-perm-choice="' + c + '"]');
const asBash = (c) => callTool("bash", { command: c, description: "A test" });
/** The model: the message's `RUN a ;; b` commands, one a step (or all in one answer, `RUNALL`); then "All done." */
const model = (req) => {
  const text = (m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content || ""));
  const at = req.messages.findLastIndex((m) => m.role === "user" && /(RUN(ALL)? [a-z]|LONGLINE|LONGNAME|MANYLINES)/.test(text(m)) && !/^\s*<system-reminder>/.test(text(m)));
  const t = at < 0 ? "" : text(req.messages[at]), all = /RUNALL ([^"<]*)/.exec(t), one = /RUN ([^"<]*)/.exec(t);
  const did = req.messages.slice(at + 1).filter((m) => m.role === "assistant").length;
  const list = (all || one || ["", ""])[1].split(" ;; ").map((x) => x.trim()).filter(Boolean);
  if (all) return did ? say("All done.") : { message: { role: "assistant", content: "", tool_calls: list.map((c) => asBash(c).message.tool_calls[0]) }, usage: { in: 1, out: 1 } };
  if (/LONGNAME/.test(t)) return did ? say("All done.") : callTool("write", { file_path: "a-" + "very-long-name-".repeat(14) + "end.txt", content: "x\n" });
  if (/LONGLINE/.test(t)) return did ? say("All done.") : asBash("touch one.txt; echo " + "x".repeat(9000));
  if (/MANYLINES/.test(t)) return did ? say("All done.") : asBash(Array.from({ length: 300 }, (_, i) => "touch file-" + i + ".txt").join("\n"));
  return list[did] ? asBash(list[did]) : say("All done.");
};

for (const [W, H, dark, one] of [[1280, 820, false, false], [390, 760, true, false], [1024, 640, true, true]]) test("PC1 long commands and names on the card, " + W + " wide, " + (dark ? "dark" : "light") + (one ? ", the new layout" : ""), skip, async () => {
  await withChat(model, async ({ p, SHOP, errors, c }) => {
    if (W < 700) { await p.waitForSelector('.gf-item[data-chat="' + SHOP + '"]', { state: "attached", timeout: 15000 }); await p.evaluate((id) => document.querySelector('.gf-item[data-chat="' + id + '"]').click(), SHOP); } else await openChat(p, SHOP, "Fixed the cart total.");
    await p.waitForSelector("#cdIn");
    for (const what of ["LONGLINE", "MANYLINES", "LONGNAME"]) {
      await send(p, what); await card(p); await sleep(200);
      for (const open of [false, true]) {
        const tog = await p.$(CARD + " [data-perm-open]");
        if (open) { if (!tog) continue; if ((await tog.getAttribute("aria-expanded")) !== "true") await tog.click(); await sleep(150); }
        const g = await p.evaluate((sel) => { const bs = [...document.querySelectorAll(sel + " [data-perm-choice]")], b = bs.map((x) => x.getBoundingClientRect()), seen = bs.every((x, i) => { const at = document.elementFromPoint(b[i].left + b[i].width / 2, b[i].top + b[i].height / 2); return !!at && x.contains(at); }); const box = document.querySelector("#cdIn").getBoundingClientRect(); return { n: b.length, seen, lines: getComputedStyle(document.querySelector(sel + " .cd-perm-pre") || document.body).textDecorationLine + ((x) => (x ? getComputedStyle(x).textDecorationLine : ""))(document.querySelector(sel + " .cd-pl-more")), inside: b.every((r) => r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5), wide: document.documentElement.scrollWidth <= innerWidth, tall: document.documentElement.scrollHeight <= innerHeight + 1, box: box.bottom <= innerHeight + 0.5 }; }, CARD);
        if (SHOTS) await p.screenshot({ path: join(SHOTS, ["card", what.toLowerCase(), open ? "open" : "shut", W, dark ? "dark" : "light", one ? "new" : "today"].join("-") + ".png") });
        assert.ok(g.n >= 2, what); assert.deepEqual({ ...g, n: 0 }, { n: 0, seen: true, lines: open ? "nonenone" : g.lines, inside: true, wide: true, tall: true, box: true }, what + (open ? " opened" : ""));
      }
      await pick(p, "no"); await p.keyboard.press("Escape").catch(() => {});
      assert.ok(await waitFor(async () => !(await p.$(CARD))), "the card is gone"); await idle(p);
    }
    assert.ok(!existsSync(join(c.proj, "one.txt")));
    assert.deepEqual(errors, []);
  }, { W, H, dark, one, mode: "default" });
});

test("PC2 one answer a card: a double-click, and Enter or Esc held down, answer only the card they were meant for", skip, async () => {
  await withChat(model, async ({ p, SHOP, errors, c }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    const has = (f) => existsSync(join(c.proj, f));
    await send(p, "RUN touch a1 ;; touch a2 ;; touch a3"); await card(p);
    // (The second click of a double-click lands once the next card is there, as with a quick machine and a slow hand.)
    const at = await p.$eval(CARD + ' [data-perm-choice="yes"]', (b) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.move(...at); await p.mouse.down({ clickCount: 1 }); await p.mouse.up({ clickCount: 1 });
    await p.waitForFunction((s) => { const x = document.querySelector(s); return x && x.innerText.includes("a2"); }, CARD, { timeout: 15000 });
    await p.mouse.down({ clickCount: 2 }); await p.mouse.up({ clickCount: 2 }); await sleep(500);
    assert.match(await cardText(p), /a2/); assert.deepEqual([has("a1"), has("a2")], [true, false]);
    // (Enter held: the first press answers; the repeats don't.)
    await p.keyboard.down("Enter");
    await p.waitForFunction((s) => { const x = document.querySelector(s); return x && x.innerText.includes("a3"); }, CARD, { timeout: 15000 });
    for (let k = 0; k < 5; k++) { await p.keyboard.down("Enter"); await sleep(60); }
    await p.keyboard.up("Enter"); await sleep(400);
    assert.match(await cardText(p), /a3/); assert.deepEqual([has("a2"), has("a3")], [true, false]);
    await p.keyboard.press("Enter"); await idle(p); assert.ok(has("a3"));
    assert.deepEqual(errors, []);
  }, { mode: "default" });
});

test("PC3 a Yes to a command is for that once: the same kind asks again; calls made together ask one after another", skip, async () => {
  await withChat(model, async ({ p, SHOP, errors, c, D }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    await send(p, "RUN touch b1 ;; touch b2"); await card(p);
    // (Yes and No-and-tell only, the card's design; what always runs is set on the Permissions page.)
    assert.deepEqual(await p.$$eval(CARD + " [data-perm-choice]", (l) => l.map((x) => x.dataset.permChoice)), ["yes", "no"]);
    await pick(p, "yes");
    await p.waitForFunction((s) => { const x = document.querySelector(s); return x && x.innerText.includes("b2"); }, CARD, { timeout: 15000 });
    assert.ok(existsSync(join(c.proj, "b1"))); assert.ok(!existsSync(join(c.proj, "b2")));
    await pick(p, "yes"); await idle(p);
    await send(p, "RUNALL mkdir e1 ;; mkdir e2 ;; mkdir e3"); await card(p);
    for (const d of ["e1", "e2", "e3"]) { await p.waitForFunction(([s, t]) => { const x = document.querySelector(s); return x && x.innerText.includes(t); }, [CARD, d], { timeout: 15000 }); assert.equal((await p.$$(CARD)).length, 1); await pick(p, "yes"); }
    await idle(p); for (const d of ["e1", "e2", "e3"]) assert.ok(existsSync(join(c.proj, d)), d);
    assert.deepEqual(errors, []); assert.ok(D.turns.length === 2);
  }, { mode: "default" });
});

test("PC4 the page closed with a card open, then opened again: the card is there and works; Stop ends a waiting card, and the next message works", skip, async () => {
  await withChat(model, async ({ p, SHOP, errors, c }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    await send(p, "RUN touch f1"); await card(p);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { state: "attached" });
    if (!(await p.$(CARD))) await openChat(p, SHOP, "RUN touch f1");
    await card(p); assert.match(await cardText(p), /f1/); assert.ok(!existsSync(join(c.proj, "f1")));
    await pick(p, "yes"); await idle(p); assert.ok(existsSync(join(c.proj, "f1")));
    await send(p, "RUN touch g1"); await card(p);
    await p.click("#cdStop, .cd-stop"); await idle(p); await sleep(300);
    assert.equal((await p.$$(CARD)).length, 0); assert.ok(!existsSync(join(c.proj, "g1")));
    await send(p, "RUN touch g2"); await card(p); await pick(p, "yes"); await idle(p); assert.ok(existsSync(join(c.proj, "g2")));
    assert.deepEqual(errors, []);
  }, { mode: "default" });
});

test("PC5 the mode changed while a card waits: the card stays for its answer; the next call follows the new mode", skip, async () => {
  const answer = Object.assign((req) => (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || [])) ? say('{"decision":"allow"}') : (req.tools || []).length ? model(req) : say("ok")), { all: true });
  await withChat(answer, async ({ p, SHOP, errors, c }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    await send(p, "RUN touch h1 ;; touch h2 ;; touch h3"); await card(p);
    await p.click('button[aria-label^="Mode:"]'); await p.click('[data-sw="auto"]'); await sleep(400);
    assert.match(await cardText(p), /h1/); assert.ok(!existsSync(join(c.proj, "h1")));
    await pick(p, "yes"); await idle(p);
    for (const f of ["h1", "h2", "h3"]) assert.ok(existsSync(join(c.proj, f)), f);
    assert.match(await chatText(p), /All done\./); assert.deepEqual(errors, []);
  }, { mode: "default" });
});

test("PC6 the same card in two windows: one answer counts and the command runs once; the other window lets go of the card", skip, async () => {
  await withChat(model, async ({ p, ctx, SHOP, errors, c }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    await send(p, "RUN echo once >> count.txt ;; touch k2"); await card(p);
    const q = await ctx.newPage(); await q.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await q.waitForSelector("#cdSideNew:not([disabled])", { state: "attached" }); await openChat(q, SHOP, "count.txt").catch(() => {});
    await card(q);
    await Promise.all([pick(p, "yes"), pick(q, "yes")]);
    for (const w of [p, q]) await w.waitForFunction((s) => { const x = document.querySelector(s); return x && x.innerText.includes("k2"); }, CARD, { timeout: 15000 });
    assert.equal(readFileSync(join(c.proj, "count.txt"), "utf8"), "once\n");
    await pick(q, "no"); await q.keyboard.press("Escape").catch(() => {});
    assert.ok(await waitFor(async () => !(await p.$(CARD))), "the card is gone"); assert.equal((await p.$$(CARD)).length, 0); assert.ok(!existsSync(join(c.proj, "k2")));
    assert.deepEqual(errors, []);
  }, { mode: "default" });
});

for (const [W, H, dark, one] of [[1280, 820, false, false], [390, 700, true, false], [1024, 640, true, true]]) test("PC7 the trust question at its limits, " + W + " wide, " + (dark ? "dark" : "light") + (one ? ", the new layout" : ""), skip, async () => {
  await withChat(model, async ({ p, errors }) => {
    const long = "/Users/ana/" + "a-very-long-folder-name-".repeat(9) + "end";
    await p.evaluate((long) => {
      const L = window.gofartherDesktop.local; window.__t = [];
      L.recent = async () => []; L.choose = async () => window.__pick;
      L.trust = async (x) => { window.__t.push("trust " + x); return true; }; L.readOnly = async (x) => { window.__t.push("readOnly " + x); return true; };
      const many = (f) => Array.from({ length: 60 }, (_, i) => f(i));
      L.inspect = async (x) => (x === "/Users" ? { problem: "This folder has your whole home folder in it, so it can't be trusted. Choose a folder inside your home folder.", grants: null }
        : { problem: "", grants: { files: [".coder/settings.json", ".coder/settings.local.json"], allow: many((i) => "Bash(npm run step-" + i + " " + "x".repeat(120) + " *)"), dirs: many((i) => "/srv/shared/" + i), mode: "bypassPermissions", hooks: many((i) => "PreToolUse: ./hook-" + i + ".sh"), bad: [] } });
      window.__pick = { path: long, label: long, name: "end", trusted: false };
    }, long);
    const fits = () => p.evaluate(() => { const bs = [...document.querySelectorAll("#cdTrustWrap .cd-sure-row button")]; return { n: bs.length, seen: bs.every((b) => { const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && !!at && b.contains(at); }), wide: document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#cdTrustWrap .cd-sure-box")].every((b) => b.scrollWidth <= b.clientWidth + 1) }; });
    const shot = async (n) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, ["trust", n, W, dark ? "dark" : "light", one ? "new" : "today"].join("-") + ".png") }); };
    if (W < 700) await p.evaluate(() => document.querySelector("#cdSideNew").click()); else await p.click("#cdSideNew");
    await p.waitForSelector("#cdNlOpenFolder"); await sleep(300); await shot("first-screen");
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.click("#cdNlOpenFolder"); await p.waitForSelector("#cdTrustYes:not([disabled])"); await sleep(150); await shot("asks-for-a-lot");
    assert.deepEqual(await fits(), { n: 3, seen: true, wide: true });
    await p.keyboard.press("Escape"); await p.waitForSelector("#cdTrustWrap", { state: "detached", timeout: 5000 });
    await p.click("#cdNlOpenFolder"); await p.waitForSelector("#cdTrustYes:not([disabled])"); await p.click("#cdTrustNo"); await p.waitForSelector("#cdTrustWrap", { state: "detached", timeout: 5000 });
    await p.evaluate(() => { window.__pick = { path: "/Users", label: "/Users", name: "Users", trusted: false }; });
    await p.click("#cdNlOpenFolder"); await p.waitForSelector(".cd-trust-problem"); await shot("not-possible");
    assert.match(await p.innerText(".cd-trust-problem"), /whole home folder/); assert.deepEqual(await fits(), { n: 3, seen: true, wide: true });
    assert.deepEqual(await p.$$eval("#cdTrustYes, #cdTrustRo", (b) => b.map((x) => x.disabled)), [true, true]);
    await p.click("#cdTrustNo"); assert.deepEqual(await p.evaluate(() => window.__t), []); assert.deepEqual(errors, []);
  }, { W, H, dark, one, mode: "default" });
});
