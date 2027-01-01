// MORE OF OUTLOOK'S MAIL (2027-01-01): out of office, rules, flags, colour categories and folders. Needs MailboxSettings.ReadWrite beside the mail permissions.
//
// A RULE MADE HERE CAN'T SEND MAIL AWAY (forward, redirect) AND CAN'T DELETE IT FOR GOOD: a mail that came in could otherwise have such a rule made, and
// everything after it would leave without a word. Rules that do it already are listed with that said, and can be switched off and deleted, not changed or
// switched on.
import { Say, cutText } from "./own-words.mjs";
import { part, each } from "./ms365-graph.mjs";
import { ID, TZ, THESE, str, person, recipients, folders, folderOf, idAt, checked, acted, mails, sameTitle } from "./ms365-mail.mjs";
import { zoneOf, when, nextDay, said, msOf, iso, dayOf, graphZone } from "./ms365-time.mjs";
import { isPersonal } from "./ms365-who.mjs";

// ── OUT OF OFFICE ──
export const plainOf = (h) => String(h || "").replace(/<(?:style|head)\b[\s\S]*?<\/(?:style|head)>/gi, "").replace(/<(?:br|\/p|\/div|\/li)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
export const asHtml = (t) => String(t).replace(/\r\n?/g, "\n").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
const WHO = { none: "nobody outside the company", contactsonly: "only people in the contacts", all: "everybody outside the company" }, ALONE = { none: "Nobody gets it, so it answers nobody", contactsonly: "Only people in the contacts get", all: "Everybody who writes gets" };
/** What is set, in words. (Graph writes its own words both as "scheduled" and as "Scheduled".) `alone`: a private account, where nobody is in a company. */
function awaySaid(s, tz, alone) {
  const low = (v) => String(v || "").toLowerCase(), status = low(s && s.status), who = low(s && s.externalAudience); if (!status || status === "disabled") return "The out of office reply is off.";
  const t = (d) => (d && d.dateTime ? (d.timeZone && d.timeZone !== "UTC" ? String(d.dateTime).slice(0, 16).replace("T", " ") + " " + d.timeZone : said(msOf(d.dateTime), tz)) : "an unknown time"), a = plainOf(s.internalReplyMessage), b = plainOf(s.externalReplyMessage), on = "The out of office reply is on" + (status === "scheduled" ? " from " + t(s.scheduledStartDateTime) + " to " + t(s.scheduledEndDateTime) + " (" + tz + ")" : " until it is turned off") + ".\n\n";
  if (alone) return on + (ALONE[who] || who) + (who === "none" ? "." : ":\n" + (cutText(b || a) || "(nothing)"));
  return on + "People in the company get:\n" + (cutText(a) || "(nothing)") + "\n\nOutside it: " + (WHO[who] || who) + (who !== "none" ? (b === a ? ", the same words." : ":\n" + (cutText(b) || "(nothing)")) : ".");
}
const AWAY = "/me/mailboxSettings";
async function away(g, a) { const tz = zoneOf(a.time_zone, "UTC"), s = (await g.get(AWAY, { $select: "automaticRepliesSetting" })).automaticRepliesSetting || {}; return awaySaid(s, tz, !/^(?:disabled)?$/i.test(s.status || "") && await isPersonal(g)); }
async function setAway(g, a) {
  const tz = zoneOf(a.time_zone, a.from || a.until ? "" : "UTC"); let s, alone = false;
  if (!a.on) { if (a.text || a.text_outside || a.from || a.until) throw new Say("Not done: to turn it off give only \"on\": false."); s = { status: "disabled" }; }
  else {
    // (A private account has no company: everybody is outside, so its one text is for both.)
    alone = await isPersonal(g); const text = a.text || (alone ? a.text_outside : ""), out = a.outside || "everybody", other = a.text_outside || (alone ? a.text : ""); if (!text) throw new Say("Not done: say what it answers, in \"text\".");
    if (alone && out === "nobody") throw new Say("Not done: this is a personal account, so everybody who writes is outside a company, and with \"outside\": \"nobody\" nobody would be answered. Say \"everybody\" or \"contacts\".");
    if (out !== "nobody" && !other) throw new Say("Not done: say what people outside the company get, in \"text_outside\" (the same words if they may read them), or \"outside\": \"nobody\".");
    if (!!a.from !== !!a.until) throw new Say("Not done: give both \"from\" and \"until\", or neither for until it is turned off."); let times = { status: "alwaysEnabled" };
    if (a.from) { const f = when(a.from, tz, "from"), u = when(a.until, tz, "until"), end = u.day ? nextDay(u.ms, tz) : u.ms; if (end <= f.ms) throw new Say("Not done: \"until\" is before \"from\"."); if (end <= Date.now()) throw new Say("Not done: that time is over."); const begin = Math.max(f.ms, Math.ceil(Date.now() / 60_000) * 60_000); if (end <= begin) throw new Say("Not done: that time is over."); // (Microsoft takes only a time that is still to come: one that has begun begins now.)
      times = { status: "scheduled", scheduledStartDateTime: { dateTime: iso(begin).slice(0, 19), timeZone: "UTC" }, scheduledEndDateTime: { dateTime: iso(end).slice(0, 19), timeZone: "UTC" } }; }
    s = { ...times, externalAudience: { everybody: "all", contacts: "contactsOnly", nobody: "none" }[out], internalReplyMessage: asHtml(text), ...(other ? { externalReplyMessage: asHtml(other) } : {}) };
  }
  const r = await g.patch(AWAY, { automaticRepliesSetting: s }); return awaySaid({ ...s, ...((r && r.automaticRepliesSetting) || {}) }, tz, alone);
}

// ── RULES ──
const RULES = "/me/mailFolders/inbox/messageRules", full = (v) => !(v === undefined || v === null || v === false || v === "" || (Array.isArray(v) && !v.length)), some = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => !k.startsWith("@") && full(v)));
const rulesOf = async (g) => (await g.list(RULES, null, 500, ID)).items.sort((x, y) => (x.sequence || 0) - (y.sequence || 0));
/** What a rule does that no rule may be given here. */
const sendsAway = (r) => { const a = some(r.actions), to = (l) => l.map(person).join(", "); return [a.forwardTo && "FORWARDS them to " + to(a.forwardTo), a.forwardAsAttachmentTo && "FORWARDS them as an attachment to " + to(a.forwardAsAttachmentTo), a.redirectTo && "REDIRECTS them to " + to(a.redirectTo), a.permanentDelete && "DELETES them for good"].filter(Boolean); };
const words = (l) => l.map((x) => "“" + x + "”").join(" or "), SAID = {
  fromAddresses: (v) => "from " + v.map(person).join(" or "), senderContains: (v) => "whose sender has " + words(v), subjectContains: (v) => "whose subject has " + words(v), bodyOrSubjectContains: (v) => "whose subject or text has " + words(v), bodyContains: (v) => "whose text has " + words(v), sentToAddresses: (v) => "to " + v.map(person).join(" or "), recipientContains: (v) => "to an address with " + words(v), headerContains: (v) => "whose headers have " + words(v), categories: (v) => "with the category " + words(v),
  hasAttachments: () => "with attachments", importance: (v) => "of " + v + " importance", sentOnlyToMe: () => "only to this account", sentToMe: () => "to this account", sentCcMe: () => "with this account in Cc", sentToOrCcMe: () => "with this account in To or Cc", notSentToMe: () => "not to this account itself",
};
const whenSaid = (c) => Object.entries(some(c)).map(([k, v]) => (SAID[k] ? SAID[k](v) : "with " + k)).join(", and ");
function ruleSaid(r, dirs) {
  const a = some(r.actions), dir = (id) => "“" + ((dirs.find((f) => f.id === id) || {}).path || "a folder that isn’t there") + "”", does = [...sendsAway(r), a.moveToFolder && "moves them to " + dir(a.moveToFolder), a.copyToFolder && "copies them to " + dir(a.copyToFolder), a.assignCategories && "puts on " + words(a.assignCategories).replace(/ or /g, " and "), a.markAsRead && "marks them as read", a.markImportance && "marks them as of " + a.markImportance + " importance", a.delete && "moves them to Deleted Items", a.stopProcessingRules && "no rule after it looks at them"].filter(Boolean), not = whenSaid(r.exceptions);
  return "“" + (r.displayName || "(no name)") + "”" + (r.isEnabled === false ? ", switched off" : "") + (r.hasError ? ", DOESN’T WORK (Outlook found a mistake in it)" : "") + (r.isReadOnly ? ", can’t be changed here" : "") + "\n   Mails: " + (whenSaid(r.conditions) || "every one that comes in") + (not ? "; not those " + not : "") + "\n   Then: " + (does.join("; ") || "nothing") + "\n   id: " + r.id;
}
async function listRules(g) { const l = await rulesOf(g), dirs = l.length ? await folders(g) : []; return l.length ? l.length + (l.length === 1 ? " rule" : " rules") + " for mail that comes in, in their order:\n\n" + l.map((r, i) => (i + 1) + ". " + ruleSaid(r, dirs)).join("\n") : "There are no mail rules."; }
/** Conditions as Graph has them. */
function wanted(c, what) {
  const list = (v) => (v || []).map((x) => String(x).trim()).filter(Boolean), x = c || {};
  for (const k of ["with_attachments", "important", "only_to_me", "not_to_me"]) if (x[k] === false) throw new Say("Not done: a rule can only ask for \"" + k + "\", not for the opposite. " + (what === "mails" ? "Leave it out, or for mails that aren’t so give it as true in \"not\"." : "Leave it out."));
  return some({ fromAddresses: recipients(x.from, what + ".from"), senderContains: list(x.sender_has), subjectContains: list(x.subject_has), bodyOrSubjectContains: list(x.words), sentToAddresses: recipients(x.to, what + ".to"), hasAttachments: x.with_attachments, importance: x.important ? "high" : "", sentOnlyToMe: x.only_to_me, notSentToMe: x.not_to_me });
}
async function doing(g, d) {
  const out = {}; if (d.delete && (d.move_to || d.copy_to)) throw new Say("Not done: a rule either moves mails to a folder or to Deleted Items."); if (d.move_to) out.moveToFolder = await idOf(g, d.move_to); if (d.copy_to) out.copyToFolder = await idOf(g, d.copy_to);
  if (d.categories && d.categories.length) out.assignCategories = await known(g, d.categories); if (d.mark_read) out.markAsRead = true; if (d.importance) out.markImportance = d.importance; if (d.delete) out.delete = true; if (d.stop) out.stopProcessingRules = true; return out;
}
/** A folder's own id (a rule takes no name like "archive"). */
async function idOf(g, name) { const f = await folderOf(g, name); return (await g.get("/me/mailFolders/" + part(f.at), { $select: "id,displayName" }, ID)).id; }
const nothing = (a) => !Object.keys(a).filter((k) => k !== "stopProcessingRules").length, NOTHING = "Not done: say what it does with the mails, in \"then\".";
async function careful(g, c, d, all) {
  if (!Object.keys(c).length && !all) throw new Say("Not done: say which mails it is for, in \"mails\". For every mail that comes in say \"every\": true.");
  if (!Object.keys(c).length && (d.delete || (d.moveToFolder && d.moveToFolder === await idAt(g, "deleteditems")))) throw new Say("Not done: that would delete every mail that comes in.");
}
const both = (m) => { if (m && m.every && Object.keys(m).some((k) => k !== "every" && full(m[k]))) throw new Say("Not done: say either \"every\" or which mails, not both."); };
async function makeRule(g, a) {
  both(a.mails); const c = wanted(a.mails, "mails"), not = wanted(a.not, "not"), d = await doing(g, a.then); if (nothing(d)) throw new Say(NOTHING); await careful(g, c, d, a.mails.every); const all = await rulesOf(g), dirs = d.moveToFolder || d.copyToFolder ? await folders(g) : []; // (Before it is made: what fails after that would be told as not made.)
  if (all.some((r) => sameTitle(a.name, r.displayName))) throw new Say("Not done: there is already a rule called “" + a.name + "”. Change that one, or give another name.");
  const r = await g.post(RULES, { displayName: a.name, sequence: all.reduce((n, x) => Math.max(n, x.sequence || 0), 0) + 1, isEnabled: true, ...(Object.keys(c).length ? { conditions: c } : {}), ...(Object.keys(not).length ? { exceptions: not } : {}), actions: d }, ID); return "Made, and switched on. It is for mail that comes in from now on.\n" + ruleSaid(r, dirs);
}
async function ruleAt(g, a) { const r = await g.get(RULES + "/" + part(a.id), null, ID); if (!sameTitle(a.name, r.displayName, "(no name)")) throw new Say("Not done: the rule with that id is “" + r.displayName + "”, not “" + String(a.name).slice(0, 100) + "”."); return r; }
async function changeRule(g, a) {
  const r = await ruleAt(g, a), bad = sendsAway(r), body = {}; if (r.isReadOnly) throw new Say("Not done: that rule can’t be changed from here. It can be in Outlook.");
  if (bad.length && (a.on !== false || a.new_name || a.mails || a.not || a.then)) throw new Say("Not done: that rule " + bad.join(" and ").replace(/them/g, "mails") + ". Here it can only be switched off or deleted; the person can change it in Outlook.");
  both(a.mails); if (a.new_name) body.displayName = a.new_name; if (a.on !== undefined && a.on !== null) body.isEnabled = a.on; if (a.then) { body.actions = await doing(g, a.then); if (nothing(body.actions)) throw new Say(NOTHING); } if (a.mails) body.conditions = wanted(a.mails, "mails"); if (a.not) body.exceptions = wanted(a.not, "not"); if (!Object.keys(body).length) throw new Say("Not done: say what is to change.");
  if (body.conditions || body.actions) await careful(g, body.conditions || some(r.conditions), body.actions || some(r.actions), (a.mails || {}).every || (!a.mails && !Object.keys(some(r.conditions)).length));
  // (What is no longer wanted is said as empty: left out, it would stay.)
  for (const k of ["conditions", "exceptions", "actions"]) if (body[k]) for (const [was, v] of Object.entries(some(r[k]))) if (!(was in body[k])) body[k][was] = Array.isArray(v) ? [] : typeof v === "boolean" ? false : null;
  const dirs = await folders(g), now = await g.patch(RULES + "/" + part(r.id), body, ID); return "Changed. It is now:\n" + ruleSaid({ ...r, ...(now || {}) }, dirs);
}
async function deleteRule(g, a) { const r = await ruleAt(g, a); if (r.isReadOnly) throw new Say("Not done: that rule can’t be deleted from here. It can be in Outlook."); const dirs = await folders(g); await g.del(RULES + "/" + part(r.id)); return "The rule is deleted. The mails it moved stay where they are. To have it again, make a new one like this:\n" + ruleSaid(r, dirs).replace(/\n {3}id: .*$/, ""); }

// ── FLAGS AND CATEGORIES ──
async function flag(g, a) {
  if (!a.flag && (a.important === undefined || a.important === null)) throw new Say("Not done: say \"flag\" or \"important\"."); if (a.due && a.flag !== "on") throw new Say("Not done: a day goes with \"flag\": \"on\".");
  const body = {}, done = []; if (a.flag) { body.flag = { flagStatus: { on: "flagged", done: "complete", off: "notFlagged" }[a.flag] }; done.push({ on: "flagged", done: "flagged as done", off: "no longer flagged" }[a.flag]); }
  if (a.due) { const tz = zoneOf(a.time_zone), d = when(a.due, tz, "due"); if (!d.day) throw new Say("Not done: \"due\" is only a day, like 2026-12-28."); const t = { dateTime: dayOf(d.ms, tz) + "T00:00:00", timeZone: graphZone(tz) || "UTC" }; Object.assign(body.flag, { startDateTime: t, dueDateTime: t }); done[0] += " for " + dayOf(d.ms, tz); }
  if (a.important !== undefined && a.important !== null) { body.importance = a.important ? "high" : "normal"; done.push(a.important ? "marked as important" : "no longer marked as important"); }
  return acted(a.mails, (n) => mails(n) + " " + done.join(" and ") + ".", async (x) => { await checked(g, x); await g.patch("/me/messages/" + part(x.id), body, ID); });
}
const COLOURS = ["red", "orange", "brown", "yellow", "green", "teal", "olive", "blue", "purple", "cranberry", "steel", "dark steel", "grey", "dark grey", "black", "dark red", "dark orange", "dark brown", "dark yellow", "dark green", "dark teal", "dark olive", "dark blue", "dark purple", "dark cranberry"];
const categories = async (g) => (await g.list("/me/outlook/masterCategories", null, 300)).items;
async function listCategories(g) { const l = await categories(g); return l.length ? "The colour categories:\n" + l.map((c) => "- " + c.displayName + " (" + (COLOURS[+((/^preset(\d+)$/i.exec(c.color || "") || [])[1] ?? 99)] || "no colour") + ")").join("\n") : "There are no colour categories. The person makes them in Outlook."; }
/** Names as Outlook has them. One that isn't there is said, not made. */
async function known(g, names) { const l = (await categories(g)).map((c) => c.displayName); return [...new Set(names.map((n) => { const hit = l.find((x) => x.toLowerCase() === String(n).trim().toLowerCase()); if (!hit) throw new Say("Not done: there is no category called “" + n + "”. There are: " + (l.map((x) => "“" + x + "”").join(", ") || "none yet") + "."); return hit; }))]; }
async function setCategories(g, a) {
  if (!(a.add || []).length && !(a.remove || []).length) throw new Say("Not done: say which categories, in \"add\" or \"remove\"."); const add = (a.add || []).length ? await known(g, a.add) : [], off = (a.remove || []).map((x) => String(x).trim().toLowerCase());
  return acted(a.mails, (n) => mails(n) + ": " + [add.length && "put on " + add.join(", "), off.length && "taken off " + a.remove.join(", ")].filter(Boolean).join("; ") + ".", async (x) => { const m = await checked(g, x), had = m.categories || [], now = [...new Set([...had, ...add])].filter((c) => !off.includes(c.toLowerCase())); if (now.length !== had.length || now.some((c) => !had.includes(c))) await g.patch("/me/messages/" + part(x.id), { categories: now }, ID); });
}

// ── FOLDERS ──
const OWN = ["inbox", "drafts", "sentitems", "deleteditems", "junkemail", "archive", "outbox"], there = (e, name, next = "") => { if (e.code === "ErrorFolderExists" || e.status === 409) throw new Say("Not done: there is already a folder called “" + name + "” there." + next); throw e; };
const nameOk = (n) => { const t = String(n).trim(); if (!t || t.includes("/")) throw new Say("Not done: a folder’s name has no “/” in it. For one inside another use \"inside\"."); return t; };
async function makeFolder(g, a) { const name = nameOk(a.name), up = a.inside ? await folderOf(g, a.inside) : null; await g.post(up ? "/me/mailFolders/" + part(up.at) + "/childFolders" : "/me/mailFolders", { displayName: name }, ID).catch((e) => there(e, name)); return "Made the mail folder “" + (up ? up.name + "/" : "") + name + "”."; }
/** One of their own folders, by its name: Outlook's own (Inbox, Sent Items …) stay as they are. */
async function ownFolder(g, name) {
  const f = await folderOf(g, name), all = await folders(g), fixed = (await each(OWN, async (k) => (await g.get("/me/mailFolders/" + k, { $select: "id" }, { ...ID, soft: [404] })).id || "", 3)).map((x) => { if (x.no) throw new Say(x.no); return x.ok; });
  if (OWN.includes(f.at) || fixed.includes(f.at)) throw new Say("Not done: “" + f.name + "” is one of Outlook’s own folders. It stays as it is."); const me = all.find((x) => x.id === f.at), ups = (x) => { const l = []; for (let y = x && all.find((z) => z.id === x.up); y && l.length < 20; y = all.find((z) => z.id === y.up)) l.push(y.id); return l; };
  return { id: f.at, path: me ? me.path : f.name, name: me ? me.name : f.name, above: me ? me.path.slice(0, me.path.length - me.name.length) : "", all: me ? me.all : 0, inner: me ? all.filter((x) => ups(x).includes(me.id)) : [], bin: fixed[3], inBin: !!fixed[3] && ups(me).includes(fixed[3]) };
}
async function changeFolder(g, a) {
  if (!a.new_name && !a.inside && !a.top) throw new Say("Not done: say its new name, or where it goes."); if (a.inside && a.top) throw new Say("Not done: it goes either inside another folder or to the top."); const f = await ownFolder(g, a.folder), name = a.new_name ? nameOk(a.new_name) : f.name, to = a.inside ? await folderOf(g, a.inside) : null;
  if (to && (to.at === f.id || f.inner.some((x) => x.id === to.at))) throw new Say("Not done: a folder can’t go inside itself."); if (to && (to.at === "deleteditems" || to.at === f.bin)) throw new Say("Not done: to delete it use delete_mail_folder.");
  if (to || a.top) await g.post("/me/mailFolders/" + part(f.id) + "/move", { destinationId: to ? to.at : "msgfolderroot" }, ID).catch((e) => there(e, f.name, a.new_name ? " Give this one its new name first, then move it." : "")); // (It is moved under the name it has.)
  if (a.new_name) await g.patch("/me/mailFolders/" + part(f.id), { displayName: name }, ID).catch((e) => (to || a.top ? Promise.reject(new Say("It was moved, but its name stayed: " + e.message)) : there(e, name)));
  const up = to ? to.name + "/" : a.top ? "" : f.above; return "“" + f.path + "” is now “" + up + name + "”.";
}
async function deleteFolder(g, a) {
  const f = await ownFolder(g, a.folder), name = f.name; if (f.inBin) throw new Say("“" + name + "” is in Deleted Items already."); await g.post("/me/mailFolders/" + part(f.id) + "/move", { destinationId: "deleteditems" }, ID).catch((e) => { if (e.code === "ErrorFolderExists" || e.status === 409) throw new Say("Not done: in Deleted Items there is a folder called “" + name + "” already. Rename this one first."); throw e; });
  const n = f.all + f.inner.reduce((t, x) => t + x.all, 0); return "“" + f.path + "” is in Deleted Items now, with " + mails(n) + (f.inner.length ? " and " + f.inner.length + (f.inner.length === 1 ? " folder" : " folders") + " in it" : "") + ". It can be taken back from there.";
}

// ── THE TOOLS ──
const flagOf = (description) => ({ type: "boolean", description }), list = (description, max = 50) => ({ type: "array", items: { type: "string" }, maxItems: max, description });
const MAILS = { from: list("From one of these addresses."), sender_has: list("The sender's name or address has one of these."), subject_has: list("The subject has one of these."), words: list("The subject or the text has one of these."), to: list("To one of these addresses."), with_attachments: flagOf("With attachments."), important: flagOf("Marked as important."), only_to_me: flagOf("Only to this account."), not_to_me: flagOf("Not to this account itself, like a list.") };
const THEN = { type: "object", description: "What it does with them.", properties: { move_to: str("Moves them to this folder."), copy_to: str("Copies them to this folder."), categories: list("Puts on these colour categories.", 20), mark_read: flagOf("Marks them as read."), importance: str("Marks them so.", { enum: ["low", "normal", "high"] }), delete: flagOf("Moves them to Deleted Items."), stop: flagOf("The rules after it don't look at them.") } };
const WHICH = { type: "object", description: "Which mails: all of what is given has to be so.", properties: { ...MAILS, every: flagOf("Every mail that comes in.") } }, NOT = { type: "object", description: "But not these.", properties: MAILS }, RULE = { id: str("The rule's id, from list_mail_rules."), name: str("Its name, as it was given. It is checked.") };
export const MAIL_MORE = [
  { name: "get_out_of_office", title: "See whether out of office is on", read: true, run: away, description: "Whether mail is answered by itself while the person is away, from when to when, and with which words.", input: { properties: { time_zone: TZ } } },
  { name: "set_out_of_office", title: "Turn the out of office reply on or off", run: setAway, description: "While it is on, Outlook answers everybody who writes.", input: { properties: { on: flagOf("true: on. false: off."), text: str("What people in the company get.", { maxLength: 20_000 }), text_outside: str("What people outside it get. A personal account needs only one of the two.", { maxLength: 20_000 }), outside: str("Who outside the company gets it. Left out: everybody.", { enum: ["everybody", "contacts", "nobody"] }), from: str("From this day or time on, like 2026-12-28 or 2026-12-28T17:00. Left out: now."), until: str("Until then; a day counts too. Left out: until it is turned off."), time_zone: TZ }, required: ["on"] } },
  { name: "list_mail_rules", title: "List the Inbox rules", read: true, run: listRules, description: "What Outlook does by itself with mail that comes in.", input: { properties: {} } },
  { name: "create_mail_rule", title: "Make an Inbox rule", run: makeRule, description: "A rule for mail that comes in from now on. It can't forward or redirect mail, nor delete it without a trace.", input: { properties: { name: str("Its name.", { maxLength: 200 }), mails: WHICH, not: NOT, then: THEN }, required: ["name", "mails", "then"] } },
  { name: "change_mail_rule", title: "Change an Inbox rule", run: changeRule, description: "Changes a rule, or switches it on or off. What is given of \"mails\", \"not\" and \"then\" takes the place of all that was there.", input: { properties: { ...RULE, on: flagOf("true: switched on. false: off."), new_name: str("Its new name.", { maxLength: 200 }), mails: WHICH, not: NOT, then: THEN }, required: ["id", "name"] } },
  { name: "delete_mail_rule", title: "Delete an Inbox rule", del: true, run: deleteRule, description: "Mails it moved stay where they are. To stop it for a while, switch it off.", input: { properties: RULE, required: ["id", "name"] } },
  { name: "flag_mail", title: "Flag mail or mark it as important", run: flag, description: "Flags mails for follow-up, with a day if wanted, takes the flag off, or marks them as important.", input: { properties: { mails: THESE, flag: str("on, done (followed up) or off.", { enum: ["on", "done", "off"] }), due: str("The day to do it, like 2026-12-28. Needs time_zone."), time_zone: TZ, important: flagOf("true: important. false: not.") }, required: ["mails"] } },
  { name: "list_categories", title: "List color categories", read: true, run: listCategories, description: "The names and colours that can be put on mail.", input: { properties: {} } },
  { name: "set_mail_categories", title: "Put color categories on mail, or take them off", run: setCategories, description: "Other categories on those mails stay.", input: { properties: { mails: THESE, add: list("Names to put on, from list_categories.", 25), remove: list("Names to take off.", 25) }, required: ["mails"] } },
  { name: "create_mail_folder", title: "Make a mail folder", run: makeFolder, description: "Makes a folder for mail in Outlook.", input: { properties: { name: str("Its name.", { maxLength: 200 }), inside: str("The folder it goes into, like Clients. Left out: the top.") }, required: ["name"] } },
  { name: "change_mail_folder", title: "Rename or move a mail folder", run: changeFolder, description: "With the mails in it. Inbox, Sent Items and Outlook's other own folders stay.", input: { properties: { folder: str("The folder, like Clients/Acme."), new_name: str("Its new name.", { maxLength: 200 }), inside: str("The folder it goes into."), top: flagOf("true: out of the folder it is in, to the top.") }, required: ["folder"] } },
  { name: "delete_mail_folder", title: "Delete a mail folder", del: true, run: deleteFolder, description: "Moves a folder and the mails in it to Deleted Items, where it can be taken back from.", input: { properties: { folder: str("The folder, like Clients/Acme.") }, required: ["folder"] } },
];
