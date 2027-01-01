// OUTLOOK MAIL (2026-12-31): looked for, read, written, sent, answered and put away. Needs Mail.ReadWrite, and Mail.Send for the three that send.
//
// WHAT THE PERSON SEES ON A CARD IS WHAT HAPPENS: whom a reply or a forward goes to is given with it and set exactly so, and a tool that acts on a mail by
// its id is given the mail's subject too, which is checked first. Nothing is ever deleted for good: "delete" moves to Deleted Items.
// Ids are asked for as ones that stay when a mail moves to another folder (Prefer: IdType="ImmutableId").
import { Say, cutText } from "./own-words.mjs";
import { part, each } from "./ms365-graph.mjs";
import { zoneOf, when, dayOf, said, saidDay, msOf, iso } from "./ms365-time.mjs";
import { showFile, b64of, mb } from "./ms365-files.mjs";

export const KEEP = "IdType=\"ImmutableId\"", TEXT = { headers: { prefer: KEEP + ", outlook.body-content-type=\"text\"" } }, ID = { headers: { prefer: KEEP } };
const LIST = "id,subject,from,toRecipients,receivedDateTime,isRead,isDraft,hasAttachments,importance,bodyPreview,flag,categories";
export const NO_SUBJECT = "(no subject)", BODY_MAX = 200_000, TO_MAX = 100;
const SEEN = 1000, ATTACH_ONE = 2_900_000, ATTACH_ALL = 25_000_000, PIECE = 3_200_000;

// ── PEOPLE ──
export const person = (x) => { const e = (x && x.emailAddress) || {}, n = String(e.name || "").trim(), a = String(e.address || "").trim(); return n && n.toLowerCase() !== a.toLowerCase() ? n + (a ? " <" + a + ">" : "") : a || "(nobody)"; };
const people = (l) => (Array.isArray(l) ? l : []).map(person).join(", ");
/** Addresses as Graph takes them: "ana@example.com" or "Ana <ana@example.com>". A name alone is no address: it is never guessed. */
export function recipients(list, what) {
  return (list || []).map((raw) => {
    const t = String(raw).trim(), m = /^(.*?)<\s*([^<>\s]+)\s*>$/.exec(t), address = (m ? m[2] : t).replace(/^mailto:/i, ""), name = m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
    if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]+$/.test(address)) throw new Say("Not done: “" + t.slice(0, 80) + "” in \"" + what + "\" isn’t one email address. Look for it with search_contacts or search_mail, or ask the person.");
    return { emailAddress: { address, ...(name ? { name } : {}) } };
  });
}

// ── FOLDERS ──
export const KNOWN = { inbox: "inbox", drafts: "drafts", sent: "sentitems", "sent items": "sentitems", "sent mail": "sentitems", deleted: "deleteditems", "deleted items": "deleteditems", trash: "deleteditems", junk: "junkemail", "junk email": "junkemail", spam: "junkemail", archive: "archive", outbox: "outbox" };
/** Every mail folder: [{ id, path, unread, all }], a folder inside another as "Clients/Acme". */
export async function folders(g) {
  const out = [], q = { $top: 100, $select: "id,displayName,childFolderCount,unreadItemCount,totalItemCount" }; let asked = 0;
  const look = async (path, before, deep) => {
    asked++; const { items } = await g.list(path, q, 500, ID), inner = [];
    for (const f of items) { const p = before + String(f.displayName || ""); out.push({ id: f.id, path: p, unread: f.unreadItemCount || 0, all: f.totalItemCount || 0 }); if (f.childFolderCount > 0 && deep < 6) inner.push([f.id, p]); }
    for (const [id, p] of inner) if (asked < 60) await look("/me/mailFolders/" + part(id) + "/childFolders", p + "/", deep + 1);
  };
  await look("/me/mailFolders", "", 0);
  return out;
}
/** A folder by the name a person calls it: what Graph is asked with, and its name. */
export async function folderOf(g, name) {
  const n = String(name).trim().replace(/^\/+|\/+$/g, ""), k = KNOWN[n.toLowerCase()];
  if (k) return { at: k, name: { inbox: "Inbox", drafts: "Drafts", sentitems: "Sent Items", deleteditems: "Deleted Items", junkemail: "Junk Email", archive: "Archive", outbox: "Outbox" }[k] };
  const all = await folders(g), low = n.toLowerCase(), hit = all.filter((f) => f.path.toLowerCase() === low), some = hit.length ? hit : all.filter((f) => f.path.toLowerCase().split("/").pop() === low);
  if (some.length === 1) return { at: some[0].id, name: some[0].path };
  throw new Say(some.length ? "Not done: there are several folders called “" + n + "”: " + some.map((f) => "“" + f.path + "”").join(", ") + ". Say which, with its whole path." : "Not done: there is no mail folder called “" + n + "”. There are: " + all.slice(0, 60).map((f) => "“" + f.path + "”").join(", ") + ".");
}

// ── LOOKING ──
/** Its flag and its colour categories. */
const marksOf = (m) => ({ flagged: ", flagged" + (m.flag && m.flag.dueDateTime ? " for " + saidDay(String(m.flag.dueDateTime.dateTime).slice(0, 10)) : ""), complete: ", flag done" }[(m.flag || {}).flagStatus] || "") + ((m.categories || []).length ? ", category " + m.categories.join(", ") : "");
const word = (s) => String(s).replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
/** One field of Outlook's own search words: from:"ana lopez". */
const field = (k, v) => k + ":\"" + word(v) + "\"";
async function search(g, a) {
  const tz = zoneOf(a.time_zone, "UTC"), count = a.count || 25, after = a.after ? when(a.after, tz, "after").ms : 0, b = a.before ? when(a.before, tz, "before") : null, before = b ? b.ms : Infinity;
  const words = [a.query && String(a.query).replace(/\\/g, " ").trim(), a.from && field("from", a.from), a.to && field("to", a.to), a.subject && field("subject", a.subject)].filter(Boolean);
  const folder = a.folder ? await folderOf(g, a.folder) : words.length ? null : await folderOf(g, "inbox"), path = folder ? "/me/mailFolders/" + part(folder.at) + "/messages" : "/me/messages";
  const keep = (m) => { const t = msOf(m.receivedDateTime); return t >= after && t < before && (a.unread === undefined || a.unread === null || m.isRead === !a.unread) && (!a.has_attachments || m.hasAttachments); };
  let r;
  if (words.length) {
    // (Outlook's search takes no filter beside it, and gives at most 1,000, newest first: the days go in its words, a day wider, and everything is looked at again here.)
    const days = [after ? "received>=" + dayOf(after - 86_400_000, "UTC") : "", b ? "received<=" + dayOf(before + 86_400_000, "UTC") : ""].filter(Boolean), q = (l) => ({ $search: "\"" + l.join(" AND ").replace(/"/g, "\\\"") + "\"", $select: LIST, $top: 100 }), own = words.length > 1 || days.length ? words.map((w, i) => (i === 0 && a.query ? "(" + w + ")" : w)) : words;
    try { r = await g.list(path, q([...own, ...(a.has_attachments ? ["hasAttachments:true"] : []), ...days]), count, { ...ID, keep, seen: SEEN }); }
    catch (e) { if (!(e instanceof Say) || e.status !== 400 || !days.length) throw e; r = await g.list(path, q(own), count, { ...ID, keep, seen: SEEN }); }
    r.items.sort((x, y) => msOf(y.receivedDateTime) - msOf(x.receivedDateTime));
  } else {
    // (What it is sorted by comes first in the filter: Graph refuses it otherwise.)
    const f = ["receivedDateTime ge " + iso(after), ...(b ? ["receivedDateTime lt " + iso(before)] : []), ...(a.unread === undefined || a.unread === null ? [] : ["isRead eq " + !a.unread]), ...(a.has_attachments ? ["hasAttachments eq true"] : [])];
    r = await g.list(path, { $filter: f.join(" and "), $orderby: "receivedDateTime desc", $select: LIST, $top: Math.min(100, count) }, count, ID);
  }
  const where = folder ? " in " + folder.name : " in all folders";
  if (!r.items.length) return "No mail found" + where + (r.more ? " among the newest " + SEEN + " that match. Say it more closely, or give days." : ".");
  const last = r.items[r.items.length - 1];
  return r.items.length + (r.items.length === 1 ? " mail" : " mails") + where + ", newest first. Times are in " + tz + ".\n\n" + r.items.map((m, i) => (i + 1) + ". “" + (m.subject || NO_SUBJECT) + "”, " + (m.isDraft ? "a draft to " + (people(m.toRecipients) || "nobody yet") : "from " + person(m.from)) + ", " + said(msOf(m.receivedDateTime), tz) + (m.isRead === false ? ", unread" : "") + (m.hasAttachments ? ", with attachments" : "") + (m.importance === "high" ? ", important" : "") + marksOf(m) + "\n   id: " + m.id + "\n   " + String(m.bodyPreview || "").replace(/\s+/g, " ").trim().slice(0, 200)).join("\n") +
    (r.more ? "\n\nThere are more. For the next ones ask again with \"before\": \"" + iso(msOf(last.receivedDateTime)) + "\", or say more closely what to look for." : "");
}
async function folderList(g) { const all = await folders(g); return all.length + " mail folders (unread / all):\n" + all.map((f) => "- " + f.path + " (" + f.unread + " / " + f.all + ")").join("\n"); }

const attachmentsOf = async (g, id) => (await g.list("/me/messages/" + part(id) + "/attachments", { $select: "id,name,contentType,size,isInline" }, 200, ID)).items;
async function read(g, a) {
  const tz = zoneOf(a.time_zone, "UTC"), m = await g.get("/me/messages/" + part(a.id), { $select: "id,subject,from,sender,replyTo,toRecipients,ccRecipients,bccRecipients,receivedDateTime,isRead,isDraft,hasAttachments,importance,body" }, TEXT);
  const files = m.hasAttachments ? (await attachmentsOf(g, a.id)).filter((f) => !f.isInline) : [], own = m.replyTo && m.replyTo.length && people(m.replyTo) !== person(m.from) ? "Replies go to: " + people(m.replyTo) + "\n" : "";
  return "Subject: " + (m.subject || NO_SUBJECT) + "\nFrom: " + person(m.from) + "\n" + own + "To: " + (people(m.toRecipients) || "(nobody)") + (m.ccRecipients && m.ccRecipients.length ? "\nCc: " + people(m.ccRecipients) : "") + (m.bccRecipients && m.bccRecipients.length ? "\nBcc: " + people(m.bccRecipients) : "") + "\n" + (m.isDraft ? "A draft, last changed" : "Received") + ": " + said(msOf(m.receivedDateTime), tz) + " (" + tz + ")" + (m.isRead === false ? ", unread" : "") + "\nId: " + m.id +
    (files.length ? "\nAttachments:\n" + files.map((f) => "- " + f.name + " (" + mb(f.size) + "), attachment: " + f.id).join("\n") : "") + "\n\n" + cutText((m.body && m.body.content) || "", a.from_character || 0);
}
/** One attachment: { name, type, bytes } , or { text } for a mail or an invite inside a mail, or a link. */
export async function attachment(g, id, which, max) {
  const all = await attachmentsOf(g, id), low = String(which).trim().toLowerCase(), hit = all.filter((f) => f.id === which), some = hit.length ? hit : all.filter((f) => String(f.name || "").toLowerCase() === low);
  if (some.length !== 1) throw new Say(some.length ? "Not done: that mail has several attachments called “" + which + "”. Give the attachment’s id, as read_mail says it." : "That mail has no attachment “" + String(which).slice(0, 100) + "”." + (all.length ? " It has: " + all.map((f) => "“" + f.name + "”").join(", ") + "." : ""));
  const f = some[0], at = "/me/messages/" + part(id) + "/attachments/" + part(f.id), kind = String(f["@odata.type"] || "");
  if (/itemAttachment/i.test(kind)) {
    const x = (await g.get(at, { $expand: "microsoft.graph.itemattachment/item" }, TEXT)).item || {};
    return { name: f.name, text: "“" + (x.subject || f.name || NO_SUBJECT) + "”" + (x.from ? ", from " + person(x.from) : "") + (x.receivedDateTime ? ", " + x.receivedDateTime : "") + (x.start ? ", from " + x.start.dateTime + " to " + ((x.end || {}).dateTime || "") + " (" + x.start.timeZone + ")" : "") + "\n\n" + cutText((x.body && x.body.content) || "") };
  }
  if (/referenceAttachment/i.test(kind)) return { name: f.name, text: "“" + f.name + "” is a link to a file kept online, not a copy in the mail. Open the mail in Outlook to get to it." };
  if (f.size > max * 1.4) throw new Say("“" + f.name + "” is " + mb(f.size) + ", too big to take out of a mail here (at most " + mb(max) + ").");
  const bytes = await g.get(at + "/$value", null, { ...ID, as: "bytes", max, ms: 300_000 });
  if (!bytes) throw new Say("“" + f.name + "” is too big to take out of a mail here (at most " + mb(max) + ").");
  return { name: String(f.name || "attachment"), type: String(f.contentType || ""), bytes };
}
async function getAttachment(g, a) { const f = await attachment(g, a.id, a.attachment, 20_000_000); return f.text !== undefined ? f.text : showFile(f.name, f.bytes, { type: f.type, from: a.from_character || 0, as: a.as_file ? "file" : "" }); }

// ── WRITING ──
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const asHtml = (t) => "<div>" + esc(String(t).replace(/\r\n?/g, "\n")).replace(/ {2}/g, " &nbsp;").replace(/\n/g, "<br>") + "</div>";
/** What was written above what was there (the mail it answers), in the form that has. */
export function above(words, body) {
  const old = String((body && body.content) || "");
  if (String((body && body.contentType) || "").toLowerCase() === "text") return { contentType: "Text", content: words + "\n\n" + old };
  const m = /<body\b[^>]*>/i.exec(old), at = m ? m.index + m[0].length : 0;
  return { contentType: "HTML", content: old.slice(0, at) + asHtml(words) + "<br>" + old.slice(at) };
}
/** What goes with a mail: a text file written here, or an attachment of another mail. (Files of their OneDrive belong to OneDrive's own sign-in since 2027-01-01, which Outlook doesn't have: those go as a link.) */
async function attach(g, draft, list) {
  const files = []; let all = 0;
  for (const x of list) {
    let f; if (x.mail_id || x.attachment) { if (!x.mail_id || !x.attachment || x.text !== undefined || x.name !== undefined) throw new Say("Not done: an attachment is either \"name\" and \"text\", or \"mail_id\" and \"attachment\"."); f = await attachment(g, x.mail_id, x.attachment, ATTACH_ALL); if (!f.bytes) throw new Say("Not done: “" + x.attachment + "” is no file that can go along. Pass that mail on with forward_mail."); }
    else { const name = String(x.name || "").trim(); if (!name || typeof x.text !== "string") throw new Say("Not done: an attachment is either \"name\" and \"text\", or \"mail_id\" and \"attachment\"."); if (/[\\/:*?"<>|\u0000-\u001f]/.test(name) || !/\.(?:txt|md|csv|tsv|json|html?|xml|ics|vcf|log|ya?ml)$/i.test(name)) throw new Say("Not done: “" + name.slice(0, 80) + "” can’t be written as text. That works for names like list.csv, notes.txt or page.html; another file goes as a link to it."); f = { name, bytes: new TextEncoder().encode(x.text) }; }
    all += f.bytes.length; files.push(f); if (all > ATTACH_ALL) throw new Say("The files are too big for a mail (at most " + mb(ATTACH_ALL) + " in all). Send a link to them instead.");
  }
  return async () => {
    for (const { name, bytes } of files) {
      const at = "/me/messages/" + part(draft()) + "/attachments"; if (bytes.length <= ATTACH_ONE) { await g.post(at, { "@odata.type": "#microsoft.graph.fileAttachment", name, contentBytes: b64of(bytes) }, ID); continue; }
      const s = await g.post(at + "/createUploadSession", { AttachmentItem: { attachmentType: "file", name, size: bytes.length } }, ID);
      for (let i = 0; i < bytes.length; i += PIECE) await g.send(s.uploadUrl, bytes.subarray(i, i + PIECE), i, bytes.length);
    }
  };
}
/** A draft, with its words, people and files: { id, to, subject }. What was begun and failed is put in Deleted Items, so no half a mail is left to be sent by mistake. */
async function draftOf(g, a) {
  const to = recipients(a.to, "to"), cc = recipients(a.cc, "cc"), bcc = recipients(a.bcc, "bcc"), who = { ...(a.to || !(a.reply_to || a.forward_of) ? { toRecipients: to } : {}), ...(a.cc || a.reply_to || a.forward_of ? { ccRecipients: cc } : {}), ...(a.bcc ? { bccRecipients: bcc } : {}) };
  let d = null; const files = a.attachments && a.attachments.length ? await attach(g, () => d.id, a.attachments) : null;
  const from = a.reply_to || a.forward_of;
  if (from) d = await g.post("/me/messages/" + part(from) + (a.reply_to ? "/createReply" : "/createForward"), {}, ID);
  else d = await g.post("/me/messages", { subject: a.subject || "", body: { contentType: "Text", content: a.body }, ...who }, ID);
  try {
    if (from) d = { ...d, ...(await g.patch("/me/messages/" + part(d.id), { ...who, ...(a.subject ? { subject: a.subject } : {}), body: above(a.body, d.body) }, ID)) };
    if (files) await files();
  } catch (e) { await g.post("/me/messages/" + part(d.id) + "/move", { destinationId: "deleteditems" }, ID).catch(() => {}); throw e; }
  return d;
}
const SENT_LOST = "Microsoft’s answer was lost, so the mail may have been sent. Look in Sent Items (search_mail with folder “Sent Items”) before sending it again.";
const sending = async (run) => { try { return await run(); } catch (e) { if (e instanceof Say && /may have been done/.test(e.message)) throw new Say(SENT_LOST); throw e; } };
const sendDraft = (g, id) => sending(() => g.post("/me/messages/" + part(id) + "/send", undefined, ID));
const toWhom = (a) => [...(a.to || []), ...(a.cc || []), ...(a.bcc || [])].join(", ");
const someone = (a) => { if (![a.to, a.cc, a.bcc].some((l) => l && l.length)) throw new Say("Not done: say whom it goes to, in \"to\"."); };
async function draft(g, a) {
  if (a.reply_to && a.forward_of) throw new Say("Not done: a draft is either a reply or a forward, not both.");
  const d = await draftOf(g, a); return "The draft is in Drafts, not sent. Subject: “" + (d.subject || NO_SUBJECT) + "”" + (people(d.toRecipients) ? ", to " + people(d.toRecipients) : ", to nobody yet") + ".\nId: " + d.id + "\nTo send it use send_draft; the person can also change and send it in Outlook.";
}
async function send(g, a) {
  someone(a);
  if (a.attachments && a.attachments.length) { const d = await draftOf(g, a); await sendDraft(g, d.id); }
  else await sending(() => g.post("/me/sendMail", { message: { subject: a.subject, body: { contentType: "Text", content: a.body }, toRecipients: recipients(a.to, "to"), ccRecipients: recipients(a.cc, "cc"), bccRecipients: recipients(a.bcc, "bcc") }, saveToSentItems: true }));
  return "Sent to " + toWhom(a) + ": “" + a.subject + "”. It is in Sent Items.";
}
// (The mail that is answered or passed on goes along whole, so which one it is stands on the card too, and is checked.)
async function reply(g, a) { someone(a); await one(g, a); const d = await draftOf(g, { ...a, subject: "", reply_to: a.id }); await sendDraft(g, d.id); return "The reply was sent to " + toWhom(a) + ": “" + (d.subject || NO_SUBJECT) + "”."; }
async function forward(g, a) { someone(a); await one(g, a); const d = await draftOf(g, { ...a, subject: "", forward_of: a.id }); await sendDraft(g, d.id); return "Forwarded to " + toWhom(a) + ": “" + (d.subject || NO_SUBJECT) + "”."; }

// ── BY ITS ID, AND CHECKED ──
const flat = (s) => String(s || "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
/** Whether a title that was given is this one: the same words; a long one may have been cut, with "…" at its end. */
export const sameTitle = (given, real, none = NO_SUBJECT) => { const a = flat(given), b = flat(real) || flat(none), cut = /(?:…|\.\.\.)$/.test(a) ? a.replace(/(?:…|\.\.\.)$/, "").trim() : ""; return a === b || (cut.length >= 12 && b.startsWith(cut)); };
export async function checked(g, x) { const m = await g.get("/me/messages/" + part(x.id), { $select: "id,subject,isDraft,toRecipients,ccRecipients,bccRecipients,categories" }, ID); if (!sameTitle(x.subject, m.subject)) throw new Say("not done: the mail with that id is “" + (m.subject || NO_SUBJECT) + "”, not “" + String(x.subject).slice(0, 100) + "”"); return m; }
/** The same for a tool that is about one mail. */
const one = (g, a) => checked(g, a).catch((e) => { if (e instanceof Say && e.message.startsWith("not done")) throw new Say("N" + e.message.slice(1) + "."); throw e; });
async function sendIt(g, a) {
  const m = await one(g, a), set = (l) => (l || []).map((x) => String(x.emailAddress.address).toLowerCase()).sort().join(" "), real = [...(m.toRecipients || []), ...(m.ccRecipients || []), ...(m.bccRecipients || [])];
  if (!m.isDraft) throw new Say("Not done: that mail isn’t a draft, it was sent already.");
  if (!real.length) throw new Say("Not done: the draft goes to nobody yet. Write a new one with \"to\".");
  if (set(real) !== set(recipients(a.to, "to"))) throw new Say("Not done: the draft goes to " + people(real) + ", which isn’t what \"to\" says. Give everybody it goes to, Cc and Bcc too.");
  await sendDraft(g, a.id); return "Sent to " + people(real) + ": “" + (m.subject || NO_SUBJECT) + "”.";
}
export async function acted(list, done, fn) {
  const r = await each(list, fn), bad = r.map((x, i) => [x, list[i]]).filter(([x]) => x.no), n = list.length - bad.length;
  const words = (n ? done(n) : "Nothing was changed.") + (bad.length ? "\nNot these:\n" + bad.map(([x, m]) => "- “" + m.subject + "”: " + x.no).join("\n") : "");
  if (!n) throw new Say(words); return words;
}
export const mails = (n) => n + (n === 1 ? " mail" : " mails");
async function move(g, a) { const f = await folderOf(g, a.folder); return acted(a.mails, (n) => mails(n) + " moved to " + f.name + ".", async (x) => { await checked(g, x); await g.post("/me/messages/" + part(x.id) + "/move", { destinationId: f.at }, ID); }); }
const mark = (g, a) => acted(a.mails, (n) => mails(n) + " marked as " + (a.read ? "read." : "unread."), async (x) => { await checked(g, x); await g.patch("/me/messages/" + part(x.id), { isRead: a.read }, ID); });
const bin = (g, a) => acted(a.mails, (n) => mails(n) + " moved to Deleted Items, where " + (n === 1 ? "it" : "they") + " can be taken back from.", async (x) => { await checked(g, x); await g.post("/me/messages/" + part(x.id) + "/move", { destinationId: "deleteditems" }, ID); });

// ── THE TOOLS ──
export const str = (description, more = {}) => ({ type: "string", description, ...more }), addresses = (description) => ({ type: "array", items: { type: "string" }, maxItems: TO_MAX, description });
export const TZ = str("The person's time zone, like Europe/Lisbon."), THESE = { type: "array", minItems: 1, maxItems: 50, items: { type: "object", properties: { id: str("The mail's id."), subject: str("Its subject, as it was given. It is checked.") }, required: ["id", "subject"] }, description: "The mails." };
const FILES = { type: "array", maxItems: 20, items: { type: "object", properties: { name: str("For a text file written here: its name, like list.csv."), text: str("And its text.", { maxLength: 1_000_000 }), mail_id: str("For an attachment of another mail: that mail's id."), attachment: str("And the attachment's name or id.") } }, description: "What goes with it. Any other file, like one in OneDrive: put a link to it in the words." };
const BODY = str("The mail's words, as plain text.", { maxLength: BODY_MAX });
export const MAIL = [
  { name: "search_mail", title: "Search mail", read: true, run: search, description: "Looks for mail in Outlook, newest first: by words, who it is from or to, its subject, a folder, unread, attachments and days. With none of the words it lists the Inbox. Gives each mail's id, which the other mail tools take.",
    input: { properties: { query: str("Words in the mail. Outlook's own search words work too, like \"budget OR forecast\"."), from: str("Who sent it: an address or a name."), to: str("Who got it: an address or a name."), subject: str("Words in its subject."), folder: str("Only this folder, like Inbox, Sent Items, Archive or Clients/Acme. Left out: the Inbox, or with words every folder."), unread: { type: "boolean", description: "true: only unread ones. false: only read ones." }, has_attachments: { type: "boolean", description: "true: only ones with attachments." }, after: str("From this day or time on, like 2026-12-01 or 2026-12-01T09:00."), before: str("Before this day or time."), time_zone: TZ, count: { type: "integer", minimum: 1, maximum: 100, description: "How many at most (25 when left out)." } } } },
  { name: "list_mail_folders", title: "List mail folders", read: true, run: folderList, description: "The Outlook mail folders, with how many mails each has and how many are unread.", input: { properties: {} } },
  { name: "read_mail", title: "Read mail", read: true, run: read, description: "One mail in full, as text, with its people and its attachments' names. It stays unread if it was.", input: { properties: { id: str("The mail's id, from search_mail."), time_zone: TZ, from_character: { type: "integer", minimum: 0, maximum: 100_000_000, description: "For a long mail: go on from here." } }, required: ["id"] } },
  { name: "get_mail_attachment", title: "Get a mail attachment", read: true, run: getAttachment, description: "An attachment of a mail: the words of a Word, Excel, PowerPoint or text file, a picture, or the file itself.", input: { properties: { id: str("The mail's id."), attachment: str("The attachment's name or id, from read_mail."), as_file: { type: "boolean", description: "true: the file itself, to keep or send on." }, from_character: { type: "integer", minimum: 0, maximum: 100_000_000, description: "For a long file: go on from here." } }, required: ["id", "attachment"] } },
  { name: "draft_mail", title: "Write a draft", run: draft, description: "Writes a mail and leaves it in Drafts. Nothing is sent. Also a draft that answers a mail (reply_to) or passes one on (forward_of).", input: { properties: { to: addresses("Whom it is for, as email addresses."), cc: addresses("Cc."), bcc: addresses("Bcc."), subject: str("Its subject. A reply or a forward has one already.", { maxLength: 255 }), body: BODY, reply_to: str("The id of the mail it answers."), forward_of: str("The id of the mail it passes on."), attachments: FILES }, required: ["body"] } },
  { name: "send_draft", title: "Send a draft", run: sendIt, description: "Sends a draft that is in Drafts, as it is there now.", input: { properties: { id: str("The draft's id."), subject: str("Its subject. It is checked."), to: addresses("Everybody it goes to, Cc and Bcc too. It is checked.") }, required: ["id", "subject", "to"] } },
  { name: "send_mail", title: "Send mail", run: send, description: "Sends a new mail from the person's Outlook.", input: { properties: { to: addresses("Whom it goes to, as email addresses."), cc: addresses("Cc."), bcc: addresses("Bcc."), subject: str("Its subject.", { maxLength: 255 }), body: BODY, attachments: FILES }, required: ["to", "subject", "body"] } },
  { name: "reply_to_mail", title: "Reply to mail", run: reply, description: "Answers a mail, with the mail it answers below. It goes to exactly the people given: for a reply to all, give everybody.", input: { properties: { id: str("The id of the mail it answers."), subject: str("The subject of that mail, as it was given. It is checked."), to: addresses("Whom the reply goes to, as email addresses: usually who sent the mail."), cc: addresses("Cc."), body: BODY, attachments: FILES }, required: ["id", "subject", "to", "body"] } },
  { name: "forward_mail", title: "Forward and send mail", run: forward, description: "Passes a mail on, with its attachments.", input: { properties: { id: str("The id of the mail."), subject: str("The subject of that mail, as it was given. It is checked."), to: addresses("Whom it goes to, as email addresses."), cc: addresses("Cc."), body: str("What to write above it.", { maxLength: BODY_MAX }) }, required: ["id", "subject", "to", "body"] } },
  { name: "move_mail", title: "Move mail", run: move, description: "Moves mails to another folder.", input: { properties: { mails: THESE, folder: str("The folder, like Archive or Clients/Acme.") }, required: ["mails", "folder"] } },
  { name: "mark_mail", title: "Mark mail as read or unread", run: mark, description: "Marks mails as read or unread.", input: { properties: { mails: THESE, read: { type: "boolean", description: "true: read. false: unread." } }, required: ["mails", "read"] } },
  { name: "delete_mail", title: "Delete mail", del: true, run: bin, description: "Moves mails to Deleted Items, where they can be taken back from.", input: { properties: { mails: THESE }, required: ["mails"] } },
];
