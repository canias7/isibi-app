// THE GLOOPYS ON THIS COMPUTER IN GLOOPY'S PAGE (2026-12-24, public/gloopy-here.js), without a browser: its question as a bubble, a job's
// times, Gloopy's Schedule page with the cloud's jobs and this computer's, and what Coder's own lists leave out. The whole of it in the
// real app: desktop/test/gloopy-app-1224.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8"), PAGE = read("coder.js");
const w = { }; for (const f of ["ask-card.js", "gloopy-here.js"]) vm.runInNewContext(read(f), { window: w, document: { addEventListener() {} }, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams, encodeURIComponent, decodeURIComponent, console });
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m);

test("GP1 its question: a folder with Always allow, a command shown whole, the browser offered for a step only the person can do; answered, one short line", () => {
  const short = (d) => d.replace("/home/ana", "~"), ask = (e, o) => w.gloopyHereAsk(e, { esc, short, line: { verb: "Run", obj: "ls", detail: ["Coder wants to run it"] }, live: true, ...o });
  let h = ask({ pid: "p1", tool: "read", path: "/home/ana/Taxes/2025.txt", allowFolder: "/home/ana/Taxes" }); assert.match(h, /Open ~\/Taxes\?/); assert.match(h, /To read 2025\.txt\./); assert.match(h, /data-perm-choice="allowFolder">Always allow ~\/Taxes</); assert.doesNotMatch(h, /Coder/);
  h = ask({ pid: "p2", tool: "bash", lines: ["echo one", "rm <old>"], more: 2 }); assert.match(h, /Run this command\?/); assert.match(h, /echo one\nrm &lt;old&gt;\n<i>and 2 more lines/); assert.match(h, /Mate wants to run it/); assert.doesNotMatch(h, /allowFolder/);
  h = ask({ pid: "p3", tool: "gloopy", kind: "handoff" }, { line: { verb: "Press Send", obj: "", detail: [] } }); assert.match(h, /data-perm-choice="no">I can’t<[\s\S]*data-perm-choice="yes">Done<[\s\S]*class="gf-askc-yes" data-here-browser>Open its browser</); assert.match(h, /^<div class="gf-askc is-live"/); assert.doesNotMatch(h, /Needs you/); // (the gray ask card, 2026-12-31: the black one last)
  for (const [choice, says] of [["yes", "Allowed"], ["allowFolder", "Always allowed"], ["no", "Declined"], ["stop", "No longer waiting"]]) { h = ask({ pid: "p1", tool: "read", allowFolder: "/x" }, { live: false, ans: { choice } }); assert.match(h, new RegExp(says)); assert.doesNotMatch(h, /<button/); }
});
test("GP2 a job's times, there and back: every day, weekdays, some days, a day of the month, some hours, once", () => {
  const { schedOf, wordsOf } = w.gloopyHereTimes, there = (o) => { const x = wordsOf(schedOf(o)); delete x.when; return x; };
  for (const o of [{ every: "day", time: "08:05" }, { every: "weekday", time: "17:30" }, { every: "week", time: "09:00", days: ["mon"] }, { every: "week", time: "09:00", days: ["mon", "thu"] }, { every: "month", time: "07:00", day: 3 }, { every: "hours", hours: 3 }, { every: "hours", hours: 1 }]) same(there(o), o);
  same(schedOf({ every: "week", time: "09:00", days: ["thu", "mon"] }), { kind: "custom", cron: "0 9 * * 1,4" }); assert.equal(schedOf({ every: "week", days: [] }), null); assert.equal(schedOf({ at: "nonsense" }), null); assert.equal(schedOf({ at: "2027-01-02 09:30" }).at, new Date("2027-01-02T09:30").getTime());
  assert.match(wordsOf({ kind: "custom", cron: "5 4 1-7 * 1" }).when, /its own times/);
});
const here = ({ tasks = [], projects = [], more = {} } = {}) => {
  const log = [], S = { projects, localQ: [] }, SCHED = { list: async () => tasks, create: async (o) => { log.push(["create", o]); tasks.push({ enabled: true, ...o }); return {}; }, edit: async (o) => { log.push(["edit", o]); return {}; }, remove: async (n) => { log.push(["remove", n]); return {}; }, setEnabled: async (o) => { log.push(["on", o]); return {}; } };
  const H = w.makeGloopyHere({ S, LT: new Map(), ENDING: new Map(), GH: { on: true, may: true, folder: "/g", allowed: [] }, SCHED, reattach: async () => {}, saving: () => false, load: async () => {}, isHere: (f) => f === "/g", asking: () => false, goingOut: () => false, known: (...l) => { S.projects = [...S.projects, ...l]; }, end: async (id) => log.push(["end", id]), gone: (id) => { S.projects = S.projects.filter((p) => p.id !== id); }, info: async () => ({ computer: "Mac", computerId: "c1" }), signin: async () => ({ ok: true }), call: async (p, i) => { log.push([i && i.method, p, i && i.body && JSON.parse(i.body)]); return { status: 200, data: { project: { id: "local-new" + log.length, gloopy: i && i.body ? JSON.parse(i.body).gloopy : {} } } }; }, ...more });
  return { H, log, S, tasks };
};
const G = (id, name, made) => ({ id, where: "local", folder: "/g", gloopy: { name, job: "", look: { color: "blue" }, made } });
test("GP3 the Schedule page: both kinds in one list, each changed where it lives; the cloud away, this computer's still show", async () => {
  const { H, log } = here({ projects: [G("local-a", "Money", 1)], tasks: [{ name: "check-mail", prompt: "Look", folder: "/g", enabled: true, schedule: { kind: "daily", time: "08:00" }, gloopy: "local-a" }, { name: "build", prompt: "x", folder: "/shop", enabled: true, schedule: { kind: "daily", time: "08:00" } }] });
  const asked = [], srv = async (p, i) => { asked.push([p, i && i.method]); return { status: 200, data: { ok: true, schedules: [{ id: "s1", chat: "gloopy-main" }] } }; }, at = "/projects/gloopy-main/schedules", post = (b, s = srv) => H.schedules(at, { method: "POST", body: JSON.stringify(b) }, s);
  let r = await H.schedules(at, undefined, srv); assert.deepEqual([...r.data.schedules].map((x) => x.id), ["s1", "here:check-mail"], "Coder's own task is not here"); assert.equal(r.data.schedules[1].chat, "local-a");
  await post({ pause: "here:check-mail" }); assert.deepEqual(JSON.parse(JSON.stringify(log.at(-1))), ["on", { name: "check-mail", on: false }]); assert.equal(asked.at(-1)[1], undefined, "not sent to the server");
  await post({ pause: "s1" }); assert.equal(asked.at(-1)[1], "POST");
  await post({ add: { chat: "local-a", task: "Check mail!", every: "day", time: "07:00" } }); assert.equal(log.at(-1)[1].name, "check-mail-2"); assert.equal(log.at(-1)[1].gloopy, "local-a");
  r = await post({ edit: { id: "here:check-mail", chat: "gloopy-main", task: "x" } }); assert.equal(r.status, 400); assert.match(r.data.error, /stays where it was made/);
  r = await H.schedules(at, undefined, async () => ({ status: 503, data: {} })); assert.equal(r.status, 200); assert.equal(r.data.schedules.length, 2);
});
test("GP4 made with who it is and whom to greet, up to five by asking and never a name twice; deleted: its runner ends first, its jobs go with it; the oldest one makes others", async () => {
  const { H, log, S } = here({ projects: [G("local-b", "Post", 2), G("local-a", "Money", 1)], tasks: [{ name: "post", folder: "/g", gloopy: "local-b", schedule: {}, enabled: true }] });
  assert.equal(H.first().id, "local-a"); const r = await H.create({ name: "Rosa", job: "Orders", look: { color: "pink" }, person: "Sam" }); assert.ok(r.id); const b = log.find((x) => x[0] === "POST")[2]; assert.deepEqual([b.where, b.folder, b.gloopy.name, b.person], ["local", "/g", "Rosa", "Sam"]);
  const n = S.projects.length; await H.adds([{ name: "money", job: "x" }, ...["A", "B", "C", "D", "E", "F"].map((x) => ({ name: x, job: "x" }))]); assert.equal(S.projects.length, n + 4);
  log.length = 0; await H.remove("local-b"); assert.deepEqual(log.map((x) => x[0]), ["end", "DELETE", "remove", "DELETE"]); assert.equal(log.at(-1)[1], "/gloopy/share?chat=local-b", "the link that shared it stops"); assert.ok(!S.projects.some((p) => p.id === "local-b"));
});
test("GP5 Coder's lists, search, split view and Schedule page leave a Mate out, and opening one goes to Mate's page", () => {
  for (const s of ["live = coderChats().filter(", "kept = coderChats().filter(", "pinned = coderChats().filter(", "const vmChats = () => coderChats()", "const splitAskChats = (self) => coderChats()", "const chatPeerList = (self) => coderChats()", "const openAny = (id) => (isGloopyChat(id) ? ghOpen(id) : openProject(id));", ".filter(lscMine)"]) assert.ok(PAGE.includes(s), s);
  assert.doesNotMatch(PAGE, /gloopyLocalStart|ghRows|ghContacts/);
});
test("GP6 a choice on the Permissions page reaches the Mates at work on this computer at once, and only once it is kept", async () => {
  const sent = [], S = { projects: [G("local-a", "Money", 1), G("local-b", "Post", 2)], localQ: [] }, LT = new Map([["local-a", { running: true }]]);
  const H = w.makeGloopyHere({ S, LT, ENDING: new Map(), GH: { on: true, may: true, folder: "/g", allowed: [] }, SCHED: null, load: async () => {}, isHere: (f) => f === "/g", asking: () => false, goingOut: () => false, known: () => {}, ltCall: async (...a) => { sent.push(a); return { status: 200, body: {} }; } });
  const r = await H.perms(Promise.resolve({ status: 200, data: { permissions: { t_bash: "deny" } } }));
  assert.equal(r.status, 200); same(sent, [["local-a", "POST", "/permissions", { permissions: { t_bash: "deny" } }]]);
  await H.perms(Promise.resolve({ status: 500, data: {} })); assert.equal(sent.length, 1);
});

test("GP5 Always allow on its card: the Permissions page's row first, told to every Mate that works here, then the step; not saved, the step is not done; and what goes wrong is said in Mate's name", async () => {
  const LT = new Map([["local-a", { evs: [{ type: "permission", pid: "p1", tool: "bash", perm: "t_bash" }, { type: "note", text: "Coder stopped on “Shop”" }, { type: "error", text: "Coder’s server could not be reached, so nothing was sent." }] }], ["local-b", { evs: [] }]]), did = [];
  const { H } = here({ projects: [G("local-a", "Money", 1), G("local-b", "Post", 2)], more: { LT, ltCall: async (id, m, p, b) => { did.push([id, p, b.permissions ? b.permissions.t_bash : b.choice]); return { status: 200, body: { ok: true } }; }, turn: async (id, o) => { o.why = "Coder’s server is having trouble."; return false; } } });
  let ok = false; const srv = async (p, i) => { did.push(["server", p, JSON.parse(i.body).set.t_bash]); return ok ? { status: 200, data: { permissions: { t_bash: "allow" } } } : { status: 500, data: {} }; }, answer = () => H.api("/projects/local-a/answer", { method: "POST", body: JSON.stringify({ pid: "p1", choice: "always" }) }, srv);
  let r = await answer(); assert.equal(r.status, 503); assert.match(r.data.error, /nothing was done/); assert.equal(did.length, 1);
  ok = true; did.length = 0; r = await answer(); assert.equal(r.status, 200);
  same(did, [["server", "/projects/gloopy-main/permissions", "allow"], ["local-a", "/permissions", "allow"], ["local-b", "/permissions", "allow"], ["local-a", "/answer", "always"]]);
  r = await H.api("/projects/local-a/state?since=0"); same(r.data.events.slice(1).map((e) => e.text), ["Coder stopped on “Shop”", "Go Farther’s server could not be reached, so nothing was sent."]);
  LT.clear(); r = await H.api("/projects/local-a/message", { method: "POST", body: JSON.stringify({ text: "hi" }) }); assert.equal(r.status, 503); assert.equal(r.data.error, "Go Farther’s server is having trouble.");
});
test("GP7 Undo on its last answer's files: asked of this computer with the message's time, never while it works, and said when it could not be done", async () => {
  const asked = [], LT = new Map(), more = { LT, undo: async (p, since) => { asked.push([p.id, since]); return asked.length > 1 ? null : { ok: true, restored: ["a.txt"], skipped: [] }; } }, { H } = here({ projects: [G("local-a", "Money", 1)], more }), press = (id = "local-a") => H.api("/projects/" + id + "/undo", { method: "POST", body: JSON.stringify({ since: 7 }) });
  let r = await press(); assert.equal(r.status, 200); same(r.data.restored, ["a.txt"]); same(asked, [["local-a", 7]]); r = await press(); assert.equal(r.status, 503);
  LT.set("local-a", { running: true, evs: [] }); r = await press(); assert.equal(r.status, 409); assert.equal(asked.length, 2); assert.equal((await press("local-zz")).status, 404);
  assert.match(PAGE, /GLOOPY \? hereUndoHTML\(i\) : aiMetaHTML\(e, i\)/); assert.match(PAGE, /if \(!S\.project \|\| !S\.project\.here \|\| S\.running/);
});
test("GP8 what it runs in the background (2026-12-30): from its own program, in a Mate's words; its chat opens with what still runs, and nothing starts to be asked", async () => {
  const LB = /\n  async function localBackground\([\s\S]*?\n  }\n/.exec(PAGE)[0], asked = [], m = { background: [{ id: "job1", desc: "npm run dev", at: 1 }], finished: [], on: true };
  const ltCall = async (id, me, p, b) => { asked.push([id, me + " " + p.split("?")[0], b && b.id]); if (!m.on) return { status: 404, body: { error: "not running", notRunning: true } };
    if (p.startsWith("/bgstate")) return { status: 200, body: { ok: true, background: m.background, finished: m.finished, untold: 0, running: false } }; if (p.startsWith("/bgout")) return { status: 200, body: { ok: true, id: "job1", file: "/t/1", lines: ["ready"], more: false } };
    if (p === "/bgmove") return { status: 200, body: { ok: false, why: "no command of Coder's is running now" } }; m.background = []; return { status: 200, body: { ok: true } }; };
  const background = new Function("localCall", "S", "DESKTOP_LOCAL", LB + "; return localBackground;")((me, p, b, id) => ltCall(id, me, p, b), {}, {});
  const { H } = here({ projects: [G("local-a", "Money", 1)], more: { ltCall, background, saving: () => false, call: async () => ({ status: 200, data: { project: G("local-a", "Money", 1), events: [] } }) } }), go = (p, b) => H.api("/projects/local-a" + p, b ? { method: "POST", body: JSON.stringify(b) } : undefined);
  let r = await go(""); same(r.data.project.leftOn.map((b) => b.desc), ["npm run dev"]); r = await go("/background"); same([r.status, r.data.background.map((b) => b.id), r.data.project.here, "where" in r.data.project], [200, ["job1"], true, false]);
  same((await go("/background?output=job1")).data.lines, ["ready"]);
  r = await go("/background", { move: true }); assert.equal(r.status, 409); assert.match(r.data.error, /Mate's is running now$/); assert.doesNotMatch(r.data.error, /Coder/);
  r = await go("/background", { id: "job1" }); same([r.status, r.data.background], [200, []]); assert.equal((await H.api("/projects/local-zz/background")).status, 404);
  assert.equal("leftOn" in (await go("")).data.project, false); m.on = false; assert.equal("leftOn" in (await go("")).data.project, false); r = await go("/background"); assert.ok(r.status !== 200 || !(r.data.background || []).length, JSON.stringify(r));
});
