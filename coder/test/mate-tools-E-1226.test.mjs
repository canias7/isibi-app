// EVERY TOOL MATE HAS AGAINST EVERY CHOICE ON THE PERMISSIONS PAGE (2026-12-26), in the cloud: the real Worker, host and machine service
// with a scripted model, a stand-in phone, phone service and maker of pictures. On this computer: mate-tools-E2-1226.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, say, sleep } from "./fixtures/mate-rig.mjs";
import { fakeLines, SocketPair, PHONE_ENV, MEET_ENV } from "./fixtures/fake-lines.mjs";
import { TOOL_PERMISSIONS, PERMISSIONS, KIND_OF_TOOL, permissionOn, askedFor, toolPermission } from "../container/gloopy-permissions.mjs";
import { GLOOPY_TOOLS, NEW_GLOOPY_TOOL, SCREEN_TOOL, GLOOPY_SKILL_TOOL, hereTools } from "../container/gloopy-agent.mjs";
import { PHONE_TOOLS, PHONE_THINGS } from "../container/gloopy-phonetools.mjs";
import { LINE_TOOL_NAMES } from "../container/gloopy-lines.mjs";
import { mediaTools } from "../container/gloopy-media.mjs";
import { WATCH_TOOL } from "../container/gloopy-watch.mjs";
import { SOCIAL_NAMES } from "../container/mate-social.mjs";
import { coderTool } from "../container/gloopy-coder.mjs";
import { FIND_TOOL } from "../container/gloopy-buying.mjs";
import { commandRows } from "../container/mate-commands.mjs";

const G = "gloopy-main", J = JSON.stringify;
const tool = (...cs) => say("", cs.map(([name, args]) => ({ id: "g" + Math.random().toString(36).slice(2), type: "function", function: { name, arguments: J(args) } })));
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PHONE = { id: "b".repeat(16), key: "a".repeat(64), platform: "ios", name: "iPhone", app: "1.2.0", things: Object.fromEntries(Object.keys(PHONE_THINGS).map((k) => [k, "on"])), chat: G };

async function mate() {
  const r = await rig(), f = fakeLines(r.deps.fetchFn); r.f = f;
  Object.assign(r.env, PHONE_ENV, MEET_ENV); Object.assign(r.deps, { fetchFn: async (u, o) => (/api\.x\.ai\/v1\/(?:images|videos)\//.test(String(u)) ? (/request|v1\/videos\/[^g]/.test(String(u)) ? Response.json({ status: "failed", error: { message: "no" } }) : Response.json({ data: [{ b64_json: PNG }], request_id: "req-1" })) : f.fetch(u, o)), socketPair: SocketPair, switching: (phone) => ({ status: 101, phone }), lineSaveMs: 5 });
  r.world = async (u) => (/shop\.example\.com/.test(u) ? new Response("<html><body>Blue jacket. Sold out</body></html>", { headers: { "content-type": "text/html" } }) : null);
  r.g = []; r.next = []; r.searched = 0;
  r.answer = async (q) => {
    if (!(q.tools || []).length) { if (/web search/i.test(J(q.messages))) r.searched++; return say(J({ decision: "allow", kind: "none", why: "" })); }
    if (/You are one of Mate's helpers|helper/i.test(String((q.messages[0] || {}).content).slice(0, 200))) return say("looked");
    r.g.push(q); const a = r.next.shift(); return typeof a === "function" ? a(q) : a || say("All right.");
  };
  r.set = async (set) => assert.equal((await r.json("projects/" + G + "/permissions", { method: "POST", body: { set } })).status, 200);
  /** One message, answered so: what each of its calls got back, and the card it ended on. `o`: the message's text and more. */
  r.do = async (...steps) => r.go2({}, ...steps);
  r.go2 = async ({ text = "go on", ...body }, ...steps) => {
    const ids = new Set(steps.flatMap((x) => (x.message.tool_calls || []).map((c) => c.id))), from = r.g.length, n = r.events(G).length; r.next = [...steps, say("ok")];
    const s = await r.send(G, text, { body }); assert.equal(s.status, 200, J(s)); for (let i = 0; i < 20 && (await r.until(G)).project.status === "running"; i++); r.next = [];
    const told = new Map(); for (const q of r.g.slice(from)) for (const m of q.messages) if (m.role === "tool" && ids.has(m.tool_call_id)) told.set(m.tool_call_id, String(m.content));
    return { told: [...told.values()], ev: r.events(G).slice(n), card: r.meta(G).pending || null };
  };
  /** The card's button, then the message the page sends for it, answered so. */
  r.press = async (card, decision, ...steps) => { const a = await r.json("projects/" + G + "/approve", { method: "POST", body: { id: card.id, decision } }); assert.equal(a.status, 200, J(a)); return r.go2({ text: a.said, card: true }, ...steps); };
  r.phone = (path, o = {}) => r.json("gloopy/phone/" + path, { method: "POST", body: { ...PHONE, ...o } });
  r.kept = () => ["schedules.json", "webhooks.json"].reduce((n, k) => n + ([...r.bucket.m.keys()].filter((x) => x.endsWith(k)).reduce((m, x) => m + ((r.bucket.read(x) || {}).items || r.bucket.read(x) || []).length, 0)), 0);
  r.did = []; let stop = false;
  r.phoneOn = async () => { await r.phone("beat"); (async () => { while (!stop) { const b = await r.phone("beat"); for (const a of b.asks || []) { if ((await r.phone("take", { ask: a.id })).status !== 200) continue; r.did.push(a.act); await r.phone("answer", { ask: a.id, ok: true, answer: a.act === "photo.ask" ? { photo: "data:image/png;base64," + PNG } : a.act === "location.now" ? { lat: 1, lon: 2, accuracy: 5 } : { id: "E1" } }); } await sleep(40); } })().catch(() => {}); };
  const end = r.stop; r.stop = async () => { stop = true; await sleep(120); end(); };
  await r.json("gloopy");
  return r;
}

/** Every row a Mate in the cloud has a call for here: the call, and a word its card must show. */
const ONE = {
  schedule: ["schedule", { action: "add", name: "News", task: "Read the news", every: "day", time: "09:00", time_zone: "UTC" }, /News/], wake: ["schedule", { action: "add", name: "Later", task: "Look again", in_minutes: 60, time_zone: "UTC" }, /Later/], events: ["webhook", { action: "add", name: "Orders", task: "Say it" }, /Orders/],
  t_call: ["phone_call", { op: "call", number: "+18005550199", who: "Luigi's", goal: "Move the table." }, /Luigi's.*Move the table/], t_meet: ["meeting", { op: "join", link: "https://meet.google.com/abc-defg-hij", title: "Weekly" }, /Weekly/],
  t_options: ["options", { title: "Lamps", items: [{ name: "Lamp", url: "https://a.example/lamp" }] }, /results/], t_search: ["web_search", { query: "lamps" }, /[Ss]earch the web/], t_fetch: ["web_fetch", { url: "https://a.example/x", prompt: "what" }, /web pages/], t_watch: ["watch", { action: "add", kind: "page", name: "Jacket", task: "Tell me", url: "https://shop.example.com/jacket", text: "In stock" }, /Jacket: Tell me/],
  t_bash: ["bash", { command: "echo hi" }, /echo hi/], t_bg: ["bash", { command: "echo hi", run_in_background: true }, /background: echo hi/], t_read: ["read", { path: "a.txt" }, /[Rr]ead files/], t_find: ["glob", { pattern: "*.txt" }, /[Ss]earch the files/], t_write: ["write", { path: "w.txt", content: "x" }, /w\.txt/], t_edit: ["edit", { path: "e.txt", old_string: "x", new_string: "xy" }, /e\.txt/],
  t_files: ["files", { action: "send", path: "a.txt" }, /a\.txt/], t_getfiles: ["files", { action: "list" }, /files you sent/], t_page: ["page", { action: "publish", path: "p.html", title: "Report" }, /Report/], t_live: ["page", { action: "publish", path: "p.html", title: "Board", live: { values: [{ name: "a", every: 60 }] } }, /Board/],
  t_todo: ["todo", { items: [{ text: "x", status: "pending" }] }, /checklist/], t_notify: ["notify", { message: "Done it" }, /Done it/], t_vault: ["vault", { what: "contact", name: "Ana", city: "Lima" }, /contact: Ana, Lima/], t_helpers: ["helpers", { tasks: [{ name: "Anna", task: "look" }] }, /Anna/], t_react: ["react", { emoji: "👍" }, /👍/], t_offer: ["suggest_routine", { name: "Monday sales", task: "x", every: "day", time: "09:00" }, /Monday sales/], t_new: ["new_gloopy", { name: "Rosa", job: "Money" }, /Rosa: Money/],
  t_image: ["create_image", { prompt: "a red cat" }, /a red cat/], t_video: ["create_video", { prompt: "a blue cat" }, /a blue cat/],
  t_phcal: ["phone_calendar", { op: "see", from: "2026-12-29", to: "2026-12-30" }, /calendar/], t_phcaladd: ["phone_calendar", { op: "add", title: "Dentist", start: "2026-12-29T09:00" }, /Dentist/], t_phcaldel: ["phone_calendar", { op: "delete", id: "1" }, /[Dd]elete/], t_phcontact: ["phone_contacts", { name: "Ana" }, /Ana/], t_phremind: ["phone_reminders", { op: "see" }, /reminders/], t_phremadd: ["phone_reminders", { op: "add", title: "Milk" }, /Milk/], t_phremdel: ["phone_reminders", { op: "delete", id: "1" }, /[Dd]elete/], t_phalarm: ["phone_alarm", { op: "timer", minutes: 5 }, /5 min/], t_phplace: ["phone_location", { why: "the nearest shop" }, /where your phone is/], t_phphoto: ["phone_photo", { why: "the label" }, /the label/], t_phopen: ["phone_open", { op: "map", place: "Paris" }, /Paris/],
};
/** Rows whose call needs the browser, a screen, another Mate, Coder or a card of its own: tried in mate-perms-1224 (MP7, MP8), below, or on this computer. */
const ELSEWHERE = ["buy", "book", "send", "post", "signup", "delete", "account", "security", "close", "share", "login", "t_resched", "t_browser", "t_upload", "t_download", "t_finder", "t_stop", "t_screen", "t_ask", "t_hand", "t_memory", "t_keys", "t_skill", "t_coder", "t_mates", "t_outside"];

test("ME1 every tool a Mate can have has a row, every row's tool is one it can have, and every card says what for", () => {
  const all = [...GLOOPY_TOOLS, ...hereTools({ browser: true }), NEW_GLOOPY_TOOL, SCREEN_TOOL, GLOOPY_SKILL_TOOL, FIND_TOOL, WATCH_TOOL, coderTool(), ...Object.values(PHONE_TOOLS), ...mediaTools({}).tools], names = new Set([...all.map((t) => t.function.name), ...LINE_TOOL_NAMES, ...SOCIAL_NAMES, "powershell"]);
  for (const n of names) assert.ok(KIND_OF_TOOL[n] || toolPermission(n), n + " has no row");
  for (const t of TOOL_PERMISSIONS) for (const n of t.tools) assert.ok(names.has(n), t.key + " is for " + n + ", which no Mate has");
  for (const n of Object.keys(KIND_OF_TOOL)) assert.ok(names.has(n), n);
  assert.deepEqual([...PERMISSIONS, ...TOOL_PERMISSIONS].map((p) => p.key).filter((k) => !ONE[k] && !ELSEWHERE.includes(k)), [], "a new row needs a line here");
  for (const [n, a] of [["files", { action: "send", path: 5 }], ["helpers", { tasks: "x" }], ["ask_user", { questions: [null, { question: "Which?" }] }], ["watch", null], ["vault", { what: ["x"] }]]) assert.equal(typeof askedFor(n, a), "string");
});

test("ME2 in the cloud, every row at Always allow, Ask and Never: done with no card; a card that says what, whose No does nothing and whose Yes does it, once; not done and said so", async () => {
  const r = await mate(), bad = [];
  try {
    await r.phoneOn(); await r.do(tool(["bash", { command: "echo hello > a.txt; echo x > e.txt; echo '<h1>x</h1>' > p.html" }]), tool(["read", { path: "a.txt" }], ["read", { path: "e.txt" }]));
    const NEVER = /never allow|no such tool/, WAITS = /waiting for the owner's OK|asked the owner/i;
    const all = Object.keys(ONE), each = (mode) => Object.fromEntries(all.map((k) => [k, mode])), one = (k) => tool([ONE[k][0], ONE[k][1]]), say1 = (k, m, x) => bad.push(k + " " + m + ": " + J(x).slice(0, 500));
    let x = await r.do(...all.map(one)); assert.equal(x.told.length, all.length, J([x.told.map((t) => t.slice(0, 60)), x.ev.slice(-3)])); assert.equal(x.card, null);
    x.told.forEach((t, i) => { if (NEVER.test(t) || WAITS.test(t) || /InputValidation|^error: (?:give|op|action)/.test(t)) say1(all[i], "allowed", t); });
    await r.set(each("deny")); const did = r.did.length, kept = r.kept(); x = await r.do(...all.map(one)); assert.equal(x.card, null); assert.equal(x.told.length, all.length);
    x.told.forEach((t, i) => { if (!NEVER.test(t)) say1(all[i], "never", t); }); assert.equal(r.did.length, did); assert.equal(r.kept(), kept);
    await r.set(each("allow"));
    for (const key of all) {
      const words = ONE[key][2], row = TOOL_PERMISSIONS.find((t) => t.key === key), set = !row; await r.set({ [key]: "ask" });
      const ask = async () => { const n = r.did.length, y = await r.do(one(key)); if (!y.card || !words.test(y.card.step) || /\[object|undefined/.test(y.card.step) || r.did.length !== n) { say1(key, "ask", [y.card, y.told]); return null; } return y.card; };
      let card = await ask(); if (!card) { await r.set({ [key]: "allow" }); continue; }
      // (A schedule and a web address are set up by the press itself; every other call is made again, and the next one asks again but for a job's own rows.)
      if (set) { const n = r.kept(); x = await r.press(card, "once"); if (x.card || r.kept() !== n + 1) say1(key, "a Yes", [n, r.kept()]); }
      else { x = await r.press(card, "once", one(key), one(key)); if (NEVER.test(x.told[0]) || WAITS.test(x.told[0]) || !!x.card === !!row.job) say1(key, "a Yes", [x.card, x.told]); }
      card = x.card || (await ask()); const n = [r.did.length, r.kept()];
      if (card) { x = await r.press(card, "deny", one(key)); if (x.card || !/said no/.test(x.told.join()) || J([r.did.length, r.kept()]) !== J(n)) say1(key, "a No, then the same again", x); }
      await r.set({ [key]: "allow" });
    }
    assert.deepEqual(bad, []);
  } finally { await r.stop(); }
});
