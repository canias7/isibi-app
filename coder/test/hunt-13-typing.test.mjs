// CODER'S CHAT PAGE, WHAT IS TYPED (2026-12-26): typing Japanese, Chinese or Korean; a name being typed as another chat opens; @ with names in every language or with spaces.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium, idle, openChat, say, seesText, send, sleep, waitFor, withChat } from "./chat-harness.mjs";
import { mentionedPaths } from "../container/coder-agent.mjs";
import { fileMentions } from "../src/coder-routes.mjs";

const opt = { skip: chromium ? false : "no browser here", timeout: 120000 };
const row = (id) => `.gf-item[data-chat="${id}"]`;
/** The Enter that only picks a word, as the browser sends it (`only229`: as Safari does, with nothing but the key's number). */
const pick = (p, sel, only229) => p.evaluate(([s, o]) => document.querySelector(s).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: !o, keyCode: 229, bubbles: true, cancelable: true })), [sel, !!only229]);

test("H13-10 the Enter that picks a word while Japanese is typed saves no name, opens no search result and sends no message; the next Enter does", opt, async () => {
  await withChat(() => say("ok"), async ({ p, SHOP, D, chats, errors }) => {
    await openChat(p, "shop", "Fixed");
    await p.hover(row(SHOP)); await p.click(`[data-rowmenu="${SHOP}"]`); await p.click(`[data-rename="${SHOP}"]`);
    await p.fill("#cdSideRenameIn", "かんじ"); await pick(p, "#cdSideRenameIn"); await sleep(200);
    assert.equal(await p.locator("#cdSideRenameIn").count(), 1, "still typing the name");
    await p.press("#cdSideRenameIn", "Enter"); await waitFor(() => [...chats.values()].some((c) => c.meta.title === "かんじ"));
    await p.fill("#cdRecentsSearchIn", "post"); await pick(p, "#cdRecentsSearchIn"); await sleep(300);
    assert.equal(await p.locator("#cdRecentsSearchIn").inputValue(), "post", "the search is still open");
    await p.press("#cdRecentsSearchIn", "Escape");
    await p.fill("#cdIn", "こんにちは"); await pick(p, "#cdIn", true); await sleep(300);
    assert.equal(await p.inputValue("#cdIn"), "こんにちは"); assert.equal(D.seen.length, 0, "nothing was sent");
    await p.press("#cdIn", "Enter"); await seesText(p, "ok"); await idle(p); assert.deepEqual(errors, []);
  });
});

test("H13-11 opening another chat while a name is being typed in the bar saves that name, and the other chat has no box open", opt, async () => {
  await withChat(() => say("ok"), async ({ p, SHOP, BLOG, chats, errors }) => {
    await openChat(p, "shop", "Fixed");
    await p.click("#cdTitleBar"); await p.fill("#cdTitleIn", "New name"); await p.click(row(BLOG)); await seesText(p, "Wrote it.");
    await waitFor(() => chats.get(SHOP).meta.title === "New name");
    assert.equal(await p.locator("#cdTitleIn").count(), 0); assert.equal(chats.get(BLOG).meta.title, "Write the post"); assert.deepEqual(errors, []);
  });
});

test("H13-12 @ finds file names in every language, puts a name with spaces in quotes, and each file's words reach the message", opt, async () => {
  await withChat(() => say("ok"), async ({ p, c, D, errors }) => {
    fs.writeFileSync(c.proj + "/my notes.md", "NOTESINSIDE"); fs.writeFileSync(c.proj + "/日本語.md", "NIHONINSIDE"); fs.writeFileSync(c.proj + "/résumé.md", "RESUINSIDE");
    await openChat(p, "shop", "Fixed"); await p.click("#cdIn");
    for (const [typed, file] of [["see @my", "my notes.md"], ["and @rés", "résumé.md"], ["and @日", "日本語.md"]]) {
      await p.keyboard.insertText(typed); await p.waitForFunction((f) => [...document.querySelectorAll("[data-file]")].some((x) => x.dataset.file === f), file); await p.keyboard.press("Enter"); await sleep(150);
    }
    assert.equal((await p.inputValue("#cdIn")).trim(), 'see @"my notes.md" and @résumé.md and @日本語.md');
    await p.keyboard.press("Enter"); await waitFor(() => D.seen.length > 0); const j = JSON.stringify(D.seen[0].req.messages);
    for (const w of ["NOTESINSIDE", "NIHONINSIDE", "RESUINSIDE"]) assert.ok(j.includes(w), w);
    await idle(p); assert.deepEqual(errors, []);
  });
});

test("H13-13 the paths a message names, on the computer and in the Worker: the same ones, never above the folder", () => {
  const paths = (t) => { const w = fileMentions(t); return w ? w.replace(/^.*?: /s, "").replace(/\.\)$/, "").split(", ") : []; };
  for (const [t, want] of [['@"my notes.md" and @a.js', ["my notes.md", "a.js"]], ["@日本語.md", ["日本語.md"]], ["@résumé.md.", ["résumé.md"]], ['@"../secret.txt" @../x.md', []], ['@"" @" "', []], ['read @"Makefile" now', ["Makefile"]], ["(@src/a.js)", []], ["@app/(auth)/page.tsx", ["app/(auth)/page.tsx"]]]) {
    assert.deepEqual(mentionedPaths(t), want, t); assert.deepEqual(paths(t), want, t);
  }
  const t0 = Date.now(); mentionedPaths('@"' + "a".repeat(200000)); mentionedPaths("@" + "日".repeat(100000)); mentionedPaths('@"'.repeat(50000)); assert.ok(Date.now() - t0 < 3000, "a long one is quick: " + (Date.now() - t0));
});

test("H13 the @ list's way of writing a path: a folder goes in bare, and whatever it writes is read back as that path", () => {
  const src = fs.readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), line = /const atPath = (\(p\) => .*);\n/.exec(src);
  const atPath = new Function("return " + line[1])();
  for (const p of ["src/", "src/parts/", "日本/", "a.js", "src/a b.js", "Makefile", "app/(auth)/page.tsx", "my dir/", ".github/", ".env", "docs/fin.", "pages/[id].tsx"]) assert.deepEqual(mentionedPaths("see @" + atPath(p) + " now"), [p], p);
  for (const p of ["src/", "src/parts/", "日本/", "a.js"]) assert.equal(atPath(p), p);
});
