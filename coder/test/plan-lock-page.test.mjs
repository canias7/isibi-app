// WITHOUT A PLAN, ON THE PAGE (2026-12-31; public/plan-lock.js): the card that opens in place of doing something; what it says on the website and in
// the phone app, how it closes, where it leads; that it goes by itself once there is a plan; and that nobody else ever sees it. The whole
// Worker behind a local address (fixtures/no-plan-world.mjs), no network. (Every control of every screen: plan-lock-walk.test.mjs.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filled, plan, end, chromium, HOME, WHO, sleep } from "./fixtures/no-plan-world.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
let J = null, B = null;
const world = async () => (J = J || (await filled()));
const browser = async () => (B = B || (await (await world()).browser()));
test.after(async () => { if (B) await B.close(); if (J) await J.end(); });

const CARD = ".gf-lock-card";
/** A window of the person's, at `at`; `o` as joined.mjs's open(). `writes()`: what it sent since that would change something. */
async function open(at, o = {}) {
  const w = await world(), x = await w.open(await browser(), { as: WHO, at, ...o }), { p } = x; let from = w.asked.length;
  await p.waitForFunction(() => window.gfPlan && window.gfPlan.seen()); await p.waitForSelector(".cd"); await sleep(700);
  x.card = () => p.locator(CARD).count(); x.up = () => p.waitForSelector(CARD); x.gone = () => p.waitForSelector(CARD, { state: "detached" });
  x.mark = () => { from = w.asked.length; }; x.writes = () => w.asked.slice(from).filter((q) => q.m !== "GET").map((q) => q.m + " " + q.at + " " + q.body.slice(0, 80)); x.mark();
  x.words = async () => (await p.innerText(CARD)).replace(/\s+/g, " ").trim();
  x.connect = async () => { await p.locator("[data-cx-tab=discover]").click(); const c = p.locator("[data-cx=connect]").first(); await c.waitFor(); await sleep(300); await (o.phone ? c.tap() : c.click()); };
  x.chat = async () => { await p.waitForSelector('[data-chat="' + w.chat.id + '"]', { state: "attached" }); await p.evaluate((id) => document.querySelector('[data-chat="' + id + '"]').click(), w.chat.id); await p.waitForSelector("#cdIn"); await x.see("Done, all good."); };
  return x;
}
const run = (name, o, f) => test(name, skip, async () => { await world(); await plan(J, o.plan || "ended"); const x = await open(o.at || "/plugins/connectors", o); try { await f(x); assert.deepEqual(x.errors, []); assert.deepEqual(x.console, []); } finally { await x.ctx.close(); } });
const DOES = /Get Pro Do more with your Mates and Coder Compare plans Coder Mates Connectors and skills Usage for everyday work Pictures and videos Upgrade for (\$\d+) Renews every month\. Cancel anytime\./;

run("Connect opens the card and nothing else; the price is the server's; the keyboard stays in it, and goes back to the button", {}, async (x) => {
  const { p } = x, said = (await J.ana.get("/plan")).d; await x.connect(); await x.up();
  assert.equal(DOES.exec(await x.words())[1], said.plans.find((y) => y.id === "pro").price.month); assert.deepEqual(x.writes(), []);
  assert.deepEqual(await p.evaluate((q) => { const c = document.querySelector(q); return [c.getAttribute("role"), c.getAttribute("aria-modal"), document.getElementById(c.getAttribute("aria-labelledby")).textContent, c === document.activeElement]; }, CARD), ["dialog", "true", "Get Pro", true]);
  const at = []; for (let i = 0; i < 4; i++) { await p.keyboard.press("Tab"); at.push(await p.evaluate(() => document.activeElement.dataset.l)); } assert.deepEqual(at, ["close", "plans", "buy", "close"]);
  await p.keyboard.press("Shift+Tab"); assert.equal(await p.evaluate(() => document.activeElement.dataset.l), "buy");
  await p.evaluate(() => document.querySelector(".gf-tab").focus()); assert.ok(await p.evaluate((q) => document.querySelector(q).contains(document.activeElement), CARD), "nothing behind it can be reached");
  await p.keyboard.press("Escape"); await x.gone(); assert.match(await p.evaluate(() => document.activeElement.getAttribute("aria-label") || ""), /^Connect /);
  await p.keyboard.press("Enter"); await x.up(); await p.click(".gf-lock-x"); await x.gone(); await p.keyboard.press("Space"); await x.up(); await p.mouse.click(30, 450); await x.gone();
  assert.deepEqual(x.writes(), []);
});
run("Send: the card, with the words left in the box; by Enter and by the button", { at: "/plugins" }, async (x) => {
  const { p } = x; await x.chat(); assert.equal(await x.card(), 0, "opening a chat is looking"); x.mark();
  await p.fill("#cdIn", "Make it blue"); assert.equal(await x.card(), 0, "typing is free"); await p.press("#cdIn", "Enter"); await x.up(); await p.keyboard.press("Escape"); await x.gone();
  assert.deepEqual(await p.evaluate(() => [document.activeElement.id, document.activeElement.value]), ["cdIn", "Make it blue"]);
  await p.locator("#cdForm [type=submit]:visible, #cdSend:visible").first().click(); await x.up(); await p.keyboard.press("Escape"); assert.equal(await p.inputValue("#cdIn"), "Make it blue"); assert.deepEqual(x.writes(), []);
  await p.press("#cdIn", "Shift+Enter"); await p.keyboard.type("and big"); assert.equal(await p.inputValue("#cdIn"), "Make it blue\nand big"); assert.equal(await x.card(), 0);
});
run("Upgrade goes to pay for Pro by the month, whatever was had before", {}, async (x) => {
  const { p } = x; await x.connect(); await x.up(); await p.click('[data-l="buy"]'); await p.waitForURL(/checkout\.stripe\.com|\/plans\/pay/);
  const asked = J.asked.filter((q) => /\/plan\/checkout/.test(q.at)).at(-1); if (asked) { const b = JSON.parse(asked.body); assert.deepEqual([b.kind, b.plan, b.every], ["plan", "pro", "month"]); } else assert.match(p.url(), /plan=pro&every=month/);
});
run("Compare plans opens the Plans page", {}, async (x) => { await x.connect(); await x.up(); await x.p.click('[data-l="plans"]'); await x.gone(); await x.p.waitForSelector(".pl-page.pl-plans"); await x.see("Choose your plan"); assert.equal(new URL(x.p.url()).pathname, "/plans"); });
run("a payment that can't be begun is said on the card", {}, async (x) => {
  const { p } = x; await p.route(/\/plan\/(checkout|form)/, (r) => r.fulfill({ status: 503, contentType: "application/json", body: '{"error":"Plans can\'t be bought just now. Nothing was charged."}' })); await p.evaluate(() => { window.gfPay = null; });
  await x.connect(); await x.up(); await p.click('[data-l="buy"]'); await x.see("Nothing was charged."); assert.equal(await p.textContent('[data-l="buy"]'), "Upgrade for $20"); await p.keyboard.press("Escape"); await x.gone();
});
run("the phone app: no price, nothing to buy, nothing that points to it", { phone: true, app: true, size: [393, 852] }, async (x) => {
  await x.connect(); await x.up(); assert.equal(await x.words(), "No plan on this account Mates and Coder need a plan to work. Got it"); assert.doesNotMatch(await x.p.innerHTML(".gf-lock"), /\$|href|upgrade|plans/i);
  await x.p.tap('.gf-lock-go'); await x.gone(); assert.deepEqual(x.writes(), []);
});
run("a phone's width: the whole screen, the button at the bottom, nothing sideways; at 320 and with big words too", { phone: true, size: [393, 852] }, async (x) => {
  const { p } = x; await x.connect(); await x.up(); await sleep(250); const box = (q) => p.locator(q).boundingBox(), c = await box(CARD), g = await box(".gf-lock-go"); assert.deepEqual([c.x, c.y, c.width], [0, 0, 393]); assert.ok(c.height >= 852 && g.y > 700, JSON.stringify([c, g]));
  const fits = () => p.evaluate(() => { const l = document.querySelector(".gf-lock"), W = document.documentElement.clientWidth; return [l.scrollWidth <= l.clientWidth, [...l.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > W + 1); }).length]; });
  assert.deepEqual(await fits(), [true, 0]); await p.setViewportSize({ width: 320, height: 568 }); assert.deepEqual(await fits(), [true, 0]);
  await p.addStyleTag({ content: ".gf-lock h2 { font-size: 66px !important; } .gf-lock :is(p, li, button, small) { font-size: 34px !important; }" }); assert.deepEqual(await fits(), [true, 0]);
  await p.locator(".gf-lock small").scrollIntoViewIfNeeded(); assert.ok(await p.locator(".gf-lock-go").isVisible());
});
run("dark, and with less motion", { dark: true, before: (ctx) => ctx.addInitScript(() => {}) }, async (x) => {
  const { p } = x; await p.emulateMedia({ reducedMotion: "reduce" }); await x.connect(); await x.up();
  const look = await p.evaluate(() => { const s = (q) => getComputedStyle(document.querySelector(q)); return [s(".gf-lock-card").backgroundColor, s(".gf-lock-card").color, s(".gf-lock-go").backgroundColor, s(".gf-lock .gg-body").fill, s(".gf-lock").animationName, s(".gf-lock .gg-idle").animationName]; });
  assert.deepEqual(look, ["rgb(38, 38, 38)", "rgb(239, 239, 239)", "rgb(239, 239, 239)", "rgb(239, 239, 239)", "none", "none"]);
});
run("a switch, a list, a field: none changes, none can be entered", { at: "/gloopy/permissions" }, async (x) => {
  const { p } = x, sw = p.locator('input[data-ms-lim="each"]'), cur = p.locator("select[data-ms-cur]"); await sw.waitFor({ state: "attached" }); const was = [await sw.isChecked(), await cur.inputValue()];
  await p.evaluate(() => { window.flips = 0; document.addEventListener("change", () => { window.flips++; }, true); });
  const press = async (l, how) => { await l.scrollIntoViewIfNeeded(); await l.focus().catch(() => {}); await how(); await x.up(); await p.keyboard.press("Escape"); await x.gone(); assert.deepEqual([await sw.isChecked(), await cur.inputValue()], was); };
  await press(sw, () => sw.click({ force: true })); await press(sw, () => p.keyboard.press("Space")); await press(cur, () => cur.click()); await press(cur, () => p.keyboard.press("ArrowDown")); await press(cur, () => p.keyboard.press("E"));
  assert.equal(await p.evaluate(() => window.flips), 0); assert.deepEqual(x.writes(), []);
});
run("files: dropped or pasted, none is taken; words can be pasted", { at: "/plugins" }, async (x) => {
  const { p } = x; await x.chat(); x.mark();
  const give = (kind) => p.evaluate((k) => { const d = new DataTransfer(); d.items.add(new File(["x"], "a.txt", { type: "text/plain" })); const t = document.querySelector("#cdIn"); for (const n of k === "drop" ? ["dragenter", "dragover", "drop"] : ["paste"]) t.dispatchEvent(n === "paste" ? new ClipboardEvent(n, { clipboardData: d, bubbles: true, cancelable: true }) : new DragEvent(n, { dataTransfer: d, bubbles: true, cancelable: true })); }, kind);
  for (const k of ["drop", "paste"]) { await give(k); await x.up(); await p.keyboard.press("Escape"); await x.gone(); assert.equal(await p.locator(".cd-file-chip").count(), 0); }
  await p.evaluate(() => navigator.clipboard.writeText("words")); await p.focus("#cdIn"); await p.keyboard.press("Control+V"); assert.equal(await p.inputValue("#cdIn"), "words"); assert.equal(await x.card(), 0); assert.deepEqual(x.writes(), []);
});
run("the shortcuts that do something open it too; the ones that move don't", { at: "/plugins" }, async (x) => {
  const { p } = x; await x.chat(); await p.focus("#cdIn"); for (const k of ["Control+Shift+M", "Control+Shift+I", "Control+Shift+E"]) { await p.keyboard.press(k); await x.up(); await p.keyboard.press("Escape"); await x.gone(); }
  assert.equal(await p.evaluate(() => window.gfPlanLock.stop()), true, "what starts by another way than a press"); await x.up(); await p.keyboard.press("Escape"); await x.gone();
  await p.keyboard.press("Control+,"); await p.waitForSelector(".cd-set-page"); assert.equal(await x.card(), 0);
});
run("the desktop app's own buttons that only show something: another list, all folders, a chat's changes and its steps", { at: "/plugins" }, async (x) => {
  const code = ["coder.js", "coder-schedule.js", "messages.js"].map((f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8")).join("\n"), tag = (q) => { const m = new RegExp("<button[^>]*" + q + "[^>]*>[^<]*").exec(code); assert.ok(m, q); return m[0] + "</button>"; };
  const free = (q) => x.p.evaluate((h) => { const d = document.createElement("div"); d.innerHTML = h; document.querySelector("#gfApp").append(d); const f = window.gfPlanLock.free(d.firstChild); d.remove(); return f; }, tag(q));
  for (const q of ['id="cdMemHere"', 'id="cdMemCloud"', 'id="cdMemAll"', 'id="cdsOld"', 'id="cdLscOpen"', 'data-lpr="diff"', 'data-lpr="tab"', 'data-group="\' \\+ esc\\(gk\\)']) assert.equal(await free(q), true, q);
  for (const q of ['data-lpr="send"', "data-sc-run", "data-make", "data-rename"]) assert.equal(await free(q), false, q);
});
run("a button drawn again while it is pressed: the card all the same; not for a press that is dragged away", {}, async (x) => {
  const { p } = x, add = p.locator("[data-cx=add]"), at = await add.boundingBox(), y = at.y + at.height / 2, redraw = () => p.evaluate(() => { const b = document.querySelector("[data-cx=add]"); b.outerHTML = b.outerHTML; });
  await p.mouse.move(at.x + 20, y); await p.mouse.down(); await redraw(); await p.mouse.up(); await x.up(); await p.keyboard.press("Escape"); await x.gone();
  await p.mouse.down(); await p.mouse.move(at.x - 200, y + 150); await p.mouse.up(); await sleep(300); assert.equal(await x.card(), 0);
});
run("paid in another tab: the card goes by itself and everything works, with no reload", {}, async (x) => {
  const { p } = x; await p.evaluate(() => { window.same = 1; }); await x.connect(); await x.up(); await plan(J, "active"); await sleep(3100); await p.evaluate(() => window.dispatchEvent(new Event("focus"))); await x.gone();
  await p.locator("[data-cx-tab=yours]").click(); await p.locator("[data-cx=add]").click(); await p.waitForFunction(() => document.querySelector("[role=menu], [role=dialog] input")); assert.deepEqual([await x.card(), await p.evaluate(() => window.same)], [0, 1]);
});
run("the plan ends while the page is open: the server's refusal opens the card", { at: "/plugins", plan: "active" }, async (x) => {
  const { p } = x; await x.chat(); await plan(J, "ended"); await p.fill("#cdIn", "Make it blue"); await p.press("#cdIn", "Enter"); await x.up(); assert.match(await x.words(), DOES); await p.keyboard.press("Escape"); await x.gone(); assert.equal(await p.inputValue("#cdIn"), "Make it blue"); assert.equal(await p.locator(".pl-page").count(), 0);
});
// (Last: with plans off it is another world, and the first one is closed.)
for (const plans of [true, false]) test("with " + (plans ? "a plan running" : "plans off") + ": no card, ever, and the same presses do their work", skip, async () => {
  if (plans) { await world(); await plan(J, "active"); } else { if (B) await B.close(); if (J) await J.end(); B = null; J = await filled({ plans: false }); }
  const x = await open("/plugins/connectors"), { p } = x; assert.equal(await p.evaluate(() => window.gfPlanLock.on()), false);
  await p.locator("[data-cx=add]").click(); await p.waitForFunction(() => document.querySelector("[role=menu]")); await p.keyboard.press("Escape");
  await p.goto(HOME + "/gloopy/permissions"); const sw = p.locator('input[data-ms-lim="each"]'); await sw.waitFor({ state: "attached" }); await sleep(500); const was = await sw.isChecked(); await sw.click({ force: true }); await p.waitForFunction((v) => document.querySelector('input[data-ms-lim="each"]').checked !== v, was);
  await p.goto(HOME + "/plugins"); await x.chat(); await p.fill("#cdIn", "Go on"); await p.press("#cdIn", "Enter"); await p.waitForFunction(() => document.querySelector("#cdIn").value === ""); // (The box is empty before the message has reached the server.)
  const sent = () => J.asked.some((q) => q.m === "POST" && /\/message$/.test(q.at) && /Go on/.test(q.body)); for (let i = 0; i < 100 && !sent(); i++) await sleep(100); assert.ok(sent());
  await p.click("#cdModelEff"); await p.waitForSelector("[role=menu]:visible"); assert.equal(await x.card(), 0); assert.deepEqual(x.errors, []); await x.ctx.close(); await J.settle(150);
});
test("it is loaded before everything else of the page, so it hears a press first", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8"), all = [...html.matchAll(/<script src="([^"]+)" defer/g)].map((m) => m[1]); assert.equal(all[0], "/plan-lock.js"); assert.match(html, /href="\/plan-lock\.css"/);
});
