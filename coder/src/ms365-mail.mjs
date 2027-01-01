// OUTLOOK MAIL (2026-12-31): looked for, read, written, sent, answered and put away. Needs Mail.ReadWrite, Mail.Send for the four that send, and
// Files.Read only to take a file of their own OneDrive along (2027-01-01).
//
// WHAT THE PERSON SEES ON A CARD IS WHAT HAPPENS: whom a reply or a forward goes to is given with it and set exactly so, and a tool that reads a mail or
// acts on it by its id is given the mail's subject too, which is checked before anything is done or anything of it is said. Nothing is ever deleted for
// good: "delete" moves to Deleted Items.
// Ids are asked for as ones that stay when a mail moves to another folder (Prefer: IdType="ImmutableId").
import { Say, cutText, called } from "./own-words.mjs";
import { part, each, outcome } from "./ms365-graph.mjs";
import { zoneOf, when, dayOf, said, saidDay, dueDay, msOf, iso } from "./ms365-time.mjs";
import { showFile, ownFile, isShared, fileBytes, b64of, mb } from "./ms365-files.mjs";

export const KEEP = "IdType=\"ImmutableId\"", TEXT = { headers: { prefer: KEEP + ", outlook.body-content-type=\"text\"" } }, ID = { headers: { prefer: KEEP } };
const LIST = "id,subject,from,toRecipients,receivedDateTime,isRead,isDraft,hasAttachments,importance,bodyPreview,flag,categories";
export const NO_SUBJECT = "(no subject)", BODY_MAX = 200_000, TO_MAX = 100;
const SEEN = 1000, ATTACH_ONE = 2_900_000, ATTACH_ALL = 25_000_000, PIECE = 3_200_000;

/** A subject or a title as it is said, and asked for again: one of nothing but spaces is none. */
export const titled = (s, none = NO_SUBJECT) => (flat(s) ? String(s) : none);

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
/** Every mail folder: [{ id, name, path, up, unread, all }], a folder inside another as "Clients/Acme", `up` the id of that other. `cut`: there are more. */
export async function folders(g) {
  const out = [], q = { $top: 100, $select: "id,displayName,childFolderCount,unreadItemCount,totalItemCount" }; let asked = 0;
  const look = async (at, up, deep) => {
    asked++; const { items, more } = await g.list(at, q, 500, ID), inner = []; if (more) out.cut = true;
    for (const f of items) { const name = String(f.displayName || ""), x = { id: f.id, name, path: (up ? up.path + "/" : "") + name, up: up ? up.id : "", unread: f.unreadItemCount || 0, all: f.totalItemCount || 0 }; out.push(x); if (f.childFolderCount > 0) { if (deep < 6) inner.push(x); else out.cut = true; } }
    for (const x of inner) if (asked < 60) await look("/me/mailFolders/" + part(x.id) + "/childFolders", x, deep + 1); else out.cut = true;
  };
  await look("/me/mailFolders", null, 0);
  return out;
}
export const NOT_ALL = "There are more folders than could be looked at here.";
/** The id of one of Outlook's own folders ("deleteditems"), or "" when this mailbox has none. */
export const idAt = async (g, k) => (await g.get("/me/mailFolders/" + k, { $select: "id" }, { ...ID, soft: [404] })).id || "";
/** A folder by the name a person calls it: what Graph is asked with, and its name. */
export async function folderOf(g, name) {
  const n = String(name).trim().replace(/^\/+|\/+$/g, ""), low = n.toLowerCase(), k = KNOWN[low];
  if (k) {
    // (Mail programs make a "Trash" or a "Sent" of their own, and a mailbox in another language may have its person's "Archive": one called exactly so is the one meant.)
    const own = k === "inbox" ? null : (await g.list("/me/mailFolders", { $top: 100, $select: "id,displayName" }, 500, ID)).items.find((f) => String(f.displayName || "").toLowerCase() === low);
    if (own && own.id !== await idAt(g, k)) return { at: own.id, name: own.displayName };
    return { at: k, name: { inbox: "Inbox", drafts: "Drafts", sentitems: "Sent Items", deleteditems: "Deleted Items", junkemail: "Junk Email", archive: "Archive", outbox: "Outbox" }[k] };
  }
  const all = await folders(g), whole = String(name).replace(/^\s*\/+|\/+\s*$/g, ""), hit = called(all, (f) => f.path, whole), some = hit.length ? hit : called(all, (f) => f.name, whole);
  if (some.length === 1) return { at: some[0].id, name: some[0].path };
  throw new Say(some.length ? "Not done: there are several folders called “" + n + "”: " + some.map((f) => "“" + f.path + "”").join(", ") + ". Say which, with its whole path." : "Not done: there is no mail folder called “" + n + "”. There are: " + all.slice(0, 60).map((f) => "“" + f.path + "”").join(", ") + (all.length > 60 ? " and " + (all.length - 60) + " more" : "") + "." + (all.cut ? " " + NOT_ALL : ""));
}

// ── LOOKING ──
/** Its flag and its colour categories. */
const marksOf = (m, tz) => ({ flagged: ", flagged" + (m.flag && m.flag.dueDateTime ? " for " + saidDay(dueDay(m.flag.dueDateTime, tz)) : ""), complete: ", flag done" }[(m.flag || {}).flagStatus] || "") + ((m.categories || []).length ? ", category " + m.categories.join(", ") : "");
// (What somebody else wrote is one line, and who sent it ends its own: alerts and sign-in codes read this list too, container/gloopy-watch.mjs ownList.)
const line = (s) => String(s || "").replace(/\s+/g, " ");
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
    r = await g.list(path, { $filter: f.join(" and "), $orderby: "receivedDateTime desc", $select: LIST, $top: count + 1 }, count, ID);
  }
  const where = folder ? " in " + folder.name : " in all folders";
  if (!r.items.length) return "No mail found" + where + (r.more ? " among the newest " + SEEN + " that match. Say it more closely, or give days." : ".");
  // (Mails of one second may lie on both sides of where this list ends: then that second is asked for again, unless it is all there was.)
  const end = msOf(r.items[r.items.length - 1].receivedDateTime), same = (m) => !!m && Math.floor(msOf(m.receivedDateTime) / 1000) === Math.floor(end / 1000), split = r.more && same(r.next), crowd = split && same(r.items[0]);
  return r.items.length + (r.items.length === 1 ? " mail" : " mails") + where + ", newest first. Times are in " + tz + ".\n\n" + r.items.map((m, i) => (i + 1) + ". “" + line(titled(m.subject)) + "”\n   " + said(msOf(m.receivedDateTime), tz) + (m.isRead === false ? ", unread" : "") + (m.hasAttachments ? ", with attachments" : "") + (m.importance === "high" ? ", important" : "") + line(marksOf(m, tz)) + (m.isDraft ? ", a draft to " + line(people(m.toRecipients) || "nobody yet") : ", from " + line(person(m.from))) + "\n   id: " + m.id + "\n   " + line(m.bodyPreview).slice(0, 200)).join("\n") +
    (r.more ? "\n\nThere are more. For the next ones ask again with \"before\": \"" + iso(end + (split && !crowd ? 1000 : 0)) + "\", or say more closely what to look for." + (crowd ? " More came in that same second than fit here: a larger \"count\" shows them too." : "") : "");
}
async function folderList(g) { const all = await folders(g); return all.length + " mail folders (unread / all):\n" + all.map((f) => "- " + f.path + " (" + f.unread + " / " + f.all + ")").join("\n") + (all.cut ? "\n" + NOT_ALL : ""); }

const attachmentsOf = async (g, id) => (await g.list("/me/messages/" + part(id) + "/attachments", { $select: "id,name,contentType,size,isInline" }, 200, ID)).items;
/** Those that are files. (A picture inside the words is none; some mail programs mark every file as inside, and Outlook then says the mail has no attachments.) */
const filesOf = async (g, id) => (await attachmentsOf(g, id)).filter((f) => !(f.isInline && (/^image\//i.test(String(f.contentType || "")) || /\.(?:png|jpe?g|gif|bmp|webp|svg|tiff?|heic)$/i.test(String(f.name || "")))));
async function read(g, a) {
  const tz = zoneOf(a.time_zone, "UTC"), m = await alone(g.get("/me/messages/" + part(a.id), { $select: "id,subject,from,sender,replyTo,toRecipients,ccRecipients,bccRecipients,receivedDateTime,lastModifiedDateTime,isRead,isDraft,importance,body" }, TEXT).then((x) => itsSubject(a, x)));
  const files = await filesOf(g, a.id), own = m.replyTo && m.replyTo.length && people(m.replyTo) !== person(m.from) ? "Replies go to: " + people(m.replyTo) + "\n" : "";
  return "Subject: " + titled(m.subject) + "\nFrom: " + person(m.from) + "\n" + own + "To: " + (people(m.toRecipients) || "(nobody)") + (m.ccRecipients && m.ccRecipients.length ? "\nCc: " + people(m.ccRecipients) : "") + (m.bccRecipients && m.bccRecipients.length ? "\nBcc: " + people(m.bccRecipients) : "") + "\n" + (m.isDraft ? "A draft, last changed" : "Received") + ": " + said(msOf((m.isDraft && m.lastModifiedDateTime) || m.receivedDateTime), tz) + " (" + tz + ")" + (m.isRead === false ? ", unread" : "") + "\nId: " + m.id +
    (files.length ? "\nAttachments:\n" + files.map((f) => "- " + f.name + " (" + mb(f.size) + "), attachment: " + f.id).join("\n") : "") + "\n\n" + cutText((m.body && m.body.content) || "", a.from_character || 0, "\"id\" and \"subject\"");
}
const FILE_OF = "\"id\", \"subject\" and \"attachment\"";
/** What an attached contact says. */
const cardOf = (x) => [x.displayName, x.jobTitle, x.companyName, ...(x.emailAddresses || []).map((e) => e.address), x.mobilePhone, ...(x.businessPhones || []), ...(x.homePhones || []), x.personalNotes].filter(Boolean).join("\n");
/** One attachment: { name, type, bytes } , or { text } for a mail, an invite or a contact inside a mail (`from`: on from there), or a link. */
export async function attachment(g, id, which, max, from = 0) {
  const all = await attachmentsOf(g, id), low = String(which).trim().toLowerCase(), hit = all.filter((f) => f.id === which), same = hit.length ? hit : all.filter((f) => String(f.name || "").toLowerCase() === low), some = same.length ? same : all.filter((f) => flat(f.name) === flat(which));
  if (some.length !== 1) throw new Say(some.length ? "Not done: that mail has several attachments called “" + which + "”. Give the attachment’s id, as read_mail says it when it is given that mail’s id and subject." : "That mail has no attachment “" + String(which).slice(0, 100) + "”." + (all.length ? " It has: " + all.map((f) => "“" + f.name + "”").join(", ") + "." : ""));
  const f = some[0], at = "/me/messages/" + part(id) + "/attachments/" + part(f.id), kind = String(f["@odata.type"] || "");
  if (/itemAttachment/i.test(kind)) {
    const x = (await g.get(at, { $expand: "microsoft.graph.itemattachment/item" }, TEXT)).item || {};
    return { name: f.name, text: "“" + (x.subject || f.name || NO_SUBJECT) + "”" + (x.from ? ", from " + person(x.from) : "") + (x.receivedDateTime ? ", " + x.receivedDateTime : "") + (x.start ? ", from " + x.start.dateTime + " to " + ((x.end || {}).dateTime || "") + " (" + x.start.timeZone + ")" : "") + "\n\n" + cutText((x.body && x.body.content) || cardOf(x), from, FILE_OF) };
  }
  if (/referenceAttachment/i.test(kind)) return { name: f.name, text: "“" + f.name + "” is a link to a file kept online, not a copy in the mail. Open the mail in Outlook to get to it." };
  if (f.size > max * 1.4) throw new Say("“" + f.name + "” is " + mb(f.size) + ", too big to take out of a mail here (at most " + mb(max) + ").");
  const bytes = await g.get(at + "/$value", null, { ...ID, as: "bytes", max, ms: 300_000 });
  if (!bytes) throw new Say("“" + f.name + "” is too big to take out of a mail here (at most " + mb(max) + ").");
  return { name: String(f.name || "attachment"), type: String(f.contentType || ""), bytes };
}
// (The files of a mail don't say its subject, so that is asked for first.)
async function getAttachment(g, a) { await one(g, a); const f = await attachment(g, a.id, a.attachment, 20_000_000, a.from_character || 0); return f.text !== undefined ? f.text : showFile(f.name, f.bytes, { type: f.type, from: a.from_character || 0, as: a.as_file ? "file" : "", same: FILE_OF }); }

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
const sized = (f) => "“" + f.name + "” (" + mb(f.size) + ")", withThem = (l) => (l && l.length ? ", with " + l.map(sized).join(", ") : "");
/** A size as it was said ("1.2 MB"), beside the real one. About the same is the same: it was rounded, 1 KB is 1,000 or 1,024, and a file in a mail counts a little more there. */
function sameSize(said, real) {
  const m = /^\s*([\d.,]+)\s*(bytes?|b|ki?b|mi?b)\s*$/i.exec(said), n = m ? Number(m[1].replace(/,(?=\d{3}(?:\D|$))/g, "").replace(",", ".")) * ({ k: 1000, m: 1_000_000 }[m[2][0].toLowerCase()] || 1) : NaN;
  return Math.abs(n - real) <= Math.max(real * 0.1, 2000);
}
const checkSize = (x, f) => { if (x.size !== undefined && !sameSize(x.size, f.size)) throw new Say(sized(f) + " isn’t “" + String(x.size).slice(0, 30) + "”, so look whether it is the right file."); return f; };
const ONE_OF = "Not done: an attachment is one of these: \"file\", a path in OneDrive; \"name\" and \"text\"; or \"mail_id\" and \"attachment\".", TOO_BIG = (n) => "Not done, nothing was sent: the files are " + mb(n) + " in all, and a mail takes at most " + mb(ATTACH_ALL) + ". Put a link to them in the words instead.";
const NO_FILES = "Not done, nothing was sent: Microsoft doesn’t let Outlook read files of this OneDrive. If that permission wasn’t given when Outlook was connected, connecting it again under Connectors asks for it (a work account’s company may have switched it off). Until then put a link to the file in the words.";
/**
 * WHAT GOES WITH A MAIL: files of their own OneDrive by their path (with Files.Read, since 2027-01-01), text files written here, attachments of other mails.
 * All of it is looked at, and then read, before a draft is begun: nothing is written or sent without one of them. `before`: bytes that go along already.
 * → { said: [{ name, size }], put(draft's id) }
 */
async function attach(g, list, before = 0) {
  const own = [], files = []; let all = before; const more = (n) => { all += n; if (all > ATTACH_ALL) throw new Say(TOO_BIG(all)); };
  for (const [i, x] of list.entries()) {
    const has = (...k) => k.some((y) => x[y] !== undefined), kinds = [has("file"), has("name", "text"), has("mail_id", "attachment")]; if (kinds.filter(Boolean).length !== 1 || (kinds[1] && has("size"))) throw new Say(ONE_OF);
    if (kinds[0]) own.push([i, x]); else if (kinds[2]) { if (!x.mail_id || !x.attachment) throw new Say(ONE_OF); }
    else { const name = String(x.name || "").trim(); if (!name || typeof x.text !== "string") throw new Say(ONE_OF); if (/[\\/:*?"<>|\u0000-\u001f]/.test(name) || !/\.(?:txt|md|csv|tsv|json|html?|xml|ics|vcf|log|ya?ml)$/i.test(name)) throw new Say("Not done: “" + name.slice(0, 80) + "” can’t be written as text. That works for names like list.csv, notes.txt or page.html."); const bytes = new TextEncoder().encode(x.text); files[i] = { name, size: bytes.length, bytes }; }
  }
  // (Every wrong one is said at once, each with why.)
  let lost = false; const r = await each(own, async ([, x]) => {
    const path = String(x.file).trim(); if (isShared(path)) throw new Say("that is a link or somebody else’s file, and Microsoft gives Outlook only their own OneDrive, by its path. Put the link in the words instead.");
    let f; try { f = await ownFile(g, path); } catch (e) { if (e instanceof Say && e.status === 403) return { shut: true }; if (e instanceof Say) throw new Say(e.message.replace(/^Not done: /, "")); throw e; }
    if (!f) { lost = true; throw new Say("there is no such file in their OneDrive."); } if (f.folder) throw new Say("that is a folder. Only files can go with a mail."); return checkSize(x, f);
  });
  if (r.some((x) => x.ok && x.ok.shut)) throw new Say(NO_FILES); const bad = r.map((x, i) => [String(own[i][1].file).slice(0, 200), x.no]).filter(([, no]) => no);
  if (bad.length) throw new Say("Not done, nothing was sent. " + (bad.length === 1 ? "This can’t go along:" : "These can’t go along:") + "\n" + bad.map(([p, no]) => "- “" + p + "”: " + no).join("\n") + (lost ? "\nLook for it with OneDrive’s own tools, if OneDrive is connected. If not, ask for its exact path, like /Invoices/March.pdf." : ""));
  own.forEach(([i], k) => { files[i] = r[k].ok; }); for (const f of files) if (f) more(f.size);
  for (const [i, x] of list.entries()) {
    if (x.mail_id) { const f = await attachment(g, x.mail_id, x.attachment, ATTACH_ALL); if (!f.bytes) throw new Say("Not done: “" + x.attachment + "” is no file that can go along. Pass that mail on with forward_mail."); files[i] = checkSize(x, { ...f, size: f.bytes.length }); more(f.bytes.length); }
    else if (!files[i].bytes) { const f = files[i]; try { f.bytes = await fileBytes(g, f, ATTACH_ALL); } catch (e) { if (e instanceof Say) throw new Say(e.status === 403 ? NO_FILES : "Not done, nothing was sent: “" + f.path + "” could not be read. " + e.message); throw e; } more(f.bytes.length - f.size); f.size = f.bytes.length; }
  }
  return { said: files, put: async (draft) => {
    const at = "/me/messages/" + part(draft) + "/attachments", whole = (name, bytes) => g.post(at, { "@odata.type": "#microsoft.graph.fileAttachment", name, contentBytes: b64of(bytes) }, ID);
    for (const { name, bytes } of files) {
      if (bytes.length <= ATTACH_ONE) { await whole(name, bytes); continue; }
      // (In pieces from 3 MB on. Whether that is 3,000,000 or 3 × 1,024 × 1,024 Microsoft doesn't say; one it finds too small for pieces goes whole.)
      let s; try { s = await g.post(at + "/createUploadSession", { AttachmentItem: { attachmentType: "file", name, size: bytes.length } }, ID); } catch (e) { if (!(e instanceof Say) || e.code !== "ErrorAttachmentSizeShouldNotBeLessThanMinimumSize") throw e; await whole(name, bytes); continue; }
      for (let i = 0; i < bytes.length; i += PIECE) await g.send(s.uploadUrl, bytes.subarray(i, i + PIECE), i, bytes.length);
    }
  } };
}
/** A draft, with its words, people and files: { id, subject, …, files: [{ name, size }] }. What was begun and failed is put in Deleted Items, so no half a mail is left to be sent by mistake. */
async function draftOf(g, a) {
  const to = recipients(a.to, "to"), cc = recipients(a.cc, "cc"), bcc = recipients(a.bcc, "bcc"), who = { ...(a.to || !(a.reply_to || a.forward_of) ? { toRecipients: to } : {}), ...(a.cc || a.reply_to || a.forward_of ? { ccRecipients: cc } : {}), ...(a.bcc || a.reply_to || a.forward_of ? { bccRecipients: bcc } : {}) };
  const from = a.reply_to || a.forward_of, some = a.attachments && a.attachments.length ? a.attachments : null; let d;
  // (A mail that is passed on brings its own files: they count too.)
  const files = some ? await attach(g, some, a.forward_of ? (await attachmentsOf(g, a.forward_of)).reduce((n, f) => n + (f.size || 0), 0) : 0) : null;
  if (from) d = await g.post("/me/messages/" + part(from) + (a.reply_to ? "/createReply" : "/createForward"), {}, ID);
  else d = await g.post("/me/messages", { subject: a.subject || "", body: { contentType: "Text", content: a.body }, ...who }, ID);
  try {
    if (from) d = { ...d, ...(await g.patch("/me/messages/" + part(d.id), { ...who, ...(a.subject ? { subject: a.subject } : {}), body: above(a.body, d.body) }, ID)) };
    if (files) await files.put(d.id);
  } catch (e) { await g.post("/me/messages/" + part(d.id) + "/move", { destinationId: "deleteditems" }, ID).catch(() => {}); throw e; }
  return { ...d, files: files ? files.said : [] };
}
const SENT_LOST = "Microsoft’s answer was lost, so the mail may have been sent. Look in Sent Items (search_mail with folder “Sent Items”) before sending it again.";
const DRAFT_LOST = "Microsoft’s answer was lost, so the draft may be in Drafts already. Look there (search_mail with folder “Drafts”) before writing it again. Nothing was sent.", NOT_SENT = "Not sent: Microsoft’s answer was lost while the mail was being written, before it was sent. Send it again. (What was begun may be in Drafts; it isn’t needed.)";
/** The same, with what a lost answer means here. */
const ifLost = async (words, run) => { try { return await run(); } catch (e) { if (e instanceof Say && /may have been done/.test(e.message)) throw new Say(words); throw e; } };
const sendDraft = (g, id) => ifLost(SENT_LOST, () => g.post("/me/messages/" + part(id) + "/send", undefined, ID));
/** A mail written and sent in two steps. One that is whole and wasn't taken stays in Drafts, and that is said. */
async function sendNew(g, a) {
  const d = await ifLost(NOT_SENT, () => draftOf(g, a));
  try { await sendDraft(g, d.id); } catch (e) { if (e instanceof Say && e.message !== SENT_LOST) throw new Say("Not sent. " + e.message + " It waits in Drafts: when that is put right, send it with send_draft instead of writing it again. Id: " + d.id); throw e; }
  return d;
}
const toWhom = (a) => [...(a.to || []), ...(a.cc || []), ...(a.bcc || [])].join(", ");
const someone = (a) => { if (![a.to, a.cc, a.bcc].some((l) => l && l.length)) throw new Say("Not done: say whom it goes to, in \"to\"."); };
async function draft(g, a) {
  if (a.reply_to && a.forward_of) throw new Say("Not done: a draft is either a reply or a forward, not both.");
  const d = await ifLost(DRAFT_LOST, () => draftOf(g, a)); return "The draft is in Drafts, not sent. Subject: “" + titled(d.subject) + "”" + ([["to", d.toRecipients], ["cc", d.ccRecipients], ["bcc", d.bccRecipients]].map(([k, l]) => people(l) && ", " + k + " " + people(l)).join("") || ", to nobody yet") + withThem(d.files) + ".\nId: " + d.id + "\nTo send it use send_draft; the person can also change and send it in Outlook.";
}
async function send(g, a) {
  someone(a); let files = [];
  if (a.attachments && a.attachments.length) files = (await sendNew(g, a)).files;
  else await ifLost(SENT_LOST, () => g.post("/me/sendMail", { message: { subject: a.subject, body: { contentType: "Text", content: a.body }, toRecipients: recipients(a.to, "to"), ccRecipients: recipients(a.cc, "cc"), bccRecipients: recipients(a.bcc, "bcc") }, saveToSentItems: true }));
  return "Sent to " + toWhom(a) + ": “" + a.subject + "”" + withThem(files) + ". It is in Sent Items.";
}
// (The mail that is answered or passed on goes along whole, so which one it is stands on the card too, and is checked.)
async function reply(g, a) { someone(a); await one(g, a); const d = await sendNew(g, { ...a, subject: "", reply_to: a.id }); return "The reply was sent to " + toWhom(a) + ": “" + (d.subject || NO_SUBJECT) + "”" + withThem(d.files) + "."; }
async function forward(g, a) { someone(a); await one(g, a); const d = await sendNew(g, { ...a, subject: "", forward_of: a.id }); return "Forwarded to " + toWhom(a) + ": “" + (d.subject || NO_SUBJECT) + "”" + withThem(d.files) + "."; }

// ── BY ITS ID, AND CHECKED ──
/** A mail's words, to hold what was said of them against them: the same whatever the lines, the spaces, the kind of quotes and dashes, and signs nobody sees. */
const wordsOf = (t) => String(t || "").normalize("NFKC").replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "").replace(/[“”„«»]/g, "\"").replace(/[‘’‚`´]/g, "'").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ").trim();
// (A title the same way, since an AI gives one back as it would write it: “Here’s” with a straight apostrophe. Of one the marks for the reading direction don't count either.)
const flat = (s) => wordsOf(String(s || "").replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufe0e\ufe0f]/g, "")).toLowerCase();
// (A Mate reads mail without its sign-in codes: each stands there as these five points, container/gloopy-codes.mjs HIDDEN, and so it is in the subject it gives
// back. They count for one short thing that looks like a code, and for nothing else.)
const CODE = "(?:\\d(?:[ -]?\\d){3,7}|[a-z0-9]{3,4}-[a-z0-9]{3,4}|(?=[a-z]*\\d)[a-z0-9]{5,10})", HID = "•••••";
/** Whether a title that was given is this one: the same words; a long one may have been cut, with "…" at its end, and a sign-in code may be hidden. */
export const sameTitle = (given, real, none = NO_SUBJECT) => {
  const a = flat(given) || flat(none), b = flat(real) || flat(none), cut = /(?:…|\.\.\.)$/.test(a) ? a.replace(/(?:…|\.\.\.)$/, "").trim() : ""; if (a === b || (cut.length >= 12 && b.startsWith(cut))) return true;
  const n = a.split(HID).length - 1; if (!n || n > 5) return false; const like = (t) => t.split(HID).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(CODE);
  return new RegExp("^" + like(a) + "$").test(b) || (cut.length >= 12 && new RegExp("^" + like(cut)).test(b));
};
/** The mail `m`, if it has the subject that was given in `x`. */
const itsSubject = (x, m) => { if (!sameTitle(x.subject, m.subject)) throw new Say("not done: the mail with that id is “" + titled(m.subject) + "”, not “" + String(x.subject).slice(0, 100) + "”"); return m; };
export const checked = async (g, x) => itsSubject(x, await g.get("/me/messages/" + part(x.id), { $select: "id,subject,isDraft,toRecipients,ccRecipients,bccRecipients,categories" }, ID));
/** The same for a tool that is about one mail: its no is a sentence by itself. */
const alone = (m) => m.catch((e) => { if (e instanceof Say && e.message.startsWith("not done")) throw new Say("N" + e.message.slice(1) + "."); throw e; }), one = (g, a) => alone(checked(g, a));
const WHOLE = 1500, START = 1000;
/** Whether these are its words: all of them, or of a long mail its beginning with … after it. */
const itsWords = (said, real) => { const s = wordsOf(said), r = wordsOf(real), b = s.replace(/\s?\.{3}$/, ""); return s === r || (r.length > WHOLE && b !== s && b.length >= START && r.startsWith(b)); };
async function sendIt(g, a) {
  const m = await one(g, a), set = (l) => l.map((x) => String(x.emailAddress.address).toLowerCase()).sort().join(" "), all = [["To", "to", m.toRecipients || []], ["Cc", "cc", m.ccRecipients || []], ["Bcc", "bcc", m.bccRecipients || []]], real = all.flatMap((x) => x[2]);
  if (!m.isDraft) throw new Say("Not done: that mail isn’t a draft, it was sent already.");
  if (!real.length) throw new Say("Not done: the draft goes to nobody yet. Write a new one with \"to\".");
  // (A hidden copy is said as one on the card, and so are its words: the person reads what they let go.)
  if (all.some(([, k, l]) => set(l) !== set(recipients(a[k], k)))) throw new Say("Not done: this is whom the draft goes to, so give exactly them in \"to\", \"cc\" and \"bcc\". " + all.filter((x) => x[2].length).map(([n, , l]) => n + ": " + people(l)).join("; ") + ".");
  const text = ((await g.get("/me/messages/" + part(a.id), { $select: "body" }, TEXT)).body || {}).content || "";
  if (!itsWords(a.body, text)) throw new Say("Not done: those aren’t the draft’s words. " + (!wordsOf(text) ? "It has none: leave \"body\" out." : "Give them in \"body\" as they are" + (wordsOf(text).length > WHOLE ? ", at least the first " + START.toLocaleString("en-US") + " characters and then …" : "") + ":\n" + (text.length > 3000 ? text.trim().slice(0, 2500).replace(/[\uD800-\uDBFF]$/, "") + "…" : text.trim())));
  // (Its files stand on the card too: a draft may have been written without one.)
  const files = await filesOf(g, a.id), given = (a.attachments || []).map((t) => /^(.*?)\s*(?:\(([^()]*)\))?$/.exec(String(t).trim())), left = [...files], fits = given.every((y) => { const i = left.findIndex((f) => flat(f.name) === flat(y[0]) || (flat(f.name) === flat(y[1]) && sameSize(y[2] || "", f.size))); return i >= 0 && left.splice(i, 1); });
  if (!fits || left.length) throw new Say("Not done: " + (files.length ? "these files go with the draft, so give exactly them in \"attachments\": " + files.map((f) => "“" + f.name + " (" + mb(f.size) + ")”").join(", ") + "." : "the draft has no files with it."));
  await sendDraft(g, a.id); return "Sent to " + people(real) + ": “" + (m.subject || NO_SUBJECT) + "”" + withThem(files) + ".";
}
export async function acted(list, done, fn) {
  const r = await each(list, fn), bad = r.map((x, i) => [x, list[i]]).filter(([x]) => x.no), n = list.length - bad.length;
  const words = outcome(n ? done(n) : "", bad.map(([x, m]) => [m.subject, x.no]));
  if (!n) throw new Say(words); return words;
}
export const mails = (n) => n + (n === 1 ? " mail" : " mails");
async function move(g, a) { const f = await folderOf(g, a.folder); return acted(a.mails, (n) => mails(n) + " moved to " + f.name + ".", async (x) => { await checked(g, x); await g.post("/me/messages/" + part(x.id) + "/move", { destinationId: f.at }, ID); }); }
const mark = (g, a) => acted(a.mails, (n) => mails(n) + " marked as " + (a.read ? "read." : "unread."), async (x) => { await checked(g, x); await g.patch("/me/messages/" + part(x.id), { isRead: a.read }, ID); });
const bin = (g, a) => acted(a.mails, (n) => mails(n) + " moved to Deleted Items, where " + (n === 1 ? "it" : "they") + " can be taken back from.", async (x) => { await checked(g, x); await g.post("/me/messages/" + part(x.id) + "/move", { destinationId: "deleteditems" }, ID); });

// ── THE TOOLS ──
export const str = (description, more = {}) => ({ type: "string", description, ...more }), addresses = (description) => ({ type: "array", items: { type: "string" }, maxItems: TO_MAX, description });
export const TZ = str("The person's time zone, like Europe/Lisbon."), THESE = { type: "array", minItems: 1, maxItems: 50, items: { type: "object", properties: { id: str("The mail's id."), subject: str("Its subject, as it was given. It is checked.") }, required: ["id", "subject"] }, description: "The mails." };
const FILES = { type: "array", maxItems: 20, items: { type: "object", properties: { file: str("For a file of their own OneDrive: its exact path, like /Invoices/March.pdf. No link."), size: str("With \"file\" or \"attachment\": its size as it was given to you, like 1.2 MB. Leave it out if you don't know it. It is checked."), name: str("For a text file written here: its name, like list.csv."), text: str("And its text.", { maxLength: 1_000_000 }), mail_id: str("For an attachment of another mail: that mail's id."), attachment: str("And the attachment's name or id.") } }, description: "The files that go with it, 25 MB at most in all. What others shared, or is bigger, goes as a link in the words." };
const BODY = str("The mail's words, as plain text.", { maxLength: BODY_MAX });
export const MAIL = [
  { name: "search_mail", title: "Search mail", read: true, run: search, description: "Looks for mail in Outlook, newest first: by words, who it is from or to, its subject, a folder, unread, attachments and days. With none of the words it lists the Inbox. Gives each mail's subject and id, which the other mail tools take.",
    input: { properties: { query: str("Words in the mail. Outlook's own search words work too, like \"budget OR forecast\"."), from: str("Who sent it: an address or a name."), to: str("Who got it: an address or a name."), subject: str("Words in its subject."), folder: str("Only this folder, like Inbox, Sent Items, Archive or Clients/Acme. Left out: the Inbox, or with words every folder."), unread: { type: "boolean", description: "true: only unread ones. false: only read ones." }, has_attachments: { type: "boolean", description: "true: only ones with attachments." }, after: str("From this day or time on, like 2026-12-01 or 2026-12-01T09:00."), before: str("Before this day or time."), time_zone: TZ, count: { type: "integer", minimum: 1, maximum: 100, description: "How many at most (25 when left out)." } } } },
  { name: "list_mail_folders", title: "List mail folders", read: true, run: folderList, description: "The Outlook mail folders, with how many mails each has and how many are unread.", input: { properties: {} } },
  { name: "read_mail", title: "Read mail", read: true, run: read, description: "One mail in full, as text, with its people and its attachments' names. It stays unread if it was.", input: { properties: { id: str("The mail's id, from search_mail."), subject: str("Its subject, as it was given. It is checked."), time_zone: TZ, from_character: { type: "integer", minimum: 0, maximum: 100_000_000, description: "For a long mail: go on from here." } }, required: ["id", "subject"] } },
  { name: "get_mail_attachment", title: "Get a mail attachment", read: true, run: getAttachment, description: "An attachment of a mail: the words of a Word, Excel, PowerPoint or text file, a picture, or the file itself.", input: { properties: { id: str("The mail's id."), subject: str("The subject of that mail, as it was given. It is checked."), attachment: str("The attachment's name or id, from read_mail."), as_file: { type: "boolean", description: "true: the file itself, to keep or send on." }, from_character: { type: "integer", minimum: 0, maximum: 100_000_000, description: "For a long file: go on from here." } }, required: ["id", "subject", "attachment"] } },
  { name: "draft_mail", title: "Write a draft", run: draft, description: "Writes a mail and leaves it in Drafts. Nothing is sent. Also a draft that answers a mail (reply_to) or passes one on (forward_of).", input: { properties: { to: addresses("Whom it is for, as email addresses."), cc: addresses("Cc."), bcc: addresses("Bcc."), subject: str("Its subject. A reply or a forward has one already.", { maxLength: 255 }), body: BODY, reply_to: str("The id of the mail it answers."), forward_of: str("The id of the mail it passes on."), attachments: FILES }, required: ["body"] } },
  { name: "send_draft", title: "Send a draft", run: sendIt, description: "Sends a draft that is in Drafts, as it is there now. What is given is what the person is shown before it goes, so it has to be exactly what is in the draft (read_mail says it).", input: { properties: { id: str("The draft's id."), subject: str("Its subject. It is checked."), to: addresses("Whom it goes to, without Cc and Bcc. It is checked."), cc: addresses("Who is in Cc, when somebody is. It is checked."), bcc: addresses("Who is in Bcc, when somebody is. It is checked."), body: str("Its words, as they are in the draft, with the mail below them when it is an answer. They are checked. When they are longer than 1,500 characters, at least the first 1,000 and then … are enough. Left out only when it has no words.", { maxLength: BODY_MAX }), attachments: { type: "array", maxItems: 50, items: { type: "string" }, description: "When files go with it: each one's name and size, like March.pdf (1.2 MB). It is checked." } }, required: ["id", "subject", "to"] } },
  { name: "send_mail", title: "Send mail", run: send, description: "Sends a new mail from the person's Outlook.", input: { properties: { to: addresses("Whom it goes to, as email addresses."), cc: addresses("Cc."), bcc: addresses("Bcc."), subject: str("Its subject.", { maxLength: 255 }), body: BODY, attachments: FILES }, required: ["to", "subject", "body"] } },
  { name: "reply_to_mail", title: "Reply to mail", run: reply, description: "Answers a mail, with the mail it answers below. It goes to exactly the people given: for a reply to all, give everybody.", input: { properties: { id: str("The id of the mail it answers."), subject: str("The subject of that mail, as it was given. It is checked."), to: addresses("Whom the reply goes to, as email addresses: usually who sent the mail."), cc: addresses("Cc."), body: BODY, attachments: FILES }, required: ["id", "subject", "to", "body"] } },
  { name: "forward_mail", title: "Forward and send mail", run: forward, description: "Passes a mail on, with its own attachments.", input: { properties: { id: str("The id of the mail."), subject: str("The subject of that mail, as it was given. It is checked."), to: addresses("Whom it goes to, as email addresses."), cc: addresses("Cc."), body: str("What to write above it.", { maxLength: BODY_MAX }), attachments: { ...FILES, description: "More files to go with it, 25 MB at most with its own." } }, required: ["id", "subject", "to", "body"] } },
  { name: "move_mail", title: "Move mail", run: move, description: "Moves mails to another folder.", input: { properties: { mails: THESE, folder: str("The folder, like Archive or Clients/Acme.") }, required: ["mails", "folder"] } },
  { name: "mark_mail", title: "Mark mail as read or unread", run: mark, description: "Marks mails as read or unread.", input: { properties: { mails: THESE, read: { type: "boolean", description: "true: read. false: unread." } }, required: ["mails", "read"] } },
  { name: "delete_mail", title: "Delete mail", del: true, run: bin, description: "Moves mails to Deleted Items, where they can be taken back from.", input: { properties: { mails: THESE }, required: ["mails"] } },
];
