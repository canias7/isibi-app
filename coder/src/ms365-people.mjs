// OUTLOOK'S CONTACTS AND MICROSOFT TO DO (2026-12-31). Need Contacts.ReadWrite and Tasks.ReadWrite. Microsoft doesn't say that a deleted contact
// or task can be taken back, so it counts as gone, and the answer gives what was in it (2027-01-01). What is changed is given by its id and by
// its name, which is checked, so the card says what it is about.
import { Say } from "./own-words.mjs";
import { part, each } from "./ms365-graph.mjs";
import { recipients, sameTitle } from "./ms365-mail.mjs";
import { plainOf, asHtml } from "./ms365-mail-more.mjs";
import { zoneOf, when, said, saidDay, dueDay, wall, dayOf, msOf, graphZone } from "./ms365-time.mjs";

// ── CONTACTS ──
const KEEP = { headers: { prefer: "IdType=\"ImmutableId\"" } }, FIELDS = "id,displayName,givenName,surname,companyName,jobTitle,emailAddresses,mobilePhone,businessPhones,homePhones,personalNotes", ALL_MAX = 3000;
const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
async function everybody(g) {
  const main = await g.list("/me/contacts", { $top: 500, $select: FIELDS }, ALL_MAX, KEEP), out = [...main.items]; let more = main.more;
  const dirs = (await g.list("/me/contactFolders", { $top: 50, $select: "id,displayName" }, 50)).items;
  for (const d of dirs) { const r = await g.list("/me/contactFolders/" + part(d.id) + "/contacts", { $top: 500, $select: FIELDS }, ALL_MAX - Math.min(ALL_MAX - 1, out.length), KEEP); out.push(...r.items.filter((x) => !out.some((y) => y.id === x.id))); more = more || r.more; }
  return { all: out, more };
}
const cutTo = (t, n) => (t.length > n ? t.slice(0, n).replace(/[\uD800-\uDBFF]$/, "") + "…" : t);
const nameOf = (c) => c.displayName || [c.givenName, c.surname].filter(Boolean).join(" ") || c.companyName || ((c.emailAddresses || [])[0] || {}).address || "(no name)";
/** A contact in words: its name, addresses, numbers and notes (`full`: that much of them). */
const contactSaid = (c, full = 300) => { const ph = [...(c.mobilePhone ? ["mobile " + c.mobilePhone] : []), ...(c.businessPhones || []).map((p) => "work " + p), ...(c.homePhones || []).map((p) => "home " + p)], mail = (c.emailAddresses || []).map((e) => e.address).filter(Boolean); return nameOf(c) + ([c.jobTitle, c.companyName].filter(Boolean).length ? " (" + [c.jobTitle, c.companyName].filter(Boolean).join(", ") + ")" : "") + "\n   " + ([...mail, ...ph].join(", ") || "no address or number") + (c.personalNotes ? "\n   Notes: " + cutTo(String(c.personalNotes).replace(/\s+/g, " ").trim(), full) : "") + "\n   id: " + c.id; };
async function search(g, a) {
  const { all, more } = await everybody(g), words = plain(a.query).split(/\s+/).filter(Boolean), digits = String(a.query || "").replace(/\D/g, ""), max = a.count || 25;
  const hit = all.filter((c) => { const t = plain([c.displayName, c.givenName, c.surname, c.companyName, c.jobTitle, c.personalNotes, ...(c.emailAddresses || []).flatMap((e) => [e.name, e.address])].join("\n")); return words.every((w) => t.includes(w)) || (digits.length >= 5 && [c.mobilePhone, ...(c.businessPhones || []), ...(c.homePhones || [])].some((p) => String(p || "").replace(/\D/g, "").includes(digits))); }).sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
  if (!hit.length) return (words.length ? "No contact found for “" + a.query + "”" : "There are no contacts") + (more ? " among the first " + ALL_MAX : "") + ". Somebody they wrote with may be found with search_mail.";
  return hit.length + (hit.length === 1 ? " contact" : " contacts") + (hit.length > max ? ", the first " + max + ":" : ":") + "\n\n" + hit.slice(0, max).map((c, i) => (i + 1) + ". " + contactSaid(c)).join("\n");
}
/** What was given of a contact, as Graph has it. */
function card(a) {
  const out = {}, put = (k, v) => { if (v !== undefined && v !== null) out[k] = v; }; put("givenName", a.first_name); put("surname", a.last_name); put("companyName", a.company); put("jobTitle", a.job_title); put("mobilePhone", a.mobile); put("personalNotes", a.notes);
  if (a.work_phone !== undefined && a.work_phone !== null) out.businessPhones = a.work_phone ? [a.work_phone] : []; if (a.home_phone !== undefined && a.home_phone !== null) out.homePhones = a.home_phone ? [a.home_phone] : []; if (a.emails) out.emailAddresses = recipients(a.emails, "emails").map((x) => ({ address: x.emailAddress.address, name: x.emailAddress.name || [a.first_name, a.last_name].filter(Boolean).join(" ") || x.emailAddress.address })); return out;
}
async function add(g, a) {
  const c = card(a); if (!c.givenName && !c.surname && !c.companyName) throw new Say("Not done: say the contact’s name, or the company’s."); c.displayName = [c.givenName, c.surname].filter(Boolean).join(" ") || c.companyName;
  const r = await g.post("/me/contacts", c, KEEP); return "Added to the contacts:\n" + contactSaid({ ...c, ...r });
}
/** Whether an address was given with a name of its own: "Ana <ana@example.com>". */
const named = (list, address) => list.some((x) => /<[^<>]+>\s*$/.test(x) && x.toLowerCase().includes(address.toLowerCase()) && !/^\s*</.test(x));
/** A number that is given takes the place of the first; the others that are there stay. An empty one takes them away. */
const numbers = (now, had) => (now.length ? [...now, ...(had || []).slice(1).filter((x) => x && !now.includes(x))] : now);
async function change(g, a) {
  const old = await g.get("/me/contacts/" + part(a.id), { $select: FIELDS }, KEEP), c = card(a); if (!sameTitle(a.name, nameOf(old), "(no name)")) throw new Say("Not done: the contact with that id is “" + nameOf(old) + "”, not “" + String(a.name).slice(0, 100) + "”."); if (!Object.keys(c).length) throw new Say("Not done: say what is to change.");
  // (The name that is shown follows the two it is made of.)
  if (c.givenName !== undefined || c.surname !== undefined) c.displayName = [c.givenName ?? old.givenName, c.surname ?? old.surname].filter(Boolean).join(" ") || nameOf(old);
  // (Unsaid, Outlook may put a name of its own making in place of the one that is shown.)
  else if (old.displayName) c.displayName = old.displayName;
  if (c.businessPhones) c.businessPhones = numbers(c.businessPhones, old.businessPhones); if (c.homePhones) c.homePhones = numbers(c.homePhones, old.homePhones);
  if (c.emailAddresses) c.emailAddresses = c.emailAddresses.map((e) => { const had = (old.emailAddresses || []).find((x) => x.name && String(x.address).toLowerCase() === e.address.toLowerCase()); return had && !named(a.emails, e.address) ? { ...e, name: had.name } : e; });
  const r = await g.patch("/me/contacts/" + part(a.id), c, KEEP); return "Changed:\n" + contactSaid({ ...old, ...c, ...r });
}

const PLACES = { homeAddress: "Home address", businessAddress: "Work address", otherAddress: "Other address" }, REST = { birthday: "Birthday", nickName: "Nickname", title: "Title", middleName: "Middle name", generation: "Generation", department: "Department", officeLocation: "Office", profession: "Profession", manager: "Manager", assistantName: "Assistant", spouseName: "Partner", children: "Children", imAddresses: "Chat", businessHomePage: "Website", categories: "Categories" };
/** What else Outlook keeps of somebody: said only when it goes. */
const restSaid = (c) => [...Object.entries(PLACES).map(([k, n]) => [n, c[k] && [c[k].street, c[k].postalCode, c[k].city, c[k].state, c[k].countryOrRegion].filter(Boolean).join(", ")]), ...Object.entries(REST).map(([k, n]) => [n, k === "birthday" ? String(c[k] || "").slice(0, 10) : [].concat(c[k] || []).join(", ")])].filter(([, v]) => v).map(([n, v]) => "\n   " + n + ": " + String(v).replace(/\s+/g, " ").trim()).join("");
async function remove(g, a) {
  const c = await g.get("/me/contacts/" + part(a.id), null, KEEP); if (!sameTitle(a.name, nameOf(c), "(no name)")) throw new Say("Not done: the contact with that id is “" + nameOf(c) + "”, not “" + String(a.name).slice(0, 100) + "”.");
  await g.del("/me/contacts/" + part(a.id)); return "Deleted from the contacts. It can’t be taken back from here; it may still be in Outlook’s Deleted Items. This is what was in it:\n" + contactSaid(c, 30_000).replace(/\n {3}id: .*$/, "") + restSaid(c);
}

// ── TO DO ──
const lists = async (g) => (await g.list("/me/todo/lists", { $top: 100 }, 300)).items;
async function listOf(g, name) {
  const all = await lists(g), low = String(name || "").trim().toLowerCase(), hit = low ? all.filter((l) => String(l.displayName).toLowerCase() === low) : all.filter((l) => l.wellknownListName === "defaultList");
  if (hit.length !== 1) throw new Say("Not done: there " + (hit.length ? "are several lists" : "is no list") + " called “" + String(name || "Tasks").slice(0, 80) + "” in To Do. There are: " + all.map((l) => "“" + l.displayName + "”").join(", ") + "."); return hit[0];
}
/** A task's notes as text. (To Do takes them as HTML only, and mostly gives them as text.) */
const notesOf = (t) => { const b = t.body || {}, c = String(b.content || ""); return (/^html$/i.test(b.contentType || "") ? plainOf(c) : c).trim(); };
/** A day alone, "2026-12-28". */
const dayOnly = (s, what, more = "") => { const d = when(s, "UTC", what); if (!d.day) throw new Say("Not done: \"" + what + "\" is only a day, like 2026-12-28." + more); return dayOf(d.ms, "UTC"); };
const taskSaid = (t, tz, full = 300) => "“" + (t.title || "(no title)") + "”" + (t.status === "completed" ? ", finished" : "") + (dueDay(t.dueDateTime, tz) ? ", due " + saidDay(dueDay(t.dueDateTime, tz)) : "") + (t.importance === "high" ? ", important" : "") + (t.recurrence ? ", repeats" : "") + (t.isReminderOn && t.reminderDateTime ? ", reminder " + said(msOf(t.reminderDateTime.dateTime), tz) : "") + "\n   id: " + t.id + (notesOf(t) ? "\n   Notes: " + cutTo(notesOf(t).replace(/\s+/g, " "), full) : "");
async function tasks(g, a) {
  const tz = zoneOf(a.time_zone, "UTC"), low = plain(a.query).trim(), by = a.due_by ? dayOnly(a.due_by, "due_by") : "", due = (t) => dueDay(t.dueDateTime, tz), which = a.list ? [await listOf(g, a.list)] : await lists(g), out = []; let n = 0, more = false;
  for (const l of which) {
    if (n >= 300) { more = true; break; } const r = await g.list("/me/todo/lists/" + part(l.id) + "/tasks", { $top: 100, ...(a.finished ? {} : { $filter: "status ne 'completed'" }) }, 300 - n, { keep: (t) => (a.finished || t.status !== "completed") && (!low || plain(t.title + "\n" + notesOf(t)).includes(low)) && (!by || (due(t) && due(t) <= by)), seen: 3000 });
    n += r.items.length; more = more || r.more; r.items.sort((x, y) => (due(x) || "9999").localeCompare(due(y) || "9999")); if (r.items.length || a.list || (!low && !a.due_by)) out.push("## " + l.displayName + "\n" + (r.items.map((t, i) => (i + 1) + ". " + taskSaid(t, tz)).join("\n") || "(nothing)"));
  }
  return (out.join("\n\n") || "No tasks found.") + (more ? "\n\nThere are more. Ask for one list, or say what to look for." : "");
}
/** What was given of a task, as Graph has it. */
function task(a) {
  const out = {}, tz = a.time_zone ? zoneOf(a.time_zone) : "";
  if (a.notes !== undefined && a.notes !== null) out.body = { contentType: "html", content: asHtml(a.notes) }; if (a.important !== undefined && a.important !== null) out.importance = a.important ? "high" : "normal";
  // (To Do keeps the day UTC has at that moment: written as UTC it is the same day everywhere.)
  if (a.due !== undefined && a.due !== null) out.dueDateTime = a.due === "" ? null : { dateTime: dayOnly(a.due, "due", " For a time of day use \"reminder\".") + "T00:00:00", timeZone: "UTC" };
  if (a.reminder !== undefined && a.reminder !== null) { if (a.reminder === "") out.isReminderOn = false; else { const d = when(a.reminder, zoneOf(tz), "reminder"); if (d.day) throw new Say("Not done: \"reminder\" needs a time too, like 2026-12-28T10:05."); const z = graphZone(tz) || "UTC"; Object.assign(out, { isReminderOn: true, reminderDateTime: { dateTime: wall(d.ms, z) + ":00", timeZone: z } }); } } return out;
}
async function newTask(g, a) { const l = await listOf(g, a.list), t = { title: a.title, ...task(a) }, r = await g.post("/me/todo/lists/" + part(l.id) + "/tasks", t); return "Added to “" + l.displayName + "”: " + taskSaid({ ...t, ...r }, zoneOf(a.time_zone, "UTC")); }
async function taskAt(g, x) { const l = await listOf(g, x.list), at = "/me/todo/lists/" + part(l.id) + "/tasks/" + part(x.id), t = await g.get(at); if (!sameTitle(x.title, t.title, "(no title)")) throw new Say("Not done: the task with that id is “" + t.title + "”, not “" + String(x.title).slice(0, 100) + "”."); return { at, t, l }; }
async function changeTask(g, a) {
  const { at, t } = await taskAt(g, a), c = { ...(a.new_title ? { title: a.new_title } : {}), ...task(a), ...(a.open_again ? { status: "notStarted" } : {}) }; if (!Object.keys(c).length) throw new Say("Not done: say what is to change.");
  const r = await g.patch(at, c); return "Changed: " + taskSaid({ ...t, ...c, ...r }, zoneOf(a.time_zone, "UTC"));
}
async function finish(g, a) {
  const r = await each(a.tasks, async (x) => { const { at } = await taskAt(g, x); await g.patch(at, { status: "completed" }); }, 2), bad = r.map((x, i) => [x, a.tasks[i]]).filter(([x]) => x.no), n = a.tasks.length - bad.length, text = (n ? n + (n === 1 ? " task is" : " tasks are") + " finished." : "Nothing was changed.") + (bad.length ? "\nNot these:\n" + bad.map(([x, t]) => "- “" + t.title + "”: " + x.no).join("\n") : "");
  if (!n) throw new Say(text); return text;
}
async function removeTask(g, a) {
  const { at, t, l } = await taskAt(g, a), steps = (await g.list(at + "/checklistItems", null, 200, { soft: [400, 404] })).items.map((x) => x.displayName + (x.isChecked ? " (done)" : "")); // (They don't come with the task itself.)
  await g.del(at); return "Deleted from “" + l.displayName + "”. It can’t be taken back. This is what was in it: " + taskSaid(t, zoneOf(a.time_zone, "UTC"), 50_000).replace(/\n {3}id: .*$/m, "") + (steps.length ? "\n   Steps: " + steps.join(", ") : "") + (t.hasAttachments ? "\n   It had files with it, which are gone too." : "");
}
async function newList(g, a) {
  const name = String(a.name).trim(); if (!name) throw new Say("Not done: say the list’s name."); if ((await lists(g)).some((l) => String(l.displayName).toLowerCase() === name.toLowerCase())) throw new Say("Not done: there is already a list called “" + name + "”.");
  const r = await g.post("/me/todo/lists", { displayName: name }); return "Made the list “" + ((r && r.displayName) || name) + "” in To Do.";
}

// ── THE TOOLS ──
const str = (description, more = {}) => ({ type: "string", description, ...more }), TZ = str("The person's time zone, like Europe/Lisbon."), LIST = str("The list's name. Left out: the main one (Tasks)."), flag = (description) => ({ type: "boolean", description });
const CARD = { first_name: str("First name.", { maxLength: 255 }), last_name: str("Last name.", { maxLength: 255 }), emails: { type: "array", items: { type: "string" }, maxItems: 3, description: "Email addresses, all of them." }, mobile: str("Mobile number.", { maxLength: 100 }), work_phone: str("Work number.", { maxLength: 100 }), home_phone: str("Home number.", { maxLength: 100 }), company: str("Company.", { maxLength: 255 }), job_title: str("Job.", { maxLength: 255 }), notes: str("Notes about them.", { maxLength: 30_000 }) };
const TASK = { due: str("The day it is due, like 2026-12-28."), reminder: str("When to be reminded, like 2026-12-28T10:05. Needs time_zone."), time_zone: TZ, notes: str("Notes.", { maxLength: 100_000 }), important: flag("true: marked as important.") }, ONE = { list: str("The name of the list it is in."), id: str("The task's id, from list_tasks."), title: str("Its title, as it was given. It is checked.") };
export const PEOPLE = [
  { name: "search_contacts", title: "Search contacts", read: true, run: search, description: "Looks in the Outlook contacts by name, company, address, number or notes. With no words it lists them.", input: { properties: { query: str("What to look for."), count: { type: "integer", minimum: 1, maximum: 200, description: "How many at most (25 when left out)." } } } },
  { name: "create_contact", title: "Add a contact", run: add, description: "Adds somebody to the Outlook contacts.", input: { properties: CARD } },
  { name: "change_contact", title: "Change a contact", run: change, description: "Changes a contact. Left out things stay as they are; an empty text takes that away.", input: { properties: { id: str("The contact's id, from search_contacts."), name: str("Their name, as it was given. It is checked."), ...CARD }, required: ["id", "name"] } },
  { name: "delete_contact", title: "Delete a contact", del: true, run: remove, description: "Deletes somebody from the Outlook contacts, for good.", input: { properties: { id: str("The contact's id, from search_contacts."), name: str("Their name, as it was given. It is checked.") }, required: ["id", "name"] } },
];
export const TASKS = [
  { name: "list_tasks", title: "List To Do tasks", read: true, run: tasks, description: "The lists of Microsoft To Do and the tasks in them that are still open.", input: { properties: { list: str("Only this list. Left out: all of them."), query: str("Only tasks with these words."), due_by: str("Only tasks due by this day, like 2026-12-28.", { maxLength: 10 }), finished: flag("true: finished ones too."), time_zone: TZ } } },
  { name: "create_task", title: "Add a To Do task", run: newTask, description: "Adds a task to Microsoft To Do.", input: { properties: { title: str("What is to be done.", { maxLength: 255 }), list: LIST, ...TASK }, required: ["title"] } },
  { name: "change_task", title: "Change a To Do task", run: changeTask, description: "Changes a task of Microsoft To Do. Left out things stay as they are; an empty \"due\" or \"reminder\" takes that away.", input: { properties: { ...ONE, new_title: str("Its new title.", { maxLength: 255 }), ...TASK, open_again: flag("true: a finished task is open again.") }, required: ["list", "id", "title"] } },
  { name: "finish_task", title: "Finish To Do tasks", run: finish, description: "Marks tasks of Microsoft To Do as finished.", input: { properties: { tasks: { type: "array", minItems: 1, maxItems: 50, items: { type: "object", properties: ONE, required: ["list", "id", "title"] }, description: "The tasks." } }, required: ["tasks"] } },
  { name: "delete_task", title: "Delete a To Do task", del: true, run: removeTask, description: "Deletes a task for good. One that is done: finish_task.", input: { properties: { ...ONE, time_zone: TZ }, required: ["list", "id", "title"] } },
  { name: "create_task_list", title: "Make a To Do list", run: newList, description: "Makes a new list in Microsoft To Do.", input: { properties: { name: str("Its name.", { maxLength: 200 }) }, required: ["name"] } },
];
