// THE PAGE ON A PHONE (2026-12-25; public/phone-view.js, phone-view.css): ready to type first, the one menu with the list in it, the panel from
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
/** Signed in at a phone's width; `menu`: with the menu opened, as its round button does. */
async function phone({ menu = true, start = "/gloopy", api: o = {}, init = "", last = start.startsWith("/gloopy") ? "" : "coder", rows = start.startsWith("/gloopy") ? ".gls-bot.ph-row" : ".gf-item.ph-row", ...rest } = {}) {
  const { api, st } = phoneApi(o), x = await site(await browser(), { width: 393, height: 852, start, api, ready: false, init: init + (last ? ";try{if(!localStorage.getItem('gf_last_place'))localStorage.setItem('gf_last_place','" + last + "')}catch(e){};" : ""), ...rest });
  x.page.setDefaultTimeout(15000); if (rows && menu) { await x.page.tap(".gf-app:not([hidden]) #cdMenu"); await x.page.waitForSelector(rows); await x.page.waitForTimeout(260); }
  const p = x.page, listed = () => p.evaluate(() => window.gfPhoneUI.listOpen());
  return { ...x, p, st, listed, text: (s) => p.locator(s).allInnerTexts().then((l) => l.map((t) => t.replace(/\s+/g, " ").trim())), at: (want) => p.waitForFunction((w) => window.gfPhoneUI.listOpen() === w, want), end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
/** From one place's list to the other's: its tab at the bottom, which is there on the list too. */
const go = async (x, a) => { const { p } = x; await p.tap('.gf-tab[data-agent="' + a + '"]'); await p.waitForSelector('.gf-tab.on[data-agent="' + a + '"]'); await x.at(true); };
/** The pages in the popup of the button with two lines. */
const pages = async (x) => { await x.p.tap("#gfSideBtn"); await x.p.waitForSelector(".ph-pop"); await x.p.waitForTimeout(220); return x.text('.ph-pop [role="menuitem"]'); };
const fits = async (p, what) => { const m = await misfits(p); assert.deepEqual({ wide: m.wide, out: m.out, small: m.small }, { wide: 0, out: [], small: [] }, what); };

test("PV1 the menu: the name and +, the main Mate beside the search, Mates and groups by time with their last words, a dot for what is new, the places' tabs and the profile at the bottom, no page and no account in it; the last place is remembered", skip, async () => {
  const x = await phone({ api: { groups: GROUPS }, init: seen({ "gloopy-inbox": 1, "gloopy-rosa": Date.now(), "gloopy-money": Date.now(), "gloopy-main": Date.now() }) }), { p } = x;
  assert.equal(await p.locator("#phTitle").innerText(), "Mates");
  assert.deepEqual(await x.text(".gls-bot.ph-row b"), ["Travel", "Miami trip", "Rosa", "Inbox", "Money"]); assert.equal(await p.getAttribute("#glsMain", "aria-label"), "Mate"); assert.equal((await x.text(".ph-logo"))[0], "gofarther");
  // (A thin line between two of them, from the names to the end of the times, none over the first. 2026-12-30.)
  const lines = await p.evaluate(() => [...document.querySelectorAll(".gls-bot.ph-row")].map((r) => { const l = getComputedStyle(r, "::before"), b = r.getBoundingClientRect(), n = r.querySelector("b").getBoundingClientRect(), t = r.querySelector("small").getBoundingClientRect(); return l.content === "none" ? null : [l.height, Math.abs(Math.round(b.left + parseFloat(l.left) - n.left)), Math.abs(Math.round(b.right - parseFloat(l.right) - t.right)), getComputedStyle(r).borderRadius]; }));
  assert.equal(lines[0], null); for (const l of lines.slice(1)) assert.deepEqual(l, ["1px", 0, 0, "0px"]);
  assert.match((await x.text('[data-gl="gloopy-travel"]'))[0], /^Travel now Working on it…$/);
  assert.deepEqual(await p.locator(".ph-row:has(.ph-new) b").allInnerTexts(), ["Miami trip", "Inbox"]);
  assert.equal(await p.locator("#phNav, #phMe").count(), 0);
  for (const s of [".gf-nav", ".gls-nv", ".gf-gear", ".gf-colbrand", ".gf-me", ".gf-rec", "#glsNew"]) for (const n of await p.locator(s).all()) assert.equal(await n.isVisible(), false, s);
  const tabs = () => p.evaluate(() => [...document.querySelectorAll(".gf-rail .gf-tab")].filter((t) => t.checkVisibility({ checkVisibilityCSS: true })).map((t) => [t.getAttribute("aria-label"), t.getAttribute("aria-current"), Math.round(t.getBoundingClientRect().height) >= 44]));
  assert.deepEqual(await tabs(), [["Mates", "page", true], ["Coder", null, true], ["Profile", null, true]]); assert.equal(await p.locator(".gf-rail").evaluate((r) => r.inert), false);
  await fits(p, "list");
  // (Clear of the notch and the home bar.)
  const c = await x.ctx.newCDPSession(p); await c.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34, topMax: 59, bottomMax: 34 } }); await p.waitForTimeout(200);
  assert.ok(await p.evaluate(() => document.querySelector(".ph-logo").getBoundingClientRect().top >= 59 && [...document.querySelectorAll(".gf-tab:not([hidden])")].every((t) => t.getBoundingClientRect().bottom <= innerHeight - 24)));
  await c.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, bottom: 0, topMax: 0, bottomMax: 0 } });
  await p.fill(".gls-sr input", "hotel"); await p.waitForFunction(() => document.querySelectorAll(".gls-bot.ph-row").length === 1); await p.fill(".gls-sr input", "");
  await go(x, "coder"); await p.waitForSelector(".gf-item.ph-row"); assert.equal(await p.locator("#phTitle").innerText(), "Coder"); assert.equal(await x.listed(), true);
  await p.goto(new URL("/?again", p.url()).href); await p.waitForSelector("#gfApp .ph-home, #gfApp.ph-home"); assert.equal(await x.listed(), false); await p.tap("#gfApp #cdMenu"); await x.at(true);
  await go(x, "gloopy"); await p.waitForSelector(".gls-bot.ph-row");
  await p.goto(new URL("/", p.url()).href); await p.waitForSelector("#gfGloopyApp #cdIn"); assert.equal(await x.listed(), false);
  await x.end();
});

test("PV1b in a chat with a Mate and in a group the places' tabs stay at the bottom, under the box: to Coder and back, the chat still open; hidden with the keyboard; the last message is never under the box or the tabs, on a small phone too", skip, async () => {
  for (const [width, height] of [[393, 852], [320, 568]]) for (const [id, inside, name] of [["gloopy-inbox", "#gfGloopyApp .cd-ai", "Inbox"], ["group-miami", "#gfGloopyApp .mg-log .cd-ai", "Miami trip"]]) {
    const x = await phone({ api: { groups: GROUPS } }), { p } = x, tag = name + " " + width; await p.setViewportSize({ width, height });
    const row = id === "group-miami" ? '.gls-bot[data-group]' : '[data-gl="' + id + '"]', coder = '.gf-tab[data-agent="coder"]', grp = id === "group-miami", box = grp ? "#mgIn" : "#gfGloopyApp #cdIn", mates = '.gf-tab[data-agent="gloopy"]', title = async () => (await x.text(grp ? ".mg-t b" : "#gfGloopyApp .cd-head .ph-who"))[0];
    await p.tap(row); await x.at(false); await p.waitForSelector(inside); await p.waitForFunction((s) => getComputedStyle(document.querySelector(s)).visibility === "visible", coder); assert.match(await title(), new RegExp("^" + name), tag);
    /** The box over the tabs, both whole in the window; the last message ends over the box once the chat is at its end. */
    const lay = () => p.evaluate((g) => { const l = document.querySelector(g ? "#gfGloopyApp .mg-log" : "#gfGloopyApp #cdLog"), r = (e) => e.getBoundingClientRect(); l.scrollTop = 1e6; const f = r(document.querySelector(g ? ".mg-box" : "#gfGloopyApp #cdForm")), t = [...document.querySelectorAll(".gf-tab[data-agent]")].filter((e) => getComputedStyle(e).visibility === "visible" && r(e).width).map(r), all = [...l.querySelectorAll(".cd-ai, .cd-bubble")].map((e) => r(e).bottom); return { log: r(l).bottom, last: all.length ? Math.max(...all) : 0, top: f.top, form: f.bottom, tab: t.length ? Math.min(...t.map((b) => b.top)) : null, end: t.length ? Math.max(...t.map((b) => b.bottom)) : null, h: innerHeight }; }, grp);
    const long = "One more line of a long answer. ".repeat(60); await p.evaluate(([t, g]) => { const e = document.createElement("div"); e.className = "cd-ai"; e.textContent = t; document.querySelector(g ? "#gfGloopyApp .mg-log" : "#gfGloopyApp #cdLog").lastElementChild.append(e); }, [long, grp]);
    const a = await lay(); assert.ok(a.last > 0 && a.last <= a.top + 1 && a.log <= a.top + 1 && a.form <= a.tab && a.end <= a.h, tag + " " + JSON.stringify(a)); await fits(p, tag);
    // The keyboard: the window gets low while the box is written in. The tabs give way, the box sits right over it; put away, they are back.
    await p.tap(box); await p.setViewportSize({ width, height: height - 290 }); await p.waitForFunction((s) => getComputedStyle(document.querySelector(s)).visibility === "hidden", coder); await p.waitForTimeout(100); const k = await lay(); assert.ok(k.tab === null && k.h - k.form < 24 && k.log <= k.top + 1, tag + " " + JSON.stringify(k));
    await p.evaluate(() => document.activeElement.blur()); await p.setViewportSize({ width, height }); await p.waitForFunction((s) => getComputedStyle(document.querySelector(s)).visibility === "visible", coder);
    assert.equal(await p.getAttribute(mates, "aria-current"), "page"); await p.tap(coder); await p.waitForSelector("#gfApp .ph-home, #gfApp.ph-home, #gfApp #cdForm"); await p.waitForSelector("#gfGloopyApp", { state: "hidden" }); /* (it fades for a moment: phone-motion.js) */ assert.equal(await x.listed(), false);
    await p.tap(mates); await p.waitForSelector(inside); assert.match(await title(), new RegExp("^" + name), tag + ": the chat is still open"); assert.equal(await x.listed(), false);
    await x.end();
  }
});

test("PV2 the pages: in the popup of the two lines, Mate's three and Coder's own; a page closes back to the list, by its button and by Back; Escape, a tap beside it and Back close the popup alone", skip, async () => {
  const x = await phone({ ua: ANDROID_UA, init: shell() }), { p } = x, gone = async (how) => { assert.equal(await p.locator(".ph-pop").count(), 0, how); assert.equal(await x.listed(), true, how); assert.equal(await p.getAttribute("#gfSideBtn", "aria-expanded"), null, how); };
  assert.equal(await p.getAttribute("#gfSideBtn", "aria-label"), "Pages");
  assert.deepEqual(await pages(x), ["Schedule", "Plugins", "Permissions", "Vault", "Storage"]); assert.equal(await p.getAttribute("#gfSideBtn", "aria-expanded"), "true");
  const look = await p.evaluate(() => { const c = getComputedStyle(document.querySelector(".ph-pop")), r = document.querySelector('.ph-pop [role="menuitem"]'), k = getComputedStyle(r); return [c.borderRadius, k.fontSize, k.fontWeight, Math.round(r.getBoundingClientRect().height), k.borderBottomWidth]; }); assert.deepEqual(look, ["36px", "18px", "400", 44, "0px"]); await fits(p, "popup");
  await p.keyboard.press("ArrowDown"); await p.keyboard.press("End"); assert.equal(await p.evaluate(() => document.activeElement.textContent.trim()), "Storage");
  await p.keyboard.press("Escape"); await gone("Escape"); assert.equal(await p.evaluate(() => document.activeElement.id), "gfSideBtn");
  await pages(x); await p.touchscreen.tap(200, 640); await gone("beside it");
  await pages(x); await p.goBack().catch(() => {}); await p.waitForTimeout(250); await gone("the browser's Back");
  await pages(x); await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); await gone("the phone's Back"); assert.equal(await p.evaluate(() => window.__native.of("App.minimizeApp").length), 0);
  for (const to of ["Schedule", "Permissions", "Plugins", "Vault", "Storage"]) for (const how of ["button", "back"]) { await pages(x); await p.tap('.ph-pop >> text="' + to + '"'); await p.waitForSelector(".cd-page"); await x.at(false); assert.equal(await p.isVisible('.gf-tab[data-agent="coder"]'), true, "the tabs stay"); await fits(p, to); if (how === "back") await p.goBack(); else await p.tap(".cd-page-back"); await x.at(true); await p.waitForFunction(() => !document.querySelector(".cd-page")); }
  await go(x, "coder"); await p.waitForSelector(".gf-item.ph-row"); assert.deepEqual(await pages(x), ["Pages", "Schedule", "Plugins", "Memory", "Permissions"]);
  await p.tap('.ph-pop >> text="Pages"'); await p.waitForSelector(".cd-page"); await fits(p, "pages"); await p.goBack(); await x.at(true); await p.waitForFunction(() => !document.querySelector(".cd-page"));
  await x.end();
});

test("PV3 +: in Mate a panel with New Mate and New group, the same before there is a group; a group opens over the list and its arrow leads back, with nothing new for what was read; in Coder a new chat", skip, async () => {
  const x = await phone({ api: { groups: GROUPS } }), { p } = x;
  await p.tap("#phAdd"); assert.deepEqual(await x.text(".mg-new b"), ["New Mate", "New group"]); assert.equal(new Set(await p.$$eval(".mg-new b", (l) => l.map((e) => Math.round(e.getBoundingClientRect().left)))).size, 1, "the words line up");
  await p.touchscreen.tap(200, 500); assert.equal(await p.locator(".mg-new").count(), 0);
  await p.tap("#phAdd"); await p.tap('[data-new="group"]'); await p.waitForSelector(".mg-form .mg-pick"); await p.tap(".gls-x");
  await p.tap('[data-gl="group-0123456789ab"]'); await x.at(false); await p.waitForFunction(() => /I found a hotel/.test((document.querySelector(".mg") || {}).innerText || "")); await fits(p, "a group");
  await p.tap(".mg-back"); await x.at(true); assert.equal(await p.locator('[data-gl="group-0123456789ab"] .ph-new').count(), 0); await p.tap('[data-gl="group-0123456789ab"]'); await x.at(false); await p.goBack(); await x.at(true);
  await p.tap('[data-gl="gloopy-inbox"]'); await x.at(false); await p.waitForSelector(".mg", { state: "detached" }); await p.tap("#gfGloopyApp #cdMenu"); await x.at(true);
  await p.tap("#phAdd"); await p.tap('[data-new="mate"]'); await p.waitForSelector("#glsName"); await x.end();
  const y = await phone(); await y.p.tap("#phAdd"); assert.deepEqual(await y.text(".mg-new b"), ["New Mate", "New group"]); await y.end();
  const z = await phone({ start: "/" }); await z.p.tap("#phAdd"); await z.at(false); await z.p.waitForSelector("#gfApp .cd-title-bar"); assert.equal(await z.p.locator("#gfApp .cd-title-bar").innerText(), "New chat"); await z.p.tap("#gfApp #cdMenu"); await z.at(true); await z.end();
});

test("PV4 a chat: the arrow, its figure, name and state, three dots, the places' tabs at the bottom; the arrow, Back and the app's own back all lead to the menu, which has nothing new for what was read; from the menu over a running chat the app's own back leaves the app", skip, async () => {
  const x = await phone({ start: "/gloopy", ua: ANDROID_UA, init: shell() + ";" + seen({ "gloopy-inbox": 1 }) }), { p } = x;
  assert.equal(await p.locator('[data-gl="gloopy-inbox"] .ph-new').count(), 1);
  const open = async () => { await p.tap('[data-gl="gloopy-inbox"]'); await x.at(false); await p.waitForFunction(() => /Inbox/.test((document.querySelector("#gfGloopyApp .ph-who") || {}).innerText || "")); };
  await open(); assert.match((await x.text("#gfGloopyApp .cd-head .ph-who"))[0], /^Inbox Ready$/); await p.waitForFunction(() => getComputedStyle(document.querySelector(".gf-tab[data-agent]")).visibility === "visible"); await fits(p, "chat");
  await p.tap("#gfGloopyApp #cdMenu"); await x.at(true); assert.equal(await p.locator('[data-gl="gloopy-inbox"] .ph-new').count(), 0);
  await open(); await p.goBack(); await x.at(true);
  await open(); await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); await x.at(true); await p.waitForTimeout(300);
  assert.equal((await p.evaluate(() => window.__native.of("App.minimizeApp"))).length, 0); await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); await p.waitForFunction(() => window.__native.of("App.minimizeApp").length === 1);
  await open(); assert.equal(await p.locator("#gfGloopyApp #cdPhMore").count(), 0); assert.equal(await p.getAttribute("#gfGloopyApp #cdPc", "aria-label"), "Inbox’s computer: off"); await p.tap("#gfGloopyApp #cdPc"); await p.waitForSelector(".ph-win");
  await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); assert.equal(await p.locator(".ph-win").count(), 0); assert.equal(await x.listed(), false);
  await x.end();
});

test("PV5 the live picture: small at the top while it uses its computer, single looks a few seconds apart and never the stream; none on the list, with the page hidden or once the job ends", skip, async () => {
  const x = await phone(), { p, st } = x;
  // (The latest chat, Travel, opened by itself: another one first.)
  await p.tap('[data-gl="gloopy-money"]'); await x.at(false); await p.tap("#gfGloopyApp #cdMenu"); await x.at(true); await p.waitForTimeout(300); st.looks.length = 0; await p.waitForTimeout(3200); assert.equal(st.looks.length, 0, "no look from the list");
  await p.tap('[data-gl="gloopy-travel"]'); await p.waitForSelector("#cdMini"); const h = await p.evaluate(() => [document.querySelector("#cdMini").getBoundingClientRect().height, document.querySelector(".ph-scr")]); assert.deepEqual(h, [42, null]);
  await p.waitForTimeout(6500); const gaps = st.looks.slice(1).map((l, i) => l.at - st.looks[i].at); assert.ok(st.looks.length >= 2 && gaps.every((g) => g >= 2300), "looks " + gaps); assert.ok(st.looks.every((l) => !l.stream));
  const still = async (why) => { await p.waitForTimeout(400); const n = st.looks.length; await p.waitForTimeout(3200); assert.equal(st.looks.length, n, why); };
  await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); }); await still("hidden");
  await p.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); }); await p.waitForSelector("#cdMini");
  await p.tap("#gfGloopyApp #cdMenu"); await x.at(true); await still("on the list");
  await p.tap('[data-gl="gloopy-travel"]'); await p.waitForSelector("#cdMini"); st.running = false; await p.waitForSelector("#cdMini", { state: "detached", timeout: 20000 }); await still("the job has ended"); await x.end();
});

test("PV6 tapped, it opens as a window: whose computer, Live, the address, Take control; _ goes back to the small one, Back too, ✕ ends the job; taking control fills the screen", skip, async () => {
  const x = await phone({ ua: ANDROID_UA, init: shell() }), { p, st } = x;
  await p.tap('[data-gl="gloopy-travel"]'); await p.tap("#cdMini"); await p.waitForSelector(".ph-win .is-on");
  assert.match((await x.text(".ph-win-top"))[0], /^Travel’s computer Live$/); assert.equal(await p.locator(".ph-win-a").innerText(), "flights.example"); assert.deepEqual(await x.text(".ph-win-bar button"), ["Take control"]); assert.equal(await p.locator("#gfGloopyApp #cdIn").isVisible(), true); await fits(p, "window");
  await p.tap("#cdPcMin"); await p.waitForSelector("#cdMini"); await p.tap("#cdMini"); await p.waitForSelector("#cdPcMin"); await p.evaluate(() => window.__native.fire("App", "backButton", {})); await p.waitForSelector("#cdMini"); assert.equal(await x.listed(), false);
  await p.tap("#cdMini"); await p.tap("#cdPcOff"); await p.waitForFunction(() => !document.querySelector(".ph-win, .ph-mini") && !document.querySelector("#cdPc.is-on")); for (let i = 0; i < 40 && st.running; i++) await p.waitForTimeout(50); assert.equal(st.running, false); assert.equal(x.posts.filter((q) => /\/stop$/.test(q[0])).length, 1); await x.end();
  // (taking control stops the job first, as on every width; handing it back leads to the chat)
  const y = await phone(); await y.p.tap('[data-gl="gloopy-travel"]'); await y.p.tap("#cdMini"); await y.p.tap("#cdWebTake"); await y.p.waitForSelector("#cdWebGive"); assert.equal(y.st.control, true); assert.equal(y.st.running, false); assert.equal(await y.p.locator(".ph-cap").innerText(), "");
  await y.p.tap("#cdWebGive"); await y.p.waitForFunction(() => !document.querySelector(".ph-scr, .ph-win")); assert.equal(y.st.control, false); await y.end();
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
    await p.tap('[data-gl="gloopy-travel"]'); await p.tap("#cdMini"); await p.waitForSelector("#cdPcMin"); looks = 0;
    await p.waitForFunction(() => document.querySelector(".ph-win img")); await p.waitForTimeout(2600);
    if (flows) { assert.ok(streams >= 3, "streams " + streams); assert.equal(looks, 0, "no looks beside the stream"); } else { assert.equal(streams, 1, "asked once"); assert.ok(looks >= 1, "looks after that"); }
    await p.tap("#cdPcMin"); await x.end();
  }
});

test("PV7 Coder's list looks as the Mates' does: a small cloud, title and time, what it does or its project, a line between, the pinned ones first with a pin; held, a chat has its menu, and deleting or renaming it stays on the list", skip, async () => {
  let chats = CHATS().map((c) => (c.id === "c4" ? { ...c, waiting: true } : c)); const x = await phone({ start: "/", api: { chats: () => chats, answer: (k) => { if (k === "DELETE /projects/c5") { chats = chats.filter((c) => c.id !== "c5"); return { ok: true }; } } } }), { p } = x;
  await p.waitForFunction(() => /Working on it/.test(document.querySelector('[data-chat="c1"]').innerText));
  assert.match((await x.text('.gf-item[data-chat="c1"]'))[0], /^Fix the login page now Working on it…$/); assert.match((await x.text('.gf-item[data-chat="c3"]'))[0], / portfolio$/); assert.match((await x.text('.gf-item[data-chat="c4"]'))[0], / Waiting for you$/); assert.equal(await p.locator('.gf-item .ph-new').count(), 1, "a dot for the one that waits");
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".gf-item.ph-row")].map((r) => [r.dataset.chat, r.querySelector(".ph-ci svg") && r.querySelector(".ph-ci").getAttribute("aria-label"), getComputedStyle(r, "::before").content !== "none"])), ["c1", "c2", "c3", "c4", "c5"].map((id, i) => [id, "Cloud chat", i > 0])); await fits(p, "coder");
  const box = (s) => p.evaluate((q) => { const e = document.querySelector(q), b = e.getBoundingClientRect(), c = getComputedStyle(e); return [Math.round(b.top), Math.round(b.height), c.borderRadius, c.backgroundColor, c.boxShadow]; }, s), mine = await box("#cdRecentsSearch");
  await go(x, "gloopy"); await p.waitForSelector("#glsFind label"); assert.deepEqual(mine, await box("#glsFind label"), "the same search box at the same height"); await go(x, "coder"); await p.waitForSelector(".gf-item.ph-row");
  const hold = (id) => p.evaluate(async (i) => { const r = document.querySelector('.gf-item[data-chat="' + i + '"]'), t = new Touch({ identifier: 1, target: r, clientX: 100, clientY: 200 }); r.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t], changedTouches: [t] })); await new Promise((d) => setTimeout(d, 700)); r.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t] })); }, id);
  await hold("c2"); assert.ok((await x.text(".ph-sheet b")).join().startsWith("Rename,Pin")); await p.tap('.ph-sheet button >> text="Pin"'); await p.waitForFunction(() => { const r = document.querySelector(".gf-item.ph-row"); return r.dataset.chat === "c2" && !!r.querySelector('.ph-pin[aria-label="Pinned"]'); }); assert.equal(await x.listed(), true);
  await hold("c2"); await p.tap('.ph-sheet button >> text="Rename"'); await p.waitForSelector("#cdSideRenameIn"); assert.equal(await x.listed(), true); await p.keyboard.press("Escape");
  await hold("c5"); await p.tap('.ph-sheet button >> text="Delete"'); await p.waitForTimeout(500); const yes = p.locator('[role="dialog"] button:visible, [role="alertdialog"] button:visible').filter({ hasText: /^Delete$/ }); if (await yes.count()) await yes.first().tap();
  await p.waitForSelector('.gf-item[data-chat="c5"]', { state: "detached" }); await p.waitForTimeout(400); assert.equal(await x.listed(), true);
  await p.tap('.gf-item[data-chat="c3"]'); await x.at(false); await p.waitForFunction(() => /contact form/.test((document.querySelector("#gfApp .ph-who") || {}).innerText || "")); await p.tap("#gfApp #cdPhMore"); assert.deepEqual((await x.text(".ph-sheet b")).slice(0, 8), ["See changes", "Files", "Terminal", "Preview", "Browser", "Share", "Rename", "Pin"]);
  await x.end();
});

test("PV8 a link or a notice opens its chat, and its arrow then leads to the menu; loaded again in a chat, the chat stays", skip, async () => {
  const x = await phone({ start: "/?chat=c3", rows: "" }), { p } = x; await p.waitForFunction(() => /contact form/.test((document.querySelector("#gfApp .ph-who") || {}).innerText || "")); assert.equal(await x.listed(), false); await p.tap("#gfApp #cdMenu"); await x.at(true); await p.waitForSelector(".gf-item.ph-row"); await x.end();
  const y = await phone({ start: "/schedule", rows: "" }); await y.p.waitForSelector(".cd-page"); assert.equal(await y.listed(), false); await y.p.tap(".cd-page-back"); await y.p.waitForFunction(() => !window.CoderPage.cur); assert.equal(await y.listed(), false, "opened by itself: under it is the empty home"); await y.end();
});

test("PV9 empty, still loading, failed and offline say so in the list; small phone, big words, sideways and dark fit; nothing shines white in the dark", skip, async () => {
  const e = await phone({ start: "/", rows: ".gf-recents .gf-none", api: { chats: () => [] } }); await e.p.waitForFunction(() => /No chats yet/.test(document.querySelector(".gf-recents").innerText)); assert.match((await e.text(".gf-recents"))[0], /Press \+ to start one\./); await e.end();
  let down = true; const f = await phone({ rows: ".gls-none", api: { answer: (k) => (down && /^GET \/gloopy/.test(k) ? "offline" : undefined) } }); await f.p.waitForSelector("#phRetry"); await f.p.waitForTimeout(260); await fits(f.p, "offline"); down = false; await f.p.tap("#phRetry"); await f.p.waitForSelector(".gls-bot.ph-row"); assert.equal(await f.listed(), true); await f.end();
  for (const [n, o] of [["small", { width: 320, height: 568 }], ["big words", { width: 360, height: 740, init: "document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.zoom=1.3});" }], ["sideways", { width: 740, height: 360 }], ["dark", { dark: true, ua: IOS_UA, init: shell() }]]) {
    const x = await phone({ reduced: true, ...o, api: { groups: GROUPS, ...o.api } }), { p } = x; if (n !== "big words") await fits(p, n + " list");
    if (n === "dark") assert.deepEqual(await p.evaluate(() => [".gf-sidewrap", ".gf-tab.on", "#gfGloopyApp"].map((s) => { const c = getComputedStyle(document.querySelector(s)).backgroundColor.match(/\d+/g).map(Number); return c[0] < 80; })), [true, true, true]);
    await p.tap('[data-gl="gloopy-inbox"]'); await x.at(false); await p.waitForTimeout(260); if (n !== "big words") await fits(p, n + " Inbox"); await p.tap("#gfGloopyApp #cdMenu"); await x.at(true); await p.waitForTimeout(260); await p.tap("#phAdd"); await p.waitForSelector(".mg-new"); await p.keyboard.press("Escape");
    await p.tap('[data-gl="gloopy-travel"]'); await p.waitForSelector("#cdMini"); if (n !== "big words") await fits(p, n + " chat"); assert.equal(await p.locator("#gfGloopyApp #cdIn").isVisible(), true, n);
    await p.tap("#cdMini"); await p.waitForSelector("#cdPcMin"); const b = await p.locator("#cdWebTake").boundingBox(); assert.ok(b.y + b.height <= p.viewportSize().height + 1, n + " Take control is on the screen"); await x.end();
  }
});

test("PV10 a tablet, a computer and the desktop app keep their left side and their bars; a window made wider in the menu shows the chat", skip, async () => {
  for (const [width, ua] of [[820, IOS_UA], [1280, ""], [700, "Mozilla/5.0 Chrome/140.0 GoFartherDesktop/1.5.0"]]) {
    const { api } = phoneApi(), x = await site(await browser(), { width, height: 900, ua, api, start: "/", touch: false, init: "try{localStorage.setItem('gf_last_place','coder')}catch(e){}" }), p = x.page;
    assert.deepEqual(await p.evaluate(() => [document.documentElement.classList.contains("ph"), ["#phTitle", "#phAdd", "#gfTabYou", "#phYou"].some((s) => document.querySelector(s) && getComputedStyle(document.querySelector(s)).display !== "none"), document.querySelector("#gfApp").inert]), [false, false, false], String(width)); await x.ctx.close();
  }
  const x = await phone(); await x.p.setViewportSize({ width: 1100, height: 800 }); await x.p.waitForFunction(() => !document.documentElement.classList.contains("ph") && !document.querySelector("#gfGloopyApp").inert); await x.p.waitForSelector("#gfGloopyApp #cdIn"); assert.equal(await x.p.locator("#phTitle").isVisible(), false); assert.equal(await x.p.evaluate(() => document.querySelector(".gf-rail").previousElementSibling.className), "gf-sidetop", "the tabs are back in the side menu"); await x.end();
});
