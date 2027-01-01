// AUTOMATIC SUMMARIES IN A CHAT, AS THE PERSON SEES THEM (2026-12-22, docs/features/chats-github-rewind.md): the page in Chromium, the
// real local runner and a scripted model whose use of the window is told, so the real limit is passed. No model, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withChat, chromium, say, callTool, seesText, waitFor, mine, chatText, openChat, send } from "./chat-harness.mjs";

const skip = { skip: !chromium && "playwright not installed" };
const words = (req) => (req.messages || []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content || ""))).join("\n");
const isSum = (req) => /^CRITICAL: Respond with TEXT ONLY/.test(String((req.messages || []).at(-1).content || ""));
const big = (m) => ({ ...m, usage: { in: 5_000_000, out: 50 } });
const quiet = async (p, words_) => { let n = 0; await waitFor(async () => { const o = await p.evaluate((w) => !window.CoderView._state.running && document.body.innerText.includes(w), words_); n = o ? n + 1 : 0; return n > 5; }, 25000); };

test("AS1 past the limit: summarized in the middle of a turn's tools; the rules, the memory, the tasks and the files worked on are there after it, the chat says so and keeps every message; rewind then offers the files only", skip, async () => {
  const reqs = []; let k = 0;
  const steps = [
    callTool("write", { file_path: "notes.txt", content: "the notes\n" }), callTool("task_create", { subject: "Write the tests", description: "Unit tests for the cart" }),
    big(callTool("read", { file_path: "cart.js" })),
    callTool("task_list", {}), say("Carried on."), say("Still here."),
  ];
  const answer = (req) => { reqs.push(req); if (isSum(req)) return say("<summary>THE SUMMARY: fixing the cart.</summary>"); return steps[k++] || say("Ok."); };
  await withChat(answer, async ({ p, c, SHOP, chats, errors }) => {
    writeFileSync(join(c.proj, "CODER.md"), "RULE-ONE: always use tabs.\n");
    mkdirSync(join(c.proj, ".coder", "rules"), { recursive: true }); writeFileSync(join(c.proj, ".coder", "rules", "a.md"), "RULE-TWO: no semicolons.\n");
    await openChat(p, SHOP, "Fixed the cart total."); await send(p, "Fix the total and write notes"); await quiet(p, "Carried on.");
    const at = reqs.findIndex(isSum); assert.ok(at > 0, "summarized"); assert.equal(reqs.filter(isSum).length, 1, "once");
    const after = words(reqs[at + 1]);
    for (const t of ["THE SUMMARY: fixing the cart.", "RULE-ONE: always use tabs.", "RULE-TWO: no semicolons.", "export const total", "the notes"]) assert.ok(after.includes(t), "after it: " + t);
    assert.ok(words(reqs[at + 2]).includes("Write the tests"), "the task list is as it was");
    assert.match(await chatText(p), /This chat was made shorter/);
    assert.deepEqual(await mine(p), ["Fix the cart", "Fix the total and write notes"]);
    await send(p, "and now?"); await quiet(p, "Still here.");
    assert.ok(words(reqs.at(-1)).includes("THE SUMMARY: fixing the cart."), "the next message goes on from it");
    assert.ok(chats.get(SHOP).messages.length);
    await send(p, "/rewind"); await p.waitForSelector(".cd-pick-col"); await p.locator(".cd-pick-col button", { hasText: "Fix the total" }).click();
    await p.waitForFunction(() => /Rewind to this message/.test((document.querySelector(".cd-sure-box h2") || {}).textContent || ""));
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".cd-pick-col button:not(.cd-sure-no)")].map((b) => b.textContent)), ["Restore files"]);
    assert.deepEqual(errors, []);
  });
});

test("AS2 a summary that fails: the chat goes on, no message is lost, and the next one tries again", skip, async () => {
  let sums = 0, broken = true;
  // (A summary refused once is asked for again in a plainer way, with no tools: that one fails too.)
  const own = (req) => (req.tools || []).some((t) => (t.name || (t.function && t.function.name)) === "bash");
  const answer = (req) => { if (isSum(req) || (!own(req) && broken)) { sums++; if (broken) throw new Error("the service had a problem"); return say("<summary>THE SUMMARY at last.</summary>"); } if (!own(req)) return say("ok"); const q = (req.messages || []).filter((m) => m.role === "user" && typeof m.content === "string" && !m.content.startsWith("(Note from")).at(-1).content, r = say("Re " + q.slice(0, 40) + "."); return q === "one" || q === "two" ? big(r) : r; };
  answer.all = true;
  await withChat(answer, async ({ p, SHOP, chats, errors }) => {
    await openChat(p, SHOP, "Fixed the cart total."); await send(p, "one"); await quiet(p, "Re one.");
    await send(p, "two"); await quiet(p, "Re two.");
    assert.ok(sums >= 1);
    assert.deepEqual(await mine(p), ["Fix the cart", "one", "two"]);
    await waitFor(() => words({ messages: chats.get(SHOP).messages }).includes("Re two."), 8000);
    const saved = words({ messages: chats.get(SHOP).messages });
    for (const t of ["Fix the cart", "Re one.", "Re two."]) assert.ok(saved.includes(t), "kept: " + t);
    broken = false; await send(p, "three"); await quiet(p, "Re three.");
    await waitFor(() => words({ messages: chats.get(SHOP).messages }).includes("THE SUMMARY at last."), 8000);
    assert.ok(words({ messages: chats.get(SHOP).messages }).includes("THE SUMMARY at last."), "the next one is made");
    assert.deepEqual(await mine(p), ["Fix the cart", "one", "two", "three"]);
    assert.deepEqual(errors, []);
  });
});

test("AS3 several in a row, in one chat: each summary holds the one before, and the chat still shows everything", skip, async () => {
  let k = 0, sums = 0; const seen = [];
  const answer = (req) => { if (isSum(req)) { sums++; seen.push(words(req)); return say("<summary>SUMMARY " + sums + ".</summary>"); } k++; return big(say("Answer " + k + ".")); };
  await withChat(answer, async ({ p, SHOP, errors }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    for (let i = 1; i <= 4; i++) { await send(p, "message " + i); await quiet(p, "Answer " + i + "."); }
    assert.equal(sums, 3);
    assert.ok(seen[1].includes("SUMMARY 1.") && seen[2].includes("SUMMARY 2."));
    assert.deepEqual(await mine(p), ["Fix the cart", "message 1", "message 2", "message 3", "message 4"]);
    assert.equal((await chatText(p)).match(/This chat was made shorter/g).length, 3);
    assert.deepEqual(errors, []);
  });
});
