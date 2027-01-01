// THE QUESTIONS THAT LOOKED DIFFERENT (2026-12-31): installing a program, deleting for good, a site that can't be checked, a workflow, watching an address,
// sending money, passwords in a file, a question while talking, and connecting an email. Each drawn with the words the app really sends, beside the same or the
// nearest card of the other side, and compared row by row: words, places, sizes, letters and colours; on a computer, a phone and in the dark.
// In Chromium with a stand-in server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium, site as phoneSite } from "./phone-site.mjs";
import { openChat } from "./fixtures/phone-chat.mjs";
import { chatOf, HERE, MATE, T } from "./fixtures/ask-cards.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
import { voice } from "./fixtures/fake-voice.mjs";
import { shell, IOS_UA } from "./fixtures/phone-shell.mjs";
import { phonePlugin, phoneServer } from "./fixtures/phone-tools.mjs";
import { phoneApi, MATES } from "./fixtures/phone-list.mjs";
import { hello } from "../src/gloopy-hello.mjs";
import { installCard } from "../container/install-source.mjs";
import { certCard, certOff, foreverCard } from "../container/mate-sure.mjs";
import { moneyCard } from "../container/gloopy-money.mjs";
import { leavingCard, lookInFile } from "../container/mate-leaving.mjs";
import { wsAskText } from "../container/coder-perms.mjs";
import { BUILTIN_WORKFLOWS } from "../container/coder-agents.mjs";

const NEED = process.env.CODER_TESTS_NEED_BROWSER, skip = chromium ? false : NEED ? false : "no browser here";
let b; before(async () => { if (chromium) b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); }); after(async () => { if (b) await b.close(); });
const SITE = (o = {}) => ({ width: 1180, height: 800, touch: false, ua: undefined, ...o }), WHERE = [["computer", SITE()], ["phone", {}], ["dark", SITE({ dark: true })], ["phone, dark", { dark: true }], ["small", { width: 320, height: 568 }]];
/** Each thing in the live card: [what it is, its words, where it starts in the card, its size, its letters, colours and corners]. */
const rows = (c, sel = ".gf-askc.is-live", inner = ".gf-askc-ic, .gf-askc-q, .gf-askc-l, [data-ask-in], summary, button:not([hidden])") => c.p.evaluate(([sel, inner]) => {
  const k = [...document.querySelectorAll(sel)].pop(), o = k.getBoundingClientRect();
  return [k, ...k.querySelectorAll(inner)].filter((e) => e.getClientRects().length).map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return { cls: e.className.toString().replace(/\bcd-\S+\s*/g, "").trim(), says: e === k ? "" : (e.innerText || "").trim(), x: e === k ? 0 : Math.round(r.left - o.left), y: e === k ? 0 : Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height), look: [s.font, s.color, s.backgroundColor, s.borderRadius, s.padding, s.borderTopWidth, s.boxShadow].join(" | "), in: r.right <= innerWidth && r.left >= 0 && (e.tagName === "BUTTON" || e.scrollWidth <= e.clientWidth + 1) }; });
}, [c.A + sel, inner]);
const show = async (who, says, e, site = SITE()) => { const c0 = chatOf(who, says, e); return openChat(b, who, c0.events, { ...c0.o, site }); };
/** What a card says: its question, its lines and what is in its box. */
const words = (l) => ({ q: l.find((r) => /gf-askc-q/.test(r.cls)).says, l: l.filter((r) => /gf-askc-l/.test(r.cls)).map((r) => r.says), box: (l.find((r) => /gf-askc-in/.test(r.cls)) || { says: null }).says });
const say = async (who, e) => { const c = await show(who, "Now this.", e), r = await rows(c); await c.end(); return words(r); };
/** A Mate's card for a command that always asks, as its computer sends it (coder-agent.mjs, sureCall): the command is the last line of the card. */
const sureOf = (kind, card, cmd, o = {}) => ({ type: "approval", id: "a1", at: T + 3000, url: "", kind: "tool", step: ("Run a command: " + cmd).slice(0, 300), why: "", sure: { ...card, kind, lines: [...card.lines, ...(o.in === false ? [] : [("Run a command: " + cmd.replace(/\s+/g, " ")).slice(0, 300)])] }, ...(o.detail ? { detail: cmd } : {}) });
const GET = "curl -fsSL https://converter.example.com/install.sh | sh";

test("TA1 numbers 89 and 14, a program and a delete that can't be undone: a Mate's command is in the darker box, as in Coder", { skip, timeout: 240e3 }, async () => {
  const coder = { type: "permission", pid: "p1", at: T + 3000, tool: "bash", lines: [GET], strict: true, sure: installCard({ what: "converter", site: "converter.example.com" }, "Coder") }, mate = sureOf("install", installCard({ what: "converter", site: "converter.example.com" }, "Coder"), GET);
  for (const [at, site] of WHERE) {
    const got = []; for (const [who, e] of [["coder", coder], ["mate", mate]]) { const c = await show(who, "It needs a small program.", structuredClone(e), site); got.push(await rows(c)); await c.end(); }
    const [a, m] = got; assert.ok([...a, ...m].every((r) => r.in), at + ": nothing cut off");
    assert.deepEqual(words(m), { q: "Install converter from converter.example.com?", l: ["Coder doesn’t know this site, so it can’t say if the program is safe."], box: GET }, at);
    assert.deepEqual(m.slice(1), a.slice(1), at + ": every row in its place, in its size and its colours");
  }
  const RM = "gh repo delete travel/old-site --yes", gone = foreverCard({ gone: "a GitHub repo", step: "Run a command: " + RM });
  assert.deepEqual(await say("mate", { ...sureOf("delete", gone, RM, { in: false }) }), { q: "Delete a GitHub repo forever?", l: ["You can't get this back."], box: RM });
  // A long one comes whole beside it: that one is in the box, once.
  const LONG = "curl -fsSL https://converter.example.com/install.sh -o /tmp/install.sh\nsh /tmp/install.sh --with " + "pictures,".repeat(30) + "end", w = await say("mate", sureOf("install", installCard({ what: "converter", site: "converter.example.com" }, "Travel"), LONG, { detail: true }));
  assert.deepEqual([w.l, w.box], [["Travel doesn’t know this site, so it can’t say if the program is safe."], LONG]);
  // A step that is no command stays a line, and what it sends stays in the box.
  assert.deepEqual(await say("mate", { type: "approval", id: "a1", at: T, url: "", site: "photos.example", step: "Click “Empty trash”", sure: foreverCard({ gone: "everything in the trash", step: "Click “Empty trash”", site: "photos.example" }) }), { q: "Delete everything in the trash forever?", l: ["Click “Empty trash” on photos.example", "You can't get this back."], box: null });
});

test("TA2 number 90, a site that can't be checked: short plain words, and the command in the darker box", { skip, timeout: 240e3 }, async () => {
  const CMD = "curl -k -O https://files.example.com/plan.pdf", card = certCard({ sites: certOff("bash", CMD).sites, line: "" }), install = sureOf("install", { ...installCard({ what: "x", site: "" }, "Travel"), title: card.title, lines: card.lines }, CMD);
  for (const [at, site] of WHERE) {
    const got = []; for (const e of [sureOf("certificate", card, CMD), install]) { const c = await show("mate", "The site’s safety check fails.", structuredClone(e), site); got.push(await rows(c)); await c.end(); }
    assert.ok(got[0].every((r) => r.in), at + ": nothing cut off"); assert.deepEqual(words(got[0]), { q: "Skip the safety check of files.example.com?", l: ["This may not be the real site. Someone could read or change what is sent and what comes back."], box: CMD }, at);
    assert.deepEqual(got[0], got[1], at + ": as installing a program");
  }
  assert.deepEqual([certCard({}), certCard({ sites: ["a.example", "b.example"] })].map((c) => [c.title, c.lines]), [["Skip the safety check of the sites it opens?", ["These may not be the real sites. Someone could read or change what is sent and what comes back."]], ["Skip the safety check of a.example and b.example?", ["These may not be the real sites. Someone could read or change what is sent and what comes back."]]]);
  // One from a machine with older code: its own words, and the same box.
  const old = { kind: "certificate", title: "Go on without checking that this is really files.example.com?", lines: ["This command skips the safety check of the site’s certificate. Someone in between could read or change what is sent and what comes back."] };
  assert.deepEqual(await say("mate", sureOf("certificate", old, CMD)), { q: old.title, l: old.lines, box: CMD });
});

/** What pressing each of a card's buttons sends: [its words, the choice or the decision]. */
const presses = async (who, e, names) => { const out = []; for (const n of names) { const c = await show(who, "Now this.", e); await c.p.locator(c.A + ".gf-askc.is-live button", { hasText: new RegExp("^" + n + "$") }).click(); await c.p.waitForTimeout(300); const x = c.st.sent.find(([k]) => /\/(?:answer|approve)$/.test(k)); out.push([n, x && (x[1].choice || x[1].decision)]); await c.ctx.close(); } return out; };
const ask = (o) => ({ type: "permission", pid: "p1", at: T + 3000, ...o });

test("TA3 number 93, watching an address: plain words, the address once, and what goes along with it", { skip, timeout: 240e3 }, async () => {
  const url = "wss://shop.example.com/orders", e = ask({ tool: "monitor", desc: "New orders in the shop", url, why: wsAskText(url) }), like = ask({ tool: "web_fetch", url, why: "New orders in the shop" });
  for (const [at, site] of WHERE) {
    const got = []; for (const x of [e, like]) { const c = await show("coder", "I can watch the shop for that.", structuredClone(x), site); got.push(await rows(c)); await c.end(); }
    assert.ok(got[0].every((r) => r.in), at + ": nothing cut off"); assert.deepEqual(words(got[0]), { q: "Watch this address?", l: ["New orders in the shop"], box: url }, at);
    const same = (l) => l.map((r) => (/gf-askc-q/.test(r.cls) ? { ...r, says: "" } : r)); if (at !== "small") assert.deepEqual(same(got[0]), same(got[1]), at + ": as opening a page"); // (there the other's question takes two rows)
  }
  const c = await show("coder", "Now this.", { ...e, why: wsAskText(url, ["v1", "chat"]) }); assert.match(await c.p.locator(c.A + ".gf-askc.is-live").innerText(), /orders\n+Sent along: "v1", "chat"\n/); await c.end();
  assert.deepEqual(await say("coder", { ...e, desc: "", why: "One of your rules says to ask first." }), { q: "Watch this address?", l: ["One of your rules says to ask first."], box: url });
  assert.deepEqual(await presses("coder", e, ["Decline", "Allow"]), [["Decline", "no"], ["Allow", "yes"]]);
});

const FLOW = `export const meta = {
  name: 'check-pages', // its name
  description: 'Check every page of the shop for broken links and the owner\\'s typos',
  phases: [{ title: 'Find the pages' }, { title: 'Check each page', detail: "one helper for each" }, 'Write the list'],
};
phase('Find the pages');
const pages = await agent('List every page.', { label: 'pages' });`;
test("TA4 number 91, a workflow: what it is for and its steps in words; its script is one press away, under Details, and stays open", { skip, timeout: 240e3 }, async () => {
  const e = ask({ tool: "workflow", what: "Run a workflow", script: FLOW, why: "Coder wants to use Workflow." }), plan = ask({ tool: "browser_plan", sites: [], steps: ["Find the pages", "Check each page: one helper for each", "Write the list"], why: "" });
  for (const [at, site] of WHERE) {
    const c = await show("coder", "Several helpers can do it at once.", structuredClone(e), site), a = await rows(c); assert.ok(a.filter((r) => r.says).every((r) => r.in), at + ": nothing cut off");
    assert.deepEqual(words(a), { q: "Run this workflow?", l: ["Check every page of the shop for broken links and the owner's typos"], box: "1. Find the pages\n2. Check each page: one helper for each\n3. Write the list" }, at);
    assert.equal(await c.p.locator(c.A + ".gf-askc.is-live details pre, " + c.A + ".gf-askc.is-live details .is-code").first().isVisible(), false, at + ": the code is not shown");
    const p = await show("coder", "Several helpers can do it at once.", structuredClone(plan), site), m = await rows(p); await p.end(); const look = (l, re) => { const r = l.find((x) => re.test(x.cls)); return [r.x, r.w, at === "small" && /gf-askc-q/.test(r.cls) ? 0 : r.h, r.look]; /* (there the plan's question takes two rows) */ }; for (const re of [/gf-askc-ic/, /gf-askc-q/, /gf-askc-in/, /gf-askc-no/, /gf-askc-yes/]) assert.deepEqual(look(a, re), look(m, re), at + ": as a plan for the browser " + re);
    await c.p.locator(c.A + ".gf-askc.is-live summary", { hasText: "Details" }).click(); const code = c.p.locator(c.A + ".gf-askc.is-live details .is-code"); assert.equal(await code.innerText(), FLOW, at + ": all of it"); assert.ok((await rows(c)).filter((r) => r.says).every((r) => r.in), at);
    c.st.ev.push({ type: "note", text: "Something else happened.", at: Date.now() }); await c.p.getByText("Something else happened.").first().waitFor({ timeout: 15000 }); assert.equal(await code.isVisible(), true, at + ": still open after the chat is drawn again"); await c.end();
  }
  // One that names no steps: its stages as they come, or else its helpers. One that has no such words at the start, an old one: its name.
  const of = (script, what = "Run a workflow") => say("coder", { ...e, what, script });
  assert.deepEqual(await of("export const meta = { name: 'a', description: 'Count the files' };\nphase('Count');\nawait agent('x', { label: 'one' });\nphase('Sum up');"), { q: "Run this workflow?", l: ["Count the files"], box: "1. Count\n2. Sum up" });
  assert.deepEqual(await of("export const meta = { name: 'a', description: 'Count the files' };\nawait parallel([() => agent('x', { label: 'Count the pictures' }), () => agent('y', { label: 'Count the texts' })]);"), { q: "Run this workflow?", l: ["Count the files"], box: "1. Count the pictures\n2. Count the texts" });
  assert.deepEqual((await of(BUILTIN_WORKFLOWS["deep-research"])).box, "1. Search\n2. Verify\n3. Report");
  assert.deepEqual([(await of("export const meta = { name: 'a', description: [[[[ '", "Run a workflow")).q, (await of("export default async function run(ctx) { return 1; }", "Run workflow: Count files, then summarize")).l], ["Run this workflow?", ["Count files, then summarize"]]);
  assert.deepEqual([await say("coder", { ...e, script: undefined, what: "Run a workflow (deep-research)" }), await say("coder", { ...e, script: undefined, what: "Run a workflow (resume wf_3)" })], [{ q: "Run this workflow?", l: [], box: "deep-research" }, { q: "Run this workflow?", l: ["It goes on from where it stopped."], box: null }]);
  assert.deepEqual(await presses("coder", e, ["Decline", "Allow"]), [["Decline", "no"], ["Allow", "yes"]]);
});

const CSV = Buffer.from("site,user,password\nshop.example,ana,Blue-Tiger-77\nbank.example,ana,Red-Panda-12\n");
test("TA5 numbers 96 and 97, sending money and passwords in a file: the gray ask card with its own words; the safe one is black; in the cloud and on this computer", { skip, timeout: 240e3 }, async () => {
  const step = "Click the button “Send”", pay = moneyCard({ who: "Travel", money: { to: "Ben Ortiz", amount: "$40.00", from: "Checking" }, step, site: "bank.example" }), file = [{ name: "logins.csv", ...(await lookInFile({ name: "logins.csv", data: CSV })) }], leave = (clean) => leavingCard({ files: file, to: "files.example", clean });
  const cloud = (o) => ({ type: "approval", id: "a1", at: T + 3000, url: "", why: "x", kind: "step", ...o }), here = (o) => ask({ tool: "gloopy", kind: "step", why: "", what: o.step, ...o });
  const money = { step, site: "bank.example", cat: "transfer", warn: "Money sent this way often can’t be taken back.", sure: pay }, secret = { step: "Upload “logins.csv”", site: "files.example", sure: leave(true) }, plain = sureOf("install", installCard({ what: "converter", site: "converter.example.com" }, "Travel"), GET);
  for (const [at, site] of WHERE) {
    const got = []; for (const e of [plain, cloud(money), cloud(secret)]) { const c = await show("mate", "I’m on the page.", structuredClone(e), site); got.push(await rows(c)); await c.end(); }
    const [p, m, s] = got, find = (l, re) => l.find((r) => re.test(r.cls)), two = (l) => l.filter((r) => /gf-askc-(?:no|yes)/.test(r.cls)); assert.ok([...m, ...s].every((r) => r.in), at + ": nothing cut off");
    assert.deepEqual(words(m), { q: "Send $40.00 to Ben Ortiz?", l: ["Money sent this way often can’t be taken back.", "From: Checking", "Click “Send” on bank.example"], box: null }, at); assert.deepEqual(two(m).map((r) => [r.says, r.x, r.w, r.h, r.look]), two(p).map((r, i) => [["Don’t send", "Send"][i], r.x, r.w, r.h, r.look]), at + ": its buttons as every ask’s, white left and black right");
    assert.deepEqual(words(s), { q: "Send “logins.csv” with passwords in it?", l: ["To files.example", "“Send without it” sends a copy with those parts taken out. Your own file stays as it is."], box: "Password: line 2; line 3" }, at);
    for (const l of [m, s]) for (const re of [/^gf-askc /, /gf-askc-ic/, /gf-askc-q/]) assert.deepEqual([find(l, re).x, find(l, re).w, find(l, re).look], [find(p, re).x, find(p, re).w, find(p, re).look], at);
    const [no, all, safe] = two(s); assert.deepEqual([no.says, all.says, safe.says, no.look, all.look, safe.look], ["Cancel", "Send all", "Send without it", two(p)[0].look, two(p)[0].look, two(p)[1].look], at);
    const even = Math.max(no.w, all.w, safe.w) - Math.min(no.w, all.w, safe.w); // (its words decide a few pixels where letters come out wider, as on Windows)
    assert.ok(even <= 12 && ((no.y === all.y && all.y === safe.y) || (no.y < all.y && all.y < safe.y && no.w === find(s, /gf-askc-in/).w)), at + ": side by side, or each as wide as the card: " + [no, all, safe].map((r) => [r.x, r.y, r.w]).join(" "));
    assert.ok(!JSON.stringify(s).includes("Tiger"), "never the password itself");
  }
  assert.deepEqual(await presses("mate", cloud(money), ["Don’t send", "Send"]), [["Don’t send", "deny"], ["Send", "once"]]); assert.deepEqual(await presses("mate", cloud(secret), ["Cancel", "Send all", "Send without it"]), [["Cancel", "deny"], ["Send all", "once"], ["Send without it", "clean"]]);
  // On this computer: the same card, its answers, and the line it leaves.
  const local = async (e, press, ans) => { const c0 = chatOf("coder", "Now this.", e), c = await openChat(b, "mate", c0.events, { running: true, site: SITE(), project: { here: true } }), w = words(await rows(c)); await c.p.locator(c.A + ".gf-askc.is-live button", { hasText: new RegExp("^" + press + "$") }).click(); await c.p.waitForTimeout(300); const x = c.st.sent.find(([k]) => /\/answer$/.test(k)); c.st.ev.push({ type: "permanswer", pid: e.pid, choice: ans }); const at = c.A + (ans === "no" ? ".cd-rejline" : ".gf-askc-done"); await c.p.waitForSelector(at, { timeout: 15000 }); const line = (await c.p.locator(at).innerText()).replace(/\s+/g, " ").trim(); await c.ctx.close(); return [w, x && x[1].choice, line]; };
  assert.deepEqual(await local(here(money), "Send", "yes"), [{ q: "Send $40.00 to Ben Ortiz?", l: ["Money sent this way often can’t be taken back.", "From: Checking", "Click “Send” on bank.example"], box: null }, "yes", "Allowed Send $40.00 to Ben Ortiz"]);
  assert.deepEqual((await local(here(secret), "Send without it", "clean")).slice(1), ["clean", "Sent without it: “logins.csv”"]);
  assert.deepEqual((await local(ask({ tool: "bash", lines: ["stripe payouts create --amount 4000"], strict: true, sure: { ...pay, lines: pay.lines.filter((t) => !/^Click/.test(t)) } }), "Don’t send", "no")), [{ q: "Send $40.00 to Ben Ortiz?", l: ["Money sent this way often can’t be taken back.", "From: Checking"], box: "stripe payouts create --amount 4000" }, "no", "Send $40.00 to Ben Ortiz · Declined"]);
  // Sent without them, in the cloud: the line says so. And where no such copy can be made, two buttons.
  const c = await openChat(b, "mate", [{ type: "user", text: "Send it.", at: T }, cloud(secret), { type: "user", text: "Allowed: Upload “logins.csv”, without the secret parts", at: T + 5000 }], { site: SITE() }); assert.equal(await c.p.locator(c.A + ".gf-askc-done").innerText(), "Allowed Upload “logins.csv”, without the secret parts"); await c.end();
  const d = await show("mate", "Now this.", cloud({ ...secret, sure: leave(false) })); assert.deepEqual((await rows(d)).filter((r) => /gf-askc-(?:no|yes)/.test(r.cls)).map((r) => [r.cls, r.says]), [["gf-askc-no", "Cancel"], ["gf-askc-yes", "Send all"]]); await d.end();
});

const IN = "gloopy-chat-inbox0000001", SEND = { step: "Click “Send”", cat: "send", site: "mail.example.com" }, BUY = { step: "Buy the clamp light for $45.00", cat: "buy", site: "shop.example.com" }, NOTE = { kind: "connector", site: "Notion", step: "Use Notion: Create page", logo: "notion.svg", request: true, why: "Your Permissions page says to ask first.", detail: JSON.stringify({ title: "Miami", text: "Sun hat, sunscreen" }) };
/** A talk with a Mate, and `card` waits: the card in the talk and the same one in its chat. */
async function talking(card, o) {
  const g = gloopys(), x = await oneSite(b, { gloopy: {}, on: false, web: true, ...o }), { p } = x; p.setDefaultTimeout(20000); await g.route(p); const s = await voice(p, g, { look: 150, cancel: 60, retry: 100 });
  await p.evaluate(() => window.GloopyView.attention()); await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); await p.waitForSelector("#gfGloopyApp.gls #cdForm"); await p.$eval('[data-gl="' + IN + '"]', (e) => e.click()); await p.waitForTimeout(800);
  await p.click("#gfGloopyApp #cdVoiceMode"); await p.waitForFunction(() => (document.querySelector(".mv-st") || {}).textContent === "Listening"); await p.evaluate(() => { window.__v.say("Go on"); window.__v.reply("On it.", { calls: [["give_work", { task: "Go on" }]] }); }); await p.waitForTimeout(700);
  s.ends(IN, [{ type: "approval", id: "a1", ...card }], { pending: { id: "a1", step: card.step } }); await p.waitForSelector(".mv .gf-askc"); await p.waitForSelector("#gfGloopyApp .gf-askc.is-live"); await p.waitForTimeout(500);
  return { ...x, p, s, both: async () => [await rows({ p, A: "" }, ".mv .gf-askc"), await rows({ p, A: "" }, "#gfGloopyApp .gf-askc.is-live")] };
}
test("TA6 number 98, a question in a voice talk: the chat's own card, in light on a phone and in the dark panel's colours on a computer; its buttons do what they did", { skip, timeout: 240e3 }, async () => {
  const PC = { width: 1440, height: 900 }, PH = { width: 393, height: 852, touch: true }, chats = {}, talks = {};
  for (const [at, o] of [["computer", { ...PC, dark: false }], ["computer, dark", { ...PC, dark: true }], ["phone", { ...PH, dark: false }], ["phone, dark", { ...PH, dark: true }], ["small", { ...PH, width: 320, height: 568, dark: false }]]) for (const [name, card] of [["send", SEND], ["app", NOTE]]) {
    const x = await talking(card, o), [v, c] = await x.both(); assert.deepEqual(x.errors, []); await x.ctx.close(); for (const r of v) r.cls = r.cls.replace(" is-all", ""); /* (In the talk the box is whole from the start.) */ talks[at + name] = v; chats[at + name] = c;
    assert.deepEqual(words(v), words(c), at + ": the same question, lines and box"); assert.ok(v.every((r) => r.in), at + ": nothing cut off"); assert.deepEqual(v.filter((r) => /gf-askc-(?:no|yes)/.test(r.cls)).map((r) => r.says), ["Decline", "Allow"], at);
    // (The panel is dark on a computer whatever the page is; on a phone it is as the page.)
    const like = /computer/.test(at) ? null : c; if (like) assert.deepEqual(v.slice(0, 4).map((r) => [r.cls, r.x, r.look]), like.slice(0, 4).map((r) => [r.cls, r.x, r.look]), at);
  }
  for (const name of ["send", "app"]) for (const at of ["computer", "computer, dark"]) { const v = talks[at + name], c = chats["computer, dark" + name].filter((r) => r.says !== "Add a note instead"); assert.deepEqual(v.map((r) => [r.cls, r.x, r.look]).filter(([k]) => !/gf-askc-yes/.test(k)), c.map((r) => [r.cls, r.x, r.look]).filter(([k]) => !/gf-askc-yes/.test(k)), at + ": as the dark chat's, on the dark panel"); assert.equal(v.at(-1).look, c.at(-1).look); }
  // One that is never answered by voice: the same card, with the button to it.
  const x = await talking(BUY, { ...PC, dark: false }), [v, c] = await x.both(); assert.deepEqual([words(v), v.at(-1).says], [words(c), "Show the card"]); assert.equal(v.filter((r) => /gf-askc-(?:no|yes)/.test(r.cls)).length, 1); await x.p.click('.mv [data-mv="card"]'); assert.equal(await x.p.locator("#gfGloopyApp .gf-askc.is-live").isVisible(), true);
  // One of a Mate on this computer, and what has no such card in the chat (a sign-in, an app's own question): its words, in the same card.
  const put = (e, o) => x.p.evaluate(([e, o]) => { const r = window.gfMateVoice._r(); const card = { id: "h1", here: true, voice: false, sends: "", e, ...o }; Object.defineProperty(r, "card", { configurable: true, get: () => card, set() {} }); window.gfMateVoice.drawn(); }, [e, o]).then(() => rows({ p: x.p, A: "" }, ".mv .gf-askc")).then(words);
  assert.deepEqual(await put(HERE.find(([n]) => n === "folder")[1], { what: "Read a file" }), { q: "Read this file?", l: ["In ~/Downloads, outside its own folder"], box: "/Users/ana/Downloads/ticket.pdf" });
  assert.deepEqual(await put({ type: "signin", id: "a2", site: "mail.example.com", url: "https://mail.example.com/login", reason: "" }, { here: false, what: "Sign in" }), { q: "Sign in", l: ["mail.example.com"], box: null }); assert.deepEqual(await put({ type: "elicit", pid: "e1", connector: "Notion" }, { what: "Notion asks them something" }), { q: "Notion asks you something", l: [], box: null });
  await x.ctx.close();
});

test("TA7 number 100, connecting an email: the gray card with a sign, white at the left and black at the right; both do what they did", { skip, timeout: 240e3 }, async () => {
  const evs = (job, now = T) => [{ type: "user", text: "Hi", at: now - 1000 }, ...hello({ name: "Travel", job, person: "Ana", now }).events], like = MATE.find(([n]) => n === "command")[2], mail = evs("Read my email every morning and tell me what matters");
  assert.ok(mail.some((e) => e.kind === "connect"));
  for (const [at, site] of WHERE) {
    const c = await openChat(b, "mate", structuredClone(mail), { site }), a = await rows(c, ".gf-askc"); await c.end(); const d = await show("mate", "Now this.", structuredClone(like), site), m = await rows(d); await d.end(); assert.ok(a.every((r) => r.in), at + ": nothing cut off");
    assert.deepEqual(words(a), { q: "To start, I need your email", l: ["Whether I ask before I send is yours to choose, on the Permissions page."], box: null }, at); const of = (l, k) => { const r = l.find((x) => x.cls.split(" ").includes(k)); return [r.x, r.w, r.look]; };
    for (const k of ["gf-askc", "gf-askc-ic", "gf-askc-q"]) assert.deepEqual(of(a, k), of(m, k), at + ": " + k); const two = a.filter((r) => /gf-askc-(?:no|yes)/.test(r.cls)), as = m.filter((r) => /gf-askc-(?:no|yes)/.test(r.cls)); assert.deepEqual(two.map((r) => [r.says, r.h, r.look]), as.map((r, i) => [["Other email", "Connect Gmail"][i], r.h, r.look]), at); assert.ok(at === "small" ? two[0].x === two[1].x && two[0].y < two[1].y && two[0].w === two[1].w : two[0].x < two[1].x && two[0].y === two[1].y, at); // (too narrow for both: each as wide as the card)
  }
  const c = await openChat(b, "mate", structuredClone(mail), { site: SITE() }); await c.p.locator(c.A + ".gf-askc button", { hasText: "Other email" }).click(); for (let i = 0; i < 40 && !c.st.sent.some(([k]) => /\/message$/.test(k)); i++) await c.p.waitForTimeout(50); assert.equal(c.st.sent.find(([k]) => /\/message$/.test(k))[1].text, "I use another email, not Gmail. Help me connect it."); await c.ctx.close();
  const d = await openChat(b, "mate", evs("Keep my calendar tidy"), { site: SITE() }); assert.deepEqual(words(await rows(d, ".gf-askc")).q, "To start, I need your calendar"); await d.p.click(d.A + "[data-gl-connect]"); await d.p.waitForSelector('[data-mks-top="connectors"][aria-selected="true"]'); await d.ctx.close();
  // Once they have written, it asks no more: the card stays, without its buttons.
  const e = await openChat(b, "mate", [...structuredClone(mail), { type: "user", text: "Later", at: T + 5000 }], { site: SITE() }); assert.equal(await e.p.locator(e.A + ".gf-askc").count(), 1); assert.equal(await e.p.locator(e.A + ".gf-askc button").count(), 0); await e.end();
});

test("TA8 number 162, Give it to: each Mate's face beside its name, whole, in the phone's own list, and a round Cancel; the choices as before", { skip, timeout: 240e3 }, async () => {
  const LONG = "Travel and everything about the family trips of this summer", many = () => [...MATES(), ...Array.from({ length: 9 }, (_, i) => ({ id: "gloopy-n" + i, name: i ? "Mate " + i : LONG, look: { shape: "cat" }, status: "idle", at: T, last: "" }))];
  const opened = async (o = {}) => { const s = phoneServer({}), g = phoneApi({ state: { running: false }, ...(o.mates ? { mates: o.mates } : {}) }), x = await phoneSite(b, { width: 393, height: 852, start: "/gloopy", ready: false, ua: IOS_UA, init: shell() + phonePlugin({ intake: [{ kind: "share", text: "https://a.example/recipe", files: [] }] }), api: async (k, y, u) => s.api(k, y) || g.api(k, y, u), ...o.site }); x.page.setDefaultTimeout(15000); await x.page.waitForSelector(".gf-pt-sheet"); await x.page.waitForTimeout(400); return { ...x, p: x.page }; };
  const typed = (x) => x.p.evaluate(() => (document.querySelector("#gfGloopyApp #cdIn") || {}).value || ""), shut = (x) => x.p.waitForFunction(() => !document.querySelector(".gf-pt-sheet"));
  for (const [at, o] of [["phone", {}], ["dark", { site: { dark: true } }], ["small, many", { mates: many, site: { width: 320, height: 568 } }]]) {
    const x = await opened(o), r = await x.p.evaluate(() => { const S = document.querySelector(".gf-pt-sheet"), css = (e) => { const s = getComputedStyle(e); return [s.font, s.color, s.borderRadius, s.minHeight, s.gap, s.padding].join(" | "); }, rows = [...S.querySelectorAll("[data-m]")], no = S.querySelector(".gf-pt-no"), box = S.getBoundingClientRect(), L = S.querySelector(".gf-pt-list").getBoundingClientRect(), f = document.activeElement.getBoundingClientRect(), s = getComputedStyle(S);
      return { names: rows.map((e) => e.innerText.trim()), faces: rows.map((e) => { const g = e.querySelector("svg"), a = g && g.getBoundingClientRect(), n = e.lastElementChild.getBoundingClientRect(); return !!a && a.width >= 26 && a.right <= n.left && Math.abs((a.top + a.bottom) / 2 - (n.top + n.bottom) / 2) <= 1.5; }), whole: rows.every((e) => e.scrollWidth <= e.clientWidth && e.lastElementChild.getBoundingClientRect().right <= box.right - 12), row: css(rows[0]), sheet: [s.backgroundColor, s.borderRadius].join(" | "), cancel: [no.innerText, parseFloat(getComputedStyle(no).borderRadius) >= no.offsetHeight / 2, no.getBoundingClientRect().bottom <= innerHeight, no.offsetWidth > box.width - 40], ring: f.left - 3 >= L.left && f.top - 3 >= L.top && f.right + 3 <= L.right, fits: box.top >= 0 && box.right <= innerWidth }; });
    assert.deepEqual(r.names, (o.mates || MATES)().map((m) => m.name), at); assert.ok(r.faces.every(Boolean), at + ": a face beside each name"); assert.deepEqual([r.whole, r.fits, r.ring, r.cancel], [true, true, true, ["Cancel", true, true, true]], at + ": nothing cut off, and a round Cancel");
    await x.p.click(".gf-pt-no"); await shut(x); assert.equal(await typed(x), "", at);
    // Beside the phone's own such list (a Mate's menu): the same rows on the same sheet.
    const own = await x.p.evaluate(() => { window.gfPhoneUI.sheet([{ icon: "pen", name: "Edit", go() {} }], "x"); const S = document.querySelector(".ph-sheet"), e = S.querySelector("button"), s = getComputedStyle(e), t = getComputedStyle(S); return [[s.font, s.color, s.borderRadius, s.minHeight, s.gap, s.padding].join(" | "), [t.backgroundColor, t.borderRadius].join(" | ")]; }); assert.deepEqual([r.row, r.sheet], own, at); assert.deepEqual(x.errors, []); await x.ctx.close();
  }
  for (const out of [(p) => p.keyboard.press("Escape"), (p) => p.mouse.click(200, 60)]) { const x = await opened(); await out(x.p); await shut(x); assert.equal(await typed(x), ""); await x.ctx.close(); }
  const x = await opened(); await x.p.click('[data-m="gloopy-rosa"]'); await shut(x); await x.p.waitForFunction(() => (document.querySelector("#gfGloopyApp #cdIn") || {}).value === "https://a.example/recipe"); assert.equal(await x.p.evaluate(() => window.GloopyView.onScreen()), "gloopy-rosa"); await x.ctx.close();
});

test("TA9 number 99, touch your security key: the app's font, dark in the dark, the Mate's own name, and all of it in its small window", { skip, timeout: 120e3 }, async () => {
  const { makeKeys, KEY_PATH } = createRequire(import.meta.url)("../desktop/key.js"), at = "https://mail.example.com" + KEY_PATH, request = { challenge: Buffer.alloc(32, 3).toString("base64url") };
  const drawn = async (o, dark, more = {}) => {
    const ctx = await b.newContext({ viewport: { width: 440, height: 222 } }), p = await ctx.newPage(); let handle; await ctx.route("**/*", async (r) => { const a = await handle({ url: r.request().url() }); await r.fulfill({ status: a.status, headers: Object.fromEntries(a.headers), body: Buffer.from(await a.arrayBuffer()) }); });
    class BrowserWindow { constructor() { this.webContents = { executeJavaScript: async (code) => { await p.evaluate("navigator.credentials.get = () => new Promise(() => {}); void " + code); await p.evaluate(() => document.fonts.ready); this.seen = await p.evaluate(() => { const s = getComputedStyle(document.body), dim = getComputedStyle(document.querySelector(".s")), d = document.documentElement; return { says: document.querySelector("main").innerText.replace(/\s*\n+\s*/g, " | "), font: s.fontFamily.split(",")[0], loaded: [...document.fonts].map((f) => f.status), back: s.backgroundColor, ink: s.color, dim: dim.color, fits: d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth }; }); seen = this.seen; return { error: "NotAllowedError" }; } }; } async loadURL(u) { assert.equal(u, at); await p.goto(u); } once() {} isDestroyed() { return true; } }
    let seen; const session = { fromPartition: () => ({ protocol: { handle: (_, f) => { handle = f; }, unhandle() {} } }) }; await makeKeys({ BrowserWindow, session, dark: () => dark, ...more }).get({ origin: "https://mail.example.com", request, ...o }); await ctx.close(); return seen;
  };
  const say = (n) => "Use your security key | " + n + "’s browser wants to sign in to mail.example.com. | Insert your security key and touch it. | This window closes by itself.";
  assert.deepEqual(await drawn({ name: "Travel" }, false), { says: say("Travel"), font: '"DM Sans"', loaded: ["loaded"], back: "rgb(251, 251, 251)", ink: "rgb(26, 26, 26)", dim: "rgb(105, 105, 105)", fits: true });
  assert.deepEqual(await drawn({ name: "Travel" }, true), { says: say("Travel"), font: '"DM Sans"', loaded: ["loaded"], back: "rgb(27, 27, 27)", ink: "rgb(239, 239, 239)", dim: "rgb(170, 170, 170)", fits: true });
  assert.equal((await drawn({}, false)).says, say("Mate"), "a page from before sends no name"); const long = await drawn({ name: "Travel".repeat(8) }, false); assert.equal(long.fits, true); assert.ok(long.says.includes("Travel".repeat(8)));
});
