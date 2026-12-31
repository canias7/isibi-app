// THE MATES' SCREENS, b (2026-12-26): the phone's side menu, a chat with a Mate and a group chat. A real browser, a stand-in for the
// server, no AI call. New Mate and its colours: mates-screens-1226.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw, misfits, settled } from "./phone-site.mjs";
import { phoneApi, GROUPS, MATES } from "./fixtures/phone-list.mjs";
import { IOS_UA } from "./fixtures/phone-shell.mjs";

const skip = { ...noPw, timeout: 120000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const TEAM = { ok: true, on: true, make: true, teams: [{ id: "t1", name: "Sunny Shop", role: "member", kind: "standard", people: 3, works: true, agreed: true, readers: ["Ana"], asks: 0, owner: "Ana" }] };
const inTeam = "(()=>{let A;Object.defineProperty(window,'Auth',{configurable:true,get:()=>A,set:(v)=>{A=v;v.team=()=>'t1';v.goTo=async()=>{};}})})();";
async function open(o = {}) {
  const x = await site(await browser(), { width: 393, height: 852, ua: IOS_UA, start: "/gloopy", ready: false, ...o, api: phoneApi({ groups: GROUPS, ...o.api }).api }), p = x.page; p.setDefaultTimeout(15000);
  await p.waitForSelector("#gfGloopyApp #cdIn");
  const box = async (s) => { await settled(p); return p.locator(s).first().boundingBox(); }, /* (once the screen has stopped moving: phone-motion.js) */ on = (want) => p.waitForFunction((w) => window.gfPhoneUI.listOpen() === w, want);
  return { p, box, on, x, side: async () => { await p.click("#gfGloopyApp #cdMenu"); await on(true); await p.waitForTimeout(360); }, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
/** The round buttons at the top are drawn 38 wide (2026-12-29) and still answer a finger on 44: a point just inside that, above, below and at the sides. */
const wider = (p, l) => p.evaluate((q) => q.map((s) => { const e = [...document.querySelectorAll(s)].find((y) => y.getClientRects().length), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return [[0, 21], [0, -21], [r.width / 2 + 2, 0], [-r.width / 2 - 2, 0]].every(([a, b]) => e.contains(document.elementFromPoint(x + a, y + b))); }), l);
/** A finger drawn from one point to another. */
const swipe = async (x, a, b) => { const c = await x.x.ctx.newCDPSession(x.p); await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: a[0], y: a[1] }] }); await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: b[0], y: b[1] }] }); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };

test("SB1 the phone's list is a whole page over the chat, with the tabs on it; what is under it can't be reached; a scroll or a swipe leaves it open", skip, async () => {
  const x = await open(), { p, box } = x; await x.side();
  const l = await box("#gfSideWrap"); assert.deepEqual([l.x, l.y, l.width, l.height], [0, 0, 393, 852]);
  assert.deepEqual(await p.evaluate(() => [document.querySelector("#gfGloopyApp").inert, document.querySelector(".gf-rail").inert, !!document.elementFromPoint(380, 400).closest("#gfSideWrap"), document.querySelector("#gfTabYou").checkVisibility({ checkVisibilityCSS: true })]), [true, false, true, true]);
  assert.equal(await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth].join()), "393,393", "the phone does not zoom out");
  for (const [a, b] of [[[300, 500], [120, 510]], [[200, 300], [190, 600]]]) { await swipe(x, a, b); await p.waitForTimeout(200); assert.equal(await p.evaluate(() => window.gfPhoneUI.listOpen()), true); }
  await p.click('.gf-tab[data-agent="coder"]'); await x.on(true); await p.click('.gf-tab[data-agent="gloopy"]'); await p.click('[data-gl="gloopy-rosa"]'); await x.on(false); assert.equal((await box("#gfGloopyApp")).x, 0); assert.equal(await p.isVisible(".ph-logo"), false); assert.equal(await p.evaluate(() => document.querySelector("#gfGloopyApp").inert), false); await x.end(); // (Back: phone-nav-1226.test.mjs)
});

test("SB2 what is in it, as drawn: the two lines, the name and +, the main Mate left of the search, the list, the tabs at the bottom; the main Mate opens its chat", skip, async () => {
  const x = await open(), { p, box } = x; await x.side();
  const logo = await box(".ph-logo"), plus = await box("#phAdd"), main = await box("#glsMain"), find = await box("#glsFind label"), row = await box(".gls-bot"), two = await box("#gfSideBtn"), tab = await box("#gfTabYou");
  assert.ok(Math.round(two.x) === 16 && Math.round(two.width) === 38 && two.y === plus.y && Math.abs(logo.x + logo.width / 2 - 196.5) < 4 && Math.round(plus.x + plus.width) === 377 && Math.round(plus.width) === 38 && Math.abs(plus.y + 19 - logo.y - logo.height / 2) < 4);
  assert.deepEqual(await wider(p, ["#gfSideBtn", "#phAdd"]), [true, true]);
  assert.ok(main.x + main.width <= find.x && find.y > plus.y && Math.round(find.height) === 52 && row.y > find.y + 52 && row.y - find.y - 52 < 24 && tab.y > row.y && tab.y + tab.height <= 852);
  assert.equal(await p.$eval("#glsMain svg", (e) => e.dataset.tint), "black"); assert.equal(await p.locator('.gls-bot[data-gl="gloopy-main"]').count(), 0, "not twice");
  const t = await p.innerText("#gfSideWrap"); for (const w of ["Schedule", "Plugins", "Permissions", "Team", "Settings", "Your Mates", "Show more"]) assert.ok(!t.includes(w), w);
  // (Searched for, the main one is a row too.)
  await p.fill("#glsQ", "mate"); await p.waitForSelector('.gls-bot[data-gl="gloopy-main"]'); await p.fill("#glsQ", "");
  await p.click("#glsMain"); await x.on(false); await p.waitForFunction(() => /The file is in this chat/.test(document.querySelector("#gfGloopyApp").innerText)); await x.end();
});

test("SB3 the profile in a team: the name opens Business, with the team and one's own seat, and Personal; long names, dark, small", skip, async () => {
  for (const o of [{}, { dark: true, width: 320, height: 568 }]) {
    const name = o.dark ? "The Very Long Name Of A Shop By The Sea" : "Sunny Shop", x = await open({ ...o, who: "u", init: inTeam, api: { answer: (k) => (k === "GET /team" ? { ...TEAM, teams: [{ ...TEAM.teams[0], name }] } : undefined) } }), { p } = x; await p.click("#gfTabYou");
    await p.waitForSelector("#phYou .ph-name[data-y]"); assert.equal(await p.innerText("#phYou h1"), "Ana Silva"); await p.click("#phYou .ph-name"); await p.waitForSelector(".ac-sheet");
    await p.waitForFunction((n) => document.querySelector(".ac-sheet").innerText.includes(n), name); assert.deepEqual(await p.$$eval('.ac-sheet [role="tab"]', (l) => l.map((b) => [b.textContent, b.getAttribute("aria-selected")])), [["Business", "true"], ["Personal", "false"]]);
    assert.match((await p.innerText(".ac-sheet")).replace(/\s+/g, " "), /Ana Silva Standard/, "one's own seat"); assert.doesNotMatch(await p.innerText(".ac-sheet"), /Add a seat|Admin/); const m = await misfits(p); assert.deepEqual([m.wide, m.out, m.small], [0, [], []]); await x.end();
  }
});

test("SB4 reduced motion: the popup and the panel are simply there", skip, async () => {
  const x = await open({ reduced: true }), { p } = x; await x.side(); await p.click("#gfSideBtn"); assert.equal(await p.$eval(".ph-pop", (e) => getComputedStyle(e).animationName), "none"); await p.keyboard.press("Escape"); await p.click("#phAdd"); assert.equal(await p.$eval(".mg-new", (e) => getComputedStyle(e).animationName), "none"); await x.end();
});

// ── A CHAT WITH A MATE, AND A GROUP ──
const ASK = [{ type: "user", text: "Find flights to Austin", at: Date.now() - 9e4 }, { type: "text", text: "On it.", at: Date.now() - 8e4 }, { type: "approval", id: "k1", tool: "browser", step: "book this flight", detail: "$218 · card ending 4242", at: Date.now() - 7e4 }];
const STEP = [{ type: "user", text: "Find flights to Austin", at: Date.now() - 9e4 }, { type: "bash", id: "s1", tool: "browser", verb: "Open", command: "flights.example", at: Date.now() - 8e4 }];
/** Rosa's chat as the server gives it: `events`, at work or not, `pending`: what waits for an answer. */
const rosa = (events, running = false, more = {}) => ({ answer: (k) => { const project = { id: "gloopy-rosa", name: more.name || "Rosa", title: "Rosa", look: { shape: "cat", color: "pick-pink" }, kind: "gloopy", agent: "gloopy", turn: 1, status: running ? "running" : "idle", ...(more.pending ? { pending: { id: more.pending } } : {}) }; if (k === "GET /projects/gloopy-rosa") return { project, events, messages: [], queue: [] }; if (k === "GET /projects/gloopy-rosa/state") return { running, events: [], next: events.length, project }; } });
const PC = { width: 1280, height: 800, ua: "", touch: false };
const chat = async (o) => { const x = await open(o); if (!o.width || o.width <= 760) await x.side(); await x.p.click('[data-gl="gloopy-rosa"]'); await x.p.waitForSelector("#gfGloopyApp .gls-chip"); await x.p.waitForTimeout(400); return x; };
const bare = (p, s) => p.$$eval(s, (l) => l.map((e) => { const c = getComputedStyle(e); return [c.borderTopWidth, c.borderBottomWidth, c.boxShadow].join(" "); }));

test("SB5 a chat on a computer: the pill with its figure, name and state, its computer's round button, no line under the top; the pill opens Edit by mouse and keyboard", skip, async () => {
  for (const dark of [false, true]) {
    const x = await chat({ ...PC, dark, api: rosa(ASK, false, { pending: "k1" }) }), { p, box } = x;
    const pill = await box(".gls-chip"), pc = await box("#cdPc"), app = await box("#gfGloopyApp"), form = await box("#gfGloopyApp #cdForm");
    assert.deepEqual([pill.x - app.x, pill.y, pill.height].map(Math.round), [20, 16, 42]); assert.deepEqual([app.x + app.width - pc.x - pc.width, pc.y, pc.width, pc.height].map(Math.round), [20, 21, 32, 32]); assert.deepEqual([form.width, form.height].map(Math.round), [720, 50]);
    assert.equal(await p.$eval(".gls-head", (e) => getComputedStyle(e).borderBottomWidth), "0px"); assert.equal(await p.innerText(".gls-chip small"), "Waiting for you"); assert.equal(await p.$eval(".gls-chip svg", (e) => e.dataset.tint), "pink");
    assert.equal(await p.getAttribute("#gfGloopyApp #cdIn", "placeholder"), "Ask Rosa"); assert.equal(await p.innerText("#gfGloopyApp .gls-wh"), "Cloud");
    // What waits for an answer: a bubble like the others, with two round buttons (the ask card, 2026-12-30).
    const ok = "#gfGloopyApp .gf-askc"; assert.deepEqual((await p.innerText(ok)).split(/\s*\n\s*/).filter((l) => l !== "Show all"), ["Book this flight?", "$218 · card ending 4242", "Decline", "Allow", "Add a note instead"]); assert.ok((await box(ok + " .gf-askc-no")).x < (await box(ok + " .gf-askc-yes")).x, "Decline at the left");
    assert.deepEqual([...new Set(await bare(p, ok + ", #gfGloopyApp .cd-ai, #gfGloopyApp .cd-bubble"))], ["0px 0px none"]); assert.equal(await p.$eval(ok, (e) => getComputedStyle(e).backgroundColor), await p.$eval("#gfGloopyApp .cd-ai", (e) => getComputedStyle(e).backgroundColor));
    for (const b of await p.locator(ok + " .gf-askc-b button").all()) assert.ok(parseFloat(await b.evaluate((e) => getComputedStyle(e).borderTopLeftRadius)) >= (await b.boundingBox()).height / 2, "round");
    await p.mouse.click(pill.x + 20, pill.y + 25); await p.waitForSelector(".gls-dlg.is-mate"); await p.keyboard.press("Escape"); await p.focus(".gls-me"); await p.keyboard.press("Enter"); await p.waitForSelector(".gls-dlg.is-mate"); await x.end();
  }
});

test("SB6 a chat on a phone: the arrow with its count, the pill in the middle between it and its laptop; the messages go under it; a long name is cut", skip, async () => {
  for (const [width, height, name] of [[393, 852, "Rosa"], [320, 568, "A name forty characters long, exactly so"]]) {
    const x = await chat({ width, height, api: rosa(ASK, false, { pending: "k1", name }) }), { p, box } = x;
    const m = await box("#gfGloopyApp #cdMenu"), c = await box(".gls-chip"), d = await box("#gfGloopyApp :is(#cdPc, .gls-nopc)"); assert.deepEqual([m.x, m.height, c.height, width - d.x - d.width].map(Math.round), [16, 38, 40, 16]); assert.ok(m.width >= 38 && m.width <= 90); assert.ok(Math.abs(c.x + c.width / 2 - (m.x + m.width + d.x) / 2) <= 1 && c.x > m.x + m.width && c.x + c.width < d.x);
    assert.deepEqual(await wider(p, ["#gfGloopyApp #cdMenu", "#gfGloopyApp :is(#cdPc, .gls-nopc)"]), [true, true]);
    assert.match(await p.getAttribute("#gfGloopyApp #cdMenu", "aria-label"), /^Back/); assert.equal((await box("#gfGloopyApp #cdLog")).y, 0, "the messages scroll behind the pill"); await p.$eval("#gfGloopyApp #cdLog", (e) => { e.scrollTop = 0; }); assert.ok((await box("#gfGloopyApp .gls-time")).y >= 60, "and start under it");
    assert.deepEqual(await p.$$eval("#gfGloopyApp .gls-nm", (l) => l.map((e) => e.textContent)), ["Ana", name]); assert.equal(await p.locator("#gfGloopyApp .gls-aav").count(), 2, "its small figure, at its words and at its card (2026-12-30)");
    const f = await misfits(p); assert.deepEqual([f.wide, f.out, f.small], [0, [], []]);
    await p.click("#gfGloopyApp #cdMenu"); await x.on(true); await p.click('[data-gl="gloopy-rosa"]'); await x.on(false); assert.equal(await p.locator("#gfGloopyApp #cdPhMore").count(), 0); await x.end();
  }
});

test("SB7 while it works: Working on it…, “Thinking… 12s” as in Coder, or the tool line once a step runs, and stop in place of voice; it stands still with reduced motion", skip, async () => {
  for (const [events, words, reduced] of [[STEP.slice(0, 1), "", false], [STEP.slice(0, 1), "", true], [STEP, "Opening flights.example", true]]) {
    const x = await chat({ reduced, api: rosa(events, true) }), { p } = x; await p.waitForSelector("#gfGloopyApp " + (words ? ".tl-live" : ".cd-thinkline"));
    assert.equal(await p.innerText(".gls-chip small"), "Working on it…");
    if (words) { assert.equal(await p.locator("#gfGloopyApp .cd-thinkline").count(), 0, "one of the two"); assert.equal((await p.innerText(".tl-live")).replace(/\s+/g, " ").trim(), words); assert.equal(await p.$eval(".tl-live .tl-now", (e) => getComputedStyle(e).animationName), "none"); }
    else { const w = "#gfGloopyApp .cd-thinkline"; assert.match(await p.innerText(w), /^Thinking…\s+\d+s$/); assert.equal(await p.locator("#gfGloopyApp .mg-dotsb").count(), 0, "no dots");
    assert.equal(await p.getAttribute(w, "role"), "status"); assert.equal(await p.$eval(w + " .cd-sf-sh", (e) => getComputedStyle(e).animationName), reduced ? "none" : "cd-sf-sh"); }
    assert.deepEqual(await p.$$eval("#gfGloopyApp #cdForm button", (l) => l.filter((e) => e.getClientRects().length).map((e) => e.getAttribute("aria-label")).slice(-1)), ["Stop"]); assert.equal(await p.locator("#gfGloopyApp #cdVoiceMode:visible").count(), 0); await x.end();
  }
});

test("SB8 a group: two figures, its name and who is in it, faces beside the words, a send arrow; it opens over the empty home too", skip, async () => {
  for (const o of [PC, {}, { width: 320, height: 560, dark: true }]) {
    const x = await open(o), { p, box } = x, ph = o !== PC; if (ph) await x.side(); await p.click('[data-gl="group-0123456789ab"]'); await p.waitForSelector(".mg .cd-ai"); await p.waitForTimeout(400);
    assert.equal(await p.locator(".mg-t .st-gloopy").count(), 2); assert.deepEqual([await p.innerText(".mg-t b"), await p.innerText(".mg-t small")], ["Miami trip", "Rosa, Travel and you"]); assert.equal(await p.$eval(".mg-head", (e) => getComputedStyle(e).borderBottomWidth), "0px");
    assert.equal(await p.locator(".mg-back").isVisible(), ph); assert.equal(await p.locator(".mg-face svg").first().isVisible(), true); assert.equal(await p.innerText(".mg-name"), "Rosa"); assert.equal(await p.locator(".mg .gls-wh").isVisible(), !ph);
    assert.equal(await p.getAttribute("#mgIn", "placeholder"), "Message the group"); assert.equal(await p.getAttribute(".mg-go", "aria-label"), "Send");
    const b = await box(".mg-box"), h = o.height || 852; assert.ok(b.y + b.height < h - 30 && Math.round(b.height) === (ph ? 58 : 62), JSON.stringify(b)); assert.ok((await box(".mg-row")).y < 200, "from the top"); const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]);
    await p.click(".mg-t"); await p.waitForSelector(".mg-form"); await x.end();
  }
});

test("SB9 a group opened on a phone rests at its very end, its last words over the box, also when something in it grows later", skip, async () => {
  const g = { ...GROUPS()[0], queue: [], now: null, events: Array.from({ length: 14 }, (_, i) => ({ type: "said", by: "gloopy-rosa", text: "Hotel number " + (i + 1) + " is near the beach and has a pool, breakfast and a free shuttle.", at: Date.now() - (14 - i) * 6e4 })) };
  for (const o of [{}, { width: 320, height: 560 }]) {
    const x = await open({ ...o, api: { answer: (k) => (k.startsWith("GET /gloopy/groups/") ? { ok: true, group: g } : undefined) } }), { p } = x; await x.side(); await p.click('[data-gl="group-0123456789ab"]'); await p.waitForSelector(".mg .cd-ai"); await p.waitForTimeout(500);
    const left = () => p.$eval(".mg-log", (e) => [e.scrollHeight - e.clientHeight > 40, Math.round(e.scrollHeight - e.scrollTop - e.clientHeight)]);
    const [long, gap] = await left(); assert.ok(long, "long enough to scroll"); assert.ok(gap <= 1, "at the end: " + gap);
    await p.$eval(".mg-thread", (e) => { const d = document.createElement("div"); d.style.height = "90px"; e.append(d); }); await p.waitForTimeout(200); assert.ok((await left())[1] <= 1, "still at the end"); await x.end();
  }
});

test("SB10 a Mate or a group that waits puts the dot on Mates, on the website and in the desktop app's bar; none when nobody waits", skip, async () => {
  for (const [asking, needs, on] of [[true, "", true], [false, "Rosa", true], [false, "", false]]) {
    const x = await open({ ...PC, api: { mates: () => MATES().map((m, i) => ({ ...m, asking: asking && i === 1 })), groups: () => GROUPS().map((g) => ({ ...g, needs })) } }), { p } = x; await p.waitForSelector('[data-gl="group-0123456789ab"]'); await p.waitForTimeout(300);
    assert.equal(await p.$eval('.gf-tab[data-agent="gloopy"]', (e) => e.classList.contains("needs-you")), on, asking + needs);
    // The desktop app's own button for Mates (one-view.js) takes the same mark.
    await p.evaluate(() => { const b = document.createElement("button"); b.className = "gf-place"; b.dataset.place = "assistant"; document.body.append(b); }); await p.evaluate(() => window.GloopyView.drawSide()); assert.equal(await p.$eval(".gf-place", (e) => e.classList.contains("needs-you")), on); await x.end();
  }
});
