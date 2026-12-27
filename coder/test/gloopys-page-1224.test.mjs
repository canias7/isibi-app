// SEVERAL GLOOPYS ON THE PAGE (2026-12-24; public/gloopys.js, gloopys.css), in a real browser against made-up answers: the sidebar,
// the chat as texting, New Gloopy, change and delete, Schedule, Local, the phone; no network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { SHAPES } from "../container/gloopy-chats.mjs";
import { gloopys, MAIN, PLUGINS } from "./fixtures/gloopys-site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
test.after(async () => { if (browser) await browser.close(); });
const IN = "gloopy-chat-inbox0000001", TR = "gloopy-chat-travel000001", MO = "gloopy-chat-money0000001";
async function open(o = {}, g = gloopys(o.g)) {
  browser = browser || await require(pw).chromium.launch();
  const x = await oneSite(browser, { dark: false, gloopy: {}, ...o }), { p } = x;
  p.setDefaultTimeout(10_000);
  if (o.init) await p.evaluate(o.init);
  await g.route(p); await p.evaluate(() => window.GloopyView.attention());
  if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
  await p.waitForSelector("#gfGloopyApp.gls :is(#cdForm, .gls-start)");
  // (No Mates: the starting one's own empty chat, for what is checked in it. What a person sees then: mates-shell-1226.test.mjs.)
  if (await p.locator("#gfGloopyApp .gls-start").count()) { await p.evaluate(() => window.GloopyView.show("gloopy-main")); await p.waitForSelector("#gfGloopyApp.gls #cdForm"); }
  const names = () => p.$$eval("#gfRecents .gls-who b", (l) => l.map((e) => e.textContent)), pick = async (id) => { await p.$eval('[data-gl="' + id + '"]', (e) => e.click()); await p.waitForSelector('[data-gl="' + id + '"][aria-current]', { state: "attached" }); await p.waitForSelector(".gls-me"); };
  return { ...x, g, names, pick, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const box = (p, s) => p.locator(s).first().boundingBox();

test("GS1 the sidebar from top to bottom: the tabs and + in one row, Schedule, Plugins, Permissions, Your Mates newest first with the main one among them (the tab opens the latest), the person's name; no search, no Files, Vault or Memory; Coder's comes back", { skip }, async () => {
  const { p, names, end } = await open();
  const y = []; for (const s of [".gf-place", "#glsNew", "#glsSched", "#glsPlug", "#glsPerm", ".gf-rec", ".gls-bot", ".gf-me"]) y.push((await box(p, s)).y);
  assert.deepEqual([...y].sort((a, b) => a - b), y); assert.deepEqual(await names(), ["Inbox", "Travel", "Mate", "Money", "Shopping", "Research"]);
  const plus = await box(p, "#glsNew"), q = await box(p, ".gf-place[data-place=\"coder\"]"); assert.ok(plus.x >= q.x + q.width && Math.abs(plus.y + plus.height / 2 - q.y - q.height / 2) <= 1); assert.equal(await p.getAttribute("#glsNew", "aria-label"), "New Mate or group");
  assert.deepEqual(await p.$$eval(".gls-bot .st-gloopy", (l) => [...new Set(l.map((e) => getComputedStyle(e.querySelector(".gg-body")).fill))].length === new Set(l.map((e) => e.dataset.tint)).size && new Set(l.map((e) => e.dataset.tint)).size === 1), true, "black, until a colour is picked for one (2026-12-26)"); assert.equal(await p.evaluate(() => { const d = document.createElement("div"); d.innerHTML = window.gloopyHTML(20); document.body.append(d); const c = getComputedStyle(d.querySelector(".gg-body")).fill; d.remove(); return c; }), "rgb(30, 30, 30)", "the first Mate's stays black"); assert.equal(await p.locator("#glsQ").count(), 0);
  const who = (n) => p.waitForFunction((x) => ((document.querySelector(".gls-bot[aria-current] b") || {}).textContent) === x, n), icon = '.gf-place[data-place="assistant"]';
  await who("Inbox"); await p.click('[data-gl="' + TR + '"]'); await who("Travel"); await p.click(icon); await who("Inbox"); assert.equal(await p.locator(".gls-bot[aria-current]").count(), 1); await p.click("#glsSched"); await p.waitForSelector(".gls-page"); await p.click(icon); await p.waitForSelector(".gls-page", { state: "detached" }); await who("Inbox");
  const side = await p.innerText("#gfSideWrap"); assert.doesNotMatch(side, /Files|Vault|Memory|Recents|Search|New chat/); assert.match(side, /Permissions\s+Your Mates\s+Inbox/); assert.match(side, /Inbox\s+(?:now|\d+:\d\d)\s+3 emails need you today/); assert.match(side, /Money\s+(?:Yest\.|\d+:\d\d)/);
  await p.click('.gf-place[data-place="coder"]'); assert.match(await p.innerText("#gfSideWrap"), /New chat[\s\S]*Fix login page/); assert.equal(await p.locator("#glsNew:visible").count(), 0); assert.equal(await p.innerText(".gf-rec"), "Recents"); assert.equal(await p.evaluate(() => document.body.classList.contains("gls-side")), false);
  await end();
});
test("GS2 a chat reads like texting: bubbles on both sides, the time, a bubble that asks with two buttons (nothing is a white card), the box with +, mic and voice, Cloud under it; the bar's name and state", { skip }, async () => {
  for (const dark of [false, true]) {
    const { p, g, pick, end } = await open({ dark }); await pick(TR);
    assert.equal(await p.innerText(".gls-me b"), "Travel"); assert.equal(await p.innerText(".gls-head small"), "Waiting for you"); assert.match(await p.innerText(".gls-time"), /^Today /);
    const you = await box(p, "#gfGloopyApp .cd-user > .cd-bubble"), its = await box(p, "#gfGloopyApp .cd-ai"), form = await box(p, "#gfGloopyApp #cdForm");
    assert.ok(Math.abs(you.x + you.width + 42 - form.x - form.width) < 3 && Math.abs(its.x - 42 - form.x) < 3, "the bubbles and the two pictures line up with the box");
    const bg = (s) => p.$eval(s, (e) => getComputedStyle(e).backgroundColor); assert.equal(await bg("#gfGloopyApp .cd-bubble"), dark ? "rgb(239, 239, 239)" : "rgb(21, 21, 21)"); assert.equal(await bg("#gfGloopyApp .cd-ai"), dark ? "rgb(49, 49, 49)" : "rgb(239, 239, 239)"); assert.equal(await bg("#gfGloopyApp .cd-approve"), await bg("#gfGloopyApp .cd-ai"));
    assert.equal(await p.$eval("#gfGloopyApp .cd-approve", (e) => getComputedStyle(e).borderTopWidth + getComputedStyle(e).boxShadow), "0pxnone");
    assert.match(await p.innerText("#gfGloopyApp .cd-approve"), /^Needs your OK\s+Book this flight\?\s+\$218 · card ending 4242/); assert.deepEqual((await p.$$eval("#gfGloopyApp .cd-approve button", (l) => l.map((b) => [b.textContent, b.getBoundingClientRect().x]))).sort((a, b) => a[1] - b[1]).map((b) => b[0]), ["Allow", "Not now"]);
    assert.equal(await p.getAttribute("#gfGloopyApp #cdIn", "placeholder"), "Ask Travel"); assert.equal(await p.innerText(".gls-wh"), "Cloud"); assert.ok((await box(p, ".gls-wh")).y > form.y + form.height - 1);
    const X = async (s) => (await box(p, "#gfGloopyApp " + s)).x; assert.ok((await X("#cdAttach")) < (await X("#cdIn")) && (await X("#cdIn")) < (await X("#cdMic")) && (await X("#cdMic")) < (await X("#cdVoiceMode")));
    assert.equal(await p.isVisible("#gfGloopyApp .cd-main-send"), false); await p.fill("#gfGloopyApp #cdIn", "Yes"); assert.equal(await p.isVisible("#gfGloopyApp .cd-main-send"), true); assert.equal(await p.isVisible("#gfGloopyApp #cdVoiceMode"), false);
    await p.click('[data-approve="once"]'); await p.waitForFunction(() => true); assert.ok(g.posts.some(([m, path]) => m === "POST" && path.includes(TR)), "the answer goes to Travel's chat");
    await end();
  }
});
test("GS2b the 30 critters: the same list as Mate's own tool has, each drawn differently, 12 by 12, no white on its edge", { skip }, async () => {
  const { p, end } = await open(); const js = await p.evaluate(async () => ({ names: window.gloopyCritters, src: await (await fetch("/gloopy.js")).text(), same: new Set(window.gloopyCritters.map((k) => window.gloopyHTML(20, k).replace(/data-shape="[a-z]+" data-tint="[a-z]+" style="[^"]*"/, ""))).size, other: /data-shape="drip"/.test(window.gloopyHTML(20, "constructor")) })); await end();
  assert.deepEqual(js.names, [...SHAPES]); assert.equal(js.names.length, 30); assert.equal(js.same, 30); assert.equal(js.other, true, "an unknown one is the drip");
  const all = [...js.src.matchAll(/^  ([a-z]+): '([.#o*@/]+)',$/gm)].filter((m) => m[1] !== "coder"); /* (Coder's own sign, on the sign-in page only: not one to pick) */ assert.equal(all.length, 30);
  for (const [, k, d] of all) { const v = d.split("/"), at = (x, y) => (v[y] && v[y][x]) || "."; assert.ok(v.length === 12 && v.every((r) => r.length === 12), k); for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if ("o*@".includes(at(x, y))) assert.ok(![at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].includes("."), k + " " + x + "," + y);
    // An eye moves by a square any way: what it moves over is the critter, never the air beside it.
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if ("*@".includes(at(x, y))) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) assert.ok((at(x, y) === "@" ? "o@" : "#o*").includes(at(x + a, y + b)), k + "'s eye " + x + "," + y); assert.match(d, /[*@]/, k + " has eyes"); }
});
test("GS2c the eyes look at the pointer, each from where it is, go back by themselves when it is still, a hop under the pointer; none of it for less motion", { skip }, async () => {
  const { p, end } = await open(), eye = (s) => p.$eval(s, (e) => { const m = new DOMMatrix(getComputedStyle(e.querySelector(".gg-eyes")).transform); return [m.e, m.f]; }), at = async (x, y) => { await p.mouse.move(x, y); await p.waitForTimeout(350); };
  const big = ".gls-hi svg", h = await box(p, big), cx = h.x + h.width / 2, cy = h.y + h.height / 2;
  await at(cx + 400, cy); let e = await eye(big); assert.ok(e[0] > 0.8 && Math.abs(e[1]) < 0.1, "right " + e); assert.ok((await eye(".gls-bot svg"))[0] > 0.5, "the ones in the list too");
  await at(cx - 300, cy); e = await eye(big); assert.ok(e[0] < -0.8, "left " + e); await at(cx, cy + 300); e = await eye(big); assert.ok(e[1] > 0.8 && Math.abs(e[0]) < 0.1, "down " + e); await at(cx, 5); assert.ok((await eye(big))[1] < -0.8, "up");
  await p.hover(".gls-bot"); assert.equal(await p.$eval(".gls-bot svg", (s) => getComputedStyle(s).animationName), "gg-hop");
  await p.waitForFunction(() => !document.querySelector(".is-looking"), null, { timeout: 8000 });
  // Never still: its body moves by itself, and in more than one way among them.
  const body = () => p.$eval(big + " .gg-body", (e) => { const r = e.getBoundingClientRect(); return r.height.toFixed(2); }), was = new Set(); for (let i = 0; i < 5; i++) { was.add(await body()); await p.waitForTimeout(260); } assert.ok(was.size > 2, "it moves");
  assert.deepEqual(await p.evaluate(() => [...new Set(window.gloopyCritters.map((k) => /gg-idle-(\d)/.exec(window.gloopyHTML(9, k))[1]))].sort()), ["0", "1", "2"]);
  await p.emulateMedia({ reducedMotion: "reduce" }); await at(cx + 200, cy); assert.deepEqual(await eye(big), [0, 0]); assert.equal(await p.$eval(".gls-bot svg", (s) => getComputedStyle(s).animationName), "none"); assert.equal(await p.$eval(".gg-idle", (s) => getComputedStyle(s).animationName), "none"); await end();
});
test("GS3 New Mate: an icon, a name, a job; made, opened, and it greets first from its job, asks for the email and the time; a time pressed is the answer. Empty name, a refusal, Escape", { skip }, async () => {
  const { p, g, names, end } = await open();
  await p.click("#glsNew"); await p.click('[data-new="mate"]'); const d = ".gls-dlg"; assert.equal(await p.locator(d + ' [name="glsShape"]').count(), 30); assert.deepEqual(await p.$$eval(d + ' [name="glsWhere"]', (l) => l.map((e) => [e.value, e.checked, e.disabled])), [["cloud", true, false], ["local", false, true]], "only the cloud here: Local is greyed out"); assert.equal(await p.evaluate(() => document.activeElement.id), "glsName");
  // (Of the thirty icons only the chosen one moves by itself, beside the eyes turning to the pointer: all of them made the window slow. 2026-12-25.)
  assert.deepEqual(await p.evaluate(() => [...new Set(document.getAnimations().filter((a) => a instanceof CSSAnimation).map((a) => a.effect.target.closest(".gls-cols label")).filter(Boolean))].map((l) => l.querySelector("input").checked)), [true]);
  await p.click(d + ' [type="submit"]'); assert.equal(await p.innerText(".gls-err"), "Give it a name."); assert.equal(g.posts.length, 0);
  await p.keyboard.press("Escape"); assert.equal(await p.locator(d).count(), 0); assert.equal(await p.evaluate(() => document.activeElement.id), "glsNew");
  await p.keyboard.press("Enter"); await p.click('[data-new="mate"]'); for (let i = 0; i < 12; i++) { await p.keyboard.press("Tab"); assert.equal(await p.evaluate(() => !!document.activeElement.closest(".gls-dlg")), true, "Tab stays inside"); }
  await p.fill("#glsName", "Mail"); await p.fill("#glsJob", "Read my email every morning and tell me what matters"); await p.focus('[name="glsShape"]:checked'); await p.keyboard.press("ArrowRight"); const shape = await p.$eval('[name="glsShape"]:checked', (e) => e.value);
  g.answer = (m, path) => (m === "POST" && path === "/gloopy/chats" ? { status: 409, body: { error: "You have 20 Mates already: delete one first." } } : null); await p.click(d + ' [type="submit"]'); await p.waitForFunction(() => /delete one first/.test(document.querySelector(".gls-err").textContent)); assert.equal(await p.inputValue("#glsName"), "Mail");
  g.answer = null; g.posts.length = 0; await p.click(d + ' [type="submit"]'); await p.waitForSelector("[data-gl-connect]"); assert.deepEqual(g.posts[0], ["POST", "/gloopy/chats", { name: "Mail", job: "Read my email every morning and tell me what matters", look: { shape, color: "pick-black" }, person: "Sam" }]);
  assert.equal((await names())[0], "Mail"); const t = await p.innerText("#gfGloopyApp"); assert.match(t, /Hi Sam! I'm Mail 👋 I'll read your email every morning and tell you what matters\./); assert.match(t, /To start, I need your email[\s\S]*Connect Gmail\s+Other email[\s\S]*What time do you want to hear from me\?\s+7:00 AM\s+8:00 AM\s+9:00 AM/); assert.equal(await p.innerText(".gls-hi h2"), "Mail"); assert.equal(await p.locator(".gls-time").count(), 0);
  g.posts.length = 0; await p.click('.gls-picks >> text="8:00 AM"'); for (let i = 0; i < 40 && !g.posts.length; i++) await p.waitForTimeout(50); assert.match(JSON.stringify(g.posts[0]), /gloopy-chat-made[\s\S]*8:00 AM/);
  await end();
});
test("GS4 its name opens the same window: renamed, its icon changed, a new job; Delete asks first; a right click on a contact too. The first one: its chat cleared, never gone. A long name is cut, not the page", { skip }, async () => {
  const { p, g, names, pick, end } = await open(); await pick(TR);
  await p.click("[data-gl-edit]"); assert.equal(await p.inputValue("#glsName"), "Travel"); assert.equal(await p.inputValue("#glsJob"), "Find me good flights");
  const long = "Extraordinarily long travel name to cut."; await p.fill("#glsName", long); await p.$eval('[name="glsShape"][value="mushroom"]', (e) => e.click()); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction((n) => document.querySelector(".gls-me b")?.textContent === n, long);
  assert.deepEqual(g.posts[0], ["POST", "/gloopy/chats/" + TR, { name: long, job: "Find me good flights", look: { shape: "mushroom", color: "pick-black" } }]); await p.waitForFunction((n) => [...document.querySelectorAll(".gls-who b")].some((e) => e.textContent === n), long);
  assert.ok(await p.$$eval(".gls-bot", (l) => l.every((e) => e.scrollWidth <= e.clientWidth))); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 1440);
  await p.click('[data-gl="' + IN + '"]', { button: "right" }); assert.equal(await p.inputValue("#glsName"), "Inbox"); await p.click("[data-del]"); assert.match(await p.innerText(".gls-dlg.is-small"), /Delete Inbox\?[\s\S]*its schedules go away for good/);
  await p.keyboard.press("Escape"); assert.equal(await p.locator(".gls-dlg").count(), 1, "one Escape, one window"); assert.ok(!g.posts.some((x) => x[0] === "DELETE")); await p.click("[data-del]"); await p.click(".is-bad"); await p.waitForFunction(() => !document.querySelector(".gls-dlg")); await p.waitForFunction(() => ![...document.querySelectorAll(".gls-who b")].some((e) => e.textContent === "Inbox")); assert.equal((await names()).length, 5); assert.equal(await p.innerText(".gls-me b"), long, "the open chat stays");
  await pick(TR); await p.click("[data-gl-edit]"); await p.click("[data-del]"); await p.click(".is-bad"); await p.waitForSelector('[data-gl="gloopy-main"][aria-current]'); await p.click('[data-gl="gloopy-main"]', { button: "right" }); assert.equal(await p.getAttribute(".gls-dlg [data-del]", "aria-label"), "Clear this chat");
  await end();
});
test("GS5 Schedule: every Mate's on its days with its figure, by time; a sliding switch, New, change, Delete with a yes; Coder's page is not this one", { skip }, async () => {
  const S = [{ id: "a", name: "News", task: "News", every: "day", time: "07:00", paused: true, chat: MAIN }, { id: "b", name: "Prices", task: "Check prices", every: "week", days: ["mon"], time: "09:00", next: Date.now() + 9e7, chat: TR }, { id: "c", name: "Morning email", task: "Read it", every: "day", time: "08:00", next: Date.now() + 6e6, chat: IN }];
  const { p, g, end } = await open({ g: { schedules: S } }), last = async (n) => { for (let i = 0; i < 40 && g.posts.length < n; i++) await p.waitForTimeout(50); return g.posts[n - 1]; }, on = (n) => p.$$eval(".mts-col:nth-child(" + n + ") .mts-it b", (l) => l.map((e) => e.textContent)), it = (id) => '.mts-it[data-id="' + id + '"] >> nth=0', shut = () => p.waitForFunction(() => !document.querySelector(".gls-dlg"));
  await p.click("#glsSched"); await p.waitForSelector(".mts-it"); await p.click("#mtsNext"); assert.deepEqual(await on(2), ["News", "Morning email", "Prices"]); assert.deepEqual(await on(3), ["News", "Morning email"]);
  assert.match(await p.getAttribute(it("c"), "aria-label"), /^Morning email, Inbox, 8:00 AM$/); assert.match(await p.innerText(it("a")), /News\s+Off/); assert.doesNotMatch(await p.innerText(".gls-page"), /Local|folder|branch|mode|GitHub/i);
  await p.click(it("a")); assert.equal(await p.getAttribute(".mts-open .mts-sw", "aria-checked"), "false"); await p.click(".mts-open .mts-sw"); assert.deepEqual((await last(1))[2], { resume: "a" }); await p.waitForSelector('.mts-open .mts-sw[aria-checked="true"]'); await p.keyboard.press("Escape"); assert.match(await p.innerText(it("a")), /7:00 AM/);
  await p.click("#mtsNew"); await p.click('.gls-dlg [type="submit"]'); assert.equal(await p.innerText(".gls-dlg .gls-err"), "Say what it should do."); await p.click(".mts-cb"); await p.click('[role="option"][data-id="' + TR + '"]'); await p.fill("#glsTask", "Look for flights"); await p.selectOption("#glsEvery", "week"); await p.fill("#glsTime", "18:30"); await p.click('.gls-days label:has([value="fri"])'); await p.click('.gls-dlg [type="submit"]');
  const zone = await p.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone); assert.deepEqual((await last(2))[2], { add: { chat: TR, task: "Look for flights", every: "week", time: "18:30", days: ["mon", "fri"], time_zone: zone } }); await shut(); assert.deepEqual(await on(6), ["News", "Morning email", "Look for flights"]);
  await p.click(it("c")); await p.click("[data-edit]"); await p.fill("#glsTask", "Read all of it"); await p.click('.gls-dlg [type="submit"]'); assert.deepEqual((await last(3))[2], { edit: { id: "c", chat: IN, task: "Read all of it" } }, "its time is left as it was"); await shut();
  await p.click(it("c")); await p.click("[data-del]"); assert.match(await p.innerText(".gls-dlg.is-small"), /Delete “Read all of it”\?\s+Inbox will not do it again\./); await p.click(".gls-dlg.is-small .is-bad"); assert.deepEqual((await last(4))[2], { remove: "c" }); await shut(); assert.deepEqual(await on(3), ["News"]);
  await p.click("#gfGloopyApp .cd-page-back"); assert.equal(await p.isVisible(".gls-line"), true); await p.click("#glsPlug"); await p.waitForSelector("#gfGloopyApp .mks-tabs"); await p.click('[data-gl="' + TR + '"]'); assert.equal(await p.locator(".mks-tabs").count(), 0);
  await end();
});
test("GS6 a Local one: Local under its box, no computer icon; the choice in New Mate only when the desktop app can; Schedule says when a Local one runs", { skip }, async () => {
  const { p, g, pick, end } = await open({ g: { local: true }, init: "window.gfLocalGloopys = { list: () => [], create: async (o) => { window.__made = o; return { error: 'Mate is off on this computer.' }; } }" });
  assert.equal(await p.locator("#cdPc").count(), 0, "nothing over the empty screen"); await pick(TR); assert.equal(await p.locator("#cdPc").count(), 1);
  await p.click("#glsNew"); await p.click('[data-new="mate"]'); assert.deepEqual(await p.$$eval(".gls-seg label", (l) => l.map((e) => e.textContent)), ["Cloud", "Local"]); await p.fill("#glsName", "Files"); await p.click('.gls-seg label:has([value="local"])'); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => /off on this computer/.test(document.querySelector(".gls-err").textContent)); assert.equal((await p.evaluate(() => window.__made)).name, "Files"); assert.equal(g.posts.length, 0); await p.keyboard.press("Escape");
  await p.click("#glsSched"); await p.click("#mtsNew"); await p.click(".mts-cb"); await p.click('[role="option"][data-id="' + MO + '"]'); assert.equal(await p.innerText(".mts-here"), "It runs while this computer is on and Go Farther is running. You can close the window."); await p.click(".mts-cb"); await p.click('[role="option"][data-id="' + TR + '"]'); assert.equal(await p.isVisible(".mts-here"), false, "a Cloud one: nothing to say"); await p.keyboard.press("Escape"); await p.click("#gfGloopyApp .cd-page-back");
  await p.evaluate(() => { delete window.gfLocalGloopys; }); await pick(MO); await p.waitForFunction(() => document.querySelector(".gls-me b")?.textContent === "Money"); assert.equal(await p.innerText(".gls-wh"), "Local"); assert.equal(await p.locator("#cdPc").count(), 0); assert.equal(await p.innerText(".gls-head small"), "Ready");
  await end();
});
test("GS6b an older desktop app, which can't have a Mate on this computer: New Mate shows Local greyed out, and says to update the app", { skip }, async () => {
  const { p, end } = await open({});
  await p.evaluate(() => { window.gfRunsOn = { ...(window.gfRunsOn || {}), desktop: true, phone: false, now: () => "cloud", set() {}, html: () => "" }; window.gfMateOldApp = true; });
  await p.click("#glsNew"); await p.click('[data-new="mate"]'); assert.match(await p.innerText(".gls-dlg"), /Runs on\s+Cloud\s+Local\s+Local: update the app to use this/); assert.equal(await p.isDisabled('[name="glsWhere"][value="local"]'), true); assert.equal(await p.isChecked('[name="glsWhere"][value="cloud"]'), true);
  await end();
});
test("GS7 no other Mates: the first one in the list, its figure, a line and the box in the middle; a narrow window and a phone: nothing past the edge, the list and a chat over it", { skip }, async () => {
  { const { p, end } = await open({ g: { empty: true } }); assert.deepEqual(await p.$$eval("#gfRecents .gls-who b", (l) => l.map((e) => e.textContent)), ["Mate"]); { const line = () => p.innerText("#gfGloopyApp .gls-line"), seen = [await line()]; assert.equal(await p.innerText("#gfGloopyApp .cd-log"), seen[0]); assert.equal(await p.locator("#gfGloopyApp .cd-head:visible").count(), 0, "no bar over it"); assert.match(await p.innerText("#gfGloopyApp .gls-wh"), /^Cloud/); assert.equal(await p.getAttribute("#gfGloopyApp #cdIn", "placeholder"), "Ask your Mate"); assert.ok(seen[0].length > 8 && seen[0].length < 45); await p.evaluate(() => window.GloopyView.attention()); await p.waitForTimeout(300); assert.equal(await line(), seen[0], "the same while it is only drawn again"); await p.click("#gfGloopyApp #cdIn"); await p.click("#gfGloopyApp .gls-hi"); assert.equal(await line(), seen[0], "nor by a click elsewhere"); for (let i = 0; i < 4; i++) { await p.click('.gf-place[data-place="coder"]'); await p.click('.gf-place[data-place="assistant"]'); seen.push(await line()); assert.notEqual(seen.at(-1), seen.at(-2), "another each time it is opened"); } } { const l = await box(p, "#gfGloopyApp"), h = await box(p, ".gls-hi"), f = await box(p, "#gfGloopyApp .gls-wh"); assert.ok(Math.abs((h.y + f.y + f.height) / 2 - l.y - l.height / 2) < 32, "in the middle"); assert.ok((await box(p, "#gfGloopyApp #cdForm")).y - h.y - h.height < 60, "the box right under the line"); assert.ok(Math.abs(h.x + h.width / 2 - l.x - l.width / 2) < 2); } assert.equal(await p.locator(".cd-start, #gfGloopyApp .cd-ai").count(), 0); await end(); }
  { const { p, pick, end } = await open({ width: 960, height: 640 }); await pick(TR); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 960); await p.click("#cdPc"); const s = await box(p, "#cdScr"); assert.equal(Math.round(s.x + s.width), 948); assert.equal(s.y, 84); await p.click("#cdPc"); assert.equal(await p.locator("#cdScr").count(), 0, "the icon closes it too"); await end(); }
  { const { p, pick, end } = await open({ width: 390, height: 844, on: false }); if (!(await p.evaluate(() => window.gfPhoneUI.listOpen()))) await p.click("#gfGloopyApp #cdMenu"); await p.waitForTimeout(400); const s = await box(p, "#gfSideWrap"); assert.ok(s.x >= -1); await p.click('[data-gl="' + TR + '"]'); await p.waitForFunction(() => document.querySelector(".gls-head .ph-who b")?.textContent === "Travel"); assert.equal(await p.evaluate(() => document.body.classList.contains("gf-side-open")), false); await p.waitForTimeout(400);
    assert.ok(await p.evaluate(() => [...document.querySelectorAll("#gfGloopyApp *")].every((e) => { const r = e.getBoundingClientRect(); return !r.width || r.right <= 391; })), "nothing past the edge"); await p.evaluate(() => document.querySelector("#glsNew").click()); await p.click('[data-new="mate"]'); const d = await box(p, ".gls-dlg"); assert.ok(d.x >= 0 && d.x + d.width <= 390); await end(); }
});
test("GS8 Files and Memory are in Settings: a file saved here or deleted after a yes; what this one remembers and what all know, changed and kept, a refusal said", { skip }, async () => {
  const { p, g, pick, end } = await open({ g: { files: [{ id: "f1", name: "receipts.xlsx", size: 20480, dir: "out" }, { id: "f2", name: "photo.png", size: 3145728, dir: "in" }] } }); await pick(TR);
  await p.click("#gfGear"); await p.click('.ac-row[data-ac="mate-settings"]'); await p.waitForSelector(".cd-gset-nav"); assert.deepEqual(await p.$$eval(".cd-gset-navb", (l) => l.map((e) => e.textContent)), ["Sites", "Vault", "Computer", "Files", "Memory", "Your phone"]);
  await p.click('[data-gs-page="files"]'); await p.waitForSelector(".gls-set li"); assert.match(await p.innerText(".gls-set"), /receipts\.xlsx\s+20 KB[\s\S]*photo\.png\s+3\.0 MB/);
  const [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-file-get="f1"]')]); assert.equal(d.suggestedFilename(), "receipts.xlsx");
  await p.click('[data-rm="f2"]'); assert.ok(!g.posts.length); await p.click(".is-bad"); await p.waitForFunction(() => document.querySelectorAll(".gls-set li").length === 1); assert.deepEqual(g.posts[0][2], { remove: "f2" });
  await p.click('[data-gs-page="memory"]'); await p.waitForSelector("#gls-memory"); assert.match(await p.innerText(".gls-set"), /What Travel remembers[\s\S]*What all your Mates know about you/); assert.equal(await p.inputValue("#gls-notes"), "Lives in Austin.");
  await p.fill("#gls-memory", "No red-eyes."); await p.click('[data-kind="memory"] button'); await p.waitForFunction(() => document.querySelector('[data-kind="memory"] [role="status"]').textContent === "Saved"); assert.equal(g.own[TR], "No red-eyes.");
  g.answer = (m, path) => (path === "/gloopy/notes" ? { status: 409, body: { error: "Mate is working. Try again when it is done." } } : null); await p.fill("#gls-notes", "Lives in Dallas."); await p.click('[data-kind="notes"] button'); await p.waitForFunction(() => /is working/.test(document.querySelector('[data-kind="notes"] [role="status"]').textContent)); assert.equal(await p.inputValue("#gls-notes"), "Lives in Dallas."); assert.equal(g.notes, "Lives in Austin.");
  await end();
});
// (Mates have skills of their own since 2026-12-26: their Plugins page is mate-skills-page-1226.test.mjs's. Coder's list stays Coder's.)
test("GS9 Plugins in Mate is Mates' own page: none of Coder's skills or plugins, nothing Installed; in Coder it says what it always did", { skip }, async () => {
  const { p, end } = await open({ g: { plugins: PLUGINS } }); await p.click("#glsPlug"); await p.waitForSelector("#gfGloopyApp .mks-tabs"); assert.doesNotMatch(await p.innerText("#gfGloopyApp .mks"), /weekly-report|office|Installed|For Coder/); assert.equal(await p.locator("#gfGloopyApp .sk-row, [data-hub-tab]").count(), 0);
  await p.click('.gf-place[data-place="coder"]'); await p.evaluate(() => window.CoderPluginsUI.hub({ skills: [], builtin: [] }, "installed")); await p.waitForSelector('[data-mks-top="github"][aria-selected="true"]'); await p.waitForSelector('.fg-row [data-id="i:lint-guard@acme"]'); 
  await end();
});
test("GS15 the \u22ef on each one in the list: Edit and Delete, by mouse and by keys; right-click still opens Edit; on a phone a finger held on a row opens the same from the bottom, without opening the chat", { skip }, async () => {
  const menu = (p) => p.locator(".gls-menu"), more = (id) => '[data-more="' + id + '"]', shown = (p, id) => p.$eval(more(id), (e) => getComputedStyle(e).opacity), names2 = (p) => p.$$eval(".gls-menu button", (l) => l.map((b) => b.textContent));
  { const { p, g, names, pick, end } = await open(); await pick(TR); await p.mouse.move(900, 400); assert.equal(await p.locator(".gls-more").count(), 6); await p.evaluate(() => document.activeElement.blur()); assert.equal(await shown(p, IN), "0"); await p.hover('[data-gl="' + IN + '"]'); assert.equal(await shown(p, IN), "1");
    await p.click(more(IN)); assert.deepEqual(await names2(p), ["Edit", "Delete"]); assert.equal(await p.innerText(".gls-me b"), "Travel", "the open chat stays");
    const m = await menu(p).boundingBox(), b = await box(p, more(IN)); assert.ok(m.y >= b.y + b.height && m.y < b.y + b.height + 12 && m.x >= 0, JSON.stringify([m, b]));
    await p.click(more(IN)); assert.equal(await menu(p).count(), 0, "pressed again: closed"); await p.click(more(IN)); await p.mouse.click(900, 400); assert.equal(await menu(p).count(), 0, "a press elsewhere closes it");
    await p.focus(more(IN)); await p.keyboard.press("Enter"); assert.equal(await p.evaluate(() => document.activeElement.textContent), "Edit"); await p.keyboard.press("ArrowDown"); assert.equal(await p.evaluate(() => document.activeElement.textContent), "Delete"); await p.keyboard.press("Escape"); assert.equal(await menu(p).count(), 0); assert.equal(await p.evaluate(() => document.activeElement.dataset.more), IN, "back where it was");
    await p.keyboard.press("Enter"); await p.keyboard.press("Enter"); assert.equal(await p.inputValue("#glsName"), "Inbox"); await p.keyboard.press("Escape"); assert.equal(await p.locator(".gls-dlg").count(), 0);
    await p.click('[data-gl="' + IN + '"]', { button: "right" }); assert.equal(await p.inputValue("#glsName"), "Inbox"); assert.equal(await menu(p).count(), 0); await p.keyboard.press("Escape");
    await p.click(more(IN)); await p.click('.gls-menu [data-do="delete"]'); assert.match(await p.innerText(".gls-dlg"), /Delete Inbox\?/); await p.click("[data-no]"); assert.ok(!g.posts.some((x) => x[0] === "DELETE"));
    g.answer = (m2) => (m2 === "DELETE" ? { status: 500, body: { error: "Not now." } } : null); await p.click(more(IN)); await p.click('.gls-menu [data-do="delete"]'); await p.click(".is-small .is-bad"); await p.waitForFunction(() => /Not now\./.test((document.querySelector(".gls-dlg .gls-err") || {}).textContent)); await p.keyboard.press("Escape"); assert.equal((await names()).length, 6);
    g.answer = null; await p.click(more(IN)); await p.click('.gls-menu [data-do="delete"]'); await p.click(".is-small .is-bad"); await p.waitForFunction(() => document.querySelectorAll(".gls-bot").length === 5); assert.equal(await p.innerText(".gls-me b"), "Travel"); await end(); }
  { const { p, end } = await open({ width: 390, height: 844, on: false, touch: true }); await p.tap("#gfGloopyApp #cdMenu"); await p.waitForSelector(".gls-bot.ph-row"); await p.waitForTimeout(300); assert.equal(await p.locator(".gls-more").count(), 0);
    const c = await p.context().newCDPSession(p), r = await box(p, '[data-gl="' + TR + '"]'), at = { x: r.x + 90, y: r.y + 20 }, listed = () => p.evaluate(() => window.gfPhoneUI.listOpen());
    await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] }); await p.waitForSelector(".ph-sheet"); await p.waitForTimeout(900); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(300);
    assert.equal(await p.getAttribute(".ph-sheet", "aria-label"), "Travel"); assert.deepEqual(await p.$$eval(".ph-sheet b", (l) => l.map((e) => e.textContent)), ["Edit", "Delete"]); assert.equal(await listed(), true, "the chat did not open");
    await p.tap('.ph-sheet button >> text="Edit"'); assert.equal(await p.inputValue("#glsName"), "Travel"); await p.tap(".gls-x");
    await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] }); await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at.x, y: at.y + 60 }] }); await p.waitForTimeout(700); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); assert.equal(await p.locator(".ph-sheet").count(), 0, "moving the list opens none");
    await p.tap('[data-gl="' + TR + '"]'); await p.waitForFunction(() => document.querySelector(".gls-head .ph-who b")?.textContent === "Travel"); assert.equal(await listed(), false); await end(); }
});
