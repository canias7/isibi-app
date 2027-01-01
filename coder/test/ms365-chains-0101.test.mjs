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

