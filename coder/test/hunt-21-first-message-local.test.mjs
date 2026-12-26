// A NEW CHAT'S FIRST MESSAGE ON THIS COMPUTER (2026-12-26): it is on screen, with its pictures, its files and the working line, in the
// moment Send is pressed, however long the desktop app's sign-in, the folder, Coder's server and the chat's program take; the
// chat then takes over in place. A step that fails, or Stop, gives it back; what is typed meanwhile waits in line; New chat or
// another chat pressed meanwhile stays, and the first one runs all the same. The page in a real browser with the real local
// runner and a scripted model (chat-harness.mjs); every step can be made slow or refused. No AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, withChat, say, sleep, waitFor, idle, chatText, mine, waiting, lastUser } from "./chat-harness.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 150000 };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

/** One test's page: `slow` and `bad` say, by step (signin, scratch, start, make, setup), how many ms it takes and whether it fails. */
const run = (f, answer) => withChat(answer || (async (req) => say("Answer to: " + lastUser(req).slice(0, 60))), async (x) => {
  const { p, state } = x, w = { slow: {}, bad: {}, made: 0 };
  x.w = w;
  x.set = async (o) => { Object.assign(w.slow, o.slow || {}); Object.assign(w.bad, o.bad || {}); await p.evaluate((v) => { window.__w = v; }, { slow: w.slow, bad: w.bad }); };
  state.onApi = async (m, u) => {
    const k = m === "POST" && u.pathname === "/api/coder/projects" ? "make" : /\/local-setup$/.test(u.pathname) ? "setup" : "";
    if (!k) return null;
    if (k === "make") w.made++;
    await sleep(w.slow[k] || 0);
    if (/\/priv-/.test(u.pathname)) return { body: { ok: true, toolsPage: {}, rules: { allow: [] }, mode: "auto" } }; // (the real one answers a private chat's setup too)
    return w.bad[k] ? { status: 400, body: { error: "The stand-in said no to " + k + "." } } : null;
  };
  x.newChat = async (folder = true) => { await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); await p.evaluate((d) => { const S = window.CoderView._state; S.local.pick = d; S.nlMode = "auto"; }, folder ? x.c.proj : ""); };
  /** Send pressed, and what is on screen in that very moment, before anything could answer. */
  x.press = (t) => p.evaluate((t) => {
    const box = document.querySelector("#cdNlIn"); box.focus(); box.value = t; box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const log = document.querySelector("#cdLog"), b = log && log.querySelector(".cd-user .cd-bubble"), i = document.querySelector("#cdIn");
    return { bubble: b ? b.textContent : "", pics: log ? log.querySelectorAll(".cd-user img").length : 0, files: log ? [...log.querySelectorAll(".cd-user")].map((n) => n.textContent).join(" ") : "", thinking: !!(log && log.querySelector(".cd-thinkline")), box: i ? i.value : null, focus: document.activeElement === i, stop: !!document.querySelector("#cdStop"), form: !!document.querySelector("#cdNlForm") };
  }, t);
  /** Every frame from now on: how many messages, the working line, the message's node and place. */
  x.watch = () => p.evaluate(() => { const o = window.__f = { n: new Set(), think: 0, nodes: new Set(), tops: new Set(), empty: 0, on: true }; const f = () => { const xs = [...document.querySelectorAll("#cdLog .cd-user:not(.cd-queued)")]; o.n.add(xs.length); if (xs[0]) { o.nodes.add(xs[0]); o.tops.add(Math.round(xs[0].getBoundingClientRect().top)); } if (!document.querySelector("#cdLog .cd-sf-live, #cdLog .cd-thinkline")) o.think++; if (document.querySelector("#cdLog .cd-empty, #cdLog .cd-loading-chat, #cdNlForm")) o.empty++; if (o.on) requestAnimationFrame(f); }; f(); });
  x.watched = () => p.evaluate(() => { const o = window.__f; o.on = false; return { n: [...o.n], noThink: o.think, nodes: o.nodes.size, tops: [...o.tops], empty: o.empty }; });
  x.open = (id) => p.waitForFunction(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project && /^local-run/.test(S.project.id); });
  x.turnsOf = () => x.D.turns.map((t) => [t.chat, t.text]);
  await f(x);
  assert.deepEqual(x.errors, []);
  assert.deepEqual(x.asked.filter(([, u]) => /\/projects\/(\/|\?|$|priv-\w+$)/.test(u)), [], "nothing is asked for a chat with no id, and a private one is not looked for");
}, { onCtx: async (ctx, c) => { await ctx.addInitScript((proj) => {
  window.__w = { slow: {}, bad: {} }; window.__signs = 0;
  const L = window.gofartherDesktop.local, start = L.start, w = (k) => new Promise((ok) => setTimeout(ok, window.__w.slow[k] || 0));
  L.signin = async () => { window.__signs++; await w("signin"); return window.__w.bad.signin ? { ok: false } : { ok: true, computerId: (await L.info()).computerId }; };
  L.scratch = async () => { await w("scratch"); return window.__w.bad.scratch ? null : { path: proj, trusted: true }; };
  L.start = async (o) => { await w("start"); if (window.__w.bad.start) throw new Error("The runner said no."); return start(o); };
}, c.proj); } });
const SLOW = { signin: 3000, scratch: 3000, make: 3000, setup: 3000, start: 3000 };

test("H21-1 the message, its picture and file, the working line and an empty box are there in the same moment, with every step 3 s slow; the chat takes over in place, once, with nothing moving", skip, () => run(async (x) => {
  const { p } = x;
  await x.set({ slow: SLOW });
  for (const folder of [true, false]) {
    await x.newChat(folder);
    await p.setInputFiles("#cdFile", [{ name: "dot.png", mimeType: "image/png", buffer: PNG }, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") }]);
    await p.waitForFunction(() => { const S = window.CoderView._state; return S.pics.length === 1 && S.attach.length === 1 && !S.attach[0].up; });
    const t0 = Date.now(), now = await x.press("Fix the cart, " + (folder ? "here" : "anywhere"));
    assert.ok(Date.now() - t0 < 1500);
    assert.equal(now.bubble, "Fix the cart, " + (folder ? "here" : "anywhere")); assert.equal(now.pics, 1); assert.match(now.files, /notes\.txt/);
    assert.deepEqual([now.thinking, now.box, now.focus, now.stop, now.form], [true, "", true, true, false]);
    await x.watch();
    assert.equal(await p.evaluate(() => document.querySelector(".cd-head .cd-title-bar").textContent.length > 3 && document.querySelector(".cd-picks").inert), true, "its name is there; what needs a chat can't be pressed yet");
    // (Typed while it starts: it stays, with its cursor where it was, when the chat takes over.)
    await p.type("#cdIn", "And then"); await p.press("#cdIn", "ArrowLeft"); await p.press("#cdIn", "ArrowLeft");
    const n0 = x.D.turns.length;
    assert.ok(await waitFor(() => x.D.turns.length > n0, 25000));
    const f = await x.watched();
    assert.deepEqual([f.n, f.noThink, f.nodes, f.empty], [[1], 0, 1, 0], "one message, one node, always a working line, never an empty chat");
    assert.ok(Math.max(...f.tops) - Math.min(...f.tops) <= 1, "it never moved: " + f.tops);
    const turn = x.D.turns.at(-1); assert.equal(turn.images.length, 1); assert.equal(turn.localFiles[0].name, "notes.txt"); assert.equal(turn.mode, "auto");
    assert.deepEqual(await p.evaluate(() => { const i = document.querySelector("#cdIn"); return [i.value, i.selectionStart, document.activeElement === i]; }), ["And then", 6, true]);
    await idle(p); assert.equal((await mine(p)).length, 1);
    await p.fill("#cdIn", "");
  }
  assert.equal(x.w.made, 2);
}));

test("H21-2 a step that fails gives everything back: the words, the picture, the file, the folder and what was typed since, with the reason; sent again, it runs", skip, () => run(async (x) => {
  const { p } = x;
  for (const [step, why] of [["signin", /could not be signed in/], ["make", /said no to make\./], ["scratch", /Choose a folder/]]) {
    await x.set({ slow: { [step]: 300 }, bad: { [step]: true } });
    await x.newChat(step !== "scratch");
    await p.setInputFiles("#cdFile", [{ name: "dot.png", mimeType: "image/png", buffer: PNG }, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") }]);
    await p.waitForFunction(() => { const S = window.CoderView._state; return S.pics.length === 1 && S.attach.length === 1 && !S.attach[0].up; });
    assert.equal((await x.press("Words for " + step)).bubble, "Words for " + step);
    await p.type("#cdIn", "more");
    await p.waitForSelector("#cdNlForm");
    assert.match(await p.innerText("#gfApp"), why);
    assert.deepEqual(await p.evaluate(() => { const S = window.CoderView._state; return [document.querySelector("#cdNlIn").value, S.pics.length, S.attach.length, S.nlMode]; }), ["Words for " + step + "\n\nmore", 1, 1, "auto"]);
    assert.equal(await p.evaluate(() => window.CoderView._state.local.pick), step === "scratch" ? "" : x.c.proj);
    await x.set({ slow: { [step]: 0 }, bad: { [step]: false } });
    await p.fill("#cdNlIn", "");
    await p.evaluate(() => { const S = window.CoderView._state; S.pics = []; S.attach = []; });
  }
  assert.equal(x.D.turns.length, 0);
  // The program that does not start: the chat is there by then, and the message is back in its box.
  await x.newChat(); await x.set({ slow: { start: 300 }, bad: { start: true } });
  await x.press("Words for start"); await p.waitForFunction(() => /The runner said no\. Your message is back in the box\./.test(document.querySelector("#gfApp").innerText));
  assert.equal(await p.inputValue("#cdIn"), "Words for start"); assert.deepEqual(await mine(p), []);
  await x.set({ bad: { start: false } }); await p.press("#cdIn", "Enter"); await waitFor(() => x.D.turns.length === 1); await idle(p);
  assert.deepEqual(await mine(p), ["Words for start"]);
}));

test("H21-3 Stop, or Esc, while the chat is made: the message and those behind it are back in the box, nothing runs; sent again there is one chat", skip, () => run(async (x) => {
  const { p } = x;
  for (const how of ["button", "esc"]) {
    await x.newChat(); await x.set({ slow: { make: 1500 } });
    await x.press("First words"); await p.fill("#cdIn", "Second words"); await p.press("#cdIn", "Enter");
    assert.deepEqual(await waiting(p), [["Queued", "Second words"]]);
    if (how === "esc") await p.press("#cdIn", "Escape"); else await p.click("#cdStop");
    await p.waitForSelector("#cdNlForm");
    assert.equal(await p.inputValue("#cdNlIn"), "First words\n\nSecond words");
    assert.equal(await p.locator("#cdNlErr, .cd-errbar").count(), 0, "nothing went wrong");
    await sleep(2200);
    assert.equal(await p.inputValue("#cdNlIn"), "First words\n\nSecond words", "the late answer changes nothing"); assert.equal(await p.locator("#cdNlForm").count(), 1);
    assert.equal(x.D.turns.length, 0); assert.deepEqual(x.D.log.filter((l) => l[0] === "start" && /^local-run/.test(l[2])), []);
    assert.equal(await p.locator('.gf-item[data-chat^="local-run"]').count(), 0, "no empty chat in the list");
    await p.fill("#cdNlIn", "");
  }
  await x.set({ slow: { make: 0 } }); await x.press("Now go"); await waitFor(() => x.D.turns.length === 1); await idle(p);
  assert.deepEqual(await mine(p), ["Now go"]);
}));

test("H21-4 messages typed while it starts wait in line in their order, one can be taken back, and they go after the first; Enter twice makes one chat", skip, () => run(async (x) => {
  const { p } = x;
  await x.newChat(); await x.set({ slow: { make: 1200, start: 600 } });
  await p.fill("#cdNlIn", "First"); await p.evaluate(() => { const go = () => { const b = document.querySelector("#cdNlIn") || document.querySelector("#cdIn"); b.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); }; go(); go(); go(); });
  for (const t of ["Second", "Oops", "Third"]) { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); }
  assert.deepEqual((await waiting(p)).map((q) => q[1]), ["Second", "Oops", "Third"]);
  await p.locator(".cd-queued", { hasText: "Oops" }).locator(".cd-queued-x").click();
  assert.equal(await p.inputValue("#cdIn"), "Oops"); await p.fill("#cdIn", "");
  await waitFor(() => x.D.turns.length > 0); assert.equal(x.D.turns[0].text, "First");
  await waitFor(async () => (await mine(p)).length === 3, 30000); await idle(p);
  assert.deepEqual(await mine(p), ["First", "Second", "Third"]); assert.deepEqual(await waiting(p), []);
  assert.equal(x.w.made, 1); assert.ok(!(await chatText(p)).includes("Oops"));
}));

test("H21-5 New chat or another chat pressed meanwhile stays, another first message can go at once, and each runs in its own chat and shows in Recents; what was typed is in its chat's box", skip, () => run(async (x) => {
  const { p } = x;
  await x.newChat(); await x.set({ slow: { make: 1500 } });
  await x.press("Number one"); await p.fill("#cdIn", "half typed");
  await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); assert.equal(await p.inputValue("#cdNlIn"), "");
  await p.evaluate((d) => { window.CoderView._state.local.pick = d; }, x.c.blog); await x.press("Number two");
  await p.click(`.gf-item[data-chat="${x.SHOP}"]`); await p.waitForFunction(() => /Fixed the cart total/.test(document.querySelector("#cdLog").textContent));
  assert.ok(await waitFor(() => x.D.turns.length === 2, 30000));
  assert.deepEqual(x.turnsOf().map((t) => t[1]).sort(), ["Number one", "Number two"]); assert.equal(new Set(x.turnsOf().map((t) => t[0])).size, 2);
  assert.equal(await p.evaluate(() => window.CoderView._state.project.id), x.SHOP, "nobody was moved");
  await waitFor(async () => (await p.locator('.gf-item[data-chat^="local-run"]').count()) === 2);
  for (const [chat, t] of x.turnsOf()) {
    await p.click(`.gf-item[data-chat="${chat}"]`); await p.waitForFunction((t) => document.querySelector("#cdLog").textContent.includes("Answer to: "), t);
    assert.deepEqual(await mine(p), [t]); assert.equal(await p.inputValue("#cdIn"), t === "Number one" ? "half typed" : "");
  }
}));

test("H21-6 the first one fails after the person went elsewhere: it is in New chat's box with the reason, or, its chat made by then, in that chat's", skip, () => run(async (x) => {
  const { p } = x;
  await x.newChat(); await x.set({ slow: { make: 700 }, bad: { make: true } });
  await x.press("Lost and found"); await p.click(`.gf-item[data-chat="${x.SHOP}"]`); await p.waitForFunction(() => /Fixed the cart total/.test(document.querySelector("#cdLog").textContent));
  await sleep(1200); assert.equal(await p.inputValue("#cdIn"), "");
  await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); assert.equal(await p.inputValue("#cdNlIn"), "Lost and found"); assert.match(await p.innerText("#gfApp"), /said no to make\. Your message is back in the box/);
  await p.fill("#cdNlIn", ""); await x.set({ bad: { make: false, start: true } }); await p.evaluate((d) => { window.CoderView._state.local.pick = d; }, x.c.proj);
  await x.press("Second try"); await p.click(`.gf-item[data-chat="${x.SHOP}"]`);
  await p.waitForSelector('.gf-item[data-chat^="local-run"]'); await sleep(900); await x.set({ bad: { start: false } });
  await p.click('.gf-item[data-chat^="local-run"]'); await p.waitForFunction(() => document.querySelector("#cdIn") && document.querySelector("#cdIn").value === "Second try");
  assert.match(await p.innerText("#gfApp"), /The runner said no\. Your message is back in the box/); assert.deepEqual(await mine(p), []);
}));

test("H21-7 a private chat's first message shows with its Private mark and is sent nowhere but to its program; the folder's trust question still shows over a first message", skip, () => run(async (x) => {
  const { p } = x;
  await x.newChat(); await p.evaluate(() => { window.CoderView._state.nlPrivate = true; }); await x.set({ slow: { signin: 400, start: 500 } });
  assert.equal((await x.press("A secret plan")).thinking, true); assert.equal(await p.locator("#cdPrivChip").count(), 1); await x.watch();
  await waitFor(() => x.D.turns.length === 1); const f = await x.watched(); assert.deepEqual([f.n, f.nodes, f.empty], [[1], 1, 0]); await idle(p);
  assert.match(x.D.turns[0].chat, /^priv-/); assert.equal(x.w.made, 0);
  assert.ok(!JSON.stringify(x.asked).includes("A secret plan"), "not a word of it to the server");
  assert.equal(await p.evaluate(() => window.CoderView._state.nlPrivate), false, "off again for the next one");
  await x.newChat(); await x.set({ slow: { make: 1500 } }); await x.press("With a question");
  await p.evaluate(() => { const S = window.CoderView._state; S.local.trustAsk = { path: "/x/y", name: "y", done: (v) => { window.__said = v; } }; });
  await p.keyboard.type("a"); await p.fill("#cdIn", "ab"); await p.press("#cdIn", "Enter"); await p.waitForSelector("#cdTrustWrap");
  await p.evaluate(() => document.querySelector("#cdStop").click()); await p.waitForSelector("#cdNlForm"); assert.equal(await p.evaluate(() => window.__said), false); assert.equal(await p.locator("#cdTrustWrap").count(), 0);
}));

test("H21-8 the desktop app is signed in as the new-chat screen opens, once, with no chat made and nothing started; the new chat is not asked for again, and its program and its setup are asked for together", skip, () => run(async (x) => {
  const { p } = x;
  await x.newChat(); await waitFor(async () => (await p.evaluate(() => window.__signs)) === 1); await sleep(300);
  assert.equal(x.w.made, 0); assert.deepEqual(x.D.log.filter((l) => l[0] === "start" && /^local-run/.test(l[2])), []);
  await x.set({ slow: { signin: 5000, start: 1000 } }); const n = x.asked.length, t0 = Date.now(); await x.press("Go");
  await waitFor(() => x.asked.slice(n).some(([, u]) => /local-setup/.test(u))); assert.ok(!x.D.log.some((l) => l[0] === "start" && /^local-run/.test(l[2])), "the setup is asked for while the program starts");
  await waitFor(() => x.D.turns.length === 1); assert.ok(Date.now() - t0 < 4500, "and the sign-in is not waited for again"); await idle(p);
  assert.equal(await p.evaluate(() => window.__signs), 1);
  assert.deepEqual(x.asked.slice(n).filter(([m, u]) => m === "GET" && /\/projects\/local-run\d+$/.test(u)), []);
}));
