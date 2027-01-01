// MICROSOFT 365 ON THE CONNECTORS PAGE (2026-12-31; six connectors since 2027-01-01): in Discover only with its two keys, the six together under that name;
// each signed in to by itself on a made-up Microsoft, its own page with every tool on Ask for a Mate; and a company that has to approve first, once for all
// six, said on the page with the link to send. For Mates and for Coder, on a computer and a phone. Drawn in Chromium over the Worker's own routes.
// MS365_SHOT=<dir> saves pictures.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, misfits } from "./phone-site.mjs";
import { connectors, rec, done, M } from "./fixtures/connectors-page.mjs";
import { microsoft, account, KEYS } from "./fixtures/graph-rig.mjs";
import { OWN, approvalWords } from "../src/own-connectors.mjs";
import { MICROSOFT } from "../src/ms365.mjs";
import { shop, open as team, done as teamDone } from "./team-page-kit.mjs";
import { openChat } from "./fixtures/phone-chat.mjs";
import { chatOf } from "./fixtures/ask-cards.mjs";
import { connInput } from "../container/coder-agent.mjs";
const T = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 180_000 }, f);
after(async () => { await done(); await teamDone(); });
const SHOT = process.env.MS365_SHOT || "", SIX = ["Excel", "Microsoft To Do", "OneDrive", "OneNote", "Outlook", "Outlook Calendar"], READY = /is connected/; if (SHOT) mkdirSync(SHOT, { recursive: true });
const shot = async (x, n) => { if (SHOT) { await x.p.waitForTimeout(300); await x.p.screenshot({ path: SHOT + "/" + n + ".png" }); } };
const HAVE = () => [rec("cstripe001", "Stripe"), rec("cairtab001", "Airtable")];
/** The website on a phone. (In the phone app a sign-in opens in its own browser sheet, and that says the same: OW8 in own-connectors-1231.) */
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
/** The page, with Microsoft's own sign-in page made up: Accept, Not for me, and one that needs an administrator. */
async function at(o = {}) {
  const x = await connectors({ have: HAVE(), w: microsoft(account("ana@contoso.test", { name: "Ana" })), keys: KEYS, ...(o.phone ? { ua: UA } : {}), ...o });
  await x.p.context().route("https://login.microsoftonline.com/**", (r) => { const u = new URL(r.request().url()); x.went = u; const to = u.searchParams.get("redirect_uri"), s = encodeURIComponent(u.searchParams.get("state")), no = (n) => to + "?error=access_denied&error_description=" + encodeURIComponent("AADSTS" + n + ": made up") + "&state=" + s; return r.fulfill({ contentType: "text/html", body: "<h1>Sign in</h1><a id=yes href='" + to + "?code=ok&state=" + s + "'>Accept</a> <a id=company href='" + no(90094) + "'>Needs approval</a> <a id=no href='" + no(65004) + "'>Cancel</a>" }); });
  await x.p.waitForSelector(".mcx-row[data-row]"); return x;
}
const find = async (x, words = "microsoft") => { await x.p.click('[data-cx-tab="discover"]'); await x.p.fill(".cx-search input", words); };
const names = (x) => x.p.$$eval(".mcx-row:not(.mcx-head) .mcx-n > span:last-child", (l) => l.map((e) => e.firstChild.textContent)), toolsOf = (n) => MICROSOFT[OWN.find((k) => k.name === n).url.split("/").pop()].tools;
const note = (p, re) => p.waitForFunction((s) => { const n = [...document.querySelectorAll(".mcx .cx-note")].find((e) => !e.hidden && e.offsetParent); return n && new RegExp(s).test(n.textContent) && n.textContent; }, re.source).then((h) => h.jsonValue());
const connect = async (x, n) => { await find(x, n); await x.row(n).locator('[data-cx="connect"]').click(); await x.p.waitForSelector("#yes"); await x.p.click("#yes"); assert.equal(await note(x.p, READY), n + " is connected.", "by its name, in Coder too"); };
const end = async (x) => { assert.deepEqual(x.errors, []); await x.end(); };

T("MP1 Discover has the six only with both keys, together under their name where it stands from A to Z, each with its app's own sign; connected, one stands in Yours by its own name and its page has its own tools, on Ask for a Mate", async () => {
  const none = await at({ keys: {} }); await find(none); assert.deepEqual((await names(none)).filter((n) => SIX.includes(n)), []); assert.equal(await none.p.locator(".mcx-suite").count(), 0); await end(none);
  for (const phone of [false, true]) for (const dark of [false, true]) {
    const x = await at({ phone, dark }), { p } = x, tag = (phone ? "phone" : "computer") + (dark ? "-dark" : ""); await p.click('[data-cx-tab="discover"]');
    // (In the whole list: all six after the heading, and what is before and after it is where "Microsoft 365" is from A to Z.)
    const l = await p.$$eval(".mcx-t > .mcx-suite, .mcx-t > .mcx-row:not(.mcx-head)", (e) => e.map((y) => (y.matches(".mcx-suite") ? "## " + y.textContent : y.querySelector(".mcx-n > span:last-child").firstChild.textContent))), i = l.indexOf("## Microsoft 365"); assert.equal(l.filter((n) => n.startsWith("##")).length, 1); assert.deepEqual(l.slice(i + 1, i + 7), SIX); assert.ok(l[i - 1].toLowerCase() < "microsoft 365" && l[i + 7].toLowerCase() > "microsoft 365", l[i - 1] + " … " + l[i + 7]); assert.equal(l.filter((n) => SIX.includes(n)).length, 6);
    await p.locator(".mcx-suite").evaluate((e) => e.scrollIntoView({ block: "center" })); await shot(x, "list-" + tag); await find(x); assert.deepEqual(await names(x), SIX);
    for (const n of SIX) { const img = x.row(n).locator("img"); assert.match(await img.getAttribute("src"), new RegExp("logos/" + OWN.find((k) => k.name === n).logo.replace(".", "\\."))); assert.ok(await img.evaluate((y) => y.decode().then(() => y.naturalWidth > 0)), n + ": its sign is drawn"); assert.equal(await x.row(n).locator('[data-cx="connect"]').innerText(), "Connect"); } let m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); await shot(x, "found-" + tag);
    await x.row("Excel").locator('[data-cx="connect"]').click(); await p.waitForSelector("#yes"); assert.equal(x.went.pathname, "/common/oauth2/v2.0/authorize"); assert.equal(x.went.searchParams.get("scope"), "offline_access User.Read Files.ReadWrite Files.ReadWrite.All"); await p.click("#yes"); assert.match(await note(p, READY), /Excel/); await p.click('[data-cx-tab="yours"]'); assert.deepEqual(await names(x), ["Airtable", "Excel", "Stripe"]); for (const q of ["microsoft", "Microsoft 365", "excel"]) { await p.fill(".cx-search input", q); assert.deepEqual(await names(x), ["Excel"], q + ": found in Yours too"); } await p.fill(".cx-search input", ""); assert.equal(await p.locator(".mcx-suite").count(), 0); await shot(x, "yours-" + tag);
    await p.click('[data-cx-tab="discover"]'); await p.fill(".cx-search input", "microsoft"); assert.match(await x.row("Excel").innerText(), /Connected/); assert.equal(await p.locator('.mcx-row [data-cx="connect"]').count(), 5, "the others wait for their own"); await shot(x, "connected-" + tag); await p.fill(".cx-search input", "");
    await p.click('[data-cx-tab="yours"]'); await x.row("Excel").locator("button").click(); await p.waitForSelector(".mcx-m li"); const t = await p.innerText(".mcx"); assert.match(t, /ana@contoso\.test/); assert.match(t, /Write cells of a workbook/); assert.doesNotMatch(t, /Send mail|gofarther\.dev|graph\.microsoft|Custom connector/);
    const on = await p.$$eval("[data-cx-tool] input:checked", (e) => e.map((y) => y.value)); assert.equal(on.length, toolsOf("Excel").length); assert.deepEqual([...new Set(on)], ["ask"]); assert.deepEqual(await p.$$eval(".mcx-sb[data-g]", (e) => e.map((b) => b.textContent.trim())), ["Ask", "Ask"]); m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); await shot(x, "page-" + tag); await end(x);
  }
});

T("MP4 found by each app's name, by their company's and by what they are for", async () => {
  const x = await at(), has = async (w) => { await find(x, w); return (await names(x)).filter((n) => SIX.includes(n)); };
  for (const w of ["microsoft", "office", "Microsoft 365", "office 365"]) assert.deepEqual(await has(w), SIX, w); assert.deepEqual(await has("excel"), ["Excel"]); assert.deepEqual(await has("outlook"), ["Outlook", "Outlook Calendar"]); assert.deepEqual(await has("word"), ["OneDrive"]); assert.deepEqual(await has("spreadsheet"), ["Excel"]); assert.deepEqual(await has("hotmail"), ["Outlook", "Outlook Calendar"]); assert.deepEqual(await has("onenote"), ["OneNote"]); assert.deepEqual(await has("todo"), ["Microsoft To Do"]); await end(x);
});

T("MP5 two of them with two accounts: each says its own, and one disconnected leaves the other as it was", async () => {
  const work = account("ana@contoso.test", { name: "Ana" }), home = account("ana@outlook.test", { name: "Ana", kind: "personal" }), x = await at({ w: microsoft(work, home) }), { p } = x; await connect(x, "Outlook"); x.w.who = home; await connect(x, "OneDrive"); await p.click('[data-cx-tab="yours"]');
  const page = async (n) => { await x.row(n).locator("button").click(); await p.waitForSelector(".mcx-m li"); const t = await p.innerText(".mcx"); return t; }, back = async () => { await p.goBack(); await p.waitForSelector(".mcx-row[data-row]"); };
  assert.match(await page("Outlook"), /ana@contoso\.test/); await back(); assert.match(await page("OneDrive"), /ana@outlook\.test/); await p.click('[data-cx="disconnect"]'); assert.match((await p.innerText('[role="alertdialog"]')).replace(/\s+/g, " "), /^Disconnect OneDrive\?[^?]*Nothing in your OneDrive is deleted/); await p.click('[role="alertdialog"] [data-yes]'); await note(p, /OneDrive is disconnected/); await p.waitForFunction(() => document.querySelector(".mcx-row[data-row]") && ![...document.querySelectorAll(".mcx-row[data-row]")].some((e) => /OneDrive/.test(e.textContent)));
  assert.deepEqual((await x.list()).filter((n) => SIX.includes(n)), ["Outlook"]); const c = (await M.readConnectors(x.bucket, "u1", "mates")).find((k) => k.name === "Outlook"); assert.equal(c.status, "ok"); const r = await M.callTool(x.env, x.bucket, "u1", c.id, "list_mail_folders", {}, { fetchFn: x.w.fetchFn, side: "mates" }); assert.match(r.text, /Inbox/); await end(x);
});

T("MP2 a company that has to approve it first: said once, for all six, with the link for its administrator, and nothing of Microsoft's own words; the link opens Microsoft's page for it; a plain no says to send it if that was why", async () => {
  for (const o of [{}, { phone: true }, { gh: "on" }]) {
    const x = await at(o), { p } = x, LINK = "https://gofarther.test/api/coder/connectors/approve/microsoft-365"; await find(x); await x.row("Outlook").locator('[data-cx="connect"]').click(); await p.click("#company"); let t = await note(p, /has to approve/); assert.equal(t, approvalWords("approve-microsoft-365", "https://gofarther.test"), "the page's words are the browser page's"); assert.match(t, /One approval covers Outlook, Outlook Calendar, Excel, OneDrive, OneNote and Microsoft To Do\./); assert.ok(t.endsWith(LINK)); assert.ok(!/AADSTS/.test(await p.innerText("body"))); assert.ok(!/connector=/.test(p.url()), "the address is clean again");
    const m = await misfits(p); assert.deepEqual([m.wide, m.out], [0, []]); await shot(x, "approve-" + (o.phone ? "phone" : o.gh ? "coder" : "computer"));
    const r = await x.raw("GET", "/connectors/approve/microsoft-365"); assert.match(r.headers.get("location"), /^https:\/\/login\.microsoftonline\.com\/organizations\/v2\.0\/adminconsent\?/);
    await p.click('[data-cx-tab="yours"]').catch(() => {}); await x.row("Outlook").locator("button").click(); await p.click("#no"); t = await note(p, /was not finished/); assert.equal(t, approvalWords("maybe-microsoft-365", "https://gofarther.test")); await end(x);
  }
});

T("MP3 in Coder they are the same: together under their name, tools that only read run without asking, as with any connector, and all others ask", async () => {
  const x = await at({ gh: "on" }), { p } = x; await find(x); assert.equal(await p.innerText(".mcx-suite"), "Microsoft 365"); assert.deepEqual(await names(x), SIX); await shot(x, "coder-discover"); await connect(x, "OneDrive"); await p.click('[data-cx-tab="yours"]'); await x.row("OneDrive").locator("button").click(); await p.waitForSelector(".mcx-m li"); await shot(x, "coder-page");
  const now = (n) => p.locator('[data-cx-tool$="' + n + '"] input:checked').getAttribute("value"); for (const t of toolsOf("OneDrive")) assert.equal(await now(t.name), t.read ? "allow" : "ask", t.name); const c = (await M.readConnectors(x.bucket, "u1", "coder")).find((k) => k.name === "OneDrive"); assert.equal(c.status, "ok"); await end(x);
});

T("MP6 in a team's list of what its people can use: none without the keys; with them the six one after the other, each with its own switch, found by their company's name too", async () => {
  const s = await shop(); await s.agree("mia");
  try {
    for (const keys of [{}, KEYS]) for (const where of keys === KEYS ? ["web", "phone"] : ["web"]) {
      Object.assign(s.w.env, keys); const x = await team(s.w, s.ana, { where, team: s.t, at: "/team/permissions" }), { p } = x, l = () => p.$$eval('[data-sw^="app:"]', (e) => e.map((y) => y.getAttribute("data-sw").split("/").pop()));
      await x.see("Voice", ".tm-page"); await p.click('[data-do="list:apps"]'); await x.see("Airtable", ".tm-page"); const all = await l(), i = all.indexOf("outlook"); if (keys !== KEYS) { assert.equal(i, -1); await x.ctx.close(); continue; }
      assert.deepEqual(all.slice(i, i + 6), OWN.map((k) => k.url.split("/").pop())); await p.fill("#tmAppQ", "microsoft"); await p.waitForFunction(() => document.querySelectorAll('[data-sw^="app:"]').length === 6); await x.see("Microsoft 365", ".tm-page"); assert.deepEqual(await x.wide(), []); await p.locator("#tmAppQ").evaluate((e) => e.scrollIntoView({ block: "start" })); await shot(x, "team-" + (where === "web" ? "computer" : "phone"));
      await p.fill("#tmAppQ", "excel"); await p.waitForFunction(() => document.querySelectorAll('[data-sw^="app:"]').length === 1); if (where === "phone") { await p.click('[data-sw$="/connectors/excel"]'); await x.see("1 switched off", ".tm-page"); const d = (await s.ana.get("/team/" + s.t.id + "/shared")).d; assert.deepEqual(d.apps.filter((a) => !a.on).map((a) => a.name), ["Excel"], "one off leaves the other five"); } assert.deepEqual(x.errors, []); await x.ctx.close();
    }
  } finally { s.w.end(); }
});

T("MP7 the card before a mail with files goes names each of them, its path and its size, for a Mate and in Coder, on a computer and a phone; so does the one before a draft is sent, with its words, Cc and Bcc, and without its number", async () => {
  const b = await chromium.launch(); try {
    const mail = { to: ["bo@shop.test"], subject: "Offer for March", body: "Hi Bo,\n\nHere is everything.\n\nAna", attachments: [{ file: "/Invoices/March.pdf", size: "1.2 MB" }, { file: "/Offers/Prices.xlsx", size: "12 KB" }] }, draft = { id: "AAMkAGI2", subject: "Offer for March", to: ["bo@shop.test"], cc: ["di@shop.test"], bcc: ["ana@shop.test"], body: "Hi Bo,\n\nHere is the offer we talked about. It is good until Friday.\n\nAna", attachments: ["March.pdf (1.2 MB)", "Prices.xlsx (12 KB)"] };
    for (const [who, phone, title, args] of [["mate", false, "Send mail", mail], ["mate", true, "Send mail", mail], ["coder", false, "Send mail", mail], ["mate", true, "Send a draft", draft], ["mate", false, "Send a draft", draft], ["coder", false, "Send a draft", draft], ["coder", true, "Send a draft", draft]]) {
      assert.ok(toolsOf("Outlook").some((t) => t.title === title)); const use = "Use Outlook: " + title, e = who === "mate" ? { type: "approval", id: "ap1", kind: "connector", site: "Outlook", step: use, logo: "outlook.svg", request: true, why: "", detail: connInput(args, { whole: true }), at: Date.now() } : { type: "permission", pid: "p1", tool: "connector", hookTool: title === "Send mail" ? "mcp__outlook__send_mail" : "mcp__outlook__send_draft", what: use, logo: "outlook.svg", input: connInput(args), why: "", at: Date.now() };
      const c = chatOf(who, "It is ready.", e), x = await openChat(b, who, c.events, { ...c.o, site: phone ? {} : { width: 1180, height: 800, touch: false, ua: undefined } }), sel = x.A + ".gf-askc.is-live"; await x.p.waitForSelector(sel); const t = (await x.p.innerText(sel)).replace(/\s+/g, " ");
      assert.match(t, /Outlook/); assert.match(t, /bo@shop\.test/); for (const w of title === "Send mail" ? ["Attachments: /Invoices/March.pdf (1.2 MB), /Offers/Prices.xlsx (12 KB)"] : ["Send this draft in Outlook?", "To: bo@shop.test", "Cc: di@shop.test", "Bcc: ana@shop.test", "Attachments: March.pdf (1.2 MB), Prices.xlsx (12 KB)", "Here is the offer we talked about. It is good until Friday."]) assert.ok(t.includes(w), w + " in " + t); assert.doesNotMatch(t, /\bId:|AAMk/, "its own number tells nobody anything"); await shot(x, "card-" + (title === "Send mail" ? who : "draft-" + who) + (phone ? "-phone" : "")); await x.end();
    }
  } finally { await b.close(); }
});

T("MP8 the long number Microsoft gives a mail, an event or a task stands on no card that says its name, before it is read as before it is changed: each tool that takes one needs the name too; one without a name, and another server's, stays", async () => {
  const pairs = (sch) => { const p = (sch && sch.properties) || {}; return [...(p.id ? [["subject", "title", "name"].find((k) => p[k] && (sch.required || []).includes(k)) || ""] : []), ...Object.values(p).flatMap((v) => pairs(v.type === "array" ? v.items : v))]; }, seen = Object.values(MICROSOFT).flatMap((s) => s.tools.filter((t) => pairs(t.input).length).map((t) => [t.name, pairs(t.input)]));
  assert.equal(seen.length, 23); assert.deepEqual(seen.map(([n]) => n).filter((n) => /^(?:read|get)_/.test(n)), ["read_mail", "get_mail_attachment", "read_event", "read_page"]); for (const [n, p] of seen) assert.ok(p.every(Boolean), n + " asks for the name beside the number");
  const id = "AAMkAGQ5ZTdhMmY4LTNjMWItNGY2ZC05YTcwLWIyYzRkNjE4ZTUzYQBGAAAAAAC7hXv2Kq0mTZ1wPp5cRrYtBwD4uVnE8sJkQ6yL=", m = (subject) => ({ id, subject }), b = await chromium.launch(); try {
    for (const [who, phone, app, logo, title, args, want, gone] of [
      ["mate", true, "Outlook", "outlook.svg", "Reply to mail", { ...m("Lunch on Friday"), to: ["bo@shop.test"], body: "See you there." }, ["Lunch on Friday", "To: bo@shop.test", "See you there."], true],
      ["coder", false, "Outlook", "outlook.svg", "Delete mail", { mails: [m("Lunch on Friday"), m("Old offer")] }, ["Lunch on Friday", "Old offer"], true],
      ["mate", false, "Outlook Calendar", "outlook.svg", "Reply to an invite", { id, title: "Team lunch", answer: "yes" }, ["Say yes to this invite in Outlook Calendar?", "Team lunch"], true],
      ["coder", true, "Microsoft To Do", "microsoft-to-do.svg", "Finish To Do tasks", { tasks: [{ list: "Home", id, title: "Call the bank" }, { list: "Work", id, title: "Send the offer" }] }, ["Call the bank", "Send the offer", "Home", "Work"], true],
      ["mate", true, "Outlook", "outlook.svg", "Read mail", { ...m("Lunch on Friday"), time_zone: "Europe/Lisbon" }, ["Read this mail in Outlook?", "Lunch on Friday", "Time zone: Lisbon"], true],
      ["coder", false, "Outlook", "outlook.svg", "Get a mail attachment", { ...m("Offer for March"), attachment: "March.pdf" }, ["Get this attachment from Outlook?", "Offer for March", "Attachment: March.pdf"], true],
      ["mate", false, "Outlook Calendar", "outlook.svg", "Read a calendar event", { id, title: "Team lunch", time_zone: "Europe/Lisbon" }, ["Read this event in Outlook Calendar?", "Team lunch", "Time zone: Lisbon"], true],
      ["coder", true, "OneNote", "onenote.svg", "Read a OneNote page", { id, title: "Kickoff" }, ["Read this page in OneNote?", "Kickoff"], true],
      // (One asked before the mail's subject had to be given with it: in an older chat, or by an AI that left it out.)
      ["mate", false, "Outlook", "outlook.svg", "Read mail", { id }, [id], false],
      ["mate", false, "Outlook", "", "Reply to mail", { ...m("Lunch on Friday"), body: "See you there." }, ["Lunch on Friday", "Id: " + id], false],
    ]) {
      const use = "Use " + app + ": " + title, e = { ...(who === "mate" ? { type: "approval", id: "ap1", kind: "connector", site: app, step: use, request: true, detail: connInput(args, { whole: true }) } : { type: "permission", pid: "p1", tool: "connector", hookTool: "mcp__x__y", what: use, input: connInput(args) }), ...(logo ? { logo } : {}), why: "", at: Date.now() };
      const c = chatOf(who, "Here it is.", e), x = await openChat(b, who, c.events, { ...c.o, site: phone ? {} : { width: 1180, height: 800, touch: false, ua: undefined } }), sel = x.A + ".gf-askc.is-live"; await x.p.waitForSelector(sel); const t = (await x.p.innerText(sel)).replace(/\s+/g, " ");
      for (const w of want) assert.ok(t.includes(w), w + " in " + t); if (gone) assert.doesNotMatch(t, /\bid:|AAMk/i, title); await shot(x, "named-" + title.toLowerCase().replace(/ /g, "-") + "-" + who + (phone ? "-phone" : "") + (gone ? "" : "-number")); await x.end();
    }
  } finally { await b.close(); }
});

T("MP9 the cards in plain words on the real page: three mails deleted, an event changed, a tool's odd name and a shared file, for a Mate and in Coder, on a computer and a phone; nothing is cut off at the side", async () => {
  const y = new Date().getFullYear(), id = "AAMkAGQ5ZTdhMmY4LTNjMWItNGY2ZC05YTcwLWIyYzRkNjE4ZTUz", b = await chromium.launch(); try {
    for (const [who, phone, app, logo, title, args, want] of [
      ["mate", true, "Outlook", "outlook.svg", "Delete mail", { mails: ["Lunch on Friday", "Old offer", "Newsletter, week 52"].map((subject) => ({ id, subject })) }, ["Delete 3 mails from Outlook?", "They go to Deleted Items.", "Lunch on Friday", "Old offer", "Newsletter, week 52"]],
      ["coder", false, "Outlook Calendar", "outlook.svg", "Change an event and send updates", { id, title: "Team lunch", start: y + "-01-08T13:00", time_zone: "Europe/Lisbon" }, ["Change this event in Outlook Calendar?", "Everyone invited gets an update.", "Team lunch", "Starts:", "1:00 PM", "Time zone: Lisbon"]],
      ["mate", false, "Excel", "excel.svg", "Filter rows", { path: "/Sales/2026.xlsx", sheet: "March", where: [{ column: "C", is: ["Paid", "Open"] }] }, ["Filter these rows in Excel?", "Workbook: /Sales/2026.xlsx", "Column C: is “Paid” or “Open”"]],
      ["coder", true, "OneDrive", "onedrive.svg", "Share a OneDrive file", { path: "/Plans/May.pdf", can: "edit", who: "anyone" }, ["Share this file from OneDrive?", "Anyone with the link can change it.", "Path: /Plans/May.pdf"]],
    ]) {
      const use = "Use " + app + ": " + title, e = who === "mate" ? { type: "approval", id: "ap1", kind: "connector", site: app, step: use, logo, request: true, detail: connInput(args, { whole: true }), why: "", at: Date.now() } : { type: "permission", pid: "p1", tool: "connector", hookTool: "mcp__x__y", what: use, logo, input: connInput(args), why: "", at: Date.now() };
      const c = chatOf(who, "Here it is.", e), x = await openChat(b, who, c.events, { ...c.o, site: phone ? {} : { width: 1180, height: 800, touch: false, ua: undefined } }), sel = x.A + ".gf-askc.is-live"; await x.p.waitForSelector(sel); const t = (await x.p.innerText(sel)).replace(/\s+/g, " "); for (const w of want) assert.ok(t.includes(w), w + " in " + t); assert.doesNotMatch(t, /Use “|AAMk|T13:00/);
      assert.ok(await x.p.$eval(sel, (c) => c.scrollWidth <= c.clientWidth + 1 && c.getBoundingClientRect().right <= innerWidth), title); await x.end();
    }
  } finally { await b.close(); }
});
