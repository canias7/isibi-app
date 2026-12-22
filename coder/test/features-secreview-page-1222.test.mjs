// THE SECURITY REVIEW AND THE SECURITY SCAN AS DRAWN (2026-12-22, docs/features/security-review.md): the real page in Chromium over a
// stand-in for the computer's runner (audit-lost-harness.mjs). The review's note in every order of things that can happen while it is
// being made, and the security commands typed at any moment. No AI call. FSRP_SHOT=<dir> saves pictures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { site, CHATS } from "./audit-lost-harness.mjs";
import { SECSCAN_TEXT } from "../container/coder-secscan-text.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 120_000 };
const [A, B] = CHATS;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what, ms = 12_000) => { const end = Date.now() + ms; for (;;) { if (await f()) return; if (Date.now() > end) assert.fail("not in time: " + what); await wait(50); } };
const send = async (H, t) => { await H.p.fill("#cdIn", t); await H.p.press("#cdIn", "Enter"); };
const turns = (H, id, k) => until(() => H.R[id].turns.length >= k, "turn " + k + " of " + id);
const note = (f) => ({ type: "note", warn: true, text: "Security review: 1 possible issue in this turn's changes. " + f + ":2: User input reaches eval. Want me to fix it?", secReview: [{ file: f, line: 2, category: "Code injection", issue: "User input reaches eval.", fix: "Parse it", severity: "high" }], n: "N-" + f });
const shown = (H, f) => H.p.evaluate((x) => (document.querySelector("#cdLog").textContent.match(new RegExp("Security review: 1 possible issue in this turn's changes. " + x.replace(".", "\\."), "g")) || []).length, f);
const kept = (H, id, f) => H.saved[id].filter((e) => e.n === "N-" + f).length;
const shot = async (H, name) => { if (process.env.FSRP_SHOT) await H.p.screenshot({ path: process.env.FSRP_SHOT + "/" + name + ".png" }); };
const run = (name, fn) => test(name, skip, async () => { const H = await site(chromium); try { await fn(H); assert.deepEqual(H.errors, []); } finally { await H.browser.close(); } });

run("FSRP1 a message sent while two turns' reviews run: each note shows once, is saved once, and is still there after a reload", async (H) => {
  await send(H, "one"); await turns(H, A, 1);
  H.R[A].sec = true; H.finish(A, "First done.");
  await until(() => H.p.evaluate(() => document.querySelector("#cdLog").textContent.includes("First done.")), "the answer, not held back by the review");
  await wait(600);
  await send(H, "two"); await turns(H, A, 2);
  H.finish(A, "Second done."); await wait(900);
  H.push(A, [note("two.js")]); await until(() => kept(H, A, "two.js"), "the second turn's note saved");
  await wait(700);
  H.push(A, [note("one.js")]); H.R[A].sec = false;
  await until(() => kept(H, A, "one.js"), "the first turn's note, which came last");
  await wait(500);
  for (const f of ["one.js", "two.js"]) { assert.equal(await shown(H, f), 1, f); assert.equal(kept(H, A, f), 1, f); }
  await shot(H, "secreview-two-notes");
  await H.reload(false); await H.open(A); await wait(1200);
  for (const f of ["one.js", "two.js"]) { assert.equal(await shown(H, f), 1, f + " after a reload"); assert.equal(kept(H, A, f), 1, f); }
});

run("FSRP2 the page loaded again while the review runs, and the app opened again: the note still comes, once", async (H) => {
  await send(H, "one"); await turns(H, A, 1);
  H.R[A].sec = true; H.finish(A, "First done."); await until(() => H.knobs.turnAt[A], "the turn saved");
  await H.reload(false); await H.open(A); await wait(800);
  H.push(A, [note("one.js")]); H.R[A].sec = false;
  await until(() => kept(H, A, "one.js"), "the note saved after the reload");
  assert.equal(await shown(H, "one.js"), 1);
  await H.open(B); await H.open(A); await wait(1200);
  assert.equal(await shown(H, "one.js"), 1); assert.equal(kept(H, A, "one.js"), 1);
});

run("FSRP3 the note comes while another chat is on screen: not shown there, there when the chat is opened, told to Coder with the next message, and not again after that", async (H) => {
  await send(H, "one"); await turns(H, A, 1);
  H.R[A].sec = true; H.finish(A, "First done."); await until(() => H.knobs.turnAt[A], "the turn saved");
  await H.open(B); await wait(300);
  H.push(A, [note("one.js")]); H.R[A].sec = false;
  await until(() => kept(H, A, "one.js"), "saved with the other chat on screen");
  assert.equal(await shown(H, "one.js"), 0, "not in the other chat");
  await H.open(A); await wait(500); assert.equal(await shown(H, "one.js"), 1);
  await send(H, "yes, fix it"); await turns(H, A, 2);
  assert.deepEqual((H.R[A].turns[1].secFound || []).map((x) => x.file), ["one.js"], "the runner is given the findings, in case the app was closed since");
  H.finish(A, "Fixed."); await until(() => H.p.evaluate(() => document.querySelector("#cdLog").textContent.includes("Fixed.")), "the second answer"); await wait(500);
  await send(H, "thanks"); await turns(H, A, 3);
  assert.equal(H.R[A].turns[2].secFound, undefined, "told once");
  H.finish(A, "Ok.");
});

run("FSRP4 /security-scan typed while Coder works: it waits with its line and its ✕, then runs alone as the scan it is", async (H) => {
  await send(H, "one"); await turns(H, A, 1);
  await send(H, "/security-scan src");
  await H.p.waitForSelector("[data-unqueue-local]", { timeout: 5000 });
  assert.equal(await H.p.inputValue("#cdIn"), "", "taken from the box");
  await shot(H, "secscan-waiting");
  await H.p.click("[data-unqueue-local]");
  assert.equal(await H.p.inputValue("#cdIn"), "/security-scan src", "the ✕ gives it back");
  await H.p.press("#cdIn", "Enter"); await H.p.waitForSelector("[data-unqueue-local]");
  await send(H, "and a normal message"); await wait(400);
  assert.ok(!H.R[A].queued.some((q) => /security-scan/.test(q.text)), "never given to the running turn as words");
  H.finish(A, "First done.");
  await turns(H, A, 2); if (!H.R[A].turns[1].secScan) { H.finish(A, "Ok."); await turns(H, A, 3); }
  const t = H.R[A].turns.find((x) => x.secScan);
  assert.ok(t.text.includes(SECSCAN_TEXT.slice(0, 80)) && t.text.endsWith("src")); assert.equal(t.shown, "/security-scan src"); assert.doesNotMatch(t.text, /and a normal message/);
  H.finish(A, "Scanned 3 files.");
});

run("FSRP5 the chat left before the waiting scan starts: it starts there by itself, still as the scan", async (H) => {
  await send(H, "one"); await turns(H, A, 1);
  await send(H, "/security-scan"); await H.p.waitForSelector("[data-unqueue-local]");
  await H.open(B); H.finish(A, "First done.");
  await turns(H, A, 2);
  assert.equal(H.R[A].turns[1].secScan, true); assert.equal(H.R[A].turns[1].shown, "/security-scan");
  H.finish(A, "Scanned."); await wait(600);
  assert.equal(H.R[B].turns.length, 0);
});

run("FSRP6 /security-review and /security-scan typed with nothing running, twice in a row; the scan sent to Coder is not shown as words", async (H) => {
  for (const [k, t] of ["/security-review the login", "/security-scan", "/security-scan"].entries()) {
    await send(H, t); await turns(H, A, k + 1);
    const b = H.R[A].turns[k]; assert.equal(b.shown, t); assert.equal(b.secScan, /scan/.test(t) ? true : undefined);
    H.finish(A, "Report " + k + "."); await until(() => H.p.evaluate((x) => document.querySelector("#cdLog").textContent.includes("Report " + x + "."), k), "report " + k); await wait(400);
  }
  assert.ok(!(await H.p.evaluate(() => document.querySelector("#cdLog").textContent)).includes(SECSCAN_TEXT.slice(0, 60)));
});
