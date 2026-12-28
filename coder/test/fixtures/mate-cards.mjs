// EVERY CARD A MATE ASKS WITH, MADE BY ITS REAL TURN (2026-12-28), for mate-cards-1228 and mate-perms-page-1228: the browser, the check and
// the work folder are stand-ins that say what they are given here. No network, no model.
import { runCoder } from "../../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../../container/gloopy-agent.mjs";

export const call = (name, args, id = "x1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
export const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
/** What the browser says of the element pressed: on `host`, with the form's `fields`. */
export const page = (host, element, fields, more = {}) => ({ element, url: "https://" + host + "/x", host, frameHost: host, title: "Page", crop: "", text: "", ...(fields ? { sends: true, fields } : {}), ...more });
/** One turn. `about`: a page, or a function of the element's number. `verdict`: the check's answer. `files`: what the work folder has. */
export async function turn(steps, { verdict = { decision: "allow", kind: "none", why: "" }, about = page("shop.example", { role: "button", name: "Go on" }), files = {}, act = () => ({ text: "Did: Clicked “Go on”\nPage: Page\nAddress: https://shop.example/x\n", shot: "", thumb: "" }), hub = {}, deps = {}, watch = null, ...input } = {}) {
  const events = [], acted = [], ran = [], checks = []; let i = 0;
  const exec = async ({ command }) => {
    let q = {}; try { q = JSON.parse(Buffer.from(String(command).split(" ").pop(), "base64").toString("utf8")); } catch { /* a command of its own */ }
    if (q.tool === "send_file") { const f = files[q.args.path]; return f === undefined ? { code: 1, output: "error: no such file: " + q.args.path + ". Note: your current working directory is /work." } : { code: 0, output: JSON.stringify({ path: q.args.path, name: q.args.path.split("/").pop(), size: f, data: "aGVsbG8=" }) }; }
    ran.push(q.tool ? q : command); return { code: 0, output: q.tool === "save_file" ? "files/" + q.args.name : "ran" };
  };
  const browser = { describe: async (ref) => (typeof about === "function" ? about(ref) : about), act: async (a) => { acted.push(a); return act(a, acted.length); }, words: async () => "", hide: async () => true, stage: async (x) => ({ staged: "u0123456789ab", name: x.name, size: 1 }), collect: async () => null, ...hub };
  const out = await runCoder({ send: async (q) => { if ((q.tools || []).length) { if (watch) watch(q); return steps[Math.min(i++, steps.length - 1)]; } checks.push(q); return say(JSON.stringify(verdict)); }, exec, emit: (e) => events.push(e), browser, ...deps },
    { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...input });
  return { out, events, acted, ran, checks, card: (events.findLast((e) => e.type === "approval") || {}).card, asked: events.filter((e) => ["approval", "signin", "handoff", "secret"].includes(e.type)), pending: out.approvalRequest, reply: (id = "x1") => String((out.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content) };
}
export const click = say("", [call("browser", { action: "click", ref: "e1" })]);
const is = (kind, more = {}) => ({ decision: "allow", kind, why: "It does that.", ...more });
const f = (label, value, kind = "text", more = {}) => ({ label, value, kind, ...more });
const LOGIN = { id: "l1", site: "cityelectric.com", username: "ana@example.com" };
const REAL = { real: "yes", service: "City Electric", why: "", use: "signin" };
// (An inbox that is connected, for the code a site emails.)
const MAIL = ["search_emails", "read_email"].map((tool) => ({ name: "mcp__mail__" + tool, label: "Mail: " + tool, connector: "Mail", server: "c1", tool, readOnly: true, perm: "allow", description: tool, parameters: { type: "object", properties: tool === "read_email" ? { message_id: { type: "string" } } : { query: { type: "string" }, limit: { type: "number" } } } }));
const signin = say("", [call("sign_in", { password_ref: "e7", username_ref: "e8", submit_ref: "e9", reason: "To see your bills" })]);
const boxes = (host) => (ref) => page(host, ref === "e7" || /^p/.test(ref) ? { password: true, name: "Password" } : { role: "button", name: ref === "e9" ? "Sign in" : "Email" });
export const CHANGE = say("", [call("sign_in", { new_password_ref: "p2", confirm_ref: "p3", current_password_ref: "p1", username: "ana@example.com", reason: "You asked me to change it" })]);

/** name → what its turn is given. Each ends on its one card. */
export const CARDS = {
  post: [[click], { verdict: is("post"), about: page("google.com", { role: "button", name: "Post review" }, [f("5 stars", "chosen", "radio"), f("Your review", "Great pasta and very kind people. We had a table by the window and we’ll be back.", "textarea")]) }],
  login: [[signin], { verdict: REAL, savedLogins: [LOGIN], about: boxes("cityelectric.com") }],
  codes: [[say("", [call("sign_in", { code_ref: "e5", reason: "To finish signing in" })])], { verdict: REAL, connectors: MAIL, deps: { mcp: async () => ({ text: JSON.stringify({ emails: [] }) }) }, about: page("cityelectric.com", { tag: "input", type: "text", role: "textbox", name: "Code", card: "", secure: true, heading: "" }), hub: { words: async () => "Enter the code we emailed to a•••@example.com", fillCode: async () => ({ ok: true }) } }],
  password: [[CHANGE], { about: boxes("cityelectric.com"), hub: { makeLogin: async () => ({ ok: true, id: "l1" }) } }],
  close: [[click], { verdict: is("close", { forever: "yes", gone: "the account" }), about: page("cityelectric.com", { role: "button", name: "Close my account" }) }],
  signup: [[click], { verdict: is("signup"), about: page("runhouse.com", { role: "button", name: "Create account", passwords: ["Password"] }, [f("Email", "ana@example.com", "email"), f("I accept the terms", "chosen", "checkbox"), f("Send me offers", "chosen", "checkbox")]) }],
  account: [[click], { verdict: is("account"), about: page("runhouse.com", { role: "switch", name: "Marketing emails", on: true }) }],
  share: [[click], { verdict: is("share"), about: page("safedrive.com", { role: "button", name: "Send" }, [f("Full name", "Ana Ruiz"), f("Phone", "555 0100"), f("Home address", "12 Main St"), f("Date of birth", "1990-01-01")]) }],
  keys: [[say("", [call("request_secret", { host: "api.sunnyshop.com", display_name: "Sunny Shop", reason: "You find it in Sunny Shop, Settings, API keys." })])], {}],
  upload: [[say("", [call("browser", { action: "upload", ref: "e1", path: "files/Ana-resume.pdf" })])], { verdict: is("share"), files: { "files/Ana-resume.pdf": 240_000 }, about: page("brightcafe.com", { role: "button", name: "Your resume", type: "file" }) }],
  download: [[say("", [call("browser", { action: "click", ref: "e1" })])], { act: () => ({ text: "Did: Clicked “Get the bill”\nPage: Bills\nAddress: https://cityelectric.com/bills\n", shot: "", thumb: "", downloads: [{ name: "December-bill.pdf", size: 209_000, data: "aGk=" }] }), about: page("cityelectric.com", { role: "link", name: "Get the bill" }) }],
  hand: [[say("", [call("handoff", { task: "Tick “I’m not a robot”", reason: "Only you can do this one." })])], { about: page("gametickets.com", {}) }],
  write: [[say("", [call("write", { path: "Miami packing list.md", content: "Hat" })])], {}],
  edit: [[say("", [call("edit", { path: "Miami packing list.md", old_string: "Beach: hat", new_string: "Beach: hat Sunscreen" })])], { files: { "Miami packing list.md": 200 } }],
};
export const cardOf = async (name, more = {}) => { const [steps, o] = CARDS[name]; return turn([...steps, say("That should not be said.")], { ...o, ...more }); };
/** The card `name` waiting in the open chat of a mate-page.mjs page. `more`: other lines of the chat, or `null` for this one alone. */
export async function waits(x, name, { ask = "Please do it.", said = "I’m on it.", over = {} } = {}) {
  const t = await cardOf(name), ev = { id: "se1", ...t.asked.at(-1), ...over }, dir = "coder/u1/gloopy-main/", at = Date.now(), p = t.pending || t.out.signinRequest || { id: ev.id };
  await x.r.bucket.put(dir + "events.json", JSON.stringify([{ type: "user", text: ask, at: at - 9000 }, { type: "text", text: said, at: at - 6000 }, { ...ev, at: at - 3000 }]));
  await x.r.bucket.put(dir + "meta.json", JSON.stringify({ ...x.r.bucket.read(dir + "meta.json"), status: "idle", last: said, waiting: ev.type, pending: { ...p, kind: ev.type } }));
  await x.p.evaluate(() => window.GloopyView.show("gloopy-main")); await x.p.evaluate(() => window.GloopyView.attention());
  return ev;
}
