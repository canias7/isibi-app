// EVERY STEP SAYS WHAT IT DID (2026-12-30, the tool line's audit): one that failed or was stopped never says it is done, one that still works never says it
// was, no code name or page id is read out, an app is one app whatever account or address is with it, and odd data never breaks the chat.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { chromium, skip, site } from "./phone-site.mjs";
import { chat, step, app } from "./tool-line-kit.mjs";
const box = { window: {}, document: {}, MutationObserver: class { observe() {} } }; vm.runInNewContext(readFileSync(new URL("../public/tool-line.js", import.meta.url), "utf8"), box);
const T = box.window.ToolWords, say = (n, a = "Acme") => { const t = T.toolWords(n, a), b = t.base || ["use", t.title]; return [T.words(b, "ing"), T.ended(b, false), T.ended(b, true)]; };
let b = null; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const open = async (t, o) => { const x = await chat(b, { width: 1180, height: 900, ...o }); t.after(() => x.end()); return x; };
const names = (x) => x.p.$$eval(x.A + ".tl-rt", (l) => l.map((e) => [...e.children].map((c) => c.textContent).join(" | ")));
const opened = async (x) => { await x.p.locator(x.A + ".tl-line").first().click(); return names(x); };
const end = { type: "text", text: "That is all." };

test("TS11 a database's query is called SQL, a search is what it is looking for", () => {
  const k = (o) => JSON.stringify(T.values(o).rows.map((r) => r[0])); assert.equal(k({ query: "select * from orders" }), '["SQL"]'); assert.equal(k({ query: "update orders set paid = true" }), '["SQL"]'); assert.equal(k({ query: "select a gift for Ana" }), '["Looking for"]'); assert.equal(k({ query: "launch notes" }), '["Looking for"]');
});

test("TS16 our own steps read as sentences too", () => {
  const w = (v, bad) => T.ended(T.own(v), bad); assert.deepEqual([w("Will come back"), w("Will come back", true), w("Create issue"), w("Create issue", true), w("Delete page")], ["Set a time to come back", "Tried to set a time to come back", "Created an issue", "Tried to create an issue", "Deleted a page"]);
});

test("TS14 one of a thing is counted as one", () => {
  const h = (k) => T.answer(JSON.stringify({ [k]: [{ name: "A" }] }), "", true).head; assert.deepEqual(["branches", "addresses", "companies", "issues", "databases", "boxes"].map(h), ["Found 1 branch", "Found 1 address", "Found 1 company", "Found 1 issue", "Found 1 database", "Found 1 box"]);
});

test("TS1 an app's tool reads as a sentence: articles, joined verbs, other apps' names in front, a name that begins with its noun, and no code left in it", () => {
  const is = { gmail_find_email: "Looked for an email in Gmail", create_or_update_file: "Created or updated a file", reply_to_email: "Replied to an email", add_attendee_s_to_event: "Added attendees to an event", createJiraIssue: "Created a Jira issue", list_users_v2: "Looked at users", list_my_issues: "Looked at your issues", get_me: "Looked at your profile", remove_member: "Removed a member", "bookings.cancel": "Cancelled a booking", "move-item-to-folder": "Moved an item to a folder", delete_event: "Deleted an event" };
  for (const [k, v] of Object.entries(is)) assert.equal(say(k)[1], v, k);
  for (const k of ["cancelBooking", "reschedule-tasks", "uncomplete-tasks", "bulk-update-product-status", "x", "", "HTTPRequest", "検索"]) for (const w of say(k)) { assert.doesNotMatch(w, /[a-z]_[a-z]|undefined|\bv2\b|  /, k + ": " + w); assert.ok(w.trim(), k); }
});

const STEPS = [["browser", "Clicked", "“Dark mode”"], ["chat", "Renamed a chat", "Shop"], ["chat", "Stopped a chat", "Shop"], ["schedule", "Created a scheduled task", "Check the shop"], ["worktree", "Entered a worktree", "shop"], ["artifact", "List pages", ""], ["artifact", "Delete page", "Prices"], ["image", "Create a picture", "a beach"], ["watch", "Watch for changes", "src"], ["zzz_new_tool", "", ""]];
for (const mate of [false, true]) test("TS2 done, failed and still going each have their own words, for every kind of step (" + (mate ? "a Mate" : "Coder") + ")", { ...skip, timeout: 90000 }, async (t) => {
  const events = (code) => STEPS.flatMap(([tool, verb, c], i) => step("t" + i, tool, verb, c, code === null ? null : "ok", {}, { code }));
  const bad = await opened(await open(t, { mate, events: [...events(1), end] }));
  assert.equal(bad.length, STEPS.length, bad.join("\n")); for (const w of bad) assert.match(w, /^(?:Tried to|Couldn’t|Didn’t|Looked|Searched) /, w);
  const done = await opened(await open(t, { mate, events: [...events(0), end] }));
  for (const w of done) { assert.doesNotMatch(w, /^(?:List|Delete|Create|Watch|Tried|Couldn’t)\b|_/, w); assert.match(w.split(" ")[0], /ed$|^(?:Made|Read|Set|Sent|Left|Took|Ran)$/, w); }
  const x = await open(t, { mate, running: true, events: events(null) }); assert.equal(await x.p.locator(x.A + ".tl-live").count(), 1);
  for (const w of await opened(x)) assert.match(w.split(" ")[0], /ing$/, w);
});

test("TS3 a step a Mate did not take says why, and is not counted as one that ran or failed", { ...skip, timeout: 60000 }, async (t) => {
  const no = (id, tool, verb, c, why) => step(id, tool, verb, c, "not done: " + why, {}, { code: 1 });
  const x = await open(t, { mate: true, events: [...step("a", "", "", "ls", "a.txt"), ...no("b", "gloopy", "Asked to", "Run a command: rm old", "your Permissions page never allows this tool (Commands)."), ...no("c", "write", "Wrote", "a.txt", "you said no to this just now (Create a file: a.txt)."), ...no("d", "browser", "Opened", "https://shop.example.com/", "no answer came in time."), end] });
  assert.deepEqual(await x.words(x.A + ".tl-line"), ["Ran 1 command, 1 blocked, 1 declined, 1 not done"]); assert.equal(await x.p.locator(x.A + ".tl-line .tl-w").getAttribute("aria-label"), "Not all done");
  assert.deepEqual(await opened(x), ["Ran a command | ls", "Didn’t run a command: rm old", "Didn’t create a file | a.txt", "Didn’t open a web page | shop.example.com"]);
  for (const [i, w, out] of [[1, "Blocked", "Your Permissions page never allows this tool (Commands)."], [2, "Declined", "You said no to this just now (Create a file: a.txt)."], [3, "Not done", "No answer came in time."]]) { await x.p.locator(x.A + ".tl-rh").nth(i).click(); assert.equal((await x.p.innerText(x.A + ".tl-why")).trim(), w); assert.equal((await x.p.locator(x.A + ".tl-box").last().innerText()).trim(), out); }
});

test("TS4 a step a Mate asked you about first says how you answered, and is not counted as a tool that was used", { ...skip, timeout: 60000 }, async (t) => {
  const at = Date.now() - 3e4, ask = [{ type: "bash", id: "a", tool: "bash", verb: "Ran", command: "x", at }, { type: "result", id: "a", code: 0, output: "", label: "Asked you first: Run a command: rm old", at }, { type: "approval", id: "ap", step: "Run a command: rm old", site: "", why: "", at }];
  for (const [more, out] of [[[], "Waiting for your OK"], [[{ type: "user", text: "Allowed: Run a command: rm old", at: at + 5, card: true }, end], "You allowed it"], [[{ type: "user", text: "Denied: Run a command: rm old\n\nKeep it", at: at + 5, card: true }, end], "You declined it"], [[{ type: "user", text: "Something else", at: at + 5 }, end], "No longer waiting"]]) {
    const x = await open(t, { mate: true, events: [...ask, ...more] }); assert.deepEqual(await x.words(x.A + ".tl-line"), ["Asked you first"], out); await opened(x); await x.p.locator(x.A + ".tl-rh").first().click(); assert.equal((await x.p.locator(x.A + ".tl-box").last().innerText()).trim(), out);
  }
});

for (const mate of [false, true]) test("TS5 one app is one app: its account or a file's address beside it is never its name; a page's id is not shown (" + (mate ? "a Mate" : "Coder") + ")", { ...skip, timeout: 60000 }, async (t) => {
  const x = await open(t, { mate, events: [...app("a", "Notion · ana@example.com: notion-search", { query: "launch" }, "{}"), ...step("b", "mcp", "Read", "Notion · notion://docs/x", "text"), ...step("c", "artifact", "List page data", "p1a2b3c4d5e · orders", "ok"), end] });
  assert.deepEqual(await x.words(x.A + ".tl-line"), ["Used Notion, used 1 tool"]); const l = await opened(x); assert.equal(l[0], "Searched Notion | Notion · ana@example.com"); assert.doesNotMatch(l.join(" "), /p1a2b3c4d5e/);
  await x.p.locator(x.A + ".tl-rh").nth(1).click(); assert.match(await x.p.locator(x.A + ".tl-box").first().innerText(), /notion:\/\/docs\/x/);
});

for (const mate of [false, true]) test("TS6 a step with missing or odd fields never breaks the chat, and what was typed whole stays whole (" + (mate ? "a Mate" : "Coder") + ")", { ...skip, timeout: 60000 }, async (t) => {
  const x = await open(t, { mate, events: [{ type: "bash", id: 5, command: 7 }, { type: "bash", id: "c", tool: "connector", verb: "Used", command: "Notion: create_page", input: "{}" }, { type: "result", id: "c", code: 0 }, { type: "bash", id: "d", tool: "edit", verb: "Edited" }, { type: "result", id: "d", code: 0, change: { kind: "update", lines: "x" } }, { type: "result", id: "never", code: 0, output: "x" }, end] });
  assert.match(await x.p.innerText(x.A + ".cd-thread"), /That is all\./); const l = x.p.locator(x.A + ".tl-line").last(); await l.click(); await x.p.locator(x.A + ".tl-rh", { hasText: "Created a page" }).click(); assert.equal((await x.p.locator(x.A + ".tl-box").first().innerText()).trim(), "No input");
});

for (const mate of [false, true]) test("TS7 what your Stop ended did not fail: no failure in the count, and the opened step says it was stopped (" + (mate ? "a Mate" : "Coder") + ")", { ...skip, timeout: 60000 }, async (t) => {
  const S = "(stopped by the owner while it ran)", x = await open(t, { mate, events: [...app("a", "Supabase: execute_sql", { query: "select 1" }, S, { code: -1 }), ...step("b", "", "", "npm test", "one\n" + S, {}, { code: 143 }), ...step("c", "write", "Wrote", "a.txt", S, {}, { code: -1 }), { type: "stopped" }] });
  assert.deepEqual(await x.words(x.A + ".tl-line"), ["Ran 1 command, used Supabase, used 1 tool"]); assert.equal(await x.p.locator(x.A + ".tl-line .tl-w").count(), 0); const l = await opened(x); assert.equal(l[2], "Tried to create a file | a.txt");
  for (const [i, out] of [[0, "No output"], [1, "one"], [2, "No output"]]) { await x.p.locator(x.A + ".tl-rh").nth(i).click(); assert.equal((await x.p.locator(x.A + ".tl-box").last().innerText()).trim(), out); assert.equal((await x.p.innerText(x.A + ".tl-why")).trim(), "Stopped"); }
});

test("TS15 a step your Stop ended while its question was open is stopped, not an error", { ...skip, timeout: 60000 }, async (t) => {
  const x = await open(t, { events: [...app("a", "Linear: create_issue", { title: "x" }, "Not done: stopped.", { code: -1, ran: false }), { type: "stopped" }] }); assert.deepEqual(await x.words(x.A + ".cd-cmd"), ["Create an issue Linear stopped"]); assert.equal(await x.p.locator(x.A + ".cd-cmd .cd-st-bad").count(), 0);
  // (The same said the other way, as a command's card says it: once, in Coder's chat and in a Mate's.)
  for (const who of ["coder", "mate"]) { const y = await open(t, { who, events: [{ type: "bash", id: "c", tool: "bash", verb: "Ran", command: "npm test" }, { type: "result", id: "c", code: -1, ran: false, output: "Not run: stopped." }, { type: "stopped" }] }); assert.deepEqual(await y.words(y.A + ".cd-cmd"), ["Run npm test stopped"], who); }
});

test("TS8 a step with no answer in a chat that is over is not said to be done", { ...skip, timeout: 60000 }, async (t) => {
  const x = await open(t, { mate: true, events: [...step("a", "write", "Wrote", "a.txt", null), end] }); assert.deepEqual(await opened(x), ["Tried to create a file | a.txt"]); await x.p.locator(x.A + ".tl-rh").click(); assert.equal((await x.p.innerText(x.A + ".tl-why")).trim(), "No result was recorded");
});

for (const mate of [false, true]) test("TS9 a step that never ran, on its own row, has the line's plain words: no app's code name (" + (mate ? "a Mate" : "Coder") + ")", { ...skip, timeout: 60000 }, async (t) => {
  const no = { code: -1, ran: false }, x = await open(t, { mate, events: [...app("a", "Linear: create_issue", { title: "x" }, "Not run: you said no.", no), ...app("b", "Linear: list_issues", {}, "Not run: your Permissions page never allows this.", no), ...step("c", "send_user_file", "send_user_file", "", "error: InputValidationError: x", {}, no), ...step("d", "", "", "npm install", "Not run: you said no.", {}, no), end] });
  const l = await x.words(x.A + ".cd-cmd"); assert.equal(l.length, 4); for (const [i, w] of ["Create an issue Linear", "Look at issues Linear", "Send you a file", "Run npm install"].entries()) assert.ok(l[i].startsWith(w), l[i]); assert.equal(await x.p.locator(x.A + ".tl-line").count(), 0);
});

test("TS10 a shared chat says its steps in the same plain words: one that failed tried, one that never ran is not there, and what a step prints is never shown", { ...skip, timeout: 60000 }, async (t) => {
  const id = "0123456789abcdef0123", said = [...app("a", "Linear: create_issue", { title: "x" }, "SECRET-OUT"), ...app("b", "Linear: list_issues", {}, "no", { code: 1 }), ...step("c", "", "", "npm test", "x"), ...step("d", "", "", "rm -rf old", "Not run: you said no.", {}, { code: -1, ran: false }), { type: "bash", verb: "Used", command: "Notion: create_page" }, { type: "bash", tool: "write", verb: "Wrote", command: "a.txt", failed: true }];
  const x = await site(b, { width: 1180, height: 800, touch: false, start: "/?share=" + id, ready: false, api: (k) => (k.startsWith("GET /api/coder/shared/") ? { ok: true, shared: { id, title: "Shop" }, events: said } : undefined) }); t.after(() => x.ctx.close());
  await x.page.waitForSelector(".cd-shared-step"); assert.deepEqual((await x.page.locator(".cd-shared-step").allInnerTexts()).map((s) => s.trim()), ["Created an issue Linear", "Looked at issues Linear", "Ran npm test", "Created a page Notion", "Tried to create a file a.txt"]);
  assert.doesNotMatch(await x.page.innerText("body"), /SECRET-OUT|rm -rf/);
});

for (const mate of [false, true]) test("TS12 a character that hides or reorders text is seen in every kind of step, not only in a command; an emoji stays whole (" + (mate ? "a Mate" : "Coder") + ")", { ...skip, timeout: 60000 }, async (t) => {
  const H = "photo\u202Egpj.exe", x = await open(t, { mate, events: [...step("a", "read", "Read", H, H), ...app("b", "Notion: create_page", { title: H }, JSON.stringify({ title: H })), ...step("c", "write", "Wrote", "a.txt", "x", {}, { change: { kind: "create", add: 1, del: 0, lines: ["+" + H] } }), ...step("d", "read", "Read", "\u2764\uFE0F \u{1F468}\u200D\u{1F469}.txt", "x"), end] }), l = await opened(x);
  assert.equal(l[0], "Read a file | photo⟨U+202E⟩gpj.exe"); assert.equal(l[3], "Read a file | \u2764\uFE0F \u{1F468}\u200D\u{1F469}.txt");
  for (const i of [0, 1, 2]) { await x.p.locator(x.A + ".tl-rh").nth(i).click(); assert.doesNotMatch((await x.p.locator(x.A + ".tl-box").allInnerTexts()).join(" "), /\u202E/); assert.match(await x.p.locator(x.A + ".tl-box").last().innerText(), /photo⟨U\+202E⟩gpj\.exe/); }
});

for (const inApp of ["ios", "android", "mac", "windows"]) for (const mate of [false, true]) test("TS13 inside the app the line is the same: " + inApp + ", " + (mate ? "a Mate" : "Coder"), { ...skip, timeout: 60000 }, async (t) => {
  const phone = inApp === "ios" || inApp === "android", at = inApp === "windows" ? "C:\\\\Users\\\\ana\\\\shop\\\\" : "/Users/ana/shop/", cmd = inApp === "windows" ? "Get-ChildItem " + at + " | Select-Object Name" : "ls " + at;
  const x = await open(t, { app: inApp, mate, ...(phone ? { width: 390, height: 844 } : {}), events: [...step("a", "", "", cmd, "cart.js", inApp === "windows" ? { shell: "powershell" } : {}), ...step("b", "read", "Read", at + "cart.js", "1"), ...app("c", "Linear: create_issue", { title: "Mug" }, "{}"), end] }), { p } = x;
  assert.deepEqual(await x.words(x.A + ".tl-line"), ["Ran 1 command, used Linear, used 1 tool"]); await p.locator(x.A + ".tl-line").click(); await p.waitForSelector(".tl-list .tl-rh"); assert.equal(await p.locator(".tl-sheet").count(), phone ? 1 : 0);
  assert.deepEqual(await p.$$eval(".tl-list .tl-rt", (l) => l.map((e) => [...e.children].map((c) => c.textContent).join(" | "))), ["Ran a command | " + cmd, "Read a file | cart.js", "Created an issue | Linear"]);
  await p.locator(".tl-list .tl-rh").nth(1).click(); assert.equal((await p.locator(".tl-box").first().innerText()).trim(), at + "cart.js");
  if (inApp === "android") { await p.waitForTimeout(600); await p.evaluate(() => window.__native.fire("App", "backButton", { canGoBack: true })); await p.waitForSelector(".tl-sheet", { state: "detached" }); assert.match(await p.innerText(x.A + ".cd-thread"), /That is all/); assert.ok(!(await p.evaluate(() => window.__native.names().includes("App.minimizeApp")))); }
});
