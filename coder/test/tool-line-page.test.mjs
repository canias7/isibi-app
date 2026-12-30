// THE TOOL LINE ON THE PAGE (2026-12-30): one line for what the AI does and its steps, the same in Coder's chat and a Mate's; on a phone the steps are in
// a panel from the bottom, on a computer under the line. (Its words by themselves: tool-line-words.test.mjs.)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip } from "./phone-site.mjs";
import { chat, step, app, wait } from "./tool-line-kit.mjs";
let b = null; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const open = async (t, o) => { const x = await chat(b, o); t.after(() => x.end()); return x; };
const page31 = Array.from({ length: 31 }, (_, i) => "+line " + (i + 1));
const work = [
  ...step("a1", "", "", "echo hello", "hello"), ...step("a2", "write", "Wrote", "shop.html", "Wrote", {}, { change: { kind: "create", add: 31, del: 0, lines: page31 } }), ...step("a3", "", "", "npm test", "the total is wrong", {}, { code: 2 }), ...step("a4", "read", "Read", "notes.txt", "     1→Milk"), ...step("a5", "", "", "true", ""),
  { type: "text", text: "Now the notes." },
  ...app("b1", "Notion: notion-search", { query: "launch notes", page_size: 10 }, JSON.stringify({ pages: [{ id: "0123456789abcdef0123456789abcdef", title: "Launch plan" }, { title: "Team list" }] })), ...app("b2", "Calendly: find_meeting", { meeting: "Launch call" }, "HTTP 401 Unauthorized", { code: 1 }),
  { type: "text", text: "All done." } ];
const names = (p, q) => p.$$eval(q + " .tl-rt", (l) => l.map((e) => [...e.children].map((c) => c.textContent).join(" | ")));
const boxes = async (p) => (await p.locator(".tl-box").allInnerTexts()).map((t) => t.trim());

for (const mate of [false, true]) test("TP1 on a phone the line opens a panel with every step; one step open at a time, with Input and Output (" + (mate ? "a Mate" : "Coder") + ")", skip, async (t) => {
  const { p, A, words } = await open(t, { mate, events: work });
  assert.deepEqual(await words(A + ".tl-line"), ["Ran 3 commands (1 failed), used 2 tools", "Used Notion and Calendly (1 failed)"]); assert.equal(await p.locator(A + ".tl-line .tl-w").count(), 2);
  const line = p.locator(A + ".tl-line").first(); assert.equal(await line.getAttribute("aria-expanded"), "false"); await line.click();
  const box = p.getByRole("dialog", { name: "Ran 3 commands (1 failed), used 2 tools" }); await box.waitFor(); await wait(450);
  assert.equal(await line.getAttribute("aria-expanded"), "true"); assert.ok(await p.evaluate(() => document.querySelector(".tl-sheet").contains(document.activeElement)), "focus is in the panel"); assert.equal(await p.locator(A + ".tl-list").count(), 0, "not in the chat as well");
  assert.deepEqual(await names(p, ".tl-sheet"), ["Ran a command | echo hello", "Created a file | shop.html", "Ran a command | npm test", "Read a file | notes.txt", "Ran a command | true"]);
  const r = await box.boundingBox(); assert.deepEqual([r.x, r.width, Math.round(r.y + r.height)], [0, 390, 844]); assert.ok(r.y > 40 && r.y < 70);
  const rows = p.locator(".tl-sheet .tl-rh"); assert.ok((await rows.nth(0).boundingBox()).height >= 58);
  await rows.nth(1).click(); assert.deepEqual(await p.locator(".tl-lab > span").allInnerTexts(), ["Input", "Output"]); assert.equal(await p.locator(".tl-dl.is-add").count(), 4); assert.equal(await p.innerText(".tl-more"), "27 more lines");
  await p.click(".tl-more"); assert.equal(await p.locator(".tl-dl.is-add").count(), 31);
  await rows.nth(2).click(); assert.deepEqual(await rows.evaluateAll((l) => l.map((e) => e.getAttribute("aria-expanded"))), ["false", "false", "true", "false", "false"]);
  assert.deepEqual(await boxes(p), ["npm test", "the total is wrong"]); assert.equal((await p.innerText(".tl-why")).trim(), "Failed (exit code 2)"); assert.equal(await p.locator(".tl-box.is-bad").count(), 1);
  await rows.nth(4).click(); assert.deepEqual(await boxes(p), ["true", "No output"]); assert.equal(await p.locator(".tl-cp").count(), 1, "nothing to copy where nothing came back");
  await p.keyboard.press("Escape"); await box.waitFor({ state: "detached" }); assert.ok(await line.evaluate((e) => e === document.activeElement), "focus is back on the line"); assert.equal(await line.getAttribute("aria-expanded"), "false");
  await line.click(); await box.waitFor(); assert.equal(await p.locator(".tl-row.is-open").count(), 0, "opened again, its steps are closed"); await p.getByRole("button", { name: "Close", exact: true }).click(); await box.waitFor({ state: "detached" });
  await line.click(); await box.waitFor(); await p.evaluate(() => history.back()); await box.waitFor({ state: "detached" }); assert.ok(await p.locator(A + ".tl-line").first().isVisible(), "the phone's Back closes the panel alone");
});

test("TP2 on a computer the steps are under the line, no panel; the same words", skip, async (t) => {
  for (const mate of [false, true]) {
    const { p, A } = await open(t, { mate, events: work, width: 1440, height: 1000 }), line = p.locator(A + ".tl-line").first();
    await line.click(); await p.waitForSelector(A + ".tl-list"); assert.equal(await p.locator('.tl-sheet, [aria-haspopup="dialog"].tl-line').count(), 0); assert.equal(await line.getAttribute("aria-expanded"), "true");
    assert.deepEqual(await names(p, A + ".tl-list"), ["Ran a command | echo hello", "Created a file | shop.html", "Ran a command | npm test", "Read a file | notes.txt", "Ran a command | true"]);
    await p.locator(A + ".tl-rh").nth(3).click(); assert.deepEqual(await boxes(p), ["notes.txt", "1 Milk"]); await line.click(); assert.equal(await p.locator(A + ".tl-list").count(), 0);
  }
});

test("TP3 an app: its own logo and name, what it was asked by labels, what it answered by titles; Show all has the rest; a sign-in that ended in plain words", skip, async (t) => {
  const { p, A } = await open(t, { events: work }); await p.locator(A + ".tl-line").nth(1).click(); await p.waitForSelector(".tl-sheet .tl-rh");
  assert.deepEqual(await names(p, ".tl-sheet"), ["Searched Notion | Notion", "Looked for a meeting | Calendly"]); assert.deepEqual(await p.$$eval(".tl-sheet .tl-i img", (l) => l.map((e) => e.getAttribute("src"))), ["/logos/notion.svg", "/logos/calendly.svg"]);
  await p.locator(".tl-rh").nth(0).click(); assert.deepEqual((await boxes(p)).map((x) => x.split(/\s*\n\s*/)), [["Looking for", "launch notes", "Show all"], ["Found 2 pages", "Launch plan", "Team list", "Show all"]]);
  await p.locator(".tl-more").nth(1).click(); assert.match((await boxes(p))[1], /"id": "0123456789abcdef/);
  await p.locator(".tl-rh").nth(1).click(); assert.match((await boxes(p))[1], /^Calendly isn’t signed in\./); assert.equal((await p.innerText(".tl-why")).trim(), "Failed"); assert.doesNotMatch(await p.innerText(".tl-sheet"), /mcp__|401/);
});

for (const mate of [false, true]) test("TP4 while a step runs: its words, the light over them, no seconds; opened, its Output comes when it ends (" + (mate ? "a Mate" : "Coder") + ")", skip, async (t) => {
  const { p, A, st, words } = await open(t, { mate, running: true, events: [...step("c1", "read", "Read", "notes.txt", "Milk"), ...step("c2", "", "", "echo hello " + "and on ".repeat(20), null)] });
  assert.match((await words(A + ".tl-line"))[0], /^Running echo hello and on/); assert.equal(await p.locator(A + ".tl-line").count(), 1); assert.doesNotMatch((await words(A + ".tl"))[0], /\d+s\b/);
  const l = await p.locator(A + ".tl-line").boundingBox(); assert.ok(l.height < 40 && l.x + l.width <= 390, "one row, cut with …"); assert.equal(await p.$eval(A + ".tl-now", (e) => getComputedStyle(e).animationName), "tl-now");
  assert.equal(await p.locator(A + ".cd-status:visible").count(), 0, "said once");
  await p.locator(A + ".tl-line").click(); await p.waitForSelector(".tl-sheet"); assert.equal(await p.innerText(".tl-sheet h2"), "Used 1 tool"); await p.locator(".tl-rh").nth(1).click(); assert.deepEqual(await p.locator(".tl-lab").allInnerTexts(), ["Input"]);
  st.events.push({ type: "result", id: "c2", code: 0, output: "hello" }, ...step("c3", "web_search", "Searched the web", '"tea"', null));
  await p.waitForFunction(() => document.querySelectorAll(".tl-sheet .tl-lab").length === 2, null, { timeout: 15000 }); assert.equal((await boxes(p))[1], "hello"); assert.equal(await p.locator(".tl-row.is-open").count(), 1, "it stays open"); assert.equal(await p.innerText(".tl-sheet h2"), "Ran 1 command, used 1 tool"); assert.equal(await p.locator(".tl-sheet .tl-rh").count(), 3);
  assert.equal((await words(A + ".tl-line"))[0], "Searching the web tea");
});

/** Where the words of a line (its first row) and the logo beside them have their middles. */
const mids = (p, A) => p.evaluate((q) => { const mid = (r) => r.top + r.height / 2, w = document.querySelector(q + ".tl :is(.tl-words, .tl-now)"), r = document.createRange(); r.selectNodeContents(w); const g = [...document.querySelectorAll(q + ".cd-aav > :is(svg, .gls-g)")].pop(), li = document.querySelector(q + ".tl-line").getBoundingClientRect(); return { words: mid(r.getClientRects()[0]), rows: r.getClientRects().length, logo: g ? mid(g.getBoundingClientRect()) : null, x: r.getClientRects()[0].left, h: li.height }; }, A);
const starts = { running: [true, step("d1", "read", "Read", "notes.txt", null)], done: [false, step("d1", "", "", "ls", "x")], failed: [false, step("d1", "", "", "ls", "x", {}, { code: 1 })], "two rows": [false, [...step("d1", "", "", "ls", "x", {}, { code: 1 }), ...step("d2", "read", "Read", "a.txt", "x"), ...app("d3", "Notion: search", {}, "x"), ...app("d4", "Google Calendar: search", {}, "x"), ...step("d5", "", "", "ls", "x")]] };
for (const mate of [false, true]) for (const width of [390, 1440]) test("TP5 an answer that starts with the line has no logo there, and opening the line does not move it (" + (mate ? "a Mate" : "Coder") + ", " + width + ")", skip, async (t) => {
  for (const [k, [running, events]] of Object.entries(starts)) {
    const { p, A } = await open(t, { mate, width, running, events }), m = await mids(p, A);
    if (width === 390) assert.equal(m.rows, k === "two rows" ? 2 : 1, k);
    assert.equal(m.logo, null, k + ": no logo at the line");
    if (m.rows === 1) assert.ok(Math.abs(m.h - 37.75) < 0.6, k + ": " + m.h);
    await p.locator(A + ".tl-line").click(); await wait(450); const n = await mids(p, A); assert.deepEqual([n.words, n.logo, n.x], [m.words, m.logo, m.x], k + ", opened");
  }
});

test("TP6 the line's words start where a bubble's words do", skip, async (t) => {
  for (const mate of [false, true]) for (const width of [390, 1440]) { const { p, A } = await open(t, { mate, width, events: [...step("d1", "", "", "ls", "x"), { type: "text", text: "Done." }] }); const at = await p.evaluate((q) => ["." + "tl-words", ".cd-ai p"].map((s) => { const r = document.createRange(); r.selectNodeContents(document.querySelector(q + s)); return r.getClientRects()[0].left; }), A); assert.ok(Math.abs(at[0] - at[1]) <= 1, at.join(" ")); }
});

test("TP7 not in the line: loading a skill or an app's tools, and in Coder what runs in the background while its window has it; what no window has is counted", skip, async (t) => {
  const quiet = [...step("e1", "skill", "Skill", "brand", "The skill's words"), ...step("e2", "connector", "Searched", "connectors for notes", "2 tools"), ...step("e3", "", "", "ls", "x")];
  const a = await open(t, { events: [...quiet, { type: "text", text: "Fine." }] }); assert.deepEqual(await a.words(a.A + ".tl-line"), ["Ran 1 command"]); await a.p.locator(a.A + ".tl-line").click(); assert.deepEqual(await names(a.p, ".tl-sheet"), ["Ran a command | ls"]);
  const old = await open(t, { events: [...step("f1", "", "", "npm run dev", "started", {}, { code: -1, background: true, job: "j1" }), { type: "text", text: "It runs." }] }); assert.deepEqual(await old.words(old.A + ".tl-line"), ["Ran 1 command"], "an old one is still to be seen");
  const now = await open(t, { running: true, events: step("g1", "", "", "npm run dev", "started", {}, { code: -1, background: true, job: "j1" }) }); assert.equal(await now.p.locator(now.A + ".tl-line").count(), 0); assert.equal(await now.p.locator(now.A + ".cd-thinkline").count(), 1, "the waiting line stands, not nothing");
  const load = await open(t, { running: true, events: step("e1", "skill", "Skill", "brand", null) }); assert.equal(await load.p.locator(load.A + ".cd-thinkline").count(), 1);
});

test("TP8 what a browser step types is in neither box, and what is copied is what is shown", skip, async (t) => {
  const { p, A } = await open(t, { events: [...step("h1", "browser", "Typed", "hunter2-my-password", "ok", { chrome: "computer", act: "type" }), ...step("h2", "", "", "echo hi", "\u001b[31mhi\u001b[0m"), { type: "text", text: "Typed." }] });
  await p.evaluate(() => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true }); });
  await p.locator(A + ".tl-line").click(); await p.locator(".tl-rh").nth(0).click(); assert.doesNotMatch(await p.innerText("body"), /hunter2/); await p.locator(".tl-cp").nth(0).click();
  await p.waitForSelector(".tl-cp.is-ok"); assert.equal(await p.locator(".tl-cp.is-ok").getAttribute("aria-label"), "Copied"); await p.waitForFunction(() => !document.querySelector(".tl-cp.is-ok"), null, { timeout: 3000 });
  await p.locator(".tl-rh").nth(1).click(); await p.locator(".tl-cp").nth(1).click(); const got = await p.evaluate(() => window.__copied); assert.equal(got[1], "hi"); assert.doesNotMatch(got.join(" "), /hunter2|\u001b/);
});

test("TP9 a Mate's helpers: a row for each with its task and its answer; one that failed is marked; an older chat has their names", skip, async (t) => {
  const out = "HELPER “Prices” (finished):\n**Corner Coffee** is the cheapest.\n\nHELPER “Hours” (ran out of time):\nNothing yet.", ev = (tasks) => [{ type: "bash", id: "a8", tool: "helpers", verb: "Started helpers", command: "Prices, Hours", ...(tasks ? { tasks } : {}) }, { type: "result", id: "a8", code: 0, output: out }, { type: "text", text: "Here." }];
  const { p, A, words } = await open(t, { mate: true, events: ev([{ name: "Prices", task: "Look at three shops." }, { name: "Hours", task: "When do they open?" }]) });
  assert.deepEqual(await words(A + ".tl-line"), ["Ran 2 helpers (1 failed)"]); await p.locator(A + ".tl-line").click(); assert.deepEqual(await names(p, ".tl-sheet"), ["Ran a helper | Prices", "Ran a helper | Hours"]);
  await p.locator(".tl-rh").nth(0).click(); assert.deepEqual(await boxes(p), ["Look at three shops.", "Corner Coffee is the cheapest."]); assert.equal(await p.locator(".tl-box.is-code").count(), 0);
  const old = await open(t, { mate: true, events: ev(null) }); await old.p.locator(old.A + ".tl-line").click(); await old.p.locator(".tl-rh").nth(1).click(); assert.deepEqual(await boxes(old.p), ["Hours", "Nothing yet."]);
});

test("TP10 light and dark: every word of the line and its steps is easy to read; with less motion nothing moves", skip, async (t) => {
  for (const dark of [false, true]) {
    const { p, A } = await open(t, { dark, running: true, events: [...work, ...step("z1", "", "", "ls", null)] }); await p.locator(A + ".tl-done").first().click(); await p.locator(".tl-rh").nth(2).click(); await wait(450);
    const low = await p.evaluate(() => { const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number), L = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }, bg = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0.99) return c; } return [255, 255, 255]; }; return [...document.querySelectorAll(".tl-sheet :is(h2, .tl-nm, .tl-dt, .tl-lab, .tl-box, .tl-why), .tl-words, .tl-what")].map((e) => { const a = L(rgb(getComputedStyle(e).color)), z = L(bg(e)); return [e.className || e.tagName, (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05)]; }).filter((x) => x[1] < 4.5); });
    assert.deepEqual(low, []); await p.emulateMedia({ reducedMotion: "reduce" }); assert.equal(await p.$eval(A + ".tl-now", (e) => getComputedStyle(e).animationName), "none"); await p.waitForFunction((s) => getComputedStyle(document.querySelector(s)).color !== "rgba(0, 0, 0, 0)", A + ".tl-now", { timeout: 5000 });
  }
});
for (const mate of [false, true]) for (const width of [390, 1440]) test("TP11 the opened step that runs says for how long, on one row with Run in background, and counts on by itself; not once it is done (" + (mate ? "a Mate" : "Coder") + ", " + width + ")", skip, async (t) => {
  const at = Date.now() - 125e3, one = { ...step("r1", "", "", "npm test", null)[0], at }, o = await open(t, { mate, width, running: true, events: [one] }), { p, A, st } = o, T = ".tl-list .tl-time", secs = async () => { const m = /^Running · (?:(\d+)m )?(\d+)s$/.exec(await p.innerText(T)); assert.ok(m, await p.innerText(T)); return Number(m[1] || 0) * 60 + Number(m[2]); };
  await p.locator(A + ".tl-line").click(); await wait(450); await p.locator(".tl-list .tl-rh").click(); await wait(450);
  const right = async () => { const lo = Math.floor((Date.now() - at) / 1000), n = await secs(), hi = Math.floor((Date.now() - at) / 1000); assert.ok(n >= lo - 1 && n <= hi, "from when it was sent: " + n + ", " + lo + " to " + hi); return n; }, a = await right(); await p.waitForFunction(() => !document.querySelector(".tl-list .is-new"), null, { timeout: 15000 }); await p.evaluate((q) => { document.querySelector(q).same = true; }, T); await wait(2200); const b = await right(); assert.ok(b - a >= 2, a + " then " + b); assert.equal(await p.evaluate((q) => document.querySelector(q).same, T), true, "only its number changes");
  const [l, r] = await Promise.all([T, ".tl-list .cd-bgmove"].map((q) => p.locator(q).boundingBox())); assert.ok(l.x + l.width < r.x && Math.abs(l.y + l.height / 2 - r.y - r.height / 2) <= 1, "one row"); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  st.events.push({ type: "result", id: "r1", code: 0, output: "ok" }); await p.waitForFunction((q) => !document.querySelector(q), T, { timeout: 15000 });
});
test("TP12 a step that asked you first counts from your yes", skip, async (t) => {
  const now = Date.now(), one = { ...step("r1", "", "", "npm test", null)[0], at: now - 600e3 }, { p, A } = await open(t, { width: 1440, running: true, events: [one, { type: "permission", pid: "q1", id: "r1", tool: "bash", command: "npm test", at: now - 599e3 }, { type: "permanswer", pid: "q1", choice: "yes", at: now - 20e3 }] });
  await p.locator(A + ".tl-line").click(); await wait(450); await p.locator(".tl-list .tl-rh").click(); await wait(450); const s = Number((/^Running · (\d+)s$/.exec(await p.innerText(".tl-list .tl-time")) || [])[1]); assert.ok(s >= 20 && s < 300, String(s));
  const w = await open(t, { width: 1440, running: true, events: [...step("r0", "", "", "ls", "x"), one, { type: "permission", pid: "q1", id: "r1", tool: "bash", command: "npm test", at: now - 599e3 }] }); await w.p.locator(w.A + ".tl-line").click(); await wait(450); await w.p.locator(".tl-list .tl-rh").click(); await wait(450); assert.equal(await w.p.locator(".tl-list .tl-in").count(), 1); assert.equal(await w.p.locator(".tl-time").count(), 0, "not while it waits for it");
});
for (const mate of [false, true]) for (const width of [390, 1440]) test("TP13 the bubble's words and the line, running or done, start at one place: no icon in the chat, one at each step once it is open (" + (mate ? "a Mate" : "Coder") + ", " + width + ")", skip, async (t) => {
  const { p, A } = await open(t, { mate, width, running: true, events: [{ type: "text", text: "Here are words." }, ...step("s1", "", "", "ls", "x"), { type: "text", text: "Here again." }, ...step("s2", "read", "Read", "a.txt", "x"), ...app("s3", "Notion: search", {}, "x"), ...step("s4", "", "", "npm test", null)] });
  const at = await p.evaluate((q) => { const th = document.querySelector(q + ".cd-thread"), first = (e) => { const n = document.createTreeWalker(e, 4).nextNode(), r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 1); return r.getBoundingClientRect().left; }; return [...th.querySelectorAll(".cd-ai, .tl-line")].map(first); }, A);
  assert.equal(at.length, 4); assert.ok(at.every((x) => Math.abs(x - at[0]) <= 0.5), JSON.stringify(at)); assert.equal(await p.locator(A + ".tl .tl-i").count(), 0);
  await p.locator(A + ".tl-live").click(); await wait(450); assert.equal(await p.locator(".tl-list .tl-rh").count(), 3); assert.equal(await p.locator(".tl-list .tl-rh > .tl-i :is(svg, img)").count(), 3);
});
