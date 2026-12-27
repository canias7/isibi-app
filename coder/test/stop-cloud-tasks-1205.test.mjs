// OLD CLOUD SCHEDULED TASKS ARE STOPPED (owner, 2026-12-05: "stop them"; stop, not delete). Coder is local only since
// 2026-12-03, so a task made for a cloud chat has nothing to run on. The Worker no longer runs one or tries to: not from its
// every-minute check, not from a call to the task's web address, not from a GitHub event, not from the page's route. Its
// stored records are not read for a run and not written to: every test here compares the whole bucket before and after.
// Reading the old tasks, turning one off and the owner's own Delete still work, and so do local chats (the desktop app's own
// scheduler starts each run as a new local chat; it keeps its tasks on the computer, never on the server).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import worker from "../worker.js";
import { handleCoder } from "../src/coder-routes.mjs";
import { handleWebhook } from "../src/coder-mentions.mjs";
import { schedulesRoute, runCoderCrons, triggerHookCall, CLOUD_TASKS_STOPPED, TRIGGER_DUE, TRIGGER_HOOKS, ghIndexKey } from "../src/coder-schedules.mjs";

const T0 = Date.UTC(2026, 10, 20, 10, 0, 0);
const UID = "u-owner", EMAIL = "me@x.y", SECRET = "whsec";

/** A bucket that remembers every key it was asked for, and every write. */
function fakeBucket(from) {
  const m = new Map(from ? from.m : []);
  const seen = { get: [], put: [], del: [], list: [] };
  return {
    m, seen,
    async get(k) { seen.get.push(k); return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)), arrayBuffer: async () => new TextEncoder().encode(m.get(k)).buffer } : null; },
    async put(k, v) { seen.put.push(k); m.set(k, String(v)); },
    async delete(k) { seen.del.push(k); m.delete(k); },
    async list({ prefix = "" } = {}) { seen.list.push(prefix); return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
    async head(k) { seen.get.push(k); return m.has(k) ? {} : null; },
  };
}
const snap = (b) => JSON.stringify([...b.m.entries()].sort());
const quiet = (b) => { b.seen.get.length = 0; b.seen.put.length = 0; b.seen.del.length = 0; b.seen.list.length = 0; };
const noWrites = (b, before, what) => { assert.equal(snap(b), before, what + ": the stored records are exactly as they were"); assert.deepEqual(b.seen.put, [], what + ": nothing written"); assert.deepEqual(b.seen.del, [], what + ": nothing deleted"); };

/**
 * An account as it was left on the server: one cloud scheduled task (every day at 02:07, long overdue by now) with a web
 * address and its token, and a second address that is a GitHub event source on o/r; made through the same route the page
 * used, before the stop.
 */
async function oldAccount() {
  const bucket = fakeBucket(), env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_USERS: EMAIL, CODER_GITHUB_WEBHOOK_SECRET: SECRET };
  const url = new URL("https://gofarther.dev/api/coder/schedules");
  const go = async (body) => { const r = await schedulesRoute(new Request(url, { method: "POST", body: JSON.stringify(body) }), env, UID, EMAIL, url, T0); assert.equal(r.status, 200, JSON.stringify(body)); return r.json(); };
  const id = (await go({ create: { name: "Nightly", prompt: "Run the tests.", cron_expression: "7 2 * * *" } })).created;
  const hook = (await go({ trigger: id, addHook: true })).added.id;
  const token = (await go({ trigger: id, hook, token: true })).token;
  assert.match(String(hook), /^hook_/); assert.match(String(token), /^gfh_/);
  // (A GitHub event source can no longer be made, since 2026-12-04; an old one is stored like this.)
  const gh = "hook_gh00000000000000";
  const t = JSON.parse(bucket.m.get("coder/" + UID + "/triggers.json"));
  t.items[0].hooks.push({ id: gh, at: T0, source: "github", repo: "o/r", events: ["push"] });
  bucket.m.set("coder/" + UID + "/triggers.json", JSON.stringify(t));
  bucket.m.set(ghIndexKey("o/r"), JSON.stringify([{ uid: UID, email: EMAIL, trigger: id, hook: gh }]));
  bucket.m.set("coder/" + UID + "/profile.json", JSON.stringify({ email: EMAIL }));
  assert.ok(bucket.m.has(TRIGGER_DUE + UID + ".json"), "its due record is there");
  assert.ok(bucket.m.has(TRIGGER_HOOKS + hook + ".json"), "its web address's record is there");
  quiet(bucket);
  return { bucket, env, id, hook, token, gh };
}
/** A stand-in for the Worker's own routes: a chat opens and takes its message (what a run did while there were machines). */
const openChats = () => { const calls = []; return { calls, coder: async (req) => { const u = new URL(req.url); calls.push(req.method + " " + u.pathname); return u.pathname === "/api/coder/projects" ? Response.json({ ok: true, project: { id: "chat-ab12" } }) : Response.json({ ok: true }); } }; };
const ctx = () => { const waits = []; return { waits, waitUntil: (p) => waits.push(p) }; };
const pushEvent = () => { const raw = JSON.stringify({ ref: "refs/heads/main", repository: { full_name: "o/r" }, commits: [], sender: { login: "x" } }); return { raw, headers: { "x-github-event": "push", "x-hub-signature-256": "sha256=" + createHmac("sha256", SECRET).update(raw).digest("hex"), "content-type": "application/json" } }; };

test("ST1 the every-minute check: an overdue cloud task is not read, not run and not written to; nothing at all is looked at (code review's jobs stopped the same day)", async () => {
  const a = await oldAccount();
  // (It IS due, and the old check would have run it: on a copy, with machines that answer.)
  const copy = fakeBucket(a.bucket), o = openChats();
  const was = await runCoderCrons({ ...a.env, CODER_BUCKET: copy }, { coder: o.coder });
  assert.equal(was.triggers, 1, "the old check would have started it");
  assert.deepEqual(o.calls, ["POST /api/coder/projects", "POST /api/coder/projects/chat-ab12/message"]);
  assert.notEqual(snap(copy), snap(a.bucket), "and would have written the run into its record");
  // Other leftovers of the cloud: a chat's scheduled prompt, Gloopy's schedules, a page wake. None is touched.
  a.bucket.m.set("coder/" + UID + "/chat-1/crons.json", JSON.stringify({ items: [{ id: "cron_1", cron: "*/5 * * * *", prompt: "check", next: T0 }], wake: { at: T0, prompt: "loop" } }));
  a.bucket.m.set("coder/cron-due/" + UID + "/chat-1.json", JSON.stringify({ uid: UID, email: EMAIL, chat: "chat-1", next: T0 }));
  a.bucket.m.set("coder/" + UID + "/gloopy/schedules.json", JSON.stringify({ items: [{ id: "s1", name: "Morning", next: T0 }], queue: [] }));
  a.bucket.m.set("coder/gloopy-due/" + UID + ".json", JSON.stringify({ uid: UID, email: EMAIL, next: T0 }));
  a.bucket.m.set("coder/page-wakes/" + UID + "--chat-1.json", JSON.stringify({ uid: UID, chat: "chat-1", at: T0 }));
  const before = snap(a.bucket), c = ctx();
  await worker.scheduled({ cron: "* * * * *", scheduledTime: Date.now() }, a.env, c);
  await Promise.all(c.waits);
  noWrites(a.bucket, before, "the every-minute check");
  assert.deepEqual(a.bucket.seen.get, [], "no stored record is even read");
  assert.deepEqual(a.bucket.seen.list, [], "and nothing is listed: code review's jobs were stopped too (test/stop-review-1205.test.mjs)");
});

test("ST2 a call to an old task's web address, with its right token: refused, nothing read, nothing written (before: a failed run was written)", async () => {
  const a = await oldAccount();
  const call = () => new Request("https://gofarther.dev/api/coder/trigger-hook/" + a.hook, { method: "POST", headers: { authorization: "Bearer " + a.token, "content-type": "application/json" }, body: JSON.stringify({ text: "go" }) });
  // (Before the stop: the call reached the task, the chat could not open, and "failed" went into the stored record.)
  const copy = fakeBucket(a.bucket);
  const paused = async () => Response.json({ error: "Cloud chats are paused. Use Local mode in the desktop app to keep working.", paused: true }, { status: 503 });
  const old = await triggerHookCall(call(), { ...a.env, CODER_BUCKET: copy }, { coder: paused }, a.hook);
  assert.equal(old.status, 502);
  assert.equal(JSON.parse(copy.m.get("coder/" + UID + "/triggers.json")).items[0].runs.at(-1).result, "failed");
  // Now, through the Worker itself.
  const before = snap(a.bucket), c = ctx();
  const res = await worker.fetch(call(), a.env, c);
  await Promise.all(c.waits);
  assert.equal(res.status, 503);
  const out = await res.json();
  assert.equal(out.paused, true); assert.equal(out.error.message, CLOUD_TASKS_STOPPED);
  noWrites(a.bucket, before, "the web address");
  assert.deepEqual(a.bucket.seen.get, [], "the task is not even looked up");
  assert.doesNotMatch(CLOUD_TASKS_STOPPED, /claude|anthropic/i);
});

test("ST3 a GitHub event for an old task: nothing started, nothing written; without the stop the same event would have run it", async () => {
  const a = await oldAccount();
  const ev = pushEvent();
  const req = () => new Request("https://gofarther.dev/api/coder/github/webhook", { method: "POST", headers: ev.headers, body: ev.raw });
  // (Without the stop, the same signed event starts the task.)
  const copy = fakeBucket(a.bucket), o = openChats();
  assert.equal((await handleWebhook(req(), { ...a.env, CODER_BUCKET: copy }, null, { coder: o.coder })).status, 202);
  assert.deepEqual(o.calls, ["POST /api/coder/projects", "POST /api/coder/projects/chat-ab12/message"], "the stored GitHub source is a real one");
  // Stopped: as the Worker's own route passes it.
  const o2 = openChats(), copy2 = fakeBucket(a.bucket), was = snap(copy2);
  assert.equal((await handleWebhook(req(), { ...a.env, CODER_BUCKET: copy2 }, null, { coder: o2.coder, cloudPaused: true })).status, 202);
  assert.deepEqual(o2.calls, []);
  noWrites(copy2, was, "a GitHub event");
  // And the whole way, through the Worker.
  const before = snap(a.bucket), c = ctx();
  const res = await worker.fetch(req(), a.env, c);
  await Promise.all(c.waits);
  assert.equal(res.status, 202);
  noWrites(a.bucket, before, "a GitHub event through the Worker");
  assert.deepEqual(a.bucket.seen.get.filter((k) => /trigger/.test(k)), [], "no task record is read");
});

test("ST4 the page's route, signed in: the old tasks still list with their runs; nothing that runs or arms one is taken; turning off and Delete still work", async () => {
  const a = await oldAccount();
  const deps = { authUser: async () => ({ id: UID, email: EMAIL }), container: () => ({ fetch: async () => Response.json({ paused: true }, { status: 503 }) }), dropMachine: async () => {}, cloudPaused: true };
  const api = async (path, body) => { const r = await handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer t", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), a.env, ctx(), deps); return { status: r.status, data: await r.json() }; };
  // (Signing in may note the person once; the comparison starts after that.)
  const first = await api("schedules");
  assert.equal(first.status, 200);
  assert.equal(first.data.triggers.length, 1); assert.equal(first.data.triggers[0].name, "Nightly"); assert.equal(first.data.triggers[0].id, a.id);
  const task = () => JSON.stringify([a.bucket.m.get("coder/" + UID + "/triggers.json"), a.bucket.m.get(TRIGGER_DUE + UID + ".json"), a.bucket.m.get(TRIGGER_HOOKS + a.hook + ".json"), a.bucket.m.get(ghIndexKey("o/r"))]);
  const before = task();
  // Reading: the list, every chat's list, one task's runs.
  assert.equal((await api("schedules/all")).data.items.filter((x) => x.kind === "trigger").length, 1);
  const runs = await api("schedules?trigger=" + a.id + "&runs=1");
  assert.equal(runs.status, 200); assert.deepEqual(runs.data.data, []);
  // Whatever would run one, or make or arm one: refused, with the plain reason.
  for (const body of [{ trigger: a.id, run: true }, { trigger: a.id, run: true, text: "now" }, { create: { name: "New", prompt: "p", cron_expression: "9 3 * * *" } }, { trigger: a.id, duplicate: true }, { trigger: a.id, enabled: true }, { trigger: a.id, update: { name: "Other" } }, { trigger: a.id, addHook: true }, { trigger: a.id, hook: a.hook, token: true }]) {
    const r = await api("schedules", body);
    assert.equal(r.status, 503, JSON.stringify(body)); assert.equal(r.data.error, CLOUD_TASKS_STOPPED); assert.equal(r.data.paused, true);
    assert.equal(task(), before, JSON.stringify(body) + ": the task's records are exactly as they were");
  }
  assert.equal(JSON.parse(a.bucket.m.get("coder/" + UID + "/triggers.json")).items[0].runs.length, 0, "no run, failed or otherwise, was written");
  // The owner's own choices still go through: turning it off, and Delete (the page's "Old cloud tasks" list has Delete).
  const off = await api("schedules", { trigger: a.id, enabled: false });
  assert.equal(off.status, 200); assert.equal(off.data.triggers[0].enabled, false);
  const gone = await api("schedules", { trigger: a.id, remove: true });
  assert.equal(gone.status, 200); assert.equal(gone.data.triggers.length, 0);
});

test("ST5 not stopped where there is no pause (the code's own tests, a copy with machines): the route still makes and runs a task", async () => {
  const bucket = fakeBucket(), env = { CODER_ON: "on", CODER_BUCKET: bucket }, url = new URL("https://gofarther.dev/api/coder/schedules"), o = openChats();
  const go = async (body) => { const r = await schedulesRoute(new Request(url, { method: "POST", body: JSON.stringify(body) }), env, UID, EMAIL, url, T0, { coder: o.coder }); return { status: r.status, data: await r.json() }; };
  const made = await go({ create: { name: "Nightly", prompt: "p", cron_expression: "7 2 * * *" } });
  assert.equal(made.status, 200);
  assert.equal((await go({ trigger: made.data.created, run: true })).status, 200);
  assert.deepEqual(o.calls, ["POST /api/coder/projects", "POST /api/coder/projects/chat-ab12/message"]);
});

test("ST6 one of Mate's old web addresses: refused before anything is read or written (before: answered \"queued\" and added to its stored queue)", async () => {
  const a = await oldAccount();
  a.bucket.m.set("coder/gloopy-hooks/wh_abcdefabcdef.json", JSON.stringify({ uid: UID, email: EMAIL, at: T0 }));
  const before = snap(a.bucket), c = ctx();
  const res = await worker.fetch(new Request("https://gofarther.dev/api/coder/gloopy-hook/wh_abcdefabcdef", { method: "POST", headers: { authorization: "Bearer k" }, body: "{}" }), a.env, c);
  await Promise.all(c.waits);
  assert.equal(res.status, 503); assert.equal((await res.json()).paused, true);
  noWrites(a.bucket, before, "Mate's web address");
  assert.deepEqual(a.bucket.seen.get, []);
});

test("ST7 a deploy applies the stop by itself: the Worker always says cloudPaused, its timer knows only code review (stopped too, while paused), and the timer is gone from the settings (2026-12-05)", () => {
  const src = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  const calls = src.match(/handleCoder\(re\w*, env, ctx, \{[^}]*\}\)/g) || [];
  assert.equal(calls.length, 3, "all of the Worker's ways into Coder's routes: the page, a chat woken, and a team chat's message to a Mate");
  for (const c of calls) assert.match(c, /cloudPaused: true/);
  const tick = src.slice(src.indexOf("export async function everyMinute("), src.indexOf("async fetch("));
  assert.match(tick, /if \(cloudPaused === true\) return 0;[\s\S]*runReviewJobs\(/, "the pause comes before code review's jobs");
  assert.match(tick, /async scheduled\(event, env, ctx\) \{\s+await everyMinute\(env, ctx, \{ cloudPaused: true \}\);\s+await alertsMinute\(env, ctx\)/);
  assert.doesNotMatch(tick, /runCoderCrons|runGloopySchedules|runPageWakes|runMentionJobs|watchJobs/);
  assert.doesNotMatch(src, /import \{[^}]*(runCoderCrons|runGloopySchedules|runPageWakes)[^}]*\}/);
  const wr = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.match(wr, /"triggers": \{ "crons": \["\* \* \* \* \*"\] \}/, "the timer is the alerts' alone since 2026-12-27 (test/no-cron-1205.test.mjs)");
  // The stop needs no setting and no secret: nothing new in the Worker's variables.
  assert.doesNotMatch(wr, /CLOUD_TASKS|TASKS_STOPPED/);
});

test("ST8 local scheduling is untouched: a local chat is still made and listed with cloudPaused, and the desktop app keeps its tasks on the computer", async () => {
  const bucket = fakeBucket(), env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_USERS: EMAIL };
  const deps = { authUser: async () => ({ id: UID, email: EMAIL }), container: () => ({ fetch: async () => Response.json({ paused: true }, { status: 503 }) }), dropMachine: async () => {}, cloudPaused: true };
  const api = async (path, body) => { const r = await handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer t", "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, ctx(), deps); return { status: r.status, data: await r.json() }; };
  // (What a local scheduled run does first: a new local chat in the task's folder.)
  const made = await api("projects", { where: "local", folder: "/home/me/shop", computer: "My Mac", computerId: "ab".repeat(16) });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  assert.equal(made.data.project.where, "local");
  const list = await api("projects");
  assert.equal(list.status, 200); assert.ok(list.data.projects.some((p) => p.id === made.data.project.id));
  // A cloud chat is still refused, as since 2026-12-03.
  assert.equal((await api("projects", { repo: "o/r" })).status, 503);
  // The page's Schedule opens "Scheduled on this computer" and only links to the old cloud tasks.
  const page = readFileSync(new URL("../public/coder-schedule.js", import.meta.url), "utf8");
  assert.match(page, /Old cloud tasks \(' \+ old \+ '\): they no longer run/);
  // The desktop app's scheduler reads and writes its own file, and never asks the server for its tasks.
  const sch = readFileSync(new URL("../desktop/scheduled.js", import.meta.url), "utf8");
  assert.match(sch, /scheduled-tasks\.json/);
  assert.doesNotMatch(sch, /api\/coder|gofarther\.dev|fetch\(/);
});
