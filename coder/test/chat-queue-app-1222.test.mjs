// WHAT ONLY SHOWED IN THE REAL APP WITH MESSAGES WAITING (2026-12-22, coder/desktop/test/tools-app-queue.mjs; docs/features/chat.md):
// the moment between one turn's end and the next one's start. End to end: page, stand-in server, real local runner, scripted model.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { chromium, say, callTool, sleep, waitFor, gate as gate0, withChat, openChat, send, running, idle, waiting, mine, redLine } from "./chat-harness.mjs";
import * as AGENT from "../container/coder-agent.mjs";

const skip = chromium ? { timeout: 120000 } : { skip: "no browser here", timeout: 120000 };
// (Every gate opens when its test is over: a failed one never holds the others up.)
const gates = []; const gate = () => { const g = gate0(); gates.push(g); return g; };
afterEach(() => { for (const g of gates.splice(0)) g.open(); });
const held = (g) => async (req, n) => { if (n === 1) await g.wait; return say("Answer " + n + "."); };
const start = async (p, words = "Start") => { await openChat(p, "shop", "Fixed the cart total."); await send(p, words); await running(p); };
const inModel = (D) => waitFor(() => D.seen.length > 0);
const queued = async (p, n) => waitFor(async () => (await waiting(p)).length === n);
/** Every picture the window draws: the messages in the chat, waiting or not, with their label. */
const watch = (p) => p.evaluate(() => { window.__f = []; let last = ""; const go = () => { const v = JSON.stringify([...document.querySelectorAll("#cdLog .cd-user")].map((u) => [u.classList.contains("cd-queued") ? u.querySelector(".cd-queued-label").firstChild.textContent.trim() : "sent", u.querySelector(".cd-bubble").textContent.trim().slice(0, 200)])); if (v !== last) window.__f.push(JSON.parse(last = v)); requestAnimationFrame(go); }; go(); });
const seen = (p) => p.evaluate(() => window.__f);
const png = (p) => p.evaluate(async () => { const c = document.createElement("canvas"); c.width = c.height = 20; c.getContext("2d").fillRect(0, 0, 20, 20); const b = await new Promise((ok) => c.toBlob(ok, "image/png")), d = new DataTransfer(); d.items.add(new File([b], "a.png", { type: "image/png" })); document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); });
const seesRewind = (p) => p.waitForFunction(() => /Rewind to this message/.test((document.querySelector(".cd-sure-title") || {}).textContent || ""));
const usersOf = (x) => x.req.messages.filter((m) => m.role === "user").map((m) => JSON.stringify(m.content));

test("QA1 messages that waited never leave the screen between two turns, never say \"Not sent yet\", and stay a message each", skip, async () => {
  const g = gate(), t2 = gate();
  await withChat(held(g), async ({ p, D, errors, chats, SHOP }) => {
    await start(p); await inModel(D); for (const t of ["one", "two", "three"]) await send(p, t); await queued(p, 3);
    await watch(p); D.hold.turn = t2; g.open(); await waitFor(() => t2.waiting === 1); await sleep(700);
    assert.deepEqual((await mine(p)).slice(-3), ["one", "two", "three"], "shown while the turn is on its way");
    assert.equal(await p.locator("#cdLog .cd-user-in").count(), 0, "they were on the screen already: no fading in");
    t2.open(); await waitFor(() => D.turns.length === 2); await idle(p); await sleep(300);
    for (const f of await seen(p)) { for (const t of ["one", "two", "three"]) assert.equal(f.filter((x) => x[1] === t).length, 1, t + " in " + JSON.stringify(f)); assert.ok(!f.some((x) => x[0] === "Not sent yet"), JSON.stringify(f)); }
    assert.deepEqual((await mine(p)).slice(-4), ["Start", "one", "two", "three"]);
    assert.deepEqual(usersOf(D.seen.find((x) => usersOf(x).includes('"three"')) || D.seen[1]).filter((x) => /^"(one|two|three)"$/.test(x)), ['"one"', '"two"', '"three"'], "Coder reads three messages");
    await waitFor(() => chats.get(SHOP).events.filter((e) => e.type === "user").length === 5);
    assert.deepEqual(chats.get(SHOP).events.filter((e) => e.type === "user").map((e) => e.text), ["Fix the cart", "Start", "one", "two", "three"], "saved so");
    assert.deepEqual(errors, []);
  });
});

test("QA2 a message sent in the moment between the answer and the next turn goes after those typed before it", skip, async () => {
  const g = gate(), save = gate(); let hold = false;
  await withChat(held(g), async ({ p, D, state }) => {
    await start(p); await inModel(D); await send(p, "first"); await queued(p, 1);
    state.onApi = async (m, u, b) => { if (hold && /local-save$/.test(u.pathname) && b && b.partial !== true) { save.waiting++; await save.wait; } return null; };
    hold = true; g.open(); await waitFor(() => save.waiting > 0); await idle(p);
    assert.deepEqual(await waiting(p), [["Queued", "first"]]);
    await send(p, "second"); await send(p, "! echo third"); await sleep(200);
    assert.deepEqual((await waiting(p)).map((x) => x[1]), ["first", "second", "! echo third"]);
    save.open(); await waitFor(() => D.turns.length === 3); await idle(p);
    assert.equal(D.turns[1].text, "first\n\nsecond"); assert.equal(D.turns[2].shell, "echo third");
  });
});

test("QA3 a waiting message is not lost when another chat is opened as the turn before it is being saved", skip, async () => {
  const g = gate(), save = gate(); let hold = false;
  await withChat(held(g), async ({ p, D, state, SHOP }) => {
    await start(p); await inModel(D); await send(p, "do not lose me"); await queued(p, 1);
    state.onApi = async (m, u, b) => { if (hold && /local-save$/.test(u.pathname) && b && b.partial !== true) { save.waiting++; await save.wait; } return null; };
    hold = true; g.open(); await waitFor(() => save.waiting > 0); await idle(p); await openChat(p, "blog", "Wrote it.");
    save.open(); await waitFor(() => D.turns.length === 2); assert.equal(D.turns[1].chat, SHOP); assert.equal(D.turns[1].text, "do not lose me");
  });
});

test("QA4 a picture sent while Coder works waits in line with its words, and comes back with them by ✕", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D }) => {
    await start(p); await inModel(D); await send(p, "before");
    await png(p); await p.waitForSelector("form img[src^='data:']"); await send(p, "look at this"); await send(p, "after");
    await waitFor(async () => (await waiting(p)).length === 3); assert.equal(await redLine(p), "");
    assert.equal(await p.locator("form img[src^='data:']").count(), 0, "it left the box");
    await p.click("#cdLog .cd-queued:has-text('look at this') .cd-queued-x"); await queued(p, 2);
    assert.equal(await p.inputValue("#cdIn"), "look at this"); assert.equal(await p.locator("form img[src^='data:']").count(), 1);
    await p.press("#cdIn", "Enter"); await queued(p, 3);
    g.open(); await waitFor(() => D.turns.length === 3); await idle(p);
    assert.deepEqual(D.turns.slice(1).map((t) => [t.text, (t.images || []).length]), [["before\n\nafter", 0], ["look at this", 1]]);
  });
});

test("QA5 a command shows from the key press on, not only once the agent has answered", skip, async () => {
  const t1 = gate();
  await withChat(async () => say("Answer."), async ({ p, D }) => {
    await openChat(p, "shop", "Fixed the cart total."); D.hold.turn = t1; await send(p, "/review the cart"); await waitFor(() => t1.waiting === 1);
    assert.equal((await mine(p)).at(-1), "/review the cart"); t1.open(); await idle(p);
    assert.equal((await mine(p)).filter((x) => x === "/review the cart").length, 1);
  });
});

test("QA6 more than twenty messages waiting at one step are all read there, in order", skip, async () => {
  const g = gate(), last = gate();
  await withChat(async (req, n) => { if (n === 1) { await g.wait; return callTool("bash", { command: "echo hi", description: "Say hi" }); } if (n === 2) await last.wait; return say("Answer " + n + "."); }, async ({ p, D }) => {
    await start(p); await inModel(D); for (let i = 1; i <= 25; i++) await send(p, "w" + i + "."); await queued(p, 25); await sleep(500);
    g.open(); await waitFor(() => D.seen.length === 2, 20000);
    assert.deepEqual((usersOf(D.seen[1]).join("\n").match(/(?<=\\n)w\d+\./g) || []), Array.from({ length: 25 }, (_, i) => "w" + (i + 1) + "."));
    last.open(); await idle(p); assert.equal(D.turns.length, 1);
  });
});

test("QA7 a turn's words are cut back into its messages only when they are its own", () => {
  const { partsOf } = AGENT; assert.equal(typeof partsOf, "function");
  assert.deepEqual(partsOf(["a", "b\n\nc"], "a\n\nb\n\nc"), ["a", "b\n\nc"]);
  assert.deepEqual(partsOf(["a", "b"], "[Notices on pages]\n\na\n\nb"), ["[Notices on pages]\n\na", "b"]);
  for (const [x, t] of [[["a"], "a"], [["a", "b"], "a\n\nb\n\nmore"], [["a", ""], "a\n\n"], ["ab", "ab"], [null, "a"], [["a", 1], "a\n\n1"]]) assert.equal(partsOf(x, t), null);
});

test("QA8 a chat opened again while its message is on its way shows the message", skip, async () => {
  const t1 = gate();
  await withChat(async () => say("Answer."), async ({ p, D }) => {
    await openChat(p, "shop", "Fixed the cart total."); D.hold.turn = t1; await send(p, "on its way"); await waitFor(() => t1.waiting === 1);
    await openChat(p, "blog", "Wrote it."); await openChat(p, "shop", "Fixed the cart total."); await sleep(200);
    assert.equal((await mine(p)).at(-1), "on its way"); await watch(p); t1.open(); await idle(p); await sleep(200);
    for (const f of await seen(p)) assert.equal(f.filter((x) => x[1] === "on its way").length, 1, JSON.stringify(f));
  });
});

test("QA9 the window closed with messages waiting: still queued when it opens again while the turn goes on, back in the box when the turn is gone", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, ctx, D, SHOP }) => {
    const again = async (old, gone) => { await old.close({ runBeforeUnload: false }); if (gone) D.alive.delete(SHOP); const n = await ctx.newPage(); await n.goto("https://gofarther.test/"); await n.waitForSelector("#cdSideNew:not([disabled])", { state: "attached" }); return n; };
    await start(p); await inModel(D); await send(p, "one"); await send(p, "! echo two"); await queued(p, 2); await sleep(1200);
    let n = await again(p); await sleep(7500); await openChat(n, "shop", "Start");
    assert.deepEqual((await waiting(n)).map((x) => x[1]), ["one", "! echo two"], "still queued");
    await sleep(700); n = await again(n, true); /* (Gone once the window is closed: an open one takes the turn up again.) */ await sleep(7500); await openChat(n, "shop", "Start");
    await waitFor(async () => (await n.inputValue("#cdIn")) === "one\n! echo two"); assert.deepEqual(await waiting(n), []); assert.equal(D.turns.length, 1, "nothing was sent by itself");
    // (Words not sent stay in the box over a closed window, 2026-12-30: there once, and gone for good once they are taken out.)
    await sleep(1300); n = await again(n); await sleep(7500); await openChat(n, "shop", "Start"); assert.equal(await n.inputValue("#cdIn"), "one\n! echo two", "once"); await n.fill("#cdIn", "");
    await sleep(1300); n = await again(n); await sleep(7500); await openChat(n, "shop", "Start"); assert.equal(await n.inputValue("#cdIn"), "", "taken once"); g.open();
  });
});

test("QA10 a message stopped before it reached the runner is still known to Coder at the next one", skip, async () => {
  await withChat(async () => say("Answer."), async ({ p, D }) => {
    await openChat(p, "shop", "Fixed the cart total.");
    await p.evaluate(() => { const l = window.gofartherDesktop.local, s = l.start; l.start = async (o) => { await new Promise((ok) => { window.__goOn = ok; }); return s(o); }; });
    await send(p, "Use two decimals"); await waitFor(() => p.evaluate(() => !!window.__goOn)); await p.click("#cdStop"); await idle(p);
    await p.evaluate(() => { const go = window.__goOn; window.__goOn = null; go(); }); await sleep(300);
    await send(p, "go on"); await waitFor(() => p.evaluate(() => !!window.__goOn)); await p.evaluate(() => window.__goOn()); await waitFor(() => D.seen.length > 0);
    const u = usersOf(D.seen[0]).filter((x) => /two decimals|interrupted|go on/.test(x)); assert.equal(u[0], '"Use two decimals"'); assert.equal(u[1], '"[Request interrupted by the owner]"'); assert.match(u[2], /go on/); assert.equal(u.length, 3);
  });
});

test("QA11 a chat opened while what waited there is starting its turn shows it", skip, async () => {
  const g = gate(), t2 = gate();
  await withChat(held(g), async ({ p, D }) => {
    await start(p); await inModel(D); await send(p, "one"); await send(p, "two"); await queued(p, 2); await openChat(p, "blog", "Wrote it.");
    D.hold.turn = t2; g.open(); await waitFor(() => t2.waiting === 1, 20000); await openChat(p, "shop", "Start"); await sleep(300);
    assert.deepEqual((await mine(p)).concat((await waiting(p)).map((x) => x[1])).filter((x) => x === "one" || x === "two"), ["one", "two"]);
    await watch(p); await send(p, "three"); t2.open(); await waitFor(async () => (await mine(p)).includes("three"), 20000); await idle(p); await sleep(300);
    for (const f of await seen(p)) for (const t of ["one", "two"]) assert.equal(f.filter((x) => x[1] === t).length, 1, t + " in " + JSON.stringify(f));
    assert.deepEqual((await mine(p)).slice(-3), ["one", "two", "three"]);
  });
});

test("QA12 the Up key: each message is in the line or in the box at every moment", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D }) => {
    await start(p); await inModel(D); await send(p, "one"); await send(p, "two"); await queued(p, 2);
    await p.evaluate(() => { const l = window.gofartherDesktop.local, c = l.call; l.call = async (o) => { if (o.path === "/unqueue") { await new Promise((ok) => setTimeout(ok, 600));  } return c(o); }; });
    await p.press("#cdIn", "ArrowUp"); await sleep(700); await send(p, "/status"); await sleep(100); // (which draws the chat again)
    assert.deepEqual((await waiting(p)).map((x) => x[1]), ["one", "two"], "one is still shown while two is taken back");
    await waitFor(async () => (await p.inputValue("#cdIn")) === "one\ntwo"); assert.deepEqual(await waiting(p), []);
  });
});

test("QA13 a chat opened while its last turn is being saved shows that turn, and what waited there goes out knowing it", skip, async () => {
  const g = gate(), save = gate(); let hold = false;
  await withChat(held(g), async ({ p, D, state }) => {
    await start(p); await inModel(D); await send(p, "later"); await queued(p, 1);
    state.onApi = async (m, u, b) => { if (hold && /local-save$/.test(u.pathname) && b && b.partial !== true) { save.waiting++; await save.wait; } return null; };
    hold = true; g.open(); await waitFor(() => save.waiting > 0); await openChat(p, "blog", "Wrote it."); await openChat(p, "shop", "Fixed the cart total."); await sleep(400);
    const text = () => p.evaluate(() => document.querySelector("#cdLog").innerText);
    assert.equal((await text()).split("Answer 1.").length, 2, "the turn shows before it is saved");
    await p.evaluate(() => { window.__gone = 0; const go = () => { const l = document.querySelector("#cdLog"); if (!l || !l.innerText.includes("Answer 1.")) window.__gone++; requestAnimationFrame(go); }; go(); });
    hold = false; save.open(); await waitFor(() => D.turns.length === 2); await idle(p); await sleep(300);
    const asked = JSON.stringify(D.turns[1].messages); assert.ok(asked.includes("Start") && asked.includes("Answer 1."), "Coder knows the turn before");
    assert.equal(await p.evaluate(() => window.__gone), 0, "the chat is never emptied"); assert.equal((await text()).split("Answer 1.").length, 2); assert.equal((await mine(p)).at(-1), "later");
  });
});

test("QA14 /rewind lists each message of a group that waited, and going back to the second keeps the first", skip, async () => {
  const g = gate();
  await withChat(held(g), async ({ p, D }) => {
    await start(p); await inModel(D); for (const t of ["one", "two", "three"]) await send(p, t); await queued(p, 3);
    g.open(); await waitFor(() => D.turns.length === 2); await waitFor(async () => (await p.evaluate(() => document.querySelector("#cdLog").innerText)).includes("Answer 2.")); await idle(p); await sleep(400);
    await send(p, "/rewind"); await p.waitForSelector(".cd-pick-col");
    const rows = await p.evaluate(() => [...document.querySelectorAll(".cd-pick-col .cd-pick-main")].map((b) => b.textContent));
    assert.deepEqual(rows.slice(0, 4), ["three", "two", "one", "Start"]);
    await p.locator(".cd-pick-col button", { hasText: "two" }).first().click(); await seesRewind(p);
    await p.locator(".cd-pick-col button", { hasText: "Restore conversation" }).first().click(); await waitFor(async () => (await p.inputValue("#cdIn")) === "two");
    assert.equal(await p.inputValue("#cdIn"), "two"); assert.deepEqual((await mine(p)).slice(-2), ["Start", "one"]);
    const n = D.seen.length; await send(p, "two, but better"); await waitFor(() => D.seen.length > n); await idle(p);
    const u = usersOf(D.seen[n]); assert.ok(u.includes('"one"') && !u.includes('"two"') && !u.includes('"three"'), JSON.stringify(u.slice(-5)));
  });
});
