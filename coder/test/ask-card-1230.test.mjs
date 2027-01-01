// THE ASK CARD ON THE PAGE (2026-12-30, public/ask-card.js): one card for everything set to Ask, Coder's and the Mates', on a phone and on a computer, in
// light and dark: what it says, its three answers, the note, the keys and what stays when it is answered. In Chromium with a stand-in server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { CODER, MATE, chatOf } from "./fixtures/ask-cards.mjs";

const NEED = process.env.CODER_TESTS_NEED_BROWSER, skip = chromium ? false : NEED ? false : "no browser here";
let b; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const SITE = (o = {}) => ({ width: 1180, height: 800, touch: false, ua: undefined, ...o }), of = (l, n) => structuredClone(l.find((x) => x[0] === n)), clone = (x) => structuredClone(x);
const open = (who, name, o = {}) => { const [, says, e] = of(who === "mate" ? MATE : CODER, name), c = chatOf(who, says, e); return openChat(b, who, c.events, { ...c.o, ...o, project: { ...c.o.project, ...o.project } }); };
/** What a card says and looks like. */
const look = (c) => c.p.evaluate((A) => {
  const e = document.querySelector(A + ".gf-askc.is-live"); if (!e) return null;
  const t = (q) => [...e.querySelectorAll(q)].map((x) => x.innerText.trim()), r = e.getBoundingClientRect(), box = e.querySelector("[data-ask-in]");
  return { q: t(".gf-askc-q")[0], lines: t(".gf-askc-l"), box: box ? box.innerText : "", buttons: t("button:not([hidden])"), role: e.getAttribute("role"), name: e.getAttribute("aria-label"), icon: e.querySelector(".gf-askc-ic").innerHTML.replace(/<svg[^>]*>/g, ""), wide: e.scrollWidth <= e.clientWidth + 1 && r.right <= innerWidth && r.left >= 0,
    n: document.querySelectorAll(A + ".gf-askc.is-live").length, old: document.querySelectorAll(A + ".cd-permin, " + A + ".cd-approve, " + A + ".cd-pl-opts").length };
}, c.A);
const icons = (c) => c.p.evaluate(() => Object.fromEntries(Object.entries(window.gfAskCard.icons).map(([k, h]) => { const d = document.createElement("div"); d.innerHTML = h; return [k, d.innerHTML.replace(/<svg[^>]*>/g, "")]; })));
const answers = (c, re) => c.st.sent.filter(([k]) => re.test(k)).map((x) => x[1]);
const NOT_THERE = /don.t ask again|always|for this session|not now|allow once|\bYes\b/i;

const CODER_SAYS = {
  command: ["Run this command?", "command", /^npm install stripe$/], "long-command": ["Run this command?", "command", /^echo step 1\n/], edit: ["Edit cart.js?", "tool", /^- total = sum - off - off\n\+ total = sum - off$/], create: ["Create prices.js?", "tool", /mug: 12/],
  "outside-file": ["Create list.txt?", "tool", /Mugs: 12/], "read-outside": ["Read this file?", "tool", /^\/Users\/ana\/Documents\/notes\.txt$/], "web-page": ["Open docs.stripe.com?", "tool", /^https:\/\/docs\.stripe\.com\/payments\/checkout\?lang=node$/], "web-search": ["Search the web?", "tool", /^stripe checkout with express$/],
  browser: ["Open shop.example.com?", "tool", /^https:\/\/shop\.example\.com\/cart\?item=mug$/], "browser-step": ["Upload this file?", "tool", /^mug\.png, 240 KB$/], connector: ["Create this issue in Linear?", "logo", /The discount is taken off twice[\s\S]*Priority: 2[\s\S]*Seen in cart\.js/], "connector-file": ["Send this file to Linear?", "logo", /^report\.pdf$/],
  push: ["Push this branch?", "", /git push origin fix-discount/], "pull-request": ["Open this pull request?", "", /Take the discount off once[\s\S]*The total took it off twice/], page: ["Make this page public?", "tool", /^\s*Downloads: it can save a file/], schedule: ["Run “Check the shop” every weekday at 10:00 AM?", "tool", /^Open the shop and say whether it works/],
  "wake-up": ["Wake up the loop later?", "tool", /see whether the build finished/], memory: ["Keep in memory?", "tool", /^Prices are in euros$/], helper: ["Run this command?", "command", /^wc -w notes\.md$/], "outside-sandbox": ["Run this command outside the sandbox?", "command", /^docker compose up -d$/], "sandbox-site": ["Let this command reach registry.example.com?", "command", /^npm install mugs$/],
};
const MATE_SAYS = {
  connector: ["Add this page to Notion?", "logo", /^Miami packing list\nHat, towel, sunscreen, charger$/], edit: ["Edit Miami packing list.md?", "tool", /^- Towel\n\+ Towel\n\+ Sunscreen$/], create: ["Create Miami budget.md?", "tool", /^\+ Flight 210\n\+ Hotel 640\n\+ Food 300$/], command: ["Run this command?", "command", /^mogrify -resize 1200 \*\.jpg$/], post: ["Post this review?", "tool", /Great pasta/], upload: ["Upload this file?", "tool", /passport\.jpg/],
  cancel: ["Cancel this booking?", "tool", /Booking 48213/], step: ["Click “Send request”?", "tool", /Name: Ana Silva\nPhone: 555 0100/], schedule: ["Run “Morning news” every day at 8:00 AM?", "tool", /Tell me the news in three lines/], page: ["Make this page public?", "tool", null], delete: ["Delete the folder old forever?", null, /rm -r old/],
};
function check(name, x, [q, icon, box], ic) {
  assert.ok(x, name + ": the card is there"); if (q instanceof RegExp) assert.match(x.q, q, name); else assert.equal(x.q, q, name);
  assert.deepEqual([x.role, x.name, x.n, x.old, x.wide], ["group", x.q, 1, 0, true], name + ": one card, named by its question, inside the chat");
  assert.deepEqual(x.buttons.filter((t) => t !== "Show all"), ["Decline", "Allow", "Add a note instead"], name);
  if (box) assert.match(x.box, box, name); assert.doesNotMatch([x.q, ...x.lines, ...x.buttons].join("\n"), NOT_THERE, name);
  if (icon === "logo") assert.match(x.icon, /cx-badge/, name); else if (icon) assert.equal(x.icon, ic[icon], name + ": " + icon);
}

for (const [where, site] of [["phone", {}], ["computer", SITE()]]) {
  test("AC1 " + where + ": every kind of thing Coder asks: its question, its icon, exactly what will be run or sent, and the same three answers", { skip, timeout: 240e3 }, async () => {
    const c = await open("coder", CODER[0][0], { site }), ic = await icons(c);
    for (const [i, [name, , e]] of CODER.entries()) {
      if (i) c.st.ev.push({ type: "permanswer", pid: CODER[i - 1][2].pid, choice: "yes", at: T + 4000 + i }, clone(e));
      await c.p.waitForSelector(c.A + '.gf-askc.is-live[data-ask="' + e.pid + '"]', { timeout: 20000 }); check(name, await look(c), CODER_SAYS[name], ic);
    }
    await c.end();
  });
  test("AC2 " + where + ": the Mates' the same, with every warning and fact kept", { skip, timeout: 240e3 }, async () => {
    for (const [name] of where === "phone" ? MATE : MATE.slice(0, 3)) {
      const c = await open("mate", name, { site }), x = await look(c); check(name, x, MATE_SAYS[name], await icons(c)); const all = x.lines.join("\n");
      for (const t of { step: ["This sends something in your name.", "On clinic.example.com", "It sends your name and phone number.", "Your setting for clinic.example.com says to ask first."], cancel: ["This can’t be undone.", "On hotel.example.com"], upload: ["It has your name and ID number in it.", "To airline.example.com"], post: ["On google.com. Anyone can see it."], delete: ["12 files. You can’t get them back."], page: ["“Miami trip”", "Anyone with the link can open it."] }[name] || []) assert.ok(all.includes(t), name + " says: " + t + " in " + all);
      await c.end();
    }
  });
}

test("AC2c a new file: a Mate's card is Coder's (2026-12-31): the same rows, the same green box, size and buttons, on a computer and a phone, light and dark; one that is there already is not called new", { skip, timeout: 240e3 }, async () => {
  const lines = ["+Flight 210", "+Hotel 640", "+Food 300"], C = of(CODER, "create"), M = of(MATE, "create"); Object.assign(C[2], { path: "/work/trips/Miami budget.md", why: "Do you want to create Miami budget.md?", change: { kind: "create", add: 3, del: 0, lines } }); C[1] = M[1];
  const looks = (c) => c.p.evaluate((A) => { const k = document.querySelector(A + ".gf-askc.is-live"), css = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(), o = k.getBoundingClientRect(); return [e.className.replace(/\bcd-\S+\s*/g, "").trim(), Math.round(r.left - o.left), Math.round(r.top - o.top), Math.round(r.width), Math.round(r.height), s.font, s.color, s.backgroundColor, s.borderRadius, s.padding]; };
    return { rows: [k, ...k.querySelectorAll(".gf-askc-q, .gf-askc-l, [data-ask-in], [data-ask-in] > div, button:not([hidden])")].map(css), said: [...k.querySelectorAll(".gf-askc-l")].map((x) => x.innerText.trim()), q: k.querySelector(".gf-askc-q").innerText.trim(), html: k.querySelector("[data-ask-in]").innerHTML }; }, c.A);
  for (const [at, o] of [["computer", SITE()], ["phone", {}], ["dark", SITE({ dark: true })]]) {
    const got = []; for (const [who, [, says, e]] of [["coder", C], ["mate", M]]) { const c0 = chatOf(who, says, clone(e)), c = await openChat(b, who, c0.events, { ...c0.o, ...o }); got.push(await looks(c)); await c.end(); }
    const [a, m] = got; assert.equal(m.q, a.q, at); assert.deepEqual([a.said[1], m.said], ["A new file, 3 lines", ["In Travel’s folder", "A new file, 3 lines"]], at); assert.equal(m.html, a.html, at + ": the box");
    assert.equal(m.rows.length, a.rows.length, at); const width = (l) => (/gf-askc-[ql]/.test(l[0]) ? [...l.slice(0, 3), ...l.slice(4)] : l); assert.deepEqual(m.rows.map(width), a.rows.map(width), at + ": every row in its place, in its size and its colours");
  }
  const say = async (card) => { const m = of(MATE, "create"); m[2].card = { ...m[2].card, ...card }; const c0 = chatOf("mate", m[1], m[2]), c = await openChat(b, "mate", c0.events, { ...c0.o, ...SITE() }), x = await look(c); await c.end(); return [x.q, x.lines, x.box]; };
  const box = "+ Flight 210\n+ Hotel 640\n+ Food 300";
  assert.deepEqual(await say({ fresh: undefined, lines: ["It replaces the file that is there now."] }), ["Write Miami budget.md?", ["In Travel’s folder", "It replaces the file that is there now."], box]);
  assert.deepEqual(await say({ at: "trips/Miami budget.md" }), ["Create Miami budget.md?", ["In Travel’s folder: trips/Miami budget.md", "A new file, 3 lines"], box]);
  assert.deepEqual(await say({ fresh: undefined, own: undefined, lines: undefined, at: "/data/Miami budget.md" }), ["Write Miami budget.md?", ["/data/Miami budget.md"], box]);
  assert.deepEqual(await say({ change: { kind: "create", add: 0, del: 0, lines: [] } }), ["Create Miami budget.md?", ["In Travel’s folder", "A new, empty file"], "(an empty file)"]);
  assert.deepEqual((await say({ change: undefined })).slice(0, 2), ["Write Miami budget.md?", ["A new file in Travel’s folder."]], "a machine with older code sends no lines: as before");
});

test("AC2d a step on a website: Coder's card is a Mate's (2026-12-31): the button by its name, the site, what it means; the same rows, sizes and colours, on a computer and a phone, light and dark", { skip, timeout: 240e3 }, async () => {
  const says = "Everything is ready.", risk = (r, what, o = {}) => ({ type: "permission", pid: "p-step", tool: "browser_risk", risk: r, site: "shop.example.com", what, why: "A high-risk step: Coder's browser asks before it, even on an allowed site.", ...o });
  const step = { type: "approval", id: "a-step", step: "Click the button “Delete account”", site: "shop.example.com", url: "", warn: "This can’t be undone." };
  const looks = (c) => c.p.evaluate((A) => { const k = document.querySelector(A + ".gf-askc.is-live"), o = k.getBoundingClientRect(); return [k, ...k.querySelectorAll(".gf-askc-q, .gf-askc-l, button:not([hidden])")].map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [e.className.replace(/\bcd-\S+\s*/g, "").trim(), e === k ? "" : e.innerText.trim(), Math.round(r.left - o.left), Math.round(r.top - o.top), Math.round(r.width), Math.round(r.height), s.font, s.color, s.backgroundColor, s.borderRadius, s.padding]; }); }, c.A);
  for (const [at, o] of [["computer", SITE()], ["phone", {}], ["dark", SITE({ dark: true })]]) {
    const got = []; for (const [who, e] of [["coder", risk("delete", 'Click "Delete account" (a permanent deletion)')], ["mate", step]]) { const c0 = chatOf(who, says, clone(e)), c = await openChat(b, who, c0.events, { ...c0.o, ...o }); got.push(await looks(c)); await c.end(); }
    assert.deepEqual(got[0], got[1], at); assert.deepEqual(got[0].slice(1, 4).map((r) => r[1]), ["Click “Delete account”?", "This can’t be undone.", "On shop.example.com"], at);
  }
  const say = async (e) => { const c0 = chatOf("coder", says, e), c = await openChat(b, "coder", c0.events, { ...c0.o, ...SITE() }), x = await look(c); await c.end(); return [x.q, x.lines.filter(Boolean), x.box || ""]; };
  for (const [e, want] of [
    [risk("authorize", 'Click "Install app" (grants an authorization)'), ["Click “Install app”?", ["This gives an app access.", "On shop.example.com"], ""]],
    [risk("download", 'Click "Download prices" (downloads a file)'), ["Click “Download prices”?", ["On shop.example.com", "Saved in your Downloads folder"], ""]],
    [risk("download", 'Download "prices (1).csv" from shop.example.com (2 KB)', { site: undefined }), ["Download this file?", ["From shop.example.com", "Saved in your Downloads folder"], "prices (1).csv, 2 KB"]],
    [risk("sensitive", 'Type into a sensitive field ("IBAN")'), ["Type into “IBAN”?", ["On shop.example.com", "This field is for private details."], ""]],
    [risk("delete", 'Click "Delete account" (a permanent deletion)', { site: undefined }), ["Click “Delete account”?", ["This can’t be undone."], ""]], // (a computer with older code sends no site)
    [risk("checker", "left click ref_4", { why: "It would delete everything." }), ["Do this in the browser?", ["On shop.example.com", "It would delete everything."], "left click ref_4"]],
  ]) assert.deepEqual(await say(e), want);
});

test("AC2b a connector's card from a machine with older code: its logo is found on the person's own list, once, never by a name alone; and no code words for why", { skip, timeout: 240e3 }, async () => {
  const card = () => ({ tool: "connector", hookTool: "mcp__supabase__list_projects", what: "Use Supabase: List projects", input: "{}", why: "Coder requested permissions to use mcp__supabase__list_projects, but you haven't granted it yet."});
  for (const [what, list, src] of [["the catalog's", [{ id: "c1", name: "Supabase", status: "ok", logo: "supabase.svg" }], "/logos/supabase.svg"], ["one of their own with that name", [{ id: "c1", name: "Supabase", status: "ok", custom: true }], ""], ["two with that name", [{ id: "c1", name: "Supabase", status: "ok", logo: "supabase.svg" }, { id: "c2", name: "Supabase", status: "ok", custom: true }], ""], ["not on the list", [{ id: "c1", name: "Linear", status: "ok", logo: "linear.svg" }], ""]]) {
    let asked = 0; const base = of(CODER, "connector")[2], e = { ...base, ...card() }; delete e.logo; delete e.displayName; const ch = chatOf("coder", "I’ll look.", e);
    const c = await openChat(b, "coder", ch.events, { ...ch.o, site: SITE(), api: (k) => { if (k === "GET /api/coder/connectors") { asked++; return { ok: true, connectors: list, catalog: [] }; } return undefined; } });
    await c.p.waitForSelector(c.A + ".gf-askc.is-live"); if (src) await c.p.waitForSelector(c.A + '.gf-askc-ic img[src="' + src + '"]'); else await c.p.waitForTimeout(700);
    const x = await look(c); assert.equal(x.q, "List projects in Supabase?", what); assert.deepEqual(x.lines.filter(Boolean), [], what + ": no computer talk"); assert.equal(/<img/.test(x.icon), !!src, what); if (process.env.SHOT && src) await c.p.screenshot({ path: process.env.SHOT }); assert.ok(asked <= 2, what + ": asked for once (" + asked + ")"); await c.end();
  }
});

test("AC3 Coder: Allow and Decline each send one answer, a double press too, and nothing else; Decline opens no field", { skip, timeout: 120e3 }, async () => {
  for (const [name, press, choice] of [["command", "Allow", "yes"], ["edit", "Decline", "no"], ["connector", "Decline", "no"]]) {
    const c = await open("coder", name, { site: SITE() }), e = of(CODER, name)[2];
    await c.p.dblclick(c.A + ".gf-askc button:text-is('" + press + "')"); await c.p.waitForTimeout(400);
    const got = answers(c, /\/answer$/); assert.equal(got.length, 1, name); assert.deepEqual([got[0].pid, got[0].choice, got[0].comment || ""], [e.pid, choice, ""]);
    assert.equal(await c.p.$(c.A + "[data-ask-note]"), null, "no field by itself"); assert.equal(await c.p.$(c.A + ".gf-askc.is-live"), null, "no card stays");
    await c.end();
  }
});

test("AC4 the note, Coder's and a Mate's, on a phone and a computer, light and dark: the field has the keys, Back and Escape keep its words, and “Decline and send” sends them once", { skip, timeout: 240e3 }, async () => {
  for (const [who, name, w, dark] of [["coder", "command", "phone", false], ["coder", "edit", "site", true], ["mate", "connector", "phone", true], ["mate", "edit", "site", false]]) {
    const c = await open(who, name, { site: w === "phone" ? { dark } : SITE({ dark }) }), { p, A } = c, at = [who, name, w].join(" "), F = A + "[data-ask-note]", SEND = A + "[data-ask-send]", whom = who === "mate" ? "Travel" : "Coder";
    await p.click(A + "[data-ask-add]"); assert.equal(await p.getAttribute(F, "placeholder"), "Tell " + whom + " what to do instead", at); assert.ok(await p.evaluate((q) => document.activeElement === document.querySelector(q), F), at + ": it has the keys");
    assert.deepEqual((await look(c)).buttons.filter(Boolean), ["Back", "Decline and send"], at); assert.equal(await p.isDisabled(SEND), true, "no words yet"); await p.keyboard.type("   "); assert.equal(await p.isDisabled(SEND), true, "only spaces");
    await p.fill(F, "Use the test keys"); assert.equal(await p.isDisabled(SEND), false);
    await p.click(A + "[data-ask-back]"); assert.equal(await p.$(F), null); assert.ok(await p.evaluate((q) => document.activeElement === document.querySelector(q), A + "[data-ask-add]"), at + ": the focus is back on its button");
    await p.click(A + "[data-ask-add]"); assert.equal(await p.inputValue(F), "Use the test keys", at + ": kept"); await p.keyboard.press("Escape"); assert.equal(await p.$(F), null); assert.deepEqual(answers(c, /\/(answer|approve)$/), [], at + ": Escape only closes it");
    await p.click(A + "[data-ask-add]"); const h = (await c.box("[data-ask-note]")).h; await p.keyboard.type(", and add a line about them to the readme, please, where the other keys are, with a short example of each of the two that we use now."); const g = await c.box("[data-ask-note]"); assert.ok(g.h > h, at + ": it grows");
    if (w === "phone") assert.equal(await c.css("[data-ask-note]", "fontSize"), "16px", "an iPhone doesn't zoom in");
    // (A redraw while typing: the words, the cursor and the keys stay.)
    await p.evaluate((q) => document.querySelector(q).setSelectionRange(3, 3), F); c.st.ev.push({ type: "note", text: "Still here.", at: T + 5000 }); await p.waitForTimeout(who === "coder" ? 2500 : 500);
    assert.deepEqual(await p.evaluate((q) => { const f = document.querySelector(q); return [document.activeElement === f, f.selectionStart, f.value.startsWith("Use the test keys, and")]; }, F), [true, 3, true], at);
    const s = await p.evaluate((q) => { const rgb = (x) => x.match(/[\d.]+/g).slice(0, 3).map(Number), lum = (c) => { const [r, g, b] = c.map((v) => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; }, ratio = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m); return (x + .05) / (y + .05); };
      const e = document.querySelector(q), cs = (s) => getComputedStyle(e.querySelector(s)), bg = getComputedStyle(e).backgroundColor, l = e.querySelector(".gf-askc-l:not(.gf-askc-w)"); return { bg, field: ratio(cs("[data-ask-note]").color, cs(".gf-askc-f").backgroundColor), send: ratio(cs("[data-ask-send]").color, cs("[data-ask-send]").backgroundColor), back: ratio(cs("[data-ask-back]").color, cs("[data-ask-back]").backgroundColor), line: l ? ratio(getComputedStyle(l).color, bg) : 9 }; }, A + ".gf-askc");
    assert.equal(s.bg, dark ? "rgb(49, 49, 49)" : "rgb(239, 239, 239)", at); for (const k of ["field", "send", "back", "line"]) assert.ok(s[k] >= 4.5, at + " " + k + " " + s[k]);
    await p.dblclick(SEND); await p.waitForTimeout(400); const got = answers(c, /\/(answer|approve)$/); assert.equal(got.length, 1, at + ": once");
    if (who === "coder") assert.deepEqual([got[0].choice, got[0].comment.slice(0, 22)], ["no", "Use the test keys, and"], at); else assert.deepEqual([got[0].id, got[0].decision, got[0].note.slice(0, 22)], [of(MATE, name)[2].id, "deny", "Use the test keys, and"], at);
    await c.end();
  }
});

test("AC5 the keys: Enter is Allow and Escape is Decline while nothing is typed in; not in the message box, and in the note Enter sends it", { skip, timeout: 120e3 }, async () => {
  for (const [key, choice] of [["Enter", "yes"], ["Escape", "no"]]) {
    const c = await open("coder", "command", { site: SITE() }); await c.p.evaluate(() => document.activeElement && document.activeElement.blur()); await c.p.keyboard.press(key); await c.p.waitForTimeout(400);
    assert.deepEqual(answers(c, /\/answer$/).map((x) => x.choice), [choice], key); await c.end();
  }
  const c = await open("coder", "command", { site: SITE() }), { p, A } = c;
  await p.keyboard.press("1"); await p.keyboard.press("2"); await p.waitForTimeout(200); assert.deepEqual(answers(c, /\/answer$/), [], "a digit does nothing");
  await p.click(A + "[data-ask-add]"); await p.keyboard.type("One"); await p.keyboard.press("Shift+Enter"); await p.keyboard.type("Two"); assert.equal(await p.inputValue(A + "[data-ask-note]"), "One\nTwo"); await p.keyboard.press("Enter"); await p.waitForTimeout(400);
  assert.deepEqual(answers(c, /\/answer$/).map((x) => [x.choice, x.comment]), [["no", "One\nTwo"]]); await c.end();
});

test("AC6 something long: its first rows and “Show all”, then all of it in a box the keyboard can scroll", { skip, timeout: 60e3 }, async () => {
  const c = await open("coder", "long-command", {}), { p, A } = c, cut = await c.box("[data-ask-in]"); assert.ok(cut.h <= 220, String(cut.h)); assert.equal((await p.innerText(A + ".gf-askc-all")).trim(), "Show all");
  await p.click(A + ".gf-askc-all"); const all = await c.box("[data-ask-in]"); assert.ok(all.h > cut.h); assert.equal(await p.getAttribute(A + "[data-ask-in]", "tabindex"), "0"); assert.equal(await p.isVisible(A + ".gf-askc-all"), false);
  assert.match((await look(c)).lines.join() + (await p.innerText(A + ".gf-askc")), /Also opens, for this command only: api\.example\.com/); await c.end();
});

test("AC7 answered: a quiet line, a No with its note in quotes under it as in Coder, no card; old chats' lines read well too", { skip, timeout: 120e3 }, async () => {
  const cmd = of(CODER, "command")[2], con = of(MATE, "connector")[2]; cmd.id = "s1";
  const c = await openChat(b, "coder", [{ type: "user", text: "Go.", at: T }, { type: "bash", id: "s1", tool: "bash", command: "npm install stripe", at: T + 1 }, cmd, { type: "permanswer", pid: cmd.pid, choice: "no", comment: "Use the version we already have.", at: T + 2 }, { type: "result", id: "s1", code: -1, ran: false, output: "Not run: you said no.", at: T + 3 }, { type: "done", text: "All right.", at: T + 4 }], { site: SITE() });
  const t = await c.p.innerText(c.A + ".cd-thread"); assert.match(t, /Declined/); assert.match(t, /“Use the version we already have\.”/); assert.doesNotMatch(t, /rejected/i); assert.equal(await c.p.$(c.A + ".gf-askc"), null); await c.end();
  const old = (s) => ({ type: "user", text: s, at: T + 2, card: true }), m = await openChat(b, "mate", [{ type: "user", text: "Go.", at: T }, con, old("Denied: " + con.step + "\n\nPut it in my notes."), { type: "done", text: "Done.", at: T + 3 }, { ...of(MATE, "command")[2] }, old("Denied: " + of(MATE, "command")[2].step), { type: "done", text: "Left it.", at: T + 4 }, { ...of(MATE, "edit")[2] }, old("Allowed: " + of(MATE, "edit")[2].step), { type: "done", text: "It’s in.", at: T + 5 }], {});
  const lines = await m.p.$$eval(m.A + ".gf-askc-done", (l) => l.map((x) => x.innerText.trim())); assert.deepEqual(lines, ["Allowed Edit Miami packing list.md"]);
  assert.deepEqual(await m.p.$$eval(m.A + ".cd-rejline", (l) => l.map((x) => x.innerText.replace(/\s+/g, " ").trim())), ["Add this page to Notion · Declined “Put it in my notes.”", "mogrify -resize 1200 *.jpg · Declined"]); assert.equal(await m.p.locator(m.A + ".cd-thread .cd-user .cd-bubble").count(), 1, "the note is no message of its own"); assert.doesNotMatch(await m.p.innerText(m.A + ".cd-thread"), /Denied:|Allowed:/); await m.end();
});

test("AC8 two at once: each has its own card or waits its turn, one press answers one; a card of its own (a plan, a payment, a code) is not this one", { skip, timeout: 60e3 }, async () => {
  const [, says, e] = of(CODER, "command"), h = of(CODER, "helper")[2], ch = chatOf("coder", says, e), c = await openChat(b, "coder", [...ch.events, h], { ...ch.o, site: SITE() });
  await c.p.click(c.A + ".gf-askc.is-live .gf-askc-yes >> nth=0"); await c.p.waitForTimeout(400); assert.equal(answers(c, /\/answer$/).length, 1); assert.ok(await c.p.$(c.A + ".gf-askc.is-live"), "the other still waits");
  assert.deepEqual(await c.p.evaluate(() => [{ tool: "plan" }, { tool: "secret_scan" }, { tool: "browser_password" }, { tool: "exit_worktree", keepRemove: true }, { tool: "gloopy", kind: "saved" }, { tool: "bash" }].map(window.gfAskCard.is)), [false, false, false, false, false, true]);
  assert.deepEqual(await c.p.evaluate(() => { const X = { say: String, plain: String, see: String, hidden: () => false }; return [{ kind: "price", step: "x" }, { kind: "tool", order: {}, step: "x" }, { cat: "login", step: "x" }, { cat: "security", step: "x" }, { card: { kind: "codes", title: "x" }, step: "x" }].map((x) => window.gfAskCard.mate(x, X)); }), [null, null, null, null, null]);
  await c.end();
});

test("AC9 at 360 wide and in a narrow window nothing is cut off, with the note open too", { skip, timeout: 90e3 }, async () => {
  for (const [who, name, site] of [["coder", "pull-request", { width: 360 }], ["mate", "step", { width: 360 }], ["coder", "edit", SITE({ width: 900 })], ["mate", "upload", SITE({ width: 1440 })]]) {
    const c = await open(who, name, { site }), fits = () => c.p.evaluate((A) => { const e = document.querySelector(A + ".gf-askc"), r = e.getBoundingClientRect(); return [...e.querySelectorAll("button:not([hidden]), .gf-askc-q, .gf-askc-l, textarea")].filter((x) => { const q = x.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1 || (x.tagName === "BUTTON" && x.scrollWidth > x.clientWidth + 3); }).map((x) => x.className); }, c.A);
    assert.deepEqual(await fits(), [], name); await c.p.click(c.A + "[data-ask-add]"); assert.deepEqual(await fits(), [], name + ", the note"); await c.end();
  }
});

test("AC10 in the desktop app and the phone app it is there too: their own rules for the sign-in page never reach it", { skip, timeout: 60e3 }, async () => {
  const c = await open("coder", "command", { site: SITE() }); await c.p.evaluate(() => { for (const e of [document.documentElement, document.body]) e.classList.add("gf-desktop", "gf-inapp"); });
  assert.equal(await c.p.isVisible(c.A + ".gf-askc.is-live"), true); assert.equal(await c.css(".gf-askc", "borderTopWidth"), "0px"); assert.equal(await c.css(".gf-askc", "boxShadow"), "none"); await c.end();
});
