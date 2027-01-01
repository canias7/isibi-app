// THE LAST CARDS THAT LOOKED DIFFERENT (2026-12-31): a Mate's sign-in, code, saved login, security key, changed password, step for the person and card to pay
// with; a phone app's photo and what waited while it was away; an app's page to open; and the hard words that were left. Each beside the gray ask card or the
// other side's, row by row: places, sizes, letters and colours; on a computer, a phone and in the dark. In Chromium with a stand-in server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { openChat } from "./fixtures/phone-chat.mjs";
import { chatOf, MATE, T } from "./fixtures/ask-cards.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
import { shell, IOS_UA } from "./fixtures/phone-shell.mjs";
import { ask as phoneAsk, phonePlugin, phoneServer } from "./fixtures/phone-tools.mjs";

const NEED = process.env.CODER_TESTS_NEED_BROWSER, skip = chromium ? false : NEED ? false : "no browser here";
let b; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const SITE = (o = {}) => ({ width: 1180, height: 800, touch: false, ua: undefined, ...o }), WHERE = [["computer", SITE()], ["phone", {}], ["dark", SITE({ dark: true })], ["phone, dark", { dark: true }], ["small", { width: 320, height: 568 }]];
const CARD = ".gf-askc", IN = ".gf-askc-ic, .gf-askc-q, .gf-askc-l, .gf-askc-in, .cd-el-l, .cd-el-in, .cd-sign-save, .cd-pay-opt, button:not([hidden]):not(.cd-secret-eye)";
/** Each thing in the last card: what it is, its words, where it starts in the card, its size, its letters, colours and corners. */
const rows = (c, sel = CARD, inner = IN) => c.p.evaluate(([sel, inner]) => {
  const k = [...document.querySelectorAll(sel)].pop(), o = k.getBoundingClientRect();
  return [k, ...k.querySelectorAll(inner)].filter((e) => e.getClientRects().length).map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return { cls: (/gf-askc-(?:ic|q|l|in|no|yes|n)\b|cd-el-(?:l|in)\b|cd-sign-save|cd-pay-opt/.exec(e.className) || ["card"])[0], says: e === k ? "" : (e.innerText || e.placeholder || "").trim(), x: e === k ? 0 : Math.round(r.left - o.left), y: e === k ? 0 : Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height), off: !!e.disabled, look: [s.fontSize, s.fontWeight, s.fontFamily.split(",")[0], s.color, s.backgroundColor, s.borderRadius, s.borderTopWidth, s.boxShadow].join(" | "), in: r.right <= innerWidth && r.left >= 0 && (e.tagName === "BUTTON" || e.tagName === "INPUT" || e.tagName === "A" || e.scrollWidth <= e.clientWidth + 1) }; });
}, [c.A + sel, inner]);
const show = (who, says, e, site = SITE(), o = {}) => { const c0 = chatOf(who, says, structuredClone(e)); return openChat(b, who, c0.events, { ...c0.o, site, ...o }); };
const say = (l, cls) => l.filter((r) => r.cls === cls).map((r) => r.says), of = (l, cls) => l.filter((r) => r.cls === cls);
const at = (o) => ({ at: T + 3000, ...o }), S1 = "hotel.example.com";
const EVENTS = {
  code: at({ type: "approval", id: "a1", kind: "tool", cat: "login", step: "Read the code", url: "", site: S1, card: { kind: "codes", title: "Get the code from your email?", at: "From " + S1, lines: ["I only read that one email."], yes: "Allow", no: "Not now" } }),
  signin: at({ type: "signin", id: "s1", site: S1, user: "Email", reason: "To see your booking." }),
  saved: at({ type: "signin", id: "s2", site: S1, one: true, user: "Email", saved: [{ id: "l1", site: S1, username: "ana@example.com" }] }),
  enter: at({ type: "signin", id: "s3", site: S1, code: true, reason: "To see your booking." }),
  key: at({ type: "key", id: "y1", site: "github.com", origin: "https://github.com", request: {} }),
  hand: at({ type: "handoff", id: "h1", site: S1, task: "Tick “I am not a robot”" }),
  password: at({ type: "password", id: "pw1", site: S1, username: "ana@example.com" }),
  pay: at({ type: "pay", id: "py1", site: "bluehillcoffee.com", total: "$31.00", fields: ["number", "exp", "cvc", "name", "postal"], reason: "House blend coffee" }),
};
/** What each says: its question, its quiet lines, its buttons (the white one, the black one, the quiet one under them). */
const SAYS = {
  code: ["Get the code from your email?", ["From " + S1, "I only read that one email."], ["Not now"], ["Allow"], []],
  signin: ["Sign in to " + S1, ["To see your booking.", "What you type goes straight into Travel’s browser on " + S1 + ". Travel never sees it, and it’s saved to your Vault unless you turn that off below."], ["Not now"], ["Sign in"], ["Take over"]],
  saved: ["Sign in to " + S1 + "?", ["As ana@example.com", "With the login you saved. I never see the password."], ["Don’t sign in"], ["Allow"], []],
  enter: ["Enter the code for " + S1, ["To see your booking.", "Type the code " + S1 + " sent you (by text message, email or an app). It goes straight into Travel’s browser. Travel never sees it."], ["Not now"], ["Enter code"], ["Take over"]],
  key: ["Use your security key for github.com?", ["github.com asks for one to sign Travel in.", "Your key works in the Go Farther app on your Mac or Windows computer. Plug it in and open this chat there."], ["Not now"], [], []],
  hand: ["Do this step for me?", ["On " + S1, "Tick “I am not a robot”. Then I’ll go on."], ["Not now"], ["Open the browser"], []],
  password: ["Password changed", ["On " + S1 + ", for ana@example.com"], ["Copy"], ["Show password"], []],
  pay: ["Pay $31.00 on bluehillcoffee.com", ["House blend coffee", "Your card goes straight into the payment form in Travel’s browser on bluehillcoffee.com. Travel never sees it. Nothing is paid until Travel places the order."], ["Not now"], ["Fill in card"], []],
};

test("MA1 a Mate's sign-in, code, saved login, security key, step for the person, changed password and card to pay with (19, 33 to 38, 42) are the gray ask card: the small icon and the question on one row, quiet lines, the white button left and the black one right; everywhere", { skip, timeout: 280e3 }, async () => {
  const like = structuredClone(MATE.find((x) => x[0] === "post")[2]);
  for (const [where, site] of WHERE) {
    let c = await show("mate", "It’s ready.", like, site); const ask = await rows(c); await c.end(); const [no0] = of(ask, "gf-askc-no"), [yes0] = of(ask, "gf-askc-yes");
    for (const [k, [q, lines, no, yes, more]] of Object.entries(SAYS)) {
      c = await show("mate", "It’s ready.", EVENTS[k], site); const l = await rows(c), on = where + ", " + k; assert.equal(await c.p.locator(c.A + ".cd-secret").count(), 0, on); assert.doesNotMatch(await c.p.innerText(c.A + CARD), /Needs you/, on); await c.end();
      assert.ok(l.every((r) => r.in), on + ": nothing cut off"); assert.deepEqual([say(l, "gf-askc-q"), say(l, "gf-askc-l"), say(l, "gf-askc-no"), say(l, "gf-askc-yes"), say(l, "gf-askc-n")], [[q], lines, no, yes, more], on);
      const same = (cls, f = (r) => [r.x, r.look]) => { const [r] = of(l, cls), [a] = of(ask, cls); if (r) assert.deepEqual(f(r), f(a), on + ": " + cls); };
      same("card", (r) => [r.w, r.look]); same("gf-askc-ic", (r) => [r.x, r.y, r.w, r.h, r.look]); same("gf-askc-q", (r) => [r.x, r.y, r.look]); same("gf-askc-l");
      const [n] = of(l, "gf-askc-no"), [y] = of(l, "gf-askc-yes"), [m] = of(l, "gf-askc-n");
      const inside = l[0].w - 28; assert.deepEqual([n.x, n.h, n.look], [no0.x, no0.h, no0.look], on);
      // (Side by side, or, where the words don't fit, one under the other: always the whole row.)
      if (y) assert.deepEqual([y.h, y.look], [yes0.h, yes0.look], on); assert.ok(!y ? n.w === inside : n.y === y.y ? n.w + y.w + 8 === inside && y.x === n.x + n.w + 8 : where === "small" && n.w === inside && y.w === inside && y.y > n.y, on + ": the buttons fill the row, the black one last");
      if (m) { const [n0] = of(ask, "gf-askc-n"); assert.deepEqual([m.look, m.h, m.y - n.y], [n0.look, n0.h, n0.y - no0.y], on + ": the quiet one"); assert.ok(Math.abs(m.x + m.w / 2 - l[0].w / 2) <= 1, on); }
      // Fields: a label and its field from one edge, as wide as the card's inside; two share a row.
      for (const r of [...of(l, "cd-el-l"), ...of(l, "cd-el-in"), ...of(l, "cd-sign-save")]) if (!/^(Security code|CVC)$/.test(r.says)) assert.equal(r.x, 14, on + ": " + r.says);
      assert.equal(new Set(of(l, "cd-el-in").map((r) => r.look + r.h)).size <= 1, true, on);
    }
  }
});

test("MA2 every field of the card to pay with stays (42), a saved one to pick from too; and a key's field and a sign-in's look the same", { skip, timeout: 240e3 }, async () => {
  for (const site of [SITE(), {}]) {
    let c = await show("mate", "It’s ready.", EVENTS.pay, site), l = await rows(c); assert.deepEqual(say(l, "cd-el-l"), ["Card number", "Expiry date", "Security code", "Name on card", "Billing postal code"]); assert.deepEqual(say(l, "cd-sign-save"), ["Save to your Vault, so next time Travel fills it in without asking you"]); await c.end(); const f = of(l, "cd-el-in")[0];
    c = await openChat(b, "mate", [{ type: "user", text: "Print it", at: T }, { type: "secret", id: "k1", host: "api.post.example", name: "Post", kind: "bearer", reason: "To print it." }, { type: "done", text: "", at: T + 2000 }], { site }); l = await rows(c, ".cd-secret-key"); const k = of(l, "cd-el-in")[0]; assert.deepEqual([f.x, f.w, f.h, f.look], [k.x, k.w, k.h, k.look]); await c.end();
  }
  const card = (id, o) => ({ id, brand: "Visa", last4: "4242", month: 9, year: 2031, ...o }), api = (k) => (/^GET .*\/cards/.test(k) ? { cards: [card("v1", { default: true, nickname: "Mine", code: true }), card("v2", { brand: "Mastercard", last4: "5100" })] } : undefined);
  const c = await show("mate", "It’s ready.", EVENTS.pay, SITE(), { api }); await c.p.evaluate((l) => { const S = window.GloopyView._state; S.cards = l; return window.GloopyView.give("gloopy-travel", {}); }, api("GET /cards").cards); await c.p.waitForSelector(c.A + ".cd-pay-opt");
  let l = await rows(c); assert.deepEqual(say(l, "cd-pay-opt").map((t) => t.replace(/\s+/g, " ")), ["Mine · Visa ending 4242 Default 09/31", "Mastercard ending 5100 09/31", "Another card"]); assert.ok(of(l, "cd-pay-opt").every((r) => r.x === 14 && r.in)); assert.equal(of(l, "cd-el-in").length, 0); assert.ok(say(l, "gf-askc-l").includes("Its security code is in your Vault."));
  await c.p.click(c.A + ".cd-pay-opt >> nth=1"); await c.p.waitForSelector(c.A + "#cdPayCvc"); assert.equal(await c.p.locator(c.A + "#cdPayNumber").count(), 0); await c.p.click(c.A + ".cd-pay-opt >> nth=2"); await c.p.waitForSelector(c.A + "#cdPayNumber"); l = await rows(c); assert.equal(of(l, "cd-el-in").length, 5); await c.end();
});

test("MA3 each button does what it did: what is sent, Take over, the eye, a code that is not there yet, a card that was cut short; and nothing typed stays in the page", { skip, timeout: 280e3 }, async () => {
  const go = async (k, f, over = {}) => { const c = await show("mate", "It’s ready.", { ...EVENTS[k], ...over }), { p, A } = c; await f(p, (q) => A + CARD + " " + q, c); await p.waitForTimeout(300); const sent = c.st.sent.filter(([x]) => /\/(signin|key|card|handoff|approve)$/.test(x)).map(([x, y]) => { const { go: _g, ...o } = y || {}; return [x.split("/").pop(), o]; }); const html = await p.evaluate(() => document.documentElement.outerHTML + [...document.querySelectorAll("input")].map((i) => i.value).join("|")); c.errors.length = 0; await c.end(); const kept = /.{0,80}(?:Made-Up-1|4242 ?4242 ?4242 ?4242|903311).{0,40}/.exec(html); assert.equal(kept && kept[0], null, k); return sent; };
  assert.deepEqual(await go("signin", async (p, q) => { assert.equal(await p.isDisabled(q("[data-signin]")), true); await p.fill(q("#cdSignUser"), "ana@example.com"); await p.fill(q("#cdSignPass"), "Made-Up-1"); const hid = () => p.locator(q("#cdSignPass")).evaluate((e) => e.type === "password" || e.classList.contains("is-masked")); assert.equal(await hid(), true); await p.click(q("[data-eye]")); assert.equal(await hid(), false); await p.click(q("[data-eye]")); assert.equal(await hid(), true); await p.click(q("button:text-is('Sign in')")); }), [["signin", { id: "s1", username: "ana@example.com", password: "Made-Up-1", save: true }]]);
  assert.deepEqual(await go("signin", async (p, q) => { await p.fill(q("#cdSignUser"), "ana"); await p.fill(q("#cdSignPass"), "Made-Up-1"); await p.uncheck(q("#cdSignSave")); await p.click(q("button:text-is('Sign in')")); }), [["signin", { id: "s1", username: "ana", password: "Made-Up-1", save: false }]]);
  assert.deepEqual(await go("signin", (p, q) => p.click(q("button:text-is('Not now')"))), [["signin", { id: "s1", skip: true }]]);
  assert.deepEqual(await go("signin", async (p, q) => { assert.equal(await p.locator(q(".cd-sign-saved")).count(), 2); assert.match(await p.innerText(q("")), /Use your saved login · Mine \(ana@example\.com\)\s+The old one\s+Use your saved login · sam@example\.com\s+Or type it:\s+Email/); await p.click(q(".cd-sign-saved >> nth=1")); }, { saved: [{ id: "l1", site: S1, username: "ana@example.com", nickname: "Mine", hint: "The old one" }, { id: "l2", site: S1, username: "sam@example.com" }] }), [["signin", { id: "s1", useSaved: true, login: "l2" }]]);
  assert.deepEqual(await go("saved", (p, q) => p.click(q("button:text-is('Allow')"))), [["signin", { id: "s2", useSaved: true, login: "l1" }]]);
  assert.deepEqual(await go("enter", async (p, q) => { assert.equal(await p.isDisabled(q("[data-signin-code]")), true); await p.fill(q("#cdSignCode"), "903311"); await p.click(q("button:text-is('Enter code')")); }), [["signin", { id: "s3", code: "903311" }]]);
  assert.deepEqual(await go("key", (p, q) => p.click(q("button:text-is('Not now')"))), [["key", { id: "y1", skip: true }]]);
  assert.deepEqual(await go("hand", (p, q) => p.click(q("button:text-is('Not now')"))), [["handoff", { id: "h1", skip: true }]]);
  assert.deepEqual(await go("code", (p, q) => p.click(q("button:text-is('Allow')"))), [["approve", { id: "a1", decision: "once" }]]);
  const paid = await go("pay", async (p, q) => { await p.fill(q("#cdPayNumber"), "4242 4242 4242 4242"); await p.fill(q("#cdPayExp"), "09 / 31"); await p.fill(q("#cdPayCvc"), "123"); await p.fill(q("#cdPayName"), "Ana"); await p.fill(q("#cdPayPostal"), "10001"); await p.click(q("button:text-is('Fill in card')")); }); assert.deepEqual(paid, [["card", { id: "py1", number: "4242 4242 4242 4242", expiry: "09 / 31", cvc: "123", name: "Ana", postal: "10001", save: true }]]);
  // With its first box empty nothing goes, and that box says so.
  assert.deepEqual(await go("signin", async (p, q) => { await p.fill(q("#cdSignPass"), "x"); const s = () => p.locator(q("#cdSignUser")).evaluate((e) => getComputedStyle(e).boxShadow), was = await s(); await p.click(q("button:text-is('Sign in')")); assert.equal(await p.getAttribute(q("#cdSignUser"), "aria-invalid"), "true"); await p.locator(q("#cdSignPass")).focus(); assert.notEqual(await s(), was); }), []);
  // Take over opens the Mate's own browser, from both.
  for (const k of ["signin", "enter"]) await go(k, async (p, q, c) => { await p.click(q("button:text-is('Take over')")); await p.waitForFunction((id) => window.GloopyView._state.signTake === id, EVENTS[k].id); await c.p.waitForTimeout(200); });
});

test("MA4 a security key in the desktop app has its yes; a page that may be a fake says so; one that ended says how; and a sign-in asked by an older cloud computer is the same card", { skip, timeout: 240e3 }, async () => {
  const g = gloopys(), G = "gloopy-chat-travel000001", ch = g.chats.find((x) => x.id === G); g.events[G] = [{ type: "user", text: "Look", at: T }, EVENTS.key]; Object.assign(ch, { pending: { id: "y1" }, waiting: "key", name: "Travel" });
  const x = await oneSite(b, { dark: false, gloopy: {}, init: "window.gofartherDesktop.securityKey = { get: async (o) => { window.__key = o; return { message: 'x' }; } };" }); await g.route(x.p); await x.p.evaluate(() => window.GloopyView.attention()); await x.p.click('.gf-place[data-place="assistant"]'); await x.p.waitForSelector("#gfGloopyApp.gls #cdForm", { state: "attached" }); await x.p.evaluate((id) => window.GloopyView.show(id), G); await x.p.waitForSelector("#gfGloopyApp .gf-askc.is-live");
  let c = { p: x.p, A: "#gfGloopyApp " }, l = await rows(c);
  assert.deepEqual([say(l, "gf-askc-l"), say(l, "gf-askc-no"), say(l, "gf-askc-yes")], [["github.com asks for one to sign Travel in.", "Plug your key into this computer, press “Use my security key”, then touch it. It works for this site only."], ["Not now"], ["Use my security key"]]); await x.p.click("#gfGloopyApp button:text-is('Use my security key')"); await x.p.waitForFunction(() => window.__key); assert.deepEqual(await x.p.evaluate(() => [window.__key.origin, window.__key.name]), ["https://github.com", "Travel"]); await x.p.waitForSelector("#gfGloopyApp .gf-askc-err"); await x.ctx.close();
  for (const level of ["danger", "caution"]) { c = await show("mate", "It’s ready.", { ...EVENTS.signin, warn: { level, text: "This page may not be the real one." } }); l = await rows(c); assert.equal(say(l, "gf-askc-l")[0], "This page may not be the real one."); assert.notEqual(of(l, "gf-askc-l")[0].look, of(l, "gf-askc-l")[1].look); await c.end(); }
  c = await show("mate", "It’s ready.", { ...EVENTS.signin, expires: Date.now() - 1000 }); assert.match(await c.p.innerText(c.A + CARD), /Expired: not answered within 30 minutes\. Nothing was done\.$/); assert.equal(await c.p.locator(c.A + CARD + " :is(button, input)").count(), 0); await c.end();
  c = await show("mate", "It’s ready.", at({ type: "approval", id: "a1", kind: "tool", cat: "login", step: "Sign in to " + S1 + " with the saved login", site: S1, url: "", why: "To see your booking." })); l = await rows(c); assert.deepEqual([say(l, "gf-askc-q"), say(l, "gf-askc-l"), say(l, "gf-askc-no"), say(l, "gf-askc-yes")], [["Sign in to " + S1 + " with the saved login?"], ["On " + S1, "To see your booking."], ["Not now"], ["Allow"]]); await c.end();
});

/** A Mate's chat in the phone app, with what a Mate wants of this phone. */
const phoneChat = async (o, site = {}, who = "mate") => { const v = phoneServer(o), c = await openChat(b, who, who === "mate" ? [{ type: "user", text: "Is this tea still good?", at: T }, { type: "done", text: "I need to see the label.", at: T + 2000 }] : chatOf("coder", "Done.", { type: "done", text: "It works.", at: T + 3000 }).events, { api: (k, y) => v.api(k, y), site: { ua: IOS_UA, init: shell() + phonePlugin({ things: { calendar: "on" } }), ...site } }); return { ...c, v }; };
const PIC = { ...phoneAsk(2, "photo.ask", { why: "To read the label on the box." }, "get a photo"), chat: "gloopy-travel" }, LATE = { ...phoneAsk(1, "calendar.add", { title: "Dentist", start: "2026-12-29T09:00" }, "add “Dentist” to your calendar"), chat: "gloopy-travel" };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
test("MA5 the phone app: a photo a Mate asks for (84) and what waited while the phone was away (85) are the gray card in its chat, with its own name, never over the message box; on another screen the same card stands above the box", { skip, timeout: 280e3 }, async () => {
  const like = structuredClone(MATE.find((x) => x[0] === "post")[2]);
  for (const [where, site] of [["phone", {}], ["phone, dark", { dark: true }], ["small", { width: 320, height: 568 }]]) {
    let c = await show("mate", "It’s ready.", like, { ua: IOS_UA, init: shell() + phonePlugin({}), ...site }); const ask = await rows(c); await c.end(); const pick = (l, cls) => of(l, cls).map((r) => [r.x, r.look, r.h > 30 ? "" : r.h]);
    for (const [o, q, line, yes] of [[{ asks: [PIC] }, "Travel asks for a photo", "To read the label on the box.", "Choose a photo"], [{ later: [LATE] }, "Travel wanted to do this while your phone was away", "Add “Dentist” to your calendar", "Do it now"]]) {
      c = await phoneChat(o, site); await c.p.waitForSelector(c.A + ".cd-thread .gf-pt"); await c.p.waitForTimeout(500); const l = await rows(c); assert.ok(l.every((r) => r.in), where); assert.deepEqual([say(l, "gf-askc-q"), say(l, "gf-askc-l"), say(l, "gf-askc-no"), say(l, "gf-askc-yes")], [[q], [line], ["Not now"], [yes]], where);
      assert.deepEqual([l[0].w, l[0].look], [ask[0].w, ask[0].look], where); for (const k of ["gf-askc-ic", "gf-askc-no"]) assert.deepEqual(pick(l, k), pick(ask, k), where + ": " + k); assert.equal(of(l, "gf-askc-q")[0].look, of(ask, "gf-askc-q")[0].look); assert.equal(of(l, "gf-askc-yes")[0].look, of(ask, "gf-askc-yes")[0].look);
      const [card, box] = [await c.box(".gf-pt"), await c.box(".cd-compose")]; assert.ok(card.bottom <= box.y, where + ": over the message box " + JSON.stringify([card, box])); assert.equal(await c.p.locator(".gf-pt").count(), 1, where); assert.equal(await c.p.evaluate(() => { const a = document.querySelector("#gfGloopyApp .gf-pt").previousElementSibling; return a.className.includes("gls-aav"); }), true, "its own picture beside it"); await c.end();
    }
  }
  // Another screen: Coder's chat. The same card, above the box, with that Mate's name; its chat opened, it is there and only there; drawn again, it stays.
  let c = await phoneChat({ asks: [PIC] }, {}, "coder"); await c.p.waitForSelector(".gf-pt-float .gf-pt"); await c.p.waitForFunction(() => /^Travel asks/.test(document.querySelector(".gf-pt").innerText.trim())); await c.p.waitForTimeout(500);
  const f = await c.p.evaluate(() => { const a = document.querySelector(".gf-pt-float").getBoundingClientRect(), b = document.querySelector("#gfApp .cd-compose").getBoundingClientRect(); return [a.bottom <= b.top, a.left >= 0 && a.right <= innerWidth, getComputedStyle(document.querySelector(".gf-pt-float .gf-pt")).backgroundColor]; }); assert.deepEqual(f, [true, true, "rgb(239, 239, 239)"]);
  await c.p.evaluate(() => { document.querySelector('.gf-rail [data-agent="gloopy"]').click(); return window.GloopyView.show("gloopy-travel"); }); await c.p.waitForSelector("#gfGloopyApp .cd-thread .gf-pt:visible", { timeout: 15000 }).catch(() => {}); if (await c.p.evaluate(() => window.gfPhoneUI.listOpen())) await c.p.evaluate(() => { window.gfPhoneUI.toList(); document.querySelector('#gfRecents [data-gl="gloopy-travel"]').click(); });
  await c.p.waitForFunction(() => document.querySelectorAll(".gf-pt").length === 1 && !!document.querySelector("#gfGloopyApp .cd-thread .gf-pt")); await c.p.evaluate(() => { window.GloopyView.redraw(); window.GloopyView.redraw(); }); assert.equal(await c.p.locator("#gfGloopyApp .cd-thread .gf-pt").count(), 1);
  const pick = async (file) => { const [fc] = await Promise.all([c.p.waitForEvent("filechooser"), c.p.click('.gf-pt [data-k="yes"]')]); await fc.setFiles(file); };
  await pick({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("no") }); await c.p.waitForSelector(".gf-pt .gf-askc-err"); assert.match(await c.p.innerText(".gf-pt"), /Travel asks for a photo\s+To read the label on the box\.\s+That photo could not be read\. Pick another one\.\s+Not now\s+Choose a photo/); assert.equal(c.v.of("answer").length, 0);
  await pick({ name: "a.png", mimeType: "image/png", buffer: PNG }); await c.p.waitForFunction(() => !document.querySelector(".gf-pt")); for (let i = 0; i < 50 && !c.v.of("answer").length; i++) await c.p.waitForTimeout(100); assert.match(c.v.of("answer")[0].result.photo, /^data:image\/jpeg/); await c.ctx.close();
  // Not now, and Do it now, each once.
  c = await phoneChat({ later: [LATE] }); await c.p.click(c.A + '.gf-pt [data-k="no"]'); for (let i = 0; i < 50 && !c.v.of("decline").length; i++) await c.p.waitForTimeout(100); assert.equal(c.v.of("decline").length, 1); assert.equal(await c.p.locator(".gf-pt").count(), 0); await c.end();
  c = await phoneChat({ later: [LATE] }); await c.p.dblclick(c.A + '.gf-pt [data-k="yes"]').catch(() => {}); for (let i = 0; i < 50 && !c.v.of("answer").length; i++) await c.p.waitForTimeout(100); assert.equal(c.v.of("take").length, 1); await c.p.waitForFunction(() => /Done\. Travel will go on\./.test(document.body.innerText)); await c.end();
});

test("MA6 an app that asks you to open a page (28), in Coder and with the Mates: Decline, I'm done, Open link, as wide as each other, the black one last, before and after it is opened; on a phone one under the other", { skip, timeout: 240e3 }, async () => {
  const e = at({ type: "elicit", pid: "p1", connector: "Linear", logo: "linear.svg", tool: "Linear: create_issue", mode: "url", message: "Agree to its terms.", url: "https://linear.example.com/terms" }), like = structuredClone(MATE.find((x) => x[0] === "post")[2]);
  for (const [where, site] of WHERE) {
    let c = await show("mate", "It’s ready.", like, site); const ask = await rows(c); await c.end(); const got = [];
    for (const who of ["coder", "mate"]) { c = await show(who, "One thing first.", e, site, { running: true, project: {} }); await c.p.route("https://linear.example.com/**", (r) => r.fulfill({ body: "ok" })); await c.ctx.route("https://linear.example.com/**", (r) => r.fulfill({ body: "ok" }));
      const read = () => rows(c, ".cd-elicit", ".gf-askc-q, .gf-askc-l, .gf-askc-in, .gf-askc-b > *"), l = await read(), B = l.filter((r) => /gf-askc-(?:no|yes)/.test(r.cls)); assert.ok(l.every((r) => r.in), where); assert.deepEqual(B.map((r) => [r.cls, r.says]), [["gf-askc-no", "Decline"], ["gf-askc-no", "I’m done"], ["gf-askc-yes", "Open link"]], where);
      assert.ok(Math.max(...B.map((r) => r.w)) - Math.min(...B.map((r) => r.w)) <= 1, where + ": as wide as each other " + B.map((r) => r.w)); assert.equal(new Set(B.map((r) => (/^(?:phone|small)/.test(where) ? r.x : r.y))).size, 1, where + ": one row, and on a phone one under the other"); assert.equal(new Set(B.map((r) => r.h)).size, 1, where);
      for (const k of ["gf-askc-no", "gf-askc-yes"]) assert.equal(of(l, k)[0].look, of(ask, k)[0].look, where + ": " + k); got.push(l.map(({ off, ...r }) => r));
      const [pop] = await Promise.all([c.ctx.waitForEvent("page"), c.p.click(c.A + "[data-el-open]")]); await pop.close(); await c.p.mouse.move(1, 1); await c.p.waitForFunction((s) => [...document.querySelectorAll(s)].every((b) => /^(?:none|1)$/.test(getComputedStyle(b).scale) && !b.getAnimations().length), c.A + ".gf-askc button, " + c.A + ".gf-askc a"); await c.p.waitForTimeout(250); assert.deepEqual((await read()).map((r) => [r.says, r.look, r.x]), l.map((r) => [r.says, r.look, r.x]), where + ": opened, the same");
      await c.p.click(c.A + "button:text-is('I’m done')"); await c.p.waitForTimeout(250); assert.deepEqual(c.st.sent.filter(([k]) => /\/answer$/.test(k)).map(([, y]) => [y.pid, y.choice]), [["p1", "accept"]], where); c.errors.length = 0; await c.end(); }
    assert.deepEqual(got[0], got[1], where + ": the same in both");
  }
});
