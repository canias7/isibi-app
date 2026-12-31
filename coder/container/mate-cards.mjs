// THE WORDS OF MATE'S CARDS (2026-12-28): one question for one step, in the person's own terms ("Upload this file?", "Make an account for
// you?"), with what the app knows for certain: the site, the file, what the form on the page holds. A line that would be a guess is left out.
// Nothing of it is the AI's: what a page says is cut short here, and drawn as plain text by the page (public/gloopy-here.js, mateAskCard).
//
// A CARD is { kind, title, at, lines, body, yes, no }: `at` the grey line (where), `body` what is written or sent. (A file's own: writeCard.)
const one = (t, n) => { const s = String(t == null ? "" : t).replace(/[\p{Cf}\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const text = (t, n) => { const s = String(t == null ? "" : t).replace(/[^\P{Cc}\n]|\p{Cf}/gu, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const card = (kind, c) => Object.fromEntries(Object.entries({ kind, ...c, at: one(c.at, 160), lines: (c.lines || []).map((l) => one(l, 300)).filter(Boolean).slice(0, 6), yes: c.yes || "Allow" }).filter(([, v]) => v && v.length !== 0));
const label = (f) => one(f && f.label, 60).replace(/\s*[:：*]+$/, "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A file's size in a few words: "240 KB", "1.4 MB". */
export function sizeWords(n) {
  const b = Number(n) || 0;
  return b <= 0 ? "" : b < 1000 ? b + " bytes" : b < 999_500 ? Math.max(1, Math.round(b / 1000)) + " KB" : (b / 1e6).toFixed(b < 9.95e6 ? 1 : 0).replace(/\.0$/, "") + " MB";
}
const fileWords = (f) => one(f.name, 120) + (sizeWords(f.size) ? ", " + sizeWords(f.size) : "");
/** `has`: the person's details in the file; `form`: those the form beside it holds. */
export const uploadCard = ({ site, file, button = "", has = [], form = [] }) => card("upload", { title: "Upload this file?", at: "To " + (site || "this site"), lines: [fileWords(file), has.length ? "It has your " + and(has) + " in it." : "", form.length ? "The form also gives them your " + and(form) + "." : "", button ? "Then I press “" + one(button, 60) + "”." : ""], no: "Don’t send it" });
export const downloadCard = ({ site, file }) => card("download", { title: "Download this file?", at: site ? "From " + site : "", lines: [fileWords(file)], no: "Don’t download it" });
const ownWho = (who) => (who && who !== "Mate" ? one(who, 60) : "your Mate");
/**
 * `isNew`: true only when the file is surely not there yet. `change` (2026-12-31): the file's own lines, as a Coder chat's card has them
 * (coder-agent.mjs changeLines), so both show the same card; with it, `fresh` (a new file) and `own` (whose folder it goes in).
 */
export const writeCard = ({ path, isNew = null, folder = false, who = "", change = null }) => { const w = ownWho(who); return card("write", { title: "Write this file?", at: cut(path), lines: [isNew === true && folder ? "A new file in " + w + "’s folder." : isNew === false ? "It replaces the file that is there now." : ""], no: "Don’t write it", ...(change ? { change, fresh: isNew === true, own: folder ? w : "" } : {}) }); };
/** (`change` and `own` as writeCard's: what goes in red and what comes in green, as Coder's card has it. `lines` is for a page from before it.) */
export const editCard = ({ path, from, to, all = false, folder = false, who = "", change = null }) => card("edit", { title: "Edit this file?", at: cut(path), lines: [editWords(from, to, all)], no: "Don’t edit it", ...(change ? { change, own: folder ? ownWho(who) : "" } : {}) });
const cut = (p) => { const s = one(p, 400); return s.length > 90 ? "…" + s.slice(-89) : s; };

/**
 * The same for a file a COMMAND writes or changes (2026-12-28, mate-commands.mjs filesMade): its name, where it comes from, and what else the
 * command runs. The command itself is `command`: behind "Show the command" on the page.
 */
export function commandCard({ files = [], total = files.length, others = [], command = "", who = "" }) {
  const f = files[0], edit = files.length > 0 && files.every((x) => x.edit), w = ownWho(who), sites = [...new Set(files.map((x) => x.from).filter(Boolean))];
  const lines = !f ? ["I can’t say here which file: it is worked out as the command runs."] : [
    ...(files.length > 1 ? files.map((x) => cut(x.path)) : []), total > files.length ? "And " + (total - files.length) + " more." : "",
    sites.length ? (files.length > 1 ? "From " : "It comes from ") + sites.join(" and ") + "." : files.length === 1 && f.copy ? "Made from " + cut(f.copy) + "." : "",
    files.length > 1 || edit ? "" : f.adds ? "It adds to what is in the file." : f.isNew === true && f.folder ? "A new file in " + w + "’s folder." : f.isNew === false ? "It replaces the file that is there now." : ""];
  const many = files.length > 1;
  return { ...card(edit ? "edit" : "write", { title: (edit ? "Edit " : "Write ") + (many ? "these files?" : f ? "this file?" : "a file with a command?"), at: many || !f ? "" : cut(f.path), lines: [...lines.filter(Boolean).slice(0, 5), others.length ? "The command also runs " + and(others.map((x) => one(x, 30))) + "." : ""], no: edit ? "Don’t edit " + (many ? "them" : "it") : "Don’t write " + (many ? "them" : "it") }), command: text(command, 1500) };
}

/** What a change does, by its own two texts: 'Adds “Sunscreen”.', 'Takes out “x”.', 'Changes “a” to “b”.' */
export function editWords(from, to, all = false) {
  const a = String(from ?? ""), b = String(to ?? ""), q = (t) => "“" + one(t, 80) + "”", end = all ? " everywhere in it." : ".";
  if (!a.trim() && !b.trim()) return "";
  // (Whole words: what is the same at both ends is left out.)
  const wa = a.match(/\s+|[^\s]+/g) || [], wb = b.match(/\s+|[^\s]+/g) || [];
  let i = 0, j = 0;
  while (i < wa.length && i < wb.length && wa[i] === wb[i]) i++;
  while (j < wa.length - i && j < wb.length - i && wa[wa.length - 1 - j] === wb[wb.length - 1 - j]) j++;
  let x = wa.slice(i, wa.length - j).join("").trim(), y = wb.slice(i, wb.length - j).join("").trim();
  // (A number or a very short word says nothing alone: with the word beside it, “2 eggs” to “3 eggs”. 2026-12-28.)
  if (x && y && Math.max(x.length, y.length) < 4) { const w = (l) => (l.join("").match(/\S+/g) || []), after = w(wa.slice(wa.length - j))[0], before = w(wa.slice(0, i)).pop(); if (after) { x += " " + after; y += " " + after; } else if (before) { x = before + " " + x; y = before + " " + y; } }
  if (!x && !y) return "Changes only its spaces or empty lines.";
  if (!x) return "Adds " + q(y) + end;
  if (!y) return "Takes out " + q(x) + end;
  return "Changes " + q(x) + " to " + q(y) + end;
}

export const codeCard = ({ site }) => card("codes", { title: "Get the code from your email?", at: "For " + site, lines: ["I’ll look only for the code this site just sent you."], yes: "Use the code", no: "I’ll type it" });
export const passwordCard = ({ site, username }) => card("password", { title: "Change your password?", at: "On " + site + (username ? ", for " + one(username, 80) : ""), lines: ["I’ll make a strong new one and save it for you. The old one stops working."], no: "I’ll type it" });

/** What a form gives, by its fields' names: "Your name, phone number and home address." */
const DETAILS = [
  ["name", /\b(?:first|last|full|given|family|your|middle)?\s*name\b|\bsurname\b/i, /\b(?:user|company|business|file|card|pet|event|project|domain|nick)\s*-?name\b/i], ["email", /\be-?mail\b/i], ["phone number", /\b(?:phone|mobile|telephone|cell)\b/i],
  ["address", /\b(?:address|street|postcode|post code|postal|zip|city|town)\b/i, /\b(?:e-?mail|ip|web)\s*address\b/i], ["date of birth", /\b(?:date of birth|birth ?date|birthday|dob)\b/i], ["ID number", /\b(?:passport|licen[cs]e|social security|ssn|national id|tax (?:id|number)|id number)\b/i], ["company", /\b(?:company|employer|organi[sz]ation)\b/i],
];
const and = (l) => (l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);
export function detailsIn(fields) {
  const got = new Set();
  for (const f of Array.isArray(fields) ? fields : []) { if (!f || !String(f.value || "").trim()) continue; const l = label(f); for (const [w, re, not] of DETAILS) if (re.test(l) && !(not && not.test(l))) got.add(w); }
  return DETAILS.map((d) => d[0]).filter((w) => got.has(w));
}

/** "Move Harbor loop to trash", "Move to bin", "Send to trash". */
const TRASH = /^(?:move|send|put)\b\s*(.*?)\s*\b(?:in)?to\s+(?:the\s+)?(?:trash|(?:recycle\s+|recycling\s+)?bin)$/i;
/** Something the person has with a site, which a button there cancels, ends or removes. */
const HELD = /\b(order|booking|reservation|appointment|subscription|membership|trial|plan|ticket|trip|flight|delivery|pickup|return|registration|event|meeting|request)\b/i, NUMBER = /(?:\b(?:order|booking|reservation|confirmation|reference|ref|ticket|subscription)\b\s*(?:number|no\.?|id|code)?\s*[:#]?\s*#?|#)([A-Z0-9][A-Z0-9-]{2,24})\b/gi;
/**
 * The card for cancelling an order, a booking or the like, for unsubscribing and for deleting something (2026-12-28): what, on which site, and
 * that it can't be undone only when that is known. Null when the page doesn't say what the button is for (the plain card then).
 */
function cancelCard(about, { site, whose, forever }) {
  const el = about.element || {}, name = one(el.name, 80), said = [name, el.heading, about.heading, el.nearHeading, el.near, about.title].map((x) => one(x, 300)), act = [name, said[1], said[2]].join(" · ");
  const bin = TRASH.exec(name), verb = bin ? "Move" : /\bunsubscribe\b/i.test(act) ? "Unsubscribe" : /\bcancel/i.test(act) ? "Cancel" : /\b(?:delete|discard)/i.test(act) ? "Delete" : /\bremove/i.test(act) ? "Remove" : "";
  if (!verb) return null;
  // (To a trash it can come back from: said so, never that it is for good unless that is known.)
  const own1 = [el.nearHeading, el.heading].map((x) => one(x, 80)).find((x) => x && !/\b(?:trash|bin|sure|delete|remove)\b/i.test(x)) || "";
  if (bin) { const w = (bin[1] || "").replace(/^(?:this|the|my|your|it|selected)\b\s*/i, "").trim(); return card("delete", { title: w ? "Move “" + w + "” to the trash?" : "Move this to the trash?", at: "On " + whose, lines: [w ? "" : own1, forever ? "This can’t be undone." : ""], yes: "Move it", no: "Don’t move it" }); }
  // (Its own name stays as it is written: "Delete Hill climb".)
  const called = /^(?:delete|remove|discard)\s+(?:(?:this|the|my|your)\s+)?((?!(?:this|the|my|your)\s)\S+\s.{1,60})$/i.exec(name);
  if (called && /[\p{Lu}\d]/u.test(called[1]) && ["Delete", "Remove"].includes(verb) && !HELD.test(called[1])) return card("delete", { title: verb + " “" + called[1].replace(/\s+forever$/i, "") + "”?", at: "On " + whose, lines: [forever ? "This can’t be undone." : ""], yes: verb, no: verb === "Delete" ? "Don’t delete" : "Don’t remove" });
  // (The nearest words first: the button's, the box around it, its row, then the page's title.)
  const noun = verb === "Unsubscribe" ? "" : (said.map((x) => HELD.exec(x)).find(Boolean) || [])[1] || "";
  const named = /^(?:delete|remove|discard)\s+(?:this\s+|the\s+|my\s+|your\s+)?([\p{L}][\p{L}\s-]{1,30})$/iu.exec(name), thing = verb === "Cancel" ? noun : named ? named[1].trim() : "";
  if (verb === "Cancel" && !noun) return null;
  let id = ""; for (const x of said) { for (const m of x.matchAll(NUMBER)) if (/\d/.test(m[1])) { id = m[1]; break; } if (id) break; }
  const own = [el.nearHeading, el.heading, about.heading].map((x) => one(x, 120)).find((x) => x && !(id && x.includes(id)) && !/\b(?:cancel|unsubscribe|delete|remove|sure|orders|bookings|details)\b/i.test(x)) || "";
  const a = cap(thing.toLowerCase() || noun.toLowerCase() || "it"), line = id ? cap(noun.toLowerCase() || thing.toLowerCase() || "number") + " " + id + (own ? ": " + own : "") + "." : own ? own + (/[.!?]$/.test(own) ? "" : ".") : "";
  return card("delete", { title: verb + (verb === "Unsubscribe" ? "?" : (/[^s]s$/i.test(a) ? " these" : " this") + (a === "It" ? "?" : " " + a.toLowerCase() + "?")), at: "On " + whose, lines: [line, forever ? "This can’t be undone." : ""], yes: verb === "Cancel" ? "Cancel " + noun.toLowerCase() : verb, no: verb === "Cancel" ? "Don’t cancel" : verb === "Unsubscribe" ? "Don’t unsubscribe" : verb === "Delete" ? "Don’t delete" : "Don’t remove" });
}

const TERMS = /\b(?:terms|conditions|privacy policy|user agreement|terms of (?:use|service))\b/i, NEWS = /\b(?:newsletter|marketing|offers|updates|promotion\w*|news)\b/i;
const chosen = (f) => f && (f.kind === "checkbox" || f.kind === "radio" || f.value === "chosen") && f.value === "chosen";

/**
 * The card for a step on a site, by the row it falls under, or null (the plain card then). `about`: the page as the browser describes it;
 * `who`: the login used there in this job, when known; `forever`: the check says it can't come back.
 */
export function siteCard(kind, { about = {}, site = "", who = "", forever = false } = {}) {
  if (!site) return null;
  const el = (about && about.element) || {}, fields = (Array.isArray(about && about.fields) ? about.fields : []).filter((f) => f && typeof f === "object"), full = fields.filter((f) => String(f.value || "").trim());
  const words = [el.name, el.heading, about.heading].map((x) => one(x, 120)).join(" · "), at = "On " + site, whose = who ? site + ", " + one(who, 80) : site;
  const passwords = (Array.isArray(el.passwords) && el.passwords.length > 0) || fields.some((f) => f.kind === "password");
  if (kind === "post") {
    const long = full.filter((f) => f.kind === "textarea" || f.kind === "editable").sort((a, b) => String(b.value).length - String(a.value).length)[0] || full.filter((f) => /\b(?:review|comment|reply|post|message|caption)\b/i.test(label(f)) && !/\btitle\b/i.test(label(f)) && f.value !== "chosen")[0];
    // (Stars only from a field that says so: "5 stars" chosen, or "Rating: 4".)
    let stars = 0;
    for (const f of full) { const l = label(f), m = chosen(f) ? /\b([1-5])\s*(?:out of 5\s*)?stars?\b/i.exec(l) : /\b(?:rating|stars?)\b/i.test(l) ? /^([1-5])(?:\s*(?:\/\s*5|stars?|out of 5))?$/i.exec(String(f.value).trim()) : null; if (m) stars = Number(m[1]); }
    const noun = /\breview/i.test(words) || (long && /\breview/i.test(label(long))) ? "review" : /\breply/i.test(words) ? "reply" : /\bcomment/i.test(words) || (long && /\bcomment/i.test(label(long))) ? "comment" : "";
    if (!long && !noun) return null;
    return card(kind, { title: "Post this" + (noun ? " " + noun : "") + "?", at: at + (who ? ", as " + one(who, 80) : "") + ". " + (noun === "review" ? "Anyone" : "Other people") + " can see it.", body: ((stars ? "★".repeat(stars) + "☆".repeat(5 - stars) + "\n" : "") + (long ? text(long.value, 5000) : "")).trim(), no: "Don’t post" });
  }
  if (kind === "delete") return cancelCard(about, { site, whose, forever });
  if (kind === "close") return card(kind, { title: "Close this account?", at: whose, lines: ["The whole account goes." + (forever ? " This can’t be undone." : "")], no: "Don’t close it" });
  if (kind === "signup") {
    const mail = full.find((f) => (f.kind === "email" || /\be-?mail\b/i.test(label(f))) && EMAIL.test(String(f.value).trim()));
    const terms = full.some((f) => chosen(f) && TERMS.test(label(f))), news = full.some((f) => chosen(f) && NEWS.test(label(f)) && !TERMS.test(label(f)));
    // (A cookie notice is no sign-up, and what looks like neither gets the plain card, which says what the button is. Live, 2026-12-28.)
    if (!passwords && !mail && !news && /\b(?:cookies?|consent|privacy (?:notice|settings|choices))\b/i.test(words + " " + one(el.near, 300))) return card(kind, { title: "Accept this site’s cookies?", at: site, no: "Don’t accept" });
    if (!passwords && !mail && !full.some((f) => TERMS.test(label(f)) || NEWS.test(label(f))) && !fields.some((f) => /terms|offers|newsletter/i.test(label(f))) && !/\b(?:sign|join|subscri\w*|regist\w*|enrol\w*|account|member\w*|newsletter|trial|terms)\b/i.test(words + " " + one(about.title, 200))) return null;
    return card(kind, { title: passwords ? "Make an account for you?" : "Sign up for this?", at: site + (mail ? ", with " + one(mail.value, 80) : ""), lines: [terms && news ? "You accept their terms, and they’ll send you emails." : terms ? "You accept their terms." : news ? "They’ll send you emails." : ""], no: "Don’t sign up" });
  }
  // A security setting that is no password (a recovery email, two-step sign-in) reads as a setting does (live test, 2026-12-28); a password has its own card.
  if (kind === "account" || (kind === "security" && !passwords)) {
    const box = ["checkbox", "switch"].includes(el.role) || el.type === "checkbox", moved = fields.filter((f) => typeof f.was === "string" || f.blank === true), most = kind === "security" ? 5 : 6, changed = moved.slice(0, moved.length > most ? most - 1 : most).map((f) => label(f) + ": from " + (one(f.was || "", 60) || "empty") + " to " + (f.kind === "checkbox" ? (f.value ? "On" : "Off") : one(f.value, 60) || "empty") + ".").concat(moved.length > most ? ["And " + (moved.length - most + 1) + " more."] : []);
    const lines = box && typeof el.on === "boolean" && el.name ? [one(el.name, 80) + ": from " + (el.on ? "On to Off." : "Off to On.")] : changed;
    // (One that was empty has no "from": what it is now is said, never left out.)
    if (kind === "security") { const now = full.filter((f) => f.kind !== "checkbox" && f.kind !== "radio").slice(0, 4).map((f) => label(f) + ": " + one(f.value, 80) + "."), l = lines.length ? lines : now.length ? now : el.name ? ["The button “" + one(el.name, 80) + "”."] : []; return l.length ? card("account", { title: lines.length > 1 ? "Change these settings?" : "Change this setting?", at: whose, lines: [...l, "This changes how you sign in."], no: "Don’t change it" }) : null; }
    return lines.length ? card(kind, { title: lines.length > 1 ? "Change these settings?" : "Change this setting?", at: whose, lines, no: "Don’t change it" }) : null;
  }
  if (kind === "share") {
    const d = detailsIn(full);
    return d.length ? card(kind, { title: "Share your details?", at: "With " + site, lines: [cap("your " + and(d)) + "."], no: "Don’t share" }) : null;
  }
  return null;
}

/** A page of the Mate's that others can see, or that goes (`act`: public, change, private, delete): its card, and `step`, the same in one line. */
export function pageCard({ act, title, force = false, edits = 0, n = 1, where = "", rows = [], open = false, text = "" }) {
  const at = "“" + (one(title, 100) || "Page") + "”", more = [force ? "It replaces any newer version." : "", edits ? "It also makes " + edits + " change" + (edits === 1 ? "" : "s") + " to its file." : ""];
  if (act === "delete") return { step: "Delete the page " + at, card: card("page", { title: "Delete this page?", at, lines: ["Its link stops working for everyone. You can’t get it back."], yes: "Delete", no: "Don’t delete" }) };
  if (act === "public") return { step: "Make the page " + at + " public", card: card("page", { title: "Make this page public?", at, lines: ["Anyone with the link can open it.", ...more], no: "Keep it private" }) };
  if (act === "change") return { step: "Change the public page " + at, card: card("page", { title: "Change this public page?", at, lines: ["Anyone with the link will see the change.", ...more], no: "Don’t change it" }) };
  // (A page's files, pictures and saved data: they named the page by its id and a folder by this computer's path. 2026-12-28.)
  const some = (k, w) => (k === 1 ? "a " + w : k + " " + w + "s");
  if (act === "save") return { step: "Save " + some(n, "file") + " of the page " + at, card: card("page", { title: n === 1 ? "Save this page’s file?" : "Save this page’s files?", at, lines: [(n === 1 ? "A copy goes" : n + " copies go") + " into " + (where ? "the folder " + one(where, 120) : "its folder") + "."], no: "Don’t save " + (n === 1 ? "it" : "them") }) };
  if (act === "unfile") return { step: "Remove a file from the page " + at, card: card("page", { title: "Remove this file from the page?", at, lines: ["You can’t get it back."], yes: "Remove", no: "Keep it" }) };
  if (act === "copy") return { step: "Copy " + some(n, "file") + " into the page " + at, card: card("page", { title: n === 1 ? "Add this file to the page?" : "Add these files to the page?", at, lines: [n === 1 ? "It comes from another of your pages." : n + " files come from another of your pages."], no: "Don’t add " + (n === 1 ? "it" : "them") }) };
  if (act === "reply") return { step: "Answer a comment on the page " + at, card: card("page", { title: "Answer this comment?", at, lines: [text ? "“" + one(text, 240) + "”" : "", open ? "Anyone with the link can read it." : "People you share the page with can read it."], no: "Don’t answer" }) };
  if (act === "resolve" || act === "reopen") return { step: (act === "resolve" ? "Close" : "Open") + " a comment on the page " + at + (act === "resolve" ? "" : " again"), card: card("page", { title: act === "resolve" ? "Close this comment?" : "Open this comment again?", at, no: act === "resolve" ? "Keep it open" : "Keep it closed" }) };
  if (act === "upload") return { step: "Add " + some(n, "file") + " to the page " + at, card: card("page", { title: n === 1 ? "Add this file to the page?" : "Add these files to the page?", at, lines: rows.length > 5 ? [...rows.slice(0, 4), "And " + (rows.length - 4) + " more."] : rows, no: "Don’t add " + (n === 1 ? "it" : "them") }) };
  if (act === "data") { const l = rows.slice(0, 4).map((r) => one(r, 120)); return { step: "Change what the page " + at + " keeps", card: card("page", { title: "Change what this page keeps?", at, lines: [...l, ...(rows.length > l.length ? ["And " + (rows.length - l.length) + " more."] : []), "Everyone who can open the page sees it."], no: "Don’t change it" }) }; }
  return { step: "Publish the page " + at, card: card("page", { title: "Publish this page?", at, lines: ["Only you can open it.", ...more], no: "Don’t publish it" }) };
}
/** The app's own words with this Mate's name where they say Mate: never in quotes (somebody's own words), nor "a Mate", "your Mate", "Mate settings", nor who
 * handed it its work: that is another Mate's own name, and the first one is called Mate. */
export const asCalled = (t, name) => String(t ?? "").replace(/^Handed over by .*|“[^”]*”|"[^"\n]*"|`[^`]*`|(\b(?:an?|your|this|that|the|other|another|which|no|new|first|main|each|every|one)\s+)?\bMate\b(?!\s+settings\b)/gi, (x, a) => (x === "Mate" && !a ? name : x));
