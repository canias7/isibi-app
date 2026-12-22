// THE CHAT'S QUEUE, STOP AND COMMANDS WHILE CODER WORKS (2026-12-22, the feature tests; docs/features/chat.md). End to end: the
// page in the browser, a stand-in server, the real local runner, a scripted model (chat-harness.mjs). No model is called.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium, say, callTool, sleep, waitFor, gate, withChat, openChat, send, running, idle, waiting, mine, redLine, seesText, chatText } from "./chat-harness.mjs";

const skip = chromium ? { timeout: 120000 } : { skip: "no browser here", timeout: 120000 };
const box = (p) => p.inputValue("#cdIn");
/** A model whose first answer waits for `g`; the others come at once. */
const held = (g) => async (req, n) => { if (n === 1) await g.wait; return say("Answer " + n + "."); };
const start = async (p, words = "Start") => { await openChat(p, "shop", "Fixed the cart total."); await send(p, words); await running(p); };
/** `k` answers of the scripted model are in the chat. */
const answers = (p, k) => p.waitForFunction((n) => (document.body.innerText.match(/Answer \d+\./g) || []).length >= n, k, { timeout: 20000 });
/** The waiting card's Allow. */
const allow = (p) => p.locator("button:has-text('Allow once'), button:has-text('Yes'), button:has-text('Allow')").first().click({ timeout: 15000 });
const inModel = (D) => waitFor(() => D.seen.length > 0);

test("CQ1 a message typed while Coder works shows as Queued, and one or several go to Coder in order", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D, errors }) => {
    await start(p); await inModel(D);
    await send(p, "first"); await send(p, "second"); await send(p, "third");
    await waitFor(async () => (await waiting(p)).length === 3);
    assert.deepEqual(await waiting(p), [["Queued", "first"], ["Queued", "second"], ["Queued", "third"]]);
    assert.equal(await box(p), "");
    g.open(); await answers(p, 2); await idle(p);
    assert.deepEqual(await waiting(p), [], "nothing waits any more");
    const m = (await mine(p)).join("\n");
    assert.ok(m.indexOf("first") > 0 && m.indexOf("first") < m.indexOf("second") && m.indexOf("second") < m.indexOf("third"), m);
    assert.equal(m.split("second").length, 2, "each one goes once");
    assert.deepEqual(errors, []);
  });
});

test("CQ2 the ✕ takes one message back into the box, before what is typed there, and Coder never gets it", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D, errors }) => {
    await start(p); await inModel(D);
    await send(p, "keep this"); await send(p, "take <b>this</b> back");
    await waitFor(async () => (await waiting(p)).length === 2);
    await p.fill("#cdIn", "typed since");
    await p.click("#cdLog .cd-queued:has-text('take <b>this</b> back') .cd-queued-x");
    await waitFor(async () => (await waiting(p)).length === 1);
    assert.deepEqual(await waiting(p), [["Queued", "keep this"]]);
    assert.equal(await box(p), "take <b>this</b> back\ntyped since");
    g.open(); await answers(p, 2); await idle(p);
    assert.ok(!JSON.stringify(D.seen.map((x) => x.req.messages)).includes("this</b> back"), "taken back is not sent");
    assert.equal(await box(p), "take <b>this</b> back\ntyped since", "the box is left alone");
    assert.deepEqual(errors, []);
  });
});

test("CQ3 one Coder has read already is not taken back: the chat says so", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D, SHOP }) => {
    await start(p); await inModel(D);
    await send(p, "read me"); await waitFor(async () => (await waiting(p)).length === 1 && D.log.some((x) => /unqueue|queue/.test(x[1])));
    await sleep(200);
    const r = await D.runners.get(SHOP), call = r.call;
    r.call = (m, path, body) => (path === "/unqueue" ? Promise.resolve({ status: 200, body: { ok: true, removed: false, read: true } }) : call(m, path, body));
    await p.click("#cdLog .cd-queued-x");
    await seesText(p, "Coder has already read it, so it stays in the conversation.");
    assert.equal(await box(p), "");
    r.call = call; g.open(); await idle(p);
  });
});

test("CQ4 the Up key from the box's first line brings back everything that waits; from a later line it moves the caret", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D }) => {
    await start(p); await inModel(D);
    await send(p, "one"); await send(p, "/review"); await send(p, "! ls"); await send(p, "two");
    await waitFor(async () => (await waiting(p)).length === 4);
    await p.fill("#cdIn", "a\nb"); await p.press("#cdIn", "ArrowUp"); await sleep(200);
    assert.equal((await waiting(p)).length, 4, "the caret was on the second line");
    await p.fill("#cdIn", "draft"); await p.press("#cdIn", "ArrowUp");
    await waitFor(async () => (await waiting(p)).length === 1);
    assert.deepEqual(await waiting(p), [["Runs when Coder is done", "! ls"]], "a ! command stays");
    assert.equal(await box(p), "one\n/review\ntwo\ndraft");
    await p.fill("#cdIn", ""); await p.press("#cdIn", "ArrowUp");
    await waitFor(async () => (await waiting(p)).length === 0);
    assert.equal(await box(p), "! ls", "alone, into an empty box, it comes back");
    g.open(); await idle(p);
  });
});

test("CQ5 Ctrl+Enter while Coder is writing: the turn stops and the message goes at once, once", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D, errors }) => {
    await start(p); await inModel(D);
    await send(p, "waits"); await waitFor(async () => (await waiting(p)).length === 1);
    await p.fill("#cdIn", "now please"); await p.press("#cdIn", "Control+Enter");
    await answers(p, 1); await idle(p);
    assert.equal(D.turns.length, 2);
    assert.equal(D.turns[1].text, "waits\n\nnow please");
    assert.equal((await chatText(p)).split("Stopped.").length - 1, 1);
    assert.deepEqual(await waiting(p), []); assert.deepEqual(errors, []);
    g.open();
  });
});

test("CQ6 Ctrl+Enter with an empty box sends what waits; while a command runs, the command moves to the background and the turn goes on", skip, async () => {
  await withChat(async (req, n) => (n === 1 ? callTool("bash", { command: "touch made.txt; sleep 25", description: "Wait" }) : say("Answer " + n + ".")), async ({ p, D, c }) => {
    await start(p); await allow(p); await waitFor(() => existsSync(join(c.proj, "made.txt"))); await sleep(500);
    await send(p, "read me now"); await waitFor(async () => (await waiting(p)).length === 1); await sleep(300);
    const t0 = Date.now(); await p.press("#cdIn", "Control+Enter");
    await answers(p, 1); assert.ok(Date.now() - t0 < 15000, "it did not wait the command out");
    assert.equal(D.turns.length, 1, "the same turn read it");
    assert.ok(!(await chatText(p)).includes("Stopped."));
    assert.ok(JSON.stringify(D.seen[1].req.messages).includes("read me now"));
  }, { mode: "default" });
});

test("CQ7 commands typed while Coder works wait for its end and run one at a time, in order; nothing typed is lost", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D, errors }) => {
    await start(p); await inModel(D);
    const all = ["/init", "words", "/review the cart", "/nosuchthing hello", "/loop 5m check it", "/compact keep names"];
    for (const t of all) await send(p, t);
    await waitFor(async () => (await waiting(p)).length === all.length);
    assert.deepEqual((await waiting(p)).map((x) => x[1]), all);
    assert.deepEqual((await waiting(p)).map((x) => x[0]), ["Runs when Coder is done", "Queued", ...Array(4).fill("Runs when Coder is done")]);
    assert.equal(await box(p), ""); assert.equal(D.turns.length, 1);
    await p.fill("#cdIn", "still typing");
    g.open(); await waitFor(() => D.turns.length >= 7, 60000); await idle(p); await waitFor(async () => (await waiting(p)).length === 0);
    assert.deepEqual(D.turns.slice(1).map((t) => (t.compact ? "compact:" + t.compact.focus : t.shown || t.text)), ["/init", "words", "/review the cart", "/nosuchthing hello", "/loop 5m check it", "compact:keep names"]);
    assert.equal(await box(p), "still typing", "the box is left alone");
    assert.deepEqual(errors, []);
  });
});

test("CQ8 /clear typed while Coder works clears the chat after the turn, and what was typed after it goes to the new conversation", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D }) => {
    await start(p, "The old secret word is plum"); await inModel(D);
    await send(p, "/clear"); await waitFor(async () => (await waiting(p)).length === 1);
    g.open(); await seesText(p, "Started a new conversation with empty context");
    await idle(p); await send(p, "fresh start"); await answers(p, 2);
    assert.ok(!JSON.stringify(D.seen.filter((x) => JSON.stringify(x.req.messages).includes("fresh start"))[0].req.messages).includes("plum"));
  });
});

test("CQ9 a queued command runs also when another chat was opened meanwhile", skip, async () => {
  const g = gate();
  await withChat(async (req, n, chat) => { if (n === 1 && chat.startsWith("local-shop")) await g.wait; return say("Answer " + n + "."); }, async ({ p, D, errors, SHOP }) => {
    await start(p); await inModel(D);
    await send(p, "/review"); await waitFor(async () => (await waiting(p)).length === 1);
    await openChat(p, "blog", "Wrote it.");
    assert.deepEqual(await waiting(p), [], "the other chat shows none of it");
    g.open(); await waitFor(() => D.turns.length === 2);
    assert.equal(D.turns[1].chat, SHOP); assert.equal(D.turns[1].shown, "/review"); assert.equal(D.turns[1].text, "SLASH TURN /review");
    assert.deepEqual(errors, []);
  });
});

test("CQ10 Esc pressed many times stops once: one \"Stopped.\", and what waits goes next", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D, errors }) => {
    await start(p); await inModel(D);
    await send(p, "after the stop"); await waitFor(async () => (await waiting(p)).length === 1);
    await p.focus("#cdIn"); for (let i = 0; i < 6; i++) { await p.keyboard.press("Escape"); await sleep(15); }
    await answers(p, 1); await idle(p);
    assert.equal((await chatText(p)).split("Stopped.").length - 1, 1);
    assert.equal(D.turns.length, 2); assert.equal(D.turns[1].text, "after the stop"); assert.deepEqual(errors, []);
    g.open();
  });
});

test("CQ11 a page loaded again while Coder works keeps what waits", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D }) => {
    await start(p); await inModel(D);
    await send(p, "/review"); await send(p, "a message"); await waitFor(async () => (await waiting(p)).length === 2); await sleep(300);
    await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForSelector("#cdSideNew:not([disabled])", { state: "attached" });
    if (!(await p.$("#cdLog"))) await p.click('.gf-item[data-chat^="local-shop"]');
    await seesText(p, "a message");
    assert.deepEqual((await waiting(p)).map((x) => x[1]), ["/review", "a message"]);
    g.open(); await waitFor(() => D.turns.length === 3 && D.turns[1].shown === "/review" && D.turns[2].text === "a message"); await answers(p, 3);
    assert.equal((await mine(p)).filter((x) => x === "a message").length, 1);
  });
});

test("CQ12 the 51st waiting message is not dropped, and a very long one is not cut", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D }) => {
    await start(p); await inModel(D);
    const long = "L".repeat(60000) + " THE END";
    await send(p, long);
    for (let i = 1; i <= 52; i++) await send(p, "m" + i + ".");
    await waitFor(async () => (await waiting(p)).length === 53);
    g.open(); await waitFor(async () => (await waiting(p)).length === 0, 40000); await idle(p);
    const got = JSON.stringify(D.seen.map((x) => x.req.messages));
    assert.ok(got.includes("THE END"), "the long one came whole");
    for (let i = 1; i <= 52; i++) assert.ok(got.includes("m" + i + "."), "m" + i);
  });
});

test("CQ13 commands that take no words run when some are typed after them, working or not; none goes to the model", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D }) => {
    await openChat(p, "shop", "Fixed the cart total.");
    const all = ["/status please", "/usage now", "/todos x", "/list-agents x", "/context foo"];
    for (const t of all) { await send(p, t); await sleep(300); assert.equal(await box(p), "", t); }
    assert.equal(D.turns.length, 0);
    await send(p, "Start"); await running(p); await inModel(D);
    for (const t of all) { await send(p, t); await sleep(200); assert.equal(await box(p), "", t); }
    assert.deepEqual(await waiting(p), []); g.open(); await idle(p); assert.equal(D.turns.length, 1);
  });
});

test("CQ14 /compact shows once in the chat, and its words are not part of what is summed up", skip, async () => {
  await withChat(async () => say("<summary>The cart was fixed.</summary>"), async ({ p, D, chats, SHOP }) => {
    chats.get(SHOP).messages = [1, 2, 3].flatMap((i) => [{ role: "user", content: "Question " + i }, { role: "assistant", content: "Reply " + i }]);
    await openChat(p, "shop", "Fixed the cart total.");
    await send(p, "/compact keep the names"); await seesText(p, "Conversation compacted"); await idle(p);
    assert.equal((await mine(p)).filter((x) => x.startsWith("/compact")).length, 1);
    const asked = D.seen[0].req.messages.filter((m) => m.role === "user").map((m) => JSON.stringify(m.content));
    assert.ok(!asked.some((t) => t.startsWith('"/compact')), "not a message of the conversation");
  });
});

test("CQ15 while a permission card waits, a typed message waits with it and is read after the answer", skip, async () => {
  await withChat(async (req, n) => (n === 1 ? callTool("bash", { command: "touch made.txt", description: "Make a file" }) : say("Answer " + n + ".")), async ({ p, D }) => {
    await start(p); await seesText(p, "touch made.txt"); await waitFor(async () => (await p.locator("[data-perm], .cd-perm, [data-ans]").count()) > 0);
    await p.fill("#cdIn", "and then this"); await p.press("#cdIn", "Enter");
    await waitFor(async () => (await waiting(p)).length === 1);
    assert.equal(D.turns.length, 1); assert.equal(await redLine(p), "");
    await allow(p);
    await answers(p, 1); await idle(p);
    assert.equal(D.turns.length, 1); assert.ok(JSON.stringify(D.seen[1].req.messages).includes("and then this"));
  }, { mode: "default" });
});
