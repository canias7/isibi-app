// WHAT GLOOPY MAY DO ON ITS OWN (owner, 2026-11-09: "on the settings for Gloopy ... a list of things, and then have ask,
// deny, and always allow"; like Grok Bot's Custom Rules, "Ask first" or "Allow automatically", and dots' custom rules).
// One setting for each kind of action that matters: Ask (a card each time: Allow once, Always allow or Deny), Always
// allow, or Deny (Gloopy doesn't do it, not even another way).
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
  { key: "book", label: "Book or reserve", hint: "Tables, tickets, travel, appointments" },
  { key: "send", label: "Send messages or emails", hint: "To anyone but you" },
  { key: "post", label: "Post or publish", hint: "Social media, reviews, comments, public forms" },
  { key: "signup", label: "Sign up or subscribe", hint: "New accounts, newsletters, accepting terms" },
  { key: "delete", label: "Delete or cancel", hint: "Deleting things, cancelling orders or plans, unsubscribing" },
  { key: "account", label: "Change account settings", hint: "Profile, privacy and other settings of your accounts" },
  { key: "share", label: "Share your personal details", hint: "Your address, phone number or other details in a form" },
  { key: "login", label: "Sign in with saved logins", hint: "Using a login you saved, without asking" },
  { key: "schedule", label: "Repeating schedules", hint: "Tasks that run every day or week (each run uses Grok)" },
  { key: "wake", label: "Wake-ups", hint: "Coming back to a job later on its own (each one uses Grok)" },
  { key: "events", label: "Start on events", hint: "Web addresses (webhooks) that start a task when a service calls them (each run uses Grok)" },
].map((p) => Object.freeze(p)));
export const PERMISSION_KEYS = Object.freeze(PERMISSIONS.map((p) => p.key));
/**
 * ITS TOOLS, EACH WITH THE SAME THREE CHOICES (2026-12-24, the Permissions page in the sidebar). `tools`: the names it covers.
 * `job`: one OK covers that tool until the job ends (a card for every click in the browser would be no use); without it, each
 * call asks. Tools whose choice is one of the kinds above (pay, sign_in, schedule, webhook) are not here twice. Asking the owner,
 * its checklist and handing over the browser need no choice: they do nothing on their own.
 */
export const TOOL_PERMISSIONS = Object.freeze([
  { key: "t_browser", label: "Browser", hint: "Opens sites, clicks, types and fills in forms", tools: ["browser"], does: "use its browser for this job", job: true },
  { key: "t_search", label: "Web search", hint: "Looks things up on the web", tools: ["web_search"], does: "search the web for this job", job: true },
  { key: "t_fetch", label: "Read web pages", hint: "Reads a page from its address", tools: ["web_fetch"], does: "read web pages for this job", job: true },
  { key: "t_bash", label: "Commands", hint: "Runs programs on its computer", tools: ["bash", "powershell", "monitor"], does: "run a command" },
  { key: "t_screen", label: "Mouse and keyboard", hint: "Controls the whole screen of its computer", tools: ["screen"], does: "use its computer’s mouse and keyboard for this job", job: true },
  { key: "t_read", label: "Read files", hint: "Opens and searches the files on its computer", tools: ["read", "grep", "glob"], does: "read files on its computer for this job", job: true },
  { key: "t_write", label: "Create and change files", hint: "Writes files on its computer", tools: ["write", "edit"], does: "change a file" },
  { key: "t_files", label: "Send you files", hint: "Puts a file it made in the chat", tools: ["files"], does: "send you a file" },
  { key: "t_page", label: "Pages", hint: "Makes a page to read and keep, like a report", tools: ["page"], does: "make a page" },
  { key: "t_notify", label: "Notifications", hint: "Tells you when something is done", tools: ["notify"], does: "send you a notification" },
  { key: "t_vault", label: "Vault", hint: "Adds and changes the logins and details you saved", tools: ["vault"], does: "change your Vault" },
  { key: "t_keys", label: "API keys", hint: "Asks you for a key a job needs", tools: ["request_secret"], does: "ask you for an API key" },
  { key: "t_skill", label: "Skills", hint: "Follows a recipe you saved in Plugins, or a plugin’s", tools: ["skill"], does: "use one of your skills" },
  { key: "t_helpers", label: "Helpers", hint: "Splits a big job between up to 4 helpers", tools: ["helpers"], does: "start helpers" },
  { key: "t_coder", label: "Coder", hint: "Hands coding work to Coder", tools: ["coder"], does: "give a job to Coder" },
  { key: "t_new", label: "Make another Mate", hint: "A new one in your list, when you ask for it", tools: ["new_gloopy"], does: "make another Mate" },
  { key: "t_outside", label: "Files outside its folder", hint: "Files and folders anywhere else on your computer", tools: [], does: "use files outside its folder" },
].map((p) => Object.freeze({ ...p, tools: Object.freeze(p.tools) })));
/**
 * WHERE A ROW APPLIES, when it is one place only (2026-12-25): "local", a Mate on the person's own computer, which has a folder of its
 * own there; "cloud", one with a computer of its own in the cloud. The page shows a small sign on these rows; every other row holds in both.
 */
const ONLY = Object.freeze({ t_outside: "local", events: "cloud", t_screen: "cloud", t_files: "cloud", t_page: "cloud", t_keys: "cloud" });
export const permissionOn = (k) => (Object.hasOwn(ONLY, k) ? ONLY[k] : "");
/** What starts at Ask even while everything else starts at Always allow: the rest of the person's own computer is theirs. */
const ASK_FIRST = Object.freeze(["t_outside"]);
/** Every choice the owner has: the kinds of step, then the tools. */
export const ALL_PERMISSIONS = Object.freeze([...PERMISSIONS, ...TOOL_PERMISSIONS]);
export const ALL_KEYS = Object.freeze(ALL_PERMISSIONS.map((p) => p.key));
/** The entry a tool's name falls under, or null (it has no choice of its own). */
export const toolPermission = (name) => TOOL_PERMISSIONS.find((p) => p.tools.includes(name)) || null;
/** Ask: a card each time. Allow: always, without asking. Deny: never. */
export const MODES = Object.freeze(["ask", "allow", "deny"]);
/** While the owner tests Gloopy (owner, 2026-11-09): everything is allowed. Set to false when testing is over. */
export const TESTING = true;
/** Each kind's setting once testing is over, until the owner picks their own: what could cost money, reach other people, delete or change things, or share their details asks first. */
export const AFTER_TESTING = Object.freeze({ buy: "ask", book: "ask", send: "ask", post: "ask", signup: "ask", delete: "ask", account: "ask", share: "ask", login: "ask", schedule: "ask", wake: "allow", events: "ask" });
/** The setting of a kind the owner has not picked. */
export const defaultFor = (k) => (ASK_FIRST.includes(k) ? "ask" : TESTING || TOOL_PERMISSIONS.some((p) => p.key === k) ? "allow" : AFTER_TESTING[k] || "ask");
/** The default as one word, for the settings screen ("allow" while testing; "mixed" after it: see `defaults`). */
export const DEFAULT_MODE = TESTING ? "allow" : "mixed";
/** Every kind's default, for the settings screen. */
export const DEFAULTS = Object.freeze(Object.fromEntries(ALL_KEYS.map((k) => [k, defaultFor(k)])));

/** The owner's choices, checked: one mode for every kind, the default for any not chosen. */
export function cleanPermissions(raw) {
  const x = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const k of ALL_KEYS) out[k] = MODES.includes(x[k]) ? x[k] : defaultFor(k);
  return out;
}

/** Whether everything is allowed (of what a Mate in the cloud can do). */
export const allAllowed = (perms) => ALL_KEYS.filter((k) => permissionOn(k) !== "local").every((k) => cleanPermissions(perms)[k] === "allow");

/** The label of a kind, for the cards and Gloopy ("Buy or pay"), or "" for none. */
export const permissionLabel = (k) => (ALL_PERMISSIONS.find((p) => p.key === k) || {}).label || "";

/** The owner's settings in Gloopy's context, one line each. `here`: it works on the owner's own computer, so the rows for only the cloud are left out, and the one for the rest of that computer is in. */
export function permissionLines(perms, { here = false } = {}) {
  const mine = (x) => permissionOn(x.key) !== (here ? "cloud" : "local");
  const p = cleanPermissions(perms);
  // NEVER, SAID BEFORE STARTING (live test, 2026-11-13: with Buy or pay on Never, Gloopy opened the shop and typed the
  // owner's address in, and only learned it couldn't pay at the card): the owner hears it first, and decides.
  const word = { allow: "always allowed: go ahead, then say what you did", ask: "ask first", deny: "never: don't do it, not even another way. If a task needs it, say so before you start, and do the rest only if the owner still wants it" };
  const tools = TOOL_PERMISSIONS.filter((x) => mine(x) && x.tools.length && p[x.key] !== "allow").map((x) => "- The tool " + x.tools.join(", ") + " (" + x.label + "): " + (p[x.key] === "deny" ? word.deny : "just use it: the owner is asked on a card by the app"));
  const outside = here ? ["- Files outside your folder, anywhere else on this computer: " + { allow: "always allowed: just use what the task needs", ask: "just use what the task needs: the owner is asked on a card by the app, and can allow that folder for good", deny: "never: work only in your folder and the ones the owner always allows. If a task needs another place, say so" }[p.t_outside]] : [];
  return [...PERMISSIONS.filter(mine).map((x) => "- " + x.label + " (" + x.hint.toLowerCase() + "): " + word[p[x.key]]), ...tools, ...outside].join("\n");
}
