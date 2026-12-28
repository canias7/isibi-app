// EVERY TOOL'S CHOICE ON MATE'S PERMISSIONS PAGE (2026-12-24): Always allow runs it, Ask shows a card before anything runs, Never
// refuses it; the card's answer (coder-routes.mjs) and the page itself (public/gloopys.js). No network, no model.
import { pageRowName } from "../container/mate-page.mjs"; // (A page's comments and saved data go by the page's own row.)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, SCREEN_TOOL, WEBHOOK_TOOL, NEW_GLOOPY_TOOL, GLOOPY_SKILL_TOOL, hereTools } from "../container/gloopy-agent.mjs";
import { TOOL_PERMISSIONS, PERMISSIONS, ALL_KEYS, PERMISSION_KEYS, KIND_OF_TOOL, FIRST_ROWS, goneTools, cleanPermissions, permissionLines, toolPermission, onPage, DEFAULTS } from "../container/gloopy-permissions.mjs";
import { socialTools } from "../container/mate-social.mjs";
import { LINE_TOOLS } from "../container/gloopy-lines.mjs";
import { MEDIA_TOOLS } from "../container/gloopy-media.mjs";
import { WATCH_TOOL } from "../container/gloopy-watch.mjs";
import { FIND_TOOL } from "../container/gloopy-buying.mjs";
import { coderTool } from "../container/gloopy-coder.mjs";
import { PHONE_TOOLS } from "../container/gloopy-phonetools.mjs";
import { plainLook } from "../container/gloopy-check.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { oneSite } from "./fixtures/one-site.mjs";
import { EFFORT_TOOL_NAME } from "../container/gloopy-effort.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
/** The app's own look at the file a Write card is about (new, or in place of one there): not the tool running. */
const looks = (c) => { const q = Buffer.from(String(c).split(" ").pop(), "base64").toString(); return q.includes('"send_file"') || q.includes('"file_check"'); };
async function turn(steps, extra = {}) {
  const events = [], cmds = []; let i = 0;
  const out = await runCoder({ send: async () => steps[Math.min(i++, steps.length - 1)], exec: async (x) => { if (!looks(x.command)) cmds.push(x.command); return { code: 0, output: "ran" }; }, emit: (e) => events.push(e) },
    { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...extra });
  return { out, events, cmds, reply: (id) => (out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content };
}
const SOCIAL = () => socialTools({ self: { mates: [{ id: "a", name: "Rosa", job: "" }], left: 5, routine: { open: false, no: [] } }, zone: "UTC", said: "x" });
const ALL_TOOLS = [...GLOOPY_TOOLS, WEBHOOK_TOOL, SCREEN_TOOL, NEW_GLOOPY_TOOL, GLOOPY_SKILL_TOOL, FIND_TOOL, coderTool(), ...SOCIAL().tools, ...LINE_TOOLS, ...MEDIA_TOOLS, WATCH_TOOL, ...Object.values(PHONE_TOOLS)];
const LS = say("", [call("bash", { command: "ls -la" }, "b1"), call("bash", { command: "date" }, "b2")]);

test("MP1 every tool that does something is on the list, once: by its own choice or by one of the kinds of step", () => {
  // (On the person's own computer: PowerShell beside bash on Windows, and the app's scheduled tasks. A tool added with no row fails here.)
  const names = [...ALL_TOOLS, ...hereTools(), coderTool({ here: true })].map((t) => t.function.name).concat("powershell", EFFORT_TOOL_NAME), rowed = new Set(TOOL_PERMISSIONS.flatMap((t) => t.tools)), kinds = new Set(PERMISSION_KEYS);
  const internal = [EFFORT_TOOL_NAME]; // (Its own effort: nothing the owner would choose about, and never shown.)
  assert.deepEqual([...new Set(names)].filter((n) => !rowed.has(n) && !rowed.has(pageRowName(n)) && !kinds.has(KIND_OF_TOOL[n]) && !internal.includes(n)), []);
  // Each row covers one thing: a call falls under one of them, and no row's name is there twice.
  const labels = [...PERMISSIONS, ...TOOL_PERMISSIONS].map((x) => x.label); assert.equal(new Set(labels).size, labels.length);
  const is = (name, args, o) => (toolPermission(name, args, o) || {}).key;
  assert.deepEqual([is("bash", { command: "a" }), is("bash", { command: "a", run_in_background: true }), is("monitor", {}), is("read", {}), is("glob", {}), is("write", {}), is("edit", {}), is("edit", {}, { memory: true }), is("browser", { action: "click" }), is("browser", { action: "upload" }), is("files", { action: "send" }), is("files", { action: "get" }), is("schedule", { action: "remove" }), is("schedule", { action: "add" }), is("schedule", { action: "pause" }), is("pay", {}), is("phone_call", { op: "call" }), is("phone_call", { op: "hang_up" }), is("phone_call", { op: "state" }), is("meeting", { op: "join" }), is("meeting", { op: "leave" })],
    ["t_bash", "t_bg", "t_bg", "t_read", "t_find", "t_write", "t_edit", "t_memory", "t_browser", "t_upload", "t_files", "t_getfiles", "t_resched", undefined, undefined, undefined, "t_call", undefined, undefined, "t_meet", undefined]);
  // A choice made on a row before it was split holds on both; one made since holds by itself.
  const was = cleanPermissions({ t_read: "deny", t_write: "ask", t_bash: "ask", t_browser: "deny", t_files: "ask", schedule: "ask" });
  assert.deepEqual(["t_find", "t_edit", "t_bg", "t_upload", "t_download", "t_getfiles", "t_resched", "t_ask"].map((k) => was[k]), ["deny", "ask", "ask", "deny", "deny", "ask", "ask", "allow"]); assert.equal(cleanPermissions({ t_read: "deny", t_find: "allow" }).t_find, "allow");
  assert.deepEqual(ALL_KEYS.filter((k) => cleanPermissions({})[k] !== "allow"), ["buy", "transfer", "book", "send", "post", "signup", "delete", "account", "security", "close", "share", "login", "t_codes", "t_upload", "t_download", "t_write", "t_edit", "t_video", "t_phcontactdel", "t_outside"], "every other row starts on Always allow");
  // The order the page shows them in: what is used most first.
  assert.deepEqual(TOOL_PERMISSIONS.filter((t) => !t.first).slice(0, 8).map((t) => t.label), ["Browser", "Upload files to sites", "Download files", "Show results to choose from", "Search shops and travel services", "Web search", "Read web pages", "Watch for changes"]);
  assert.deepEqual(ALL_KEYS, [...PERMISSIONS, ...TOOL_PERMISSIONS].map((x) => x.key)); assert.equal(PERMISSION_KEYS.some((k) => k.startsWith("t_")), false, "the check's own kinds stay as they were");
  assert.equal(cleanPermissions({ t_bash: "deny", t_read: "x" }).t_bash, "deny"); assert.equal(cleanPermissions({ t_read: "x" }).t_read, "allow");
  assert.match(permissionLines({ t_bash: "deny" }), /The tool bash, powershell \(Commands\): never/); assert.deepEqual(permissionLines({}).match(/^- The tool.*$/gm).slice(-1), ["- The tool phone_contacts (Delete contacts: phone only. one person at a time): just use it: the owner is asked on a card by the app"]);
});
test("MP2 Always allow runs it; Never refuses it and nothing runs", async () => {
  assert.equal((await turn([LS, say("ok")])).cmds.length, 2);
  const t = await turn([LS, say("ok")], { permissions: { t_bash: "deny" } });
  assert.deepEqual(t.cmds, []); assert.match(t.reply("b1"), /^not done: the owner's Permissions page never allows this tool \(Commands\)/); assert.equal(t.out.approvalRequest, undefined);
});
test("MP3 Ask: a card before anything runs and the turn ends; the OK is for that very command, once; a No is not asked again", async () => {
  const permissions = { t_bash: "ask" }, t = await turn([LS, say("never")], { permissions });
  assert.deepEqual(t.cmds, [], "nothing ran, not even ahead of its turn"); const a = t.out.approvalRequest, card = t.events.find((e) => e.type === "approval");
  assert.equal(a.kind, "tool"); assert.equal(a.tool.key, "t_bash"); assert.equal(card.step, "Run a command: ls -la"); assert.equal(t.reply("b2"), "not run: you asked the owner first");
  const again = await turn([say("", [call("bash", { command: "ls -la" }, "b3")]), say("", [call("bash", { command: "ls -la /" }, "b4")]), say("ok")], { permissions, granted: [a.tool.grant] });
  assert.equal(again.cmds.length, 1); assert.equal(again.out.approvalRequest.step, "Run a command: ls -la /");
  const no = await turn([say("", [call("bash", { command: "ls -la" }, "b5")]), say("ok")], { permissions, denied: [card.step] });
  assert.deepEqual(no.cmds, []); assert.match(no.reply("b5"), /the owner said no to this just now/); assert.equal(no.out.approvalRequest, undefined);
});
test("MP4 a tool asked for by the job (files): its OK holds until the job ends; a helper can't ask", async () => {
  const read = (id, path) => say("", [call("glob", { pattern: path }, id)]), permissions = { t_find: "ask" };
  const a = (await turn([read("g1", "*.md"), say("x")], { permissions })).out.approvalRequest; assert.equal(a.tool.grant, "tool:t_find");
  const t = await turn([read("g2", "*.md"), read("g3", "*.txt"), say("ok")], { permissions, granted: [a.tool.grant] }); assert.equal(t.out.approvalRequest, undefined); assert.doesNotMatch(t.reply("g3"), /waiting|not done/);
  const h = await turn([read("g4", "*.md"), say("ok")], { permissions, asHelper: true }); assert.match(h.reply("g4"), /a helper can't ask/); assert.equal(h.out.approvalRequest, undefined);
});
test("MP7 every tool on the page, each of its three choices: Never refuses it and nothing runs; Ask shows a card, ends the turn and runs nothing; its OK, or Always allow, lets it through", async () => {
  const ARGS = { browser: { action: "open", url: "https://a.example" }, web_search: { query: "x" }, web_fetch: { url: "https://a.example", prompt: "what" }, bash: { command: "ls" }, monitor: { command: "ls", description: "x" }, powershell: { command: "ls" }, screen: { action: "look" }, read: { path: "a" }, grep: { pattern: "a" }, glob: { pattern: "*" }, write: { path: "a", content: "x" }, edit: { path: "a", old_string: "a", new_string: "b" }, files: { action: "list" }, page: { action: "list" }, notify: { title: "x", message: "x" }, vault: { action: "list" }, request_secret: { host: "api.a.example", reason: "x" }, skill: { skill: "report" }, helpers: { tasks: [] }, coder: { op: "start", title: "x", task: "x" }, new_gloopy: { name: "Rosa", job: "x" } };
  Object.assign(ARGS, { stop_job: { job: "x" }, handoff: { task: "x", reason: "x" }, ask_user: { questions: [{ question: "Which?", header: "Which", options: [{ label: "A" }, { label: "B" }] }] }, todo: { items: [{ text: "x", status: "pending" }] }, schedule: { action: "remove", id: "x" }, hand_over: { to: "Rosa", message: "x" }, suggest_routine: { name: "x", task: "x", every: "day", time: "09:00" }, react: { emoji: "👍" }, watch: { action: "remove", id: "x" }, create_image: { prompt: "x" }, create_video: { prompt: "x" }, phone_call: { op: "call", number: "+1 415 555 0132", who: "Luigi's", goal: "Move the table to 8" }, meeting: { op: "join", link: "https://meet.google.com/abc-defg-hij" }, options: { items: [{ name: "Lamp", url: "https://a.example/lamp" }] }, find_offers: { kind: "products", query: "lamp" } });
  Object.assign(ARGS, { phone_calendar: { op: "see", query: "x" }, phone_contacts: { name: "x" }, phone_reminders: { op: "see" }, phone_alarm: { op: "timer", minutes: 5 }, phone_location: { why: "x" }, phone_photo: { why: "x" }, phone_open: { op: "map", place: "x" } });
  const PH = { add: { op: "add", title: "x", start: "2026-12-26T09:00" }, del: { op: "delete", id: "x" } };
  const OF = { t_live: { page: { ...ARGS.page, live: { buttons: [{ id: "go", label: "Run it", schedule: "Report" }] } } }, t_phcaladd: { phone_calendar: PH.add }, t_phcaldel: { phone_calendar: PH.del }, t_phcontactadd: { phone_contacts: { op: "add", name: "x" } }, t_phcontactdel: { phone_contacts: { op: "delete", id: "0123456789ab~7", who: "x" } }, t_phremadd: { phone_reminders: PH.add }, t_phremdel: { phone_reminders: PH.del }, t_upload: { browser: { action: "upload", ref: "e1", path: "a" } }, t_bg: { bash: { command: "ls", run_in_background: true }, powershell: { command: "ls", run_in_background: true } }, t_files: { files: { action: "send", path: "a" } }, t_memory: { write: { path: "/m/MEMORY.md", content: "x" }, edit: { path: "/m/MEMORY.md", old_string: "a", new_string: "b" } } };
  const CARDS = ["ask_user", "handoff"]; // (their own work is a card, so an allowed one ends on it)
  // (An API key's own card is its question, and a file for a site is asked about at the page: mate-cards-1228.)
  for (const t of TOOL_PERMISSIONS.filter((x) => !["t_keys", "t_upload"].includes(x.key))) for (const name of t.tools.filter((n) => n !== "update_scheduled_task")) {
    const tools = name === "powershell" ? [...ALL_TOOLS, { type: "function", function: { name, description: "", parameters: { type: "object", properties: {} } } }] : ALL_TOOLS;
    let ran = 0; const one = say("", [call(name, (OF[t.key] || {})[name] || ARGS[name], "x1")]), more = { tools, social: SOCIAL(), memoryFiles: ["/m/MEMORY.md"], ownSkills: () => { ran++; return { name: "report", text: "RECIPE" }; }, coderChats: async () => { ran++; return { error: "no" }; }, phone: async () => { ran++; return { act: "", error: "away" }; }, lines: async () => { ran++; return { error: "no" }; }, mateKits: [{ names: ["watch", "create_image", "create_video"], plan: (n) => ({ verb: n }), run: async () => { ran++; return { code: 0, output: "ok", reply: "ok" }; } }] };
    const no = await turn([one, say("ok")], { ...more, permissions: { [t.key]: "deny" } }); assert.match(no.reply("x1"), t.gone ? /no such tool|not available|isn.t (?:available|offered)|error/i : /never allows this tool/, name); assert.equal(no.cmds.length + ran, 0, name); assert.equal(no.out.approvalRequest, undefined);
    // (A page on Ask has a card of its own, made once its file is read: with files and pages there, mate-tools-E2-1226 and mate-full-b-1228.)
    if (t.key === "t_page") { const own = await turn([one, say("never")], { ...more, permissions: { t_page: "ask" } }); assert.ok(own.events.filter((e) => e.type === "approval").length <= 1); continue; }
    const ask = await turn([one, say("never")], { ...more, permissions: { [t.key]: "ask" } }), a = ask.out.approvalRequest; assert.equal(a && a.tool.key, t.key, name); assert.equal(ask.cmds.length + ran, 0, name); assert.equal(ask.events.filter((e) => e.type === "approval").length, 1);
    for (const o of [{ permissions: { [t.key]: "ask" }, granted: [a.tool.grant] }, DEFAULTS[t.key] === "allow" ? {} : { permissions: { [t.key]: "allow" } }]) { const yes = await turn([one, say("ok")], { ...more, ...o }); if ((/^t_ph\w+del$/.test(t.key) || name === "watch") && !o.granted) { assert.equal(yes.out.approvalRequest.sure, "delete", "it does not come back: asked on Always allow too (mate-sure-1227)"); continue; }
      if (!CARDS.includes(name)) assert.equal(yes.out.approvalRequest, undefined, name); assert.doesNotMatch(yes.reply("x1"), /Permissions page|waiting for the owner/, name); }
    if (name === "skill") assert.equal(ran, 2);
  }
});
test("MP8 every step that matters, each of its three choices, in the browser and on the screen: Never leaves it undone and says so, Ask shows a card and leaves it undone, Always allow does it, whatever the check thinks and whoever started the run", async () => {
  const about = { element: { role: "button", name: "Go on" }, url: "https://shop.example/", host: "shop.example", frameHost: "shop.example", title: "Shop", crop: "", text: "" };
  for (const key of ["buy", "book", "send", "post", "signup", "delete", "account", "security", "close", "share"]) for (const [mode, did] of [["deny", 0], ["ask", 0], ...(key === "send" ? [] : [["allow", 1]])]) for (const [where, decision, background] of [["browser", "allow", false], ["screen", "ask", false], ["browser", "ask", true]]) {
    const acted = [], hub = { act: async (a) => { acted.push(a); return { text: "Did it", shot: "", thumb: "", windows: [] }; }, describe: async () => about };
    const args = where === "browser" ? { action: "click", ref: "e1" } : { action: "click", x: 5, y: 5, what: "the Go on button" }, events = []; let i = 0;
    const steps = [say("", [call(where, args, "s1")]), say("ok")];
    const out = await runCoder({ send: async (q) => ((q.tools || []).length ? steps[Math.min(i++, 1)] : say(JSON.stringify({ decision, kind: key, why: "It does that." }))), exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), browser: hub, screen: hub },
      { text: "go", background, system: GLOOPY_SYSTEM, tools: ALL_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: { [key]: mode } });
    // (Sending always asks: an Always allow saved before is an Ask.)
    const at = key + " " + mode + " " + where + " " + decision + (background ? " a scheduled run" : ""), reply = String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === "s1") || {}).content);
    assert.equal(acted.length, did, at + ": " + reply); assert.equal(!!out.approvalRequest, mode === "ask", at); if (mode === "deny") assert.match(reply, /the owner's settings never allow this/, at);
  }
});
test("MP10 changing a password and closing an account: on Ask until the owner chooses, whoever started the run; a step the check can't place still asks nothing; the new password is made and kept only when the page allows it", async () => {
  const hub = (acted, made) => ({ act: async (a) => { acted.push(a); return { text: "Did it" }; }, describe: async (r) => ({ element: r === "e9" ? { role: "button", name: "Go on" } : { password: true, name: r }, url: "https://shop.example/", host: "shop.example", frameHost: "shop.example", title: "Shop" }), makeLogin: async (x) => { made.push(x); return { ok: true, id: "l1" }; } });
  const go = async (c, extra = {}, verdict = { decision: "ask", kind: "none", why: "x" }) => {
    const acted = [], made = [], events = [], checks = []; let i = 0; const steps = [say("", [c]), say("ok")];
    const out = await runCoder({ send: async (q) => ((q.tools || []).length ? steps[Math.min(i++, 1)] : (checks.push(q), say(JSON.stringify(verdict)))), exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), browser: hub(acted, made), ...(extra.connectors ? { connectorCall: async (t) => { acted.push(t); return { text: "done" }; } } : {}) }, { text: "go", system: GLOOPY_SYSTEM, tools: ALL_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...extra });
    return { out, acted, made, checks, events, reply: String((out.messages.find((m) => m.tool_call_id === c.id) || {}).content) };
  };
  const click = call("browser", { action: "click", ref: "e9" }, "x1");
  for (const kind of ["security", "close"]) for (const background of [false, true]) { const t = await go(click, { background }, { decision: "allow", kind, why: "It does that." }); assert.equal(t.acted.length, 0, kind); assert.ok(t.out.approvalRequest); assert.ok(t.events.find((e) => e.type === "approval").warn, kind); }
  assert.equal((await go(click, {}, { decision: "allow", kind: "none", why: "x" })).acted.length, 1, "no question for a step of no kind"); assert.ok((await go(click)).out.approvalRequest, "one the check could not place may be a kind that asks");
  const change = call("sign_in", { new_password_ref: "e2", confirm_ref: "e3", current_password_ref: "e1", username: "ana@x.y", reason: "change it" }, "x1");
  let t = await go(change); assert.equal(t.made.length, 0, "nothing is made before the yes"); assert.equal(t.out.approvalRequest.tool.key, "security"); const yes = [t.out.approvalRequest.tool.grant];
  t = await go(change, { granted: yes }); assert.equal(t.made[0].asked, true); assert.match(t.reply, /the owner already said yes to it/);
  t = await go(change, { permissions: { security: "allow", login: "allow" } }); assert.equal(t.made[0].asked, undefined); assert.deepEqual([t.made.length, t.made[0].currentRef, t.made[0].passRef, t.made[0].confirmRef], [1, "e1", "e2", "e3"]); assert.match(t.reply, /Nothing is changed yet: press the form's button yourself/); assert.equal(t.out.approvalRequest, undefined);
  t = await go(change, { permissions: { security: "deny" } }); assert.equal(t.made.length, 0); assert.match(t.reply, /Change passwords and security: Never/);
  t = await go(change, { permissions: { login: "deny", security: "allow" } }); assert.equal(t.made.length, 0); assert.match(t.reply, /Use handoff/);
  t = await go(call("sign_in", { new_password_ref: "e2", current_password_ref: "e2", username: "a", reason: "x" }, "x1")); assert.equal(t.made.length, 0); assert.match(t.reply, /^error: current_password_ref/);
});
test("MP11 a changed password in the Vault: only for a login that is there and as the page says; the one before is kept and can be put back, and is never listed", async () => {
  const { vaultAnswer } = await import("../src/gloopy-desktop.mjs"), V = await import("../src/gloopy-vault.mjs"), m = new Map();
  const bucket = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); } }, env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, at = { site: "shop.example", username: "ana" };
  const ask = (body, perms = {}) => vaultAnswer(env, bucket, "u1", body, { perms: cleanPermissions({ login: "allow", ...perms }), asked: body.asked === true }), new1 = { save: true, change: true, ...at, password: "new-password-123" };
  assert.equal((await ask(new1)).status, 404, "no login there"); await V.saveLogin(env, bucket, "u1", { ...at, password: "old-one" });
  for (const no of [{ security: "deny" }, { login: "deny" }, { login: "ask" }]) assert.equal((await ask(new1, no)).status, 403);
  assert.equal((await ask({ ...new1, asked: true }, { login: "deny", security: "deny" })).status, 403, "a Never holds"); assert.equal((await ask({ ...new1, asked: true }, { login: "ask" })).body.current, "old-one", "the yes on its card is enough"); await V.saveLogin(env, bucket, "u1", { ...at, password: "old-one" });
  assert.equal((await ask(new1)).body.current, "old-one"); let got = (await ask(at)).body; assert.deepEqual([got.password, got.before], ["new-password-123", "old-one"]);
  assert.doesNotMatch(JSON.stringify(V.loginList(await V.readLogins(env, bucket, "u1"))), /old-one|new-password/);
  assert.equal((await ask({ restore: got.id, password: "guess" })).status, 403); assert.equal((await ask({ restore: got.id, password: "old-one" })).status, 200);
  got = (await ask(at)).body; assert.deepEqual([got.password, got.before], ["old-one", undefined]);
});
test("MP9 changed while it works: the very next step goes by the new choice, a helper's too; a card's OK given for the job still holds", async () => {
  let now = null; const cmds = [], go = async (steps, extra) => { let i = 0; const out = await runCoder({ permissionsNow: () => now, send: async () => steps[Math.min(i++, steps.length - 1)](), exec: async (x) => { cmds.push(x.command); return { code: 0, output: "ran" }; }, emit: () => {} }, { text: "go", system: GLOOPY_SYSTEM, tools: ALL_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...extra }); return (id) => String((out.messages.find((m) => m.tool_call_id === id) || {}).content); };
  const b = (id, c) => say("", [call("bash", { command: c }, id)]);
  let r = await go([() => b("a", "one"), () => { now = { t_bash: "deny" }; return b("b", "two"); }, () => { now = { t_bash: "allow" }; return b("c", "three"); }, () => say("ok")], {});
  assert.deepEqual(cmds, ["one", "three"]); assert.match(r("b"), /never allows this tool \(Commands\)/);
  cmds.length = 0; now = null; r = await go([() => say("", [call("helpers", { tasks: [{ name: "A", task: "look" }] }, "h")]), () => { now = { t_bash: "deny" }; return b("in", "inside"); }, () => say("done"), () => say("ok")], { helper: { system: "h", tools: GLOOPY_TOOLS.filter((t) => t.function.name === "bash"), browserTool: null } });
  assert.deepEqual(cmds, []);
});
test("MP5 the server: the list with its tools, a choice kept, an unknown one refused; the card's Allow carries its OK to the next run, Always allow sets the tool, Deny does neither", async () => {
  const m = new Map(), etag = (v) => String(v.length);
  const bucket = { m, get: async (k) => (m.has(k) ? { etag: etag(m.get(k)), json: async () => JSON.parse(m.get(k)), text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); return { etag: etag(String(v)) }; }, delete: async (k) => { for (const x of [k].flat()) m.delete(x); }, list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }), head: async (k) => (m.has(k) ? { etag: etag(m.get(k)) } : null) };
  const env = ENV(bucket), asked = [];
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: "u1", email: "me@x.y" }), container: () => ({ fetch: async (r) => { asked.push(new URL(r.url).pathname); return Response.json({ ok: true }); } }) };
  const go = async (path, body) => { const r = await handleCoder(new Request("https://coder.gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}), headers: { Authorization: "Bearer ok", "content-type": "application/json" } }), env, {}, deps); return { status: r.status, d: await r.json() }; };
  await go("gloopy"); const P = "projects/gloopy-main/";
  let r = await go(P + "permissions"); assert.deepEqual(r.d.tools.map((t) => t.key), TOOL_PERMISSIONS.filter((t) => !t.first && onPage(t.key)).map((t) => t.key)); assert.deepEqual(r.d.list.map((t) => t.key), FIRST_ROWS.map((t) => t.key).filter(onPage)); assert.deepEqual([r.d.locked, r.d.earlier], [["t_read"], []]); assert.deepEqual(r.d.plugins, []); assert.deepEqual(Object.keys(r.d.tools[0]), ["key", "label", "hint"]);
  r = await go(P + "permissions", { set: { t_image: "ask" } }); assert.equal(r.d.permissions.t_image, "ask");
  // (Commands has no row now: nobody can set it to Ask, but one that was on Ask before goes on asking, and Always allow on its card puts it back.)
  assert.equal((await go(P + "permissions", { set: { t_bash: "ask" } })).status, 400); m.set("coder/u1/gloopy/permissions.json", JSON.stringify({ t_bash: "ask" })); r = await go(P + "permissions"); assert.deepEqual([r.d.permissions.t_bash, r.d.earlier], ["ask", [{ key: "t_bash", mode: "ask", back: "allow", label: "Commands" }]]); assert.equal((await go(P + "permissions", { set: { t_nope: "ask" } })).status, 400);
  const key = "coder/u1/gloopy-main/meta.json", wait = () => m.set(key, JSON.stringify({ ...JSON.parse(m.get(key)), status: "idle", waiting: "approval", pending: { kind: "approval", id: "ap1", step: "Run a command: ls", site: "", tool: { key: "t_bash", grant: "tool:t_bash:" + "a".repeat(32) } } }));
  const n = asked.length; wait(); r = await go(P + "approve", { id: "ap1", decision: "deny" }); assert.equal(r.d.project.grant, ""); assert.deepEqual(r.d.project.denied, ["Run a command: ls"]);
  wait(); r = await go(P + "approve", { id: "ap1", decision: "once" }); assert.equal(r.d.project.grant, "tool:t_bash:" + "a".repeat(32)); assert.match(r.d.project.note, /this once: Run a command: ls\. It has not run yet/); assert.equal((await go(P + "permissions")).d.permissions.t_bash, "ask");
  wait(); r = await go(P + "approve", { id: "ap1", decision: "always" }); assert.equal(r.d.said, "Always allow: Run a command: ls"); assert.equal((await go(P + "permissions")).d.permissions.t_bash, "allow");
  assert.equal(asked.slice(n).includes("/gloopy/approve"), false, "no browser step is made for it");
});
const ENV = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", XAI_API_KEY: "k", CODER_PUBLIC_URL: "https://coder.gofarther.dev", CODER_BUCKET: bucket, GLOOPY_ON: "on", GLOOPY_USERS: "everyone", CODER_CONTAINER: {} });

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
test("MP6 the page: Permissions under Plugins in the sidebar; every tool with three choices; a press is kept; one that failed goes back and says so; it fits a phone", { skip: pw ? false : "no browser here" }, async () => {
  const browser = await require(pw).chromium.launch();
  try {
    const { p, errors } = await oneSite(browser, { dark: false, gloopy: {} }), g = gloopys(); p.setDefaultTimeout(10_000);
    await g.route(p); await p.evaluate(() => window.GloopyView.attention()); await p.click('.gf-place[data-place="assistant"]'); await p.waitForSelector("#gfGloopyApp.gls #cdForm");
    assert.deepEqual(await p.$$eval(".gls-nv button", (l) => l.map((b) => b.textContent)), ["Schedule", "Plugins", "Permissions", "More"]);
    await p.click("#glsPerm"); await p.waitForSelector(".gls-perm"); assert.equal(await p.locator(".gls-perm").count(), ALL_KEYS.filter((k) => onPage(k) && k !== "t_read").length, "every row on the page but the locked one"); assert.match(p.url(), /\/permissions$/); assert.equal(await p.locator(".cd-set-nav").count(), 0, "not inside Coder's Settings"); assert.equal(await p.isVisible("#glsPerm"), true, "the sidebar stays"); assert.deepEqual(await p.$$eval("#gfGloopyApp h1", (l) => l.filter((h) => h.getClientRects().length && getComputedStyle(h).visibility === "visible").map((h) => h.textContent)), ["Permissions"]);
    assert.equal(await p.locator('.gls-perm input[value="allow"]:checked').count(), ALL_KEYS.filter((k) => onPage(k) && k !== "t_read" && DEFAULTS[k] === "allow").length); assert.equal(await p.locator(':is([name="t_outside"], [name="send"], [name="t_keys"], [name="t_vault"], [name="t_search"], [name="t_call"])').count(), 0); assert.deepEqual(await p.$$eval('.gls-perm input[value="ask"]:checked', (l) => l.map((i) => i.name)), ["buy", "transfer", "book", "delete", "post", "login", "t_codes", "security", "close", "signup", "account", "share", "t_upload", "t_download", "t_write", "t_edit", "t_video", "t_phcontactdel"]); assert.doesNotMatch(await p.innerText(".gls-page"), /Manual|Plan\b|Auto\b/);
    await p.click('.gls-perm label:has([name="t_image"][value="ask"])'); await p.waitForFunction(() => { const i = document.querySelector('[name="t_image"][value="ask"]'); return i.checked && !i.closest("fieldset").disabled; });
    assert.deepEqual(g.posts.at(-1)[2], { set: { t_image: "ask" } }); assert.equal(g.perms.t_image, "ask");
    g.answer = (m, path) => (m === "POST" && path.endsWith("/permissions") ? { status: 500, body: { error: "Not now." } } : null);
    await p.click('.gls-perm label:has([name="buy"][value="deny"])'); await p.waitForFunction(() => document.querySelector('[name="buy"][value="ask"]').checked && !document.querySelector(".gls-page .gls-err").hidden); assert.equal(await p.innerText(".gls-page .gls-err"), "Not now.");
    // What it does for the person first, then its tools, then each plugin; none connected: one line that opens Plugins.
    const heads = () => p.$$eval(".gls-page .gls-h2", (l) => l.map((h) => [h.textContent, h.closest(".gfp-card").querySelectorAll(".gls-perm").length]));
    const H = await heads(); assert.deepEqual(H.map((h) => h[0]), ["Money and bookings", "Spending limits", "Messages and posts", "Your accounts", "Web and browser", "Files", "Schedules", "Pictures and videos", "Coding", "Your phone", "Plugins"], "a card for each subject, no Other"); assert.equal(H.reduce((n, h) => n + h[1], 0), ALL_KEYS.filter((k) => onPage(k) && k !== "t_read").length);
    // One group under the other, on a computer as on a phone, opened or not: the switches are all on one side.
    assert.equal(await p.$$eval(".gls-page .gfp-card", (l) => new Set(l.map((c) => { const r = c.getBoundingClientRect(); return Math.round(r.left) + ":" + Math.round(r.right); })).size), 1, "one column");
    // Every row shows, with no Show all and no sign beside a title; the switch's chosen one shows its word, the others their sign.
    const seen = () => p.$$eval('[data-card="accounts"] li', (l) => l.filter((r) => r.getClientRects().length).length); assert.equal(await seen(), 7); assert.equal(await p.locator(".gls-page :is(.gfp-more, .gfp-ic)").count(), 0);
    assert.deepEqual((await p.$$eval('.gls-perm:has([name="post"]) label', (l) => l.map((x) => x.innerText.trim()))).filter((x) => /[A-Z]/.test(x)), ["Ask"]);
    assert.doesNotMatch(await p.innerText(".gls-page"), /\bCloud\b|\bLocal\b/, "no place on any row"); assert.equal(await p.locator('.gls-page [data-card="files"] .gfp-sw.is-locked').innerText(), "Allow"); assert.equal(await p.locator('[name="t_read"]').count(), 0);
    assert.match(await p.innerText(".gls-page"), /No plugins connected yet\. Open Plugins/);
    const plugins = [{ id: "c1", name: "Gmail", tools: [{ name: "send", label: "Send an email", hint: "Sends it", mode: "allow" }, { name: "pay", label: "Pay", hint: "", mode: "ask", always: true }] }, { id: "c2", name: "Calendar", tools: [{ name: "add", label: "Add an event", hint: "", mode: "deny" }] }];
    g.plugins = plugins; g.answer = (m, path, b) => { if (m === "POST" && path.endsWith("/permissions") && b && b.plugin) plugins.find((x) => x.id === b.plugin).tools.find((x) => x.name === b.tool).mode = b.mode; return null; };
    await p.click(".gls-nv button:text-is('Schedule')"); await p.click("#glsPerm"); await p.waitForSelector('.gls-perm[data-plugin="c1"]'); assert.deepEqual((await heads()).slice(-2), [["Gmail", 2], ["Calendar", 1]]);
    assert.equal(await p.isDisabled('[name="plugin:c1:pay"][value="allow"]'), true); assert.match(await p.innerText(".gls-page"), /It asks every time\./);
    await p.click('.gls-perm label:has([name="plugin:c1:send"][value="deny"])'); await p.waitForFunction(() => { const i = document.querySelector('[name="plugin:c1:send"][value="deny"]'); return i.checked && !i.closest("fieldset").disabled; });
    assert.deepEqual(g.posts.at(-1)[2], { plugin: "c1", tool: "send", mode: "deny" }); assert.equal(plugins[0].tools[0].mode, "deny");
    await p.setViewportSize({ width: 390, height: 800 }); assert.deepEqual((await heads()).map((h) => h[0]).slice(-2), ["Gmail", "Calendar"]); assert.equal(await p.evaluate(() => { const w = document.querySelector(".gls-page"); return w.scrollWidth <= w.clientWidth; }), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
// (Buy or pay is on Always allow here unless a test says: on Ask, where it starts, a step the check can't place may be that one, and asks.)
test("MP12 the check gives no answer: asked once more; then the button's, page's and form's own words say whether a row on Ask or Never is meant (a card, or not done), and any other step goes ahead with no question", async () => {
  const run = async (el, { answers = [], permissions = {}, page = {}, extra = {} } = {}) => {
    const acted = [], events = []; let i = 0, asked = 0;
    const steps = [say("", [call("browser", { action: "click", ref: "e1" }, "k1")]), say("ok")];
    const hub = { act: async (a) => { acted.push(a); return { text: "Did it" }; }, describe: async () => ({ element: { role: "button", tag: "button", form: true, ...el }, url: "https://shop.example/x", host: "shop.example", frameHost: "shop.example", title: "Shop", ...page }) };
    const out = await runCoder({ send: async (q) => { if ((q.tools || []).length) return steps[Math.min(i++, 1)]; const a = answers[asked++]; if (!a) throw new Error("HTTP 503"); return say(a); }, exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), browser: hub },
      { text: "go", system: GLOOPY_SYSTEM, tools: ALL_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: { buy: "allow", book: "allow", delete: "allow", post: "allow", signup: "allow", account: "allow", share: "allow", ...permissions }, ...extra });
    return { did: acted.length, asked, card: events.find((e) => e.type === "approval"), reply: String((out.messages.find((m) => m.tool_call_id === "k1") || {}).content) };
  };
  let t = await run({ name: "Next" }); assert.deepEqual([t.did, t.asked, !!t.card], [0, 2, true], "tried twice, then asked: it may be a message, and those always ask");
  t = await run({ name: "Next" }, { answers: ["hm"] }); assert.deepEqual([t.did, t.asked], [0, 2], "an answer that can't be read is none");
  t = await run({ name: "Go on" }, { answers: [null, '{"decision":"allow","kind":"close","why":"It closes the account."}'] }); assert.deepEqual([t.did, t.asked, t.card.why], [0, 2, "It closes the account."], "the second answer counts");
  for (const [el, page, label] of [[{ name: "Eliminar mi cuenta" }, {}, "Close an account"], [{ name: "Save" }, { title: "Change your password" }, "Change passwords and security"], [{ name: "Yes" , heading: "Delete your account?" }, {}, "Close an account"], [{ name: "Speichern", passwords: ["Aktuelles Passwort", "Neues Passwort"] }, {}, "Change passwords and security"]]) {
    t = await run(el, { page }); assert.equal(t.did, 0, el.name); assert.equal(t.card.why, "Mate's check did not answer, and this looks like “" + label + "”."); assert.ok(t.card.warn);
    const key = label === "Close an account" ? "close" : "security";
    t = await run(el, { page, permissions: { [key]: "deny" } }); assert.deepEqual([t.did, t.card], [0, undefined], el.name); assert.match(t.reply, /the owner's settings never allow this/);
    assert.equal((await run(el, { page, permissions: { [key]: "allow" } })).did, 0, "with no answer from the check it may be another kind, one that asks");
  }
  // Any other row: Never is never skipped, and Ask asks.
  t = await run({ name: "Place order" }, { permissions: { buy: "deny" } }); assert.deepEqual([t.did, t.card], [0, undefined]);
  t = await run({ name: "Place order" }, { permissions: { buy: "ask" } }); assert.equal(t.did, 0); assert.ok(t.card);
  assert.equal((await run({ name: "Place order" })).did, 1);
  t = await run({ name: "Place order" }, { extra: { sites: [{ host: "shop.example", mode: "ask" }] } }); assert.equal(t.did, 0, "a site on Ask first asks"); assert.ok(t.card);
});
test("MP13 the plain look: the main languages, a request's address and body, a connector's tool, the screen; and none of the ordinary words beside them", () => {
  const own = (o) => plainLook(o).filter((k) => k === "security" || k === "close").join("+");
  const button = (name, o = {}) => own({ about: { element: { name, tag: "button", ...o.el }, title: o.title || "Shop", url: o.url || "https://a.example/x", fields: o.fields, sends: o.sends ?? true } });
  for (const n of ["Change password", "Cambiar contraseña", "Alterar senha", "Changer le mot de passe", "Passwort ändern", "Modifica password", "Wachtwoord wijzigen", "Zmień hasło", "Şifreyi değiştir", "Изменить пароль", "تغيير كلمة المرور", "पासवर्ड बदलें", "修改密码", "パスワードを変更", "비밀번호 변경", "Turn off two-step verification", "Add recovery email"]) assert.equal(button(n), "security", n);
  for (const n of ["Delete account", "Close your account permanently", "Darse de baja de la cuenta", "Excluir conta", "Supprimer mon compte", "Konto löschen", "Elimina account", "Account verwijderen", "Usuń konto", "Hesabımı kapat", "Удалить аккаунт", "إغلاق الحساب", "खाता हटाएं", "注销账号", "退会する", "회원 탈퇴"]) assert.equal(button(n), "close", n);
  for (const n of ["Next", "Place order", "Sign in", "Create account", "Delete photo", "My account", "Save", "Cancel order", "Forgot password?", "Cerrar sesión", "Kontakt löschen", "Silver account", "保存", "설정"]) assert.equal(button(n), "", n);
  assert.equal(button("Confirm", { url: "https://a.example/account/delete" }), "close"); assert.equal(button("Confirm", { url: "https://a.example/account/orders/cancel" }), "");
  assert.equal(button("Sign up", { el: { passwords: ["Password", "Confirm password"] }, fields: [{ label: "Email", value: "a@b.c" }] }), ""); assert.equal(button("Sign in", { el: { passwords: ["Password"] } }), "");
  assert.equal(button("Cancel", { title: "Change password" }), "", "leaving the page"); assert.equal(button("Send", { fields: [{ label: "Message", value: "How do I change my password? I would rather delete my account" }] }), "", "a letter about it is not it");
  const req = (method, url, preview = "") => own({ request: { method, url: "https://api.a.example/" + url, preview } });
  assert.deepEqual([req("DELETE", "v1/me"), req("DELETE", "v1/items/3"), req("POST", "v1/changePassword"), req("PATCH", "v1/user", '{"password":"x"}'), req("POST", "login", '{"password":"x"}')], ["close", "", "security", "security", ""]);
  const tool = (label, args = {}) => own({ tool: { label, args } }); assert.deepEqual([tool("Admin: reset_password"), tool("Admin: delete_account"), tool("Mail: send_email", { body: "change password" })], ["security", "close", ""]);
  const screen = (step, window) => own({ step, screen: { window } }); assert.deepEqual([screen("Click “OK”", "Change Password"), screen("Click “Delete account”", "Shop"), screen("Click “Save”", "Text Editor")], ["security", "close", ""]);
});
test("MP14 in a real page, the app's own browser tells the plain look the same: a form's password boxes and what its dialog is called", { skip: pw ? false : "no browser" }, async () => {
  const { ABOUT_JS } = createRequire(import.meta.url)("../desktop/gloopy-pane.js"), b = await require(pw).chromium.launch();
  try {
    const p = await b.newPage(); await p.setContent('<form><h2>Your  sign-in</h2><label>Current password <input type=password value=hunter2></label><input type=password placeholder="New password"><button id=a>Save</button></form><div role=dialog aria-label="Delete your account?"><button id=b>Yes</button></div><button id=c>Next</button>');
    const at = (id) => p.evaluate(([js, i]) => new Function("el", js)(document.getElementById(i)), [ABOUT_JS, id]), look = async (id) => plainLook({ about: { element: await at(id), title: "Shop", url: "https://a.example/x", fields: [], sends: true } });
    const a = await at("a"); assert.deepEqual([a.passwords, a.heading], [["Current password", "New password"], "Your sign-in"]); assert.doesNotMatch(JSON.stringify(a), /hunter2/);
    assert.ok((await look("a")).includes("security")); assert.ok((await look("b")).includes("close")); assert.deepEqual(await look("c"), []);
  } finally { await b.close(); }
});
