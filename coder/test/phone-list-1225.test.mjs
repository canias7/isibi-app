// THE PAGE ON A PHONE (2026-12-25; public/phone-view.js, phone-view.css): the list first, the menu under the three lines, the panel from
// the bottom, a chat's own bar, and Mate's live picture. A real browser at a phone's width; the server is a stand-in, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw, misfits } from "./phone-site.mjs";
import { phoneApi, GROUPS, MATES, CHATS, SCREEN_JPEG } from "./fixtures/phone-list.mjs";
import { shell, IOS_UA, ANDROID_UA } from "./fixtures/phone-shell.mjs";

const skip = { ...noPw, timeout: 120000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const seen = (o) => `try{if(!localStorage.getItem('gf_mate_seen'))localStorage.setItem('gf_mate_seen',${JSON.stringify(JSON.stringify(o))})}catch(e){};`;
async function phone({ start = "/gloopy", api: o = {}, init = "", rows = start.startsWith("/gloopy") ? ".gls-bot.ph-row" : ".gf-item.ph-row", ...rest } = {}) {
  const { api, st } = phoneApi(o), x = await site(await browser(), { width: 393, height: 852, start, api, ready: false, init, ...rest });
  x.page.setDefaultTimeout(15000); if (rows) await x.page.waitForSelector(rows);
  const p = x.page, listed = () => p.evaluate(() => window.gfPhoneUI.listOpen());
  return { ...x, p, st, listed, text: (s) => p.locator(s).allInnerTexts().then((l) => l.map((t) => t.replace(/\s+/g, " ").trim())), at: (want) => p.waitForFunction((w) => window.gfPhoneUI.listOpen() === w, want), end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
const fits = async (p, what) => { const m = await misfits(p); assert.deepEqual({ wide: m.wide, out: m.out, small: m.small }, { wide: 0, out: [], small: [] }, what); };

test("PV1 it opens on the list: Mates and groups by time with their last words, a green dot at work and a black one for what is new; Mate and Coder at the bottom, nothing else; the last place is remembered", skip, async () => {
  const x = await phone({ api: { groups: GROUPS }, init: seen({ "gloopy-inbox": 1, "gloopy-rosa": Date.now(), "gloopy-money": Date.now(), "gloopy-main": Date.now() }) }), { p } = x;
  assert.equal(await p.locator("#phTitle").innerText(), "Mates");
  assert.deepEqual(await x.text(".gls-bot.ph-row b"), ["Travel", "Miami trip", "Rosa", "Inbox", "Money", "Mate"]);
  assert.match((await x.text('[data-gl="gloopy-travel"]'))[0], /^Travel now Working on it…$/);
  assert.equal(await p.locator('[data-gl="gloopy-travel"] .ph-dot').count(), 1);
  assert.deepEqual(await p.locator(".ph-row:has(.ph-new) b").allInnerTexts(), ["Miami trip", "Inbox"]);
  for (const s of [".gf-nav", ".gls-nv", ".gf-me", ".gf-colbrand"]) for (const n of await p.locator(s).all()) assert.equal(await n.isVisible(), false, s);
  const b = await p.evaluate(() => [...document.querySelectorAll(".gf-tab")].map((t) => [t.dataset.agent, Math.round(t.getBoundingClientRect().left), t.getBoundingClientRect().bottom]));
  assert.ok(b.find((t) => t[0] === "gloopy")[1] < b.find((t) => t[0] === "coder")[1]); assert.ok(b.every((t) => t[2] > 800));
  await fits(p, "list");
  // (Clear of the notch and the home bar.)
  const c = await x.ctx.newCDPSession(p); await c.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34, topMax: 59, bottomMax: 34 } }); await p.waitForTimeout(200);
  assert.ok(await p.evaluate(() => document.querySelector("#phTitle").getBoundingClientRect().top >= 59 && [...document.querySelectorAll(".gf-tab")].every((t) => t.getBoundingClientRect().bottom <= innerHeight - 34)));
  await c.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, bottom: 0, topMax: 0, bottomMax: 0 } });
  await p.fill(".gls-sr input", "hotel"); await p.waitForFunction(() => document.querySelectorAll(".gls-bot.ph-row").length === 1); await p.fill(".gls-sr input", "");
  await p.tap('.gf-tab[data-agent="coder"]'); await p.waitForSelector(".gf-item.ph-row"); assert.equal(await p.locator("#phTitle").innerText(), "Coder"); assert.equal(await x.listed(), true);
  await p.goto(new URL("/", p.url()).href); await p.waitForSelector(".gf-item.ph-row"); assert.equal(await p.locator("#phTitle").innerText(), "Coder");
  await p.tap('.gf-tab[data-agent="gloopy"]'); await p.waitForSelector(".gls-bot.ph-row");
  await p.goto(new URL("/", p.url()).href); await p.waitForSelector(".gls-bot.ph-row"); assert.equal(await p.locator("#phTitle").innerText(), "Mates");
  await x.end();
});

test("PV2 the three lines: each place's own menu and the person; a page closes back to the list, by its button and by Back", skip, async () => {
  const x = await phone(), { p } = x;
  await p.tap("#phMenu"); assert.deepEqual(await x.text(".ph-draw [data-go]:not(.ph-who)"), ["Schedule", "Plugins", "Permissions", "Settings"]); assert.match((await x.text(".ph-draw .ph-who"))[0], /Ana Silva/);
  await p.keyboard.press("Escape"); assert.equal(await p.locator(".ph-draw").count(), 0); assert.equal(await p.evaluate(() => document.activeElement.id), "phMenu");
  for (const go of ["schedule", "permissions", "skills"]) { await p.tap("#phMenu"); await p.tap('.ph-draw [data-go="' + go + '"]'); await p.waitForSelector(".cd-page"); await x.at(false); await p.tap(".cd-page-back"); await x.at(true); assert.equal(await p.locator(".cd-page").count(), 0); }
  await p.tap('.gf-tab[data-agent="coder"]'); await p.waitForSelector(".gf-item.ph-row");
  await p.tap("#phMenu"); assert.deepEqual(await x.text(".ph-draw [data-go]:not(.ph-who)"), ["Pages", "Schedule", "Plugins", "Memory", "Permissions", "Settings"]);
  await p.tap('.ph-draw [data-go="pages"]'); await p.waitForSelector(".cd-page"); await fits(p, "pages"); await p.goBack(); await x.at(true); await p.waitForFunction(() => !document.querySelector(".cd-page"));
  await x.end();
});

test("PV3 +: in Mate a panel with New Mate and New group, the same before there is a group; a group opens over the list and its arrow leads back, with nothing new for what was read; in Coder a new chat", skip, async () => {
  const x = await phone({ api: { groups: GROUPS } }), { p } = x;
  await p.tap("#phAdd"); assert.deepEqual(await x.text(".ph-sheet b"), ["New Mate", "New group"]); assert.equal(new Set(await p.$$eval(".ph-sheet b", (l) => l.map((e) => Math.round(e.getBoundingClientRect().left)))).size, 1, "the words line up");
  await p.touchscreen.tap(200, 100); assert.equal(await p.locator(".ph-sheet").count(), 0);
  await p.tap("#phAdd"); await p.tap('.ph-sheet button >> text="New group"'); await p.waitForSelector(".mg-form .mg-pick"); await p.tap(".gls-x");
  await p.tap('[data-gl="group-0123456789ab"]'); await x.at(false); await p.waitForFunction(() => /I found a hotel/.test((document.querySelector(".mg") || {}).innerText || "")); await fits(p, "a group");
  await p.tap(".mg-back"); await x.at(true); assert.equal(await p.locator('[data-gl="group-0123456789ab"] .ph-new').count(), 0); await p.tap('[data-gl="group-0123456789ab"]'); await x.at(false); await p.goBack(); await x.at(true);
  await p.tap('[data-gl="gloopy-inbox"]'); await x.at(false); await p.waitForSelector(".mg", { state: "detached" }); await p.tap("#gfGloopyApp #cdMenu"); await x.at(true);
  await p.tap("#phAdd"); await p.tap('.ph-sheet button >> text="New Mate"'); await p.waitForSelector("#glsName"); await x.end();
  const y = await phone(); await y.p.tap("#phAdd"); assert.deepEqual(await y.text(".ph-sheet b"), ["New Mate", "New group"]); await y.end();
  const z = await phone({ start: "/" }); await z.p.tap("#phAdd"); await z.at(false); await z.p.waitForSelector("#gfApp .cd-title-bar"); assert.equal(await z.p.locator("#gfApp .cd-title-bar").innerText(), "New chat"); await z.p.tap("#gfApp #cdMenu"); await z.at(true); await z.end();
});

test("PV4 a chat: the arrow, its figure, name and state, three dots, no buttons at the bottom; the arrow, Back and the app's own back all lead to the list, which has nothing new for what was read", skip, async () => {
  const x = await phone({ start: "/gloopy", ua: ANDROID_UA, init: shell() + ";" + seen({ "gloopy-inbox": 1 }) }), { p } = x;
  assert.equal(await p.locator('[data-gl="gloopy-inbox"] .ph-new').count(), 1);
  const open = async () => { await p.tap('[data-gl="gloopy-inbox"]'); await x.at(false); await p.waitForFunction(() => /Inbox/.test((document.querySelector("#gfGloopyApp .ph-who") || {}).innerText || "")); };
  await open(); assert.match((await x.text("#gfGloopyApp .cd-head .ph-who"))[0], /^Inbox Ready$/); await p.waitForFunction(() => getComputedStyle(document.querySelector(".gf-tab")).visibility === "hidden"); await fits(p, "chat");
  await p.tap("#gfGloopyApp #cdMenu"); await x.at(true); assert.equal(await p.locator('[data-gl="gloopy-inbox"] .ph-new').count(), 0);
  await open(); await p.goBack(); await x.at(true);
  await open(); await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); await x.at(true); await p.waitForTimeout(300);
  assert.equal((await p.evaluate(() => window.__native.of("App.minimizeApp"))).length, 0); await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); await p.waitForFunction(() => window.__native.of("App.minimizeApp").length === 1);
  await open(); await p.tap("#cdPhMore"); assert.deepEqual(await x.text(".ph-sheet b"), ["Edit", "Inbox’s computer", "Delete"]);
  await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); assert.equal(await p.locator(".ph-sheet").count(), 0); assert.equal(await x.listed(), false);
  await x.end();
});

test("PV5 the live picture: small at the top while it uses its computer, single looks a few seconds apart and never the stream; none on the list, with the page hidden or once the job ends", skip, async () => {
  const x = await phone(), { p, st } = x;
  await p.waitForTimeout(700); assert.equal(st.looks.length, 0, "no look from the list");
  await p.tap('[data-gl="gloopy-travel"]'); await p.waitForSelector("#cdMini"); const h = await p.evaluate(() => [document.querySelector("#cdMini").getBoundingClientRect().height, document.querySelector(".ph-scr")]); assert.deepEqual(h, [158, null]);
  await p.waitForTimeout(6500); const gaps = st.looks.slice(1).map((l, i) => l.at - st.looks[i].at); assert.ok(st.looks.length >= 2 && gaps.every((g) => g >= 2300), "looks " + gaps); assert.ok(st.looks.every((l) => !l.stream));
  const still = async (why) => { await p.waitForTimeout(400); const n = st.looks.length; await p.waitForTimeout(3200); assert.equal(st.looks.length, n, why); };
  await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); }); await still("hidden");
  await p.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); }); await p.waitForSelector("#cdMini");
  await p.tap("#gfGloopyApp #cdMenu"); await x.at(true); await still("on the list");
  await p.tap('[data-gl="gloopy-travel"]'); await p.waitForSelector("#cdMini"); st.running = false; await p.waitForSelector("#cdMini", { state: "detached", timeout: 20000 }); await still("the job has ended"); await x.end();
});

test("PV6 tapped, it fills the screen: X, whose computer, Live, what it is doing, Take control and Stop; X goes back to the small one, Back too, Stop ends the job", skip, async () => {
  const x = await phone({ ua: ANDROID_UA, init: shell() }), { p, st } = x;
  await p.tap('[data-gl="gloopy-travel"]'); await p.tap("#cdMini"); await p.waitForSelector("#cdPhX");
  assert.match((await x.text(".ph-scr-top"))[0], /^Travel’s computer Live$/); assert.equal(await p.locator(".ph-cap").innerText(), "Opening flights.example/miami…"); assert.deepEqual(await x.text(".ph-scr-btns button"), ["Take control", "Stop"]); await fits(p, "full");
  await p.tap("#cdPhX"); await p.waitForSelector("#cdMini"); await p.tap("#cdMini"); await p.waitForSelector("#cdPhX"); await p.evaluate(() => window.__native.fire("App", "backButton", {})); await p.waitForSelector("#cdMini"); assert.equal(await x.listed(), false);
  await p.tap("#cdMini"); await p.tap("#cdPhStop"); await p.waitForFunction(() => !document.querySelector("#cdPhStop")); assert.equal(st.running, false); assert.equal(x.posts.filter((q) => /\/stop$/.test(q[0])).length, 1);
  await p.tap("#cdPhX"); await p.waitForFunction(() => !document.querySelector(".ph-scr, .ph-mini")); await x.end();
  // (taking control stops the job first, as on every width; handing it back leaves the picture until X)
  const y = await phone(); await y.p.tap('[data-gl="gloopy-travel"]'); await y.p.tap("#cdMini"); await y.p.tap("#cdWebTake"); await y.p.waitForSelector("#cdWebGive"); assert.equal(y.st.control, true); assert.equal(y.st.running, false); assert.equal(await y.p.locator(".ph-cap").innerText(), "");
  await y.p.tap("#cdWebGive"); await y.p.waitForSelector("#cdWebTake"); assert.equal(y.st.control, false); await y.p.tap("#cdPhX"); await y.p.waitForFunction(() => !document.querySelector(".ph-scr, .ph-mini")); await y.end();
});

test("PV6b the open picture is the live stream itself: each picture as it comes, no single looks beside it; a server that answers with one look is read too, and looked at from then on", skip, async () => {
  for (const flows of [true, false]) {
    const x = await phone(), { p } = x; let streams = 0, looks = 0;
    const one = (n) => ({ ok: true, view: "screen", shot: SCREEN_JPEG, hash: "s" + n, w: 1280, h: 800, url: "https://flights.example/", title: "Page " + n, control: false, working: true });
    await p.route("**/projects/gloopy-travel/screen**", (q) => {
      const u = new URL(q.request().url()); if (q.request().method() !== "GET") return q.fallback();
      if (!u.searchParams.has("stream")) { looks++; return q.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(one("look" + looks)) }); }
      streams++; if (!flows) return q.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(one("whole")) });
      return new Promise((r) => setTimeout(r, 300)).then(() => q.fulfill({ status: 200, contentType: "text/event-stream", body: "data: " + JSON.stringify(one(streams)) + "\n\n" })).catch(() => {});
    });
    await p.tap('[data-gl="gloopy-travel"]'); await p.tap("#cdMini"); await p.waitForSelector("#cdPhX"); looks = 0;
    await p.waitForFunction(() => document.querySelector(".ph-scr img")); await p.waitForTimeout(2600);
    if (flows) { assert.ok(streams >= 3, "streams " + streams); assert.equal(looks, 0, "no looks beside the stream"); } else { assert.equal(streams, 1, "asked once"); assert.ok(looks >= 1, "looks after that"); }
    await p.tap("#cdPhX"); await x.end();
  }
});

test("PV7 Coder's list: Pinned, Today, This week, Earlier; title, time, Working, project and branch; held, a chat has its menu, and deleting or renaming it stays on the list", skip, async () => {
  let chats = CHATS(); const x = await phone({ start: "/", api: { chats: () => chats, answer: (k) => { if (k === "DELETE /projects/c5") { chats = chats.filter((c) => c.id !== "c5"); return { ok: true }; } } } }), { p } = x;
  await p.waitForFunction(() => /Working/.test(document.querySelector('[data-chat="c1"]').innerText));
  assert.match((await x.text('.gf-item[data-chat="c1"]'))[0], /^Fix the login page now Working · my-shop · main$/); assert.match((await x.text('.gf-item[data-chat="c3"]'))[0], /portfolio · contact$/);
  const heads = await x.text(".ph-h"); assert.deepEqual(heads.filter((h) => h !== "Today"), ["This week", "Earlier"]); await fits(p, "coder");
  const hold = (id) => p.evaluate(async (i) => { const r = document.querySelector('.gf-item[data-chat="' + i + '"]'), t = new Touch({ identifier: 1, target: r, clientX: 100, clientY: 200 }); r.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t], changedTouches: [t] })); await new Promise((d) => setTimeout(d, 700)); r.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t] })); }, id);
  await hold("c2"); assert.ok((await x.text(".ph-sheet b")).join().startsWith("Rename,Pin")); await p.tap('.ph-sheet button >> text="Pin"'); await p.waitForFunction(() => (document.querySelector(".ph-h") || {}).innerText === "Pinned"); assert.equal(await x.listed(), true);
  await hold("c2"); await p.tap('.ph-sheet button >> text="Rename"'); await p.waitForSelector("#cdSideRenameIn"); assert.equal(await x.listed(), true); await p.keyboard.press("Escape");
  await hold("c5"); await p.tap('.ph-sheet button >> text="Delete"'); await p.waitForTimeout(500); const yes = p.locator('[role="dialog"] button:visible, [role="alertdialog"] button:visible').filter({ hasText: /^Delete$/ }); if (await yes.count()) await yes.first().tap();
  await p.waitForSelector('.gf-item[data-chat="c5"]', { state: "detached" }); await p.waitForTimeout(400); assert.equal(await x.listed(), true);
  await p.tap('.gf-item[data-chat="c3"]'); await x.at(false); await p.waitForFunction(() => /contact form/.test((document.querySelector("#gfApp .ph-who") || {}).innerText || "")); await p.tap("#gfApp #cdPhMore"); assert.deepEqual((await x.text(".ph-sheet b")).slice(0, 7), ["See changes", "Files", "Terminal", "Preview", "Share", "Rename", "Pin"]);
  await x.end();
});

test("PV8 a link or a notice opens its chat, not the list, and its arrow then leads to the list; loaded again in a chat, the chat stays", skip, async () => {
  const x = await phone({ start: "/?chat=c3", rows: "" }), { p } = x; await p.waitForFunction(() => /contact form/.test((document.querySelector("#gfApp .ph-who") || {}).innerText || "")); assert.equal(await x.listed(), false); await p.tap("#gfApp #cdMenu"); await x.at(true); await p.waitForSelector(".gf-item.ph-row"); await x.end();
  const y = await phone({ start: "/schedule", rows: "" }); await y.p.waitForSelector(".cd-page"); assert.equal(await y.listed(), false); await y.p.tap(".cd-page-back"); await y.at(true); await y.end();
});

test("PV9 empty, still loading, failed and offline say so in the list; small phone, big words, sideways and dark fit; nothing shines white in the dark", skip, async () => {
  const e = await phone({ start: "/", rows: ".gf-recents .gf-none", api: { chats: () => [] } }); await e.p.waitForFunction(() => /No chats yet/.test(document.querySelector(".gf-recents").innerText)); assert.match((await e.text(".gf-recents"))[0], /Press \+ to start one\./); await e.end();
  let down = true; const f = await phone({ rows: ".gls-none", api: { answer: (k) => (down && /^GET \/gloopy/.test(k) ? "offline" : undefined) } }); await f.p.waitForSelector("#phRetry"); await fits(f.p, "offline"); down = false; await f.p.tap("#phRetry"); await f.p.waitForSelector(".gls-bot.ph-row"); assert.equal(await f.listed(), true); await f.end();
  for (const [n, o] of [["small", { width: 320, height: 568 }], ["big words", { width: 360, height: 740, init: "document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.zoom=1.3});" }], ["sideways", { width: 740, height: 360 }], ["dark", { dark: true, ua: IOS_UA, init: shell() }]]) {
    const x = await phone({ reduced: true, ...o, api: { groups: GROUPS, ...o.api } }), { p } = x; if (n !== "big words") await fits(p, n + " list");
    if (n === "dark") assert.deepEqual(await p.evaluate(() => [".gf-sidewrap", ".gf-rail"].map((s) => { const c = getComputedStyle(document.querySelector(s)).backgroundColor.match(/\d+/g).map(Number); return c[0] < 80; })), [true, true]);
    await p.tap("#phMenu"); if (n !== "big words") await fits(p, n + " menu"); await p.keyboard.press("Escape"); await p.tap("#phAdd"); await p.waitForSelector(".ph-sheet"); await p.keyboard.press("Escape");
    await p.tap('[data-gl="gloopy-travel"]'); await p.waitForSelector("#cdMini"); if (n !== "big words") await fits(p, n + " chat"); assert.equal(await p.locator("#gfGloopyApp #cdIn").isVisible(), true, n);
    await p.tap("#cdMini"); await p.waitForSelector("#cdPhX"); const b = await p.locator("#cdWebTake").boundingBox(); assert.ok(b.y + b.height <= p.viewportSize().height + 1, n + " Take control is on the screen"); await x.end();
  }
});

test("PV10 a tablet, a computer and the desktop app keep their left side and their bars; a window made wider in the list shows the chat", skip, async () => {
  for (const [width, ua] of [[820, IOS_UA], [1280, ""], [700, "Mozilla/5.0 Chrome/140.0 GoFartherDesktop/1.5.0"]]) {
    const { api } = phoneApi(), x = await site(await browser(), { width, height: 900, ua, api, start: "/", touch: false }), p = x.page;
    assert.deepEqual(await p.evaluate(() => [document.documentElement.classList.contains("ph"), !!document.querySelector("#phTop") && getComputedStyle(document.querySelector("#phTop")).display !== "none", document.querySelector("#gfApp").inert]), [false, false, false], String(width)); await x.ctx.close();
  }
  const x = await phone(); await x.p.setViewportSize({ width: 1100, height: 800 }); await x.p.waitForFunction(() => !document.documentElement.classList.contains("ph") && !document.querySelector("#gfGloopyApp").inert); await x.p.waitForSelector("#gfGloopyApp #cdIn"); assert.equal(await x.p.locator("#phTop").isVisible(), false); await x.end();
});
