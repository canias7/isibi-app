// WHAT AN ASK CARD SAYS IS WHAT WILL BE DONE (2026-12-30, public/ask-card.js, coder.js seeAll and permWaiting): a name with a colon in it stays whole, what
// was cut is said to be cut, a reason that matters is not left out, moments are in the person's own time, an emoji is an emoji and what hides is shown.
// In Chromium with a stand-in server, and a Mate's whole path with a scripted model: no AI call.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { rig, say } from "./fixtures/mate-rig.mjs";

const NEED = process.env.CODER_TESTS_NEED_BROWSER, skip = chromium ? false : NEED ? false : "no browser here";
let b; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const SITE = { width: 1180, height: 800, touch: false, ua: undefined };
/** Each card in turn, Coder's: what it says. */
async function cards(list, o = {}) {
  const ev = (e, i) => ({ type: "permission", pid: "t" + i, at: T + 3000 + i, ...e }), out = [];
  const c = await openChat(b, "coder", [{ type: "user", text: "Go on.", at: T }, { type: "text", text: "All right.", at: T + 1 }, ev(list[0], 0)], { running: true, project: { where: undefined, folder: "/work/shop" }, site: { ...SITE, ...o } });
  for (let i = 0; i < list.length; i++) {
    if (i) c.st.ev.push({ type: "permanswer", pid: "t" + (i - 1), choice: "yes", at: T + 4000 + i }, ev(list[i], i));
    await c.p.waitForSelector(c.A + '.gf-askc.is-live[data-ask="t' + i + '"]', { timeout: 20000 });
    out.push(await c.p.evaluate((q) => { const e = document.querySelector(q), t = (s) => [...e.querySelectorAll(s)].map((x) => x.innerText.trim()); return { q: t(".gf-askc-q")[0], lines: t(".gf-askc-l").join("\n"), box: t("[data-ask-in]")[0] || "", left: t(".gf-askc-left").join("\n"), hid: e.querySelectorAll(".cd-hid").length }; }, c.A + ".gf-askc.is-live"));
  }
  await c.end(); return out;
}

test("TR1 a name with a colon in it is one name, and what is said about it stands apart", { skip, timeout: 60e3 }, async () => {
  const [page, chat, cron] = await cards([{ tool: "artifact", what: "Publish the page “Sales: March”: anyone with its link can open it" }, { tool: "rename_peer_chat", what: "Rename chat Shop to “Shop: carts”" }, { tool: "cron_create", what: "Schedule a prompt (0 9 * * *): Look at the shop" }]);
  assert.deepEqual([page.q, page.box], ["Publish the page “Sales: March”?", "Anyone with its link can open it"]); assert.deepEqual([chat.q, chat.box], ["Rename chat Shop to “Shop: carts”?", ""]);
  assert.deepEqual([cron.q, cron.box], ["Schedule this message?", "Look at the shop"]); assert.match(cron.lines, /every day/i); assert.match(cron.lines, /9:00/); assert.doesNotMatch(cron.q + cron.lines, /\*/, "no computer’s way to say when");
  const m = await openChat(b, "mate", [{ type: "user", text: "Go.", at: T }, { type: "done", text: "Ready.", at: T + 1 }, { type: "approval", id: "a1", at: T + 2, kind: "tool", step: "Make the page “Trip: Miami” public", site: "", url: "", why: "" }], { project: { pending: { id: "a1", kind: "approval" }, waiting: "approval" } });
  assert.equal((await m.p.innerText(m.A + ".gf-askc.is-live .gf-askc-q")).trim(), "Make the page “Trip: Miami” public?"); assert.equal(await m.p.$(m.A + "[data-ask-in]"), null); await m.end();
});

test("TR2 what was cut on its way says so, and files past the tenth are counted; what is whole says nothing", { skip, timeout: 60e3 }, async () => {
  const cut = (s, n) => s.repeat(n).slice(0, n), ten = Array.from({ length: 10 }, (_, i) => "p" + i + ".png");
  const [mem, short, up, files, three, one] = await cards([{ tool: "memory", what: cut("Keep in memory: prices are in euros ", 300) }, { tool: "memory", what: "Keep in memory: Prices are in euros" }, { tool: "browser_risk", risk: "upload", site: "shop.example.com", files: ten, what: "Upload", why: "Coder wants to put 14 files from this chat on the page." },
    { tool: "connector_file", app: "Linear", files: ten, what: "Send `p0.png`, `p1.png`, `p2.png` and 9 more to Linear?" }, { tool: "connector_file", app: "Linear", files: ten.slice(0, 3), what: "Send `p0.png`, `p1.png`, `p2.png` to Linear?" }, { tool: "connector_file", app: "Linear", files: ["report.pdf"], what: "Send `report.pdf` to Linear?" }]);
  assert.equal(mem.left, "The rest is too long to show here."); assert.equal(short.left, ""); assert.equal(up.left, "And 4 more"); assert.equal(files.left, "And 2 more"); assert.equal(three.left, ""); assert.equal(one.left, "");
  const m = await openChat(b, "mate", [{ type: "user", text: "Go.", at: T }, { type: "done", text: "Ready.", at: T + 1 }, { type: "approval", id: "a1", at: T + 2, kind: "tool", step: "Run a command: node", site: "", url: "", why: "", detail: "x".repeat(1500) }], { project: { pending: { id: "a1", kind: "approval" }, waiting: "approval" } });
  assert.equal((await m.p.innerText(m.A + ".gf-askc.is-live .gf-askc-left")).trim(), "The rest is too long to show here."); await m.end();
});

test("TR3 why it asks is on the card where it matters: the checker’s reason, a money site, the person’s own network, and how far an Allow goes", { skip, timeout: 60e3 }, async () => {
  const NET = "192.168.1.1 is on your own network, like a router, a printer or a camera, so Coder asks first.", TAIL = " Approving lets Coder's browser use these sites in this chat without asking again.";
  const [check, plan, bare, bank, once, site] = await cards([{ tool: "browser_risk", risk: "checker", what: "Click “Delete account”", why: "It would delete the whole account." }, { tool: "browser_plan", sites: ["192.168.1.1"], steps: ["Open it"], why: NET + TAIL }, { tool: "browser_plan", sites: ["shop.example.com"], steps: ["Open it"], why: TAIL.trim() },
    { tool: "browser_access", site: "bank.example.com", url: "https://bank.example.com/", scope: "site", financial: true }, { tool: "browser_access", site: "a.example.com", url: "https://a.example.com/", scope: "once" }, { tool: "browser_access", site: "a.example.com", url: "https://a.example.com/", scope: "site" }]);
  assert.match(check.lines, /It would delete the whole account\./); assert.equal(plan.lines, NET + "\nAllow covers these sites in this chat: 192.168.1.1"); assert.equal(bare.lines, "Allow covers these sites in this chat: shop.example.com");
  assert.match(bank.lines, /looks like a financial site/); assert.doesNotMatch(bank.lines, /in this chat/); assert.match(once.lines, /next time it opens only/); assert.match(site.lines, /for this site in this chat/);
});

test("TR4 an emoji and a joined word are themselves; what hides or turns text round is shown as a code, and a long run of any blank is counted", { skip, timeout: 60e3 }, async () => {
  const cmd = (t) => ({ tool: "bash", lines: [t] }), WIDE = "\u00a0".repeat(40), BR = "\u2800";
  const [ok, bad, blanks, sent] = await cards([cmd("echo ❤️ 👩‍🚀 1️⃣ 👍🏽 می‌خواهم"), cmd("echo a\u200db \u202ex " + BR + " \ufe0f y\u{e0041}"), cmd("echo hi" + WIDE + "; rm x"), { tool: "connector", what: "Use Slack: send_message", input: JSON.stringify({ text: "Thank you ❤️", hidden: "a\u200bb" }) }]);
  assert.equal(ok.hid, 0, ok.box); assert.match(ok.box, /❤️ 👩‍🚀 1️⃣ 👍🏽 می‌خواهم/);
  for (const c of ["200D", "202E", "2800", "FE0F", "E0041"]) assert.match(bad.box, new RegExp("⟨U\\+" + c + "⟩"), c); assert.match(blanks.box, /⟨40 blanks⟩; rm x/); assert.match(sent.box, /Thank you ❤️/); assert.match(sent.box, /a⟨U\+200B⟩b/);
});

test("TR5 a moment written for computers is in the person’s own time; one without a zone, or that is no time, stays as it is", { skip, timeout: 60e3 }, async () => {
  const [x] = await cards([{ tool: "connector", what: "Use Google Calendar: create_event", input: JSON.stringify({ summary: "Dentist", start: "2026-12-31T15:00:00Z", end: "2026-12-31T16:00:00", version: "2026-13-41T99:99:00Z" }) }]);
  const own = new Date("2026-12-31T15:00:00Z").toLocaleString("en-US", { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ");
  assert.ok(x.box.replace(/[\u202f\u00a0]/g, " ").includes("Start: " + own + " (your time)"), x.box + " / " + own); assert.match(x.box, /End: 2026-12-31T16:00:00\n/); assert.match(x.box, /Version: 2026-13-41T99:99:00Z/);
});

test("TR6 several helpers’ cards after Coder answered: a reply typed in the box answers the one on screen; one that no longer waits is not waited for", () => {
  const page = readFileSync((process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname) + "/coder.js", "utf8"), i = page.indexOf("  function permWaiting() {"), src = page.slice(i, page.indexOf("\n  }\n", i) + 4);
  const at = (S) => new Function("S", "GLOOPY", "helperAskHeld", "cardAns", src + "; return permWaiting();")(S, false, (e) => !!e.agent, () => null), card = (pid) => ({ type: "permission", pid, tool: "bash", agent: "Helper " + pid });
  const S = { project: { id: "c1" }, running: false, events: [card("one"), card("two")], permInline: [{ pid: "one" }, { pid: "two" }] };
  assert.equal(at(S).pid, "one"); assert.equal(at({ ...S, permInline: [] }).pid, "one"); assert.equal(at({ ...S, permSent: { one: "yes" } }).pid, "two"); assert.equal(at({ ...S, permGone: { one: true, two: true } }), null);
});

test("TR7 a Mate’s command of several lines stands on its card line by line, not as one line that would do something else", async () => {
  const r = await rig(), G = "gloopy-main", run = [say("", [{ id: "b1", type: "function", function: { name: "bash", arguments: JSON.stringify({ command: "echo one\necho two" }) } }])];
  r.answer = (q) => (!(q.tools || []).length ? say('{"decision":"allow","kind":"none","why":""}') : run.shift() || say("All right."));
  try {
    await r.json("gloopy"); await r.bucket.put("coder/u1/gloopy/permissions.json", JSON.stringify({ t_bash: "ask" })); assert.equal((await r.send(G, "go")).status, 200); await r.until(G);
    const e = r.events(G).find((x) => x.type === "approval"); assert.ok(e, "asked"); assert.equal(e.detail, "echo one\necho two");
  } finally { r.stop(); }
});

test("TR8 a Mate’s card on the person’s own computer that no longer waits says so, with nothing left to press", { skip, timeout: 60e3 }, async () => {
  const c = await openChat(b, "mate", [{ type: "user", text: "Go.", at: T }, { type: "permission", pid: "h1", at: T + 1, tool: "bash", lines: ["ls -la"] }], { running: true, project: { here: true }, site: SITE, api: (k) => (/\/answer$/.test(k) ? [409, { ok: false, error: "That card is no longer waiting for an answer." }] : undefined) });
  await c.p.click(c.A + ".gf-askc-yes"); await c.p.waitForFunction((A) => !document.querySelector(A + ".gf-askc"), c.A, { timeout: 5000 });
  assert.match((await c.p.innerText(c.A + ".cd-thread")).replace(/\s+/g, " "), /No longer waiting Run this command/); await c.end();
});

test("TR9 a chat with a plan, a question, a key or a form open says “Waiting for you”, at its top and in the list, as with an ask; answered, it says it works again", { skip, timeout: 90e3 }, async () => {
  const kinds = { plan: { type: "permission", tool: "plan", plan: "1. Look" }, question: { type: "question", text: "Which color?", questions: [{ text: "Which color?", header: "Color", options: [{ label: "Red" }, { label: "Blue" }] }] }, secret: { type: "secret", name: "SHOP_KEY", reason: "To read the shop" }, elicit: { type: "elicit", connector: "Linear", message: "Pick one", fields: [] }, ask: { type: "permission", tool: "bash", lines: ["ls"] } };
  const c = await openChat(b, "coder", [{ type: "user", text: "Go.", at: T }, { type: "text", text: "All right.", at: T + 1 }], { running: true, site: SITE }), row = '#gfRecents .gf-item[data-chat="c1"] .gf-dot';
  const says = (w, wait, k) => c.p.waitForFunction(([A, r, t, y]) => [...document.querySelectorAll(A + ".cd-head [role=status]")].some((x) => x.innerText.trim() === t) && !!document.querySelector(r) && document.querySelector(r).matches(".is-wait") === y, [c.A, row, w, wait], { timeout: 6000 }).catch(() => assert.fail(k + ": not “" + w + "”"));
  for (const k in kinds) { c.st.ev.push({ pid: k, at: Date.now(), ...kinds[k] }); await says("Waiting for you", true, k); c.st.ev.push({ type: "permanswer", pid: k, choice: "no", at: Date.now() }); await says("Working on it…", false, k + " answered"); }
  await c.end();
});

test("TR10 on a small phone, and with the phone’s text set bigger, the words of its buttons stay inside them; at a normal width the two are as wide as each other", { skip, timeout: 90e3 }, async () => {
  for (const [width, big] of [[320, 1], [360, 1.3], [390, 1.3], [390, 1]]) {
    const c = await openChat(b, "coder", [{ type: "user", text: "Go.", at: T }, { type: "permission", pid: "p", at: T + 1, tool: "bash", lines: ["ls"] }], { running: true, project: { where: undefined, folder: "/work/shop" }, site: { width, height: 700 } });
    for (const note of [false, true]) {
      if (note) await c.p.click(c.A + "[data-ask-add]");
      const l = await c.p.evaluate(([A, k]) => [...document.querySelectorAll(A + ".gf-askc-b button")].map((x) => { x.style.setProperty("font-size", parseFloat(getComputedStyle(x).fontSize) * k + "px", "important"); return x; }).map((x) => { const r = document.createRange(); r.selectNodeContents(x); const t = r.getBoundingClientRect(), o = x.getBoundingClientRect(); return { say: x.innerText, in: t.left >= o.left + 3 && t.right <= o.right - 3 && t.top >= o.top && t.bottom <= o.bottom, w: Math.round(o.width) }; }), [c.A, big]);
      assert.equal(l.length, 2); for (const x of l) assert.ok(x.in, width + " ×" + big + ": " + x.say); if (width === 390 && big === 1) assert.equal(l[0].w, l[1].w);
    }
    await c.end();
  }
});
