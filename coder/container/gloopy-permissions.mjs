// WHAT GLOOPY MAY DO ON ITS OWN (owner, 2026-11-09: "on the settings for Gloopy ... a list of things, and then have ask,
// deny, and always allow"; like Grok Bot's Custom Rules, "Ask first" or "Allow automatically", and dots' custom rules).
// One setting for each kind of action that matters: Ask (a card each time: Allow once, Always allow or Deny), Always
// allow, or Deny (Gloopy doesn't do it, not even another way). Nothing else decides (2026-12-25): what a row allows is never
// asked about (gloopy-check.mjs decide).
//
// FOR TESTING, EVERYTHING IS "ALWAYS ALLOW" (owner, 2026-11-09: "the default for testing and all what we're doing is
// going to be like always allow, so we can test it"): no cards. The check before a browser step still runs (owner,
// 2026-11-10: "do all of that"; Grok Bot's and dots' run always): a step only the owner may do is still theirs. When
// testing is over, TESTING becomes false and each kind starts at AFTER_TESTING (the audit, 2026-11-10: the risky ones
// "Ask first", as both apps do; dots always asks before reusing a saved login).
//
// Shared by Gloopy's machine (its checks and its tools follow them) and Coder's Worker (which keeps the owner's choices
// and checks again what a turn asks to keep). Only what Cloudflare's Workers have: no Node APIs.

/** The list, in the order the settings screen shows it. */
export const PERMISSIONS = Object.freeze([
  { key: "buy", label: "Buy or pay", hint: "Orders, checkouts, payments, donations" },
  // (Its own row since 2026-12-27. Until the owner chooses for it: Ask, or Never where Buy or pay is on Never.)
  { key: "transfer", label: "Send money", hint: "To a person or between accounts: Zelle, bank transfers, crypto", start: "ask", never: "buy" },
  { key: "book", label: "Book or reserve", hint: "Tables, tickets, travel, appointments" },
  { key: "send", label: "Send messages or emails", hint: "To anyone but you" },
  { key: "post", label: "Write reviews and comments", hint: "Also posts on social media. Other people can see them" },
  { key: "signup", label: "Sign up or subscribe", hint: "New accounts, newsletters, accepting terms" },
  { key: "delete", label: "Delete or cancel", hint: "Deleting things, cancelling orders or plans, unsubscribing. What can't come back is asked about every time" },
  { key: "account", label: "Change account settings", hint: "Profile, privacy and other settings of your accounts" },
  { key: "security", label: "Change passwords and security", hint: "A password, two-step sign-in, a recovery email or phone", start: "ask" },
  { key: "close", label: "Close an account", hint: "Closing or deleting a whole account of yours", start: "ask" },
  { key: "share", label: "Share your personal details", hint: "Your address, phone number or other details in a form" },
  { key: "login", label: "Sign in with saved logins", hint: "Using a login you saved, without asking" },
  { key: "schedule", label: "Repeating schedules", hint: "Tasks that run every day or week (each run uses Grok)" },
  { key: "wake", label: "Wake-ups", hint: "Coming back to a job later on its own (each one uses Grok)" },
  { key: "events", label: "Start on events", hint: "Web addresses (webhooks) that start a task when a service calls them (each run uses Grok)" },
].map((p) => Object.freeze(p)));
export const PERMISSION_KEYS = Object.freeze(PERMISSIONS.map((p) => p.key));
/**
 * EVERYTHING ELSE IT CAN DO, A ROW EACH, WITH THE SAME THREE CHOICES (2026-12-24, the Permissions page; one row for each thing
 * since 2026-12-25). To remove a row, take its line out: what it covered then needs another row, or the test that every tool has
 * one fails (test/mate-perms-1224.test.mjs MP1).
 *   tools:  the tools it covers. `when`: only these calls of them (the others fall under the tool's next row).
 *   free:   these calls need no choice (looking, pausing).
 *   job:    one OK covers it until the job ends (a card for every click in the browser would be no use); without it, each call asks.
 *   under:  a row this one is part of: Never there stops it too, and Ask there asks when this row doesn't.
 *   from:   the row it was split from: a choice the owner made there counts here until they make another.
 *   start:  what it starts at until the owner chooses, while testing too (like a kind's own `start`).
 *   first:  shown in the first group, after that kind. gone: on Never the tool is taken away.
 */
export const TOOL_PERMISSIONS = Object.freeze([
  { key: "t_resched", label: "Change or remove schedules", hint: "Changes, restarts or removes one it set (pausing is always fine)", tools: ["schedule", "update_scheduled_task"], when: (a, name) => (name === "schedule" ? ["edit", "resume", "remove"].includes(a.action) : !(a.enabled === false && Object.keys(a).every((k) => k === "taskId" || k === "enabled" || a[k] == null))), does: "change your schedules", from: "schedule", first: "schedule" },
  // (Looked at where a code is asked for, in sign_in, and where email is read: gloopy-codes.mjs. "Sign in with saved logins" on Never is Never here too.)
  { key: "t_codes", label: "Get sign-in codes from email", hint: "Using a code a site emails you, to finish signing in", tools: [], does: "use the sign-in code a site emailed you", first: "login" },
  { key: "t_call", label: "Make phone calls", hint: "Calls a number for you and says it is your assistant", tools: ["phone_call"], when: (a) => a.op !== "state" && a.op !== "hang_up", does: "make a phone call", first: "send" },
  { key: "t_meet", label: "Join meetings", hint: "Joins an online meeting as a guest and takes notes", tools: ["meeting"], when: (a) => a.op !== "state" && a.op !== "leave", does: "join a meeting", first: "send" },
  { key: "t_browser", label: "Browser", hint: "Opens sites, clicks, types and fills in forms", tools: ["browser"], does: "use its browser for this job", job: true },
  { key: "t_upload", label: "Upload files to sites", hint: "Gives a file to a site in its browser", tools: ["browser"], when: (a) => a.action === "upload", does: "upload a file to a site", under: "t_browser", from: "t_browser" },
  { key: "t_download", label: "Download files", hint: "Keeps a file a site gives its browser", tools: [], does: "keep a file its browser downloaded", from: "t_browser" },
  { key: "t_options", label: "Show results to choose from", hint: "Products, hotels, flights and tables as rows with Choose", tools: ["options"], does: "show you results in this job", job: true },
  { key: "t_finder", label: "Search shops and travel services", hint: "Asks a shop or travel service directly for prices", tools: ["find_offers"], does: "search shops and travel services for this job", job: true, from: "t_search" },
  { key: "t_search", label: "Web search", hint: "Looks things up on the web", tools: ["web_search"], does: "search the web for this job", job: true },
  { key: "t_fetch", label: "Read web pages", hint: "Reads a page from its address", tools: ["web_fetch"], does: "read web pages for this job", job: true },
  { key: "t_watch", label: "Watch for changes", hint: "Looks at pages and connected apps, and starts a task when something is new", tools: ["watch"], free: (a) => a.action === "list" || a.action === "pause", does: "set up or change what it watches" },
  { key: "t_bash", label: "Commands", hint: "Runs programs on its computer", tools: ["bash", "powershell"], does: "run a command" },
  { key: "t_bg", label: "Commands in the background", hint: "Leaves a program running while it goes on", tools: ["monitor", "bash", "powershell"], when: (a, name) => name === "monitor" || String(a.run_in_background) === "true", does: "run a command in the background", under: "t_bash", from: "t_bash" },
  { key: "t_stop", label: "Stop a running command", hint: "Ends a command it left running", tools: ["stop_job"], does: "stop a command that is running" },
  { key: "t_screen", label: "Mouse and keyboard", hint: "Controls the whole screen of its computer", tools: ["screen"], does: "use its computer’s mouse and keyboard for this job", job: true },
  { key: "t_read", label: "Read", hint: "Opens the files on its computer", tools: ["read"], does: "read files on its computer for this job", job: true },
  { key: "t_find", label: "Search files", hint: "Looks for files, and for words inside them", tools: ["grep", "glob"], does: "search the files on its computer for this job", job: true, from: "t_read" },
  { key: "t_write", label: "Write", hint: "Writes a new file, or a whole file again", tools: ["write"], does: "create a file" },
  { key: "t_edit", label: "Edit", hint: "Changes part of a file", tools: ["edit"], does: "change a file", from: "t_write" },
  { key: "t_files", label: "Send you files", hint: "Puts a file it made in the chat", tools: ["files"], does: "send you a file" },
  { key: "t_image", label: "Create pictures", hint: "Makes and changes pictures (each one uses Grok)", tools: ["create_image"], does: "create a picture" },
  { key: "t_video", label: "Create videos", hint: "Makes short videos (each one uses Grok)", tools: ["create_video"], does: "create a video" },
  { key: "t_getfiles", label: "Get files you sent it", hint: "Opens again a file you sent, or one it made before", tools: ["files"], when: (a) => a.action === "get" || a.action === "list", does: "get the files you sent it for this job", job: true, from: "t_files" },
  { key: "t_page", label: "Publish pages", hint: "Makes a page to read and keep, like a report", tools: ["page"], does: "publish a page" },
  { key: "t_live", label: "Live pages", hint: "Puts numbers that refresh and buttons in a page. A button asks you each time you press it", tools: ["page"], when: (a) => !!(a.live && typeof a.live === "object" && Object.values(a.live).some((l) => Array.isArray(l) && l.length)), under: "t_page", does: "publish a page with live numbers or buttons" },
  { key: "t_ask", label: "Ask you questions", hint: "Asks when it can’t choose for you", tools: ["ask_user"], does: "ask you a question", gone: true },
  { key: "t_todo", label: "Checklist", hint: "Shows its steps for a bigger job", tools: ["todo"], does: "show you a checklist for this job", job: true, gone: true },
  { key: "t_hand", label: "Hand you the browser", hint: "Lets you do a step only you can do, like a CAPTCHA", tools: ["handoff"], does: "hand you its browser" },
  { key: "t_notify", label: "Notifications", hint: "Tells you when something is done", tools: ["notify"], does: "send you a notification" },
  { key: "t_memory", label: "Remember things about you", hint: "Writes what it learns in its notes", tools: ["write", "edit"], when: () => false, does: "write in its notes in this job", job: true },
  { key: "t_vault", label: "Vault", hint: "Adds and changes the logins and details you saved", tools: ["vault"], does: "change your Vault" },
  { key: "t_keys", label: "API keys", hint: "Asks you for a key a job needs", tools: ["request_secret"], does: "ask you for an API key" },
  { key: "t_skill", label: "Skills", hint: "Follows the instructions of one of its skills", tools: ["skill"], does: "use one of your skills" },
  { key: "t_helpers", label: "Helpers", hint: "Gives the parts of a big job to helpers that work in the background", tools: ["helpers"], does: "start helpers" },
  { key: "t_coder", label: "Coder", hint: "Hands coding work to Coder", tools: ["coder"], does: "give a job to Coder" },
  { key: "t_mates", label: "Hand work to another Mate", hint: "Passes a job to the Mate it belongs to, in a group or on its own", tools: ["hand_over"], does: "hand work to another of your Mates" },
  { key: "t_offer", label: "Suggest routines", hint: "Offers to do again by itself what you ask for often", tools: ["suggest_routine"], does: "suggest a routine", gone: true },
  { key: "t_react", label: "Reactions", hint: "Reacts to your messages and quotes them", tools: ["react"], does: "react to your message", gone: true },
  // (What it does on the person's phone, 2026-12-25: gloopy-phonetools.mjs. Each says so in its hint.)
  { key: "t_phcal", label: "See your calendar", hint: "Phone only. Reads the events in your phone’s calendar", tools: ["phone_calendar"], does: "look at your phone’s calendar for this job", job: true },
  { key: "t_phcaladd", label: "Add and change events", hint: "Phone only. Never invites anyone", tools: ["phone_calendar"], when: (a) => a.op === "add" || a.op === "change", does: "add or change an event on your phone" },
  { key: "t_phcaldel", label: "Delete events", hint: "Phone only. One event at a time", tools: ["phone_calendar"], when: (a) => a.op === "delete", does: "delete an event on your phone" },
  { key: "t_phcontact", label: "Find people in your contacts", hint: "Phone only. Looks up a number or an email", tools: ["phone_contacts"], does: "look in your phone’s contacts for this job", job: true },
  { key: "t_phcontactadd", label: "Add and change contacts", hint: "Phone only. Tells you if they are there already", tools: ["phone_contacts"], when: (a) => a.op === "add" || a.op === "change", does: "add or change a contact on your phone" },
  { key: "t_phcontactdel", label: "Delete contacts", hint: "Phone only. One person at a time", tools: ["phone_contacts"], when: (a) => a.op === "delete", does: "delete a contact on your phone", start: "ask" },
  { key: "t_phremind", label: "See your reminders", hint: "Phone only, on an iPhone", tools: ["phone_reminders"], does: "look at your phone’s reminders for this job", job: true },
  { key: "t_phremadd", label: "Add and change reminders", hint: "Phone only, on an iPhone. Ticks them off too", tools: ["phone_reminders"], when: (a) => a.op === "add" || a.op === "change", does: "add or change a reminder on your phone" },
  { key: "t_phremdel", label: "Delete reminders", hint: "Phone only, on an iPhone", tools: ["phone_reminders"], when: (a) => a.op === "delete", does: "delete a reminder on your phone" },
  { key: "t_phalarm", label: "Alarms and timers", hint: "Phone only. Sets them, and cancels the ones it set", tools: ["phone_alarm"], does: "use your phone’s alarms" },
  { key: "t_phplace", label: "See where you are", hint: "Phone only. Your location once, when a job needs it", tools: ["phone_location"], does: "see where your phone is" },
  { key: "t_phphoto", label: "Ask you for a photo", hint: "Phone only. You take or pick it yourself", tools: ["phone_photo"], does: "ask you for a photo" },
  { key: "t_phopen", label: "Open maps, calls and messages", hint: "Phone only. Ready to go, you press the last button", tools: ["phone_open"], does: "open a screen on your phone" },
  { key: "t_new", label: "Make another Mate", hint: "A new one in your list, when you ask for it", tools: ["new_gloopy"], does: "make another Mate" },
  { key: "t_outside", label: "Files outside its folder", hint: "Files and folders anywhere else on your computer", tools: [], does: "use files outside its folder" },
].map((p) => Object.freeze({ ...p, tools: Object.freeze(p.tools) })));
/**
 * WHERE A ROW APPLIES, when it is one place only (2026-12-25): "local", a Mate on the person's own computer, which has a folder of its
 * own there; "cloud", one with a computer of its own in the cloud. The page shows a small sign on these rows; every other row holds in both.
 */
const ONLY = Object.freeze({ t_live: "cloud", t_outside: "local", events: "cloud", t_screen: "cloud", t_files: "cloud", t_getfiles: "cloud", t_page: "cloud", t_keys: "cloud",
  // (The phone is asked through the cloud, by a cloud Mate only.)
  t_phcal: "cloud", t_phcaladd: "cloud", t_phcaldel: "cloud", t_phcontact: "cloud", t_phcontactadd: "cloud", t_phcontactdel: "cloud", t_phremind: "cloud", t_phremadd: "cloud", t_phremdel: "cloud", t_phalarm: "cloud", t_phplace: "cloud", t_phphoto: "cloud", t_phopen: "cloud" });
export const permissionOn = (k) => (Object.hasOwn(ONLY, k) ? ONLY[k] : "");
/** What starts at Ask even while everything else starts at Always allow: the rest of the person's own computer is theirs, and so are the codes in their email. */
const ASK_FIRST = Object.freeze(["t_outside", "t_codes", "buy", "book", "delete", "send", "post", "login", "signup", "account", "share", "t_upload", "t_download", "t_write", "t_edit", "t_video"]); // (gone through one by one, 2026-12-27 and 28)
/**
 * ROWS THAT ARE NO LONGER ON THE PAGE (2026-12-28). Three kinds:
 *   AUTO:   always on, by themselves. A Never or an Ask somebody saved before still holds (`earlier`), until they press Allow.
 *   ASKS:   always asked about. Only a Never saved before is stricter; an Always allow saved before is an Ask now. (t_keys' own card asks for
 *           the key, so it needs no other card first: it reads "allow" here, and that card is the question.)
 *           (Start on events is one of them, and its tool is not offered for now either: eventsOffered.)
 *   UNMADE: not offered for now (phone calls, meetings: gloopy-lines.mjs linesOffered; its computer's mouse and keyboard:
 *           screenOffered). Their code stays.
 * And LOCKED: on the page, on Allow, with a lock.
 */
export const AUTO_ROWS = Object.freeze(["t_finder", "t_options", "t_browser", "t_search", "t_fetch", "t_hand", "t_files", "t_getfiles", "t_vault",
  // (The second part, the same day.)
  "schedule", "wake", "events", "t_watch", "t_offer", "t_bash", "t_bg", "t_stop", "t_page", "t_live", "t_ask", "t_todo", "t_react", "t_memory", "t_notify", "t_helpers", "t_mates", "t_new", "t_skill"]);
export const ASKS_ROWS = Object.freeze(["send", "t_keys", "t_outside"]);
export const UNMADE_ROWS = Object.freeze(["t_call", "t_meet", "t_screen"]);
export const LOCKED_ROWS = Object.freeze(["t_read"]);
/** NOT OFFERED FOR NOW (2026-12-28): no Mate has the screen tool, nor hears of it, unless MATE_SCREEN is "on" (on its machine, and on the Worker for the team's switch). The owner watching its screen and taking the mouse and keyboard is another thing, and stays. */
export const screenOffered = (env) => !!env && env.MATE_SCREEN === "on";
/**
 * NOT OFFERED FOR NOW (2026-12-28): a Mate sets up no web address that starts a task unless MATE_EVENTS is "on" on its machine. Those set up
 * before go on working: a Mate that has some is given the tool to list and to stop them, and told what a call to one is (gloopy-agent.mjs eventsFor).
 */
export const eventsOffered = (env) => !!env && env.MATE_EVENTS === "on";
const OFF_PAGE = new Set([...AUTO_ROWS, ...ASKS_ROWS, ...UNMADE_ROWS]);
/** Whether the page has a row for it. */
export const onPage = (k) => !OFF_PAGE.has(k);
/** What a row that nobody can set any more is on for everybody: "allow", "ask", or "" for a row that is still set on the page. */
export const setFor = (k) => (AUTO_ROWS.includes(k) || LOCKED_ROWS.includes(k) || k === "t_keys" ? "allow" : ASKS_ROWS.includes(k) ? "ask" : "");
/** Whether a choice can be saved: any for a row on the page; for the others only the one that puts it back to what it is for everybody. */
export const canSet = (k, mode) => MODES.includes(mode) && ALL_KEYS.includes(k) && !UNMADE_ROWS.includes(k) && (setFor(k) ? mode === setFor(k) : true);
/** The rows nobody can set any more that a person (`raw`: their own record) keeps stricter than everybody's: [{ key, mode, back }]. The Vault's page has its own. */
export function earlierRows(raw) {
  const p = cleanPermissions(raw);
  return ALL_KEYS.filter((k) => setFor(k) && k !== "t_outside" && k !== "t_vault" && STRICT[p[k]] > STRICT[setFor(k)] && MODES.includes((raw || {})[k]) && !(k === "t_finder" && p.t_search === "deny")).map((k) => ({ key: k, mode: p[k], back: setFor(k) }));
}
const STRICT = Object.freeze({ allow: 0, ask: 1, deny: 2 }), stricter = (a, b) => (STRICT[b] > STRICT[a] ? b : a);
/** The tools whose row is one of the kinds in the first group (looked at where the tool runs, for what each call would do). */
export const KIND_OF_TOOL = Object.freeze({ pay: "buy", sign_in: "login", schedule: "schedule", webhook: "events", create_scheduled_task: "schedule", update_scheduled_task: "schedule", list_scheduled_tasks: "schedule" });
/** The first group as the page shows it: the kinds, and the rows that go with them. */
export const FIRST_ROWS = Object.freeze(PERMISSIONS.flatMap((p) => [p, ...TOOL_PERMISSIONS.filter((t) => t.first === p.key)]));
/** Every choice the owner has: the kinds of step, then the tools. */
export const ALL_PERMISSIONS = Object.freeze([...PERMISSIONS, ...TOOL_PERMISSIONS]);
export const ALL_KEYS = Object.freeze(ALL_PERMISSIONS.map((p) => p.key));
/** Tools only a Mate on the person's own computer has, by the row they go with: never named to one in the cloud. */
const HERE_TOOLS = Object.freeze({ run_skill_script: "t_bash" });
/**
 * The row a call falls under, or null (it has none of its own). `args`: its input; without it, the tool's plain row. `memory`: it
 * writes one of Mate's own notes files.
 */
export function toolPermission(name, args = null, { memory = false } = {}) {
  // (A change with no words to replace makes the file: Write, 2026-12-26.)
  if (name === "edit" && !memory && args && typeof args === "object" && args.old_string === "") name = "write";
  const mine = TOOL_PERMISSIONS.filter((p) => p.tools.includes(name) || (Object.hasOwn(HERE_TOOLS, name) && HERE_TOOLS[name] === p.key));
  if (args && typeof args === "object" && mine.some((p) => p.free && p.free(args, name))) return null;
  return (memory ? mine.find((p) => p.key === "t_memory") : null) || (args && typeof args === "object" ? mine.find((p) => p.when && p.key !== "t_memory" && p.when(args, name)) : null) || mine.find((p) => !p.when) || (mine.length === 1 && !KIND_OF_TOOL[name] && !(args && mine[0].when) ? mine[0] : null);
}
/**
 * What a call is for, in its own words, for the card that asks (2026-12-26): "Send you a file" doesn't say which, and a No to one was a No
 * to every other. Commands, files, schedules, calls and the phone say theirs where they are read.
 */
export function askedFor(name, args) {
  const a = args && typeof args === "object" ? args : {}, s = (...l) => l.map((k) => (typeof a[k] === "string" ? a[k].trim() : "")).filter(Boolean), two = (...l) => s(...l).join(": ");
  if (name === "files") return a.action === "send" ? s("name", "path")[0] || "" : "";
  if (name === "browser") return a.action === "upload" ? two("path") : "";
  if (name === "page") return a.action === "list" ? "only the list of its pages" : s("title", "path")[0] || "";
  if (name === "create_image" || name === "create_video") return two("prompt");
  if (name === "notify") return two("message");
  if (name === "watch") return [a.action && a.action !== "add" ? a.action + " " + (s("name", "id")[0] || "") : s("name")[0], s("task", "url").join(" · ")].filter(Boolean).join(": ");
  if (name === "vault") return [s("what", "site", "username", "card", "contact").join(" "), s("nickname", "hint", "name", "line1", "line2", "city", "region", "postal", "country", "phone", "email").join(", ")].filter(Boolean).join(": ");
  if (name === "request_secret") return two("host", "reason");
  if (name === "handoff") return two("task");
  if (name === "ask_user") return (Array.isArray(a.questions) ? a.questions : []).map((q) => String((q && q.question) || "")).filter(Boolean).join(" ");
  if (name === "helpers") return (Array.isArray(a.tasks) ? a.tasks : []).map((t) => (t && (t.name || t.task)) || "").filter((t) => typeof t === "string" && t).join(", ");
  if (name === "new_gloopy") return two("name", "job");
  if (name === "hand_over") return two("to", "message");
  if (name === "stop_job") return s("task_id", "shell_id", "job")[0] || "";
  if (name === "suggest_routine") return two("name", "task");
  if (name === "run_skill_script") return [s("skill", "file").join(": "), Array.isArray(a.args) ? a.args.filter((x) => typeof x === "string" || typeof x === "number").join(" ") : ""].filter(Boolean).join(" ");
  if (name === "react") return s("emoji", "quote").join(" ");
  return "";
}
/** A row's choice with the row it is part of: Never in either stops it; else its own Ask, or the other's. { mode, by } */
export function modeOf(row, perms) {
  const up = row && row.under ? TOOL_PERMISSIONS.find((p) => p.key === row.under) : null, m = (r) => (r && perms[r.key]) || "allow";
  for (const mode of ["deny", "ask"]) for (const r of [row, up]) if (r && m(r) === mode) return { mode, by: r };
  return { mode: "allow", by: row };
}
/** The tools taken away (`gone` rows on Never). */
export const goneTools = (perms) => { const p = cleanPermissions(perms); return TOOL_PERMISSIONS.filter((t) => t.gone && p[t.key] === "deny").flatMap((t) => t.tools); };
/** Ask: a card each time. Allow: always, without asking. Deny: never. */
export const MODES = Object.freeze(["ask", "allow", "deny"]);
/** While the owner tests Gloopy (owner, 2026-11-09): everything is allowed. Set to false when testing is over. */
export const TESTING = true;
/** Each kind's setting once testing is over, until the owner picks their own: what could cost money, reach other people, delete or change things, or share their details asks first. */
export const AFTER_TESTING = Object.freeze({ buy: "ask", transfer: "ask", book: "ask", send: "ask", post: "ask", signup: "ask", delete: "ask", account: "ask", security: "ask", close: "ask", share: "ask", login: "ask", schedule: "ask", wake: "allow", events: "ask" });
/** The setting of a kind the owner has not picked. (`start`: its own, while testing too.) */
export const defaultFor = (k) => ASK_FIRST.includes(k) ? "ask" : AUTO_ROWS.includes(k) ? "allow" : (ALL_PERMISSIONS.find((p) => p.key === k) || {}).start || (TESTING || TOOL_PERMISSIONS.some((p) => p.key === k) ? "allow" : AFTER_TESTING[k] || "ask");
/** The default as one word, for the settings screen ("allow" while testing; "mixed" after it: see `defaults`). */
export const DEFAULT_MODE = TESTING ? "allow" : "mixed";
/** Every kind's default, for the settings screen. */
export const DEFAULTS = Object.freeze(Object.fromEntries(ALL_KEYS.map((k) => [k, defaultFor(k)])));

const unread = (v) => v !== undefined && v !== null && !MODES.includes(v), unreadIs = (k) => setFor(k) || stricter(defaultFor(k), "ask");
/** The owner's choices, checked: one mode for every kind, the default for any not chosen. */
export function cleanPermissions(raw) {
  const x = raw && typeof raw === "object" ? { ...raw } : {};
  const out = {};
  // (A row split from another keeps the choice made there: `from`.)
  // (Only a stricter one: an Always allow there never loosens a row that starts at Ask. 2026-12-28.)
  // (A saved value that is none of the three is asked about, never taken for the row's start, which can be Always allow. 2026-12-30.)
  for (const k of ALL_KEYS) if (unread(x[k])) x[k] = unreadIs(k);
  for (const k of ALL_KEYS) { const t = TOOL_PERMISSIONS.find((p) => p.key === k); out[k] = MODES.includes(x[k]) ? x[k] : t && t.from && MODES.includes(x[t.from]) ? stricter(defaultFor(k), x[t.from]) : defaultFor(k); }
  for (const k of ASKS_ROWS) out[k] = out[k] === "deny" ? "deny" : k === "t_keys" ? "allow" : "ask";
  // (The shops and travel services are looked up on the web too: they stop with it.)
  if (out.t_search === "deny") out.t_finder = "deny";
  for (const p of PERMISSIONS) if (p.never && !MODES.includes(x[p.key]) && out[p.never] === "deny") out[p.key] = "deny";
  return out;
}

/** What is kept of the owner's choices: only the rows they chose. (Until 2026-12-28 every row was kept as it stood, chosen or not, as soon as one was changed; those records stay as they are.) */
export const keptPermissions = (raw) => Object.fromEntries(ALL_KEYS.filter((k) => MODES.includes((raw || {})[k]) || unread((raw || {})[k])).map((k) => [k, unread(raw[k]) ? unreadIs(k) : raw[k]]));

/** Whether everything is allowed (of what a Mate in the cloud can do). */
export const allAllowed = (perms) => ALL_KEYS.filter((k) => permissionOn(k) !== "local" && !UNMADE_ROWS.includes(k)).every((k) => cleanPermissions(perms)[k] === "allow");

/** The label of a kind, for the cards and Gloopy ("Buy or pay"), or "" for none. */
export const permissionLabel = (k) => (ALL_PERMISSIONS.find((p) => p.key === k) || {}).label || "";
/** To the person, when their "Run in background" meets that choice (2026-12-30). */
export const NEVER_BG = "“" + permissionLabel("t_bg") + "” is set to Never in your Permissions, so nothing was moved.";

/** The owner's settings in Gloopy's context, one line each. `here`: it works on the owner's own computer, so the rows for only the cloud are left out, and the one for the rest of that computer is in. `events`: it can set up web addresses that start a task. */
export function permissionLines(perms, { here = false, events = false } = {}) {
  const mine = (x) => permissionOn(x.key) !== (here ? "cloud" : "local") && (x.key !== "events" || events);
  const p = cleanPermissions(perms);
  // NEVER, SAID BEFORE STARTING (live test, 2026-11-13: with Buy or pay on Never, Gloopy opened the shop and typed the
  // owner's address in, and only learned it couldn't pay at the card): the owner hears it first, and decides.
  const word = { allow: "always allowed: go ahead, then say what you did", ask: "ask first", deny: "never: don't do it, not even another way. If a task needs it, say so before you start, and do the rest only if the owner still wants it" };
  const tools = TOOL_PERMISSIONS.filter((x) => mine(x) && !UNMADE_ROWS.includes(x.key) && x.key !== "t_outside" && x.key !== "t_codes" && p[x.key] !== "allow").map((x) => "- " + (x.tools.length ? "The tool " + [...x.tools, ...(here ? Object.keys(HERE_TOOLS).filter((n) => HERE_TOOLS[n] === x.key) : [])].join(", ") : "Its browser") + " (" + x.label + (x.when ? ": " + x.hint.toLowerCase() : "") + "): " + (p[x.key] === "deny" ? word.deny : "just use it: the owner is asked on a card by the app"));
  const outside = here ? ["- Files outside your folder, anywhere else on this computer: " + { allow: "always allowed: just use what the task needs", ask: "just use what the task needs: the owner is asked on a card by the app, and can allow that folder for good", deny: "never: work only in your own folder. If a task needs another place, say so" }[p.t_outside]] : [];
  // (Never for saved logins is never for these too.)
  const codes = ["- Get sign-in codes from email (using a code a site emailed the owner, to finish signing in): " + { allow: "always allowed: use sign_in with code_ref, and the app finds the code and types it in", ask: "use sign_in with code_ref: the owner is asked on a card by the app", deny: "never: use sign_in with code_ref, and the owner types the code on a private card. Don't look for the code in their email" }[p.login === "deny" ? "deny" : p.t_codes]];
  return [...PERMISSIONS.filter(mine).map((x) => "- " + x.label + " (" + x.hint.toLowerCase() + "): " + (x.key === "transfer" && p.transfer === "allow" ? "allowed when the owner's own words say who gets it and how much; the app asks them otherwise" : x.key === "transfer" && p.transfer === "deny" ? word.deny + ". Give them the link to the page, so they can do it themselves" : word[p[x.key]])), ...codes, ...tools, ...outside].join("\n");
}
