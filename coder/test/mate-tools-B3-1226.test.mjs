// MATE'S SIGN-IN, HAND-OVER, KEYS, VAULT AND HELPERS (2026-12-26), as an AI really calls them: values written as text, parts left out, the
// owner's Stop in the middle, and what the owner is told. The real turn loop with a list of answers for the AI and a pretend browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { runCoder, BROWSER_SAID_MAX } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS, HELPER_BROWSER_TOOL, hereTools } from "../container/gloopy-agent.mjs";
import { OUTLINE_MAX } from "../container/gloopy-browser.mjs";
import * as V from "../src/gloopy-vault.mjs";

const call = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }), end = { message: { role: "assistant", content: "Done." } };
// (The safety check's own question to the AI, which has no tools.)
const ALLOWED = { message: { role: "assistant", content: JSON.stringify({ decision: "allow", why: "", kind: "none", rule: "none" }) } };
async function turn(steps, deps = {}, extra = {}) {
  const events = []; let i = 0;
  const out = await runCoder({ send: async (q) => (q.tools && q.tools.length ? steps[Math.min(i++, steps.length - 1)] : ALLOWED), exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), ...deps },
    { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...extra });
  return { out, events, reply: (id) => String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content) };
}
const EL = { e1: { tag: "input", type: "email", name: "Email" }, e2: { tag: "input", type: "password", name: "Password", password: true }, e3: { tag: "button", name: "Sign in" }, e4: { tag: "input", type: "password", name: "New", password: true, most: 16 }, e5: { tag: "input", type: "password", name: "Short", password: true, most: 8 } };
/** A browser on shop.example that writes down what it was asked. */
function hub(o = {}) {
  const log = [];
  return { log, act: async (a) => { log.push(a); return { text: "Did: " + a.action + "\nPage: Shop\nAddress: https://shop.example/\n\n- text: hello" }; }, makeLogin: async (x) => { log.push({ make: x }); return { ok: true }; },
    describe: async (ref) => ({ url: "https://shop.example/", host: "shop.example", frameHost: "shop.example", title: "Shop", fields: [], element: ref ? { secure: true, ...EL[ref] } : null }), ...o };
}

test("MB10 yes, no and numbers written as text count, for the browser and a new password; a number where words are meant is its words", async () => {
  const b = hub(), r = await turn([call("browser", { action: "type", ref: "e1", text: 12345, submit: "true" }, "a"), call("browser", { action: "screenshot", full: "True" }, "b"), call("sign_in", { new_password_ref: "e4", username: "ana@x.example", length: "14", symbols: "false", reason: "account" }, "c"), end], { browser: b });
  assert.deepEqual([b.log[0].text, b.log[0].submit, b.log[1].full], ["12345", true, true], r.reply("a"));
  const bad = await turn([call("browser", { action: "select", ref: "e1", option: "Spain" }, "a"), end], { browser: hub({ act: async () => { throw new Error("no such choice"); } }) }); assert.equal(bad.events.find((e) => e.type === "bash").command, "“Spain”", "a step that failed says what it was");
  assert.deepEqual([b.log[2].make.length, b.log[2].make.symbols], [14, false]);
});

test("MB11 a made password fits the site's box; a length the tool can't make, or a box too short for one, is said before anything is kept", async () => {
  const b = hub(), r = await turn([call("sign_in", { new_password_ref: "e4", username: "ana", reason: "x" }, "a"), call("sign_in", { new_password_ref: "e5", username: "ana", reason: "x" }, "b"), call("sign_in", { new_password_ref: "e2", username: "ana", length: 8, reason: "x" }, "c"), call("sign_in", { password_ref: "e2", username_ref: "e3", reason: "x" }, "d"), call("sign_in", { password_ref: "e2", username_ref: "e2", reason: "x" }, "e"), end], { browser: b });
  assert.deepEqual(b.log.map((x) => x.make.length), [16]); assert.match(r.reply("b"), /at most 8 characters/); assert.match(r.reply("c"), /from 12 to 64/);
  for (const k of ["d", "e"]) assert.match(r.reply(k), /username_ref is not a field to type a username in/);
  assert.equal(r.events.some((e) => e.type === "signin"), false);
});

test("MB12 the owner's Stop ends a step that waits for its page, at once", async () => {
  let stop = false; const b = hub({ act: () => { setTimeout(() => { stop = true; }, 50); return new Promise((ok) => setTimeout(() => ok({ text: "late" }), 6000).unref()); } }), t0 = Date.now();
  const r = await turn([call("browser", { action: "open", url: "https://slow.example/" }, "a"), end], { browser: b, stopped: async () => stop });
  assert.equal(r.out.status, "stopped"); assert.ok(Date.now() - t0 < 3000); assert.match(r.reply("a"), /stopped by the owner while it ran: it may have been done/);
});

test("MB13 a page's outline reaches Mate whole: nothing is cut from its middle", async () => {
  const lines = Array.from({ length: 300 }, (_, i) => "- button \"Number " + i + "\" [ref=e" + i + "]").join("\n").slice(0, OUTLINE_MAX), b = hub({ act: async () => ({ text: "Did: Looked at the page\nPage: P\nAddress: https://shop.example/\n\n" + lines + "\n" + "- text: a frame\n".repeat(300) }) });
  const r = await turn([call("browser", { action: "look" }, "a"), end], { browser: b }); assert.doesNotMatch(r.reply("a"), /characters not shown/); assert.match(r.reply("a"), /"Number 200"/); assert.ok(OUTLINE_MAX + 3000 < BROWSER_SAID_MAX);
});

test("MB14 nothing to hand over with no page open; a key no site would ever be sent is not asked for; one that is, is", async () => {
  const blank = hub({ describe: async () => ({ url: "about:blank", host: "", frameHost: "", title: "", element: null, fields: [] }) });
  let r = await turn([call("handoff", { task: "Solve the CAPTCHA", reason: "x" }, "a"), end], { browser: blank }); assert.match(r.reply("a"), /no page is open in your browser/); assert.equal(r.events.some((e) => e.type === "handoff"), false);
  r = await turn([call("handoff", { task: "Solve the CAPTCHA", reason: "x", signs_in: "true" }, "a"), end], { browser: hub() }); assert.equal(r.events.find((e) => e.type === "handoff").signsIn, true);
  r = await turn([call("request_secret", { host: "api.github.com", reason: "issues" }, "a"), end]); assert.match(r.reply("a"), /never sent to api\.github\.com/); assert.doesNotMatch(r.reply("a"), /Coder/); assert.equal(r.events.some((e) => e.type === "secret"), false);
  r = await turn([call("request_secret", { host: "api.weather.example", reason: "forecast" }, "a"), end]); assert.equal(r.events.find((e) => e.type === "secret").host, "api.weather.example");
});

test("MB15 helpers: a part with no task or one too long is said, never dropped or cut; the tools offer nothing that does nothing", async () => {
  const helper = { system: "h", tools: [], context: "" }, ask = (tasks) => turn([call("helpers", { tasks }, "a"), end], {}, { helper });
  assert.match((await ask([{ name: "A", task: "look" }, { name: "B" }])).reply("a"), /part 2 of tasks has no task/); assert.match((await ask([{ name: "A", task: "x".repeat(4001) }])).reply("a"), /part 1 is over 4,000 characters/);
  assert.match((await ask({ name: "A", task: "look" })).reply("a"), /give tasks: 1 to 4/); assert.match((await ask([{ name: "", task: "look" }])).reply("a"), /HELPER “Helper 1” \(finished\)/);
  const props = (t) => Object.keys(t.function.parameters.properties); assert.deepEqual(["path", "submit_ref"].filter((k) => props(HELPER_BROWSER_TOOL).includes(k)), []); assert.equal(props(hereTools().find((t) => t.function.name === "browser")).includes("full"), false);
  assert.ok(props(GLOOPY_TOOLS.find((t) => t.function.name === "browser")).includes("full"));
});

test("MB16 the same contact kept twice is one entry, and a full Vault never lets an old one go unsaid", async () => {
  const b = bucketOf(), env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, me = { name: "Zoë 😀", line1: "Rua 1", city: "Porto" };
  const a = await V.saveContact(env, b, "u", me), again = await V.saveContact(env, b, "u", { ...me }); assert.equal(again.item.id, a.item.id); assert.equal((await V.readContacts(env, b, "u")).length, 1);
  for (let i = 1; i < V.CONTACTS_MAX; i++) assert.ok((await V.saveContact(env, b, "u", { name: "N" + i })).item); assert.match((await V.saveContact(env, b, "u", { name: "One more" })).error, /the most there can be/); assert.equal((await V.readContacts(env, b, "u"))[0].id, a.item.id);
});
