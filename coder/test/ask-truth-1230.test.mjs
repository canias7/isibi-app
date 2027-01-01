// WHAT AN ASK CARD SAYS IS WHAT WILL BE DONE (2026-12-30, public/ask-card.js, coder.js seeAll and permWaiting): a name with a colon in it stays whole, what
// was cut is said to be cut, a reason that matters is not left out, moments are in the person's own time, an emoji is an emoji and what hides is shown.
// In Chromium with a stand-in server, and a Mate's whole path with a scripted model: no AI call.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toolOfCall } from "../container/connector-accounts.mjs";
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
  assert.deepEqual([page.q, page.box], ["Make this page public?", ""]); assert.match(page.lines, /^“Sales: March”\s+Anyone with the link can open it\.$/); assert.deepEqual([chat.q, chat.box], ["Rename chat Shop to “Shop: carts”?", ""]);
  assert.deepEqual([cron.q, cron.box], ["Schedule this message?", "Look at the shop"]); assert.match(cron.lines, /every day/i); assert.match(cron.lines, /9:00/); assert.doesNotMatch(cron.q + cron.lines, /\*/, "no computer’s way to say when");
  const m = await openChat(b, "mate", [{ type: "user", text: "Go.", at: T }, { type: "done", text: "Ready.", at: T + 1 }, { type: "approval", id: "a1", at: T + 2, kind: "tool", step: "Make the page “Trip: Miami” public", site: "", url: "", why: "" }], { project: { pending: { id: "a1", kind: "approval" }, waiting: "approval" } });
  assert.equal((await m.p.innerText(m.A + ".gf-askc.is-live .gf-askc-q")).trim(), "Make the page “Trip: Miami” public?"); assert.equal(await m.p.$(m.A + "[data-ask-in]"), null); await m.end();
});

test("TR2 what was cut on its way says so, and files past the tenth are counted; what is whole says nothing", { skip, timeout: 60e3 }, async () => {
  const cut = (s, n) => s.repeat(n).slice(0, n), ten = Array.from({ length: 10 }, (_, i) => "p" + i + ".png");
  const [mem, short, up, files, three, one] = await cards([{ tool: "memory", what: cut("Keep in memory: prices are in euros ", 300) }, { tool: "memory", what: "Keep in memory: Prices are in euros" }, { tool: "browser_risk", risk: "upload", site: "shop.example.com", files: ten, what: "Upload", why: "Coder wants to put 14 files from this chat on the page." },
    { tool: "connector_file", app: "Linear", files: ten, what: "Send `p0.png`, `p1.png`, `p2.png` and 9 more to Linear?" }, { tool: "connector_file", app: "Linear", files: ten.slice(0, 3), what: "Send `p0.png`, `p1.png`, `p2.png` to Linear?" }, { tool: "connector_file", app: "Linear", files: ["report.pdf"], what: "Send `report.pdf` to Linear?" }]);
  const [long, page] = await cards([{ tool: "web_fetch", url: cut("https://shop.example.com/list?" + "a1".repeat(300), 500) }, { tool: "web_fetch", url: "https://shop.example.com/list" }]);
  assert.deepEqual([long.left, page.left], ["The rest is too long to show here.", ""]);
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
  // (It says "Allowed" from the press until the answer is back.)
  await c.p.waitForFunction((A) => /No longer waiting/.test(document.querySelector(A + ".cd-thread").innerText), c.A, { timeout: 5000 }).catch(() => {});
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

const REF = "abcdefghijklmnopqrst", use = (name, args, o) => ({ type: "permission", pid: "c-" + name, tool: "connector", hookTool: "mcp__supabase__" + name, what: "Use Supabase: " + name, input: JSON.stringify(args), ...o });

test("TR11 a connector’s step you declined keeps its card’s words and its logo, with and without a note; so does every other ask", { skip, timeout: 60e3 }, async () => {
  const gone = (e, i, comment) => [{ type: "user", text: "Go on.", at: T + 10 * i - 1 }, { ...e, at: T + 10 * i }, { type: "permanswer", pid: e.pid, choice: "no", ...(comment ? { comment } : {}), at: T + 10 * i + 1 }];
  const own = use("list_tables", { schemas: ["public"] }, { id: "s9" }), c = await openChat(b, "coder", [{ type: "user", text: "Go.", at: T }, { type: "text", text: "All right.", at: T + 1 }, ...gone(use("execute_sql", { query: "select 1" }), 1), ...gone(use("apply_migration", { name: "x" }), 2, "Use the test one"),
    ...gone(own, 3), { type: "bash", id: "s9", tool: "connector", verb: "Used", command: "Supabase: list_tables", at: T + 32 }, { type: "result", id: "s9", code: -1, ran: false, output: "Not run: you said no.", at: T + 33 },
    ...gone({ type: "permission", pid: "m", tool: "artifact", what: "Publish the page “Mug prices”: anyone with its link can open it" }, 4), ...gone({ type: "permission", pid: "r", tool: "read", path: "/etc/hosts", why: "This file is outside this chat’s folder." }, 5), ...gone({ type: "permission", pid: "k", tool: "bash", lines: ["npm test"] }, 6)], { site: SITE,
    api: (k) => (k === "GET /api/coder/connectors" ? { ok: true, catalog: [], connectors: [{ id: "k1", name: "Supabase", status: "ok", logo: "supabase.svg" }] } : undefined) });
  await c.p.waitForFunction((A) => document.querySelectorAll(A + ".cd-cmd.is-rej img").length === 3, c.A, { timeout: 8000 }).catch(() => {});
  const l = await c.p.evaluate((A) => [...document.querySelectorAll(A + ".cd-cmd.is-rej")].map((x) => [x.innerText.replace(/\s+/g, " ").trim(), !!x.querySelector("img"), x.querySelector(".cd-rejline-ic") ? Math.round(x.querySelector(".cd-rejline-ic").getBoundingClientRect().width) <= 20 : true]), c.A);
  assert.deepEqual(l, [["Run this SQL in Supabase · Declined", true, true], ["Apply this migration in Supabase · Declined “Use the test one”", true, true], ["List tables in Supabase · Declined", true, true], ["Make the page “Mug prices” public · Declined", false, true], ["Read this file: /etc/hosts · Declined", false, true], ["npm test · Declined", false, true]]);
  await c.end();
});

test("TR12 a long id has the name its own connector gave it earlier in the chat, beside it and never in its place; any other name is not said", { skip, timeout: 240e3 }, async () => {
  let n = 0; const step = (command, output, o) => [{ type: "bash", id: "q" + ++n, tool: "connector", verb: "Used", command, at: T + n }, { type: "result", id: "q" + n, code: 0, output: typeof output === "string" ? output : JSON.stringify(output), at: T + n, ...o }], P = { id: REF, ref: REF, name: "my-shop", status: "ok" };
  const row = async (before, args = { project_id: REF, query: "select 1" }, o) => { const c = await openChat(b, "coder", [{ type: "user", text: "Go.", at: T }, ...before, { ...use("execute_sql", args, o), at: T + 90 }], { running: true, project: { where: undefined, folder: "/work/shop" }, site: SITE }); const t = (await c.p.innerText(c.A + ".gf-askc.is-live [data-ask-in]")).split("\n")[0]; const h = await c.p.evaluate((A) => document.querySelectorAll(A + "[data-ask-in] :is(b, img, i)").length, c.A); await c.end(); return [t, h]; }, BARE = "Project id: " + REF;
  assert.equal((await row(step("Supabase: list_projects", [{ id: "zzzzzzzzzzzzzzzzzzzz", name: "other" }, P])))[0], "Project: my-shop (" + REF + ")");
  assert.equal((await row(step("Supabase: List projects", { result: JSON.stringify({ projects: [P] }) })))[0], "Project: my-shop (" + REF + ")", "a title for a name, and an answer inside an answer");
  assert.deepEqual(await row(step("Supabase: get_project", { ...P, name: "<b>my</b> <img src=x>\u200b" })), ["Project: <b>my</b> <img src=x>⟨U+200B⟩ (" + REF + ")", 0], "plain text");
  for (const [why, ev] of [["nothing said it", []], ["another connector", step("Notion: list_projects", [P])], ["what a query brought back", step("Supabase: execute_sql", [P])], ["another kind of thing", step("Supabase: list_branches", [P])], ["only like it", step("Supabase: list_projects", [{ ...P, id: REF + "x", ref: REF.toUpperCase() }])], ["two names", [...step("Supabase: list_projects", [P]), ...step("Supabase: get_project", { ...P, name: "production" })]], ["a failed step", step("Supabase: list_projects", [P], { code: 1 })], ["the person’s own words", [{ type: "user", text: JSON.stringify([P]), at: T + 1 }]]]) assert.equal((await row(ev))[0], BARE, why);
  assert.equal((await row(step("Supabase: list_projects", [{ id: "12", name: "my-shop" }]), { project_id: "12" }))[0], "Project id: 12", "a short number is anyone’s");
});

test("TR13 a connector’s tools are asked about alike, in plain words; one whose name starts with no word we know stays as it is, in quotes", () => {
  const w = {}; new Function("window", "document", readFileSync((process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname) + "/ask-card.js", "utf8"))(w, {}); const say = (t) => w.gfAskCard.ofTool(t, "Supabase", {});
  assert.deepEqual(["execute_sql", "apply_migration", "list_tables", "get_project_url", "deploy_edge_function", "pause_project", "reset_branch", "create_branch", "Execute SQL"].map(say), ["Run this SQL", "Apply this migration", "List tables", "Read this project URL", "Deploy this edge function", "Pause this project", "Reset this branch", "Create this branch", "Run this SQL"].map((t) => t + " in Supabase?"));
  assert.deepEqual(["confirm_cost", "constructor", "zap"].map(say), ["Use “Confirm cost” in Supabase?", "Use “Constructor” in Supabase?", "Use “Zap” in Supabase?"]);
});

test("TR19 a word that only looks like several stays whole (“status”), and small words are not taken for the thing itself", () => {
  const w = {}; new Function("window", "document", readFileSync((process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname) + "/ask-card.js", "utf8"))(w, {}); const say = ([app, t]) => w.gfAskCard.ofTool(t, app, {});
  assert.deepEqual([["Linear", "Update issue status"], ["Hex", "Send analysis"], ["Vercel", "Deploy to vercel"], ["Acme", "Delete all users"], ["Acme", "Update my profile"], ["Notion", "Create pages"], ["Acme", "Delete addresses"]].map(say),
    ["Update this issue status in Linear?", "Send this analysis in Hex?", "Use “Deploy to vercel” in Vercel?", "Delete all users in Acme?", "Update my profile in Acme?", "Add these pages to Notion?", "Delete these addresses from Acme?"]);
});

test("an app whose name has a capital inside stays one word in the question, and a tool named “… in OneDrive” is the question as it stands", () => {
  const w = {}; new Function("window", "document", readFileSync((process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname) + "/ask-card.js", "utf8"))(w, {});
  for (const [app, t, q] of [["OneDrive", "Save a file in OneDrive", "Save a file in OneDrive?"], ["OneDrive", "Delete from OneDrive", "Delete from OneDrive?"], ["OneDrive", "Share a OneDrive file", "Share this file in OneDrive?"], ["OneDrive", "Move or rename in OneDrive", "Move or rename in OneDrive?"], ["OneDrive", "Make a OneDrive folder", "Use “Make a OneDrive folder” in OneDrive?"], ["OneDrive", "Search OneDrive", "Search OneDrive?"], ["OneNote", "Read a OneNote page", "Read this page in OneNote?"], ["OneNote", "Add to a OneNote page", "Add to a page in OneNote?"], ["GitHub", "Create GitHub issue", "Create this issue in GitHub?"], ["Linear", "createLinearIssue", "Create this issue in Linear?"], ["Excel", "Read cells of a workbook", "Read cells of a workbook in Excel?"], ["Vercel", "deploy_to_vercel", "Use “Deploy to vercel” in Vercel?"]]) assert.equal(w.gfAskCard.ofTool(t, app, {}), q);
});

test("TR14 a step declined with a note stays in the chat with your words while Coder goes on, and when another one is declined after it; on a phone its words are whole", { skip, timeout: 90e3 }, async () => {
  const no = (pid, comment) => ({ type: "permanswer", pid, choice: "no", ...(comment ? { comment } : {}), at: T + 4 }), one = [{ type: "user", text: "Go.", at: T }, use("execute_sql", { query: "delete from old" }, { at: T + 3 }), no("c-execute_sql", "Only read, don’t delete")], on = { type: "text", text: "I’ll only read.", at: T + 6 };
  const two = [{ type: "permission", pid: "b1", id: "s1", tool: "bash", lines: ["npm test"], at: T + 7 }, no("b1"), { type: "bash", id: "s1", command: "npm test", at: T + 8 }, { type: "result", id: "s1", code: -1, ran: false, output: "Not run: you said no.", at: T + 9 }];
  const said = (c) => c.p.evaluate((A) => [...document.querySelectorAll(A + ".cd-rejline")].map((x) => x.innerText.replace(/\s+/g, " ").trim()), c.A), WANT = "S Run this SQL in Supabase · Declined “Only read, don’t delete”";
  for (const [what, ev, running, want] of [["just answered: its step may still come", one, true, []], ["it goes on", [...one, on], true, [WANT]], ["another one was declined after it", [...one, on, ...two], false, [WANT]]]) {
    const c = await openChat(b, "coder", ev, { running, project: { where: undefined, folder: "/work/shop" }, site: SITE }); assert.deepEqual(await said(c), want, what); await c.end();
  }
  for (const width of [320, 390]) {
    const c = await openChat(b, "coder", [...one, on], { project: { where: undefined, folder: "/work/shop" }, site: { width, height: 700 } });
    const cut = await c.p.evaluate((A) => [...document.querySelectorAll(A + ".cd-rejline .cd-cmd-row, " + A + ".cd-rejline .cd-cmd-row > *")].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== "inline").map((x) => x.className), c.A); assert.deepEqual(cut, [], width + " wide"); assert.deepEqual(await said(c), [WANT]); await c.end();
  }
});

test("TR14b several steps declined one after another are each their own row, in line with the words; one that ran beside them keeps its own line, and nothing says that what never ran has failed", { skip, timeout: 120e3 }, async () => {
  // (As they come live: the step first, then its card, the answer and what it gave.)
  const bash = (n, command, ran, comment) => [{ type: "bash", id: "s" + n, command, at: T + n * 10 }, { type: "permission", pid: "b" + n, id: "s" + n, tool: "bash", lines: [command], at: T + n * 10 + 1 }, { type: "permanswer", pid: "b" + n, choice: ran ? "yes" : "no", ...(comment ? { comment } : {}), at: T + n * 10 + 2 }, ran ? { type: "result", id: "s" + n, code: 0, output: "ok", at: T + n * 10 + 3 } : { type: "result", id: "s" + n, code: -1, ran: false, output: "Not run: you said no.", at: T + n * 10 + 3 }];
  const go = { type: "user", text: "Go.", at: T }, say = { type: "text", text: "I will try.", at: T + 1 }, end = { type: "done", text: "All right.", at: T + 90 };
  const TWO = [go, say, ...bash(1, "touch a", false, "use b"), ...bash(2, "touch b", false), end], MIX = [go, say, ...bash(1, "touch a", false), ...bash(2, "ls", true), ...bash(3, "touch b", false), end];
  for (const site of [SITE, { width: 390, height: 760 }]) for (const who of ["coder", "mate"]) for (const [ev, rows, lines] of [[TWO, ["touch a", "touch b"], 0], [MIX, ["touch a", "touch b"], 1]]) {
    const c = await openChat(b, who, ev, { site, project: { where: undefined, folder: "/work/shop" } }), at = who + " " + site.width + " " + lines;
    const g = await c.p.evaluate((A) => { const q = (s) => [...document.querySelectorAll(A + ".cd-thread " + s)], x = (e) => Math.round(e.getBoundingClientRect().left), say = q(".cl-say").find((e) => /I will try/.test(e.textContent)) || q(".cd-ai")[0]; return { old: q(".cd-group-head").length, text: document.querySelector(A + ".cd-thread").innerText, rows: q("> .cd-cmd").map((e) => [e.innerText.replace(/\s+/g, " ").trim(), x(e)]), lines: q("> .tl").map(x), words: x(say) + parseFloat(getComputedStyle(say).paddingLeft) }; }, c.A);
    assert.equal(g.old, 0, at); assert.doesNotMatch(g.text, /failed/, at); assert.equal(g.rows.length, rows.length, at + JSON.stringify(g)); rows.forEach((r, i) => { assert.ok(g.rows[i][0].includes(r), at + g.rows[i][0]); assert.ok(Math.abs(g.rows[i][1] - g.words) <= 1, at + ": " + g.rows[i][1] + " and " + g.words); });
    assert.equal(g.lines.length, lines, at); for (const l of g.lines) assert.ok(Math.abs(l - g.words) <= 1, at); await c.end();
  }
});

const GONE = { kind: "delete", title: "Delete the table notes forever?", lines: ["Use Supabase: Apply migration", "You can't get this back."], yes: "Delete", no: "Don't delete" };
test("TR15 what can’t come back through a connector: its logo when it is one of our list, the app’s name in the question, one warning, and what is sent; a Mate’s in the cloud and on this computer alike", () => {
  const w = {}; new Function("window", "document", readFileSync((process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname) + "/ask-card.js", "utf8"))(w, {});
  const X = { say: (t) => String(t || ""), plain: String, see: String, hidden: () => false, badge: (n, logo) => (logo ? "LOGO " : "LETTER ") + n, gh: () => false, mark: "GH", caps: () => "", rel: (t) => String(t || ""), home: String, who: () => "Mate", mate: true };
  const card = (sure, o = {}) => w.gfAskCard.mate({ type: "approval", kind: "connector", site: "Supabase", step: "Use Supabase: Apply migration", logo: "supabase.svg", warn: "This can't be undone.", detail: JSON.stringify({ name: "drop_notes", query: "drop table notes;" }), sure: { ...GONE, ...sure }, ...o }, X), view = (c) => [c.ic, c.q, c.warn, c.l.filter(Boolean)];
  assert.deepEqual(view(card({})), ["LOGO Supabase", "Delete the table notes in Supabase forever?", "This can’t be undone.", []]); assert.match(card({}).box.html, /drop table notes;/);
  assert.deepEqual(view(card({}, { logo: undefined })), ["LETTER Supabase", "Delete the table notes in Supabase forever?", "This can’t be undone.", []], "one that is not of our list has no known logo");
  assert.deepEqual(view(card({}, { warn: "" })).slice(2), ["You can't get this back.", []], "no warning of its own: that line is it");
  assert.deepEqual(view(card({ title: "Delete 3 pages?", lines: ["Use Notion: Delete pages", "It may not be possible to get this back."] }, { site: "Notion", step: "Use Notion: Delete pages", logo: "" })), ["LETTER Notion", "Delete 3 pages in Notion?", "It may not be possible to get this back.", []], "one that may have a trash is not said to be gone for good");
  assert.equal(card({ title: "Delete the Supabase project shop forever?" }).q, "Delete the Supabase project shop forever?", "named once"); assert.equal(card({ title: "Delete the table supabase_old forever?" }).q, "Delete the table supabase_old in Supabase forever?");
  assert.deepEqual(card({ lines: [...GONE.lines, "It sends notes.csv."] }).l.filter(Boolean), ["It sends notes.csv."], "anything else its card tells stays"); assert.deepEqual(card({}, { bySite: "Supabase" }).l.filter(Boolean), ["Your setting for Supabase says to ask first."]);
  const here = w.gfAskCard.here({ type: "permission", tool: "connector", hookTool: "mcp__supabase__apply_migration", what: "Use Supabase: Apply migration", logo: "supabase.svg", input: JSON.stringify({ query: "drop table notes;" }), sure: GONE }, X); assert.deepEqual(view(here), ["LOGO Supabase", "Delete the table notes in Supabase forever?", "You can't get this back.", []]);
  // (A step in the browser: the same warning once too; how many, and a maybe, stay.)
  const step = (lines, o = {}) => w.gfAskCard.mate({ type: "approval", kind: "delete", step: "Click “Delete”", site: "notes.example.com", warn: "This can't be undone.", sure: { kind: "delete", title: "Delete this forever?", lines }, ...o }, X), at = "Click “Delete” on notes.example.com";
  assert.deepEqual([step([at, "You can't get this back."])].map((c) => [c.warn, c.l.filter(Boolean)])[0], ["This can’t be undone.", [at]]); assert.deepEqual(step([at, "You can't get this back."], { warn: "" }).l.filter(Boolean), [at, "You can't get this back."]);
  assert.deepEqual(step(["12 files. You can’t get them back."]).l.filter(Boolean).slice(-1), ["12 files. You can’t get them back."]); assert.ok(step([at, "It may not be possible to get this back."]).l.includes("It may not be possible to get this back."));
  // A command's, and a step in the browser: as before.
  assert.equal(w.gfAskCard.mate({ type: "approval", kind: "tool", step: "Run a command: rm -r old", sure: { kind: "delete", title: "Delete the folder old forever?", lines: ["12 files. You can’t get them back."] }, detail: "rm -r old" }, X).q, "Delete the folder old forever?");
});

test("TR16 after Allowed or Declined a tool known only by its own name is that name, not “Use …”; in the chat of a Mate, in the cloud and here", { skip, timeout: 60e3 }, async () => {
  const w = {}; new Function("window", "document", readFileSync((process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname) + "/ask-card.js", "utf8"))(w, {}); const X = { esc: String, see: String }, q = "Use “Confirm cost” in Supabase?", t = (how, what = q) => w.gfAskCard.line(how, what, X).replace(/<[^>]*>/g, "");
  assert.deepEqual(["Allowed", "Declined", "Always allowed", "No longer waiting"].map((h) => t(h)), ["Allowed “Confirm cost” in Supabase", "Declined “Confirm cost” in Supabase", "Always allowed “Confirm cost” in Supabase", "No longer waiting Use “Confirm cost” in Supabase"]); assert.equal(t("Allowed", "Apply this migration in Supabase?"), "Allowed Apply this migration in Supabase");
  const step = "Use Supabase: Confirm cost", c = await openChat(b, "mate", [{ type: "user", text: "Go.", at: T }, { type: "approval", id: "a1", kind: "connector", site: "Supabase", step, url: "", detail: "{}", at: T + 1 }, { type: "user", text: "Allowed: " + step, at: T + 2 }, { type: "done", text: "Done.", at: T + 3 }], { site: SITE });
  assert.match(await c.p.innerText(c.A + ".cd-thread"), /Allowed “Confirm cost” in Supabase/); await c.end();
});

test("TR17 the whole text a yes sends or keeps is in the card: a task's instructions, a changed task's, a message, a reply to a comment; more than fits is said, and an older card is as before", { skip, timeout: 60e3 }, async () => {
  const LONG = "Look at the shop.\n" + "Write down what sold. ".repeat(30) + "\nLast: tell me.";
  const [task, change, msg, reply, wake, cron, cut, old] = await cards([
    { tool: "create_scheduled_task", schedMode: "auto", what: "Create the scheduled task “Shop: mornings”, on 0 9 * * *: Look at the shop. Write… · mode: Auto", full: LONG }, { tool: "update_scheduled_task", what: "Change the scheduled task “Shop”", full: LONG },
    { tool: "send_message", what: "Send a message to Payments: Look at the shop.", full: LONG }, { tool: "artifact", what: "Reply to a comment on the page “Trip: Miami”", full: "Thanks, fixed: “July” is right now." },
    { tool: "schedule_wakeup", what: "Wake up the loop later: Look at", full: LONG }, { tool: "cron_create", what: "Schedule a prompt (0 9 * * *): Look at", full: LONG }, { tool: "send_message", what: "Send a message to Payments: Look", full: LONG, fullCut: true }, { tool: "send_message", what: "Send a message to Payments: Look at the shop." }]);
  assert.deepEqual([task.q, change.q, msg.q, reply.q, wake.q, cron.q], ["Run “Shop: mornings” every day at 9:00 AM?", "Change the scheduled task “Shop”?", "Send a message to Payments?", "Reply to a comment on the page “Trip: Miami”?", "Wake up the loop later?", "Schedule this message?"]);
  for (const x of [task, change, msg, wake, cron]) { assert.match(x.box, /Last: tell me\.$/); assert.equal(x.left, ""); } assert.match(task.box, /^Look at the shop\./); assert.match(task.lines, /In Auto, it works on its own/); assert.match(cron.lines, /9:00/);
  assert.equal(reply.box, "Thanks, fixed: “July” is right now."); assert.equal(cut.left, "The rest is too long to show here."); assert.deepEqual([old.q, old.box], ["Send a message to Payments?", "Look at the shop."]);
});

test("TR18 a connector of two accounts: the app in the question, the account on its own line; an app whose own name has brackets keeps them", () => {
  const w = {}; new Function("window", "document", readFileSync((process.env.PAGE_PUBLIC || new URL("../public/", import.meta.url).pathname) + "/ask-card.js", "utf8"))(w, {});
  const X = { say: (t) => String(t || ""), plain: String, see: String, hidden: () => false, badge: (n) => n, gh: () => false, mark: "GH", caps: () => "", rel: (t) => String(t || ""), home: String, who: () => "Mate", mate: true };
  const two = [{ id: "a1", name: "ana@work.dev" }, { id: "a2", name: "Sunny Shop" }], label = (app, tool, account) => "Use " + toolOfCall({ connector: app, label: app + ": " + tool, ...(account ? { accounts: two } : {}) }, { account }).label;
  const both = (step, o = {}) => { const c = w.gfAskCard.coder({ type: "permission", tool: "connector", what: step, input: '{"title":"x"}', ...o }, X), m = w.gfAskCard.mate({ type: "approval", kind: "connector", site: "Notion", step, detail: '{"title":"x"}', ...o }, X), view = (y) => [y.ic, y.q, ...y.l.filter(Boolean)]; assert.deepEqual(view(m), view(c), step); return view(c); };
  assert.deepEqual(both(label("Notion", "Create page", "a1")), ["Notion", "Add this page to Notion?", "With ana@work.dev"]); assert.deepEqual(both(label("Notion", "Search", "a2")), ["Notion", "Search Notion?", "With Sunny Shop"]);
  assert.deepEqual(both(label("Notion", "Update work item", "a1")), ["Notion", "Update this work item in Notion?", "With ana@work.dev"], "a word of the account's name is not taken out of the tool's");
  assert.deepEqual(both(label("Meta Ads (Pipeboard)", "Create campaign")), ["Meta Ads (Pipeboard)", "Create this campaign in Meta Ads (Pipeboard)?"]); assert.deepEqual(both(label("Meta Ads (Pipeboard)", "Create campaign", "a2")), ["Meta Ads (Pipeboard)", "Create this campaign in Meta Ads (Pipeboard)?", "With Sunny Shop"]);
  const gone = both(label("Notion", "Delete page", "a1"), { sure: { kind: "delete", title: "Delete the page Plan in Notion?", lines: ["You can't get this back."] }, warn: "This can't be undone." }); assert.deepEqual(gone, ["Notion", "Delete the page Plan in Notion?", "With ana@work.dev"], "named once");
});
