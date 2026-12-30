// REWIND AND SPLIT VIEW AT THEIR LIMITS, IN THE PAGE (2026-12-22, docs/features/chats-github-rewind.md): the page in Chromium with the
// real local runner of each chat (its real tools, files and checkpoints) and a scripted model. No model, no network, no account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withChat, chromium, say, callTool, gate, seesText, waitFor, sleep, mine, chatText, idle, running, send, openChat } from "./chat-harness.mjs";

const skip = { skip: !chromium && "playwright not installed" };
const box = (p) => p.evaluate(() => (document.querySelector("#cdIn") || {}).value);
const rewindList = async (p) => { await send(p, "/rewind"); await p.waitForSelector(".cd-pick-col"); return p.evaluate(() => [...document.querySelectorAll(".cd-pick-col button:not(.cd-sure-no)")].map((b) => [b.querySelector(".cd-pick-main").textContent, b.querySelector(".cd-pick-sub").textContent])); };
const pick = async (p, words) => { await p.locator(".cd-pick-col button", { hasText: words }).first().click(); };
const choices = async (p) => { await p.waitForFunction(() => /Rewind to this message/.test((document.querySelector(".cd-sure-title") || {}).textContent || "")); return p.evaluate(() => [...document.querySelectorAll(".cd-pick-col button:not(.cd-sure-no)")].map((b) => b.textContent)); };
/** One whole turn: the message sent, and the chat quiet again for a moment. */
const turn = async (p, t) => {
  await send(p, t);
  let quiet = 0;
  await waitFor(async () => { const o = await p.evaluate((x) => { const S = window.CoderView._state; return !S.running && !S.sending && S.events.some((e, i) => e.type === "user" && e.text === x && S.events.slice(i).some((y) => y.type === "done")) && S.events[S.events.length - 1].type !== "user"; }, t); quiet = o ? quiet + 1 : 0; return quiet > 5; }, 20000);
};

test("RW1 a long message comes back whole to the box, its paste as a chip; only the conversation goes back", skip, async () => {
  await withChat(() => say("Noted."), async ({ p, SHOP, chats, errors }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    const long = "Please do these: " + Array.from({ length: 200 }, (_, i) => "item " + i).join(", ") + ". The end.";
    await turn(p, long); await turn(p, "And now?");
    await rewindList(p); await pick(p, "Please do these"); await choices(p); await pick(p, "Restore conversation");
    await p.waitForFunction(() => (document.querySelector("#cdIn") || {}).value);
    assert.equal(await box(p), long);
    assert.deepEqual(await mine(p), ["Fix the cart"]);
    assert.equal(chats.get(SHOP).messages.length, 2); assert.equal(chats.get(SHOP).events.filter((e) => e.type === "user").length, 1);
    assert.deepEqual(errors, []);
  });
});

test("RW2 files, chat or both, at every point: a changed, a new, a deleted, a renamed file, a command's change and your own edit since; right after a reload too", skip, async () => {
  const plan = {
    "edit it": [callTool("read", { path: "cart.js" }), callTool("edit", { path: "cart.js", old_string: "a - b", new_string: "a + b" }), say("Edited.")],
    "make it": [callTool("write", { path: "new.js", content: "export const n = 1;\n" }), say("Made.")],
    "run it": [callTool("bash", { command: "echo by-command > made.txt; mv new.js moved.js; echo '// c' >> cart.js" }), say("Ran.")],
  };
  let now = "", n = 0;
  const answer = () => (plan[now] || [])[n++] || say("End.");
  await withChat(answer, async ({ p, c, SHOP, errors }) => {
    const f = (x) => join(c.proj, x), cart = readFileSync(f("cart.js"), "utf8");
    await openChat(p, SHOP, "Fixed the cart total.");
    // (Every question is answered yes.)
    let over = false; const yes = (async () => { while (!over) { await p.locator(".cd-perm.is-live button", { hasText: /^(Allow|Yes|Run)/ }).first().click({ timeout: 400 }).catch(() => {}); await sleep(100); } })();
    for (const t of ["edit it", "make it", "run it"]) { now = t; n = 0; await turn(p, t); }
    over = true; await yes;
    assert.match(readFileSync(f("cart.js"), "utf8"), /a \+ b[^]*\/\/ c/); assert.ok(existsSync(f("moved.js")) && !existsSync(f("new.js")));
    await p.reload({ waitUntil: "domcontentloaded" }); await openChat(p, SHOP, "Ran.");
    // The code only, back to before the command: the renamed file is back under its name, the command's own new file stays.
    let L = await rewindList(p); assert.deepEqual(L.map((x) => x[0]), ["run it", "make it", "edit it"]);
    await pick(p, "run it"); assert.deepEqual(await choices(p), ["Restore code and conversation", "Restore conversation", "Restore code", "Summarize from here", "Summarize up to here"]);
    await pick(p, "Restore code"); await sleep(50);
    if (await p.locator(".cd-pick-col").count()) await p.locator(".cd-pick-col button", { hasText: /^Restore code$/ }).click().catch(() => {});
    await waitFor(() => existsSync(f("new.js")), 6000);
    assert.ok(existsSync(f("new.js"))); assert.ok(existsSync(f("made.txt")), "a command's own file is not touched");
    // Your own edit, then both back to the first message.
    writeFileSync(f("cart.js"), "mine\n"); renameSync(f("new.js"), f("again.js")); rmSync(f("again.js"));
    await sleep(100);
    await rewindList(p); await pick(p, "edit it"); await choices(p); await pick(p, "Restore code and conversation");
    await p.waitForFunction(() => (document.querySelector("#cdIn") || {}).value === "edit it", null, { timeout: 8000 });
    assert.equal(readFileSync(f("cart.js"), "utf8"), cart); assert.equal(existsSync(f("new.js")), false);
    assert.deepEqual(await mine(p), ["Fix the cart"]);
    await p.reload({ waitUntil: "domcontentloaded" }); await openChat(p, SHOP, "Fixed the cart total.");
    assert.deepEqual(await mine(p), ["Fix the cart"], "after a reload too");
    assert.deepEqual(errors, []);
  }, { mode: "default" });
});

test("RW3 a rewind that can't be saved changes nothing, on screen, on disk or in the saved chat, and says why; tried again it works", skip, async () => {
  let n = 0; const steps = [callTool("write", { path: "new.js", content: "1\n" }), say("Made.")];
  await withChat(() => steps[n++] || say("Ok."), async ({ p, c, SHOP, state }) => {
    await openChat(p, SHOP, "Fixed the cart total."); await turn(p, "make it"); assert.ok(existsSync(join(c.proj, "new.js")));
    state.fail = (m, u) => (/local-save$/.test(u) ? 0 : null);
    await rewindList(p); await pick(p, "make it"); await choices(p); await pick(p, "Restore code and conversation");
    await seesText(p, "Could not rewind, so nothing was changed");
    assert.ok(existsSync(join(c.proj, "new.js"))); assert.deepEqual(await mine(p), ["Fix the cart", "make it"]);
    state.fail = null;
    await rewindList(p); await pick(p, "make it"); await choices(p); await pick(p, "Restore code and conversation");
    await waitFor(() => !existsSync(join(c.proj, "new.js")), 6000);
    assert.equal(existsSync(join(c.proj, "new.js")), false); assert.deepEqual(await mine(p), ["Fix the cart"]);
  });
});

test("RW4 another chat opened while a rewind goes on keeps its own messages; the rewound chat is as it went back when opened", skip, async () => {
  await withChat(() => say("Noted."), async ({ p, SHOP, BLOG, state, chats }) => {
    await openChat(p, SHOP, "Fixed the cart total."); await turn(p, "Second thing");
    const g = gate(), was = state.onApi; state.onApi = async (m, u, b) => { if (/local-save$/.test(u.pathname) && b && b.replace) { g.waiting++; await g.wait; } return was ? was(m, u, b) : null; };
    // (The runner's own part is held too: that wait is where the chat opened meanwhile was given this one's messages.)
    await p.exposeFunction("__held", async () => { g.waiting++; await g.wait; });
    await p.evaluate(() => { const L = window.gofartherDesktop.local, real = L.call; L.call = async (o) => { if (o.path === "/rewind") await window.__held(); return real(o); }; });
    await rewindList(p); await pick(p, "Second thing"); await choices(p); await pick(p, "Restore conversation"); await waitFor(() => g.waiting, 6000);
    await p.click('.gf-item[data-chat="' + BLOG + '"]'); await seesText(p, "Wrote it.");
    g.open(); await sleep(600);
    assert.deepEqual(await mine(p), ["Write the post"]); assert.equal(await box(p), "");
    assert.equal(chats.get(BLOG).events.length, 2); assert.equal(chats.get(SHOP).messages.length, 2);
    await openChat(p, SHOP, "Fixed the cart total."); assert.deepEqual(await mine(p), ["Fix the cart"]);
  });
});

test("RW5 a very long chat, its oldest steps no longer kept: the rewind goes back to the message picked, not another", skip, async () => {
  await withChat(() => say("Noted."), async ({ p, SHOP, chats }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    for (const t of ["one", "two", "three"]) await turn(p, t);
    // (What the server does at 4,000 steps and 2,000 messages: the oldest go.)
    const x = chats.get(SHOP), cut = x.events.findIndex((e) => e.type === "user" && e.text === "two");
    x.events = x.events.slice(cut); x.messages = x.messages.slice(x.messages.findIndex((m) => m.role === "user" && m.content === "two"));
    await p.reload({ waitUntil: "domcontentloaded" }); await p.click('.gf-item[data-chat="' + SHOP + '"]'); await p.waitForFunction(() => [...document.querySelectorAll("#cdLog .cd-user .cd-bubble")].length === 2);
    await rewindList(p); await pick(p, "three"); await choices(p); await pick(p, "Restore conversation");
    await p.waitForFunction(() => (document.querySelector("#cdIn") || {}).value === "three");
    assert.deepEqual(await mine(p), ["two"]);
    assert.deepEqual(chats.get(SHOP).messages.filter((m) => m.role === "user" && !m.appNote).map((m) => m.content), ["two"]);
  });
});

test("RW6 two messages with the same words, sent while Coder worked, and one after: each goes back to its own place", skip, async () => {
  const g = [gate(), gate()]; let n = 0;
  await withChat(async () => { n++; if (n <= 2) { g[n - 1].waiting++; await g[n - 1].wait; return callTool("read", { path: "cart.js" }); } return say("Next " + n + "."); }, async ({ p, SHOP, chats }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    await send(p, "start"); await waitFor(() => g[0].waiting); await send(p, "go on"); await sleep(400); g[0].open();
    await waitFor(() => g[1].waiting); await send(p, "go on"); await sleep(400); g[1].open(); await seesText(p, "Next 3."); await idle(p); await sleep(300);
    await turn(p, "go on");
    const at = (ms) => ms.map((m, i) => (m.role === "user" && !m.appNote && String(m.content).includes("go on") ? i : -1)).filter((i) => i >= 0);
    const places = at(chats.get(SHOP).messages);
    const L = await rewindList(p);
    assert.deepEqual(L.filter((x) => x[0] === "go on").map((x) => x[1]), ["No code changes", "No code restore", "No code restore"]);
    await p.locator(".cd-pick-col button", { hasText: "go on" }).nth(1).click(); await choices(p); await pick(p, "Restore conversation");
    await p.waitForFunction(() => (document.querySelector("#cdIn") || {}).value === "go on");
    assert.deepEqual(at(chats.get(SHOP).messages), places.slice(0, 1), JSON.stringify(places));
    assert.deepEqual(await mine(p), ["Fix the cart", "start", "go on"]);
  });
});

const pane = async (p, id) => { await p.click('.gf-item[data-chat="' + id + '"]', { modifiers: ["Alt"] }); await waitFor(async () => { const f = p.frames().find((x) => /\/pane/.test(x.url())); return f && f.evaluate((x) => { const S = window.CoderView && window.CoderView._state; return !!(S && S.project && S.project.id === x); }, id).catch(() => false); }, 15000); return p.frames().find((x) => /\/pane/.test(x.url())); };

test("SP1 a permission card in each pane at once: each answer goes to its own chat; closing split view with a card waiting keeps it", skip, async () => {
  const per = new Map();
  const answer = (_r, n, chat) => { const k = (per.get(chat) || 0) + 1; per.set(chat, k); void n; return k === 1 ? callTool("bash", { command: "touch from-" + (/shop/.test(chat) ? "shop" : "blog") }) : k === 2 ? say("Finished " + (/shop/.test(chat) ? "shop" : "blog") + ".") : say("Ok."); };
  await withChat(answer, async ({ p, c, SHOP, BLOG, errors }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    const f = await pane(p, BLOG); await f.waitForSelector("#cdIn");
    await p.click("#gfApp #cdLog"); await p.fill("#gfApp #cdIn", "do shop"); await p.press("#gfApp #cdIn", "Enter");
    await f.fill("#cdIn", "do blog"); await f.press("#cdIn", "Enter");
    await p.waitForSelector("#gfApp .cd-perm.is-live"); await f.waitForSelector(".cd-perm.is-live");
    assert.match(await p.textContent("#gfApp .cd-perm.is-live"), /from-shop/); assert.match(await f.textContent(".cd-perm.is-live"), /from-blog/);
    await f.locator(".cd-perm.is-live button", { hasText: /^(Allow|Yes|Run)/ }).first().click();
    await waitFor(() => existsSync(join(c.blog, "from-blog")), 8000);
    assert.ok(existsSync(join(c.blog, "from-blog"))); assert.equal(existsSync(join(c.proj, "from-shop")), false);
    await f.waitForFunction(() => /Finished blog/.test(document.body.innerText));
    // The left pane closes with its card waiting: the right chat takes the window, the card is still there in its chat.
    await p.click("#gfApp #cdLog"); await p.keyboard.press("Control+Alt+w");
    await p.waitForFunction(() => !document.querySelector("#gfSplit")); await seesText(p, "Finished blog.");
    await p.click('.gf-item[data-chat="' + SHOP + '"]'); await p.waitForSelector("#gfApp .cd-perm.is-live");
    await p.locator("#gfApp .cd-perm.is-live button", { hasText: /^(Allow|Yes|Run)/ }).first().click();
    await seesText(p, "Finished shop."); assert.ok(existsSync(join(c.proj, "from-shop")));
    assert.deepEqual(errors, []);
  }, { mode: "default" });
});

test("RW-APPS the rewind window says that what was sent through an app stays, only when a step after that message did more than read", skip, async () => {
  const http = await import("node:http"), tools = [{ name: "send", description: "Send", inputSchema: { type: "object", properties: {} } }, { name: "look", description: "Look", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } }];
  const srv = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { if (q.method !== "POST") return r.writeHead(405).end(); const m = JSON.parse(b); if (m.id === undefined) return r.writeHead(202).end(); const result = m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } : m.method === "tools/list" ? { tools } : { content: [{ type: "text", text: "ok" }] }; r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...(/^(initialize|tools\/)/.test(m.method) ? { result } : { error: { code: -32601, message: "no" } }) })); }); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  let plan = []; const words = async (p, t) => { await rewindList(p); await pick(p, t); await choices(p); const x = await p.evaluate(() => (document.querySelector(".cd-sure-more") || {}).textContent || ""); return x; };
  const shut = async (p) => { await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".cd-sure")); };
  try {
    await withChat(() => plan.shift() || say("End."), async ({ p, c, SHOP, errors }) => {
      writeFileSync(join(c.home, ".coder.json"), JSON.stringify({ mcpServers: { mail: { type: "http", url: "http://127.0.0.1:" + srv.address().port + "/mcp" } } }));
      await openChat(p, SHOP, "Fixed the cart total.");
      let over = false; const yes = (async () => { while (!over) { await p.locator(".cd-perm.is-live button", { hasText: /^(Allow|Yes|Run)/ }).first().click({ timeout: 400 }).catch(() => {}); await sleep(100); } })();
      plan = [callTool("mcp__mail__send", {}), say("Sent.")]; await turn(p, "send it");
      plan = [callTool("mcp__mail__look", {}), say("Looked.")]; await turn(p, "look at it"); over = true; await yes;
      assert.deepEqual(await p.evaluate(() => window.CoderView._state.events.filter((e) => e.type === "bash" && e.tool === "connector").map((e) => !!e.readOnly)), [false, true]);
      assert.equal(await words(p, "look at it"), ""); await shut(p);
      assert.equal(await words(p, "send it"), "What was sent or changed in your apps stays."); if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "rewind-site.png") });
      await p.setViewportSize({ width: 390, height: 844 }); const w = await p.evaluate(() => { const r = document.querySelector(".cd-sure-more").getBoundingClientRect(), b = document.querySelector(".cd-sure-box").getBoundingClientRect(); return [r.width > 0, b.left >= 0 && b.right <= innerWidth, r.right <= b.right]; });
      assert.deepEqual(w, [true, true, true]); if (process.env.SHOTS) { await sleep(1200); await p.screenshot({ path: join(process.env.SHOTS, "rewind-phone.png") }); }
      await shut(p); assert.deepEqual(errors, []);
    });
  } finally { srv.closeAllConnections(); srv.close(); }
});

test("SP2 what is typed in a pane is kept when split view ends: closed, or the window made narrow", skip, async () => {
  await withChat(() => say("Ok."), async ({ p, SHOP, BLOG, errors }) => {
    await openChat(p, SHOP, "Fixed the cart total.");
    let f = await pane(p, BLOG); await f.waitForSelector("#cdIn"); await f.fill("#cdIn", "half a thought");
    await p.setViewportSize({ width: 800, height: 800 }); await p.waitForFunction(() => !document.querySelector("#gfSplit"));
    await p.setViewportSize({ width: 1280, height: 820 });
    // (The chat they were in is the one left on screen, with their words: 2026-12-23.)
    await seesText(p, "Wrote it."); await p.waitForFunction(() => (document.querySelector("#cdIn") || {}).value === "half a thought", null, { timeout: 6000 });
    // And the left one closed: the right chat takes its place with its words.
    await openChat(p, SHOP, "Fixed the cart total."); f = await pane(p, BLOG); await f.waitForSelector("#cdIn");
    assert.equal(await f.inputValue("#cdIn"), "half a thought", "carried into the pane too");
    await f.fill("#cdIn", "a whole thought"); await p.click("#gfApp #cdLog"); await p.fill("#gfApp #cdIn", "left words"); await p.keyboard.press("Control+Alt+w");
    await p.waitForFunction(() => !document.querySelector("#gfSplit")); await seesText(p, "Wrote it.");
    await p.waitForFunction(() => (document.querySelector("#cdIn") || {}).value === "a whole thought", null, { timeout: 6000 });
    await openChat(p, SHOP, "Fixed the cart total."); assert.equal(await box(p), "left words");
    assert.deepEqual(errors, []);
  });
});
void chatText;
