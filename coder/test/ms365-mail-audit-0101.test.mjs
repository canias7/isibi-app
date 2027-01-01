// WHAT THE AUDIT OF OUTLOOK, ITS CALENDAR AND TO DO FOUND (2027-01-01): each of these went wrong before. A made-up Microsoft (fixtures/graph-rig.mjs): no
// network, no real account. Each was held against Microsoft's own page for that request.
import { test } from "node:test";
import assert from "node:assert/strict";
import { microsoft, account, addr, toolsOf, idIn, no } from "./fixtures/graph-rig.mjs";
import { when, dueDay, graphZone } from "../src/ms365-time.mjs";
import { isPersonal } from "../src/ms365-who.mjs";

const at = (dateTime, timeZone = "UTC") => ({ dateTime, timeZone }), TZ = "Europe/Lisbon", NY = "America/New_York", BERLIN = "Europe/Berlin", NZ = "Pacific/Auckland", bytes = (n, v = 1) => new Uint8Array(n).fill(v);
const mail = (id, subject, o = {}) => ({ id, folder: "inbox", subject, from: addr("bo@shop.test", "Bo Lee"), toRecipients: [addr("ana@contoso.test", "Ana")], ccRecipients: [], bccRecipients: [], receivedDateTime: "2026-12-28T10:05:00Z", isRead: true, isDraft: false, attachments: [], body: { contentType: "HTML", content: "<p>Hi Ana</p>" }, ...o });
const ev = (id, subject, s, e, o = {}) => ({ id, subject, start: at(s), end: at(e), isAllDay: false, isOrganizer: true, organizer: addr("ana@contoso.test", "Ana"), attendees: [], showAs: "busy", type: "singleInstance", isCancelled: false, body: { contentType: "HTML", content: "<p>x</p>" }, ...o });
const rig = (o = {}) => { const me = account("ana@contoso.test", { name: "Ana", ...o }), w = microsoft(me); return { me, w, call: toolsOf(w) }; };
const ok = async (p) => { const r = await p; assert.equal(r.error, false, r.text || JSON.stringify(r)); return r.text; }, bad = async (p, re) => { const r = await p; assert.equal(r.error, true, r.text); assert.match(r.text, re); return r.text; };
const lost = (re) => (u, init) => { if (re.test((init.method || "GET") + " " + u.pathname)) throw new TypeError("gone"); return null; };

test("MA1 looking on through a list loses no mail of the same minute or the same second", async () => {
  const t = ["10:05:50", "10:05:40", "10:05:30", "10:05:30", "10:05:10", "10:04:00"], { call } = rig({ mails: t.map((x, i) => mail("m" + i, "Nr " + i, { receivedDateTime: "2026-12-28T" + x + "Z" })) }), seen = new Set(); let before, n = 0;
  for (; n < 9; n++) { const r = await ok(call("search_mail", { count: 3, ...(before ? { before } : {}) })); for (const [, x] of r.matchAll(/“(Nr \d)”/g)) seen.add(x); before = (/"before": "([^"]+)"/.exec(r) || [])[1]; if (!before) break; }
  assert.equal(seen.size, 6, [...seen].join()); assert.ok(n < 4); assert.equal(new Date(when("2026-12-28T10:05:33", NY, "x").ms).toISOString(), "2026-12-28T15:05:33.000Z"); assert.throws(() => when("2026-12-28T10:05:71", NY, "x"), /has to be a day/);
  // More in one second than are asked for: it goes on, and says so.
  const all = rig({ mails: Array.from({ length: 4 }, (_, i) => mail("m" + i, "Nr " + i)) }), r = await ok(all.call("search_mail", { count: 2 })); assert.match(r, /"before": "2026-12-28T10:05:00Z"/); assert.match(r, /More came in that same second than fit here/);
});

test("MA2 a flagged mail shows the day it was flagged for, in every zone; so does a task, whoever wrote it", async () => {
  for (const tz of [TZ, NY, BERLIN, NZ, "Asia/Kolkata", "Pacific/Chatham"]) { const { call } = rig({ mails: [mail("m1", "Offer")] }); await ok(call("flag_mail", { mails: [{ id: "m1", subject: "Offer" }], flag: "on", due: "2027-01-15", time_zone: tz })); assert.match(await ok(call("search_mail", { time_zone: tz })), /flagged for Fri 2027-01-15/, tz); }
  // To Do's own: the midnight where the person is, in UTC. Ours: midnight in UTC.
  for (const [d, tz, day] of [["2027-01-14T11:00:00.0000000", NZ, "2027-01-15"], ["2027-01-14T23:00:00", BERLIN, "2027-01-15"], ["2027-01-15T05:00:00", NY, "2027-01-15"], ["2027-01-15T00:00:00", NY, "2027-01-15"], ["2027-01-15T00:00:00", NZ, "2027-01-15"], ["2027-01-14T18:30:00", "UTC", "2027-01-15"]]) assert.equal(dueDay(at(d), tz), day, d + " " + tz);
  assert.equal(graphZone("Pacific/Pago_Pago"), "Etc/GMT+11"); assert.equal(graphZone("America/Noronha"), "Etc/GMT+2");
});

test("MA3 attachments: the rest of a long attached mail, files that another mail program marked as inside the text, an attached contact", async () => {
  const { call, me } = rig({ mails: [mail("m1", "Files", { attachments: [{ id: "a1", name: "Old", kind: "item", item: { subject: "Old", from: addr("x@y.test"), body: { content: "a".repeat(90_000) + "THE END" } } }, { id: "a2", name: "Bo", kind: "item", item: { displayName: "Bo Lee", emailAddresses: [{ address: "bo@shop.test" }], mobilePhone: "+351 912" } }] }), mail("m2", "Phone", { attachments: [{ id: "b1", name: "contract.pdf", type: "application/pdf", isInline: true, bytes: bytes(2000) }, { id: "b2", name: "logo.png", type: "image/png", isInline: true, bytes: bytes(10) }] })] });
  assert.match(await ok(call("get_mail_attachment", { id: "m1", attachment: "Old" })), /"from_character": 80000/); assert.match(await ok(call("get_mail_attachment", { id: "m1", attachment: "Old", from_character: 80_000 })), /THE END$/); assert.match(await ok(call("get_mail_attachment", { id: "m1", attachment: "Bo" })), /Bo Lee\nbo@shop\.test\n\+351 912/);
  const t = await ok(call("read_mail", { id: "m2" })); assert.match(t, /- contract\.pdf \(2 KB\), attachment: b1/); assert.doesNotMatch(t, /logo/);
  // A draft that holds such a file: the card has to name it.
  me.mails.push(mail("d1", "Deal", { folder: "drafts", isDraft: true, lastModifiedDateTime: "2026-12-30T09:00:00Z", attachments: me.mails[1].attachments })); assert.match(await ok(call("read_mail", { id: "d1" })), /A draft, last changed: Wed 2026-12-30 09:00/);
  await bad(call("send_draft", { id: "d1", subject: "Deal", to: ["ana@contoso.test"] }), /“contract\.pdf \(2 KB\)”/); assert.equal(me.sent.length, 0); await ok(call("send_draft", { id: "d1", subject: "Deal", to: ["ana@contoso.test"], attachments: ["contract.pdf (2 KB)"] })); assert.equal(me.sent.length, 1);
});

test("MA4 an answer that was lost before anything was sent is told as not sent; one that Microsoft turned away leaves no silent draft", async () => {
  const to = ["bo@shop.test"], file = [{ name: "a.txt", text: "x" }], id = { id: "m1", subject: "Offer" }, { call, me, w } = rig({ mails: [mail("m1", "Offer")] });
  for (const [step, args, re] of [["send_mail", { to, subject: "s", body: "b", attachments: file }, /^POST .*\/me\/messages$/], ["send_mail", { to, subject: "s", body: "b", attachments: file }, /^POST .*\/attachments$/], ["reply_to_mail", { ...id, to, body: "b" }, /createReply$/], ["reply_to_mail", { ...id, to, body: "b" }, /^PATCH /], ["forward_mail", { ...id, to, body: "b" }, /createForward$/]]) { w.hook = lost(re); await bad(call(step, args), /^Not sent: [\s\S]*Send it again/); }
  w.hook = lost(/^POST .*\/me\/messages$/); await bad(call("draft_mail", { to, subject: "s", body: "b" }), /the draft may be in Drafts already[\s\S]*Nothing was sent/); w.hook = lost(/\/send$/); await bad(call("reply_to_mail", { ...id, to, body: "b" }), /may have been sent\. Look in Sent Items/); assert.equal(me.sent.length, 0);
  w.hook = (u) => (/\/send$/.test(u.pathname) ? no(400, "ErrorMessageSizeExceeded") : null); const t = await bad(call("reply_to_mail", { ...id, to, body: "b" }), /^Not sent\. That mail is too big[\s\S]*waits in Drafts[\s\S]*send_draft/); w.hook = null; assert.equal(me.mails.find((x) => x.id === /Id: (\S+)/.exec(t)[1]).folder, "drafts"); assert.equal(me.sent.length, 0);
});

test("MA5 a folder of the person's own called Trash, Sent or Archive is that one, not Outlook's", async () => {
  const { call, me } = rig({ mails: [mail("m1", "Offer"), mail("m2", "Old", { folder: "own-sent" })] }), m = [{ id: "m1", subject: "Offer" }]; me.folders.push({ id: "own-trash", displayName: "Trash" }, { id: "own-sent", displayName: "Sent" });
  assert.match(await ok(call("move_mail", { mails: m, folder: "trash" })), /moved to Trash/); assert.equal(me.mails[0].folder, "own-trash"); assert.match(await ok(call("search_mail", { folder: "Sent" })), /^1 mail in Sent[\s\S]*“Old”/); await ok(call("move_mail", { mails: m, folder: "Deleted Items" })); assert.equal(me.mails[0].folder, "deleteditems");
  // In a mailbox in another language Outlook's own has another name.
  me.folders = [{ id: "inbox", displayName: "Posteingang" }, { id: "f-del", known: "deleteditems", displayName: "Gelöschte Elemente" }, { id: "f-arch", known: "archive", displayName: "Archiv" }, { id: "own-a", displayName: "Archive" }, { id: "c", displayName: "Kunden" }];
  await ok(call("move_mail", { mails: m, folder: "Archive" })); assert.equal(me.mails[0].folder, "own-a"); await bad(call("change_mail_folder", { folder: "Kunden", inside: "Gelöschte Elemente" }), /use delete_mail_folder/);
});

test("MA6 folders with “/” in their names keep them, and a list that isn't whole says so", async () => {
  const { call, me, w } = rig(); me.folders.push({ id: "f-1", displayName: "In/Out" }, { id: "f-2", displayName: "May", up: "f-1" }, { id: "f-3", displayName: "In" }); assert.match(await ok(call("change_mail_folder", { folder: "In/Out", inside: "Archive" })), /“In\/Out” is now “Archive\/In\/Out”/); assert.equal(me.folders.find((f) => f.id === "f-1").displayName, "In/Out");
  assert.match(await ok(call("delete_mail_folder", { folder: "In/Out" })), /“Archive\/In\/Out” is in Deleted Items now, with 0 mails and 1 folder in it/); assert.doesNotMatch(await ok(call("list_mail_folders")), /more folders than/);
  for (let i = 0; i < 8; i++) me.folders.push({ id: "deep" + i, displayName: "L" + i, ...(i ? { up: "deep" + (i - 1) } : {}) }); assert.match(await ok(call("list_mail_folders")), /There are more folders than could be looked at here/); await bad(call("search_mail", { folder: "L7" }), /no mail folder called “L7”[\s\S]*more folders than could be looked at/); assert.ok(w.log.length < 200);
});

test("MA7 rules: none moves every mail to Deleted Items, by whatever name; one that was made is never told as not made; what a card can't mean is refused", async () => {
  const { call, me, w } = rig(); for (const move_to of ["Deleted Items", "trash"]) await bad(call("create_mail_rule", { name: "All", mails: { every: true }, then: { move_to } }), /delete every mail/); me.folders.find((f) => f.id === "deleteditems").displayName = "Papierkorb"; await bad(call("create_mail_rule", { name: "All", mails: { every: true }, then: { move_to: "Papierkorb" } }), /delete every mail/); assert.equal(me.rules.length, 0);
  await ok(call("create_mail_rule", { name: "Shop", mails: { from: ["bo@shop.test"] }, then: { move_to: "Papierkorb" } })); await bad(call("change_mail_rule", { id: me.rules[0].id, name: "Shop", mails: { every: true } }), /delete every mail/); assert.ok(me.rules[0].conditions.fromAddresses);
  // The folders' names are asked for before: nothing that fails comes after the change.
  let made = false; w.hook = (u, init) => { if (init.method === "POST" || init.method === "PATCH") { made = true; return null; } return made ? no(400, "ErrorInternal") : null; }; await ok(call("create_mail_rule", { name: "Two", mails: { from: ["bo@shop.test"] }, then: { move_to: "Archive" } })); made = false; assert.match(await ok(call("change_mail_rule", { id: me.rules[1].id, name: "Two", on: false })), /“Two”, switched off[\s\S]*moves them to “Archive”/); w.hook = null;
  await bad(call("create_mail_rule", { name: "No files", mails: { from: ["bo@shop.test"], with_attachments: false }, then: { mark_read: true } }), /give it as true in "not"/); await bad(call("create_mail_rule", { name: "Both", mails: { every: true, from: ["bo@shop.test"] }, then: { mark_read: true } }), /either "every" or which mails/); me.rules[0].isReadOnly = true; await bad(call("delete_mail_rule", { id: me.rules[0].id, name: "Shop" }), /can’t be deleted from here/); assert.equal(me.rules.length, 2);
});

test("MA8 out of office: off is read as off however Microsoft writes it; one that has begun begins now; a personal account is told who gets it, and can't have one that nobody gets", async () => {
  const { call, me } = rig(); me.away = { status: "Disabled", externalAudience: "All" }; assert.equal(await ok(call("get_out_of_office")), "The out of office reply is off."); me.away = { status: "Scheduled", externalAudience: "None", internalReplyMessage: "<p>Away</p>", scheduledStartDateTime: at("2027-02-01T09:00:00.0000000"), scheduledEndDateTime: at("2027-02-05T17:00:00.0000000") }; assert.match(await ok(call("get_out_of_office", { time_zone: TZ })), /is on from Mon 2027-02-01 09:00 to Fri 2027-02-05 17:00[\s\S]*Outside it: nobody outside the company\.$/);
  const now = Date.now(), day = (n) => new Date(now + n * 86_400_000).toISOString().slice(0, 10); await ok(call("set_out_of_office", { on: true, text: "Away", text_outside: "Away", from: day(-1), until: day(2), time_zone: "UTC" })); assert.ok(Date.parse(me.away.scheduledStartDateTime.dateTime + "Z") >= now);
  const p = rig({ kind: "personal" }); await bad(p.call("set_out_of_office", { on: true, text: "Away", outside: "nobody" }), /personal account[\s\S]*nobody would be answered/); assert.equal(p.me.away.status, "disabled"); const t = await ok(p.call("set_out_of_office", { on: true, text: "Away" })); assert.match(t, /Everybody who writes gets:\nAway$/); assert.equal(await ok(p.call("get_out_of_office")), t); assert.match(await ok(p.call("set_out_of_office", { on: true, text: "Away", outside: "contacts" })), /Only people in the contacts get:\nAway$/);
  for (const [id, is] of [["0003bffd1a2b3c4d", true], ["00000000-0000-0000-0003-bffd1a2b3c4d", true], ["aaaaaaaa-bbbb-4ccc-8ddd-000000000001", false], ["", false]]) assert.equal(await isPersonal({ get: async () => ({ id }) }), is, id);
});

test("MA9 a contact keeps its other numbers, the name it is shown by and its addresses' names; what goes with a deleted one is all said", async () => {
  const notes = "n".repeat(500) + "END", { call, me } = rig(); me.contacts.push({ id: "c1", displayName: "Ana the plumber", givenName: "Ana", surname: "Roy", businessPhones: ["1", "2"], homePhones: ["3"], emailAddresses: [{ address: "a@shop.test", name: "Ana at the shop" }, { address: "b@shop.test", name: "Ana" }], personalNotes: notes, birthday: "1980-05-06T00:00:00Z", homeAddress: { street: "Main St 1", city: "Porto" }, spouseName: "Cy" }); const c = me.contacts[0];
  await ok(call("change_contact", { id: "c1", name: "Ana the plumber", work_phone: "9", emails: ["a@shop.test", "New <n@shop.test>"] })); assert.deepEqual(c.businessPhones, ["9", "2"]); assert.deepEqual(c.homePhones, ["3"]); assert.equal(c.displayName, "Ana the plumber"); assert.deepEqual(c.emailAddresses, [{ address: "a@shop.test", name: "Ana at the shop" }, { address: "n@shop.test", name: "New" }]);
  await ok(call("change_contact", { id: "c1", name: "Ana the plumber", home_phone: "" })); assert.deepEqual(c.homePhones, []); const t = await ok(call("delete_contact", { id: "c1", name: "Ana the plumber" })); assert.match(t, /nEND\n/); assert.match(t, /Home address: Main St 1, Porto\n {3}Birthday: 1980-05-06\n {3}Partner: Cy$/); assert.equal(me.contacts.length, 0);
});

test("MA10 To Do: notes go as HTML and keep their lines and signs; a deleted task's steps are said; \"due_by\" has to be a day", async () => {
  const { call, me } = rig(); await ok(call("create_task", { title: "Call", notes: "one\n2 < 3 & <b>", due: "2027-01-09", time_zone: BERLIN })); const t = me.tasks[0]; assert.equal(t.body.content, "one\r\n2 < 3 & <b>"); assert.deepEqual(t.dueDateTime, at("2027-01-09T00:00:00")); assert.match(await ok(call("change_task", { list: "Tasks", id: t.id, title: "Call", notes: "two\nthree" })), /Notes: two three/);
  await bad(call("list_tasks", { due_by: "tomorrow" }), /"due_by" has to be a day/); await bad(call("list_tasks", { due_by: "2027-02-30" }), /"due_by"/); assert.match(await ok(call("list_tasks", { due_by: "2027-01-09" })), /“Call”/); t.body = { contentType: "html", content: "<html><body><p>bold</p></body></html>" }; assert.match(await ok(call("list_tasks")), /Notes: bold$/);
  t.checklistItems = [{ displayName: "Find the number", isChecked: true }, { displayName: "Ring" }]; t.hasAttachments = true; assert.match(await ok(call("delete_task", { list: "Tasks", id: t.id, title: "Call" })), /Steps: Find the number \(done\), Ring\n {3}It had files with it/); assert.equal(me.tasks.length, 0);
});

test("MA11 the calendar: a series starts on one of its days and ends on a real one; one over midnight can end later; who is told is said as it is", async () => {
  const week = { title: "Gym", start: "2027-01-04T18:00", end: "2027-01-04T19:00", time_zone: TZ }, { call, me } = rig(); await bad(call("create_event", { ...week, repeat: { every: "week", days: ["wednesday", "friday"] } }), /begins on Mon 2027-01-04, which isn’t one of "days"/); await bad(call("create_event", { ...week, repeat: { every: "week", until: "2027-02-31" } }), /"until" has to be a day/); assert.equal(me.events.length, 0);
  me.events.push(ev("n", "Night shift", "2027-01-05T22:00:00", "2027-01-06T02:00:00", { type: "seriesMaster", recurrence: { pattern: { type: "daily", interval: 1 }, range: { type: "noEnd", startDate: "2027-01-05" } } }), ev("o", "Gym", "2027-01-05T18:00:00", "2027-01-05T19:00:00", { type: "occurrence", seriesMasterId: "s" }), ev("t", "Team", "2027-01-05T12:00:00", "2027-01-05T13:00:00", { attendees: [addr("bo@shop.test", "Bo")] })); const n = me.events[0];
  await ok(call("change_event", { id: "n", title: "Night shift", end: "2027-01-06T03:00", whole_series: true, time_zone: TZ })); assert.deepEqual([n.start.dateTime, n.end.dateTime], ["2027-01-05T22:00:00", "2027-01-06T03:00:00"]); await ok(call("change_event", { id: "n", title: "Night shift", end: "2027-01-05T23:30", whole_series: true, time_zone: TZ })); assert.equal(n.end.dateTime, "2027-01-05T23:30:00"); await bad(call("change_event", { id: "n", title: "Night shift", end: "2027-01-06T03:00", whole_series: true, time_zone: TZ }), /ends before it begins/);
  assert.doesNotMatch(await ok(call("change_event", { id: "t", title: "Team", reminder_minutes: 5, time_zone: TZ })), /tells/); assert.match(await ok(call("change_event", { id: "t", title: "Team", add_people: ["cy@shop.test"], time_zone: TZ })), /tells those who are new or no longer invited/); assert.match(await ok(call("change_event", { id: "t", title: "Team", location: "Here", time_zone: TZ })), /tells the people who are invited/); assert.doesNotMatch(await ok(call("cancel_event", { id: "o", title: "Gym" })), /Deleted Items/);
});

test("MA12 a whole day of the day before or after isn't counted in, and a long event is read to its end", async () => {
  const all = (id, s, e) => ev(id, id, s + "T00:00:00", e + "T00:00:00", { isAllDay: true }), { call } = rig({ events: [all("Before", "2027-01-04", "2027-01-05"), all("Here", "2027-01-05", "2027-01-06"), all("Long", "2027-01-01", "2027-01-09"), all("After", "2027-01-06", "2027-01-07"), ev("x", "Notes", "2027-01-05T15:00:00", "2027-01-05T16:00:00", { body: { contentType: "HTML", content: "a".repeat(90_000) + "THE END" } })] });
  for (const tz of [NY, NZ, TZ]) { const t = await ok(call("list_events", { from: "2027-01-05", to: "2027-01-05", time_zone: tz })); assert.match(t, /“Here”/); assert.match(t, /“Long”/); assert.doesNotMatch(t, /Before|After/, tz); }
  assert.match(await ok(call("read_event", { id: "x", time_zone: TZ })), /"from_character": 80000/); assert.match(await ok(call("read_event", { id: "x", time_zone: TZ, from_character: 80_000 })), /THE END$/); void idIn;
});
