// WHAT A MATE MAY DO, ON THE REAL PAGE (2026-12-28): the rows, their counts and the locked one, what was set before, no place to choose, a Mate
// made on this computer before, and each card, at a computer's and a phone's width, light and dark. The real page over the real server
// side (fixtures/mate-page.mjs), the cards by a Mate's real turn (fixtures/mate-cards.mjs). No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { matePage } from "./fixtures/mate-page.mjs";
import { waits, CARDS } from "./fixtures/mate-cards.mjs";
import { AUTO_ROWS, ASKS_ROWS, UNMADE_ROWS } from "../container/gloopy-permissions.mjs";
import * as V from "../src/gloopy-vault.mjs";

const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean), skip = pw ? false : "no browser here";
let B = null; const browser = async () => (B = B || await pw.chromium.launch()); test.after(async () => { if (B) await B.close(); });
const PHONE = { width: 390, height: 844, on: false }, SIZES = [["1280", {}], ["1280 dark", { dark: true }], ["390", PHONE], ["390 dark", { ...PHONE, dark: true }]], REC = "coder/u1/gloopy/permissions.json", G = "#gfGloopyApp ";
const open = async (o, f) => { const x = await matePage(await browser(), o); try { await f(x, x.p); assert.deepEqual(x.errors.filter((e) => !/40[04]/.test(e)), []); } finally { await x.end(); } };
const perms = async (p) => { await p.evaluate(() => document.querySelector("#glsPerm").click()); await p.waitForSelector('[name="t_write"]', { state: "attached" }); };
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const each = (name, f) => test(name, { skip, timeout: 300_000 }, async (t) => { for (const [n, o] of SIZES) await t.test(n, () => open(o, (x, p) => f(x, p, o))); });

each("PP1 the rows: those that are always on, always asked or not offered are not there; the rest start as they do; each group's number is its rows; no Local or Cloud beside any", async (x, p, o) => {
  await perms(p); const names = await p.$$eval(".gls-perm input[value=ask]", (l) => l.map((i) => i.name));
  for (const k of [...AUTO_ROWS, ...ASKS_ROWS, ...UNMADE_ROWS, "t_read"]) assert.equal(names.includes(k), false, k);
  for (const k of ["buy", "transfer", "book", "delete", "post", "login", "t_codes", "security", "close", "signup", "account", "share", "t_upload", "t_download", "t_write", "t_edit", "t_video"]) assert.equal(await p.isChecked('[name="' + k + '"][value="ask"]'), true, k);
  for (const k of ["t_find", "t_resched", "t_image", "t_coder"]) assert.equal(await p.isChecked('[name="' + k + '"][value="allow"]'), true, k);
  // The groups that are left, each with its rows; one with none is not drawn, and none falls into Other.
  assert.deepEqual(await p.$$eval("[data-card]", (l) => l.filter((c) => /^(schedules|computer|create|chat|helpers|coding|other)$/.test(c.dataset.card)).map((c) => [c.querySelector("h2").textContent, ...[...c.querySelectorAll("li b")].map((b) => b.textContent)])), [["Schedules", "Change or remove schedules"], ["Pictures and videos", "Create pictures", "Create videos"], ["Coding", "Coder"]]);
  for (const c of await p.locator("[data-card]").all()) { const n = c.locator(".mcx-c"); if (!(await n.count())) continue; assert.equal((await n.textContent()).trim(), String(await c.locator("li").count())); }
  const text = await p.locator(".gls-page").innerText(); assert.doesNotMatch(text, /\bLocal\b|\bCloud\b|Files outside its folder|Phone calls|Join meetings|Mouse and keyboard|Commands|Repeating schedules|Watch for changes|Start on events|Set by you earlier/); for (const w of ["Write reviews and comments", "Read", "Write", "Edit"]) assert.ok(text.split("\n").includes(w), w);
  await p.locator('[data-gfp-row="post"]').click(); assert.equal(await p.getByText("Also posts on social media. Other people can see them").isVisible(), true);
  // Read is on Allow, locked: a grey pill with a lock, nothing to press.
  const pill = p.locator('li:has([data-gfp-row="t_read"]) .is-locked'); assert.equal((await pill.innerText()).trim(), "Allow"); assert.equal(await pill.locator("svg").count(), 1); assert.equal(await pill.locator("input, button").count(), 0);
  if (!o.dark) assert.deepEqual(await pill.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector("i")).color]), ["rgb(239, 239, 239)", "rgb(102, 102, 102)"], "grey, as on Coder's page");
  assert.ok(await fits(p));
});

each("PP2 set earlier to Ask or Never and off the page now: only that person sees it, with the way back; pressed, it is gone and so is the group", async (x, p) => {
  await x.r.bucket.put(REC, JSON.stringify({ t_search: "deny", t_read: "ask", t_screen: "deny", buy: "allow" })); await perms(p);
  const was = p.locator("[data-card-was]"); await was.waitFor(); assert.match(await was.innerText(), /Set by you earlier/); assert.equal(await was.locator("li").count(), 2); assert.match(await was.innerText(), /On Never since you set it/); assert.match(await was.innerText(), /On Ask since you set it/); assert.equal(await p.isChecked('[name="buy"][value="allow"]'), true, "an own choice stays"); assert.ok(await fits(p));
  await p.click('[data-was="t_search"]'); await p.waitForFunction(() => document.querySelectorAll("[data-card-was] li").length === 1); await p.click('[data-was="t_read"]'); await p.waitForFunction(() => !document.querySelector("[data-card-was]")); assert.equal(x.r.bucket.read(REC).t_search, "allow");
  // The rows that went in the second part, the same way: schedules, commands, memory, pages and helpers.
  const more = ["schedule", "events", "t_bash", "t_memory", "t_page", "t_helpers"]; await x.r.bucket.put(REC, JSON.stringify(Object.fromEntries(more.map((k, i) => [k, i % 2 ? "ask" : "deny"])))); await p.evaluate(() => document.querySelector("#glsSched").click()); await perms(p); await was.waitFor();
  assert.deepEqual(await was.locator("li b").allTextContents(), ["Repeating schedules", "Start on events", "Commands", "Publish pages", "Remember things about you", "Helpers"]); assert.ok(await fits(p)); for (const k of more) { await p.click('[data-was="' + k + '"]'); await p.waitForFunction((n) => !document.querySelector('[data-was="' + n + '"]'), k); } assert.equal(await was.count(), 0);
});

each("PP3 no place to choose: the empty screen and New Mate say nothing of this computer; the word Cloud stays under the box on a computer", async (x, p, o) => {
  assert.equal(await p.locator(".gls-pick, .gls-places").count(), 0); if (o === undefined || o.on !== false) assert.equal((await p.innerText(G + ".gls-wh")).trim(), "Cloud"); else assert.equal(await p.locator(G + ".gls-wh:visible").count(), 0);
  if (o.on === false) { await p.click(G + "#cdMenu"); await p.click("#phAdd"); } else await p.click("#glsNew"); await p.click('[data-new="mate"]'); await p.waitForSelector("#glsName"); assert.equal(await p.locator('[name="glsWhere"], .gls-seg').count(), 0); assert.doesNotMatch(await p.innerText(".gls-dlg"), /Runs on|Local|computer/);
});

const SAY = {
  post: ["Post this review?", "Allow", "Don’t post"], login: ["Sign in to cityelectric.com?", "Allow", "Don’t sign in"], codes: ["Get the code from your email?", "Use the code", "I’ll type it"], password: ["Change your password?", "Allow", "I’ll type it"], close: ["Close this account?", "Allow", "Don’t close it"], signup: ["Make an account for you?", "Allow", "Don’t sign up"], account: ["Change this setting?", "Allow", "Don’t change it"], share: ["Share your details?", "Allow", "Don’t share"],
  keys: ["Paste your Sunny Shop key", "Save", "Not now"], upload: ["Upload this file?", "Allow", "Don’t send it"], download: ["Download this file?", "Allow", "Don’t download it"], hand: ["Do this step for me?", "Open the browser", "Not now"], write: ["Write this file?", "Allow", "Don’t write it"], edit: ["Edit this file?", "Allow", "Don’t edit it"],
};
// (The ask card, 2026-12-30: Decline, Allow and "Add a note instead". What the person does by hand keeps its own card and words. A new file is "Create …?", as in Coder, and a key's card is this one too, with its own two buttons: 2026-12-31.)
const HAND = ["login", "codes", "password", "hand"], ask = G + ".gf-askc", NAME = { write: /^Create .+\?$/, edit: /^Edit .+\?$/ };
each("PP4 each card: one, with its question first, both answers inside the screen, in a colour that can be read", async (x, p) => {
  assert.deepEqual(Object.keys(SAY).sort(), Object.keys(CARDS).sort());
  for (const [k, [title, yes, no]] of Object.entries(SAY)) {
    await waits(x, k); if (!HAND.includes(k)) {
      const d = p.locator(ask); await p.waitForFunction((t) => { const q = document.querySelector("#gfGloopyApp .gf-askc-q"); return !!q && new RegExp(t).test(q.textContent); }, NAME[k] ? NAME[k].source : "^" + title.replace(/[?.]/g, "\\$&") + "$");
      assert.deepEqual([await d.count(), await p.locator(G + ".gls-ask").count()], [1, 0], k); assert.deepEqual(await d.locator("button:not([hidden])").allInnerTexts(), k === "keys" ? [no, yes] : ["Decline", "Allow", "Add a note instead"], k);
      const b = await d.boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= (await p.evaluate(() => innerWidth)), k); assert.ok(await fits(p), k); continue;
    }
    const c = p.locator(G + ".gls-ask"); await p.waitForFunction((t) => [...document.querySelectorAll("#gfGloopyApp .gls-ask b")].some((b) => b.textContent === t), title);
    assert.equal(await c.count(), 1, k); assert.equal(await c.locator("button").count(), 2, k);
    const at = async (w) => c.locator("button", { hasText: w }).boundingBox(), y = await at(yes), n = await at(no), b = await c.boundingBox(); assert.ok(y && n && (y.y < n.y - 5 || y.x < n.x), k + ": the yes is first"); assert.ok(b.x >= 0 && b.x + b.width <= (await p.evaluate(() => innerWidth)), k); assert.ok(await fits(p), k);
    const lum = await c.locator("b").first().evaluate((e) => { const L = (s) => { const [r, g, u] = s.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * u; }, a = L(getComputedStyle(e).color), z = L(getComputedStyle(e.closest(".gls-ask")).backgroundColor); return (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05); }); assert.ok(lum > 7, k + " " + lum);
  }
});

test("PP5 a card's words from a site are words: nothing of them is run or drawn; its answer goes once, and the card has no buttons after it", { skip, timeout: 120_000 }, () => open({}, async (x, p) => {
  const bad = '<img src=x onerror="window.__ran=1"><b id=bad>x</b>'; x.r.answer = (q) => ({ message: { role: "assistant", content: (q.tools || []).length ? "Done." : '{"decision":"allow","kind":"none","why":""}' }, usage: { in: 1, out: 1 } });
  await waits(x, "post", { over: { card: { kind: "post", title: "Post this?", at: "On " + bad, lines: [bad], body: bad, yes: "Allow", no: bad, html: bad } } }); await p.waitForFunction(() => /<img/.test(document.querySelector("#gfGloopyApp .gf-askc [data-ask-in]")?.textContent || "")); assert.equal(await p.locator("#bad").count(), 0); assert.equal(await p.evaluate(() => window.__ran), undefined); assert.ok((await p.innerText(ask + " [data-ask-in]")).includes("<img"));
  await waits(x, "write"); await p.waitForFunction(() => /^Create /.test(document.querySelector("#gfGloopyApp .gf-askc-q")?.textContent || "")); await p.click(G + '[data-approve="once"]'); await p.waitForFunction(() => !document.querySelector("#gfGloopyApp [data-approve]")); await x.r.settle();
  assert.equal(x.r.pageAsks.filter((q) => /^POST .*\/approve$/.test(q)).length, 1);
}));

each("PP6 the new password: hidden, shown when asked for and hidden again, copied; it is nowhere in the page before", async (x, p) => {
  x.r.env.CODER_TOKEN_KEY = x.r.env.CODER_TOKEN_KEY || Buffer.alloc(32, 7).toString("base64"); await V.saveLogin(x.r.env, x.r.bucket, "u1", { site: "cityelectric.com", username: "ana@example.com", password: "Made-By-Mate-9", made: true }); const l = (await V.readLogins(x.r.env, x.r.bucket, "u1"))[0], dir = "coder/u1/gloopy-main/";
  await x.r.bucket.put(dir + "events.json", JSON.stringify([{ type: "user", text: "Change it", at: Date.now() - 9 }, { type: "password", id: "pw1", site: l.site, username: l.username, login: l.id, at: Date.now() - 5 }, { type: "text", text: "It is changed.", at: Date.now() }]));
  await p.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }); return window.GloopyView.show("gloopy-main"); }); await p.waitForSelector(G + "[data-pw-show]");
  const card = p.locator(G + ".gls-ask"); assert.match(await card.innerText(), /Password changed[\s\S]*cityelectric\.com[\s\S]*ana@example\.com[\s\S]*••••/); assert.equal((await p.content()).includes("Made-By-Mate-9"), false);
  await p.click(G + "[data-pw-copy]"); await p.waitForFunction(() => window.__copied === "Made-By-Mate-9"); assert.equal((await p.content()).includes("Made-By-Mate-9"), false, "copied and not shown");
  await p.click(G + "[data-pw-show]"); await p.waitForFunction(() => /Made-By-Mate-9/.test(document.querySelector("#gfGloopyApp .gls-pw").textContent)); await p.click(G + "[data-pw-show]"); await p.waitForFunction(() => /^•+$/.test(document.querySelector("#gfGloopyApp .gls-pw").textContent)); assert.ok(await fits(p));
});

// A Mate made on this computer before, in the desktop app whose switch for them is off: `init` is that app's side of the page.
const WAS = `(() => { const w = window.gofartherDesktop; if (!w) return; window.__calls = []; const FOLDER = '/Users/sam/Documents/Mate', now = Date.now();
  const chat = { id: 'local-old1', name: 'Money', title: 'Money', where: 'local', computer: 'Mac', computerId: 'c1', folder: FOLDER, turn: 1, status: 'idle', at: now, gloopy: { id: 'local-old1', name: 'Money', job: 'Receipts', look: { shape: 'drip', color: 'yellow' }, made: now }, last: 'Your total is 41.' }; let left = [chat];
  w.local = { ...(w.local || {}), info: async () => ({ computer: 'Mac', computerId: 'c1', platform: 'darwin', signedIn: true }), signin: async () => ({ ok: true, computerId: 'c1' }), recent: async () => [], onWake: () => {},
    gloopy: async () => ({ on: false, offered: true, turnedOff: true, folder: FOLDER, label: '~/Documents/Mate', allowed: [] }), start: async () => { window.__calls.push('start'); return { ok: true }; }, stop: async () => ({ ok: true }), call: async (o) => { window.__calls.push(o.method + ' ' + o.path); return { status: 200, body: { running: false, events: [], next: 0 } }; },
    chats: async (o) => o.op === 'list' ? { ok: true, chats: left } : o.op === 'state' ? { ok: true, state: left.some((c) => c.id === o.id) ? 'kept' : 'none' } : o.op === 'read' && left.length ? { ok: true, project: chat, events: [{ type: 'user', text: 'Add up my receipts', at: now - 9 }, { type: 'done', text: 'Your total is 41.', at: now - 4 }], messages: [], btw: [], suggestCards: {} } : o.op === 'remove' ? (left = [], window.__calls.push('remove'), { ok: true }) : { ok: true } };
})();`;
for (const dark of [false, true]) test("PP7 a Mate made on this computer before" + (dark ? ", dark" : "") + ": its chat is read, it says Mates run in the cloud now and has no box to write in, it can be deleted; New Mate offers no place", { skip, timeout: 120_000 }, () => open({ init: WAS, dark, scale: process.env.SHOT ? 2 : 1 }, async (x, p) => {
  await p.getByText("Money", { exact: true }).first().click(); await p.waitForSelector(G + ".gls-ended"); if (process.env.SHOT) { await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT + (dark ? "-dark" : "") + ".png" }); }
  assert.match(await p.innerText(G + ".gls-ended"), /^Mates run in the cloud now\. You can read this chat and delete this Mate, but it can’t take new work\.$/); assert.match(await p.innerText(G), /Add up my receipts[\s\S]*Your total is 41\./); assert.equal(await p.locator(G + "#cdForm:visible").count(), 0);
  assert.deepEqual(await p.evaluate(() => window.__calls.filter((c) => !/^GET /.test(c))), [], "nothing is started for it");
  await p.click("#glsNew"); await p.click('[data-new="mate"]'); await p.waitForSelector("#glsName"); assert.equal(await p.locator('[name="glsWhere"], .gls-seg').count(), 0); await p.keyboard.press("Escape"); await p.waitForSelector("#glsName", { state: "detached" });
  await p.click(G + "[data-gl-edit]"); await p.click(".gls-dlg [data-del]"); await p.locator('[role="alertdialog"], .gls-dlg, .gf-ask').last().getByRole("button", { name: /^Delete/ }).last().click(); await p.waitForFunction(() => window.__calls.includes("remove") && !document.querySelector("#gfGloopyApp .gls-ended"));
}));
