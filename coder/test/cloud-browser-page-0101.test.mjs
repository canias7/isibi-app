// A CLOUD CHAT'S BROWSER ON THE REAL PAGE (2027-01-01): Coder's browser watched and taken over beside the chat, and its card "Do this step for
// me?", on the website and the phone. The page, the Worker's routes, the host, a real machine and its real browser; the sites are this test's
// own small pages and the AI's answers a list. Where a machine's browser cannot run, only what needs none is tried.
//   BROWSER_SHOTS=<folder> node --test test/cloud-browser-page-0101.test.mjs    also saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { chromium, openPage, world } from "./fixtures/cloud-page.mjs";
import { say, sleep } from "./fixtures/cloud-rig.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { hasBrowser } from "../container/gloopy-browser.mjs";

const SHOTS = process.env.BROWSER_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const opt = { skip: !chromium && "playwright not installed", timeout: 200000 }, real = { ...opt, skip: opt.skip || (!hasBrowser() && "no machine browser here") };
let B = null; test.after(async () => { if (B) await B.close(); });
const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
const shot = (o, n) => (SHOTS ? o.p.screenshot({ path: SHOTS + "/" + n + ".png" }) : null);

// ── THE SITE ── plain boxes at known places, in the browser's own 1280 by 800.
const LOOK = "<style>body{margin:0;font:20px sans-serif}.a{position:absolute;box-sizing:border-box;margin:0}</style>";
const SITE = {
  "/shop": "<title>Shop</title>" + LOOK + "<button class=a style='left:100px;top:100px;width:200px;height:60px' onclick=\"document.title='Added'\">Add</button><div style='height:3000px'></div><script>onscroll=()=>{document.title='Scrolled'}</script>",
  "/signin": "<title>Sign in</title>" + LOOK + "<input class=a style='left:100px;top:100px;width:400px;height:60px' oninput=\"document.title='Name: '+value\"><input type=password class=a style='left:100px;top:200px;width:400px;height:60px' onfocus=\"document.title='At the password'\"><script>onkeydown=e=>{if(e.ctrlKey)document.title='Ctrl '+e.key;if(e.key==='Escape')document.title='Escape'}</script>",
  "/slide": "<title>Slide</title>" + LOOK + "<div id=h class=a style='left:100px;top:100px;width:60px;height:60px;background:#1d4d3f'></div><script>let d=null;h.onmousedown=e=>{d=e.clientX};onmousemove=e=>{if(d!==null)h.style.left=100+e.clientX-d+'px'};onmouseup=()=>{if(d!==null)document.title=parseInt(h.style.left)>=500?'Slid':'Not far enough';d=null}</script>",
  "/file": "<title>File</title>" + LOOK + "<label class=a style='left:100px;top:100px;width:300px;height:60px;background:#ddd'>Pick<input type=file hidden onchange=\"document.title='Got '+this.files[0].name\"></label>",
  "/links": "<title>Links</title>" + LOOK + "<a class=a style='left:100px;top:100px;width:300px;height:60px;background:#ddd' href=/shop target=_blank>The shop</a>",
};
async function site(t) {
  const s = http.createServer((q, a) => { a.writeHead(200, { "content-type": "text/html; charset=utf-8" }); a.end(SITE[q.url] || "<title>None</title>"); }); await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  t.after(() => { s.closeAllConnections(); s.close(); }); return "http://127.0.0.1:" + s.address().port;
}

/** A cloud with a whole machine. `R.q`: the AI's next answers; `R.heard`: what its tools said to it. */
async function made(t, app = {}) {
  const root = mkdtempSync(join(tmpdir(), "cbp-")), R = await world({ app: { env: { ...process.env, CODER_IMAGE: "full" }, browserRoot: join(root, "browser"), ...app } });
  t.after(() => { R.stop(); spawnSync("pkill", ["-9", "-f", root]); try { rmSync(root, { recursive: true, force: true }); } catch { /* its browser is still closing */ } });
  R.q = []; R.heard = []; R.answer = (r) => { if (!(r.tools || []).length) return say("Bakery orders"); const l = r.messages.at(-1); if (l.role === "tool") R.heard.push(String(l.content)); return R.q.shift() || say("Okay."); };
  return R;
}
const wait = async (f, what, ms = 30000) => { for (const to = Date.now() + ms; Date.now() < to; await sleep(60)) { const v = await f(); if (v) return v; } assert.fail("never: " + what); };
let calls = 0;
const call = (name, args) => say("", [{ id: "call" + ++calls, type: "function", function: { name, arguments: JSON.stringify(args) } }]);
/** A new chat whose first message has these answers; it is waited for until `end` (by default its turn's end). */
async function chat(R, text, answers, end = async (id) => !(await R.state(id)).running) { R.q = answers; const id = await R.scratch(), r = await R.send(id, text); assert.equal(r.status, 200); await wait(() => end(id), text); return id; }
const asked = (R) => async (id) => (await R.state(id)).events.some((e) => e.type === "permission");
const STEP = { task: "Sign in to your bakery account", reason: "I need your orders page.", tabId: 1 };
const stepped = (R, base, last = "3 orders today.") => chat(R, "Copy today’s orders", [call("navigate", { url: base + "/signin", tabId: 1 }), call("browser_handoff", STEP), say(last)], asked(R));
async function page(t, R, id, o = {}) {
  const x = await openPage(await browser(), R, { at: "/?chat=" + id, ...o }), p = x.p; t.after(() => x.ctx.close());
  await p.locator('.gf-item[data-chat="' + id + '"]').waitFor({ state: "attached" }); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]').click(), id); await p.locator(".cd-thread .cd-user").first().waitFor();
  const until = async (f, what) => { let v; for (const to = Date.now() + 20000; Date.now() < to; await sleep(80)) if ((v = await f())) return v; assert.fail(what + ": " + JSON.stringify({ st: await x.st(), at: await p.inputValue("#cwAt").catch(() => ""), msg: await p.locator("#cwMsg").textContent().catch(() => "") })); };
  return Object.assign(x, { until, st: () => p.locator("#cwSt").textContent().catch(() => ""), is: (s) => until(async () => (await x.st()) === s, s), tabs: () => p.$$eval(".cw-tab", (l) => l.map((e) => (e.classList.contains("on") ? "*" : "") + e.querySelector("button").textContent)),
    /** A place on the page in the picture, as a place on the screen. */
    at: async (px, py) => { const b = await p.locator("#cwImg").boundingBox(); return [b.x + (b.width * px) / 1280, b.y + (b.height * py) / 800]; }, click: async (px, py) => p.mouse.click(...(await x.at(px, py))),
    /** What the machine's tab is called now: each page says what was done to it there. */
    title: (n) => until(async () => (((await R.json("projects/" + id + "/browser")).pages || []).some((y) => y.title === n)), "the page says " + n),
    go: async (u) => { await p.fill("#cwAt", u); await p.press("#cwAt", "Enter"); await until(async () => (await p.inputValue("#cwAt")) === u, u); await until(async () => !(await p.locator("#cwMsg").isVisible()), "loaded"); },
    posts: () => x.asked.filter((a) => a[0] === "POST" && /\/(browser|answer|stop)$/.test(a[1])).map((a) => [a[1].split("/").at(-1), JSON.parse(a[2] || "{}")]) });
}
const rows = (p) => p.evaluate(() => document.querySelector("#gfApp .cd-log").innerText.replace(/\s+/g, " "));

test("CBP1 on a computer: watched beside the chat, taken over, every kind of input reaches the page and none the chat's own keys, handed back; the picture never flickers", real, async (t) => {
  const base = await site(t), R = await made(t), id = await chat(R, "Open the shop", [call("navigate", { url: base + "/shop", tabId: 1 }), say("The shop is open.")]), o = await page(t, R, id), { p } = o;
  const b = p.locator("#cwBtn"); assert.deepEqual([await b.getAttribute("aria-label"), await b.getAttribute("data-tip"), await b.getAttribute("aria-pressed")], ["Browser", "Coder’s browser", "false"]);
  await b.click(); await o.is("Live"); assert.equal(await b.getAttribute("aria-pressed"), "true"); await shot(o, "live-web");
  const [chatEnd, left] = await p.evaluate(() => [document.querySelector(".cd-composewrap").getBoundingClientRect().right, document.querySelector("#cwPane").getBoundingClientRect().left]); assert.ok(chatEnd <= left, "beside the chat, not over it");
  // Only watched: the site's name, no bar's buttons, and a click does nothing.
  assert.deepEqual([await p.inputValue("#cwAt"), await p.locator('#cwBar [data-cw="back"]').isVisible(), await p.locator("#cwMain").textContent()], [new URL(base).host, false, "Take control"]); await o.click(200, 130); await sleep(200); assert.equal(o.posts().length, 0);
  await p.evaluate(() => { const i = document.querySelector("#cwImg"); window.hid = 0; new MutationObserver(() => { if (i.hidden || !i.isConnected) window.hid++; }).observe(i, { attributes: true, attributeFilter: ["hidden"] }); });
  await p.click("#cwMain"); await o.is("You have control"); assert.equal(await p.locator("#cwMain").textContent(), "Hand it back"); await shot(o, "control-web");
  await o.click(200, 130); await o.title("Added"); await p.mouse.move(...(await o.at(600, 500))); await p.mouse.wheel(0, 600); await o.title("Scrolled");
  await o.go(base + "/slide"); { const [x, y] = await o.at(130, 130), [to] = await o.at(560, 130); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + to) / 2, y, { steps: 4 }); await p.mouse.move(to, y, { steps: 4 }); await p.mouse.up(); } await o.title("Slid");
  await o.go(base + "/signin"); await o.click(200, 130); await p.keyboard.type("ana"); await o.title("Name: ana"); await p.keyboard.press("Control+a"); await o.title("Ctrl a");
  await p.evaluate(() => navigator.clipboard.writeText("ben@example.com")); await p.keyboard.press("Control+v"); await o.title("Name: ben@example.com"); await p.keyboard.press("Tab"); await o.title("At the password");
  // The page's own shortcuts (Ctrl+K finds a chat, Esc stops) stay out of it.
  await p.keyboard.press("Control+k"); await o.title("Ctrl k"); await p.keyboard.press("Escape"); await o.title("Escape"); assert.equal(await p.evaluate(() => document.activeElement.id), "cwPic"); assert.equal(o.posts().filter((x) => x[0] !== "browser").length, 0);
  await p.click('[data-cw="back"]'); await o.until(async () => /\/slide$/.test(await p.inputValue("#cwAt")), "back"); await p.click('[data-cw="forward"]'); await o.until(async () => /\/signin$/.test(await p.inputValue("#cwAt")), "forward"); await p.click('[data-cw="reload"]'); await o.title("Sign in");
  await o.go(base + "/file"); await o.click(200, 130); await p.locator("#cwAsk .cw-pick").waitFor(); assert.match(await p.locator("#cwAsk").innerText(), /The page asks for a file\.\s*Choose a file/); await p.setInputFiles("#cwFile", { name: "cake.txt", mimeType: "text/plain", buffer: Buffer.from("cake") }); await o.title("Got cake.txt"); await o.until(async () => !(await p.locator("#cwAsk .cw-pick").count()), "asked no more");
  // A link that opens a tab: shown at once, each tab can be looked at, its ✕ closes it.
  await o.go(base + "/links"); await o.click(200, 130); await o.until(async () => (await o.tabs()).join() === "Links,*Shop", "the new tab"); await shot(o, "tabs-web"); await p.locator(".cw-tab [role=tab]").first().click(); await o.until(async () => (await o.tabs()).join() === "*Links,Shop", "the first again"); await p.locator(".cw-tab-x").nth(1).click(); await o.until(async () => !(await p.locator("#cwTabs").isVisible()), "one tab, no row of them");
  await p.click("#cwMain"); await o.is("Live"); assert.deepEqual(o.posts().filter((x) => "take" in x[1]), [["browser", { take: true }], ["browser", { take: false }]]); assert.equal(await p.evaluate(() => window.hid), 0); assert.deepEqual(o.errors, []);
});

test("CBP2 the card: its words, \"Open the browser\" takes over on its page and answers nothing, \"Done, hand it back\" answers and Coder goes on", real, async (t) => {
  const base = await site(t), R = await made(t), id = await stepped(R, base), o = await page(t, R, id), { p } = o, card = p.locator(".gf-askc.is-live"); await card.waitFor(); await shot(o, "card-web");
  assert.equal((await card.innerText()).replace(/\s+/g, " ").trim(), "Do this step for me? On 127.0.0.1 Sign in to your bakery account. Then I’ll go on. I need your orders page. Not now Open the browser");
  await card.locator('[data-perm-choice="yes"]').click(); await o.is("You have control"); assert.deepEqual(o.posts(), [["browser", { take: true, url: base + "/signin" }]]); assert.equal(await p.inputValue("#cwAt"), base + "/signin");
  assert.deepEqual([await p.locator("#cwTask").textContent(), await p.locator("#cwMain").textContent(), await card.count()], ["Sign in to your bakery account", "Done, hand it back", 1]); await shot(o, "step-web");
  await o.click(200, 130); await p.keyboard.type("ana"); await p.click("#cwMain"); // (At once: what was typed goes first.)
  await o.see("3 orders today."); await o.is("Live"); const sent = o.posts(); assert.deepEqual(sent.slice(-3).map((x) => [x[0], x[1].input ? x[1].input.text : x[1].take ?? x[1].choice]), [["browser", "ana"], ["browser", false], ["answer", "yes"]]);
  assert.match(R.heard.at(-1), /^The owner says it is done and handed the browser back\. Tab 1 is on 127\.0\.0\.1 now\./); await o.until(async () => /Used 2 tools/.test(await rows(p)), "its row"); assert.equal(await card.count(), 0);
  await p.locator(".cd-log button", { hasText: "Used 2 tools" }).click(); await o.see("Asked you to do a step"); assert.deepEqual(o.errors, []);
});

test("CBP3 the card by the keyboard: Enter opens the browser; closing it gives it back and the card stays; Esc is \"Not now\", a grey \"Declined\" row, and Coder goes on", real, async (t) => {
  const base = await site(t), R = await made(t), id = await stepped(R, base, "I could not read them."), o = await page(t, R, id), { p } = o; await p.locator(".gf-askc.is-live").waitFor(); await o.until(() => p.evaluate(() => !!document.activeElement.closest(".gf-askc")), "the card has the focus");
  await p.keyboard.press("Enter"); await o.is("You have control"); await p.click('#cwPane [data-cw="shut"]'); assert.equal(await p.locator("#cwPane").isVisible(), false); await o.until(async () => o.posts().length === 2, "given back"); assert.deepEqual(o.posts().map((x) => x[1].take), [true, false]);
  assert.equal(await p.locator('.gf-askc.is-live [data-perm-choice="yes"]').count(), 1); assert.equal((await R.json("projects/" + id + "/browser")).control, false);
  await p.locator(".gf-askc.is-live").focus(); await p.keyboard.press("Escape"); await o.see("I could not read them."); assert.equal(o.posts().at(-1)[1].choice, "no"); assert.match(R.heard.at(-1), /^The owner can't do that now\. Go on without it/);
  await o.until(async () => /Do this step for me · Declined/.test(await rows(p)), "its row"); assert.doesNotMatch(await rows(p), /browser_handoff/); await shot(o, "declined-web"); assert.deepEqual(o.errors, []);
});

test("CBP4 a card still there once the turn has paused, and after a reload: done from it Coder goes on; or a reply in its place", real, async (t) => {
  const base = await site(t), R = await made(t, { parkMs: 500 }), paused = async (id) => (await asked(R)(id)) && !(await R.state(id)).running; R.q = [];
  const start = (last) => chat(R, "Copy today’s orders", [call("navigate", { url: base + "/signin", tabId: 1 }), call("browser_handoff", STEP), say(last)], paused);
  let id = await start("3 orders today."), o = await page(t, R, id), { p } = o; await p.locator(".gf-askc.is-live").waitFor(); await p.reload(); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]')?.click(), id); await p.click('.gf-askc.is-live [data-perm-choice="yes"]'); await o.is("You have control");
  assert.equal(await p.locator("#cwMain").textContent(), "Done, hand it back"); await p.click("#cwMain"); await o.see("3 orders today."); assert.match(R.heard.at(-1), /^The owner says it is done/); assert.deepEqual(o.errors, []);
  id = await start("I used the sheet."); o = await page(t, R, id); p = o.p; await p.locator(".gf-askc.is-live").waitFor(); assert.match(await p.locator(".cd-permhint").innerText(), /^Reply to skip this step and tell Coder what to do instead$/);
  await o.send("Use the spreadsheet"); await o.see("I used the sheet."); assert.match(R.heard.at(-1), /own words instead of handing the browser back: Use the spreadsheet/); await o.until(async () => /Do this step for me · Answered “Use the spreadsheet”/.test(await rows(p)), "its row"); assert.deepEqual(o.errors, []);
});

test("CBP5 taking over stops nothing: Coder's command runs on, its browser steps wait; on a phone the card opens the whole screen, with a row to type with, and its way back", real, async (t) => {
  const base = await site(t), R = await made(t);
  const id = await chat(R, "Open the shop, then wait", [call("navigate", { url: base + "/shop", tabId: 1 }), call("bash", { command: "sleep 9; echo finished-$((1+1))" }), call("navigate", { url: base + "/links", tabId: 1 }), say("Done waiting.")], async (i) => (await R.state(i)).events.some((e) => e.type === "bash" && /sleep 9/.test(e.command || "")));
  let o = await page(t, R, id), { p } = o; await p.click("#cwBtn"); await o.is("Live"); await p.click("#cwMain"); await o.is("You have control"); await o.see("Done waiting."); assert.match(R.heard.at(-2), /finished-2/); assert.match(R.heard.at(-1), /has taken over the browser/); assert.equal(await p.inputValue("#cwAt"), base + "/shop"); assert.equal(o.posts().filter((x) => x[0] === "stop").length, 0); assert.equal(await o.st(), "You have control"); await p.click('#cwPane [data-cw="shut"]'); assert.deepEqual(o.errors, []);

  const two = await stepped(R, base); o = await page(t, R, two, { phone: true }); p = o.p; await p.locator(".gf-askc.is-live").waitFor(); await shot(o, "card-phone"); await p.tap('.gf-askc.is-live [data-perm-choice="yes"]'); await o.is("You have control");
  const r = await p.locator("#cwPane").boundingBox(); assert.deepEqual([r.x, r.y, r.width, r.height], [0, 0, 390, 844]); assert.ok((await p.locator('#cwPane [data-cw="shut"]').boundingBox()).x < 20, "✕ at the left, as a Mate's"); await shot(o, "step-phone");
  { const [x, y] = await o.at(200, 130); await p.touchscreen.tap(x, y); } await p.fill("#cwType", "ana@example.com"); await p.tap('[data-cw="type"]'); await o.title("Name: ana@example.com"); await p.tap('[data-cw-key="Tab"]'); await o.title("At the password");
  for (const width of [390, 320]) { await p.setViewportSize({ width, height: width === 320 ? 568 : 844 }); await sleep(200); const bad = await p.evaluate(() => [...document.querySelectorAll("#cwPane :is(button, input, img)")].filter((e) => { const q = e.getBoundingClientRect(); return q.width && (q.left < 0 || q.right > innerWidth || q.bottom > innerHeight); }).map((e) => e.outerHTML.slice(0, 80))); assert.deepEqual(bad, [], width + " px"); } await shot(o, "step-small");
  await p.setViewportSize({ width: 390, height: 844 }); await p.tap("#cwMain"); await o.see("3 orders today."); assert.equal(await p.locator("#cwPane").isVisible(), false, "the chat again"); assert.equal(await p.locator("#cwBtn").isVisible(), false);
  await p.tap("#cdPhMore"); await p.tap('.ph-sheet button:has-text("Browser")'); await o.is("Live"); await shot(o, "live-phone"); await p.tap('#cwPane [data-cw="shut"]'); assert.equal(await p.locator("#cwPane").isVisible(), false); assert.deepEqual(o.errors, []);
});

test("CBP6 what it says: asleep, closed, no browser, not reached, paused; one pane at a time; the whole screen; an older chat of a Mate's or this computer has none", opt, async (t) => {
  const R = await world(); t.after(() => R.stop()); const id = await R.scratch(); await R.send(id, "Hello"); await R.until(id);
  const PIC = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64").toString("base64"), live = { url: "https://bakery.example/orders", title: "Orders", hash: "h1", shot: PIC, w: 1280, h: 800, pages: [{ lane: 0, id: 1, title: "Orders", url: "https://bakery.example/orders", on: true }], used: 0, control: false, working: false };
  let now = { asleep: true }; const o = await page(t, R, id, { over: (m, q, b) => (!/\/browser(\?|$)/.test(q) ? null : m === "POST" ? { body: { ...live, control: !!JSON.parse(b).take, had: true } } : now.status ? now : { body: now }) }), { p } = o, says = () => p.locator("#cwSay").innerText();
  const see = async (d, st, words) => { now = d; await p.click("#cwBtn"); await o.is(st); if (words) assert.equal(await says(), words); await p.click("#cwBtn"); };
  await see({ asleep: true }, "Asleep", "Your cloud computer is asleep. It wakes when Coder works, or when you take control."); await see({ closed: true, control: false }, "Off", "The browser is closed. It opens when Coder uses it, or when you take control.");
  await see({ status: 502, body: { error: "The cloud computer did not answer." } }, "Off", "The browser could not be shown: The cloud computer did not answer."); now = { none: true }; await p.click("#cwBtn"); await o.is("Off"); assert.deepEqual([await says(), await p.locator("#cwMain").isVisible()], ["This cloud computer has no browser.", false]); await p.click("#cwBtn");
  // Asleep, then taken over: it wakes, and the picture comes.
  now = { asleep: true }; await p.click("#cwBtn"); await o.is("Asleep"); now = { ...live, control: true }; await p.click("#cwMain"); await o.is("You have control"); await p.waitForSelector('#cwMain:not([disabled]):has-text("Hand it back")'); /* (the press itself answered, not only a look) */ assert.equal(await p.inputValue("#cwAt"), "bakery.example/orders"); now = live; await p.click("#cwMain"); await o.is("Live"); assert.equal(await p.inputValue("#cwAt"), "bakery.example");
  // Nobody has touched it for two minutes and Coder is not at work: its pictures stop, until Refresh.
  await p.evaluate(() => { const n = Date.now; window.back = () => { Date.now = n; }; Date.now = () => n() + 3 * 60_000; }); await o.is("Paused"); const quiet = o.asked.length; await sleep(1500); assert.equal(o.asked.slice(quiet).filter((x) => /\/browser/.test(x[1])).length, 0); await p.click("#cwFresh"); await o.is("Live"); await p.evaluate(() => window.back());
  await p.click("#cwFull"); let b = await p.locator("#cwPane").boundingBox(); assert.deepEqual([b.x, b.y, b.width, b.height], [0, 0, 1280, 820]); assert.equal(await p.locator("#cwFull").getAttribute("aria-label"), "Leave full screen"); await p.keyboard.press("Escape"); b = await p.locator("#cwPane").boundingBox(); assert.ok(b.x > 600);
  await p.click("#cvBtn"); assert.deepEqual([await p.locator("#cwPane").isVisible(), await p.locator("#cvPane").isVisible()], [false, true]); await p.click("#cwBtn"); assert.deepEqual([await p.locator("#cwPane").isVisible(), await p.locator("#cvPane").isVisible()], [true, false]);
  assert.deepEqual(await p.evaluate(() => [{ id: "a", where: "local" }, { id: "a", kind: "gloopy" }, { id: "a", archived: true }, { id: "a" }].map((c) => !!window.gfCloudBrowser.button(c))), [false, false, false, true]); assert.deepEqual(o.errors, []);
  for (const dark of [false, true]) { const x = await page(t, R, id, { dark, over: o.over }); await x.p.click("#cwBtn"); await x.is("Live"); await shot(x, "look-" + (dark ? "dark" : "light"));
    // (The looks of a Mate's computer beside its chat: the same colours, whatever they are.)
    assert.deepEqual(await x.p.evaluate(() => { const S = (q) => getComputedStyle(document.querySelector(q)), v = (n) => { const e = document.createElement("i"); e.style.color = "var(" + n + ")"; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; }; return [S("#cwPane").backgroundColor === v("--gl-scr"), S("#cwMain").backgroundColor === v("--gl-you"), S("#cwMain").color === v("--gl-yout"), S("#cwPane b").color === v("--gl-tx"), S("#cwSt").color === v("--gl-dm"), S("#cwPane").borderRadius]; }), [true, true, true, true, true, "32px"]); }
});

test("CBP7 the same card in a Mate's chat: Coder's step is done in Coder's own chat, \"Not now\" answers it there", opt, async () => {
  for (const o of [{ site: { width: 1280, height: 860, touch: false, ua: undefined } }, {}]) {
    const got = [], card = { type: "permission", pid: "perm0001", tool: "browser_handoff", site: "bakery.example", url: "https://bakery.example/signin", tab: 1, ...STEP }, CH = "chat-made0001";
    const c = await openChat(await browser(), "mate", [{ at: T - 3000, type: "user", text: "Copy today’s orders" }, { at: T - 2000, type: "done", text: "I asked Coder." }, { at: T - 1000, type: "coder", chat: CH, title: "Bakery orders" }], { ...o, api: (k, body) => (/gloopy\/coder(\?|$)/.test(k) ? { ok: true, chats: { [CH]: { state: "needs", title: "Bakery orders", kind: "permission", card } } } : /\/answer$/.test(k) ? (got.push(body), { ok: true }) : undefined) });
    const k = c.p.locator(c.A + ".gls-coder"); await k.locator('[data-gca="no"]').waitFor(); assert.match((await k.innerText()).replace(/\s+/g, " "), /Do this step for me\? On bakery\.example Sign in to your bakery account\. Then I’ll go on\. I need your orders page\. Not now Open in Coder$/);
    assert.deepEqual(await k.locator(".gf-askc-b button").evaluateAll((l) => l.map((e) => [e.textContent, e.className])), [["Not now", "gf-askc-no"], ["Open in Coder", "gf-askc-yes"]]); assert.equal(await k.locator("[data-coder-open]").count(), 1); await k.locator('[data-gca="no"]').click(); await c.p.waitForTimeout(300); assert.deepEqual(got.map((a) => [a.pid, a.choice]), [["perm0001", "no"]]); await c.end();
  }
});
