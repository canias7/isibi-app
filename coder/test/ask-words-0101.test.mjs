// A MICROSOFT APP'S CARD IN PLAIN WORDS (2027-01-01, public/ask-words.js): a question people would ask, one line for each mail or task, days and times as
// people write them, and everything that is sent still on the card. No browser: the page's own two files, with what coder.js lends the card made up.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MICROSOFT } from "../src/ms365.mjs";
import { connInput } from "../container/coder-agent.mjs";
import { named, cutInput } from "../container/connector-input.mjs";

const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8"), w = {}; for (const f of ["ask-words.js", "ask-card.js"]) new Function("window", "document", read(f))(w, {});
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), HID = /[\u200b\u202e\u2066]/;
const X = { esc, see: (s) => esc(s).replace(/[\u200b\u202e\u2066]/g, (c) => "⟨U+" + c.codePointAt(0).toString(16).toUpperCase() + "⟩"), hidden: (s) => HID.test(String(s)), gh: () => false, badge: (n) => n, mark: "gh", rel: (t) => t || "", say: (t) => t || "", plain: (t) => t || "", mate: false };
const text = (h) => String(h || "").replace(/<\/(?:div|b|p)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const LOGO = { Outlook: "outlook.svg", "Outlook Calendar": "outlook.svg", Excel: "excel.svg", OneDrive: "onedrive.svg", OneNote: "onenote.svg", "Microsoft To Do": "microsoft-to-do.svg" }, SERVERS = Object.values(MICROSOFT), ALL = SERVERS.flatMap((s) => s.tools.map((t) => [s.title, t]));
const ID = "AAMkAGQ5ZTdhMmY4LTNjMWItNGY2ZC05YTcwLWIyYzRkNjE4ZTUz";
/** The card for a tool, for Coder or a Mate: [question, grey lines, box, its warning]. */
const card = (app, title, args, { mate = false, logo = LOGO[app], sure = null } = {}) => {
  const use = "Use " + app + ": " + title, c = mate ? w.gfAskCard.mate({ type: "approval", kind: "connector", site: app, step: use, logo, detail: connInput(args, { whole: true }), why: "", ...(sure ? { sure } : {}) }, X) : w.gfAskCard.coder({ type: "permission", tool: "connector", hookTool: "mcp__x__y", what: use, logo, input: connInput(args), why: "" }, X);
  return { q: c.q, l: c.l.filter(Boolean), box: c.box ? text(c.box.html) : "", hid: !!(c.box && c.box.hid), warn: c.warn || "" };
};

test("AW1 every tool of the six apps asks a plain question: none by its tool's name in quotes, each with the app's name in it, and no name here is a tool's old one", () => {
  const titles = new Set(ALL.map(([, t]) => t.title)); assert.equal(ALL.length, 90); assert.deepEqual(w.gfAskWords.tools.filter((t) => !titles.has(t)), []); assert.equal(titles.size, 90, "no two tools have one name");
  for (const [app, t] of ALL) for (const a of [{}, { mails: [{ id: ID, subject: "Lunch" }], read: true, flag: "on", path: "/a.xlsx", rows: "1:2", what: "colours", on: true }]) { const { q } = card(app, t.title, a); assert.match(q, /^[A-Z][^“”%]*\?$/, t.name + ": " + q); assert.ok(q.includes(app), q); assert.doesNotMatch(q, /\bor\b|colour/i, t.name + ": " + q); if (!Object.keys(a).length) break; }
});

// (A value of its own in every field a tool can take: whatever is sent has to be on the card, but for the numbers Microsoft gives things that are named beside them.)
test("AW2 everything that is sent is on the card: a value of its own in every field of each tool, and each yes and no, number and choice by its field", () => {
  let n = 0; const fill = (sch, k, seen) => {
    if (sch.properties) return Object.fromEntries(Object.entries(sch.properties).map(([j, p]) => [j, fill(p, j, seen)]));
    if (sch.type === "array") return [fill(sch.items || { type: "string" }, k, seen), fill(sch.items || { type: "string" }, k, seen)];
    if (sch.enum) return sch.enum[0]; const ty = Array.isArray(sch.type) ? sch.type[0] : sch.type; if (ty === "boolean") return true; if (ty === "integer" || ty === "number") { const v = 7001 + ++n; seen.push([k, v]); return v; }
    const v = "value" + ++n + "x"; seen.push([k, v]); return v;
  };
  for (const [app, t] of ALL) for (const mate of [false, true]) {
    const seen = [], a = fill(t.input, "", seen), named = (o) => o && typeof o === "object" && (Array.isArray(o) ? o.some(named) : ("id" in o && ("subject" in o || "title" in o || "name" in o)) || Object.values(o).some(named)), c = card(app, t.title, a, { mate }), all = [c.q, ...c.l, c.box].join("\n");
    for (const [k, v] of seen) { if (k === "id" && named(a)) { assert.ok(!all.includes(v), t.name + " " + k); continue; } const as = k === "reminder_minutes" ? (v % 60 ? v + " minutes" : v / 60 + " hour") : k === "size" && t.name === "start_upload" ? Math.round(v / 1024) + " KB" : String(v); assert.ok(all.includes(as), t.name + "." + k + " = " + v + " is not on: " + all); }
  }
});
test("AW3 a choice or a yes or no is on the card too, whichever it is: no two of them make the same card", () => {
  const one = (sch) => (sch.enum ? sch.enum : sch.type === "boolean" ? [true, false] : null), BASE = { mails: [{ id: ID, subject: "Lunch" }], id: ID, title: "Team lunch", name: "Bills", path: "/a.xlsx", sheet: "May", range: "A1:B2", value: 5, folder: "/Clients" };
  for (const [app, t] of ALL) {
    const p = t.input.properties || {}, base = Object.fromEntries(Object.entries(BASE).filter(([k]) => p[k])), full = { ...base, ...Object.fromEntries(Object.entries(p).filter(([k, v]) => one(v) && (t.input.required || []).includes(k)).map(([k, v]) => [k, one(v)[0]])) };
    for (const [k, v] of Object.entries(p)) { const l = one(v); if (!l) continue; const cards = l.map((y) => JSON.stringify(card(app, t.title, { ...full, [k]: y }))); assert.equal(new Set(cards).size, l.length, t.name + "." + k); }
  }
});

test("AW4 the questions count: three mails, two tasks, and one is “this”; each stands on a line of its own; what a long list left out is counted", () => {
  const m = (...l) => ({ mails: l.map((subject) => ({ id: ID, subject })) }); let c = card("Outlook", "Delete mail", m("Lunch on Friday", "Old offer", "Newsletter, week 52"), { mate: true });
  assert.equal(c.q, "Delete 3 mails from Outlook?"); assert.deepEqual(c.l, ["They go to Deleted Items."]); assert.equal(c.box, "Lunch on Friday\nOld offer\nNewsletter, week 52\n");
  c = card("Outlook", "Delete mail", m("Lunch on Friday")); assert.equal(c.q, "Delete this mail from Outlook?"); assert.equal(c.box, "Lunch on Friday\n"); assert.deepEqual(c.l, ["It goes to Deleted Items."]);
  c = card("Microsoft To Do", "Finish To Do tasks", { tasks: [{ list: "Home", id: ID, title: "Call the bank" }, { list: "Work", id: ID, title: "Send the offer" }] }); assert.equal(c.q, "Mark 2 tasks as done in Microsoft To Do?"); assert.equal(c.box, "Call the bank in Home\nSend the offer in Work\n");
  assert.equal(card("Outlook", "Mark mail as read or unread", { ...m("a", "b"), read: false }).q, "Mark 2 mails as unread in Outlook?"); assert.equal(card("Outlook", "Flag mail or mark it as important", { ...m("a"), important: false }).q, "Mark this mail as not important in Outlook?");
  const many = m(...[...Array(120).keys()].map((i) => "A mail with quite a long subject, number " + i)); c = card("Outlook", "Delete mail", many); assert.equal(c.q, "Delete 120 mails from Outlook?"); assert.match(c.box, /\n… \(\d+ more are sent and not shown here\)\n$/);
  // (Microsoft's numbers are as long as this: fifty mails fit, as they are taken out before the text is made short. container/coder-agent.mjs)
  const fifty = { mails: [...Array(50).keys()].map((i) => ({ id: ID.repeat(3), subject: "Order " + i })) }, all = card("Outlook", "Delete mail", named("outlook.svg", fifty)); assert.equal(all.q, "Delete 50 mails from Outlook?"); assert.equal(all.box.trim().split("\n").length, 50); assert.ok(!connInput(named("outlook.svg", fifty)).includes(ID)); assert.equal(named("notion.svg", fifty), fifty); assert.equal(named(undefined, fifty), fifty);
  assert.deepEqual(named("outlook.svg", { id: ID, mails: [{ id: ID, subject: " " }], n: { id: ID, title: "x" } }), { id: ID, mails: [{ id: ID, subject: " " }], n: { title: "x" } });
  // (A list of mails is cut like any list; one with an address in it, and people's own lists, never are.)
  const long = (k, f) => cutInput({ [k]: [...Array(9).keys()].map(f) }, [60, 5])[k]; assert.equal(long("mails", (i) => ({ subject: "s" + i })).length, 6); assert.equal(long("mails", (i) => ({ subject: i === 8 ? "for bo@shop.test" : "s" + i })).length, 7); assert.equal(long("mails", (i) => "a" + i + "@shop.test").length, 9); assert.equal(long("attendees", (i) => ({ name: "n" + i })).length, 9);
  assert.equal(w.gfAskWords("outlook.svg", "Outlook", "Delete mail", null, String).q, "Delete these mails from Outlook?");
  // (One without its subject keeps its number, as nothing else says which it is.)
  c = card("Outlook", "Delete mail", { mails: [{ id: ID, subject: "" }, { id: ID, subject: "Old offer" }] }); assert.match(c.box, new RegExp("^\\(no subject\\) id: " + ID)); assert.match(c.box, /\nOld offer\n/);
});

test("AW5 days and times as people write them, in the time that was given and never moved; what is no such moment stays as it came", () => {
  const y = new Date().getFullYear(), at = (v, k = "start") => (new RegExp("(?:Starts|Due): (.*)").exec(card(k === "due" ? "Microsoft To Do" : "Outlook Calendar", k === "due" ? "Add a To Do task" : "Create an event", { title: "Lunch", [k]: v, time_zone: "America/New_York" }).box) || [])[1].replace(/\u202f/g, " ");
  const said = (iso, o) => new Date(iso + "Z").toLocaleString([], { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", ...o }).replace(/\u202f/g, " "), T = { hour: "numeric", minute: "2-digit" };
  assert.equal(at(y + "-03-08T02:30"), said(y + "-03-08T02:30", T), "an hour that some places skip"); assert.equal(at(y + 1 + "-01-08T13:00:00"), said(y + 1 + "-01-08T13:00", { ...T, year: "numeric" })); assert.equal(at(y + "-06-30", "due"), said(y + "-06-30T00:00", {}));
  for (const v of [y + "-02-31", y + "-13-01T10:00", "tomorrow", y + "-06-30T25:00", y + "-06-30T10:05:30"]) assert.equal(at(v), v);
  const c = card("Outlook Calendar", "Change an event and send updates", { id: ID, title: "Team lunch", start: y + "-01-08T13:00", time_zone: "Europe/Lisbon" }); assert.equal(c.q, "Change this event in Outlook Calendar?"); assert.deepEqual(c.l, ["Everyone invited gets an update."]); assert.match(c.box, /^Team lunch\nStarts: .+\nTime zone: Lisbon\n$/);
});

test("AW6 a grey line says only what the tool does: who hears of a changed event, who can open a shared file, and where deleted things go", () => {
  const ev = (a) => card("Outlook Calendar", "Change an event and send updates", { id: ID, title: "Team lunch", time_zone: "Europe/Lisbon", ...a }).l;
  assert.deepEqual(ev({ reminder_minutes: 15 }), []); assert.deepEqual(ev({ add_people: ["d@d.test"], reminder_minutes: 5 }), ["Those who are new or no longer invited get an update."]); assert.deepEqual(ev({ add_people: ["d@d.test"], location: "Room 2" }), ["Everyone invited gets an update."]);
  const sh = (can, who, path = "/Plans/May.pdf") => card("OneDrive", "Share a OneDrive file", { path, can, who }); assert.deepEqual(sh("edit", "anyone").l, ["Anyone with the link can change it."]); assert.deepEqual(sh("view", "company").l, ["People in your company who have the link can see it."]); assert.equal(sh("view", "anyone").q, "Share this file from OneDrive?");
  assert.equal(sh("view", "anyone", "/Photos").q, "Share this from OneDrive?", "a folder is not called a file"); const odd = sh("own", "world"); assert.deepEqual(odd.l, []); assert.match(odd.box, /They can: own\n/); assert.match(odd.box, /Opens for: world\n/);
  // (A Mate's card for what may be gone for good: of these it is known.)
  const sure = { kind: "delete", title: "Delete 3 old mails?", lines: ["It may not be possible to get this back."] }, del = (app, t, a) => card(app, t, a, { mate: true, sure });
  let c = del("Outlook", "Delete mail", { mails: [{ id: ID, subject: "a" }, { id: ID, subject: "b" }] }); assert.equal(c.q, "Delete 2 mails from Outlook?"); assert.deepEqual(c.l, ["They go to Deleted Items."]); assert.equal(c.warn, "");
  c = del("Outlook", "Delete a contact", { id: ID, name: "Ana Lee" }); assert.equal(c.warn, "You can’t get this back."); assert.deepEqual(c.l, []); c = del("Excel", "Delete a sheet", { path: "/a.xlsx", sheet: "May" }); assert.equal(c.q, "Delete this sheet in Excel?"); assert.equal(c.warn, "It may not be possible to get this back.");
  assert.deepEqual(card("Microsoft To Do", "Delete a To Do task", { list: "Home", id: ID, title: "Call the bank" }).l, ["You can’t get it back."]);
  // (What only may delete something keeps the question of the check that looked at it.)
  assert.equal(del("Outlook", "Make an Inbox rule", { name: "Ads", mails: { words: ["ad"] }, then: { delete: true } }).q, "Delete 3 old mails in Outlook?");
});

test("AW7 several fields that say one thing are one line: how it repeats, a sort, a filter, a color rule, rows by their number, a rule for mail, files that go along", () => {
  const box = (app, t, a) => card(app, t, a).box, P = { path: "/Sales/2026.xlsx", sheet: "March" };
  assert.match(box("Outlook Calendar", "Create an event", { title: "Gym", start: "2027-01-04T18:00", time_zone: "Europe/Lisbon", repeat: { every: "week", interval: 2, days: ["monday", "friday"], times: 10 } }), /\nRepeats: Every 2 weeks on Monday, Friday, 10 times\n/);
  assert.match(box("Excel", "Sort rows", { ...P, range: "A1:F90", by: [{ column: "C", descending: true }, { column: "A" }] }), /\nBy: column C, highest or Z first; then column A, lowest or A first\n/);
  assert.match(box("Excel", "Filter rows", { ...P, where: [{ column: "C", is: ["Paid", "Open"] }, { column: "D", over: 100, under: 500 }, { column: "E", empty: true }] }), /\nColumn C: is “Paid” or “Open”\nColumn D: over 100, under 500\nColumn E: is empty\n/);
  assert.match(box("Excel", "Add a colour rule", { ...P, range: "B2:B90", when: "between", value: 5, value2: 10, fill: "red" }), /\nColors cells: From 5 to 10\nBackground: red\n/); const odd = box("Excel", "Add a colour rule", { ...P, range: "B2", when: "over", value: 5, value2: 9 }); for (const t of ["When: over", "Value: 5", "Value2: 9"]) assert.ok(odd.includes(t), odd);
  assert.match(box("Excel", "Write cells of a workbook", { ...P, start: "B12", rows: [["Rent", 1200, null], ["Food, drinks", true, "=SUM(B2:B3)"]] }), /\nFrom cell: B12\nRow 12: Rent \| 1200 \| \(as it is\)\nRow 13: Food, drinks \| TRUE \| =SUM\(B2:B3\)\n/); assert.match(box("Excel", "Add rows to a workbook", { ...P, rows: [["a", null]] }), /\nNew row: a \| \(empty\)\n/);
  assert.match(box("Outlook", "Make an Inbox rule", { name: "Bills", mails: { from: ["bank@b.test"], with_attachments: true }, not: { words: ["ad"] }, then: { move_to: "Bills", mark_read: true } }), /^Bills\nMail from: bank@b\.test\nMail with attachments: Yes\nBut not mail with the words: ad\nThen move it to: Bills\nThen mark it as read: Yes\n$/);
  assert.match(box("Outlook", "Send mail", { to: ["bo@shop.test"], subject: "Offer", body: "Hi Bo", attachments: [{ file: "/a.pdf", size: "1 MB" }, { name: "list.csv", text: "a,b" }, { mail_id: ID, attachment: "Plan.docx" }] }), new RegExp("\\nAttachments: /a\\.pdf \\(1 MB\\)\\nAttachment: list\\.csv\\nWhat is in it: a,b\\nAttachment: Plan\\.docx\\nFrom the mail: " + ID + "\\nHi Bo\\n$"));
  assert.equal(card("OneDrive", "Search OneDrive", { query: "plan" }).q, "Search OneDrive?"); let s = card("OneDrive", "Search OneDrive", { query: "plan", shared: true }); assert.equal(s.q, "Look for files shared with you in OneDrive?"); assert.doesNotMatch(s.box, /Shared/); // (one tool looks in both)
  assert.match(box("Outlook", "Send a draft", { id: ID, subject: "Offer", to: ["bo@shop.test"], attachments: ["March.pdf (1.2 MB)", "Prices.xlsx (12 KB)"] }), /\nAttachments: March\.pdf \(1\.2 MB\), Prices\.xlsx \(12 KB\)\n$/);
  assert.match(box("Excel", "Read cells of a workbook", { path: "shared:Budget.xlsx|b!x9|01ABC" }), /^Workbook: Budget\.xlsx \(shared with you\)\n$/); assert.match(box("Excel", "Read cells of a workbook", { path: "shared:Budget.xlsx|b!x9|01ABC|more" }), /01ABC\|more/);
});

test("AW8 only for these apps' own logos, with or without this file; characters nobody can see are still marked, and nothing is HTML", () => {
  const a = { mails: [{ id: ID, subject: "Lunch" }, { id: ID, subject: "Old" }] }; for (const logo of ["", "notion.svg", undefined, "constructor"]) assert.equal(w.gfAskWords(logo, "Outlook", "Delete mail", a, String), null); const c = card("Outlook", "Delete mail", a, { logo: "" }); assert.equal(c.q, "Delete this mail from Outlook?"); assert.ok(c.box.includes(ID), "another's server: its number stays");
  const bad = card("Outlook", "Send mail", { to: ["bo@shop.test"], subject: "Hi <b>x</b>", body: "a\u200bb" }); assert.ok(bad.hid); assert.match(bad.box, /^Hi <b>x<\/b>\n[^]*a⟨U\+200B⟩b/); const at = card("Outlook Calendar", "Create an event", { title: "x\u202ey", start: "2027-01-08T13:00" }); assert.ok(at.hid);
  for (const v of [null, 5, "x", [], [1]]) for (const t of ["Delete mail", "Add a colour rule", "Filter rows", "Create an event", "Toolless"]) { const r = w.gfAskWords("outlook.svg", "Outlook", t, v, String); assert.ok(r === null || typeof r.q === "string"); }
  for (const t of ["Delete mail", "Send mail", "Make an Inbox rule", "Create an event", "Write cells of a workbook", "Sort rows"]) for (const k of ["mails", "rows", "by", "repeat", "then", "attachments", "where", "scale"]) for (const v of [null, 5, "x", [], {}, [null], [5], [{}], [[{}]]]) { const r = card("Outlook", t, { [k]: v, path: "/kept" }); assert.match(r.box, /\/kept/, t + " " + k + " " + JSON.stringify(v)); }
  const alone = {}; new Function("window", "document", read("ask-card.js"))(alone, {}); assert.equal(alone.gfAskCard.coder({ type: "permission", tool: "connector", what: "Use Outlook: Delete mail", logo: "outlook.svg", input: "{}", why: "" }, X).q, "Delete this mail from Outlook?");
  const html = read("index.html"); assert.ok(html.indexOf('src="/ask-words.js"') > 0 && html.indexOf('src="/ask-words.js"') < html.indexOf('src="/ask-card.js"'));
});
