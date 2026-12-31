// THE CARDS THAT ASK, THE SAME IN CODER AND WITH A MATE (2026-12-31): editing a file, uploading one, signing in to a connector again, a key, and paying with
// Link. Each drawn in both places and compared row by row: its words, its place in the card, its size, its letters and its colours; on a computer, a phone and
// in the dark. In Chromium with a stand-in server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { CODER, MATE, chatOf } from "./fixtures/ask-cards.mjs";

const NEED = process.env.CODER_TESTS_NEED_BROWSER, skip = chromium ? false : NEED ? false : "no browser here";
let b; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const SITE = (o = {}) => ({ width: 1180, height: 800, touch: false, ua: undefined, ...o }), WHERE = [["computer", SITE()], ["phone", {}], ["dark", SITE({ dark: true })], ["small", { width: 320, height: 568 }]];
const of = (l, n) => structuredClone(l.find((x) => x[0] === n));
/** Each thing in the live card: [what it is, its words, where it starts in the card, how high, its letters, colours and corners]. `skipW`: words as wide as they are. */
const rows = (c, sel = ".gf-askc.is-live", inner = ".gf-askc-ic, .gf-askc-q, .gf-askc-l, [data-ask-in], [data-ask-in] > div, input, button:not([hidden])") => c.p.evaluate(([sel, inner]) => {
  const k = [...document.querySelectorAll(sel)].pop(), o = k.getBoundingClientRect(), th = k.closest(".cd-thread").getBoundingClientRect();
  return [k, ...k.querySelectorAll(inner)].filter((e) => e.getClientRects().length).map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return { cls: e.className.toString().replace(/\bcd-\S+\s*|\bmsp\S*\s*/g, "").trim(), says: e === k ? "" : (e.innerText || e.placeholder || "").trim(), x: Math.round(e === k ? r.left - th.left : r.left - o.left), y: e === k ? 0 : Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height), look: [s.font, s.color, s.backgroundColor, s.borderRadius, s.padding, s.borderTopWidth, s.boxShadow].join(" | "), in: r.right <= innerWidth && r.left >= 0 && (e.tagName === "BUTTON" || e.scrollWidth <= e.clientWidth + 1) }; });
}, [c.A + sel, inner]);
const show = async (who, says, e, site) => { const c0 = chatOf(who, says, e); return openChat(b, who, c0.events, { ...c0.o, site }); };
const line = (l, but = []) => l.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !but.includes(k))));

test("CS1 number 3, editing a file: a Mate's card is Coder's: its name, whose file, how many lines, and what goes in red and comes in green", { skip, timeout: 240e3 }, async () => {
  const C = of(CODER, "edit"), M = of(MATE, "edit"), change = { kind: "update", add: 1, del: 1, lines: ["-Hat", "+Hat and towel"] };
  Object.assign(C[2], { path: "/work/trips/Miami packing list.md", why: "Do you want to make this edit to Miami packing list.md?", change }); Object.assign(M[2].card, { change, lines: ["Adds “and towel”."] });
  for (const [at, site] of WHERE) {
    const got = []; for (const [who, x] of [["coder", C], ["mate", M]]) { const c = await show(who, M[1], structuredClone(x[2]), site); got.push(await rows(c)); await c.end(); }
    const [a, m] = got; assert.ok([...a, ...m].every((r) => r.in), at + ": nothing cut off");
    assert.deepEqual([a, m].map((l) => l.filter((r) => /gf-askc-q|gf-askc-l/.test(r.cls)).map((r) => r.says)), [["Edit Miami packing list.md?", "/work/trips/Miami packing list.md", "1 line changed"], ["Edit Miami packing list.md?", "In Travel’s folder", "1 line changed"]], at);
    const same = (l) => l.map((r) => (r.says.startsWith("/work/") || r.says.startsWith("In Travel") ? { ...r, says: "" } : r)); assert.deepEqual(line(same(m), ["x"]).slice(0, 1), line(same(a), ["x"]).slice(0, 1), at); assert.deepEqual(same(m).slice(1), same(a).slice(1), at + ": every row in its place, in its size and its colours");
  }
  const say = async (who, card) => { const x = of(who === "mate" ? MATE : CODER, "edit"), e = x[2]; if (who === "mate") e.card = { ...e.card, ...card }; else Object.assign(e, card); const c = await show(who, x[1], e, SITE()), r = await rows(c); await c.end(); return [r.filter((y) => /gf-askc-[ql]/.test(y.cls)).map((y) => y.says), r.find((y) => /gf-askc-in/.test(y.cls)).says]; };
  const all = { kind: "update", add: 1, del: 1, lines: ["-€12", "+€14"], all: true };
  assert.deepEqual([(await say("mate", { change: all }))[0].at(-1), (await say("coder", { change: all }))[0].at(-1)], ["1 line changed, everywhere in the file", "1 line changed, everywhere in the file"]);
  assert.deepEqual(await say("mate", { own: undefined, at: "/data/list.md", change: { kind: "update", add: 0, del: 2, lines: ["-a", "-b"] } }), [["Edit list.md?", "/data/list.md", "2 lines taken out"], "- a\n- b"]);
  assert.deepEqual(await say("mate", { change: undefined, own: undefined }), [["Edit Miami packing list.md?"], "Adds “Sunscreen”"], "a machine with older code sends no lines: as before");
});

test("CS2 number 8, uploading a file: Coder's card is a Mate's: “Upload this file?”, the site, the file's name and its size", { skip, timeout: 240e3 }, async () => {
  const says = "The page asks for the picture.", C = of(CODER, "browser-step")[2], M = of(MATE, "upload")[2]; Object.assign(M, { site: "shop.example.com" }); Object.assign(M.card, { at: "To shop.example.com", lines: ["mug.png, 240 KB"] });
  for (const [at, site] of WHERE) {
    const got = []; for (const [who, e] of [["coder", C], ["mate", M]]) { const c = await show(who, says, structuredClone(e), site); got.push(await rows(c)); await c.end(); }
    const [a, m] = got; assert.ok([...a, ...m].every((r) => r.in), at + ": nothing cut off");
    assert.deepEqual(a.map((r) => r.says).filter(Boolean), ["Upload this file?", "To shop.example.com", "mug.png, 240 KB", "mug.png, 240 KB", "Decline", "Allow", "Add a note instead"], at); // (the box, and its row)
    assert.deepEqual(line(a, ["x"])[0], line(m, ["x"])[0], at); assert.deepEqual(a.slice(1), m.slice(1), at + ": every row in its place, in its size and its colours");
  }
  const say = async (o) => { const c = await show("coder", says, { ...structuredClone(C), ...o }, SITE()), r = await rows(c); await c.end(); return [r.filter((y) => /gf-askc-[ql]/.test(y.cls)).map((y) => y.says), r.find((y) => /gf-askc-in/.test(y.cls)).says]; };
  assert.deepEqual(await say({ files: ["a (1).png (1.2 MB)", "b.txt (1 byte)", "c.gif"], why: "Coder wants to put 3 files from this chat on the page." }), [["Upload these files?", "To shop.example.com"], "a (1).png, 1.2 MB\nb.txt, 1 byte\nc.gif"]);
  assert.deepEqual(await say({ site: "", files: ["a.png (3 KB)"] }), [["Upload this file?", "To the page in Coder’s browser"], "a.png, 3 KB"]);
  assert.deepEqual(await say({ files: undefined, what: "Upload a.png to shop.example.com" }), [["Upload this file?", "To shop.example.com"], "Upload a.png to shop.example.com"], "one of an older version, without its list");
});

test("CS3 number 30, signing in to a connector again: the gray ask card in both, its logo, the question, one quiet line, Not now and Sign in", { skip, timeout: 240e3 }, async () => {
  const CARD = ".gf-askc.cd-sia", card = (side) => ({ id: "e1", connector: "notion", account: "a1", side, title: "Sign in to Notion again", line: "Notion signed you out. Your 8:00 AM summary needs it.", app: "Notion", name: "" });
  const at = async (who, site) => { const st = { card: card(who === "mate" ? "mates" : "coder"), no: [], went: [] };
    const c = await openChat(b, who, [{ type: "user", text: "Any notes for today?", at: T }, { type: "done", text: "I couldn’t read your Notion.", at: T + 2000 }], { site, api: (k, body, q) => { if (/^GET .*\/connectors\/ended/.test(k)) return { card: st.card }; if (/^POST .*\/connectors\/ended/.test(k)) { st.no.push(body); st.card = null; return { ok: true }; } if (/^POST .*\/connectors\/notion\/accounts\/a1/.test(k)) { st.went.push(q.pathname + q.search); return [502, { error: "Notion could not be reached." }]; } if (/^GET .*\/connectors(\?|$)/.test(k)) return { connectors: [{ id: "notion", name: "Notion", status: "auth", logo: "notion.svg" }] }; return undefined; } });
    await c.p.waitForSelector(c.A + CARD + " .cx-logo img", { timeout: 15000 }); return { ...c, st2: st }; };
  for (const [where, site] of WHERE) {
    const got = []; for (const who of ["coder", "mate"]) { const c = await at(who, site); got.push(await rows(c, CARD)); assert.match(await c.p.locator(c.A + CARD + " img").getAttribute("src"), /\/logos\/notion\.svg$/); await c.end(); }
    const [a, m] = got; assert.deepEqual(a.map((r) => r.says).filter(Boolean), ["Sign in to Notion again?", "Notion signed you out. Your 8:00 AM summary needs it.", "Not now", "Sign in"], where); assert.ok([...a, ...m].every((r) => r.in), where + ": nothing cut off");
    assert.deepEqual(line(a, ["x"])[0], line(m, ["x"])[0], where); assert.deepEqual(a.slice(1), m.slice(1), where + ": every row in its place, in its size and its colours");
    // (Against the card of a permission: the same ground, corners, letters and buttons.)
    const x = await show("mate", "It’s ready.", of(MATE, "connector")[2], site), p = await rows(x); await x.end(); const pick = (l, re) => l.filter((r) => re.test(r.cls)).map((r) => [r.x, r.h, r.look]);
    for (const re of [/^gf-askc-q/, /^gf-askc-(?:no|yes)/]) assert.deepEqual(pick(m, re), pick(p, re), where + ": " + re); assert.equal(m[0].look, p[0].look, where); assert.equal(m[0].w, p[0].w, where);
  }
  for (const who of ["coder", "mate"]) {
    const c = await at(who, SITE()); await c.p.click(c.A + "[data-sia=yes]"); await c.p.waitForSelector(c.A + CARD + " .gf-askc-err"); assert.match(await c.p.innerText(c.A + CARD), /could not be reached|couldn’t be opened/); assert.match(c.st2.went[0], who === "mate" ? /for=mates/ : /a1$/);
    await c.p.click(c.A + "[data-sia=no]"); await c.p.waitForFunction((q) => !document.querySelector(q), c.A + CARD); assert.equal(c.st2.no[0].id, "e1"); c.errors.length = 0; await c.end();
  }
});

const KEY = { host: "api.stripe.com", name: "Stripe", reason: "To make the pay button work.", header: "Authorization", prefix: "Bearer", kind: "bearer" };
/** A key's card in a chat of Coder's (its step waits) or of a Mate's (its turn has ended). `st.saved`, `st.answers`: what was sent. */
const keyAt = async (who, site, e = {}, refuse = null) => { const st = { saved: [], answers: [], said: [], more: [] }, ev = { type: "secret", ...(who === "coder" ? { pid: "p1keyabc" } : { id: "k1" }), ...KEY, ...e };
  const c = await openChat(b, who, [{ type: "user", text: "Make the pay button work", at: T }, { type: "text", text: "I need your Stripe key for that." }, ev, ...(who === "coder" ? [] : [{ type: "done", text: "", at: T + 2000 }])], { site, running: who === "coder", ...(who === "coder" ? { project: { status: "running" } } : {}), api: (k, body) => {
    if (/^POST .*\/secret$/.test(k)) { st.saved.push(body); return refuse ? [400, { error: refuse }] : { ok: true, secrets: [] }; } if (/^POST .*\/answer$/.test(k)) { st.answers.push(body); return { ok: true }; } if (/\/state$/.test(k) && who === "coder") return { running: true, events: st.more.splice(0), next: 3, project: { id: "c1", title: "My shop", status: "running" }, queue: [] }; if (/^POST .*\/messages$/.test(k)) st.said.push(body); return undefined; } });
  await c.p.waitForSelector(c.A + ".cd-secret-key.is-live"); return { ...c, st2: st, card: c.A + ".cd-secret-key" }; };

test("CS4 numbers 31 and 32, a key: one gray card with one box in both; the rest of Coder's form is under Details", { skip, timeout: 240e3 }, async () => {
  const its = ".gf-askc-ic, .gf-askc-q, .gf-askc-l, .cd-key-f input, .gf-askc-b button";
  for (const [at, site] of WHERE) for (const kind of ["bearer", "basic"]) {
    const got = []; for (const who of ["coder", "mate"]) { const c = await keyAt(who, site, { kind }); got.push(await rows(c, ".cd-secret-key", its)); assert.equal(await c.p.locator(c.card + " .cd-key-more[open]").count(), 0); assert.equal(await c.p.locator(c.card + " .cd-key-more").count(), who === "coder" ? 1 : 0); await c.end(); }
    const [a, m] = got, says = (l) => l.map((r) => r.says).filter(Boolean); assert.ok([...a, ...m].every((r) => r.in), at + ": nothing cut off");
    const words = kind === "basic" ? ["Your login for Stripe", KEY.reason, "Username", "Password"] : ["Paste your Stripe key", KEY.reason, "Paste the key here"];
    assert.deepEqual(says(m), [...words, "It’s kept in your Vault. I never see it.", "Not now", "Save"], at); assert.deepEqual(says(a), [...words, "It’s kept in this chat’s environment, for every chat that uses it, and only sent to api.stripe.com. Coder never sees it.", "Not now", "Save"], at);
    const n = words.length + 2; assert.deepEqual(a.slice(1, n), m.slice(1, n), at + ": every row down to the box, in its place, in its size and its colours"); // (the ground, the icon and the rest)
    assert.deepEqual(line(a, ["y", "h", "says", "x"])[0], line(m, ["y", "h", "says", "x"])[0], at); assert.deepEqual(line(a.slice(-2), ["y"]), line(m.slice(-2), ["y"]), at + ": the buttons");
  }
});

test("CS5 the key's card does what the form did: what is sent, Details, the other type, a refusal, Not now; and the key is nowhere in the page", { skip, timeout: 240e3 }, async () => {
  const V = "sk_test_madeup", holds = (c) => c.p.evaluate((v) => document.documentElement.outerHTML.includes(v) || JSON.stringify({ ...localStorage, ...sessionStorage }).includes(v), V);
  let c = await keyAt("coder", SITE()), { p, card } = c; const save = card + " [data-secret-save]", open = () => p.locator(card + " .cd-key-more").evaluate((d) => d.open);
  await p.evaluate(() => { const f = window.gfKeys.chat; window.__drawn = 0; window.gfKeys.chat = (...x) => { window.__drawn++; return f(...x); }; }); assert.equal(await p.isDisabled(save), true); await p.fill(card + " #cdKeyIn", V); assert.equal(await p.isDisabled(save), false); c.st2.more.push({ type: "text", text: "One more thing." }); await p.waitForFunction(() => window.__drawn >= 2); // (the chat is drawn again under it)
  assert.equal(await p.inputValue(card + " #cdKeyIn"), V); assert.equal(await p.getAttribute(card + " #cdKeyIn", "type"), "password"); assert.equal(await holds(c), false); assert.equal(await p.locator(card).count(), 1);
  await p.click(save); await p.waitForFunction((s) => document.querySelector(s).value === "", card + " #cdKeyIn"); await p.waitForTimeout(200);
  assert.deepEqual(c.st2.saved, [{ host: "api.stripe.com", name: "Stripe", header: "Authorization", prefix: "Bearer", value: V }]); assert.deepEqual(c.st2.answers, [{ pid: "p1keyabc", choice: "saved", host: "api.stripe.com" }]);
  // Answered: one card, with nothing left to fill in or press.
  c.st2.more.push({ type: "permanswer", pid: "p1keyabc", choice: "saved" }); await p.waitForFunction((s) => !document.querySelector(s + ".is-live"), card); assert.equal(await p.locator(card).count(), 1); assert.equal(await p.locator(card + " :is(input, button, details)").count(), 0); await c.end();
  // Details: every field of before, and what they change is what is sent.
  c = await keyAt("coder", SITE()); ({ p, card } = c); await p.click(card + " summary"); assert.equal(await open(), true); assert.deepEqual(await p.locator(card + " .cd-el-l:visible").allInnerTexts(), ["Name (optional)", "Secret type", "Header", "Prefix"]);
  await p.fill(card + " #cdKeyHeader", "X-Api-Key"); await p.selectOption(card + " #cdKeyPrefix", ""); assert.equal(await p.innerText(card + " .cd-key-more code"), "X-Api-Key: <your key>"); await p.fill(card + " #cdKeyIn", V); await p.click(save); await p.waitForTimeout(300);
  assert.deepEqual(c.st2.saved, [{ host: "api.stripe.com", name: "Stripe", header: "X-Api-Key", prefix: "", value: V }]); await c.end();
  c = await keyAt("coder", SITE()); ({ p, card } = c); await p.click(card + " summary"); await p.selectOption(card + " #cdKeyType", "basic"); assert.deepEqual(await p.locator(card + " input:visible").evaluateAll((l) => l.map((e) => e.id)), ["cdKeyUser", "cdKeyPass", "cdKeyName"]);
  await p.fill(card + " #cdKeyUser", "ana"); await p.fill(card + " #cdKeyPass", V); await p.click(save); await p.waitForTimeout(300); assert.deepEqual(c.st2.saved, [{ host: "api.stripe.com", name: "Stripe", basic: true, username: "ana", password: V }]); await c.end();
  // A header that can't be used: Details opens by itself, with why. No name came: open from the start.
  c = await keyAt("coder", SITE(), {}, "that header can't carry a key: one word"); ({ p, card } = c); await p.fill(card + " #cdKeyIn", V); assert.equal(await open(), false); await p.click(save); await p.waitForSelector(card + " .cd-secret-err:visible"); assert.equal(await open(), true); assert.equal(c.st2.answers.length, 0); assert.equal(await holds(c), false);
  await p.click(card + " [data-secret-no]"); await p.waitForTimeout(300); assert.deepEqual(c.st2.answers, [{ pid: "p1keyabc", choice: "no" }]); c.errors.length = 0; await c.end();
  c = await keyAt("coder", SITE(), { name: "" }); ({ p, card } = c); assert.equal(await open(), true); assert.match(await p.innerText(card), /^Paste your api\.stripe\.com key/); await c.end();
  // A Mate's: the same key, sent as before.
  c = await keyAt("mate", SITE()); ({ p, card } = c); await p.fill(card + " #glKeyIn", V); assert.equal(await holds(c), false); await p.click(card + " [data-secret-save]"); await p.waitForTimeout(400);
  assert.deepEqual(c.st2.saved, [{ host: "api.stripe.com", name: "Stripe", header: "Authorization", prefix: "Bearer", value: V }]); assert.equal(c.st2.answers.length, 0); assert.equal(await holds(c), false); c.errors.length = 0; await c.end();
});

test("CS6 number 43, paying with Link: the order's gray card, its rows, buttons and edges; each press does what it did", { skip, timeout: 240e3 }, async () => {
  const LINK = { type: "wallet", id: "wl1", name: "Link", account: "link", url: "https://app.link.com/activity/approve/x", site: "studio.example.com", total: "$38.50", reason: "Studio Clamp Light", purchase: "bbbbbbbbb" };
  const PAY = { type: "approval", id: "ap1", step: "place the order", kind: "order", site: "studio.example.com", order: { reason: "Studio Clamp Light", total: "$38.50", payWith: "Visa ending 4242", delivery: "Thursday", items: [{ name: "Studio Clamp Light" }] } };
  const at = (e, site, api) => openChat(b, "mate", [{ type: "user", text: "Buy the clamp light", at: T }, { type: "text", text: "It’s in the cart." }, e, { type: "done", text: "", at: T + 2000 }], { site, api });
  const its = ".cd-secret-t, .mso-at, .mso-row, .mso-row > *, .mso-why, .cd-secret-btns > *";
  for (const [where, site] of WHERE) {
    const got = []; for (const e of [LINK, PAY]) { const c = e === PAY ? await show("mate", "It’s in the cart.", structuredClone(PAY), site) : await at(e, site); await c.p.waitForSelector(c.A + ".mso .cd-secret-btns"); got.push(await rows(c, ".mso", its)); await c.end(); }
    const [l, o] = got, look = (r) => [r.x, r.w, r.h, r.look], one = (k, re) => k.find((r) => re.test(r.says)), row = (k, re) => k.find((r) => /^mso-row/.test(r.cls) && re.test(r.says)); assert.ok([...l, ...o].every((r) => r.in), where + ": nothing cut off");
    assert.deepEqual(l.filter((r) => r.says && !/^mso-row/.test(r.cls)).map((r) => r.says), ["Studio Clamp Light", "studio.example.com", "Pay with", "Link", "Total", "$38.50", "Link asks you on its own page, then gives a card for this order only. Nothing is paid before that.", "Open Link", "I approved it", "Don’t buy it"], where);
    assert.deepEqual(line(l.slice(0, 3), ["h"]), line(o.slice(0, 3), ["h"]), where + ": the card, its name and the shop"); assert.deepEqual(look(row(l, /^Pay with/)), look(row(o, /^Pay with/)), where);
    assert.deepEqual(look(one(l, /^Open Link$/)), look(one(o, /^Pay \$38\.50$/)), where + ": the black one"); assert.deepEqual(look(one(l, /^I approved it$/)), look(one(o, /^Cancel$/)), where + ": the white one");
    const [y, n, no] = l.slice(-3); assert.ok(y.y + y.h <= n.y && n.y + n.h <= no.y, where + ": one under the other"); assert.match(no.look, /\| rgba\(0, 0, 0, 0\) \|/, where + ": the third is plain text");
  }
  for (const [name, said] of [["I approved it", "I approved it in Link."], ["Don’t buy it", "I won’t approve it. Don’t buy it."]]) {
    const st = [], c = await at(LINK, SITE(), (k, body) => { if (/^POST .*\/message$/.test(k)) { st.push(body); return { ok: true, queued: true }; } return undefined; }), a = c.p.locator(c.A + ".mso .cd-secret-btns > a");
    assert.deepEqual([await a.getAttribute("href"), await a.getAttribute("target"), await a.getAttribute("rel")], [LINK.url, "_blank", "noopener noreferrer"]);
    await c.p.locator(c.A + ".mso button", { hasText: name }).click(); await c.p.waitForTimeout(400); assert.equal(st.length, 1); assert.equal(st[0].text, said); c.errors.length = 0; await c.end();
  }
});
