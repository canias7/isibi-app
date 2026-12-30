// A TEAM'S CONNECTOR IN THE MIDDLE OF WORK (2026-12-30): a card that waits, and a job with a message behind it and a schedule after it, when the
// admin turns the app off, the person's seat changes, or they are removed. A Mate and Coder, everything joined (fixtures/joined.mjs), with pretend
// apps and a pretend AI. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { joined, use, sleep } from "./fixtures/joined.mjs";
import { apps } from "./fixtures/team-apps.mjs";
import { changeSchedules, readSchedules } from "../src/gloopy-schedules.mjs";
import { readTriggers, writeTriggers } from "../src/coder-schedules.mjs";

const N = "https://mcp.notion.com/mcp", TOOL = "mcp__notion__send", ASK = "Post the news", mail = (n) => n + "@shop.example.com";
/** One person in a team, on one side, with Notion connected there. The AI uses its tool `x.times` times for what they ask. */
async function at(side) {
  const J = await joined({ plans: true, teams: true }), w = J.w, A = apps(w), ana = J.person(mail("ana")), mia = J.person(mail("mia")), t = await w.team(ana), T = "/team/" + t.id, P = (await w.join(t, ana, mia, { kind: "premium" })).place, o = { team: t.id }, mate = side === "mate";
  const x = { J, w, A, P, mate, times: 1, asks: [], sent: () => A.calls.filter((c) => /"send"/.test(JSON.stringify(c))).length, get: (p) => mia.get(p, o), post: (p, b = {}) => mia.post(p, b, o), end: async () => { A.end(); await J.end(); } };
  x.agree = async () => { const m = (await mia.get("/team")).d.teams[0]; if (!m.agreed) await mia.post(T + "/agree", { ver: m.askVer }); }; await x.agree();
  x.change = { off: () => ana.post(T + "/part", { url: N, on: false }), seat: () => ana.post(T + "/seat", { uid: mia.id, kind: "standard", pay: true }), removed: () => ana.post(T + "/remove", { uid: mia.id }) }; x.back = async () => { await w.join(t, ana, mia, { kind: "premium" }); await x.agree(); };
  const c = await A.connect(mia, t.id, "Notion", N, { side: mate ? "mates" : "" }); x.allow = () => x.post("/connectors/" + c.id + "/perms" + (mate ? "?for=mates" : ""), { tool: "send", perm: "allow" }); A.calls.length = 0;
  x.id = mate ? "gloopy-main" : (await x.post("/projects", { scratch: true })).d.project.id; if (mate) await x.get("/gloopy");
  x.say = (text) => x.post("/projects/" + x.id + "/message", { text, ...(mate ? {} : { mode: "default" }) }); x.kept = (f) => w.bucket.json("coder/" + P + "/" + x.id + "/" + f);
  x.until = async (f) => { let s; for (let i = 0; i < 400; i++) { s = (await x.get("/projects/" + x.id + "/state?since=0")).d; if (f(s)) return s; await sleep(25); } assert.fail("never: " + JSON.stringify(s).slice(-500)); }; x.still = () => x.until((s) => !s.running && s.project.status !== "running" && !(x.kept("queue.json") || []).length);
  x.told = () => JSON.stringify(x.asks.flatMap((a) => a.body.input).filter((y) => y.type === "function_call_output" || /the owner allowed/.test(JSON.stringify(y.content || ""))));
  J.ai.answer = (a) => { x.asks.push(a); const l = a.body.input, from = l.findLastIndex((y) => y.role === "user" && /Post the news|Allowed: |What now/.test(JSON.stringify(y.content))), did = l.slice(from).filter((y) => y.type === "function_call").map((y) => y.name); if (!JSON.stringify(l[from] || "").includes(ASK)) return "Heard."; return !did.includes("tool_search") ? use("tool_search", { query: "select:" + TOOL }) : did.filter((n) => n === TOOL).length < x.times ? use(TOOL, { to: "Bo" + did.length }) : "All right."; };
  return x;
}
const run = (name, side, f) => test(name + ": " + side, async () => { const x = await at(side); try { await f(x); } finally { await x.end(); } });

for (const side of ["mate", "coder"]) for (const how of ["seat", "off", "removed"]) run("TJ1 Allow pressed on a waiting card after: " + how, side, async (x) => {
  await x.say(ASK); const card = x.mate ? (await x.until((s) => !s.running && s.project.pending)).project.pending : (await x.until((s) => (s.events || []).some((e) => e.type === "permission"))).events.find((e) => e.type === "permission");
  assert.equal((await x.change[how]()).status, 200); assert.equal(x.sent(), 0); const press = () => (x.mate ? x.post("/projects/" + x.id + "/approve", { id: card.id, decision: "once", go: {} }) : x.post("/projects/" + x.id + "/answer", { pid: card.pid, choice: "yes" })), r = await press();
  if (how === "removed") {
    assert.equal(r.status, 403); await sleep(400); assert.equal(x.sent(), 0); if (!x.mate) return;
    // (Back in the team with the card still there: their sign-in went with them, so it is not done, and the Mate is told why.)
    await x.back(); assert.equal((await press()).status, 200); await x.still(); assert.equal(x.sent(), 0); assert.match(x.told(), /needs the owner to sign in again/); return;
  }
  assert.equal(r.status, 200); await x.still(); assert.equal(x.sent(), how === "seat" ? 1 : 0); assert.match(x.told(), how === "seat" ? /did it as/ : /the team has the Notion (plugin|connector) turned off/);
});

for (const side of ["mate", "coder"]) for (const how of ["seat", "off", "removed"]) run("TJ2 in the middle of a job, with a message behind it and a schedule after it: " + how, side, async (x) => {
  const { w, P, J } = x, B = w.bucket, now = Date.now(), email = mail("mia"); await x.allow(); x.times = 2;
  if (x.mate) await changeSchedules(B, P, email, (d) => { d.items.push({ id: "sdaily0001", name: "Morning", task: ASK, every: "day", time: "08:00", tz: "UTC", next: now + 3600e3, at: now, last: 0, runs: 0 }); return true; });
  else await writeTriggers(B, P, email, { back: true, items: [{ id: "trig_abc123456789", name: "Nightly", prompt: ASK, cron: "0 3 * * *", tz: "UTC", enabled: true, next: now + 3600e3, at: now, repo: "", hooks: [], runs: [] }], day: "", runs: 0 });
  let held = 0; J.ai.hold = (a) => /did it as/.test(JSON.stringify(a.body.input.at(-1))) && !held++; await x.say(ASK); await J.ai.gate(); await x.say("What now?"); assert.equal(x.sent(), 1); assert.equal(x.kept("queue.json").length, 1);
  assert.equal((await x.change[how]()).status, 200); J.ai.open();
  if (how === "removed") {
    await sleep(1500); const n = x.asks.length; for (let i = 0; i < 4; i++) { await J.R.tick(); await sleep(100); } assert.equal(x.asks.length, n, "nothing more is asked of the AI"); assert.equal(x.sent(), 1);
    await x.back(); await x.until((s) => (s.events || []).some((e) => e.type === "error" && /this job ended here/.test(e.text))); await x.still(); assert.equal((await x.say("What now?")).status, 200); await x.still(); assert.equal(x.sent(), 1);
  } else { await x.still(); assert.equal(x.sent(), how === "seat" ? 2 : 1); if (how === "off") assert.match(x.told(), /the team has the Notion (plugin|connector) turned off/); }
  // (And its schedule, when it is due.)
  const was = x.sent(), asked = x.asks.length, due = Date.now() - 1000; x.times = 1;
  if (x.mate) await changeSchedules(B, P, email, (d) => { d.items[0].next = due; return true; }); else { const d = await readTriggers(B, P); d.items[0].next = due; await writeTriggers(B, P, email, d); }
  for (let i = 0; i < 80 && (how === "removed" ? i < 10 : x.asks.length < asked + (how === "seat" ? 3 : 2)); i++) { await J.R.tick(); await sleep(100); } await J.settle(60);
  if (how === "removed") { assert.equal(x.asks.length, asked, "it is paused"); assert.equal(x.mate ? (await readSchedules(B, P)).items[0].paused : !(await readTriggers(B, P)).items[0].enabled, true); } else assert.ok(x.asks.length > asked, "it ran");
  assert.equal(x.sent() - was, how === "seat" ? 1 : 0);
});
