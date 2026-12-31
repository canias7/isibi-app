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
    const p = await show("coder", "Several helpers can do it at once.", structuredClone(plan), site), m = await rows(p); await p.end(); const look = (l, re) => { const r = l.find((x) => re.test(x.cls)); return [r.x, r.w, r.h, r.look]; }; for (const re of [/gf-askc-ic/, /gf-askc-q/, /gf-askc-in/, /gf-askc-no/, /gf-askc-yes/]) assert.deepEqual(look(a, re), look(m, re), at + ": as a plan for the browser " + re);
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
    assert.ok(no.w === all.w && all.w === safe.w && ((no.y === all.y && all.y === safe.y) || (no.y < all.y && all.y < safe.y && no.w === find(s, /gf-askc-in/).w)), at + ": side by side, or each as wide as the card");
    assert.ok(!JSON.stringify(s).includes("Tiger"), "never the password itself");
  }
  assert.deepEqual(await presses("mate", cloud(money), ["Don’t send", "Send"]), [["Don’t send", "deny"], ["Send", "once"]]); assert.deepEqual(await presses("mate", cloud(secret), ["Cancel", "Send all", "Send without it"]), [["Cancel", "deny"], ["Send all", "once"], ["Send without it", "clean"]]);
  // On this computer: the same card, its answers, and the line it leaves.
  const local = async (e, press, ans) => { const c0 = chatOf("coder", "Now this.", e), c = await openChat(b, "mate", c0.events, { running: true, site: SITE(), project: { here: true } }), w = words(await rows(c)); await c.p.locator(c.A + ".gf-askc.is-live button", { hasText: new RegExp("^" + press + "$") }).click(); await c.p.waitForTimeout(300); const x = c.st.sent.find(([k]) => /\/answer$/.test(k)); c.st.ev.push({ type: "permanswer", pid: e.pid, choice: ans }); await c.p.waitForSelector(c.A + ".gf-askc-done", { timeout: 15000 }); const line = await c.p.locator(c.A + ".gf-askc-done").innerText(); await c.ctx.close(); return [w, x && x[1].choice, line]; };
  assert.deepEqual(await local(here(money), "Send", "yes"), [{ q: "Send $40.00 to Ben Ortiz?", l: ["Money sent this way often can’t be taken back.", "From: Checking", "Click “Send” on bank.example"], box: null }, "yes", "Allowed Send $40.00 to Ben Ortiz"]);
  assert.deepEqual((await local(here(secret), "Send without it", "clean")).slice(1), ["clean", "Sent without it: “logins.csv”"]);
  assert.deepEqual((await local(ask({ tool: "bash", lines: ["stripe payouts create --amount 4000"], strict: true, sure: { ...pay, lines: pay.lines.filter((t) => !/^Click/.test(t)) } }), "Don’t send", "no")), [{ q: "Send $40.00 to Ben Ortiz?", l: ["Money sent this way often can’t be taken back.", "From: Checking"], box: "stripe payouts create --amount 4000" }, "no", "Declined Send $40.00 to Ben Ortiz"]);
  // Sent without them, in the cloud: the line says so. And where no such copy can be made, two buttons.
  const c = await openChat(b, "mate", [{ type: "user", text: "Send it.", at: T }, cloud(secret), { type: "user", text: "Allowed: Upload “logins.csv”, without the secret parts", at: T + 5000 }], { site: SITE() }); assert.equal(await c.p.locator(c.A + ".gf-askc-done").innerText(), "Allowed Upload “logins.csv”, without the secret parts"); await c.end();
  const d = await show("mate", "Now this.", cloud({ ...secret, sure: leave(false) })); assert.deepEqual((await rows(d)).filter((r) => /gf-askc-(?:no|yes)/.test(r.cls)).map((r) => [r.cls, r.says]), [["gf-askc-no", "Cancel"], ["gf-askc-yes", "Send all"]]); await d.end();
});
