// THE BUBBLES OF WHAT GLOOPY HANDED TO CODER (2026-12-24; public/gloopy-coder.js), on Gloopy's page in a real browser against made-up
// answers. HANDED_SHOTS=<folder>: pictures at double size, light and dark.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
import { HANDED_MAX, CHAIN_MAX, STATE_WORDS, REPORT_MAX } from "../container/gloopy-coder.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url), SHOTS = process.env.HANDED_SHOTS || "";
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
test.after(async () => { if (browser) await browser.close(); });
const STATES = [["chat-aaaa0001", "Bakery website", "working"], ["chat-aaaa0002", "Photo sorter", "needs"], ["chat-aaaa0003", "Budget script", "done"], ["chat-aaaa0004", "Snake game", "stopped"], ["chat-aaaa0005", "Price list", "waiting"], ["chat-aaaa0006", "Old thing", "deleted"]];

for (const dark of [false, true]) for (const view of ["one", "tabs"]) test("GC1 each state of a handed-over chat, " + (dark ? "dark" : "light") + ", " + (view === "one" ? "the new layout" : "the old layout"), { skip }, async () => {
  browser = browser || await require(pw).chromium.launch();
  const now = Date.now(), g = gloopys({}), asked = [], chats = Object.fromEntries(STATES.map(([id, title, state]) => [id, { title, state, ...(state === "needs" ? { kind: "question" } : {}) }]));
  g.events[MAIN] = [{ type: "user", at: now - 9e5, text: "Make me a website for my bakery" }, ...STATES.flatMap(([id, title], i) => (i ? [{ type: "coder", at: now - 8e5 + i, chat: id, title }] : [{ type: "coder", at: now - 9e5, chat: id, title }, { type: "done", at: now - 8e5, text: "I gave it to Coder. I'll tell you when it's done." }, { type: "coder", at: now - 8e5, chat: id, title }])),
    { type: "note", at: now - 1e4, text: "Coder finished “Budget script”" }, { type: "done", at: now - 9e3, text: "Your budget script is ready. It reads your bank export and adds up each month." }];
  const { p, ctx, errors } = await oneSite(browser, { dark, gloopy: {}, scale: 2, height: 1000, ...(view === "tabs" ? { on: false } : {}) });
  try {
    p.setDefaultTimeout(10_000); await g.route(p);
    await p.route(/\/api\/coder\/gloopy\/coder\?/, (r) => { asked.push(new URL(r.request().url()).searchParams.get("chats")); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, chats }) }); });
    await p.evaluate(() => window.GloopyView.attention());
    if (view === "tabs") { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
    await p.waitForSelector(".gls-coder .is-needs");
    const seen = await p.$$eval(".gls-coder", (l) => l.map((b) => ({ t: b.querySelector("b").textContent, s: b.querySelector("[role=status]").textContent, open: !!b.querySelector("[data-coder-open]"), bg: getComputedStyle(b).backgroundColor, border: getComputedStyle(b).borderTopWidth })));
    assert.deepEqual(seen.map((x) => [x.t, x.s, x.open]), STATES.map(([, t, s]) => [t, STATE_WORDS[s], s !== "deleted"]), "one bubble a chat, with its state");
    for (const x of seen) assert.ok(x.bg !== "rgb(255, 255, 255)" && x.border === "0px", "no white card");
    assert.match(await p.$eval(".gls-coder:has(.is-needs)", (b) => b.innerText), /Coder waits for your answer/);
    assert.ok((await p.$$eval(".gls-time", (l) => l.map((x) => x.textContent))).includes("Coder finished “Budget script”"));
    assert.equal(asked[0].split(",").length, STATES.length);
    if (SHOTS) for (const [n, y] of [["a", 0], ["b", 1e6]]) { await p.$eval("#gfGloopyApp .cd-log", (e, v) => { e.scrollTop = v; }, y); await p.waitForTimeout(400); await p.screenshot({ path: join(SHOTS, "handed-" + view + "-" + (dark ? "dark" : "light") + "-" + n + ".png") }); }
    // (It changes by itself, and Open goes to that chat on Coder's page.)
    chats["chat-aaaa0001"].state = "done"; await p.waitForFunction(() => document.querySelector(".gls-coder [role=status]").textContent === "Done", null, { timeout: 9000 });
    await p.route(/\/api\/coder\/projects\/chat-aaaa0002$/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ project: { id: "chat-aaaa0002", title: "Photo sorter", scratch: true, status: "idle", mode: "default", at: now, turn: 1 }, events: [{ type: "chatmsg", kind: "gloopy", from: "Gloopy", text: "Sort my photos" }], messages: [], queue: [], running: false }) }));
    await p.click('[data-coder-open="chat-aaaa0002"]'); await p.waitForFunction(() => !document.querySelector("#gfApp").hidden && document.querySelector("#gfApp").innerText.includes("Sort my photos"));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("GC2 the page's own copies of the limits are the tool's", () => {
  const s = readFileSync(join(here, "..", "public", "gloopy-coder.js"), "utf8");
  assert.ok(s.includes("HANDED_MAX = " + HANDED_MAX + ", CHAIN_MAX = " + CHAIN_MAX) && s.includes("slice(0, " + REPORT_MAX + ")"));
});
