// WHAT THE SECOND LOOK AT THE MICROSOFT APPS FOUND (2027-01-01): each tool tried as a chat uses it, with exactly what the answer before gave, or with that as
// an AI writes it again; and each card held against what then happens. Each of these went wrong before. A made-up Microsoft (fixtures/graph-rig.mjs): no
// network, no real account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { microsoft, account, addr, toolsOf, put } from "./fixtures/graph-rig.mjs";
import { MICROSOFT } from "../src/ms365.mjs";
import { newBook } from "../src/ms365-book-sheets.mjs";
import { connInput } from "../container/coder-agent.mjs";
import { named } from "../container/connector-input.mjs";

const TZ = "Europe/Lisbon", at = (dateTime, timeZone = "UTC") => ({ dateTime, timeZone }), bytes = (n) => new Uint8Array(n).fill(1);
const mail = (id, subject, o = {}) => ({ id, folder: "inbox", subject, from: addr("bo@shop.test", "Bo Lee"), toRecipients: [addr("ana@contoso.test", "Ana")], ccRecipients: [], bccRecipients: [], receivedDateTime: "2026-12-28T10:05:00Z", isRead: true, isDraft: false, attachments: [], body: { contentType: "HTML", content: "<p>Hi Ana</p>" }, ...o });
const ev = (id, subject, s, e, o = {}) => ({ id, subject, start: at(s), end: at(e), isAllDay: false, isOrganizer: true, organizer: addr("ana@contoso.test", "Ana"), attendees: [], showAs: "busy", type: "singleInstance", isCancelled: false, body: { contentType: "HTML", content: "<p>x</p>" }, ...o });
const rig = (o = {}) => { const me = account(o.kind === "personal" ? "ana@outlook.test" : "ana@contoso.test", { name: "Ana", ...o }), w = microsoft(me); return { me, w, call: toolsOf(w) }; };
const ok = async (p) => { const r = await p; assert.equal(r.error, false, r.text || JSON.stringify(r)); return r.text; }, bad = async (p, re) => { const r = await p; assert.equal(r.error, true, r.text); assert.match(r.text, re); return r.text; };

const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8"), w = {}; for (const f of ["ask-words.js", "ask-card.js"]) new Function("window", "document", read(f))(w, {});
const X = { esc: String, see: String, hidden: () => false, gh: () => false, badge: (n) => n, mark: "gh", rel: (t) => t || "", say: (t) => t || "", plain: (t) => t || "", mate: false }, LOGO = { Outlook: "outlook.svg", "Outlook Calendar": "outlook.svg", Excel: "excel.svg", OneDrive: "onedrive.svg", OneNote: "onenote.svg", "Microsoft To Do": "microsoft-to-do.svg" };
const TOOL = Object.fromEntries(Object.values(MICROSOFT).flatMap((s) => s.tools.map((t) => [t.name, [s.title, t.title]])));
/** The card Coder shows for a tool: its question, then its box, a line each. */
const card = (name, args) => { const [app, title] = TOOL[name], logo = LOGO[app], c = w.gfAskCard.coder({ type: "permission", tool: "connector", hookTool: "mcp__x__y", what: "Use " + app + ": " + title, logo, input: connInput(named(logo, args)), why: "" }, X); return [c.q, ...c.l, ...String(c.box ? c.box.html : "").replace(/<\/(?:div|b|p)>/g, "\n").replace(/<[^>]+>/g, "").split("\n")].map((x) => x.trim()).filter(Boolean); };

test("MC1 a title counts as the same when an AI writes it with plain quotes, a plain dash or without signs nobody sees; another title never does", async () => {
  const subjects = ["Here’s your “receipt”", "Plan — final", "soft\u00adhyphen", "\u{1F468}\u200D\u{1F4BB} new dev", "שלום \u202bעולם\u202c"], { call } = rig({ mails: [...subjects.map((s, i) => mail("m" + i, s)), mail("m9", "\u200b\u200e")] });
  for (const [i, s] of ["Here's your \"receipt\"", "Plan - final", "softhyphen", "\u{1F468}\u{1F4BB} new dev", "שלום עולם"].entries()) { await ok(call("read_mail", { id: "m" + i, subject: s })); await ok(call("read_mail", { id: "m" + i, subject: subjects[i] })); }
  await bad(call("read_mail", { id: "m0", subject: "Heres your receipt" }), /is “Here’s your “receipt””, not/); await bad(call("read_mail", { id: "m1", subject: "Plan final" }), /not “Plan final”/);
  // One made only of signs nobody sees is none, in the list and when it is asked for.
  assert.match(await ok(call("search_mail", {})), /“\(no subject\)”/); await ok(call("read_mail", { id: "m9", subject: "(no subject)" }));
  // An attachment the same way; two that would then be one are told apart by their ids.
  const two = rig({ mails: [mail("m1", "CV", { attachments: [{ id: "a1", name: "Ana’s CV.txt", type: "text/plain", bytes: bytes(3).fill(65) }, { id: "a2", name: "Ana's CV.txt", type: "text/plain", bytes: bytes(3).fill(66) }, { id: "a3", name: "Bo’s CV.txt", type: "text/plain", bytes: bytes(3).fill(67) }] })] });
  const get = (attachment) => two.call("get_mail_attachment", { id: "m1", subject: "CV", attachment }); assert.match(await ok(get("Bo's CV.txt")), /CCC/); assert.match(await ok(get("Ana's CV.txt")), /BBB/); assert.match(await ok(get("Ana’s CV.txt")), /AAA/);
});

test("MC2 a sheet, a list, a folder and a section whose name ends in a space are found, by that name and without the space; two that differ only in it are told apart", async () => {
  const { me, call } = rig({ mails: [mail("m1", "Hello")], lists: [{ id: "l1", displayName: "Tasks", wellknownListName: "defaultList" }, { id: "l2", displayName: "Groceries " }, { id: "l3", displayName: "Trip" }, { id: "l4", displayName: "Trip " }], books: [{ id: "b1", displayName: "Home", sections: [{ id: "s1", displayName: "Notes " }] }] }); me.folders.push({ id: "f1", displayName: "Clients " });
  for (const list of ["Groceries ", "Groceries"]) assert.match(await ok(call("create_task", { list, title: "Milk" })), /Groceries/); assert.deepEqual(me.tasks.map((t) => t.list), ["l2", "l2"]);
  await ok(call("create_task", { list: "Trip ", title: "a" })); await ok(call("create_task", { list: "trip", title: "b" })); assert.deepEqual(me.tasks.slice(2).map((t) => t.list), ["l4", "l3"]);
  await ok(call("move_mail", { mails: [{ id: "m1", subject: "Hello" }], folder: "Clients " })); assert.equal(me.mails[0].folder, "f1"); for (const section of ["Home/Notes ", "Home/Notes", "notes", "/Home/Notes "]) await ok(call("list_pages", { section }));
  await bad(call("create_task", { list: "Grocery", title: "x" }), /no list called “Grocery”/);
  for (const kind of ["personal", "work"]) {
    const x = rig({ kind }); put(x.me, "/B.xlsx", await newBook({ name: "Jan ", rows: [["n", "v"], ["a", 1]] }), kind === "work" ? { book: { "Jan ": { cells: { A1: "n" } } } } : {});
    for (const sheet of ["Jan ", "Jan", "jan"]) assert.match(await ok(x.call("excel_read", { path: "/B.xlsx", sheet })), /sheet “Jan ”/, kind);
  }
  const x = rig({ kind: "personal" }); put(x.me, "/B.xlsx", await newBook({ name: "Jan", rows: [["first"]] })); await ok(x.call("excel_copy_sheet", { path: "/B.xlsx", sheet: "Jan", new_name: "Feb" })); await bad(x.call("excel_read", { path: "/B.xlsx", sheet: "Mar" }), /no sheet called “Mar”\. There are: “Jan”, “Feb”/);
});

test("MC3 a field given as null is one left out, to the tool and on the card, which says “(none)” only of what is taken away", async () => {
  const P = { path: "/B.xlsx" }, x = rig({ kind: "personal" }); put(x.me, "/B.xlsx", await newBook({ name: "S", rows: [["n", "v"], ["a", 1], ["b", 2]] }));
  assert.match(await ok(x.call("excel_filter", { ...P, range: "A1:B3", where: [{ column: "A", is: ["a"], contains: null, over: null, under: null, empty: null }], off: null })), /1 row is shown, 1 hidden/); await ok(x.call("excel_filter", { ...P, off: true, where: null, range: null }));
  await bad(x.call("excel_change_sheet", { ...P, sheet: "S", new_name: null, position: null, hidden: null }), /say its new name/); await ok(x.call("excel_write", { ...P, start: "A2", rows: [[null, 7]], sheet: null })); assert.match(await ok(x.call("excel_read", P)), /2\ta\t7/);
  // At a work account the chart kept its title and the hidden sheet stays hidden.
  const y = rig({ kind: "work" }), f = put(y.me, "/B.xlsx", "-", { book: { S: { cells: { A1: "n" } }, Old: { cells: {}, hidden: true } } }); await ok(y.call("excel_change_sheet", { ...P, sheet: "Old", new_name: "Older", position: null, hidden: null })); assert.equal(f.book.Older.hidden, true);
  await bad(x.call("excel_change_chart", { ...P, chart: null, title: "x" }), /"chart" is missing/);
  const left = { new_title: null, end: null, location: null, body: null, add_people: null, whole_series: null }, e = { id: "e1", title: "Gym", start: "2027-01-08T18:00", time_zone: TZ }; assert.deepEqual(card("change_event", { ...e, ...left }), card("change_event", e));
  assert.ok(card("change_event", { ...e, location: "" }).includes("Location: (none)")); assert.ok(card("excel_write", { ...P, start: "A2", rows: [[null, 7]] }).includes("Row 2: (as it is) | 7")); assert.deepEqual(card("excel_change_chart", { ...P, chart: "Chart 1", title: null, place: "H2", range: null }), card("excel_change_chart", { ...P, chart: "Chart 1", place: "H2" }));
});

test("MC4 a whole series given a day it doesn’t fall on is not changed: only its time would have, and the card said the day", async () => {
  const { me, call } = rig(), made = async (title, start, end, repeat) => /Id: (\S+)/.exec(await ok(call("create_event", { title, start, end, repeat, time_zone: TZ })))[1], to = (id, title, o) => call("change_event", { id, title, whole_series: true, time_zone: TZ, ...o });
  const gym = await made("Gym", "2027-01-08T12:00", "2027-01-08T13:00", { every: "week", days: ["friday"] }), was = JSON.stringify(me.events);
  await bad(to(gym, "Gym", { start: "2027-01-11T13:00" }), /that isn’t a day of this series[\s\S]*every week on friday[\s\S]*cancel it and make a new one/); await bad(to(gym, "Gym", { end: "2027-01-12T15:00" }), /isn’t a day of this series/); assert.equal(JSON.stringify(me.events), was);
  assert.match(await ok(to(gym, "Gym", { start: "2027-01-15T13:00" })), /whole series: “Gym”, Fri 2027-01-08 13:00 to 14:00/); assert.match(await ok(to(gym, "Gym", { start: "2027-01-22T22:30", end: "2027-01-23T00:30" })), /22:30 to Sat 2027-01-09 00:30/); await ok(to(gym, "Gym", { end: "2027-01-23T01:00" }));
  const rent = await made("Rent", "2027-01-31T12:00", "2027-01-31T13:00", { every: "month" }); await ok(to(rent, "Rent", { start: "2027-02-28T14:00" })); await bad(to(rent, "Rent", { start: "2027-02-27T14:00" }), /isn’t a day/); const day = await made("Stand-up", "2027-05-04T09:00", "2027-05-04T09:15", { every: "day" }); await ok(to(day, "Stand-up", { start: "2027-05-09T10:00" }));
  const born = await made("Birthday", "2027-05-04T12:00", "2027-05-04T13:00", { every: "year" }); await ok(to(born, "Birthday", { start: "2028-05-04T14:00" })); await bad(to(born, "Birthday", { start: "2028-06-04T14:00" }), /isn’t a day/);
  // A day of the week that isn't written as asked for is said, with the ones there are.
  await bad(call("create_event", { title: "x", start: "2027-01-08T12:00", end: "2027-01-08T13:00", repeat: { every: "week", days: ["Friday"] }, time_zone: TZ }), /"repeat\.days\[0\]" has to be one of "sunday", "monday"/);
});

test("MC5 an event in somebody else’s calendar: the list says what is needed for the next step, and so does the answer without it", async () => {
  const { me, call } = rig({ events: [ev("b1", "Bo plan", "2027-01-08T10:00:00", "2027-01-08T11:00:00", { cal: "shared-1", organizer: addr("bo@contoso.test", "Bo") })] }); me.calendars.push({ id: "shared-1", name: "Calendar", canEdit: true, owner: { name: "Bo", address: "bo@contoso.test" } });
  const day = { from: "2027-01-08", to: "2027-01-08", time_zone: TZ }; assert.match(await ok(call("list_events", { ...day, calendar: "Calendar (Bo)" })), /id: b1\nTo read or change one of these give "calendar": "Calendar \(Bo\)" too\./); assert.doesNotMatch(await ok(call("list_events", day)), /To read or change/);
  for (const [n, a] of [["read_event", { time_zone: TZ }], ["change_event", { time_zone: TZ, new_title: "x" }], ["cancel_event", {}]]) await bad(call(n, { id: "b1", title: "Bo plan", ...a }), /give that one’s name in "calendar" too/); await ok(call("read_event", { id: "b1", title: "Bo plan", time_zone: TZ, calendar: "Calendar (Bo)" }));
});

test("MC6 out of office: the one text of a personal account goes to everybody who writes, so the card doesn’t say “people in your company”", async () => {
  const words = "I am away", { call, me } = rig({ kind: "personal" }); assert.match(await ok(call("set_out_of_office", { on: true, text: words })), /Everybody who writes gets:\nI am away/); assert.equal(me.away.externalReplyMessage, words);
  assert.deepEqual(card("set_out_of_office", { on: true, text: words }), ["Turn on your out of office reply in Outlook?", "People who write get: " + words]); assert.ok(card("set_out_of_office", { on: true, text: words, outside: "contacts" }).includes("It answers: Only your contacts")); assert.ok(card("set_out_of_office", { on: true, text_outside: words }).includes("People who write get: " + words));
  // With both texts, or nobody outside, it is a company's: as before. (One text alone is turned away there.)
  const both = card("set_out_of_office", { on: true, text: words, text_outside: "Gone", outside: "contacts" }); for (const l of ["People in your company get: " + words, "People outside it get: Gone", "Outside your company, for: Only your contacts"]) assert.ok(both.includes(l), l); assert.ok(card("set_out_of_office", { on: true, text: words, outside: "nobody" }).includes("People in your company get: " + words));
  await bad(rig().call("set_out_of_office", { on: true, text: words }), /say what people outside the company get/);
});

test("MC7 a file is never moved or renamed onto another one: that is looked at here, and not left to what Microsoft does then", async () => {
  const { me, call, w } = rig(); for (const p of ["/a.txt", "/B/a.txt", "/c.txt"]) put(me, p, p); const sent = () => w.log.filter((x) => /PATCH/.test(JSON.stringify(x))).length;
  await bad(call("move_file", { path: "/a.txt", to_folder: "/B" }), /“\/B\/a\.txt” is already there/); await bad(call("move_file", { path: "/a.txt", new_name: "c.txt" }), /“\/c\.txt” is already there/); await bad(call("move_file", { path: "/c.txt", to_folder: "/B", new_name: "a.txt" }), /“\/B\/a\.txt” is already there/); assert.equal(sent(), 0);
  assert.match(await ok(call("move_file", { path: "/a.txt", to_folder: "/B", new_name: "d.txt" })), /is now “\/B\/d\.txt”/); assert.match(await ok(call("move_file", { path: "/B/d.txt", to_folder: "/" })), /is now “\/d\.txt”/); assert.match(await ok(call("move_file", { path: "/d.txt", new_name: "D.txt" })), /is now “\/D\.txt”/); assert.equal(sent(), 3);
});

test("MC8 a card that changes a workbook without naming a sheet says which it is: the first one, or for “replace” all of them", async () => {
  const P = { path: "/B.xlsx" }, SHEETS = Object.values(MICROSOFT).flatMap((s) => s.tools).filter((t) => !t.read && t.input.properties.sheet && !(t.input.required || []).includes("sheet") && t.name !== "excel_create"); assert.equal(SHEETS.length, 22);
  for (const t of SHEETS) { const is = "Sheet: " + (/Left out: all\./.test(t.input.properties.sheet.description) ? "All of them" : "The first one"), c = card(t.name, { ...P, range: "A1:B2" }); assert.equal(c.filter((l) => l === is).length, 1, t.name + "\n" + c.join("\n")); assert.deepEqual(card(t.name, { ...P, sheet: "" }).filter((l) => l.startsWith("Sheet:")), [is]); assert.deepEqual(card(t.name, { ...P, sheet: "May" }).filter((l) => l.startsWith("Sheet:")), ["Sheet: May"]); }
  // And so it is: "replace" goes through every sheet, writing takes the first that is shown.
  const x = rig({ kind: "personal" }); put(x.me, "/B.xlsx", await newBook({ name: "One", rows: [["old"]] })); await ok(x.call("excel_copy_sheet", { ...P, sheet: "One", new_name: "Two" })); await ok(x.call("excel_replace", { ...P, find: "old", replace_with: "new" })); for (const sheet of ["One", "Two"]) assert.match(await ok(x.call("excel_read", { ...P, sheet })), /\tnew/);
  await ok(x.call("excel_change_sheet", { ...P, sheet: "One", hidden: true })); assert.match(await ok(x.call("excel_write", { ...P, start: "A1", rows: [["z"]] })), /of the sheet “Two”/);
});

test("MC9 mails and tasks whose answer was lost: never “nothing was changed”, and each is named; a task that is gone isn’t looked for in OneDrive", async () => {
  const { me, w, call } = rig({ mails: [mail("m1", "One"), mail("m2", "Two"), mail("m3", "Three")], tasks: [{ id: "t1", list: "list-1", title: "Milk", status: "notStarted", body: { contentType: "text", content: "" } }] }), all = { mails: [1, 2, 3].map((i) => ({ id: "m" + i, subject: ["One", "Two", "Three"][i - 1] })) };
  // Done, and then the answer is lost: of all, or of one of them.
  const real = w.fetchFn, gone = (re) => { w.fetchFn = async (u, i = {}) => { const r = await real(u, i); if (re.test((i.method || "GET") + " " + u)) throw new TypeError("gone"); return r; }; };
  gone(/PATCH .*messages\/m\d/); let t = await bad(call("mark_mail", { ...all, read: false }), /^Not known of these:\n- “One”: Microsoft’s answer was lost[\s\S]*“Three”/); assert.doesNotMatch(t, /Nothing was changed|Not these/); assert.ok(me.mails.every((m) => m.isRead === false));
  gone(/PATCH .*messages\/m2/); t = await ok(call("mark_mail", { mails: [...all.mails.slice(0, 2), { id: "m3", subject: "Other" }], read: true })); assert.match(t, /^1 mail marked as read\.\nNot these:\n- “Other”: not done: the mail with that id is “Three”[^\n]*\nNot known of these:\n- “Two”: Microsoft’s answer was lost/);
  gone(/PATCH .*tasks\/t1/); t = await bad(call("finish_task", { tasks: [{ list: "Tasks", id: "t1", title: "Milk" }] }), /^Not known of these:\n- “Milk”/); w.fetchFn = real; assert.match(await bad(call("finish_task", { tasks: [{ list: "Tasks", id: "t9", title: "Milk" }] }), /^Nothing was changed\.\nNot these:/), /isn’t there any more/);
  await bad(call("delete_task", { list: "Tasks", id: "t9", title: "Milk" }), /^That isn’t there any more, or its id is wrong/); await bad(call("read_file", { path: "/no.txt" }), /OneDrive/);
});

test("MC10 free time with people whose calendar can’t be seen is not called free for everybody", async () => {
  const { me, call } = rig(), ask = (...people) => ok(call("find_free_time", { from: "2031-03-03", to: "2031-03-03", time_zone: TZ, with: people })); me.busy = { "bo@contoso.test": [] };
  assert.match(await ask("bo@contoso.test"), /30 minutes, for everybody, between/); assert.match(await ask("bo@contoso.test", "cy@shop.test"), /for everybody whose calendar can be seen, between[\s\S]*not counted: cy@shop\.test/); assert.match(await ask("cy@shop.test"), /in this account’s own calendar, between[\s\S]*not counted: cy@shop\.test/);
});

test("MC11 the tools that refuse somebody else’s file don’t ask for its link", async () => {
  const path = (n) => MICROSOFT.onedrive.tools.find((t) => t.name === n).input.properties.path.description;
  for (const n of ["move_file", "delete_file", "share_file"]) { assert.match(path(n), /own OneDrive/, n); assert.doesNotMatch(path(n), /shared with/, n); } for (const n of ["read_file", "save_file"]) assert.match(path(n), /shared with/, n);
});

test("MC12 a mail folder moved and renamed at once, onto one of its old name: that name is said, and what to do", async () => {
  const { me, call } = rig(); me.folders.push({ id: "f1", displayName: "Clients" }, { id: "f2", displayName: "Clients", up: "f1" }); const folder = "Clients/Clients";
  await bad(call("change_mail_folder", { folder, new_name: "Old ones", top: true }), /already a folder called “Clients” there\. Give this one its new name first, then move it/); await bad(call("change_mail_folder", { folder, top: true }), /called “Clients” there\.$/);
  assert.match(await ok(call("change_mail_folder", { folder, new_name: "Old ones" })), /is now “Clients\/Old ones”/); assert.match(await ok(call("change_mail_folder", { folder: "Clients/Old ones", top: true })), /is now “Old ones”/);
});

test("MC13 a draft’s answer says everybody it goes to, as sending it asks for them", async () => {
  const { call } = rig(), a = { to: ["bo@shop.test"], cc: ["cy@shop.test"], bcc: ["di@shop.test"], subject: "Plan", body: "Hi" }, t = await ok(call("draft_mail", a)); assert.match(t, /“Plan”, to bo@shop\.test, cc cy@shop\.test, bcc di@shop\.test\.\n/);
  assert.match(await ok(call("send_draft", { ...a, id: /Id: (\S+)/.exec(t)[1] })), /^Sent to/); assert.match(await ok(call("draft_mail", { bcc: a.bcc, subject: "x", body: "y" })), /“x”, bcc di@shop\.test\./); assert.match(await ok(call("draft_mail", { subject: "x", body: "y" })), /“x”, to nobody yet\./);
});
